import { z } from 'zod';

/**
 * More than scores from the same read of an episode's transcript (ADR 0019): how each person
 * felt about each thing they ate, Snack or Wack verdicts, and score changes. Facts and short
 * paraphrases only, never transcript text.
 */
export const verdictSchema = z.enum(['loved', 'liked', 'mixed', 'disliked']);
export type Verdict = z.infer<typeof verdictSchema>;

export const itemVerdictSchema = z.object({
  /** The menu item, by its common name ("Crunchwrap Supreme"). */
  item: z.string(),
  person: z.string(),
  verdict: verdictSchema,
  /** A few words of paraphrase ("too salty", "perfect fries"); empty if none. */
  note: z.string(),
});
export type ItemVerdict = z.infer<typeof itemVerdictSchema>;

/** What kind of dish an item is, for the menu hall of fame (ADR 0029). Outside reads only. */
export const itemKindSchema = z.enum([
  'burger',
  'chicken',
  'pizza',
  'taco_burrito',
  'sandwich',
  'side',
  'appetizer',
  'salad',
  'entree',
  'breakfast',
  'dessert',
  'drink',
  'other',
]);
export type ItemKind = z.infer<typeof itemKindSchema>;

export const ITEM_KIND_LABEL: Record<ItemKind, string> = {
  burger: 'Burgers',
  chicken: 'Chicken',
  pizza: 'Pizza',
  taco_burrito: 'Tacos and burritos',
  sandwich: 'Sandwiches',
  side: 'Fries and sides',
  appetizer: 'Starters',
  salad: 'Salads',
  entree: 'Mains',
  breakfast: 'Breakfast',
  dessert: 'Desserts',
  drink: 'Drinks',
  other: 'Other',
};

/** An item verdict as stored: reads made outside the API also say what kind of dish it is. */
export const storedItemVerdictSchema = itemVerdictSchema.extend({
  kind: itemKindSchema.optional(),
});
export type StoredItemVerdict = z.infer<typeof storedItemVerdictSchema>;

/**
 * One of the show's recurring segments or running jokes heard in an episode, for era changes
 * (ADR 0029): its usual name, a few words of paraphrase, and where it starts.
 */
export const bitSchema = z.object({ name: z.string().min(1), note: z.string(), at: z.string() });
export type Bit = z.infer<typeof bitSchema>;

export const snackOrWackSchema = z.object({
  item: z.string(),
  person: z.string(),
  verdict: z.enum(['snack', 'wack']),
});
export type SnackOrWackVerdict = z.infer<typeof snackOrWackSchema>;

/** Someone changing their score for a restaurant from an earlier episode. */
export const scoreChangeSchema = z.object({
  person: z.string(),
  restaurant: z.string(),
  /** The old score, if they said it. */
  from: z.number().nullable(),
  to: z.number(),
  /** Where in the episode, e.g. "1:42:10". */
  at: z.string(),
});
export type ScoreChange = z.infer<typeof scoreChangeSchema>;

export const audioInsightsSchema = z.object({
  items: z.array(storedItemVerdictSchema),
  snackOrWack: z.array(snackOrWackSchema),
  scoreChanges: z.array(scoreChangeSchema),
  /** Only on reads made outside the API (ADR 0026). */
  bits: z.array(bitSchema).optional(),
});
export type AudioInsights = z.infer<typeof audioInsightsSchema>;

/** One item's reception across every visit we've read, for a chain's "What to order". */
export const itemSummarySchema = z.object({
  item: z.string(),
  loved: z.number(),
  liked: z.number(),
  mixed: z.number(),
  disliked: z.number(),
  /** Short notes, newest first. */
  notes: z.array(z.string()),
});
export type ItemSummary = z.infer<typeof itemSummarySchema>;

/** A score change about a chain, with the episode it happened in. */
export const chainScoreChangeSchema = scoreChangeSchema.extend({
  episode: z.object({ slug: z.string(), title: z.string(), releaseDate: z.string().optional() }),
});
export type ChainScoreChange = z.infer<typeof chainScoreChangeSchema>;

export const itemKey = (item: string) =>
  item
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/s\b/g, '')
    .trim();

/** Loved counts double, disliked costs double; mixed is neutral. */
export const itemScore = (s: ItemSummary) => s.loved * 2 + s.liked - s.disliked * 2;

/**
 * Every item's reception at a chain, from the verdicts of each read episode (newest first),
 * best first. "Crunchwrap Supreme" and "crunchwrap supremes" count as one item.
 */
export function summarizeItems(verdicts: ItemVerdict[]): ItemSummary[] {
  const byItem = new Map<string, ItemSummary & { names: Map<string, number> }>();
  for (const v of verdicts) {
    const key = itemKey(v.item);
    if (!key) continue;
    const summary = byItem.get(key) ?? {
      item: v.item,
      loved: 0,
      liked: 0,
      mixed: 0,
      disliked: 0,
      notes: [],
      names: new Map<string, number>(),
    };
    summary[v.verdict] += 1;
    if (v.note.trim() && summary.notes.length < 3) summary.notes.push(v.note.trim());
    summary.names.set(v.item, (summary.names.get(v.item) ?? 0) + 1);
    byItem.set(key, summary);
  }
  return [...byItem.values()]
    .map(({ names, ...summary }) => ({
      ...summary,
      // The way it's most often written.
      item: [...names].sort((a, b) => b[1] - a[1])[0]![0],
    }))
    .sort((a, b) => itemScore(b) - itemScore(a) || a.item.localeCompare(b.item));
}
