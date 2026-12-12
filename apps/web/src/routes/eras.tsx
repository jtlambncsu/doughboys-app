import { createFileRoute, Link } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import type { EraYear, Eras } from '@doughboys-app/shared';
import { erasQueryOptions } from '@/api/queries';
import { ListSkeleton } from '@/components/ListSkeleton';
import { splitTitle } from '@/lib/episodes';

export const Route = createFileRoute('/eras')({
  loader: ({ context }) => context.queryClient.ensureQueryData(erasQueryOptions(context.api)),
  pendingComponent: ListSkeleton,
  component: ErasPage,
});

const fixed = (n: number | undefined) => (n === undefined ? '–' : n.toFixed(2));
const percent = (n: number | undefined) => (n === undefined ? '–' : `${Math.round(n * 100)}%`);

function ScoresTable({ years }: { years: EraYear[] }) {
  return (
    <section className="space-y-2" aria-labelledby="scores">
      <h2 id="scores" className="font-heading text-lg font-semibold">
        Scores and guests
      </h2>
      <p className="text-muted-foreground text-sm">
        From every episode the wiki lists. Plates are the share of rated episodes where everyone
        gave 4 forks or more.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm" aria-label="Year by year">
          <thead className="text-muted-foreground text-xs">
            <tr>
              <th className="py-1 text-left font-medium">Year</th>
              <th className="py-1 text-right font-medium">Episodes</th>
              <th className="py-1 text-right font-medium">Average</th>
              <th className="py-1 text-right font-medium">Nick</th>
              <th className="py-1 text-right font-medium">Mitch</th>
              <th className="py-1 text-right font-medium">Plates</th>
              <th className="py-1 text-right font-medium">Guests</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {years.map((y) => (
              <tr key={y.year}>
                <td className="py-1.5">{y.year}</td>
                <td className="py-1.5 text-right tabular-nums">{y.episodes}</td>
                <td className="py-1.5 text-right font-semibold tabular-nums">{fixed(y.average)}</td>
                <td className="py-1.5 text-right tabular-nums">{fixed(y.nick)}</td>
                <td className="py-1.5 text-right tabular-nums">{fixed(y.mitch)}</td>
                <td className="py-1.5 text-right tabular-nums">{percent(y.plateShare)}</td>
                <td className="py-1.5 text-right tabular-nums">{y.guestsPerEpisode.toFixed(1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function BestAndWorst({ years }: { years: EraYear[] }) {
  const shown = years.filter((y) => y.best);
  if (!shown.length) return null;
  const episode = (e: NonNullable<EraYear['best']>) => (
    <Link
      to="/episodes/$slug"
      params={{ slug: e.slug }}
      className="underline-offset-2 hover:underline"
    >
      {splitTitle(e.title).name}
    </Link>
  );
  return (
    <section className="space-y-2" aria-labelledby="best-worst">
      <h2 id="best-worst" className="font-heading text-lg font-semibold">
        Each year&rsquo;s best and worst
      </h2>
      <ul className="bg-card divide-y overflow-hidden rounded-xl border text-sm">
        {shown.map((y) => (
          <li key={y.year} className="flex gap-3 px-3 py-2">
            <span className="text-muted-foreground w-10 shrink-0 tabular-nums">{y.year}</span>
            <span className="min-w-0 flex-1">
              <span className="block">
                Best: {episode(y.best!)} ({fixed(y.best!.averageForks)})
              </span>
              {y.worst && (
                <span className="text-muted-foreground block">
                  Worst: {episode(y.worst)} ({fixed(y.worst.averageForks)})
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Bits({ data }: { data: Eras }) {
  const years = data.years.filter((y) => y.read > 0);
  return (
    <section className="space-y-2" aria-labelledby="bits">
      <h2 id="bits" className="font-heading text-lg font-semibold">
        The bits
      </h2>
      {data.read === 0 ? (
        <p className="text-muted-foreground text-sm">
          Recurring bits show up here as episodes&rsquo; audio is read.
        </p>
      ) : (
        <>
          <p className="text-muted-foreground text-sm">
            Recurring segments and running jokes heard in the {data.read} episodes whose audio has
            been read so far, so each year counts only those episodes.
          </p>
          {data.bits.length > 0 && (
            <ul
              className="bg-card divide-y overflow-hidden rounded-xl border text-sm"
              aria-label="Bits"
            >
              {data.bits.map((b) => (
                <li key={b.name} className="flex items-center gap-3 px-3 py-2">
                  <span className="min-w-0 flex-1 font-medium">{b.name}</span>
                  <span className="text-muted-foreground text-xs">
                    {b.episodes} episodes ·{' '}
                    {b.firstYear === b.lastYear ? b.firstYear : `${b.firstYear}–${b.lastYear}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <ul className="space-y-1 text-sm" aria-label="Bits by year">
            {years.map((y) => (
              <li key={y.year}>
                <span className="font-medium tabular-nums">{y.year}</span>{' '}
                <span className="text-muted-foreground">
                  ({y.read} read, Snack or Wack in {y.snackOrWack})
                </span>
                {y.bits.length > 0 &&
                  `: ${y.bits.map((b) => `${b.name} ${b.episodes}`).join(', ')}`}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function ErasPage() {
  const { api } = Route.useRouteContext();
  const { data } = useSuspenseQuery(erasQueryOptions(api));
  return (
    <section className="space-y-8">
      <div>
        <h1 className="font-heading text-2xl font-semibold">Era changes</h1>
        <p className="text-muted-foreground text-sm">How the show shifted, year by year.</p>
      </div>
      <ScoresTable years={data.years} />
      <BestAndWorst years={data.years} />
      <Bits data={data} />
    </section>
  );
}
