# 0016. Early scores from episode audio (self-hosted Whisper + Claude)

- **Status:** Accepted
- **Date:** 2026-11-30

## Context

New episodes come from the podcast feed the day they're released, but their fork scores only
arrive when fans add the episode to the wiki, often a week or two later. The scores are said
out loud near the end of each episode, so the audio has them on day one.

Episodes run long: the last 52 averaged 2 h 18 min, the longest 3 h 22 min, about 120 hours of
audio a year. The owner asked specifically that this not run up a bill.

## Decision

Transcribe new episodes ourselves with open-source Whisper, then have Claude read the scores:

1. **Hourly starter Lambda** queues new, unscored main-show episodes (released in the last 3
   weeks) and starts the next one when none is running: one at a time.
2. **Fargate Spot task** (4 vCPU, 8 GB) runs `transcriber/`: downloads the MP3 linked from
   the official feed and transcribes it with faster-whisper's `small.en` model (baked into the
   image) on CPU, ~3x faster than real time, in ~20-minute pieces cut at pauses (whole-file
   feature extraction needed 10.5 GB for a 3-hour episode), then saves the transcript to S3.
3. **S3 event → reader Lambda**: Claude (structured outputs) reads the timestamped transcript
   and returns each person's score, unit, order and timestamp. Saved to the EarlyScores table;
   the owner gets an email. Failures are recorded and emailed; if a transcript exists, a
   retry only re-runs this step (never a second transcription).
4. **The API** adds them to episodes the wiki hasn't scored, labelled "Early scores", only when
   `EARLY_SCORES_PUBLIC` is on. Once the wiki has an episode, its scores win; the audio only
   adds people the wiki doesn't list (often the producers in the room), marked "From the
   audio". They never count toward any average or the leaderboard.

Cost controls: Spot (a few cents per episode); no NAT gateway (public subnets, a public IP,
a security group with no inbound rules); one task at a time; a monthly cap on audio hours
(default 40) enforced with an atomic DynamoDB counter before each start, with an email when
it's reached; the task stops itself after 4 hours; the existing AWS Budget alert.

Accuracy is checked before anything is shown: a test run on past episodes the wiki already
covers emails a scorecard per episode (people found, exact matches).

## Alternatives considered

- **AWS Transcribe**: simplest (managed, speaker labels) but ~$0.024/min, about $4.30 for a
  3-hour episode and ~$14/month. Fine technically; too pricey for a hobby app.
- **OpenAI's hosted transcription API**: ~$0.55-1.10 per long episode, but a second AI vendor,
  account and key, plus chunking around its upload size limit.
- **Transcribing only the end of the episode**: cheaper, but the scores' timing moves with
  dynamically inserted ads and segment order, so it would miss some.
- **Whisper in Lambda**: no GPU, 15-minute limit, and 10 GB of memory at most; a 3-hour
  episode doesn't fit.
- **Bigger Whisper models**: more accurate, several times slower. `small.en` hears scores and
  names well enough (see the test runs); revisit if they say otherwise.

## Consequences

- A Python container joins a TypeScript repo, built by `cdk deploy` (needs Docker in CI).
- Whisper has no speaker labels; Claude infers who's speaking from context ("Nick, what are you
  giving it?"). Test runs measure how well that works.
- We download each episode once, like a podcast app would. Only scores are shown, never audio
  or transcripts. Worth mentioning to the show if they ask.
- Dependencies are pinned: PyAV 16 broke faster-whisper 1.2.1 (see lessons learned).
- Guards learned from the Blank Check app's port of this pipeline: only audio links are
  transcribed (the feed's enclosure type; the transcriber refuses `text/*` and tiny files), a
  near-empty transcript is never sent to Claude, and the hourly starter checks each task with
  `ecs:DescribeTasks`. A task that stopped without a transcript is retried at once (on regular
  Fargate if Spot was the problem), and if its container never started, its minutes go back
  to the monthly cap. An episode that gives up after 3 attempts gets one more round of 3 on the
  next run, on regular capacity and with the feed's current audio link (`rounds`), before it's
  left failed for good.

## Explaining it in an interview

"I wanted scores the day an episode drops, but managed transcription would have cost more
than the rest of the app. So I run open-source Whisper on Fargate Spot, one task at a time
behind a monthly cap enforced by an atomic DynamoDB counter, and have Claude turn the
transcript into structured scores. Before showing anything, I backtested it against episodes
the fan wiki already scored."

## Update (2026-12-03): a reserve for new episodes

Test runs on past episodes used up December's whole cap in three days, and the week's new
episode then sat in the queue. The cap is now 52 hours by default, and test runs (episodes the
wiki already scored) stop at 40: the last 12 hours (`EARLY_NEW_EPISODE_RESERVE_HOURS`, about
five episodes) are kept for new releases.
