import type { DraftReading } from '@doughboys-app/shared';

/** What Claude read from one draft episode's wiki page (ADR 0021). */
export interface StoredDraft {
  /** The episode's slug. */
  slug: string;
  /** Hash of the page text it was read from; a change means it's read again. */
  textHash: string;
  reading: DraftReading;
  readAt: string;
}

export interface DraftStore {
  all(): Promise<StoredDraft[]>;
  put(draft: StoredDraft): Promise<void>;
}

/** Reads a draft board from a wiki page (Claude in AWS, a fake in tests). */
export interface DraftReader {
  read(page: { title: string; text: string }): Promise<DraftReading>;
}
