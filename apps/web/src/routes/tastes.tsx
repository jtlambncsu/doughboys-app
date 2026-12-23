import { createFileRoute, Link } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import type { HostTaste, TasteDish } from '@doughboys-app/shared';
import { tastesQueryOptions } from '@/api/queries';
import { ListSkeleton } from '@/components/ListSkeleton';

export const Route = createFileRoute('/tastes')({
  loader: ({ context }) => context.queryClient.ensureQueryData(tastesQueryOptions(context.api)),
  pendingComponent: ListSkeleton,
  component: Tastes,
});

function Tastes() {
  const { api } = Route.useRouteContext();
  const { data } = useSuspenseQuery(tastesQueryOptions(api));
  return (
    <section className="space-y-5">
      <div>
        <h1 className="font-heading text-2xl font-semibold">Nick and Mitch’s tastes</h1>
        <p className="text-muted-foreground text-sm">
          What each host loves and can’t stand, from their verdicts on every dish in the{' '}
          {data.readEpisodes} episodes read from the audio so far. Compare their scores on{' '}
          <Link to="/nick-vs-mitch" className="underline underline-offset-2">
            Nick vs. Mitch
          </Link>
          .
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {data.hosts.map((host) => (
          <HostCard key={host.host} host={host} />
        ))}
      </div>
    </section>
  );
}

function HostCard({ host }: { host: HostTaste }) {
  const { counts } = host;
  const verdicts = counts.loved + counts.liked + counts.mixed + counts.disliked;
  const pct = (n: number) => (verdicts ? Math.round((n / verdicts) * 100) : 0);
  return (
    <article
      aria-labelledby={`${host.host}-name`}
      className="bg-card min-w-0 space-y-4 rounded-xl border p-4"
    >
      <div>
        <h2 id={`${host.host}-name`} className="font-heading text-xl font-semibold">
          {host.name}
        </h2>
        <p className="text-muted-foreground text-sm">
          {verdicts} verdicts: {pct(counts.loved)}% loved, {pct(counts.liked)}% liked,{' '}
          {pct(counts.mixed)}% mixed, {pct(counts.disliked)}% disliked
        </p>
      </div>
      <ShareList title="By kind of dish" rows={host.kinds} />
      <ShareList title="By food type" rows={host.foodTypes} />
      <DishList title="Loved most" dishes={host.loved} verb="loved" />
      <DishList title="Disliked most" dishes={host.disliked} verb="disliked" />
    </article>
  );
}

/** How often a kind of dish or food type was liked, as a bar. */
function ShareList({
  title,
  rows,
}: {
  title: string;
  rows: {
    label: string;
    share: number;
    loved: number;
    liked: number;
    mixed: number;
    disliked: number;
  }[];
}) {
  if (!rows.length) return null;
  return (
    <div>
      <h3 className="mb-1 text-sm font-semibold">{title}</h3>
      <ul aria-label={title} className="space-y-1.5">
        {rows.map((row) => (
          <li key={row.label} className="text-sm">
            <div className="flex justify-between gap-2">
              <span className="truncate">{row.label}</span>
              <span className="text-muted-foreground shrink-0 tabular-nums">
                {row.share}% liked · {row.loved + row.liked + row.mixed + row.disliked}
              </span>
            </div>
            <div className="bg-muted mt-0.5 h-1.5 overflow-hidden rounded-full">
              <div
                className="h-full rounded-full bg-emerald-500"
                style={{ width: `${row.share}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function DishList({ title, dishes, verb }: { title: string; dishes: TasteDish[]; verb: string }) {
  if (!dishes.length) return null;
  return (
    <div>
      <h3 className="mb-1 text-sm font-semibold">{title}</h3>
      <ul aria-label={title} className="divide-y">
        {dishes.map((dish) => (
          <li key={`${dish.chain.slug}/${dish.item}`}>
            <Link
              to="/chains/$slug"
              params={{ slug: dish.chain.slug }}
              className="hover:bg-accent -mx-1 block rounded-md px-1 py-1.5 text-sm"
            >
              <span className="block truncate">
                <span className="font-medium">{dish.item}</span>{' '}
                <span className="text-muted-foreground">at {dish.chain.name}</span>
              </span>
              <span className="text-muted-foreground block truncate text-xs">
                {dish.times > 1 ? `${verb} ${dish.times} times` : verb}
                {dish.note && ` · “${dish.note}”`}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
