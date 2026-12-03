import { describe, expect, it } from 'vitest';
import { summarizeItems, type ItemVerdict } from './audioInsights.js';

const v = (
  item: string,
  person: string,
  verdict: ItemVerdict['verdict'],
  note = '',
): ItemVerdict => ({
  item,
  person,
  verdict,
  note,
});

describe('summarizeItems', () => {
  it('counts verdicts per item across visits, best first', () => {
    const summary = summarizeItems([
      v('Crunchwrap Supreme', 'Nick Wiger', 'loved', 'perfect every time'),
      v('crunchwrap supremes', 'Mike Mitchell', 'liked'),
      v('Cantina Chicken Bowl', 'Nick Wiger', 'disliked', 'soggy'),
      v('Crunchwrap Supreme', 'Mike Mitchell', 'loved'),
      v('Baja Blast', 'Nick Wiger', 'mixed'),
    ]);
    expect(summary.map((s) => [s.item, s.loved, s.liked, s.disliked])).toEqual([
      ['Crunchwrap Supreme', 2, 1, 0],
      ['Baja Blast', 0, 0, 0],
      ['Cantina Chicken Bowl', 0, 0, 1],
    ]);
    expect(summary[0]!.notes).toEqual(['perfect every time']);
  });
});
