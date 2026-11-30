/**
 * Hand corrections for the wiki's Restaurants list, keyed by episode page title. Use these
 * when the list names the wrong place for an episode (check the episode's own wiki page). The
 * list's score for that row is dropped, so the episode's own ratings are averaged instead.
 * Fixing the wiki too is kind, but the entry here keeps the app right either way.
 */
export const EPISODE_RESTAURANTS: Record<string, string> = {
  // The list's row says "Domino's"; the episode reviews Movita Juice Bar.
  'Movita Juice Bar with Julian Stern': 'Movita Juice Bar',
  // The list has eight places mentioned in the episode, but not Steak 'n Shake itself.
  "Steak 'n Shake 5 with Evan Susser": "Steak 'n Shake",
};
