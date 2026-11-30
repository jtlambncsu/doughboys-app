# Transcriber

Turns an episode's audio into a transcript for early scores ([ADR 0016](../docs/decisions/0016-early-scores-from-audio.md)).
Python, because [faster-whisper](https://github.com/SYSTRAN/faster-whisper) (an efficient
version of OpenAI's open-source Whisper model) is a Python library.

- `transcribe.py`: downloads the MP3, transcribes it on CPU, saves JSON to S3.
- `Dockerfile`: the image `cdk deploy` builds and ECS runs on Fargate Spot. The model
  (`small.en`) is baked in.

Speed on 4 vCPUs: about 2.7× faster than real time, so a 3-hour episode takes about an hour
and costs a few cents.

## Running it locally

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
EPISODE_SLUG="Magpies with Andrea Jin" AUDIO_URL="<mp3 url from the feed>" \
  OUTPUT_FILE=transcript.json .venv/bin/python transcribe.py
```

## Upgrading

Versions are pinned in `requirements.txt`. PyAV must stay below 16 until faster-whisper
supports it (16 removed an option it passes, and every transcription fails). After an
upgrade, run one episode locally before deploying.
