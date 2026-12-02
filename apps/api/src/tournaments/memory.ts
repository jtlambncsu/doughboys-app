import type { StoredMatch, TournamentStore } from './types.js';

export class InMemoryTournamentStore implements TournamentStore {
  readonly matches = new Map<string, StoredMatch>();

  constructor(initial: StoredMatch[] = []) {
    for (const match of initial) this.matches.set(match.slug, match);
  }

  async all() {
    return [...this.matches.values()];
  }

  async put(match: StoredMatch) {
    this.matches.set(match.slug, match);
  }
}
