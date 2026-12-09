import { z } from 'zod';
import { episodeSummarySchema, type EpisodeSummary, type Rating } from './episode.js';
import { isForks } from './forks.js';

/**
 * Theme months and weeks (ADR 0024): runs of episodes with a shared title prefix, like
 * "Drac-Dough-Ber-Fang 🧛: …" or "Love Week ❤️: …", often scored in a joke unit instead of
 * forks. The wiki has a category per theme but nothing that lists them, so they're kept by
 * hand here, like the tournaments. Add each new one; March tournaments live in
 * `tournaments.ts`, not here.
 */
export interface ThemeDef {
  slug: string;
  name: string;
  emoji?: string;
  /** Matches the start of its episodes' titles. */
  titlePattern: RegExp;
}

export const THEMES: ThemeDef[] = [
  {
    slug: 'rockdoughberfest-2015',
    name: 'Rockdoughberfest',
    emoji: '🎸',
    titlePattern: /^Rockdoughberfest\b/,
  },
  {
    slug: 'doughlympics-2016',
    name: '2016 Doughlympics',
    emoji: '🥇',
    titlePattern: /^2016 Doughlympics\b/,
  },
  {
    slug: 'rocklobsterfest-2016',
    name: 'Rocklobsterfest',
    emoji: '🦞',
    titlePattern: /^Rocklobsterfest\b/,
  },
  {
    slug: 'jockdoughberfest-2017',
    name: 'Jockdoughberfest',
    emoji: '🏈',
    titlePattern: /^Jockdoughberfest\b/,
  },
  {
    slug: 'octdoughberblessed-2018',
    name: 'Octdoughberblessed',
    emoji: '🙏',
    titlePattern: /^Octdoughberblessed\b/,
  },
  { slug: 'may-ow-2019', name: 'May-ow', emoji: '😸', titlePattern: /^May-ow\b/ },
  { slug: 'shaq-week-2019', name: 'Shaq Week', emoji: '🏀', titlePattern: /^Shaq Week\b/ },
  { slug: 'the-ate-tl-2019', name: 'The Ate-TL', emoji: '🍑', titlePattern: /^The Ate-TL\b/ },
  {
    slug: 'tombstone-week-2020',
    name: 'Tombstone Week',
    emoji: '🪦',
    titlePattern: /^Tombstone Week\b/,
  },
  {
    slug: 'topical-freeze-2020',
    name: 'Topical Freeze',
    emoji: '🥶',
    titlePattern: /^Topical Freeze\b/,
  },
  {
    slug: 'grocery-store-month-2020',
    name: "Friendly Green Grocer Mitch's Grocery Store Month",
    emoji: '🛒',
    titlePattern: /^Friendly Green Grocer\b/,
  },
  {
    slug: 'rockaroundtheclockdoughberfest-2020',
    name: 'Rockaroundtheclockdoughberfest',
    emoji: '🕰️',
    titlePattern: /^Rockaroundtheclockdoughberfest\b/,
  },
  {
    slug: 'dogdoughbarkfest-2021',
    name: 'Dogdoughbarkfest',
    emoji: '🐶',
    titlePattern: /^Dogdoughbarkfest\b/,
  },
  { slug: 'gru-week-2022', name: 'Gru Week', emoji: '🍌', titlePattern: /^Gru Week\b/ },
  {
    slug: 'yarrrctdoughbarrrchest-2022',
    name: 'Yarrrctdoughbarrrchest',
    emoji: '🏴‍☠️',
    // Two of its episodes are spelled "Yarrrdoughbarrrchest".
    titlePattern: /^Yarrr(?:ct)?doughbarrrchest\b/,
  },
  { slug: 'love-week', name: 'Love Week', emoji: '❤️', titlePattern: /^Love Week\b/ },
  { slug: 'maynk-2023', name: 'Maynk', emoji: '🥩', titlePattern: /^Maynk:/ },
  {
    slug: 'shockdoughbooerdeath-2023',
    name: 'Shockdoughbooerdeath',
    emoji: '💀',
    titlePattern: /^Shockdoughbooerdeath\b/,
  },
  { slug: 'maynk-2-2024', name: 'Maynk 2', emoji: '🥩', titlePattern: /^Maynk 2:/ },
  {
    slug: 'garden-of-eatin-2024',
    name: "Garden of Eatin'",
    emoji: '🌱',
    titlePattern: /^Garden of Eatin['’]/,
  },
  { slug: 'toront-dough-2024', name: 'Toront-Dough', emoji: '🍁', titlePattern: /^Toront-Dough\b/ },
  { slug: 'maynk-3-2025', name: 'Maynk 3', emoji: '🥩', titlePattern: /^Maynk 3:/ },
  {
    slug: 'twisted-monthal-2025',
    name: 'Twisted Monthal',
    emoji: '🤡',
    titlePattern: /^Twisted Monthal\b/,
  },
  {
    slug: 'crock-dough-burn-pho-est-2025',
    name: 'Crock-Dough-Burn-Pho-Est',
    emoji: '🐊',
    titlePattern: /^Crock-Dough-Burn-Pho-Est\b/,
  },
  {
    slug: 'zach-cherry-week-2025',
    name: 'Zach Cherry Week',
    emoji: '🍒',
    titlePattern: /^Zach Cherry Week\b/,
  },
  { slug: 'maynk-4-2026', name: 'Maynk 4', emoji: '🥩', titlePattern: /^Maynk 4:/ },
  {
    slug: 'drac-dough-ber-fang-2026',
    name: 'Drac-Dough-Ber-Fang',
    emoji: '🧛',
    titlePattern: /^Drac-Dough-Ber-Fang\b/,
  },
];

/** The theme an episode belongs to, from its title. */
export function themeOf(title: string): ThemeDef | undefined {
  return THEMES.find((t) => t.titlePattern.test(title));
}

/**
 * The part of a theme episode's title after the theme's name and emoji, e.g. "Krispy Kreme
 * with Lauren Lapkus" from "Drac-Dough-Ber-Fang 🧛: Krispy Kreme with Lauren Lapkus".
 */
export function titleWithoutTheme(title: string, theme: ThemeDef): string {
  const match = theme.titlePattern.exec(title);
  if (!match) return title;
  const rest = title.slice(match.index + match[0].length);
  const colon = rest.indexOf(':');
  return (colon >= 0 ? rest.slice(colon + 1) : rest).trim() || title;
}

/** A unit a theme scored in instead of forks, with how often and an example as written. */
export const themeUnitSchema = z.object({
  unit: z.string(),
  scores: z.number(),
  example: z.string(),
});
export type ThemeUnit = z.infer<typeof themeUnitSchema>;

export const themeSummarySchema = z.object({
  slug: z.string(),
  name: z.string(),
  emoji: z.string().optional(),
  episodeCount: z.number(),
  /** Release dates (ISO) of its first and latest episodes. */
  first: z.string().optional(),
  latest: z.string().optional(),
  /** The joke units it scored in instead of forks, most used first. */
  units: z.array(themeUnitSchema),
  /** The mean of its scores out of 5, in any unit (visits on another scale are left out). */
  averageScore: z.number().optional(),
});
export type ThemeSummary = z.infer<typeof themeSummarySchema>;

export const themeDetailSchema = themeSummarySchema.extend({
  /** Oldest first, as the theme ran. */
  episodes: z.array(
    episodeSummarySchema.extend({
      /** The title without the theme's prefix. */
      shortTitle: z.string(),
      /** The mean of its scores out of 5, in any unit; undefined on another scale. */
      averageScore: z.number().optional(),
      /** The unit most of its scores used. */
      unit: z.string().optional(),
    }),
  ),
});
export type ThemeDetail = z.infer<typeof themeDetailSchema>;

/** Scores out of 5 for one visit, or none if everyone scored on another scale (all above 5). */
function scoresOutOf5(ratings: Rating[]): number[] {
  const given = ratings.map((r) => r.forks).filter((f): f is number => f !== null && f >= 0);
  if (given.length === 0 || given.every((f) => f > 5)) return [];
  return given.filter((f) => f <= 5);
}

/** The plural, where a theme wrote both ("Piece of Eight" and "Pieces of Eight"). */
const longer = (a: string, b: string) => (b.length > a.length ? b : a);

const mean = (values: number[]) =>
  values.length
    ? Math.round((values.reduce((sum, v) => sum + v, 0) / values.length) * 100) / 100
    : undefined;

export type ThemeEpisode = ThemeDetail['episodes'][number];
export type Theme = ThemeDetail;

/**
 * Groups episodes into their themes, oldest episode first, with the units each scored in.
 * `ratings` maps an episode's slug to its rating rows (the list summaries don't carry them).
 */
export function buildThemes(episodes: EpisodeSummary[], ratings: Map<string, Rating[]>): Theme[] {
  const bySlug = new Map<string, EpisodeSummary[]>();
  for (const episode of episodes) {
    const theme = themeOf(episode.title);
    if (theme) bySlug.set(theme.slug, [...(bySlug.get(theme.slug) ?? []), episode]);
  }
  return THEMES.flatMap((def): Theme[] => {
    const list = (bySlug.get(def.slug) ?? []).sort((a, b) =>
      (a.releaseDate ?? '').localeCompare(b.releaseDate ?? ''),
    );
    if (!list.length) return [];
    const units = new Map<string, ThemeUnit>();
    const allScores: number[] = [];
    const themed = list.map((episode): ThemeEpisode => {
      const rows = ratings.get(episode.slug) ?? [];
      const scores = scoresOutOf5(rows);
      allScores.push(...scores);
      const unitCounts = new Map<string, number>();
      for (const row of rows) {
        if (row.forks === null) continue;
        unitCounts.set(row.unit, (unitCounts.get(row.unit) ?? 0) + 1);
        if (isForks(row.unit) || row.unit === 'spoons') continue;
        // "Piece of Eight" and "Pieces of Eight" are one unit.
        const key = row.unit.toLowerCase().replace(/s\b/g, '');
        const seen = units.get(key);
        units.set(
          key,
          seen
            ? { ...seen, scores: seen.scores + 1, unit: longer(seen.unit, row.unit) }
            : { unit: row.unit, scores: 1, example: row.raw },
        );
      }
      const unit = [...unitCounts].sort((a, b) => b[1] - a[1])[0]?.[0];
      const averageScore = mean(scores);
      return {
        ...episode,
        shortTitle: titleWithoutTheme(episode.title, def),
        ...(averageScore !== undefined && { averageScore }),
        ...(unit && { unit }),
      };
    });
    const averageScore = mean(allScores);
    return [
      {
        slug: def.slug,
        name: def.name,
        episodeCount: list.length,
        ...(def.emoji && { emoji: def.emoji }),
        first: list[0]!.releaseDate,
        latest: list.at(-1)!.releaseDate,
        units: [...units.values()].sort(
          (a, b) => b.scores - a.scores || a.unit.localeCompare(b.unit),
        ),
        ...(averageScore !== undefined && { averageScore }),
        episodes: themed,
      },
    ];
  });
}

/** A theme without its episodes, for the list. */
export function themeSummary({ episodes: _episodes, ...theme }: Theme): ThemeSummary {
  return theme;
}
