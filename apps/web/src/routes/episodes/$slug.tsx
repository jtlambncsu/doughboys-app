import { createFileRoute, Link } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { ArrowLeft, ExternalLink, ListOrdered } from 'lucide-react';
import { chainSlug, cleanGuest } from '@doughboys-app/shared';
import { episodeQueryOptions } from '@/api/queries';
import { EpisodeInsights } from '@/features/audio/EpisodeInsights';
import { EarlyScores } from '@/features/episodes/EarlyScores';
import { EpisodeExtras, Paragraphs, RelatedEpisodes } from '@/features/episodes/EpisodeDetails';
import { RatingCard } from '@/features/episodes/RatingCard';
import { ForkScore } from '@/components/ForkScore';
import { ForkTines } from '@/components/ForkTines';
import { PlateBadge } from '@/components/PlateBadge';
import { ListSkeleton } from '@/components/ListSkeleton';
import { Badge } from '@/components/ui/badge';
import { episodeLabel, formatDate } from '@/lib/format';

export const Route = createFileRoute('/episodes/$slug')({
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(episodeQueryOptions(context.api, params.slug)),
  pendingComponent: ListSkeleton,
  component: EpisodePage,
});

function EpisodePage() {
  const { api } = Route.useRouteContext();
  const { slug } = Route.useParams();
  const { data: episode } = useSuspenseQuery(episodeQueryOptions(api, slug));

  return (
    <article className="space-y-5">
      <Link to="/episodes" className="text-muted-foreground inline-flex items-center gap-1 text-sm">
        <ArrowLeft className="size-4" aria-hidden /> All episodes
      </Link>
      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary">{episodeLabel(episode.number, episode.series)}</Badge>
          {episode.source === 'feed' && <Badge>New</Badge>}
          {episode.releaseDate && (
            <span className="text-muted-foreground text-sm">{formatDate(episode.releaseDate)}</span>
          )}
        </div>
        <h1 className="font-heading text-2xl font-semibold">{episode.title}</h1>
        {episode.restaurant && (
          <Link
            to="/chains/$slug"
            params={{ slug: chainSlug(episode.restaurant) }}
            className="text-primary text-lg underline-offset-4 hover:underline"
          >
            {episode.restaurant}
          </Link>
        )}
        {episode.special && (
          <p className="text-muted-foreground text-sm">
            <Badge variant="outline">Limited-time</Badge> {episode.special}: left out of the
            chain&rsquo;s score
          </p>
        )}
        {episode.guests.length > 0 && (
          <p className="text-muted-foreground text-sm">
            With <GuestLinks guests={episode.guests} />
          </p>
        )}
        {episode.averageForks !== undefined && (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>
              Overall: <ForkScore value={episode.averageForks} />
            </span>
            <ForkTines value={episode.averageForks} size={22} decorative animate />
            {episode.plate && <PlateBadge plate={episode.plate} />}
          </p>
        )}
      </header>

      {episode.details?.synopsis && (
        <Paragraphs text={episode.details.synopsis} className="leading-relaxed" />
      )}

      {episode.ratings.length > 0 ? (
        <section aria-label="Ratings" className="space-y-2">
          <div className="grid gap-3 sm:grid-cols-2">
            {episode.ratings.map((rating) => (
              <RatingCard
                key={rating.person}
                person={rating.person}
                forks={rating.forks}
                unit={rating.unit}
                noScore={rating.raw}
                ordered={rating.ordered}
              />
            ))}
            {episode.alsoFromAudio?.map((rating) => (
              <RatingCard
                key={`audio-${rating.person}`}
                person={rating.person}
                forks={rating.forks}
                unit={rating.unit}
                ordered={rating.ordered}
                fromAudio
                {...(rating.at && { footnote: `Said at ${rating.at}` })}
              />
            ))}
          </div>
          {episode.alsoFromAudio?.length ? (
            <p className="text-muted-foreground text-xs">
              Scores marked “From the audio” were picked out of the episode automatically and aren’t
              on the wiki. They don’t change the overall score.
            </p>
          ) : null}
        </section>
      ) : episode.early ? (
        <EarlyScores early={episode.early} />
      ) : (
        <p className="text-muted-foreground">
          {episode.source === 'feed'
            ? 'Just released. Ratings, orders and quotes will appear once fans add this episode to the wiki, usually within a couple of weeks.'
            : 'The wiki has no ratings for this episode yet.'}
        </p>
      )}

      {episode.draft && (
        <Link
          to="/drafts/$id"
          params={{ id: episode.draft.id }}
          className="bg-card hover:bg-accent flex items-center gap-3 rounded-xl border p-3 transition"
        >
          <ListOrdered className="text-primary size-5 shrink-0" aria-hidden />
          <span>
            <span className="block font-medium">{episode.draft.topic} draft</span>
            <span className="text-muted-foreground text-xs">See everyone’s picks</span>
          </span>
        </Link>
      )}

      {episode.details && <EpisodeExtras details={episode.details} />}

      {episode.audioInsights && (
        <EpisodeInsights
          insights={episode.audioInsights}
          hasSnackOrWack={Boolean(episode.details?.snackOrWack)}
        />
      )}

      {episode.wikiUrl ? (
        <a
          href={episode.wikiUrl}
          target="_blank"
          rel="noreferrer"
          className="text-primary inline-flex items-center gap-1 text-sm underline"
        >
          Read more on the Doughboys Wikia <ExternalLink className="size-3.5" aria-hidden />
        </a>
      ) : (
        <p className="text-muted-foreground text-xs">Synopsis from the official podcast feed.</p>
      )}

      {episode.details && <RelatedEpisodes slugs={episode.details.related} />}
    </article>
  );
}

/** The guests as the wiki lists them, each linked to their page (ADR 0022). */
function GuestLinks({ guests }: { guests: string[] }) {
  return guests.map((raw, i) => {
    const guest = cleanGuest(raw);
    return (
      <span key={`${raw}-${i}`}>
        {i > 0 && ', '}
        {guest ? (
          <Link
            to="/guests/$id"
            params={{ id: guest.id }}
            className="text-foreground underline-offset-4 hover:underline"
          >
            {raw}
          </Link>
        ) : (
          raw
        )}
      </span>
    );
  });
}
