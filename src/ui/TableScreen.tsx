import { useEffect, useMemo, useRef, useState } from 'react';
import { decide } from '../bots/brain';
import { BotConfig, lineupForSlider, STYLES, sliderBand } from '../bots/styles';
import { HandReview, reviewHand } from '../coach/analyze';
import { cardToString } from '../engine/cards';
import { legalActions, potSize, PlayerAction, positionName, HandState, isLimit, isPotLimit, isOmaha } from '../engine/holdem';
import { makeRng, randomSeed } from '../engine/rng';
import {
  SessionState, createSession, nextHand, act, isHeroTurn, heroRebuy, currentBlinds, Mode, payoutsFor,
} from '../engine/session';
import { Profile, recordReview, recordSession, TRACKS, tableRules } from '../profiles/store';
import { PCard, Cards } from './Card';
import { ReviewPanel } from './ReviewPanel';

const BOT_NAMES = ['Maverick', 'Riverboat', 'Lucky Lou', 'Chip', 'Dakota', 'Sunny', 'Blaze', 'Hank', 'Penny', 'Rook', 'Tex', 'Ziggy', 'Marlow', 'Kit'];

interface Props {
  profile: Profile;
  onProfile: (p: Profile) => void;
  onExit: () => void;
}

interface Table {
  session: SessionState;
  bots: BotConfig[];
  mode: Mode;
}

function buildTable(profile: Profile, mode: Mode): Table {
  const seed = randomSeed();
  const rng = makeRng(seed);
  const seats = profile.settings.seats;
  const slider = Math.min(profile.settings.botSlider, profile.settings.maxSlider);
  const names = BOT_NAMES.slice().sort(() => rng() - 0.5);
  const session = createSession({
    mode, seats, heroName: profile.name, botNames: names, seed,
    cashBb: 2, cashBuyInBb: 100, startingChips: 1500, handsPerLevel: seats <= 2 ? 8 : 10,
    ...tableRules(profile.settings.game),
  });
  return { session, bots: lineupForSlider(slider, seats - 1, rng, profile.settings.lineup), mode };
}

/** Seat position on the oval, hero at the bottom center. Phones get a taller, narrower oval. */
function seatXY(i: number, n: number, narrow: boolean) {
  const a = Math.PI / 2 + (i * 2 * Math.PI) / n;
  const rx = narrow ? 34 : 43, ry = narrow ? 43 : 41;
  return { x: 50 + rx * Math.cos(a), y: 50 + ry * Math.sin(a) };
}

function useNarrow(): boolean {
  const q = '(max-width: 700px)';
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setNarrow(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return narrow;
}

function lastAction(h: HandState, k: number): string {
  const e = [...h.history].reverse().find((x) => x.player === k && x.street === h.street);
  if (!e) return '';
  const bb = h.config.bb;
  const amt = (x: number) => `${+(x / bb).toFixed(1)}bb`;
  switch (e.kind) {
    case 'post-sb': return 'Small blind';
    case 'post-bb': return 'Big blind';
    case 'post-ante': return '';
    case 'fold': return 'Fold';
    case 'check': return 'Check';
    case 'call': return `Call ${amt(e.to)}` + (e.allIn ? ' (all-in)' : '');
    case 'bet': return `Bet ${amt(e.to)}` + (e.allIn ? ' (all-in)' : '');
    case 'raise': return `Raise to ${amt(e.to)}` + (e.allIn ? ' (all-in)' : '');
  }
}

export function TableScreen({ profile, onProfile, onExit }: Props) {
  const kid = profile.settings.coachVoice === 'kid';
  const startMode: Mode = profile.settings.allowTournament ? profile.settings.mode : 'cash';
  const [table, setTable] = useState<Table>(() => buildTable(profile, startMode));
  const [review, setReview] = useState<HandReview | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [showReview, setShowReview] = useState(false);
  const [pendingMode, setPendingMode] = useState<Mode | null>(null);
  const [showStyles, setShowStyles] = useState(profile.track !== 'adult');
  const [amount, setAmount] = useState(0);
  const [log, setLog] = useState<string[]>([]);
  const narrow = useNarrow();
  const sessionStats = useRef({ hands: 0, net: 0, scores: [] as number[] });
  // Guards against recording the same finished hand twice.
  const reviewedHand = useRef<HandState | null>(null);
  const profileRef = useRef(profile);
  profileRef.current = profile;

  const s = table.session;
  const h = s.hand;
  const legal = h && isHeroTurn(s) ? legalActions(h) : null;
  const blinds = currentBlinds(s);
  const bb = h?.config.bb ?? blinds.bb;

  // Deal the first hand.
  useEffect(() => {
    if (!table.session.hand && !table.session.finished) setTable((t) => ({ ...t, session: nextHand(t.session) }));
  }, [table.session]);

  // Bots act on a short timer so the hand is easy to follow.
  useEffect(() => {
    if (!h || h.complete || isHeroTurn(s)) return;
    const timer = setTimeout(() => {
      setTable((t) => {
        const hand = t.session.hand;
        if (!hand || hand.complete || isHeroTurn(t.session) || hand.toAct === null) return t;
        const seat = t.session.handSeats[hand.toAct];
        const cfg = t.bots[(t.session.seats[seat].botIndex ?? 0)];
        const d = decide(hand, cfg, { tournament: t.mode === 'tournament', rng: makeRng(randomSeed()), trials: 350 });
        return { ...t, session: act(t.session, d.action) };
      });
    }, h.street === 'preflop' ? 380 : 650);
    return () => clearTimeout(timer);
  }, [h, s]);

  // Default the raise slider when it's our turn.
  useEffect(() => {
    if (legal) setAmount(defaultRaise(h!, legal.minTo, legal.maxTo, t2bb(table.mode)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [legal?.player, h?.street, h?.history.length]);

  // When a hand ends: review it, update the profile, keep a log line.
  useEffect(() => {
    if (!h || !h.complete || !h.result || reviewedHand.current === h) return;
    const hero = h.players.findIndex((p) => p.isHero);
    if (hero < 0) return;
    reviewedHand.current = h;
    const net = h.result.net[hero];
    setLog((l) => [`Hand ${h.config.handNumber}: ${net >= 0 ? '+' : ''}${(net / h.config.bb).toFixed(1)}bb ${h.result!.pots.map((p) => p.handName).filter(Boolean)[0] ? '(' + h.result!.pots.map((p) => p.handName).filter(Boolean)[0] + ')' : ''}`, ...l].slice(0, 30));
    setReviewing(true);
    const timer = setTimeout(() => {
      const styles: Record<number, typeof table.bots[number]['style']> = {};
      s.handSeats.forEach((seat, k) => {
        const bi = s.seats[seat].botIndex;
        if (bi !== null) styles[k] = table.bots[bi].style;
      });
      const alive = s.seats.filter((x) => x.place === null && x.stack > 0).length;
      const r = reviewHand(h, { tournament: table.mode === 'tournament', styles, playersLeft: alive, paidPlaces: payoutsFor(s.seats.length).length, trials: 900 });
      setReview(r);
      setReviewing(false);
      sessionStats.current.hands += 1;
      sessionStats.current.net += r.netBb;
      if (r.score !== null) sessionStats.current.scores.push(r.score);
      onProfile(recordReview(profileRef.current, r));
      if (profileRef.current.settings.autoReview && r.decisions.length > 0) setShowReview(true);
    }, 30);
    void timer;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [h?.complete]);

  function heroAct(a: PlayerAction) {
    setTable((t) => ({ ...t, session: act(t.session, a) }));
  }

  function next() {
    setReview(null);
    setShowReview(false);
    setTable((t) => ({ ...t, session: nextHand(t.session) }));
  }

  function endSession(): void {
    const st = sessionStats.current;
    if (st.hands === 0) return;
    const hero = s.seats.find((x) => x.isHero)!;
    onProfile(recordSession(profileRef.current, {
      date: new Date().toISOString(),
      mode: table.mode,
      hands: st.hands,
      netBb: table.mode === 'cash' ? st.net : 0,
      avgScore: st.scores.length ? Math.round(st.scores.reduce((a, b) => a + b, 0) / st.scores.length) : null,
      place: table.mode === 'tournament' ? hero.place : undefined,
    }));
    sessionStats.current = { hands: 0, net: 0, scores: [] };
  }

  function switchMode(m: Mode) {
    endSession();
    setReview(null);
    setShowReview(false);
    setLog([]);
    setTable(buildTable(profileRef.current, m));
    setPendingMode(null);
  }

  const hero = s.seats.find((x) => x.isHero)!;
  const heroBusted = table.mode === 'cash' && hero.stack === 0 && (!h || h.complete);
  const tourneyOver = table.mode === 'tournament' && s.finished;
  const n = s.seats.length;

  const winners = new Set<number>(h?.result ? h.result.pots.flatMap((p) => p.winners) : []);
  const pot = h ? potSize(h) : 0;

  return (
    <div>
      <div className="topbar">
        <button className="btn small" onClick={() => { endSession(); onExit(); }}>Leave table</button>
        <h1>{s.config.structure === 'limit' ? 'Limit ' : s.config.structure === 'pot-limit' ? 'PLO ' : ''}{table.mode === 'cash' ? 'Cash game' : 'Tournament'}<span className="sub"> {s.config.structure === 'limit' ? `${blinds.bb}/${blinds.bb * 2} limit` : table.mode === 'cash' ? `blinds ${blinds.sb}/${blinds.bb}` : `level ${s.level + 1}: ${blinds.sb}/${blinds.bb}${blinds.ante && s.config.structure !== 'pot-limit' ? ` ante ${blinds.ante}` : ''}`}{s.config.structure === 'limit' && table.mode === 'tournament' ? `, level ${s.level + 1}` : ''} · hand {s.handNumber}</span></h1>
        <div className="row" role="group" aria-label="Game mode">
          <button className={'btn small' + (table.mode === 'cash' ? ' primary' : '')} onClick={() => table.mode !== 'cash' && setPendingMode('cash')}>Cash</button>
          <button className={'btn small' + (table.mode === 'tournament' ? ' primary' : '')} disabled={!profile.settings.allowTournament} onClick={() => table.mode !== 'tournament' && setPendingMode('tournament')}>Tournament</button>
        </div>
      </div>

      {pendingMode && (
        <div className="card-panel row" style={{ marginBottom: 8 }}>
          <span>Switch to a {pendingMode === 'cash' ? 'cash game' : 'tournament'}? This ends the current {table.mode === 'cash' ? 'cash session' : 'tournament'}.</span>
          <span className="spacer" />
          <button className="btn small primary" onClick={() => switchMode(pendingMode)}>Switch</button>
          <button className="btn small" onClick={() => setPendingMode(null)}>Stay</button>
        </div>
      )}

      <div className="row small muted">
        <span>Opponents: {sliderBand(Math.min(profile.settings.botSlider, profile.settings.maxSlider))} ({Math.min(profile.settings.botSlider, profile.settings.maxSlider)}/100)</span>
        <span className="spacer" />
        <label className="row small"><input type="checkbox" checked={showStyles} onChange={(e) => setShowStyles(e.target.checked)} /> Show player types</label>
      </div>

      <div className="table-wrap">
        <div className="felt" />
        <div className="board">
          <div className="cards">
            {[0, 1, 2, 3, 4].map((k) => <PCard key={k} size={narrow ? 'sm' : undefined} card={h?.board[k] !== undefined ? cardToString(h.board[k]) : null} dim={h?.board[k] === undefined} />)}
          </div>
          <div className="pot">Pot {(pot / bb).toFixed(1)}bb{table.mode === 'tournament' ? ` (${pot})` : ''}</div>
          {h?.complete && h.result && (
            <div className="small" style={{ textAlign: 'center', maxWidth: 300 }}>
              {h.result.pots.map((p, k) => (
                <div key={k}>{p.winners.map((w) => h.players[w].name).join(' and ')} win{p.winners.length === 1 ? 's' : ''} {(p.amount / bb).toFixed(1)}bb{p.handName ? ` with ${p.handName.toLowerCase()}` : ''}</div>
              ))}
            </div>
          )}
        </div>
        {s.seats.map((seat, si) => {
          const k = s.handSeats.indexOf(si);
          const p = h && k >= 0 ? h.players[k] : null;
          const { x, y } = seatXY(si, n, narrow);
          const reveal = p && (p.isHero || (h!.complete && h!.result?.revealed.includes(k)));
          const acting = h && !h.complete && h.toAct === k;
          const bot = seat.botIndex !== null ? table.bots[seat.botIndex] : null;
          const out = seat.place !== null || (seat.stack === 0 && !p);
          const bx = 50 + (x - 50) * 0.62, by = 50 + (y - 50) * 0.55;
          return (
            <div key={si}>
              <div className={['seat', acting ? 'acting' : '', p?.folded ? 'folded' : '', out ? 'out' : '', h?.complete && winners.has(k) ? 'winner' : ''].join(' ')} style={{ left: `${x}%`, top: `${y}%` }}>
                <div className={'hole' + (h && isOmaha(h) ? ' four' : '')}>
                  {p && !p.folded ? <Cards cards={p.hole.map((c) => (reveal ? cardToString(c) : null))} size="sm" /> : <span style={{ display: 'inline-block', height: 54 }} />}
                </div>
                <div className="box">
                  <div className="name">{seat.name}{p ? ` · ${positionName(h!, k)}` : ''}</div>
                  <div className="stack">{out ? (seat.place ? `Finished ${ordinal(seat.place)}` : 'Out') : `${((p ? p.stack : seat.stack) / bb).toFixed(1)}bb`}{table.mode === 'tournament' && !out ? ` · ${p ? p.stack : seat.stack}` : ''}</div>
                  {bot && showStyles && <div className="style">{STYLES[bot.style].label}</div>}
                  <div className="last">{h && p ? lastAction(h, k) : ''}</div>
                  {h?.complete && reveal && h.result?.handNames[k] && <div className="last" style={{ color: 'var(--accent)' }}>{h.result.handNames[k]}</div>}
                </div>
              </div>
              {p && p.committed > 0 && !h!.complete && (
                <div className="bet" style={{ position: 'absolute', left: `${bx}%`, top: `${by}%`, transform: 'translate(-50%, -50%)', fontSize: 13, background: 'rgba(0,0,0,0.55)', borderRadius: 999, padding: '2px 8px' }}>
                  {(p.committed / bb).toFixed(1)}bb
                </div>
              )}
              {h && k === h.button && (
                <div className="dealer" style={{ left: `${50 + (x - 50) * 0.78 + 3}%`, top: `${50 + (y - 50) * 0.74}%` }}>D</div>
              )}
            </div>
          );
        })}
      </div>

      {legal && h && (
        <ActionBar h={h} legal={legal} amount={amount} setAmount={setAmount} onAct={heroAct} kid={kid} tournament={table.mode === 'tournament'} />
      )}

      {h?.complete && !tourneyOver && !heroBusted && (
        <div className="action-bar">
          <div className="row">
            {reviewing && <span className="muted">Coach is looking at your hand...</span>}
            {review && review.decisions.length > 0 && (
              <span>Hand score: <b>{review.score ?? 'n/a'}</b> {review.net >= 0 ? `· won ${review.netBb.toFixed(1)}bb` : `· lost ${(-review.netBb).toFixed(1)}bb`}</span>
            )}
            {review && review.decisions.length === 0 && <span className="muted">You didn't have a decision this hand.</span>}
            <span className="spacer" />
            {review && review.decisions.length > 0 && <button className="btn" onClick={() => setShowReview(true)}>Coach breakdown</button>}
            <button className="btn primary big" onClick={next}>Next hand</button>
          </div>
        </div>
      )}

      {heroBusted && (
        <div className="action-bar">
          <div className="row">
            <span>You're out of chips.</span>
            <span className="spacer" />
            {review && <button className="btn" onClick={() => setShowReview(true)}>Coach breakdown</button>}
            <button className="btn primary" onClick={() => { setTable((t) => ({ ...t, session: nextHand(heroRebuy(t.session)) })); setReview(null); }}>Rebuy 100bb</button>
          </div>
        </div>
      )}

      {tourneyOver && (
        <div className="action-bar">
          <div className="row">
            <span style={{ fontSize: 18 }}>
              {hero.place === 1 ? 'You won the tournament!' : `You finished ${ordinal(hero.place ?? n)} of ${n}.`}
              {hero.place !== null && hero.place <= s.payouts.length ? ` That pays ${s.payouts[hero.place - 1]}% of the prize pool.` : ''}
            </span>
            <span className="spacer" />
            {review && <button className="btn" onClick={() => setShowReview(true)}>Last hand breakdown</button>}
            <button className="btn primary" onClick={() => switchMode('tournament')}>New tournament</button>
          </div>
        </div>
      )}

      <div className="card-panel" style={{ marginTop: 12 }}>
        <div className="row"><h3 style={{ margin: 0 }}>This session</h3><span className="spacer" /><span className="muted small">Level up by playing well, not by winning chips. Track: {TRACKS[profile.track].label}</span></div>
        <div className="log">{log.length ? log.map((l, i) => <div key={i}>{l}</div>) : 'No hands finished yet.'}</div>
      </div>

      {showReview && review && <ReviewPanel review={review} kid={kid} onClose={() => setShowReview(false)} />}
    </div>
  );
}

const t2bb = (mode: Mode) => (mode === 'tournament' ? 2.2 : 2.5);

function defaultRaise(h: HandState, minTo: number, maxTo: number, openBb: number): number {
  const bb = h.config.bb;
  const pot = potSize(h);
  let to: number;
  if (h.street === 'preflop') {
    const raised = h.currentBet > bb;
    to = raised ? h.currentBet * 3 : openBb * bb;
  } else {
    to = h.currentBet === 0 ? pot * 0.5 : h.currentBet + 0.75 * (pot + h.currentBet);
  }
  return Math.max(minTo, Math.min(maxTo, Math.round(to)));
}

function ActionBar({ h, legal, amount, setAmount, onAct, kid, tournament }: {
  h: HandState; legal: NonNullable<ReturnType<typeof legalActions>>; amount: number; setAmount: (n: number) => void;
  onAct: (a: PlayerAction) => void; kid: boolean; tournament: boolean;
}) {
  const bb = h.config.bb;
  const pot = potSize(h);
  const me = h.players[legal.player];
  const toCall = legal.callAmount;
  const canAgg = legal.canBet || legal.canRaise;
  const presets = useMemo(() => {
    const out: { label: string; to: number }[] = [];
    if (isPotLimit(h)) {
      // Pot-limit: sizes are fractions of a pot-sized raise, and the top button is the pot (the maximum).
      for (const [l, f] of (h.currentBet === 0 ? [['1/3', 1 / 3], ['1/2', 0.5], ['3/4', 0.75]] : [['1/2', 0.5], ['3/4', 0.75]]) as [string, number][]) {
        out.push({ label: l, to: h.currentBet + f * (pot + toCall) });
      }
      out.push({ label: legal.maxTo >= me.committed + me.stack ? 'Pot (all-in)' : 'Pot', to: legal.maxTo });
      return out.map((p) => ({ ...p, to: Math.max(legal.minTo, Math.min(legal.maxTo, Math.round(p.to))) }));
    }
    if (h.street === 'preflop') {
      if (h.currentBet <= bb) {
        const limpers = h.history.filter((e) => e.street === 'preflop' && e.kind === 'call').length;
        for (const x of tournament ? [2, 2.2, 2.5] : [2.5, 3]) out.push({ label: `${x + limpers}x`, to: (x + limpers) * bb });
      } else {
        out.push({ label: '3x', to: h.currentBet * 3 }, { label: '4x', to: h.currentBet * 4 });
      }
    } else if (h.currentBet === 0) {
      for (const [l, f] of [['1/3', 1 / 3], ['1/2', 0.5], ['3/4', 0.75], ['Pot', 1]] as const) out.push({ label: l, to: pot * f });
    } else {
      for (const [l, f] of [['1/2', 0.5], ['3/4', 0.75], ['Pot', 1]] as const) out.push({ label: l, to: h.currentBet + f * (pot + toCall) });
    }
    out.push({ label: 'All-in', to: legal.maxTo });
    return out.map((p) => ({ ...p, to: Math.max(legal.minTo, Math.min(legal.maxTo, Math.round(p.to))) }));
  }, [h, legal, bb, pot, toCall, tournament, me]);
  const limit = isLimit(h);
  const allIn = (limit ? legal.minTo : amount) >= me.committed + me.stack;
  const fmt = (x: number) => `${+(x / bb).toFixed(1)}bb`;
  const potOdds = toCall > 0 ? toCall / (pot + toCall) : 0;
  return (
    <div className="action-bar">
      <div className="row small muted">
        <span>Your cards: </span><Cards cards={me.hole.map(cardToString)} size="sm" />
        <span className="spacer" />
        {toCall > 0 && <span>To call {fmt(toCall)} into {fmt(pot)}{kid ? '' : ` · pot odds ${Math.round(potOdds * 100)}%`}</span>}
      </div>
      {canAgg && !limit && (
        <div className="grid" style={{ gap: 6 }}>
          <div className="presets">
            {presets.map((p) => <button key={p.label} className="btn small" onClick={() => setAmount(p.to)}>{p.label}</button>)}
          </div>
          <input type="range" min={legal.minTo} max={legal.maxTo} step={1} value={amount} onChange={(e) => setAmount(Number(e.target.value))} aria-label="Raise amount" />
        </div>
      )}
      <div className="buttons">
        {legal.canFold ? <button className="btn fold" onClick={() => onAct({ type: 'fold' })}>Fold</button> : <button className="btn fold" disabled>Fold</button>}
        {legal.canCheck ? <button className="btn call" onClick={() => onAct({ type: 'check' })}>Check</button> : <button className="btn call" onClick={() => onAct({ type: 'call' })}>Call {fmt(toCall)}{toCall >= me.stack ? ' (all-in)' : ''}</button>}
        {canAgg ? (
          <button className="btn raise" onClick={() => onAct({ type: legal.canBet ? 'bet' : 'raise', to: limit ? legal.minTo : amount })}>
            {allIn ? 'All-in' : legal.canBet ? 'Bet' : 'Raise to'} {fmt(limit ? legal.minTo : amount)}
          </button>
        ) : <button className="btn raise" disabled>Raise</button>}
      </div>
    </div>
  );
}

export function ordinal(n: number) {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
