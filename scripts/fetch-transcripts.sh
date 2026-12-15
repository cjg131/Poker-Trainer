#!/usr/bin/env bash
# Downloads English captions for every video in a list (default: the whole channel,
# scripts/channel-videos.tsv) and turns each one into a small timestamped text file,
# transcripts/<id>.txt, one caption line per row: "<seconds>\t<text>".
#
# Run this on a home computer: YouTube blocks caption downloads from most cloud
# servers. Needs yt-dlp (brew install yt-dlp) and python3.
# Transcripts stay local (transcripts/ is gitignored); only what the indexing and
# knowledge scripts derive from them is committed.
#
# Usage:
#   bash scripts/fetch-transcripts.sh                              # whole channel
#   bash scripts/fetch-transcripts.sh scripts/teaching-videos.tsv  # one list
# Safe to re-run: videos already done (or known to have no captions) are skipped.
set -uo pipefail
cd "$(dirname "$0")/.."
list="${1:-scripts/channel-videos.tsv}"
mkdir -p transcripts
command -v yt-dlp >/dev/null || { echo "yt-dlp not found. Install with: brew install yt-dlp"; exit 1; }
touch transcripts/_none.txt
total=0; got=0; none=0
while IFS=$'\t' read -r id _secs _title; do
  [ -z "$id" ] && continue
  total=$((total + 1))
  if [ -s "transcripts/$id.txt" ]; then got=$((got + 1)); continue; fi
  if grep -qx "$id" transcripts/_none.txt; then none=$((none + 1)); continue; fi
  url="https://www.youtube.com/watch?v=$id"
  # Manual English captions first, then YouTube's auto captions.
  for langs in "en" "en-orig,en-US,en.*"; do
    yt-dlp --skip-download --write-subs --write-auto-subs --sub-langs "$langs" --sub-format json3 \
      --sleep-requests 1 -o "transcripts/$id.%(ext)s" -- "$url" >/dev/null 2>transcripts/_last-error.txt || true
    f=$(ls transcripts/"$id".*json3 2>/dev/null | head -1)
    [ -n "$f" ] && break
  done
  if [ -n "${f:-}" ]; then
    python3 scripts/json3-to-text.py "$f" "transcripts/$id.txt" && rm -f transcripts/"$id".*json3
    got=$((got + 1)); echo "[$total] ok $id"
  else
    if grep -qiE "sign in|bot|429|too many" transcripts/_last-error.txt; then
      echo "[$total] blocked by YouTube on $id, stopping. Wait an hour and re-run."; break
    fi
    echo "$id" >> transcripts/_none.txt; none=$((none + 1)); echo "[$total] no captions $id"
  fi
  sleep 2
done < "$list"
echo "Done. Transcripts: $got, no captions: $none, listed: $(grep -c . "$list")"
