/**
 * When the back catalogue's transcripts are read (ADR 0026, ADR 0027). They're read outside the
 * app, by a scheduled Claude routine that checks the transcripts repo a few times a day and opens
 * a pull request of reads; the app can't see that schedule, so it's written down here for the
 * admin page. Change these if the routine changes.
 */
export interface ReadingSchedule {
  timeZone: string;
  times: readonly string[];
  endsOn: string;
}

export const READING_SCHEDULE: ReadingSchedule = {
  /** The routine's time zone (the owner's). */
  timeZone: 'America/Chicago',
  /** Local times each day ("HH:MM", 24-hour). */
  times: ['08:47', '12:47', '16:47', '20:47'],
  /** The last day the routine runs (local), after which nothing is read on schedule. */
  endsOn: '2027-01-09',
};

/** The transcripts repo's export: every two hours at :47 past even UTC hours ('47 *\/2 * * *'). */
export const EXPORT_EVERY_HOURS = 2;
export const EXPORT_MINUTE = 47;

/** A zone's offset from UTC at an instant, in minutes (e.g. -360 for Chicago in winter). */
function offsetMinutes(at: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
  }).formatToParts(at);
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const wall = Date.UTC(part('year'), part('month') - 1, part('day'), part('hour'), part('minute'));
  return Math.round((wall - Math.floor(at.getTime() / 60_000) * 60_000) / 60_000);
}

/** The local calendar date ("2026-12-11") in a zone at an instant. */
export function localDate(at: Date, timeZone: string) {
  return new Intl.DateTimeFormat('en-CA', { timeZone }).format(at);
}

/** The instant a local wall time happens in a zone. */
function zonedInstant(date: string, time: string, timeZone: string) {
  const [y, m, d] = date.split('-').map(Number);
  const [h, min] = time.split(':').map(Number);
  const guess = Date.UTC(y!, m! - 1, d!, h!, min!);
  // Correct by the offset at the guess, then again in case that crossed a clock change.
  let instant = guess - offsetMinutes(new Date(guess), timeZone) * 60_000;
  instant = guess - offsetMinutes(new Date(instant), timeZone) * 60_000;
  return new Date(instant);
}

/** The next scheduled reading check after `now`, or undefined once the schedule has ended. */
export function nextReadingCheck(now: Date, schedule: ReadingSchedule = READING_SCHEDULE) {
  const today = localDate(now, schedule.timeZone);
  for (let day = 0; day < 3; day++) {
    const date = localDate(new Date(Date.parse(`${today}T12:00:00Z`) + day * 86_400_000), 'UTC');
    if (date > schedule.endsOn) return undefined;
    for (const time of schedule.times) {
      const at = zonedInstant(date, time, schedule.timeZone);
      if (at > now) return at;
    }
  }
  return undefined;
}

/** The next scheduled export after `now`. */
export function nextExport(now: Date) {
  const next = new Date(now);
  next.setUTCMinutes(EXPORT_MINUTE, 0, 0);
  if (next <= now) next.setUTCHours(next.getUTCHours() + 1);
  while (next.getUTCHours() % EXPORT_EVERY_HOURS !== 0) next.setUTCHours(next.getUTCHours() + 1);
  return next;
}
