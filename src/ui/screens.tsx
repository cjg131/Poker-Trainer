import { useMemo, useState } from 'react';
import { BotStyle, Lineup, STYLES, sliderBand } from '../bots/styles';
import { CONCEPTS, CONCEPT_BY_ID, ConceptId } from '../content/concepts';
import { DRILLS, Drill, MINI_GAMES, MiniGame, DrillQuestion, MiniQuestion } from '../content/drills';
import { Lesson, lessonsForTrack, UNITS } from '../content/lessons';
import { VIDEOS, SERIES_NAMES, youtubeUrl, formatTime } from '../content/videos';
import { GAMES, GAME_BY_ID, MIXED, MIXED_BY_ID, isMixed } from '../games/registry';
import { makeRng, randomSeed } from '../engine/rng';
import {
  AppData, Profile, Track, TRACKS, newProfile, recordLesson, recordDrill, weakConcepts, accuracy, levelFor,
  conceptsForTrack, exportData, importData, fourColorOn,
  TableGame, TABLE_GAMES,
} from '../profiles/store';
import { PCard, Cards, Suit, isCardString } from './Card';
import { Avatar, XpBar, ConceptModal, VideoLinks, Stars, VerdictChip, TopBar, BrandMark, Ring, Seg, scoreColor } from './common';

const TRACK_BLURB: Record<Track, string> = {
  little: 'Card games for young kids: bigger or smaller, suits, pairs, colors. No betting table.',
  kid: 'Simple coaching words, easy opponents to start, the basics and preflop lessons.',
  teen: 'Kid-friendly coaching with the real numbers, tournaments and range lessons.',
  adult: 'Full coaching with equity and pot odds, every lesson, near-solver opponents.',
};

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

// ---------------------------------------------------------------- profiles

export function ProfilePicker({ data, onPick, onAdd, onParent }: {
  data: AppData; onPick: (id: string) => void; onAdd: (p: Profile) => void; onParent: () => void;
}) {
  const first = data.profiles.length === 0;
  const [adding, setAdding] = useState(first);
  const [name, setName] = useState('');
  const [track, setTrack] = useState<Track>(first ? 'adult' : 'kid');
  const create = () => { onAdd(newProfile(name, track, data.profiles.length)); setName(''); setAdding(false); };
  return (
    <div>
      <div className="topbar">
        <span className="brand"><BrandMark /> Poker Trainer</span>
        <span className="spacer" />
        <button className="btn small ghost" onClick={onParent}>Parent view</button>
      </div>
      <div className="welcome">
        <div className="fan-art" aria-hidden="true"><Cards cards={['As', 'Kh', 'Qd', 'Jc', 'Ts']} size="lg" fan deal /></div>
        <div>
          <h1>Learn poker the way<br />the pros teach it.</h1>
          <p className="lede" style={{ marginTop: 14 }}>Play hold'em, Omaha, stud, razz, draw and mixed games against bots, then get every decision graded by a coach that links you to the moment in Daniel Negreanu's videos where he teaches the idea.</p>
        </div>
        {!first && (
          <>
            <div className="section-title" style={{ margin: '4px auto 0', maxWidth: 520, width: '100%' }}>Who's playing?</div>
            <div className="players">
              {data.profiles.map((p) => (
                <button key={p.id} className="player-btn" onClick={() => onPick(p.id)}>
                  <Avatar p={p} chip huge />
                  <span className="pname">{p.name}</span>
                  <span className="ptrack">{TRACKS[p.track].label} · Level {levelFor(p.xp).level}</span>
                </button>
              ))}
              {!adding && (
                <button className="player-btn add" onClick={() => setAdding(true)}>
                  <div className="avatar huge"><span>+</span></div>
                  <span className="pname">+ Add a player</span>
                </button>
              )}
            </div>
          </>
        )}
        {adding && (
          <div className="card-panel add-form">
            <h2>{first ? 'Create the first player' : 'Add a player'}</h2>
            <div className="grid" style={{ gap: 14 }}>
              <label className="field">Name<input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="First name" autoFocus
                onKeyDown={(e) => { if (e.key === 'Enter' && name.trim()) create(); }} /></label>
              <div className="field">
                <span>Who is this for?</span>
                <div className="track-pick" role="radiogroup" aria-label="Track">
                  {(Object.keys(TRACKS) as Track[]).map((t) => (
                    <button key={t} data-track={t} role="radio" aria-checked={track === t} className={track === t ? 'on' : ''} onClick={() => setTrack(t)}>
                      <b>{TRACKS[t].label}</b><span>Ages {TRACKS[t].ages}</span>
                    </button>
                  ))}
                </div>
                <span className="muted small" style={{ fontWeight: 400 }}>{TRACK_BLURB[track]}</span>
              </div>
              <div className="row">
                <button className="btn primary" disabled={!name.trim()} onClick={create}>Create</button>
                {!first && <button className="btn ghost" onClick={() => setAdding(false)}>Cancel</button>}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- home

export type Screen = 'home' | 'table' | 'lessons' | 'drills' | 'library' | 'settings';

function TileIcon({ s, color }: { s: string; color: string }) {
  return <span className="t-icon" style={{ color }}><Suit s={s} /></span>;
}

export function Home({ p, go, onSwitch }: { p: Profile; go: (s: Screen) => void; onSwitch: () => void }) {
  const weak = weakConcepts(p);
  const acc = accuracy(p);
  const lessons = lessonsForTrack(p.track);
  const done = lessons.filter((l) => p.lessons[l.id]).length;
  const [concept, setConcept] = useState<ConceptId | null>(null);
  const kid = p.settings.coachVoice === 'kid';
  const nextLesson = lessons.find((l) => !p.lessons[l.id]);
  const little = p.track === 'little';
  const lvl = levelFor(p.xp);
  const slider = Math.min(p.settings.botSlider, p.settings.maxSlider);
  const game = TABLE_GAMES.find((g) => g.id === (p.settings.game ?? 'nlhe'))!;
  return (
    <div>
      <div className="topbar">
        <span className="brand"><BrandMark /> Poker Trainer</span>
        <span className="spacer" />
        <button className="btn small ghost" onClick={onSwitch}>Switch player</button>
      </div>

      <div className="hero-band">
        {little ? (
          <div className="hero-table">
            <div className="art" aria-hidden="true"><PCard card="Ah" /><PCard card="7c" /><PCard card="Kd" /></div>
            <h2>Card games</h2>
            <p>Bigger or smaller, colors, suits and pairs. Tap to play.</p>
            <div className="cta"><button className="btn primary big" onClick={() => go('drills')}>Play</button></div>
          </div>
        ) : (
          <div className="hero-table">
            <div className="art" aria-hidden="true">
              <PCard card="As" /><PCard card="Kh" /><PCard card={null} />
            </div>
            <span className="pill gold" style={{ justifySelf: 'start' }}>{game.label}</span>
            <h2>Your seat is open.</h2>
            <p>{p.settings.seats === 2 ? 'Heads-up' : p.settings.seats === 6 ? '6-max' : 'Full ring'} against {sliderBand(slider).toLowerCase()} opponents. Switch between cash and a tournament right at the table.</p>
            <div className="cta">
              <button className="btn primary big" onClick={() => go('table')}>Sit down</button>
              <button className="btn" onClick={() => go('settings')}>Table settings</button>
            </div>
          </div>
        )}

        <div className="card-panel me-card">
          <div className="me-top">
            <Avatar p={p} chip big />
            <div style={{ flex: 1 }}>
              <h1>{p.name}</h1>
              <div className="muted small">{TRACKS[p.track].label}</div>
            </div>
            <Ring p={(lvl.into / lvl.need) * 100}>{lvl.level}</Ring>
          </div>
          <XpBar xp={p.xp} />
          {!little && (
            <div className="stat-row">
              <div className="stat"><div className="v mono-num">{p.stats.handsPlayed}</div><div className="l">Hands played</div></div>
              <div className="stat"><div className="v mono-num" style={acc !== null ? { color: scoreColor(acc * 100) } : undefined}>{acc === null ? '-' : Math.round(acc * 100) + '%'}</div><div className="l">Good decisions</div></div>
              <div className="stat"><div className={'v mono-num ' + (Math.round(p.stats.cashNetBb) === 0 ? '' : p.stats.cashNetBb > 0 ? 'up' : 'down')}>{Math.round(p.stats.cashNetBb) > 0 ? '+' : ''}{p.stats.cashNetBb.toFixed(0)}bb</div><div className="l">Cash result</div></div>
            </div>
          )}
          {!little && weak.length > 0 && (
            <div>
              <div className="small muted" style={{ marginBottom: 6 }}>Work on next</div>
              <div className="row" style={{ gap: 6 }}>
                {weak.map((w) => (
                  <button key={w.id} className="pill clickable" onClick={() => setConcept(w.id)} title={`${Math.round(w.rate * 100)}% mistakes in ${w.seen} spots`}>
                    {CONCEPT_BY_ID[w.id].title}
                  </button>
                ))}
              </div>
            </div>
          )}
          {!little && p.stats.tournamentsPlayed > 0 && <div className="small muted">Tournaments: {p.stats.tournamentsPlayed} played, {p.stats.tournamentWins} won</div>}
        </div>
      </div>

      <div className="section-title">Train</div>
      <div className="grid cols-3">
        {!little && (
          <button className="card-panel tile" onClick={() => go('lessons')}>
            <TileIcon s="h" color="var(--c-h)" />
            <span className="t-title">Lessons</span>
            <span className="muted small">{done} of {lessons.length} done.{nextLesson ? ` Next: ${nextLesson.title}.` : ' All done!'}</span>
            <div className="xpbar" style={{ height: 6 }}><div style={{ width: `${lessons.length ? (done / lessons.length) * 100 : 0}%` }} /></div>
            <span className="go small" style={{ color: 'var(--brass)', fontWeight: 700 }}>Open lessons</span>
          </button>
        )}
        <button className="card-panel tile" onClick={() => go('drills')}>
          <TileIcon s="d" color="var(--c-d)" />
          <span className="t-title">{little ? 'Card games' : 'Drills'}</span>
          <span className="muted small">{little ? 'Fun games to learn the cards.' : 'Quick rounds of ten: hand rankings, preflop, pot odds, outs, shoves.'}</span>
          <span className="small" style={{ color: 'var(--brass)', fontWeight: 700 }}>{little ? 'Play games' : 'Practice'}</span>
        </button>
        <button className="card-panel tile" onClick={() => go('library')}>
          <TileIcon s="c" color="var(--c-c)" />
          <span className="t-title">Library</span>
          <span className="muted small">Every concept with links to the videos, plus the other games Daniel teaches.</span>
          <span className="small" style={{ color: 'var(--brass)', fontWeight: 700 }}>Browse</span>
        </button>
      </div>

      {!little && p.recentReviews.length > 0 && (
        <>
          <div className="section-title">Recent hands</div>
          <div className="card-panel recent">
            {p.recentReviews.slice(0, 6).map((r, i) => (
              <div key={i} className="r">
                <Cards cards={r.heroCards} size="xs" />
                <span className={'net mono-num ' + (r.netBb >= 0 ? 'up' : 'down')}>{r.netBb >= 0 ? '+' : ''}{r.netBb.toFixed(1)}bb</span>
                {r.score !== null && <span className="small muted">Score <b style={{ color: scoreColor(r.score) }}>{r.score}</b></span>}
                <span className="spacer" />
                <span className="row" style={{ gap: 4 }}>{r.decisions.slice(0, 4).map((d, k) => <VerdictChip key={k} v={d.verdict} />)}</span>
              </div>
            ))}
          </div>
        </>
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
  const slider = Math.min(s.botSlider, s.maxSlider);
  const game = s.game ?? 'nlhe';
  return (
    <div>
      <TopBar back={back} title="Table settings" sub={`${p.name}'s table`} />
      <div className="settings">
        <div className="card-panel setting">
          <span className="s-label">Game</span>
          {/* A select is kept for the game so tests and screen readers have one stable control. */}
          <select value={game} onChange={(e) => set({ game: e.target.value as TableGame })} aria-label="Game">
            {['Board games', 'Stud games', 'Draw games', 'Mixed games'].map((grp) => (
              <optgroup key={grp} label={grp}>
                {TABLE_GAMES.filter((g) => g.group === grp).map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
              </optgroup>
            ))}
          </select>
          <span className="s-help">
            {isMixed(game) ? MIXED_BY_ID[game].summary : (s.coachVoice === 'kid' ? GAME_BY_ID[game].kidRules : GAME_BY_ID[game].rules)}
            {!isMixed(game) && GAME_BY_ID[game].family === 'stud' && s.seats > 7 ? ' Stud deals to seven players at most, so two seats sit out.' : ''}
            {!isMixed(game) && GAME_BY_ID[game].family === 'draw' && s.seats > 6 ? ' Draw games deal to six players at most.' : ''}
          </span>
        </div>

        <div className="card-panel setting">
          <span className="s-label">Opponent strength: {sliderBand(slider)} <span className="faint">({slider})</span></span>
          <input type="range" min={0} max={s.maxSlider} value={slider} onChange={(e) => set({ botSlider: Number(e.target.value) })} aria-label="Opponent strength" />
          <div className="strength"><span>Leaky player types</span><span>Solid regulars</span><span>Near-solver</span></div>
          <span className="s-help">Left: nits, maniacs and calling stations with obvious leaks to punish. Middle: solid regulars. Right: balanced near-solver bots.{s.maxSlider < 100 ? ` A parent capped this at ${s.maxSlider}.` : ''}</span>
        </div>

        <div className="card-panel setting">
          <span className="s-label">Who sits at the table</span>
          <select value={s.lineup} onChange={(e) => set({ lineup: e.target.value as Lineup })} aria-label="Lineup">
            {lineups.map((l) => <option key={l} value={l}>{l === 'mixed' ? 'Mixed (set by the slider)' : `All ${STYLES[l as BotStyle].label.toLowerCase()}s`}</option>)}
          </select>
          {s.lineup !== 'mixed' && <span className="s-help">{STYLES[s.lineup as BotStyle].blurb} How to beat them: {STYLES[s.lineup as BotStyle].exploit}</span>}
        </div>

        <div className="grid cols-2">
          <div className="card-panel setting">
            <span className="s-label">Seats</span>
            <Seg label="Seats" value={s.seats} onChange={(v) => set({ seats: v })}
              options={[{ v: 2, label: 'Heads-up' }, { v: 6, label: '6-max' }, { v: 9, label: 'Full ring' }]} />
          </div>
          <div className="card-panel setting">
            <span className="s-label">Start in</span>
            <Seg label="Start in" value={s.mode} onChange={(v) => set({ mode: v })} disabled={!s.allowTournament}
              options={[{ v: 'cash', label: 'Cash game' }, { v: 'tournament', label: 'Tournament' }]} />
            {!s.allowTournament && <span className="s-help">A parent turned tournaments off.</span>}
          </div>
          <div className="card-panel setting">
            <span className="s-label">Coach language</span>
            <Seg label="Coach language" value={s.coachVoice} onChange={(v) => set({ coachVoice: v })}
              options={[{ v: 'kid', label: 'Simple' }, { v: 'adult', label: 'Full detail' }]} />
          </div>
          <div className="card-panel setting">
            <span className="s-label">Deck colors</span>
            <Seg label="Deck colors" value={fourColorOn(p) ? 'four' : 'two'} onChange={(v) => set({ fourColor: v === 'four' })}
              options={[{ v: 'two', label: 'Two colors' }, { v: 'four', label: 'Four colors' }]} />
            <span className="row" style={{ gap: 4 }}><Cards cards={['Ah', 'Kd', 'Qc', 'Js']} size="xs" /></span>
          </div>
        </div>

        <label className="card-panel row" style={{ cursor: 'pointer' }}>
          <input type="checkbox" checked={s.autoReview} onChange={(e) => set({ autoReview: e.target.checked })} />
          <span>Open the coach breakdown after every hand</span>
        </label>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- lessons

export function LessonsScreen({ p, onProfile, back }: { p: Profile; onProfile: (p: Profile) => void; back: () => void }) {
  const lessons = lessonsForTrack(p.track);
  const [open, setOpen] = useState<Lesson | null>(null);
  if (open) return <LessonPlayer lesson={open} p={p} onDone={(stars) => { onProfile(recordLesson(p, open.id, stars)); setOpen(null); }} onBack={() => setOpen(null)} />;
  const nextId = lessons.find((l) => !p.lessons[l.id])?.id;
  const done = lessons.filter((l) => p.lessons[l.id]).length;
  return (
    <div>
      <TopBar back={back} title="Lessons" sub={`${done} of ${lessons.length} done`} />
      {UNITS.map((u) => {
        const ls = lessons.filter((l) => l.unit === u);
        if (!ls.length) return null;
        const ud = ls.filter((l) => p.lessons[l.id]).length;
        return (
          <div key={u} className="unit">
            <div className="unit-head">
              <h2>{u}</h2>
              <span className="muted small mono-num">{ud}/{ls.length}</span>
              <div className="xpbar"><div style={{ width: `${(ud / ls.length) * 100}%` }} /></div>
            </div>
            <div className="grid cols-3 fill">
              {ls.map((l, k) => {
                const st = p.lessons[l.id]?.stars ?? 0;
                return (
                  <button key={l.id} className={'card-panel tile lesson-tile' + (st ? ' done' : '') + (l.id === nextId ? ' next' : '')} onClick={() => setOpen(l)}>
                    <span className="row"><span className="num">LESSON {k + 1}</span><span className="spacer" /><Stars n={st} /></span>
                    <span className="t-title">{l.title}</span>
                    <span className="muted small">{CONCEPT_BY_ID[l.concept].title} · {l.steps.length} steps</span>
                    {l.id === nextId && <span className="go">Up next</span>}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function ProgressDots({ n, at, okUpTo }: { n: number; at: number; okUpTo?: number }) {
  return (
    <div className="progress-dots" aria-label={`Step ${at + 1} of ${n}`}>
      {Array.from({ length: n }, (_, k) => <span key={k} className={k === at ? 'now' : k < (okUpTo ?? at) ? 'on' : ''} />)}
    </div>
  );
}

function QuizOptions({ options, answer, picked, onPick }: { options: string[]; answer: number; picked: number | null; onPick: (k: number) => void }) {
  return (
    <div>
      {options.map((o, k) => (
        <button key={k} disabled={picked !== null}
          className={'btn quiz-option' + (picked !== null && k === answer ? ' right' : '') + (picked === k && k !== answer ? ' wrong' : '')}
          onClick={() => onPick(k)}>
          <span className="letter">{LETTERS[k]}</span><span>{o}</span>
        </button>
      ))}
    </div>
  );
}

function CardShow({ items }: { items: { label: string; cards: string[]; size?: 'md' | 'lg' }[] }) {
  return (
    <div className="card-show">
      {items.map((it) => (
        <div key={it.label}><div className="lbl">{it.label}</div><Cards cards={it.cards} size={it.size ?? 'md'} deal /></div>
      ))}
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
      <TopBar back={onBack} backLabel="Lessons" title={lesson.title} sub={`${lesson.unit} · step ${i + 1} of ${lesson.steps.length}`} />
      <div className="card-panel quiz-card grid" style={{ gap: 14 }} key={i}>
        <ProgressDots n={lesson.steps.length} at={i} />
        {step.kind === 'read' && (
          <>
            {step.cards && <CardShow items={[{ label: 'Example', cards: step.cards, size: 'lg' }]} />}
            <p className="lesson-text">{kid && step.kidText ? step.kidText : step.text}</p>
          </>
        )}
        {step.kind === 'video' && (
          <>
            <h2 style={{ margin: 0 }}>Watch Daniel teach it: {CONCEPT_BY_ID[step.conceptId].title}</h2>
            <p className="muted" style={{ margin: 0 }}>These open on YouTube at the right moment. Come back here when you're done.</p>
            <VideoLinks id={step.conceptId} />
          </>
        )}
        {step.kind === 'quiz' && (
          <>
            {(step.cards || step.board) && (
              <CardShow items={[
                ...(step.cards ? [{ label: 'Your cards', cards: step.cards }] : []),
                ...(step.board ? [{ label: 'Board', cards: step.board }] : []),
              ]} />
            )}
            <div className="quiz-q">{kid && step.kidQuestion ? step.kidQuestion : step.question}</div>
            <QuizOptions options={step.options} answer={step.answer} picked={picked} onPick={(k) => { setPicked(k); if (k === step.answer) setRight(right + 1); }} />
            {picked !== null && <div className={'feedback ' + (picked === step.answer ? 'ok' : 'no')}><b>{picked === step.answer ? 'Correct. ' : 'Not quite. '}</b>{step.explain}</div>}
          </>
        )}
        <div className="row">
          <span className="spacer" />
          {last && (step.kind !== 'quiz' || picked !== null) && <span className="row small">You earned <Stars n={stars} /></span>}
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
  const suits = ['s', 'h', 'd', 'c'];
  return (
    <div>
      <TopBar back={back} title={little ? 'Card games' : 'Drills'} sub={little ? 'Tap a game to play' : 'Rounds of ten questions. Your best score is saved.'} />
      <div className="grid cols-3">
        {(little || p.track === 'kid') && MINI_GAMES.map((g, k) => (
          <button key={g.id} className="card-panel tile" onClick={() => setMini(g)}>
            <TileIcon s={suits[k % 4]} color={`var(--c-${suits[k % 4]})`} />
            <span className="t-title" style={little ? { fontSize: 20 } : undefined}>{g.title}</span>
            <span className="muted small">{g.blurb}</span>
            {p.drills[g.id] && <span className="pill gold" style={{ justifySelf: 'start' }}>Best {p.drills[g.id].best}%</span>}
          </button>
        ))}
        {drills.map((d, k) => (
          <button key={d.id} className="card-panel tile" onClick={() => setDrill(d)}>
            <TileIcon s={suits[k % 4]} color={`var(--c-${suits[k % 4]})`} />
            <span className="t-title">{d.title}</span>
            <span className="muted small">{d.blurb}</span>
            {p.drills[d.id]
              ? <span className="row small"><span className="pill gold">Best {p.drills[d.id].best}%</span><span className="muted">{p.drills[d.id].attempts} round{p.drills[d.id].attempts === 1 ? '' : 's'}</span></span>
              : <span className="small faint">Not tried yet</span>}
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
  const [results, setResults] = useState<boolean[]>([]);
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
  const restart = () => { setFinished(false); setN(1); setRight(0); setResults([]); setPicked(null); setQ(drill.make(rng)); };
  if (finished) {
    const pct = Math.round((right / ROUND) * 100);
    return (
      <div>
        <TopBar back={onBack} backLabel="Drills" title={drill.title} />
        <div className="card-panel quiz-card grid" style={{ gap: 16, justifyItems: 'center', textAlign: 'center', margin: '0 auto' }}>
          <Ring big p={pct} color={scoreColor(pct)}>{right}/{ROUND}</Ring>
          <h2 style={{ margin: 0 }}>{right === ROUND ? 'Perfect round!' : right >= 7 ? 'Nice work.' : 'Keep at it, this one takes reps.'}</h2>
          <div className="row" style={{ justifyContent: 'center' }}>
            <button className="btn primary" onClick={restart}>Another round</button>
            <button className="btn" onClick={() => setConcept(true)}>Learn: {CONCEPT_BY_ID[drill.concept].title}</button>
          </div>
        </div>
        {concept && <ConceptModal id={drill.concept} kid={kid} onClose={() => setConcept(false)} />}
      </div>
    );
  }
  return (
    <div>
      <TopBar back={onBack} backLabel="Drills" title={drill.title} sub={`Question ${n} of ${ROUND} · ${right} right`} />
      <div className="card-panel quiz-card grid" style={{ gap: 14 }}>
        <div className="progress-dots">
          {Array.from({ length: ROUND }, (_, k) => <span key={k} className={k === n - 1 ? 'now' : k < results.length ? (results[k] ? 'on' : 'miss') : ''} />)}
        </div>
        {(q.cards || q.board) && (
          <CardShow items={[
            ...(q.cards ? [{ label: q.cards2 ? 'Hand 1' : 'Your cards', cards: q.cards, size: 'lg' as const }] : []),
            ...(q.cards2 ? [{ label: 'Hand 2', cards: q.cards2, size: 'lg' as const }] : []),
            ...(q.board ? [{ label: 'Board', cards: q.board }] : []),
          ]} key={n} />
        )}
        <div className="quiz-q">{q.prompt}</div>
        <QuizOptions options={q.options} answer={q.answer} picked={picked}
          onPick={(k) => { setPicked(k); setResults([...results, k === q.answer]); if (k === q.answer) setRight(right + 1); }} />
        {picked !== null && (
          <>
            <div className={'feedback ' + (picked === q.answer ? 'ok' : 'no')}><b>{picked === q.answer ? 'Correct. ' : 'Not quite. '}</b>{q.explain}</div>
            <div className="row"><span className="spacer" /><button className="btn primary" onClick={next}>{n >= ROUND ? 'See score' : 'Next'}</button></div>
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
      <TopBar back={onBack} backLabel="Games" title={game.title} sub={`${n} of ${ROUND}`} />
      <div className="card-panel mini-stage" style={{ textAlign: 'center' }}>
        {done ? (
          <div className="grid" style={{ gap: 16, justifyItems: 'center' }}>
            <h2 style={{ fontSize: 30, margin: 0 }}>You got {right} stars!</h2>
            <div className="stars" style={{ fontSize: 42 }}>{'★'.repeat(right)}<span className="off">{'★'.repeat(ROUND - right)}</span></div>
            <button className="btn primary big" onClick={() => { setDone(false); setN(1); setRight(0); setFeedback(null); setWrongPick(null); setQ(game.make(rng)); }}>Play again</button>
          </div>
        ) : (
          <>
            <div className="progress-dots" style={{ maxWidth: 420, margin: '0 auto 14px' }}>
              {Array.from({ length: ROUND }, (_, k) => <span key={k} className={k === n - 1 ? 'now' : k < n - 1 ? 'on' : ''} />)}
            </div>
            <p className="mini-prompt">{promptParts[0]}</p>
            {promptParts[1] && <div style={{ marginBottom: 18 }}><PCard card={promptParts[1]} size="xl" deal /></div>}
            <div className="row" style={{ justifyContent: 'center', gap: 22 }} key={n}>
              {q.choices.map((c, k) => isCardString(c) ? (
                <button key={k} className={'mini-choice' + (wrongPick === k ? ' wrong' : '') + (feedback && k === q.answer ? ' right' : '')} onClick={() => pick(k)} aria-label={c}><PCard card={c} size="xl" deal delay={k * 120} /></button>
              ) : (
                <button key={k} className={'btn mini-word' + (wrongPick === k ? ' wrong' : '') + (c === 'red' ? ' red' : c === 'black' ? ' black' : '')} onClick={() => pick(k)}>{c.toUpperCase()}</button>
              ))}
            </div>
            {wrongPick !== null && !feedback && <p className="mini-prompt" style={{ fontSize: 22 }}>Try again!</p>}
            {feedback && (
              <div className="grid" style={{ gap: 14, justifyItems: 'center', marginTop: 10 }}>
                <p className="mini-prompt" style={{ margin: 0, color: 'var(--good)' }}>{feedback}</p>
                <button className="btn primary big" onClick={next}>Next</button>
              </div>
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
      <TopBar back={back} title="Library" sub="Concepts, videos and the other games on the channel" />
      <div className="tabs">
        <Seg label="Library section" value={tab} onChange={setTab}
          options={[{ v: 'concepts', label: 'Concepts' }, { v: 'videos', label: 'Video list' }, { v: 'games', label: 'Other games' }]} />
      </div>
      {tab === 'concepts' && (
        <div className="grid cols-3">
          {concepts.map((c) => {
            const text = kid ? c.kidSummary : c.summary;
            return (
              <button key={c.id} className="card-panel tile" onClick={() => setConcept(c.id)}>
                <span className="t-title">{c.title}</span>
                <span className="muted small">{text.length > 120 ? text.slice(0, 117).replace(/\s+\S*$/, '') + '...' : text}</span>
                <span className="row small"><span className="watch" style={{ pointerEvents: 'none' }}>{c.videos.length} video{c.videos.length > 1 ? 's' : ''}</span></span>
              </button>
            );
          })}
        </div>
      )}
      {tab === 'videos' && series.map((sr) => {
        const vids = VIDEOS.filter((v) => v.series === sr);
        if (!vids.length) return null;
        return (
          <div key={sr}>
            <div className="section-title">{SERIES_NAMES[sr]} <span className="faint">({vids.length})</span></div>
            <ul className="video-list">
              {vids.map((v) => (
                <li key={v.id}>
                  <a href={youtubeUrl(v.id)} target="_blank" rel="noreferrer">
                    <span className="play" aria-hidden="true" />
                    <span><span className="v-title">{v.title}</span><span className="v-meta" style={{ display: 'block' }}>{formatTime(v.seconds)}</span></span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      {tab === 'games' && (
        <div className="grid cols-2">
          {GAMES.map((g) => (
            <div key={g.id} className="card-panel grid" style={{ gap: 8 }}>
              <div className="row"><h3 style={{ margin: 0 }}>{g.name}</h3><span className="spacer" /><span className="pill gold">Playable now</span></div>
              <p className="small muted" style={{ margin: 0 }}>{g.summary}</p>
              <p className="small" style={{ margin: 0 }}>{g.rules}</p>
              {g.videoId && <a href={youtubeUrl(g.videoId)} target="_blank" rel="noreferrer" className="watch">Watch Daniel explain how to play it</a>}
            </div>
          ))}
          {MIXED.map((m) => (
            <div key={m.id} className="card-panel grid" style={{ gap: 8 }}>
              <div className="row"><h3 style={{ margin: 0 }}>{m.name}</h3><span className="spacer" /><span className="pill gold">Playable now</span></div>
              <p className="small muted" style={{ margin: 0 }}>{m.summary}</p>
              <p className="small" style={{ margin: 0 }}>{m.games.map((id) => GAME_BY_ID[id].short).join(' · ')}</p>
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
        <TopBar back={back} title="Parent view" />
        <div className="card-panel grid" style={{ maxWidth: 420, gap: 12 }}>
          <span className="s-label" style={{ font: '700 16px var(--display)' }}>Enter the parent PIN</span>
          <div className="row">
            <input type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value)} placeholder="PIN"
              onKeyDown={(e) => { if (e.key === 'Enter') (pin === data.parentPin ? setUnlocked(true) : setMsg('Wrong PIN')); }} />
            <button className="btn primary" onClick={() => (pin === data.parentPin ? setUnlocked(true) : setMsg('Wrong PIN'))}>Unlock</button>
          </div>
          {msg && <span className="muted small">{msg}</span>}
        </div>
      </div>
    );
  }
  const update = (p: Profile) => onData({ ...data, profiles: data.profiles.map((x) => (x.id === p.id ? p : x)) });
  return (
    <div>
      <TopBar back={back} title="Parent view" sub="Progress, limits and backups for every player" />
      {data.profiles.length === 0 && <div className="card-panel muted">No players yet.</div>}
      <div className="grid cols-2">
        {data.profiles.map((p) => {
          const acc = accuracy(p);
          const weak = weakConcepts(p, 3);
          const lessons = lessonsForTrack(p.track);
          const last = p.stats.sessions[0];
          const lv = levelFor(p.xp);
          return (
            <div key={p.id} className="card-panel grid" style={{ gap: 12 }}>
              <div className="me-top">
                <Avatar p={p} chip big />
                <div style={{ flex: 1 }}>
                  <div style={{ font: '700 20px var(--display)' }}>{p.name}</div>
                  <div className="muted small">{TRACKS[p.track].label} · {p.xp} XP</div>
                </div>
                <Ring p={(lv.into / lv.need) * 100}>{lv.level}</Ring>
              </div>
              <div className="stat-row">
                <div className="stat"><div className="v mono-num">{p.stats.handsPlayed}</div><div className="l">Hands</div></div>
                <div className="stat"><div className="v mono-num">{acc === null ? '-' : Math.round(acc * 100) + '%'}</div><div className="l">Good decisions</div></div>
                <div className="stat"><div className="v mono-num">{Object.keys(p.lessons).length}/{lessons.length}</div><div className="l">Lessons</div></div>
              </div>
              <div className="small muted">Drill rounds: {Object.values(p.drills).reduce((a, d) => a + d.attempts, 0)}{last ? ` · last session ${new Date(last.date).toLocaleDateString()}, ${last.hands} hands of ${last.mode}${last.avgScore !== null ? `, average score ${last.avgScore}` : ''}` : ''}</div>
              {weak.length > 0 && <div className="row small" style={{ gap: 6 }}><span className="muted">Needs work</span>{weak.map((w) => <span key={w.id} className="pill">{CONCEPT_BY_ID[w.id].title}</span>)}</div>}
              <label className="field small">Track
                <select value={p.track} onChange={(e) => update({ ...p, track: e.target.value as Track })}>
                  {(Object.keys(TRACKS) as Track[]).map((t) => <option key={t} value={t}>{TRACKS[t].label}</option>)}
                </select>
              </label>
              <label className="field small">Hardest opponents allowed: {p.settings.maxSlider} ({sliderBand(p.settings.maxSlider)})
                <input type="range" min={0} max={100} value={p.settings.maxSlider} onChange={(e) => update({ ...p, settings: { ...p.settings, maxSlider: Number(e.target.value) } })} />
              </label>
              <label className="row small" style={{ cursor: 'pointer' }}><input type="checkbox" checked={p.settings.allowTournament} onChange={(e) => update({ ...p, settings: { ...p.settings, allowTournament: e.target.checked, mode: e.target.checked ? p.settings.mode : 'cash' } })} /> Allow tournaments</label>
              <div className="row">
                {confirmDelete === p.id ? (
                  <>
                    <span className="small">Delete {p.name} and all progress?</span>
                    <button className="btn small danger" onClick={() => { onData({ ...data, profiles: data.profiles.filter((x) => x.id !== p.id) }); setConfirmDelete(null); }}>Delete</button>
                    <button className="btn small" onClick={() => setConfirmDelete(null)}>Keep</button>
                  </>
                ) : <button className="btn small ghost" onClick={() => setConfirmDelete(p.id)}>Remove player</button>}
              </div>
            </div>
          );
        })}
      </div>
      <div className="section-title">Family settings</div>
      <div className="grid cols-2">
        <div className="card-panel grid" style={{ gap: 10, alignContent: 'start' }}>
          <h2>PIN</h2>
          <span className="muted small">Locks this page so kids can't raise their own opponent cap or turn tournaments back on.</span>
          <div className="row">
            <input type="password" inputMode="numeric" value={newPin} onChange={(e) => setNewPin(e.target.value)} placeholder={data.parentPin ? 'New PIN' : 'Set a PIN'} />
            <button className="btn" onClick={() => { onData({ ...data, parentPin: newPin || null }); setNewPin(''); setMsg(newPin ? 'PIN saved' : 'PIN removed'); }}>{newPin ? 'Save PIN' : 'Remove PIN'}</button>
          </div>
          {msg && <span className="muted small">{msg}</span>}
        </div>
        <div className="card-panel grid" style={{ gap: 10 }}>
          <h2>Backup</h2>
          <span className="muted small">Progress lives on this device. Save a backup to move it to another one.</span>
          <div className="row">
            <button className="btn" onClick={() => {
              const blob = new Blob([exportData(data)], { type: 'application/json' });
              const a = document.createElement('a');
              a.href = URL.createObjectURL(blob);
              a.download = `poker-trainer-backup-${new Date().toISOString().slice(0, 10)}.json`;
              a.click();
            }}>Download backup</button>
            <button className="btn" onClick={() => {
              navigator.clipboard.writeText(exportData(data)).then(() => setMsg('Backup copied. Paste it into a note or file to keep it.'), () => setMsg('Copy was blocked by the browser. Use Download instead.'));
            }}>Copy backup</button>
          </div>
          <textarea value={importText} onChange={(e) => setImportText(e.target.value)} placeholder="Paste a backup's contents here to restore it on this device" rows={3} />
          <div className="row"><button className="btn" disabled={!importText.trim()} onClick={() => { try { onData(importData(importText)); setMsg('Backup restored'); setImportText(''); } catch (e) { setMsg((e as Error).message); } }}>Restore backup</button></div>
        </div>
      </div>
    </div>
  );
}
