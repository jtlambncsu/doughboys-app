# 0020. Leaderboard: a visit-weighted score and the plate clubs

- **Status:** Accepted
- **Date:** 2026-12-03

## Context

The leaderboard ranked chains by their plain average fork rating. 326 of 395 rated chains
have one rated visit, so the top of the board was all single 5-fork visits (A&W Canada,
Benihana, Din Tai Fung…). The owner felt a high rating over many visits is more impressive.
The show also has two honors the app didn't show: the **Platinum Plate Club** (everyone gave
5 forks) and the **Golden Plate Club** (everyone gave 4 or more). A chain is in or out of a
club by its most recent score, but the number of times it earned each honor is worth showing
too.

## Decision

**Score.** Rank by a Bayesian average (`chainScore` in `packages/shared/src/chains.ts`): the
chain's rated visits plus two pretend visits at the overall average (the mean of every rated
episode, about 3.5). One 5-fork visit scores about 4; three visits averaging 4.6 score about
4.2. Rows still show the real average and the visit count. "Top chains" replaces "Top rated".

**Plates.** `plateFor` (`packages/shared/src/plates.ts`) works out an episode's plate from
everyone's rating: fork-rated episodes only (not spoons), at least two people with a number,
people without one left out, joke scores above 5 counted as 5. The API adds `plate` to
episodes, and `plates` (counts) and `club` (from the latest rated visit) to chains. A platinum
visit isn't also counted as golden.

**Where it shows.** A "Plate Club" view on the leaderboard (current members of each club,
most plates first, with each one's tally), a small plate next to names in lists, a badge on
the episode page, and the club and tally on the chain page.

Plates are worked out when served, not stored, so they're always in step with the ratings and
need no re-import.

### Update (December 2026): other units and scales

Theme months swap forks for something else ("3.5 jugs", "4 Harolds"), and Grocery Store
Month scored out of 10 carts (a basket is half a cart). Ratings now keep the unit as the wiki
writes it. Stand-ins for forks count toward plates as before, and spoons still don't. An
episode where _everyone_ scored above 5 was on another scale, so it gets no plate. (Trader
Joe's 7.5/7.5/7.5/8 carts had been showing as a Platinum Plate.) One joke score above 5
among normal ones still counts as 5.

## Alternatives considered

- **A minimum number of visits:** simple, but hides most chains and makes an arbitrary cliff
  (3 visits ranked, 2 not).
- **Sort by total forks or average × visits:** rewards volume over quality; a mediocre place
  visited eight times beats a great one visited three.
- **Lower bound of a confidence interval (Wilson):** made for up/down votes, harder to
  explain than "everyone starts with two average visits".
- **Store plates at import:** one less calculation per request, but a second copy of facts
  derived from the ratings that could fall out of step.

## Consequences

- The ranking moves as new episodes change the overall average, slightly.
- Club membership can be lost: one bad latest visit drops a chain out, which matches the show.
- The weight (2) is a judgment call; it's one constant, `SCORE_WEIGHT`.

## Explaining it in an interview

"A ratings board with lots of single-sample items has a small-sample problem: the top is all
lucky one-offs. I used a Bayesian average, the same idea as IMDb's Top 250: every chain
starts with a couple of imaginary average visits, so a chain needs a track record to pull
away from the middle. The business rules for the show's plate clubs are a pure, tested
function in a shared package, and they're derived on read rather than stored, so there's one
source of truth."
