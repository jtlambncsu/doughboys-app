import { readFileSync } from 'node:fs';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import type { DraftReading, Episode } from '@doughboys-app/shared';
import { createApp } from '../app.js';
import { InMemoryEpisodeStore } from '../stores/memory.js';
import type { WikiPage, WikiSource } from '../wiki/client.js';
import { importFromWiki } from '../wiki/import.js';
import { buildDrafts } from './build.js';
import { InMemoryDraftStore } from './memory.js';
import { readDraftPages } from './read.js';
import type { DraftReader, StoredDraft } from './types.js';

const fixture = (name: string) =>
  readFileSync(new URL(`../wiki/fixtures/${name}`, import.meta.url), 'utf8');

const cookies: DraftReading = {
  hasDraft: true,
  topic: 'Cookies',
  format: 'Snake draft, six rounds',
  drafters: [
    {
      person: 'Nick Wiger',
      picks: [
        { round: 2, item: 'Golden Oreo', note: null },
        { round: 1, item: 'peanut butter cookies', note: null },
      ],
    },
    {
      person: 'Mike Mitchell',
      picks: [{ round: 1, item: 'warm chocolate chip cookie', note: null }],
    },
  ],
  winner: null,
  summary: 'They built a tray of cookies.',
};

const episode = (slug: string, extra: Partial<Episode> = {}): Episode => ({
  slug,
  title: slug,
  series: 'double',
  releaseDate: '2023-01-17',
  guests: [],
  ratings: [],
  ...extra,
});

const stored = (slug: string, reading: DraftReading): StoredDraft => ({
  slug,
  textHash: 'h',
  reading,
  readAt: '2026-12-03T00:00:00Z',
});

class FakeReader implements DraftReader {
  readonly titles: string[] = [];
  constructor(private readonly reading: DraftReading = cookies) {}
  async read({ title }: { title: string }) {
    this.titles.push(title);
    return this.reading;
  }
}

class FakeWiki implements WikiSource {
  constructor(private readonly pages: WikiPage[]) {}
  async *episodePages() {
    yield* this.pages;
  }
  async page() {
    return undefined;
  }
}

describe('reading drafts at import (ADR 0021)', () => {
  it('has Claude read pages tagged as drafts, and only those', async () => {
    const reader = new FakeReader();
    const draftStore = new InMemoryDraftStore();
    const result = await importFromWiki(
      new FakeWiki([
        { title: 'Cookie Draft with Christine Nangle', wikitext: fixture('cookie-draft.wiki') },
        { title: 'IHOP with Alison Agosti', wikitext: fixture('ihop.wiki') },
      ]),
      new InMemoryEpisodeStore(),
      undefined,
      undefined,
      undefined,
      { store: draftStore, reader },
    );
    expect(reader.titles).toEqual(['Cookie Draft with Christine Nangle']);
    expect(result.drafts).toEqual({ read: 1, failed: 0, waiting: 0 });
    expect((await draftStore.all())[0]).toMatchObject({
      slug: 'Cookie Draft with Christine Nangle',
      reading: { topic: 'Cookies' },
    });
  });

  it('reads a page again only when its text changes, and survives a failure', async () => {
    const store = new InMemoryDraftStore();
    const page = { slug: 'A', title: 'A', wikitext: 'draft board' };
    const reader = new FakeReader();
    await readDraftPages({ store, reader }, [page]);
    await readDraftPages({ store, reader }, [page]);
    expect(reader.titles).toEqual(['A']);
    await readDraftPages({ store, reader }, [{ ...page, wikitext: 'draft board, edited' }]);
    expect(reader.titles).toEqual(['A', 'A']);

    const broken: DraftReader = {
      read: async () => {
        throw new Error('overloaded');
      },
    };
    expect(await readDraftPages({ store, reader: broken }, [{ ...page, slug: 'B' }])).toEqual({
      read: 0,
      failed: 1,
      waiting: 0,
    });
  });
});

describe('buildDrafts', () => {
  it('orders picks by round, drafts newest first, and drops pages without a board', () => {
    const drafts = buildDrafts(
      [
        episode('Cookie Draft'),
        episode('Ocean Draft', { releaseDate: '2022-08-23' }),
        episode('Mentions a draft'),
      ],
      [
        stored('Ocean Draft', { ...cookies, topic: 'The ocean' }),
        stored('Cookie Draft', cookies),
        stored('Mentions a draft', { ...cookies, hasDraft: false }),
        stored('Not an episode anymore', cookies),
      ],
    );
    expect(drafts.map((d) => d.topic)).toEqual(['Cookies', 'The ocean']);
    expect(drafts[0]!.board[0]!.picks.map((p) => p.item)).toEqual([
      'peanut butter cookies',
      'Golden Oreo',
    ]);
    expect(drafts[0]).toMatchObject({ id: 'cookie-draft', format: 'Snake draft, six rounds' });
    expect(drafts[0]).not.toHaveProperty('winner');
  });
});

describe('drafts API', () => {
  const slug = 'Red, White, and Purple: Fireworks Draft';
  const app = createApp({
    store: new InMemoryEpisodeStore([episode(slug)]),
    draftStore: new InMemoryDraftStore([
      stored(slug, { ...cookies, topic: 'Fireworks', winner: 'Mike Mitchell' }),
    ]),
    cacheMs: 0,
  });

  it('lists drafts without their boards, and serves one by id', async () => {
    const list = await request(app).get('/api/drafts').expect(200);
    expect(list.body).toEqual([
      {
        id: 'red-white-and-purple-fireworks-draft',
        episode: { slug, title: slug, series: 'double', releaseDate: '2023-01-17' },
        topic: 'Fireworks',
        drafters: ['Nick Wiger', 'Mike Mitchell'],
        winner: 'Mike Mitchell',
      },
    ]);
    const one = await request(app).get('/api/drafts/red-white-and-purple-fireworks-draft');
    expect(one.status).toBe(200);
    expect(one.body.board).toHaveLength(2);
    await request(app).get('/api/drafts/nope').expect(404);
  });

  it('links the episode to its draft', async () => {
    const res = await request(app)
      .get(`/api/episode?slug=${encodeURIComponent(slug)}`)
      .expect(200);
    expect(res.body.draft).toEqual({
      id: 'red-white-and-purple-fireworks-draft',
      topic: 'Fireworks',
    });
  });
});
