/** Fork drawing (ForkTines): a 24x44 box with four tines; the fork spans x = 3 to 21. */
export const VIEW_WIDTH = 24;
export const VIEW_HEIGHT = 44;
const FORK_LEFT = 3;
const FORK_WIDTH = 18;

/**
 * How far across the row of forks (in pixels) a score fills: whole forks, then the next fork
 * filled left to right by the decimal. 4.33 is four forks and a third of the fifth. Quarters
 * line up with whole tines, so "3 forks, 1 tine" fills exactly one tine.
 */
export function fillWidth(value: number, forkWidth: number, gap: number) {
  const score = Math.min(Math.max(value, 0), 5);
  const whole = Math.floor(score);
  if (whole === 5) return 5 * forkWidth + 4 * gap;
  const part = score - whole;
  const into = part > 0 ? (forkWidth * (FORK_LEFT + FORK_WIDTH * part)) / VIEW_WIDTH : 0;
  return whole * (forkWidth + gap) + into;
}
