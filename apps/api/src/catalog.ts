import {
  averageForks,
  audienceScore,
  chainSlug,
  episodesByChain,
  indexGuests,
  buildThemes,
  compareHosts,
  buildRankings,
  buildMenuHallOfFame,
  buildOrderGuide,
  buildSnackOrWack,
  buildTastes,
  buildScoreChanges,
  buildEras,
  type Rankings,
  type MenuHallOfFame,
  type Eras,
  type Theme,
  type HostComparison,
  type Guest,
  type AudienceScore,
  type AudioInsights,
  type ChainInfo,
  type EarlyScores,
  type EpisodeSummary,
  type DraftDetail,
  type TournamentDetail,
} from '@doughboys-app/shared';
import { buildDrafts } from './drafts/build.js';
import type { DraftStore } from './drafts/types.js';
import type { EarlyStore } from './early/types.js';
import { buildTournaments, type KnownChains } from './tournaments/build.js';
import type { TournamentStore } from './tournaments/types.js';
import { withOverrides } from './chains/overrides.js';
import type { ChainStore } from './chains/types.js';
import type { RatingStore } from './fans/types.js';
import type { EpisodeStore } from './stores/types.js';

/**
 * Keeps a value for a while per Lambda container instead of reading DynamoDB on every
 * request. `clear()` drops it early (after a fan rates, so they see their change).
 */
export function cached<T>(load: () => Promise<T>, ttlMs: number, now: () => number = Date.now) {
  let entry: { at: number; value: Promise<T> } | undefined;
  const get = () => {
    if (!entry || now() - entry.at > ttlMs) {
      const value = load();
      entry = { at: now(), value };
      value.catch(() => (entry = undefined)); // don't keep a failure around
    }
    return entry.value;
  };
  return Object.assign(get, { clear: () => (entry = undefined) });
}

/** Read-mostly data shared by the routes: episodes, chain labels and audience scores. */
export function createCatalog(
  store: EpisodeStore,
  chainStore: ChainStore,
  ratingStore: RatingStore,
  cacheMs: number,
  earlyStore?: EarlyStore,
  tournamentStore?: TournamentStore,
  draftStore?: DraftStore,
) {
  // Episode data changes about once a day; fans' ratings change any time, so they're kept
  // briefly and cleared on every rating change in this container.
  const episodes = cached((): Promise<EpisodeSummary[]> => store.listEpisodes(), cacheMs);
  const chainInfo = cached(
    async (): Promise<Map<string, ChainInfo>> => withOverrides(await chainStore.all()),
    cacheMs,
  );
  const audience = cached(
    async (): Promise<Map<string, AudienceScore>> => {
      const byChain = new Map<string, number[]>();
      for (const rating of await ratingStore.all()) {
        byChain.set(rating.chain, [...(byChain.get(rating.chain) ?? []), rating.forks]);
      }
      return new Map([...byChain].map(([slug, forks]) => [slug, audienceScore(forks)]));
    },
    Math.min(cacheMs, 60_000),
  );

  // Early scores read from the audio, by episode slug. Empty unless switched on.
  const early = cached(async (): Promise<Map<string, EarlyScores>> => {
    const records = earlyStore ? await earlyStore.all() : [];
    return new Map(
      records
        .filter((r) => r.status === 'done' && r.ratings?.length && r.readAt)
        .map((r) => {
          const average = averageForks(r.ratings!);
          return [
            r.slug,
            {
              ratings: r.ratings!,
              readAt: r.readAt!,
              ...(average !== undefined && { averageForks: average }),
            },
          ];
        }),
    );
  }, cacheMs);

  // Extra details read from the audio (ADR 0019), by episode slug.
  const insights = cached(async (): Promise<Map<string, AudioInsights>> => {
    const records = earlyStore ? await earlyStore.all() : [];
    return new Map(records.flatMap((r) => (r.insights ? [[r.slug, r.insights] as const] : [])));
  }, cacheMs);

  // Tournaments (ADR 0017), with competitors linked to the chains we know.
  const tournaments = cached(async (): Promise<TournamentDetail[]> => {
    const [list, info, stored] = await Promise.all([
      episodes(),
      chainInfo(),
      tournamentStore ? tournamentStore.all() : [],
    ]);
    const known: KnownChains = new Map();
    for (const episode of list) {
      if (!episode.restaurant) continue;
      known.set(chainSlug(episode.restaurant), {
        domain: info.get(episode.restaurant)?.domain ?? null,
      });
    }
    return buildTournaments(list, stored, known);
  }, cacheMs);

  // Draft boards (ADR 0021), newest first.
  const drafts = cached(async (): Promise<DraftDetail[]> => {
    const [list, stored] = await Promise.all([episodes(), draftStore ? draftStore.all() : []]);
    return buildDrafts(list, stored);
  }, cacheMs);

  // Guests (ADR 0022), derived from the episodes' guest lists.
  const guests = cached(
    async (): Promise<Map<string, Guest>> => indexGuests(await episodes()),
    cacheMs,
  );

  // Theme months (ADR 0024) and Nick vs. Mitch (ADR 0025) need every episode's rating rows.
  const ratings = cached(() => store.listRatings(), cacheMs);
  const themes = cached(
    async (): Promise<Theme[]> => buildThemes(await episodes(), await ratings()),
    cacheMs,
  );
  const hosts = cached(
    async (): Promise<HostComparison> => compareHosts(await episodes(), await ratings()),
    cacheMs,
  );

  // Rankings (ADR 0028): by host, by food type, and the harshest and kindest scorers.
  const rankings = cached(
    async (): Promise<Rankings> =>
      buildRankings(await episodes(), await ratings(), await chainInfo()),
    cacheMs,
  );

  // The menu hall of fame and era changes (ADR 0029), with what the audio told us.
  const menu = cached(
    async (): Promise<MenuHallOfFame> =>
      buildMenuHallOfFame(await episodes(), await ratings(), await insights()),
    cacheMs,
  );
  const eras = cached(
    async (): Promise<Eras> => buildEras(await episodes(), await ratings(), await insights()),
    cacheMs,
  );

  // Food you can act on (ADR 0032): what to order at each chain, and every Snack or Wack call.
  const orderGuide = cached(
    async () => buildOrderGuide(await episodes(), await insights()),
    cacheMs,
  );
  // People and their tastes (ADR 0034): each host's taste profile, and every score change.
  const tastes = cached(async () => buildTastes(await episodes(), await insights()), cacheMs);
  const scoreChanges = cached(
    async () => buildScoreChanges(await episodes(), await insights()),
    cacheMs,
  );
  const snackOrWack = cached(
    async () => buildSnackOrWack(await episodes(), await insights()),
    cacheMs,
  );

  return {
    episodes,
    rankings,
    menu,
    orderGuide,
    snackOrWack,
    tastes,
    scoreChanges,
    eras,
    guests,
    ratings,
    themes,
    hosts,
    drafts,
    chainInfo,
    audience,
    early,
    insights,
    tournaments,
    /** The episodes that featured a chain, or undefined for an unknown slug. */
    async visits(slug: string) {
      return episodesByChain(await episodes()).get(slug);
    },
  };
}

export type Catalog = ReturnType<typeof createCatalog>;
