import { tineLabel, TINES_PER_FORK } from '@doughboys-app/shared';
import { TINE_WIDTH, TINE_X, tineWidths, VIEW_HEIGHT, VIEW_WIDTH } from '@/lib/forks';
import { cn } from '@/lib/utils';

const HEAD = 'M3 15h18v4a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6z';

/**
 * One fork. `part` is how full it is (0-1): a full fork is colored all over; a partial one
 * colors only its tines, left to right by the decimal, and the head and handle stay grey
 * until the fork is whole.
 */
function Fork({ part, width, height }: { part: number; width: number; height: number }) {
  const whole = part >= 1;
  const colored = whole ? TINE_X.map(() => TINE_WIDTH) : tineWidths(part);
  const off = 'fill-muted-foreground/20';
  return (
    <svg
      viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
      width={width}
      height={height}
      aria-hidden
      className="shrink-0"
    >
      {TINE_X.map((x, i) => (
        <g key={x}>
          <rect x={x} y={1} width={TINE_WIDTH} height={16} rx={1.5} className={off} />
          {colored[i]! > 0 && (
            <rect
              x={x}
              y={1}
              width={colored[i]}
              height={16}
              rx={Math.min(1.5, colored[i]! / 2)}
              className="fill-primary"
            />
          )}
        </g>
      ))}
      <path d={HEAD} className={whole ? 'fill-primary' : off} />
      <rect x={10} y={23} width={4} height={20} rx={2} className={whole ? 'fill-primary' : off} />
    </svg>
  );
}

/**
 * A score as five forks: whole forks filled, then the next fork's tines filled left to right
 * by the decimal (4.33 is four forks and a third of the fifth's tines).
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
  const score = Math.min(Math.max(value, 0), 5);
  const width = (size * VIEW_WIDTH) / VIEW_HEIGHT;
  const label = Number.isInteger(value * TINES_PER_FORK) ? tineLabel(value) : `${value} forks`;
  return (
    <span
      {...(decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': label })}
      className={cn(
        'inline-flex items-end',
        size < 16 ? 'gap-px' : 'gap-0.5',
        animate && 'motion-safe:animate-fork-fill',
        className,
      )}
    >
      {Array.from({ length: 5 }, (_, i) => (
        <Fork key={i} part={Math.min(Math.max(score - i, 0), 1)} width={width} height={size} />
      ))}
    </span>
  );
}
