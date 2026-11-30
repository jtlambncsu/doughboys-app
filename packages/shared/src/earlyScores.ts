import { z } from 'zod';

/**
 * Scores read from an episode's audio (ADR 0016): Whisper transcribes it, Claude picks out
 * each person's verdict. Shown only until the wiki covers the episode, and labelled as such.
 */
export const earlyRatingSchema = z.object({
  person: z.string(),
  /** Out of 5; null when they gave a verdict that isn't a number. */
  forks: z.number().nullable(),
  unit: z.enum(['forks', 'spoons']),
  ordered: z.array(z.string()),
  /** Roughly where in the episode they said it, e.g. "1:42:10". */
  at: z.string().optional(),
});
export type EarlyRating = z.infer<typeof earlyRatingSchema>;

export const earlyScoresSchema = z.object({
  ratings: z.array(earlyRatingSchema),
  /** Mean of the 0-5 fork scores. */
  averageForks: z.number().optional(),
  /** When the transcript was read (ISO timestamp). */
  readAt: z.string(),
});
export type EarlyScores = z.infer<typeof earlyScoresSchema>;

/** Seconds → "1:42:10" (or "42:10" under an hour). */
export function timestampOf(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hms = [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60];
  const [h, m, sec] = hms.map((n) => String(n).padStart(2, '0'));
  return Number(h) > 0 ? `${Number(h)}:${m}:${sec}` : `${Number(m)}:${sec}`;
}
