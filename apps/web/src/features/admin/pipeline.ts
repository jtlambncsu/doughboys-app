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
