import { createHash } from 'node:crypto';
import type { DraftReader, DraftStore } from './types.js';

/** Most pages read per import; there are a few dozen drafts, a few new a year. */
export const MAX_DRAFT_READS_PER_RUN = 40;
const CONCURRENCY = 4;
/** Draft segments can sit deep in a long page, so more text is sent than for tournaments. */
const MAX_CHARS = 40_000;

export interface DraftPage {
  slug: string;
  title: string;
  wikitext: string;
}

/** The page without navigation boxes. Image captions stay: picks are often captions. */
export function draftPageText(wikitext: string) {
  return wikitext.replace(/\{\{[^{}]*\}\}/g, '').slice(0, MAX_CHARS);
}

const hashOf = (text: string) => createHash('sha256').update(text).digest('hex');

/**
 * Has Claude read draft pages it hasn't read yet, or whose text changed since (ADR 0021).
 * A failed page is logged and tried again next run; it never stops the import.
 */
export async function readDraftPages(
  deps: { store: DraftStore; reader: DraftReader; now?: () => Date },
  pages: DraftPage[],
): Promise<{ read: number; failed: number; waiting: number }> {
  const stored = new Map((await deps.store.all()).map((d) => [d.slug, d.textHash]));
  const todo = pages
    .map((page) => ({ page, text: draftPageText(page.wikitext) }))
    .map((p) => ({ ...p, hash: hashOf(p.text) }))
    .filter((p) => stored.get(p.page.slug) !== p.hash);
  const batch = todo.slice(0, MAX_DRAFT_READS_PER_RUN);

  let read = 0;
  let failed = 0;
  const queue = [...batch];
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        try {
          const reading = await deps.reader.read({ title: next.page.title, text: next.text });
          await deps.store.put({
            slug: next.page.slug,
            textHash: next.hash,
            reading,
            readAt: (deps.now?.() ?? new Date()).toISOString(),
          });
          read += 1;
        } catch (error) {
          failed += 1;
          console.error(`Reading draft page ${next.page.slug} failed`, error);
        }
      }
    }),
  );
  return { read, failed, waiting: todo.length - batch.length };
}
