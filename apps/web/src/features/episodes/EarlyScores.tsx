import { AudioLines } from 'lucide-react';
import type { EarlyScores as EarlyScoresData } from '@doughboys-app/shared';
import { ForkScore } from '@/components/ForkScore';
import { ForkTines } from '@/components/ForkTines';
import { RatingCard } from './RatingCard';

/**
 * Scores read from the episode's audio by a computer (ADR 0016), clearly labelled, until fans
 * add the real ones to the wiki.
 */
export function EarlyScores({ early }: { early: EarlyScoresData }) {
  return (
    <section aria-labelledby="early-scores" className="space-y-3">
      <div className="border-primary/25 bg-primary/5 space-y-1 rounded-xl border p-3">
        <h2
          id="early-scores"
          className="text-primary flex items-center gap-1.5 text-sm font-semibold tracking-wide uppercase"
        >
          <AudioLines className="size-4" aria-hidden />
          Early scores
        </h2>
        <p className="text-muted-foreground text-sm">
          Picked out of the episode’s audio automatically, so they may be off. The wiki’s scores
          replace these once fans add the episode.
        </p>
        {early.averageForks !== undefined && (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1">
            <span>
              Overall: <ForkScore value={early.averageForks} />
            </span>
            <ForkTines value={early.averageForks} size={20} decorative animate />
          </p>
        )}
      </div>
      <div aria-label="Early scores" role="group" className="grid gap-3 sm:grid-cols-2">
        {early.ratings.map((rating) => (
          <RatingCard
            key={rating.person}
            person={rating.person}
            forks={rating.forks}
            unit={rating.unit}
            ordered={rating.ordered}
            {...(rating.at && { footnote: `Said at ${rating.at}` })}
          />
        ))}
      </div>
    </section>
  );
}
