import { z } from 'zod';
import {
  ITEM_KIND_LABEL,
  itemKey,
  itemKindSchema,
  itemScore,
  itemSummarySchema,
  summarizeItems,
  type AudioInsights,
  type ItemKind,
} from './audioInsights.js';
import { displayName, episodesByChain } from './chains.js';
import type { EpisodeSummary, Rating } from './episode.js';

/**
 * The menu hall of fame (ADR 0029): the dishes loved and hated most across every chain, from
 * the verdicts read from the audio, and the dishes ordered most, from the wiki's order lists
 * (which cover every episode).
 */

const chainRefSchema = z.object({ slug: z.string(), name: z.string() });

const menuItemSchema = itemSummarySchema.extend({
  chain: chainRefSchema,
  kind: itemKindSchema.optional(),
  /** Episodes with a verdict on it. */
  episodes: z.number(),
  score: z.number(),
});
export type MenuItem = z.infer<typeof menuItemSchema>;

const orderedItemSchema = z.object({
  item: z.string(),
  chain: chainRefSchema,
  /** How many times someone ordered it. */
  orders: z.number(),
  episodes: z.number(),
});
export type OrderedItem = z.infer<typeof orderedItemSchema>;

const menuKindSchema = z.object({
  kind: itemKindSchema,
  label: z.string(),
  items: z.number(),
  best: menuItemSchema.optional(),
  worst: menuItemSchema.optional(),
  /** The best of this kind across every chain (most loved first), and the worst. */
  top: z.array(menuItemSchema),
  bottom: z.array(menuItemSchema),
});
export type MenuKind = z.infer<typeof menuKindSchema>;

export const menuHallOfFameSchema = z.object({
  /** Episodes whose audio has been read for verdicts. */
  readEpisodes: z.number(),
  /** Most loved first, then most hated first; each with at least `MIN_VERDICTS` verdicts. */
  loved: z.array(menuItemSchema),
  hated: z.array(menuItemSchema),
  mostOrdered: z.array(orderedItemSchema),
  kinds: z.array(menuKindSchema),
});
export type MenuHallOfFame = z.infer<typeof menuHallOfFameSchema>;

/** Verdicts an item needs to make the loved or hated lists. */
export const MIN_VERDICTS = 2;

/** "Crunchwrap Supreme (no tomato)" orders count as "Crunchwrap Supreme". */
const cleanOrder = (item: string) =>
  item
    .replace(/\([^)]*\)/g, '')
    .replace(/^\s*(a|an|the|\d+x?|one|two|three)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();

function mostCommon<T>(values: T[]): T | undefined {
  const counts = new Map<T, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
}

export function buildMenuHallOfFame(
  episodes: EpisodeSummary[],
  ratings: Map<string, Rating[]>,
  insights: Map<string, AudioInsights>,
  { top = 15 } = {},
): MenuHallOfFame {
  const items: MenuItem[] = [];
  const ordered: OrderedItem[] = [];
  let readEpisodes = 0;

  for (const [slug, visits] of episodesByChain(episodes)) {
    const chain = { slug, name: displayName(visits) };
    const newestFirst = [...visits].sort((a, b) =>
      (b.releaseDate ?? '').localeCompare(a.releaseDate ?? ''),
    );

    // Verdicts from the audio.
    const verdicts = newestFirst.flatMap((v) => insights.get(v.slug)?.items ?? []);
    readEpisodes += newestFirst.filter((v) => insights.get(v.slug)?.items.length).length;
    const kinds = new Map<string, ItemKind[]>();
    const seenIn = new Map<string, Set<string>>();
    for (const visit of newestFirst) {
      for (const v of insights.get(visit.slug)?.items ?? []) {
        const key = itemKey(v.item);
        if (v.kind) kinds.set(key, [...(kinds.get(key) ?? []), v.kind]);
        seenIn.set(key, (seenIn.get(key) ?? new Set()).add(visit.slug));
      }
    }
    for (const summary of summarizeItems(verdicts)) {
      const key = itemKey(summary.item);
      const kind = mostCommon(kinds.get(key) ?? []);
      items.push({
        ...summary,
        chain,
        ...(kind && { kind }),
        episodes: seenIn.get(key)?.size ?? 1,
        score: itemScore(summary),
      });
    }

    // Orders from the wiki.
    const orders = new Map<string, { names: string[]; episodes: Set<string> }>();
    for (const visit of visits) {
      for (const row of ratings.get(visit.slug) ?? []) {
        for (const raw of row.ordered) {
          const name = cleanOrder(raw);
          const key = itemKey(name);
          if (key.length < 3) continue;
          const entry = orders.get(key) ?? { names: [], episodes: new Set<string>() };
          entry.names.push(name);
          entry.episodes.add(visit.slug);
          orders.set(key, entry);
        }
      }
    }
    for (const entry of orders.values()) {
      ordered.push({
        item: mostCommon(entry.names)!,
        chain,
        orders: entry.names.length,
        episodes: entry.episodes.size,
      });
    }
  }

  const verdictCount = (i: MenuItem) => i.loved + i.liked + i.mixed + i.disliked;
  const tie = (a: MenuItem, b: MenuItem) =>
    verdictCount(b) - verdictCount(a) || a.item.localeCompare(b.item);
  const eligible = items.filter((i) => verdictCount(i) >= MIN_VERDICTS);

  const kinds: MenuKind[] = itemKindSchema.options.flatMap((kind) => {
    const ofKind = eligible.filter((i) => i.kind === kind);
    if (!ofKind.length) return [];
    const top = ofKind.filter((i) => i.score > 0).sort((a, b) => b.score - a.score || tie(a, b));
    const bottom = ofKind.filter((i) => i.score < 0).sort((a, b) => a.score - b.score || tie(a, b));
    const best = top[0];
    const worst = bottom[0];
    return [
      {
        kind,
        label: ITEM_KIND_LABEL[kind],
        items: ofKind.length,
        ...(best && { best }),
        ...(worst && { worst }),
        top: top.slice(0, 5),
        bottom: bottom.slice(0, 3),
      },
    ];
  });

  return {
    readEpisodes,
    loved: eligible
      .filter((i) => i.score > 0)
      .sort((a, b) => b.score - a.score || tie(a, b))
      .slice(0, top),
    hated: eligible
      .filter((i) => i.score < 0)
      .sort((a, b) => a.score - b.score || tie(a, b))
      .slice(0, top),
    mostOrdered: ordered
      .filter((o) => o.orders >= 2)
      .sort(
        (a, b) => b.orders - a.orders || b.episodes - a.episodes || a.item.localeCompare(b.item),
      )
      .slice(0, top),
    kinds,
  };
}
