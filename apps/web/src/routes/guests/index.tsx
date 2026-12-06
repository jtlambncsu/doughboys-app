import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { ChevronRight, Search } from 'lucide-react';
import { z } from 'zod';
import type { GuestSummary } from '@doughboys-app/shared';
import { guestsQueryOptions } from '@/api/queries';
import { ChainLogo } from '@/components/ChainLogo';
import { ListSkeleton } from '@/components/ListSkeleton';
import { Input } from '@/components/ui/input';

const searchSchema = z.object({ q: z.string().optional().catch(undefined) });

export const Route = createFileRoute('/guests/')({
  validateSearch: searchSchema,
  loader: ({ context }) => context.queryClient.ensureQueryData(guestsQueryOptions(context.api)),
  pendingComponent: ListSkeleton,
  component: Guests,
});

/** Groups by how often they've been on, like the wiki's Guest List. */
const GROUPS = [
  { title: 'Regulars', note: '10 or more episodes', min: 10 },
  { title: 'Frequent guests', note: '5 to 9', min: 5 },
  { title: 'Repeat guests', note: '2 to 4', min: 2 },
  { title: 'One-time guests', note: '', min: 1 },
];

const groupOf = (guest: GuestSummary) => GROUPS.find((g) => guest.appearances >= g.min)!;

/** Lowercase, no accents or punctuation, so "dangelo" finds "Jen D'Angelo". */
const fold = (text: string) =>
  text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/['’.]/g, '');

const years = (guest: GuestSummary) => {
  const first = guest.first?.slice(0, 4);
  const latest = guest.latest?.slice(0, 4);
  return first && latest && first !== latest ? `${first}–${latest}` : first;
};

function GuestRow({ guest }: { guest: GuestSummary }) {
  const count = guest.appearances;
  return (
    <li>
      <Link
        to="/guests/$id"
        params={{ id: guest.id }}
        className="bg-card hover:bg-accent flex items-center gap-3 rounded-xl border p-2.5 pr-3"
      >
        <ChainLogo name={guest.name} size={40} className="rounded-full" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{guest.name}</span>
          <span className="text-muted-foreground block truncate text-xs">
            {count} {count === 1 ? 'episode' : 'episodes'}
            {years(guest) && ` · ${years(guest)}`}
            {guest.nicknames[0] && ` · “${guest.nicknames[0]}”`}
          </span>
        </span>
        <ChevronRight aria-hidden className="text-muted-foreground size-4 shrink-0" />
      </Link>
    </li>
  );
}

function Guests() {
  const { api } = Route.useRouteContext();
  const { data: guests } = useSuspenseQuery(guestsQueryOptions(api));
  const { q = '' } = Route.useSearch();
  const navigate = useNavigate({ from: '/guests/' });

  // Every word must appear in their name or a nickname.
  const words = fold(q).split(/\s+/).filter(Boolean);
  const matches = guests.filter((guest) => {
    const haystack = fold([guest.name, ...guest.nicknames].join(' '));
    return words.every((word) => haystack.includes(word));
  });

  return (
    <section className="space-y-5">
      <div>
        <h1 className="font-heading text-2xl font-semibold">Guests</h1>
        <p className="text-muted-foreground text-sm">
          {guests.length} people have eaten with Nick and Mitch. Pick one for every episode they’ve
          been on and the scores they gave.
        </p>
      </div>

      <div className="relative">
        <Search
          aria-hidden
          className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
        />
        <Input
          type="search"
          aria-label="Search guests"
          placeholder="Search guests or nicknames"
          className="h-11 pl-9 text-base"
          value={q}
          onChange={(event) =>
            void navigate({ search: { q: event.target.value || undefined }, replace: true })
          }
        />
      </div>

      {matches.length === 0 && (
        <p className="text-muted-foreground py-8 text-center">No guest matches “{q}”.</p>
      )}

      {GROUPS.map((group) => {
        const inGroup = matches.filter((guest) => groupOf(guest) === group);
        if (!inGroup.length) return null;
        const id = `group-${group.min}`;
        return (
          <section key={group.title} aria-labelledby={id} className="space-y-2">
            <h2 id={id} className="font-heading text-lg font-semibold">
              {group.title}{' '}
              {group.note && (
                <span className="text-muted-foreground text-sm font-normal">{group.note}</span>
              )}
            </h2>
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {inGroup.map((guest) => (
                <GuestRow key={guest.id} guest={guest} />
              ))}
            </ul>
          </section>
        );
      })}
    </section>
  );
}
