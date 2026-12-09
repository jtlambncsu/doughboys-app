# 0025. Nick vs. Mitch: the hosts' scores compared on read

- **Status:** Accepted
- **Date:** 2026-12-09

## Context

Fans like to argue about which host is the tougher critic. The wiki lists every host score,
but the names vary for jokes ("Tiger Wiger", "Hike Mitchell", 'Mike "Jelly" Mitchell'), some
rows are shared ("Nick & Mitch shared"), and other Mitchells appear (Mrs. Mitchell).

## Decision

`packages/shared/src/hosts.ts`: `hostOf(person)` matches by surname (Wiger and its puns;
Mitch or Mitchell) and skips shared rows and Mrs. Mitchell. `compareHosts` works out each
host's average, perfect 5s, who scored higher where both scored, the biggest disagreements
each way and a year-by-year split. Only scores from 0 to 5 count, in any unit, so joke scores
and other scales don't skew it. It uses the same cached `listRatings()` scan as the theme
months (ADR 0024). Route: `GET /api/hosts`; page at `/nick-vs-mitch`.

## Alternatives considered

- **Exact names only** ("Nick Wiger", "Mike Mitchell") — simpler, but quietly drops about 30
  scores given under joke names.
- **Precompute during the import** — saves a scan, but the scan is small (slugs and ratings
  only) and cached per container, so it isn't worth another table or field.

## Consequences

- A new pun on a host's name that drops the surname would be missed; the tests list the known
  ones, and the regexes in `hosts.ts` are the place to add more.

## Explaining it in an interview

It's a derived view: the shared package turns messy, hand-edited rating rows into a clean
comparison with a pure, unit-tested function, and the API caches the result. The interesting
part was the data cleaning: matching joke names while excluding shared and look-alike rows.
