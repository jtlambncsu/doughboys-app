import { createFileRoute, Link } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { ArrowLeft, ListOrdered, Trophy } from 'lucide-react';
import { draftQueryOptions } from '@/api/queries';
import { ListSkeleton } from '@/components/ListSkeleton';
import { episodeLabel, formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/drafts/$id')({
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(draftQueryOptions(context.api, params.id)),
  pendingComponent: ListSkeleton,
  component: DraftPage,
});

function DraftPage() {
  const { api } = Route.useRouteContext();
  const { id } = Route.useParams();
  const { data: draft } = useSuspenseQuery(draftQueryOptions(api, id));

  return (
    <article className="space-y-5">
      <Link to="/drafts" className="text-muted-foreground inline-flex items-center gap-1 text-sm">
        <ArrowLeft className="size-4" aria-hidden /> All drafts
      </Link>
      <header className="flex items-center gap-3">
        <span
          aria-hidden
          className="bg-primary/10 text-primary flex size-14 shrink-0 items-center justify-center rounded-2xl"
        >
          <ListOrdered className="size-7" />
        </span>
        <div className="min-w-0">
          <h1 className="font-heading text-2xl leading-tight font-semibold">{draft.topic} draft</h1>
          <p className="text-muted-foreground text-sm">
            {[draft.format, formatDate(draft.episode.releaseDate)].filter(Boolean).join(' · ')}
          </p>
        </div>
      </header>

      <p className="leading-relaxed">{draft.summary}</p>

      {draft.winner && (
        <div
          role="status"
          className="flex items-center gap-3 rounded-xl border border-amber-300/60 bg-gradient-to-r from-amber-100/80 to-transparent p-3 dark:border-amber-400/30 dark:from-amber-400/15"
        >
          <Trophy className="size-6 shrink-0 text-amber-500" aria-hidden />
          <p>
            <span className="text-xs font-medium tracking-wide text-amber-700 uppercase dark:text-amber-300">
              Winner
            </span>
            <span className="block font-semibold">{draft.winner}</span>
          </p>
        </div>
      )}

      <section aria-labelledby="board" className="space-y-2">
        <h2 id="board" className="font-heading text-lg font-semibold">
          The board
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          {draft.board.map(({ person, picks }) => (
            <li
              key={person}
              className={cn(
                'bg-card rounded-xl border p-3',
                person === draft.winner && 'border-amber-300/70 dark:border-amber-400/40',
              )}
            >
              <h3 className="mb-2 flex items-center gap-1.5 font-semibold">
                {person === draft.winner && (
                  <Trophy className="size-4 text-amber-500" aria-label="Winner" />
                )}
                {person}
              </h3>
              <ol aria-label={`${person}’s picks`} className="space-y-1.5">
                {picks.map((pick, i) => (
                  <li key={i} className="flex items-baseline gap-2 text-sm">
                    <span
                      className="text-muted-foreground w-5 shrink-0 text-right text-xs tabular-nums"
                      aria-label={`Round ${pick.round}`}
                    >
                      {pick.round}
                    </span>
                    <span>
                      {pick.item}
                      {pick.note && (
                        <span className="text-muted-foreground text-xs"> · {pick.note}</span>
                      )}
                    </span>
                  </li>
                ))}
              </ol>
            </li>
          ))}
        </ul>
      </section>

      <Link
        to="/episodes/$slug"
        params={{ slug: draft.episode.slug }}
        className="text-primary inline-block text-sm underline underline-offset-4"
      >
        {episodeLabel(draft.episode.number, draft.episode.series)}: {draft.episode.title}
      </Link>
      <p className="text-muted-foreground text-xs">
        Read automatically from the episode’s page on the Doughboys Wikia.
      </p>
    </article>
  );
}
