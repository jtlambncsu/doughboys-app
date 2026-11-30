import { useQuery } from '@tanstack/react-query';
import { Link, useRouteContext } from '@tanstack/react-router';
import { Sparkles } from 'lucide-react';
import { chainSlug } from '@doughboys-app/shared';
import { chainsQueryOptions, episodesQueryOptions } from '@/api/queries';
import { ChainLogo } from '@/components/ChainLogo';
import { ForkScore } from '@/components/ForkScore';
import { ForkTines } from '@/components/ForkTines';
import { latestEpisode } from '@/lib/episodes';
import { formatDate } from '@/lib/format';

/**
 * The newest episode, above the leaderboard, so there's always something fresh at the top.
 * Loads in the background: the leaderboard never waits for it.
 */
export function LatestEpisode() {
  const { api } = useRouteContext({ from: '__root__' });
  const { data: episodes } = useQuery(episodesQueryOptions(api));
  const { data: chains } = useQuery(chainsQueryOptions(api));
  const episode = episodes && latestEpisode(episodes);
  if (!episode) return null;
  const chain = episode.restaurant
    ? chains?.find((c) => c.slug === chainSlug(episode.restaurant!))
    : undefined;

  return (
    <Link
      to="/episodes/$slug"
      params={{ slug: episode.slug }}
      aria-label={`Latest episode: ${episode.title}`}
      className="border-primary/25 bg-primary/5 hover:bg-primary/10 flex items-center gap-3 rounded-xl border p-3 transition-colors"
    >
      <ChainLogo
        name={episode.restaurant ?? episode.title}
        domain={chain?.domain}
        size={44}
        className="shrink-0"
      />
      <span className="min-w-0 flex-1">
        <span className="text-primary flex items-center gap-1 text-xs font-medium tracking-wide uppercase">
          <Sparkles className="size-3" aria-hidden />
          Latest episode · {formatDate(episode.releaseDate)}
        </span>
        <span className="block truncate font-medium">{episode.title}</span>
        {episode.averageForks !== undefined ? (
          <span className="flex items-center gap-2">
            <ForkTines value={episode.averageForks} size={14} decorative />
            <ForkScore value={episode.averageForks} className="[&>span:first-child]:text-base" />
          </span>
        ) : (
          <span className="text-muted-foreground text-xs">Fork scores coming soon</span>
        )}
      </span>
    </Link>
  );
}
