import request from 'supertest';
import { describe, expect, it } from 'vitest';
import type { Episode, TournamentMatch } from '@doughboys-app/shared';
import { createApp } from '../app.js';
import { InMemoryChainStore } from '../chains/memory.js';
import { InMemoryEpisodeStore } from '../stores/memory.js';
import { buildTournaments, tournamentRecords } from './build.js';
import { InMemoryTournamentStore } from './memory.js';
import { hashOf, MAX_READS_PER_RUN, pageText, readTournamentPages } from './read.js';
import type { MatchReader, StoredMatch } from './types.js';
import { TOURNAMENTS } from '@doughboys-app/shared';

const episode = (title: string, releaseDate: string, extra: Partial<Episode> = {}): Episode => ({
  slug: title,
  title,
  series: 'main',
  releaseDate,
  guests: [],
  ratings: [],
  ...extra,
});

const slice = [
  episode("The Slice is Right 🍕: Juggernaut Region with Claudia O'Doherty", '2018-03-01', {
    restaurant: "Domino's",
  }),
  episode('The Slice is Right 🍕: Food Court Region with Eva Anderson', '2018-03-06', {
    series: 'double',
  }),
  episode('The Slice is Right 🍕: Finals with Paul Scheer', '2018-03-29'),
  episode('Taco Bell with Jack Allison', '2015-05-14', { restaurant: 'Taco Bell' }),
  episode('Pizza Hut 3 with Brendan James', '2017-01-01', { restaurant: 'Pizza Hut' }),
];

const stored = (slug: string, match: TournamentMatch): StoredMatch => ({
  slug,
  textHash: 'h',
  match,
  readAt: '2026-12-02T00:00:00Z',
});

const results = [
  stored(slice[0]!.slug, {
    competitors: ["Domino's", 'Pizza Hut'],
    winner: "Domino's",
    summary: "Domino's beat Pizza Hut.",
    championship: false,
  }),
  stored(slice[2]!.slug, {
    competitors: ['Blaze Pizza', 'Costco', "Domino's"],
    winner: "Domino's",
    summary: "Domino's won the final vote.",
    championship: true,
  }),
];

const known = new Map([
  ['domino-s', { domain: 'dominos.com' }],
  ['dominos', { domain: 'dominos.com' }],
  ['pizza-hut', { domain: 'pizzahut.com' }],
]);

describe('buildTournaments', () => {
  it('groups rounds in order, links chains and crowns the champion', () => {
    const [tournament] = buildTournaments(slice, results, known);
    expect(tournament).toMatchObject({
      slug: 'the-slice-is-right-2018',
      name: 'The Slice is Right',
      year: 2018,
      emoji: '🍕',
      episodes: 3,
      champions: [{ name: "Domino's", chain: { slug: 'dominos', domain: 'dominos.com' } }],
    });
    expect(tournament!.rounds.map((r) => [r.name, r.stage, r.episode.series])).toEqual([
      ['Juggernaut Region', 'region', 'main'],
      ['Food Court Region', 'region', 'double'],
      ['Finals', 'final', 'main'],
    ]);
    expect(tournament!.rounds[0]!.match!.competitors).toEqual([
      { name: "Domino's", chain: { slug: 'dominos', domain: 'dominos.com' } },
      { name: 'Pizza Hut', chain: { slug: 'pizza-hut', domain: 'pizzahut.com' } },
    ]);
    expect(tournament!.rounds[1]).not.toHaveProperty('match'); // not read yet
  });

  it('has no champion until the championship is read', () => {
    const [tournament] = buildTournaments(slice, results.slice(0, 1), known);
    expect(tournament!.champions).toEqual([]);
  });

  it('uses hand-set champions when the story is twisty (co-champions, retcons)', () => {
    const bowl = [episode('BOWL 🍲: Finale with Lauren Lapkus and Nicole Byer', '2023-03-30')];
    const [tournament] = buildTournaments(
      bowl,
      [
        stored(bowl[0]!.slug, {
          competitors: ['Sweetfin', 'Chipotle', 'sweetgreen'],
          winner: null,
          summary: 'Chipotle and sweetgreen shared the cup.',
          championship: true,
        }),
      ],
      new Map([['chipotle', { domain: 'chipotle.com' }]]),
    );
    expect(tournament!.champions).toEqual([
      { name: 'Chipotle', chain: { slug: 'chipotle', domain: 'chipotle.com' } },
      { name: 'sweetgreen' },
    ]);
    expect(tournament!.championNote).toMatch(/Co-champions/);
    expect(tournamentRecords([tournament!], 'chipotle')[0]).toMatchObject({
      result: 'Chompion',
      champion: true,
    });
  });

  it('gives chains their tournament record', () => {
    const tournaments = buildTournaments(slice, results, known);
    expect(tournamentRecords(tournaments, 'dominos')).toEqual([
      {
        tournament: 'the-slice-is-right-2018',
        name: 'The Slice is Right',
        year: 2018,
        emoji: '🍕',
        result: 'Chompion',
        champion: true,
      },
    ]);
    expect(tournamentRecords(tournaments, 'pizza-hut')[0]).toMatchObject({
      result: 'Out in Juggernaut Region',
      champion: false,
    });
    expect(tournamentRecords(tournaments, 'taco-bell')).toEqual([]);
  });
});

describe('readTournamentPages', () => {
  const def = TOURNAMENTS.find((t) => t.slug === 'the-slice-is-right-2018')!;
  const page = (n: number) => ({
    slug: `Episode ${n}`,
    title: `Episode ${n}`,
    tournament: def,
    wikitext: `Page ${n} [[File:x.jpg|thumb]] {{Navbox|stuff}}`,
  });
  const reader = (): MatchReader & { calls: string[] } => {
    const calls: string[] = [];
    return {
      calls,
      read: async ({ title, tournament, text }) => {
        calls.push(`${title} | ${tournament} | ${text}`);
        return { competitors: ['A', 'B'], winner: 'A', summary: 'A won.', championship: false };
      },
    };
  };

  it('reads new pages once, and again only when the page changes', async () => {
    const store = new InMemoryTournamentStore();
    const first = reader();
    expect(await readTournamentPages({ store, reader: first }, [page(1), page(2)])).toEqual({
      read: 2,
      failed: 0,
      waiting: 0,
    });
    expect(first.calls[0]).toBe('Episode 1 | The Slice is Right (2018) | Page 1  ');

    const second = reader();
    await readTournamentPages({ store, reader: second }, [page(1), page(2)]);
    expect(second.calls).toEqual([]);

    const edited = { ...page(2), wikitext: 'Page 2, edited' };
    await readTournamentPages({ store, reader: second }, [page(1), edited]);
    expect(second.calls).toHaveLength(1);
    expect((await store.all()).find((m) => m.slug === 'Episode 2')?.textHash).toBe(
      hashOf(pageText('Page 2, edited')),
    );
  });

  it('reads at most a batch per run, and skips failures without stopping', async () => {
    const pages = Array.from({ length: MAX_READS_PER_RUN + 5 }, (_, i) => page(i));
    const failing: MatchReader = {
      read: async ({ title }) => {
        if (title === 'Episode 3') throw new Error('Claude is busy');
        return { competitors: [], winner: null, summary: '', championship: false };
      },
    };
    const result = await readTournamentPages(
      { store: new InMemoryTournamentStore(), reader: failing },
      pages,
    );
    expect(result).toEqual({ read: MAX_READS_PER_RUN - 1, failed: 1, waiting: 5 });
  });
});

describe('tournament routes', () => {
  const app = createApp({
    store: new InMemoryEpisodeStore(slice),
    chainStore: new InMemoryChainStore([
      { name: "Domino's", category: 'restaurant', domain: 'dominos.com' },
    ]),
    tournamentStore: new InMemoryTournamentStore(results),
    cacheMs: 0,
  });

  it('lists tournaments without their rounds', async () => {
    const res = await request(app).get('/api/tournaments');
    expect(res.body).toEqual([
      expect.objectContaining({
        slug: 'the-slice-is-right-2018',
        champions: [{ name: "Domino's", chain: { slug: 'dominos', domain: 'dominos.com' } }],
      }),
    ]);
    expect(res.body[0]).not.toHaveProperty('rounds');
  });

  it('serves one tournament, or 404', async () => {
    expect(
      (await request(app).get('/api/tournaments/the-slice-is-right-2018')).body.rounds,
    ).toHaveLength(3);
    expect((await request(app).get('/api/tournaments/nope')).status).toBe(404);
  });

  it("adds a chain's tournament record to its page", async () => {
    const res = await request(app).get('/api/chains/dominos');
    expect(res.body.tournaments).toEqual([expect.objectContaining({ result: 'Chompion' })]);
  });
});
