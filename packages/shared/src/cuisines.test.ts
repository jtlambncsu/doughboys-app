import { describe, expect, it } from 'vitest';
import { chainSlug } from './chains.js';
import { CUISINES, cuisineOf, cuisineSchema } from './cuisines.js';

describe('CUISINES', () => {
  it('keys every chain by its slug and uses a known food type', () => {
    for (const [slug, cuisine] of Object.entries(CUISINES)) {
      expect(chainSlug(slug)).toBe(slug);
      expect(cuisineSchema.safeParse(cuisine).success).toBe(true);
    }
  });

  it('sorts the well-known chains', () => {
    expect(cuisineOf(chainSlug("McDonald's"))).toBe('burgers');
    expect(cuisineOf(chainSlug('Popeyes Louisiana Kitchen'))).toBe('chicken');
    expect(cuisineOf(chainSlug('Taco Bell'))).toBe('mexican');
    expect(cuisineOf(chainSlug("Papa John's"))).toBe('pizza');
  });

  it('leaves unknown chains unsorted', () => {
    expect(cuisineOf('not-a-chain')).toBeUndefined();
  });
});
