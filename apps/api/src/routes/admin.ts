import { Router } from 'express';
import {
  queueEarlySchema,
  type AdminEarly,
  type AdminEarlyRecord,
  type QueueEarlyResult,
} from '@doughboys-app/shared';
import type { QueueEarly } from '../early/queue.js';
import type { EarlyRecord, EarlyStore } from '../early/types.js';
import type { EpisodeStore } from '../stores/types.js';

export interface AdminDeps {
  early: Pick<EarlyStore, 'all' | 'minutesUsed'>;
  queue: QueueEarly;
  /** The starter's settings, to show alongside what it's doing. */
  capMinutes: number;
  backlogCapMinutes: number;
  maxRunning: number;
  backlog: boolean;
  readBacklog: boolean;
  /** The private transcripts repo ("owner/repo"), when the back catalogue uses one. */
  transcriptsRepo?: string;
}

/** Failed episodes can be queued again; anything else on its way or finished can't. */
const RETRY = new Set<EarlyRecord['status']>(['transcribe_failed', 'read_failed']);

/** Only status: never the transcript, the scores or the details read from them. */
function toAdmin(record: EarlyRecord): AdminEarlyRecord {
  const read = record.status === 'done' || record.status === 'no_scores';
  return {
    slug: record.slug,
    status: record.status,
    backlog: record.kind === 'backlog',
    attempts: record.attempts,
    ...(record.rounds && { rounds: record.rounds }),
    startedAt: record.startedAt,
    audioMinutes: record.audioMinutes,
    ...(record.error && { error: record.error }),
    ...(record.readAt && { readAt: record.readAt }),
    ...(record.ratings && { scores: record.ratings.length }),
    ...(record.exportedAt && { exportedAt: record.exportedAt }),
    ...(read && { readVia: record.readVia ?? 'api' }),
    ...(record.readsPr && { readsPr: record.readsPr }),
  };
}

/**
 * The admin page's API (ADR 0027), behind `requireGroup('admins')`: where early scores and the
 * back catalogue stand, and queueing episodes for transcription.
 */
export function adminRouter(
  deps: AdminDeps | undefined,
  { episodes, clock }: { episodes: Pick<EpisodeStore, 'listEpisodes'>; clock: () => Date },
) {
  const router = Router();

  router.use((_req, res, next) => {
    if (!deps) {
      res.status(503).json({ error: 'Early scores are not set up' });
      return;
    }
    next();
  });

  router.get('/early', async (_req, res) => {
    const month = clock().toISOString().slice(0, 7);
    const [records, usedMinutes] = await Promise.all([
      deps!.early.all(),
      deps!.early.minutesUsed(month),
    ]);
    const body: AdminEarly = {
      month,
      usedMinutes,
      capMinutes: deps!.capMinutes,
      backlogCapMinutes: deps!.backlogCapMinutes,
      maxRunning: deps!.maxRunning,
      backlog: deps!.backlog,
      readBacklog: deps!.readBacklog,
      ...(deps!.transcriptsRepo && { transcriptsRepo: deps!.transcriptsRepo }),
      records: records.map(toAdmin),
    };
    res.set('Cache-Control', 'no-store').json(body);
  });

  router.post('/early/queue', async (req, res) => {
    const parsed = queueEarlySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Expected 1 to 25 episode numbers' });
      return;
    }
    const [all, records] = await Promise.all([episodes.listEpisodes(), deps!.early.all()]);
    const byNumber = new Map(
      all.filter((e) => e.series === 'main' && e.number).map((e) => [e.number!, e]),
    );
    const status = new Map(records.map((r) => [r.slug, r.status]));
    const result: QueueEarlyResult = { queued: [], skipped: [] };
    let force = false;
    for (const number of new Set(parsed.data.numbers)) {
      const episode = byNumber.get(number);
      const current = episode && status.get(episode.slug);
      if (!episode) result.skipped.push({ number, reason: 'no main-series episode' });
      else if (current && !RETRY.has(current)) {
        result.skipped.push({ number, reason: `already ${current.replace('_', ' ')}` });
      } else {
        result.queued.push(number);
        if (current) force = true;
      }
    }
    if (result.queued.length) await deps!.queue(result.queued, force);
    res.status(202).json(result);
  });

  return router;
}
