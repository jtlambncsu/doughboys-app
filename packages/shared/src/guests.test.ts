import { describe, expect, it } from 'vitest';
import {
  cleanGuest,
  guestDetail,
  guestId,
  guestSummary,
  indexGuests,
  scoreVsTable,
} from './guests.js';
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

describe('grading compared with the table', () => {
  const r = (person: string, forks: number | null, unit = 'forks') => ({
    person,
    forks,
    unit,
    raw: `${forks} ${unit}`,
    ordered: [] as string[],
  });

  it('compares a guest with everyone else, skipping shared and off-scale scores', () => {
    const ratings = [
      r('Jon "The Shaman" Gabrus', 3),
      r('Nick Wiger', 4),
      r('Mike Mitchell', 5),
      r('Nick & Mitch shared', 1),
      r('Carl Tart', 11),
    ];
    expect(scoreVsTable('jon-gabrus', ratings)).toMatchObject({ forks: 3, table: 4.5, diff: -1.5 });
    expect(scoreVsTable('jon-gabrus', [r('Jon Gabrus', 3)])).toBeUndefined();
    expect(scoreVsTable('jon-gabrus', [r('Jon Gabrus', null), r('Nick Wiger', 4)])).toBeUndefined();
  });

  it('adds the average gap to summaries and lists hot takes', () => {
    const ep = (slug: string, releaseDate: string) => ({
      slug,
      title: slug,
      releaseDate,
      series: 'main' as const,
      guests: ['Jon Gabrus'],
      wikiUrl: '',
    });
    const episodes = [ep('a', '2019-01-01'), ep('b', '2020-01-01')];
    const ratings = new Map([
      ['a', [r('Jon Gabrus', 3), r('Nick Wiger', 4.5), r('Mike Mitchell', 4.5)]],
      ['b', [r('Jon Gabrus', 4), r('Nick Wiger', 4)]],
    ]);
    const guest = indexGuests(episodes).get('jon-gabrus')!;

    expect(guestSummary(guest, ratings).vsTable).toEqual({ gap: -0.75, episodes: 2 });
    expect(guestSummary(guest).vsTable).toBeUndefined();

    const detail = guestDetail(
      guest,
      episodes.map((e) => ({ ...e, ratings: ratings.get(e.slug)! })),
    );
    // Only disagreements of a point or more.
    expect(detail.hotTakes.map((t) => [t.slug, t.forks, t.table, t.diff])).toEqual([
      ['a', 3, 4.5, -1.5],
    ]);
  });
});
