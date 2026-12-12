import { z } from 'zod';

/**
 * What kind of food a restaurant chain serves, for the rankings by food type (ADR 0028). The
 * chains' `category` (restaurant, grocery, ...) says what kind of place it is; this says what
 * a restaurant mostly sells. Sorted by hand from the chain list, not by Claude's API, so new
 * chains show as "Not sorted yet" until they're added to `CUISINES`.
 */
export const cuisineSchema = z.enum([
  'burgers',
  'chicken',
  'pizza',
  'mexican',
  'sandwiches',
  'asian',
  'breakfast',
  'coffee_and_bakery',
  'dessert',
  'seafood',
  'bbq',
  'steakhouse',
  'italian',
  'casual_dining',
  'other',
]);
export type Cuisine = z.infer<typeof cuisineSchema>;

export const CUISINE_LABEL: Record<Cuisine, string> = {
  burgers: 'Burgers',
  chicken: 'Chicken',
  pizza: 'Pizza',
  mexican: 'Mexican and Tex-Mex',
  sandwiches: 'Sandwiches and subs',
  asian: 'Asian',
  breakfast: 'Breakfast',
  coffee_and_bakery: 'Coffee, donuts and bakeries',
  dessert: 'Ice cream and desserts',
  seafood: 'Seafood',
  bbq: 'Barbecue',
  steakhouse: 'Steakhouses',
  italian: 'Italian',
  casual_dining: 'Sit-down American',
  other: 'Everything else',
};

/** Each restaurant chain's food type, by chain slug (`chainSlug`). */
export const CUISINES: Readonly<Record<string, Cuisine>> = {};

export const cuisineOf = (slug: string): Cuisine | undefined => CUISINES[slug];
