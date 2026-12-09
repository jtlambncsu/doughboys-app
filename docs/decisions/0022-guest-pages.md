# 0022. Guest pages: every episode a guest was on, and the scores they gave

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

The owner wanted guest pages like the ones in the sibling Blank Check app (its ADR 0025): a
list of guests and a page for each, with every episode they've been on. About 510 people
have been guests; a few regulars have been on dozens of times (the producers Emma Erdbrink,
Evan Susser and Yusong Liu on 80 to 120 episodes, mostly Doubles).

Two things differ from Blank Check:

- **The Doughboys wiki has no page per guest.** There's no photo, bio or link list to
  import. It has one "Guest List" page that links each guest to their episodes.
- **Guests rate the food.** Every episode's rating table has a row per guest, so the app
  can show what a guest thought, not just where they went.

Episodes name guests as fans write them on the wiki: "Alana Johnston 🔪", "Christine Nangle
#NangGang", "Jon \"The LGBTQanon Shaman\" Gabrus", "Allan McLeod aka. Molasses Boy",
"The Sloppy Boys (Jeff Dutton, …)", plus placeholders like "???".

## Decision

- **A guest is a slug of their cleaned name** (`guestId`, `cleanGuest` in
  `packages/shared/src/guests.ts`). Cleaning drops emoji, hashtags and brackets. It keeps a
  quoted or "aka" nickname separately, so pages can show it. It skips placeholders and the
  hosts and the producers who are on nearly every episode (Emma Erdbrink, Amelia Marino, and
  Casey Donahue, who worked on the show;
  `NOT_GUESTS`), even where the wiki lists them as guests. Spellings that differ only in
  punctuation or case are one guest.
- **Real duplicates go in a short alias list** (`GUEST_ALIASES`): "Jessica McKenna" → "Jess
  McKenna", "Michael Blaiklock" → "Mookie Blaiklock", theme-month costumes ("Top Dog Evan
  Susser"). This works like the chain overrides.
- **Everything is derived from the episodes on read.** `indexGuests` runs over the cached
  episode list. `GET /api/guests` returns the summaries and `GET /api/guests/:id` adds
  their episodes, the scores they gave (rating rows under their name), the average of
  those, the plates they were there for, and who they're often on with. Nothing is stored
  per guest, so no table and no import step.
- **In the app:**
  - `/guests` groups guests by how often they've been on (regulars 10+, frequent 5–9,
    repeat, one-time) and can be searched by name or nickname.
  - Each guest page shows their scores, average and plates, then their episodes (the
    episode list's rows).
  - Guest names on an episode page link to their pages.
  - Guests get initials tiles, since there are no photos.

### Update: graders and hot takes (2026-12-09)

Each guest's score on an episode is compared with the average of everyone else's scores there
(hosts and other guests; shared rows and scores off the 0–5 scale left out, `scoreVsTable`).
The mean of those gaps is `vsTable` on every guest summary ("Tough grader −0.34"), and a
guest's page lists their **hot takes**: the five biggest disagreements of a point or more.
The Guests page ranks the toughest and easiest graders among guests with 5+ compared
episodes. The list route reads every episode's ratings through the cached `listRatings()`
scan (ADR 0024). Comparing against the same table, not the show's overall average, keeps a
guest who only came on for great (or awful) food from looking tough or easy.

## Alternatives considered

- **Merge spellings automatically from the wiki's Guest List.** I tried it: matching each
  listed guest to the episode names that share a surname fixed about a dozen names. It
  also made wrong merges ("Robin Neher" into "David Neher"), and the list's own names carry
  emoji too. A reviewed alias list is safer for so few cases.
- **Clean the names during the import and store them.** That needs a re-import before
  anything shows, and the raw names are worth keeping: the episode page shows them as
  written (the 🔪 stays) and links each to its guest.
- **A Guests table with profiles.** There's no source for profiles. If the wiki adds guest
  pages, a profile file like Blank Check's can be layered on without changing guest IDs.

## Consequences

- A guest whose name is spelled very differently in two places shows as two guests until
  it's added to `GUEST_ALIASES`.
- The wiki parser now splits "Group (A, B)" into the group and each member. Until the next
  import, the guest code splits the stored pieces the same way.
- The guest page reads all of a guest's episodes in one batch (`getEpisodes`). For the
  busiest guest that's about 120 episodes, well within one request.

## Explaining it in an interview

Guests were already in the data as free-text names on each episode, so guest pages are a
derived view: no new storage, no migration. The work was in identity. The names are
hand-typed by fans, with emoji, hashtags and nicknames. I normalized them with one shared
function that both the API and the web app use. A slug became the guest's ID, and a small
reviewed alias table covered the few real duplicates. I measured an automatic merge from
the wiki's guest list first, and chose the manual table because the automatic one made
wrong merges. Because the slug is computed, not stored, I can change the rules at any time
without migrating anything.
