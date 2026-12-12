# 0026. The back catalogue: transcribe on AWS, read outside Claude's API

- **Status:** Accepted
- **Date:** 2026-12-11

## Context

Food verdicts, What to order, Snack or Wack and score changes (ADR 0019) only exist for
episodes we've transcribed, so most chains show nothing. ADR 0019 deferred the back catalogue
(about 500 hours of audio) and asked for the owner's go-ahead first.

The owner has a time-limited Claude credit (until January 9, 2027) that can't pay for API calls
but can pay for Claude reading transcripts in a Claude session. So the plan is to transcribe the
back catalogue on AWS as usual and have the reading done there, at no API cost. The Blank Check
app did the same (its ADR 0039), with one difference here: **this repo is public**, so
transcripts can't be passed through a branch or an Actions artifact here (both are public, and
ADR 0016 promises transcripts are never shown).

## Decision

1. **`EARLY_BACKLOG=true`** makes the starter also queue every past main-show episode that has
   no record yet (`kind: 'backlog'`). They wait behind new episodes and test runs, go newest
   first, and like test runs stop before the reserve for new episodes.
2. **Kept, not read:** when a back-catalogue transcript lands, the read Lambda marks it
   `transcribed` and doesn't call Claude's API. `EARLY_READ_BACKLOG=true` sends them to the API
   instead. New episodes and test runs are read through the API either way. The default is off,
   so turning on the back catalogue can't run up an API bill by itself.
3. **Faster:** `EARLY_MAX_RUNNING` (default 1) runs several transcriptions at once, and the
   starter runs every 5 minutes instead of hourly, so the next episode starts soon after one
   finishes (it was every 20 minutes at first; at one episode at a time the wait added about a
   day across the back catalogue).
4. **A private transcripts repo** (`TRANSCRIPTS_REPO`, `TRANSCRIPTS_REPO_ID`) holds the transcripts
   and the reads. Its workflow (`docs/transcripts-repo/transfer.yml`) checks out this repo's
   code, assumes the `doughboys-github-transcripts` role (only from its `main`), exports
   transcripts with `scripts/exportTranscripts.ts` and, when reads are merged into `reads/`,
   imports them with `scripts/importReads.ts`. The role can read transcripts and the episodes,
   and read and write the early-scores table; nothing else.
5. Each read is checked against the same schema the API's reads use (`readingSchema`) and
   compared with the wiki's scores (`check`), so its accuracy is visible like a test run's. An
   import never replaces a read made through the API unless forced.

## Alternatives considered

- **Read the back catalogue through the API** (Message Batches, about half price): roughly
  $0.10 an episode, $50-60 in all. Still the fallback (`EARLY_READ_BACKLOG=true`) once the
  credit is gone.
- **A private branch or artifact in this repo:** not possible in a public repo.
- **Make this repo private:** it's public on purpose (a portfolio), and only the transcripts
  need hiding.
- **A personal access token** letting this repo's workflow push to the private one: a
  long-lived secret to manage; the OIDC role needs none.

## Consequences

- About 500 hours of Fargate Spot (a few cents per episode, roughly $10-20 in all) on the AWS
  account, shared with the owner's other apps' Fargate Spot quota.
- `transcribed` is a new status: such episodes have a transcript but no read yet.
- The reads are made by a person-supervised Claude session, not this code; the schema check and
  the wiki comparison on import are what keep them honest.

## Explaining it in an interview

"The repo is public, but the transcripts can't be. So the pipeline keeps back-catalogue
transcripts in a private bucket, and a separate private repo's workflow moves them in and out
through a narrowly scoped AWS role that only that repo's main branch can assume via OIDC. The
reads come back as JSON that has to pass the same Zod schema as the API's own reads, and each
one is scored against the fan wiki before it's stored."
