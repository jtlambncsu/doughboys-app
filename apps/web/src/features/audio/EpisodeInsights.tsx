import type { AudioInsights, Verdict } from '@doughboys-app/shared';
import { cn } from '@/lib/utils';
import { FromTheAudio } from './FromTheAudio';

const VERDICT: Record<Verdict, { label: string; className: string }> = {
  loved: { label: 'Loved', className: 'bg-primary text-primary-foreground' },
  liked: { label: 'Liked', className: 'bg-primary/15 text-primary' },
  mixed: { label: 'Mixed', className: 'bg-muted text-muted-foreground' },
  disliked: { label: 'Disliked', className: 'bg-muted text-foreground line-through decoration-1' },
};

const firstName = (person: string) => person.split(' ')[0];

function group<T extends { item: string }>(list: T[]) {
  const by = new Map<string, T[]>();
  for (const entry of list) by.set(entry.item, [...(by.get(entry.item) ?? []), entry]);
  return [...by];
}

/** What each person thought of each thing they ate, plus Snack or Wack and score changes. */
export function EpisodeInsights({
  insights,
  hasSnackOrWack,
}: {
  insights: AudioInsights;
  /** The wiki already lists Snack or Wack, so don't repeat it. */
  hasSnackOrWack: boolean;
}) {
  const { items, snackOrWack, scoreChanges } = insights;
  const showSnacks = !hasSnackOrWack && snackOrWack.length > 0;
  if (!items.length && !showSnacks && !scoreChanges.length) return null;
  return (
    <section aria-labelledby="food-verdicts" className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="food-verdicts" className="font-heading text-lg font-semibold">
          What they thought of the food
        </h2>
        <FromTheAudio />
      </div>
      {items.length > 0 && (
        <ul aria-label="Food verdicts" className="divide-y rounded-xl border">
          {group(items).map(([item, verdicts]) => (
            <li key={item} className="space-y-1.5 px-3 py-2.5">
              <p className="font-medium">{item}</p>
              <ul className="flex flex-wrap gap-1.5">
                {verdicts.map((v) => (
                  <li
                    key={v.person}
                    className={cn('rounded-full px-2 py-0.5 text-xs', VERDICT[v.verdict].className)}
                    title={v.note || undefined}
                  >
                    {firstName(v.person)}: {VERDICT[v.verdict].label}
                    {v.note && <span className="opacity-80"> · {v.note}</span>}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
      {showSnacks && (
        <div className="space-y-1.5">
          <h3 className="text-sm font-semibold">Snack or Wack</h3>
          <ul className="space-y-1 text-sm">
            {group(snackOrWack).map(([item, verdicts]) => (
              <li key={item}>
                <span className="font-medium">{item}:</span>{' '}
                <span className="text-muted-foreground">
                  {verdicts
                    .map(
                      (v) => `${firstName(v.person)} ${v.verdict === 'snack' ? 'snack' : 'wack'}`,
                    )
                    .join(', ')}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {scoreChanges.length > 0 && (
        <div className="space-y-1.5">
          <h3 className="text-sm font-semibold">Score changes</h3>
          <ul className="space-y-1 text-sm">
            {scoreChanges.map((c) => (
              <li key={`${c.person}-${c.restaurant}`}>
                {firstName(c.person)} changed {c.restaurant}: {c.from ?? '?'} → {c.to} forks
                <span className="text-muted-foreground"> (at {c.at})</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
