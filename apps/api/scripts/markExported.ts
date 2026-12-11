/**
 * Notes, for the admin page (ADR 0027), which kept transcripts (ADR 0026) have reached the
 * private transcripts repo: every exported `<name>.json` in the folder, by the slug inside it.
 * Run by that repo's workflow after the export is pushed:
 *
 *   EARLY_TABLE=… npx tsx scripts/markExported.ts <folder>
 */
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DynamoEarlyStore } from '../src/early/dynamo.js';
import { markExported } from '../src/early/transfer.js';

const [folder] = process.argv.slice(2);
if (!folder) throw new Error('Usage: markExported.ts <folder>');
const names = (await readdir(folder).catch(() => [] as string[])).filter((name) =>
  name.endsWith('.json'),
);
const slugs: string[] = [];
for (const name of names) {
  const { slug } = JSON.parse(await readFile(join(folder, name), 'utf8')) as { slug?: unknown };
  if (typeof slug === 'string') slugs.push(slug);
}

const marked = await markExported(new DynamoEarlyStore(process.env.EARLY_TABLE!), slugs);
console.log(`Marked ${marked.length} transcripts as in the repo`);
