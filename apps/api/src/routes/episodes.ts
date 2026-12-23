import { Router, type Response } from 'express';
import {
  chainLeaderboard,
  buildEras,
  chainSlug,
  summarizeItems,
  type AudioInsights,
  type EarlyScores,
  chainRow,
  countPlates,
  draftId,
  scorePrior,
  withPlate,
  displayName,
  episodesByChain,
  guestDetail,
  guestDishes,
  guestSummary,
  themeSummary,
  type ChainDetail,
} from '@doughboys-app/shared';
import type { Catalog } from '../catalog.js';
import { samePerson } from '../early/compare.js';
import { toDraftSummary } from '../drafts/build.js';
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

  // One episode. Prefer /episode?slug=…: API Gateway decodes %3F and %2F in paths, so titles
  // with "?" or "/" (about 30 of them) can't be sent in the path. Query strings arrive intact.
  const episodeBySlug = async (slug: string, res: Response) => {
    const [found, allScores, allInsights, drafts] = await Promise.all([
      store.getEpisode(slug),
      early(),
      insights(),
      catalog.drafts(),
    ]);
    if (!found) {
      res.status(404).json({ error: 'Episode not found' });
      return;
    }
    const details = allInsights.get(found.slug);
    const draft = drafts.find((d) => d.id === draftId(found.slug));
    const plated = {
      ...withPlate(found),
      ...(draft && { draft: { id: draft.id, topic: draft.topic } }),
    };
    const episode = details ? { ...plated, audioInsights: details } : plated;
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
  };

  router.get('/episode', async (req, res) => {
    const slug = req.query.slug;
    if (typeof slug !== 'string' || !slug) {
      res.status(400).json({ error: 'Add ?slug=' });
      return;
    }
    await episodeBySlug(slug, res);
  });

  router.get('/episodes/:slug', (req, res) => episodeBySlug(req.params.slug, res));

  router.get('/chains', async (_req, res) => {
    const [episodes, info, audience] = await Promise.all([list(), chainInfo(), catalog.audience()]);
    res.json(
      chainLeaderboard(episodes, info).map((chain) => {
        const score = audience.get(chain.slug);
        return score ? { ...chain, audience: score } : chain;
      }),
    );
  });

  // Drafts (ADR 0021): the list without boards, then one with its board.
  router.get('/drafts', async (_req, res) => {
    res.json((await catalog.drafts()).map(toDraftSummary));
  });

  router.get('/drafts/:id', async (req, res) => {
    const draft = (await catalog.drafts()).find((d) => d.id === req.params.id);
    if (!draft) {
      res.status(404).json({ error: 'Draft not found' });
      return;
    }
    res.json(draft);
  });

  // Guests (ADR 0022): everyone, most episodes first; then one with their episodes and scores.
  router.get('/guests', async (_req, res) => {
    // With every episode's ratings, so each guest says how they grade compared with the table.
    const [all, ratings] = await Promise.all([catalog.guests(), catalog.ratings()]);
    const guests = [...all.values()].map((guest) => guestSummary(guest, ratings));
    res.json(guests.sort((a, b) => b.appearances - a.appearances || a.name.localeCompare(b.name)));
  });

  router.get('/guests/:id', async (req, res) => {
    const guest = (await catalog.guests()).get(req.params.id);
    if (!guest) {
      res.status(404).json({ error: 'Guest not found' });
      return;
    }
    const full = await store.getEpisodes(guest.episodes.map((e) => e.slug));
    const detail = guestDetail(guest, full);
    if (!showAudioInsights) {
      res.json(detail);
      return;
    }
    // What they thought of each dish, from the audio (ADR 0034).
    const [all, insights] = await Promise.all([catalog.episodes(), catalog.insights()]);
    res.json({ ...detail, dishes: guestDishes(guest.id, full, insights, all) });
  });

  // Theme months and weeks (ADR 0024): the list, then one with its episodes.
  router.get('/themes', async (_req, res) => {
    res.json((await catalog.themes()).map(themeSummary));
  });

  router.get('/themes/:slug', async (req, res) => {
    const theme = (await catalog.themes()).find((t) => t.slug === req.params.slug);
    if (!theme) {
      res.status(404).json({ error: 'Theme not found' });
      return;
    }
    res.json(theme);
  });

  // Nick vs. Mitch (ADR 0025): how the hosts' scores compare.
  router.get('/hosts', async (_req, res) => {
    res.json(await catalog.hosts());
  });

  // Rankings (ADR 0028).
  router.get('/rankings', async (_req, res) => {
    res.json(await catalog.rankings());
  });

  // The menu hall of fame and era changes (ADR 0029). The menu is all from the audio, so it's
  // only served once that's public; eras then leave out the bits.
  router.get('/menu', async (_req, res) => {
    if (!showAudioInsights) {
      res.status(404).json({ error: 'Not available yet' });
      return;
    }
    res.json(await catalog.menu());
  });

  // Food you can act on (ADR 0032): from the audio too, so served once that's public.
  router.get('/order-guide', async (_req, res) => {
    if (!showAudioInsights) {
      res.status(404).json({ error: 'Not available yet' });
      return;
    }
    res.json(await catalog.orderGuide());
  });

  // People and their tastes (ADR 0034): from the audio too.
  router.get('/tastes', async (_req, res) => {
    if (!showAudioInsights) {
      res.status(404).json({ error: 'Not available yet' });
      return;
    }
    res.json(await catalog.tastes());
  });

  router.get('/score-changes', async (_req, res) => {
    if (!showAudioInsights) {
      res.status(404).json({ error: 'Not available yet' });
      return;
    }
    res.json(await catalog.scoreChanges());
  });

  router.get('/snack-or-wack', async (_req, res) => {
    if (!showAudioInsights) {
      res.status(404).json({ error: 'Not available yet' });
      return;
    }
    res.json(await catalog.snackOrWack());
  });

  router.get('/eras', async (_req, res) => {
    res.json(
      showAudioInsights
        ? await catalog.eras()
        : buildEras(await list(), await catalog.ratings(), new Map()),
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
    const full = (await store.getEpisodes(visits.map((v) => v.slug)))
      .map(withPlate)
      .sort((a, b) => (a.releaseDate ?? '').localeCompare(b.releaseDate ?? ''));
    const row = chainRow(slug, visits, info, scorePrior(episodes)); // same figures as the leaderboard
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
      plates: countPlates(full.filter((v) => !v.special)),
      ...(row?.club && { club: row.club }),
    };
    const records = tournamentRecords(tournaments, slug);
    if (records.length) detail.tournaments = records;

    // From the audio (ADR 0019): what to order, from this chain's visits, newest first; and
    // score changes about it, from any episode.
    // Limited-time menus (ADR 0035) are left out: those dishes can't be ordered any more.
    const verdicts = [...full]
      .filter((visit) => !visit.special)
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
