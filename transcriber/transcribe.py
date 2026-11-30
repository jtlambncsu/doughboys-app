"""Transcribes one Doughboys episode for early scores (ADR 0016).

Runs as a Fargate Spot task started by the early-scores starter Lambda, with:
  EPISODE_SLUG, AUDIO_URL, OUTPUT_KEY  per episode (container overrides)
  TRANSCRIPTS_BUCKET, WHISPER_MODEL    from the task definition

Downloads the MP3 the official podcast feed points to, transcribes it with faster-whisper on
CPU, and saves {slug, model, duration, segments} as JSON to S3. Saving it triggers the Lambda
that has Claude read the scores. For a local run, set OUTPUT_FILE instead of the bucket.
"""

import json
import os
import shutil
import sys
import tempfile
import time
import urllib.request

from faster_whisper import WhisperModel

USER_AGENT = "doughboys-app-transcriber/0.1 (unofficial fan app; https://www.doughboysapp.com)"
# Spelling hints: names and words the show uses, so Whisper writes them correctly.
PROMPT = (
    "Doughboys podcast with Nick Wiger and Mike Mitchell (Mitch), Amelia Marino and Emma Erdbrink. "
    "Fork ratings: four forks, three forks and a tine, two tines. Little Pink Spoons."
)


def log(message):
    print(message, flush=True)


def download(url, path):
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=120) as response, open(path, "wb") as out:
        shutil.copyfileobj(response, out, length=1024 * 1024)
    log(f"downloaded {os.path.getsize(path) / 1e6:.0f} MB")


def transcribe(model_path, audio_path):
    started = time.time()
    model = WhisperModel(model_path, device="cpu", compute_type="int8")
    segments, info = model.transcribe(
        audio_path,
        language="en",
        # Skip silence and music beds; beam 1 is much faster and plenty for finding scores.
        vad_filter=True,
        beam_size=1,
        initial_prompt=PROMPT,
    )
    rows = []
    next_report = 600
    for segment in segments:
        rows.append(
            {"start": round(segment.start, 1), "end": round(segment.end, 1), "text": segment.text.strip()}
        )
        if segment.end >= next_report:
            minutes = (time.time() - started) / 60
            log(f"{segment.end / 60:.0f} of {info.duration / 60:.0f} min after {minutes:.1f} min")
            next_report += 600
    log(f"transcribed {info.duration / 60:.0f} min in {(time.time() - started) / 60:.1f} min")
    return info.duration, rows


def main():
    slug = os.environ["EPISODE_SLUG"]
    url = os.environ["AUDIO_URL"]
    model_path = os.environ.get("WHISPER_MODEL", "small.en")
    log(f"episode: {slug}")

    with tempfile.TemporaryDirectory() as tmp:
        audio = os.path.join(tmp, "episode.mp3")
        download(url, audio)
        duration, segments = transcribe(model_path, audio)

    body = json.dumps(
        {
            "slug": slug,
            "model": os.path.basename(model_path.rstrip("/")),
            "duration": round(duration, 1),
            "segments": segments,
        }
    )
    if os.environ.get("OUTPUT_FILE"):
        with open(os.environ["OUTPUT_FILE"], "w") as out:
            out.write(body)
        log(f"saved {os.environ['OUTPUT_FILE']}")
        return

    import boto3  # only needed in AWS

    bucket, key = os.environ["TRANSCRIPTS_BUCKET"], os.environ["OUTPUT_KEY"]
    boto3.client("s3").put_object(
        Bucket=bucket, Key=key, Body=body.encode(), ContentType="application/json"
    )
    log(f"saved s3://{bucket}/{key}")


if __name__ == "__main__":
    try:
        main()
    except Exception as error:  # noqa: BLE001 - log and fail the task; the starter retries
        log(f"failed: {error!r}")
        sys.exit(1)
