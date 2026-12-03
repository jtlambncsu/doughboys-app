import { createFileRoute, Link } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { ListOrdered, Trophy } from 'lucide-react';
import { draftsQueryOptions } from '@/api/queries';
import { ListSkeleton } from '@/components/ListSkeleton';
import { episodeLabel, formatDate } from '@/lib/format';

export const Route = createFileRoute('/drafts/')({
  loader: ({ context }) => context.queryClient.ensureQueryData(draftsQueryOptions(context.api)),
  pendingComponent: ListSkeleton,
  component: Drafts,
});

const firstName = (person: string) => person.split(' ')[0];

function Drafts() {
  const { api } = Route.useRouteContext();
  const { data: drafts } = useSuspenseQuery(draftsQueryOptions(api));

  return (
    <section className="space-y-4">
      <div>
        <h1 className="font-heading text-2xl font-semibold">Drafts</h1>
        <p className="text-muted-foreground text-sm">
          The Doughboys and their guests take turns picking the best of something: cookies,
          fireworks, things to do after Thanksgiving dinner.
        </p>
      </div>
      {drafts.length === 0 ? (
        <p className="text-muted-foreground py-8 text-center">
          No drafts yet. They’re read from the wiki once a day.
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2" aria-label="Drafts">
          {drafts.map((d) => (
            <li key={d.id}>
              <Link
                to="/drafts/$id"
                params={{ id: d.id }}
                className="bg-card flex h-full flex-col gap-2.5 rounded-xl border p-4 transition hover:shadow-md motion-safe:hover:-translate-y-0.5"
              >
                <span className="flex items-start gap-3">
                  <span
                    aria-hidden
                    className="bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-xl"
                  >
                    <ListOrdered className="size-5" />
                  </span>
                  <span className="min-w-0">
                    <span className="font-heading block text-lg leading-tight font-semibold">
                      {d.topic}
                    </span>
                    <span className="text-muted-foreground block text-xs">
                      {episodeLabel(d.episode.number, d.episode.series)} ·{' '}
                      {formatDate(d.episode.releaseDate)}
                    </span>
                  </span>
                </span>
                <span className="mt-auto flex flex-wrap items-center gap-1.5 text-xs">
                  {d.drafters.map((person) => (
                    <span
                      key={person}
                      className={
                        person === d.winner
                          ? 'inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-900 dark:bg-amber-400/20 dark:text-amber-200'
                          : 'bg-muted rounded-full px-2 py-0.5'
                      }
                    >
                      {person === d.winner && <Trophy className="size-3" aria-label="Winner" />}
                      {firstName(person)}
                    </span>
                  ))}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
