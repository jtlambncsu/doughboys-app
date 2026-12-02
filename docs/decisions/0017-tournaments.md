# 0017. Tournaments: grouped by title, results read by Claude

- **Status:** Accepted
- **Date:** 2026-12-02

## Context

Every March since 2016 the show runs a bracket tournament ("Munch Madness"): Burger Brawl,
Chicken Fight, The Slice is Right, … Reheated Rivalry. Each has Selection Tuesday, regions,
Semi-soft Finals, a Chompionship, and "Fat Chance Kitchen", a losers' bracket, mostly in
Doughboys Double episodes. All ~95 episodes are already in the app, but nothing ties them
together, and the wiki has overview pages for only five tournaments (with brackets as images,
which are show artwork).

Each match page says who won, but in a dozen styles ("Domino's wins and advances…", "So Taco
Bell advances!", "In the end, Gidget the Taco Bell chihuahua wins!"), with score tables whose
columns change every year. Competitors aren't always chains (Mac Attack was McDonald's menu
items; Grimace won).

## Decision

- **Which episodes:** a hand-kept list of the 11 tournaments (`packages/shared/src/tournaments.ts`)
  with a title pattern each, matched only in that year's Feb-April. The stage (region, semi,
  final, Fat Chance Kitchen) and round name come from the title.
- **Results:** during the daily import, Claude (structured outputs) reads each tournament
  episode's wiki text and returns the competitors, the winner, a one-sentence summary and
  whether it crowned the champion. Saved in a Tournaments table with a hash of the page text,
  so a page is read once and again only if fans edit it; at most 40 a run.
- **Champion:** only from an episode Claude says crowned one. A tournament whose finale isn't
  on the wiki shows "Champion not on the wiki yet" rather than a semifinal winner. When the
  story is too twisty to read automatically, the tournament list sets it by hand with a note:
  BOWL 2023 had co-champions (Chipotle and sweetgreen), and Talk-O'-Bell 2024 was won by
  Gidget the chihuahua, then retconned in 2025 to the Cheesy Gordita Crunch. Checked against
  the wiki's finales (Dec 2026): the other seven champions Claude read were all right.
- **Pages:** a Tournaments list, a page per tournament (rounds stacked in order, which reads
  well on a phone; winner highlighted; competitors linked to chain pages when they're chains),
  and a tournament record on chain pages ("🏆 The Slice is Right 2018 · Chompion"). We draw our
  own layout; we never use the wiki's bracket images.

## Alternatives considered

- **Regular expressions for winners:** worked for about half the pages; the phrasing and
  tables vary too much, and menu items/mascots break chain-name matching.
- **Hand-entering results:** ~95 matches is doable once, but nobody would keep it current.
- **Reading only the wiki's overview pages:** five of eleven tournaments have one, and they
  list episodes, not results.
- **A drawn bracket:** classic and pretty on desktop, but cramped on phones (where most visits
  are), and the show's brackets change shape every year. Left for later.

## Consequences

- About a dollar of Claude, once, to read every tournament; then only edited pages.
- The first fill takes a few imports (40 pages each); run the import by hand to speed it up.
- New tournaments need one line in the list each March.
- Claude can misread a page; spot-check against the five overview pages and add hand fixes if
  needed.

## Explaining it in an interview

"The data was all there but unstructured: free-text winners in a dozen phrasings across a
fan wiki. I grouped episodes deterministically from their titles, used an LLM with a strict
schema only for the fuzzy part (who played and who won), and cached each result by a hash of
the page so it's read once. The UI is designed mobile-first: stacked rounds instead of a
sideways bracket."
