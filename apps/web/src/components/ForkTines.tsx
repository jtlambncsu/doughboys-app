import type { CSSProperties } from 'react';
import { forksAndTines, tineLabel, TINES_PER_FORK } from '@doughboys-app/shared';
import { cn } from '@/lib/utils';

const TINE_X = [3, 8, 13, 18];
/** Milliseconds between tines when a score fills in. */
const STEP_MS = 35;

/**
 * One fork drawn with four tines. `filled` tines (0-4) are colored; the head and handle
 * fill in only when the whole fork counts, so "3 forks, 1 tine" reads at a glance.
 */
function Fork({
  filled,
  size,
  animate,
  index,
}: {
  filled: number;
  size: number;
  animate: boolean;
  index: number;
}) {
  const whole = filled >= TINES_PER_FORK;
  const off = 'fill-muted-foreground/20';
  // Filled parts grow up from their own bottom edge, one tine after another.
  const on = cn(
    'fill-primary',
    animate && 'motion-safe:animate-tine origin-bottom [transform-box:fill-box]',
  );
  const delay = (step: number): CSSProperties | undefined =>
    animate ? { animationDelay: `${(index * TINES_PER_FORK + step) * STEP_MS}ms` } : undefined;
  return (
    <svg
      viewBox="0 0 24 44"
      width={(size * 24) / 44}
      height={size}
      aria-hidden
      className="shrink-0 overflow-visible"
    >
      {TINE_X.map((x, i) => (
        <rect
          key={x}
          x={x}
          y={1}
          width={3}
          height={16}
          rx={1.5}
          className={i < filled ? on : off}
          style={i < filled ? delay(i) : undefined}
        />
      ))}
      <path
        d="M3 15h18v4a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6z"
        className={whole ? on : off}
        style={whole ? delay(0) : undefined}
      />
      <rect
        x={10}
        y={23}
        width={4}
        height={20}
        rx={2}
        className={whole ? on : off}
        style={whole ? delay(0) : undefined}
      />
    </svg>
  );
}

/**
 * A score as five forks, filled tine by tine (a tine is a quarter fork). Averages are shown
 * to the nearest tine.
 *
 * - `decorative`: the exact number is shown next to it, so screen readers skip the picture.
 * - `animate`: tines fill in one by one (skipped for people who prefer reduced motion).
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
  const { forks, tines } = forksAndTines(Math.min(Math.max(value, 0), 5));
  return (
    <span
      {...(decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': tineLabel(value) })}
      className={cn('inline-flex items-end', size < 16 ? 'gap-px' : 'gap-0.5', className)}
    >
      {Array.from({ length: 5 }, (_, i) => (
        <Fork
          key={i}
          index={i}
          size={size}
          animate={animate}
          filled={i < forks ? TINES_PER_FORK : i === forks ? tines : 0}
        />
      ))}
    </span>
  );
}
