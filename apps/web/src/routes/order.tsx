import { useState } from 'react';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { Search, ThumbsDown, ThumbsUp } from 'lucide-react';
import { z } from 'zod';
import type { ItemSummary, OrderGuideChain } from '@doughboys-app/shared';
import { chainsQueryOptions, orderGuideQueryOptions } from '@/api/queries';
import { ChainLogo } from '@/components/ChainLogo';
import { ListSkeleton } from '@/components/ListSkeleton';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

const searchSchema = z.object({ q: z.string().optional().catch(undefined) });

export const Route = createFileRoute('/order')({
  validateSearch: searchSchema,
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(orderGuideQueryOptions(context.api)),
      context.queryClient.ensureQueryData(chainsQueryOptions(context.api)),
    ]),
  pendingComponent: ListSkeleton,
  component: OrderGuide,
});

/** Chains shown before "Show all", when not searching. */
const FIRST = 20;

/** Lowercase, no accents or punctuation, so "mcdonalds" finds "McDonald's". */
const fold = (text: string) =>
  text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/['’.]/g, '');

function counts(s: ItemSummary) {
  return [
    s.loved && `${s.loved} loved`,
    s.liked && `${s.liked} liked`,
    s.mixed && `${s.mixed} mixed`,
    s.disliked && `${s.disliked} disliked`,
  ]
    .filter(Boolean)
    .join(' · ');
}

function Dish({ item, good }: { item: ItemSummary; good: boolean }) {
  const Icon = good ? ThumbsUp : ThumbsDown;
  return (
    <li className="flex gap-2 py-1">
      <Icon
        aria-label={good ? 'Order' : 'Skip'}
        className={`mt-0.5 size-4 shrink-0 ${good ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}
      />
      <span className="min-w-0">
        <span className="font-medium">{item.item}</span>
        <span className="text-muted-foreground block text-xs">
          {counts(item)}
          {item.notes[0] && ` · “${item.notes[0]}”`}
        </span>
      </span>
    </li>
  );
}

function ChainCard({ entry, domain }: { entry: OrderGuideChain; domain?: string | null }) {
  return (
    <li className="bg-card rounded-xl border p-3">
      <Link
        to="/chains/$slug"
        params={{ slug: entry.chain.slug }}
        className="flex items-center gap-3 hover:underline"
      >
        <ChainLogo name={entry.chain.name} domain={domain ?? undefined} size={36} />
        <span className="min-w-0">
          <span className="block truncate font-semibold">{entry.chain.name}</span>
          <span className="text-muted-foreground block text-xs">
            {entry.dishes} {entry.dishes === 1 ? 'dish' : 'dishes'} from {entry.episodes}{' '}
            {entry.episodes === 1 ? 'episode' : 'episodes'}
          </span>
        </span>
      </Link>
      {entry.order.length || entry.skip.length ? (
        <ul className="mt-2 text-sm" aria-label={`${entry.chain.name} dishes`}>
          {entry.order.map((item) => (
            <Dish key={item.item} item={item} good />
          ))}
          {entry.skip.map((item) => (
            <Dish key={item.item} item={item} good={false} />
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground mt-2 text-sm">Nothing stood out either way.</p>
      )}
    </li>
  );
}

function OrderGuide() {
  const { api } = Route.useRouteContext();
  const { data: guide } = useSuspenseQuery(orderGuideQueryOptions(api));
  const { data: chains } = useSuspenseQuery(chainsQueryOptions(api));
  const domains = new Map(chains.map((c) => [c.slug, c.domain]));
  const { q = '' } = Route.useSearch();
  const navigate = useNavigate({ from: '/order' });
  const [showAll, setShowAll] = useState(false);

  // Every word must appear in the chain's name or one of its listed dishes.
  const words = fold(q).split(/\s+/).filter(Boolean);
  const matches = guide.filter((entry) => {
    const haystack = fold(
      [entry.chain.name, ...entry.order.map((i) => i.item), ...entry.skip.map((i) => i.item)].join(
        ' ',
      ),
    );
    return words.every((word) => haystack.includes(word));
  });
  const shown = words.length || showAll ? matches : matches.slice(0, FIRST);

  return (
    <section className="space-y-4">
      <div>
        <h1 className="font-heading text-2xl font-semibold">What should I order?</h1>
        <p className="text-muted-foreground text-sm">
          The best dishes at each chain, and the ones to skip, from what the boys said on the{' '}
          episodes read from the audio so far. Search a chain or a dish.
        </p>
      </div>
      <div className="relative">
        <Search
          aria-hidden
          className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
        />
        <Input
          type="search"
          aria-label="Search chains or dishes"
          placeholder="Taco Bell, fries, milkshake…"
          className="h-11 pl-9 text-base"
          value={q}
          onChange={(event) =>
            void navigate({ search: { q: event.target.value || undefined }, replace: true })
          }
        />
      </div>
      {matches.length === 0 ? (
        <p className="text-muted-foreground py-8 text-center">Nothing matches “{q}” yet.</p>
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2" aria-label="Chains">
          {shown.map((entry) => (
            <ChainCard
              key={entry.chain.slug}
              entry={entry}
              domain={domains.get(entry.chain.slug)}
            />
          ))}
        </ul>
      )}
      {shown.length < matches.length && (
        <Button variant="outline" className="w-full" onClick={() => setShowAll(true)}>
          Show all {matches.length} chains
        </Button>
      )}
    </section>
  );
}
