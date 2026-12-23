import { z } from 'zod';
import {
  ITEM_KIND_LABEL,
  itemKey,
  itemKindSchema,
  type AudioInsights,
  type ItemKind,
  type Verdict,
} from './audioInsights.js';
import { chainSlug, displayName, episodesByChain } from './chains.js';
import { CUISINE_LABEL, cuisineOf, cuisineSchema, type Cuisine } from './cuisines.js';
import type { EpisodeSummary } from './episode.js';
import { hostOf, type Host } from './hosts.js';
import { personName } from './orderGuide.js';

/**
 * People and their tastes (ADR 0034), from the verdicts read from the audio (ADR 0019): each
 * host's taste profile, the dishes a guest loved and hated, and every score change.
 */

const chainRefSchema = z.object({ slug: z.string(), name: z.string() });
const episodeRefSchema = z.object({
  slug: z.string(),
  title: z.string(),
  releaseDate: z.string().optional(),
});
type EpisodeRef = z.infer<typeof episodeRefSchema>;

const verdictCountsSchema = z.object({
  loved: z.number(),
  liked: z.number(),
  mixed: z.number(),
  disliked: z.number(),
});
type VerdictCounts = z.infer<typeof verdictCountsSchema>;

const emptyCounts = (): VerdictCounts => ({ loved: 0, liked: 0, mixed: 0, disliked: 0 });
const total = (c: VerdictCounts) => c.loved + c.liked + c.mixed + c.disliked;
/** The share of verdicts that were loved or liked, 0–100. */
const likedShare = (c: VerdictCounts) =>
  total(c) ? Math.round(((c.loved + c.liked) / total(c)) * 100) : 0;

/** A dish one host gave a verdict on, at one chain, across visits. */
const tasteDishSchema = z.object({
  item: z.string(),
  chain: chainRefSchema,
  times: z.number(),
  note: z.string(),
});
export type TasteDish = z.infer<typeof tasteDishSchema>;

const hostTasteSchema = z.object({
  host: z.enum(['nick', 'mitch']),
  name: z.string(),
  counts: verdictCountsSchema,
  /** By kind of dish and by food type, each with 3+ verdicts, most liked first. */
  kinds: z.array(
    verdictCountsSchema.extend({ kind: itemKindSchema, label: z.string(), share: z.number() }),
  ),
  foodTypes: z.array(
    verdictCountsSchema.extend({ cuisine: cuisineSchema, label: z.string(), share: z.number() }),
  ),
  /** Dishes they loved, and dishes they disliked, most often first. */
  loved: z.array(tasteDishSchema),
  disliked: z.array(tasteDishSchema),
});
export type HostTaste = z.infer<typeof hostTasteSchema>;

export const tastesSchema = z.object({
  /** Episodes with verdicts read from the audio. */
  readEpisodes: z.number(),
  hosts: z.array(hostTasteSchema),
});
export type Tastes = z.infer<typeof tastesSchema>;

/** Verdicts a kind of dish or food type needs to be shown. */
export const MIN_TASTE_VERDICTS = 3;

const HOST_NAMES: Record<Host, string> = { nick: 'Nick Wiger', mitch: 'Mike Mitchell' };

const newestFirst = <T extends { releaseDate?: string }>(list: T[]) =>
  [...list].sort((a, b) => (b.releaseDate ?? '').localeCompare(a.releaseDate ?? ''));

const ref = (e: EpisodeSummary): EpisodeRef => ({
  slug: e.slug,
  title: e.title,
  ...(e.releaseDate && { releaseDate: e.releaseDate }),
});

/** Each episode's chain, by episode slug. */
export function chainsByEpisode(episodes: EpisodeSummary[]) {
  const chainOf = new Map<string, { slug: string; name: string }>();
  for (const [slug, visits] of episodesByChain(episodes)) {
    const name = displayName(visits);
    for (const v of visits) chainOf.set(v.slug, { slug, name });
  }
  return chainOf;
}

export function buildTastes(
  episodes: EpisodeSummary[],
  insights: Map<string, AudioInsights>,
): Tastes {
  const chainOf = chainsByEpisode(episodes);
  let readEpisodes = 0;
  const hosts = (['nick', 'mitch'] as const).map((host) => {
    const counts = emptyCounts();
    const kinds = new Map<ItemKind, VerdictCounts>();
    const foodTypes = new Map<Cuisine, VerdictCounts>();
    const dishes = new Map<
      string,
      { item: string; chain: { slug: string; name: string }; verdicts: Verdict[]; note: string }
    >();
    for (const episode of newestFirst(episodes)) {
      const read = insights.get(episode.slug);
      if (!read?.items.length) continue;
      if (host === 'nick') readEpisodes++;
      const chain = chainOf.get(episode.slug);
      const cuisine = chain && cuisineOf(chain.slug);
      for (const v of read.items) {
        if (hostOf(v.person) !== host) continue;
        counts[v.verdict]++;
        if (v.kind) {
          const k = kinds.get(v.kind) ?? emptyCounts();
          k[v.verdict]++;
          kinds.set(v.kind, k);
        }
        if (cuisine) {
          const f = foodTypes.get(cuisine) ?? emptyCounts();
          f[v.verdict]++;
          foodTypes.set(cuisine, f);
        }
        if (!chain) continue;
        const key = `${chain.slug}/${itemKey(v.item)}`;
        const dish = dishes.get(key) ?? { item: v.item, chain, verdicts: [], note: '' };
        dish.verdicts.push(v.verdict);
        if (!dish.note && v.note) dish.note = v.note;
        dishes.set(key, dish);
      }
    }
    const pick = (wanted: Verdict) =>
      [...dishes.values()]
        .map((d) => ({
          item: d.item,
          chain: d.chain,
          times: d.verdicts.filter((v) => v === wanted).length,
          note: d.note,
        }))
        .filter((d) => d.times > 0)
        .sort((a, b) => b.times - a.times)
        .slice(0, 8);
    return {
      host,
      name: HOST_NAMES[host],
      counts,
      kinds: [...kinds]
        .filter(([, c]) => total(c) >= MIN_TASTE_VERDICTS)
        .map(([kind, c]) => ({ ...c, kind, label: ITEM_KIND_LABEL[kind], share: likedShare(c) }))
        .sort((a, b) => b.share - a.share || a.label.localeCompare(b.label)),
      foodTypes: [...foodTypes]
        .filter(([, c]) => total(c) >= MIN_TASTE_VERDICTS)
        .map(([cuisine, c]) => ({
          ...c,
          cuisine,
          label: CUISINE_LABEL[cuisine],
          share: likedShare(c),
        }))
        .sort((a, b) => b.share - a.share || a.label.localeCompare(b.label)),
      loved: pick('loved'),
      disliked: pick('disliked'),
    };
  });
  return { readEpisodes, hosts };
}

const scoreChangeEntrySchema = z.object({
  person: z.string(),
  restaurant: z.string(),
  /** The chain's page, when we know the chain. */
  chain: chainRefSchema.optional(),
  from: z.number().nullable(),
  to: z.number(),
  at: z.string(),
  /** The episode it was said in. */
  episode: episodeRefSchema,
});
export type ScoreChangeEntry = z.infer<typeof scoreChangeEntrySchema>;

export const scoreChangesSchema = z.object({
  /** Newest episode first. */
  changes: z.array(scoreChangeEntrySchema),
  /** Each person's changes, most first; up and down only when the old score was said. */
  people: z.array(
    z.object({ name: z.string(), changes: z.number(), up: z.number(), down: z.number() }),
  ),
});
export type ScoreChanges = z.infer<typeof scoreChangesSchema>;

export function buildScoreChanges(
  episodes: EpisodeSummary[],
  insights: Map<string, AudioInsights>,
): ScoreChanges {
  const names = new Map<string, string>();
  for (const [slug, visits] of episodesByChain(episodes)) names.set(slug, displayName(visits));
  const changes: ScoreChangeEntry[] = newestFirst(episodes).flatMap((episode) =>
    (insights.get(episode.slug)?.scoreChanges ?? []).map((c) => {
      const slug = chainSlug(c.restaurant);
      const name = names.get(slug);
      return {
        ...c,
        person: personName(c.person),
        ...(name && { chain: { slug, name } }),
        episode: ref(episode),
      };
    }),
  );
  const tally = new Map<string, { changes: number; up: number; down: number }>();
  for (const c of changes) {
    const t = tally.get(c.person) ?? { changes: 0, up: 0, down: 0 };
    t.changes++;
    if (c.from !== null && c.to > c.from) t.up++;
    if (c.from !== null && c.to < c.from) t.down++;
    tally.set(c.person, t);
  }
  return {
    changes,
    people: [...tally]
      .map(([name, t]) => ({ name, ...t }))
      .sort((a, b) => b.changes - a.changes || a.name.localeCompare(b.name)),
  };
}
