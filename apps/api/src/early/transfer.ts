import { z } from 'zod';
import { audioInsightsSchema, bitSchema, chainSlug } from '@doughboys-app/shared';
import type { EpisodeStore } from '../stores/types.js';
import { readingSchema } from './claude.js';
import { compareScores } from './compare.js';
import { guestsFromTitle } from './read.js';
import {
  transcriptKey,
  type EarlyRecord,
  type EarlyStore,
  type Transcript,
  type TranscriptSource,
} from './types.js';

/**
 * Reading the back catalogue outside Claude's API (ADR 0026): transcripts kept as
 * `transcribed` are exported to a private repo, read there, and the reads imported back.
 * This repo is public, so transcripts never come here.
 */

/** What the export writes for each episode: the transcript and what a reader needs with it. */
export interface ExportedTranscript {
  slug: string;
  title: string;
  number?: string;
  releaseDate?: string;
  guests: string[];
  transcript: Transcript;
}

/** File names for exported transcripts and reads: the transcript's S3 name. */
export const transferName = (slug: string) => `${chainSlug(slug)}.json`;

/** Episodes whose transcripts are waiting to be read outside the API, newest first. */
export async function transcribedEpisodes(deps: {
  early: Pick<EarlyStore, 'all'>;
  episodes: Pick<EpisodeStore, 'getEpisode'>;
}) {
  const slugs = (await deps.early.all())
    .filter((record) => record.status === 'transcribed')
    .map((record) => record.slug);
  const episodes = await Promise.all(slugs.map((slug) => deps.episodes.getEpisode(slug)));
  return episodes
    .filter((episode) => episode !== undefined)
    .sort((a, b) => (b.releaseDate ?? '').localeCompare(a.releaseDate ?? ''));
}

/** Copies the transcripts not exported yet; returns the slugs it wrote. */
export async function exportTranscripts(
  deps: {
    early: Pick<EarlyStore, 'all'>;
    episodes: Pick<EpisodeStore, 'getEpisode'>;
    transcripts: Pick<TranscriptSource, 'get'>;
    /** Already exported (by file name). */
    has: (name: string) => boolean;
    write: (name: string, exported: ExportedTranscript) => Promise<void>;
  },
  limit = Infinity,
) {
  const written: string[] = [];
  for (const episode of await transcribedEpisodes(deps)) {
    if (written.length >= limit) break;
    const name = transferName(episode.slug);
    if (deps.has(name)) continue;
    await deps.write(name, {
      slug: episode.slug,
      title: episode.title,
      ...(episode.number && { number: episode.number }),
      ...(episode.releaseDate && { releaseDate: episode.releaseDate }),
      guests: episode.guests.length ? episode.guests : guestsFromTitle(episode.title),
      transcript: await deps.transcripts.get(transcriptKey(episode.slug)),
    });
    written.push(episode.slug);
  }
  return written;
}

/**
 * A read made outside the API: the episode's slug plus what the API's read returns, and
 * optionally each item's kind and the episode's recurring bits (ADR 0029).
 */
export const outsideReadSchema = readingSchema.extend({
  slug: z.string().min(1),
  items: audioInsightsSchema.shape.items,
  bits: z.array(bitSchema).optional(),
});

export interface ImportResult {
  imported: string[];
  skipped: { file: string; reason: string }[];
}

/**
 * Stores reads made outside the API as finished records. Only episodes kept as `transcribed`
 * take one, so a read through the API is never overwritten; `force` replaces any. Every read is
 * checked against the schema the API's reads use, and compared with the wiki's scores.
 */
export async function importReads(
  deps: { early: Pick<EarlyStore, 'get' | 'put'>; episodes: Pick<EpisodeStore, 'getEpisode'> },
  reads: { file: string; read: unknown }[],
  { now = new Date(), force = false, pr }: { now?: Date; force?: boolean; pr?: number } = {},
): Promise<ImportResult> {
  const result: ImportResult = { imported: [], skipped: [] };
  for (const { file, read } of reads) {
    const parsed = outsideReadSchema.safeParse(read);
    if (!parsed.success) {
      result.skipped.push({ file, reason: `doesn't fit the schema: ${parsed.error.message}` });
      continue;
    }
    const { slug, ratings: raw, items, snackOrWack, scoreChanges, bits } = parsed.data;
    const episode = await deps.episodes.getEpisode(slug);
    if (!episode) {
      result.skipped.push({ file, reason: `no episode "${slug}"` });
      continue;
    }
    const existing = await deps.early.get(slug);
    // A read made here before can be replaced by a newer one (to add kinds and bits); a read
    // through the API only with force.
    const replaceable = existing?.status === 'transcribed' || existing?.readVia === 'import';
    if (!replaceable && !force) {
      result.skipped.push({ file, reason: existing ? `already ${existing.status}` : 'no record' });
      continue;
    }
    const ratings = raw.map((r) => ({ ...r, person: r.person.trim() }));
    const comparison = episode.ratings.length ? compareScores(episode.ratings, ratings) : undefined;
    const {
      error: _error,
      taskArn: _taskArn,
      readsPr: _readsPr,
      ...kept
    } = existing ?? ({} as Partial<EarlyRecord>);
    await deps.early.put({
      attempts: 1,
      startedAt: now.toISOString(),
      audioMinutes: 0,
      ...kept,
      slug,
      status: ratings.length ? 'done' : 'no_scores',
      ratings,
      insights: { items, snackOrWack, scoreChanges, ...(bits && { bits }) },
      readAt: now.toISOString(),
      readVia: 'import',
      ...(pr && { readsPr: pr }),
      ...(comparison && {
        check: `${comparison.found}/${comparison.total} found, ${comparison.exact} exact`,
      }),
    });
    result.imported.push(slug);
  }
  return result;
}

/**
 * Notes, for the admin page, which kept transcripts have reached the transcripts repo: after
 * the export's push, so a failed push marks nothing. Returns the slugs it marked.
 */
export async function markExported(
  early: Pick<EarlyStore, 'get' | 'put'>,
  slugs: string[],
  now = new Date(),
) {
  const marked: string[] = [];
  for (const slug of slugs) {
    const record = await early.get(slug);
    if (record?.status !== 'transcribed' || record.exportedAt) continue;
    await early.put({ ...record, exportedAt: now.toISOString() });
    marked.push(slug);
  }
  return marked;
}
