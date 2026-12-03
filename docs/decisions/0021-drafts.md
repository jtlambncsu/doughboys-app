# 0021. Drafts

- **Status:** Accepted
- **Date:** 2026-12-03

## Context

Many episodes have a draft: the hosts and guests take turns picking the best of something
(cookies, fireworks, things to do after Thanksgiving dinner), sometimes as a whole Doughboys
Double episode, sometimes as a segment of a regular one ("À La Mode Drafthouse"), sometimes
as a "Mount Rushmore" or an auction. The owner wanted them in their own section, like
tournaments (ADR 0017).

The wiki tags these pages `[[Category:Draft]]` (33 today). The boards are tables, but no two
are laid out alike: a column per person or a row per person, picks as image captions, overall
pick numbers in brackets, trades in the notes.

## Decision

Same shape as tournaments:

- **Find them for free:** the import already downloads every episode page; `isDraftPage`
  spots the category tag in its text. No extra wiki requests.
- **Claude reads the board** (`apps/api/src/drafts/claude.ts`, structured outputs with
  `draftReadingSchema`): topic, format, each drafter's picks by round, a winner only if the
  episode named one, and a short summary. Pages are cached by a hash of their text in a
  `Drafts` table, so each is read once and again only when fans edit it.
- **API:** `/api/drafts` (list) and `/api/drafts/:id` (with the board). Ids are slugs of the
  title, since titles can hold "?" and "/" (see lessons learned). Episodes with a draft link
  to it.
- **Web:** a Drafts page (cards with topic, who drafted and who won), a board page with each
  person's picks in round order, a link from the episode, and a nav link.

## Alternatives considered

- **Parse the tables in code:** they vary too much; a parser would need a rule per layout and
  break on the next one fans invent.
- **Fetch the category from the wiki API:** one more request each import, for a fact already
  in the page text.
- **Store boards on the episode record:** mixes Claude's readings into wiki data that's
  replaced every day; a separate table keeps the cache stable.

## Consequences

- The first import after deploy reads ~33 pages (well under a dollar); later imports read
  only new or edited ones.
- Claude can misread a board; the page says it's read automatically and links the episode.
- Picks from a draft segment of a regular episode show up too, which is what fans would expect.

## Explaining it in an interview

"I reused a pattern from the tournaments feature: free-form, hand-edited wiki pages go
through an LLM with a strict output schema, and the result is cached by a content hash, so
the cost is one call per page edit rather than per request. Detection is free because the
category tag is already in the page text we download. The rest is ordinary REST plus React
Query, with the shared Zod schema keeping the API and the UI in agreement."
