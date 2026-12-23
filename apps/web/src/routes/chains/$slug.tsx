import { createFileRoute, Link } from '@tanstack/react-router';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowLeft, ArrowUp } from 'lucide-react';
import type { Episode, TournamentRecord } from '@doughboys-app/shared';
import { chainQueryOptions, chainRatingsQueryOptions } from '@/api/queries';
import { ChainLogo } from '@/components/ChainLogo';
import { ForkScore } from '@/components/ForkScore';
import { ForkTines } from '@/components/ForkTines';
import { PlateBadge, PlateTally } from '@/components/PlateBadge';
import { ListSkeleton } from '@/components/ListSkeleton';
import { Badge } from '@/components/ui/badge';
import { ScoreChanges, WhatToOrder } from '@/features/audio/WhatToOrder';
import { ScoreChart } from '@/features/chains/ScoreChart';
import { FanRatings } from '@/features/fans/FanRatings';
import { ScoreCompare } from '@/features/fans/ScoreCompare';
import { episodeLabel, formatDate } from '@/lib/format';
import { visitsLabel } from '@/lib/leaderboard';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/chains/$slug')({
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(chainQueryOptions(context.api, params.slug)),
  pendingComponent: ListSkeleton,
  component: ChainPage,
});

const CATEGORY_LABELS: Record<string, string> = {
  grocery: 'Store',
  packaged_food: 'Packaged food',
  produce: 'Produce',
  drink: 'Drink',
  other: 'Other',
};

function ChainPage() {
  const { api } = Route.useRouteContext();
  const { slug } = Route.useParams();
  const { data: chain } = useSuspenseQuery(chainQueryOptions(api, slug));
  const fanRatings = useQuery(chainRatingsQueryOptions(api, slug));

  // Tie-ins and spin-offs (ADR 0035) get their own list and stay out of the chain's figures.
  const regular = chain.episodes.filter((e) => !e.special);
  const specials = chain.episodes.filter((e) => e.special).reverse();
  const rated = regular.filter((e) => e.averageForks !== undefined);
  const mentions = regular.filter((e) => e.averageForks === undefined).reverse();
  // Newest first, each with its visit number and the change since the visit before.
  const visits = rated
    .map((episode, i) => ({
      episode,
      number: i + 1,
      change: i > 0 ? episode.averageForks! - rated[i - 1]!.averageForks! : undefined,
    }))
    .reverse();
  const categoryLabel = chain.category && CATEGORY_LABELS[chain.category];

  return (
    <article className="space-y-5">
      <Link to="/" className="text-muted-foreground inline-flex items-center gap-1 text-sm">
        <ArrowLeft className="size-4" aria-hidden /> Leaderboard
      </Link>

      <header className="flex items-center gap-4">
        <ChainLogo name={chain.name} domain={chain.domain} size={64} />
        <div className="min-w-0 flex-1 space-y-1">
          <h1 className="font-heading text-2xl leading-tight font-semibold">{chain.name}</h1>
          <p className="text-muted-foreground flex flex-wrap items-center gap-2 text-sm">
            {categoryLabel && <Badge variant="secondary">{categoryLabel}</Badge>}
            <span>
              {visitsLabel(chain.visits)}
              {chain.ratedVisits !== chain.visits && ` · ${chain.ratedVisits} rated`}
            </span>
          </p>
          {(chain.club || (chain.plates && (chain.plates.platinum || chain.plates.golden))) && (
            <p className="flex flex-wrap items-center gap-2">
              {chain.club && <PlateBadge plate={chain.club} />}
              {chain.plates && (
                <PlateTally plates={chain.plates} className="text-muted-foreground" />
              )}
            </p>
          )}
        </div>
      </header>

      <ScoreCompare critic={chain.averageForks} audience={fanRatings.data?.audience} />

      {rated.length >= 2 && <ScoreChart episodes={regular} />}

      {chain.whatToOrder && <WhatToOrder items={chain.whatToOrder} />}

      {chain.tournaments?.length ? <TournamentRecords records={chain.tournaments} /> : null}

      {visits.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-heading text-lg font-semibold">
            {visits.length === 1 ? 'The visit' : 'Every rated visit'}
          </h2>
          <ol aria-label="Rated visits" className="space-y-2">
            {visits.map(({ episode, number, change }) => (
              <li key={episode.slug}>
                <VisitCard
                  episode={episode}
                  number={visits.length > 1 ? number : undefined}
                  change={change}
                />
              </li>
            ))}
          </ol>
        </section>
      )}

      {specials.length > 0 && (
        <section aria-labelledby="specials" className="space-y-2">
          <h2 id="specials" className="font-heading text-lg font-semibold">
            Limited-time and spin-off visits
          </h2>
          <p className="text-muted-foreground text-sm">
            Tie-in menus and spin-offs, scored on their own and left out of {chain.name}&rsquo;s
            average and score.
          </p>
          <ul aria-label="Special visits" className="divide-y rounded-xl border">
            {specials.map((episode) => (
              <li key={episode.slug}>
                <Link
                  to="/episodes/$slug"
                  params={{ slug: episode.slug }}
                  className="hover:bg-accent flex items-center gap-3 px-3 py-2"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{episode.special}</span>
                    <span className="text-muted-foreground block truncate text-xs">
                      {episode.title} · {formatDate(episode.releaseDate)}
                    </span>
                  </span>
                  {episode.averageForks !== undefined ? (
                    <ForkScore value={episode.averageForks} />
                  ) : (
                    <span className="text-muted-foreground shrink-0 text-xs">Not scored yet</span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {chain.scoreChanges && <ScoreChanges changes={chain.scoreChanges} />}

      <FanRatings slug={chain.slug} chainName={chain.name} />

      {mentions.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-heading text-lg font-semibold">Also featured in</h2>
          <p className="text-muted-foreground text-sm">
            Episodes without a fork rating for it, like tournaments, drafts and specials.
          </p>
          <ul aria-label="Other episodes" className="divide-y rounded-xl border">
            {mentions.map((episode) => (
              <li key={episode.slug}>
                <Link
                  to="/episodes/$slug"
                  params={{ slug: episode.slug }}
                  className="hover:bg-accent block px-3 py-2"
                >
                  <span className="block truncate text-sm font-medium">{episode.title}</span>
                  <span className="text-muted-foreground text-xs">
                    {episodeLabel(episode.number, episode.series)} ·{' '}
                    {formatDate(episode.releaseDate)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}

function Change({ value }: { value: number }) {
  if (Math.abs(value) < 0.005) {
    return <span className="text-muted-foreground text-xs">Same as last time</span>;
  }
  const up = value > 0;
  const Icon = up ? ArrowUp : ArrowDown;
  return (
    <span className="text-muted-foreground inline-flex items-center gap-0.5 text-xs">
      <Icon className="size-3" aria-hidden />
      {up ? 'Up' : 'Down'}{' '}
      {Math.abs(value)
        .toFixed(2)
        .replace(/\.?0+$/, '')}{' '}
      from last visit
    </span>
  );
}

function VisitCard({
  episode,
  number,
  change,
}: {
  episode: Episode;
  number?: number;
  change?: number;
}) {
  return (
    <Link
      to="/episodes/$slug"
      params={{ slug: episode.slug }}
      className="bg-card hover:bg-accent block rounded-xl border p-3 transition hover:shadow-sm motion-safe:hover:-translate-y-0.5"
    >
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-muted-foreground text-xs">
            {number !== undefined && (
              <span className="text-foreground font-medium">Visit {number} · </span>
            )}
            {episodeLabel(episode.number, episode.series)} · {formatDate(episode.releaseDate)}
          </p>
          <p className="font-medium">{episode.title}</p>
          {change !== undefined && <Change value={change} />}
          {episode.plate && <PlateBadge plate={episode.plate} className="mt-1" />}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-0.5">
          <ForkScore value={episode.averageForks} />
          {episode.averageForks !== undefined && (
            <ForkTines value={episode.averageForks} size={14} decorative />
          )}
        </div>
      </div>
      {episode.ratings.length > 0 && (
        <ul aria-label="Scores" className="mt-2 flex flex-wrap gap-1.5">
          {episode.ratings.map((rating) => (
            <li
              key={rating.person}
              className={cn(
                'bg-muted rounded-full px-2 py-0.5 text-xs',
                rating.forks === null && 'text-muted-foreground',
              )}
            >
              {rating.person.split(' ')[0]}{' '}
              <span className="font-semibold tabular-nums">
                {rating.forks ?? (rating.raw || '–')}
              </span>
              {/* Theme months rate in something else ("7.5 carts"); say what. */}
              {rating.forks !== null && rating.unit !== 'forks' && ` ${rating.unit}`}
            </li>
          ))}
        </ul>
      )}
    </Link>
  );
}

/** How the chain did in the March tournaments (ADR 0017). */
function TournamentRecords({ records }: { records: TournamentRecord[] }) {
  return (
    <section aria-label="Tournaments" className="space-y-2">
      <h2 className="font-heading text-lg font-semibold">Tournaments</h2>
      <ul className="flex flex-wrap gap-2">
        {records.map((r) => (
          <li key={r.tournament}>
            <Link
              to="/tournaments/$slug"
              params={{ slug: r.tournament }}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition hover:shadow-sm',
                r.champion &&
                  'border-amber-300/70 bg-amber-100/70 font-medium dark:border-amber-400/30 dark:bg-amber-400/15',
              )}
            >
              <span aria-hidden>{r.champion ? '🏆' : (r.emoji ?? '🏆')}</span>
              <span>
                {r.name} {r.year}
              </span>
              <span className="text-muted-foreground">· {r.result}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
