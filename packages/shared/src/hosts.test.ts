import { describe, expect, it } from 'vitest';
import type { EpisodeSummary, Rating } from './episode.js';
import { compareHosts, hostOf } from './hosts.js';

describe('hostOf', () => {
  it.each([
    ['Nick Wiger', 'nick'],
    ['Tiger Wiger', 'nick'],
    ['Nick Wine-ger', 'nick'],
    ['Nick Wigru', 'nick'],
    ['Mike Mitchell', 'mitch'],
    ['Hike Mitchell', 'mitch'],
    ['Jersey Mitch', 'mitch'],
    ['Mike "Jelly" Mitchell', 'mitch'],
    ['Nick & Mitch shared', undefined],
    ['shared (Nick and Mitch)', undefined],
    ['Mrs. Mitchell', undefined],
    ['Mike Hanford', undefined],
    ['Nick Rutherford', undefined],
  ])('%j is %s', (person, host) => {
    expect(hostOf(person)).toBe(host);
  });
});

describe('compareHosts', () => {
  const ep = (slug: string, releaseDate: string): EpisodeSummary => ({
    slug,
    title: slug,
    releaseDate,
    series: 'main',
    guests: [],
    wikiUrl: '',
  });
  const row = (person: string, forks: number | null): Rating => ({
    person,
    forks,
    unit: 'forks',
    raw: `${forks} forks`,
    ordered: [],
  });
  const episodes = [
    ep('a', '2020-01-01'),
    ep('b', '2021-01-01'),
    ep('c', '2021-02-01'),
    ep('d', '2021-03-01'),
  ];
  const ratings = new Map([
    ['a', [row('Nick Wiger', 5), row('Mike Mitchell', 1), row('Guest', 3)]],
    ['b', [row('Nick Wiger', 2), row('Hike Mitchell', 4)]],
    ['c', [row('Nick Wiger', 3), row('Mike Mitchell', 3), row('Nick & Mitch shared', 5)]],
    // A joke score above 5 is left out, and so is a visit only one of them scored.
    ['d', [row('Nick Wiger', 4), row('Mike Mitchell', 11)]],
  ]);
  const result = compareHosts(episodes, ratings);

  it('averages each host', () => {
    expect(result.nick).toEqual({ average: 3.5, scored: 4, fives: 1 });
    expect(result.mitch).toEqual({ average: 2.67, scored: 3, fives: 0 });
  });

  it('counts who scored higher where both scored', () => {
    expect(result).toMatchObject({ together: 3, nickHigher: 1, mitchHigher: 1, same: 1 });
    expect(result.nickLikedMore.map((m) => [m.episode.slug, m.nick, m.mitch])).toEqual([
      ['a', 5, 1],
    ]);
    expect(result.mitchLikedMore.map((m) => m.episode.slug)).toEqual(['b']);
  });

  it('splits by year', () => {
    expect(result.byYear).toEqual([
      { year: 2020, nick: 5, mitch: 1, together: 1 },
      { year: 2021, nick: 2.5, mitch: 3.5, together: 2 },
    ]);
  });
});
