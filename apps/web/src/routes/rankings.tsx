import { createFileRoute, Link } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import type { ChainPick, FoodType, Rankings, Scorer } from '@doughboys-app/shared';
import { rankingsQueryOptions } from '@/api/queries';
import { ListSkeleton } from '@/components/ListSkeleton';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/rankings')({
  loader: ({ context }) => context.queryClient.ensureQueryData(rankingsQueryOptions(context.api)),
  pendingComponent: ListSkeleton,
  component: RankingsPage,
});

// The same host colors as Nick vs. Mitch.
const NICK = 'bg-sky-500';
const MITCH = 'bg-orange-500';

const forks = (n: number | undefined) => (n === undefined ? '–' : n.toFixed(2));

function PickList({ title, picks }: { title: string; picks: ChainPick[] }) {
  if (!picks.length) return null;
  return (
    <div className="space-y-1">
      <h3 className="text-muted-foreground text-xs font-medium tracking-wide uppercase">{title}</h3>
      <ol className="bg-card divide-y overflow-hidden rounded-xl border" aria-label={title}>
        {picks.map((p, i) => (
          <li key={p.slug}>
            <Link
              to="/chains/$slug"
              params={{ slug: p.slug }}
              className="hover:bg-accent flex items-center gap-3 px-3 py-2"
            >
              <span className="text-muted-foreground w-5 text-right text-xs tabular-nums">
                {i + 1}
              </span>
              <span className="min-w-0 flex-1 truncate font-medium">{p.name}</span>
              <span className="text-right text-sm leading-tight tabular-nums">
                {p.average.toFixed(2)}
                <span className="text-muted-foreground block text-xs">
                  {p.visits === 1 ? '1 visit' : `${p.visits} visits`}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}

function HostColumn({
  name,
  short,
  color,
  table,
}: {
  name: string;
  short: string;
  color: string;
  table: Rankings['hosts']['nick'];
}) {
  return (
    <div className="space-y-3">
      <p className="flex items-center gap-2 font-semibold">
        <span aria-hidden className={cn('size-3 rounded-full', color)} />
        {name}
        <span className="text-muted-foreground text-xs font-normal">
          averages {forks(table.average)} over {table.scored} episodes
        </span>
      </p>
      <PickList title={`${short}’s favourites`} picks={table.top} />
      <PickList title={`${short}’s least favourites`} picks={table.bottom} />
    </div>
  );
}

function FoodTypes({ types }: { types: FoodType[] }) {
  if (!types.length) return null;
  return (
    <section className="space-y-2" aria-labelledby="food-types">
      <h2 id="food-types" className="font-heading text-lg font-semibold">
        By food type
      </h2>
      <p className="text-muted-foreground text-sm">
        The average score of every rated visit, highest first, and each host&rsquo;s average.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-muted-foreground text-xs">
            <tr>
              <th className="py-1 text-left font-medium">Type</th>
              <th className="py-1 text-right font-medium">Average</th>
              <th className="py-1 text-right font-medium">Nick</th>
              <th className="py-1 text-right font-medium">Mitch</th>
              <th className="py-1 text-right font-medium">Visits</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {types.map((t) => (
              <tr key={t.id} className={cn(t.unsorted && 'text-muted-foreground')}>
                <td className="py-1.5">
                  <span className="block font-medium">{t.label}</span>
                  {t.best && (
                    <span className="text-muted-foreground block text-xs">
                      Best:{' '}
                      <Link
                        to="/chains/$slug"
                        params={{ slug: t.best.slug }}
                        className="underline-offset-2 hover:underline"
                      >
                        {t.best.name}
                      </Link>{' '}
                      ({t.best.average.toFixed(2)})
                    </span>
                  )}
                </td>
                <td className="py-1.5 text-right font-semibold tabular-nums">{forks(t.average)}</td>
                <td className="py-1.5 text-right tabular-nums">{forks(t.nick)}</td>
                <td className="py-1.5 text-right tabular-nums">{forks(t.mitch)}</td>
                <td className="text-muted-foreground py-1.5 text-right tabular-nums">
                  {t.ratedVisits}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function ScorerList({ title, scorers }: { title: string; scorers: Scorer[] }) {
  if (!scorers.length) return null;
  return (
    <div className="space-y-1">
      <h3 className="text-muted-foreground text-xs font-medium tracking-wide uppercase">{title}</h3>
      <ol className="bg-card divide-y overflow-hidden rounded-xl border" aria-label={title}>
        {scorers.map((s) => {
          const name = <span className="min-w-0 flex-1 truncate font-medium">{s.name}</span>;
          const figures = (
            <span className="text-right text-sm leading-tight tabular-nums">
              {s.gap > 0 ? '+' : ''}
              {s.gap.toFixed(2)}
              <span className="text-muted-foreground block text-xs">
                averages {s.average.toFixed(2)} over {s.scored}
              </span>
            </span>
          );
          const row = 'flex items-center gap-3 px-3 py-2';
          return (
            <li key={s.guestId ?? s.host ?? s.name}>
              {s.guestId ? (
                <Link
                  to="/guests/$id"
                  params={{ id: s.guestId }}
                  className={cn(row, 'hover:bg-accent')}
                >
                  {name}
                  {figures}
                </Link>
              ) : (
                <Link to="/nick-vs-mitch" className={cn(row, 'hover:bg-accent')}>
                  {name}
                  {figures}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function RankingsPage() {
  const { api } = Route.useRouteContext();
  const { data } = useSuspenseQuery(rankingsQueryOptions(api));
  const { harshest, kindest } = data.scorers;

  return (
    <section className="space-y-8">
      <div>
        <h1 className="font-heading text-2xl font-semibold">Rankings</h1>
        <p className="text-muted-foreground text-sm">
          From every score the wiki lists, out of 5. Shared scores, spoons and joke scores above 5
          are left out.
        </p>
      </div>

      <section className="space-y-3" aria-labelledby="by-host">
        <h2 id="by-host" className="font-heading text-lg font-semibold">
          By host
        </h2>
        <p className="text-muted-foreground text-sm">
          Each host&rsquo;s average for a chain across their visits. A chain seen once ranks a
          little closer to the host&rsquo;s overall average, so one great trip doesn&rsquo;t top a
          long run of good ones.
        </p>
        <div className="grid gap-6 sm:grid-cols-2">
          <HostColumn name="Nick Wiger" short="Nick" color={NICK} table={data.hosts.nick} />
          <HostColumn name="Mike Mitchell" short="Mitch" color={MITCH} table={data.hosts.mitch} />
        </div>
      </section>

      <FoodTypes types={data.foodTypes} />

      {(harshest.length > 0 || kindest.length > 0) && (
        <section className="space-y-3" aria-labelledby="scorers">
          <h2 id="scorers" className="font-heading text-lg font-semibold">
            Harshest and kindest scorers
          </h2>
          <p className="text-muted-foreground text-sm">
            How far someone&rsquo;s score usually sits from the rest of the table&rsquo;s, for
            everyone with at least 5 scored episodes.
          </p>
          <div className="grid gap-6 sm:grid-cols-2">
            <ScorerList title="Harshest" scorers={harshest} />
            <ScorerList title="Kindest" scorers={kindest} />
          </div>
        </section>
      )}
    </section>
  );
}
