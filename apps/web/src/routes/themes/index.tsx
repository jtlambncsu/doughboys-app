import { createFileRoute, Link } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { themesQueryOptions } from '@/api/queries';
import { ForkScore } from '@/components/ForkScore';
import { ListSkeleton } from '@/components/ListSkeleton';
import { themeYears } from '@/lib/format';

export const Route = createFileRoute('/themes/')({
  loader: ({ context }) => context.queryClient.ensureQueryData(themesQueryOptions(context.api)),
  pendingComponent: ListSkeleton,
  component: Themes,
});

function Themes() {
  const { api } = Route.useRouteContext();
  const { data: themes } = useSuspenseQuery(themesQueryOptions(api));
  // Newest first, like the episode list.
  const newest = [...themes].sort((a, b) => (b.latest ?? '').localeCompare(a.latest ?? ''));

  return (
    <section className="space-y-4">
      <div>
        <h1 className="font-heading text-2xl font-semibold">Theme months</h1>
        <p className="text-muted-foreground text-sm">
          Every so often the Doughboys pick a theme for a month or a week, and often score in
          something other than forks. March tournaments are on the Tournaments page.
        </p>
      </div>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2" aria-label="Themes">
        {newest.map((t) => (
          <li key={t.slug}>
            <Link
              to="/themes/$slug"
              params={{ slug: t.slug }}
              className="bg-card flex h-full flex-col gap-3 rounded-xl border p-4 transition hover:shadow-md motion-safe:hover:-translate-y-0.5"
            >
              <span className="flex items-center gap-3">
                <span
                  aria-hidden
                  className="bg-primary/10 flex size-11 shrink-0 items-center justify-center rounded-xl text-2xl"
                >
                  {t.emoji ?? '📅'}
                </span>
                <span className="min-w-0">
                  <span className="font-heading block text-lg leading-tight font-semibold break-words">
                    {t.name}
                  </span>
                  <span className="text-muted-foreground block text-xs">
                    {[themeYears(t), `${t.episodeCount} episodes`].filter(Boolean).join(' · ')}
                  </span>
                </span>
              </span>
              <span className="mt-auto flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="text-muted-foreground min-w-0">
                  {t.units.length
                    ? `Scored in ${t.units
                        .slice(0, 3)
                        .map((u) => u.unit)
                        .join(', ')}`
                    : 'Scored in forks'}
                </span>
                {t.averageScore !== undefined && <ForkScore value={t.averageScore} />}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
