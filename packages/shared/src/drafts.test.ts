import { describe, expect, it } from 'vitest';
import { draftId, isDraftPage } from './drafts.js';

describe('isDraftPage', () => {
  it('spots the Draft category, however it is written', () => {
    expect(isDraftPage('…\n[[Category:Doughboys Double]]\n[[Category:Draft]]')).toBe(true);
    expect(isDraftPage('[[category: draft|Cookie]]')).toBe(true);
    expect(isDraftPage('[[Category:Drafthouse]] Alamo Drafthouse')).toBe(false);
  });
});

describe('draftId', () => {
  it('makes a URL-safe id from a title', () => {
    expect(draftId('Red, White, and Purple: Fireworks Draft')).toBe(
      'red-white-and-purple-fireworks-draft',
    );
  });
});
