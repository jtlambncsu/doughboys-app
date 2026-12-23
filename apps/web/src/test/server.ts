import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import {
  chainLeaderboard,
  guestDetail,
  guestDishes,
  buildTastes,
  buildScoreChanges,
  guestSummary,
  indexGuests,
  buildThemes,
  compareHosts,
  buildRankings,
  buildMenuHallOfFame,
  buildOrderGuide,
  buildSnackOrWack,
  buildEras,
  themeSummary,
  chainRow,
  countPlates,
  scorePrior,
  withPlate,
  displayName,
  episodesByChain,
  audienceScore,
  ratingInputSchema,
  type ChainInfo,
  type DraftDetail,
  type Episode,
  type FanRating,
  type MyRating,
  type RatingInput,
  type TournamentDetail,
  type TournamentRecord,
} from '@doughboys-app/shared';

/** The signed-in test fan's token (see renderApp). */
const TEST_TOKEN = 'test-token';

/** Other fans' ratings in tests carry a made-up owner; the test fan's are 'me'. */
type FakeRating = FanRating & { chain: string; owner: string; reportedBy?: string[] };

/**
 * A tiny in-memory fake of our API. Tests talk to it through real `fetch` calls, which MSW
 * intercepts, so the API client, TanStack Query and the router all run for real.
 */
export const db = {
  drafts: [] as DraftDetail[],
  episodes: new Map<string, Episode>(),
  /** Classified chains, by name. */
  chains: new Map<string, ChainInfo>(),
  /** The test fan's display name, once chosen. */
  displayName: undefined as string | undefined,
  fanRatings: [] as FakeRating[],
  /** Rating bodies the app sent, to check what the form submits. */
  ratingRequests: [] as RatingInput[],
  accountDeleted: false,
  /** Report bodies the app sent. */
  reportRequests: [] as unknown[],
  /** How many times the app saved the profile. */
  profileSaves: 0,
  tournaments: [] as TournamentDetail[],
  /** Tournament records by chain slug. */
  chainTournaments: new Map<string, TournamentRecord[]>(),
  reset() {
    this.profileSaves = 0;
    this.tournaments = [];
    this.drafts = [];
    this.chainTournaments.clear();
    this.episodes.clear();
    this.chains.clear();
    this.displayName = undefined;
    this.fanRatings = [];
    this.ratingRequests = [];
    this.accountDeleted = false;
    this.reportRequests = [];
  },
  /** Another fan's rating, for chain pages and audience scores. */
  addFanRating(chain: string, rating: Partial<FanRating> & { displayName: string; forks: number }) {
    this.fanRatings.push({
      id: crypto.randomUUID(),
      updatedAt: '2026-12-01T00:00:00Z',
      ...rating,
      chain,
      owner: rating.displayName,
    });
  },
  add(episode: Partial<Episode> & { slug: string }) {
    const full: Episode = {
      title: episode.slug,
      series: 'main',
      guests: [],
      ratings: [],
      wikiUrl: `https://doughboys.fandom.com/wiki/${encodeURIComponent(episode.slug)}`,
      ...episode,
    };
    const plated = withPlate(full);
    this.episodes.set(plated.slug, plated);
    return plated;
  },
  ratings() {
    return new Map([...this.episodes.values()].map((e) => [e.slug, e.ratings]));
  },
  insights() {
    return new Map(
      [...this.episodes.values()].flatMap((e) =>
        e.audioInsights ? [[e.slug, e.audioInsights] as const] : [],
      ),
    );
  },
  summaries() {
    return [...this.episodes.values()]
      .map(
        ({
          ratings: _ratings,
          details: _details,
          early: _early,
          alsoFromAudio: _audio,
          audioInsights: _insights,
          ...summary
        }) => summary,
      )
      .sort((a, b) => (b.releaseDate ?? '').localeCompare(a.releaseDate ?? ''));
  },
};

export const handlers = [
  // Themes, hosts and guests come from the episodes with the same shared code the API uses.
  http.get('/api/themes', () =>
    HttpResponse.json(buildThemes(db.summaries(), db.ratings()).map(themeSummary)),
  ),
  http.get('/api/themes/:slug', ({ params }) => {
    const theme = buildThemes(db.summaries(), db.ratings()).find((t) => t.slug === params.slug);
    return theme
      ? HttpResponse.json(theme)
      : HttpResponse.json({ error: 'Theme not found' }, { status: 404 });
  }),
  http.get('/api/hosts', () => HttpResponse.json(compareHosts(db.summaries(), db.ratings()))),
  http.get('/api/rankings', () => HttpResponse.json(buildRankings(db.summaries(), db.ratings()))),
  http.get('/api/menu', () =>
    HttpResponse.json(buildMenuHallOfFame(db.summaries(), db.ratings(), db.insights())),
  ),
  http.get('/api/order-guide', () =>
    HttpResponse.json(buildOrderGuide(db.summaries(), db.insights())),
  ),
  http.get('/api/tastes', () => HttpResponse.json(buildTastes(db.summaries(), db.insights()))),
  http.get('/api/score-changes', () =>
    HttpResponse.json(buildScoreChanges(db.summaries(), db.insights())),
  ),
  http.get('/api/snack-or-wack', () =>
    HttpResponse.json(buildSnackOrWack(db.summaries(), db.insights())),
  ),
  http.get('/api/eras', () =>
    HttpResponse.json(buildEras(db.summaries(), db.ratings(), db.insights())),
  ),
  http.get('/api/guests', () =>
    HttpResponse.json(
      [...indexGuests(db.summaries()).values()]
        .map((guest) => guestSummary(guest, db.ratings()))
        .sort((a, b) => b.appearances - a.appearances || a.name.localeCompare(b.name)),
    ),
  ),
  http.get('/api/guests/:id', ({ params }) => {
    const guest = indexGuests(db.summaries()).get(String(params.id));
    return guest
      ? HttpResponse.json({
          ...guestDetail(guest, [...db.episodes.values()]),
          dishes: guestDishes(guest.id, [...db.episodes.values()], db.insights()),
        })
      : HttpResponse.json({ error: 'Guest not found' }, { status: 404 });
  }),
  http.get('/api/drafts', () =>
    HttpResponse.json(
      db.drafts.map(({ format: _f, summary: _s, board: _b, ...summary }) => summary),
    ),
  ),
  http.get('/api/drafts/:id', ({ params }) => {
    const draft = db.drafts.find((d) => d.id === params.id);
    return draft ? HttpResponse.json(draft) : HttpResponse.json({}, { status: 404 });
  }),
  http.get('/api/episodes', () => HttpResponse.json(db.summaries())),
  http.get('/api/episodes/:slug', ({ params }) => {
    const episode = db.episodes.get(params.slug as string);
    return episode ? HttpResponse.json(episode) : HttpResponse.json({}, { status: 404 });
  }),
  http.get('/api/episode', ({ request }) => {
    const episode = db.episodes.get(new URL(request.url).searchParams.get('slug') ?? '');
    return episode ? HttpResponse.json(episode) : HttpResponse.json({}, { status: 404 });
  }),
  http.get('/api/chains', () =>
    HttpResponse.json(
      chainLeaderboard(db.summaries(), db.chains).map((chain) => {
        const forks = db.fanRatings.filter((r) => r.chain === chain.slug).map((r) => r.forks);
        return forks.length ? { ...chain, audience: audienceScore(forks) } : chain;
      }),
    ),
  ),
  ...fanHandlers(),
  http.get('/api/chains/:slug', ({ params }) => {
    const slug = params.slug as string;
    const visits = episodesByChain([...db.episodes.values()]).get(slug);
    if (!visits) return HttpResponse.json({}, { status: 404 });
    const episodes = visits.sort((a, b) =>
      (a.releaseDate ?? '').localeCompare(b.releaseDate ?? ''),
    );
    const row = chainRow(
      slug,
      db.summaries().filter((e) => visits.some((v) => v.slug === e.slug)),
      db.chains,
      scorePrior(db.summaries()),
    );
    return HttpResponse.json({
      slug,
      name: displayName(visits),
      ...(row?.category && { category: row.category }),
      ...(row?.domain && { domain: row.domain }),
      ...(row && { averageForks: row.averageForks }),
      visits: episodes.length,
      ratedVisits: row?.ratedVisits ?? 0,
      episodes,
      plates: countPlates(episodes),
      ...(row?.club && { club: row.club }),
      ...(db.chainTournaments.has(slug) && { tournaments: db.chainTournaments.get(slug) }),
    });
  }),
  http.get('/api/tournaments', () =>
    HttpResponse.json(db.tournaments.map(({ rounds: _rounds, ...summary }) => summary)),
  ),
  http.get('/api/tournaments/:slug', ({ params }) => {
    const tournament = db.tournaments.find((t) => t.slug === params.slug);
    return tournament
      ? HttpResponse.json(tournament)
      : HttpResponse.json({ error: 'Tournament not found' }, { status: 404 });
  }),
];

export const server = setupServer(...handlers);

const publicRating = ({ chain: _c, owner: _o, reportedBy: _r, ...rating }: FakeRating): FanRating =>
  rating;
const signedIn = (request: Request) =>
  request.headers.get('authorization') === `Bearer ${TEST_TOKEN}`;
const unauthorized = () => HttpResponse.json({ error: 'Not signed in' }, { status: 401 });
const chainExists = (slug: string) => episodesByChain([...db.episodes.values()]).has(slug);

/** Fans' endpoints, following the real API's rules (src/routes/fans.ts in the API). */
function fanHandlers() {
  return [
    http.get('/api/chains/:slug/ratings', ({ params }) => {
      const ratings = db.fanRatings.filter((r) => r.chain === params.slug);
      return HttpResponse.json({
        audience: audienceScore(ratings.map((r) => r.forks)),
        ratings: ratings.map(publicRating).reverse(),
      });
    }),
    http.get('/api/me', ({ request }) => {
      if (!signedIn(request)) return unauthorized();
      return HttpResponse.json(db.displayName ? { displayName: db.displayName } : {});
    }),
    http.put('/api/me', async ({ request }) => {
      if (!signedIn(request)) return unauthorized();
      const { displayName } = (await request.json()) as { displayName: string };
      db.displayName = displayName;
      db.profileSaves++;
      for (const r of db.fanRatings) if (r.owner === 'me') r.displayName = displayName;
      return HttpResponse.json({ displayName });
    }),
    http.delete('/api/me', ({ request }) => {
      if (!signedIn(request)) return unauthorized();
      db.fanRatings = db.fanRatings.filter((r) => r.owner !== 'me');
      db.displayName = undefined;
      db.accountDeleted = true;
      return new HttpResponse(null, { status: 204 });
    }),
    http.get('/api/me/ratings', ({ request }) => {
      if (!signedIn(request)) return unauthorized();
      const mine: MyRating[] = db.fanRatings
        .filter((r) => r.owner === 'me')
        .map((r) => ({ ...publicRating(r), chain: r.chain, chainName: r.chain }));
      return HttpResponse.json(mine);
    }),
    http.put('/api/chains/:slug/rating', async ({ request, params }) => {
      if (!signedIn(request)) return unauthorized();
      const slug = params.slug as string;
      if (!chainExists(slug))
        return HttpResponse.json({ error: 'Chain not found' }, { status: 404 });
      const body = (await request.json()) as RatingInput;
      db.ratingRequests.push(body);
      const parsed = ratingInputSchema.safeParse(body);
      if (!parsed.success) {
        return HttpResponse.json(
          {
            error: 'Invalid input',
            issues: parsed.error.issues.map((i) => ({
              path: i.path.join('.'),
              message: i.message,
            })),
          },
          { status: 400 },
        );
      }
      if (!db.displayName) {
        return HttpResponse.json({ error: 'Choose a display name before rating' }, { status: 409 });
      }
      const previous = db.fanRatings.find((r) => r.chain === slug && r.owner === 'me');
      const rating: FakeRating = {
        id: previous?.id ?? crypto.randomUUID(),
        ...parsed.data,
        displayName: db.displayName,
        updatedAt: new Date().toISOString(),
        chain: slug,
        owner: 'me',
      };
      db.fanRatings = db.fanRatings.filter((r) => !(r.chain === slug && r.owner === 'me'));
      db.fanRatings.push(rating);
      return HttpResponse.json(publicRating(rating));
    }),
    http.post('/api/chains/:slug/ratings/:id/report', async ({ request, params }) => {
      if (!signedIn(request)) return unauthorized();
      const rating = db.fanRatings.find((r) => r.chain === params.slug && r.id === params.id);
      if (!rating) return HttpResponse.json({ error: 'Review not found' }, { status: 404 });
      if (rating.owner === 'me') {
        return HttpResponse.json({ error: 'You can’t report your own review' }, { status: 400 });
      }
      if (rating.reportedBy?.includes('me')) {
        return HttpResponse.json({ error: 'You’ve already reported this review' }, { status: 409 });
      }
      db.reportRequests.push(await request.json());
      rating.reportedBy = [...(rating.reportedBy ?? []), 'me'];
      return HttpResponse.json({ hidden: false }, { status: 201 });
    }),
    http.delete('/api/chains/:slug/rating', ({ request, params }) => {
      if (!signedIn(request)) return unauthorized();
      db.fanRatings = db.fanRatings.filter((r) => !(r.chain === params.slug && r.owner === 'me'));
      return new HttpResponse(null, { status: 204 });
    }),
  ];
}
