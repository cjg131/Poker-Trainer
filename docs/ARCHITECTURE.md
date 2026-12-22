# Architecture

```
src/engine/     Game rules and math. No UI code.
  cards.ts        Cards as numbers 0..51, parsing, starting-hand classes
  evaluator.ts    5 to 7 card hand evaluator (one comparable number per hand)
  holdem.ts       The hand state machine for every game: blinds, antes, betting, draws, side pots
  equity.ts       Monte Carlo equity against ranges, exact heads-up equity, outs
  ranges.ts       Opening charts by seat, 3-bet / call / push-fold ranges
  features.ts     Made-hand tiers, draws, board texture
  rangeModel.ts   Narrows an opponent's range from their actions
  situation.ts    "What decision is this?" shared by bots and coach
  session.ts      Between hands: button, blind levels, busts, rebuys, payouts
src/bots/       Bot styles and decision logic
src/coach/      Post-hand review: grades every hero decision
src/content/    Concepts, lessons, drills, video catalog, timestamps
src/profiles/   Profiles, XP, stats, saving
src/games/      Registry of the 14 games and the mixed rotations
src/ui/         React screens
scripts/        Data generators, transcript tools, browser smoke test
```

## Why it's built this way

**Pure engine.** `applyAction(state, action)` returns a new state and never
touches the screen. That's what lets the coach replay a finished hand step by
step, lets the tests play 10,000 random hands to prove chips are never created
or lost, and lets bots and humans share the exact same rules.

**One brain for bots and coach.** The near-solver bots and the coach use the
same opening charts, the same range-narrowing model and the same equity
engine. `continueRange` in `ranges.ts` is the single answer to "someone raised,
which hands go on?", and `potOddsFor` in `holdem.ts` is the single answer to
"what price am I getting?". Keep it that way: when each side had its own 4-bet
rule, the coach praised calls the bots folded. Limit gets its own answers
inside the same function (`limitRange`): one more small bet is so cheap that a
player already in never folds to it, and nobody re-raises as a bluff. The limit big blind has its
own chart too (`limitBigBlind`), because it pays one small bet to win at least
three and a half. They can still differ on close
hands, because equity is estimated by random deals and bots mix their play.

**Price is what you can win.** You win from each player only as much as you put
in, so pot odds use `winnablePot`, not the whole pot. A 12bb stack facing a
100bb shove is playing for about 25bb. A big blind ante is dead money for the
main pot (`deadAnte`), not chips the others have to match.

**Saves are never thrown away.** `load` in `profiles/store.ts` keeps a second
copy of the last good save, sets a damaged one aside untouched, and won't write
over it until the player chooses. Restoring a backup is stricter: it replaces
everyone, so a file with pieces missing is refused.

**Offline from the first visit.** `scripts/sw-assets.ts` writes the build's file
list and a version into `sw.js`. Each build gets its own cache, and the old one
is deleted when the new one is ready.

**Styles bend a sound baseline.** Every bot starts from correct reasoning
(position, range, price) and its style bends it: a nit's ranges shrink, a
station's calling threshold drops, a maniac bluffs more. Low skill adds random
mistakes. That makes player types realistic: their leaks are exaggerations of
real habits, which is what the kids should learn to spot.

**Ranges, not hands.** The coach estimates what the opponent would usually
hold given how they played, not their actual cards. That's the habit being
taught, and it keeps the review honest: a call can be right even when it loses.

## Adding another game

1. Describe its rules in `src/engine/rules.ts` (cards, streets, how hands
   compare). `holdem.ts` already handles flop, stud and draw dealing.
2. The simulation bot (`gameBrain.ts`) and coach (`gameReview.ts`) work for any
   game the rules cover. Hold'em and plain PLO have their own, with charts.
3. Add concepts, lessons and video links in `src/content/`.
4. Add it to `src/games/registry.ts`. That puts it in the game picker.

## Tests

- Evaluator: checked against the full 2,598,960 five-card hand distribution.
- Engine: blinds, heads-up order, min-raise, incomplete all-in raises, side
  pots, odd chips, uncalled bets, antes, and a 10,000 hand fuzz test.
- Bots: full cash and tournament simulations; style VPIP ordering.
- Coach: known spots (UTG 72o open, BB fold of K9s, river value check,
  short-stack shove) get the expected grade.
- Content: every lesson answer index, every concept video, no em dashes.
- Service worker: run against a pretend browser (first visit, bad pages, updates).
- Count-outs drill: 3,000 questions checked card by card.
- `npm run smoke`: real-browser walkthrough of every screen.
- `npm run smoke:games`: real-browser hands of the other games.
- `npm run smoke:offline`: real-browser offline, damaged-save and restore checks.
