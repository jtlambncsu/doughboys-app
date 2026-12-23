import { decode } from 'he';
import { XMLParser } from 'fast-xml-parser';
import { chainSlug, type Episode } from '@doughboys-app/shared';

/** The official Doughboys podcast feed, which every podcast app reads. */
export const FEED_URL = 'https://rss.art19.com/doughboys';

/** A numbered main-show episode as the feed describes it. */
export interface FeedEpisode {
  number: string;
  title: string;
  /** ISO date, YYYY-MM-DD. */
  releaseDate: string;
  synopsis?: string;
  /** "…before a review of Chipotle." → "Chipotle". */
  reviewOf?: string;
  /** The episode's MP3, for reading early scores from the audio (ADR 0016). */
  audioUrl?: string;
  /** Length in seconds, from itunes:duration. */
  durationSeconds?: number;
}

/** An enclosure that's audio: by its declared type, or by its file name if it has no type. */
export function isAudio(type: string | undefined, url: string) {
  if (type) return /^audio\//i.test(type);
  return /\.(mp3|m4a|aac|ogg|opus|wav)(\?|$)/i.test(url);
}

/** itunes:duration as seconds: "02:25:02", "45:10" or "8702". */
export function durationSeconds(text: string): number | undefined {
  if (!/^\d+(:\d+){0,2}$/.test(text.trim())) return undefined;
  return text
    .trim()
    .split(':')
    .reduce((total, part) => total * 60 + Number(part), 0);
}

/** Where the importer gets the feed. Tests pass a fake. */
export interface FeedSource {
  episodes(): Promise<FeedEpisode[]>;
  /** Every item with audio, numbered or not. Optional, so fakes can leave it out. */
  audio?(): Promise<FeedAudio[]>;
}

/** HTML description → plain text, up to the promo boilerplate ("Watch this episode at…"). */
export function descriptionText(html: string): string | undefined {
  const text = decode(
    html
      .replace(/<\/p>\s*<p[^>]*>/gi, '\n\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, ''),
  )
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const end = text.findIndex((p) =>
    /^(Watch this episode|Get ad-free|See Privacy Policy)/i.test(p),
  );
  const kept = (end === -1 ? text : text.slice(0, end)).join('\n\n');
  return kept || undefined;
}

function textOf(value: unknown): string {
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  if (Array.isArray(value)) return textOf(value[0]);
  if (value && typeof value === 'object' && '#text' in value) return textOf(value['#text']);
  return '';
}

/** An item in the feed with audio, numbered or not (old episodes often carry no number). */
export interface FeedAudio {
  /** The itunes:episode number, or '' when the item has none. */
  number: string;
  title: string;
  /** ISO date, YYYY-MM-DD. */
  releaseDate: string;
  audioUrl: string;
  durationSeconds?: number;
}

/** Every item in the feed's XML with a date, numbered or not. */
function parseItems(xml: string): FeedEpisode[] {
  // Attributes are kept for the enclosure's url; other elements read through textOf.
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    processEntities: true,
  });
  const rss = parser.parse(xml) as { rss?: { channel?: { item?: unknown } } };
  const rawItems = rss.rss?.channel?.item;
  const items = (Array.isArray(rawItems) ? rawItems : rawItems ? [rawItems] : []) as Record<
    string,
    unknown
  >[];

  return items.flatMap((item): FeedEpisode[] => {
    const raw = textOf(item['itunes:episode']).trim();
    const number = /^\d+$/.test(raw) ? raw : '';
    const date = new Date(textOf(item.pubDate));
    if (Number.isNaN(date.getTime())) return [];
    const synopsis = descriptionText(textOf(item.description));
    const reviewOf = synopsis?.match(/before a review of (.+?)[.!]/i)?.[1]?.trim();
    const enclosure = (Array.isArray(item.enclosure) ? item.enclosure[0] : item.enclosure) as
      { '@_url'?: string; '@_type'?: string } | undefined;
    // Only audio: a link to a web page would be "transcribed" as silence.
    const audioUrl =
      enclosure?.['@_url'] && isAudio(enclosure['@_type'], enclosure['@_url'])
        ? decode(enclosure['@_url'])
        : undefined;
    const seconds = durationSeconds(textOf(item['itunes:duration']));
    return [
      {
        number,
        title: textOf(item.title).trim(),
        releaseDate: date.toISOString().slice(0, 10),
        ...(synopsis && { synopsis }),
        ...(reviewOf && { reviewOf }),
        ...(audioUrl && { audioUrl }),
        ...(seconds !== undefined && { durationSeconds: seconds }),
      },
    ];
  });
}

/** Reads the feed's XML. Only numbered main-show episodes; bonus and unlocked ones are skipped. */
export function parseFeed(xml: string): FeedEpisode[] {
  return parseItems(xml).filter((item) => item.number !== '');
}

/** Every item with audio, numbered or not, for matching old episodes by title (ADR 0033). */
export function parseFeedAudio(xml: string): FeedAudio[] {
  return parseItems(xml).flatMap((item) =>
    item.audioUrl
      ? [
          {
            number: item.number,
            title: item.title,
            releaseDate: item.releaseDate,
            audioUrl: item.audioUrl,
            ...(item.durationSeconds !== undefined && { durationSeconds: item.durationSeconds }),
          },
        ]
      : [],
  );
}

/**
 * A title for matching: "Carl’s Jr./Hardee’s 2 with Chris VanArtsdalen" and
 * "UNLOCKED: Carl's Jr. / Hardee's 2 with Chris Van Artsdalen" both become
 * "carlsjrhardees2withchrisvanartsdalen".
 */
export function titleKey(title: string): string {
  return title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/^\s*unlocked\s*:\s*/, '')
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Finds an episode's audio: by its number, or for an old episode the feed gives no number,
 * by its exact title when exactly one unnumbered item has it (ADR 0033).
 */
export async function feedAudioFinder(feed: FeedSource) {
  const numbered = new Map((await feed.episodes()).map((item) => [item.number, item]));
  const byTitle = new Map<string, FeedAudio[]>();
  for (const item of (await feed.audio?.()) ?? []) {
    if (item.number) continue;
    const key = titleKey(item.title);
    if (!key) continue;
    byTitle.set(key, [...(byTitle.get(key) ?? []), item]);
  }
  return (episode: { number?: string; title: string }) => {
    const item = numbered.get(episode.number ?? '');
    if (item?.audioUrl) return item;
    const matches = byTitle.get(titleKey(episode.title)) ?? [];
    return matches.length === 1 ? matches[0] : undefined;
  };
}

export class PodcastFeedSource implements FeedSource {
  private xml?: Promise<string>;

  constructor(private readonly fetchImpl: typeof fetch = fetch) {}

  /** One fetch per source, shared by episodes() and audio(). */
  private text() {
    this.xml ??= (async () => {
      const response = await this.fetchImpl(FEED_URL, {
        headers: { 'User-Agent': 'doughboys-app-importer/0.1 (fan project; read-only)' },
      });
      if (!response.ok) throw new Error(`Podcast feed ${response.status}`);
      return response.text();
    })();
    return this.xml;
  }

  async episodes() {
    return parseFeed(await this.text());
  }

  async audio() {
    return parseFeedAudio(await this.text());
  }
}

/**
 * Where a feed episode went, from "before a review of …": the known chain it names (matched
 * by slug, so "Chipotle" finds "Chipotle"), or that name as written. A numbered return visit
 * ("Dunkin' 4") whose review names more than the chain ("the Dunkin' Avengers Menu") is that
 * chain, marked special with the rest of the name (ADR 0035).
 */
export function feedRestaurant(
  title: string,
  reviewOf: string | undefined,
  knownChains: Map<string, string>,
): { restaurant?: string; special?: string } {
  if (!reviewOf) return {};
  const named = reviewOf.replace(/^the\s+/i, '');
  const exact = knownChains.get(chainSlug(named));
  if (exact) return { restaurant: exact };
  // "Dunkin' 4 with Shaun Diston" -> "Dunkin'", a return visit to a chain we know.
  const visit = title.match(/^(.+?)\s+\d+\b/)?.[1];
  if (visit) {
    const prefix = chainSlug(visit);
    const matches = [...knownChains].filter(
      ([slug]) => slug === prefix || slug.startsWith(`${prefix}-`),
    );
    if (matches.length === 1 && chainSlug(named).startsWith(prefix)) {
      const rest = named.slice(visit.length).trim();
      return { restaurant: matches[0]![1], ...(rest && { special: rest }) };
    }
  }
  return { restaurant: named };
}

/** A feed episode as an Episode, for numbers the wiki doesn't have yet. */
export function episodeFromFeed(item: FeedEpisode, knownChains: Map<string, string>): Episode {
  const { restaurant, special } = feedRestaurant(item.title, item.reviewOf, knownChains);
  return {
    slug: item.title,
    title: item.title,
    number: item.number,
    series: 'main',
    releaseDate: item.releaseDate,
    ...(restaurant && { restaurant }),
    ...(special && { special }),
    guests: [],
    ratings: [],
    source: 'feed',
    details: {
      ...(item.synopsis && { synopsis: item.synopsis }),
      quotes: [],
      roasts: [],
      related: [],
    },
  };
}
