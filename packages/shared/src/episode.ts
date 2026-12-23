import { z } from 'zod';
import { earlyRatingSchema, earlyScoresSchema } from './earlyScores.js';
import { tournamentRecordSchema } from './tournaments.js';
import { plateCountsSchema, plateSchema } from './plates.js';
import { audioInsightsSchema, chainScoreChangeSchema, itemSummarySchema } from './audioInsights.js';

/** One person's verdict at the end of an episode: what they ordered and their fork rating. */
export const ratingSchema = z.object({
  person: z.string(),
  /**
   * The number given, or null when the wiki has none (e.g. "-", "N/A"). Usually out of 5, but
   * theme months can use another scale (Grocery Store Month is out of 10 carts).
   */
  forks: z.number().nullable(),
  /**
   * What it was rated in: "forks", "spoons" (ice cream's "Little Pink Spoons"), or a theme's
   * stand-in as the wiki writes it ("jugs", "Harolds", "carts").
   */
  unit: z.string(),
  /** The rating exactly as written on the wiki, e.g. "3.5 forks". */
  raw: z.string(),
  ordered: z.array(z.string()),
});
export type Rating = z.infer<typeof ratingSchema>;

/** Main show, the Doughboys Double premium feed, or anything else (specials, live shows). */
/** A quote, with who said it (or the context the wiki gives). */
export const quoteSchema = z.object({ text: z.string(), author: z.string().optional() });
export type Quote = z.infer<typeof quoteSchema>;

/** The rest of an episode's wiki page. Only on full episodes, not in lists. */
export const episodeDetailsSchema = z.object({
  synopsis: z.string().optional(),
  /** Nick's researched history of the chain that opens most episodes. */
  intro: z.string().optional(),
  quotes: z.array(quoteSchema),
  /** "Roast Spoonman": listeners' roasts of Mitch, the self-appointed Spoonman. */
  roasts: z.array(quoteSchema),
  /** What they tried in the Snack or Wack segment. */
  snackOrWack: z.string().optional(),
  /** Slugs of related episodes that exist in our data. */
  related: z.array(z.string()),
});
export type EpisodeDetails = z.infer<typeof episodeDetailsSchema>;

export const seriesSchema = z.enum(['main', 'double', 'other']);
export type Series = z.infer<typeof seriesSchema>;

export const episodeSchema = z.object({
  /** The wiki page title. Unique, stable and URL-safe once encoded, so it's the id. */
  slug: z.string(),
  title: z.string(),
  /** "3", "464", or a label like "DD" for Doughboys Double. */
  number: z.string().optional(),
  series: seriesSchema,
  /** ISO date, YYYY-MM-DD. */
  releaseDate: z.string().optional(),
  /** The chain or restaurant reviewed, from the wiki's Restaurants list. */
  restaurant: z.string().optional(),
  /**
   * A limited-time tie-in or spin-off visit ("Avengers menu", "In Canada"): listed with the
   * chain, but not in its average, score or plate club (ADR 0035).
   */
  special: z.string().optional(),
  guests: z.array(z.string()),
  ratings: z.array(ratingSchema),
  /**
   * The episode's overall score: the wiki's figure from its Restaurants list when it has one
   * (fans there handle joke scores like "100 forks"), otherwise the mean of the 0-5 ratings.
   */
  averageForks: z.number().optional(),
  /** Missing for episodes known only from the podcast feed so far. */
  wikiUrl: z.url().optional(),
  /**
   * Where the episode came from: the fan wiki (the default), or the official podcast feed
   * for new episodes the wiki hasn't covered yet. Those have no ratings until it does.
   */
  source: z.enum(['wiki', 'feed']).optional(),
  details: episodeDetailsSchema.optional(),
  /** Scores read from the audio, until the wiki has the real ones (ADR 0016). Full episodes only. */
  early: earlyScoresSchema.optional(),
  /** The early scores' average, for lists. */
  earlyForks: z.number().optional(),
  /**
   * On episodes the wiki has scored: people the audio heard give a score whom the wiki doesn't
   * list (often the producers in the room). Shown alongside, never in the averages.
   */
  alsoFromAudio: z.array(earlyRatingSchema).optional(),
  /** What they thought of the food, Snack or Wack, score changes, read from the audio (ADR 0019). */
  audioInsights: audioInsightsSchema.optional(),
  /** The draft board for this episode, if it had a draft (ADR 0021). */
  draft: z.object({ id: z.string(), topic: z.string() }).optional(),
  /** The plate club this visit earned (ADR 0020), worked out from `ratings` when served. */
  plate: plateSchema.optional(),
});
export type Episode = z.infer<typeof episodeSchema>;

/** A list item: no per-person orders or page details, to keep the list response small. */
export type EpisodeSummary = Omit<
  Episode,
  'ratings' | 'details' | 'early' | 'alsoFromAudio' | 'audioInsights'
>;
export const episodeSummarySchema = episodeSchema.omit({
  ratings: true,
  details: true,
  early: true,
  alsoFromAudio: true,
  audioInsights: true,
});

/** One row of the leaderboard. */
/** What kind of place a "restaurant" from the wiki is. Some reviews aren't of restaurants. */
export const chainCategorySchema = z.enum([
  'restaurant',
  'grocery',
  'packaged_food',
  'produce',
  'drink',
  'other',
]);
export type ChainCategory = z.infer<typeof chainCategorySchema>;

/** What we know about a chain beyond the wiki: its kind and its website (for the logo). */
export const chainInfoSchema = z.object({
  name: z.string(),
  category: chainCategorySchema,
  /** The chain's main website, like "tacobell.com", or null when there isn't a clear one. */
  domain: z.string().nullable(),
});
export type ChainInfo = z.infer<typeof chainInfoSchema>;

export const chainSchema = z.object({
  /** URL-safe id, shared by spelling variants of the same name (see `chainSlug`). */
  slug: z.string(),
  name: z.string(),
  averageForks: z.number(),
  /** Every episode that reviewed it, rated or not. */
  visits: z.number(),
  /** The episodes whose scores make up `averageForks`. */
  ratedVisits: z.number(),
  latestEpisode: z.string(),
  /** Unknown until it has been classified. */
  category: chainCategorySchema.optional(),
  domain: z.string().optional(),
  /**
   * What the leaderboard ranks by (ADR 0020): the average pulled toward the overall average
   * until a chain has a few visits, so one great trip doesn't outrank a track record.
   */
  score: z.number(),
  /** How many visits earned each plate (ADR 0020). */
  plates: plateCountsSchema,
  /** The plate club it's in now, from its most recent rated visit. */
  club: plateSchema.optional(),
  /** Fans' score (ADR 0010). Present once anyone has rated; average null under 3 ratings. */
  audience: z.object({ average: z.number().nullable(), count: z.number() }).optional(),
});
export type Chain = z.infer<typeof chainSchema>;

/** A chain's page: its summary plus every episode that featured it, oldest first. */
export const chainDetailSchema = z.object({
  slug: z.string(),
  name: z.string(),
  category: chainCategorySchema.optional(),
  domain: z.string().optional(),
  /** Missing when no visit has a score. */
  averageForks: z.number().optional(),
  visits: z.number(),
  ratedVisits: z.number(),
  episodes: z.array(episodeSchema),
  plates: plateCountsSchema.optional(),
  club: plateSchema.optional(),
  /** How it did in the March tournaments it played in (ADR 0017). */
  tournaments: z.array(tournamentRecordSchema).optional(),
  /** Every item's reception across visits read from the audio, best first (ADR 0019). */
  whatToOrder: z.array(itemSummarySchema).optional(),
  /** Score changes about this chain, from any episode's audio (ADR 0019). */
  scoreChanges: z.array(chainScoreChangeSchema).optional(),
});
// Fans' ratings for a chain come from their own endpoint (GET /api/chains/:slug/ratings).
export type ChainDetail = z.infer<typeof chainDetailSchema>;

export function seriesFor(number: string | undefined): Series {
  if (number && /^\d+$/.test(number)) return 'main';
  if (number?.toUpperCase() === 'DD') return 'double';
  return 'other';
}
