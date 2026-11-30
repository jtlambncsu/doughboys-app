import { tineLabel, TINES_PER_FORK } from '@doughboys-app/shared';
import { fillWidth, VIEW_HEIGHT, VIEW_WIDTH } from '@/lib/forks';
import { cn } from '@/lib/utils';

const TINE_X = [3, 8, 13, 18];

/** Matches --animate-fork-fill in index.css. */
const FILL_MS = 700;

const HANDLE = <rect x={10} y={23} width={4} height={20} rx={2} />;

function Fork({
  width,
  height,
  handleOnly = false,
}: {
  width: number;
  height: number;
  handleOnly?: boolean;
}) {
  if (handleOnly) {
    return (
      <svg viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`} width={width} height={height} aria-hidden>
        {HANDLE}
      </svg>
    );
  }
  return (
    <svg
      viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
      width={width}
      height={height}
      aria-hidden
      className="shrink-0"
    >
      {TINE_X.map((x) => (
        <rect key={x} x={x} y={1} width={3} height={16} rx={1.5} />
      ))}
      <path d="M3 15h18v4a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6z" />
      {HANDLE}
    </svg>
  );
}

function ForkRow({ forkWidth, size, gap }: { forkWidth: number; size: number; gap: number }) {
  return (
    <span className="flex items-end" style={{ gap }}>
      {Array.from({ length: 5 }, (_, i) => (
        <Fork key={i} width={forkWidth} height={size} />
      ))}
    </span>
  );
}

/**
 * A score as five forks, filled left to right to the exact decimal.
 *
 * - `decorative`: the number is shown next to it, so screen readers skip the picture.
 * - `animate`: the forks fill in from the left (skipped for people who prefer reduced motion).
 */
export function ForkTines({
  value,
  size = 20,
  decorative = false,
  animate = false,
  className,
}: {
  value: number;
  size?: number;
  decorative?: boolean;
  animate?: boolean;
  className?: string;
}) {
  const forkWidth = (size * VIEW_WIDTH) / VIEW_HEIGHT;
  const gap = size < 16 ? 1 : 2;
  const total = 5 * forkWidth + 4 * gap;
  const filled = fillWidth(value, forkWidth, gap);
  // A partly filled fork gets its whole handle colored: the fill sweeps across the tines and
  // head, but the handle sits in the middle and would otherwise stay grey for small decimals.
  const score = Math.min(Math.max(value, 0), 5);
  const partial = score % 1 > 0 ? Math.floor(score) : undefined;
  const label = Number.isInteger(value * TINES_PER_FORK) ? tineLabel(value) : `${value} forks`;
  return (
    <span
      {...(decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': label })}
      className={cn('relative inline-flex', className)}
    >
      <span className="fill-muted-foreground/20">
        <ForkRow forkWidth={forkWidth} size={size} gap={gap} />
      </span>
      <span
        className={cn('fill-primary absolute inset-0', animate && 'motion-safe:animate-fork-fill')}
        style={{ clipPath: `inset(0 ${total - filled}px 0 0)` }}
      >
        <ForkRow forkWidth={forkWidth} size={size} gap={gap} />
      </span>
      {partial !== undefined && (
        <span
          className={cn(
            'fill-primary absolute bottom-0',
            animate && 'motion-safe:animate-fork-fill',
          )}
          style={{
            left: partial * (forkWidth + gap),
            // Start as the sweep reaches this fork.
            ...(animate && { animationDelay: `${Math.round((partial / 5) * FILL_MS)}ms` }),
          }}
        >
          <Fork width={forkWidth} height={size} handleOnly />
        </span>
      )}
    </span>
  );
}
