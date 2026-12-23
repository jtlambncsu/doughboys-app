import { chainSlug } from './chains.js';
import type { Episode } from './episode.js';

/**
 * Special visits (ADR 0035): limited-time tie-ins and spin-offs of a chain, like a movie
 * tie-in menu, the chain in another country, or an airport version. They're listed on the
 * chain's page with their own score, but left out of its average, score and plate club.
 */

/**
 * Restaurant names that are a spin-off of another chain, keyed by the name as the wiki's
 * Restaurants list (or the podcast feed) writes it. `chain` is the parent as written in its
 * other episodes; `label` says what made this visit different.
 */
export const CHAIN_VARIANTS: Readonly<Record<string, { chain: string; label: string }>> = {
  "the Dunkin' Avengers Menu": { chain: "Dunkin' Donuts", label: 'Avengers menu' },
  "McDonald's Canada": { chain: "McDonald's", label: 'In Canada' },
  "Chili's Too": { chain: "Chili's", label: "Chili's Too (airport)" },
  'Starbucks Reserve': { chain: 'Starbucks', label: 'Starbucks Reserve' },
  'AMC Dine-In': { chain: 'AMC Theatres', label: 'AMC Dine-In' },
};

/**
 * Episodes filed under the chain itself that were limited-time tie-ins, keyed by episode
 * title, so they stay special once the wiki lists them under the plain chain name.
 */
export const SPECIAL_VISITS: Readonly<Record<string, string>> = {
  "Dunkin' 4 with Shaun Diston": 'Avengers menu',
};

const VARIANTS = new Map(
  Object.entries(CHAIN_VARIANTS).map(([name, variant]) => [chainSlug(name), variant]),
);

/** The episode with a spin-off's restaurant moved to its parent chain and marked special. */
export function withVariant<T extends Pick<Episode, 'title' | 'restaurant' | 'special'>>(
  episode: T,
): T {
  const variant = episode.restaurant ? VARIANTS.get(chainSlug(episode.restaurant)) : undefined;
  const special = SPECIAL_VISITS[episode.title] ?? variant?.label ?? episode.special;
  return {
    ...episode,
    ...(variant && { restaurant: variant.chain }),
    ...(special && { special }),
  };
}

/** Whether a visit counts towards its chain's average, score and plate club. */
export const countsForChain = (episode: Pick<Episode, 'special'>) => !episode.special;
