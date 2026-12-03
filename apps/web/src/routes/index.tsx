import { createFileRoute, Link } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { Repeat, Users } from 'lucide-react';
import { z } from 'zod';
import type { Chain, Plate } from '@doughboys-app/shared';
import { chainsQueryOptions } from '@/api/queries';
import { ChainLogo } from '@/components/ChainLogo';
import { ForkScore } from '@/components/ForkScore';
import { ForkTines } from '@/components/ForkTines';
import { ListSkeleton } from '@/components/ListSkeleton';
import { PlateBadge, PlateIcon, PlateTally } from '@/components/PlateBadge';
import { LatestEpisode } from '@/features/leaderboard/LatestEpisode';
import { Input } from '@/components/ui/input';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { plateClubs, rankChains, visitsLabel } from '@/lib/leaderboard';
import { matches } from '@/lib/search';
import { cn } from '@/lib/utils';

const showSchema = z.enum(['restaurants', 'all']);
const sortSchema = z.enum(['score', 'visits', 'plates']);

export const Route = createFileRoute('/')({
  // Filters live in the URL, so a view can be shared or bookmarked.
  validateSearch: z.object({
    q: z.string().optional(),
    show: showSchema.optional(),
    // .catch: old links with ?sort=rating still open the default view.
    sort: sortSchema.optional().catch(undefined),
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(chainsQueryOptions(context.api)),
  pendingComponent: ListSkeleton,
  component: Leaderboard,
});

type RankedChain = Chain & { rank: number };

const MEDALS = ['🥇', '🥈', '🥉'];
/** A soft gold, silver and bronze wash behind the top three. */
const PODIUM_TINTS = [
  'from-amber-100/80 dark:from-amber-400/15',
  'from-slate-200/70 dark:from-slate-300/10',
  'from-orange-200/60 dark:from-orange-400/12',
];

function Leaderboard() {
  const { api } = Route.useRouteContext();
  const { q = '', show = 'restaurants', sort = 'score' } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data: chains } = useSuspenseQuery(chainsQueryOptions(api));

  const ranked = rankChains(chains, show, sort === 'visits' ? 'visits' : 'score');
  const searching = q.trim() !== '';
  const shown = ranked.filter((chain) => matches(q, chain.name));
  // The podium is for browsing; while searching, show plain results.
  const podium = searching ? [] : shown.slice(0, 3);
  const rest = searching ? shown : shown.slice(3);

  const setSearch = (next: { q?: string; show?: string; sort?: string }) =>
    void navigate({
      search: (prev) => ({
        ...prev,
        ...('q' in next && { q: next.q || undefined }),
        ...(next.show && {
          show: next.show === 'restaurants' ? undefined : showSchema.parse(next.show),
        }),
        ...(next.sort && {
          sort: next.sort === 'score' ? undefined : sortSchema.parse(next.sort),
        }),
      }),
      replace: true,
    });

  return (
    <section className="space-y-4">
      <div>
        <h1 className="font-heading text-2xl font-semibold">Leaderboard</h1>
        <p className="text-muted-foreground text-sm">
          {sort === 'visits'
            ? 'The places the Doughboys keep going back to.'
            : sort === 'plates'
              ? 'Platinum: everyone gave 5 forks. Golden: everyone gave 4 or more. A chain is in a club if its most recent visit earned it.'
              : 'Ranked by average fork rating, weighted by visits: a track record beats one great trip.'}
        </p>
      </div>

      {!searching && <LatestEpisode />}

      <div className="flex flex-wrap items-center gap-2">
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          spacing={0}
          value={show}
          onValueChange={(value) => value && setSearch({ show: value })}
          aria-label="Which places"
        >
          <ToggleGroupItem value="restaurants">Restaurants</ToggleGroupItem>
          <ToggleGroupItem value="all">Everything</ToggleGroupItem>
        </ToggleGroup>
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          spacing={0}
          value={sort}
          onValueChange={(value) => value && setSearch({ sort: value })}
          aria-label="Sort by"
        >
          <ToggleGroupItem value="score">Top chains</ToggleGroupItem>
          <ToggleGroupItem value="visits">Most visited</ToggleGroupItem>
          <ToggleGroupItem value="plates">Plate Club</ToggleGroupItem>
        </ToggleGroup>
      </div>

      <Input
        type="search"
        aria-label="Search chains"
        placeholder="Search chains"
        value={q}
        onChange={(e) => setSearch({ q: e.target.value })}
      />

      {sort === 'plates' ? (
        <PlateClubs chains={chains.filter((chain) => matches(q, chain.name))} show={show} q={q} />
      ) : (
        <>
          {shown.length === 0 && (
            <p className="text-muted-foreground py-8 text-center">No chains match “{q}”.</p>
          )}

          {podium.length > 0 && (
            <ol aria-label="Top three" className="grid grid-cols-3 gap-2">
              {podium.map((chain) => (
                <li key={chain.slug}>
                  <PodiumCard chain={chain} sort={sort} />
                </li>
              ))}
            </ol>
          )}

          {rest.length > 0 && (
            <ol className="divide-y rounded-xl border" aria-label="Chains">
              {rest.map((chain) => (
                <li key={chain.slug}>
                  <ChainRow chain={chain} sort={sort} />
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </section>
  );
}

/** "Fans 4.2", once enough fans have rated. */
function FansScore({ chain }: { chain: Chain }) {
  const average = chain.audience?.average;
  if (average == null) return null;
  return (
    <span className="text-muted-foreground inline-flex items-center gap-1 text-xs whitespace-nowrap">
      <Users className="size-3" aria-hidden />
      Fans <span className="text-foreground font-medium tabular-nums">{average}</span>
    </span>
  );
}

function VisitsBadge({ visits, emphasized }: { visits: number; emphasized?: boolean }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 text-xs whitespace-nowrap',
        emphasized ? 'text-foreground font-medium' : 'text-muted-foreground',
      )}
    >
      <Repeat className="size-3" aria-hidden />
      {visitsLabel(visits)}
    </span>
  );
}

function PodiumCard({ chain, sort }: { chain: RankedChain; sort: string }) {
  return (
    <Link
      to="/chains/$slug"
      params={{ slug: chain.slug }}
      className={cn(
        'bg-card relative flex h-full flex-col items-center gap-1.5 rounded-xl border bg-gradient-to-b to-transparent px-2 pt-4 pb-3 text-center transition hover:shadow-md motion-safe:hover:-translate-y-0.5',
        PODIUM_TINTS[chain.rank - 1],
      )}
    >
      <span className="absolute top-1.5 left-2 text-lg" aria-label={`Rank ${chain.rank}`}>
        {MEDALS[chain.rank - 1]}
      </span>
      <ChainLogo name={chain.name} domain={chain.domain} size={48} />
      <span className="line-clamp-2 text-sm leading-tight font-medium">{chain.name}</span>
      {chain.club && <PlateBadge plate={chain.club} compact />}
      <span className="mt-auto flex w-full flex-col items-center gap-1">
        <ForkScore value={chain.averageForks} />
        <ForkTines value={chain.averageForks} size={16} decorative className="justify-center" />
        <VisitsBadge visits={chain.visits} emphasized={sort === 'visits'} />
        <FansScore chain={chain} />
      </span>
    </Link>
  );
}

function ChainRow({ chain, sort }: { chain: RankedChain; sort: string }) {
  return (
    <Link
      to="/chains/$slug"
      params={{ slug: chain.slug }}
      className="hover:bg-accent flex items-center gap-3 px-3 py-2.5"
    >
      <span className="text-muted-foreground w-7 text-right text-sm tabular-nums">
        {chain.rank}
      </span>
      <ChainLogo name={chain.name} domain={chain.domain} size={36} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate font-medium">{chain.name}</span>
          {chain.club && <PlateBadge plate={chain.club} compact />}
        </span>
        <span className="flex flex-wrap gap-x-3">
          <VisitsBadge visits={chain.visits} emphasized={sort === 'visits'} />
          <FansScore chain={chain} />
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-0.5">
        <ForkScore value={chain.averageForks} />
        <ForkTines value={chain.averageForks} size={14} decorative />
      </span>
    </Link>
  );
}

const CLUBS: { plate: Plate; title: string; empty: string }[] = [
  {
    plate: 'platinum',
    title: 'Platinum Plate Club',
    empty: 'No chain’s latest visit got 5 forks from everyone.',
  },
  {
    plate: 'golden',
    title: 'Golden Plate Club',
    empty: 'No chain’s latest visit got 4 forks or more from everyone.',
  },
];

/** Both clubs' current members, with every plate each has earned (ADR 0020). */
function PlateClubs({
  chains,
  show,
  q,
}: {
  chains: Chain[];
  show: 'restaurants' | 'all';
  q: string;
}) {
  const clubs = plateClubs(chains, show);
  return (
    <div className="space-y-6">
      {CLUBS.map(({ plate, title, empty }) => (
        <section key={plate} aria-labelledby={`club-${plate}`} className="space-y-2">
          <h2
            id={`club-${plate}`}
            className="font-heading flex items-center gap-2 text-lg font-semibold"
          >
            <PlateIcon plate={plate} className="size-5" />
            {title}
            <span className="text-muted-foreground text-sm font-normal">{clubs[plate].length}</span>
          </h2>
          {clubs[plate].length ? (
            <ol aria-label={title} className="divide-y rounded-xl border">
              {clubs[plate].map((chain) => (
                <li key={chain.slug}>
                  <Link
                    to="/chains/$slug"
                    params={{ slug: chain.slug }}
                    className="hover:bg-accent flex items-center gap-3 px-3 py-2.5"
                  >
                    <ChainLogo name={chain.name} domain={chain.domain} size={36} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{chain.name}</span>
                      <PlateTally plates={chain.plates} className="text-muted-foreground" />
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-0.5">
                      <ForkScore value={chain.averageForks} />
                      <VisitsBadge visits={chain.visits} />
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-muted-foreground text-sm">{q ? `No chains match “${q}”.` : empty}</p>
          )}
        </section>
      ))}
    </div>
  );
}
