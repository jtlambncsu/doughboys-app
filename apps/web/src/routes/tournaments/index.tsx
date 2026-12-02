import { createFileRoute, Link } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { Trophy } from 'lucide-react';
import { tournamentsQueryOptions } from '@/api/queries';
import { ListSkeleton } from '@/components/ListSkeleton';
import { ChainLogo } from '@/components/ChainLogo';

export const Route = createFileRoute('/tournaments/')({
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(tournamentsQueryOptions(context.api)),
  pendingComponent: ListSkeleton,
  component: Tournaments,
});

function Tournaments() {
  const { api } = Route.useRouteContext();
  const { data: tournaments } = useSuspenseQuery(tournamentsQueryOptions(api));

  return (
    <section className="space-y-4">
      <div>
        <h1 className="font-heading text-2xl font-semibold">Tournaments</h1>
        <p className="text-muted-foreground text-sm">
          Every March the Doughboys put chains (and sometimes menu items) in a bracket until one is
          crowned Chompion.
        </p>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2" aria-label="Tournaments">
        {tournaments.map((t) => (
          <li key={t.slug}>
            <Link
              to="/tournaments/$slug"
              params={{ slug: t.slug }}
              className="bg-card flex h-full flex-col gap-3 rounded-xl border p-4 transition hover:shadow-md motion-safe:hover:-translate-y-0.5"
            >
              <span className="flex items-center gap-3">
                <span
                  aria-hidden
                  className="bg-primary/10 flex size-11 shrink-0 items-center justify-center rounded-xl text-2xl"
                >
                  {t.emoji ?? '🏆'}
                </span>
                <span className="min-w-0">
                  <span className="font-heading block truncate text-lg font-semibold">
                    {t.name}
                  </span>
                  <span className="text-muted-foreground block text-xs">
                    {[t.year, t.subject, `${t.episodes} episodes`].filter(Boolean).join(' · ')}
                  </span>
                </span>
              </span>
              <span className="mt-auto flex items-center gap-2 text-sm">
                <Trophy className="size-4 shrink-0 text-amber-500" aria-hidden />
                {t.champions.length ? (
                  t.champions.map((c, i) => (
                    <span key={c.name} className="flex min-w-0 items-center gap-2">
                      {i > 0 && <span className="text-muted-foreground">&amp;</span>}
                      <ChainLogo name={c.name} domain={c.chain?.domain ?? undefined} size={22} />
                      <span className="truncate font-medium">{c.name}</span>
                    </span>
                  ))
                ) : (
                  <span className="text-muted-foreground">Champion not on the wiki yet</span>
                )}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
