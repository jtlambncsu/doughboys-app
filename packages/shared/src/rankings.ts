import { z } from 'zod';
import { displayName, episodesByChain } from './chains.js';
import { CUISINE_LABEL, cuisineOf } from './cuisines.js';
import type { ChainCategory, ChainInfo, EpisodeSummary, Rating } from './episode.js';
import { cleanGuest } from './guests.js';
import { hostOf, hostScores, type Host } from './hosts.js';

/**
 * Rankings (ADR 0028): the chains each host rates highest and lowest, average scores by food
 * type, and the harshest and kindest people at the table. All from the wiki's rating rows,
 * scores out of 5 only (joke scores and other scales are left out, as on Nick vs. Mitch).
 */

/** How many scored episodes someone needs before they're ranked as a scorer. */
export const MIN_SCORED = 5;

const chainPickSchema = z.object({
  slug: z.string(),
  name: z.string(),
  /** The host's mean score across their visits. */
  average: z.number(),
  visits: z.number(),
});
export type ChainPick = z.infer<typeof chainPickSchema>;

const hostTableSchema = z.object({
  average: z.number().optional(),
  scored: z.number(),
  /** Their favourite and least favourite chains, best first and worst first. */
  top: z.array(chainPickSchema),
  bottom: z.array(chainPickSchema),
});

const foodTypeSchema = z.object({
  /** A cuisine for restaurants, or the chain category for everything else. */
  id: z.string(),
  label: z.string(),
  /** True for restaurants whose food type hasn't been sorted yet. */
  unsorted: z.boolean().optional(),
  chains: z.number(),
  ratedVisits: z.number(),
  /** Mean of the rated visits' overall scores. */
  average: z.number(),
  nick: z.number().optional(),
  mitch: z.number().optional(),
  /** The best chain of this type with two or more rated visits, if any. */
  best: chainPickSchema.optional(),
});
export type FoodType = z.infer<typeof foodTypeSchema>;

const scorerSchema = z.object({
  name: z.string(),
  /** The guest page id, for guests. */
  guestId: z.string().optional(),
  host: z.enum(['nick', 'mitch']).optional(),
  scored: z.number(),
  average: z.number(),
  /** Mean of (their score - everyone else's mean) across their episodes. */
  gap: z.number(),
});
export type Scorer = z.infer<typeof scorerSchema>;

export const rankingsSchema = z.object({
  hosts: z.object({ nick: hostTableSchema, mitch: hostTableSchema }),
  foodTypes: z.array(foodTypeSchema),
  scorers: z.object({
    /** Furthest below the table first. */
    harshest: z.array(scorerSchema),
    /** Furthest above the table first. */
    kindest: z.array(scorerSchema),
  }),
});
export type Rankings = z.infer<typeof rankingsSchema>;

const round = (n: number) => Math.round(n * 100) / 100;
const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;
const outOfFive = (r: Rating): r is Rating & { forks: number } =>
  r.forks !== null && r.forks >= 0 && r.forks <= 5 && r.unit !== 'spoons';

const CATEGORY_LABEL: Record<Exclude<ChainCategory, 'restaurant'>, string> = {
  grocery: 'Grocery stores',
  packaged_food: 'Packaged food',
  produce: 'Produce',
  drink: 'Drinks',
  other: 'Other reviews',
};

/** Who a rating row is for, or undefined for a shared score, a placeholder or the crew. */
function scorerOf(person: string): { key: string; name: string; host?: Host; guestId?: string } {
  const host = hostOf(person);
  if (host) return { key: host, name: host === 'nick' ? 'Nick Wiger' : 'Mike Mitchell', host };
  const guest = /shared|&|\+/i.test(person) ? undefined : cleanGuest(person);
  return guest ? { key: guest.id, name: guest.name, guestId: guest.id } : { key: '', name: person };
}

/**
 * Ranks by the mean pulled one visit toward `prior`, so a single 5 doesn't outrank a 4.9 over
 * five visits; the shown figure stays the plain mean.
 */
function ranked(picks: ChainPick[], prior: number, best: boolean, top: number) {
  const weighted = (p: ChainPick) => (p.average * p.visits + prior) / (p.visits + 1);
  return [...picks]
    .sort((a, b) =>
      best
        ? weighted(b) - weighted(a) || b.visits - a.visits
        : weighted(a) - weighted(b) || b.visits - a.visits,
    )
    .slice(0, top)
    .map((p) => ({ ...p, average: round(p.average) }));
}

export function buildRankings(
  episodes: EpisodeSummary[],
  ratings: Map<string, Rating[]>,
  info: ReadonlyMap<string, ChainInfo> = new Map(),
  { top = 10, minScored = MIN_SCORED } = {},
): Rankings {
  const chains = episodesByChain(episodes);

  // Each host's mean per chain.
  const hostTable = (host: Host) => {
    const picks: ChainPick[] = [];
    const all: number[] = [];
    for (const [slug, visits] of chains) {
      const scores = visits.flatMap((v) => {
        const s = hostScores(ratings.get(v.slug) ?? [])[host];
        return s && s.unit !== 'spoons' ? [s.score] : [];
      });
      if (!scores.length) continue;
      all.push(...scores);
      picks.push({ slug, name: displayName(visits), average: mean(scores), visits: scores.length });
    }
    const prior = all.length ? mean(all) : 3.5;
    return {
      ...(all.length && { average: round(prior) }),
      scored: all.length,
      top: ranked(picks, prior, true, top),
      bottom: ranked(picks, prior, false, top),
    };
  };

  // Rated visits grouped by food type.
  const groups = new Map<
    string,
    { label: string; unsorted?: boolean; chains: Map<string, ChainPick>; visits: number[] }
  >();
  const hostByType = new Map<string, Record<Host, number[]>>();
  for (const [slug, visits] of chains) {
    const name = displayName(visits);
    const known = info.get(name) ?? visits.map((v) => info.get(v.restaurant!)).find(Boolean);
    const category = known?.category ?? 'restaurant';
    const cuisine = category === 'restaurant' ? cuisineOf(slug) : undefined;
    const id = category !== 'restaurant' ? category : (cuisine ?? 'unsorted');
    const label =
      category !== 'restaurant'
        ? CATEGORY_LABEL[category]
        : cuisine
          ? CUISINE_LABEL[cuisine]
          : 'Not sorted yet';
    const rated = visits.filter(
      (v) => v.averageForks !== undefined && v.averageForks <= 5 && !v.special,
    );
    if (!rated.length) continue;
    const group = groups.get(id) ?? {
      label,
      ...(id === 'unsorted' && { unsorted: true }),
      chains: new Map<string, ChainPick>(),
      visits: [] as number[],
    };
    group.visits.push(...rated.map((v) => v.averageForks!));
    group.chains.set(slug, {
      slug,
      name,
      average: mean(rated.map((v) => v.averageForks!)),
      visits: rated.length,
    });
    groups.set(id, group);
    const byHost = hostByType.get(id) ?? { nick: [], mitch: [] };
    for (const v of rated) {
      const s = hostScores(ratings.get(v.slug) ?? []);
      if (s.nick) byHost.nick.push(s.nick.score);
      if (s.mitch) byHost.mitch.push(s.mitch.score);
    }
    hostByType.set(id, byHost);
  }
  const foodTypes: FoodType[] = [...groups].map(([id, g]) => {
    const hosts = hostByType.get(id)!;
    const average = mean(g.visits);
    const best = ranked(
      [...g.chains.values()].filter((c) => c.visits >= 2),
      average,
      true,
      1,
    )[0];
    return {
      id,
      label: g.label,
      ...(g.unsorted && { unsorted: true }),
      chains: g.chains.size,
      ratedVisits: g.visits.length,
      average: round(average),
      ...(hosts.nick.length && { nick: round(mean(hosts.nick)) }),
      ...(hosts.mitch.length && { mitch: round(mean(hosts.mitch)) }),
      ...(best && { best }),
    };
  });
  foodTypes.sort(
    (a, b) =>
      Number(a.unsorted ?? false) - Number(b.unsorted ?? false) ||
      b.average - a.average ||
      a.label.localeCompare(b.label),
  );

  // Everyone's scores next to the rest of the table's, episode by episode.
  const people = new Map<
    string,
    { name: string; host?: Host; guestId?: string; own: number[]; gaps: number[] }
  >();
  for (const episode of episodes) {
    const rows = (ratings.get(episode.slug) ?? []).filter(outOfFive);
    const byPerson = new Map<string, { who: ReturnType<typeof scorerOf>; scores: number[] }>();
    for (const row of rows) {
      const who = scorerOf(row.person);
      if (!who.key) continue;
      const entry = byPerson.get(who.key) ?? { who, scores: [] };
      entry.scores.push(row.forks);
      byPerson.set(who.key, entry);
    }
    if (byPerson.size < 2) continue;
    for (const [key, { who, scores }] of byPerson) {
      const others = [...byPerson].filter(([k]) => k !== key).flatMap(([, e]) => e.scores);
      const own = mean(scores);
      const person = people.get(key) ?? {
        name: who.name,
        ...(who.host && { host: who.host }),
        ...(who.guestId && { guestId: who.guestId }),
        own: [],
        gaps: [],
      };
      person.own.push(own);
      person.gaps.push(own - mean(others));
      people.set(key, person);
    }
  }
  const scorers: Scorer[] = [...people.values()]
    .filter((p) => p.own.length >= minScored)
    .map(({ own, gaps, ...p }) => ({
      ...p,
      scored: own.length,
      average: round(mean(own)),
      gap: round(mean(gaps)),
    }));

  return {
    hosts: { nick: hostTable('nick'), mitch: hostTable('mitch') },
    foodTypes,
    scorers: {
      harshest: scorers
        .filter((s) => s.gap < 0)
        .sort((a, b) => a.gap - b.gap || b.scored - a.scored)
        .slice(0, top),
      kindest: scorers
        .filter((s) => s.gap > 0)
        .sort((a, b) => b.gap - a.gap || b.scored - a.scored)
        .slice(0, top),
    },
  };
}
