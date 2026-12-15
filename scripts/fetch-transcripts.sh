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
#   JOBS=4 bash scripts/fetch-transcripts.sh                       # 4 downloads at once
# Safe to re-run: videos already done (or known to have no captions) are skipped.
set -uo pipefail
cd "$(dirname "$0")/.."
list="${1:-scripts/channel-videos.tsv}"
mkdir -p transcripts
command -v yt-dlp >/dev/null || { echo "yt-dlp not found. Install with: brew install yt-dlp"; exit 1; }
touch transcripts/_none.txt transcripts/_agegate.txt
jobs="${JOBS:-1}"
if [ "$jobs" -gt 1 ] && [ -z "${SHARD:-}" ]; then
  # Deal the list into $jobs shards and run one worker per shard.
  for i in $(seq 0 $((jobs - 1))); do
    awk -v n="$jobs" -v i="$i" 'NR % n == i' "$list" > "transcripts/_shard$i.tsv"
    SHARD=$i bash "$0" "transcripts/_shard$i.tsv" &
  done
  wait
  echo "All shards done. Transcripts: $(ls transcripts/*.txt | grep -vc '/_') of $(grep -c . "$list")"
  exit 0
fi
err="transcripts/_err${SHARD:-0}.txt"
total=0; got=0; none=0
while IFS=$'\t' read -r id _secs _title; do
  [ -z "$id" ] && continue
  total=$((total + 1))
  if [ -s "transcripts/$id.txt" ]; then got=$((got + 1)); continue; fi
  if grep -qx -- "$id" transcripts/_none.txt; then none=$((none + 1)); continue; fi
  if [ -z "${RETRY_AGEGATE:-}" ] && grep -qx -- "$id" transcripts/_agegate.txt 2>/dev/null; then continue; fi
  url="https://www.youtube.com/watch?v=$id"
  # COOKIES_FROM=chrome (or safari) signs requests in as your browser's YouTube account,
  # which is what age-gated videos need. The cookies are read locally and never stored here.
  cookie_args=()
  [ -n "${COOKIES_FROM:-}" ] && cookie_args=(--cookies-from-browser "$COOKIES_FROM")
  # Or COOKIES_FILE=path/to/cookies.txt exported from a browser extension (keep it out of git).
  [ -n "${COOKIES_FILE:-}" ] && cookie_args=(--cookies "$COOKIES_FILE")
  # Manual English captions first, then YouTube's auto captions.
  for langs in "en" "en-orig,en-US,en.*"; do
    yt-dlp --skip-download --write-subs --write-auto-subs --sub-langs "$langs" --sub-format json3 \
      --sleep-requests 1 ${cookie_args[@]+"${cookie_args[@]}"} -o "transcripts/$id.%(ext)s" -- "$url" >/dev/null 2>"$err" || true
    f=$(ls transcripts/"$id".*json3 2>/dev/null | head -1)
    [ -n "$f" ] && break
  done
  if [ -n "${f:-}" ]; then
    python3 scripts/json3-to-text.py "$f" "transcripts/$id.txt" && rm -f transcripts/"$id".*json3
    got=$((got + 1)); echo "[$total] ok $id"
  else
    if grep -qiE "not a bot|HTTP Error 429|too many requests" "$err"; then
      echo "[$total] blocked by YouTube on $id, stopping. Wait an hour and re-run."; break
    fi
    if grep -qi "confirm your age" "$err"; then
      # Age-gated (gambling content): YouTube only serves these to a signed-in account.
      grep -qx -- "$id" transcripts/_agegate.txt 2>/dev/null || echo "$id" >> transcripts/_agegate.txt
      echo "[$total] age-gated $id"; sleep 2; continue
    fi
    echo "$id" >> transcripts/_none.txt; none=$((none + 1)); echo "[$total] no captions $id"
  fi
  sleep 2
done < "$list"
echo "Done. Transcripts: $got, no captions: $none, listed: $(grep -c . "$list")"
