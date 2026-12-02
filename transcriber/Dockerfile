# The early-scores transcriber (ADR 0016). Built and pushed by `cdk deploy`.
FROM python:3.12-slim

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Bake the Whisper model into the image, so tasks never download it at run time.
# (Xet off: plain downloads are simpler and work behind more proxies.)
RUN HF_HUB_DISABLE_XET=1 python -c \
    "from faster_whisper import download_model; download_model('small.en', output_dir='/models/small.en')"
ENV WHISPER_MODEL=/models/small.en

COPY checks.py pieces.py transcribe.py ./

# Never run as root, and never run forever: a stuck task stops itself after 4 hours.
USER nobody
ENTRYPOINT ["timeout", "4h", "python", "transcribe.py"]
