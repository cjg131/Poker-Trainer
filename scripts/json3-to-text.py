#!/usr/bin/env python3
"""Turn a YouTube json3 caption file into "<seconds>\t<text>" lines.

Auto captions arrive as many tiny word events; this joins each caption event's
segments into one line and keeps its start time, which is all the indexer needs.
Usage: python3 scripts/json3-to-text.py in.json3 out.txt
"""
import json
import sys


def convert(src: str, dst: str) -> int:
    with open(src, encoding="utf-8") as fh:
        data = json.load(fh)
    rows = []
    for ev in data.get("events", []):
        segs = ev.get("segs")
        if not segs:
            continue
        text = "".join(s.get("utf8", "") for s in segs).replace("\n", " ").strip()
        if not text:
            continue
        sec = int(ev.get("tStartMs", 0)) // 1000
        if rows and rows[-1][0] == sec:
            rows[-1] = (sec, rows[-1][1] + " " + text)
        else:
            rows.append((sec, text))
    with open(dst, "w", encoding="utf-8") as fh:
        for sec, text in rows:
            fh.write(f"{sec}\t{text}\n")
    return len(rows)


if __name__ == "__main__":
    n = convert(sys.argv[1], sys.argv[2])
    if n == 0:
        sys.exit(1)
