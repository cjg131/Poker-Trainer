import { CSSProperties, ReactNode, useState } from 'react';
import { CONCEPT_BY_ID, ConceptId, conceptVideos } from '../content/concepts';
import { VIDEO_BY_ID, youtubeUrl, formatTime } from '../content/videos';
import { channelVideo } from '../content/channel';
import { Insight, insightsFor } from '../content/insights';
import { Verdict, VERDICT_LABEL } from '../coach/analyze';
import { Profile, levelFor } from '../profiles/store';
import { Suit } from './Card';

/**
 * A player's avatar. With `chip` it is drawn as a casino chip in the
 * player's color, which is how players show up on the table and the picker.
 */
export function Avatar({ p, big, huge, chip, style }: {
  p: Pick<Profile, 'name' | 'color'>; big?: boolean; huge?: boolean; chip?: boolean; style?: CSSProperties;
}) {
  const cls = ['avatar', big ? 'big' : '', huge ? 'huge' : '', chip ? 'coin' : ''].filter(Boolean).join(' ');
  return (
    <div className={cls} style={{ '--av': p.color, ...style } as CSSProperties}>
      <span>{p.name.slice(0, 1).toUpperCase()}</span>
    </div>
  );
}

/** The brand mark: a red chip with a spade in the middle. */
export function BrandMark() {
  return <span className="brand-mark" aria-hidden="true"><Suit s="s" /></span>;
}

/** Standard screen header: back button on the left, a title, and anything else on the right. */
export function TopBar({ back, backLabel = 'Back', title, sub, children }: {
  back?: () => void; backLabel?: string; title: ReactNode; sub?: ReactNode; children?: ReactNode;
}) {
  return (
    <div className="topbar">
      {back && <button className="btn small ghost back-btn" onClick={back}>{backLabel}</button>}
      <h1>{title}{sub !== undefined && <span className="sub">{sub}</span>}</h1>
      {children}
    </div>
  );
}

export function XpBar({ xp }: { xp: number }) {
  const l = levelFor(xp);
  return (
    <div>
      <div className="row small muted" style={{ marginBottom: 6 }}><span>Level {l.level}</span><span className="spacer" /><span className="mono-num">{l.into} / {l.need} XP</span></div>
      <div className="xpbar"><div style={{ width: `${(l.into / l.need) * 100}%` }} /></div>
    </div>
  );
}

/** Circular progress ring. `p` is 0 to 100. */
export function Ring({ p, big, color, children }: { p: number; big?: boolean; color?: string; children?: ReactNode }) {
  return (
    <div className={'ring' + (big ? ' big' : '')} style={{ '--p': Math.max(0, Math.min(100, p)), ...(color ? { '--c': color } : {}) } as CSSProperties}>
      {children}
    </div>
  );
}

/** Color for a 0 to 100 hand score, matching the verdict colors. */
export function scoreColor(score: number): string {
  return score >= 85 ? 'var(--great)' : score >= 70 ? 'var(--good)' : score >= 50 ? 'var(--okay)' : 'var(--bad)';
}

/** "Won 3.5bb", "Lost 2bb" or "Broke even". */
export function netText(netBb: number): string {
  if (Math.abs(netBb) < 0.05) return 'Broke even';
  return netBb > 0 ? `Won ${netBb.toFixed(1)}bb` : `Lost ${(-netBb).toFixed(1)}bb`;
}

/** Segmented control: a row of options where exactly one is on. */
export function Seg<T extends string | number>({ value, options, onChange, label, disabled }: {
  value: T; options: { v: T; label: string; disabled?: boolean }[]; onChange: (v: T) => void; label: string; disabled?: boolean;
}) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.v)} role="radio" aria-checked={o.v === value} className={o.v === value ? 'on' : ''}
          disabled={disabled || o.disabled} onClick={() => o.v !== value && onChange(o.v)}>{o.label}</button>
      ))}
    </div>
  );
}

export function VerdictChip({ v }: { v: Verdict }) {
  return <span className={`verdict v-${v}`}>{VERDICT_LABEL[v]}</span>;
}

/** A "watch at 12:34" link with a red play button. */
export function WatchLink({ id, start, title }: { id: string; start?: number; title?: string }) {
  return (
    <a className="watch" href={youtubeUrl(id, start)} target="_blank" rel="noreferrer" title={title}>
      {start !== undefined ? `Watch at ${formatTime(start)}` : 'Watch'}
    </a>
  );
}

/** List of video links for a concept, each opening YouTube at the right moment. */
export function VideoLinks({ id }: { id: ConceptId }) {
  const vids = conceptVideos(id);
  return (
    <ul className="video-list">
      {vids.map((v) => {
        const meta = VIDEO_BY_ID[v.id] ?? channelVideo(v.id);
        const extra = meta && v.note && meta.title !== v.note ? v.note : '';
        return (
          <li key={v.id + (v.start ?? '')}>
            <a href={youtubeUrl(v.id, v.start)} target="_blank" rel="noreferrer">
              <span className="play" aria-hidden="true" />
              <span>
                <span className="v-title">{meta?.title ?? v.note}</span>
                <span className="v-meta" style={{ display: 'block' }}>
                  {v.start !== undefined ? `Starts at ${formatTime(v.start)}` : 'From the start'}{extra ? `, ${extra}` : ''}
                </span>
              </span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}

export function ConceptModal({ id, kid, onClose }: { id: ConceptId; kid: boolean; onClose: () => void }) {
  const c = CONCEPT_BY_ID[id];
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" role="dialog" aria-label={c.title} onClick={(e) => e.stopPropagation()}>
        <div className="row"><h2 style={{ margin: 0 }}>{c.title}</h2><span className="spacer" /><button className="btn small" onClick={onClose}>Close</button></div>
        <p className="lesson-text" style={{ fontSize: 16.5 }}>{kid ? c.kidSummary : c.summary}</p>
        <ul className="key-points">{c.keyPoints.map((k) => <li key={k}>{k}</li>)}</ul>
        <ChannelNotes id={id} kid={kid} />
        <h3 style={{ marginTop: 18 }}>Watch Daniel teach it</h3>
        <VideoLinks id={id} />
        <p className="muted small">Videos open on YouTube, on Daniel Negreanu's channel.</p>
      </div>
    </div>
  );
}

/** One "from the channel" point with a link to the moment it is made. */
export function InsightLine({ i, kid }: { i: Insight; kid: boolean }) {
  const title = VIDEO_BY_ID[i.videoId]?.title ?? channelVideo(i.videoId)?.title ?? 'the video';
  return (
    <div className="insight">
      <span>{kid && i.kid ? i.kid : i.text}</span>{' '}
      <WatchLink id={i.videoId} start={i.start} title={title} />
    </div>
  );
}

/** Every channel note for a concept. */
export function ChannelNotes({ id, kid }: { id: ConceptId; kid: boolean }) {
  const list = insightsFor(id);
  const [all, setAll] = useState(false);
  if (!list.length) return null;
  const shown = all ? list : list.slice(0, 6);
  return (
    <div className="from-channel" style={{ marginTop: 10 }}>
      <div className="fc-label">From the channel</div>
      <div className="muted small" style={{ marginBottom: 6 }}>Points Daniel makes in his videos, in our words. Each link opens the video at that moment.</div>
      {shown.map((i, n) => <InsightLine key={n} i={i} kid={kid} />)}
      {list.length > shown.length && <button className="btn small ghost" style={{ marginTop: 6 }} onClick={() => setAll(true)}>Show all {list.length} notes</button>}
    </div>
  );
}

export function ConceptPills({ ids, kid }: { ids: ConceptId[]; kid: boolean }) {
  const [open, setOpen] = useState<ConceptId | null>(null);
  return (
    <>
      <span className="row" style={{ gap: 6 }}>
        {ids.map((id) => <button key={id} className="pill clickable" onClick={() => setOpen(id)}>{CONCEPT_BY_ID[id]?.title ?? id}</button>)}
      </span>
      {open && <ConceptModal id={open} kid={kid} onClose={() => setOpen(null)} />}
    </>
  );
}

export function Stars({ n, of = 3 }: { n: number; of?: number }) {
  return (
    <span className="stars" aria-label={`${n} of ${of} stars`}>
      {'★'.repeat(n)}<span className="off">{'★'.repeat(Math.max(0, of - n))}</span>
    </span>
  );
}
