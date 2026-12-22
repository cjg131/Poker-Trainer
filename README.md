# Poker Trainer

A poker trainer for the family: play hold'em and 13 other games against bots, get a coach's
breakdown after every hand, and jump to the exact spot in Daniel Negreanu's
YouTube videos (youtube.com/@dnegspoker) where he teaches the idea behind it.

The coach is not Daniel and never speaks as him. It teaches the concepts in
its own words and points back to his videos.

## What's in it

- **Table**: 14 games: no-limit and limit hold'em, PLO, Omaha hi-lo (limit and
  pot-limit), Big O, stud, stud hi-lo, razz, 2-7 triple and single draw, A-5
  triple draw, badugi and short deck, plus HORSE, 8-game and dealer's choice.
  Heads-up, 6-max or 9-handed (fewer seats in stud and draw). Cash games and
  sit-and-go tournaments, with a Cash / Tournament switch right at the table.
  Tournaments have rising blinds, a big blind ante from level 3, busts and payouts.
- **Opponents**: a 0 to 100 slider per player. Left side is cartoon player
  types (nit, rock, maniac, calling station, recreational) whose leaks are easy
  to spot; the middle is solid regulars; the right side is near-solver bots
  that play standard ranges, price-based calls and balanced bets.
- **Coach**: after each hand it replays every decision you made, grades it
  (great, good, okay, mistake, big mistake), shows your equity against the
  opponent's likely range next to the pot odds you needed, suggests the better
  play, and links the concept with the video and timestamp.
- **Profiles**: one per person with its own level, XP, settings, stats and
  lessons. Four tracks: Little learner (4 to 7, card games only), Kid (8 to
  11), Teen (12 to 17), Adult. Kid tracks get simpler coaching language.
- **Parent view**: progress for everyone, weakest concepts, cap on opponent
  strength, tournament on/off, PIN lock, backup and restore.
- **Lessons**: 54 short read, watch and quiz lessons from the basics
  through tournaments and the mental game, plus a unit for each of the other games.
- **Drills**: generated practice in rounds of ten: which hand wins, name the
  hand, raise or fold by position, pot odds, counting outs, shove or fold,
  find the nuts. Plus four card games for the youngest player.
- **Library**: 63 concepts, 160 teaching videos grouped by series, and 1,429
  short notes from the channel, each linked to the minute it comes from.

Everything runs in the browser. Progress is saved on the device
(localStorage). The app keeps a second copy of the last save that opened
cleanly and falls back to it if the main one is damaged. That doesn't help if
the browser's data is cleared or the device is lost, so use Parent view to
download a backup. The parent PIN keeps kids out of the settings; it is stored
as plain text, so don't reuse a real one.

After one visit the app works offline.

## Run it

```bash
npm install
npm run dev        # local dev server
npm test           # unit tests (engine, bots, coach, content, profiles)
npm run typecheck
npm run build      # production build in dist/
npm run smoke:offline  # real browser: offline and damaged-save checks (after a build)
```

## Video timestamps

`src/content/videos.ts` lists the teaching videos (generated from the channel's
upload list). Concepts link to those videos. To add exact timestamps:

```bash
npm run transcripts:fetch   # on a home computer; YouTube blocks cloud servers
npm run transcripts:index   # writes src/content/timestamps.json
```

The transcripts stay local (gitignored). Only the derived timestamps are committed.

## Layout

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how the pieces fit and how
to add another game, and [docs/IOS.md](docs/IOS.md) for the iPhone/iPad build.
