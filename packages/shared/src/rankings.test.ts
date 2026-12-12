import { describe, expect, it } from 'vitest';
import type { ChainInfo, EpisodeSummary, Rating } from './episode.js';
import { buildRankings } from './rankings.js';

const ep = (
  slug: string,
  restaurant: string,
  averageForks: number | undefined,
  releaseDate = '2020-01-01',
): EpisodeSummary => ({
  slug,
  title: slug,
  restaurant,
  releaseDate,
  series: 'main',
  guests: [],
  wikiUrl: '',
  ...(averageForks !== undefined && { averageForks }),
});
const row = (person: string, forks: number | null, unit = 'forks'): Rating => ({
  person,
  forks,
  unit,
  raw: `${forks} ${unit}`,
  ordered: [],
});

describe('buildRankings', () => {
  const episodes = [
    ep('taco-1', 'Taco Bell', 4.5),
    ep('taco-2', 'Taco Bell', 4),
    ep('olive', 'Olive Garden', 2),
    ep('aldi', 'Aldi', 3),
    ep('ice', 'Baskin-Robbins', 4),
    ep('joke', 'Bad Chain', 50),
  ];
  const ratings = new Map<string, Rating[]>([
    ['taco-1', [row('Nick Wiger', 5), row('Mike Mitchell', 4), row('Jon Gabrus', 4.5)]],
    ['taco-2', [row('Nick Wiger', 4.5), row('Mike Mitchell', 3.5), row('Jon Gabrus', 4)]],
    ['olive', [row('Nick Wiger', 1.5), row('Mike Mitchell', 2.5), row('Jon Gabrus', 2)]],
    ['aldi', [row('Nick Wiger', 3), row('Mike Mitchell', 3), row('Jon Gabrus', 3)]],
    ['ice', [row('Nick Wiger', 4, 'spoons'), row('Mike Mitchell', 4, 'spoons')]],
    ['joke', [row('Nick Wiger', 50), row('Mike Mitchell', 2)]],
  ]);
  const info = new Map<string, ChainInfo>([
    ['Aldi', { name: 'Aldi', category: 'grocery', domain: null }],
  ]);

  it('lists each host’s favourite and least favourite chains', () => {
    const { hosts } = buildRankings(episodes, ratings, info);
    expect(hosts.nick.top[0]).toMatchObject({ slug: 'taco-bell', average: 4.75, visits: 2 });
    expect(hosts.nick.bottom[0]).toMatchObject({ slug: 'olive-garden', average: 1.5 });
    // Spoons and joke scores above 5 are left out.
    expect(hosts.nick.scored).toBe(4);
    expect(hosts.mitch.top.map((p) => p.slug)).not.toContain('baskin-robbins');
  });

  it('groups chains by food type, with categories for anything not a restaurant', () => {
    const withMystery = [...episodes, ep('mystery', 'Mystery Diner', 3)];
    const withMysteryRatings = new Map(ratings).set('mystery', [
      row('Nick Wiger', 3),
      row('Mike Mitchell', 3),
    ]);
    const { foodTypes } = buildRankings(withMystery, withMysteryRatings, info);
    expect(foodTypes.map((t) => t.id).sort()).toEqual(
      ['dessert', 'grocery', 'italian', 'mexican', 'unsorted'].sort(),
    );
    const mexican = foodTypes.find((t) => t.id === 'mexican')!;
    expect(mexican).toMatchObject({ chains: 1, ratedVisits: 2 });
    expect(mexican.best).toMatchObject({ slug: 'taco-bell', visits: 2 });
    // Chains missing from CUISINES fall into "Not sorted yet". The 50-fork joke chain has no
    // usable score, so it isn't counted.
    const unsorted = foodTypes.find((t) => t.id === 'unsorted')!;
    expect(unsorted).toMatchObject({ unsorted: true, chains: 1, ratedVisits: 1 });
  });

  it('finds the harshest and kindest scorers against the rest of the table', () => {
    const { scorers } = buildRankings(episodes, ratings, info, { minScored: 4 });
    // Jon Gabrus matches the table every time, so he's on neither list.
    expect(scorers.kindest.map((s) => s.name)).toEqual(['Nick Wiger']);
    expect(scorers.harshest.map((s) => s.name)).toEqual(['Mike Mitchell']);
    expect(scorers.harshest[0]).toMatchObject({ host: 'mitch', scored: 4, gap: -0.19 });
  });
});
