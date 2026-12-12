/**
 * Stores reads made outside Claude's API (ADR 0026): each JSON file in the folder holds one
 * episode's read (its slug plus ratings, items, snackOrWack and scoreChanges, the shape the
 * API's reads have). Run by the private transcripts repo's workflow when reads are merged:
 *
 *   EARLY_TABLE=… EPISODES_TABLE=… [READS_PR=12] npx tsx scripts/importReads.ts <folder> [--force]
 *
 * READS_PR is the pull request that brought the reads, for the admin page (ADR 0027).
 *
 * Without the table variables it only checks the files (nothing is stored).
 */
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { storeFromEnv } from '../src/config.js';
import { DynamoEarlyStore } from '../src/early/dynamo.js';
import { importReads, outsideReadSchema } from '../src/early/transfer.js';

const args = process.argv.slice(2);
const folder = args.find((arg) => !arg.startsWith('--'));
if (!folder) throw new Error('Usage: importReads.ts <folder> [--force]');
const files = (await readdir(folder)).filter((name) => name.endsWith('.json'));
const reads = await Promise.all(
  files.map(async (file) => ({
    file,
    read: JSON.parse(await readFile(join(folder, file), 'utf8')) as unknown,
  })),
);

if (!process.env.EARLY_TABLE) {
  const bad = reads.filter(({ read }) => !outsideReadSchema.safeParse(read).success);
  for (const { file } of bad) console.log(`Doesn't fit the schema: ${file}`);
  console.log(`Checked ${reads.length} reads, ${bad.length} don't fit.`);
  if (bad.length) process.exitCode = 1;
} else {
  const result = await importReads(
    {
      early: new DynamoEarlyStore(process.env.EARLY_TABLE),
      episodes: storeFromEnv(),
    },
    reads,
    { force: args.includes('--force'), pr: pullRequest(process.env.READS_PR) },
  );
  console.log(`Imported ${result.imported.length} reads.`);
  for (const { file, reason } of result.skipped) console.log(`Skipped ${file}: ${reason}`);
  if (result.skipped.some((s) => s.reason.startsWith("doesn't fit"))) process.exitCode = 1;
}

/** A pull request number, or undefined when unset or not one. */
function pullRequest(value: string | undefined) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : undefined;
}
