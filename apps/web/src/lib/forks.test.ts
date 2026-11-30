import { describe, expect, it } from 'vitest';
import { tineWidths } from './forks';

describe('tineWidths', () => {
  it('colors whole tines for quarters', () => {
    expect(tineWidths(0)).toEqual([0, 0, 0, 0]);
    expect(tineWidths(0.25)).toEqual([3, 0, 0, 0]);
    expect(tineWidths(0.5)).toEqual([3, 3, 0, 0]);
    expect(tineWidths(0.75)).toEqual([3, 3, 3, 0]);
  });

  it('sweeps partway across a tine for other decimals', () => {
    const widths = tineWidths(0.33);
    expect(widths[0]).toBe(3);
    expect(widths[1]).toBeCloseTo(0.94);
    expect(widths.slice(2)).toEqual([0, 0]);
  });
});
