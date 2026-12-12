import { z } from 'zod';
import type { AudioInsights } from './audioInsights.js';
import { episodeSummarySchema, type EpisodeSummary, type Rating } from './episode.js';
import { cleanGuest } from './guests.js';
import { hostScores } from './hosts.js';

/**
 * Era changes (ADR 0029): how the show shifted year by year. Scores, plates and guests come
 * from the wiki for every episode; the show's recurring bits come from the episodes whose
 * audio has been read, so those figures cover only part of each year.
 */

/** Bits heard in fewer episodes than this are left off as one-off jokes. */
export const MIN_BIT_EPISODES = 3;

const bitYearSchema = z.object({ name: z.string(), episodes: z.number() });

const eraYearSchema = z.object({
  year: z.number(),
  episodes: z.number(),
  /** Episodes with an overall score out of 5. */
  rated: z.number(),
  average: z.number().optional(),
  nick: z.number().optional(),
  mitch: z.number().optional(),
  /** Share of rated episodes where everyone gave 4 or more (Golden or Platinum Plate). */
  plateShare: z.number().optional(),
  /** Guests per episode, not counting the hosts and producers. */
  guestsPerEpisode: z.number(),
  best: episodeSummarySchema.optional(),
  worst: episodeSummarySchema.optional(),
  /** Episodes whose audio has been read. */
  read: z.number(),
  /** Of those, how many had a Snack or Wack segment. */
  snackOrWack: z.number(),
  bits: z.array(bitYearSchema),
});
export type EraYear = z.infer<typeof eraYearSchema>;

const bitHistorySchema = z.object({
  name: z.string(),
  episodes: z.number(),
  firstYear: z.number(),
  lastYear: z.number(),
});
export type BitHistory = z.infer<typeof bitHistorySchema>;

export const erasSchema = z.object({
  years: z.array(eraYearSchema),
  bits: z.array(bitHistorySchema),
  read: z.number(),
});
export type Eras = z.infer<typeof erasSchema>;

const round = (n: number) => Math.round(n * 100) / 100;
const mean = (values: number[]) =>
  values.length ? round(values.reduce((s, v) => s + v, 0) / values.length) : undefined;

export function buildEras(
  episodes: EpisodeSummary[],
  ratings: Map<string, Rating[]>,
  insights: Map<string, AudioInsights>,
): Eras {
  const byYear = new Map<number, EpisodeSummary[]>();
  for (const e of episodes) {
    const year = Number(e.releaseDate?.slice(0, 4));
    if (!year) continue;
    byYear.set(year, [...(byYear.get(year) ?? []), e]);
  }

  const bitEpisodes = new Map<string, { slugs: Set<string>; years: Set<number> }>();
  const years: EraYear[] = [...byYear]
    .sort((a, b) => a[0] - b[0])
    .map(([year, list]) => {
      const rated = list.filter((e) => e.averageForks !== undefined && e.averageForks <= 5);
      const nick: number[] = [];
      const mitch: number[] = [];
      for (const e of list) {
        const s = hostScores(ratings.get(e.slug) ?? []);
        if (s.nick && s.nick.unit !== 'spoons') nick.push(s.nick.score);
        if (s.mitch && s.mitch.unit !== 'spoons') mitch.push(s.mitch.score);
      }
      const guests = list.map((e) => e.guests.filter((g) => cleanGuest(g)).length);
      const sorted = [...rated].sort((a, b) => b.averageForks! - a.averageForks!);

      const read = list.filter((e) => insights.has(e.slug));
      const counts = new Map<string, number>();
      let snackOrWack = 0;
      for (const e of read) {
        const found = insights.get(e.slug)!;
        const names = new Set((found.bits ?? []).map((b) => b.name));
        if (found.snackOrWack.length || names.has('Snack or Wack')) snackOrWack++;
        for (const name of names) {
          counts.set(name, (counts.get(name) ?? 0) + 1);
          const entry = bitEpisodes.get(name) ?? { slugs: new Set(), years: new Set() };
          entry.slugs.add(e.slug);
          entry.years.add(year);
          bitEpisodes.set(name, entry);
        }
      }
      const plates = rated.filter((e) => e.plate).length;

      return {
        year,
        episodes: list.length,
        rated: rated.length,
        ...(mean(rated.map((e) => e.averageForks!)) !== undefined && {
          average: mean(rated.map((e) => e.averageForks!)),
        }),
        ...(nick.length && { nick: mean(nick) }),
        ...(mitch.length && { mitch: mean(mitch) }),
        ...(rated.length && { plateShare: round(plates / rated.length) }),
        guestsPerEpisode: mean(guests) ?? 0,
        ...(sorted[0] && { best: sorted[0] }),
        ...(sorted.length > 1 && { worst: sorted.at(-1) }),
        read: read.length,
        snackOrWack,
        bits: [...counts]
          .map(([name, n]) => ({ name, episodes: n }))
          .sort((a, b) => b.episodes - a.episodes || a.name.localeCompare(b.name)),
      };
    });

  const kept = new Set(
    [...bitEpisodes].filter(([, e]) => e.slugs.size >= MIN_BIT_EPISODES).map(([name]) => name),
  );
  for (const y of years) y.bits = y.bits.filter((b) => kept.has(b.name));

  return {
    years,
    bits: [...bitEpisodes]
      .filter(([name]) => kept.has(name))
      .map(([name, e]) => ({
        name,
        episodes: e.slugs.size,
        firstYear: Math.min(...e.years),
        lastYear: Math.max(...e.years),
      }))
      .sort((a, b) => b.episodes - a.episodes || a.name.localeCompare(b.name)),
    read: years.reduce((sum, y) => sum + y.read, 0),
  };
}
