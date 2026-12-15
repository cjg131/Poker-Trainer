import { Card, rankOf, suitOf } from './cards';
import { evaluate, categoryOf, Category } from './evaluator';
import { HandState, upCards } from './holdem';
import { lowRank, badugi } from './lowball';
import { Rng, makeRng } from './rng';
import { deckFor, familyOf, holeCount, isDrawStreet, isSplit, lowValue, mainValue, RulesConfig, GameVariant } from './rules';

/**
 * Equity for every game, by simulation.
 *
 * Hold'em and PLO have their own range models (ranges.ts, omaha.ts). For the
 * other games we estimate a player's share of the pot by dealing out the
 * rest of the hand many times: opponents get random cards for whatever we
 * cannot see (stud upcards and the board are known and taken out of the
 * deck), the remaining board or stud cards are dealt, and draw games play
 * out their remaining draws with a sensible drawing strategy. Split games
 * count half pots and quarters exactly. Opponents who bet or raised this
 * hand are dealt "the better of two or three" random hands, a cheap way to
 * say that aggression means strength.
 */

export interface SimOptions {
  trials?: number;
  rng?: Rng;
  seed?: number;
}

/** Quick strength of a hand right now, used to make bettors' simulated hands stronger. */
export function quickStrength(c: RulesConfig, hole: readonly Card[], board: readonly Card[]): number {
  const v = c.variant ?? 'holdem';
  if (v === 'draw27' || v === 'drawA5' || v === 'badugi') {
    // Fewer cards to draw and lower cards are better.
    const keep = drawKeep(v, hole, 2);
    const ranks = keep.map((x) => (v === 'draw27' ? rankOf(x) + 2 : lowRank(x)));
    return keep.length * 20 - Math.max(0, ...ranks);
  }
  if (v === 'razz') {
    const ranks = new Set(hole.map(lowRank).filter((r) => r <= 8));
    return ranks.size * 10 - Math.max(0, ...hole.map(lowRank)) / 2;
  }
  if (familyOf(c) === 'flop' && board.length < 3) {
    // Before the flop: pairs, suits, connected and low cards (for split games).
    const r = hole.map(rankOf);
    let sc = r.reduce((a, x) => a + x, 0) / hole.length;
    if (new Set(r).size < r.length) sc += 6;
    if (new Set(hole.map(suitOf)).size < hole.length) sc += 3;
    if (isSplit(c)) sc += hole.filter((x) => lowRank(x) <= 3).length * 4 + (hole.some((x) => rankOf(x) === 12) ? 5 : 0);
    return sc;
  }
  const hi = categoryOf(mainValue(c, hole, board.length >= 3 ? board : [])) * 10;
  const lo = isSplit(c) ? hole.filter((x) => lowRank(x) <= 8).length * 2 : 0;
  return hi + lo + hole.reduce((a, x) => a + rankOf(x), 0) / 10;
}

// ---------- Drawing strategy ----------

/**
 * Which cards to keep in a draw game. Keep low cards of different ranks
 * (different suits too in badugi); in 2-7 an ace is a high card and pairs,
 * straights and flushes have to be broken. With draws to come, a rough
 * high card is thrown to draw smoother.
 */
export function drawKeep(variant: GameVariant, hole: readonly Card[], drawsLeft: number): Card[] {
  if (variant === 'badugi') {
    let best: Card[] = [];
    let bestV = -Infinity;
    const n = hole.length;
    for (let mask = 1; mask < 1 << n; mask++) {
      const sub = hole.filter((_, k) => mask & (1 << k));
      if (new Set(sub.map(suitOf)).size !== sub.length || new Set(sub.map(rankOf)).size !== sub.length) continue;
      const v = badugi(sub) - sub.filter((x) => lowRank(x) > (drawsLeft > 1 ? 8 : 10)).length * 1e6;
      if (v > bestV) { bestV = v; best = sub; }
    }
    if (best.length === 4) return best; // made badugi: the caller decides whether to break it
    return best.filter((x) => lowRank(x) <= (drawsLeft > 1 ? 9 : 11));
  }
  const val = (x: Card) => (variant === 'draw27' ? rankOf(x) + 2 : lowRank(x));
  // Lowest card of each rank; never an ace in 2-7.
  const byRank = new Map<number, Card>();
  for (const x of hole.slice().sort((a, b) => val(a) - val(b))) {
    if (variant === 'draw27' && rankOf(x) === 12) continue;
    if (!byRank.has(val(x))) byRank.set(val(x), x);
  }
  let keep = [...byRank.values()].sort((a, b) => val(a) - val(b));
  const cap = drawsLeft >= 2 ? 8 : drawsLeft === 1 ? 9 : 10;
  keep = keep.filter((x) => val(x) <= cap);
  if (variant === 'draw27' && keep.length === 5) {
    // A made straight or flush has to be broken: drop the top card.
    const high = evaluate(keep);
    if (categoryOf(high) === Category.Straight || categoryOf(high) === Category.Flush || categoryOf(high) === Category.StraightFlush) keep = keep.slice(0, 4);
  }
  return keep.slice(0, 5);
}

/** Should a made hand stand pat? Smooth enough for how many draws are left. */
export function standPat(variant: GameVariant, hole: readonly Card[], drawsLeft: number): boolean {
  if (variant === 'badugi') {
    const v = badugi(hole);
    if (Math.floor(v / 16 ** 4) < 4) return false;
    const top = Math.max(...hole.map(lowRank));
    return top <= (drawsLeft >= 2 ? 10 : 13);
  }
  const keep = drawKeep(variant, hole, drawsLeft);
  if (keep.length < 5) return false;
  const top = Math.max(...keep.map((x) => (variant === 'draw27' ? rankOf(x) + 2 : lowRank(x))));
  return top <= (drawsLeft >= 2 ? 9 : drawsLeft === 1 ? 10 : 13);
}

/** The standard discard for a hand: nothing when pat, otherwise everything not kept. */
export function standardDiscard(variant: GameVariant, hole: readonly Card[], drawsLeft: number): Card[] {
  if (standPat(variant, hole, drawsLeft)) return [];
  const keep = drawKeep(variant, hole, drawsLeft);
  return hole.filter((x) => !keep.includes(x));
}

/** Draws still to come, counting the one in progress. */
export function drawsLeft(s: HandState): number {
  const idx = s.streets.indexOf(s.street);
  const later = s.streets.slice(idx + (s.drawing ? 0 : 1)).filter(isDrawStreet).length;
  return later;
}

// ---------- Equity ----------

function pickRandom(deck: Card[], used: Set<Card>, n: number, rng: Rng): Card[] {
  const out: Card[] = [];
  let guard = 0;
  while (out.length < n && guard++ < 5000) {
    const c = deck[Math.floor(rng() * deck.length)];
    if (used.has(c)) continue;
    used.add(c);
    out.push(c);
  }
  return out;
}

/** How many bets and raises a player put in this hand: more aggression, stronger simulated hand. */
function aggression(s: HandState, v: number): number {
  return s.history.filter((h) => h.player === v && (h.kind === 'bet' || h.kind === 'raise')).length;
}

/**
 * Expected share of the pot for player `i` at showdown against everyone
 * still in, from what player `i` can see. 1 = scoops every time.
 */
export function gameEquity(s: HandState, i: number, opts: SimOptions = {}): number {
  const trials = opts.trials ?? 200;
  const rng = opts.rng ?? makeRng(opts.seed ?? 4242);
  const c = s.config;
  const fam = familyOf(c);
  const variant = c.variant ?? 'holdem';
  const deck = deckFor(c);
  const me = s.players[i];
  const opps = s.players.map((p, j) => ({ p, j })).filter(({ p, j }) => j !== i && !p.folded);
  if (!opps.length) return 1;
  // Everything this player can see is out of the deck: own cards, the board, every upcard (folded hands' too).
  const seen = new Set<Card>([...me.hole, ...s.board]);
  s.players.forEach((p, j) => { if (j !== i) upCards(p).forEach((x) => seen.add(x)); });
  const split = isSplit(c);
  let total = 0;
  for (let t = 0; t < trials; t++) {
    const used = new Set(seen);
    const hands: Card[][] = [];
    for (const { p, j } of opps) {
      const agg = aggression(s, j);
      const tries = agg >= 2 ? 3 : agg === 1 ? 2 : 1;
      let best: Card[] = [];
      let bestScore = -Infinity;
      for (let k = 0; k < tries; k++) {
        const trialUsed = new Set(used);
        let h: Card[];
        if (fam === 'stud') {
          h = p.hole.map((x, idx) => (p.up[idx] ? x : -1));
          const fill = pickRandom(deck, trialUsed, h.filter((x) => x === -1).length, rng);
          let f = 0;
          h = h.map((x) => (x === -1 ? fill[f++] : x));
        } else {
          h = pickRandom(deck, trialUsed, p.hole.length || holeCount(c), rng);
        }
        const sc = quickStrength(c, h, s.board);
        if (sc > bestScore) { bestScore = sc; best = h; }
      }
      // Candidates were dealt from copies of the deck, so only the chosen hand's cards leave it.
      best.forEach((x) => used.add(x));
      hands.push(best);
    }
    let mine = me.hole.slice();
    let board = s.board.slice();
    if (fam === 'flop') board = board.concat(pickRandom(deck, used, 5 - board.length, rng));
    if (fam === 'stud') {
      const need = 7 - mine.length;
      mine = mine.concat(pickRandom(deck, used, need, rng));
      for (let k = 0; k < hands.length; k++) hands[k] = hands[k].concat(pickRandom(deck, used, 7 - hands[k].length, rng));
    }
    if (fam === 'draw') {
      // Everyone draws the remaining draws with the standard strategy (players who already drew this round skip it).
      const left = drawsLeft(s);
      const all = [mine, ...hands];
      const drawnNow = [me.drawn, ...opps.map(({ p }) => p.drawn)];
      for (let d = left; d >= 1; d--) {
        for (let k = 0; k < all.length; k++) {
          if (d === left && s.drawing && drawnNow[k]) continue;
          const disc = standardDiscard(variant, all[k], d - 1);
          if (!disc.length) continue;
          const fresh = pickRandom(deck, used, disc.length, rng);
          all[k] = all[k].filter((x) => !disc.includes(x)).concat(fresh);
        }
      }
      mine = all[0];
      for (let k = 0; k < hands.length; k++) hands[k] = all[k + 1];
    }
    const hiMine = mainValue(c, mine, board);
    const his = hands.map((h) => mainValue(c, h, board));
    const hiBest = Math.max(hiMine, ...his);
    const hiShare = hiMine === hiBest ? 1 / (1 + his.filter((x) => x === hiBest).length) : 0;
    if (!split) { total += hiShare; continue; }
    const loMine = lowValue(c, mine, board);
    const los = hands.map((h) => lowValue(c, h, board));
    const loBest = Math.max(loMine, ...los);
    if (loBest < 0) { total += hiShare; continue; }
    const loShare = loMine === loBest ? 1 / (1 + los.filter((x) => x === loBest).length) : 0;
    total += hiShare / 2 + loShare / 2;
  }
  return total / trials;
}
