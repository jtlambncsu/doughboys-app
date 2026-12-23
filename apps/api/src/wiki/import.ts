import {
  chainSlug,
  chainsInEpisodes,
  isDraftPage,
  tournamentOf,
  withVariant,
  type Episode,
} from '@doughboys-app/shared';
import { readDraftPages, type DraftPage } from '../drafts/read.js';
import type { DraftReader, DraftStore } from '../drafts/types.js';
import type { ChainClassifier, ChainStore } from '../chains/types.js';
import { episodeFromFeed, type FeedSource } from '../feed/feed.js';
import type { EpisodeStore } from '../stores/types.js';
import { readTournamentPages, type TournamentPage } from '../tournaments/read.js';
import type { MatchReader, TournamentStore } from '../tournaments/types.js';
import type { WikiSource } from './client.js';
import {
  normalizeTitle,
  parseEpisodePage,
  parseRestaurantsPage,
  type RestaurantEntry,
} from './parse.js';

export interface ImportResult {
  episodes: number;
  withRatings: number;
  withRestaurant: number;
  skipped: string[];
  /** Chains classified this run (new ones only). */
  classified: number;
  /** Why classification didn't run or failed, if it didn't complete. */
  classificationError?: string;
  /** New episodes added from the podcast feed because the wiki doesn't have them yet. */
  fromFeed: number;
  /** Feed-only episodes removed because the wiki covers them now. */
  replacedFeedEpisodes: number;
  feedError?: string;
  /** Tournament episodes Claude read this run, and how many are still to read (ADR 0017). */
  tournaments?: { read: number; failed: number; waiting: number } | { error: string };
  /** Draft pages Claude read this run (ADR 0021). */
  drafts?: { read: number; failed: number; waiting: number } | { error: string };
}

export interface DraftDeps {
  store: DraftStore;
  /** Omit without an Anthropic key: no draft boards. */
  reader?: DraftReader;
}

export interface TournamentDeps {
  store: TournamentStore;
  /** Omit without an Anthropic key: tournaments show their rounds, without results. */
  reader?: MatchReader;
}

export interface ChainDeps {
  store: ChainStore;
  /** Omit when there's no Anthropic key (local dev): chains stay unclassified. */
  classifier?: ChainClassifier;
}

/**
 * Reads every episode from the wiki, adds numbered episodes from the podcast feed that the
 * wiki hasn't covered yet, and saves them. Safe to re-run: each episode is replaced, and
 * feed-only episodes are removed once the wiki has them.
 */
export async function importFromWiki(
  wiki: WikiSource,
  store: EpisodeStore,
  chains?: ChainDeps,
  feed?: FeedSource,
  tournaments?: TournamentDeps,
  drafts?: DraftDeps,
): Promise<ImportResult> {
  const restaurantsPage = await wiki.page('Restaurants');
  const restaurants = restaurantsPage
    ? parseRestaurantsPage(restaurantsPage.wikitext)
    : new Map<string, RestaurantEntry>();

  const episodes: Episode[] = [];
  const skipped: string[] = [];
  const tournamentPages: TournamentPage[] = [];
  const draftPages: DraftPage[] = [];
  for await (const page of wiki.episodePages()) {
    const episode = parseEpisodePage(page.title, page.wikitext);
    if (!episode) {
      skipped.push(page.title);
      continue;
    }
    const tournament = tournamentOf(episode);
    if (tournament) {
      tournamentPages.push({
        slug: episode.slug,
        title: episode.title,
        tournament,
        wikitext: page.wikitext,
      });
    }
    if (isDraftPage(page.wikitext)) {
      draftPages.push({ slug: episode.slug, title: episode.title, wikitext: page.wikitext });
    }
    const entry = restaurants.get(normalizeTitle(page.title));
    // Spin-offs and tie-ins go under their chain, marked special (ADR 0035).
    episodes.push(
      withVariant({
        ...episode,
        ...(entry && { restaurant: entry.restaurant }),
        ...(entry?.rating !== undefined && { averageForks: entry.rating }),
      }),
    );
  }

  // Related links can point at pages that aren't episodes (or don't exist); drop those.
  const known = new Set(episodes.map((e) => e.slug));
  for (const episode of episodes) {
    if (episode.details) {
      episode.details.related = episode.details.related.filter((slug) => known.has(slug));
    }
  }

  const fromFeed = feed ? await newFromFeed(feed, episodes) : { added: [] };
  episodes.push(...fromFeed.added);

  await store.putEpisodes(episodes);
  const stale = await removeReplacedFeedEpisodes(store, episodes);
  const classification = chains ? await classifyNewChains(episodes, chains) : { classified: 0 };
  const tournamentResult = tournaments?.reader
    ? await readTournamentPages(
        { store: tournaments.store, reader: tournaments.reader },
        tournamentPages,
      ).catch((error: unknown) => {
        console.error('Reading tournaments failed', error);
        return { error: String(error) };
      })
    : undefined;
  const draftResult = drafts?.reader
    ? await readDraftPages({ store: drafts.store, reader: drafts.reader }, draftPages).catch(
        (error: unknown) => {
          console.error('Reading drafts failed', error);
          return { error: String(error) };
        },
      )
    : undefined;
  return {
    ...classification,
    ...(tournamentResult && { tournaments: tournamentResult }),
    ...(draftResult && { drafts: draftResult }),
    episodes: episodes.length,
    withRatings: episodes.filter((e) => e.averageForks !== undefined).length,
    withRestaurant: episodes.filter((e) => e.restaurant).length,
    skipped,
    fromFeed: fromFeed.added.length,
    replacedFeedEpisodes: stale.length,
    ...('error' in fromFeed && { feedError: fromFeed.error }),
  };
}

/**
 * Deletes feed-only episodes from earlier runs that the wiki now covers (under its own
 * title). Runs after saving, and a failure is only logged: it must never block new data.
 */
async function removeReplacedFeedEpisodes(store: EpisodeStore, episodes: Episode[]) {
  try {
    const current = new Set(episodes.map((e) => e.slug));
    const stale = (await store.listEpisodes())
      .filter((e) => e.source === 'feed' && !current.has(e.slug))
      .map((e) => e.slug);
    if (stale.length) await store.deleteEpisodes(stale);
    return stale;
  } catch (error) {
    console.error('Removing replaced feed episodes failed', error);
    return [];
  }
}

/**
 * Main-show episodes in the feed whose number the wiki doesn't have yet. A feed failure is
 * logged and skipped: the wiki data still gets saved.
 */
async function newFromFeed(
  feed: FeedSource,
  wikiEpisodes: Episode[],
): Promise<{ added: Episode[]; error?: string }> {
  try {
    const items = await feed.episodes();
    const numbers = new Set(wikiEpisodes.filter((e) => e.series === 'main').map((e) => e.number));
    const slugs = new Set(wikiEpisodes.map((e) => e.slug));
    const knownChains = new Map(
      wikiEpisodes.flatMap((e) => (e.restaurant ? [[chainSlug(e.restaurant), e.restaurant]] : [])),
    ) as Map<string, string>;
    const added = items
      .filter((item) => !numbers.has(item.number))
      .map((item) => withVariant(episodeFromFeed(item, knownChains)))
      .filter((episode) => !slugs.has(episode.slug));
    return { added };
  } catch (error) {
    console.error('Podcast feed failed', error);
    return { added: [], error: String(error) };
  }
}

/**
 * Classifies chains seen for the first time. Episodes are already saved, so a failure here
 * (no key, API down) only delays categories and logos until the next run.
 */
async function classifyNewChains(
  episodes: Episode[],
  { store, classifier }: ChainDeps,
): Promise<{ classified: number; classificationError?: string }> {
  if (!classifier) return { classified: 0, classificationError: 'no classifier configured' };
  const known = new Set((await store.all()).map((chain) => chain.name));
  const fresh = [...chainsInEpisodes(episodes)]
    .filter(([name]) => !known.has(name))
    .map(([name, episodeTitles]) => ({ name, episodeTitles }));
  if (fresh.length === 0) return { classified: 0 };
  try {
    const classified = await classifier.classify(fresh);
    await store.put(classified);
    return { classified: classified.length };
  } catch (error) {
    console.error('Chain classification failed', error);
    return { classified: 0, classificationError: String(error) };
  }
}
