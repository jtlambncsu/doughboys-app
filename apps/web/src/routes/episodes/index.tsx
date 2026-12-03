import { useState } from 'react';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { chainSlug, type EpisodeSummary } from '@doughboys-app/shared';
import { chainsQueryOptions, episodesQueryOptions } from '@/api/queries';
import { ChainLogo } from '@/components/ChainLogo';
import { ForkScore } from '@/components/ForkScore';
import { PlateBadge } from '@/components/PlateBadge';
import { ForkTines } from '@/components/ForkTines';
import { ListSkeleton } from '@/components/ListSkeleton';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { groupByMonth, splitTitle, type MonthGroup } from '@/lib/episodes';
import { episodeLabel, formatDay, formatMonth } from '@/lib/format';
import { matches } from '@/lib/search';

const seriesFilter = z.enum(['all', 'main', 'double', 'other']);
const PAGE = 100;

export const Route = createFileRoute('/episodes/')({
  validateSearch: z.object({
    q: z.string().optional(),
    series: seriesFilter.optional(),
  }),
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(episodesQueryOptions(context.api)),
      // For each episode's chain logo.
      context.queryClient.ensureQueryData(chainsQueryOptions(context.api)),
    ]),
  pendingComponent: ListSkeleton,
  component: Episodes,
});

function Episodes() {
  const { api } = Route.useRouteContext();
  const { q = '', series = 'main' } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data: episodes } = useSuspenseQuery(episodesQueryOptions(api));
  const { data: chains } = useSuspenseQuery(chainsQueryOptions(api));
  const domains = new Map(chains.map((c) => [c.slug, c.domain]));
  const [limit, setLimit] = useState(PAGE);

  const shown = episodes.filter(
    (e) =>
      (series === 'all' || e.series === series) &&
      matches(q, e.title, e.restaurant, e.number, ...e.guests),
  );

  return (
    <section className="space-y-4">
      <h1 className="font-heading text-2xl font-semibold">Episodes</h1>
      <Input
        type="search"
        aria-label="Search episodes"
        placeholder="Search by chain, guest or number"
        value={q}
        onChange={(e) =>
          void navigate({
            search: (prev) => ({ ...prev, q: e.target.value || undefined }),
            replace: true,
          })
        }
      />
      <Tabs
        value={series}
        onValueChange={(value) =>
          void navigate({
            search: (prev) => ({ ...prev, series: seriesFilter.parse(value) }),
            replace: true,
          })
        }
      >
        <TabsList>
          <TabsTrigger value="main">Main show</TabsTrigger>
          <TabsTrigger value="double">Double</TabsTrigger>
          <TabsTrigger value="other">Specials</TabsTrigger>
          <TabsTrigger value="all">All</TabsTrigger>
        </TabsList>
      </Tabs>
      {shown.length === 0 ? (
        <p className="text-muted-foreground py-8 text-center">No episodes match.</p>
      ) : (
        <>
          <section aria-label="Episode list" className="space-y-5">
            {groupByMonth(shown.slice(0, limit)).map((group) => (
              <MonthSection key={group.key} group={group} domains={domains} />
            ))}
          </section>
          {shown.length > limit && (
            <Button variant="outline" className="w-full" onClick={() => setLimit(limit + PAGE)}>
              Show more ({shown.length - limit} left)
            </Button>
          )}
        </>
      )}
    </section>
  );
}

/** One month of episodes, with that month's theme (if any) as its banner. */
function MonthSection({
  group,
  domains,
}: {
  group: MonthGroup<EpisodeSummary>;
  domains: Map<string, string | undefined>;
}) {
  const heading = group.key ? formatMonth(group.key) : 'Undated';
  return (
    <section aria-label={heading} className="space-y-2">
      <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1 pt-1">
        <h2 className="font-heading text-lg font-semibold">{heading}</h2>
        {group.themes.map((theme) => (
          <span
            key={theme}
            className="bg-primary/10 text-primary rounded-full px-2.5 py-0.5 text-xs font-medium"
          >
            {theme}
          </span>
        ))}
      </header>
      <ul className="bg-card divide-y rounded-xl border">
        {group.episodes.map((episode) => (
          <li key={episode.slug}>
            <EpisodeRow episode={episode} domains={domains} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function EpisodeRow({
  episode,
  domains,
}: {
  episode: EpisodeSummary;
  domains: Map<string, string | undefined>;
}) {
  const { name, guests } = splitTitle(episode.title);
  // Until the wiki scores it, an early score from the audio may stand in (ADR 0016).
  const score = episode.averageForks ?? episode.earlyForks;
  const early = episode.averageForks === undefined && episode.earlyForks !== undefined;
  const details = [
    episodeLabel(episode.number, episode.series),
    formatDay(episode.releaseDate),
    guests && `with ${guests}`,
  ].filter(Boolean);
  return (
    <Link
      to="/episodes/$slug"
      params={{ slug: episode.slug }}
      aria-label={episode.title}
      className="hover:bg-accent flex items-center gap-3 px-3 py-3"
    >
      <ChainLogo
        name={episode.restaurant ?? name}
        domain={episode.restaurant && domains.get(chainSlug(episode.restaurant))}
        size={40}
      />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate font-medium">{name}</span>
          {episode.plate && <PlateBadge plate={episode.plate} compact />}
        </span>
        <span className="text-muted-foreground block truncate text-xs">{details.join(' · ')}</span>
      </span>
      {score !== undefined ? (
        <span className="flex shrink-0 flex-col items-end gap-0.5">
          <ForkScore value={score} />
          <ForkTines value={score} size={13} decorative />
          {early && <span className="text-muted-foreground text-[11px] leading-none">early</span>}
        </span>
      ) : (
        episode.source === 'feed' && <Badge>New</Badge>
      )}
    </Link>
  );
}
