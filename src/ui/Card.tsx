import { SUIT_SYMBOLS, SUITS } from '../engine/cards';

/** One playing card from a string like "As" or "Td". Pass null for a face-down card. */
export function PCard({ card, size, dim }: { card: string | null; size?: 'sm' | 'lg'; dim?: boolean }) {
  const cls = ['pcard', size ?? '', dim ? 'dim' : ''];
  if (!card) return <span className={[...cls, 'back'].join(' ')} aria-label="face-down card" />;
  const rank = card[0] === 'T' ? '10' : card[0];
  const suit = SUITS.indexOf(card[1]);
  const red = suit === 1 || suit === 2;
  return (
    <span className={[...cls, red ? 'red' : ''].join(' ')} aria-label={card}>
      <span className="r">{rank}</span>
      <span className="s">{SUIT_SYMBOLS[suit]}</span>
    </span>
  );
}

export function Cards({ cards, size, dimFrom }: { cards: (string | null)[]; size?: 'sm' | 'lg'; dimFrom?: number }) {
  return (
    <span className="cards">
      {cards.map((c, i) => (
        <PCard key={i} card={c} size={size} dim={dimFrom !== undefined && i >= dimFrom} />
      ))}
    </span>
  );
}

export const isCardString = (x: string) => /^[2-9TJQKA][cdhs]$/.test(x);
