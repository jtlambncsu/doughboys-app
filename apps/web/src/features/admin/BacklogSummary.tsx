import type { AdminEarly } from '@doughboys-app/shared';
import { Meter } from './Meter';
import { catalogueProgress, type PipelineRow } from './pipeline';

/**
 * How far the whole catalogue has got, and how the back catalogue is being read: through
 * Claude's API, or (ADR 0026) exported to the private transcripts repo, read there and imported.
 */
export function BacklogSummary({
  rows,
  maxRunning,
  backlog,
  readBacklog,
}: { rows: PipelineRow[] } & Pick<AdminEarly, 'maxRunning' | 'backlog' | 'readBacklog'>) {
  const progress = catalogueProgress(rows);
  const outside = backlog && !readBacklog;
  const facts: [label: string, value: string | number, show?: boolean][] = [
    ['Transcribing now', `${progress.transcribing} of ${maxRunning}`],
    ['Queued', progress.queued],
    ['Transcribed, going to the transcripts repo at the next export', progress.toExport, outside],
    ['In the transcripts repo, waiting to be read', progress.toRead, outside],
    ['Being read through Claude’s API', progress.reading],
    ['Read outside the API', progress.readOutside, outside || progress.readOutside > 0],
    ['Read through the API', progress.read - progress.readOutside],
    ['Failed', progress.failed],
    ['Not started', progress.notStarted],
  ];

  return (
    <section aria-label="Back catalogue" className="bg-card space-y-2 rounded-xl border p-4">
      <p className="flex items-baseline justify-between gap-2">
        <span className="font-semibold">Back catalogue</span>
        <span className="text-sm tabular-nums">
          {progress.read} of {progress.total} read
        </span>
      </p>
      <Meter value={progress.read} max={progress.total} label="Episodes read" />
      <p className="text-muted-foreground text-xs">
        {!backlog
          ? 'The back catalogue is switched off (EARLY_BACKLOG): only new episodes and ones you queue are transcribed.'
          : readBacklog
            ? 'Old episodes are transcribed on AWS and read through Claude’s API, like new ones.'
            : 'Old episodes are transcribed on AWS, then read outside Claude’s API: transcripts go to the private transcripts repo every 2 hours, and the reads load when their pull request is merged. New episodes are still read through the API.'}
      </p>
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
        {facts
          .filter(([, , show = true]) => show)
          .map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="text-right tabular-nums">{value}</dd>
            </div>
          ))}
      </dl>
    </section>
  );
}
