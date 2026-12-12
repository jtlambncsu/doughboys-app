import { z } from 'zod';
import { episodeSummarySchema, type EpisodeSummary, type Rating } from './episode.js';

/**
 * Nick vs. Mitch (ADR 0025): how the two hosts' scores compare, from the rating rows the
 * wiki lists for every episode. Their names vary for jokes ("Tiger Wiger", "Hike Mitchell",
 * 'Mike "Jelly" Mitchell'), so they're matched by surname; shared scores ("Nick & Mitch
 * shared") and other Mitchells (Mrs. Mitchell) are left out.
 */
export type Host = 'nick' | 'mitch';

const SHARED = /shared|&|\band\b|\+|\//i;
const NICK = /\bwi(?:ger|gru|ne-ger)\b/i;
const MITCH = /\bmitch(?:ell)?\b/i;
const NOT_MITCH = /\bmrs\b|corinne/i;

/** Which host a rating row is for, or undefined for a guest or a shared score. */
export function hostOf(person: string): Host | undefined {
  if (SHARED.test(person)) return undefined;
  if (NICK.test(person)) return 'nick';
  if (MITCH.test(person) && !NOT_MITCH.test(person)) return 'mitch';
  return undefined;
}

const hostStatsSchema = z.object({
  /** Mean of every score they gave out of 5. */
  average: z.number().optional(),
  /** How many episodes they scored. */
  scored: z.number(),
  /** How many of those were a perfect 5. */
  fives: z.number(),
});

/** One episode both hosts scored, with the gap between them. */
const matchupSchema = z.object({
  episode: episodeSummarySchema,
  nick: z.number(),
  mitch: z.number(),
  unit: z.string(),
});
export type HostMatchup = z.infer<typeof matchupSchema>;

export const hostComparisonSchema = z.object({
  nick: hostStatsSchema,
  mitch: hostStatsSchema,
  /** Episodes where both gave a score out of 5. */
  together: z.number(),
  nickHigher: z.number(),
  mitchHigher: z.number(),
  same: z.number(),
  /** Biggest gaps each way, biggest first. */
  nickLikedMore: z.array(matchupSchema),
  mitchLikedMore: z.array(matchupSchema),
  /** Their averages by year (episodes both scored), oldest first. */
  byYear: z.array(
    z.object({ year: z.number(), nick: z.number(), mitch: z.number(), together: z.number() }),
  ),
});
export type HostComparison = z.infer<typeof hostComparisonSchema>;

const round = (n: number) => Math.round(n * 100) / 100;
const mean = (values: number[]) =>
  values.length ? round(values.reduce((sum, v) => sum + v, 0) / values.length) : undefined;

/**
 * Each host's score for one episode: the mean of their rows out of 5 (theme months can score
 * on another scale; joke scores above 5 are left out), with the unit.
 */
export function hostScores(ratings: Rating[]) {
  const scores: Partial<Record<Host, { values: number[]; unit: string }>> = {};
  for (const row of ratings) {
    const host = hostOf(row.person);
    if (!host || row.forks === null || row.forks < 0 || row.forks > 5) continue;
    const entry = (scores[host] ??= { values: [], unit: row.unit });
    entry.values.push(row.forks);
  }
  return Object.fromEntries(
    Object.entries(scores).map(([host, s]) => [host, { score: mean(s.values)!, unit: s.unit }]),
  ) as Partial<Record<Host, { score: number; unit: string }>>;
}

/**
 * Compares the hosts across every episode. `ratings` maps an episode's slug to its rating rows.
 * `top` is how many disagreements to list each way.
 */
export function compareHosts(
  episodes: EpisodeSummary[],
  ratings: Map<string, Rating[]>,
  top = 8,
): HostComparison {
  const given: Record<Host, number[]> = { nick: [], mitch: [] };
  const matchups: HostMatchup[] = [];
  for (const episode of episodes) {
    const scores = hostScores(ratings.get(episode.slug) ?? []);
    if (scores.nick) given.nick.push(scores.nick.score);
    if (scores.mitch) given.mitch.push(scores.mitch.score);
    if (scores.nick && scores.mitch) {
      matchups.push({
        episode,
        nick: scores.nick.score,
        mitch: scores.mitch.score,
        unit: scores.nick.unit,
      });
    }
  }

  const stats = (values: number[]) => {
    const average = mean(values);
    return {
      ...(average !== undefined && { average }),
      scored: values.length,
      fives: values.filter((v) => v === 5).length,
    };
  };
  const gap = (m: HostMatchup) => m.nick - m.mitch;
  const newest = (a: HostMatchup, b: HostMatchup) =>
    (b.episode.releaseDate ?? '').localeCompare(a.episode.releaseDate ?? '');

  const years = new Map<number, HostMatchup[]>();
  for (const m of matchups) {
    const year = Number(m.episode.releaseDate?.slice(0, 4));
    if (year) years.set(year, [...(years.get(year) ?? []), m]);
  }

  return {
    nick: stats(given.nick),
    mitch: stats(given.mitch),
    together: matchups.length,
    nickHigher: matchups.filter((m) => gap(m) > 0).length,
    mitchHigher: matchups.filter((m) => gap(m) < 0).length,
    same: matchups.filter((m) => gap(m) === 0).length,
    nickLikedMore: matchups
      .filter((m) => gap(m) > 0)
      .sort((a, b) => gap(b) - gap(a) || newest(a, b))
      .slice(0, top),
    mitchLikedMore: matchups
      .filter((m) => gap(m) < 0)
      .sort((a, b) => gap(a) - gap(b) || newest(a, b))
      .slice(0, top),
    byYear: [...years]
      .sort((a, b) => a[0] - b[0])
      .map(([year, list]) => ({
        year,
        nick: mean(list.map((m) => m.nick))!,
        mitch: mean(list.map((m) => m.mitch))!,
        together: list.length,
      })),
  };
}
