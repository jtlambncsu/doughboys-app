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
