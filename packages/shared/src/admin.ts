import { z } from 'zod';

/**
 * The admin page (ADR 0027): where early scores (ADR 0016) and the back catalogue (ADR 0026)
 * stand. Only status goes to the browser: never a transcript or what was read from it.
 */

/** One episode's progress, as the admin page sees it. */
export interface AdminEarlyRecord {
  slug: string;
  status:
    | 'queued'
    | 'transcribing'
    | 'reading'
    | 'transcribed'
    | 'done'
    | 'no_scores'
    | 'read_failed'
    | 'transcribe_failed';
  /** Part of the back catalogue, rather than a new episode or one queued by hand. */
  backlog: boolean;
  attempts: number;
  /** Rounds of attempts, when more than one (a failed transcription gets a second round). */
  rounds?: number;
  /** When it was queued, or when its latest transcription started (ISO). */
  startedAt: string;
  audioMinutes: number;
  /** Why it failed or was retried. */
  error?: string;
  /** When it was read (ISO). */
  readAt?: string;
  /** How many fork scores were read, once read. */
  scores?: number;
  /** Back catalogue read outside the API: when its transcript reached the transcripts repo. */
  exportedAt?: string;
  /** Who read it, once read: Claude's API, or outside it and imported (ADR 0026). */
  readVia?: 'api' | 'import';
  /** Read outside the API: the transcripts repo's pull request that brought the read. */
  readsPr?: number;
}

export interface AdminEarly {
  /** The month the audio total is for ("2026-12", UTC). */
  month: string;
  usedMinutes: number;
  capMinutes: number;
  /** Where the back catalogue stops each month, keeping the rest for new episodes. */
  backlogCapMinutes: number;
  /** Most transcriptions running at once. */
  maxRunning: number;
  /** Whether the starter is working through the back catalogue at all. */
  backlog: boolean;
  /**
   * True: the back catalogue is read through Claude's API like new episodes. False: its
   * transcripts are kept, exported to the private transcripts repo and read there (ADR 0026).
   */
  readBacklog: boolean;
  /** The private transcripts repo ("owner/repo"), to link its pull requests; unset if none. */
  transcriptsRepo?: string;
  records: AdminEarlyRecord[];
}

/** At most this many episodes queued at once from the admin page. */
export const MAX_ADMIN_QUEUE = 25;

export const queueEarlySchema = z.object({
  /** Main-series episode numbers, like "561". */
  numbers: z.array(z.string().min(1).max(10)).min(1).max(MAX_ADMIN_QUEUE),
});
export type QueueEarlyInput = z.infer<typeof queueEarlySchema>;

export interface QueueEarlyResult {
  queued: string[];
  skipped: { number: string; reason: string }[];
}
