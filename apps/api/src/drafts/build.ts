import {
  draftId,
  type DraftDetail,
  type DraftSummary,
  type EpisodeSummary,
} from '@doughboys-app/shared';
import type { StoredDraft } from './types.js';

/** Draft boards for the site, newest first; pages without a board are left out. */
export function buildDrafts(episodes: EpisodeSummary[], stored: StoredDraft[]): DraftDetail[] {
  const bySlug = new Map(episodes.map((e) => [e.slug, e]));
  return stored
    .flatMap(({ slug, reading }) => {
      const episode = bySlug.get(slug);
      if (!episode || !reading.hasDraft || !reading.drafters.length) return [];
      const detail: DraftDetail = {
        id: draftId(slug),
        episode: {
          slug: episode.slug,
          title: episode.title,
          series: episode.series,
          ...(episode.number && { number: episode.number }),
          ...(episode.releaseDate && { releaseDate: episode.releaseDate }),
        },
        topic: reading.topic,
        drafters: reading.drafters.map((d) => d.person),
        ...(reading.winner && { winner: reading.winner }),
        ...(reading.format && { format: reading.format }),
        summary: reading.summary,
        board: reading.drafters.map((d) => ({
          person: d.person,
          picks: [...d.picks]
            .sort((a, b) => a.round - b.round)
            .map((p) => ({ round: p.round, item: p.item, ...(p.note && { note: p.note }) })),
        })),
      };
      return [detail];
    })
    .sort((a, b) => (b.episode.releaseDate ?? '').localeCompare(a.episode.releaseDate ?? ''));
}

export const toDraftSummary = ({
  format: _format,
  summary: _summary,
  board: _board,
  ...summary
}: DraftDetail): DraftSummary => summary;
