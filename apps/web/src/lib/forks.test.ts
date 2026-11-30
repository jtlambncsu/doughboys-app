import { describe, expect, it } from 'vitest';
import { fillWidth } from './forks';

// Forks 24px wide with 2px gaps; each fork's drawing spans 3px to 21px of its box.
const fill = (value: number) => fillWidth(value, 24, 2);

describe('fillWidth', () => {
  it('fills whole forks up to the gap before the next one', () => {
    expect(fill(0)).toBe(0);
    expect(fill(3)).toBe(78);
    expect(fill(5)).toBe(128);
  });

  it('fills the next fork left to right by the decimal', () => {
    expect(fill(4.5)).toBe(4 * 26 + 12); // halfway across the fifth fork's drawing
    expect(fill(4.33)).toBeCloseTo(4 * 26 + 3 + 18 * 0.33);
  });

  it('covers exactly the first tine for a quarter (tines are 3px wide from x = 3)', () => {
    expect(fill(0.25)).toBe(7.5);
  });

  it('keeps scores within 0 to 5', () => {
    expect(fill(-1)).toBe(0);
    expect(fill(6)).toBe(128);
  });
});
