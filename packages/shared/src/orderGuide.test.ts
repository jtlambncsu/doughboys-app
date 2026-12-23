import { describe, expect, it } from 'vitest';
import type { AudioInsights, StoredItemVerdict } from './audioInsights.js';
import type { EpisodeSummary } from './episode.js';
import { buildOrderGuide, buildSnackOrWack, personName } from './orderGuide.js';

const ep = (slug: string, restaurant: string, releaseDate: string): EpisodeSummary => ({
  slug,
  title: slug,
  restaurant,
  releaseDate,
  series: 'main',
  guests: [],
  wikiUrl: '',
});
const v = (item: string, verdict: StoredItemVerdict['verdict'], note = ''): StoredItemVerdict => ({
  item,
  person: 'Nick Wiger',
  verdict,
  note,
});
const read = (
  items: StoredItemVerdict[],
  snackOrWack: AudioInsights['snackOrWack'] = [],
): AudioInsights => ({ items, snackOrWack, scoreChanges: [] });

const episodes = [
  ep('tb1', 'Taco Bell', '2016-01-01'),
  ep('tb2', 'Taco Bell', '2020-01-01'),
  ep('mcd', "McDonald's", '2021-01-01'),
  ep('bk', 'Burger King', '2022-01-01'),
];
const insights = new Map([
  ['tb1', read([v('Crunchwrap Supreme', 'loved'), v('Nacho Fries', 'disliked', 'soggy')])],
  [
    'tb2',
    read(
      [v('Crunchwraps Supreme', 'liked'), v('Baja Blast', 'loved'), v('Chalupa', 'mixed')],
      [{ item: 'Baja Blast', person: 'Tiger Wiger', verdict: 'snack' }],
    ),
  ],
  [
    'mcd',
    read(
      [v('Big Mac', 'liked')],
      [
        { item: 'McRib', person: 'Mike "Jelly" Mitchell', verdict: 'wack' },
        { item: 'Fries', person: 'Jon "The Shaman" Gabrus', verdict: 'snack' },
      ],
    ),
  ],
]);

describe('buildOrderGuide', () => {
  const guide = buildOrderGuide(episodes, insights);

  it('lists chains with verdicts, most read first', () => {
    expect(guide.map((g) => [g.chain.name, g.episodes, g.dishes])).toEqual([
      ['Taco Bell', 2, 4],
      ["McDonald's", 1, 1],
    ]);
  });

  it('picks dishes to order and to skip', () => {
    const [tacoBell] = guide;
    expect(tacoBell!.order.map((i) => i.item)).toEqual(['Crunchwraps Supreme', 'Baja Blast']);
    expect(tacoBell!.skip.map((i) => [i.item, i.notes])).toEqual([['Nacho Fries', ['soggy']]]);
  });
});

describe('buildSnackOrWack', () => {
  const archive = buildSnackOrWack(episodes, insights);

  it('lists every call newest first, with names cleaned up and the chain', () => {
    expect(archive.calls.map((c) => [c.item, c.person, c.verdict, c.chain?.name])).toEqual([
      ['McRib', 'Mike Mitchell', 'wack', "McDonald's"],
      ['Fries', 'Jon Gabrus', 'snack', "McDonald's"],
      ['Baja Blast', 'Nick Wiger', 'snack', 'Taco Bell'],
    ]);
  });

  it('tallies each person', () => {
    expect(archive.people).toContainEqual({ name: 'Mike Mitchell', snack: 0, wack: 1 });
    expect(archive.people).toHaveLength(3);
  });

  it('names hosts and guests consistently', () => {
    expect(personName('Hike Mitchell')).toBe('Mike Mitchell');
    expect(personName('Alana Johnston 🔪')).toBe('Alana Johnston');
    expect(personName(' Somebody ')).toBe('Somebody');
  });
});
