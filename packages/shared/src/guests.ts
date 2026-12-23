import { z } from 'zod';
import {
  episodeSummarySchema,
  type Episode,
  type EpisodeSummary,
  type Rating,
  type Series,
} from './episode.js';
import { averageForks } from './forks.js';
import { verdictSchema, type AudioInsights } from './audioInsights.js';
import { displayName, episodesByChain } from './chains.js';
import { countPlates, plateCountsSchema, plateFor } from './plates.js';

/**
 * The show's guests (ADR 0022). Episodes name them as the wiki writes them, with the fans'
 * flourishes ("Alana Johnston 🔪", "Christine Nangle #NangGang", "Jon \"The LGBTQanon Shaman\"
 * Gabrus"). A guest is identified by a slug of the cleaned name, and everything about them is
 * derived from their episodes; nothing is stored per guest.
 */

/**
 * The crew, not guests: the hosts, and producers who are on nearly every episode (the wiki
 * lists them as guests on many Doubles). Add someone here to leave them off the guest pages.
 */
const NOT_GUESTS = new Set([
  'nick-wiger',
  'mike-mitchell',
  'emma-erdbrink',
  'amelia-marino',
  'casey-donahue', // worked on the show for a while
]);

/**
 * Other spellings of a guest, by `guestId`, mapped to the name to show. Only for real
 * duplicates the wiki spells differently; punctuation and case already match by slug.
 */
export const GUEST_ALIASES: Record<string, string> = {
  'jessica-mckenna': 'Jess McKenna',
  'jeff-dutton': 'Jefferson Dutton',
  'michael-blaiklock': 'Mookie Blaiklock',
  'mooby-blaiklock': 'Mookie Blaiklock',
  'michael-daniel-cassady': 'Michael Cassady',
  'mrs-mitchell': 'Corinne Mitchell',
  'maximilian-mayer': 'Max Mayer',
  'dave-neher': 'David Neher',
  // Theme-month costumes.
  'top-dog-evan-susser': 'Evan Susser',
  'shiver-me-timbers-kalpakis': 'Tim Kalpakis',
  'michael-will-turner-carlson': 'Mike Carlson',
  'bug-mane-bzz-bzz': 'Bug Mane',
};

/** "The Sloppy Boys (Jeff Dutton, …)" is split by the wiki parser into pieces with brackets. */
const pieces = (raw: string) => raw.split(/[()]/);

/** A guest's URL slug: "Jen D'Angelo" -> "jen-dangelo", "Adil & Bilall" -> "adil-and-bilall". */
export function guestId(name: string) {
  return name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '') // accents
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’‘`.]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * A guest as the wiki lists them, cleaned: emoji, hashtags and stray brackets dropped, and a
 * nickname in quotes taken out ("Jackie \"The Jackster\" Johnson"). Undefined for placeholders
 * ("???", "(none)"), the hosts and the producers (`NOT_GUESTS`).
 */
export function cleanGuest(
  raw: string,
): { id: string; name: string; nickname?: string } | undefined {
  const quoted = /\s*["“”]([^"“”]+)["“”]\s*|\s+['‘’]([^'‘’]{3,})['‘’]\s+/.exec(raw);
  const aka = /\s+a\.?k\.?a\.?\s+(.+)$/i.exec(raw);
  const nickname = (quoted?.[1] ?? quoted?.[2] ?? aka?.[1])?.trim();
  const name = (quoted ? raw.replace(quoted[0], ' ') : aka ? raw.slice(0, aka.index) : raw)
    .replace(/#\S+/g, '')
    .replace(/\p{Extended_Pictographic}|\p{Emoji_Modifier}|\u{FE0F}|\u{200D}|[()[\]]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  const slug = guestId(name);
  if (!/[a-z]{2}/.test(slug) || /^(none|unknown|tbd)$/.test(slug) || NOT_GUESTS.has(slug)) {
    return undefined;
  }
  const alias = GUEST_ALIASES[slug];
  const shown = alias ?? name;
  return { id: alias ? guestId(alias) : slug, name: shown, ...(nickname && { nickname }) };
}

/** A guest and their episodes, newest first (the order episodes are given in). */
export interface Guest {
  id: string;
  /** The spelling the episodes use most. */
  name: string;
  nicknames: string[];
  episodes: EpisodeSummary[];
}

/** Each guest once, by `guestId`, from episodes in the order given. */
export function indexGuests(episodes: EpisodeSummary[]): Map<string, Guest> {
  const found = new Map<
    string,
    { names: Map<string, number>; nicknames: Set<string>; episodes: EpisodeSummary[] }
  >();
  for (const episode of episodes) {
    for (const raw of episode.guests.flatMap(pieces)) {
      const guest = cleanGuest(raw);
      if (!guest) continue;
      const entry = found.get(guest.id) ?? {
        names: new Map<string, number>(),
        nicknames: new Set<string>(),
        episodes: [],
      };
      entry.names.set(guest.name, (entry.names.get(guest.name) ?? 0) + 1);
      if (guest.nickname) entry.nicknames.add(guest.nickname);
      if (entry.episodes.at(-1) !== episode) entry.episodes.push(episode);
      found.set(guest.id, entry);
    }
  }
  return new Map(
    [...found].map(([id, entry]) => {
      const [name] = [...entry.names].sort((a, b) => b[1] - a[1])[0]!;
      return [id, { id, name, nicknames: [...entry.nicknames], episodes: entry.episodes }];
    }),
  );
}

const seriesCountsSchema = z.object({ main: z.number(), double: z.number(), other: z.number() });

export const guestSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  nicknames: z.array(z.string()),
  appearances: z.number(),
  series: seriesCountsSchema,
  /** Their first and latest episode's release dates (ISO), when known. */
  first: z.string().optional(),
  latest: z.string().optional(),
  /**
   * How their scores compare with everyone else's on the same episodes: the mean of (their
   * score − the rest of the table's average), and over how many episodes.
   */
  vsTable: z.object({ gap: z.number(), episodes: z.number() }).optional(),
});
export type GuestSummary = z.infer<typeof guestSummarySchema>;

/** One score a guest gave, with the episode and restaurant it was for. */
export const guestScoreSchema = z.object({
  slug: z.string(),
  title: z.string(),
  restaurant: z.string().optional(),
  releaseDate: z.string().optional(),
  forks: z.number().nullable(),
  unit: z.string(),
  raw: z.string(),
});
export type GuestScore = z.infer<typeof guestScoreSchema>;

/** A score a guest gave next to the rest of the table's average for that episode. */
export const hotTakeSchema = guestScoreSchema.extend({
  forks: z.number(),
  table: z.number(),
  diff: z.number(),
});
export type HotTake = z.infer<typeof hotTakeSchema>;

/** A dish a guest gave a verdict on, with where and when. */
export const guestDishSchema = z.object({
  item: z.string(),
  verdict: verdictSchema,
  note: z.string(),
  chain: z.object({ slug: z.string(), name: z.string() }).optional(),
  episode: z.object({ slug: z.string(), title: z.string(), releaseDate: z.string().optional() }),
});
export type GuestDish = z.infer<typeof guestDishSchema>;

/** Every verdict a guest gave, newest first, from their episodes' audio. */
export function guestDishes(
  guestId: string,
  episodes: EpisodeSummary[],
  insights: Map<string, Pick<AudioInsights, 'items'>>,
  allEpisodes: EpisodeSummary[] = episodes,
): GuestDish[] {
  const chainOf = new Map<string, { slug: string; name: string }>();
  for (const [slug, visits] of episodesByChain(allEpisodes)) {
    const name = displayName(visits);
    for (const v of visits) chainOf.set(v.slug, { slug, name });
  }
  return [...episodes]
    .sort((a, b) => (b.releaseDate ?? '').localeCompare(a.releaseDate ?? ''))
    .flatMap((episode) =>
      (insights.get(episode.slug)?.items ?? [])
        .filter((v) => cleanGuest(v.person)?.id === guestId)
        .map((v) => {
          const chain = chainOf.get(episode.slug);
          return {
            item: v.item,
            verdict: v.verdict,
            note: v.note,
            ...(chain && { chain }),
            episode: episodeRef(episode),
          };
        }),
    );
}

const episodeRef = (e: EpisodeSummary) => ({
  slug: e.slug,
  title: e.title,
  ...(e.releaseDate && { releaseDate: e.releaseDate }),
});

export const guestDetailSchema = guestSummarySchema.extend({
  episodes: z.array(episodeSummarySchema),
  /** Their own scores, newest first. */
  scores: z.array(guestScoreSchema),
  /** The mean of their scores on the 0-5 scale. */
  averageGiven: z.number().optional(),
  /** Plates earned on episodes they were on (ADR 0020). */
  plates: plateCountsSchema,
  /** The guests they've shared the most episodes with (two or more). */
  oftenWith: z.array(z.object({ id: z.string(), name: z.string(), count: z.number() })),
  /** Where they disagreed most with the rest of the table (a point or more), biggest first. */
  hotTakes: z.array(hotTakeSchema),
  /** Dishes they gave a verdict on, from the audio (ADR 0034); only while that's public. */
  dishes: z.array(guestDishSchema).optional(),
});
export type GuestDetail = z.infer<typeof guestDetailSchema>;

/** Scores to compare: on the 0-5 scale, and not shared ("Nick & Mitch shared"). */
const comparable = (r: Rating): r is Rating & { forks: number } =>
  r.forks !== null && r.forks >= 0 && r.forks <= 5 && !/shared/i.test(r.person);

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * A guest's score on one episode next to the average of everyone else's scores there (hosts
 * and other guests), or undefined if either is missing.
 */
export function scoreVsTable(guestId: string, ratings: Rating[]) {
  const own = ratings.find((r) => cleanGuest(r.person)?.id === guestId);
  if (!own || !comparable(own)) return undefined;
  const others = ratings
    .filter((r) => r !== own && cleanGuest(r.person)?.id !== guestId)
    .filter(comparable)
    .map((r) => r.forks);
  if (!others.length) return undefined;
  const table = round2(others.reduce((sum, f) => sum + f, 0) / others.length);
  return { rating: own, forks: own.forks, table, diff: round2(own.forks - table) };
}

/** The mean gap between a guest's scores and the table's, across their episodes. */
function vsTable(guest: Guest, ratings: Map<string, Rating[]>) {
  const diffs = guest.episodes.flatMap((e) => {
    const vs = scoreVsTable(guest.id, ratings.get(e.slug) ?? []);
    return vs ? [vs.diff] : [];
  });
  if (!diffs.length) return undefined;
  return {
    gap: round2(diffs.reduce((sum, d) => sum + d, 0) / diffs.length),
    episodes: diffs.length,
  };
}

/** A guest for the list. With every episode's ratings, it also says how they grade. */
export function guestSummary(guest: Guest, ratings?: Map<string, Rating[]>): GuestSummary {
  const series: Record<Series, number> = { main: 0, double: 0, other: 0 };
  for (const episode of guest.episodes) series[episode.series]++;
  const dates = guest.episodes.flatMap((e) => (e.releaseDate ? [e.releaseDate] : [])).sort();
  return {
    id: guest.id,
    name: guest.name,
    nicknames: guest.nicknames,
    appearances: guest.episodes.length,
    series,
    ...(dates[0] && { first: dates[0] }),
    ...(dates.at(-1) && { latest: dates.at(-1) }),
    ...(ratings && withVsTable(guest, ratings)),
  };
}

function withVsTable(guest: Guest, ratings: Map<string, Rating[]>) {
  const result = vsTable(guest, ratings);
  return result && { vsTable: result };
}

/**
 * Everything about a guest: their episodes, the scores they gave (rows of the episodes' rating
 * tables under their name), and who they're often on with. `full` are their episodes with
 * ratings; ones missing from it just have no scores.
 */
export function guestDetail(guest: Guest, full: Episode[]): GuestDetail {
  const bySlug = new Map(full.map((e) => [e.slug, e]));
  const scores: GuestScore[] = [];
  const others = new Map<string, { name: string; count: number }>();
  for (const summary of guest.episodes) {
    const episode = bySlug.get(summary.slug);
    for (const rating of episode?.ratings ?? []) {
      if (cleanGuest(rating.person)?.id !== guest.id) continue;
      scores.push({
        slug: summary.slug,
        title: summary.title,
        ...(summary.restaurant && { restaurant: summary.restaurant }),
        ...(summary.releaseDate && { releaseDate: summary.releaseDate }),
        forks: rating.forks,
        unit: rating.unit,
        raw: rating.raw,
      });
      break;
    }
    const seen = new Set<string>();
    for (const raw of summary.guests.flatMap(pieces)) {
      const other = cleanGuest(raw);
      if (!other || other.id === guest.id || seen.has(other.id)) continue;
      seen.add(other.id);
      const entry = others.get(other.id) ?? { name: other.name, count: 0 };
      entry.count++;
      others.set(other.id, entry);
    }
  }
  const average = averageForks(scores.filter((s) => s.unit !== 'spoons'));
  const ratings = new Map(full.map((e) => [e.slug, e.ratings]));
  const hotTakes: HotTake[] = scores.flatMap((score) => {
    const vs = scoreVsTable(guest.id, ratings.get(score.slug) ?? []);
    return vs && Math.abs(vs.diff) >= 1
      ? [{ ...score, forks: vs.forks, table: vs.table, diff: vs.diff }]
      : [];
  });
  return {
    ...guestSummary(guest, ratings),
    episodes: guest.episodes,
    scores,
    ...(average !== undefined && { averageGiven: average }),
    plates: countPlates(
      guest.episodes.map((e) => ({
        plate: e.plate ?? plateFor(bySlug.get(e.slug)?.ratings ?? []),
      })),
    ),
    oftenWith: [...others]
      .filter(([, o]) => o.count >= 2)
      .sort((a, b) => b[1].count - a[1].count || a[1].name.localeCompare(b[1].name))
      .slice(0, 8)
      .map(([id, o]) => ({ id, ...o })),
    hotTakes: hotTakes
      .sort(
        (a, b) =>
          Math.abs(b.diff) - Math.abs(a.diff) ||
          (b.releaseDate ?? '').localeCompare(a.releaseDate ?? ''),
      )
      .slice(0, 5),
  };
}
