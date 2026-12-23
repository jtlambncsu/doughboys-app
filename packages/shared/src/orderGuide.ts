import { z } from 'zod';
import {
  itemScore,
  itemSummarySchema,
  summarizeItems,
  type AudioInsights,
} from './audioInsights.js';
import { displayName, episodesByChain } from './chains.js';
import type { EpisodeSummary } from './episode.js';
import { cleanGuest } from './guests.js';
import { hostOf } from './hosts.js';

/**
 * Food you can act on (ADR 0032), from the verdicts read from the audio (ADR 0019): what to
 * order (and skip) at every chain, and every Snack or Wack call.
 */

const chainRefSchema = z.object({ slug: z.string(), name: z.string() });

export const orderGuideChainSchema = z.object({
  chain: chainRefSchema,
  /** Visits whose audio has been read. */
  episodes: z.number(),
  /** How many dishes they gave a verdict on. */
  dishes: z.number(),
  /** The best dishes (most loved first) and the ones to skip (worst first). */
  order: z.array(itemSummarySchema),
  skip: z.array(itemSummarySchema),
});
export type OrderGuideChain = z.infer<typeof orderGuideChainSchema>;

/** Every chain with verdicts, the most-read first. */
export function buildOrderGuide(
  episodes: EpisodeSummary[],
  insights: Map<string, AudioInsights>,
): OrderGuideChain[] {
  const guide: OrderGuideChain[] = [];
  for (const [slug, visits] of episodesByChain(episodes)) {
    // Limited-time menus (ADR 0035) can't be ordered any more.
    const read = visits
      .filter((v) => !v.special && insights.get(v.slug)?.items.length)
      .sort((a, b) => (b.releaseDate ?? '').localeCompare(a.releaseDate ?? ''));
    if (!read.length) continue;
    const items = summarizeItems(read.flatMap((v) => insights.get(v.slug)!.items));
    guide.push({
      chain: { slug, name: displayName(visits) },
      episodes: read.length,
      dishes: items.length,
      order: items.filter((i) => itemScore(i) > 0).slice(0, 3),
      skip: items
        .filter((i) => itemScore(i) < 0)
        .reverse()
        .slice(0, 2),
    });
  }
  return guide.sort(
    (a, b) =>
      b.episodes - a.episodes || b.dishes - a.dishes || a.chain.name.localeCompare(b.chain.name),
  );
}

/** "Nick Wiger" for "Tiger Wiger", a guest's usual name, or the name as read. */
export function personName(raw: string): string {
  const host = hostOf(raw);
  if (host === 'nick') return 'Nick Wiger';
  if (host === 'mitch') return 'Mike Mitchell';
  return cleanGuest(raw)?.name ?? raw.trim();
}

const snackCallSchema = z.object({
  item: z.string(),
  person: z.string(),
  verdict: z.enum(['snack', 'wack']),
  episode: z.object({ slug: z.string(), title: z.string(), releaseDate: z.string().optional() }),
  chain: chainRefSchema.optional(),
});
export type SnackCall = z.infer<typeof snackCallSchema>;

export const snackOrWackArchiveSchema = z.object({
  /** Every call, newest episode first. */
  calls: z.array(snackCallSchema),
  /** Each person's tally, most calls first. */
  people: z.array(z.object({ name: z.string(), snack: z.number(), wack: z.number() })),
});
export type SnackOrWackArchive = z.infer<typeof snackOrWackArchiveSchema>;

export function buildSnackOrWack(
  episodes: EpisodeSummary[],
  insights: Map<string, AudioInsights>,
): SnackOrWackArchive {
  const chainOf = new Map<string, { slug: string; name: string }>();
  for (const [slug, visits] of episodesByChain(episodes)) {
    const name = displayName(visits);
    for (const v of visits) chainOf.set(v.slug, { slug, name });
  }
  const calls: SnackCall[] = [];
  const newest = [...episodes].sort((a, b) =>
    (b.releaseDate ?? '').localeCompare(a.releaseDate ?? ''),
  );
  for (const episode of newest) {
    for (const call of insights.get(episode.slug)?.snackOrWack ?? []) {
      const chain = chainOf.get(episode.slug);
      calls.push({
        item: call.item,
        person: personName(call.person),
        verdict: call.verdict,
        episode: {
          slug: episode.slug,
          title: episode.title,
          ...(episode.releaseDate && { releaseDate: episode.releaseDate }),
        },
        ...(chain && { chain }),
      });
    }
  }
  const tally = new Map<string, { snack: number; wack: number }>();
  for (const call of calls) {
    const entry = tally.get(call.person) ?? { snack: 0, wack: 0 };
    entry[call.verdict]++;
    tally.set(call.person, entry);
  }
  return {
    calls,
    people: [...tally]
      .map(([name, t]) => ({ name, ...t }))
      .sort((a, b) => b.snack + b.wack - (a.snack + a.wack) || a.name.localeCompare(b.name)),
  };
}
