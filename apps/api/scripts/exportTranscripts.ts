/**
 * Copies back-catalogue transcripts kept as `transcribed` (ADR 0026) from S3 into a folder,
 * one JSON file per episode (with its title and guests), skipping ones already there. Run by
 * the private transcripts repo's workflow, never into this public repo:
 *
 *   EARLY_TABLE=… EPISODES_TABLE=… TRANSCRIPTS_BUCKET=… npx tsx scripts/exportTranscripts.ts <folder> [limit]
 */
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { storeFromEnv } from '../src/config.js';
import { S3TranscriptSource } from '../src/early/aws.js';
import { DynamoEarlyStore } from '../src/early/dynamo.js';
import { exportTranscripts } from '../src/early/transfer.js';

const [folder, limit] = process.argv.slice(2);
if (!folder) throw new Error('Usage: exportTranscripts.ts <folder> [limit]');
await mkdir(folder, { recursive: true });

const written = await exportTranscripts(
  {
    early: new DynamoEarlyStore(process.env.EARLY_TABLE!),
    episodes: storeFromEnv(),
    transcripts: new S3TranscriptSource(process.env.TRANSCRIPTS_BUCKET!),
    has: (name) => existsSync(join(folder, name)),
    write: (name, exported) => writeFile(join(folder, name), JSON.stringify(exported)),
  },
  limit ? Number(limit) : Infinity,
);
console.log(
  `Exported ${written.length} transcripts${written.length ? `: ${written.join(', ')}` : ''}`,
);
