#!/usr/bin/env bash
# Downloads English captions (auto-generated when that is all there is) for every
# teaching video in scripts/teaching-videos.tsv into transcripts/ as .json3 files.
#
# Run this on a home computer: YouTube blocks caption downloads from most cloud
# servers. Needs yt-dlp (brew install yt-dlp, or pip install yt-dlp).
# Transcripts stay local (transcripts/ is gitignored); only the timestamps that
# scripts/index-transcripts.ts derives from them are committed.
#
# Usage: bash scripts/fetch-transcripts.sh            # skips files already downloaded
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p transcripts
command -v yt-dlp >/dev/null || { echo "yt-dlp not found. Install with: brew install yt-dlp"; exit 1; }
total=0; got=0
while IFS=$'\t' read -r id _secs _title; do
  [ -z "$id" ] && continue
  total=$((total + 1))
  if ls "transcripts/$id".*json3 >/dev/null 2>&1; then got=$((got + 1)); continue; fi
  yt-dlp --skip-download --write-subs --write-auto-subs --sub-langs "en,en-US,en-orig" --sub-format json3 \
    --sleep-requests 1 -o "transcripts/%(id)s.%(ext)s" -- "https://www.youtube.com/watch?v=$id" >/dev/null 2>&1 \
    && got=$((got + 1)) || echo "no captions: $id"
  sleep 2
done < scripts/teaching-videos.tsv
echo "Transcripts available: $got of $total"
