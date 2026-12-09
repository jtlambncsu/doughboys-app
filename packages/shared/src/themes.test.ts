import { describe, expect, it } from 'vitest';
import type { EpisodeSummary, Rating } from './episode.js';
import { buildThemes, themeOf, themeSummary, titleWithoutTheme } from './themes.js';

const ep = (title: string, releaseDate: string): EpisodeSummary => ({
  slug: title,
  title,
  releaseDate,
  series: 'main',
  guests: [],
  wikiUrl: '',
});
const row = (
  person: string,
  forks: number | null,
  unit: string,
  raw = `${forks} ${unit}`,
): Rating => ({
  person,
  forks,
  unit,
  raw,
  ordered: [],
});

describe('themeOf', () => {
  it.each([
    ['Drac-Dough-Ber-Fang 🧛: STK with Stavros Halkias', 'drac-dough-ber-fang-2026'],
    ['Yarrrdoughbarrrchest 🏴‍☠️☠️: Pirate’s Booty with Jon Gabrus', 'yarrrctdoughbarrrchest-2022'],
    ['Maynk 2: Paynke: Election with Jess McKenna', 'maynk-2-2024'],
    ['Maynk: Fight Club with Eva Anderson', 'maynk-2023'],
    ["Garden of Eatin': Tutti-Fruitti: Mangos", 'garden-of-eatin-2024'],
  ])('puts %j in %s', (title, slug) => {
    expect(themeOf(title)?.slug).toBe(slug);
  });

  it('leaves out tournaments and plain episodes', () => {
    expect(themeOf('The Slice is Right 🍕: Juggernaut Region')).toBeUndefined();
    expect(themeOf('Taco Bell with Jack Allison')).toBeUndefined();
  });

  it('shortens titles', () => {
    const theme = themeOf('Love Week ❤️: See’s Candies with John Hodgman')!;
    expect(titleWithoutTheme('Love Week ❤️: See’s Candies with John Hodgman', theme)).toBe(
      'See’s Candies with John Hodgman',
    );
  });
});

describe('buildThemes', () => {
  const later = ep(
    'Friendly Green Grocer Mitch’s Grocery Store Month 🛒: Trader Joe’s',
    '2020-07-09',
  );
  const earlier = ep('Friendly Green Grocer Mitch’s Grocery Store Month 🛒: Ralphs', '2020-07-02');
  const ratings = new Map([
    // Out of 10 carts: not counted in the average.
    [later.slug, [row('Nick Wiger', 7.5, 'carts'), row('Mike Mitchell', 8, 'carts')]],
    [earlier.slug, [row('Nick Wiger', 3, 'cart'), row('Mike Mitchell', 4, 'forks')]],
  ]);
  const [theme] = buildThemes([later, earlier, ep('Taco Bell', '2020-07-03')], ratings);

  it('groups episodes oldest first, with short titles and averages', () => {
    expect(theme!.slug).toBe('grocery-store-month-2020');
    expect(theme!.episodes.map((e) => e.shortTitle)).toEqual(['Ralphs', 'Trader Joe’s']);
    expect(theme!.episodes.map((e) => e.averageScore)).toEqual([3.5, undefined]);
    expect(theme!.averageScore).toBe(3.5);
    expect(theme!.first).toBe('2020-07-02');
  });

  it('counts joke units together, singular or plural', () => {
    expect(theme!.units).toEqual([{ unit: 'carts', scores: 3, example: '3 cart' }]);
  });

  it('summarizes without the episodes', () => {
    const summary = themeSummary(theme!);
    expect(summary).not.toHaveProperty('episodes');
    expect(summary.episodeCount).toBe(2);
  });
});
