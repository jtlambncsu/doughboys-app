import {
  localDate,
  nextExport,
  nextReadingCheck,
  READING_SCHEDULE,
  type AdminEarly,
} from '@doughboys-app/shared';
import { backlogPace, type PipelineRow } from './pipeline';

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
    month: 'short',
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
 * When the back catalogue is read outside the API (ADR 0026, ADR 0027): the routine's checks,
 * the transcripts repo's exports, the latest batch of reads and a rough pace.
 */
export function ReadingSchedule({
  rows,
  now = new Date(),
  usedMinutes,
  backlogCapMinutes,
  transcriptsRepo,
}: { rows: PipelineRow[]; now?: Date } & Pick<
  AdminEarly,
  'usedMinutes' | 'backlogCapMinutes' | 'transcriptsRepo'
>) {
  const pace = backlogPace(rows, now, { usedMinutes, backlogCapMinutes });
  const next = nextReadingCheck(now);
  const endsLabel = day(`${READING_SCHEDULE.endsOn}T18:00:00Z`, now);
  const late = pace.finish && localDate(pace.finish, zone) > READING_SCHEDULE.endsOn;
  const capBinds = pace.capLeft !== undefined && pace.capLeft < pace.toTranscribe;

  const facts: [label: string, value: React.ReactNode][] = [
    ['Checked', `${READING_SCHEDULE.times.map(clock).join(', ')} Chicago time, until ${endsLabel}`],
    ['Next check', next ? when(next) : `None: the schedule ended ${endsLabel}`],
    ['Next scheduled export', when(nextExport(now))],
    ['Transcripts last reached the repo', pace.lastExport ? when(pace.lastExport) : 'Not yet'],
    [
      'Last batch read',
      pace.lastBatch ? (
        <>
          {pace.lastBatch.episodes} {pace.lastBatch.episodes === 1 ? 'episode' : 'episodes'},{' '}
          {when(pace.lastBatch.at)}
          {pace.lastBatch.pr && transcriptsRepo && (
            <>
              {' · '}
              <a
                className="underline"
                href={`https://github.com/${transcriptsRepo}/pull/${pace.lastBatch.pr}`}
              >
                pull request {pace.lastBatch.pr}
              </a>
            </>
          )}
        </>
      ) : (
        'None yet'
      ),
    ],
    ['Waiting to be read', pace.waiting],
    ['Read in the last 24 hours', pace.readLastDay],
    [
      'Transcribed per day',
      pace.transcribedPerDay === undefined ? 'Not started' : Math.round(pace.transcribedPerDay),
    ],
    ['Left to transcribe', pace.toTranscribe],
    [
      'Rough finish',
      pace.toTranscribe === 0
        ? 'Everything is transcribed'
        : pace.finish
          ? `${day(pace.finish, now)}${late ? `, after reading ends ${endsLabel}` : ''}`
          : 'Not enough to go on yet',
    ],
  ];

  return (
    <section aria-label="Reading schedule" className="bg-card space-y-2 rounded-xl border p-4">
      <p className="font-semibold">Reading schedule</p>
      <p className="text-muted-foreground text-xs">
        At each check Claude starts an export, reads the transcripts that have reached the private
        transcripts repo and opens a pull request of reads. They load when you merge it. The repo
        also exports on its own every 2 hours.
      </p>
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
        {facts.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-right tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {capBinds && (
        <p className="text-muted-foreground text-xs">
          This month’s back-catalogue cap allows about {pace.capLeft} more{' '}
          {pace.capLeft === 1 ? 'episode' : 'episodes'} at their average length; the rest wait for
          the 1st.
        </p>
      )}
    </section>
  );
}
