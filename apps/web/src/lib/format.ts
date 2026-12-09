/** "2015-05-28" → "May 28, 2015", without time zone surprises. */
export function formatDate(iso: string | undefined) {
  if (!iso) return undefined;
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export function episodeLabel(number: string | undefined, series: string) {
  if (series === 'main' && number) return `#${number}`;
  if (series === 'double') return 'Double';
  return number ?? 'Special';
}

/** "2026-10" → "October 2026". */
export function formatMonth(yearMonth: string) {
  return new Date(`${yearMonth}-01T00:00:00Z`).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
}

/** "2026-10-29" → "Oct 29". */
export function formatDay(iso: string | undefined) {
  if (!iso) return undefined;
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

/** "2019", or "2023–2026" for a theme that comes back every year. */
export function themeYears(theme: { first?: string; latest?: string }) {
  const first = theme.first?.slice(0, 4);
  const latest = theme.latest?.slice(0, 4);
  return first && latest && first !== latest ? `${first}–${latest}` : first;
}

/** A score difference with its sign, e.g. "+0.5" or "−1.33". */
export function signed(n: number) {
  const text = Math.abs(n)
    .toFixed(2)
    .replace(/\.?0+$/, '');
  return n > 0 ? `+${text}` : n < 0 ? `−${text}` : '0';
}

/** How a guest grades compared with the rest of the table (ADR 0022). */
export function graderLabel(gap: number) {
  if (gap <= -0.25) return 'Tough grader';
  if (gap >= 0.25) return 'Easy grader';
  return 'Grades like the table';
}
