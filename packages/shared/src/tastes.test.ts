import { describe, expect, it } from 'vitest';
import type { AudioInsights, StoredItemVerdict } from './audioInsights.js';
import type { EpisodeSummary } from './episode.js';
import { guestDishes } from './guests.js';
import { buildScoreChanges, buildTastes } from './tastes.js';

const ep = (slug: string, restaurant: string, releaseDate: string): EpisodeSummary => ({
  slug,
  title: slug,
  restaurant,
  releaseDate,
  series: 'main',
  guests: [],
  wikiUrl: '',
});
const v = (
  person: string,
  item: string,
  verdict: StoredItemVerdict['verdict'],
  kind?: StoredItemVerdict['kind'],
): StoredItemVerdict => ({ person, item, verdict, note: `${item} note`, ...(kind && { kind }) });
const read = (
  items: StoredItemVerdict[],
  scoreChanges: AudioInsights['scoreChanges'] = [],
): AudioInsights => ({ items, snackOrWack: [], scoreChanges });

const episodes = [
  ep('tb1', 'Taco Bell', '2016-01-01'),
  ep('tb2', 'Taco Bell', '2020-01-01'),
  ep('mcd', "McDonald's", '2021-01-01'),
];
const insights = new Map([
  [
    'tb1',
    read([
      v('Nick Wiger', 'Crunchwrap Supreme', 'loved', 'taco_burrito'),
      v('Mike Mitchell', 'Nacho Fries', 'disliked', 'side'),
      v('Jon "The Shaman" Gabrus', 'Baja Blast', 'loved', 'drink'),
    ]),
  ],
  [
    'tb2',
    read(
      [
        v('Tiger Wiger', 'Crunchwraps Supreme', 'loved', 'taco_burrito'),
        v('Nick Wiger', 'Chalupa', 'mixed', 'taco_burrito'),
        v('Jon Gabrus', 'Cinnabon Delights', 'disliked', 'dessert'),
      ],
      [{ person: 'Hike Mitchell', restaurant: 'Taco Bell', from: 4, to: 3.5, at: '1:00:00' }],
    ),
  ],
  [
    'mcd',
    read(
      [v('Mike Mitchell', 'Big Mac', 'liked', 'burger')],
      [
        { person: 'Nick Wiger', restaurant: "McDonald's", from: null, to: 4, at: '0:30:00' },
        { person: 'Mike Mitchell', restaurant: 'Nowhere Burgers', from: 3, to: 4, at: '0:50:00' },
      ],
    ),
  ],
]);

describe('buildTastes', () => {
  const tastes = buildTastes(episodes, insights);
  const [nick, mitch] = tastes.hosts;

  it('counts each host’s verdicts, joke names included', () => {
    expect(tastes.readEpisodes).toBe(3);
    expect(nick!.counts).toEqual({ loved: 2, liked: 0, mixed: 1, disliked: 0 });
    expect(mitch!.counts).toEqual({ loved: 0, liked: 1, mixed: 0, disliked: 1 });
  });

  it('groups by kind of dish once there are enough verdicts', () => {
    expect(nick!.kinds).toEqual([
      {
        kind: 'taco_burrito',
        label: 'Tacos and burritos',
        loved: 2,
        liked: 0,
        mixed: 1,
        disliked: 0,
        share: 67,
      },
    ]);
    expect(mitch!.kinds).toEqual([]);
  });

  it('merges a dish across visits for loved and disliked', () => {
    expect(nick!.loved).toEqual([
      {
        item: 'Crunchwraps Supreme',
        chain: { slug: 'taco-bell', name: 'Taco Bell' },
        times: 2,
        note: 'Crunchwraps Supreme note',
      },
    ]);
    expect(mitch!.disliked.map((d) => d.item)).toEqual(['Nacho Fries']);
  });
});

describe('guestDishes', () => {
  it('lists a guest’s verdicts newest first, with the chain', () => {
    expect(
      guestDishes('jon-gabrus', episodes, insights).map((d) => [d.item, d.verdict, d.chain?.name]),
    ).toEqual([
      ['Cinnabon Delights', 'disliked', 'Taco Bell'],
      ['Baja Blast', 'loved', 'Taco Bell'],
    ]);
  });
});

describe('buildScoreChanges', () => {
  const changes = buildScoreChanges(episodes, insights);

  it('lists changes newest first, linking chains it knows', () => {
    expect(changes.changes.map((c) => [c.person, c.restaurant, c.chain?.slug, c.to])).toEqual([
      ['Nick Wiger', "McDonald's", 'mcdonalds', 4],
      ['Mike Mitchell', 'Nowhere Burgers', undefined, 4],
      ['Mike Mitchell', 'Taco Bell', 'taco-bell', 3.5],
    ]);
  });

  it('counts each person’s changes and which way', () => {
    expect(changes.people).toEqual([
      { name: 'Mike Mitchell', changes: 2, up: 1, down: 1 },
      { name: 'Nick Wiger', changes: 1, up: 0, down: 0 },
    ]);
  });
});
