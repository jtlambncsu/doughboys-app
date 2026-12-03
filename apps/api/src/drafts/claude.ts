import Anthropic, { type ClientOptions } from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { draftReadingSchema, type DraftReading } from '@doughboys-app/shared';
import type { DraftReader } from './types.js';

const MODEL = 'claude-opus-5-5';

const SYSTEM_PROMPT = `You read fan-wiki pages (MediaWiki markup) about episodes of Doughboys, a comedy food podcast. Some episodes have a "draft": the hosts (Nick Wiger and Mike "Mitch" Mitchell) and guests take turns picking things on a theme, like a sports draft. It can be the whole episode or one segment of it (sometimes called "À La Mode Drafthouse"), and it can be a "Mount Rushmore" of four picks or an auction.

The draft board is usually a table. Tables vary: a column per person and a row per round, or a row per person and a column per round. Picks are often image captions: "[[File:Nap.jpg|center|thumb|big old nap (#1)]]" is the pick "big old nap" with the note "#1".

Return:
- hasDraft: false if the page has no draft board, only a mention.
- topic: what was drafted, short and plain ("Cookies", "Things to do after Thanksgiving dinner").
- format: how it ran in a few words if the page says ("Snake draft", "Auction with $100 each"); null otherwise.
- drafters: each person who picked, by full name when the page gives it ("Nick Wiger", "Mike Mitchell"), in draft order if known, with every pick in round order. round is 1 for their first pick. note is a short aside from the page or null. Write picks plainly, without markup.
- winner: who won, only if the episode named a winner (a vote, a judge, listeners); null otherwise.
- summary: one or two plain sentences on the draft.

Ignore other segments (Snack or Wack, roasts, quotes, side tables like "beverage of choice").`;

/** Reads a draft board with Claude, using structured outputs (ADR 0021). */
export class ClaudeDraftReader implements DraftReader {
  private client?: Promise<Anthropic>;

  constructor(
    private readonly getApiKey: () => Promise<string>,
    private readonly clientOptions: ClientOptions = {},
  ) {}

  private getClient() {
    this.client ??= this.getApiKey().then(
      (apiKey) => new Anthropic({ maxRetries: 2, ...this.clientOptions, apiKey }),
    );
    this.client.catch(() => (this.client = undefined));
    return this.client;
  }

  async read({ title, text }: { title: string; text: string }): Promise<DraftReading> {
    const client = await this.getClient();
    const response = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      output_config: { effort: 'medium', format: betaZodOutputFormat(draftReadingSchema) },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: `Episode: ${title}\n\n<page>\n${text}\n</page>` }],
    });
    const output = response.parsed_output;
    if (response.stop_reason === 'refusal' || !output) {
      throw new Error(`Nothing read (stop reason: ${response.stop_reason})`);
    }
    return output;
  }
}
