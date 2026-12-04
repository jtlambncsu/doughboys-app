/**
 * Reads a fork rating as the wiki writes it: "4 forks", "3.5 forks", "1 fork", "4½ forks",
 * "4.25 forks (revised from 4)". Returns null when there's no number (e.g. "-", "N/A").
 * When several numbers appear, the first one is the rating given on the episode.
 */
export function parseForks(raw: string): number | null {
  const text = raw.replace(/\s*½/, '.5').replace(/\s*¼/, '.25').replace(/\s*¾/, '.75');
  const match = /(-?\d+(?:\.\d+)?)/.exec(text);
  if (!match) return null;
  const forks = Number(match[1]);
  return Number.isFinite(forks) ? forks : null;
}

/**
 * Mean of the ratings on the 0-5 scale, rounded to 2 places; undefined when there are none.
 * Joke scores outside the scale ("100 forks", "-1 forks") are left out.
 */
export function averageForks(ratings: { forks: number | null }[]): number | undefined {
  const numbers = ratings
    .map((r) => r.forks)
    .filter((f): f is number => f !== null && f >= 0 && f <= 5);
  if (numbers.length === 0) return undefined;
  const mean = numbers.reduce((sum, f) => sum + f, 0) / numbers.length;
  return Math.round(mean * 100) / 100;
}

/**
 * A score as the wiki writes it, in whatever the episode rated in. Most episodes use forks,
 * ice cream ones "Little Pink Spoons", and theme months swap in a joke unit ("3.5 jugs",
 * "4 Harolds", "7 carts and 1 basket"). Returns the number and the unit's words; the unit is
 * "forks" or "spoons" for those, otherwise the words as written. A basket is half a cart, and
 * sums ("5 fat + 0.5 low fat = 5.5 fats") use the total after "=".
 */
export function parseScore(raw: string): { value: number | null; unit: string } {
  const text = raw.includes('=') ? raw.slice(raw.lastIndexOf('=') + 1) : raw;
  const value = parseForks(text);
  // The words after the number, up to anything that isn't a word (a bracket, a list, another number).
  const words = /-?\d[\d.½¼¾]*\s*((?:[^\s\d(*,;=+/][^\s(*,;=+/]*\s*)*)/.exec(
    text.replace(/\s*½/, '.5').replace(/\s*¼/, '.25').replace(/\s*¾/, '.75'),
  )?.[1];
  const unit = unitName(words ?? '');
  const basket = /\band\s+(\d+(?:\.\d+)?)\s+baskets?\b/i.exec(text);
  if (value !== null && basket && /^carts?$/i.test(unit)) {
    return { value: value + Number(basket[1]) / 2, unit: 'carts' };
  }
  return { value, unit };
}

function unitName(words: string): string {
  const unit = words
    .replace(/\s+(and|out of|for|with)\b.*$/i, '')
    .replace(/[\s.:!-]+$/, '')
    .trim();
  if (!unit || /^forks?$/i.test(unit)) return 'forks';
  if (/^(little\s+pink\s+)?spoons?$/i.test(unit)) return 'spoons';
  return unit.slice(0, 40);
}

/** True for forks (and blank units, which the wiki means as forks). */
export const isForks = (unit: string) => unit === 'forks';
