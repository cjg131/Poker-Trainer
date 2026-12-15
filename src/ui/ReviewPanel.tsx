import { HandReview } from '../coach/analyze';
import { Cards } from './Card';
import { ConceptPills, InsightLine, VerdictChip } from './common';
import { pickInsight } from '../content/insights';

const STREET_LABEL: Record<string, string> = { preflop: 'Before the flop', flop: 'Flop', turn: 'Turn', river: 'River' };

/** The coach's breakdown of one hand, decision by decision. */
export function ReviewPanel({ review, kid, onClose }: { review: HandReview; kid: boolean; onClose: () => void }) {
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 760 }}>
        <div className="row">
          <h2 style={{ margin: 0 }}>Coach breakdown</h2>
          <span className="spacer" />
          {review.score !== null && <span className="pill">Hand score {review.score}</span>}
          <button className="btn small" onClick={onClose}>Close</button>
        </div>
        <div className="row" style={{ margin: '10px 0' }}>
          <span className="muted small">You had</span> <Cards cards={review.heroCards} size="sm" />
          {review.board.length > 0 && <><span className="muted small">Board</span> <Cards cards={review.board} size="sm" /></>}
          <span className="spacer" />
          <span>{review.net >= 0 ? `Won ${review.netBb.toFixed(1)}bb` : `Lost ${(-review.netBb).toFixed(1)}bb`}</span>
        </div>

        {review.decisions.map((d, i) => {
          const tip = d.verdict === 'great' || d.verdict === 'good' ? undefined
            : pickInsight(d.concepts, { street: d.street, mode: review.mode }, review.handNumber + i);
          return (
          <div key={i} className="decision">
            <div className="row">
              <b>{STREET_LABEL[d.street]}</b>
              <span className="muted small">{d.position}</span>
              {d.board.length > 0 && <Cards cards={d.board} size="sm" />}
              <span className="spacer" />
              <span className="small">{d.action}</span>
              <VerdictChip v={d.verdict} />
            </div>
            <div><b>{d.headline}.</b> {kid ? d.kidDetail : d.detail}</div>
            {kid && <div className="muted small">{d.detail}</div>}
            {d.better && <div className="small">Better: <b>{d.better}</b></div>}
            {d.equity !== undefined && (
              <div className="small">
                <div className="row muted"><span>Your equity {Math.round(d.equity * 100)}%</span>{d.potOdds ? <span>· needed {Math.round(d.potOdds * 100)}%</span> : null}</div>
                <div className="meter" title="Green bar is your equity; the gold line is what the price required">
                  <div className="fill" style={{ width: `${Math.round(d.equity * 100)}%` }} />
                  {d.potOdds ? <div className="mark" style={{ left: `${Math.round(d.potOdds * 100)}%` }} /> : null}
                </div>
              </div>
            )}
            {tip && <div className="from-channel"><span className="muted small">From the channel:</span> <InsightLine i={tip} kid={kid} /></div>}
            {d.concepts.length > 0 && <div className="row small"><span className="muted">Learn more:</span><ConceptPills ids={d.concepts} kid={kid} /></div>}
          </div>
          );
        })}

        {review.notes.map((n, i) => (
          <div key={i} className="decision">
            <div>{kid ? n.kidText : n.text}</div>
            <div className="row small"><span className="muted">Learn more:</span><ConceptPills ids={n.concepts} kid={kid} /></div>
          </div>
        ))}

        {review.villainStory.length > 0 && (
          <div className="decision">
            <b>{kid ? `What ${review.villainName} probably had` : `Reading ${review.villainName}'s range`}</b>
            <ul style={{ margin: '4px 0', paddingLeft: 18 }}>{review.villainStory.map((x, i) => <li key={i} className="small">{x}</li>)}</ul>
          </div>
        )}
        <p className="muted small">Equity is estimated against the range of hands an opponent would usually play this way, not their actual cards. Tap a topic to see where Daniel teaches it.</p>
      </div>
    </div>
  );
}
