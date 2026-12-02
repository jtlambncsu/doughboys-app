"""Splitting long audio into pieces for Whisper (no dependencies, so CI can test it)."""

SAMPLE_RATE = 16000
# Whisper computes features for everything it's given at once: a 3-hour file peaked at 10.5 GB.
# Pieces of about 20 minutes keep memory around 3 GB however long the episode is.
PIECE_SECONDS = 20 * 60
# Cut in a pause within this far of each 20-minute mark, so no word is split.
CUT_WINDOW_SECONDS = 90


def cut_points(total_samples, speech):
    """Sample offsets that split the audio into ~20-minute pieces, each cut in a pause.

    `speech` is the VAD's list of {"start", "end"} sample offsets, in order.
    """
    pauses = [(a["end"] + b["start"]) // 2 for a, b in zip(speech, speech[1:]) if b["start"] > a["end"]]
    piece, window = PIECE_SECONDS * SAMPLE_RATE, CUT_WINDOW_SECONDS * SAMPLE_RATE
    cuts = [0]
    while total_samples - cuts[-1] > piece + window:
        target = cuts[-1] + piece
        near = [p for p in pauses if abs(p - target) <= window]
        cuts.append(min(near, key=lambda p: abs(p - target)) if near else target)
    cuts.append(total_samples)
    return cuts
