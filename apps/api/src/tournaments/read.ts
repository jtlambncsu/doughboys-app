import { createHash } from 'node:crypto';
import type { TournamentDef } from '@doughboys-app/shared';
import type { MatchReader, TournamentStore } from './types.js';

/** Most pages read per import, to keep a run well inside the Lambda's time. */
export const MAX_READS_PER_RUN = 40;
const CONCURRENCY = 4;
/** Page text sent to Claude, at most. Match details come early in each page. */
const MAX_CHARS = 20_000;

export interface TournamentPage {
  slug: string;
  title: string;
  tournament: TournamentDef;
  wikitext: string;
}

/** The page without images and navigation boxes, which only add noise. */
export function pageText(wikitext: string) {
  return wikitext
    .replace(/\[\[File:[^\]]*\]\]/gi, '')
    .replace(/\{\{[^{}]*\}\}/g, '')
    .slice(0, MAX_CHARS);
}

export const hashOf = (text: string) => createHash('sha256').update(text).digest('hex');

/**
 * Has Claude read tournament episodes it hasn't read yet, or whose page changed since (ADR
 * 0017). At most MAX_READS_PER_RUN a run, so the first fill takes a few daily imports. A failed
 * page is logged and tried again next run; it never stops the import.
 */
export async function readTournamentPages(
  deps: { store: TournamentStore; reader: MatchReader; now?: () => Date },
  pages: TournamentPage[],
): Promise<{ read: number; failed: number; waiting: number }> {
  const stored = new Map((await deps.store.all()).map((m) => [m.slug, m.textHash]));
  const todo = pages
    .map((page) => ({ page, text: pageText(page.wikitext) }))
    .map((p) => ({ ...p, hash: hashOf(p.text) }))
    .filter((p) => stored.get(p.page.slug) !== p.hash);
  const batch = todo.slice(0, MAX_READS_PER_RUN);

  let read = 0;
  let failed = 0;
  const queue = [...batch];
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        try {
          const match = await deps.reader.read({
            title: next.page.title,
            tournament: `${next.page.tournament.name} (${next.page.tournament.year})`,
            text: next.text,
          });
          await deps.store.put({
            slug: next.page.slug,
            textHash: next.hash,
            match,
            readAt: (deps.now?.() ?? new Date()).toISOString(),
          });
          read += 1;
        } catch (error) {
          failed += 1;
          console.error(`Reading tournament page ${next.page.slug} failed`, error);
        }
      }
    }),
  );
  return { read, failed, waiting: todo.length - batch.length };
}
