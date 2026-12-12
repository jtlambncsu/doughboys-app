/**
 * Queues kept back-catalogue episodes (ADR 0026) to be transcribed again, e.g. when Whisper
 * repeated itself and lost part of the show (ADR 0030). Takes the exported file names (without
 * `.json`) in the private transcripts repo's folder, queues each episode again and deletes its
 * old transcript there, so the next export brings the new one. Run by that repo's workflow:
 *
 *   EARLY_TABLE=… EPISODES_TABLE=… npx tsx scripts/retranscribe.ts <folder> <name>...
 */
import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { storeFromEnv } from '../src/config.js';
import { DynamoEarlyStore } from '../src/early/dynamo.js';
import { retranscribe } from '../src/early/transfer.js';
import { PodcastFeedSource } from '../src/feed/feed.js';

const [folder, ...names] = process.argv.slice(2);
if (!folder || !names.length) throw new Error('Usage: retranscribe.ts <folder> <name>...');

const slugs = new Map<string, string>();
for (const name of names) {
  if (!/^[a-z0-9-]+$/.test(name)) throw new Error(`Not a transcript name: ${name}`);
  const file = join(folder, `${name}.json`);
  const { slug } = JSON.parse(await readFile(file, 'utf8')) as { slug?: unknown };
  if (typeof slug !== 'string') throw new Error(`No slug in ${name}.json`);
  slugs.set(slug, file);
}

const result = await retranscribe(
  {
    early: new DynamoEarlyStore(process.env.EARLY_TABLE!),
    episodes: storeFromEnv(),
    feed: new PodcastFeedSource(),
  },
  [...slugs.keys()],
);
for (const slug of result.queued) await rm(slugs.get(slug)!);
console.log(`Queued ${result.queued.length} to transcribe again`);
for (const { slug, reason } of result.skipped) console.log(`Skipped ${slug}: ${reason}`);
if (result.skipped.length) process.exitCode = 1;
