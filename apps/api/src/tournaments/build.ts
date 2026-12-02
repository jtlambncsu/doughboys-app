import {
  chainSlug,
  roundName,
  stageOf,
  tournamentOf,
  TOURNAMENTS,
  type Competitor,
  type EpisodeSummary,
  type TournamentDetail,
  type TournamentRecord,
  type TournamentRound,
} from '@doughboys-app/shared';
import type { StoredMatch } from './types.js';

/** Known chains by slug, for linking competitors to their pages and logos. */
export type KnownChains = Map<string, { domain: string | null }>;

function competitor(name: string, chains: KnownChains): Competitor {
  const slug = chainSlug(name);
  const known = chains.get(slug);
  return known ? { name, chain: { slug, domain: known.domain } } : { name };
}

/**
 * Every tournament, newest first, with its episodes as rounds in release order (ADR 0017).
 * Matches come from Claude's reading of each episode's wiki page; rounds not read yet have none.
 */
export function buildTournaments(
  episodes: EpisodeSummary[],
  stored: StoredMatch[],
  chains: KnownChains,
): TournamentDetail[] {
  const matches = new Map(stored.map((m) => [m.slug, m.match]));
  const rounds = new Map<string, TournamentRound[]>();
  for (const episode of episodes) {
    const def = tournamentOf(episode);
    if (!def) continue;
    const match = matches.get(episode.slug);
    rounds.set(def.slug, [
      ...(rounds.get(def.slug) ?? []),
      {
        episode: {
          slug: episode.slug,
          title: episode.title,
          series: episode.series,
          ...(episode.number && { number: episode.number }),
          ...(episode.releaseDate && { releaseDate: episode.releaseDate }),
        },
        stage: stageOf(episode.title),
        name: roundName(episode.title, def),
        ...(match && {
          match: {
            competitors: match.competitors.map((name) => competitor(name, chains)),
            winner: match.winner,
            summary: match.summary,
            championship: match.championship,
          },
        }),
      },
    ]);
  }

  return TOURNAMENTS.filter((def) => rounds.has(def.slug))
    .map((def) => {
      const list = rounds
        .get(def.slug)!
        .sort((a, b) => (a.episode.releaseDate ?? '').localeCompare(b.episode.releaseDate ?? ''));
      const final = [...list].reverse().find((r) => r.match?.championship && r.match.winner);
      return {
        slug: def.slug,
        name: def.name,
        year: def.year,
        ...(def.emoji && { emoji: def.emoji }),
        ...(def.subject && { subject: def.subject }),
        champions: (def.champions ?? (final ? [final.match!.winner!] : [])).map((name) =>
          competitor(name, chains),
        ),
        ...(def.championNote && { championNote: def.championNote }),
        episodes: list.length,
        rounds: list,
      };
    })
    .sort((a, b) => b.year - a.year);
}

/** How a chain did in each tournament it played in, for its page. */
export function tournamentRecords(
  tournaments: TournamentDetail[],
  slug: string,
): TournamentRecord[] {
  const isChain = (name: string | null | undefined) => !!name && chainSlug(name) === slug;
  return tournaments.flatMap((t) => {
    const played = t.rounds.filter((r) => r.match?.competitors.some((c) => isChain(c.name)));
    const last = played.at(-1);
    if (!last) return [];
    const champion = t.champions.some((c) => isChain(c.name));
    const result = champion
      ? 'Chompion'
      : isChain(last.match!.winner)
        ? `Won ${last.name}`
        : `Out in ${last.name}`;
    return [
      {
        tournament: t.slug,
        name: t.name,
        year: t.year,
        ...(t.emoji && { emoji: t.emoji }),
        result,
        champion,
      },
    ];
  });
}
