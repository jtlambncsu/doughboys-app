import { createFileRoute, Link } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { chainsQueryOptions, themeQueryOptions } from '@/api/queries';
import { ForkScore } from '@/components/ForkScore';
import { ListSkeleton } from '@/components/ListSkeleton';
import { EpisodeRow } from '@/features/episodes/EpisodeRow';
import { themeYears } from '@/lib/format';

export const Route = createFileRoute('/themes/$slug')({
  loader: ({ context, params }) =>
    Promise.all([
      context.queryClient.ensureQueryData(themeQueryOptions(context.api, params.slug)),
      context.queryClient.ensureQueryData(chainsQueryOptions(context.api)),
    ]),
  pendingComponent: ListSkeleton,
  component: ThemePage,
});

function ThemePage() {
  const { api } = Route.useRouteContext();
  const { slug } = Route.useParams();
  const { data: theme } = useSuspenseQuery(themeQueryOptions(api, slug));
  const { data: chains } = useSuspenseQuery(chainsQueryOptions(api));
  const domains = new Map(chains.map((c) => [c.slug, c.domain]));

  return (
    <article className="space-y-5">
      <Link to="/themes" className="text-muted-foreground inline-flex items-center gap-1 text-sm">
        <ArrowLeft className="size-4" aria-hidden /> All themes
      </Link>
      <header className="flex items-center gap-3">
        <span
          aria-hidden
          className="bg-primary/10 flex size-14 shrink-0 items-center justify-center rounded-2xl text-3xl"
        >
          {theme.emoji ?? '📅'}
        </span>
        <div className="min-w-0">
          <h1 className="font-heading text-2xl font-semibold break-words">{theme.name}</h1>
          <p className="text-muted-foreground text-sm">
            {[themeYears(theme), `${theme.episodeCount} episodes`].filter(Boolean).join(' · ')}
          </p>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="bg-card rounded-xl border p-4">
          <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
            Average score
          </p>
          {theme.averageScore !== undefined ? (
            <ForkScore value={theme.averageScore} className="mt-1 text-lg" />
          ) : (
            <p className="mt-1 text-sm">No scores out of 5 on the wiki</p>
          )}
        </div>
        <div className="bg-card rounded-xl border p-4">
          <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
            Scored in
          </p>
          {theme.units.length ? (
            <ul className="mt-1 flex flex-wrap gap-1.5" aria-label="Units">
              {theme.units.map((u) => (
                <li
                  key={u.unit}
                  title={`e.g. “${u.example}”`}
                  className="bg-primary/10 rounded-full px-2.5 py-0.5 text-sm"
                >
                  {u.unit}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-sm">Plain old forks</p>
          )}
        </div>
      </div>

      <section className="space-y-2">
        <h2 className="font-heading text-lg font-semibold">Episodes</h2>
        <ul className="bg-card divide-y overflow-hidden rounded-xl border" aria-label="Episodes">
          {theme.episodes.map((episode) => (
            <li key={episode.slug}>
              {/* The theme is in the page title, so each row drops it from the name. */}
              <EpisodeRow episode={{ ...episode, title: episode.shortTitle }} domains={domains} />
            </li>
          ))}
        </ul>
        <p className="text-muted-foreground text-xs">
          Scores above 5 (a theme&rsquo;s own scale, or a joke) aren&rsquo;t in the averages.
        </p>
      </section>
    </article>
  );
}
