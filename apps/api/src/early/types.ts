import { z } from 'zod';
import { chainSlug, type AudioInsights, type EarlyRating } from '@doughboys-app/shared';

/**
 * Early scores (ADR 0016): an episode's audio is transcribed by Whisper on a Fargate Spot
 * task, then Claude reads the transcript for each person's fork score.
 */
export type EarlyStatus =
  | 'queued'
  | 'transcribing'
  /** Transcribed; Claude is reading the scores (again). */
  | 'reading'
  /**
   * Back catalogue, transcribed and kept for reading outside Claude's API (ADR 0026): exported
   * by the transcripts repo's workflow, read there, and imported back as `done`.
   */
  | 'transcribed'
  | 'done'
  | 'no_scores'
  /** Claude couldn't read the transcript; see `error`. Not retried on its own after twice. */
  | 'read_failed'
  /** Transcription never finished after every attempt. Re-queue with a forced test run. */
  | 'transcribe_failed';

/** One episode's progress and result. */
export interface EarlyRecord {
  slug: string;
  status: EarlyStatus;
  /** Queued as part of the back catalogue (ADR 0026), not as a new episode or a test run. */
  kind?: 'backlog';
  /** Transcription starts so far (a Spot task can be interrupted; we retry a few times). */
  attempts: number;
  /** Rounds of attempts, when more than one: a failed episode gets one more round. */
  rounds?: number;
  /** When it was queued, or when the latest transcription started (ISO). */
  startedAt: string;
  /** Length of the audio, counted against the monthly cap. */
  audioMinutes: number;
  /** The MP3 to transcribe (from the podcast feed). */
  audioUrl?: string;
  /** Times the scores were re-read from an existing transcript. */
  readAttempts?: number;
  /** The running transcription's ECS task, so the starter can check on it. */
  taskArn?: string;
  /** The month its minutes were claimed in, to give them back if the task never ran. */
  claimedMonth?: string;
  /** Spot (cheap, can be reclaimed) unless Spot already failed this episode. */
  capacity?: 'spot' | 'regular';
  /** Why reading failed, for the owner. */
  error?: string;
  ratings?: EarlyRating[];
  /** Item verdicts, Snack or Wack, score changes (ADR 0019). */
  insights?: AudioInsights;
  /** When Claude read the transcript (ISO). */
  readAt?: string;
  /** For test runs on episodes the wiki already covers: how the scores compared. */
  check?: string;
  /** Back catalogue (ADR 0026): when its transcript reached the private transcripts repo. */
  exportedAt?: string;
  /** Read outside Claude's API and imported (ADR 0026); absent: read through the API. */
  readVia?: 'import';
  /** Imported: the transcripts repo's pull request that brought the read, when known. */
  readsPr?: number;
}

export interface EarlyStore {
  get(slug: string): Promise<EarlyRecord | undefined>;
  /** Every episode's record. */
  all(): Promise<EarlyRecord[]>;
  put(record: EarlyRecord): Promise<void>;
  /**
   * Adds `minutes` to the month's audio total, unless that would pass `cap`. Atomic, so two
   * runs can't both squeeze under the cap. False when the cap would be passed.
   */
  claimMinutes(month: string, minutes: number, cap: number): Promise<boolean>;
  /** Gives minutes back, when a claimed transcription couldn't start. */
  releaseMinutes(month: string, minutes: number): Promise<void>;
  /** The month's audio total so far, in minutes (for the admin page). */
  minutesUsed(month: string): Promise<number>;
}

/** Starts transcribing an episode (an ECS task in AWS). */
export interface TaskState {
  arn: string;
  stopped: boolean;
  /** Whether its container ever started (if not, it cost nothing). */
  started: boolean;
  reason?: string;
}

export interface TranscriptionRunner {
  start(job: {
    slug: string;
    audioUrl: string;
    outputKey: string;
    capacity: 'spot' | 'regular';
  }): Promise<{ taskArn: string }>;
  /** How these tasks are doing. */
  check(taskArns: string[]): Promise<TaskState[]>;
}

/** What the transcriber container writes to S3. */
export const transcriptSchema = z.object({
  slug: z.string(),
  model: z.string(),
  /** Seconds. */
  duration: z.number(),
  segments: z.array(z.object({ start: z.number(), end: z.number(), text: z.string() })),
});
export type Transcript = z.infer<typeof transcriptSchema>;

export interface TranscriptSource {
  get(key: string): Promise<Transcript>;
  /** Whether a transcript was saved (so a lost step needn't transcribe again). */
  exists(key: string): Promise<boolean>;
}

/** Re-runs the reading step for an episode whose transcript already exists. */
export interface ReadTrigger {
  reread(slug: string): Promise<void>;
}

/** Where an episode's transcript lives in S3. */
export const transcriptKey = (slug: string) => `transcripts/${chainSlug(slug)}.json`;

/** What one read of a transcript gives: the scores, and the details around them (ADR 0019). */
export interface EpisodeReading {
  ratings: EarlyRating[];
  insights: AudioInsights;
}

/** Reads each person's verdict from a transcript (Claude in AWS, a fake in tests). */
export interface ScoreReader {
  read(
    transcript: Transcript,
    context: { title: string; guests: string[] },
  ): Promise<EpisodeReading>;
}

/** Emails the owner (the alerts SNS topic in AWS). */
export interface Alerts {
  send(subject: string, message: string): Promise<void>;
}
