import type { EpisodeSummary } from '@doughboys-app/shared';

/** The most recently released episode (ties keep the first). */
export function latestEpisode(episodes: EpisodeSummary[]): EpisodeSummary | undefined {
  return episodes.reduce<EpisodeSummary | undefined>(
    (latest, e) =>
      e.releaseDate && (!latest?.releaseDate || e.releaseDate > latest.releaseDate) ? e : latest,
    undefined,
  );
}

export interface TitleParts {
  /** A themed month's banner, e.g. "Drac-Dough-Ber-Fang 🧛". */
  theme?: string;
  /** What was reviewed, e.g. "JW Steakhouse" or "Chipotle 4". */
  name: string;
  /** Who joined, as the title says it, e.g. "Raina Huang". */
  guests?: string;
}

/**
 * "Drac-Dough-Ber-Fang 🧛: JW Steakhouse with Don't Stop or We'll Die" →
 * theme, name "JW Steakhouse", guests "Don't Stop or We'll Die". A colon only marks a theme
 * when it comes before " with " ("TMNT Pizzeria with Podcast: The Ride" has no theme).
 */
export function splitTitle(title: string): TitleParts {
  const colon = title.indexOf(': ');
  const withAt = title.indexOf(' with ');
  const themed = colon > 0 && (withAt === -1 || colon < withAt);
  const theme = themed ? title.slice(0, colon).trim() : undefined;
  const rest = themed ? title.slice(colon + 2).trim() : title;
  const split = rest.indexOf(' with ');
  return {
    ...(theme && { theme }),
    name: split > 0 ? rest.slice(0, split).trim() : rest,
    ...(split > 0 && { guests: rest.slice(split + 6).trim() }),
  };
}

export interface MonthGroup<T> {
  /** "2026-10", or "" for episodes without a date. */
  key: string;
  episodes: T[];
  /** Themes in this month, in order, without repeats. */
  themes: string[];
}

/** Groups episodes (already sorted) by release month, keeping their order. */
export function groupByMonth<T extends { title: string; releaseDate?: string }>(
  episodes: T[],
): MonthGroup<T>[] {
  const groups: MonthGroup<T>[] = [];
  for (const episode of episodes) {
    const key = episode.releaseDate?.slice(0, 7) ?? '';
    let group = groups.at(-1);
    if (group?.key !== key) {
      group = { key, episodes: [], themes: [] };
      groups.push(group);
    }
    group.episodes.push(episode);
    const { theme } = splitTitle(episode.title);
    if (theme && !group.themes.includes(theme)) group.themes.push(theme);
  }
  return groups;
}
