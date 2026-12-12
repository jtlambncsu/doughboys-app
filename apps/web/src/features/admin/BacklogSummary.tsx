import {
  localDate,
  nextReadingCheck,
  READING_SCHEDULE,
  type AdminEarly,
} from '@doughboys-app/shared';
import { Meter } from './Meter';
import { backlogPace, catalogueProgress, type PipelineRow } from './pipeline';

const zone = READING_SCHEDULE.timeZone;

/** "Fri, Dec 11, 8:47 PM", in the routine's time zone. */
function when(at: Date | string) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(at));
}

/** "Jan 9", "Jan 9, 2027" outside this year. */
function day(at: Date | string, now: Date) {
  const date = new Date(at);
  return new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    month: 'long',
    day: 'numeric',
    ...(date.getUTCFullYear() !== now.getUTCFullYear() && { year: 'numeric' }),
  }).format(date);
}

/** "08:47" as "8:47 AM". */
function clock(time: string) {
  const [h, m] = time.split(':').map(Number);
  return `${h! % 12 || 12}:${String(m).padStart(2, '0')} ${h! < 12 ? 'AM' : 'PM'}`;
}

/**
 * Reading outside the API (ADR 0026, ADR 0027): when Claude checks, the last batch, and the
 * pace. Laid out like Blank Check's admin page.
 */
function ReadingHere({
  rows,
  now,
  usedMinutes,
  backlogCapMinutes,
  transcriptsRepo,
}: { rows: PipelineRow[]; now: Date } & Pick<
  AdminEarly,
  'usedMinutes' | 'backlogCapMinutes' | 'transcriptsRepo'
>) {
  const pace = backlogPace(rows, now, { usedMinutes, backlogCapMinutes });
  const next = nextReadingCheck(now);
  const ends = day(`${READING_SCHEDULE.endsOn}T18:00:00Z`, now);
  const late = pace.finish && localDate(pace.finish, zone) > READING_SCHEDULE.endsOn;
  const capBinds = pace.capLeft !== undefined && pace.capLeft < pace.toTranscribe;
  const batch = pace.lastBatch;

  return (
    <div aria-label="Reading here" className="space-y-1 border-t pt-2 text-sm">
      <p>
        {next
          ? `Claude checks for new transcripts at ${READING_SCHEDULE.times.map(clock).join(', ')} Chicago time until ${ends}, and opens a pull request with what it reads. Next check: ${when(next)}.`
          : `Claude’s checks for new transcripts ended on ${ends}.`}
      </p>
      <p>
        {batch ? (
          <>
            Last batch: {batch.episodes} {batch.episodes === 1 ? 'episode' : 'episodes'} loaded{' '}
            {when(batch.at)}
            {batch.pr && transcriptsRepo && (
              <>
                {' '}
                from{' '}
                <a
                  className="underline"
                  href={`https://github.com/${transcriptsRepo}/pull/${batch.pr}`}
                >
                  pull request #{batch.pr}
                </a>
              </>
            )}
            .
          </>
        ) : (
          'No batch loaded yet.'
        )}{' '}
        {pace.readLastDay > 0 && `${pace.readLastDay} read in the last 24 hours.`}
      </p>
      <p>
        {pace.toTranscribe === 0
          ? 'Everything is transcribed.'
          : pace.transcribedPerDay && pace.finish
            ? `Transcribing about ${Math.round(pace.transcribedPerDay)} episodes a day. At that pace the other ${pace.toTranscribe} are transcribed by about ${day(pace.finish, now)}.`
            : 'Not enough transcribed yet to estimate when the rest are done.'}
        {late && <> That’s after {ends}, when Claude’s checks end.</>}
        {capBinds && (
          <>
            {' '}
            This month’s back-catalogue audio allows about {pace.capLeft} more{' '}
            {pace.capLeft === 1 ? 'episode' : 'episodes'}; the rest wait for the 1st.
          </>
        )}
      </p>
    </div>
  );
}

/**
 * How far the whole catalogue has got, and how the back catalogue is being read: through
 * Claude's API, or (ADR 0026) exported to the private transcripts repo, read there and imported.
 */
export function BacklogSummary({
  rows,
  maxRunning,
  backlog,
  readBacklog,
  usedMinutes,
  backlogCapMinutes,
  transcriptsRepo,
  now = new Date(),
}: { rows: PipelineRow[]; now?: Date } & Pick<
  AdminEarly,
  'maxRunning' | 'backlog' | 'readBacklog' | 'usedMinutes' | 'backlogCapMinutes' | 'transcriptsRepo'
>) {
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
            : 'Old episodes are transcribed on AWS, then read outside Claude’s API: Claude exports transcripts to the private transcripts repo at each check, and the reads load when their pull request is merged. New episodes are still read through the API.'}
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
      {outside && (
        <ReadingHere
          rows={rows}
          now={now}
          usedMinutes={usedMinutes}
          backlogCapMinutes={backlogCapMinutes}
          transcriptsRepo={transcriptsRepo}
        />
      )}
    </section>
  );
}
