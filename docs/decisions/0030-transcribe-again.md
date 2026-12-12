# 0030. Transcribing back-catalogue episodes again, and stopping Whisper's loops

- **Status:** Accepted
- **Date:** 2026-12-12

## Context

A few back-catalogue transcripts (ADR 0026) have stretches where Whisper wrote the same line
over and over for minutes, so the read lost the scores in those stretches. Whisper feeds each
30-second window the text of the one before; once a window goes wrong, the next ones copy it.
The admin page (ADR 0027) only queues episodes that were never transcribed or that failed, and
the private transcripts repo's workflow can't invoke the starter Lambda.

## Decision

- The transcriber passes `condition_on_previous_text=False`, so each window starts fresh. This
  is the usual fix for Whisper's loops and costs little accuracy on a talk show.
- `retranscribe` in `apps/api/src/early/transfer.ts` puts kept back-catalogue episodes back to
  `queued`, with the feed's current audio link and no read. The starter picks them up within
  5 minutes, like any queued episode. Episodes read through Claude's API are left alone, and so
  are any already queued, transcribing or reading.
- The transcripts repo's workflow runs it as the `retranscribe` action with the exported file
  names, using the table access it already has, and deletes the old transcripts from the repo
  so the next export brings the new ones. Their new reads replace the old ones on import.

## Consequences

- Until the new read is imported, those episodes show no early scores.
- The old transcript stays in S3 until the new one overwrites it. If a run fails after its
  attempts, the starter reads the old transcript again, which only costs a wasted run.
- Each run claims its audio minutes against the monthly cap again.
