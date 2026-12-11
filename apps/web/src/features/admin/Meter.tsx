/** A plain progress bar (the app has no Progress component). */
export function Meter({ value, max, label }: { value: number; max: number; label: string }) {
  const percent = Math.min(100, (value / Math.max(1, max)) * 100);
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      className="bg-muted h-2 overflow-hidden rounded-full"
    >
      <div className="bg-primary h-full rounded-full" style={{ width: `${percent}%` }} />
    </div>
  );
}
