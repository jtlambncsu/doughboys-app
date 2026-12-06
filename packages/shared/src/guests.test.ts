import { describe, expect, it } from 'vitest';
import { cleanGuest, guestId, indexGuests } from './guests.js';
import type { EpisodeSummary } from './episode.js';

describe('cleanGuest', () => {
  it.each([
    ['Alana Johnston 🔪', 'alana-johnston', 'Alana Johnston', undefined],
    ['Christine Nangle #NangGang', 'christine-nangle', 'Christine Nangle', undefined],
    ['Jon "The LGBTQanon Shaman" Gabrus', 'jon-gabrus', 'Jon Gabrus', 'The LGBTQanon Shaman'],
    ["Jackie 'The Jackster' Johnson", 'jackie-johnson', 'Jackie Johnson', 'The Jackster'],
    ['Allan McLeod aka. Molasses Boy', 'allan-mcleod', 'Allan McLeod', 'Molasses Boy'],
    ['Jessica McKenna', 'jess-mckenna', 'Jess McKenna', undefined],
    ['Claudia O’Doherty', 'claudia-odoherty', 'Claudia O’Doherty', undefined],
  ])('reads %j', (raw, id, name, nickname) => {
    expect(cleanGuest(raw)).toEqual({ id, name, ...(nickname && { nickname }) });
  });

  it('skips placeholders, the hosts and the producers', () => {
    for (const raw of [
      '???',
      '(none)',
      '-',
      'Nick Wiger',
      'Mike Mitchell',
      'Emma Erdbrink',
      'Amelia Marino',
    ]) {
      expect(cleanGuest(raw)).toBeUndefined();
    }
  });
});

describe('indexGuests', () => {
  const ep = (slug: string, guests: string[]): EpisodeSummary => ({
    slug,
    title: slug,
    series: 'main',
    guests,
    wikiUrl: '',
  });

  it('merges spellings and splits groups from their members', () => {
    const guests = indexGuests([
      ep('a', ['Alana Johnston 🔪', 'The Sloppy Boys (Jeff Dutton', 'Mike Hanford)']),
      ep('b', ['Alana Johnston🔪']),
    ]);
    expect(guests.get('alana-johnston')?.episodes.map((e) => e.slug)).toEqual(['a', 'b']);
    expect([...guests.keys()].sort()).toEqual([
      'alana-johnston',
      'jefferson-dutton',
      'mike-hanford',
      'the-sloppy-boys',
    ]);
  });

  it('makes URL-safe ids', () => {
    expect(guestId('Tony Rodríguez')).toBe('tony-rodriguez');
  });
});
