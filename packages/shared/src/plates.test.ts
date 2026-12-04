import { describe, expect, it } from 'vitest';
import { countPlates, plateFor } from './plates.js';

const forks = (...scores: (number | null)[]) =>
  scores.map((f) => ({ forks: f, unit: 'forks' as const }));

describe('plateFor', () => {
  it('gives platinum for 5s across the board and golden for 4 or more', () => {
    expect(plateFor(forks(5, 5, 5))).toBe('platinum');
    expect(plateFor(forks(5, 4, 4.5))).toBe('golden');
    expect(plateFor(forks(5, 3.75))).toBeUndefined();
  });

  it('counts joke scores above 5 as 5 and skips people without a number', () => {
    expect(plateFor(forks(5, 6))).toBe('platinum');
    expect(plateFor(forks(5, 5, null))).toBe('platinum');
  });

  it('needs at least two scores, all in forks', () => {
    expect(plateFor(forks(5))).toBeUndefined();
    expect(plateFor(forks(5, null))).toBeUndefined();
    expect(plateFor([...forks(5), { forks: 5, unit: 'spoons' }])).toBeUndefined();
  });

  it("counts a theme's stand-ins for forks", () => {
    expect(plateFor([5, 5, 5].map((f) => ({ forks: f, unit: 'Umbrellas' })))).toBe('platinum');
  });

  it('gives no plate when everyone scored above 5 (another scale, e.g. 10 carts)', () => {
    // Trader Joe's in Grocery Store Month: 7.5, 7.5, 7.5 and 8 carts out of 10.
    expect(plateFor(forks(7.5, 7.5, 7.5, 8))).toBeUndefined();
    expect(plateFor(forks(10, 10, 10))).toBeUndefined();
    expect(plateFor(forks(6, 6, 4))).toBe('golden');
  });
});

describe('countPlates', () => {
  it('counts each plate separately', () => {
    expect(
      countPlates([{ plate: 'platinum' }, { plate: 'golden' }, { plate: 'golden' }, {}]),
    ).toEqual({ platinum: 1, golden: 2 });
  });
});
