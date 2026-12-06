import { createFileRoute, Link } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import type { GuestDetail } from '@doughboys-app/shared';
import { chainsQueryOptions, guestQueryOptions } from '@/api/queries';
import { ChainLogo } from '@/components/ChainLogo';
import { ForkScore } from '@/components/ForkScore';
import { ForkTines } from '@/components/ForkTines';
import { ListSkeleton } from '@/components/ListSkeleton';
import { PlateTally } from '@/components/PlateBadge';
import { Card, CardContent } from '@/components/ui/card';
import { EpisodeRow } from '@/features/episodes/EpisodeRow';
import { splitTitle } from '@/lib/episodes';
import { formatDate } from '@/lib/format';

export const Route = createFileRoute('/guests/$id')({
  loader: ({ context, params }) =>
    Promise.all([
      context.queryClient.ensureQueryData(guestQueryOptions(context.api, params.id)),
      context.queryClient.ensureQueryData(chainsQueryOptions(context.api)),
    ]),
  pendingComponent: ListSkeleton,
  component: GuestPage,
});

const plural = (n: number, word: string) => `${n} ${n === 1 ? word : `${word}s`}`;

/** "12 episodes: 5 main, 6 Doubles, 1 other". */
function appearances({ appearances, series }: GuestDetail) {
  const parts = [
    series.main && `${series.main} main`,
    series.double && plural(series.double, 'Double'),
    series.other && `${series.other} other`,
  ].filter(Boolean);
  const total = plural(appearances, 'episode');
  return parts.length > 1 ? `${total}: ${parts.join(', ')}` : total;
}

function GuestPage() {
  const { api } = Route.useRouteContext();
  const { id } = Route.useParams();
  const { data: guest } = useSuspenseQuery(guestQueryOptions(api, id));
  const { data: chains } = useSuspenseQuery(chainsQueryOptions(api));
  const domains = new Map(chains.map((c) => [c.slug, c.domain]));
  const since =
    guest.first && guest.latest && guest.first !== guest.latest
      ? `${formatDate(guest.first)} to ${formatDate(guest.latest)}`
      : formatDate(guest.first);
  const plated = guest.plates.platinum + guest.plates.golden > 0;

  return (
    <article className="space-y-6">
      <Link to="/guests" className="text-muted-foreground inline-flex items-center gap-1 text-sm">
        <ArrowLeft className="size-4" aria-hidden /> All guests
      </Link>

      <header className="flex items-center gap-4">
        <ChainLogo name={guest.name} size={64} className="rounded-full text-xl" />
        <div className="min-w-0 space-y-1">
          <h1 className="font-heading text-3xl leading-tight font-semibold">{guest.name}</h1>
          {guest.nicknames.length > 0 && (
            <p className="text-sm italic">{guest.nicknames.map((n) => `“${n}”`).join(', ')}</p>
          )}
          <p className="text-muted-foreground text-sm">
            {appearances(guest)}
            {since && <span className="block">{since}</span>}
          </p>
        </div>
      </header>

      {(guest.averageGiven !== undefined || plated) && (
        <div className="grid grid-cols-2 gap-3">
          {guest.averageGiven !== undefined && (
            <Card className="py-4">
              <CardContent className="flex flex-col items-start gap-1.5 px-4">
                <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                  Their average
                </p>
                <ForkScore value={guest.averageGiven} />
                <ForkTines value={guest.averageGiven} size={14} decorative />
              </CardContent>
            </Card>
          )}
          {plated && (
            <Card className="py-4">
              <CardContent className="space-y-1.5 px-4">
                <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                  Plates they were there for
                </p>
                <PlateTally plates={guest.plates} />
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {guest.scores.length > 0 && (
        <section aria-labelledby="scores" className="space-y-2">
          <h2 id="scores" className="font-heading text-lg font-semibold">
            Their scores
          </h2>
          <ul className="bg-card divide-y rounded-xl border">
            {guest.scores.map((score) => (
              <li key={score.slug}>
                <Link
                  to="/episodes/$slug"
                  params={{ slug: score.slug }}
                  className="hover:bg-accent flex items-center gap-3 px-3 py-2.5"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">
                      {score.restaurant ?? splitTitle(score.title).name}
                    </span>
                    <span className="text-muted-foreground block text-xs">
                      {formatDate(score.releaseDate)}
                    </span>
                  </span>
                  {score.forks === null ? (
                    <span className="text-muted-foreground text-sm">
                      {score.raw || 'No rating'}
                    </span>
                  ) : (
                    <ForkScore value={score.forks} unit={score.unit} />
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {guest.oftenWith.length > 0 && (
        <section aria-labelledby="often-with" className="space-y-2">
          <h2 id="often-with" className="font-heading text-lg font-semibold">
            Often on with
          </h2>
          <ul className="flex flex-wrap gap-2">
            {guest.oftenWith.map((other) => (
              <li key={other.id}>
                <Link
                  to="/guests/$id"
                  params={{ id: other.id }}
                  className="bg-muted hover:bg-accent rounded-full px-3 py-1 text-sm"
                >
                  {other.name}{' '}
                  <span className="text-muted-foreground tabular-nums">×{other.count}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="episodes" className="space-y-2">
        <h2 id="episodes" className="font-heading text-lg font-semibold">
          Episodes
        </h2>
        <ul aria-label="Episodes" className="bg-card divide-y overflow-hidden rounded-xl border">
          {guest.episodes.map((episode) => (
            <li key={episode.slug}>
              <EpisodeRow episode={episode} domains={domains} />
            </li>
          ))}
        </ul>
      </section>
    </article>
  );
}
