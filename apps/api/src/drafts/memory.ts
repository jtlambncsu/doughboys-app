import type { DraftStore, StoredDraft } from './types.js';

export class InMemoryDraftStore implements DraftStore {
  readonly drafts = new Map<string, StoredDraft>();

  constructor(initial: StoredDraft[] = []) {
    for (const draft of initial) this.drafts.set(draft.slug, draft);
  }

  async all() {
    return [...this.drafts.values()];
  }

  async put(draft: StoredDraft) {
    this.drafts.set(draft.slug, draft);
  }
}
