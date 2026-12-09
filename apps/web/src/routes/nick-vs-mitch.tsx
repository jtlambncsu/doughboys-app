import { createFileRoute, Link } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import type { HostComparison, HostMatchup } from '@doughboys-app/shared';
import { hostsQueryOptions } from '@/api/queries';
import { ForkScore } from '@/components/ForkScore';
import { ListSkeleton } from '@/components/ListSkeleton';
import { splitTitle } from '@/lib/episodes';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/nick-vs-mitch')({
  loader: ({ context }) => context.queryClient.ensureQueryData(hostsQueryOptions(context.api)),
  pendingComponent: ListSkeleton,
  component: NickVsMitch,
});

// Each host keeps one color across the page.
const NICK = 'bg-sky-500';
const MITCH = 'bg-orange-500';

function HostCard({
  name,
  stats,
  color,
  leads,
}: {
  name: string;
  stats: HostComparison['nick'];
  color: string;
  leads: boolean;
}) {
  return (
    <div className={cn('bg-card rounded-xl border p-4', leads && 'ring-primary/40 ring-2')}>
      <p className="flex items-center gap-2 font-semibold">
        <span aria-hidden className={cn('size-3 rounded-full', color)} />
        {name}
      </p>
      <ForkScore value={stats.average} className="mt-2 text-lg" />
      <p className="text-muted-foreground mt-1 text-xs">
        average over {stats.scored} episodes · {stats.fives} perfect 5s
      </p>
    </div>
  );
}

function Split({ data }: { data: HostComparison }) {
  const parts = [
    { label: 'Nick higher', value: data.nickHigher, className: NICK },
    { label: 'Same score', value: data.same, className: 'bg-muted-foreground/40' },
    { label: 'Mitch higher', value: data.mitchHigher, className: MITCH },
  ];
  return (
    <section className="space-y-2" aria-labelledby="split">
      <h2 id="split" className="font-heading text-lg font-semibold">
        Head to head
      </h2>
      <p className="text-muted-foreground text-sm">
        Of the {data.together} episodes they both scored:
      </p>
      <div className="flex h-3 overflow-hidden rounded-full" aria-hidden>
        {parts.map((p) => (
          <span key={p.label} className={p.className} style={{ flexGrow: p.value }} />
        ))}
      </div>
      <dl className="grid grid-cols-3 gap-2 text-center text-sm">
        {parts.map((p) => (
          <div key={p.label}>
            <dt className="text-muted-foreground text-xs">{p.label}</dt>
            <dd className="text-lg font-semibold">{p.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function ByYear({ years }: { years: HostComparison['byYear'] }) {
  return (
    <section className="space-y-2" aria-labelledby="by-year">
      <h2 id="by-year" className="font-heading text-lg font-semibold">
        Year by year
      </h2>
      <table className="w-full text-sm">
        <thead className="text-muted-foreground text-xs">
          <tr>
            <th className="py-1 text-left font-medium">Year</th>
            <th className="py-1 text-right font-medium">Nick</th>
            <th className="py-1 text-right font-medium">Mitch</th>
            <th className="py-1 text-right font-medium">Episodes</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {years.map((y) => (
            <tr key={y.year}>
              <td className="py-1.5">{y.year}</td>
              <td
                className={cn(
                  'py-1.5 text-right tabular-nums',
                  y.nick > y.mitch && 'font-semibold',
                )}
              >
                {y.nick.toFixed(2)}
              </td>
              <td
                className={cn(
                  'py-1.5 text-right tabular-nums',
                  y.mitch > y.nick && 'font-semibold',
                )}
              >
                {y.mitch.toFixed(2)}
              </td>
              <td className="text-muted-foreground py-1.5 text-right tabular-nums">{y.together}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Disagreements({ title, list }: { title: string; list: HostMatchup[] }) {
  if (!list.length) return null;
  return (
    <section className="space-y-2">
      <h2 className="font-heading text-lg font-semibold">{title}</h2>
      <ul className="bg-card divide-y overflow-hidden rounded-xl border" aria-label={title}>
        {list.map((m) => {
          const { name } = splitTitle(m.episode.title);
          const unit = m.unit === 'forks' ? '' : ` ${m.unit}`;
          return (
            <li key={m.episode.slug}>
              <Link
                to="/episodes/$slug"
                params={{ slug: m.episode.slug }}
                className="hover:bg-accent flex items-center gap-3 px-3 py-2.5"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{name}</span>
                  <span className="text-muted-foreground block truncate text-xs">
                    {[formatDate(m.episode.releaseDate), unit && `in ${unit.trim()}`]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
                <span className="flex shrink-0 flex-col items-end text-sm leading-snug tabular-nums">
                  <span>
                    <span
                      aria-hidden
                      className={cn('mr-1 inline-block size-2 rounded-full', NICK)}
                    />
                    Nick {m.nick}
                  </span>
                  <span>
                    <span
                      aria-hidden
                      className={cn('mr-1 inline-block size-2 rounded-full', MITCH)}
                    />
                    Mitch {m.mitch}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function NickVsMitch() {
  const { api } = Route.useRouteContext();
  const { data } = useSuspenseQuery(hostsQueryOptions(api));
  const nickAvg = data.nick.average ?? 0;
  const mitchAvg = data.mitch.average ?? 0;

  return (
    <section className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-semibold">Nick vs. Mitch</h1>
        <p className="text-muted-foreground text-sm">
          How the hosts&rsquo; scores compare, from every score the wiki lists. Shared scores and
          joke scores above 5 are left out.
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <HostCard name="Nick Wiger" stats={data.nick} color={NICK} leads={nickAvg > mitchAvg} />
        <HostCard
          name="Mike Mitchell"
          stats={data.mitch}
          color={MITCH}
          leads={mitchAvg > nickAvg}
        />
      </div>
      <Split data={data} />
      <Disagreements title="Nick liked it more" list={data.nickLikedMore} />
      <Disagreements title="Mitch liked it more" list={data.mitchLikedMore} />
      <ByYear years={data.byYear} />
    </section>
  );
}
