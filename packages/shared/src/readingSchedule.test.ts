import { describe, expect, it } from 'vitest';
import { localDate, nextExport, nextReadingCheck, READING_SCHEDULE } from './readingSchedule.js';

describe('reading schedule (ADR 0027)', () => {
  it('finds the next check in Chicago time', () => {
    // 7:00 PM Chicago on Dec 11 is 01:00 UTC on Dec 12; the next check is 8:47 PM.
    expect(nextReadingCheck(new Date('2026-12-12T01:00:00Z'))?.toISOString()).toBe(
      '2026-12-12T02:47:00.000Z',
    );
    // Just after 8:47 PM, the next is 8:47 AM the next day.
    expect(nextReadingCheck(new Date('2026-12-12T02:48:00Z'))?.toISOString()).toBe(
      '2026-12-12T14:47:00.000Z',
    );
  });

  it('follows daylight saving time', () => {
    const schedule = { ...READING_SCHEDULE, endsOn: '2027-12-31' };
    // July: Chicago is UTC-5, so 8:47 AM is 13:47 UTC.
    expect(nextReadingCheck(new Date('2027-07-01T12:00:00Z'), schedule)?.toISOString()).toBe(
      '2027-07-01T13:47:00.000Z',
    );
  });

  it('stops after the last day', () => {
    // 8:47 PM on Jan 9 is the last check.
    expect(nextReadingCheck(new Date('2027-01-10T02:00:00Z'))?.toISOString()).toBe(
      '2027-01-10T02:47:00.000Z',
    );
    expect(nextReadingCheck(new Date('2027-01-10T02:48:00Z'))).toBeUndefined();
  });

  it('finds the next export at :47 past an even UTC hour', () => {
    expect(nextExport(new Date('2026-12-12T01:00:00Z')).toISOString()).toBe(
      '2026-12-12T02:47:00.000Z',
    );
    expect(nextExport(new Date('2026-12-12T02:47:00Z')).toISOString()).toBe(
      '2026-12-12T04:47:00.000Z',
    );
    expect(nextExport(new Date('2026-12-12T23:50:00Z')).toISOString()).toBe(
      '2026-12-13T00:47:00.000Z',
    );
  });

  it('gives the local date', () => {
    expect(localDate(new Date('2026-12-12T01:00:00Z'), 'America/Chicago')).toBe('2026-12-11');
  });
});
