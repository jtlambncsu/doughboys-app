import { useState } from 'react';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowRight, ArrowUp } from 'lucide-react';
import { scoreChangesQueryOptions } from '@/api/queries';
import { ListSkeleton } from '@/components/ListSkeleton';
import { Button } from '@/components/ui/button';
import { formatDate } from '@/lib/format';

export const Route = createFileRoute('/score-changes')({
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(scoreChangesQueryOptions(context.api)),
  pendingComponent: ListSkeleton,
  component: ScoreChanges,
});

/** Changes shown before "Show more". */
const PAGE = 50;

const forks = (n: number) => String(Number(n.toFixed(2)));

function ScoreChanges() {
  const { api } = Route.useRouteContext();
  const { data } = useSuspenseQuery(scoreChangesQueryOptions(api));
  const [limit, setLimit] = useState(PAGE);
  const shown = data.changes.slice(0, limit);

  return (
    <section className="space-y-5">
      <div>
        <h1 className="font-heading text-2xl font-semibold">“I’m changing my score”</h1>
        <p className="text-muted-foreground text-sm">
          Every time someone changed their score during an episode, from the {data.changes.length}{' '}
          heard in the episodes read from the audio so far.
        </p>
      </div>

      <section aria-labelledby="who-changes" className="space-y-2">
        <h2 id="who-changes" className="font-heading text-lg font-semibold">
          Who changes their mind
        </h2>
        <ul aria-label="Who changes their mind" className="bg-card divide-y rounded-xl border">
          {data.people.slice(0, 10).map((p) => (
            <li key={p.name} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
              <span className="truncate font-medium">{p.name}</span>
              <span className="text-muted-foreground shrink-0 tabular-nums">
                {p.changes} {p.changes === 1 ? 'change' : 'changes'}
                {(p.up > 0 || p.down > 0) && ` · ${p.up} up, ${p.down} down`}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="every-change" className="space-y-2">
        <h2 id="every-change" className="font-heading text-lg font-semibold">
          Every change
        </h2>
        <ul aria-label="Changes" className="bg-card divide-y rounded-xl border">
          {shown.map((c, n) => {
            const Icon =
              c.from === null
                ? ArrowRight
                : c.to > c.from
                  ? ArrowUp
                  : c.to < c.from
                    ? ArrowDown
                    : ArrowRight;
            return (
              <li key={`${c.episode.slug}/${c.person}/${n}`}>
                <Link
                  to="/episodes/$slug"
                  params={{ slug: c.episode.slug }}
                  className="hover:bg-accent flex items-center gap-3 px-3 py-2 text-sm"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">
                      <span className="font-medium">{c.person}</span>{' '}
                      <span className="text-muted-foreground">
                        on {c.chain?.name ?? c.restaurant}
                      </span>
                    </span>
                    <span className="text-muted-foreground block truncate text-xs">
                      {c.episode.title}
                      {c.episode.releaseDate && ` · ${formatDate(c.episode.releaseDate)}`}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1 tabular-nums">
                    {c.from !== null && (
                      <span className="text-muted-foreground">{forks(c.from)}</span>
                    )}
                    <Icon aria-hidden className="size-3.5" />
                    <span className="font-semibold">{forks(c.to)}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
        {data.changes.length > limit && (
          <Button variant="outline" className="w-full" onClick={() => setLimit(limit + PAGE)}>
            Show more ({data.changes.length - limit} left)
          </Button>
        )}
      </section>
    </section>
  );
}
