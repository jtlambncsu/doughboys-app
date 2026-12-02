import { createFileRoute, Link } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { ArrowLeft, Check, Trophy } from 'lucide-react';
import { STAGES, type TournamentRound } from '@doughboys-app/shared';
import { tournamentQueryOptions } from '@/api/queries';
import { ListSkeleton } from '@/components/ListSkeleton';
import { CompetitorName } from '@/features/tournaments/CompetitorName';
import { episodeLabel, formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/tournaments/$slug')({
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(tournamentQueryOptions(context.api, params.slug)),
  pendingComponent: ListSkeleton,
  component: TournamentPage,
});

/** What each stage is, for people new to the show. */
const STAGE_NOTES: Partial<Record<TournamentRound['stage'], string>> = {
  fat_chance: 'The losers’ bracket: knocked-out competitors fight for a way back in.',
};

function TournamentPage() {
  const { api } = Route.useRouteContext();
  const { slug } = Route.useParams();
  const { data: t } = useSuspenseQuery(tournamentQueryOptions(api, slug));

  return (
    <article className="space-y-5">
      <Link
        to="/tournaments"
        className="text-muted-foreground inline-flex items-center gap-1 text-sm"
      >
        <ArrowLeft className="size-4" aria-hidden /> All tournaments
      </Link>
      <header className="flex items-center gap-3">
        <span
          aria-hidden
          className="bg-primary/10 flex size-14 shrink-0 items-center justify-center rounded-2xl text-3xl"
        >
          {t.emoji ?? '🏆'}
        </span>
        <div>
          <h1 className="font-heading text-2xl font-semibold">{t.name}</h1>
          <p className="text-muted-foreground text-sm">
            {[`Munch Madness ${t.year}`, t.subject].filter(Boolean).join(' · ')}
          </p>
        </div>
      </header>

      {t.champions.length ? (
        <div
          role="status"
          className="flex items-start gap-3 rounded-xl border border-amber-300/60 bg-gradient-to-r from-amber-100/80 to-transparent p-3 dark:border-amber-400/30 dark:from-amber-400/15"
        >
          <Trophy className="mt-0.5 size-6 shrink-0 text-amber-500" aria-hidden />
          <div className="min-w-0 space-y-1.5">
            <p className="text-xs font-medium tracking-wide text-amber-700 uppercase dark:text-amber-300">
              {t.champions.length > 1 ? 'Co-chompions' : 'Chompion'}
            </p>
            {t.champions.map((c) => (
              <CompetitorName
                key={c.name}
                competitor={c}
                size={32}
                className="font-heading text-lg font-semibold"
              />
            ))}
            {t.championNote && <p className="text-muted-foreground text-xs">{t.championNote}</p>}
          </div>
        </div>
      ) : (
        <p className="text-muted-foreground text-sm">The champion isn’t on the wiki yet.</p>
      )}

      {STAGES.map(({ stage, label }) => {
        const rounds = t.rounds.filter((r) => r.stage === stage);
        if (!rounds.length) return null;
        return (
          <section key={stage} aria-label={label} className="space-y-2">
            <h2 className="font-heading text-lg font-semibold">{label}</h2>
            {STAGE_NOTES[stage] && (
              <p className="text-muted-foreground text-sm">{STAGE_NOTES[stage]}</p>
            )}
            <ol className="space-y-3">
              {rounds.map((round) => (
                <li key={round.episode.slug}>
                  <MatchCard round={round} />
                </li>
              ))}
            </ol>
          </section>
        );
      })}
    </article>
  );
}

function MatchCard({ round }: { round: TournamentRound }) {
  const { episode, match } = round;
  return (
    <div className="bg-card space-y-3 rounded-xl border p-3">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Link
          to="/episodes/$slug"
          params={{ slug: episode.slug }}
          className="font-medium underline-offset-4 hover:underline"
        >
          {round.name}
        </Link>
        <span className="text-muted-foreground text-xs">
          {[episodeLabel(episode.number, episode.series), formatDate(episode.releaseDate)]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </div>
      {match ? (
        <>
          {match.competitors.length > 0 && (
            <ul aria-label="Competitors" className="space-y-1.5">
              {match.competitors.map((c) => {
                const won = c.name === match.winner;
                return (
                  <li
                    key={c.name}
                    className={cn(
                      'flex items-center justify-between gap-2 rounded-lg px-2 py-1.5',
                      won ? 'bg-primary/10 font-semibold' : 'text-muted-foreground',
                    )}
                  >
                    <CompetitorName competitor={c} />
                    {won && (
                      <span className="text-primary inline-flex shrink-0 items-center gap-1 text-xs">
                        {match.championship ? (
                          <Trophy className="size-3.5" aria-hidden />
                        ) : (
                          <Check className="size-3.5" aria-hidden />
                        )}
                        {match.championship ? 'Chompion' : 'Won'}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {match.summary && <p className="text-muted-foreground text-sm">{match.summary}</p>}
        </>
      ) : (
        <p className="text-muted-foreground text-sm">Results coming soon.</p>
      )}
    </div>
  );
}
