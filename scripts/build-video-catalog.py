#!/usr/bin/env python3
"""Builds src/content/videos.ts from scripts/teaching-videos.tsv.

teaching-videos.tsv is the hand-picked teaching subset of channel-videos.tsv
(the full @dnegspoker upload list from `yt-dlp --flat-playlist`).
Run from the repo root: python3 scripts/build-video-catalog.py
"""
import json

SERIES = [
    ('How to WIN at POKER in 2024', 'win-2024'), ('How to WIN $3,000,000', 'win-3m'),
    ('HIGH STAKES POKER TAKES', 'hsp-takes'), ('6 MAX POKER', 'six-max-theory'),
    ('MODERN POKER THEORY - $25,000', 'modern-theory-shr'), ('MODERN POKER Theory IN ACTION', 'modern-theory-wsop'),
    ('Old School VS New School', 'old-vs-new'), ('STAGE', 'tourney-stages'), ('Round', 'pgt-reviews'),
    ('Hand Breakdowns', 'hand-breakdowns'), ('Showdown', 'pgt-reviews'), ('How to Play', 'how-to-play'),
]
GAMES = [
    ('triple draw', '27td'), ('2-7 nl', '27sd'), ('2-7', '27sd'), ('stud hi-lo', 'stud8'), ('stud 8', 'stud8'), ('stud/omaha 8', 'stud8'),
    ('omaha hi-lo', 'o8'), ('omaha 8', 'o8'), ('plo8', 'plo8'), ('razz', 'razz'),
    ('limit hold', 'limit-holdem'), ('pot limit omaha', 'plo'), ('7 card stud', 'stud'), ('stud hand', 'stud'), ('stud', 'stud'),
    ('short deck', 'shortdeck'), ('shortdeck', 'shortdeck'), ("dealer's choice", 'mixed'), ('dealers choice', 'mixed'),
    ('dealer’s choice', 'mixed'), ('8 game', 'mixed'), ('mixed game', 'mixed'), ('mixed omaha', 'mixed'), ('plo', 'plo'), ('mixed games', 'mixed'),
]
# Vlogs whose titles do not say which game they teach (checked against the transcripts).
OVERRIDES = {'lpnVExPH22Q': 'mixed', 'K047oCe1ahs': 'mixed', '9PrwdvtqjLo': '27td'}


def series(t):
    for p, s in SERIES:
        if p.lower() in t.lower():
            return s
    return 'quick-tips'


def game(t):
    for k, g in GAMES:
        if k in t.lower():
            return g
    return 'nlhe'


rows = [l.rstrip('\n').split('\t') for l in open('scripts/teaching-videos.tsv', encoding='utf-8') if l.strip()]
out = [{'id': v, 'title': t.strip(), 'seconds': int(float(d)) if d not in ('NA', '') else 0,
        'series': series(t), 'game': OVERRIDES.get(v, game(t))} for v, d, t in rows]
# Vlogs about the non-hold'em games get their own shelf instead of "Quick Strategy Tips".
for o in out:
    if o['series'] == 'quick-tips' and o['game'] not in ('nlhe', 'plo', 'limit-holdem') and 'VLOG' in o['title'].upper():
        o['series'] = 'other-games'
tmpl = open('scripts/videos.template.ts', encoding='utf-8').read()
open('src/content/videos.ts', 'w', encoding='utf-8').write(tmpl.replace('__VIDEOS__', json.dumps(out, indent=1, ensure_ascii=False)))
print(f'{len(out)} videos written')

# Every upload, compact, so "also covered here" links into any video on the
# channel can show the real title: [[id, seconds, title], ...]
allrows = [l.rstrip('\n').split('\t') for l in open('scripts/channel-videos.tsv', encoding='utf-8') if l.strip()]
channel = [[v, int(float(d)) if d not in ('NA', '') else 0, t.strip()] for v, d, t in allrows]
with open('src/content/channel.json', 'w', encoding='utf-8') as fh:
    json.dump(channel, fh, ensure_ascii=False, separators=(',', ':'))
    fh.write('\n')
print(f'channel.json: {len(channel)} uploads')
