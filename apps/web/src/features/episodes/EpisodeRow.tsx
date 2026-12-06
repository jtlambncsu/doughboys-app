import { Link } from '@tanstack/react-router';
import { chainSlug, type EpisodeSummary } from '@doughboys-app/shared';
import { ChainLogo } from '@/components/ChainLogo';
import { ForkScore } from '@/components/ForkScore';
import { ForkTines } from '@/components/ForkTines';
import { PlateBadge } from '@/components/PlateBadge';
import { Badge } from '@/components/ui/badge';
import { splitTitle } from '@/lib/episodes';
import { episodeLabel, formatDay } from '@/lib/format';

/** One episode in a list: chain logo, name, number, date, guests, and its score. */
export function EpisodeRow({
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
