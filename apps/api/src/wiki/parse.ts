import wtf from 'wtf_wikipedia';
import {
  averageForks,
  chainSlug,
  parseForks,
  parseScore,
  seriesFor,
  type Episode,
  type EpisodeDetails,
  type Quote,
  type Rating,
} from '@doughboys-app/shared';
import { EPISODE_RESTAURANTS, type EpisodeRestaurantFix } from './overrides.js';

export const WIKI_BASE = 'https://doughboys.fandom.com/wiki/';

export function wikiUrl(title: string) {
  return WIKI_BASE + encodeURIComponent(title.replaceAll(' ', '_'));
}

/** Page titles as links write them and as the API returns them can differ in spaces/underscores. */
export function normalizeTitle(title: string) {
  return title.replaceAll('_', ' ').trim();
}

/** "May 28, 2015" → "2015-05-28". Undefined when it isn't a date. */
export function toIsoDate(text: string | undefined): string | undefined {
  if (!text) return undefined;
  const parsed = new Date(`${text.trim()} UTC`);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString().slice(0, 10);
}

/**
 * "Alison Agosti and Dave Ferguson", "A, B & C" → ["Alison Agosti", "Dave Ferguson"]. A group
 * with its members, "The Sloppy Boys (Jeff Dutton, Mike Hanford)", lists the group and each.
 */
function splitNames(text: string | undefined): string[] {
  if (!text) return [];
  return text
    .split(/\s*(?:,|&|\band\b|[()])\s*/)
    .map((name) => name.trim())
    .filter(Boolean);
}

/** wtf_wikipedia flattens a bullet list in a cell to "* Coffee * Splashberry ** extra". */
function splitOrders(text: string): string[] {
  if (!text.includes('*')) return [];
  return text
    .split(/\s*\*+\s*/)
    .map((item) => item.trim())
    .filter(Boolean);
}

type Cell = { text?: string };
type Row = Record<string, Cell>;

const SCORE = /-?\d[\d.½¼¾]*\s*(forks?|spoons?)\b/i;

/**
 * Reads the "Fork rating" table. Columns shift when a cell spans rows (one person's orders
 * shared with another), so instead of trusting column names this takes the first cell as the
 * person, the cell that reads like "N forks" as the rating, and any bullet lists as orders.
 *
 * A few tables score a menu item and the chain in separate columns ("Salad Stuffer rating",
 * then "overall rating"; or "adjusted"). In every such page (6 of ~1,100 in Dec 2026) the last
 * score column is the one that counts, so that's the one used.
 */
function parseRatingRows(rows: Row[]): Rating[] {
  const ratings: Rating[] = [];
  for (const row of rows) {
    const cells = Object.values(row).map((cell) => (cell.text ?? '').trim());
    const [person, ...rest] = cells;
    if (!person || /^shared$/i.test(person)) continue;
    const scored = rest.filter((cell) => SCORE.test(cell));
    const raw = scored.at(-1) ?? rest.at(-1) ?? '';
    // A cell can hold several scores ("* 4 forks * 3 dinner plates"); forks/spoons come first.
    const score = parseScore(SCORE.exec(raw)?.[0] ?? raw);
    ratings.push({
      person,
      forks: score.value,
      unit: score.unit,
      raw,
      ordered: rest.filter((cell) => cell !== raw && !scored.includes(cell)).flatMap(splitOrders),
    });
  }
  return ratings;
}

type Doc = ReturnType<typeof wtf>;
type Section = ReturnType<Doc['sections']>[number];

/** Plain text with paragraphs kept (blank lines), trimmed; undefined when empty. */
function paragraphs(section: Section | undefined): string | undefined {
  const text = section
    ?.text({})
    .split(/\n\s*\n/)
    // Collapse spacing, and drop leftover ''italic'' / '''bold''' markup.
    .map((p) => p.replace(/'{2,}/g, '').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n\n');
  return text || undefined;
}

/** Every {{Quote|text|author}} in a section. */
function quotes(section: Section | undefined): Quote[] {
  if (!section) return [];
  return (section.templates() as { json(): Record<string, string | undefined> }[])
    .map((t) => t.json())
    .filter((t) => t.template === 'quote' && t.text?.trim())
    .map((t) => ({
      text: t
        .text!.replace(/'{2,}/g, '')
        .replace(/[ \t]+\n/g, '\n')
        .trim(),
      ...(t.author?.trim() && { author: t.author.trim() }),
    }));
}

/**
 * The rest of the page: synopsis, Nick's intro, quotes, roasts, Snack or Wack and related
 * episodes. Section names vary a little between eras, so they're matched loosely.
 */
export function parseDetails(doc: Doc, title: string): EpisodeDetails {
  const sections = doc.sections();
  const find = (pattern: RegExp) => sections.find((s) => pattern.test(s.title().trim()));

  // The segment's description opens with the same boilerplate every time; skip it.
  const snack = paragraphs(find(/^snack or wack/i))
    ?.split('\n\n')
    .filter((p) => !/^In Snack or Wack,/i.test(p))
    .join('\n\n');

  const self = normalizeTitle(title);
  const related = [
    ...new Set(
      // wtf_wikipedia types links loosely; at runtime it's an array of Link.
      ((find(/^related episodes?$/i)?.links() ?? []) as { page(): string | undefined }[])
        .map((link) => link.page())
        .filter((page): page is string => Boolean(page))
        .map(normalizeTitle),
    ),
  ].filter((page) => page !== self);

  const synopsis = paragraphs(find(/^synopsis$/i));
  const intro = paragraphs(find(/^nick'?s intro/i));
  return {
    ...(synopsis && { synopsis }),
    ...(intro && { intro }),
    quotes: quotes(find(/^quotes$/i)),
    roasts: quotes(find(/^roasts? (mitchy 2 )?spoon/i)),
    ...(snack && { snackOrWack: snack }),
    related,
  };
}

/**
 * Turns one episode page's wikitext into an Episode. Returns undefined for pages without an
 * episode infobox. The restaurant comes from the Restaurants list, not the episode page.
 */
export function parseEpisodePage(title: string, wikitext: string): Episode | undefined {
  const doc = wtf(wikitext);
  const infobox = doc
    .templates()
    .map((template) => template.json() as Record<string, string | undefined>)
    .find((template) => template.template === 'infoboxep');
  if (!infobox) return undefined;

  // Usually "Fork rating"; also "Little Pink Spoon rating", "Fork and Dinner Plate rating".
  const ratingsSection = doc.sections().find((section) => /\brating\b/i.test(section.title()));
  // wtf_wikipedia types a section's tables loosely; at runtime it's an array of Table.
  const table = (ratingsSection?.tables() as { json(): object }[] | undefined)?.[0];
  const ratings = table ? parseRatingRows(table.json() as Row[]) : [];

  const number = infobox.ep_number?.trim() || undefined;
  return {
    slug: normalizeTitle(title),
    title: infobox.title1?.trim() || normalizeTitle(title),
    number,
    series: seriesFor(number),
    releaseDate: toIsoDate(infobox.release_date),
    guests: splitNames(infobox.guest),
    ratings,
    averageForks: averageForks(ratings),
    wikiUrl: wikiUrl(title),
    details: parseDetails(doc, title),
  };
}

export interface RestaurantEntry {
  restaurant: string;
  /** The wiki's overall score for that visit, when it has one. */
  rating?: number;
}

/**
 * Whether a restaurant is the one an episode is named after: "Willie Mae's Scotch House with
 * Matt Selman" is about Willie Mae's, "IHOP 6: Sonic Menu" about IHOP, and themed titles
 * ("Drac-Dough-Ber-Fang 🧛: STK with …") are read after the theme.
 */
export function isTitleRestaurant(episodeTitle: string, restaurant: string) {
  const colon = episodeTitle.indexOf(': ');
  const withAt = episodeTitle.indexOf(' with ');
  const themed = colon > 0 && (withAt === -1 || colon < withAt);
  const names = themed
    ? [episodeTitle.slice(colon + 2), episodeTitle] // "IHOP 6: Sonic Menu" names IHOP first
    : [episodeTitle];
  const target = chainSlug(restaurant);
  return names.some((name) => {
    const slug = chainSlug(name.split(' with ')[0]!);
    return slug === target || slug.startsWith(`${target}-`);
  });
}

/**
 * Reads the "Restaurants" list page into a map from episode page title to what it reviewed.
 * When an episode covers several places, the one it's named after wins, then the first with
 * a rating, then the first. Hand corrections (`overrides`) replace the list's answer.
 */
export function parseRestaurantsPage(
  wikitext: string,
  overrides: Record<string, EpisodeRestaurantFix> = EPISODE_RESTAURANTS,
): Map<string, RestaurantEntry> {
  const byEpisode = new Map<string, RestaurantEntry & { priority: number }>();
  for (const table of wtf(wikitext).tables()) {
    for (const row of table.json() as Record<string, Cell & { links?: { page?: string }[] }>[]) {
      // Collapse odd spacing: some names use a non-breaking space, which nothing else
      // (search, Claude's answers) would match.
      const restaurant = row.Restaurant?.text?.replace(/\s+/gu, ' ').trim();
      const page = row.Episode?.links?.find((link) => link.page)?.page;
      if (!restaurant || !page) continue;
      const key = normalizeTitle(page);
      // Fans' averages there count joke scores ("6 pitchforks"); outside 0-5 we ignore
      // them and keep our own average of the episode's in-range ratings.
      const parsed = parseForks(row.Rating?.text ?? '');
      const rating = parsed !== null && parsed >= 0 && parsed <= 5 ? parsed : undefined;
      const priority = isTitleRestaurant(key, restaurant) ? 2 : rating !== undefined ? 1 : 0;
      if (priority > (byEpisode.get(key)?.priority ?? -1)) {
        byEpisode.set(key, { restaurant, ...(rating !== undefined && { rating }), priority });
      }
    }
  }
  for (const [page, fix] of Object.entries(overrides)) {
    const key = normalizeTitle(page);
    const listed = byEpisode.get(key);
    byEpisode.set(
      key,
      typeof fix === 'string'
        ? { restaurant: fix, priority: 3 }
        : {
            restaurant: fix.restaurant,
            ...(listed?.rating !== undefined && { rating: listed.rating }),
            priority: 3,
          },
    );
  }
  return new Map(
    [...byEpisode].map(([key, { priority: _priority, ...entry }]) => [key, entry] as const),
  );
}
