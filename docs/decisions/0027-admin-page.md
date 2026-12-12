# 0027. An admin page, for a Cognito group, to watch early scores and queue them

- **Status:** Accepted
- **Date:** 2026-12-11

## Context

Early scores ([ADR 0016](0016-early-scores-from-audio.md)) and the back catalogue
([ADR 0026](0026-back-catalogue-read-outside-the-api.md)) run on their own. The only ways to
see what had been done were the DynamoDB table, the logs and the emails, and queueing an
episode meant invoking the starter from CloudShell. With the back catalogue under way (about
570 episodes, a few at a time, read outside Claude's API through a private repo), the owner
wanted a page like the Blank Check tracker's admin page: how far it has got, what's happening
now, and each episode's stage.

## Decision

- **Who is an admin: a Cognito user pool group, `admins`** (created by CDK). Cognito puts
  `cognito:groups` in both tokens.
  - The API checks the verified access token's claim (`requireGroup`, behind `requireUser`).
    API Gateway's HTTP APIs pass a list claim as one string ("[admins]"), so
    `groupsFromApiGateway` reads both forms. The two admin routes need a token at API Gateway
    too.
  - The web app reads the ID token's claim only to decide whether to show the page; the API
    still enforces access. To anyone else `/admin` doesn't exist.
  - Membership is a CLI command (docs/DEPLOYMENT.md, "The admin page").
- **One page, `/admin`**, linked from the account page for admins. It shows:
  - this month's audio against the cap, and where the back catalogue stops;
  - the back catalogue: how many of the catalogue's episodes are read, how it's being read
    (through the API, or outside it), and counts for transcribing now (of the limit), queued,
    transcribed and waiting for the export, in the transcripts repo waiting to be read, being
    read, read outside the API, read through the API, failed and not started;
  - every main-series episode with a number, newest first, with its stage and the useful
    detail for it, filters by stage, and search.
- **Two new fields, for the page:** the transcripts repo's export marks records `exportedAt`
  after its push (`scripts/markExported.ts`, by the slug inside each file), and imported reads
  are `readVia: 'import'`.
- **Queueing reuses the starter's test run.** Ticking episodes and pressing Queue makes the API
  invoke the starter Lambda asynchronously with `{"numbers": [...]}` (and `force` when a failed
  one is among them). Episodes queued this way aren't back catalogue: they go ahead of it, may
  use the whole cap, and are read through Claude's API (about $0.20 each), which the page says.
  Only episodes not started yet, or failed ones, can be queued; at most 25 at a time.
- **When it's read, inside the back catalogue panel** (shown while the back catalogue is read
  outside the API): when it's read and how fast it's going, in three short paragraphs like
  Blank Check's admin page (it started as a separate panel of its own). The back catalogue is read by a scheduled Claude routine
  that checks the transcripts repo at 8:47 AM, 12:47 PM, 4:47 PM and 8:47 PM Chicago time until
  Jan 9, 2027, starting an export first and opening a pull request of reads. The app can't see
  that routine, so its times live in `READING_SCHEDULE` (packages/shared) and must be changed by
  hand with it. It shows the next check, the last batch read with a link to its pull request,
  how many were read in the last day, and how many are transcribed a day with a rough finish
  date at that rate, flagged when it falls after the schedule ends. When the month's back-catalogue cap would run
  out first, it says how many more episodes fit this month. The rate times transcriptions by
  `startedAt`, near enough for a daily figure.
- **Imported reads remember their pull request** (`readsPr`): the import step asks GitHub which
  pull request the merged commit came from and passes it as `READS_PR`. The API passes on the
  repo's name (`EARLY_TRANSCRIPTS_REPO`, from `TRANSCRIPTS_REPO`) to build the link.
- **Only status is sent:** the API maps records to `AdminEarlyRecord`, without transcripts,
  scores or what was read from them.

## Alternatives considered

- **An allow-list of user IDs in an environment variable**: every change is a deploy, and the
  web app can't tell from the token. Groups are Cognito's built-in roles and are in the token.
- **The admin API writing queued records itself**: it would need write access to the table and
  a copy of the starter's rules. Invoking the starter keeps one owner of the pipeline.
- **Queueing back-catalogue episodes to be read outside the API**: they'd still wait behind
  the transcriptions already queued and the next export, so queueing wouldn't make them
  sooner. Hand-queued episodes are the ones wanted now, so they're read through the API.

## Consequences

- The API Lambda gets the starter's settings (`EARLY_AUDIO_CAP_HOURS`, `EARLY_MAX_RUNNING`,
  `EARLY_BACKLOG`, `EARLY_READ_BACKLOG`), the starter's name and permission to invoke it, and
  reads the early-scores table whether or not early scores are public.
- Locally, the dev fan is an admin, against an empty in-memory pipeline.
