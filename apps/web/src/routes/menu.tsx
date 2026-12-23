import { useState } from 'react';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import type { MenuItem, MenuKind, OrderedItem } from '@doughboys-app/shared';
import { menuQueryOptions } from '@/api/queries';
import { ListSkeleton } from '@/components/ListSkeleton';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/menu')({
  loader: ({ context }) => context.queryClient.ensureQueryData(menuQueryOptions(context.api)),
  pendingComponent: ListSkeleton,
  component: MenuPage,
});

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "2 loved · 1 liked" for whichever verdicts it got. */
function verdicts(i: MenuItem) {
  return [
    i.loved && `${i.loved} loved`,
    i.liked && `${i.liked} liked`,
    i.mixed && `${i.mixed} mixed`,
    i.disliked && `${i.disliked} disliked`,
  ]
    .filter(Boolean)
    .join(' · ');
}

function ItemList({ title, items }: { title: string; items: MenuItem[] }) {
  if (!items.length) return null;
  return (
    <section className="space-y-2">
      <h2 className="font-heading text-lg font-semibold">{title}</h2>
      <ol className="bg-card divide-y overflow-hidden rounded-xl border" aria-label={title}>
        {items.map((i, n) => (
          <li key={`${i.chain.slug}/${i.item}`}>
            <Link
              to="/chains/$slug"
              params={{ slug: i.chain.slug }}
              className="hover:bg-accent flex items-center gap-3 px-3 py-2"
            >
              <span className="text-muted-foreground w-5 text-right text-xs tabular-nums">
                {n + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{i.item}</span>
                <span className="text-muted-foreground block truncate text-xs">
                  {i.chain.name}
                  {i.notes[0] && ` · “${i.notes[0]}”`}
                </span>
              </span>
              <span className="text-muted-foreground shrink-0 text-right text-xs">
                {verdicts(i)}
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}

function MostOrdered({ items }: { items: OrderedItem[] }) {
  if (!items.length) return null;
  return (
    <section className="space-y-2">
      <h2 className="font-heading text-lg font-semibold">Ordered most</h2>
      <p className="text-muted-foreground text-sm">
        From the orders the wiki lists for every episode.
      </p>
      <ol className="bg-card divide-y overflow-hidden rounded-xl border" aria-label="Ordered most">
        {items.map((i, n) => (
          <li key={`${i.chain.slug}/${i.item}`}>
            <Link
              to="/chains/$slug"
              params={{ slug: i.chain.slug }}
              className="hover:bg-accent flex items-center gap-3 px-3 py-2"
            >
              <span className="text-muted-foreground w-5 text-right text-xs tabular-nums">
                {n + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{i.item}</span>
                <span className="text-muted-foreground block truncate text-xs">{i.chain.name}</span>
              </span>
              <span className="text-muted-foreground shrink-0 text-right text-xs">
                {plural(i.orders, 'order')} · {plural(i.episodes, 'episode')}
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** One side of a kind of dish: ranked across every chain. */
function KindList({ title, items }: { title: string; items: MenuItem[] }) {
  return (
    <div className="bg-card min-w-0 rounded-xl border p-3">
      <h3 className="mb-1 text-sm font-semibold">{title}</h3>
      {items.length ? (
        <ol aria-label={title} className="divide-y">
          {items.map((item, n) => (
            <li key={`${item.chain.slug}/${item.item}`}>
              <Link
                to="/chains/$slug"
                params={{ slug: item.chain.slug }}
                className="hover:bg-accent -mx-1 flex gap-2 rounded-md px-1 py-1.5 text-sm"
              >
                <span className="text-muted-foreground w-4 text-right tabular-nums">{n + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate">
                    <span className="font-medium">{item.item}</span>{' '}
                    <span className="text-muted-foreground">at {item.chain.name}</span>
                  </span>
                  <span className="text-muted-foreground block truncate text-xs">
                    {verdicts(item)}
                    {item.notes[0] && ` · “${item.notes[0]}”`}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-muted-foreground text-sm">None yet</p>
      )}
    </div>
  );
}

function ByKind({ kinds }: { kinds: MenuKind[] }) {
  const [open, setOpen] = useState(kinds[0]?.kind);
  const shown = kinds.find((k) => k.kind === open);
  if (!kinds.length) return null;
  return (
    <section className="space-y-2" aria-labelledby="by-kind">
      <h2 id="by-kind" className="font-heading text-lg font-semibold">
        Best of each kind, across every chain
      </h2>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Kind of dish">
        {kinds.map((k) => (
          <button
            key={k.kind}
            type="button"
            aria-pressed={k.kind === open}
            onClick={() => setOpen(k.kind)}
            className={cn(
              'rounded-full border px-3 py-1 text-sm',
              k.kind === open ? 'bg-primary text-primary-foreground' : 'hover:bg-accent',
            )}
          >
            {k.label}
          </button>
        ))}
      </div>
      {shown && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <KindList title={`Best ${shown.label.toLowerCase()}`} items={shown.top} />
          <KindList title={`Worst ${shown.label.toLowerCase()}`} items={shown.bottom} />
        </div>
      )}
    </section>
  );
}

function MenuPage() {
  const { api } = Route.useRouteContext();
  const { data } = useSuspenseQuery(menuQueryOptions(api));

  return (
    <section className="space-y-8">
      <div>
        <h1 className="font-heading text-2xl font-semibold">Menu hall of fame</h1>
        <p className="text-muted-foreground text-sm">
          What they thought of each dish, from the {plural(data.readEpisodes, 'episode')} whose
          audio has been read so far. A dish needs at least two verdicts to make a list; loved
          counts double and disliked costs double.
        </p>
      </div>
      <ItemList title="Most loved" items={data.loved} />
      <ItemList title="Most hated" items={data.hated} />
      <ByKind kinds={data.kinds} />
      <MostOrdered items={data.mostOrdered} />
    </section>
  );
}
