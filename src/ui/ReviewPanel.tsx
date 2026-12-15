import { HandReview } from '../coach/analyze';
import { Cards } from './Card';
import { ConceptPills, InsightLine, Ring, VerdictChip, scoreColor, netText } from './common';
import { pickInsight } from '../content/insights';

const STREET_LABEL: Record<string, string> = { preflop: 'Before the flop', flop: 'Flop', turn: 'Turn', river: 'River' };

/** The coach's breakdown of one hand, decision by decision, laid out as a timeline. */
export function ReviewPanel({ review, kid, onClose }: { review: HandReview; kid: boolean; onClose: () => void }) {
  const up = review.net >= 0;
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" role="dialog" aria-label="Coach breakdown" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 780 }}>
        <div className="row">
          <h2 style={{ margin: 0 }}>Coach breakdown</h2>
          <span className="spacer" />
          <button className="btn small" onClick={onClose}>Close</button>
        </div>

        <div className="review-hero">
          {review.score !== null
            ? <Ring big p={review.score} color={scoreColor(review.score)}>{review.score}</Ring>
            : <Ring big p={0}>?</Ring>}
          <div className="grid" style={{ gap: 10 }}>
            <div className="row">
              <span className={'net ' + (Math.abs(review.netBb) < 0.05 ? '' : up ? 'up' : 'down')}>{netText(review.netBb)}</span>
              <span className="muted small">Hand {review.handNumber}{review.mode === 'tournament' ? ', tournament' : ''}</span>
            </div>
            <div className="row" style={{ gap: 18, alignItems: 'flex-end' }}>
              <div><div className="muted small" style={{ marginBottom: 4 }}>You had</div><Cards cards={review.heroCards} size="sm" /></div>
              {review.board.length > 0 && <div><div className="muted small" style={{ marginBottom: 4 }}>Board</div><Cards cards={review.board} size="sm" /></div>}
            </div>
            <div className="muted small">The score grades your decisions, not the cards. A good fold that loses the pot still scores high.</div>
          </div>
        </div>

        {review.decisions.map((d, i) => {
          const tip = d.verdict === 'great' || d.verdict === 'good' ? undefined
            : pickInsight(d.concepts, { street: d.street, mode: review.mode }, review.handNumber + i);
          return (
            <div key={i} className={'decision dv-' + d.verdict}>
              <div className="d-head">
                <span className="d-street">{STREET_LABEL[d.street]}</span>
                <span className="tag">{d.position}</span>
                {d.board.length > 0 && <Cards cards={d.board} size="xs" />}
                <span className="spacer" />
                <span className="small muted">You: <b style={{ color: 'var(--text)' }}>{d.action}</b></span>
                <VerdictChip v={d.verdict} />
              </div>
              <div className="d-headline">{d.headline}.</div>
              <p>{kid ? d.kidDetail : d.detail}</p>
              {kid && d.kidDetail !== d.detail && <p className="muted small">{d.detail}</p>}
              {d.better && <div className="better">Better: <b>{d.better}</b></div>}
              {d.equity !== undefined && (
                <div className="grid" style={{ gap: 6 }}>
                  <div className="meter" title="Green bar is your equity; the gold line is what the price required">
                    <div className="fill" style={{ width: `${Math.round(d.equity * 100)}%` }} />
                    {d.potOdds ? <div className="mark" style={{ left: `${Math.round(d.potOdds * 100)}%` }} /> : null}
                  </div>
                  <div className="meter-legend">
                    <span>Your equity <b>{Math.round(d.equity * 100)}%</b></span>
                    {d.potOdds ? <span>Needed to call <b>{Math.round(d.potOdds * 100)}%</b></span> : null}
                  </div>
                </div>
              )}
              {tip && <div className="from-channel"><div className="fc-label">From the channel</div><InsightLine i={tip} kid={kid} /></div>}
              {d.concepts.length > 0 && <div className="row small"><span className="muted">Learn more</span><ConceptPills ids={d.concepts} kid={kid} /></div>}
            </div>
          );
        })}

        {review.notes.map((n, i) => (
          <div key={i} className="decision">
            <div className="d-head"><span className="d-street">Coach's note</span></div>
            <p>{kid ? n.kidText : n.text}</p>
            <div className="row small"><span className="muted">Learn more</span><ConceptPills ids={n.concepts} kid={kid} /></div>
          </div>
        ))}

        {review.villainStory.length > 0 && (
          <div className="decision">
            <div className="d-head"><span className="d-street">{kid ? `What ${review.villainName} probably had` : `Reading ${review.villainName}'s range`}</span></div>
            <ul className="key-points" style={{ margin: 0 }}>{review.villainStory.map((x, i) => <li key={i} className="small">{x}</li>)}</ul>
          </div>
        )}
        <p className="muted small" style={{ marginTop: 14 }}>Equity is estimated against the range of hands an opponent would usually play this way, not their actual cards. Tap a topic to see where Daniel teaches it.</p>
      </div>
    </div>
  );
}
