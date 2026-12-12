import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Episode } from '@doughboys-app/shared';
import { createApp } from '../app.js';
import { groupsFromApiGateway, type ResolveGroups, type ResolveUser } from '../auth.js';
import { MemoryEarlyStore } from '../early/memory.js';
import type { EarlyRecord } from '../early/types.js';
import { InMemoryEpisodeStore } from '../stores/memory.js';
import type { AdminDeps } from './admin.js';

/** Tests say who's signed in, and their groups, with headers; in AWS it's the Cognito token. */
const fromHeader: ResolveUser = (req) => req.header('x-test-user') || undefined;
const groupsFromHeader: ResolveGroups = (req) =>
  (req.header('x-test-groups') ?? '').split(',').filter(Boolean);

const episode = (number: string, overrides: Partial<Episode> = {}): Episode => ({
  slug: `Episode ${number}`,
  title: `Episode ${number}`,
  number,
  series: 'main',
  guests: [],
  ratings: [],
  wikiUrl: `https://doughboys.fandom.com/wiki/Episode_${number}`,
  ...overrides,
});

const record = (slug: string, overrides: Partial<EarlyRecord> = {}): EarlyRecord => ({
  slug,
  status: 'queued',
  attempts: 0,
  startedAt: '2026-12-11T20:57:00Z',
  audioMinutes: 60,
  ...overrides,
});

let early: MemoryEarlyStore;
let queued: { numbers: string[]; force: boolean }[];
let app: ReturnType<typeof createApp>;

function makeApp(admin: AdminDeps | undefined = undefined) {
  return createApp({
    store: new InMemoryEpisodeStore([
      episode('1'),
      episode('2'),
      episode('3'),
      episode('4'),
      episode('9', { series: 'double' }),
    ]),
    resolveUser: fromHeader,
    resolveGroups: groupsFromHeader,
    admin,
    clock: () => new Date('2026-12-11T22:00:00Z'),
  });
}

beforeEach(() => {
  early = new MemoryEarlyStore();
  queued = [];
  app = makeApp({
    early,
    queue: async (numbers, force) => void queued.push({ numbers, force }),
    capMinutes: 52 * 60,
    backlogCapMinutes: 40 * 60,
    maxRunning: 1,
    backlog: true,
    readBacklog: false,
    transcriptsRepo: 'owner/transcripts',
  });
});

const asAdmin = (req: request.Test) =>
  req.set('x-test-user', 'josh').set('x-test-groups', 'admins');

describe('the admin API (ADR 0027)', () => {
  it('is only for signed-in members of the admins group', async () => {
    await request(app).get('/api/admin/early').expect(401);
    await request(app).get('/api/admin/early').set('x-test-user', 'fan').expect(403);
    await request(app)
      .get('/api/admin/early')
      .set('x-test-user', 'fan')
      .set('x-test-groups', 'others')
      .expect(403);
    await asAdmin(request(app).get('/api/admin/early')).expect(200);
  });

  it('says so when early scores are not set up', async () => {
    await asAdmin(request(makeApp()).get('/api/admin/early')).expect(503);
  });

  it('shows the month, the settings and each episode’s status, never what was read', async () => {
    await early.claimMinutes('2026-12', 90, 1000);
    await early.put(record('Episode 1', { status: 'transcribing', kind: 'backlog', attempts: 1 }));
    await early.put(
      record('Episode 2', {
        status: 'transcribed',
        kind: 'backlog',
        exportedAt: '2026-12-11T22:47:00Z',
      }),
    );
    await early.put(
      record('Episode 3', {
        status: 'done',
        kind: 'backlog',
        readAt: '2026-12-12T01:00:00Z',
        readVia: 'import',
        readsPr: 4,
        ratings: [{ person: 'Nick Wiger', forks: 4, unit: 'forks', ordered: [], at: '1:00:00' }],
        insights: { items: [], snackOrWack: [], scoreChanges: [] },
      }),
    );
    await early.put(record('Episode 4', { status: 'no_scores', readAt: '2026-12-01T00:00:00Z' }));

    const { body, headers } = await asAdmin(request(app).get('/api/admin/early')).expect(200);
    expect(headers['cache-control']).toBe('no-store');
    expect(body).toMatchObject({
      month: '2026-12',
      usedMinutes: 90,
      capMinutes: 3120,
      backlogCapMinutes: 2400,
      maxRunning: 1,
      backlog: true,
      readBacklog: false,
      transcriptsRepo: 'owner/transcripts',
    });
    const bySlug = Object.fromEntries((body.records as { slug: string }[]).map((r) => [r.slug, r]));
    expect(bySlug['Episode 1']).toMatchObject({ status: 'transcribing', backlog: true });
    expect(bySlug['Episode 2']).toMatchObject({ exportedAt: '2026-12-11T22:47:00Z' });
    expect(bySlug['Episode 3']).toMatchObject({ scores: 1, readVia: 'import', readsPr: 4 });
    expect(bySlug['Episode 4']).toMatchObject({ readVia: 'api', backlog: false });
    expect(JSON.stringify(body)).not.toMatch(/ratings|insights|Nick Wiger/);
  });

  it('queues episodes not started yet, and failed ones again', async () => {
    await early.put(record('Episode 2', { status: 'transcribe_failed' }));
    await early.put(record('Episode 3', { status: 'done' }));

    const { body } = await asAdmin(
      request(app)
        .post('/api/admin/early/queue')
        .send({ numbers: ['1', '2', '3', '9', '1'] }),
    ).expect(202);

    expect(body).toEqual({
      queued: ['1', '2'],
      skipped: [
        { number: '3', reason: 'already done' },
        { number: '9', reason: 'no main-series episode' },
      ],
    });
    expect(queued).toEqual([{ numbers: ['1', '2'], force: true }]);
  });

  it('only forces when a failed episode is among them', async () => {
    await asAdmin(
      request(app)
        .post('/api/admin/early/queue')
        .send({ numbers: ['4'] }),
    ).expect(202);
    expect(queued).toEqual([{ numbers: ['4'], force: false }]);
  });

  it('turns away a bad request', async () => {
    await asAdmin(request(app).post('/api/admin/early/queue').send({ numbers: [] })).expect(400);
    await asAdmin(
      request(app)
        .post('/api/admin/early/queue')
        .send({ numbers: Array.from({ length: 26 }, (_, i) => String(i)) }),
    ).expect(400);
    expect(queued).toEqual([]);
  });
});

describe('groupsFromApiGateway', () => {
  const req = (claim: unknown) =>
    ({
      lambdaEvent: {
        requestContext: { authorizer: { jwt: { claims: { 'cognito:groups': claim } } } },
      },
    }) as never;

  it('reads API Gateway’s one-string list and a real list', () => {
    expect(groupsFromApiGateway(req('[admins other]'))).toEqual(['admins', 'other']);
    expect(groupsFromApiGateway(req(['admins']))).toEqual(['admins']);
    expect(groupsFromApiGateway(req(undefined))).toEqual([]);
  });
});
