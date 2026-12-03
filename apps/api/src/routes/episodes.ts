import { Router } from 'express';
import {
  chainLeaderboard,
  chainSlug,
  summarizeItems,
  type AudioInsights,
  type EarlyScores,
  chainRow,
  displayName,
  episodesByChain,
  type ChainDetail,
} from '@doughboys-app/shared';
import type { Catalog } from '../catalog.js';
import { samePerson } from '../early/compare.js';
import { tournamentRecords } from '../tournaments/build.js';
import type { EpisodeStore } from '../stores/types.js';

export function episodesRouter(
  store: EpisodeStore,
  catalog: Catalog,
  { showEarlyScores = true, showAudioInsights = false } = {},
) {
  const router = Router();
  const list = catalog.episodes;
  const chainInfo = catalog.chainInfo;
  const early = async () => (showEarlyScores ? catalog.early() : new Map<string, EarlyScores>());
  const insights = async () =>
    showAudioInsights ? catalog.insights() : new Map<string, AudioInsights>();

  // Early scores (ADR 0016) fill in while the wiki has no scores for an episode; after that
  // they only add people the wiki doesn't list. They never count toward any average.
  router.get('/episodes', async (_req, res) => {
    const [episodes, scores] = await Promise.all([list(), early()]);
    res.json(
      episodes.map((episode) => {
        const forks = scores.get(episode.slug)?.averageForks;
        return episode.averageForks === undefined && forks !== undefined
          ? { ...episode, earlyForks: forks }
          : episode;
      }),
    );
  });

  router.get('/episodes/:slug', async (req, res) => {
    const [found, allScores, allInsights] = await Promise.all([
      store.getEpisode(req.params.slug),
      early(),
      insights(),
    ]);
    if (!found) {
      res.status(404).json({ error: 'Episode not found' });
      return;
    }
    const details = allInsights.get(found.slug);
    const episode = details ? { ...found, audioInsights: details } : found;
    const scores = allScores.get(episode.slug);
    if (scores && episode.ratings.length === 0) {
      res.json({
        ...episode,
        early: scores,
        ...(scores.averageForks !== undefined && { earlyForks: scores.averageForks }),
      });
      return;
    }
    // The wiki has scores: add only people it doesn't list, with a number.
    const extra = (scores?.ratings ?? []).filter(
      (heard) =>
        heard.forks !== null &&
        !episode.ratings.some((listed) => samePerson(listed.person, heard.person)),
    );
    res.json(extra.length ? { ...episode, alsoFromAudio: extra } : episode);
  });

  router.get('/chains', async (_req, res) => {
    const [episodes, info, audience] = await Promise.all([list(), chainInfo(), catalog.audience()]);
    res.json(
      chainLeaderboard(episodes, info).map((chain) => {
        const score = audience.get(chain.slug);
        return score ? { ...chain, audience: score } : chain;
      }),
    );
  });

  // Tournaments (ADR 0017): the list without rounds, then one with everything.
  router.get('/tournaments', async (_req, res) => {
    res.json((await catalog.tournaments()).map(({ rounds: _rounds, ...summary }) => summary));
  });

  router.get('/tournaments/:slug', async (req, res) => {
    const tournament = (await catalog.tournaments()).find((t) => t.slug === req.params.slug);
    if (!tournament) {
      res.status(404).json({ error: 'Tournament not found' });
      return;
    }
    res.json(tournament);
  });

  // One chain (by slug) with every episode that featured it, for its page.
  router.get('/chains/:slug', async (req, res) => {
    const [episodes, info, tournaments, allInsights] = await Promise.all([
      list(),
      chainInfo(),
      catalog.tournaments(),
      insights(),
    ]);
    const slug = req.params.slug;
    const visits = episodesByChain(episodes).get(slug);
    if (!visits) {
      res.status(404).json({ error: 'Chain not found' });
      return;
    }
    const full = (await store.getEpisodes(visits.map((v) => v.slug))).sort((a, b) =>
      (a.releaseDate ?? '').localeCompare(b.releaseDate ?? ''),
    );
    const row = chainRow(slug, visits, info); // same figures as the leaderboard
    const name = displayName(visits);
    const detail: ChainDetail = {
      slug,
      name,
      ...(row?.category && { category: row.category }),
      ...(row?.domain && { domain: row.domain }),
      ...(row && { averageForks: row.averageForks }),
      visits: full.length,
      ratedVisits: row?.ratedVisits ?? 0,
      episodes: full,
    };
    const records = tournamentRecords(tournaments, slug);
    if (records.length) detail.tournaments = records;

    // From the audio (ADR 0019): what to order, from this chain's visits, newest first; and
    // score changes about it, from any episode.
    const verdicts = [...full]
      .reverse()
      .flatMap((visit) => allInsights.get(visit.slug)?.items ?? []);
    if (verdicts.length) detail.whatToOrder = summarizeItems(verdicts);
    const bySlug = new Map(episodes.map((e) => [e.slug, e]));
    const changes = [...allInsights].flatMap(([episodeSlug, found]) =>
      found.scoreChanges
        .filter((change) => chainSlug(change.restaurant) === slug)
        .flatMap((change) => {
          const where = bySlug.get(episodeSlug);
          return where
            ? [
                {
                  ...change,
                  episode: {
                    slug: where.slug,
                    title: where.title,
                    ...(where.releaseDate && { releaseDate: where.releaseDate }),
                  },
                },
              ]
            : [];
        }),
    );
    if (changes.length) {
      detail.scoreChanges = changes.sort((a, b) =>
        (b.episode.releaseDate ?? '').localeCompare(a.episode.releaseDate ?? ''),
      );
    }
    res.json(detail);
  });

  return router;
}
