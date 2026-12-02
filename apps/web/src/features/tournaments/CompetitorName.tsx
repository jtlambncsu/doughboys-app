import { Link } from '@tanstack/react-router';
import type { Competitor } from '@doughboys-app/shared';
import { ChainLogo } from '@/components/ChainLogo';
import { cn } from '@/lib/utils';

/** A competitor's logo and name, linking to its chain page when it's a chain we know. */
export function CompetitorName({
  competitor,
  size = 28,
  className,
}: {
  competitor: Competitor;
  size?: number;
  className?: string;
}) {
  const content = (
    <>
      <ChainLogo
        name={competitor.name}
        domain={competitor.chain?.domain ?? undefined}
        size={size}
      />
      <span className="min-w-0 truncate">{competitor.name}</span>
    </>
  );
  const classes = cn('flex min-w-0 items-center gap-2', className);
  return competitor.chain ? (
    <Link
      to="/chains/$slug"
      params={{ slug: competitor.chain.slug }}
      className={cn(classes, 'underline-offset-4 hover:underline')}
    >
      {content}
    </Link>
  ) : (
    <span className={classes}>{content}</span>
  );
}
