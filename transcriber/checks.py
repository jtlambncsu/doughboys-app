"""Sanity checks on what we downloaded (no dependencies, so CI can test them)."""

# A real episode is tens of megabytes; one minute of MP3 is about 1 MB.
MIN_AUDIO_BYTES = 1_000_000


class NotAudioError(Exception):
    """The link didn't give us an episode's audio (e.g. a web page)."""


def check_download(content_type, size):
    """Raise NotAudioError unless this looks like an episode's audio file."""
    kind = (content_type or "").split(";")[0].strip().lower()
    if kind.startswith("text/") or kind in ("application/json", "application/xhtml+xml"):
        raise NotAudioError(f"got {kind}, not audio")
    if size < MIN_AUDIO_BYTES:
        raise NotAudioError(f"only {size} bytes: too small to be an episode")
