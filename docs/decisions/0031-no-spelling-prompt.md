# 0031. No spelling-hint prompt for the transcriber

- **Status:** Accepted
- **Date:** 2026-12-12

## Context

After ADR 0030, three episodes were transcribed again and still had stretches of 10 to 20
minutes where one line repeated. In two of them the repeated line was a phrase from the
spelling-hint prompt passed to Whisper as `initial_prompt` ("Little Pink Spoons", "four forks
and a tine"). Whisper is known to copy its prompt into windows where it hears little speech.

## Decision

The transcriber passes no `initial_prompt`. The readers already know the hosts' names and the
fork scale, so a misspelled name in a transcript costs little.

## Consequences

- Names such as Wiger, Mitch and Erdbrink may be spelled as heard.
- The third episode's repeated line was not from the prompt, so this may not fix it.
