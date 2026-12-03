# 0019. Details from the audio: food verdicts, What to order, score changes

- **Status:** Accepted
- **Date:** 2026-12-03

## Context

Early scores (ADR 0016) already transcribe episodes and have Claude read the fork scores. The
transcript holds much more than the scores. The owner picked three things worth showing:
what each person thought of each item (to build a "What to order" list per chain), Snack or
Wack verdicts (for episodes whose wiki page doesn't have them) and score changes (when
someone revises a score, often for a past visit).

## Decision

Ask for all of it in the **same Claude call** that reads the scores: the structured-output
schema (`audioInsightsSchema` in `packages/shared`) gains `items`, `snackOrWack` and
`scoreChanges`. Notes are short paraphrases, never long quotes. The read Lambda stores them on
the early-scores record and lists them in the owner's email so they can be checked by eye.

The API serves them only when `AUDIO_INSIGHTS_PUBLIC` is `true` (separate from
`EARLY_SCORES_PUBLIC`):

- Episode pages get "What they thought of the food" (and Snack or Wack when the wiki has none).
- Chain pages get "What to order" / "Maybe skip" (`summarizeItems`: loved counts 2, liked 1,
  disliked −2, grouped by item name) and "Score changes" linking to the episode, matched to
  the chain with `chainSlug`. Everything is tagged "From the audio".

None of it changes any score or average.

## Alternatives considered

- **A separate Claude call per feature:** simpler prompts, but sends the ~30,000-token
  transcript three more times; one call with a bigger schema costs about the same as before.
- **Run it over the whole back catalogue now:** "What to order" would be much richer, but it
  means transcribing ~500 hours of audio. Deferred; if done, use the Message Batches API for
  the Claude part (about half price) and ask the owner first.
- **Keyword search in the transcript** for item names: no idea of who said what or whether
  they liked it.

## Consequences

- Only episodes that were transcribed have details, so most chains show nothing yet.
- Claude can mishear or misattribute; the email review and the switch guard against that,
  and labels make clear it's automatic.
- Transcripts read before this change need a re-read (no new transcription) to get details.

## Explaining it in an interview

"I already paid to transcribe the episode and to send it to the model, so the cheapest way to
get more out of it was to widen the structured-output schema in the same call rather than add
calls. The schema lives in a shared Zod package, so the extractor, the API and the React
components all agree on the shape. The aggregation, turning per-person verdicts into a ranked
'what to order' list, is a pure function with its own tests, and the whole thing ships dark
behind a flag until I've checked real output."
