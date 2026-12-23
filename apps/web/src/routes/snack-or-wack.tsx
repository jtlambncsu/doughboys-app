import { useState } from 'react';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { z } from 'zod';
import { snackOrWackQueryOptions } from '@/api/queries';
import { ListSkeleton } from '@/components/ListSkeleton';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';

const searchSchema = z.object({
  q: z.string().optional().catch(undefined),
  verdict: z.enum(['snack', 'wack']).optional().catch(undefined),
});

export const Route = createFileRoute('/snack-or-wack')({
  validateSearch: searchSchema,
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(snackOrWackQueryOptions(context.api)),
  pendingComponent: ListSkeleton,
  component: SnackOrWack,
});

/** Calls shown before "Show more". */
const PAGE = 50;
/** Calls someone needs for the tally. */
const MIN_CALLS = 3;

const fold = (text: string) =>
  text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/['’.]/g, '');

const SNACK = 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300';
const WACK = 'bg-rose-500/15 text-rose-700 dark:text-rose-300';

function SnackOrWack() {
  const { api } = Route.useRouteContext();
  const { data } = useSuspenseQuery(snackOrWackQueryOptions(api));
  const { q = '', verdict } = Route.useSearch();
  const navigate = useNavigate({ from: '/snack-or-wack' });
  const [limit, setLimit] = useState(PAGE);

  const words = fold(q).split(/\s+/).filter(Boolean);
  const matches = data.calls.filter((call) => {
    if (verdict && call.verdict !== verdict) return false;
    const haystack = fold([call.item, call.person, call.chain?.name ?? ''].join(' '));
    return words.every((word) => haystack.includes(word));
  });
  const people = data.people.filter((p) => p.snack + p.wack >= MIN_CALLS);

  return (
    <section className="space-y-5">
      <div>
        <h1 className="font-heading text-2xl font-semibold">Snack or Wack</h1>
        <p className="text-muted-foreground text-sm">
          Every Snack or Wack call heard in the episodes read from the audio so far.
        </p>
      </div>

      {people.length > 0 && (
        <section aria-labelledby="tally" className="space-y-2">
          <h2 id="tally" className="font-heading text-lg font-semibold">
            Who says Snack
          </h2>
          <ul className="bg-card divide-y rounded-xl border" aria-label="Tally">
            {people.map((p) => {
              const share = Math.round((p.snack / (p.snack + p.wack)) * 100);
              return (
                <li key={p.name} className="space-y-1 px-3 py-2 text-sm">
                  <div className="flex justify-between gap-2">
                    <span className="truncate font-medium">{p.name}</span>
                    <span className="text-muted-foreground shrink-0 tabular-nums">
                      {share}% Snack · {p.snack + p.wack} calls
                    </span>
                  </div>
                  <div className="flex h-2 overflow-hidden rounded-full" aria-hidden>
                    <span className="bg-emerald-500" style={{ flexGrow: p.snack }} />
                    <span className="bg-rose-500" style={{ flexGrow: p.wack }} />
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section aria-labelledby="calls" className="space-y-3">
        <h2 id="calls" className="font-heading text-lg font-semibold">
          Every call
        </h2>
        <div className="relative">
          <Search
            aria-hidden
            className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
          />
          <Input
            type="search"
            aria-label="Search calls"
            placeholder="A dish, a chain or a person"
            className="h-11 pl-9 text-base"
            value={q}
            onChange={(event) =>
              void navigate({
                search: (prev) => ({ ...prev, q: event.target.value || undefined }),
                replace: true,
              })
            }
          />
        </div>
        <div className="flex gap-1.5" role="group" aria-label="Verdict">
          {([undefined, 'snack', 'wack'] as const).map((v) => (
            <button
              key={v ?? 'all'}
              type="button"
              aria-pressed={verdict === v}
              onClick={() =>
                void navigate({ search: (prev) => ({ ...prev, verdict: v }), replace: true })
              }
              className={cn(
                'rounded-full border px-3 py-1 text-sm',
                verdict === v ? 'bg-primary text-primary-foreground' : 'hover:bg-accent',
              )}
            >
              {v === 'snack' ? 'Snack' : v === 'wack' ? 'Wack' : 'All'}
            </button>
          ))}
        </div>
        {matches.length === 0 ? (
          <p className="text-muted-foreground py-8 text-center">No calls match.</p>
        ) : (
          <ul className="bg-card divide-y overflow-hidden rounded-xl border" aria-label="Calls">
            {matches.slice(0, limit).map((call, i) => (
              <li key={`${call.episode.slug}/${call.person}/${call.item}/${i}`}>
                <Link
                  to="/episodes/$slug"
                  params={{ slug: call.episode.slug }}
                  className="hover:bg-accent flex items-center gap-3 px-3 py-2.5"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{call.item}</span>
                    <span className="text-muted-foreground block truncate text-xs">
                      {[call.person, call.chain?.name, formatDate(call.episode.releaseDate)]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>
                  <span
                    className={cn(
                      'shrink-0 rounded-full px-2.5 py-0.5 text-sm font-semibold',
                      call.verdict === 'snack' ? SNACK : WACK,
                    )}
                  >
                    {call.verdict === 'snack' ? 'Snack' : 'Wack'}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {limit < matches.length && (
          <Button variant="outline" className="w-full" onClick={() => setLimit(limit + PAGE)}>
            Show more ({matches.length - limit} left)
          </Button>
        )}
      </section>
    </section>
  );
}
