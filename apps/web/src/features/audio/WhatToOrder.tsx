import { Link } from '@tanstack/react-router';
import { ThumbsDown, ThumbsUp } from 'lucide-react';
import { itemScore, type ChainScoreChange, type ItemSummary } from '@doughboys-app/shared';
import { formatDate } from '@/lib/format';
import { FromTheAudio } from './FromTheAudio';

function counts(s: ItemSummary) {
  return [
    s.loved && `loved ${s.loved}×`,
    s.liked && `liked ${s.liked}×`,
    s.mixed && `mixed ${s.mixed}×`,
    s.disliked && `disliked ${s.disliked}×`,
  ]
    .filter(Boolean)
    .join(' · ');
}

function ItemList({
  label,
  items,
  icon,
}: {
  label: string;
  items: ItemSummary[];
  icon: React.ReactNode;
}) {
  if (!items.length) return null;
  return (
    <div className="space-y-1.5">
      <h3 className="flex items-center gap-1.5 text-sm font-semibold">
        {icon}
        {label}
      </h3>
      <ul aria-label={label} className="divide-y rounded-xl border">
        {items.map((s) => (
          <li key={s.item} className="px-3 py-2">
            <p className="font-medium">{s.item}</p>
            <p className="text-muted-foreground text-xs">
              {counts(s)}
              {s.notes[0] && <> · “{s.notes[0]}”</>}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The best and worst things to get, from every visit read from the audio (ADR 0019). */
export function WhatToOrder({ items }: { items: ItemSummary[] }) {
  const order = items.filter((s) => itemScore(s) > 0).slice(0, 5);
  const skip = items
    .filter((s) => itemScore(s) < 0)
    .reverse()
    .slice(0, 3);
  if (!order.length && !skip.length) return null;
  return (
    <section aria-labelledby="what-to-order" className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="what-to-order" className="font-heading text-lg font-semibold">
          What to order
        </h2>
        <FromTheAudio />
      </div>
      <ItemList
        label="Order"
        items={order}
        icon={<ThumbsUp className="text-primary size-4" aria-hidden />}
      />
      <ItemList
        label="Maybe skip"
        items={skip}
        icon={<ThumbsDown className="text-muted-foreground size-4" aria-hidden />}
      />
    </section>
  );
}

/** Times someone revised their score for this chain, newest first. */
export function ScoreChanges({ changes }: { changes: ChainScoreChange[] }) {
  if (!changes.length) return null;
  return (
    <section aria-labelledby="score-changes" className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="score-changes" className="font-heading text-lg font-semibold">
          Score changes
        </h2>
        <FromTheAudio />
      </div>
      <ul className="space-y-1.5 text-sm">
        {changes.map((c) => (
          <li key={`${c.episode.slug}-${c.person}`}>
            <span className="font-medium">{c.person}</span>: {c.from ?? '?'} → {c.to} forks
            <span className="text-muted-foreground">
              {' '}
              in{' '}
              <Link
                to="/episodes/$slug"
                params={{ slug: c.episode.slug }}
                className="underline underline-offset-4"
              >
                {c.episode.title}
              </Link>
              {c.episode.releaseDate && ` (${formatDate(c.episode.releaseDate)})`}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
