import { PLATE_LABEL, type Plate, type PlateCounts } from '@doughboys-app/shared';
import { cn } from '@/lib/utils';

const COLORS: Record<Plate, { rim: string; well: string; pill: string }> = {
  platinum: {
    rim: 'fill-slate-300 dark:fill-slate-300',
    well: 'fill-slate-100 dark:fill-slate-500',
    pill: 'bg-slate-200/70 text-slate-800 dark:bg-slate-400/20 dark:text-slate-100',
  },
  golden: {
    rim: 'fill-amber-400',
    well: 'fill-amber-200 dark:fill-amber-600',
    pill: 'bg-amber-100 text-amber-900 dark:bg-amber-400/20 dark:text-amber-200',
  },
};

/** A small dinner plate, seen from above, in platinum or gold (ADR 0020). */
export function PlateIcon({ plate, className }: { plate: Plate; className?: string }) {
  const c = COLORS[plate];
  return (
    <svg viewBox="0 0 20 20" className={cn('size-4 shrink-0', className)} aria-hidden>
      <circle cx="10" cy="10" r="9.5" className={c.rim} />
      <circle cx="10" cy="10" r="6" className={c.well} />
      <path
        d="M5.2 6.2a6 6 0 0 1 3-2.6"
        className="fill-none stroke-white/80"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** "Platinum Plate" as a pill, or just the plate (with a label for screen readers). */
export function PlateBadge({
  plate,
  compact,
  className,
}: {
  plate: Plate;
  compact?: boolean;
  className?: string;
}) {
  if (compact) {
    return (
      <span role="img" aria-label={PLATE_LABEL[plate]} title={PLATE_LABEL[plate]}>
        <PlateIcon plate={plate} className={className} />
      </span>
    );
  }
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap',
        COLORS[plate].pill,
        className,
      )}
    >
      <PlateIcon plate={plate} className="size-3.5" />
      {PLATE_LABEL[plate]}
    </span>
  );
}

/** "2× Platinum · 3× Golden": every plate a chain has earned. Nothing when none. */
export function PlateTally({ plates, className }: { plates: PlateCounts; className?: string }) {
  const earned = (['platinum', 'golden'] as const).filter((p) => plates[p] > 0);
  if (!earned.length) return null;
  return (
    <span
      className={cn('inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs', className)}
      aria-label={earned
        .map((p) => `${PLATE_LABEL[p]} ${plates[p]} ${plates[p] === 1 ? 'time' : 'times'}`)
        .join(', ')}
    >
      {earned.map((p) => (
        <span key={p} className="inline-flex items-center gap-1 whitespace-nowrap" aria-hidden>
          <PlateIcon plate={p} className="size-3.5" />
          {plates[p]}× {p === 'platinum' ? 'Platinum' : 'Golden'}
        </span>
      ))}
    </span>
  );
}
