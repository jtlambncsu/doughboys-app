import { createFileRoute, Link } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { ArrowLeft, ThumbsDown, ThumbsUp } from 'lucide-react';
import type { GuestDetail, GuestDish } from '@doughboys-app/shared';
import { chainsQueryOptions, guestQueryOptions } from '@/api/queries';
import { ChainLogo } from '@/components/ChainLogo';
import { ForkScore } from '@/components/ForkScore';
import { ForkTines } from '@/components/ForkTines';
import { ListSkeleton } from '@/components/ListSkeleton';
import { PlateTally } from '@/components/PlateBadge';
import { Card, CardContent } from '@/components/ui/card';
import { EpisodeRow } from '@/features/episodes/EpisodeRow';
import { splitTitle } from '@/lib/episodes';
import { formatDate, graderLabel, signed } from '@/lib/format';
import { cn } from '@/lib/utils';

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

      {(guest.averageGiven !== undefined || guest.vsTable || plated) && (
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
          {guest.vsTable && (
            <Card className="py-4">
              <CardContent className="flex flex-col items-start gap-1 px-4">
                <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                  {graderLabel(guest.vsTable.gap)}
                </p>
                <p className="font-heading text-2xl font-semibold tabular-nums">
                  {signed(guest.vsTable.gap)}
                </p>
                <p className="text-muted-foreground text-xs">
                  vs. the rest of the table, over {guest.vsTable.episodes}{' '}
                  {guest.vsTable.episodes === 1 ? 'episode' : 'episodes'}
                </p>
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

      {guest.hotTakes.length > 0 && (
        <section aria-labelledby="hot-takes" className="space-y-2">
          <h2 id="hot-takes" className="font-heading text-lg font-semibold">
            Hot takes
          </h2>
          <p className="text-muted-foreground text-sm">
            Where they disagreed most with everyone else at the table.
          </p>
          <ul aria-label="Hot takes" className="bg-card divide-y rounded-xl border">
            {guest.hotTakes.map((take) => (
              <li key={take.slug}>
                <Link
                  to="/episodes/$slug"
                  params={{ slug: take.slug }}
                  className="hover:bg-accent flex items-center gap-3 px-3 py-2.5"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">
                      {take.restaurant ?? splitTitle(take.title).name}
                    </span>
                    <span className="text-muted-foreground block text-xs">
                      Gave {take.forks} · the table averaged {take.table}
                    </span>
                  </span>
                  <span
                    className={cn(
                      'shrink-0 rounded-full px-2.5 py-0.5 text-sm font-semibold tabular-nums',
                      take.diff < 0
                        ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                        : 'bg-orange-500/15 text-orange-700 dark:text-orange-300',
                    )}
                  >
                    {signed(take.diff)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {guest.dishes && guest.dishes.length > 0 && <GuestDishes dishes={guest.dishes} />}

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

/** Dishes shown on each side before the rest are left out. */
const DISHES = 6;

/** What a guest loved and hated, from the audio (ADR 0034). */
function GuestDishes({ dishes }: { dishes: GuestDish[] }) {
  const loved = dishes.filter((d) => d.verdict === 'loved' || d.verdict === 'liked');
  const hated = dishes.filter((d) => d.verdict === 'disliked');
  // Loved before liked, keeping newest first within each.
  loved.sort((a, b) => Number(b.verdict === 'loved') - Number(a.verdict === 'loved'));
  return (
    <section aria-labelledby="dishes" className="space-y-2">
      <h2 id="dishes" className="font-heading text-lg font-semibold">
        What they thought of the food
      </h2>
      <p className="text-muted-foreground text-sm">
        {dishes.length} {dishes.length === 1 ? 'verdict' : 'verdicts'} from their episodes read from
        the audio.
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <DishSide title="Loved" dishes={loved} good />
        <DishSide title="Hated" dishes={hated} good={false} />
      </div>
    </section>
  );
}

function DishSide({ title, dishes, good }: { title: string; dishes: GuestDish[]; good: boolean }) {
  const Icon = good ? ThumbsUp : ThumbsDown;
  return (
    <div className="bg-card min-w-0 rounded-xl border p-3">
      <h3 className="mb-1 flex items-center gap-1.5 text-sm font-semibold">
        <Icon aria-hidden className={cn('size-4', good ? 'text-emerald-500' : 'text-rose-500')} />
        {title}
      </h3>
      {dishes.length ? (
        <ul aria-label={title} className="divide-y">
          {dishes.slice(0, DISHES).map((dish, n) => (
            <li key={`${dish.episode.slug}/${dish.item}/${n}`}>
              <Link
                to="/episodes/$slug"
                params={{ slug: dish.episode.slug }}
                className="hover:bg-accent -mx-1 block rounded-md px-1 py-1.5 text-sm"
              >
                <span className="block truncate">
                  <span className="font-medium">{dish.item}</span>
                  {dish.chain && (
                    <span className="text-muted-foreground"> at {dish.chain.name}</span>
                  )}
                </span>
                <span className="text-muted-foreground block truncate text-xs">
                  {dish.verdict}
                  {dish.note && ` · “${dish.note}”`}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground text-sm">None heard</p>
      )}
    </div>
  );
}
