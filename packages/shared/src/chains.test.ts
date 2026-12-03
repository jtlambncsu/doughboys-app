import { describe, expect, it } from 'vitest';
import { chainLeaderboard, chainSlug, chainsInEpisodes } from './chains.js';
import type { ChainInfo, EpisodeSummary } from './episode.js';

const episode = (overrides: Partial<EpisodeSummary>): EpisodeSummary => ({
  slug: 'x',
  title: 'x',
  series: 'main',
  guests: [],
  wikiUrl: 'https://doughboys.fandom.com/wiki/x',
  ...overrides,
});

describe('chainLeaderboard', () => {
  it('averages rated visits, counts every visit, ranks best first', () => {
    const board = chainLeaderboard([
      episode({ slug: 'a1', restaurant: 'A', averageForks: 2, releaseDate: '2016-01-01' }),
      episode({ slug: 'a2', restaurant: 'A', averageForks: 3, releaseDate: '2020-01-01' }),
      episode({ slug: 'a3', restaurant: 'A', releaseDate: '2024-01-01' }), // unrated revisit
      episode({ slug: 'b', restaurant: 'B', averageForks: 4.5 }),
      episode({ slug: 'p', restaurant: 'Platinum', averageForks: 5.5 }),
      episode({ slug: 'c', restaurant: 'C' }), // never rated: left out
      episode({ slug: 'none', averageForks: 5 }), // no restaurant: left out
    ]);
    const none = { platinum: 0, golden: 0 };
    // Scores are pulled toward the overall average, 3.75 here.
    expect(board).toEqual([
      {
        slug: 'platinum',
        name: 'Platinum',
        averageForks: 5.5,
        score: 4.33,
        visits: 1,
        ratedVisits: 1,
        latestEpisode: 'p',
        plates: none,
      },
      {
        slug: 'b',
        name: 'B',
        averageForks: 4.5,
        score: 4,
        visits: 1,
        ratedVisits: 1,
        latestEpisode: 'b',
        plates: none,
      },
      {
        slug: 'a',
        name: 'A',
        averageForks: 2.5,
        score: 3.13,
        visits: 3,
        ratedVisits: 2,
        latestEpisode: 'a3',
        plates: none,
      },
    ]);
  });

  it('adds category and website when known', () => {
    const info = new Map<string, ChainInfo>([
      ['Taco Bell', { name: 'Taco Bell', category: 'restaurant', domain: 'tacobell.com' }],
      ['Kiwi', { name: 'Kiwi', category: 'produce', domain: null }],
    ]);
    const board = chainLeaderboard(
      [
        episode({ restaurant: 'Taco Bell', averageForks: 4 }),
        episode({ restaurant: 'Kiwi', averageForks: 3 }),
      ],
      info,
    );
    expect(board[0]).toMatchObject({ category: 'restaurant', domain: 'tacobell.com' });
    expect(board[1]).toMatchObject({ category: 'produce' });
    expect(board[1]).not.toHaveProperty('domain');
  });
});

describe('ranking by score (ADR 0020)', () => {
  it('puts a track record above one perfect visit', () => {
    const board = chainLeaderboard([
      episode({ slug: 'once', restaurant: 'Once', averageForks: 5 }),
      ...[4.5, 4.75, 4.5].map((f, i) =>
        episode({ slug: `often${i}`, restaurant: 'Often', averageForks: f }),
      ),
      ...[2, 2.5, 3, 3].map((f, i) =>
        episode({ slug: `meh${i}`, restaurant: 'Meh', averageForks: f }),
      ),
    ]);
    expect(board.map((c) => c.name)).toEqual(['Often', 'Once', 'Meh']);
  });
});

describe('plate clubs (ADR 0020)', () => {
  it('counts every plate earned, with membership from the most recent rated visit', () => {
    const [chain] = chainLeaderboard([
      episode({
        slug: '1',
        restaurant: 'A',
        averageForks: 5,
        plate: 'platinum',
        releaseDate: '2016-01-01',
      }),
      episode({
        slug: '2',
        restaurant: 'A',
        averageForks: 4.5,
        plate: 'golden',
        releaseDate: '2018-01-01',
      }),
      episode({
        slug: '3',
        restaurant: 'A',
        averageForks: 4,
        plate: 'golden',
        releaseDate: '2020-01-01',
      }),
      episode({ slug: '4', restaurant: 'A', releaseDate: '2024-01-01' }), // unrated: ignored
    ]);
    expect(chain).toMatchObject({ plates: { platinum: 1, golden: 2 }, club: 'golden' });
  });

  it('drops out of the club when the latest visit misses', () => {
    const [chain] = chainLeaderboard([
      episode({
        slug: '1',
        restaurant: 'A',
        averageForks: 5,
        plate: 'platinum',
        releaseDate: '2016-01-01',
      }),
      episode({ slug: '2', restaurant: 'A', averageForks: 3, releaseDate: '2020-01-01' }),
    ]);
    expect(chain!.plates).toEqual({ platinum: 1, golden: 0 });
    expect(chain).not.toHaveProperty('club');
  });
});

describe('chainSlug', () => {
  it.each([
    ['Which Wich?', 'which-wich'],
    ['A&W Canada', 'a-and-w-canada'],
    ["McDonald's", 'mcdonalds'],
    ['Sweetfin Poké', 'sweetfin-poke'],
    ['7-Eleven', '7-eleven'],
    ['Papa Johns', 'papa-johns'],
    ["Papa John's", 'papa-johns'],
  ])('%j → %j', (name, slug) => {
    expect(chainSlug(name)).toBe(slug);
  });

  it('merges spelling variants into one chain, named by the most common spelling', () => {
    const board = chainLeaderboard(
      [
        episode({ slug: '1', restaurant: "Papa John's", averageForks: 3 }),
        episode({ slug: '2', restaurant: "Papa John's", averageForks: 4 }),
        episode({ slug: '3', restaurant: 'Papa Johns', averageForks: 2 }),
      ],
      new Map([
        ['Papa Johns', { name: 'Papa Johns', category: 'restaurant', domain: 'papajohns.com' }],
      ]),
    );
    expect(board).toEqual([
      expect.objectContaining({
        slug: 'papa-johns',
        name: "Papa John's",
        visits: 3,
        averageForks: 3,
        domain: 'papajohns.com',
      }),
    ]);
  });
});

describe('chainsInEpisodes', () => {
  it('lists each restaurant with up to three episode titles', () => {
    const map = chainsInEpisodes(
      ['1', '2', '3', '4'].map((n) => episode({ title: `Ep ${n}`, restaurant: 'A' })),
    );
    expect(map.get('A')).toEqual(['Ep 1', 'Ep 2', 'Ep 3']);
  });
});
