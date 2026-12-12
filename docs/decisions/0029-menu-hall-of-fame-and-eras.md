# 0029. Menu hall of fame and era changes

- **Status:** Accepted
- **Date:** 2026-12-12

## Context

Two more stats pages: the dishes loved and hated most across every chain, and how the show
changed over the years (scores, guests and its recurring bits). The audio reads (ADR 0019)
already give a verdict per person per dish, and the wiki gives every episode's orders, scores
and guests. Two things were missing: what kind of dish an item is (to compare fries with
fries), and which recurring bits each episode had.

## Decision

- Reads made outside the API (ADR 0026) can add `kind` to each item (burger, side, dessert...)
  and a `bits` list (each bit's usual name, a few words of paraphrase, where it starts). Both
  are optional in the stored schema, so the API's own reads and older reads still fit. The
  API's read prompt and its structured output are unchanged, so its cost is too.
- An outside read can replace an earlier outside read without `--force`, so already-read
  episodes can be read again for kinds and bits. A read through the API still needs `--force`.
- `buildMenuHallOfFame` (`packages/shared/src/menu.ts`) groups verdicts by chain and dish
  (the same naming rules as a chain's "What to order"); a dish needs two verdicts to make a
  list. "Ordered most" counts the wiki's order lists, which cover every episode.
  `GET /api/menu` is served only when `AUDIO_INSIGHTS_PUBLIC` is on.
- `buildEras` (`packages/shared/src/eras.ts`) sums up each year from the wiki (average,
  each host's average, share of plate-club visits, guests per episode, best and worst), and
  the bits from read episodes. Bits heard in fewer than 3 episodes are left off as one-offs.
  `GET /api/eras` leaves the bits out while audio insights aren't public.
- Bit names are kept consistent by the reading brief's list of known bits, which grows as
  new recurring bits turn up.

## Alternatives considered

- **Ask the API's read for kinds and bits too** — every new episode would cost a little more,
  and the API's reads of the back catalogue are now done outside it anyway.
- **A fixed list of bits in code** — the show invents and drops bits all the time; a list in
  the reading brief keeps names consistent without a deploy for each new one.

## Consequences

The bits and the menu cover only read episodes, so the pages say how many. Kinds come from a
reader's judgment and can disagree between episodes; the most common kind wins.

## Explaining it in an interview

Both pages are pure functions over data we already store, so they're cheap and tested
without AWS. The new inputs ride along on reads we were already doing, as optional fields,
so nothing old had to be migrated.
