import Anthropic, { type ClientOptions } from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { audioInsightsSchema, itemVerdictSchema, timestampOf } from '@doughboys-app/shared';
import type { EpisodeReading, ScoreReader, Transcript } from './types.js';

const MODEL = 'claude-opus-5-5';

export const SYSTEM_PROMPT = `You read automatic transcripts of Doughboys, a comedy podcast where Nick Wiger and Mike Mitchell ("Mitch") review a chain restaurant with a guest. Near the end of the review, each person gives the restaurant a score. Your job is to find each score.

How scores work on the show:
- Scores are in forks, out of 5. A fork has four tines, so a tine is a quarter fork: "three forks and a tine" is 3.25, "four forks, two tines" is 4.5, "a fork and three tines" is 1.75, "two tines" is 0.5. Plain halves ("three and a half forks") also happen.
- Ice cream and dessert episodes may use "Little Pink Spoons" instead of forks: use unit "spoons" for those.
- People sometimes joke ("a million forks", "six pitchforks") and then settle on a real score. Use the score they settle on. If the only score is a joke number, return it as given.
- Only scores for the restaurant this episode reviews. Ignore segments about other things (Snack or Wack, listener questions, past episodes, other restaurants mentioned in passing) and ignore hypothetical or teasing numbers before the actual verdict.
- People in the room often give scores too, especially Amelia Marino and Emma Erdbrink. Include anyone who clearly gives one, including when the hosts ask them by name.

About the transcript:
- It's machine-made: there are no speaker labels, and names, food items and numbers can be misheard. Common slips: "tine" written as "time" ("three forks, one time" is 3.25), "forks" as "works" or "fox", "four" as "for". Names can come out mangled too (Emma may appear as something like "Daeus"); use the real name when context makes it clear.
- Work out who is speaking from context, e.g. "What do you think, Mitch?" followed by the answer, or someone announcing their own score. The host who hasn't scored yet usually goes last.
- Each line starts with its timestamp in the episode.

For each person who gives a score, return:
- person: their full name if known (Nick Wiger, Mike Mitchell, the guests listed, or as named in the episode).
- forks: the number, or null if they give a verdict without a number.
- unit: "forks" or "spoons".
- ordered: the items they say they ordered or ate in the review, as short names. Empty if unclear.
- at: the timestamp of the line where they give the score.

If nobody gives a score (it isn't a review episode), return an empty list.

Also return, from the same episode:

items: how each person felt about each menu item from this restaurant that they tried in the review. One entry per person per item they clearly react to:
- item: the item's common name ("Crunchwrap Supreme", "Large Fries"), consistent across people.
- person: as above.
- verdict: "loved", "liked", "mixed" or "disliked".
- note: a few words of your own paraphrase of why ("too salty", "best fries in fast food"), or "" if they didn't say. Never quote long passages.
Skip items they only mention in passing, and anything from other segments.

snackOrWack: the Snack or Wack segment, if there is one: each person's "snack" or "wack" verdict on each snack tried. Empty if there isn't one or no verdicts are clear.

scoreChanges: anyone changing a score they gave in an earlier episode ("I'd bump Taco Bell up to 4.5 now"): person, restaurant (by name), from (the old score if they say it, else null), to, at (timestamp). Only real changes to a past score, not this episode's verdict or jokes.`;

/** What one read returns; reads made outside the API are checked against it too (ADR 0026). */
export const readingSchema = z.object({
  items: z.array(itemVerdictSchema),
  snackOrWack: audioInsightsSchema.shape.snackOrWack,
  scoreChanges: audioInsightsSchema.shape.scoreChanges,
  ratings: z.array(
    z.object({
      person: z.string(),
      forks: z.number().nullable(),
      unit: z.enum(['forks', 'spoons']),
      ordered: z.array(z.string()),
      at: z.string(),
    }),
  ),
});

export class ScoreReadingError extends Error {}

/** The transcript as Claude sees it: "[1:42:10] text" lines. */
export function transcriptText(transcript: Transcript) {
  return transcript.segments.map((s) => `[${timestampOf(s.start)}] ${s.text}`).join('\n');
}

/** Reads scores with Claude, using structured outputs so the answer always fits the schema. */
export class ClaudeScoreReader implements ScoreReader {
  private client?: Promise<Anthropic>;

  constructor(
    private readonly getApiKey: () => Promise<string>,
    private readonly clientOptions: ClientOptions = {},
  ) {}

  private getClient() {
    this.client ??= this.getApiKey().then(
      // One retry, and under the Lambda's 15 minutes.
      (apiKey) =>
        new Anthropic({ maxRetries: 1, timeout: 13 * 60 * 1000, ...this.clientOptions, apiKey }),
    );
    this.client.catch(() => (this.client = undefined));
    return this.client;
  }

  async read(
    transcript: Transcript,
    { title, guests }: { title: string; guests: string[] },
  ): Promise<EpisodeReading> {
    const client = await this.getClient();
    // Streamed: a 3-hour transcript can take Claude several minutes, and the SDK caps
    // non-streaming requests at 10. Room for thinking plus the answer.
    const stream = client.beta.messages.stream({
      model: MODEL,
      max_tokens: 32000,
      // Picking the real verdicts out of three hours of banter takes some care.
      output_config: { effort: 'medium', format: betaZodOutputFormat(readingSchema) },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: 'user',
          content: [
            `Episode: ${title}`,
            `Guests: ${guests.length ? guests.join(', ') : 'see the title'}`,
            '',
            '<transcript>',
            transcriptText(transcript),
            '</transcript>',
          ].join('\n'),
        },
      ],
    });
    const response = await stream.finalMessage();
    const output = response.parsed_output;
    if (response.stop_reason === 'refusal' || !output) {
      throw new ScoreReadingError(
        `No scores read (stop reason: ${response.stop_reason}, ${response.usage.input_tokens} tokens in, ${response.usage.output_tokens} out)`,
      );
    }
    const { ratings, items, snackOrWack, scoreChanges } = output;
    return {
      ratings: ratings.map((r) => ({ ...r, person: r.person.trim() })),
      insights: { items, snackOrWack, scoreChanges },
    };
  }
}
