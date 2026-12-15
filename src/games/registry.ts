/**
 * Game registry. No-limit hold'em, limit hold'em and pot-limit Omaha are live. Every other game Daniel teaches is listed
 * with its how-to-play video so it can be plugged in later: a new game adds
 * an engine (like src/engine/holdem.ts), a coach, and flips status to 'ready'.
 * The profile, lesson, drill and video systems are game-agnostic already.
 */
export interface GameInfo {
  id: string;
  name: string;
  family: 'flop' | 'stud' | 'draw';
  status: 'ready' | 'planned';
  /** Channel video that teaches the game. */
  videoId?: string;
  summary: string;
}

export const GAMES: GameInfo[] = [
  { id: 'nlhe', name: "No-limit Texas Hold'em", family: 'flop', status: 'ready', summary: 'Two hole cards, five on the board, bet any amount. Cash games and tournaments.' },
  { id: 'limit-holdem', name: "Limit Hold'em", family: 'flop', status: 'ready', videoId: '-cu4kQhARJI', summary: 'Same cards as no-limit, fixed bet sizes. Rewards tight, value-heavy play.' },
  { id: 'plo', name: 'Pot-Limit Omaha', family: 'flop', status: 'ready', videoId: 'J1LodFZtAKM', summary: 'Four hole cards, must use exactly two. Big draws, big pots.' },
  { id: 'o8', name: 'Omaha Hi-Lo', family: 'flop', status: 'planned', videoId: 'o4xGWex4lms', summary: 'Omaha with the pot split between the best high and the best qualifying low.' },
  { id: 'stud', name: 'Seven Card Stud', family: 'stud', status: 'planned', videoId: 'uH4cxjbdokM', summary: 'No board. Some of your cards are face up; read what opponents show.' },
  { id: 'stud8', name: 'Stud Hi-Lo', family: 'stud', status: 'planned', videoId: 'uiLYZt34nx4', summary: 'Seven card stud split between high and low.' },
  { id: 'razz', name: 'Razz', family: 'stud', status: 'planned', videoId: 'Z2-RxrNNar8', summary: 'Stud for the lowest hand. Aces are low, straights and flushes don\'t count.' },
  { id: '27-triple-draw', name: '2-7 Triple Draw', family: 'draw', status: 'planned', videoId: 'Q490yZvCN-E', summary: 'Lowball with three draws. 7-5-4-3-2 is the best hand.' },
];
