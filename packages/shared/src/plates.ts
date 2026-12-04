import { z } from 'zod';
import type { Episode, Rating } from './episode.js';

/**
 * The show's honors for a visit (ADR 0020): the Platinum Plate Club when everyone gave
 * 5 forks, the Golden Plate Club when everyone gave 4 or more.
 */
export const plateSchema = z.enum(['platinum', 'golden']);
export type Plate = z.infer<typeof plateSchema>;

export const plateCountsSchema = z.object({ platinum: z.number(), golden: z.number() });
export type PlateCounts = z.infer<typeof plateCountsSchema>;

export const PLATE_LABEL: Record<Plate, string> = {
  platinum: 'Platinum Plate',
  golden: 'Golden Plate',
};

/**
 * The plate an episode earned, from everyone's rating. Forks and a theme's stand-ins for them
 * ("5 Umbrellas") count; ice cream's spoons don't. At least two people need a number, and
 * people without one are left out. One joke score above 5 counts as 5, but when everyone is
 * above 5 the episode used another scale (Grocery Store Month's 10 carts), so no plate.
 */
export function plateFor(ratings: Pick<Rating, 'forks' | 'unit'>[]): Plate | undefined {
  if (ratings.some((r) => r.unit === 'spoons')) return undefined;
  const given = ratings.flatMap((r) => (r.forks === null ? [] : [r.forks]));
  if (given.length < 2 || given.every((f) => f > 5)) return undefined;
  const scores = given.map((f) => Math.min(f, 5));
  if (scores.every((s) => s === 5)) return 'platinum';
  if (scores.every((s) => s >= 4)) return 'golden';
  return undefined;
}

/** How many times each plate was earned. A platinum visit isn't also counted as golden. */
export function countPlates(visits: { plate?: Plate | undefined }[]): PlateCounts {
  return {
    platinum: visits.filter((v) => v.plate === 'platinum').length,
    golden: visits.filter((v) => v.plate === 'golden').length,
  };
}

/** The episode with its plate filled in, if it earned one. */
export function withPlate<T extends Pick<Episode, 'ratings'>>(episode: T): T & { plate?: Plate } {
  const plate = plateFor(episode.ratings);
  return plate ? { ...episode, plate } : episode;
}
