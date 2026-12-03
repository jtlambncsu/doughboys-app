import { describe, expect, it } from 'vitest';
import type { Chain } from '@doughboys-app/shared';
import { plateClubs, rankChains } from './leaderboard';

const chain = (
  name: string,
  averageForks: number,
  visits: number,
  category?: Chain['category'],
  extra: Partial<Chain> = {},
): Chain => ({
  slug: name.toLowerCase(),
  name,
  averageForks,
  score: averageForks,
  plates: { platinum: 0, golden: 0 },
  visits,
  ratedVisits: visits,
  latestEpisode: name,
  ...(category && { category }),
  ...extra,
});

const chains = [
  chain('Zankou', 5.67, 1, 'restaurant'),
  chain('Albertsons', 4, 2, 'grocery'),
  chain('Tombstone Pizza', 4.2, 1, 'packaged_food'),
  chain('Mangos', 4.1, 1, 'produce'),
  chain('Taco Bell', 3.9, 8, 'restaurant'),
  chain('Mystery', 3, 1), // not classified yet
];

describe('rankChains', () => {
  it('shows places (stores and unclassified chains too) but not products, ranked within the view', () => {
    expect(rankChains(chains, 'restaurants', 'score').map((c) => [c.rank, c.name])).toEqual([
      [1, 'Zankou'],
      [2, 'Albertsons'],
      [3, 'Taco Bell'],
      [4, 'Mystery'],
    ]);
  });

  it('can include everything and sort by visits', () => {
    expect(rankChains(chains, 'all', 'visits').map((c) => c.name)).toEqual([
      'Taco Bell',
      'Albertsons',
      'Zankou',
      'Tombstone Pizza',
      'Mangos',
      'Mystery',
    ]);
  });
});

describe('plateClubs', () => {
  it('lists current members of each club, most plates first, leaving out former members', () => {
    const clubs = plateClubs(
      [
        chain('Once', 5, 1, 'restaurant', { club: 'platinum', plates: { platinum: 1, golden: 0 } }),
        chain('Twice', 5, 2, 'restaurant', {
          club: 'platinum',
          plates: { platinum: 2, golden: 0 },
        }),
        chain('Gold', 4.5, 1, 'restaurant', { club: 'golden', plates: { platinum: 1, golden: 1 } }),
        chain('Former', 3, 2, 'restaurant', { plates: { platinum: 1, golden: 0 } }),
        chain('Mangos', 5, 1, 'produce', { club: 'platinum', plates: { platinum: 1, golden: 0 } }),
      ],
      'restaurants',
    );
    expect(clubs.platinum.map((c) => c.name)).toEqual(['Twice', 'Once']);
    expect(clubs.golden.map((c) => c.name)).toEqual(['Gold']);
  });
});
