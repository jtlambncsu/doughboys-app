import type { AdminEarlyRecord, EpisodeSummary } from '@doughboys-app/shared';

/** Where an episode is in early scores (ADR 0016): its record's status, grouped, or not started. */
export type Stage =
  'not-started' | 'queued' | 'transcribing' | 'transcribed' | 'reading' | 'done' | 'failed';

export const STAGES: { stage: Stage; label: string }[] = [
  { stage: 'not-started', label: 'Not started' },
  { stage: 'queued', label: 'Queued' },
  { stage: 'transcribing', label: 'Transcribing' },
  { stage: 'transcribed', label: 'Transcribed' },
  { stage: 'reading', label: 'Reading' },
  { stage: 'done', label: 'Done' },
  { stage: 'failed', label: 'Failed' },
];

export function stageOf(record: AdminEarlyRecord | undefined): Stage {
  if (!record) return 'not-started';
  switch (record.status) {
    case 'done':
    case 'no_scores':
      return 'done';
    case 'read_failed':
    case 'transcribe_failed':
      return 'failed';
    default:
      return record.status;
  }
}

export interface PipelineRow {
  episode: EpisodeSummary;
  stage: Stage;
  record?: AdminEarlyRecord;
}

/**
 * Every episode the starter can take (main series, with a number), newest first, with its
 * record if it has one. Records for episodes no longer in the catalogue are left out.
 */
export function pipelineRows(episodes: EpisodeSummary[], records: AdminEarlyRecord[]) {
  const bySlug = new Map(records.map((record) => [record.slug, record]));
  return episodes
    .filter((episode) => episode.series === 'main' && episode.number)
    .sort((a, b) => (b.releaseDate ?? '').localeCompare(a.releaseDate ?? ''))
    .map((episode): PipelineRow => {
      const record = bySlug.get(episode.slug);
      return { episode, record, stage: stageOf(record) };
    });
}

/** What can be queued: episodes not started yet, and failed ones to retry (like the API). */
export function canQueue(stage: Stage) {
  return stage === 'not-started' || stage === 'failed';
}

/** "37.5" hours, from minutes. */
export function hours(minutes: number) {
  return String(Math.round(minutes / 6) / 10);
}

/** Where the whole catalogue stands, for the back catalogue summary. */
export interface CatalogueProgress {
  /** Episodes the starter can take. */
  total: number;
  read: number;
  /** Of `read`: read outside the API and imported (ADR 0026). */
  readOutside: number;
  transcribing: number;
  /** Transcribed and kept, not in the transcripts repo yet. */
  toExport: number;
  /** In the transcripts repo, waiting to be read. */
  toRead: number;
  queued: number;
  reading: number;
  failed: number;
  notStarted: number;
}

export function catalogueProgress(rows: PipelineRow[]): CatalogueProgress {
  const progress: CatalogueProgress = {
    total: rows.length,
    read: 0,
    readOutside: 0,
    transcribing: 0,
    toExport: 0,
    toRead: 0,
    queued: 0,
    reading: 0,
    failed: 0,
    notStarted: 0,
  };
  for (const { stage, record } of rows) {
    if (stage === 'done') {
      progress.read++;
      if (record?.readVia === 'import') progress.readOutside++;
    } else if (stage === 'transcribed') {
      if (record?.exportedAt) progress.toRead++;
      else progress.toExport++;
    } else if (stage === 'not-started') progress.notStarted++;
    else progress[stage]++;
  }
  return progress;
}

const DAY = 86_400_000;

/** How fast the back catalogue is moving, for the reading schedule (ADR 0027). */
export interface BacklogPace {
  /** Back-catalogue episodes transcribed per day, from the last 24 hours (or since it began). */
  transcribedPerDay?: number;
  /** Episodes read in the last 24 hours, through the API or outside it. */
  readLastDay: number;
  /** The latest batch of reads imported from the transcripts repo. */
  lastBatch?: { at: string; episodes: number; pr?: number };
  /** When transcripts last reached the transcripts repo. */
  lastExport?: string;
  /** Episodes still to transcribe: not started, queued or transcribing. */
  toTranscribe: number;
  /** Transcribed, waiting to reach the repo or to be read there. */
  waiting: number;
  /** When transcribing should finish at the current rate, roughly. */
  finish?: Date;
  /** Episodes the month's back-catalogue cap still allows, at the average length so far. */
  capLeft?: number;
}

/**
 * A rough pace. Transcriptions are timed by `startedAt` (when the latest one began), which is
 * near enough for a daily rate; the finish date ignores the monthly cap, shown separately.
 */
export function backlogPace(
  rows: PipelineRow[],
  now: Date,
  { usedMinutes, backlogCapMinutes }: { usedMinutes: number; backlogCapMinutes: number },
): BacklogPace {
  const progress = catalogueProgress(rows);
  const records = rows.flatMap(({ record }) => (record ? [record] : []));
  const backlog = records.filter((record) => record.backlog);
  const since = now.getTime() - DAY;

  let transcribedPerDay: number | undefined;
  if (backlog.length) {
    const first = Math.min(...backlog.map((record) => Date.parse(record.startedAt)));
    const window = Math.max(now.getTime() - Math.max(first, since), DAY / 24);
    const finished = rows.filter(
      ({ stage, record }) =>
        record?.backlog &&
        (stage === 'transcribed' || stage === 'reading' || stage === 'done') &&
        Date.parse(record.startedAt) >= now.getTime() - window,
    ).length;
    transcribedPerDay = (finished * DAY) / window;
  }

  const imported = records
    .filter((record) => record.readVia === 'import' && record.readAt)
    .sort((a, b) => b.readAt!.localeCompare(a.readAt!));
  const latest = imported[0];
  // One import stores its reads within moments of each other.
  const batch = latest
    ? imported.filter((record) => Date.parse(latest.readAt!) - Date.parse(record.readAt!) < 600_000)
    : [];

  const exports = records.flatMap((record) => (record.exportedAt ? [record.exportedAt] : []));
  const lengths = records.map((record) => record.audioMinutes).filter((minutes) => minutes > 0);
  const average = lengths.length ? lengths.reduce((a, b) => a + b, 0) / lengths.length : 0;
  const toTranscribe = progress.notStarted + progress.queued + progress.transcribing;

  return {
    transcribedPerDay,
    readLastDay: records.filter((record) => record.readAt && Date.parse(record.readAt) >= since)
      .length,
    ...(latest && {
      lastBatch: {
        at: latest.readAt!,
        episodes: batch.length,
        ...(latest.readsPr && { pr: latest.readsPr }),
      },
    }),
    ...(exports.length && { lastExport: exports.sort().at(-1) }),
    toTranscribe,
    waiting: progress.toExport + progress.toRead,
    ...(transcribedPerDay &&
      toTranscribe && {
        finish: new Date(now.getTime() + (toTranscribe / transcribedPerDay) * DAY),
      }),
    ...(average && {
      capLeft: Math.floor(Math.max(0, backlogCapMinutes - usedMinutes) / average),
    }),
  };
}
