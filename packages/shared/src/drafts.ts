import { z } from 'zod';
import { chainSlug } from './chains.js';

/**
 * Drafts (ADR 0021): the hosts and guests take turns picking from a theme (cookies, the ocean,
 * things to do after Thanksgiving dinner). Sometimes a whole Doughboys Double episode,
 * sometimes a segment of a regular one. The wiki tags their pages [[Category:Draft]].
 */
export function isDraftPage(wikitext: string): boolean {
  return /\[\[\s*Category\s*:\s*Drafts?\s*(\|[^\]]*)?\]\]/i.test(wikitext);
}

/** What Claude reads from a draft page. Field names are the structured-output contract. */
export const draftReadingSchema = z.object({
  /** False when the page has no actual draft board (just a mention). */
  hasDraft: z.boolean(),
  /** What was drafted, short and plain: "Cookies", "Things to do after Thanksgiving dinner". */
  topic: z.string(),
  /** How it ran, in a few words if the page says: "Snake draft, six rounds", "Auction". */
  format: z.string().nullable(),
  drafters: z.array(
    z.object({
      person: z.string(),
      picks: z.array(
        z.object({
          /** 1 for a first-round pick, and so on. */
          round: z.number(),
          item: z.string(),
          /** A short aside from the page, if any: "(#4 overall)", "traded to Mitch". */
          note: z.string().nullable(),
        }),
      ),
    }),
  ),
  /** Who won, if the episode picked a winner (a vote, a judge). Null otherwise. */
  winner: z.string().nullable(),
  /** One or two plain sentences on how it went. */
  summary: z.string(),
});
export type DraftReading = z.infer<typeof draftReadingSchema>;

const draftEpisodeSchema = z.object({
  slug: z.string(),
  title: z.string(),
  number: z.string().optional(),
  series: z.enum(['main', 'double', 'other']),
  releaseDate: z.string().optional(),
});

export const draftSummarySchema = z.object({
  /** URL-safe id from the episode title (titles can hold "?" and "/"). */
  id: z.string(),
  episode: draftEpisodeSchema,
  topic: z.string(),
  drafters: z.array(z.string()),
  winner: z.string().optional(),
});
export type DraftSummary = z.infer<typeof draftSummarySchema>;

export const draftDetailSchema = draftSummarySchema.extend({
  format: z.string().optional(),
  summary: z.string(),
  board: z.array(
    z.object({
      person: z.string(),
      picks: z.array(
        z.object({ round: z.number(), item: z.string(), note: z.string().optional() }),
      ),
    }),
  ),
});
export type DraftDetail = z.infer<typeof draftDetailSchema>;

export const draftId = (episodeSlug: string) => chainSlug(episodeSlug);
