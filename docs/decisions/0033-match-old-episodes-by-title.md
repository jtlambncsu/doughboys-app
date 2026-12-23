# 0033. Finding old episodes' audio by title when the feed has no number

- **Status:** Accepted
- **Date:** 2026-12-22

## Context

After the audio cap was raised, 149 back-catalogue episodes (mostly 1 to 147) still had no
early-scores record. The starter only makes a record when it finds the episode's audio in the
podcast feed, and it matched feed items by `itunes:episode` alone. Old items often carry no
number, and some old main-show episodes now sit in the feed as bonus items or are locked behind
a paywall. Unnumbered items were dropped while parsing, so free ones were never found.

## Decision

`parseFeedAudio` keeps every feed item that has audio, numbered or not. `feedAudioFinder`
looks an episode up by its number first; if that finds no audio, it looks for an unnumbered
item with the same title, compared by `titleKey` (case, punctuation, curly quotes, accents and
an "UNLOCKED:" prefix ignored). A title that two unnumbered items share matches nothing. The
starter and `retranscribe` both use it. The wiki import still uses numbered items only.

Paywalled episodes aren't in the public feed and stay untranscribed.

## Alternatives considered

- **Match by release date** — old bonus and Doughboys Double items share dates with main
  episodes, so a wrong file could be transcribed and read as the wrong episode.
- **Fuzzy title matching** — catches more, but a near miss would also mean the wrong audio.
- **Typing in audio links by hand** — works for a few, not for a hundred.

## Consequences

- Free old episodes whose feed title matches the wiki's title start transcribing on the next
  starter run. Ones titled differently still show as Not started.
- `PodcastFeedSource` now fetches the feed once and serves both lists from it.

## Explaining it in an interview

The pipeline keyed episodes on a number the feed only started including years in, so the
oldest shows were invisible. I kept the number as the main key and added an exact,
normalized-title fallback that refuses ambiguous matches, because transcribing the wrong file
is worse than skipping one.
