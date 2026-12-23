# 0032. Food you can act on: what to order, best of each kind, Snack or Wack

- **Status:** Accepted
- **Date:** 2026-12-23

## Context

With a couple of hundred episodes read from the audio (ADRs 0019, 0026), the app knows what
each person thought of each dish, what kind of dish it was, and every Snack or Wack call.
Chain pages already show "What to order" for that chain, and the menu hall of fame shows the
single best and worst dish of each kind. Fans wanted to use it like a guide: find a chain or a
dish and see what to get, compare the best fries across chains, and browse every Snack or
Wack call.

## Decision

- **What should I order?** (`/order`, `GET /api/order-guide`): `buildOrderGuide` in
  `packages/shared/src/orderGuide.ts` gives every chain with verdicts its top three dishes to
  order and two to skip (the same `summarizeItems` and `itemScore` as a chain's "What to
  order"), most-read chains first. The page searches chain names and the listed dishes, and
  shows the first 20 chains until you search or ask for all.
- **Best of each kind:** each kind in the menu hall of fame now carries `top` (up to five,
  most loved first) and `bottom` (up to three) across every chain, shown as ranked lists.
- **Snack or Wack** (`/snack-or-wack`, `GET /api/snack-or-wack`): `buildSnackOrWack` lists
  every call, newest first, with its chain and episode, and tallies each person. Names go
  through `personName` (hosts by surname, guests through `cleanGuest`), so "Tiger Wiger"
  counts as Nick. The page filters by Snack or Wack and searches dishes, chains and people.
- Both routes are derived on read from the cached insights and served only when
  `AUDIO_INSIGHTS_PUBLIC` is on, like the menu. Both pages are linked from Stats.

## Alternatives considered

- **Put the order guide on the leaderboard** — the leaderboard is about scores, and most
  chains haven't been read yet, so the guide would leave gaps there.
- **Precompute during the reads** — the data is small and already cached per container;
  deriving it keeps one source of truth.
- **Ranking dishes by average verdict** — one "loved" would beat ten "liked"s; the existing
  `itemScore` (loved double, disliked minus two) and a two-verdict minimum for kind lists keep
  the rankings steady.

## Consequences

- The guide covers only chains with read episodes; it grows as more audio is read.
- Dish names vary between reads; `itemKey` merges plurals and punctuation, but different
  wordings of one dish stay separate.

## Explaining it in an interview

The audio reads gave us structured verdicts, so I built three read-only views on top of them
with pure, unit-tested functions in the shared package: a searchable order guide, cross-chain
rankings per dish kind, and a Snack or Wack archive with per-person tallies. The API caches
the results and serves them behind the same feature flag as the rest of the audio data.
