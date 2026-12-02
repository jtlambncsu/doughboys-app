import { describe, expect, it } from 'vitest';
import { roundName, stageOf, tournamentOf, TOURNAMENTS } from './tournaments.js';

const def = (slug: string) => TOURNAMENTS.find((t) => t.slug === slug)!;

describe('tournamentOf', () => {
  it('finds the tournament by title, within its March', () => {
    expect(
      tournamentOf({
        title: "The Slice is Right 🍕: Juggernaut Region with Claudia O'Doherty",
        releaseDate: '2018-03-01',
      })?.slug,
    ).toBe('the-slice-is-right-2018');
    expect(
      tournamentOf({
        title: "McDonald's Round of 32 (Part 2) with Paul F. Tompkins",
        releaseDate: '2020-03-12',
      })?.slug,
    ).toBe('mac-attack-2020');
  });

  it('ignores the same words outside the tournament', () => {
    expect(
      tournamentOf({ title: 'Sub-Optimal Leftovers', releaseDate: '2022-10-01' }),
    ).toBeUndefined();
    expect(
      tournamentOf({ title: "McDonald's 5 with Someone", releaseDate: '2020-03-12' }),
    ).toBeUndefined();
  });
});

describe('stageOf', () => {
  it.each([
    ['MMX: Selection Tuesday with Evan Susser', 'selection'],
    ['The Slice is Right 🍕: Juggernaut Region with Claudia', 'region'],
    ['Mac Attack 🍟: Round of 64 with Jon Gabrus', 'region'],
    ['Chicken Fight 🐔: Fat Chance Kitchen 2 with Eva Anderson', 'fat_chance'],
    ['BOWL 🍲: Semi-soft Finals with Arden Myrin', 'semifinal'],
    ['Pie Noon 🥧: Live Chompionship with Nicole Byer', 'final'],
    ['Hero’s Journey: Sub-Optimal 🥪: Finale with Michael Cassady', 'final'],
    ["MMX: Wendy's vs Taco Bell with Carl Tart", 'region'],
    ['Burger Brawl 🍔: Minisode', 'other'],
    ["Dough Quiero Talk-O'-Bell: Taco Bell Round 2 with X", 'region'],
    ["Dough Quiero Talk-O'-Bell: Chomp-Out Round 1 with X", 'semifinal'],
  ])('%s → %s', (title, stage) => {
    expect(stageOf(title)).toBe(stage);
  });
});

describe('roundName', () => {
  it.each([
    [
      "The Slice is Right 🍕: Juggernaut Region with Claudia O'Doherty",
      'the-slice-is-right-2018',
      'Juggernaut Region',
    ],
    [
      "Hero's Journey: Sub-Optimal 🥪: Hot Cross Buns Region with Alison Rosen",
      'sub-optimal-2022',
      'Hot Cross Buns Region',
    ],
    [
      "McDonald's Round of 32 (Part 2) with Paul F. Tompkins",
      'mac-attack-2020',
      'Round of 32 (Part 2)',
    ],
    [
      "MMX: Person Region: Wendy's vs Jersey Mike's with Lauren Lapkus",
      'mmx-2025',
      "Person Region: Wendy's vs Jersey Mike's",
    ],
    ['Bowl 🍲: Açaí Region with Zach Cherry with Zach Cherry', 'bowl-2023', 'Açaí Region'],
  ])('%s', (title, slug, name) => {
    expect(roundName(title, def(slug))).toBe(name);
  });
});
