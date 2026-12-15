import { useMemo, useState } from 'react';
import { BotStyle, Lineup, STYLES, sliderBand } from '../bots/styles';
import { CONCEPTS, CONCEPT_BY_ID, ConceptId } from '../content/concepts';
import { DRILLS, Drill, MINI_GAMES, MiniGame, DrillQuestion, MiniQuestion } from '../content/drills';
import { Lesson, lessonsForTrack, UNITS } from '../content/lessons';
import { VIDEOS, SERIES_NAMES, youtubeUrl, formatTime } from '../content/videos';
import { GAMES } from '../games/registry';
import { makeRng, randomSeed } from '../engine/rng';
import {
  AppData, Profile, Track, TRACKS, newProfile, recordLesson, recordDrill, weakConcepts, accuracy, levelFor,
  conceptsForTrack, exportData, importData,
  TableGame, TABLE_GAMES,
} from '../profiles/store';
import { PCard, Cards, isCardString } from './Card';
import { Avatar, XpBar, ConceptModal, VideoLinks, Stars, VerdictChip } from './common';

// ---------------------------------------------------------------- profiles

export function ProfilePicker({ data, onPick, onAdd, onParent }: {
  data: AppData; onPick: (id: string) => void; onAdd: (p: Profile) => void; onParent: () => void;
}) {
  const [adding, setAdding] = useState(data.profiles.length === 0);
  const [name, setName] = useState('');
  const [track, setTrack] = useState<Track>(data.profiles.length === 0 ? 'adult' : 'kid');
  return (
    <div>
      <div className="topbar"><h1>Hold'em Trainer</h1><button className="btn small" onClick={onParent}>Parent view</button></div>
      <p className="muted">Learn and practice Texas Hold'em with a coach that breaks down every hand and points you to the videos where Daniel Negreanu teaches each idea.</p>
      <div className="grid cols-3">
        {data.profiles.map((p) => (
          <button key={p.id} className="card-panel row" style={{ textAlign: 'left', color: 'inherit' }} onClick={() => onPick(p.id)}>
            <Avatar p={p} big />
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 18, fontWeight: 700 }}>{p.name}</div>
              <div className="muted small">{TRACKS[p.track].label} · Level {levelFor(p.xp).level}</div>
            </div>
          </button>
        ))}
        {!adding && <button className="card-panel" style={{ color: 'inherit', minHeight: 100 }} onClick={() => setAdding(true)}>+ Add a player</button>}
      </div>
      {adding && (
        <div className="card-panel" style={{ marginTop: 14, maxWidth: 520 }}>
          <h2>{data.profiles.length === 0 ? 'Create the first player' : 'Add a player'}</h2>
          <div className="grid">
            <label className="field">Name<input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="First name" /></label>
            <label className="field">Who is this for?
              <select value={track} onChange={(e) => setTrack(e.target.value as Track)}>
                {(Object.keys(TRACKS) as Track[]).map((t) => <option key={t} value={t}>{TRACKS[t].label} ({TRACKS[t].ages})</option>)}
              </select>
            </label>
            <div className="muted small">
              {track === 'little' && 'Card games for young kids: bigger or smaller, suits, pairs, colors. No betting table.'}
              {track === 'kid' && 'Simple coaching language, easy opponents to start, basics and preflop lessons.'}
              {track === 'teen' && 'Kid-friendly coaching with the real numbers, tournaments and range lessons.'}
              {track === 'adult' && 'Full coaching with equity and pot odds, all lessons, near-solver opponents available.'}
            </div>
            <div className="row">
              <button className="btn primary" disabled={!name.trim()} onClick={() => { onAdd(newProfile(name, track, data.profiles.length)); setName(''); setAdding(false); }}>Create</button>
              {data.profiles.length > 0 && <button className="btn" onClick={() => setAdding(false)}>Cancel</button>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- home

export type Screen = 'home' | 'table' | 'lessons' | 'drills' | 'library' | 'settings';

export function Home({ p, go, onSwitch }: { p: Profile; go: (s: Screen) => void; onSwitch: () => void }) {
  const weak = weakConcepts(p);
  const acc = accuracy(p);
  const lessons = lessonsForTrack(p.track);
  const done = lessons.filter((l) => p.lessons[l.id]).length;
  const [concept, setConcept] = useState<ConceptId | null>(null);
  const kid = p.settings.coachVoice === 'kid';
  const nextLesson = lessons.find((l) => !p.lessons[l.id]);
  const little = p.track === 'little';
  return (
    <div>
      <div className="topbar">
        <Avatar p={p} />
        <h1>{p.name}<div className="sub">{TRACKS[p.track].label}</div></h1>
        <button className="btn small" onClick={onSwitch}>Switch player</button>
      </div>
      <div className="card-panel" style={{ marginBottom: 14 }}><XpBar xp={p.xp} /></div>
      <div className="grid cols-2">
        {!little && (
          <div className="card-panel">
            <h2>Play</h2>
            <p className="muted small">Opponents: {sliderBand(Math.min(p.settings.botSlider, p.settings.maxSlider))} ({Math.min(p.settings.botSlider, p.settings.maxSlider)}/100), {p.settings.seats} seats. Change in settings.</p>
            <div className="row">
              <button className="btn primary big" onClick={() => go('table')}>Sit down</button>
              <button className="btn" onClick={() => go('settings')}>Table settings</button>
            </div>
            <p className="muted small">Switch between cash and tournament right at the table.</p>
          </div>
        )}
        <div className="card-panel">
          <h2>{little ? 'Card games' : 'Drills'}</h2>
          <p className="muted small">{little ? 'Fun games to learn the cards.' : 'Quick rounds of ten: hand rankings, preflop, pot odds, outs, shoves.'}</p>
          <button className={'btn ' + (little ? 'primary big' : '')} onClick={() => go('drills')}>{little ? 'Play' : 'Practice'}</button>
        </div>
        {!little && (
          <div className="card-panel">
            <h2>Lessons</h2>
            <p className="muted small">{done} of {lessons.length} done.{nextLesson ? ` Next: ${nextLesson.title}.` : ' All done!'}</p>
            <button className="btn" onClick={() => go('lessons')}>Open lessons</button>
          </div>
        )}
        {!little && (
          <div className="card-panel">
            <h2>How you're playing</h2>
            <div className="small">Hands: <b>{p.stats.handsPlayed}</b> · Good decisions: <b>{acc === null ? 'n/a' : Math.round(acc * 100) + '%'}</b></div>
            <div className="small">Cash result: <b>{p.stats.cashNetBb >= 0 ? '+' : ''}{p.stats.cashNetBb.toFixed(1)}bb</b> · Tournaments: <b>{p.stats.tournamentsPlayed}</b> (won {p.stats.tournamentWins})</div>
            {weak.length > 0 && (
              <div style={{ marginTop: 8 }}>
                <div className="small muted">Work on:</div>
                {weak.map((w) => (
                  <div key={w.id} className="row small">
                    <span className="pill clickable" onClick={() => setConcept(w.id)}>{CONCEPT_BY_ID[w.id].title}</span>
                    <span className="muted">{Math.round(w.rate * 100)}% mistakes in {w.seen} spots</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        <div className="card-panel">
          <h2>Library</h2>
          <p className="muted small">Every concept with links to the videos, plus the other games Daniel teaches.</p>
          <button className="btn" onClick={() => go('library')}>Browse</button>
        </div>
      </div>
      {!little && p.recentReviews.length > 0 && (
        <div className="card-panel" style={{ marginTop: 14 }}>
          <h2>Recent hands</h2>
          {p.recentReviews.slice(0, 6).map((r, i) => (
            <div key={i} className="row small" style={{ padding: '4px 0', borderTop: i ? '1px solid var(--line)' : undefined }}>
              <Cards cards={r.heroCards} size="sm" />
              <span>{r.netBb >= 0 ? '+' : ''}{r.netBb.toFixed(1)}bb</span>
              <span className="spacer" />
              {r.decisions.slice(0, 4).map((d, k) => <VerdictChip key={k} v={d.verdict} />)}
            </div>
          ))}
        </div>
      )}
      {concept && <ConceptModal id={concept} kid={kid} onClose={() => setConcept(null)} />}
    </div>
  );
}

// ---------------------------------------------------------------- settings

export function SettingsScreen({ p, onChange, back }: { p: Profile; onChange: (p: Profile) => void; back: () => void }) {
  const s = p.settings;
  const set = (patch: Partial<Profile['settings']>) => onChange({ ...p, settings: { ...s, ...patch } });
  const lineups: Lineup[] = ['mixed', 'nit', 'rock', 'tag', 'lag', 'maniac', 'station', 'fish', 'solver'];
  return (
    <div>
      <div className="topbar"><button className="btn small" onClick={back}>Back</button><h1>Table settings</h1></div>
      <div className="card-panel grid" style={{ maxWidth: 620 }}>
        <label className="field">
          Opponent strength: <b>{sliderBand(Math.min(s.botSlider, s.maxSlider))} ({Math.min(s.botSlider, s.maxSlider)})</b>
          <input type="range" min={0} max={s.maxSlider} value={Math.min(s.botSlider, s.maxSlider)} onChange={(e) => set({ botSlider: Number(e.target.value) })} />
          <span className="muted small">Left: player types with obvious leaks (nits, maniacs, calling stations). Middle: solid regulars. Right: balanced near-solver bots.{s.maxSlider < 100 ? ` A parent capped this at ${s.maxSlider}.` : ''}</span>
        </label>
        <label className="field">Who sits at the table
          <select value={s.lineup} onChange={(e) => set({ lineup: e.target.value as Lineup })}>
            {lineups.map((l) => <option key={l} value={l}>{l === 'mixed' ? 'Mixed (set by the slider)' : `All ${STYLES[l as BotStyle].label.toLowerCase()}s`}</option>)}
          </select>
          {s.lineup !== 'mixed' && <span className="muted small">{STYLES[s.lineup as BotStyle].blurb} How to beat them: {STYLES[s.lineup as BotStyle].exploit}</span>}
        </label>
        <label className="field">Seats
          <select value={s.seats} onChange={(e) => set({ seats: Number(e.target.value) as 2 | 6 | 9 })}>
            <option value={2}>Heads-up (2)</option><option value={6}>6-max</option><option value={9}>Full ring (9)</option>
          </select>
        </label>
        <label className="field">Game
          <select value={s.game ?? 'nlhe'} onChange={(e) => set({ game: e.target.value as TableGame })}>
            {TABLE_GAMES.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
          </select>
          {(s.game ?? 'nlhe') === 'limit-holdem' && <span className="muted small">Fixed bets: one big blind before the flop and on the flop, two on the turn and river, four bets a street at most.</span>}
          {s.game === 'plo' && <span className="muted small">Four hole cards; your hand uses exactly two of them plus three from the board. The biggest bet is the size of the pot.</span>}
        </label>
        <label className="field">Start in
          <select value={s.mode} onChange={(e) => set({ mode: e.target.value as 'cash' | 'tournament' })} disabled={!s.allowTournament}>
            <option value="cash">Cash game</option><option value="tournament">Tournament (sit and go)</option>
          </select>
        </label>
        <label className="field">Coach language
          <select value={s.coachVoice} onChange={(e) => set({ coachVoice: e.target.value as 'kid' | 'adult' })}>
            <option value="kid">Simple (kid-friendly)</option><option value="adult">Full detail</option>
          </select>
        </label>
        <label className="row"><input type="checkbox" checked={s.autoReview} onChange={(e) => set({ autoReview: e.target.checked })} /> Open the coach breakdown after every hand</label>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- lessons

export function LessonsScreen({ p, onProfile, back }: { p: Profile; onProfile: (p: Profile) => void; back: () => void }) {
  const lessons = lessonsForTrack(p.track);
  const [open, setOpen] = useState<Lesson | null>(null);
  if (open) return <LessonPlayer lesson={open} p={p} onDone={(stars) => { onProfile(recordLesson(p, open.id, stars)); setOpen(null); }} onBack={() => setOpen(null)} />;
  return (
    <div>
      <div className="topbar"><button className="btn small" onClick={back}>Back</button><h1>Lessons</h1></div>
      {UNITS.map((u) => {
        const ls = lessons.filter((l) => l.unit === u);
        if (!ls.length) return null;
        return (
          <div key={u} style={{ marginBottom: 16 }}>
            <h2 style={{ fontSize: 16 }}>{u}</h2>
            <div className="grid cols-3">
              {ls.map((l) => (
                <button key={l.id} className="card-panel" style={{ textAlign: 'left', color: 'inherit' }} onClick={() => setOpen(l)}>
                  <div style={{ fontWeight: 700 }}>{l.title}</div>
                  <div className="row small muted"><span>{CONCEPT_BY_ID[l.concept].title}</span><span className="spacer" /><Stars n={p.lessons[l.id]?.stars ?? 0} /></div>
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function LessonPlayer({ lesson, p, onDone, onBack }: { lesson: Lesson; p: Profile; onDone: (stars: number) => void; onBack: () => void }) {
  const kid = p.settings.coachVoice === 'kid';
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [right, setRight] = useState(0);
  const quizzes = lesson.steps.filter((s) => s.kind === 'quiz').length;
  const step = lesson.steps[i];
  const last = i === lesson.steps.length - 1;
  const stars = quizzes ? (right === quizzes ? 3 : right >= quizzes * 0.6 ? 2 : 1) : 3;
  const advance = () => {
    setPicked(null);
    if (last) onDone(stars);
    else setI(i + 1);
  };
  return (
    <div>
      <div className="topbar"><button className="btn small" onClick={onBack}>Lessons</button><h1>{lesson.title}<span className="sub"> step {i + 1} of {lesson.steps.length}</span></h1></div>
      <div className="card-panel" style={{ maxWidth: 720 }}>
        {step.kind === 'read' && (
          <>
            {step.cards && <div style={{ marginBottom: 10 }}><Cards cards={step.cards} size="lg" /></div>}
            <p style={{ fontSize: 17, lineHeight: 1.5 }}>{kid && step.kidText ? step.kidText : step.text}</p>
          </>
        )}
        {step.kind === 'video' && (
          <>
            <h2>Watch Daniel teach it: {CONCEPT_BY_ID[step.conceptId].title}</h2>
            <p className="muted">These open on YouTube. Come back here when you're done.</p>
            <VideoLinks id={step.conceptId} />
          </>
        )}
        {step.kind === 'quiz' && (
          <>
            {(step.cards || step.board) && (
              <div className="row" style={{ marginBottom: 10 }}>
                {step.cards && <><span className="muted small">Your cards</span><Cards cards={step.cards} /></>}
                {step.board && <><span className="muted small">Board</span><Cards cards={step.board} /></>}
              </div>
            )}
            <p style={{ fontSize: 17 }}><b>{kid && step.kidQuestion ? step.kidQuestion : step.question}</b></p>
            {step.options.map((o, k) => (
              <button key={k} disabled={picked !== null}
                className={'btn quiz-option' + (picked !== null && k === step.answer ? ' right' : '') + (picked === k && k !== step.answer ? ' wrong' : '')}
                onClick={() => { setPicked(k); if (k === step.answer) setRight(right + 1); }}>{o}</button>
            ))}
            {picked !== null && <p>{picked === step.answer ? 'Correct! ' : 'Not quite. '}{step.explain}</p>}
          </>
        )}
        <div className="row" style={{ marginTop: 12 }}>
          <span className="spacer" />
          {last && (step.kind !== 'quiz' || picked !== null) && <span>You got <Stars n={stars} /></span>}
          <button className="btn primary" disabled={step.kind === 'quiz' && picked === null} onClick={advance}>{last ? 'Finish' : 'Next'}</button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- drills

export function DrillsScreen({ p, onProfile, back }: { p: Profile; onProfile: (p: Profile) => void; back: () => void }) {
  const [drill, setDrill] = useState<Drill | null>(null);
  const [mini, setMini] = useState<MiniGame | null>(null);
  if (drill) return <DrillRunner drill={drill} kid={p.settings.coachVoice === 'kid'} onDone={(score) => { onProfile(recordDrill(p, drill.id, score)); }} onBack={() => setDrill(null)} />;
  if (mini) return <MiniRunner game={mini} onDone={(score) => onProfile(recordDrill(p, mini.id, score))} onBack={() => setMini(null)} />;
  const little = p.track === 'little';
  const drills = DRILLS.filter((d) => d.tracks.includes(p.track));
  return (
    <div>
      <div className="topbar"><button className="btn small" onClick={back}>Back</button><h1>{little ? 'Card games' : 'Drills'}</h1></div>
      <div className="grid cols-3">
        {(little || p.track === 'kid') && MINI_GAMES.map((g) => (
          <button key={g.id} className="card-panel" style={{ textAlign: 'left', color: 'inherit' }} onClick={() => setMini(g)}>
            <div style={{ fontWeight: 700, fontSize: little ? 20 : 16 }}>{g.title}</div>
            <div className="muted small">{g.blurb}</div>
            {p.drills[g.id] && <div className="small">Best: {p.drills[g.id].best}%</div>}
          </button>
        ))}
        {drills.map((d) => (
          <button key={d.id} className="card-panel" style={{ textAlign: 'left', color: 'inherit' }} onClick={() => setDrill(d)}>
            <div style={{ fontWeight: 700 }}>{d.title}</div>
            <div className="muted small">{d.blurb}</div>
            {p.drills[d.id] && <div className="small">Best: {p.drills[d.id].best}% · {p.drills[d.id].attempts} rounds</div>}
          </button>
        ))}
      </div>
    </div>
  );
}

const ROUND = 10;

function DrillRunner({ drill, kid, onDone, onBack }: { drill: Drill; kid: boolean; onDone: (score: number) => void; onBack: () => void }) {
  const rng = useMemo(() => makeRng(randomSeed()), []);
  const [q, setQ] = useState<DrillQuestion>(() => drill.make(rng));
  const [n, setN] = useState(1);
  const [right, setRight] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [finished, setFinished] = useState(false);
  const [concept, setConcept] = useState(false);
  const next = () => {
    if (n >= ROUND) {
      setFinished(true);
      onDone(Math.round((right / ROUND) * 100));
      return;
    }
    setN(n + 1);
    setPicked(null);
    setQ(drill.make(rng));
  };
  if (finished) {
    return (
      <div>
        <div className="topbar"><button className="btn small" onClick={onBack}>Drills</button><h1>{drill.title}</h1></div>
        <div className="card-panel" style={{ maxWidth: 560 }}>
          <h2>{right} of {ROUND} correct</h2>
          <p>{right === ROUND ? 'Perfect round!' : right >= 7 ? 'Nice work.' : 'Keep practicing, this one takes reps.'}</p>
          <div className="row">
            <button className="btn primary" onClick={() => { setFinished(false); setN(1); setRight(0); setPicked(null); setQ(drill.make(rng)); }}>Another round</button>
            <button className="btn" onClick={() => setConcept(true)}>Learn: {CONCEPT_BY_ID[drill.concept].title}</button>
          </div>
        </div>
        {concept && <ConceptModal id={drill.concept} kid={kid} onClose={() => setConcept(false)} />}
      </div>
    );
  }
  return (
    <div>
      <div className="topbar"><button className="btn small" onClick={onBack}>Drills</button><h1>{drill.title}<span className="sub"> {n} of {ROUND} · {right} right</span></h1></div>
      <div className="card-panel" style={{ maxWidth: 720 }}>
        <p style={{ fontSize: 18 }}><b>{q.prompt}</b></p>
        <div className="row" style={{ gap: 18, marginBottom: 12 }}>
          {q.cards && <div><div className="muted small">{q.cards2 ? 'Hand 1' : 'Your cards'}</div><Cards cards={q.cards} size="lg" /></div>}
          {q.cards2 && <div><div className="muted small">Hand 2</div><Cards cards={q.cards2} size="lg" /></div>}
          {q.board && <div><div className="muted small">Board</div><Cards cards={q.board} /></div>}
        </div>
        {q.options.map((o, k) => (
          <button key={k} disabled={picked !== null}
            className={'btn quiz-option' + (picked !== null && k === q.answer ? ' right' : '') + (picked === k && k !== q.answer ? ' wrong' : '')}
            onClick={() => { setPicked(k); if (k === q.answer) setRight(right + 1); }}>{o}</button>
        ))}
        {picked !== null && (
          <>
            <p>{picked === q.answer ? 'Correct! ' : 'Not quite. '}{q.explain}</p>
            <button className="btn primary" onClick={next}>{n >= ROUND ? 'See score' : 'Next'}</button>
          </>
        )}
      </div>
    </div>
  );
}

function MiniRunner({ game, onDone, onBack }: { game: MiniGame; onDone: (score: number) => void; onBack: () => void }) {
  const rng = useMemo(() => makeRng(randomSeed()), []);
  const [q, setQ] = useState<MiniQuestion>(() => game.make(rng));
  const [n, setN] = useState(1);
  const [right, setRight] = useState(0);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [wrongPick, setWrongPick] = useState<number | null>(null);
  const [done, setDone] = useState(false);
  const pick = (k: number) => {
    if (feedback) return;
    if (k === q.answer) {
      setFeedback(q.cheer);
      setRight(right + (wrongPick === null ? 1 : 0));
    } else setWrongPick(k);
  };
  const next = () => {
    if (n >= ROUND) { setDone(true); onDone(Math.round((right / ROUND) * 100)); return; }
    setN(n + 1); setFeedback(null); setWrongPick(null); setQ(game.make(rng));
  };
  const promptParts = q.prompt.split(/\s([2-9TJQKA][cdhs])$/);
  return (
    <div>
      <div className="topbar"><button className="btn small" onClick={onBack}>Games</button><h1>{game.title}<span className="sub"> {n} of {ROUND}</span></h1></div>
      <div className="card-panel" style={{ textAlign: 'center' }}>
        {done ? (
          <>
            <h2 style={{ fontSize: 28 }}>You got {right} stars!</h2>
            <div className="stars" style={{ fontSize: 40 }}>{'★'.repeat(right)}</div>
            <button className="btn primary big" onClick={() => { setDone(false); setN(1); setRight(0); setFeedback(null); setWrongPick(null); setQ(game.make(rng)); }}>Play again</button>
          </>
        ) : (
          <>
            <p style={{ fontSize: 26, fontWeight: 700 }}>{promptParts[0]}</p>
            {promptParts[1] && <div style={{ marginBottom: 16 }}><PCard card={promptParts[1]} size="lg" /></div>}
            <div className="row" style={{ justifyContent: 'center', gap: 18 }}>
              {q.choices.map((c, k) => isCardString(c) ? (
                <button key={k} className="mini-choice" onClick={() => pick(k)} style={{ opacity: wrongPick === k ? 0.3 : 1 }} aria-label={c}><PCard card={c} size="lg" /></button>
              ) : (
                <button key={k} className="btn mini-word" onClick={() => pick(k)} style={{ opacity: wrongPick === k ? 0.3 : 1, background: c === 'red' ? '#7a1f26' : c === 'black' ? '#111' : undefined }}>{c.toUpperCase()}</button>
              ))}
            </div>
            {wrongPick !== null && !feedback && <p style={{ fontSize: 22 }}>Try again!</p>}
            {feedback && (
              <>
                <p style={{ fontSize: 26 }}>{feedback}</p>
                <button className="btn primary big" onClick={next}>Next</button>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- library

export function LibraryScreen({ p, back }: { p: Profile; back: () => void }) {
  const [tab, setTab] = useState<'concepts' | 'videos' | 'games'>('concepts');
  const [concept, setConcept] = useState<ConceptId | null>(null);
  const kid = p.settings.coachVoice === 'kid';
  const concepts = p.track === 'little' ? CONCEPTS.filter((c) => c.level === 1) : conceptsForTrack(p.track);
  const series = Object.keys(SERIES_NAMES);
  return (
    <div>
      <div className="topbar"><button className="btn small" onClick={back}>Back</button><h1>Library</h1></div>
      <div className="tabs">
        {(['concepts', 'videos', 'games'] as const).map((t) => <button key={t} className={'btn small' + (tab === t ? ' active' : '')} onClick={() => setTab(t)}>{t === 'concepts' ? 'Concepts' : t === 'videos' ? 'Video list' : 'Other games'}</button>)}
      </div>
      {tab === 'concepts' && (
        <div className="grid cols-3">
          {concepts.map((c) => (
            <button key={c.id} className="card-panel" style={{ textAlign: 'left', color: 'inherit' }} onClick={() => setConcept(c.id)}>
              <div style={{ fontWeight: 700 }}>{c.title}</div>
              <div className="muted small">{(kid ? c.kidSummary : c.summary).slice(0, 110)}...</div>
              <div className="small" style={{ marginTop: 6 }}>{c.videos.length} video{c.videos.length > 1 ? 's' : ''}</div>
            </button>
          ))}
        </div>
      )}
      {tab === 'videos' && series.map((sr) => {
        const vids = VIDEOS.filter((v) => v.series === sr);
        if (!vids.length) return null;
        return (
          <div key={sr} className="card-panel" style={{ marginBottom: 12 }}>
            <h3>{SERIES_NAMES[sr]} <span className="muted small">({vids.length})</span></h3>
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              {vids.map((v) => <li key={v.id} className="small" style={{ margin: '3px 0' }}><a href={youtubeUrl(v.id)} target="_blank" rel="noreferrer">{v.title}</a> <span className="muted">{formatTime(v.seconds)}</span></li>)}
            </ul>
          </div>
        );
      })}
      {tab === 'games' && (
        <div className="grid cols-2">
          {GAMES.map((g) => (
            <div key={g.id} className="card-panel">
              <div className="row"><h3 style={{ margin: 0 }}>{g.name}</h3><span className="spacer" /><span className="pill">{g.status === 'ready' ? 'Playable now' : 'Coming later'}</span></div>
              <p className="small">{g.summary}</p>
              {g.videoId && <a href={youtubeUrl(g.videoId)} target="_blank" rel="noreferrer" className="small">Watch Daniel explain how to play it</a>}
            </div>
          ))}
        </div>
      )}
      {concept && <ConceptModal id={concept} kid={kid} onClose={() => setConcept(null)} />}
    </div>
  );
}

// ---------------------------------------------------------------- parent view

export function ParentScreen({ data, onData, back }: { data: AppData; onData: (d: AppData) => void; back: () => void }) {
  const [pin, setPin] = useState('');
  const [unlocked, setUnlocked] = useState(!data.parentPin);
  const [newPin, setNewPin] = useState('');
  const [importText, setImportText] = useState('');
  const [msg, setMsg] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  if (!unlocked) {
    return (
      <div>
        <div className="topbar"><button className="btn small" onClick={back}>Back</button><h1>Parent view</h1></div>
        <div className="card-panel row" style={{ maxWidth: 420 }}>
          <input type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value)} placeholder="PIN" />
          <button className="btn primary" onClick={() => (pin === data.parentPin ? setUnlocked(true) : setMsg('Wrong PIN'))}>Unlock</button>
          {msg && <span className="muted">{msg}</span>}
        </div>
      </div>
    );
  }
  const update = (p: Profile) => onData({ ...data, profiles: data.profiles.map((x) => (x.id === p.id ? p : x)) });
  return (
    <div>
      <div className="topbar"><button className="btn small" onClick={back}>Back</button><h1>Parent view</h1></div>
      <div className="grid cols-2">
        {data.profiles.map((p) => {
          const acc = accuracy(p);
          const weak = weakConcepts(p, 3);
          const lessons = lessonsForTrack(p.track);
          const last = p.stats.sessions[0];
          return (
            <div key={p.id} className="card-panel grid" style={{ gap: 8 }}>
              <div className="row"><Avatar p={p} /><div><b>{p.name}</b><div className="muted small">{TRACKS[p.track].label} · Level {levelFor(p.xp).level} · {p.xp} XP</div></div></div>
              <div className="small">Hands {p.stats.handsPlayed} · good decisions {acc === null ? 'n/a' : Math.round(acc * 100) + '%'} · lessons {Object.keys(p.lessons).length}/{lessons.length} · drill rounds {Object.values(p.drills).reduce((a, d) => a + d.attempts, 0)}</div>
              {last && <div className="small muted">Last session {new Date(last.date).toLocaleDateString()}: {last.hands} hands of {last.mode}{last.avgScore !== null ? `, average score ${last.avgScore}` : ''}</div>}
              {weak.length > 0 && <div className="small">Needs work: {weak.map((w) => CONCEPT_BY_ID[w.id].title).join(', ')}</div>}
              <label className="field small">Track
                <select value={p.track} onChange={(e) => update({ ...p, track: e.target.value as Track })}>
                  {(Object.keys(TRACKS) as Track[]).map((t) => <option key={t} value={t}>{TRACKS[t].label}</option>)}
                </select>
              </label>
              <label className="field small">Hardest opponents allowed: {p.settings.maxSlider}
                <input type="range" min={0} max={100} value={p.settings.maxSlider} onChange={(e) => update({ ...p, settings: { ...p.settings, maxSlider: Number(e.target.value) } })} />
              </label>
              <label className="row small"><input type="checkbox" checked={p.settings.allowTournament} onChange={(e) => update({ ...p, settings: { ...p.settings, allowTournament: e.target.checked, mode: e.target.checked ? p.settings.mode : 'cash' } })} /> Allow tournaments</label>
              <div className="row">
                {confirmDelete === p.id ? (
                  <>
                    <span className="small">Delete {p.name} and all progress?</span>
                    <button className="btn small danger" onClick={() => { onData({ ...data, profiles: data.profiles.filter((x) => x.id !== p.id) }); setConfirmDelete(null); }}>Delete</button>
                    <button className="btn small" onClick={() => setConfirmDelete(null)}>Keep</button>
                  </>
                ) : <button className="btn small" onClick={() => setConfirmDelete(p.id)}>Remove player</button>}
              </div>
            </div>
          );
        })}
      </div>
      <div className="card-panel grid" style={{ marginTop: 14, maxWidth: 720 }}>
        <h2>PIN</h2>
        <div className="row">
          <input type="password" inputMode="numeric" value={newPin} onChange={(e) => setNewPin(e.target.value)} placeholder={data.parentPin ? 'New PIN' : 'Set a PIN'} />
          <button className="btn" onClick={() => { onData({ ...data, parentPin: newPin || null }); setNewPin(''); setMsg(newPin ? 'PIN saved' : 'PIN removed'); }}>{newPin ? 'Save PIN' : 'Remove PIN'}</button>
          {msg && <span className="muted small">{msg}</span>}
        </div>
        <h2>Backup</h2>
        <div className="row">
          <button className="btn" onClick={() => {
            const blob = new Blob([exportData(data)], { type: 'application/json' });
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = `holdem-trainer-backup-${new Date().toISOString().slice(0, 10)}.json`;
            a.click();
          }}>Download backup</button>
          <button className="btn" onClick={() => {
            navigator.clipboard.writeText(exportData(data)).then(() => setMsg('Backup copied. Paste it into a note or file to keep it.'), () => setMsg('Copy was blocked by the browser. Use Download instead.'));
          }}>Copy backup</button>
        </div>
        <textarea value={importText} onChange={(e) => setImportText(e.target.value)} placeholder="Paste a backup file's contents here to restore it on this device" rows={4} style={{ background: 'var(--panel-2)', color: 'var(--text)', border: '1px solid var(--line)', borderRadius: 8, padding: 8 }} />
        <div className="row"><button className="btn" disabled={!importText.trim()} onClick={() => { try { onData(importData(importText)); setMsg('Backup restored'); setImportText(''); } catch (e) { setMsg((e as Error).message); } }}>Restore backup</button></div>
      </div>
    </div>
  );
}
