# 0036. Matching audio when the feed reuses or shifts episode numbers

- **Status:** Accepted
- **Date:** 2026-12-23

## Context

A snapshot of the public feed on Dec 23 showed three things the starter didn't handle:

- The feed's numbered episodes start at 148. Episodes 1 to 147 aren't in it, except a few
  republished as unlocked bonuses ("UNLOCKED! Chili's with Eva Anderson"). The title match from
  ADR 0033 only removed an "UNLOCKED:" prefix, so it missed those written "UNLOCKED!".
- Unlocked bonuses reuse a main episode's number (413 is both Qwench Juice Bar and "UNLOCKED! -
  Wige Hard"). The number lookup kept whichever item came last, so five back-catalogue
  episodes were transcribed from the wrong audio. The readers caught them.
- Around 337 to 384 the feed numbers a few episodes differently from the wiki (Din Tai Fung is
  337 on the wiki and 339 in the feed), so a number match finds a different episode.

## Decision

`feedAudioFinder` looks for an episode by title first, compared by `titleKey`, when exactly one
feed item has that title. `titleKey` now also ignores "UNLOCKED!" and "UNLOCKED: -" prefixes
and notes in brackets such as "(LIVE)". When no title matches, it uses the number. If the feed
gives that number to more than one item, it takes the one that isn't an unlocked bonus. If
several main items are left, it takes the one whose title shares the most words with the
episode's: guests' names and the chain. A tie matches nothing.

## Alternatives considered

- **Number first, as before.** It keeps the wrong audio for the five shared numbers.
- **Fuzzy matching across the whole feed.** It would catch more. But a near miss means
  transcribing the wrong episode, which ADR 0033 already turned down. Shared words only choose
  between items that carry the same number.

## Consequences

- Checked against the Dec 23 snapshot and the wiki's 570 numbered main episodes, four episodes
  now find audio that didn't before: 1, 337, 347 and 380. Five now get the right audio instead
  of a bonus's: 339, 384, 400, 413 and 415. No other match changes.
- Episodes 2 to 147 are still not in the public feed, so they stay Not started.
- The five with the wrong transcripts need `retranscribe` once this is deployed.

## Explaining it in an interview

The feed's numbers weren't a reliable key. Bonuses reused them and some were shifted. So I made
the exact, normalized title the first key. The number became the fallback, with a narrow
tie-break between items that share it. I checked every match against a real snapshot before
changing it.
