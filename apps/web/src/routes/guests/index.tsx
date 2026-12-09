import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { ChevronRight, Search } from 'lucide-react';
import { z } from 'zod';
import type { GuestSummary } from '@doughboys-app/shared';
import { guestsQueryOptions } from '@/api/queries';
import { ChainLogo } from '@/components/ChainLogo';
import { ListSkeleton } from '@/components/ListSkeleton';
import { Input } from '@/components/ui/input';
import { signed } from '@/lib/format';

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

/** Guests need this many scored episodes next to the table's to be ranked as critics. */
const MIN_COMPARED = 5;

function CriticList({ title, guests }: { title: string; guests: GuestSummary[] }) {
  return (
    <div className="bg-card rounded-xl border p-3">
      <h3 className="mb-1 text-sm font-semibold">{title}</h3>
      <ol aria-label={title} className="divide-y">
        {guests.map((guest, i) => (
          <li key={guest.id}>
            <Link
              to="/guests/$id"
              params={{ id: guest.id }}
              className="hover:bg-accent -mx-1 flex items-center gap-2 rounded-md px-1 py-1.5 text-sm"
            >
              <span className="text-muted-foreground w-4 text-right tabular-nums">{i + 1}</span>
              <span className="min-w-0 flex-1 truncate">{guest.name}</span>
              <span className="font-semibold tabular-nums">{signed(guest.vsTable!.gap)}</span>
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** The guests who score furthest below and above everyone else at the table. */
function Critics({ guests }: { guests: GuestSummary[] }) {
  const ranked = guests
    .filter((g) => (g.vsTable?.episodes ?? 0) >= MIN_COMPARED)
    .sort((a, b) => a.vsTable!.gap - b.vsTable!.gap);
  if (ranked.length < 2) return null;
  const size = Math.min(5, Math.floor(ranked.length / 2));
  return (
    <section aria-labelledby="critics" className="space-y-2">
      <h2 id="critics" className="font-heading text-lg font-semibold">
        Toughest and easiest graders
      </h2>
      <p className="text-muted-foreground text-sm">
        How far each guest&rsquo;s scores land from everyone else&rsquo;s on the same episodes, on
        average. Guests with {MIN_COMPARED}+ scored episodes.
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <CriticList title="Toughest graders" guests={ranked.slice(0, size)} />
        <CriticList title="Easiest graders" guests={ranked.slice(-size).reverse()} />
      </div>
    </section>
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

      {!words.length && <Critics guests={guests} />}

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
