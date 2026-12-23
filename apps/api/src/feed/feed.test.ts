import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  descriptionText,
  durationSeconds,
  episodeFromFeed,
  feedRestaurant,
  feedAudioFinder,
  isAudio,
  isUnlocked,
  parseFeed,
  parseFeedAudio,
  titleKey,
} from './feed.js';

const xml = readFileSync(new URL('./fixtures/doughboys-feed.xml', import.meta.url), 'utf8');

describe('parseFeed', () => {
  const episodes = parseFeed(xml);

  it('reads numbered episodes and skips bonus ones', () => {
    expect(episodes.map((e) => [e.number, e.title, e.releaseDate])).toEqual([
      ['570', 'TMNT Pizzeria with Podcast: The Ride', '2026-11-19'],
      ['569', 'Chipotle 4 with Raina Huang', '2026-11-12'],
      ['568', 'Skywalker Grill with Connor Ratliff and Griffin Newman', '2026-11-05'],
    ]);
  });

  it('keeps the synopsis without the promo links, and finds what was reviewed', () => {
    const chipotle = episodes[1]!;
    expect(chipotle.synopsis).toBe(
      "Raina Huang (@rainaiscrazy) joins the 'boys to talk competitive eating, spice challenges, and favorite flavor profiles before a review of Chipotle. Plus, another edition of Snack or Wack.",
    );
    expect(chipotle.reviewOf).toBe('Chipotle');
    expect(episodes[0]!.reviewOf).toBe('TMNT Pizza');
  });

  it('keeps the audio link and length, for early scores', () => {
    expect(episodes[0]).toMatchObject({
      audioUrl: expect.stringMatching(/^https:\/\/s\.gum\.fm\/.+\.mp3\?rss_browser=/),
      durationSeconds: 2 * 3600 + 53 * 60 + 14,
    });
  });
});

describe('isAudio', () => {
  it('accepts audio, by type or file name, and nothing else', () => {
    expect(isAudio('audio/mpeg', 'https://a/ep')).toBe(true);
    expect(isAudio(undefined, 'https://a/ep.mp3?x=1')).toBe(true);
    expect(isAudio('text/html', 'https://a/ep.mp3')).toBe(false);
    expect(isAudio(undefined, 'https://a/episode-page')).toBe(false);
  });
});

describe('durationSeconds', () => {
  it.each([
    ['02:25:02', 8702],
    ['45:10', 2710],
    ['8702', 8702],
    ['soon', undefined],
  ])('%s is %s', (text, seconds) => {
    expect(durationSeconds(text)).toBe(seconds);
  });
});

describe('descriptionText', () => {
  it('turns paragraphs into blank-line breaks and decodes entities', () => {
    expect(
      descriptionText('<p>Tom &amp; Jerry</p><p>Second</p><p>Watch this episode at x</p>'),
    ).toBe('Tom & Jerry\n\nSecond');
  });
});

describe('episodeFromFeed', () => {
  it('uses the known spelling of a chain, or the name as written', () => {
    const known = new Map([['chipotle', 'Chipotle']]);
    const [tmnt, chipotle] = parseFeed(xml);
    expect(episodeFromFeed(chipotle!, known)).toMatchObject({
      slug: 'Chipotle 4 with Raina Huang',
      series: 'main',
      number: '569',
      restaurant: 'Chipotle',
      source: 'feed',
      ratings: [],
    });
    expect(episodeFromFeed(tmnt!, known).restaurant).toBe('TMNT Pizza');
    expect(episodeFromFeed(chipotle!, known)).not.toHaveProperty('wikiUrl');
  });
});

describe('parseFeedAudio', () => {
  it('keeps every item with audio, numbered or not', () => {
    const items = parseFeedAudio(xml);
    expect(items.map((item) => item.number)).toEqual(['', '570', '569', '568']);
    expect(items[0]!.title).toMatch(/^UNLOCKED: /);
  });
});

describe('titleKey', () => {
  it('ignores case, punctuation, curly quotes, accents and an UNLOCKED prefix', () => {
    expect(titleKey('UNLOCKED: Carl’s Jr. / Hardee’s 2 with Chris VanArtsdalen')).toBe(
      titleKey("Carl's Jr./Hardee's 2 with Chris VanArtsdalen"),
    );
    expect(titleKey('Pollo Tropical & Café')).toBe('pollotropicalandcafe');
  });

  it('also ignores an "UNLOCKED!" prefix and notes in brackets', () => {
    expect(titleKey("UNLOCKED! Chili's with Eva Anderson")).toBe(
      titleKey("Chili's with Eva Anderson"),
    );
    expect(titleKey('Bojangles with Jesse Farrar and Mike Hale (LIVE)')).toBe(
      titleKey('Bojangles with Jesse Farrar and Mike Hale'),
    );
  });
});

describe('isUnlocked', () => {
  it('spots an unlocked bonus however its prefix is punctuated', () => {
    expect(isUnlocked('UNLOCKED! - Wige Hard: A Doughboys Holiday Special')).toBe(true);
    expect(isUnlocked('Unlocked: Tarot Pizza')).toBe(true);
    expect(isUnlocked('Qwench Juice Bar with Eliza Skinner')).toBe(false);
  });
});

describe('feedAudioFinder', () => {
  const audio = (title: string, number = '') => ({
    number,
    title,
    releaseDate: '2017-01-01',
    audioUrl: `https://audio.example/${encodeURIComponent(title)}.mp3`,
  });

  it('matches by number first, then by a title only one unnumbered item has', async () => {
    const find = await feedAudioFinder({
      episodes: async () => [{ ...audio('Arbys 9', '500'), number: '500' }],
      audio: async () => [
        audio('Arbys 9', '500'),
        audio("Wendy's with Someone"),
        audio('Twice'),
        audio('Twice'),
      ],
    });
    expect(find({ number: '500', title: 'Anything' })?.title).toBe('Arbys 9');
    expect(find({ number: '12', title: 'Wendys with Someone' })?.title).toBe(
      "Wendy's with Someone",
    );
    expect(find({ number: '13', title: 'Twice' })).toBeUndefined();
    expect(find({ number: '14', title: 'Not there' })).toBeUndefined();
  });

  it('finds an episode by title when the feed numbers it differently', async () => {
    const find = await feedAudioFinder({
      episodes: async () => [],
      audio: async () => [audio('Din Tai Fung with Farley Elliott', '339')],
    });
    expect(find({ number: '337', title: 'Din Tai Fung with Farley Elliott' })?.number).toBe('339');
  });

  it('picks the main episode when an unlocked bonus shares its number', async () => {
    const find = await feedAudioFinder({
      episodes: async () => [],
      audio: async () => [
        audio('UNLOCKED! - Wige Hard: A Doughboys Holiday Special', '413'),
        audio('Qwench Juice Bar with Eliza Skinner', '413'),
      ],
    });
    expect(find({ number: '413', title: 'Qwench with Eliza' })?.title).toBe(
      'Qwench Juice Bar with Eliza Skinner',
    );
  });

  it('picks by shared names between two main items, and gives up on a tie', async () => {
    const items = [
      audio('Din Tai Fung with Farley Elliott', '339'),
      audio("Munch Madness: Jimmy John's vs Jersey Mike's with Mano Agapion & Betsy Sodaro", '339'),
    ];
    const find = await feedAudioFinder({ episodes: async () => [], audio: async () => items });
    expect(
      find({
        number: '339',
        title: "Hero's Journey: Sub-Optimal with Mano Agapion and Betsy Sodaro",
      })?.title,
    ).toMatch(/Munch Madness/);
    expect(find({ number: '339', title: 'Something Else' })).toBeUndefined();
  });

  it('works with a source that only has numbered episodes', async () => {
    const find = await feedAudioFinder({ episodes: async () => [] });
    expect(find({ number: '1', title: 'Pilot' })).toBeUndefined();
  });
});

describe('feedRestaurant (ADR 0035)', () => {
  const known = new Map([
    ['dunkin-donuts', "Dunkin' Donuts"],
    ['steak-n-shake', "Steak 'n Shake"],
    ['chipotle', 'Chipotle'],
  ]);

  it('files a return visit to a tie-in menu under the chain, marked special', () => {
    expect(
      feedRestaurant("Dunkin' 4 with Shaun Diston", "the Dunkin' Avengers Menu", known),
    ).toEqual({ restaurant: "Dunkin' Donuts", special: 'Avengers Menu' });
  });

  it('keeps a different place named in a numbered episode', () => {
    expect(
      feedRestaurant(
        "Steak 'n Shake 11 Damon's Steak House with Evan Susser",
        "Damon's Steakhouse",
        known,
      ),
    ).toEqual({ restaurant: "Damon's Steakhouse" });
  });

  it('matches known chains, dropping a leading "the"', () => {
    expect(feedRestaurant('Chipotle 5 with Somebody', 'the Chipotle', known)).toEqual({
      restaurant: 'Chipotle',
    });
    expect(feedRestaurant('New Place with Somebody', 'New Place', known)).toEqual({
      restaurant: 'New Place',
    });
  });
});
