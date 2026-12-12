import type { FeedSource } from '../feed/feed.js';
import type { EpisodeStore } from '../stores/types.js';
import {
  transcriptKey,
  type Alerts,
  type EarlyRecord,
  type EarlyStore,
  type ReadTrigger,
  type TranscriptionRunner,
  type TranscriptSource,
} from './types.js';

/** Only recent episodes are picked up on their own; older ones need an explicit test run. */
const RECENT_DAYS = 21;
/** A transcription still "running" after this long is assumed lost (e.g. a Spot interruption). */
const STALE_MS = 6 * 60 * 60 * 1000;
const MAX_ATTEMPTS = 3;
/**
 * Rounds of MAX_ATTEMPTS before an episode is left failed for good: after the first gives up,
 * the next run tries once more on regular capacity, with the feed's current audio link.
 */
const MAX_ROUNDS = 2;
/** Reading from a saved transcript, for when Claude's step failed or never finished. */
const MAX_READS = 2;
const READ_STALE_MS = 60 * 60 * 1000;
/** Assumed length when the feed doesn't say: the long end of a real episode. */
const DEFAULT_MINUTES = 200;

export interface StartDeps {
  episodes: EpisodeStore;
  feed: FeedSource;
  early: EarlyStore;
  runner: TranscriptionRunner;
  alerts: Alerts;
  transcripts: Pick<TranscriptSource, 'exists'>;
  reader: ReadTrigger;
}

export interface StartOptions {
  /** Audio minutes allowed per calendar month (UTC), across all runs. */
  capMinutes: number;
  /**
   * Of the cap, minutes only new episodes may use: test runs on episodes the wiki already
   * scored stop at capMinutes - reserveMinutes, so they can't crowd out a new release.
   */
  reserveMinutes?: number;
  /**
   * Transcriptions running at once. One fits any account's Fargate allowance; more need a
   * larger Fargate Spot vCPU quota (4 vCPUs each, shared with the owner's other apps).
   */
  maxRunning?: number;
  /**
   * The back catalogue (ADR 0026): also queue every past main-show episode that has no record
   * yet, scored or not. They wait behind new episodes and test runs, newest first, and like
   * test runs they leave the reserve for new episodes.
   */
  backlog?: boolean;
  /** Test runs: queue these episode numbers, even if the wiki already has their scores. */
  numbers?: string[];
  /** With `numbers`: queue them again even if already done. */
  force?: boolean;
  now?: Date;
}

export interface StartResult {
  queued: string[];
  started: string[];
  /** Transcribed already; only the reading step was run again. */
  reread: string[];
  /** Transcriptions whose task stopped without a transcript; queued again. */
  lost: string[];
  /** Given up on earlier; queued for one more round on regular capacity. */
  retried: string[];
  skipped: { slug: string; reason: string }[];
}

const isFresh = (record: EarlyRecord, now: Date) =>
  now.getTime() - Date.parse(record.startedAt) < STALE_MS;

/**
 * Runs every 5 minutes (ADR 0016, 0026). First it queues episodes that need early scores: new main-show
 * episodes the wiki hasn't scored, released in the last few weeks, plus any test-run numbers.
 * Then it starts queued ones while fewer than `maxRunning` are transcribing: unscored episodes
 * first, so a test run never holds up a new episode. Each start first
 * claims the episode's audio minutes against the monthly cap, so the bill has a hard ceiling;
 * hitting it emails the owner.
 */
export async function startTranscriptions(
  deps: StartDeps,
  {
    capMinutes,
    reserveMinutes = 0,
    maxRunning = 1,
    backlog = false,
    numbers,
    force = false,
    now = new Date(),
  }: StartOptions,
): Promise<StartResult> {
  const result: StartResult = {
    queued: [],
    started: [],
    reread: [],
    lost: [],
    retried: [],
    skipped: [],
  };
  const skip = (slug: string, reason: string) => result.skipped.push({ slug, reason });

  // --- Queue what needs doing. ---
  const feed = new Map((await deps.feed.episodes()).map((item) => [item.number, item]));
  const recentSince = new Date(now.getTime() - RECENT_DAYS * 86_400_000).toISOString().slice(0, 10);
  const episodes = await deps.episodes.listEpisodes();
  // Episodes the wiki has scored only matter for test runs, so they wait their turn.
  const scored = new Set(episodes.filter((e) => e.averageForks !== undefined).map((e) => e.slug));
  const isNew = (episode: (typeof episodes)[number]) =>
    episode.series === 'main' &&
    episode.averageForks === undefined &&
    (episode.releaseDate ?? '') >= recentSince;
  const wanted = episodes.filter((episode) =>
    numbers
      ? episode.series === 'main' && numbers.includes(episode.number ?? '')
      : isNew(episode) || (backlog && episode.series === 'main' && Boolean(episode.number)),
  );
  const releaseDates = new Map(episodes.map((e) => [e.slug, e.releaseDate ?? '']));
  const records = new Map((await deps.early.all()).map((r) => [r.slug, r]));
  for (const episode of wanted) {
    const existing = records.get(episode.slug);
    const busy = existing?.status === 'transcribing' && isFresh(existing, now);
    if (existing && !(numbers && force && !busy)) continue;
    const item = feed.get(episode.number ?? '');
    if (!item?.audioUrl) {
      skip(episode.slug, 'no audio in the feed');
      continue;
    }
    const record: EarlyRecord = {
      slug: episode.slug,
      status: 'queued',
      attempts: 0,
      startedAt: now.toISOString(),
      audioMinutes: Math.ceil((item.durationSeconds ?? DEFAULT_MINUTES * 60) / 60),
      audioUrl: item.audioUrl,
      // A back-catalogue episode queued again (e.g. a failed one from the admin page) stays
      // back catalogue, so it's still read outside Claude's API.
      ...((existing?.kind === 'backlog' || (!numbers && !isNew(episode))) && {
        kind: 'backlog' as const,
      }),
      ...(existing?.capacity && { capacity: existing.capacity }),
    };
    await deps.early.put(record);
    records.set(record.slug, record);
    result.queued.push(record.slug);
  }

  // --- Ask ECS about running transcriptions. One that stopped without saving a transcript is
  // queued again now instead of hours later: on regular capacity if Spot was the trouble, and
  // with its minutes given back if its container never even started.
  const gaveUp: string[] = [];
  const watched = [...records.values()].filter((r) => r.status === 'transcribing' && r.taskArn);
  const states = watched.length ? await deps.runner.check(watched.map((r) => r.taskArn!)) : [];
  for (const state of states) {
    const record = watched.find((r) => r.taskArn === state.arn);
    if (!record || !state.stopped) continue;
    if (await deps.transcripts.exists(transcriptKey(record.slug))) continue; // it finished
    if (!state.started && record.claimedMonth) {
      await deps.early.releaseMinutes(record.claimedMonth, record.audioMinutes);
    }
    const spotTrouble = !state.started || /spot|capacity|interrupt/i.test(state.reason ?? '');
    const { taskArn: _taskArn, claimedMonth: _claimedMonth, ...rest } = record;
    const updated: EarlyRecord = {
      ...rest,
      status: record.attempts >= MAX_ATTEMPTS ? 'transcribe_failed' : 'queued',
      capacity: spotTrouble ? 'regular' : (record.capacity ?? 'spot'),
      error: `Transcription stopped early: ${state.reason ?? 'no reason given'}`,
    };
    await deps.early.put(updated);
    records.set(record.slug, updated);
    if (updated.status === 'transcribe_failed') gaveUp.push(record.slug);
    else result.lost.push(record.slug);
  }

  // --- Lost or failed after transcribing? Read the saved transcript again; never re-transcribe.
  for (const record of [...records.values()]) {
    const lostTranscribing = record.status === 'transcribing' && !isFresh(record, now);
    const lostReading =
      record.status === 'reading' && now.getTime() - Date.parse(record.startedAt) > READ_STALE_MS;
    if (!(lostTranscribing || lostReading || record.status === 'read_failed')) continue;
    if ((record.readAttempts ?? 0) >= MAX_READS) continue;
    if (!(await deps.transcripts.exists(transcriptKey(record.slug)))) continue;
    await deps.reader.reread(record.slug);
    const updated: EarlyRecord = {
      ...record,
      status: 'reading',
      readAttempts: (record.readAttempts ?? 0) + 1,
      startedAt: now.toISOString(),
    };
    await deps.early.put(updated);
    records.set(record.slug, updated);
    result.reread.push(record.slug);
  }

  // --- Out of attempts with nothing saved: give up, and say so. ---
  for (const record of [...records.values()]) {
    if (record.status !== 'transcribing' || isFresh(record, now)) continue;
    if (record.attempts < MAX_ATTEMPTS) continue;
    if (await deps.transcripts.exists(transcriptKey(record.slug))) continue;
    const failed: EarlyRecord = {
      ...record,
      status: 'transcribe_failed',
      error: `Transcription didn't finish after ${record.attempts} attempts`,
    };
    await deps.early.put(failed);
    records.set(record.slug, failed);
    gaveUp.push(record.slug);
  }
  // --- Given up on in an earlier run? One more round, on regular capacity (no Spot
  // interruptions) and with the feed's current audio link, in case the old one went stale.
  const numberOf = new Map(episodes.map((e) => [e.slug, e.number ?? '']));
  for (const record of [...records.values()]) {
    if (record.status !== 'transcribe_failed' || gaveUp.includes(record.slug)) continue;
    if ((record.rounds ?? 1) >= MAX_ROUNDS) continue;
    const audioUrl = feed.get(numberOf.get(record.slug) ?? '')?.audioUrl ?? record.audioUrl;
    if (!audioUrl) continue;
    const { taskArn: _taskArn, claimedMonth: _claimedMonth, ...rest } = record;
    const again: EarlyRecord = {
      ...rest,
      status: 'queued',
      attempts: 0,
      rounds: (record.rounds ?? 1) + 1,
      capacity: 'regular',
      audioUrl,
      startedAt: now.toISOString(),
    };
    await deps.early.put(again);
    records.set(record.slug, again);
    result.retried.push(record.slug);
  }

  if (gaveUp.length) {
    const final = gaveUp.filter((slug) => (records.get(slug)?.rounds ?? 1) >= MAX_ROUNDS);
    await deps.alerts.send(
      'Doughboys App: early scores gave up on an episode',
      [
        `Transcription didn't finish after ${MAX_ATTEMPTS} attempts for:`,
        ...gaveUp.map((slug) => `- ${slug}${final.includes(slug) ? ' (for good)' : ''}`),
        '',
        ...(final.length < gaveUp.length
          ? ['Those not marked "for good" get one more round on regular capacity next run.', '']
          : []),
        'See the transcriber logs (docs/DEPLOYMENT.md, "Early scores"). After a fix, queue them',
        'again with a forced test run of their episode numbers.',
      ].join('\n'),
    );
  }

  // --- Start queued ones (and retry lost ones) while there's room. ---
  const all = [...records.values()];
  let running = all.filter((r) => r.status === 'transcribing' && isFresh(r, now)).length;
  const ready = all
    .filter(
      (r) =>
        r.status === 'queued' ||
        (r.status === 'transcribing' && !isFresh(r, now) && r.attempts < MAX_ATTEMPTS),
    )
    // New episodes first, then test runs, then the back catalogue (newest first).
    .sort(
      (a, b) =>
        Number(a.kind === 'backlog') - Number(b.kind === 'backlog') ||
        (a.kind === 'backlog'
          ? (releaseDates.get(b.slug) ?? '').localeCompare(releaseDates.get(a.slug) ?? '')
          : Number(scored.has(a.slug)) - Number(scored.has(b.slug)) ||
            a.startedAt.localeCompare(b.startedAt)),
    );
  const month = now.toISOString().slice(0, 7);
  const capped: string[] = [];

  for (const record of ready) {
    if (running >= maxRunning) break;
    if (!record.audioUrl) {
      skip(record.slug, 'no audio url');
      continue;
    }
    // Test runs (episodes the wiki scored) and the back catalogue leave the reserve for new
    // episodes.
    const limit =
      scored.has(record.slug) || record.kind === 'backlog'
        ? capMinutes - reserveMinutes
        : capMinutes;
    if (!(await deps.early.claimMinutes(month, record.audioMinutes, limit))) {
      capped.push(record.slug);
      continue;
    }
    let taskArn: string;
    try {
      ({ taskArn } = await deps.runner.start({
        slug: record.slug,
        audioUrl: record.audioUrl,
        outputKey: transcriptKey(record.slug),
        capacity: record.capacity ?? 'spot',
      }));
    } catch (error) {
      // Couldn't start (e.g. no Spot capacity right now): give the minutes back, try later.
      await deps.early.releaseMinutes(month, record.audioMinutes);
      skip(record.slug, `couldn't start: ${(error as Error).message}`);
      continue;
    }
    await deps.early.put({
      ...record,
      status: 'transcribing',
      attempts: record.attempts + 1,
      startedAt: now.toISOString(),
      taskArn,
      claimedMonth: month,
    });
    running += 1;
    result.started.push(record.slug);
  }

  if (capped.length) {
    for (const slug of capped) skip(slug, 'monthly cap reached');
    // Email once a day at most: only from the first run in the 16:00 UTC hour (runs are 5 minutes apart).
    if (now.getUTCHours() === 16 && now.getUTCMinutes() < 5) {
      await deps.alerts.send(
        'Doughboys App: early scores paused for the month',
        [
          `This month's audio cap (${Math.round(capMinutes / 60)} hours) was reached, so these`,
          'episodes are waiting. They start next month if still unscored, or raise',
          'EARLY_AUDIO_CAP_HOURS (see docs/DEPLOYMENT.md).',
          '',
          ...capped.map((slug) => `- ${slug}`),
        ].join('\n'),
      );
    }
  }
  return result;
}
