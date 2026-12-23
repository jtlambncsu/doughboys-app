import request from 'supertest';
import { describe, expect, it } from 'vitest';
import type { Episode } from '@doughboys-app/shared';
import { createApp } from './app.js';
import { InMemoryChainStore } from './chains/memory.js';
import { MemoryEarlyStore } from './early/memory.js';
import { InMemoryEpisodeStore } from './stores/memory.js';

const episode = (overrides: Partial<Episode> & { slug: string }): Episode => ({
  title: overrides.slug,
  series: 'main',
  guests: [],
  ratings: [],
  wikiUrl: `https://doughboys.fandom.com/wiki/${overrides.slug}`,
  ...overrides,
});

const store = new InMemoryEpisodeStore([
  episode({
    slug: 'IHOP with Alison Agosti',
    restaurant: 'IHOP',
    releaseDate: '2015-05-28',
    averageForks: 3.83,
    ratings: [
      { person: 'Nick Wiger', forks: 4, unit: 'forks', raw: '4 forks', ordered: ['Coffee'] },
    ],
  }),
  episode({
    slug: 'Taco Bell with Jack Allison',
    restaurant: 'Taco Bell',
    releaseDate: '2015-05-14',
    averageForks: 4,
  }),
]);
const chainStore = new InMemoryChainStore([
  { name: 'Taco Bell', category: 'restaurant', domain: 'tacobell.com' },
]);
const app = createApp({ store, chainStore, cacheMs: 0 });

describe('API', () => {
  it('reports health', async () => {
    await request(app).get('/api/health').expect(200, { status: 'ok' });
  });

  it('lists episodes newest first, without orders', async () => {
    const res = await request(app).get('/api/episodes').expect(200);
    expect(res.body.map((e: Episode) => e.slug)).toEqual([
      'IHOP with Alison Agosti',
      'Taco Bell with Jack Allison',
    ]);
    expect(res.body[0]).not.toHaveProperty('ratings');
  });

  it('gets one episode by its URL-encoded slug', async () => {
    const res = await request(app)
      .get(`/api/episodes/${encodeURIComponent('IHOP with Alison Agosti')}`)
      .expect(200);
    expect(res.body.ratings[0]).toMatchObject({ person: 'Nick Wiger', forks: 4 });
  });

  it('gets one episode by a query parameter, so titles with "?" and "/" work', async () => {
    const odd = episode({ slug: 'White Sauces Part 1: Is It White?' });
    const slash = episode({ slug: "Carl's Jr./Hardee's 4 with Stavros Halkias" });
    const oddApp = createApp({ store: new InMemoryEpisodeStore([odd, slash]), cacheMs: 0 });
    for (const { slug } of [odd, slash]) {
      const res = await request(oddApp)
        .get(`/api/episode?slug=${encodeURIComponent(slug)}`)
        .expect(200);
      expect(res.body.slug).toBe(slug);
    }
    await request(oddApp).get('/api/episode').expect(400);
    await request(oddApp).get('/api/episode?slug=nope').expect(404);
  });

  it('404s for an unknown episode or route', async () => {
    await request(app).get('/api/episodes/nope').expect(404);
    await request(app).get('/api/nope').expect(404);
  });

  it('ranks chains', async () => {
    const res = await request(app).get('/api/chains').expect(200);
    expect(res.body.map((c: { name: string }) => c.name)).toEqual(['Taco Bell', 'IHOP']);
    expect(res.body[0]).toMatchObject({
      category: 'restaurant',
      domain: 'tacobell.com',
      visits: 1,
    });
    expect(res.body[1]).not.toHaveProperty('category'); // not classified yet
  });

  it('returns one chain with all its episodes, oldest first', async () => {
    const res = await request(app).get('/api/chains/taco-bell').expect(200);
    expect(res.body).toMatchObject({
      slug: 'taco-bell',
      name: 'Taco Bell',
      category: 'restaurant',
      domain: 'tacobell.com',
      averageForks: 4,
      visits: 1,
      ratedVisits: 1,
    });
    expect(res.body.episodes.map((e: Episode) => e.slug)).toEqual(['Taco Bell with Jack Allison']);
  });

  it('404s for an unknown chain', async () => {
    await request(app).get('/api/chains/nope').expect(404);
    // Chains are looked up by slug, not name.
    await request(app)
      .get(`/api/chains/${encodeURIComponent('Taco Bell')}`)
      .expect(404);
  });
});

describe('early scores', () => {
  const tmnt = episode({
    slug: 'TMNT Pizzeria with Podcast: The Ride',
    restaurant: 'TMNT Pizza',
    releaseDate: '2026-11-19',
    source: 'feed',
  });
  const early = new MemoryEarlyStore();
  const record = {
    status: 'done' as const,
    attempts: 1,
    startedAt: '2026-11-19T16:00:00Z',
    audioMinutes: 150,
    readAt: '2026-11-19T17:30:00Z',
  };
  void early.put({
    ...record,
    slug: tmnt.slug,
    ratings: [
      { person: 'Nick Wiger', forks: 3.25, unit: 'forks', ordered: ['Pizza'] },
      { person: 'Mike Mitchell', forks: 4, unit: 'forks', ordered: [] },
    ],
  });
  // The wiki already has this one's scores, so its early scores stay hidden.
  void early.put({
    ...record,
    slug: 'IHOP with Alison Agosti',
    ratings: [{ person: 'Nick Wiger', forks: 1, unit: 'forks', ordered: [] }],
  });
  const withEpisodes = () => new InMemoryEpisodeStore([...store.all(), tmnt]);

  it('fills in for episodes the wiki has not scored', async () => {
    const app = createApp({ store: withEpisodes(), earlyScores: early, cacheMs: 0 });

    const one = await request(app).get(`/api/episodes/${encodeURIComponent(tmnt.slug)}`);
    expect(one.body).toMatchObject({
      earlyForks: 3.63,
      early: { averageForks: 3.63, readAt: '2026-11-19T17:30:00Z' },
    });
    expect(one.body.early.ratings).toHaveLength(2);

    const list = await request(app).get('/api/episodes');
    const bySlug = new Map(list.body.map((e: Episode) => [e.slug, e]));
    expect(bySlug.get(tmnt.slug)).toMatchObject({ earlyForks: 3.63 });
    expect(bySlug.get(tmnt.slug)).not.toHaveProperty('early');
    expect(bySlug.get('IHOP with Alison Agosti')).not.toHaveProperty('earlyForks');
  });

  it('never replaces the wiki, or counts toward the leaderboard', async () => {
    const app = createApp({ store: withEpisodes(), earlyScores: early, cacheMs: 0 });
    const ihop = await request(app).get('/api/episodes/IHOP%20with%20Alison%20Agosti');
    expect(ihop.body).not.toHaveProperty('early');
    // Nick is on the wiki, so the audio's (different) score for him isn't added.
    expect(ihop.body).not.toHaveProperty('alsoFromAudio');
    const chains = await request(app).get('/api/chains');
    expect(chains.body.find((c: { name: string }) => c.name === 'TMNT Pizza')).toBeUndefined();
  });

  it('adds people the wiki leaves out, on scored episodes', async () => {
    const gino = episode({
      slug: "Gino's East with Carmen Christopher",
      averageForks: 3.17,
      ratings: [
        { person: 'Nick Wiger', forks: 4, unit: 'forks', raw: '4 forks', ordered: [] },
        { person: 'Mike Mitchell', forks: 3.5, unit: 'forks', raw: '3.5 forks', ordered: [] },
      ],
    });
    const heard = new MemoryEarlyStore();
    await heard.put({
      ...record,
      slug: gino.slug,
      ratings: [
        { person: 'Nick Wiger', forks: 4, unit: 'forks', ordered: [] },
        { person: 'Mitch', forks: 3.5, unit: 'forks', ordered: [] },
        { person: 'Amelia Marino', forks: 3.75, unit: 'forks', ordered: [], at: '1:44:11' },
        { person: 'Emma Erdbrink', forks: null, unit: 'forks', ordered: [] },
      ],
    });
    const app = createApp({
      store: new InMemoryEpisodeStore([gino]),
      earlyScores: heard,
      cacheMs: 0,
    });

    const res = await request(app).get(`/api/episodes/${encodeURIComponent(gino.slug)}`);
    expect(res.body.ratings).toHaveLength(2);
    expect(res.body.averageForks).toBe(3.17);
    expect(res.body.alsoFromAudio).toEqual([
      { person: 'Amelia Marino', forks: 3.75, unit: 'forks', ordered: [], at: '1:44:11' },
    ]);
    expect(res.body).not.toHaveProperty('early');
  });

  it('is off without the early-scores store', async () => {
    const app = createApp({ store: withEpisodes(), cacheMs: 0 });
    const one = await request(app).get(`/api/episodes/${encodeURIComponent(tmnt.slug)}`);
    expect(one.body).not.toHaveProperty('early');
  });
});

describe('audio insights (ADR 0019)', () => {
  const visit = (slug: string, releaseDate: string) =>
    episode({ slug, restaurant: 'Taco Bell', releaseDate, averageForks: 4 });
  const older = visit('Taco Bell with Jack Allison', '2015-05-14');
  const newer = visit('Taco Bell 9 with Beck Bennett', '2025-07-03');
  const elsewhere = episode({
    slug: 'Chipotle 4 with Raina Huang',
    restaurant: 'Chipotle',
    releaseDate: '2026-11-12',
  });
  const record = {
    status: 'done' as const,
    attempts: 1,
    startedAt: '2026-12-01T00:00:00Z',
    audioMinutes: 120,
    readAt: '2026-12-01T01:00:00Z',
    ratings: [],
  };
  const store = new MemoryEarlyStore();
  void store.put({
    ...record,
    slug: newer.slug,
    insights: {
      items: [
        {
          item: 'Crunchwrap Supreme',
          person: 'Nick Wiger',
          verdict: 'loved',
          note: 'still perfect',
        },
        {
          item: 'Cantina Chicken Bowl',
          person: 'Mike Mitchell',
          verdict: 'disliked',
          note: 'soggy',
        },
      ],
      snackOrWack: [{ item: 'Takis', person: 'Nick Wiger', verdict: 'snack' }],
      scoreChanges: [],
    },
  });
  void store.put({
    ...record,
    slug: older.slug,
    insights: {
      items: [{ item: 'Crunchwrap Supreme', person: 'Mike Mitchell', verdict: 'liked', note: '' }],
      snackOrWack: [],
      scoreChanges: [],
    },
  });
  void store.put({
    ...record,
    slug: elsewhere.slug,
    insights: {
      items: [],
      snackOrWack: [],
      scoreChanges: [
        { person: 'Nick Wiger', restaurant: 'Taco Bell', from: 4, to: 4.5, at: '0:42:10' },
      ],
    },
  });
  const episodes = () => new InMemoryEpisodeStore([older, newer, elsewhere]);

  it('stays hidden until switched on', async () => {
    const app = createApp({ store: episodes(), earlyScores: store, cacheMs: 0 });
    expect(
      (await request(app).get(`/api/episodes/${encodeURIComponent(newer.slug)}`)).body,
    ).not.toHaveProperty('audioInsights');
    const chain = await request(app).get('/api/chains/taco-bell');
    expect(chain.body).not.toHaveProperty('whatToOrder');
    expect(chain.body).not.toHaveProperty('scoreChanges');
    await request(app).get('/api/menu').expect(404);
    await request(app).get('/api/order-guide').expect(404);
    await request(app).get('/api/snack-or-wack').expect(404);
    await request(app).get('/api/tastes').expect(404);
    await request(app).get('/api/score-changes').expect(404);
    expect((await request(app).get('/api/eras').expect(200)).body.read).toBe(0);
  });

  it('builds the menu hall of fame and eras from what they thought', async () => {
    const app = createApp({
      store: episodes(),
      earlyScores: store,
      showAudioInsights: true,
      cacheMs: 0,
    });
    const menu = await request(app).get('/api/menu').expect(200);
    expect(menu.body.loved[0]).toMatchObject({
      item: 'Crunchwrap Supreme',
      chain: { slug: 'taco-bell' },
    });
    const eras = await request(app).get('/api/eras').expect(200);
    expect(eras.body.read).toBeGreaterThan(0);

    const guide = await request(app).get('/api/order-guide').expect(200);
    expect(guide.body[0]).toMatchObject({ chain: { slug: 'taco-bell' } });
    expect(guide.body[0].order[0].item).toBe('Crunchwrap Supreme');
    const tastes = await request(app).get('/api/tastes').expect(200);
    expect(tastes.body.hosts[0]).toMatchObject({ name: 'Nick Wiger', counts: { loved: 1 } });
    expect(tastes.body.hosts[0].loved[0]).toMatchObject({ item: 'Crunchwrap Supreme' });
    const changes = await request(app).get('/api/score-changes').expect(200);
    expect(changes.body.changes[0]).toMatchObject({
      person: 'Nick Wiger',
      to: 4.5,
      chain: { slug: 'taco-bell' },
      episode: { slug: elsewhere.slug },
    });
    expect(changes.body.people).toEqual([{ name: 'Nick Wiger', changes: 1, up: 1, down: 0 }]);
    const calls = await request(app).get('/api/snack-or-wack').expect(200);
    expect(calls.body.calls[0]).toMatchObject({
      item: 'Takis',
      person: 'Nick Wiger',
      verdict: 'snack',
    });
  });

  it('adds what they thought to episodes, and what to order and score changes to chains', async () => {
    const app = createApp({
      store: episodes(),
      earlyScores: store,
      showEarlyScores: false,
      showAudioInsights: true,
      cacheMs: 0,
    });

    const one = await request(app).get(`/api/episodes/${encodeURIComponent(newer.slug)}`);
    expect(one.body.audioInsights.snackOrWack).toEqual([
      { item: 'Takis', person: 'Nick Wiger', verdict: 'snack' },
    ]);

    const chain = await request(app).get('/api/chains/taco-bell');
    expect(
      chain.body.whatToOrder.map(
        (i: { item: string; loved: number; liked: number; disliked: number }) => [
          i.item,
          i.loved,
          i.liked,
          i.disliked,
        ],
      ),
    ).toEqual([
      ['Crunchwrap Supreme', 1, 1, 0],
      ['Cantina Chicken Bowl', 0, 0, 1],
    ]);
    expect(chain.body.scoreChanges).toEqual([
      {
        person: 'Nick Wiger',
        restaurant: 'Taco Bell',
        from: 4,
        to: 4.5,
        at: '0:42:10',
        episode: { slug: elsewhere.slug, title: elsewhere.slug, releaseDate: '2026-11-12' },
      },
    ]);
  });
});

describe('plate clubs and the visit-weighted score (ADR 0020)', () => {
  const visit = (slug: string, date: string, forks: number[]) =>
    episode({
      slug,
      restaurant: 'Popeyes',
      releaseDate: date,
      averageForks: forks.reduce((a, b) => a + b, 0) / forks.length,
      ratings: forks.map((f, i) => ({
        person: `P${i}`,
        forks: f,
        unit: 'forks' as const,
        raw: `${f} forks`,
        ordered: [],
      })),
    });
  const plateApp = createApp({
    store: new InMemoryEpisodeStore([
      visit('Popeyes', '2016-01-01', [5, 5, 5]),
      visit('Popeyes 2', '2019-01-01', [4, 4.5, 5]),
      visit('Popeyes 3', '2023-01-01', [5, 5]),
    ]),
    cacheMs: 0,
  });

  it('marks each episode with the plate it earned', async () => {
    const list = (await request(plateApp).get('/api/episodes').expect(200)).body as Episode[];
    expect(list.map((e) => [e.slug, e.plate])).toEqual([
      ['Popeyes 3', 'platinum'],
      ['Popeyes 2', 'golden'],
      ['Popeyes', 'platinum'],
    ]);
    const one = await request(plateApp).get('/api/episode?slug=Popeyes%202').expect(200);
    expect(one.body.plate).toBe('golden');
  });

  it('counts plates and the current club on the leaderboard and the chain page', async () => {
    const [chain] = (await request(plateApp).get('/api/chains').expect(200)).body;
    expect(chain).toMatchObject({ plates: { platinum: 2, golden: 1 }, club: 'platinum' });
    expect(chain.score).toBeTypeOf('number');
    const page = await request(plateApp).get('/api/chains/popeyes').expect(200);
    expect(page.body).toMatchObject({ plates: { platinum: 2, golden: 1 }, club: 'platinum' });
    expect(page.body.episodes[1].plate).toBe('golden');
  });
});

describe('guests (ADR 0022)', () => {
  const r = (person: string, forks: number) => ({
    person,
    forks,
    unit: 'forks',
    raw: `${forks} forks`,
    ordered: [] as string[],
  });
  const guestApp = createApp({
    store: new InMemoryEpisodeStore([
      episode({
        slug: 'Taco Bell 2 with Jon Gabrus',
        restaurant: 'Taco Bell',
        releaseDate: '2017-01-26',
        guests: ['Jon Gabrus'],
        ratings: [r('Nick Wiger', 5), r('Mike Mitchell', 4), r('Jon Gabrus', 5)],
      }),
      episode({
        slug: 'Small Cheval with Jon Gabrus',
        restaurant: 'Small Cheval',
        releaseDate: '2019-04-11',
        guests: ['Jon "The LGBTQanon Shaman" Gabrus', 'Christine Nangle #NangGang'],
        ratings: [r('Nick Wiger', 4), r('Jon Gabrus', 4.5), r('Christine Nangle', 4.5)],
      }),
      episode({
        slug: 'Wawa with Carl Tart and Christine Nangle',
        restaurant: 'Wawa',
        releaseDate: '2020-01-02',
        guests: ['Carl Tart', 'Christine Nangle'],
      }),
    ]),
    chainStore,
    cacheMs: 0,
  });

  it('lists guests, most episodes first, with cleaned names and nicknames', async () => {
    const res = await request(guestApp).get('/api/guests').expect(200);
    expect(res.body.map((g: { id: string }) => g.id)).toEqual([
      'christine-nangle',
      'jon-gabrus',
      'carl-tart',
    ]);
    expect(res.body[1]).toMatchObject({
      name: 'Jon Gabrus',
      nicknames: ['The LGBTQanon Shaman'],
      appearances: 2,
      series: { main: 2, double: 0, other: 0 },
      first: '2017-01-26',
      latest: '2019-04-11',
    });
  });

  it("returns a guest's episodes, the scores they gave, and who they're on with", async () => {
    const res = await request(guestApp).get('/api/guests/jon-gabrus').expect(200);
    expect(res.body.episodes).toHaveLength(2);
    expect(res.body.scores.map((s: { forks: number }) => s.forks)).toEqual([4.5, 5]);
    expect(res.body.averageGiven).toBe(4.75);
    expect(res.body.plates).toEqual({ platinum: 0, golden: 2 });
    expect(res.body.oftenWith).toEqual([]);
  });

  it('404s for an unknown guest', async () => {
    await request(guestApp).get('/api/guests/nobody').expect(404);
  });
});

describe('theme months (ADR 0024) and Nick vs. Mitch (ADR 0025)', () => {
  const r = (person: string, forks: number, unit = 'forks') => ({
    person,
    forks,
    unit,
    raw: `${forks} ${unit}`,
    ordered: [] as string[],
  });
  const themeApp = createApp({
    store: new InMemoryEpisodeStore([
      episode({
        slug: 'Jockdoughberfest 🏈: Hooters with Jon Gabrus',
        releaseDate: '2017-10-05',
        ratings: [r('Nick Wiger', 3, 'jugs'), r('Mike Mitchell', 4, 'jugs')],
      }),
      episode({
        slug: 'Taco Bell with Jack Allison',
        restaurant: 'Taco Bell',
        releaseDate: '2015-05-14',
        averageForks: 3.5,
        ratings: [r('Nick Wiger', 5), r('Mike Mitchell', 2)],
      }),
    ]),
    chainStore: new InMemoryChainStore(),
    cacheMs: 0,
  });

  it('lists themes with their joke units', async () => {
    const res = await request(themeApp).get('/api/themes').expect(200);
    expect(res.body).toEqual([
      expect.objectContaining({
        slug: 'jockdoughberfest-2017',
        episodeCount: 1,
        averageScore: 3.5,
        units: [{ unit: 'jugs', scores: 2, example: '3 jugs' }],
      }),
    ]);
  });

  it('returns one theme with its episodes, or 404', async () => {
    const res = await request(themeApp).get('/api/themes/jockdoughberfest-2017').expect(200);
    expect(res.body.episodes[0].shortTitle).toBe('Hooters with Jon Gabrus');
    await request(themeApp).get('/api/themes/nope').expect(404);
  });

  it('compares the hosts', async () => {
    const res = await request(themeApp).get('/api/hosts').expect(200);
    expect(res.body).toMatchObject({ together: 2, nickHigher: 1, mitchHigher: 1, same: 0 });
    expect(res.body.nickLikedMore[0].episode.slug).toBe('Taco Bell with Jack Allison');
  });

  it('ranks chains by host and food type', async () => {
    const res = await request(themeApp).get('/api/rankings').expect(200);
    expect(res.body.hosts.nick.top[0]).toMatchObject({ slug: 'taco-bell', average: 5 });
    expect(res.body.foodTypes[0]).toMatchObject({ id: 'mexican', chains: 1, average: 3.5 });
    expect(res.body.scorers).toEqual({ harshest: [], kindest: [] });
  });
});
