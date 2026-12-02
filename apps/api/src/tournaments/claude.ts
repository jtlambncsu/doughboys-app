import Anthropic, { type ClientOptions } from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { tournamentMatchSchema, type TournamentMatch } from '@doughboys-app/shared';
import type { MatchReader } from './types.js';

const MODEL = 'claude-opus-5-5';

const SYSTEM_PROMPT = `You read fan-wiki pages (MediaWiki markup) about episodes of Doughboys, a comedy podcast that runs a bracket tournament every March ("Munch Madness"). Each episode usually holds one match: two or more competitors (chains, menu items, desserts...) and a winner, decided by the hosts' and guests' votes or scores. The losers' bracket is called "Fat Chance Kitchen".

From the page, return:
- competitors: who or what competed in this episode's match. For a chain, use its full name as its links show it ("[[Blaze Pizza with Eliza Skinner|Blaze]]" means "Blaze Pizza"). For menu items, the item's name ("Hash Browns"). Empty if the episode had no match (e.g. a selection show or a recap).
- winner: the competitor that won this episode's match, written exactly as in competitors; null if there was no match or the page doesn't say.
- summary: one plain, short sentence on what happened (e.g. "Domino's beat Pizza Hut, winning all three votes."). No markup.
- championship: true only if this episode decided the whole tournament's champion (the final / finale / chompionship).

Ignore the parts of the page that aren't about the match: other segments (Drank or Stank, Snack or Wack, roasts, quotes), navigation boxes listing other episodes, and side awards like the "Heart of a Chompion".`;

export class TournamentReadingError extends Error {}

/** Reads a tournament episode with Claude, using structured outputs. */
export class ClaudeMatchReader implements MatchReader {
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

  async read({ title, tournament, text }: { title: string; tournament: string; text: string }) {
    const client = await this.getClient();
    const response = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: 8000,
      output_config: { effort: 'medium', format: betaZodOutputFormat(tournamentMatchSchema) },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: 'user',
          content: `Tournament: ${tournament}\nEpisode: ${title}\n\n<page>\n${text}\n</page>`,
        },
      ],
    });
    const output = response.parsed_output;
    if (response.stop_reason === 'refusal' || !output) {
      throw new TournamentReadingError(`Nothing read (stop reason: ${response.stop_reason})`);
    }
    return output satisfies TournamentMatch;
  }
}
