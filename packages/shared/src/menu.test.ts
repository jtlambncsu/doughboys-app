import { describe, expect, it } from 'vitest';
import type { AudioInsights } from './audioInsights.js';
import { buildEras } from './eras.js';
import type { EpisodeSummary, Rating } from './episode.js';
import { buildMenuHallOfFame } from './menu.js';

const ep = (
  slug: string,
  restaurant: string,
  releaseDate: string,
  extra: Partial<EpisodeSummary> = {},
): EpisodeSummary => ({
  slug,
  title: slug,
  restaurant,
  releaseDate,
  series: 'main',
  guests: [],
  wikiUrl: '',
  ...extra,
});
const row = (person: string, forks: number, ordered: string[] = []): Rating => ({
  person,
  forks,
  unit: 'forks',
  raw: `${forks} forks`,
  ordered,
});
const verdict = (
  item: string,
  person: string,
  v: 'loved' | 'liked' | 'mixed' | 'disliked',
  kind?: 'side' | 'burger',
) => ({ item, person, verdict: v, note: '', ...(kind && { kind }) });

const episodes = [
  ep('mcd-1', "McDonald's", '2015-03-01', {
    averageForks: 4,
    plate: 'golden',
    guests: ['Jon Gabrus'],
  }),
  ep('mcd-2', "McDonald's", '2020-03-01', {
    averageForks: 3,
    guests: ['Nick Wiger', 'Amelia Marino'],
  }),
  ep('bk', 'Burger King', '2020-06-01', { averageForks: 2, guests: ['Carl Tart', 'Jon Gabrus'] }),
];
const ratings = new Map<string, Rating[]>([
  ['mcd-1', [row('Nick Wiger', 4, ['Big Mac', 'Fries']), row('Mike Mitchell', 4, ['Big Mac'])]],
  ['mcd-2', [row('Nick Wiger', 3, ['a Big Mac (no pickles)']), row('Mike Mitchell', 3)]],
  ['bk', [row('Nick Wiger', 2, ['Whopper']), row('Mike Mitchell', 2, ['Whopper'])]],
]);
const insights = new Map<string, AudioInsights>([
  [
    'mcd-2',
    {
      items: [
        verdict('Fries', 'Nick Wiger', 'loved', 'side'),
        verdict('fries', 'Mike Mitchell', 'loved', 'side'),
        verdict('Big Mac', 'Nick Wiger', 'liked', 'burger'),
      ],
      snackOrWack: [{ item: 'Chips', person: 'Nick Wiger', verdict: 'snack' }],
      scoreChanges: [],
      bits: [
        { name: 'Spoonman', note: '', at: '1:00' },
        { name: 'One Off', note: '', at: '2:00' },
      ],
    },
  ],
  [
    'bk',
    {
      items: [
        verdict('Whopper', 'Nick Wiger', 'disliked', 'burger'),
        verdict('Whopper', 'Mike Mitchell', 'mixed', 'burger'),
      ],
      snackOrWack: [],
      scoreChanges: [],
      bits: [{ name: 'Spoonman', note: '', at: '1:00' }],
    },
  ],
]);

describe('buildMenuHallOfFame', () => {
  it('ranks dishes by verdicts per chain, and counts the wiki’s orders', () => {
    const menu = buildMenuHallOfFame(episodes, ratings, insights);
    expect(menu.readEpisodes).toBe(2);
    expect(menu.loved).toEqual([
      expect.objectContaining({
        item: 'Fries',
        chain: { slug: 'mcdonalds', name: "McDonald's" },
        kind: 'side',
        loved: 2,
        score: 4,
      }),
    ]);
    // One verdict isn't enough for the lists.
    expect(menu.loved.map((i) => i.item)).not.toContain('Big Mac');
    expect(menu.hated[0]).toMatchObject({ item: 'Whopper', score: -2 });
    expect(menu.mostOrdered[0]).toMatchObject({ item: 'Big Mac', orders: 3, episodes: 2 });
    expect(menu.kinds.map((k) => [k.kind, k.best?.item, k.worst?.item])).toEqual([
      ['burger', undefined, 'Whopper'],
      ['side', 'Fries', undefined],
    ]);
    expect(menu.kinds.map((k) => [k.top.map((i) => i.item), k.bottom.map((i) => i.item)])).toEqual([
      [[], ['Whopper']],
      [['Fries'], []],
    ]);
  });
});

describe('buildEras', () => {
  it('sums up each year, with bits heard in enough episodes', () => {
    const eras = buildEras(episodes, ratings, insights);
    expect(eras.years.map((y) => y.year)).toEqual([2015, 2020]);
    const [y2015, y2020] = eras.years;
    expect(y2015).toMatchObject({ episodes: 1, average: 4, plateShare: 1, guestsPerEpisode: 1 });
    expect(y2020).toMatchObject({
      episodes: 2,
      average: 2.5,
      nick: 2.5,
      plateShare: 0,
      // The host and the producer aren't guests.
      guestsPerEpisode: 1,
      read: 2,
      snackOrWack: 1,
    });
    expect(y2020!.best?.slug).toBe('mcd-2');
    expect(y2020!.worst?.slug).toBe('bk');
    // Spoonman is in 2 episodes, under the 3 needed.
    expect(eras.bits).toEqual([]);
    expect(
      buildEras(
        [...episodes, ep('x', 'X', '2021-01-01')],
        ratings,
        new Map([
          ...insights,
          [
            'x',
            {
              items: [],
              snackOrWack: [],
              scoreChanges: [],
              bits: [{ name: 'Spoonman', note: '', at: '1:00' }],
            },
          ],
        ]),
      ).bits,
    ).toEqual([{ name: 'Spoonman', episodes: 3, firstYear: 2020, lastYear: 2021 }]);
  });
});
