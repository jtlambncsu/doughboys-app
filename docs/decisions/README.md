# Architecture Decision Records

An ADR is a short note recording one significant decision: the context, what we chose,
what we rejected and why, and the consequences. They're append-only: when a decision
changes, write a new ADR that supersedes the old one rather than editing history.

New decision? Copy [`0000-template.md`](0000-template.md) to the next number.

| #                                                   | Decision                                                                         |
| --------------------------------------------------- | -------------------------------------------------------------------------------- |
| [0001](0001-reuse-puzzle-log-stack.md)              | Reuse Puzzle Log's stack and layout                                              |
| [0002](0002-wiki-data-source.md)                    | Episode data from the Doughboys Wikia, via its API                               |
| [0003](0003-dynamodb-single-table-weekly-import.md) | One DynamoDB table keyed by slug, refreshed weekly                               |
| [0004](0004-public-read-only-first.md)              | Public, read-only first; sign-in later                                           |
| [0005](0005-classify-chains-with-claude.md)         | Classify chains with Claude during the import                                    |
| [0006](0006-logos-from-logo-dev.md)                 | Chain logos from Logo.dev, initials as fallback                                  |
| [0007](0007-chain-pages-and-score-chart.md)         | Chain pages with a score-over-time chart (Recharts)                              |
| [0008](0008-podcast-feed-for-new-episodes.md)       | New episodes from the podcast feed; daily import                                 |
| [0009](0009-fan-accounts-cognito.md)                | Fan accounts: Cognito managed login, passwords and passkeys                      |
| [0010](0010-community-ratings.md)                   | Community ratings: one per fan per chain, audience score from 3                  |
| [0011](0011-drop-orders-from-fan-ratings.md)        | Drop "what I ordered" from fan ratings                                           |
| [0012](0012-ratings-in-tines.md)                    | Fan ratings in forks and tines (quarter forks)                                   |
| [0013](0013-cost-and-abuse-guardrails.md)           | Guardrails against bots and surprise bills; stats dashboard                      |
| [0014](0014-reporting-reviews.md)                   | Reporting reviews: signed-in, emailed, auto-hide at 3                            |
| [0015](0015-branded-sign-in-page.md)                | Brand Cognito's sign-in page at deploy time                                      |
| [0016](0016-early-scores-from-audio.md)             | Early scores from audio: Whisper on Fargate Spot, then Claude                    |
| [0017](0017-tournaments.md)                         | Tournaments: grouped by title, results read by Claude                            |
| [0018](0018-vercel-web-analytics.md)                | Visitor counts with Vercel Web Analytics (cookieless)                            |
| [0019](0019-details-from-the-audio.md)              | Food verdicts, What to order and score changes from transcripts                  |
| [0020](0020-leaderboard-score-and-plate-clubs.md)   | Visit-weighted leaderboard score; Platinum and Golden Plate Clubs                |
| [0021](0021-drafts.md)                              | Drafts: boards read from the wiki by Claude, their own section                   |
| [0022](0022-guest-pages.md)                         | Guest pages: derived from episodes, with the scores each guest gave              |
| [0023](0023-google-and-apple-sign-in.md)            | Google and Apple sign-in, linked to existing accounts by verified email          |
| [0024](0024-theme-months.md)                        | Theme months from a hand-kept list of title prefixes                             |
| [0025](0025-nick-vs-mitch.md)                       | Nick vs. Mitch: the hosts' scores compared on read                               |
| [0026](0026-back-catalogue-read-outside-the-api.md) | The back catalogue: transcribed on AWS, read outside Claude's API                |
| [0027](0027-admin-page.md)                          | An admin page, for a Cognito group, to watch early scores and queue them         |
| [0028](0028-rankings.md)                            | Rankings by host and food type; harshest and kindest scorers                     |
| [0029](0029-menu-hall-of-fame-and-eras.md)          | Menu hall of fame and era changes; kinds and bits in outside reads               |
| [0030](0030-transcribe-again.md)                    | Transcribing back-catalogue episodes again, and stopping Whisper's loops         |
| [0031](0031-no-spelling-prompt.md)                  | No spelling-hint prompt for the transcriber                                      |
| [0032](0032-food-you-can-act-on.md)                 | Food you can act on: what to order, best of each kind, Snack or Wack             |
| [0033](0033-match-old-episodes-by-title.md)         | Finding old episodes' audio by title when the feed has no number                 |
| [0034](0034-people-and-their-tastes.md)             | People and their tastes: host taste profiles, guest food verdicts, score changes |
| [0035](0035-special-visits.md)                      | Special visits: tie-in menus and spin-offs under their chain, out of its score   |
| [0036](0036-feed-numbers-shared-with-bonuses.md)    | Matching audio when the feed reuses or shifts episode numbers                    |
