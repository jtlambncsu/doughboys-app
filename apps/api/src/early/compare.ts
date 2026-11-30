import type { EarlyRating, Rating } from '@doughboys-app/shared';

/** Nicknames the hosts go by on the show. */
const ALIASES: Record<string, string> = { mitch: 'mike mitchell', wiger: 'nick wiger' };

const normal = (name: string) => {
  const n = name
    .toLowerCase()
    .replace(/[^a-z\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return ALIASES[n] ?? n;
};

/** Same person if the names match, or share a first or last name ("Mitch" = "Mike Mitchell"). */
export function samePerson(a: string, b: string) {
  const [x, y] = [normal(a), normal(b)];
  if (!x || !y) return false;
  if (x === y) return true;
  const [xs, ys] = [x.split(' '), y.split(' ')];
  return xs[0] === ys[0] || (xs.length > 1 && ys.length > 1 && xs.at(-1) === ys.at(-1));
}

export interface Comparison {
  /** Wiki ratings with a number. */
  total: number;
  /** Of those, how many people the audio found. */
  found: number;
  /** Of those, how many scores match exactly. */
  exact: number;
  lines: string[];
}

/** How early scores compare with the wiki's, for test runs on episodes the wiki covers. */
export function compareScores(wiki: Rating[], early: EarlyRating[]): Comparison {
  const scored = wiki.filter((r) => r.forks !== null);
  const lines: string[] = [];
  let found = 0;
  let exact = 0;
  for (const rating of scored) {
    const match = early.find((e) => samePerson(e.person, rating.person));
    if (!match) {
      lines.push(`✗ ${rating.person}: wiki ${rating.forks}, not found in the audio`);
      continue;
    }
    found += 1;
    const same = match.forks !== null && Math.abs(match.forks - rating.forks!) < 0.01;
    if (same) exact += 1;
    lines.push(
      `${same ? '✓' : '≠'} ${rating.person}: wiki ${rating.forks}, audio ${match.forks ?? 'no number'}${match.at ? ` (at ${match.at})` : ''}`,
    );
  }
  for (const extra of early.filter((e) => !scored.some((r) => samePerson(e.person, r.person)))) {
    lines.push(`+ ${extra.person}: audio ${extra.forks ?? 'no number'}, not on the wiki`);
  }
  return { total: scored.length, found, exact, lines };
}
