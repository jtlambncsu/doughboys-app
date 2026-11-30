/** Fork drawing (ForkTines): a 24x44 box; four 3-wide tines start at x = 3, 8, 13 and 18. */
export const VIEW_WIDTH = 24;
export const VIEW_HEIGHT = 44;
export const TINE_X = [3, 8, 13, 18];
export const TINE_WIDTH = 3;
const FORK_LEFT = 3;
const FORK_WIDTH = 18;

/**
 * How much of each tine is colored for the part of a fork past the last whole one (0-1).
 * The color sweeps left to right across the tines by the decimal: 0.33 colors the first tine
 * and a third of the second. Quarters line up with whole tines (0.25 is exactly one tine).
 */
export function tineWidths(part: number): number[] {
  const edge = FORK_LEFT + FORK_WIDTH * Math.min(Math.max(part, 0), 1);
  return TINE_X.map((x) => Math.min(Math.max(edge - x, 0), TINE_WIDTH));
}
