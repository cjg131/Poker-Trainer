import { parseCards } from '../cards';
import { analyzeHand, boardTexture, analyzeDraws } from '../features';

const h = (hole: string, board: string) => analyzeHand(parseCards(hole), parseCards(board));

describe('made hand tiers', () => {
  it.each([
    ['AsKd', 'Ah7c2d', 'top-pair-good'],
    ['As4d', 'Ah7c2d', 'top-pair-weak'],
    ['QsQd', 'Jh7c2d', 'overpair'],
    ['5s5d', 'Jh7c2d', 'underpair'],
    ['7s6d', 'Jh7c2d', 'middle-pair'],
    ['2s6d', 'Jh7c2d', 'bottom-pair'],
    ['Js7d', 'Jh7c2d', 'two-pair'],
    ['7s7d', 'Jh7c2d', 'set'],
    ['Ks7d', 'Jh7c7d', 'trips'],
    ['AsKd', 'QhJcTd', 'straight'],
    ['AhKh', 'Qh7h2h', 'flush'],
    ['AsKd', 'Qh7c2d', 'overcards'],
    ['KsKd', '7h7c2d', 'overpair'],
  ])('%s on %s is %s', (hole, board, tier) => {
    expect(h(hole, board).made).toBe(tier);
  });
});

describe('draws', () => {
  it('flush draw and nut flush draw', () => {
    const d = analyzeDraws(parseCards('AhKh'), parseCards('Qh7h2c'));
    expect(d.flushDraw).toBe(true);
    expect(d.nutFlushDraw).toBe(true);
    expect(d.outs).toBe(9);
  });
  it('open-ended straight draw', () => {
    const d = analyzeDraws(parseCards('9s8d'), parseCards('Th7c2d'));
    expect(d.openEnded).toBe(true);
    expect(d.outs).toBe(8);
  });
  it('gutshot', () => {
    const d = analyzeDraws(parseCards('9s8d'), parseCards('Qh7c2d4s').slice(0, 3).concat(parseCards('5c')));
    expect(d.gutshot || d.openEnded).toBe(true);
  });
  it('board-only straight draws do not count', () => {
    const d = analyzeDraws(parseCards('2s2d'), parseCards('9h8c7d'));
    expect(d.openEnded).toBe(false);
  });
});

describe('board texture', () => {
  it('dry rainbow', () => expect(boardTexture(parseCards('Kh7c2d')).wetness).toBe('dry'));
  it('wet connected two-tone', () => expect(boardTexture(parseCards('Jh Th 9c')).wetness).toBe('wet'));
  it('monotone', () => expect(boardTexture(parseCards('Kh7h2h')).monotone).toBe(true));
});
