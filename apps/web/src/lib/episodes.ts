import type { EpisodeSummary } from '@doughboys-app/shared';

/** The most recently released episode (ties keep the first). */
export function latestEpisode(episodes: EpisodeSummary[]): EpisodeSummary | undefined {
  return episodes.reduce<EpisodeSummary | undefined>(
    (latest, e) =>
      e.releaseDate && (!latest?.releaseDate || e.releaseDate > latest.releaseDate) ? e : latest,
    undefined,
  );
}
