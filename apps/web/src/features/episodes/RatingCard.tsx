import { ForkScore } from '@/components/ForkScore';
import { ForkTines } from '@/components/ForkTines';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

/** One person's verdict: their score in forks and what they ordered. */
export function RatingCard({
  person,
  forks,
  unit,
  noScore,
  ordered,
  footnote,
}: {
  person: string;
  forks: number | null;
  unit: 'forks' | 'spoons';
  /** Shown instead of a number when there isn't one. */
  noScore?: string;
  ordered: string[];
  footnote?: string;
}) {
  return (
    <Card className="gap-2 py-4">
      <CardHeader className="flex flex-row items-start justify-between gap-2 px-4">
        <CardTitle className="text-base">{person}</CardTitle>
        {forks === null ? (
          <span className="text-muted-foreground text-sm">{noScore || 'No rating'}</span>
        ) : (
          <span className="flex shrink-0 flex-col items-end gap-0.5">
            <ForkScore value={forks} unit={unit} />
            {/* Forks on the 0-5 scale; spoons and joke scores stay as numbers. */}
            {unit === 'forks' && forks >= 0 && forks <= 5 && (
              <ForkTines value={forks} size={14} decorative />
            )}
          </span>
        )}
      </CardHeader>
      {(ordered.length > 0 || footnote) && (
        <CardContent className="space-y-1 px-4">
          {ordered.length > 0 && (
            <ul className="text-muted-foreground list-disc space-y-0.5 pl-5 text-sm">
              {ordered.map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          )}
          {footnote && <p className="text-muted-foreground text-xs">{footnote}</p>}
        </CardContent>
      )}
    </Card>
  );
}
