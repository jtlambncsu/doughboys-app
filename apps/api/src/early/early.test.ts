import { describe, expect, it } from 'vitest';
import type { Episode, EarlyRating } from '@doughboys-app/shared';
import type { FeedEpisode, FeedSource } from '../feed/feed.js';
import { InMemoryEpisodeStore } from '../stores/memory.js';
import { compareScores, samePerson } from './compare.js';
import { FakeAlerts, FakeRunner, MemoryEarlyStore } from './memory.js';
import { guestsFromTitle, readScores } from './read.js';
import { startTranscriptions } from './start.js';
import type { ScoreReader, Transcript } from './types.js';

const NOW = new Date('2026-11-30T16:00:00Z');

const episode = (number: string, releaseDate: string, extra: Partial<Episode> = {}): Episode => ({
  slug: `Episode ${number} with Someone`,
  title: `Episode ${number} with Someone`,
  number,
  series: 'main',
  releaseDate,
  guests: [],
  ratings: [],
  ...extra,
});

const feedItem = (number: string, minutes = 120): FeedEpisode => ({
  number,
  title: `Episode ${number} with Someone`,
  releaseDate: '2026-11-19',
  audioUrl: `https://audio.example/${number}.mp3`,
  durationSeconds: minutes * 60,
});

function setup(episodes: Episode[], feed: FeedEpisode[]) {
  const deps = {
    episodes: new InMemoryEpisodeStore(episodes),
    feed: { episodes: async () => feed } satisfies FeedSource,
    early: new MemoryEarlyStore(),
    runner: new FakeRunner(),
    alerts: new FakeAlerts(),
  };
  return deps;
}

describe('startTranscriptions', () => {
  it('queues recent unscored episodes and starts one at a time', async () => {
    const deps = setup(
      [
        episode('570', '2026-11-19'), // new, unscored: yes
        episode('569', '2026-11-12'), // new, unscored: yes, but waits its turn
        episode('568', '2026-11-05', { averageForks: 4 }), // scored by the wiki: no
        episode('500', '2025-01-01'), // old: no
      ],
      [feedItem('570', 150), feedItem('569'), feedItem('568'), feedItem('500')],
    );

    const result = await startTranscriptions(deps, { capMinutes: 2400, now: NOW });

    expect(result.queued).toEqual(['Episode 570 with Someone', 'Episode 569 with Someone']);
    expect(result.started).toEqual(['Episode 570 with Someone']);
    expect(deps.runner.jobs).toEqual([
      {
        slug: 'Episode 570 with Someone',
        audioUrl: 'https://audio.example/570.mp3',
        outputKey: 'transcripts/episode-570-with-someone.json',
      },
    ]);
    expect(await deps.early.get('Episode 570 with Someone')).toMatchObject({
      status: 'transcribing',
      attempts: 1,
      audioMinutes: 150,
    });
    expect((await deps.early.get('Episode 569 with Someone'))?.status).toBe('queued');
    expect(deps.early.usage.get('2026-11')).toBe(150);

    // An hour later the first is still running, so nothing new starts.
    const later = new Date(NOW.getTime() + 3_600_000);
    expect((await startTranscriptions(deps, { capMinutes: 2400, now: later })).started).toEqual([]);

    // Once it's done, the next one starts.
    await deps.early.put({
      ...(await deps.early.get('Episode 570 with Someone'))!,
      status: 'done',
    });
    expect((await startTranscriptions(deps, { capMinutes: 2400, now: later })).started).toEqual([
      'Episode 569 with Someone',
    ]);
  });

  it('never goes over the monthly cap, and emails when it stops', async () => {
    const deps = setup([episode('570', '2026-11-19')], [feedItem('570', 150)]);
    deps.early.usage.set('2026-11', 2300);

    const result = await startTranscriptions(deps, { capMinutes: 2400, now: NOW });

    expect(result.started).toEqual([]);
    expect(result.skipped).toEqual([
      { slug: 'Episode 570 with Someone', reason: 'monthly cap reached' },
    ]);
    expect(deps.runner.jobs).toHaveLength(0);
    expect(deps.alerts.sent[0]!.subject).toMatch(/paused for the month/);
    expect((await deps.early.get('Episode 570 with Someone'))?.status).toBe('queued');
  });

  it('gives the minutes back when a task cannot start, and tries again later', async () => {
    const deps = setup([episode('570', '2026-11-19')], [feedItem('570', 150)]);
    deps.runner.failNext = true;

    const result = await startTranscriptions(deps, { capMinutes: 2400, now: NOW });

    expect(result.skipped[0]!.reason).toMatch(/couldn't start: ECS said no/);
    expect(deps.early.usage.get('2026-11')).toBe(0);
    expect((await startTranscriptions(deps, { capMinutes: 2400, now: NOW })).started).toEqual([
      'Episode 570 with Someone',
    ]);
  });

  it('retries a lost transcription a few times, then gives up', async () => {
    const deps = setup([episode('570', '2026-11-19')], [feedItem('570')]);
    const lost = {
      slug: 'Episode 570 with Someone',
      status: 'transcribing' as const,
      startedAt: '2026-11-30T01:00:00Z', // 15 hours ago
      audioMinutes: 120,
      audioUrl: 'https://audio.example/570.mp3',
    };
    await deps.early.put({ ...lost, attempts: 1 });
    expect((await startTranscriptions(deps, { capMinutes: 2400, now: NOW })).started).toHaveLength(
      1,
    );
    expect((await deps.early.get(lost.slug))?.attempts).toBe(2);

    await deps.early.put({ ...lost, attempts: 3 });
    expect((await startTranscriptions(deps, { capMinutes: 2400, now: NOW })).started).toEqual([]);
  });

  it('starts new episodes before test-run ones queued earlier', async () => {
    const deps = setup(
      [episode('561', '2026-09-17', { averageForks: 3.05 }), episode('570', '2026-11-19')],
      [feedItem('561'), feedItem('570')],
    );
    // A test run queues 561 and starts nothing (pretend something is running).
    await deps.early.put({
      slug: 'Busy',
      status: 'transcribing',
      attempts: 1,
      startedAt: NOW.toISOString(),
      audioMinutes: 60,
    });
    await startTranscriptions(deps, { capMinutes: 2400, numbers: ['561'], now: NOW });
    await deps.early.put({ ...(await deps.early.get('Busy'))!, status: 'done' });

    const later = new Date(NOW.getTime() + 3_600_000);
    const result = await startTranscriptions(deps, { capMinutes: 2400, now: later });
    expect(result.started).toEqual(['Episode 570 with Someone']);
  });

  it('test runs queue episodes by number, even ones the wiki has scored', async () => {
    const deps = setup(
      [episode('561', '2026-09-17', { averageForks: 3.05 }), episode('560', '2026-09-10')],
      [feedItem('561'), feedItem('560')],
    );
    const result = await startTranscriptions(deps, {
      capMinutes: 2400,
      numbers: ['561', '560'],
      now: NOW,
    });
    expect(result.queued).toEqual(['Episode 561 with Someone', 'Episode 560 with Someone']);
    expect(result.started).toHaveLength(1);
  });
});

const transcript: Transcript = {
  slug: 'Episode 561 with Andrea Jin',
  model: 'small.en',
  duration: 7000,
  segments: [{ start: 6000, end: 6005, text: "I'm giving it three forks and a tine." }],
};

const reader = (ratings: EarlyRating[]): ScoreReader => ({ read: async () => ratings });

describe('readScores', () => {
  it('saves the scores and emails them', async () => {
    const deps = {
      ...setup(
        [episode('561', '2026-11-19', { slug: transcript.slug, title: transcript.slug })],
        [],
      ),
      transcripts: { get: async () => transcript },
      reader: reader([
        { person: 'Mike Mitchell', forks: 3.25, unit: 'forks', ordered: [], at: '1:40:00' },
      ]),
      now: () => NOW,
    };

    await readScores(deps, 'transcripts/x.json');

    expect(await deps.early.get(transcript.slug)).toMatchObject({
      status: 'done',
      ratings: [{ person: 'Mike Mitchell', forks: 3.25 }],
      readAt: NOW.toISOString(),
    });
    expect(deps.alerts.sent[0]!.message).toContain(
      'Mike Mitchell: 3.25 (3 forks, 1 tine) at 1:40:00',
    );
  });

  it('compares with the wiki on test runs', async () => {
    const wiki = episode('561', '2026-09-17', {
      slug: transcript.slug,
      title: transcript.slug,
      ratings: [
        { person: 'Nick Wiger', forks: 3, unit: 'forks', raw: '3 forks', ordered: [] },
        { person: 'Mike Mitchell', forks: 3.25, unit: 'forks', raw: '3.25 forks', ordered: [] },
        { person: 'Andrea Jin', forks: 2, unit: 'forks', raw: '2 forks', ordered: [] },
      ],
    });
    const deps = {
      ...setup([wiki], []),
      transcripts: { get: async () => transcript },
      reader: reader([
        { person: 'Nick Wiger', forks: 3, unit: 'forks', ordered: [] },
        { person: 'Mitch', forks: 3.5, unit: 'forks', ordered: [] },
      ]),
    };

    await readScores(deps, 'transcripts/x.json');

    expect((await deps.early.get(transcript.slug))?.check).toBe('2/3 found, 1 exact');
    expect(deps.alerts.sent[0]!.subject).toBe('Doughboys App early scores test: 1/3 exact');
    expect(deps.alerts.sent[0]!.message).toContain('✗ Andrea Jin: wiki 2, not found in the audio');
  });

  it('records episodes with no scores', async () => {
    const deps = {
      ...setup(
        [episode('561', '2026-11-19', { slug: transcript.slug, title: transcript.slug })],
        [],
      ),
      transcripts: { get: async () => transcript },
      reader: reader([]),
    };
    await readScores(deps, 'k');
    expect((await deps.early.get(transcript.slug))?.status).toBe('no_scores');
  });
});

describe('helpers', () => {
  it('reads guests from a title', () => {
    expect(guestsFromTitle('Skywalker Grill with Griffin Newman and Connor Ratliff')).toEqual([
      'Griffin Newman',
      'Connor Ratliff',
    ]);
    expect(guestsFromTitle('Chimmelier with John Early, Claudia O’Doherty, and Pat Regan')).toEqual(
      ['John Early', 'Claudia O’Doherty', 'Pat Regan'],
    );
    expect(guestsFromTitle('Kills Draft')).toEqual([]);
  });

  it('matches people by nickname, first or last name', () => {
    expect(samePerson('Mitch', 'Mike Mitchell')).toBe(true);
    expect(samePerson('Nick', 'Nick Wiger')).toBe(true);
    expect(samePerson('Andrea Jin', 'Andrea Jin')).toBe(true);
    expect(samePerson('Emma Erdbrink', 'Amelia Marino')).toBe(false);
  });

  it('counts exact matches only', () => {
    const result = compareScores(
      [{ person: 'Nick Wiger', forks: 3, unit: 'forks', raw: '', ordered: [] }],
      [{ person: 'Nick Wiger', forks: 3.25, unit: 'forks', ordered: [] }],
    );
    expect(result).toMatchObject({ total: 1, found: 1, exact: 0 });
  });
});
