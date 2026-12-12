/**
 * Writes every episode's summary and rating rows (the wiki's data, nothing from the audio) to
 * one JSON file, so food types can be sorted for the rankings (ADR 0028) away from Claude's
 * API. Run by the private transcripts repo's workflow:
 *
 *   EPISODES_TABLE=… npx tsx scripts/exportCatalogue.ts <file>
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { chainSlug } from '@doughboys-app/shared';
import { storeFromEnv } from '../src/config.js';

const [file] = process.argv.slice(2);
if (!file) throw new Error('Usage: exportCatalogue.ts <file>');

const store = storeFromEnv();
const [episodes, ratings] = await Promise.all([store.listEpisodes(), store.listRatings()]);
const chains = new Map<string, { slug: string; names: string[]; visits: number }>();
for (const episode of episodes) {
  if (!episode.restaurant) continue;
  const slug = chainSlug(episode.restaurant);
  const chain = chains.get(slug) ?? { slug, names: [], visits: 0 };
  if (!chain.names.includes(episode.restaurant)) chain.names.push(episode.restaurant);
  chain.visits += 1;
  chains.set(slug, chain);
}

await mkdir(dirname(file), { recursive: true });
await writeFile(
  file,
  JSON.stringify(
    {
      chains: [...chains.values()].sort((a, b) => a.slug.localeCompare(b.slug)),
      episodes: episodes.map((e) => ({ ...e, ratings: ratings.get(e.slug) ?? [] })),
    },
    null,
    1,
  ),
);
console.log(`Exported ${episodes.length} episodes and ${chains.size} chains.`);
