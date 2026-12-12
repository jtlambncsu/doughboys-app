import { describe, expect, it } from 'vitest';
import type { Episode } from '@doughboys-app/shared';
import { InMemoryEpisodeStore } from '../stores/memory.js';
import { FakeTranscripts, MemoryEarlyStore } from './memory.js';
import {
  exportTranscripts,
  importReads,
  markExported,
  retranscribe,
  type ExportedTranscript,
} from './transfer.js';
import type { EarlyRecord, Transcript } from './types.js';

const NOW = new Date('2026-12-11T20:00:00Z');

const episode = (number: string, releaseDate: string, extra: Partial<Episode> = {}): Episode => ({
  slug: `Episode ${number} with Andrea Jin`,
  title: `Episode ${number} with Andrea Jin`,
  number,
  series: 'main',
  releaseDate,
  guests: [],
  ratings: [],
  ...extra,
});

const record = (slug: string, status: EarlyRecord['status']): EarlyRecord => ({
  slug,
  status,
  kind: 'backlog',
  attempts: 1,
  startedAt: NOW.toISOString(),
  audioMinutes: 100,
  taskArn: 'task-1',
});

const transcriptOf = (slug: string): Transcript => ({
  slug,
  model: 'small.en',
  duration: 6000,
  segments: [{ start: 0, end: 5, text: 'Welcome to Doughboys.' }],
});

async function setup() {
  const episodes = new InMemoryEpisodeStore([
    episode('300', '2022-01-01'),
    episode('301', '2022-01-08', {
      ratings: [{ person: 'Mike Mitchell', forks: 4, unit: 'forks', raw: '4', ordered: [] }],
    }),
    episode('302', '2022-01-15'),
  ]);
  const early = new MemoryEarlyStore();
  await early.put(record('Episode 300 with Andrea Jin', 'transcribed'));
  await early.put(record('Episode 301 with Andrea Jin', 'transcribed'));
  await early.put(record('Episode 302 with Andrea Jin', 'done'));
  const transcripts = new FakeTranscripts();
  for (const n of ['300', '301', '302']) {
    const slug = `Episode ${n} with Andrea Jin`;
    transcripts.saved.set(`transcripts/episode-${n}-with-andrea-jin.json`, transcriptOf(slug));
  }
  return { episodes, early, transcripts };
}

describe('exportTranscripts', () => {
  it('writes the transcribed ones not exported yet, newest first, with title and guests', async () => {
    const deps = await setup();
    const files = new Map<string, ExportedTranscript>();
    const written = await exportTranscripts({
      ...deps,
      has: (name) => name === 'episode-301-with-andrea-jin.json',
      write: async (name, exported) => void files.set(name, exported),
    });
    expect(written).toEqual(['Episode 300 with Andrea Jin']);
    expect(files.get('episode-300-with-andrea-jin.json')).toMatchObject({
      slug: 'Episode 300 with Andrea Jin',
      number: '300',
      releaseDate: '2022-01-01',
      guests: ['Andrea Jin'],
      transcript: { model: 'small.en' },
    });
  });

  it('stops at the limit', async () => {
    const deps = await setup();
    const written = await exportTranscripts(
      { ...deps, has: () => false, write: async () => {} },
      1,
    );
    expect(written).toEqual(['Episode 301 with Andrea Jin']);
  });
});

describe('importReads', () => {
  const read = (slug: string, forks = 4) => ({
    slug,
    ratings: [
      { person: ' Mike Mitchell ', forks, unit: 'forks', ordered: ['Fries'], at: '1:30:00' },
    ],
    items: [{ item: 'Fries', person: 'Mike Mitchell', verdict: 'loved', note: 'crispy' }],
    snackOrWack: [],
    scoreChanges: [],
  });

  it('stores reads as finished episodes and checks them against the wiki', async () => {
    const deps = await setup();
    const result = await importReads(
      deps,
      [{ file: 'a.json', read: read('Episode 301 with Andrea Jin') }],
      { now: NOW, pr: 7 },
    );
    expect(result).toEqual({ imported: ['Episode 301 with Andrea Jin'], skipped: [] });
    const stored = await deps.early.get('Episode 301 with Andrea Jin');
    expect(stored).toMatchObject({
      status: 'done',
      kind: 'backlog',
      ratings: [{ person: 'Mike Mitchell', forks: 4 }],
      insights: { items: [{ item: 'Fries', verdict: 'loved' }] },
      readAt: NOW.toISOString(),
      readVia: 'import',
      readsPr: 7,
      check: '1/1 found, 1 exact',
    });
    expect(stored?.taskArn).toBeUndefined();
  });

  it('never replaces a read through the API unless forced, and rejects bad files', async () => {
    const deps = await setup();
    const result = await importReads(deps, [
      { file: 'done.json', read: read('Episode 302 with Andrea Jin') },
      { file: 'unknown.json', read: read('Episode 999 with Nobody') },
      { file: 'bad.json', read: { slug: 'Episode 300 with Andrea Jin', ratings: 'four forks' } },
    ]);
    expect(result.imported).toEqual([]);
    expect(result.skipped.map((s) => s.reason)).toEqual([
      'already done',
      'no episode "Episode 999 with Nobody"',
      expect.stringContaining("doesn't fit the schema"),
    ]);

    const forced = await importReads(
      deps,
      [{ file: 'done.json', read: read('Episode 302 with Andrea Jin', 2) }],
      { force: true },
    );
    expect(forced.imported).toEqual(['Episode 302 with Andrea Jin']);
    // Without a pull request number, none is kept from an earlier import.
    expect((await deps.early.get('Episode 302 with Andrea Jin'))?.readsPr).toBeUndefined();
  });

  it('replaces an earlier outside read, adding kinds and bits', async () => {
    const deps = await setup();
    const slug = 'Episode 301 with Andrea Jin';
    await importReads(deps, [{ file: 'a.json', read: read(slug) }], { pr: 7 });
    const again = {
      ...read(slug),
      items: [{ ...read(slug).items[0]!, kind: 'side' }],
      bits: [{ name: 'Snack or Wack', note: 'gas station chips', at: '1:50:00' }],
    };
    const result = await importReads(deps, [{ file: 'a.json', read: again }], { pr: 9 });
    expect(result.imported).toEqual([slug]);
    expect(await deps.early.get(slug)).toMatchObject({
      readsPr: 9,
      insights: {
        items: [{ item: 'Fries', kind: 'side' }],
        bits: [{ name: 'Snack or Wack', at: '1:50:00' }],
      },
    });
  });
});

describe('markExported', () => {
  it('marks kept transcripts once, and nothing else', async () => {
    const early = new MemoryEarlyStore();
    await early.put(record('a', 'transcribed'));
    await early.put({ ...record('b', 'transcribed'), exportedAt: '2026-12-10T00:00:00Z' });
    await early.put(record('c', 'done'));

    expect(await markExported(early, ['a', 'b', 'c', 'missing'], NOW)).toEqual(['a']);
    expect((await early.get('a'))?.exportedAt).toBe(NOW.toISOString());
    expect((await early.get('b'))?.exportedAt).toBe('2026-12-10T00:00:00Z');
    expect((await early.get('c'))?.exportedAt).toBeUndefined();
  });
});

describe('retranscribe', () => {
  const feed = {
    episodes: async () => [
      {
        number: '300',
        title: 'Episode 300',
        releaseDate: '2022-01-01',
        audioUrl: 'https://feed/300.mp3',
        durationSeconds: 5400,
      },
      {
        number: '302',
        title: 'Episode 302',
        releaseDate: '2022-01-15',
        audioUrl: 'https://feed/302.mp3',
      },
    ],
  };

  it('queues kept episodes again with the feed’s audio and no read', async () => {
    const { episodes, early } = await setup();
    await early.put({
      ...record('Episode 302 with Andrea Jin', 'done'),
      readVia: 'import',
      exportedAt: '2026-12-10T00:00:00Z',
      ratings: [{ person: 'Nick Wiger', forks: 4, unit: 'forks', raw: '4' } as never],
    });
    const result = await retranscribe(
      { early, episodes, feed },
      ['Episode 300 with Andrea Jin', 'Episode 302 with Andrea Jin'],
      NOW,
    );
    expect(result).toEqual({
      queued: ['Episode 300 with Andrea Jin', 'Episode 302 with Andrea Jin'],
      skipped: [],
    });
    expect(await early.get('Episode 300 with Andrea Jin')).toEqual({
      slug: 'Episode 300 with Andrea Jin',
      status: 'queued',
      kind: 'backlog',
      attempts: 0,
      startedAt: NOW.toISOString(),
      audioMinutes: 90,
      audioUrl: 'https://feed/300.mp3',
    });
    const again = await early.get('Episode 302 with Andrea Jin');
    expect(again).toMatchObject({ status: 'queued', audioMinutes: 100 });
    expect(again?.ratings).toBeUndefined();
    expect(again?.exportedAt).toBeUndefined();
  });

  it('leaves busy episodes, API reads and unknown slugs alone', async () => {
    const { episodes, early } = await setup();
    await early.put(record('Episode 300 with Andrea Jin', 'transcribing'));
    await early.put({ ...record('Episode 301 with Andrea Jin', 'done'), kind: undefined });
    const result = await retranscribe(
      { early, episodes, feed },
      ['Episode 300 with Andrea Jin', 'Episode 301 with Andrea Jin', 'Nope'],
      NOW,
    );
    expect(result.queued).toEqual([]);
    expect(result.skipped.map((s) => s.reason)).toEqual([
      'already transcribing',
      'read through the API, not the back catalogue',
      'no record',
    ]);
  });
});
