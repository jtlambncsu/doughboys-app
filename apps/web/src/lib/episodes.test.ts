import { describe, expect, it } from 'vitest';
import type { EpisodeSummary } from '@doughboys-app/shared';
import { groupByMonth, latestEpisode, splitTitle } from './episodes';

const episode = (slug: string, releaseDate?: string) =>
  ({ slug, title: slug, series: 'main', guests: [], releaseDate }) as EpisodeSummary;

describe('latestEpisode', () => {
  it('picks the newest release date, ignoring undated episodes', () => {
    expect(
      latestEpisode([episode('a', '2024-01-01'), episode('b'), episode('c', '2025-06-01')])?.slug,
    ).toBe('c');
  });

  it('is undefined when nothing has a date', () => {
    expect(latestEpisode([episode('a')])).toBeUndefined();
  });
});

describe('splitTitle', () => {
  it.each([
    [
      'Drac-Dough-Ber-Fang 🧛: JW Steakhouse with Don’t Stop or We’ll Die',
      { theme: 'Drac-Dough-Ber-Fang 🧛', name: 'JW Steakhouse', guests: 'Don’t Stop or We’ll Die' },
    ],
    ['Chipotle 4 with Raina Huang', { name: 'Chipotle 4', guests: 'Raina Huang' }],
    [
      'TMNT Pizzeria with Podcast: The Ride',
      { name: 'TMNT Pizzeria', guests: 'Podcast: The Ride' },
    ],
    ['Chicken Fight 🐔: Finals', { theme: 'Chicken Fight 🐔', name: 'Finals' }],
    ['Kills Draft', { name: 'Kills Draft' }],
  ])('%s', (title, parts) => {
    expect(splitTitle(title)).toEqual(parts);
  });
});

describe('groupByMonth', () => {
  it('groups consecutive episodes by month and collects their themes', () => {
    const groups = groupByMonth([
      { title: 'A with X', releaseDate: '2026-11-12' },
      { title: 'Drac 🧛: B with Y', releaseDate: '2026-10-29' },
      { title: 'Drac 🧛: C with Z', releaseDate: '2026-10-01' },
      { title: 'D' },
    ]);
    expect(groups.map((g) => [g.key, g.episodes.length, g.themes])).toEqual([
      ['2026-11', 1, []],
      ['2026-10', 2, ['Drac 🧛']],
      ['', 1, []],
    ]);
  });
});
