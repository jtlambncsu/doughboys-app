import express, { type ErrorRequestHandler } from 'express';
import cors from 'cors';
import {
  ADMIN_GROUP,
  noGroups,
  noUser,
  requireGroup,
  requireUser,
  type ResolveGroups,
  type ResolveUser,
} from './auth.js';
import { createCatalog } from './catalog.js';
import type { EarlyStore } from './early/types.js';
import { InMemoryDraftStore } from './drafts/memory.js';
import type { DraftStore } from './drafts/types.js';
import { InMemoryTournamentStore } from './tournaments/memory.js';
import type { TournamentStore } from './tournaments/types.js';
import { InMemoryChainStore } from './chains/memory.js';
import type { ChainStore } from './chains/types.js';
import {
  FakeAccountDirectory,
  FakeReportNotifier,
  InMemoryProfileStore,
  InMemoryRatingStore,
  InMemoryReportStore,
} from './fans/memory.js';
import type {
  AccountDirectory,
  ProfileStore,
  RatingStore,
  ReportNotifier,
  ReportStore,
} from './fans/types.js';
import { adminRouter, type AdminDeps } from './routes/admin.js';
import { episodesRouter } from './routes/episodes.js';
import { fansRouter } from './routes/fans.js';
import { InMemoryEpisodeStore } from './stores/memory.js';
import type { EpisodeStore } from './stores/types.js';

export interface AppDeps {
  store?: EpisodeStore;
  /** Chain categories and websites, from the import's classification. */
  chainStore?: ChainStore;
  ratingStore?: RatingStore;
  profileStore?: ProfileStore;
  accounts?: AccountDirectory;
  reportStore?: ReportStore;
  /** Emails the owner about reports. */
  notifier?: ReportNotifier;
  /** Who's signed in. Defaults to nobody, so a misconfigured app fails closed. */
  resolveUser?: ResolveUser;
  /** The caller's Cognito groups; the admin API needs `admins`. Defaults to none. */
  resolveGroups?: ResolveGroups;
  /** The admin page's view of early scores and its queue (ADR 0027). Omit: 503. */
  admin?: AdminDeps;
  /** Origins allowed to call the API from a browser. Omit to allow any origin. */
  allowedOrigins?: string[];
  /**
   * Early scores from episode audio (ADR 0016). Only given when they're switched on for the
   * public (EARLY_SCORES_PUBLIC); without it, episodes are served as the wiki has them.
   */
  earlyScores?: EarlyStore;
  /** Show early scores from the store above (default true when it's given). */
  showEarlyScores?: boolean;
  /** Show the extra details read from the audio (ADR 0019). Off until reviewed. */
  showAudioInsights?: boolean;
  /** Tournament results read from the wiki (ADR 0017). */
  tournamentStore?: TournamentStore;
  /** Draft boards read from the wiki (ADR 0021). */
  draftStore?: DraftStore;
  /** How long to reuse the episode list. Tests pass 0. */
  cacheMs?: number;
  clock?: () => Date;
}

export function createApp({
  store = new InMemoryEpisodeStore(),
  chainStore = new InMemoryChainStore(),
  ratingStore = new InMemoryRatingStore(),
  profileStore = new InMemoryProfileStore(),
  accounts = new FakeAccountDirectory(),
  reportStore = new InMemoryReportStore(),
  notifier = new FakeReportNotifier(),
  resolveUser = noUser,
  resolveGroups = noGroups,
  admin,
  allowedOrigins,
  earlyScores,
  showEarlyScores = true,
  showAudioInsights = false,
  tournamentStore = new InMemoryTournamentStore(),
  draftStore = new InMemoryDraftStore(),
  cacheMs = 5 * 60 * 1000,
  clock = () => new Date(),
}: AppDeps = {}) {
  const app = express();

  app.disable('x-powered-by');
  app.use(cors({ origin: allowedOrigins ?? '*' }));
  app.use(express.json({ limit: '20kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  const catalog = createCatalog(
    store,
    chainStore,
    ratingStore,
    cacheMs,
    earlyScores,
    tournamentStore,
    draftStore,
  );
  app.use('/api', episodesRouter(store, catalog, { showEarlyScores, showAudioInsights }));
  app.use(
    '/api',
    fansRouter({
      catalog,
      ratings: ratingStore,
      profiles: profileStore,
      accounts,
      reports: reportStore,
      notifier,
      resolveUser,
      clock,
    }),
  );

  // Only for members of the Cognito "admins" group (ADR 0027).
  app.use(
    '/api/admin',
    requireUser(resolveUser),
    requireGroup(ADMIN_GROUP, resolveGroups),
    adminRouter(admin, { episodes: store, clock }),
  );

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
    // Malformed JSON bodies are the client's fault, not a server error.
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: 'Invalid JSON' });
      return;
    }
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  };
  app.use(errorHandler);

  return app;
}
