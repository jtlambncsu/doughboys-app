import { plateFor, type Episode, type EpisodeSummary, type Rating } from '@doughboys-app/shared';

/** Where episodes live. DynamoDB in AWS; in memory locally and in tests. */
export interface EpisodeStore {
  /** Adds or replaces episodes, matched by slug. */
  putEpisodes(episodes: Episode[]): Promise<void>;
  /** Every episode, newest first, without the per-person orders. */
  listEpisodes(): Promise<EpisodeSummary[]>;
  getEpisode(slug: string): Promise<Episode | undefined>;
  /** Several episodes at once, in any order; unknown slugs are skipped. */
  getEpisodes(slugs: string[]): Promise<Episode[]>;
  deleteEpisodes(slugs: string[]): Promise<void>;
  /** Every episode's rating rows, by slug (for theme months and Nick vs. Mitch). */
  listRatings(): Promise<Map<string, Rating[]>>;
}

/** The list form of an episode: no per-person details, but the plate it earned (ADR 0020). */
export function toSummary({
  ratings,
  details: _details,
  early: _early,
  alsoFromAudio: _alsoFromAudio,
  audioInsights: _audioInsights,
  ...summary
}: Episode): EpisodeSummary {
  const plate = plateFor(ratings);
  return plate ? { ...summary, plate } : summary;
}

export function newestFirst(a: EpisodeSummary, b: EpisodeSummary) {
  return (b.releaseDate ?? '').localeCompare(a.releaseDate ?? '') || a.slug.localeCompare(b.slug);
}
