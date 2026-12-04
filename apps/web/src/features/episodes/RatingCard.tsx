import { AudioLines } from 'lucide-react';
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
  fromAudio = false,
}: {
  person: string;
  forks: number | null;
  unit: 'forks' | 'spoons';
  /** Shown instead of a number when there isn't one. */
  noScore?: string;
  ordered: string[];
  footnote?: string;
  /** Heard in the episode's audio rather than listed on the wiki (ADR 0016). */
  fromAudio?: boolean;
}) {
  return (
    <Card className="gap-3 py-4">
      <CardHeader className="flex flex-row items-center justify-between gap-3 px-4">
        <div className="min-w-0 space-y-1">
          <CardTitle className="text-base">{person}</CardTitle>
          {fromAudio && (
            <span className="bg-primary/10 text-primary inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium">
              <AudioLines className="size-3" aria-hidden />
              From the audio
            </span>
          )}
        </div>
        {forks === null ? (
          <span className="text-muted-foreground text-sm">{noScore || 'No rating'}</span>
        ) : (
          <span className="flex shrink-0 flex-col items-end gap-1 leading-none">
            <ForkScore value={forks} unit={unit} />
            {/* Forks on the 0-5 scale; spoons and joke scores stay as numbers. */}
            {unit === 'forks' && forks >= 0 && forks <= 5 && (
              <ForkTines value={forks} size={14} decorative />
            )}
          </span>
        )}
      </CardHeader>
      {(ordered.length > 0 || footnote) && (
        <CardContent className="space-y-2 border-t px-4 pt-3">
          {ordered.length > 0 && (
            <ul className="text-muted-foreground marker:text-primary/50 list-disc space-y-1 pl-4 text-sm">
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
