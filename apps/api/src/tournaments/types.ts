import type { TournamentMatch } from '@doughboys-app/shared';

/** What Claude read from one tournament episode's wiki page (ADR 0017). */
export interface StoredMatch {
  /** The episode's slug. */
  slug: string;
  /** Hash of the page text it was read from; a change means it's read again. */
  textHash: string;
  match: TournamentMatch;
  readAt: string;
}

export interface TournamentStore {
  all(): Promise<StoredMatch[]>;
  put(match: StoredMatch): Promise<void>;
}

/** Reads a tournament episode's page for its matchup and winner (Claude in AWS). */
export interface MatchReader {
  read(page: { title: string; tournament: string; text: string }): Promise<TournamentMatch>;
}
