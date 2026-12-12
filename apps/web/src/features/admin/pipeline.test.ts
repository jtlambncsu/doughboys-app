import { describe, expect, it } from 'vitest';
import type { AdminEarlyRecord, EpisodeSummary } from '@doughboys-app/shared';
import { backlogPace, stageOf, type PipelineRow } from './pipeline';

const NOW = new Date('2026-12-12T12:00:00Z');

function row(slug: string, record?: Partial<AdminEarlyRecord>): PipelineRow {
  const full = record && {
    slug,
    status: 'transcribed' as const,
    backlog: true,
    attempts: 1,
    startedAt: '2026-12-12T06:00:00Z',
    audioMinutes: 120,
    ...record,
  };
  return { episode: { slug } as EpisodeSummary, record: full, stage: stageOf(full) };
}

const settings = { usedMinutes: 600, backlogCapMinutes: 2400 };

describe('backlogPace (ADR 0027)', () => {
  it('works out the rate, the latest batch and a rough finish', () => {
    const rows = [
      // Two transcribed in the 12 hours since the back catalogue began: 4 a day.
      row('a', { exportedAt: '2026-12-12T08:47:00Z' }),
      row('b', {
        status: 'done',
        startedAt: '2026-12-12T00:00:00Z',
        readAt: '2026-12-12T09:00:05Z',
        readVia: 'import',
        readsPr: 3,
      }),
      row('c', { status: 'transcribing', startedAt: '2026-12-12T11:00:00Z' }),
      row('d', {
        status: 'done',
        backlog: false,
        startedAt: '2026-12-01T00:00:00Z',
        readAt: '2026-12-12T09:00:00Z',
        readVia: 'import',
      }),
      row('e'),
      row('f'),
      row('g'),
    ];
    const pace = backlogPace(rows, NOW, settings);
    expect(pace.transcribedPerDay).toBe(4);
    expect(pace.readLastDay).toBe(2);
    expect(pace.lastBatch).toEqual({ at: '2026-12-12T09:00:05Z', episodes: 2, pr: 3 });
    expect(pace.lastExport).toBe('2026-12-12T08:47:00Z');
    expect(pace.waiting).toBe(1);
    // c, e, f and g: a day at 4 a day.
    expect(pace.toTranscribe).toBe(4);
    expect(pace.finish?.toISOString()).toBe('2026-12-13T12:00:00.000Z');
    // 1800 minutes left at 120 a episode.
    expect(pace.capLeft).toBe(15);
  });

  it('has nothing to go on before the back catalogue starts', () => {
    const pace = backlogPace([row('a'), row('b')], NOW, settings);
    expect(pace.transcribedPerDay).toBeUndefined();
    expect(pace.finish).toBeUndefined();
    expect(pace.lastBatch).toBeUndefined();
    expect(pace.toTranscribe).toBe(2);
  });
});
