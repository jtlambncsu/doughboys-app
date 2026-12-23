# 0034. People and their tastes: host taste profiles, guest food verdicts, score changes

- **Status:** Accepted
- **Date:** 2026-12-23

## Context

The audio reads (ADRs 0019, 0026) record who said what about each dish, and every time someone
changed their score mid-episode. Nick vs. Mitch (ADR 0025) compares the hosts' scores, and guest
pages (ADR 0022) compare a guest's scores with the table, but nothing showed what people
actually like to eat.

## Decision

- **Host taste profiles** (`/tastes`, `GET /api/tastes`): `buildTastes` in
  `packages/shared/src/tastes.ts` tallies each host's verdicts overall, by kind of dish (the
  read's `kind`) and by food type (the hand-kept `CUISINES` map, ADR 0028). Each row shows the
  share of verdicts that were loved or liked, and needs `MIN_TASTE_VERDICTS` (3). It also lists
  the dishes each host loved and disliked most, merged across visits by chain and `itemKey`.
- **Guest food verdicts**: the guest detail response gains `dishes` (`guestDishes` in
  `guests.ts`): every verdict from their episodes, newest first. The page shows what they loved
  and hated. Names go through `cleanGuest`, so nicknames count.
- **Score changes** (`/score-changes`, `GET /api/score-changes`): `buildScoreChanges` lists
  every change, newest first, linking the chain when its name matches one, and counts each
  person's changes and which way (only when the old score was said).
- Host names go through `hostOf` (surname matching), so "Tiger Wiger" counts as Nick.
- All of it is derived on read from the cached insights and served only with
  `AUDIO_INSIGHTS_PUBLIC`, like the menu and the order guide (ADR 0032). The pages are linked
  from Stats.

## Alternatives considered

- **Fold the taste profiles into Nick vs. Mitch** — that page is about scores and is already
  long; a separate page keeps each one focused, and they link to each other.
- **An average "verdict score" per kind** — a share of liked verdicts is easier to read on a
  phone ("72% liked") than a made-up number.
- **Guest taste profiles by kind** — even regulars like Gabrus have only a handful of read
  verdicts so far; a loved/hated list is honest about how little there is.

## Consequences

- Profiles cover only read episodes and will shift as more are read.
- Food types depend on `CUISINES`; chains not in it don't count towards a food type.

## Explaining it in an interview

The audio reads gave structured verdicts per person, so I wrote pure aggregation functions in
the shared package (tested without any server) and served them from cached API routes behind
the same feature flag as the rest of the audio data. The interesting parts were identity —
hosts get joke names, guests get nicknames — which I handled by reusing the existing name
matching rather than adding new rules.
