import { describe, expect, it, vi } from 'vitest';
import type { Episode, EarlyRating } from '@doughboys-app/shared';
import type { FeedEpisode, FeedSource } from '../feed/feed.js';
import { InMemoryEpisodeStore } from '../stores/memory.js';
import { compareScores, samePerson } from './compare.js';
import {
  FakeAlerts,
  FakeReadTrigger,
  FakeRunner,
  FakeTranscripts,
  MemoryEarlyStore,
} from './memory.js';
import { guestsFromTitle, readScores, readScoresOrRecordFailure } from './read.js';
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
    feed: { episodes: async () => feed } as FeedSource,
    early: new MemoryEarlyStore(),
    runner: new FakeRunner(),
    alerts: new FakeAlerts(),
    transcripts: new FakeTranscripts(),
    reader: new FakeReadTrigger(),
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
        capacity: 'spot',
      },
    ]);
    expect(await deps.early.get('Episode 570 with Someone')).toMatchObject({
      status: 'transcribing',
      attempts: 1,
      audioMinutes: 150,
      taskArn: 'task-1',
      claimedMonth: '2026-11',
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

    // The later runs that hour, 5 minutes apart, don't email again.
    await startTranscriptions(deps, { capMinutes: 2400, now: new Date('2026-11-30T16:07:00Z') });
    expect(deps.alerts.sent).toHaveLength(1);
  });

  it('notices a Spot task that never started: minutes back, retried now on regular capacity', async () => {
    const deps = setup([episode('570', '2026-11-19')], [feedItem('570', 150)]);
    await startTranscriptions(deps, { capMinutes: 2400, now: NOW });
    deps.runner.states.set('task-1', { stopped: true, started: false, reason: 'SpotInterruption' });

    const soon = new Date(NOW.getTime() + 3_600_000); // the next hourly run
    const result = await startTranscriptions(deps, { capMinutes: 2400, now: soon });

    expect(result.lost).toEqual(['Episode 570 with Someone']);
    expect(result.started).toEqual(['Episode 570 with Someone']);
    expect(deps.runner.jobs.at(-1)!.capacity).toBe('regular');
    expect(deps.early.usage.get('2026-11')).toBe(150); // given back, then claimed again
    expect(await deps.early.get('Episode 570 with Someone')).toMatchObject({
      status: 'transcribing',
      attempts: 2,
      taskArn: 'task-2',
      error: 'Transcription stopped early: SpotInterruption',
    });
  });

  it('retries a task that died partway without giving its minutes back', async () => {
    const deps = setup([episode('570', '2026-11-19')], [feedItem('570', 150)]);
    await startTranscriptions(deps, { capMinutes: 2400, now: NOW });
    deps.runner.states.set('task-1', { stopped: true, started: true, reason: 'OutOfMemoryError' });

    await startTranscriptions(deps, { capMinutes: 2400, now: new Date(NOW.getTime() + 3_600_000) });

    expect(deps.runner.jobs.at(-1)!.capacity).toBe('spot'); // not a Spot problem
    expect(deps.early.usage.get('2026-11')).toBe(300); // the first run's time was spent
  });

  it('leaves a task that finished alone (its transcript is being read)', async () => {
    const deps = setup([episode('570', '2026-11-19')], [feedItem('570', 150)]);
    await startTranscriptions(deps, { capMinutes: 2400, now: NOW });
    deps.runner.states.set('task-1', { stopped: true, started: true, reason: 'exit code 0' });
    deps.transcripts.saved.set('transcripts/episode-570-with-someone.json', {
      slug: 'Episode 570 with Someone',
      model: 'small.en',
      duration: 9000,
      segments: [],
    });

    const result = await startTranscriptions(deps, {
      capMinutes: 2400,
      now: new Date(NOW.getTime() + 3_600_000),
    });

    expect(result.lost).toEqual([]);
    expect(deps.runner.jobs).toHaveLength(1);
  });

  it('keeps a reserve for new episodes that test runs cannot use', async () => {
    const deps = setup(
      [
        episode('570', '2026-11-19'), // new
        episode('500', '2025-01-01', { averageForks: 4 }), // test run
      ],
      [feedItem('570', 150), feedItem('500', 150)],
    );
    // 2,300 of 3,120 used; test runs stop at 2,400, new episodes at 3,120.
    deps.early.usage.set('2026-11', 2300);
    const options = { capMinutes: 3120, reserveMinutes: 720, maxRunning: 2 };

    const test = await startTranscriptions(deps, { ...options, numbers: ['500'], now: NOW });
    expect(test.started).toEqual([]);
    expect(test.skipped).toContainEqual({
      slug: 'Episode 500 with Someone',
      reason: 'monthly cap reached',
    });

    const fresh = await startTranscriptions(deps, { ...options, now: NOW });
    expect(fresh.started).toEqual(['Episode 570 with Someone']);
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
    expect(await deps.early.get(lost.slug)).toMatchObject({ status: 'transcribe_failed' });
    expect(deps.alerts.sent.at(-1)!.subject).toBe(
      'Doughboys App: early scores gave up on an episode',
    );

    // The next run gives it one more round, on regular capacity.
    const retry = await startTranscriptions(deps, { capMinutes: 2400, now: NOW });
    expect(retry.retried).toEqual([lost.slug]);
    expect(retry.started).toEqual([lost.slug]);
    expect(await deps.early.get(lost.slug)).toMatchObject({
      status: 'transcribing',
      attempts: 1,
      rounds: 2,
      capacity: 'regular',
    });

    // After that round, it's failed for good.
    await deps.early.put({ ...lost, attempts: 3, rounds: 2 });
    expect((await startTranscriptions(deps, { capMinutes: 2400, now: NOW })).started).toEqual([]);
    expect((await startTranscriptions(deps, { capMinutes: 2400, now: NOW })).retried).toEqual([]);
    expect(await deps.early.get(lost.slug)).toMatchObject({ status: 'transcribe_failed' });
    expect(deps.alerts.sent.at(-1)!.message).toContain('(for good)');

    // After a fix, a forced test run queues it again.
    const forced = await startTranscriptions(deps, {
      capMinutes: 2400,
      numbers: ['570'],
      force: true,
      now: NOW,
    });
    expect(forced.queued).toEqual([lost.slug]);
    expect(forced.started).toEqual([lost.slug]);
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

  it('reads a saved transcript again instead of transcribing again', async () => {
    const deps = setup([episode('570', '2026-11-19')], [feedItem('570')]);
    const slug = 'Episode 570 with Someone';
    await deps.early.put({
      slug,
      status: 'transcribing',
      attempts: 1,
      startedAt: '2026-11-30T01:00:00Z', // lost: 15 hours ago
      audioMinutes: 120,
      audioUrl: 'https://audio.example/570.mp3',
    });
    deps.transcripts.saved.set('transcripts/episode-570-with-someone.json', {
      slug,
      model: 'small.en',
      duration: 7200,
      segments: [],
    });

    const result = await startTranscriptions(deps, { capMinutes: 2400, now: NOW });

    expect(result.reread).toEqual([slug]);
    expect(result.started).toEqual([]);
    expect(deps.reader.slugs).toEqual([slug]);
    expect(await deps.early.get(slug)).toMatchObject({ status: 'reading', readAttempts: 1 });
    expect(deps.early.usage.get('2026-11')).toBeUndefined();

    // A failed read is retried once more, then left alone.
    await deps.early.put({ ...(await deps.early.get(slug))!, status: 'read_failed' });
    await startTranscriptions(deps, { capMinutes: 2400, now: NOW });
    await deps.early.put({ ...(await deps.early.get(slug))!, status: 'read_failed' });
    expect((await startTranscriptions(deps, { capMinutes: 2400, now: NOW })).reread).toEqual([]);
    expect(deps.reader.slugs).toHaveLength(2);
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
  segments: [
    // About an episode's worth of chatter (the reader skips near-empty transcripts).
    ...Array.from({ length: 250 }, (_, i) => ({
      start: i * 20,
      end: i * 20 + 5,
      text: 'we talk about food here',
    })),
    { start: 6000, end: 6005, text: "I'm giving it three forks and a tine." },
  ],
};

const NO_INSIGHTS = { items: [], snackOrWack: [], scoreChanges: [] };
const reader = (ratings: EarlyRating[], insights = NO_INSIGHTS): ScoreReader => ({
  read: async () => ({ ratings, insights }),
});

describe('readScores', () => {
  it('saves the scores and emails them', async () => {
    const deps = {
      ...setup(
        [episode('561', '2026-11-19', { slug: transcript.slug, title: transcript.slug })],
        [],
      ),
      transcripts: { get: async () => transcript, exists: async () => true },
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
      transcripts: { get: async () => transcript, exists: async () => true },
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
      transcripts: { get: async () => transcript, exists: async () => true },
      reader: reader([]),
    };
    await readScores(deps, 'k');
    expect((await deps.early.get(transcript.slug))?.status).toBe('no_scores');
  });
});

describe('readScoresOrRecordFailure', () => {
  it('records the error and emails it, instead of leaving the episode "in progress"', async () => {
    const deps = {
      ...setup(
        [episode('561', '2026-11-19', { slug: transcript.slug, title: transcript.slug })],
        [],
      ),
      transcripts: { get: async () => transcript, exists: async () => true },
      reader: {
        read: async () => {
          throw new Error('No scores read (stop reason: max_tokens)');
        },
      },
    };
    await deps.early.put({
      slug: transcript.slug,
      status: 'reading',
      attempts: 1,
      readAttempts: 1,
      startedAt: NOW.toISOString(),
      audioMinutes: 117,
    });

    const result = await readScoresOrRecordFailure(
      deps,
      'transcripts/episode-561-with-andrea-jin.json',
    );

    expect(result).toMatchObject({ error: 'No scores read (stop reason: max_tokens)' });
    expect(await deps.early.get(transcript.slug)).toMatchObject({
      status: 'read_failed',
      error: 'No scores read (stop reason: max_tokens)',
    });
    expect(deps.alerts.sent[0]!.subject).toBe(
      'Doughboys App early scores failed: Episode 561 with Andrea Jin',
    );
    expect(deps.alerts.sent[0]!.message).toContain('try reading it once more');
  });
});

describe('near-empty transcripts', () => {
  it('are not sent to Claude, and the reason is recorded', async () => {
    let asked = false;
    const deps = {
      ...setup(
        [episode('561', '2026-11-19', { slug: transcript.slug, title: transcript.slug })],
        [],
      ),
      transcripts: {
        get: async () => ({
          ...transcript,
          duration: 30,
          segments: [{ start: 0, end: 5, text: 'Not found' }],
        }),
        exists: async () => true,
      },
      reader: {
        read: async () => {
          asked = true;
          return { ratings: [], insights: NO_INSIGHTS };
        },
      },
    };
    await deps.early.put({
      slug: transcript.slug,
      status: 'reading',
      attempts: 1,
      startedAt: NOW.toISOString(),
      audioMinutes: 117,
    });

    const result = await readScoresOrRecordFailure(
      deps,
      'transcripts/episode-561-with-andrea-jin.json',
    );

    expect(asked).toBe(false);
    expect(result).toMatchObject({
      error: expect.stringMatching(/only 2 words .*probably not the episode/),
    });
    expect((await deps.early.get(transcript.slug))?.status).toBe('read_failed');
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

describe('the back catalogue (ADR 0026)', () => {
  const catalogue = () =>
    setup(
      [
        episode('570', '2026-11-19'), // new, unscored
        episode('400', '2023-01-01', { averageForks: 3 }),
        episode('450', '2024-01-01', { averageForks: 4 }),
        episode('100', '2017-01-01'), // old and never scored by the wiki: still back catalogue
        episode('99', '2016-12-01', { series: 'double' }), // not the main show
      ],
      [feedItem('570'), feedItem('450', 90), feedItem('400', 60), feedItem('100', 60)],
    );

  it('is only queued when switched on', async () => {
    const deps = catalogue();
    const result = await startTranscriptions(deps, { capMinutes: 6000, maxRunning: 4, now: NOW });
    expect(result.queued).toEqual(['Episode 570 with Someone']);
  });

  it('queues every past main-show episode, after new ones, newest first', async () => {
    const deps = catalogue();
    const result = await startTranscriptions(deps, {
      capMinutes: 6000,
      maxRunning: 3,
      backlog: true,
      now: NOW,
    });
    expect(result.queued).toHaveLength(4);
    expect(result.started).toEqual([
      'Episode 570 with Someone',
      'Episode 450 with Someone',
      'Episode 400 with Someone',
    ]);
    expect((await deps.early.get('Episode 570 with Someone'))?.kind).toBeUndefined();
    expect(await deps.early.get('Episode 100 with Someone')).toMatchObject({
      status: 'queued',
      kind: 'backlog',
    });
  });

  it("finds an old episode's audio by its title when the feed gives it no number", async () => {
    const deps = setup(
      [
        episode('120', '2017-05-11', {
          slug: "Carl's Jr. 2 with Someone",
          title: "Carl's Jr. 2 with Someone",
        }),
        episode('119', '2017-05-04'), // nothing in the feed by number or title
      ],
      [],
    );
    deps.feed.audio = async () => [
      {
        number: '',
        title: 'Carl’s Jr. 2 with Someone',
        releaseDate: '2017-05-11',
        audioUrl: 'https://audio.example/carls.mp3',
        durationSeconds: 90 * 60,
      },
      // A Doughboys Double with no number doesn't match a main-show title.
      {
        number: '',
        title: 'DD11 - Episode 119 with Someone',
        releaseDate: '2017-05-15',
        audioUrl: 'https://audio.example/dd11.mp3',
      },
    ];
    const result = await startTranscriptions(deps, {
      capMinutes: 6000,
      backlog: true,
      now: NOW,
    });
    expect(result.started).toEqual(["Carl's Jr. 2 with Someone"]);
    expect(await deps.early.get("Carl's Jr. 2 with Someone")).toMatchObject({
      audioUrl: 'https://audio.example/carls.mp3',
      audioMinutes: 90,
      kind: 'backlog',
    });
    expect(result.skipped).toContainEqual({
      slug: 'Episode 119 with Someone',
      reason: 'no audio in the feed',
    });
  });

  it('stays back catalogue when a failed one is queued again by number', async () => {
    const deps = catalogue();
    await deps.early.put({
      slug: 'Episode 100 with Someone',
      status: 'transcribe_failed',
      kind: 'backlog',
      attempts: 3,
      rounds: 2,
      capacity: 'regular',
      startedAt: '2026-11-29T00:00:00Z',
      audioMinutes: 60,
    });
    const result = await startTranscriptions(deps, {
      capMinutes: 6000,
      numbers: ['100'],
      force: true,
      now: NOW,
    });
    expect(result.started).toEqual(['Episode 100 with Someone']);
    expect(await deps.early.get('Episode 100 with Someone')).toMatchObject({
      kind: 'backlog',
      capacity: 'regular',
    });
  });

  it('leaves the reserve for new episodes', async () => {
    const deps = catalogue();
    const result = await startTranscriptions(deps, {
      capMinutes: 330,
      reserveMinutes: 120,
      maxRunning: 4,
      backlog: true,
      now: NOW,
    });
    // The back catalogue stops at 210 minutes, counting the new episode's 120: 450 (90) fits,
    // 400 (60) doesn't.
    expect(result.started).toEqual(['Episode 570 with Someone', 'Episode 450 with Someone']);
  });

  const backlogDeps = (readBacklog?: boolean) => {
    const deps = {
      ...setup(
        [episode('561', '2020-11-19', { slug: transcript.slug, title: transcript.slug })],
        [],
      ),
      transcripts: { get: async () => transcript, exists: async () => true },
      reader: reader([
        { person: 'Mike Mitchell', forks: 3.25, unit: 'forks', ordered: [], at: '1:40:00' },
      ]),
      now: () => NOW,
      ...(readBacklog !== undefined && { readBacklog }),
    };
    void deps.early.put({
      slug: transcript.slug,
      status: 'transcribing',
      kind: 'backlog',
      attempts: 1,
      startedAt: NOW.toISOString(),
      audioMinutes: 117,
    });
    return deps;
  };

  it('keeps back-catalogue transcripts for reading elsewhere, without Claude or an email', async () => {
    const deps = backlogDeps();
    const read = vi.spyOn(deps.reader, 'read');
    expect(await readScores(deps, 'transcripts/x.json')).toEqual({
      slug: transcript.slug,
      transcribed: true,
    });
    expect(read).not.toHaveBeenCalled();
    expect(deps.alerts.sent).toEqual([]);
    expect((await deps.early.get(transcript.slug))?.status).toBe('transcribed');
  });

  it('reads them through the API only when asked to', async () => {
    const deps = backlogDeps(true);
    await readScores(deps, 'transcripts/x.json');
    expect((await deps.early.get(transcript.slug))?.status).toBe('done');
  });
});
