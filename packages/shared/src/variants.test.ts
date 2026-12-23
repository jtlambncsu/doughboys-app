import { describe, expect, it } from 'vitest';
import { chainLeaderboard, chainRow } from './chains.js';
import type { EpisodeSummary } from './episode.js';
import { withVariant } from './variants.js';

const ep = (
  title: string,
  restaurant: string,
  averageForks?: number,
  extra: Partial<EpisodeSummary> = {},
): EpisodeSummary => ({
  slug: title,
  title,
  restaurant,
  releaseDate: '2020-01-01',
  series: 'main',
  guests: [],
  wikiUrl: '',
  ...(averageForks !== undefined && { averageForks }),
  ...extra,
});

describe('withVariant', () => {
  it('moves a spin-off to its chain and marks it special', () => {
    expect(withVariant(ep('Toronto with Norm', "McDonald's Canada", 4))).toMatchObject({
      restaurant: "McDonald's",
      special: 'In Canada',
    });
  });

  it('marks listed tie-in episodes filed under the chain itself', () => {
    expect(withVariant(ep("Dunkin' 4 with Shaun Diston", "Dunkin' Donuts", 2))).toMatchObject({
      restaurant: "Dunkin' Donuts",
      special: 'Avengers menu',
    });
  });

  it('leaves everything else alone', () => {
    const plain = ep("Dunkin' 3 with Someone", "Dunkin' Donuts", 3);
    expect(withVariant(plain)).toEqual(plain);
  });
});

describe('special visits and chain scores', () => {
  const visits = [
    ep('McDonald’s 1', "McDonald's", 4, { plate: 'golden' }),
    ep('McDonald’s 2', "McDonald's", 3),
    withVariant(ep('Toronto', "McDonald's Canada", 5, { plate: 'platinum' })),
  ];

  it('lists the visit with the chain but leaves it out of the figures', () => {
    const row = chainRow('mcdonalds', visits);
    expect(row).toMatchObject({
      averageForks: 3.5,
      visits: 3,
      ratedVisits: 2,
      plates: { golden: 1, platinum: 0 },
    });
    expect(row).not.toHaveProperty('club', 'platinum');
  });

  it('gives a chain with only special visits no leaderboard row', () => {
    expect(chainLeaderboard([withVariant(ep('x', 'Starbucks Reserve', 4))])).toEqual([]);
  });
});
