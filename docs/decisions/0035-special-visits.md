# 0035. Special visits: tie-in menus and spin-offs under their chain, out of its score

- **Status:** Accepted
- **Date:** 2026-12-23

## Context

"Dunkin' 4 with Shaun Diston" reviewed Dunkin's Avengers tie-in menu. The wiki hadn't covered
it yet, so the app took its restaurant from the podcast feed ("before a review of the Dunkin'
Avengers Menu") and made it a chain of its own. A look through every restaurant name found
others filed apart from their chain: McDonald's Canada, Chili's Too (the airport version),
Starbucks Reserve and AMC Dine-In.

These belong on their chain's page, but a limited-time menu or another country's menu says
little about the chain you can visit today, so they shouldn't move its score.

## Decision

- Episodes gain an optional `special` label ("Avengers menu", "In Canada").
- `packages/shared/src/variants.ts` keeps two hand lists: `CHAIN_VARIANTS` (a spin-off's name
  → its chain and label) and `SPECIAL_VISITS` (episode title → label, for tie-ins the wiki files
  under the plain chain name). `withVariant` applies them during the import, like the wiki
  overrides.
- The feed import spots new ones itself (`feedRestaurant`): a numbered return visit
  ("Dunkin' 4") whose review names more than a known chain becomes that chain, marked special
  with the rest of the name. It also drops a leading "the".
- Special visits are listed on the chain page in their own section with their own score, and
  marked on the episode page. They're left out of the chain's average, score, plate tally and
  club, its food-type ranking, and "What should I order?" (the dishes can't be ordered any
  more). Everything about the episode itself (scores, guests, verdicts) is unchanged.

## Alternatives considered

- **Leave them as separate chains** — clutters the leaderboard with one-off entries and hides
  them from fans looking at the chain.
- **Fold them in and count them** — a one-off tie-in (often a low score) would drag a chain's
  score for a menu nobody can order.
- **Apply on read instead of at import** — takes effect without an import, but every read path
  (lists, full episodes, guests) would need it; the existing restaurant fixes are applied at
  import, so this follows them.

## Consequences

- A change to the lists takes effect at the next import (daily, or run it by hand).
- Marie Callender's Meals (frozen) stays apart from the Marie Callender's restaurant: different
  products, not a spin-off visit.

## Explaining it in an interview

A data-quality fix with a modelling question underneath: some visits belong to a chain but
shouldn't count toward its score. I added one optional field, kept the hand-curated mappings
in the shared package next to a pure `withVariant` function, applied it where other data
fixes are applied (the import), and made every score calculation skip special visits, with
unit tests for each.
