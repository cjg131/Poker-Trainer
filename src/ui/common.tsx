import { useState } from 'react';
import { CONCEPT_BY_ID, ConceptId, conceptVideos } from '../content/concepts';
import { VIDEO_BY_ID, youtubeUrl, formatTime } from '../content/videos';
import { channelVideo } from '../content/channel';
import { Insight, insightsFor } from '../content/insights';
import { Verdict, VERDICT_LABEL } from '../coach/analyze';
import { Profile, levelFor } from '../profiles/store';

export function Avatar({ p, big }: { p: Pick<Profile, 'name' | 'color'>; big?: boolean }) {
  return <div className={'avatar' + (big ? ' big' : '')} style={{ background: p.color }}>{p.name.slice(0, 1).toUpperCase()}</div>;
}

export function XpBar({ xp }: { xp: number }) {
  const l = levelFor(xp);
  return (
    <div>
      <div className="row small muted"><span>Level {l.level}</span><span className="spacer" /><span>{l.into} / {l.need} XP</span></div>
      <div className="xpbar"><div style={{ width: `${(l.into / l.need) * 100}%` }} /></div>
    </div>
  );
}

export function VerdictChip({ v }: { v: Verdict }) {
  return <span className={`verdict v-${v}`}>{VERDICT_LABEL[v]}</span>;
}

/** List of video links for a concept, each opening YouTube at the right moment. */
export function VideoLinks({ id }: { id: ConceptId }) {
  const vids = conceptVideos(id);
  return (
    <ul style={{ paddingLeft: 18, margin: '6px 0' }}>
      {vids.map((v) => {
        const meta = VIDEO_BY_ID[v.id] ?? channelVideo(v.id);
        return (
          <li key={v.id + (v.start ?? '')} style={{ margin: '4px 0' }}>
            <a href={youtubeUrl(v.id, v.start)} target="_blank" rel="noreferrer">{meta?.title ?? v.note}</a>
            <span className="muted small">{v.start !== undefined ? ` at ${formatTime(v.start)}` : ''}{meta && v.note && meta.title !== v.note ? `, ${v.note}` : ''}</span>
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
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="row"><h2 style={{ margin: 0 }}>{c.title}</h2><span className="spacer" /><button className="btn small" onClick={onClose}>Close</button></div>
        <p>{kid ? c.kidSummary : c.summary}</p>
        <ul>{c.keyPoints.map((k) => <li key={k}>{k}</li>)}</ul>
        <ChannelNotes id={id} kid={kid} />
        <h3>Watch Daniel teach it</h3>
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
      <a className="small" href={youtubeUrl(i.videoId, i.start)} target="_blank" rel="noreferrer" title={title}>
        Watch at {formatTime(i.start)}
      </a>
    </div>
  );
}

/** Every channel note for a concept. */
export function ChannelNotes({ id, kid }: { id: ConceptId; kid: boolean }) {
  const list = insightsFor(id);
  if (!list.length) return null;
  return (
    <>
      <h3>From the channel</h3>
      <div className="muted small" style={{ marginBottom: 6 }}>Points Daniel makes in his videos, in our words. Each link opens the video at that moment.</div>
      {list.map((i, n) => <InsightLine key={n} i={i} kid={kid} />)}
    </>
  );
}

export function ConceptPills({ ids, kid }: { ids: ConceptId[]; kid: boolean }) {
  const [open, setOpen] = useState<ConceptId | null>(null);
  return (
    <>
      <span className="row" style={{ gap: 6 }}>
        {ids.map((id) => <span key={id} className="pill clickable" onClick={() => setOpen(id)}>{CONCEPT_BY_ID[id]?.title ?? id}</span>)}
      </span>
      {open && <ConceptModal id={open} kid={kid} onClose={() => setOpen(null)} />}
    </>
  );
}

export function Stars({ n, of = 3 }: { n: number; of?: number }) {
  return <span className="stars" aria-label={`${n} of ${of} stars`}>{'★'.repeat(n)}{'☆'.repeat(of - n)}</span>;
}
