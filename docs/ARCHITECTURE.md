# Architecture

```
src/engine/     Game rules and math. No UI code.
  cards.ts        Cards as numbers 0..51, parsing, starting-hand classes
  evaluator.ts    5 to 7 card hand evaluator (one comparable number per hand)
  holdem.ts       No-limit hold'em state machine: blinds, antes, betting, side pots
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
src/games/      Registry of games (hold'em live, others planned)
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
engine. If the coach says "this is a fold", the strongest bots would fold it
too, so advice and opposition never contradict each other.

**Styles bend a sound baseline.** Every bot starts from correct reasoning
(position, range, price) and its style bends it: a nit's ranges shrink, a
station's calling threshold drops, a maniac bluffs more. Low skill adds random
mistakes. That makes player types realistic: their leaks are exaggerations of
real habits, which is what the kids should learn to spot.

**Ranges, not hands.** The coach estimates what the opponent would usually
hold given how they played, not their actual cards. That's the habit being
taught, and it keeps the review honest: a call can be right even when it loses.

## Adding another game

1. Write an engine next to `holdem.ts` with the same shape: `startHand`,
   `legalActions`, `applyAction`, results with pots. Stud and draw games need
   their own dealing and betting order; Omaha can reuse most of hold'em with a
   four-card hand and a "use exactly two" evaluator.
2. Add ranges/heuristics and a bot brain for it under `src/bots/`.
3. Add a coach under `src/coach/` that returns the same `HandReview` shape, so
   the review panel, profile stats and XP work unchanged.
4. Add concepts and lessons, link the game's videos (the "How to Play" videos
   are already in the catalog), and set its status to `ready` in
   `src/games/registry.ts`.

## Tests

- Evaluator: checked against the full 2,598,960 five-card hand distribution.
- Engine: blinds, heads-up order, min-raise, incomplete all-in raises, side
  pots, odd chips, uncalled bets, antes, and a 10,000 hand fuzz test.
- Bots: full cash and tournament simulations; style VPIP ordering.
- Coach: known spots (UTG 72o open, BB fold of K9s, river value check,
  short-stack shove) get the expected grade.
- Content: every lesson answer index, every concept video, no em dashes.
- `npm run smoke`: real-browser walkthrough of every screen.
