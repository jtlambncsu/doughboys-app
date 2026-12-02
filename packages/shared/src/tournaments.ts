import { z } from 'zod';

/**
 * The show's March tournaments ("Munch Madness", ADR 0017). Episode titles start with the
 * tournament's name ("The Slice is Right 🍕: Juggernaut Region with …"), so a hand-kept list
 * of names, matched within that year's March window, groups them reliably.
 */
export interface TournamentDef {
  slug: string;
  name: string;
  year: number;
  emoji?: string;
  /** What competed, e.g. "Pizza chains" or "McDonald's menu items", when it's clear. */
  subject?: string;
  /** Matches the titles of its episodes. */
  titlePattern: RegExp;
  /**
   * Hand fix: the champion(s), when the wiki's story is too twisty to read automatically
   * (co-champions, a later retcon). Overrides what Claude read.
   */
  champions?: string[];
  /** A short note shown with the champion, e.g. about a retcon. */
  championNote?: string;
}

export const TOURNAMENTS: TournamentDef[] = [
  {
    slug: 'burger-brawl-2016',
    name: 'Burger Brawl',
    year: 2016,
    emoji: '🍔',
    subject: 'Burger chains',
    titlePattern: /Burger Brawl/i,
  },
  {
    slug: 'chicken-fight-2017',
    name: 'Chicken Fight',
    year: 2017,
    emoji: '🐔',
    subject: 'Chicken chains',
    titlePattern: /Chicken Fight/i,
  },
  {
    slug: 'the-slice-is-right-2018',
    name: 'The Slice is Right',
    year: 2018,
    emoji: '🍕',
    subject: 'Pizza chains',
    titlePattern: /The Slice is Right/i,
  },
  {
    slug: 'mouth-of-the-border-2019',
    name: 'Mouth of the Border',
    year: 2019,
    emoji: '🌮',
    subject: 'Mexican chains',
    titlePattern: /Mouth of the Border/i,
  },
  {
    slug: 'mac-attack-2020',
    name: 'Mac Attack',
    year: 2020,
    emoji: '🍟',
    subject: "McDonald's menu items",
    titlePattern: /Mac Attack|McDonald's(?= Round of 32)/i,
  },
  {
    slug: 'pie-noon-2021',
    name: 'Pie Noon',
    year: 2021,
    emoji: '🥧',
    subject: 'Desserts',
    titlePattern: /Pie Noon/i,
  },
  {
    slug: 'sub-optimal-2022',
    name: 'Sub-Optimal',
    year: 2022,
    emoji: '🥪',
    subject: 'Sandwich chains',
    titlePattern: /Sub-Optimal/i,
  },
  {
    slug: 'bowl-2023',
    name: 'BOWL',
    year: 2023,
    emoji: '🍲',
    subject: 'Bowl chains',
    titlePattern: /^BOWL\b|^Bowl 🍲/i,
    // "Congratulations to the two winners of the Dave Thomas Cup, the 2023 Bowl Chompions."
    champions: ['Chipotle', 'sweetgreen'],
    championNote: 'Co-champions: the Dave Thomas Cup was shared.',
  },
  {
    slug: 'dough-quiero-talk-o-bell-2024',
    name: "Dough Quiero Talk-O'-Bell",
    year: 2024,
    emoji: '🔔',
    subject: 'Taco Bell menu items',
    titlePattern: /Talk-O'-Bell/i,
    champions: ['Cheesy Gordita Crunch'],
    championNote:
      'Gidget the Taco Bell chihuahua won at the time; the 2025 MMX tournament retconned the title to the Cheesy Gordita Crunch.',
  },
  { slug: 'mmx-2025', name: 'MMX', year: 2025, emoji: '🏆', titlePattern: /^MMX:/ },
  {
    slug: 'reheated-rivalry-2026',
    name: 'Reheated Rivalry',
    year: 2026,
    emoji: '🥵',
    titlePattern: /Reheated Rivalry/i,
  },
];

/** The tournament an episode belongs to: its title names it, in that year's Feb-April. */
export function tournamentOf(episode: { title: string; releaseDate?: string }) {
  const date = episode.releaseDate ?? '';
  const month = Number(date.slice(5, 7));
  return TOURNAMENTS.find(
    (t) =>
      t.titlePattern.test(episode.title) &&
      date.startsWith(String(t.year)) &&
      month >= 2 &&
      month <= 4,
  );
}

export const stageSchema = z.enum([
  'selection',
  'region',
  'semifinal',
  'fat_chance',
  'final',
  'other',
]);
export type Stage = z.infer<typeof stageSchema>;

/**
 * Stages in display order: the main bracket, then Fat Chance Kitchen (the losers' bracket,
 * run alongside), then anything else.
 */
export const STAGES: { stage: Stage; label: string }[] = [
  { stage: 'selection', label: 'Selection Tuesday' },
  { stage: 'region', label: 'Regions' },
  { stage: 'semifinal', label: 'Semi-soft Finals' },
  { stage: 'final', label: 'Chompionship' },
  { stage: 'fat_chance', label: 'Fat Chance Kitchen' },
  { stage: 'other', label: 'Extras' },
];

/** Which stage an episode is, from its title. */
export function stageOf(title: string): Stage {
  if (/selection/i.test(title)) return 'selection';
  if (/fat chance kitchen/i.test(title)) return 'fat_chance';
  if (/semi|chomp-out/i.test(title)) return 'semifinal';
  if (/\bfinals?\b|\bfinale\b|chompionship/i.test(title)) return 'final';
  if (/region|round of|round \d|eat 16|elite ate|mild card|\bvs\.?\b|\bv\.\s/i.test(title)) {
    return 'region';
  }
  return 'other';
}

/**
 * The round's own name: the part of the title after the tournament's name and before the
 * guests. "The Slice is Right 🍕: Juggernaut Region with Claudia O'Doherty" → "Juggernaut Region".
 */
export function roundName(title: string, def: TournamentDef): string {
  const match = def.titlePattern.exec(title);
  const rest = match ? title.slice(match.index + match[0].length) : title;
  // Drop the emoji, colon and spaces after the tournament's name, then the guests.
  const name = rest
    .replace(/^[^\p{L}\p{N}]+/u, '')
    .split(' with ')[0]!
    .trim();
  return name || title;
}

/** What Claude reads from an episode's wiki page about its match (ADR 0017). */
export const tournamentMatchSchema = z.object({
  /** Who or what competed, by common name ("Domino's", "Hash Browns"). */
  competitors: z.array(z.string()),
  /** Who won this episode's match; null if it didn't have one (e.g. Selection Tuesday). */
  winner: z.string().nullable(),
  /** One plain sentence about how it went. */
  summary: z.string(),
  /** This episode crowned the tournament's overall champion. */
  championship: z.boolean(),
});
export type TournamentMatch = z.infer<typeof tournamentMatchSchema>;

/** A competitor, linked to its chain when it is one we know. */
export const competitorSchema = z.object({
  name: z.string(),
  chain: z.object({ slug: z.string(), domain: z.string().nullable() }).optional(),
});
export type Competitor = z.infer<typeof competitorSchema>;

const episodeRefSchema = z.object({
  slug: z.string(),
  title: z.string(),
  number: z.string().optional(),
  series: z.enum(['main', 'double', 'other']),
  releaseDate: z.string().optional(),
});

export const tournamentRoundSchema = z.object({
  episode: episodeRefSchema,
  stage: stageSchema,
  name: z.string(),
  /** Missing until Claude has read the episode. */
  match: z
    .object({
      competitors: z.array(competitorSchema),
      winner: z.string().nullable(),
      summary: z.string(),
      championship: z.boolean(),
    })
    .optional(),
});
export type TournamentRound = z.infer<typeof tournamentRoundSchema>;

export const tournamentSummarySchema = z.object({
  slug: z.string(),
  name: z.string(),
  year: z.number(),
  emoji: z.string().optional(),
  subject: z.string().optional(),
  /** Known once the championship episode has been read; occasionally shared. */
  champions: z.array(competitorSchema),
  championNote: z.string().optional(),
  episodes: z.number(),
});
export type TournamentSummary = z.infer<typeof tournamentSummarySchema>;

export const tournamentDetailSchema = tournamentSummarySchema.extend({
  rounds: z.array(tournamentRoundSchema),
});
export type TournamentDetail = z.infer<typeof tournamentDetailSchema>;

/** A chain's tournament history, for its page. */
export const tournamentRecordSchema = z.object({
  tournament: z.string(),
  name: z.string(),
  year: z.number(),
  emoji: z.string().optional(),
  /** "Chompion", "Out in Semi-soft Finals 1", … */
  result: z.string(),
  champion: z.boolean(),
});
export type TournamentRecord = z.infer<typeof tournamentRecordSchema>;
