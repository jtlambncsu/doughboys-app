# 0028. Rankings: by host, by food type, and the harshest and kindest scorers

- **Status:** Accepted
- **Date:** 2026-12-12

## Context

Fans want leaderboards beyond the chain leaderboard: the chains each host rates highest and
lowest, how food types compare (burgers against pizza), and who at the table scores hardest
or softest. Every input is already in the wiki's rating rows, except the food type: a chain's
`category` only says what kind of place it is (restaurant, grocery, drink...).

## Decision

- `buildRankings` in `packages/shared/src/rankings.ts` works it all out on read from the
  episodes and their rating rows, like Nick vs. Mitch (ADR 0025), and the API caches it at
  `GET /api/rankings`. Only scores out of 5 count: shared scores, spoons and joke scores above
  5 are left out.
- A host's chain list ranks by their mean pulled one visit toward their overall average, so a
  single 5 doesn't outrank 4.9 over five visits. The figure shown is the plain mean.
- Scorers are compared with the rest of the table episode by episode (their score minus
  everyone else's mean), averaged, for everyone with at least 5 scored episodes.
- Food type: `CUISINES` in `packages/shared/src/cuisines.ts` maps each restaurant chain's slug
  to a cuisine, sorted by hand rather than by Claude's API during the import, to keep the
  import's spend flat. The chain list comes from `scripts/exportCatalogue.ts`, run by the
  private transcripts repo's workflow. Chains not in the map show as "Not sorted yet";
  non-restaurants are grouped by their category.
- A Stats page in the main menu lists Rankings and Nick vs. Mitch, so the menu stays short.

## Alternatives considered

- **A cuisine field from the chain classifier** — the cleanest place, but it re-classifies
  every chain once through the paid API.
- **Store the rankings** — they change only when the import runs, and computing them on read
  takes milliseconds.

## Consequences

New chains need adding to `CUISINES` by hand to leave "Not sorted yet". The rankings move a
little each time the wiki changes a score.

## Explaining it in an interview

Rankings are a pure function of data we already had, so they live in the shared package,
cached on the API, and tested without a database. The one new input, food type, is a hand-kept
lookup table, which was cheaper than another paid model call per chain.
