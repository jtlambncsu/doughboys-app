/**
 * Hand corrections for the wiki's Restaurants list, keyed by episode page title. Use these
 * when the list names the wrong place for an episode (check the episode's own wiki page).
 *
 * - A plain name also drops the list's score for that row (when the score came with the wrong
 *   row), so the episode's own ratings are averaged instead.
 * - `{ restaurant, keepScore: true }` renames only, when the list's score is right.
 *
 * Fixing the wiki too is kind, but the entry here keeps the app right either way.
 */
export type EpisodeRestaurantFix = string | { restaurant: string; keepScore: true };

export const EPISODE_RESTAURANTS: Record<string, EpisodeRestaurantFix> = {
  // The list's row says "Domino's"; the episode reviews Movita Juice Bar.
  'Movita Juice Bar with Julian Stern': 'Movita Juice Bar',
  // The list has eight places mentioned in the episode, but not Steak 'n Shake itself.
  "Steak 'n Shake 5 with Evan Susser": "Steak 'n Shake",
  // The list files Houston's under its parent company, Hillstone; the episode is Houston's.
  "Houston's with Elena Crevello and Chelsea Davison": { restaurant: "Houston's", keepScore: true },
};
