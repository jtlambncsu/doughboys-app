# 0024. Theme months from a hand-kept list of title prefixes

- **Status:** Accepted
- **Date:** 2026-12-09

## Context

The show runs theme months and weeks (Drac-Dough-Ber-Fang, Twisted Monthal, Grocery Store
Month, Love Week…), often scored in a joke unit instead of forks ("3.5 jugs", "4 Harolds",
"7.5 carts"). Fans wanted a page per theme. Episode titles start with the theme's name
("Drac-Dough-Ber-Fang 🧛: STK with …"), and the wiki has a category per theme, but nothing on
the wiki lists the themes themselves. About 90 title prefixes exist; most are themes, some are
tournaments, and some are just a chain ("Subway 5:").

## Decision

Keep the themes in `packages/shared/src/themes.ts` (`THEMES`): a slug, a name, an emoji and a
title pattern each, like the tournaments list (ADR 0017). `buildThemes` groups episodes on
read and works out each theme's joke units (singular and plural counted together) and an
average of its scores out of 5. Visits scored on another scale (every score above 5, like
Grocery Store Month's carts) are left out of the averages, the same rule as plates (ADR 0020).
The rating rows come from a new `EpisodeStore.listRatings()` scan that reads only slugs and
ratings, cached per Lambda container. Routes: `GET /api/themes` and `GET /api/themes/:slug`;
pages at `/themes`.

## Alternatives considered

- **Every title prefix used at least twice** — automatic, but it mixes in tournaments, chains
  ("IHOP 6:") and one-off segments, and it can't name or group spelling variants
  ("Yarrrdoughbarrrchest").
- **The wiki's categories** — each theme has one, but there's no parent category to find them
  from, so we'd still need a hand list of category names.
- **Store themes during the import** — more moving parts for something that's cheap to work
  out from data we already read.

## Consequences

- Each new theme needs a line in `THEMES` (like each new tournament). Until then its episodes
  just appear as normal episodes.
- Themes without scores (Maynk's movie Doubles, May-ow) show no average.

## Explaining it in an interview

The data had an implicit grouping (title prefixes) but no clean source for the list, so I
kept a small curated list in shared code and derived everything else on read: grouping, joke
units, averages. It's the same pattern as tournaments, it's unit-tested against real titles,
and adding a theme is a one-line change.
