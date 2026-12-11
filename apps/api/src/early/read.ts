import {
  averageForks,
  tineLabel,
  type AudioInsights,
  type EarlyRating,
} from '@doughboys-app/shared';
import type { EpisodeStore } from '../stores/types.js';
import { compareScores } from './compare.js';
import {
  transcriptKey,
  type Alerts,
  type EarlyStore,
  type ScoreReader,
  type TranscriptSource,
} from './types.js';

export interface ReadDeps {
  transcripts: TranscriptSource;
  episodes: EpisodeStore;
  early: EarlyStore;
  reader: ScoreReader;
  alerts: Alerts;
  now?: () => Date;
  /**
   * True: back-catalogue transcripts go to Claude's API like any other. Otherwise (the default)
   * they're kept as `transcribed`, to be read outside the API and imported (ADR 0026). New
   * episodes and test runs are read either way.
   */
  readBacklog?: boolean;
}

/** "with Raina Huang" → ["Raina Huang"]; "with A, B and C" → three names. */
export function guestsFromTitle(title: string): string[] {
  const after = title.split(' with ').slice(1).join(' with ');
  return after
    .split(/,\s*(?:and\s+)?|\s+(?:and|&)\s+/)
    .map((name) => name.replace(/\(.*?\)/g, '').trim())
    .filter(Boolean);
}

const first = (name: string) => name.split(' ')[0];

/** The extra details, for the owner to check by eye (ADR 0019). */
export function insightsText({ items, snackOrWack, scoreChanges }: AudioInsights): string[] {
  const group = <T extends { item: string }>(list: T[]) => {
    const by = new Map<string, T[]>();
    for (const entry of list) by.set(entry.item, [...(by.get(entry.item) ?? []), entry]);
    return [...by];
  };
  const lines: string[] = [];
  if (items.length) {
    lines.push('', 'What they thought of the food:');
    for (const [item, verdicts] of group(items)) {
      const who = verdicts.map(
        (v) => `${first(v.person)} ${v.verdict}${v.note ? ` (${v.note})` : ''}`,
      );
      lines.push(`- ${item}: ${who.join(', ')}`);
    }
  }
  if (snackOrWack.length) {
    lines.push('', 'Snack or Wack:');
    for (const [item, verdicts] of group(snackOrWack)) {
      lines.push(`- ${item}: ${verdicts.map((v) => `${first(v.person)} ${v.verdict}`).join(', ')}`);
    }
  }
  if (scoreChanges.length) {
    lines.push('', 'Score changes:');
    for (const c of scoreChanges) {
      lines.push(`- ${c.person}: ${c.restaurant} ${c.from ?? '?'} → ${c.to} (at ${c.at})`);
    }
  }
  return lines;
}

const scoreText = (r: EarlyRating) =>
  r.forks === null
    ? 'no number'
    : r.unit === 'spoons'
      ? `${r.forks} spoons`
      : `${r.forks} (${tineLabel(r.forks)})`;

/**
 * Runs when the transcriber saves a transcript: Claude reads the scores, they're stored, and
 * the owner gets an email. For test runs on episodes the wiki already covers, the email
 * compares the two instead.
 */
/** Fewer words than this isn't an episode (a 2-hour show has ~20,000); don't ask Claude. */
export const MIN_TRANSCRIPT_WORDS = 1000;

export async function readScores(deps: ReadDeps, key: string) {
  const transcript = await deps.transcripts.get(key);
  const words = transcript.segments.reduce((n, s) => n + s.text.split(/\s+/).length, 0);
  if (words < MIN_TRANSCRIPT_WORDS) {
    throw new Error(
      `The transcript has only ${words} words (${Math.round(transcript.duration / 60)} min of audio): probably not the episode's audio`,
    );
  }
  const episode = await deps.episodes.getEpisode(transcript.slug);
  if (!episode) throw new Error(`No episode ${transcript.slug} for transcript ${key}`);
  const existing = await deps.early.get(episode.slug);

  if (existing?.kind === 'backlog' && !deps.readBacklog) {
    await deps.early.put({ ...existing, status: 'transcribed' });
    return { slug: episode.slug, transcribed: true };
  }

  const guests = episode.guests.length ? episode.guests : guestsFromTitle(episode.title);
  const { ratings, insights } = await deps.reader.read(transcript, {
    title: episode.title,
    guests,
  });
  const comparison = episode.ratings.length ? compareScores(episode.ratings, ratings) : undefined;

  await deps.early.put({
    slug: episode.slug,
    attempts: existing?.attempts ?? 1,
    startedAt: existing?.startedAt ?? new Date(0).toISOString(),
    audioMinutes: existing?.audioMinutes ?? Math.ceil(transcript.duration / 60),
    status: ratings.length ? 'done' : 'no_scores',
    ratings,
    insights,
    readAt: (deps.now?.() ?? new Date()).toISOString(),
    ...(comparison && {
      check: `${comparison.found}/${comparison.total} found, ${comparison.exact} exact`,
    }),
  });

  if (comparison) {
    await deps.alerts.send(
      `Doughboys App early scores test: ${comparison.exact}/${comparison.total} exact`,
      [
        `Test run on "${episode.title}", which the wiki already covers.`,
        `${comparison.found} of ${comparison.total} people found, ${comparison.exact} scores exactly right.`,
        '',
        ...comparison.lines,
        '',
        `Transcribed with ${transcript.model}.`,
        ...insightsText(insights),
      ].join('\n'),
    );
  } else {
    const average = averageForks(ratings);
    await deps.alerts.send(
      `Doughboys App early scores: ${episode.title}`,
      [
        ratings.length
          ? `Read from the audio of "${episode.title}"${average !== undefined ? ` (average ${average})` : ''}:`
          : `No scores were found in "${episode.title}".`,
        '',
        ...ratings.map((r) => `- ${r.person}: ${scoreText(r)}${r.at ? ` at ${r.at}` : ''}`),
        '',
        'These show on the episode page (if early scores are switched on) until the wiki has',
        'the real ones.',
        ...insightsText(insights),
      ].join('\n'),
    );
  }
  return { slug: episode.slug, ratings: ratings.length };
}

/**
 * readScores, but a failure is recorded on the episode (status read_failed, with the error)
 * and emailed, instead of leaving it looking "in progress". The hourly starter retries the
 * reading once from the saved transcript; it never transcribes again because of this.
 */
export async function readScoresOrRecordFailure(deps: ReadDeps, key: string) {
  try {
    return await readScores(deps, key);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Reading ${key} failed`, error);
    const record = (await deps.early.all()).find((r) => transcriptKey(r.slug) === key);
    if (record) await deps.early.put({ ...record, status: 'read_failed', error: message });
    await deps.alerts.send(
      `Doughboys App early scores failed: ${record?.slug ?? key}`,
      [
        `Claude couldn't read the scores from the transcript of "${record?.slug ?? key}".`,
        '',
        `Error: ${message}`,
        '',
        (record?.readAttempts ?? 0) < 2
          ? 'The hourly job will try reading it once more (no new transcription).'
          : "It won't be retried automatically. The transcript is kept in S3.",
      ].join('\n'),
    );
    return { key, error: message };
  }
}
