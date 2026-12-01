import { Router } from 'express';
import {
  chainLeaderboard,
  chainRow,
  displayName,
  episodesByChain,
  type ChainDetail,
} from '@doughboys-app/shared';
import type { Catalog } from '../catalog.js';
import { samePerson } from '../early/compare.js';
import type { EpisodeStore } from '../stores/types.js';

export function episodesRouter(store: EpisodeStore, catalog: Catalog) {
  const router = Router();
  const list = catalog.episodes;
  const chainInfo = catalog.chainInfo;

  // Early scores (ADR 0016) fill in while the wiki has no scores for an episode; after that
  // they only add people the wiki doesn't list. They never count toward any average.
  router.get('/episodes', async (_req, res) => {
    const [episodes, early] = await Promise.all([list(), catalog.early()]);
    res.json(
      episodes.map((episode) => {
        const forks = early.get(episode.slug)?.averageForks;
        return episode.averageForks === undefined && forks !== undefined
          ? { ...episode, earlyForks: forks }
          : episode;
      }),
    );
  });

  router.get('/episodes/:slug', async (req, res) => {
    const [episode, early] = await Promise.all([
      store.getEpisode(req.params.slug),
      catalog.early(),
    ]);
    if (!episode) {
      res.status(404).json({ error: 'Episode not found' });
      return;
    }
    const scores = early.get(episode.slug);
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

  // One chain (by slug) with every episode that featured it, for its page.
  router.get('/chains/:slug', async (req, res) => {
    const [episodes, info] = await Promise.all([list(), chainInfo()]);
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
    res.json(detail);
  });

  return router;
}
