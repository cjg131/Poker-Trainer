import { useEffect, useMemo, useRef, useState } from 'react';
import { decide } from '../bots/brain';
import { BotConfig, lineupForSlider, STYLES, sliderBand } from '../bots/styles';
import { HandReview, reviewHand } from '../coach/analyze';
import { cardToString } from '../engine/cards';
import { legalActions, potSize, potOddsFor, PlayerAction, positionName, HandState, isLimit, isPotLimit, isFlopGame } from '../engine/holdem';
import { drawsLeft } from '../engine/simulate';
import { streetName as streetLabel } from '../coach/gameReview';
import { GameId, GAME_BY_ID, MIXED_BY_ID, isMixed } from '../games/registry';
import { makeRng, randomSeed } from '../engine/rng';
import {
  SessionState, createSession, nextHand, act, isHeroTurn, heroRebuy, currentBlinds, Mode, payoutsFor, gameInfo, chooseGame, orbitLength, playersAtDeal } from '../engine/session';
import { Profile, recordReview, recordSession, TRACKS } from '../profiles/store';
import { PCard, Cards, ChipStack } from './Card';
import { Avatar, Ring, Seg, scoreColor, netText } from './common';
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
    // A 10-chip big blind leaves room for stud antes and bring-ins in whole chips.
    cashBb: 10, cashBuyInBb: 100, startingChips: 1500, handsPerLevel: seats <= 2 ? 8 : 10,
    game: profile.settings.game ?? 'nlhe',
  });
  return { session, bots: lineupForSlider(slider, seats - 1, rng, profile.settings.lineup), mode };
}

/** Seat position on the oval, hero at the bottom center. Phones get a taller, narrower oval. */
function seatXY(i: number, n: number, narrow: boolean) {
  const a = Math.PI / 2 + (i * 2 * Math.PI) / n;
  const rx = narrow ? 35 : 43, ry = narrow ? 41 : 41;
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

type ActKind = 'fold' | 'check' | 'call' | 'bet' | 'raise' | 'blind';

/** The latest thing a player did this street, as a short badge. */
function lastAction(h: HandState, k: number): { text: string; kind: ActKind } | null {
  const e = [...h.history].reverse().find((x) => x.player === k && x.street === h.street);
  if (!e) return null;
  const bb = h.config.bb;
  const amt = (x: number) => `${+(x / bb).toFixed(1)}bb`;
  const ai = e.allIn ? ' all-in' : '';
  switch (e.kind) {
    case 'post-sb': return { text: 'Small blind', kind: 'blind' };
    case 'post-bb': return { text: 'Big blind', kind: 'blind' };
    case 'post-ante': return null;
    case 'post-bring-in': return { text: 'Bring-in', kind: 'blind' };
    case 'draw': return { text: e.discard?.length ? `Draws ${e.discard.length}` : 'Stands pat', kind: 'check' };
    case 'fold': return { text: 'Fold', kind: 'fold' };
    case 'check': return { text: 'Check', kind: 'check' };
    case 'call': return { text: `Call ${amt(e.to)}${ai}`, kind: 'call' };
    case 'bet': return { text: `Bet ${amt(e.to)}${ai}`, kind: 'bet' };
    case 'raise': return { text: `Raise ${amt(e.to)}${ai}`, kind: 'raise' };
  }
}

/** Chip colors for the bots' avatars, picked to read well on the dark plates. */
const BOT_COLORS = ['#b4532a', '#2563a8', '#7a3fa0', '#a0283c', '#1f7a8c', '#8a6d1f', '#3c6e3a', '#5b5f97', '#9b4f7a'];


interface LogLine { hand: number; net: number; name: string }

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
  const [log, setLog] = useState<LogLine[]>([]);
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
    // Dealer's choice waits here while the hero picks a game.
    if (!table.session.hand && !table.session.finished && !table.session.needsChoice) setTable((t) => ({ ...t, session: nextHand(t.session) }));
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
        // Hold'em and PLO bots use exact equity (350 runs); the other games simulate whole hands, so fewer runs keep the table quick.
        const trials = isFlopGame(hand) && (hand.config.variant ?? 'holdem') !== 'omaha5' && hand.config.split !== 'eight' && hand.config.variant !== 'shortdeck' ? 350 : 160;
        const d = decide(hand, cfg, { tournament: t.mode === 'tournament', rng: makeRng(randomSeed()), trials });
        return { ...t, session: act(t.session, d.action) };
      });
    }, h.street === 'preflop' || h.drawing ? 380 : 650);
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
    const shown = h.result.pots.map((p) => p.handName).filter(Boolean)[0] ?? '';
    setLog((l) => [{ hand: h.config.handNumber ?? s.handNumber, net: net / h.config.bb, name: shown }, ...l].slice(0, 30));
    setReviewing(true);
    const timer = setTimeout(() => {
      const styles: Record<number, typeof table.bots[number]['style']> = {};
      s.handSeats.forEach((seat, k) => {
        const bi = s.seats[seat].botIndex;
        if (bi !== null) styles[k] = table.bots[bi].style;
      });
      // Counted from the deal: someone who busted on this hand was still in when the decisions were made.
      const r = reviewHand(h, { tournament: table.mode === 'tournament', styles, playersLeft: playersAtDeal(s), paidPlaces: payoutsFor(s.seats.length).length, trials: (h.config.variant ?? 'holdem') === 'holdem' ? 900 : 300 });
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

  function pickGame(g: GameId) {
    setTable((t) => ({ ...t, session: nextHand(chooseGame(t.session, g)) }));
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

  const winners = new Set<number>(h?.result ? h.result.pots.flatMap((p) => [...p.winners, ...(p.lowWinners ?? [])]) : []);
  const pot = h ? potSize(h) : 0;
  // Chips already pulled into the middle; this street's bets sit in front of each player.
  const collected = h ? pot - h.players.reduce((a, p) => a + p.committed, 0) : 0;

  const game = gameInfo(s);
  const structure = game.structure;
  const mixedId = s.config.game && isMixed(s.config.game) ? s.config.game : null;
  const stud = game.family === 'stud';
  const drawGame = game.family === 'draw';
  const flop = game.family === 'flop';
  const levelText = table.mode === 'tournament' ? `level ${s.level + 1}, ` : '';
  const anteNow = h?.config.ante ?? 0;
  const stakes = stud
    ? `${levelText}${blinds.bb}/${blinds.bb * 2} limit, ante ${anteNow}, bring-in ${h?.config.sb ?? ''}`
    : structure === 'limit'
      ? `${levelText}${blinds.bb}/${blinds.bb * 2} limit`
      : `${levelText}blinds ${blinds.sb}/${blinds.bb}${anteNow ? `, ante ${anteNow}` : ''}`;
  const slider = Math.min(profile.settings.botSlider, profile.settings.maxSlider);
  const holeN = h ? Math.max(...h.players.map((p) => p.hole.length)) : 2;
  const holeClass = holeN >= 6 ? ' seven' : holeN === 5 ? ' five' : holeN === 4 ? ' four' : '';
  const rotationLeft = mixedId && mixedId !== 'dealers' ? Math.max(0, orbitLength(s) - s.handsInGame) : null;
  const sessionNet = log.reduce((a, l) => a + l.net, 0);

  return (
    <div className="table-screen">
      <div className="table-head">
        <button className="btn small ghost back-btn" onClick={() => { endSession(); onExit(); }}>Leave table</button>
        <h1>{game.short} {table.mode === 'cash' ? 'cash game' : 'tournament'}
          <span className="sub table-sub" style={{ display: 'block', fontFamily: 'var(--body)', fontWeight: 500 }}>
            {mixedId ? `${MIXED_BY_ID[mixedId].name}: ` : ''}{game.name} · {stakes} · hand {s.handNumber}
            {rotationLeft !== null ? ` · ${rotationLeft} more before the next game` : ''}
          </span>
        </h1>
        <span className="spacer" />
        <Seg label="Game mode" value={table.mode} onChange={(m) => setPendingMode(m)}
          options={[{ v: 'cash', label: 'Cash' }, { v: 'tournament', label: 'Tournament', disabled: !profile.settings.allowTournament }]} />
      </div>

      {pendingMode && (
        <div className="card-panel row" style={{ margin: '8px 0' }}>
          <span>Switch to a {pendingMode === 'cash' ? 'cash game' : 'tournament'}? This ends the current {table.mode === 'cash' ? 'cash session' : 'tournament'}.</span>
          <span className="spacer" />
          <button className="btn small primary" onClick={() => switchMode(pendingMode)}>Switch</button>
          <button className="btn small" onClick={() => setPendingMode(null)}>Stay</button>
        </div>
      )}

      {s.needsChoice && !s.finished && (
        <div className="card-panel choice-panel" style={{ margin: '8px 0' }}>
          <h3 style={{ marginTop: 0 }}>Your button: pick the game for this orbit</h3>
          <p className="muted small" style={{ marginTop: 0 }}>{MIXED_BY_ID.dealers.summary}</p>
          <div className="choice-grid">
            {MIXED_BY_ID.dealers.games.map((g) => (
              <button key={g} className="btn" onClick={() => pickGame(g)} title={GAME_BY_ID[g].rules}>
                <b>{GAME_BY_ID[g].short}</b><small>{kid ? GAME_BY_ID[g].kidRules : GAME_BY_ID[g].summary}</small>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="table-tools">
        <span className="pill hide-narrow" title={game.rules}>{kid ? game.kidRules : game.rules}</span>
        <span className="pill"><span className="hide-narrow">Opponents: </span>{sliderBand(slider)} <span className="faint">{slider}/100</span></span>
        <span className="spacer" />
        <label className="toggle"><input type="checkbox" checked={showStyles} onChange={(e) => setShowStyles(e.target.checked)} /> Player types</label>
      </div>

      <div className="table-wrap">
        <div className="rail" />
        <div className="racetrack" />
        <div className="felt" data-mark={game.mark} />
        <div className="board">
          {flop ? (
            <div className="cards">
              {[0, 1, 2, 3, 4].map((k) => {
                const c = h?.board[k] !== undefined ? cardToString(h.board[k]) : null;
                return <PCard key={k + (c ?? '-')} size={narrow ? 'sm' : 'md'} card={c} dim={!c} deal={!!c} delay={c && k < 3 ? k * 90 : 0} />;
              })}
            </div>
          ) : h && !h.complete ? (
            <div className="street-banner">
              {/* While cards are being swapped the street is the draw itself, not the betting after it. */}
              <span className="pill gold">{h.drawing ? `Draw ${h.street.slice(4)} of ${h.config.draws ?? 3}` : streetLabel(h.street)}</span>
              {drawGame && <span className="muted small">{drawsLeft(h)} draw{drawsLeft(h) === 1 ? '' : 's'} left</span>}
            </div>
          ) : null}
          {collected > 0 && !h?.complete && <ChipStack className="pot" amount={collected} bb={bb} label={`Pot ${+(collected / bb).toFixed(1)}bb`} />}
          {pot > 0 && !h?.complete && <div className="pot-total mono-num">Total pot {+(pot / bb).toFixed(1)}bb{table.mode === 'tournament' ? ` (${pot})` : ''}</div>}
          {h?.complete && h.result && (
            <div className="result-line">
              {h.result.pots.map((p, k) => p.lowWinners ? (
                <div key={k}>
                  <div><b>{p.winners.map((w) => h.players[w].name).join(' and ')}</b> win{p.winners.length === 1 ? 's' : ''} high, {((p.amount - (p.lowAmount ?? 0)) / bb).toFixed(1)}bb{p.handName ? ` with ${p.handName.toLowerCase()}` : ''}</div>
                  <div><b>{p.lowWinners.map((w) => h.players[w].name).join(' and ')}</b> win{p.lowWinners.length === 1 ? 's' : ''} low, {((p.lowAmount ?? 0) / bb).toFixed(1)}bb{p.lowName ? ` with ${p.lowName.toLowerCase()}` : ''}</div>
                </div>
              ) : (
                <div key={k}><b>{p.winners.map((w) => h.players[w].name).join(' and ')}</b> win{p.winners.length === 1 ? 's' : ''} {(p.amount / bb).toFixed(1)}bb{p.handName ? ` with ${p.handName.toLowerCase()}` : ''}{h.result!.wentToShowdown && h.config.split === 'eight' ? ' (no low)' : ''}</div>
              ))}
            </div>
          )}
        </div>
        {s.seats.map((seat, si) => {
          const k = s.handSeats.indexOf(si);
          const p = h && k >= 0 ? h.players[k] : null;
          const { x, y } = seatXY(si, n, narrow);
          const reveal = p && (p.isHero || (h!.complete && h!.result?.revealed.includes(k)));
          // Stud: upcards are shown to everyone; the hero's own downcards get a marker.
          const shown = p ? p.hole.map((c, ci) => (reveal || p.up[ci] ? cardToString(c) : null)) : [];
          const acting = h && !h.complete && h.toAct === k;
          const bot = seat.botIndex !== null ? table.bots[seat.botIndex] : null;
          const out = seat.place !== null || (seat.stack === 0 && !p);
          const won = !!(h?.complete && winners.has(k));
          const bx = 50 + (x - 50) * (narrow ? 0.4 : 0.6), by = 50 + (y - 50) * (narrow ? 0.46 : 0.52);
          const act = h && p && !h.complete ? lastAction(h, k) : null;
          const wonAmt = won && h?.result ? h.result.pots.reduce((a, q) => {
            const lowPart = q.lowWinners ? (q.lowAmount ?? 0) : 0;
            const hi = q.winners.includes(k) ? (q.amount - lowPart) / q.winners.length : 0;
            const lo = q.lowWinners?.includes(k) ? lowPart / q.lowWinners.length : 0;
            return a + hi + lo;
          }, 0) : 0;
          const holeSize = seat.isHero ? (narrow || holeN >= 6 ? 'sm' : 'md') : holeN > 2 || narrow ? 'xs' : 'sm';
          return (
            <div key={si}>
              <div className={['seat', seat.isHero ? 'hero' : '', acting ? 'acting' : '', p?.folded ? 'folded' : '', out ? 'out' : '', won ? 'winner' : ''].filter(Boolean).join(' ')} style={{ left: `${x}%`, top: `${y}%` }}>
                <div className={'hole' + holeClass + (stud ? ' stud' : '')} key={s.handNumber}>
                  {p && !p.folded ? (stud
                    ? <span className="cards">{p.hole.map((_c, ci) => (
                        <span key={ci + (shown[ci] ?? 'x')} className={'hc' + (p.up[ci] ? ' up' : ' down')}>
                          <PCard card={shown[ci]} size={holeSize} deal />
                        </span>
                      ))}</span>
                    : <Cards cards={shown} size={holeSize} deal />) : null}
                </div>
                <div className="pod">
                  {won ? <span className="act a-win">Wins {+(wonAmt / bb).toFixed(1)}bb</span>
                    : act ? <span className={'act a-' + act.kind} key={act.text}>{act.text}</span> : null}
                  <Avatar chip p={{ name: seat.name, color: seat.isHero ? profile.color : BOT_COLORS[si % BOT_COLORS.length] }} />
                  <div className="plate">
                    <div className="name">{seat.name}{p && positionName(h!, k) ? <span className="pos">{positionName(h!, k)}</span> : null}</div>
                    <div className="stack mono-num">{out ? (seat.place ? `Finished ${ordinal(seat.place)}` : 'Out') : `${((p ? p.stack : seat.stack) / bb).toFixed(1)}bb`}{table.mode === 'tournament' && !out ? <span className="faint" style={{ fontSize: 11, fontWeight: 500 }}> {p ? p.stack : seat.stack}</span> : null}</div>
                    {bot && showStyles && <div className="style">{STYLES[bot.style].label}</div>}
                    {h?.complete && reveal && h.result?.handNames[k] && <div className="handname">{h.result.handNames[k]}</div>}
                  </div>
                </div>
              </div>
              {p && p.committed > 0 && !h!.complete && (
                <div className="bet" style={{ left: `${bx}%`, top: `${by}%` }} key={`${s.handNumber}-${h!.street}`}>
                  <ChipStack amount={p.committed} bb={bb} />
                </div>
              )}
              {h && k === h.button && !stud && (
                <div className="dealer" style={{ left: `${50 + (x - 50) * 0.74 + (x >= 50 ? -4 : 4)}%`, top: `${50 + (y - 50) * 0.7}%` }}>D</div>
              )}
            </div>
          );
        })}
      </div>

      {legal && h && legal.canDraw && <DrawBar h={h} player={legal.player} onAct={heroAct} kid={kid} />}
      {legal && h && !legal.canDraw && (
        <ActionBar h={h} legal={legal} amount={amount} setAmount={setAmount} onAct={heroAct} kid={kid} tournament={table.mode === 'tournament'} />
      )}

      {h && !h.complete && !legal && (
        <div className="action-bar waiting"><div className="hand-row"><span className="muted">{h.toAct !== null ? `${h.players[h.toAct].name} is thinking...` : 'Dealing...'}</span></div></div>
      )}

      {h?.complete && !tourneyOver && !heroBusted && (
        <div className="action-bar">
          <div className="done-bar">
            {reviewing && <span className="muted">The coach is looking at your hand...</span>}
            {review && review.decisions.length > 0 && (
              <span className="score-chip">
                {review.score !== null && <Ring p={review.score} color={scoreColor(review.score)}>{review.score}</Ring>}
                <span>
                  <span className="muted small" style={{ display: 'block' }}>Hand score</span>
                  <span className={Math.abs(review.netBb) < 0.05 ? 'muted' : review.net >= 0 ? 'up' : 'down'}>{netText(review.netBb)}</span>
                </span>
              </span>
            )}
            {review && review.decisions.length === 0 && <span className="muted">No decision for you this hand.</span>}
            <span className="spacer" />
            {review && review.decisions.length > 0 && <button className="btn" onClick={() => setShowReview(true)}>Coach breakdown</button>}
            <button className="btn primary big" onClick={next}>Next hand</button>
          </div>
        </div>
      )}

      {heroBusted && (
        <div className="action-bar">
          <div className="done-bar">
            <span style={{ fontSize: 17, fontWeight: 600 }}>You're out of chips.</span>
            <span className="spacer" />
            {review && <button className="btn" onClick={() => setShowReview(true)}>Coach breakdown</button>}
            <button className="btn primary big" onClick={() => { setTable((t) => ({ ...t, session: nextHand(heroRebuy(t.session)) })); setReview(null); }}>Rebuy 100bb</button>
          </div>
        </div>
      )}

      {tourneyOver && (
        <div className="action-bar">
          <div className="done-bar">
            <span style={{ fontSize: 18, fontWeight: 600 }}>
              {hero.place === 1 ? 'You won the tournament!' : `You finished ${ordinal(hero.place ?? n)} of ${n}.`}
              {hero.place !== null && hero.place <= s.payouts.length ? ` That pays ${s.payouts[hero.place - 1]}% of the prize pool.` : ''}
            </span>
            <span className="spacer" />
            {review && <button className="btn" onClick={() => setShowReview(true)}>Last hand breakdown</button>}
            <button className="btn primary big" onClick={() => switchMode('tournament')}>New tournament</button>
          </div>
        </div>
      )}

      <div className="card-panel session-log">
        <div className="row" style={{ marginBottom: 8 }}>
          <h3 style={{ margin: 0 }}>This session</h3>
          {log.length > 0 && table.mode === 'cash' && <span className={'pill ' + (sessionNet >= 0 ? 'up' : 'down')}>{sessionNet >= 0 ? '+' : ''}{sessionNet.toFixed(1)}bb</span>}
          <span className="spacer" />
          <span className="muted small">Level up by playing well, not by winning chips. Track: {TRACKS[profile.track].label}</span>
        </div>
        <div className="log">
          {log.length ? log.map((l, i) => (
            <div key={i}>
              <span className="faint mono-num" style={{ minWidth: 64 }}>Hand {l.hand}</span>
              <b className={'mono-num ' + (l.net > 0 ? 'plus' : l.net < 0 ? 'minus' : '')} style={{ minWidth: 64 }}>{l.net > 0 ? '+' : ''}{l.net.toFixed(1)}bb</b>
              <span>{l.name}</span>
            </div>
          )) : 'No hands finished yet.'}
        </div>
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
  const potOdds = potOddsFor(h, legal.player, toCall);
  const streetName = streetLabel(h.street);
  const raiseTo = limit ? legal.minTo : amount;
  // Stud's third street: the first raise over the bring-in "completes" to a full small bet.
  const completing = h.street === 'third' && h.currentBet < bb;
  return (
    <div className="action-bar">
      <div className="hand-row">
        <span className="pill gold">{streetName}</span>
        <span className="odds hide-narrow">Pot <b className="mono-num">{fmt(pot)}</b></span>
        {toCall > 0 && <span className="odds">To call <b className="mono-num">{fmt(toCall)}</b></span>}
        {toCall > 0 && !kid && <span className="odds">Pot odds <b className="mono-num">{Math.round(potOdds * 100)}%</b></span>}
        <span className="spacer" />
        <span className="odds hide-narrow">Stack <b className="mono-num">{fmt(me.stack)}</b></span>
      </div>
      {canAgg && !limit && (
        <div className="sizer">
          <div className="presets">
            {presets.map((p) => <button key={p.label} className={'btn' + (p.to === amount ? ' on' : '')} onClick={() => setAmount(p.to)}>{p.label}</button>)}
          </div>
          <input type="range" min={legal.minTo} max={legal.maxTo} step={1} value={amount} onChange={(e) => setAmount(Number(e.target.value))} aria-label="Raise amount" />
          <span className="amount mono-num">{fmt(amount)}</span>
        </div>
      )}
      <div className="buttons">
        <button className="btn fold" disabled={!legal.canFold} onClick={() => onAct({ type: 'fold' })}>Fold</button>
        {legal.canCheck
          ? <button className="btn call" onClick={() => onAct({ type: 'check' })}>Check</button>
          : <button className="btn call" onClick={() => onAct({ type: 'call' })}>Call<small className="mono-num">{fmt(toCall)}{toCall >= me.stack ? ' all-in' : ''}</small></button>}
        {canAgg ? (
          <button className="btn raise" onClick={() => onAct({ type: legal.canBet ? 'bet' : 'raise', to: raiseTo })}>
            {allIn ? 'All-in' : completing ? 'Complete to' : legal.canBet ? 'Bet' : 'Raise to'}<small className="mono-num">{fmt(raiseTo)}</small>
          </button>
        ) : <button className="btn raise" disabled>Raise</button>}
      </div>
    </div>
  );
}

/**
 * The draw: tap the cards to throw away, then draw. Nothing selected means
 * standing pat. Selected cards lift so it is clear which ones are going.
 */
function DrawBar({ h, player, onAct, kid }: { h: HandState; player: number; onAct: (a: PlayerAction) => void; kid: boolean }) {
  const me = h.players[player];
  const [sel, setSel] = useState<number[]>([]);
  useEffect(() => setSel([]), [h.street, h.history.length]);
  const left = drawsLeft(h);
  const toggle = (i: number) => setSel((x) => (x.includes(i) ? x.filter((y) => y !== i) : [...x, i]));
  const others = h.history.filter((e) => e.street === h.street && e.kind === 'draw');
  return (
    <div className="action-bar draw-bar">
      <div className="hand-row">
        <span className="pill gold">{left === 1 ? 'Last draw' : `Draw: ${left} left`}</span>
        <span className="muted small">{kid ? 'Tap the cards you want to swap.' : 'Tap the cards to throw away.'}</span>
        <span className="spacer" />
        {others.length > 0 && <span className="odds hide-narrow">{others.map((e) => `${h.players[e.player].name}: ${e.discard?.length ? `drew ${e.discard.length}` : 'pat'}`).join(' · ')}</span>}
      </div>
      <div className="draw-cards">
        {me.hole.map((c, i) => (
          <button key={i + cardToString(c)} className={'draw-card' + (sel.includes(i) ? ' picked' : '')} onClick={() => toggle(i)} aria-pressed={sel.includes(i)} aria-label={`Card ${i + 1}${sel.includes(i) ? ', throwing away' : ''}`}>
            <PCard card={cardToString(c)} size="md" />
          </button>
        ))}
      </div>
      <div className="buttons">
        <button className="btn call" onClick={() => onAct({ type: 'draw', discard: [] })}>Stand pat</button>
        <button className="btn raise" disabled={!sel.length} onClick={() => onAct({ type: 'draw', discard: sel.map((i) => me.hole[i]) })}>
          {sel.length ? `Draw ${sel.length}` : 'Draw'}<small>{sel.length ? `${me.hole.length - sel.length} kept` : 'pick cards'}</small>
        </button>
      </div>
    </div>
  );
}

export function ordinal(n: number) {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
