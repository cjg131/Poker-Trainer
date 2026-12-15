import { CSSProperties } from 'react';
import { SUITS } from '../engine/cards';

/**
 * Playing cards, drawn with SVG suit shapes instead of the ♠♥♦♣ characters.
 * Why: phones (iOS especially) sometimes render ♥ and ♦ as colored emoji,
 * and SVG stays crisp at every size. Colors come from CSS variables, so the
 * whole app can switch to a four-color deck (green clubs, blue diamonds),
 * which helps kids tell suits apart at a glance.
 */

const SUIT_PATHS: Record<string, JSX.Element> = {
  s: <path d="M50 3C50 3 8 38 8 61c0 15 12 24 25 23 7-1 12-5 14-10-1 11-6 17-14 22h34c-8-5-13-11-14-22 2 5 7 9 14 10 13 1 25-8 25-23C92 38 50 3 50 3z" />,
  h: <path d="M50 93S5 63 5 33C5 17 17 7 31 7c9 0 16 5 19 13 3-8 10-13 19-13 14 0 26 10 26 26 0 30-45 60-45 60z" />,
  d: <path d="M50 3c10 17 22 32 40 47-18 15-30 30-40 47C40 80 28 65 10 50 28 35 40 20 50 3z" />,
  c: (
    <>
      <circle cx="50" cy="27" r="19" />
      <circle cx="27" cy="57" r="19" />
      <circle cx="73" cy="57" r="19" />
      <circle cx="50" cy="52" r="10" />
      <path d="M47 55c0 17-5 30-14 39h34c-9-9-14-22-14-39z" />
    </>
  ),
};

export function Suit({ s, className }: { s: string; className?: string }) {
  return (
    <svg className={'suit ' + (className ?? '')} viewBox="0 0 100 100" aria-hidden="true" fill="currentColor">
      {SUIT_PATHS[s]}
    </svg>
  );
}

const SUIT_WORD: Record<string, string> = { c: 'clubs', d: 'diamonds', h: 'hearts', s: 'spades' };
const RANK_WORD: Record<string, string> = { A: 'Ace', K: 'King', Q: 'Queen', J: 'Jack', T: '10' };

export type CardSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

/** One playing card from a string like "As" or "Td". Pass null for a face-down card. */
export function PCard({ card, size, dim, deal, delay, style }: {
  card: string | null; size?: CardSize | 'sm' | 'lg'; dim?: boolean; deal?: boolean; delay?: number; style?: CSSProperties;
}) {
  const cls = ['pcard', size ?? 'md', dim ? 'dim' : '', deal ? 'deal' : ''];
  const st: CSSProperties = { ...(delay ? { animationDelay: `${delay}ms` } : {}), ...style };
  if (!card) return <span className={[...cls, 'back'].join(' ')} style={st} aria-label="face-down card"><span className="emblem" /></span>;
  const r = card[0];
  const s = card[1];
  if (!SUITS.includes(s)) return null;
  const rank = r === 'T' ? '10' : r;
  const court = r === 'K' || r === 'Q' || r === 'J';
  return (
    <span className={[...cls, 's-' + s, court ? 'court' : '', r === 'A' ? 'ace' : ''].join(' ')} style={st} role="img" aria-label={`${RANK_WORD[r] ?? r} of ${SUIT_WORD[s]}`}>
      <span className="idx"><b>{rank}</b><Suit s={s} /></span>
      <span className="pip">{court ? <b>{rank}</b> : <Suit s={s} />}</span>
      <span className="idx br"><b>{rank}</b><Suit s={s} /></span>
    </span>
  );
}

export function Cards({ cards, size, dimFrom, deal, fan }: {
  cards: (string | null)[]; size?: CardSize | 'sm' | 'lg'; dimFrom?: number; deal?: boolean; fan?: boolean;
}) {
  return (
    <span className={'cards' + (fan ? ' fan' : '')} style={fan ? ({ '--n': cards.length } as CSSProperties) : undefined}>
      {cards.map((c, i) => (
        <PCard key={i + (c ?? 'x')} card={c} size={size} dim={dimFrom !== undefined && i >= dimFrom} deal={deal} delay={deal ? i * 90 : undefined}
          style={fan ? ({ '--i': i - (cards.length - 1) / 2 } as CSSProperties) : undefined} />
      ))}
    </span>
  );
}

export const isCardString = (x: string) => /^[2-9TJQKA][cdhs]$/.test(x);

/**
 * A small stack of casino chips for a bet or the pot. The chip colors follow
 * the usual casino scheme by size relative to the big blind, so a big bet
 * looks big at a glance.
 */
export function ChipStack({ amount, bb, label, className }: { amount: number; bb: number; label?: string; className?: string }) {
  const inBb = amount / bb;
  const colors: string[] = [];
  let rest = inBb;
  for (const [v, c] of [[100, 'k'], [25, 'g'], [5, 'r'], [1, 'b'], [0.5, 'w']] as [number, string][]) {
    while (rest >= v - 1e-9 && colors.length < 6) { colors.push(c); rest -= v; }
  }
  if (!colors.length) colors.push('w');
  return (
    <span className={'chipstack' + (className ? ' ' + className : '')}>
      <span className="chips">{colors.map((c, i) => <span key={i} className={'chip c-' + c} style={{ '--k': i } as CSSProperties} />)}</span>
      <span className="amt">{label ?? `${+inBb.toFixed(1)}bb`}</span>
    </span>
  );
}
