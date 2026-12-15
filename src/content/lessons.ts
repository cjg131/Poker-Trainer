import { ConceptId } from './concepts';
import { Track } from '../profiles/store';

/**
 * Lessons: short read, watch, quiz units. A lesson's quiz questions are
 * graded for stars (3 stars = all correct). Each lesson links to the
 * concept it teaches, and the concept carries the video links.
 */

export type LessonStep =
  | { kind: 'read'; text: string; kidText?: string; cards?: string[] }
  | { kind: 'video'; conceptId: ConceptId }
  | { kind: 'quiz'; question: string; kidQuestion?: string; cards?: string[]; board?: string[]; options: string[]; answer: number; explain: string };

export interface Lesson {
  id: string;
  unit: string;
  title: string;
  /** Lowest track that sees this lesson. */
  minTrack: Track;
  concept: ConceptId;
  steps: LessonStep[];
}

const q = (question: string, options: string[], answer: number, explain: string, extra: Partial<Extract<LessonStep, { kind: 'quiz' }>> = {}): LessonStep =>
  ({ kind: 'quiz', question, options, answer, explain, ...extra });
const read = (text: string, kidText?: string, cards?: string[]): LessonStep => ({ kind: 'read', text, kidText, cards });
const video = (conceptId: ConceptId): LessonStep => ({ kind: 'video', conceptId });

export const UNITS = ['Basics', 'Before the flop', 'After the flop', 'Tournaments', 'Advanced', 'Mindset', "Limit hold'em", 'Pot-limit Omaha'];

export const LESSONS: Lesson[] = [
  // ---------- Basics ----------
  {
    id: 'cards-and-suits', unit: 'Basics', title: 'Cards and suits', minTrack: 'kid', concept: 'hand-rankings',
    steps: [
      read('A deck has 52 cards: four suits (clubs, diamonds, hearts, spades) and thirteen ranks from 2 up to Ace. Ace is the highest card, but it can also be the lowest card in the straight A-2-3-4-5.',
        'There are 52 cards. Four suits: clubs, diamonds, hearts and spades. The Ace is the biggest card. Then King, Queen, Jack, 10, and down to 2.', ['As', 'Kh', 'Qd', 'Jc']),
      q('Which card is highest?', ['King', 'Ace', 'Queen', '10'], 1, 'The Ace is the highest card in hold\'em.'),
      q('How many suits are there?', ['2', '3', '4', '13'], 2, 'Clubs, diamonds, hearts and spades.'),
      q('Can an Ace be used as the low card in a straight?', ['Yes, in A-2-3-4-5', 'No, never'], 0, 'A-2-3-4-5 is a straight, called "the wheel."'),
    ],
  },
  {
    id: 'hand-rankings', unit: 'Basics', title: 'Which hand wins', minTrack: 'kid', concept: 'hand-rankings',
    steps: [
      read('Best to worst: straight flush, four of a kind, full house, flush, straight, three of a kind, two pair, one pair, high card. You make your best five-card hand from your two cards and the five on the board.',
        'From best to worst: straight flush, four of a kind, full house, flush, straight, three of a kind, two pair, one pair, high card.'),
      video('hand-rankings'),
      q('Which is better?', ['Flush', 'Straight'], 0, 'A flush (five of one suit) beats a straight (five in a row).'),
      q('Which is better?', ['Three of a kind', 'Two pair'], 0, 'Three of a kind beats two pair.'),
      q('Which is better?', ['Full house', 'Flush'], 0, 'A full house (three of a kind plus a pair) beats a flush.'),
      q('You have A♠ K♠. The board is Q♠ J♠ 10♠ 2♦ 3♣. What do you have?', ['A straight', 'A flush', 'A royal flush', 'One pair'], 2, 'A-K-Q-J-10 all in spades is a royal flush, the best hand in poker.', { cards: ['As', 'Ks'], board: ['Qs', 'Js', 'Ts', '2d', '3c'] }),
    ],
  },
  {
    id: 'how-a-hand-works', unit: 'Basics', title: 'How a hand works', minTrack: 'kid', concept: 'position',
    steps: [
      read('Two players post blinds (forced bets) so there is something to win. Everyone gets two cards. Then there are four rounds of betting: before the flop, the flop (three shared cards), the turn (one more), and the river (the last). On your turn you can fold, check (if no one has bet), call, bet or raise.',
        'Two players put in chips first (the blinds). Everyone gets two secret cards. Then come the flop (3 cards), the turn (1 card) and the river (1 card). Each time, players can fold, check, call, bet or raise.'),
      q('How many shared cards are on the board by the river?', ['3', '4', '5', '7'], 2, 'Flop 3, turn 1, river 1: five shared cards.'),
      q('What does "check" mean?', ['Give up your hand', 'Pass without betting when no one has bet', 'Match a bet'], 1, 'Checking is passing when there is no bet to call.'),
      q('What does "fold" mean?', ['Give up your hand', 'Bet everything', 'Match a bet'], 0, 'Folding means you are out of the hand.'),
    ],
  },
  {
    id: 'position', unit: 'Basics', title: 'Why the button is the best seat', minTrack: 'kid', concept: 'position',
    steps: [
      read('After the flop, the player on the button acts last on every street. Acting last means you see what everyone did before you decide, so you can play more hands there. In the first seats you act first and know the least, so play fewer hands.',
        'The button gets to go last. Going last is like peeking: you already know what everyone else did. So you can play more hands on the button.'),
      video('position'),
      q('Which seat acts last after the flop?', ['Small blind', 'Big blind', 'The button', 'Under the gun'], 2, 'The button acts last on the flop, turn and river.'),
      q('Where should you play the most hands?', ['Under the gun', 'The button', 'It doesn\'t matter'], 1, 'Position is power: widest on the button.'),
    ],
  },
  // ---------- Before the flop ----------
  {
    id: 'starting-hands', unit: 'Before the flop', title: 'Good starting hands', minTrack: 'kid', concept: 'starting-hands',
    steps: [
      read('Pairs, two high cards (AK, AQ, KQ) and suited aces are strong. Suited cards next to each other (like 8♥7♥) can make straights and flushes. Offsuit hands with a gap (like K4 or J6) are weak and lose money.',
        'Great hands: big pairs like AA, KK, QQ, and two big cards like A-K. Weak hands: little cards that don\'t match, like 7 and 2.'),
      video('starting-hands'),
      q('Which is the stronger starting hand?', ['K♣ 4♦', '8♥ 7♥'], 1, 'Suited connectors play much better than an offsuit king with a low kicker.', { cards: ['8h', '7h'] }),
      q('Which hand is usually a fold from the first seat?', ['A♠ K♠', 'Q♥ Q♦', 'J♣ 6♦', '10♠ 10♥'], 2, 'J6 offsuit is a fold from early position.'),
    ],
  },
  {
    id: 'raise-or-fold', unit: 'Before the flop', title: 'Raise or fold when first in', minTrack: 'kid', concept: 'limping',
    steps: [
      read('When nobody has entered the pot, raising is usually better than calling (limping). A raise can win the blinds right away, and if someone calls, you have a bigger pot with your good hand and the lead.',
        'When you\'re first to play, raise or fold. Raising can win the chips right away!'),
      video('limping'),
      q('Everyone folds to you on the button with A♦ J♣. Best play?', ['Fold', 'Call the big blind', 'Raise'], 2, 'AJ on the button is a clear raise.', { cards: ['Ad', 'Jc'] }),
      q('Why is raising first in usually better than limping?', ['It can win the pot right away', 'It costs less', 'It hides your cards'], 0, 'Raising gives you two ways to win: they fold now, or you win later.'),
    ],
  },
  {
    id: 'raise-size', unit: 'Before the flop', title: 'How much to raise', minTrack: 'kid', concept: 'raise-sizing',
    steps: [
      read('Standard opens are about 2 to 2.5 big blinds online and in tournaments, about 3 live and from the small blind. Add 1 big blind for each player who limped in. Use the same size with all your hands so the size doesn\'t give your hand away.',
        'A good raise is about two or three times the big blind. Use the same size every time so nobody can guess your cards.'),
      video('raise-sizing'),
      q('Blinds are 1 and 2. Nobody has entered. A good open is about:', ['3', '5', '12', '20'], 1, '2.5 big blinds is 5 chips.'),
      q('Two players limped in (blinds 1/2). A good raise is about:', ['5', '9', '20'], 1, '2.5 big blinds (5) plus one big blind per limper (4) is about 9.'),
    ],
  },
  {
    id: 'big-blind-defense', unit: 'Before the flop', title: 'Defending your big blind', minTrack: 'teen', concept: 'blind-defense',
    steps: [
      read('In the big blind you already have 1 big blind in, and you close the action. Against a 2.5bb button raise you call 1.5 to win 4, so you only need about 27% equity. That\'s why the big blind defends lots of suited and connected hands.'),
      video('blind-defense'),
      q('Button raises to 2.5bb, small blind folds. In the big blind, how much must you call?', ['2.5bb', '1.5bb', '1bb'], 1, 'You already posted 1bb, so 1.5 more.'),
      q('Against a button min-raise, should the big blind defend K♥ 9♥?', ['Yes, call', 'No, fold'], 0, 'K9 suited is an easy defend against a late open.', { cards: ['Kh', '9h'] }),
    ],
  },
  {
    id: 'three-bet', unit: 'Before the flop', title: '3-betting', minTrack: 'teen', concept: 'three-bet',
    steps: [
      read('A 3-bet is a re-raise before the flop. Do it with your strongest hands (QQ+, AK) for value and with a few hands like A5 suited as bluffs: they block aces and still make wheels and flushes. Size it about 3x in position and about 4x out of position.'),
      video('three-bet'),
      q('Which hand is a classic 3-bet bluff?', ['A♠ 5♠', 'K♦ 7♣', 'Q♥ 3♦'], 0, 'A5 suited blocks AA and AK and has backup equity.'),
      q('A player raises to 6. You are in position. A standard 3-bet is about:', ['10', '18', '40'], 1, 'About 3x the raise in position.'),
    ],
  },
  // ---------- After the flop ----------
  {
    id: 'pot-odds', unit: 'After the flop', title: 'Pot odds', minTrack: 'kid', concept: 'pot-odds',
    steps: [
      read('Pot odds compare what you pay to what you can win. If the pot is 100 and they bet 50, you call 50 to win 200 total (100 + 50 + your 50). You need to win 50 / 200 = 25% of the time to break even.',
        'If calling is cheap and the pot is big, you don\'t need to win very often. If calling is expensive and the pot is small, fold more.'),
      video('pot-odds'),
      q('The pot is 100. Your opponent bets 100. How often must you win to call?', ['25%', '33%', '50%'], 1, '100 / (100 + 100 + 100) = 33%.'),
      q('The pot is 60. Opponent bets 20. What do you need?', ['20%', '25%', '33%'], 0, '20 / (60 + 20 + 20) = 20%.'),
    ],
  },
  {
    id: 'outs', unit: 'After the flop', title: 'Counting outs', minTrack: 'kid', concept: 'semi-bluff',
    steps: [
      read('An out is a card that improves you to the best hand. A flush draw has 9 outs, an open-ended straight draw has 8, a gutshot has 4. Quick math: with two cards to come multiply outs by 4, with one card to come multiply by 2.',
        'Outs are the cards that help you. A flush draw has 9 outs. Times 2 is about your chance with one card to come.'),
      q('You have A♥ K♥ on Q♥ 7♥ 2♣. How many outs to a flush?', ['4', '8', '9', '13'], 2, '13 hearts minus the 4 you see = 9.', { cards: ['Ah', 'Kh'], board: ['Qh', '7h', '2c'] }),
      q('Open-ended straight draw on the turn (one card to come). About how often do you hit?', ['8%', '16%', '32%'], 1, '8 outs x 2 = about 16%.'),
      q('Flush draw on the flop, all-in so you see turn and river. About how often do you hit?', ['18%', '36%', '50%'], 1, '9 outs x 4 = about 36%.'),
    ],
  },
  {
    id: 'value-betting', unit: 'After the flop', title: 'Bet your good hands', minTrack: 'kid', concept: 'value-betting',
    steps: [
      read('When you have the best hand, bet so worse hands can pay you. Before you check a strong hand on the river, ask: "What worse hands would call?" If there are plenty, bet.',
        'When you have a great hand, bet! If you check, the other player might check too and you win less.'),
      video('value-betting'),
      q('River. You have the nut flush. Your opponent checks. Best play?', ['Check', 'Bet'], 1, 'Bet: worse flushes, straights and sets can call.'),
      q('What is a value bet?', ['A bet that wants a worse hand to call', 'A bet that wants a better hand to fold'], 0, 'Value bets want calls from worse. Bluffs want folds from better.'),
    ],
  },
  {
    id: 'cbet', unit: 'After the flop', title: 'Continuation bets', minTrack: 'teen', concept: 'continuation-bet',
    steps: [
      read('If you raised before the flop, you can often bet again on the flop even if you missed. It works best heads-up on dry boards like K-7-2 where your range has more strong hands. On wet boards like 9-8-7 with two hearts, or against several players, check more.'),
      video('continuation-bet'),
      q('You raised from the cutoff, the big blind called. Flop K♣ 7♦ 2♠. Good c-bet board?', ['Yes, bet small', 'No, always check'], 0, 'Dry, king-high boards favor the raiser. A small bet works well.', { board: ['Kc', '7d', '2s'] }),
      q('Four players see the flop. You missed. C-bet?', ['Usually yes', 'Usually no'], 1, 'Multiway, someone usually connects. Bluff less.'),
    ],
  },
  {
    id: 'semi-bluff', unit: 'After the flop', title: 'Semi-bluffing draws', minTrack: 'teen', concept: 'semi-bluff',
    steps: [
      read('A semi-bluff is a bet with a draw. You win if they fold right now, and you can still win if you hit. Strong draws (flush plus straight draw) are the best ones to bet.'),
      video('semi-bluff'),
      q('Why bet a flush draw instead of checking?', ['You can win if they fold or if you hit', 'Draws always win', 'Betting makes your outs bigger'], 0, 'Two ways to win.'),
    ],
  },
  {
    id: 'player-types', unit: 'After the flop', title: 'Know who you\'re playing', minTrack: 'kid', concept: 'player-types',
    steps: [
      read('Spot the type, then adjust. A nit plays few hands: steal from them, and believe their raises. A calling station calls everything: never bluff, bet big with good hands. A maniac bets everything: wait for a good hand and let them bluff into you.',
        'Some players are scared and fold a lot. Some never fold. Some bet like crazy. Figure out which one, then do the opposite of what they want.'),
      video('player-types'),
      q('A player has called every bet all night. You missed your draw on the river. Bluff?', ['Yes', 'No'], 1, 'Never bluff a calling station.'),
      q('A player who raised once in an hour suddenly raises big. You have one pair. Usually:', ['Call', 'Fold'], 1, 'A tight player\'s big raise usually means a big hand.'),
    ],
  },
  {
    id: 'ranges', unit: 'After the flop', title: 'Thinking in ranges', minTrack: 'teen', concept: 'ranges',
    steps: [
      read('Instead of guessing one hand, list the hands they could have. A preflop raise from first seat is strong; a big-blind call is wide. Each bet shrinks the list toward strong hands and draws; checks take away many of the strongest hands.'),
      video('ranges'),
      q('Which range is wider?', ['A raise from under the gun', 'A big blind call versus the button'], 1, 'The big blind defends a wide range because of the price.'),
      q('A player checks the flop and turn, then bets big on the river. Their range is often:', ['Only monsters', 'Strong hands and missed draws', 'Only bluffs'], 1, 'Polarized: strong or nothing.'),
    ],
  },
  {
    id: 'multiway', unit: 'After the flop', title: 'Pots with many players', minTrack: 'teen', concept: 'multiway',
    steps: [
      read('More players means someone is more likely to have a strong hand. Bluff less, be careful with one pair, and value hands that make the nuts.'),
      video('multiway'),
      q('Top pair weak kicker is stronger in which pot?', ['Heads-up', 'Five-way'], 0, 'Against one player it\'s often best; against five, often beaten.'),
    ],
  },
  // ---------- Tournaments ----------
  {
    id: 'tournament-stages', unit: 'Tournaments', title: 'Tournament stages', minTrack: 'teen', concept: 'tournament-stages',
    steps: [
      read('Early: stacks are deep, so play solid poker. Middle: antes kick in, the pot is bigger before anyone acts, and stealing is worth more. Late: stack sizes and pay jumps drive decisions.'),
      video('tournament-stages'),
      q('Why are steals worth more once antes start?', ['There is more in the pot before you act', 'Antes make players tighter', 'You pay fewer antes'], 0, 'Bigger starting pot, same cost to steal.'),
    ],
  },
  {
    id: 'push-fold', unit: 'Tournaments', title: 'Short stack: all-in or fold', minTrack: 'kid', concept: 'short-stack',
    steps: [
      read('With about 12 big blinds or less, a normal raise uses up too much of your stack to fold later. So go all-in or fold. From the button and small blind you can shove many more hands than from early position.',
        'With only a few chips, go all-in or fold. Don\'t make little raises.'),
      video('short-stack'),
      q('You have 8 big blinds on the button with K♦ 9♣. Everyone folds to you.', ['Fold', 'Min-raise', 'All-in'], 2, 'K9o is a clear shove from the button at 8 big blinds.', { cards: ['Kd', '9c'] }),
      q('You have 9 big blinds under the gun at a full table with 7♣ 4♦.', ['All-in', 'Fold'], 1, 'Too many players behind and a weak hand.'),
    ],
  },
  {
    id: 'bubble', unit: 'Tournaments', title: 'The bubble', minTrack: 'teen', concept: 'bubble',
    steps: [
      read('The bubble is just before the prizes start. Busting there costs you a guaranteed prize, so you need a stronger hand to call an all-in than chip math alone says. Big stacks should attack medium stacks for the same reason.'),
      video('bubble'),
      q('On the bubble you face an all-in. Compared to earlier you should call with:', ['More hands', 'Fewer hands', 'The same hands'], 1, 'Busting costs extra near the money.'),
    ],
  },
  {
    id: 'big-stack', unit: 'Tournaments', title: 'Using a big stack', minTrack: 'teen', concept: 'big-stack',
    steps: [
      read('With the biggest stack you can pressure players who can\'t afford to lose chips. Open more, especially against medium stacks, and avoid big flips against the one stack that can hurt you.'),
      video('big-stack'),
      q('Who is the best target for a chip leader near the money?', ['The other big stack', 'Medium stacks', 'Players already all-in'], 1, 'Medium stacks have the most to lose.'),
    ],
  },
  // ---------- Advanced ----------
  {
    id: 'range-advantage', unit: 'Advanced', title: 'Range advantage', minTrack: 'adult', concept: 'range-advantage',
    steps: [
      read('Compare the two ranges on the flop, not just your hand. After a cutoff open and big blind call, A-K-4 rainbow gives the opener far more strong hands, so they can bet small at a high frequency. On 7-6-5 two-tone, the big blind has more two pairs, sets and straights, so the opener should check more.'),
      video('range-advantage'),
      q('Which flop favors the preflop raiser more?', ['A♠ K♦ 4♣', '7♥ 6♥ 5♣'], 0, 'High dry boards favor the raiser.'),
    ],
  },
  {
    id: 'bet-sizing', unit: 'Advanced', title: 'Bet sizing with purpose', minTrack: 'adult', concept: 'bet-sizing',
    steps: [
      read('Small bets (25 to 35% pot) for range edges on dry boards. Larger bets (66 to 100%) on wet boards and when your range is polarized. On the river, size to what worse hands can call or to make bluffs credible.'),
      video('bet-sizing'),
      q('Wet board, you have a set. Bet size?', ['25% pot', '75% pot'], 1, 'Charge the draws.'),
    ],
  },
  {
    id: 'blockers', unit: 'Advanced', title: 'Blockers', minTrack: 'adult', concept: 'blockers',
    steps: [
      read('Your cards remove combos from their range. Bluff with hands that block their strongest calls (the A♥ on a three-heart board). When bluff-catching, prefer hands that don\'t block their bluffs.'),
      video('blockers'),
      q('River completes a heart flush. Which bluff is better?', ['A♥ with no pair', '7♣ 6♣ with no pair'], 0, 'Holding the A♥ means they can\'t have the nut flush.'),
    ],
  },
  {
    id: 'overbets', unit: 'Advanced', title: 'Overbets', minTrack: 'adult', concept: 'overbets',
    steps: [
      read('When you can have the nuts and their range is capped (they would have raised their best hands earlier), bet more than the pot with your nutted hands and some bluffs.'),
      video('overbets'),
      q('An overbet works best when:', ['Their range is capped and yours has the nuts', 'Their range is strong', 'You have a medium hand'], 0, 'Polarized versus capped.'),
    ],
  },
  {
    id: 'balance', unit: 'Advanced', title: 'Balance versus exploitation', minTrack: 'adult', concept: 'balance-vs-exploit',
    steps: [
      read('Balanced play is the baseline that can\'t be exploited. Against a player with a clear leak, deviate on purpose: value bet the station thinner, bluff the nit more, call the maniac lighter. Without a read, stay near the baseline.'),
      video('balance-vs-exploit'),
      q('Against an unknown, tough player you should:', ['Exploit wildly', 'Play close to balanced'], 1, 'No read means stay near the baseline.'),
    ],
  },
  {
    id: 'check-raise', unit: 'Advanced', title: 'Check-raising', minTrack: 'adult', concept: 'check-raise',
    steps: [
      read('Check-raise strong hands and strong draws when the board hits your calling range, typically from the big blind on low connected flops. It punishes frequent c-bets.'),
      video('check-raise'),
      q('Best board to check-raise from the big blind versus a button c-bet?', ['A♠ K♦ 2♣', '8♥ 7♥ 5♣'], 1, 'Low connected boards hit the big blind\'s range.'),
    ],
  },
  {
    id: 'hero-calls', unit: 'Advanced', title: 'What do you beat?', minTrack: 'adult', concept: 'hand-reading-folds',
    steps: [
      read('Facing a big river bet, list the value hands and the bluffs that line makes sense with. If the bluffs are rare (no missed draws, a tight player), fold even good hands. If draws missed and the player is aggressive, call lighter.'),
      video('hand-reading-folds'),
      q('Board ran out with no draws completing and none missing. A tight player overbets the river. With top pair:', ['Call', 'Fold'], 1, 'Few bluffs make sense for a tight player here.'),
    ],
  },
  // ---------- Mindset ----------
  {
    id: 'bad-beats', unit: 'Mindset', title: 'Bad beats and good decisions', minTrack: 'kid', concept: 'mindset',
    steps: [
      read('You can make the right play and lose the hand. If you got your chips in as an 80% favorite, you\'ll still lose 1 time in 5. Judge yourself by decisions, not results, and take a break if you\'re upset.',
        'Sometimes you make the best play and still lose. That\'s okay! If you\'re mad, take a break. Good choices win over time.'),
      video('mindset'),
      q('You go all-in with AA against KK and lose. Was it a mistake?', ['Yes', 'No'], 1, 'AA is about an 82% favorite. Great decision, unlucky result.'),
    ],
  },
  // ---------- Limit hold'em ----------
  {
    id: 'limit-how-it-works', unit: "Limit hold'em", title: 'Fixed bets', minTrack: 'kid', concept: 'limit-basics',
    steps: [
      read("Limit hold'em uses the same cards and hand rankings as no-limit. The difference is the betting: every bet and raise is a fixed size. With blinds of 1 and 2, bets before the flop and on the flop are 2, and on the turn and river they are 4. Each street allows one bet and three raises, then it is capped.",
        'Limit is the same game with one change: every bet is the same size. Small bets at the start, double-size bets on the turn and river. Nobody can go all-in to scare you.'),
      video('limit-basics'),
      q('Blinds are 1 and 2. How much is a bet on the turn?', ['2', '4', '6', 'Any amount'], 1, 'Turn and river bets are the big bet, twice the big blind.'),
      q('Someone bets, another player raises, a third re-raises. How many more raises are allowed this street (three or more players)?', ['None', 'One', 'Two', 'Unlimited'], 1, 'A bet and three raises is the cap. Bet, raise, re-raise leaves one more raise.'),
      q('In limit, compared with no-limit, you should generally:', ['Bluff more', 'Value bet more and bluff less', 'Fold more on the river'], 1, 'Opponents always get a good price to call, so bet your made hands more and bluff less.', { kidQuestion: 'In limit, what should you do more of?' }),
    ],
  },
  {
    id: 'limit-three-bet-or-fold', unit: "Limit hold'em", title: 'Three-bet or fold', minTrack: 'kid', concept: 'limit-three-bet',
    steps: [
      read('When someone raises in front of you and your hand is good enough to play, re-raise. It thins the field so you play heads up, often with position, and it only costs one more small bet. The big blind against a button raise can just call. Small pairs follow the same rule: re-raise or fold.',
        'If someone raises and you like your hand, raise again. Do not just call. It keeps the other players out so you can play one on one.'),
      video('limit-three-bet'),
      q('Cutoff raises. You are on the button with 2-2. Which is usually worst?', ['Re-raise', 'Call', 'Fold'], 1, 'Calling invites the blinds in, and a small pair hates three- or four-way pots. Re-raise to play heads up, or fold against a very tight raiser.', { cards: ['2h', '2c'] }),
      q('Small pairs do best against how many opponents?', ['Exactly two or three', 'One, or five or more', 'It does not matter'], 1, 'Heads up the pair is often ahead; against five or more the pot pays you when you flop a set.'),
      q('You have AJ. A player raises in front of you. In limit you should usually:', ['Call and see a flop', 'Re-raise and take control', 'Fold'], 1, 'AJ plays much better heads up in position, so re-raise.', { cards: ['Ah', 'Jd'] }),
    ],
  },
  {
    id: 'limit-pound-it', unit: "Limit hold'em", title: 'Pound your pairs and draws', minTrack: 'teen', concept: 'limit-aggression',
    steps: [
      read('In limit a pair is a hand to raise with. Being check-raised with top pair is not a disaster: it is one more bet, and most of the time you are against draws and worse pairs. Draws can be raised too, even gutshots, because you were calling anyway and the raise sometimes wins right away. On the turn and river, raise with two pair or even one pair against aggressive players; do not wait for the nuts.'),
      video('limit-aggression'),
      q('You have AQ on Q-10-6 with two hearts. The opponent check-raises. In limit you usually:', ['Fold, he has two pair', 'Call and fold the turn', 'Re-raise: it is one more bet and you are usually ahead'], 2, 'His range is full of draws and weaker queens. Re-raising costs one small bet.', { cards: ['As', 'Qd'], board: ['Qh', 'Th', '6c'] }),
      q('Why is check-raising a gutshot reasonable in limit?', ['It is never reasonable', 'You were calling anyway, and the raise can win the pot right now', 'Gutshots are always the best hand'], 1, 'One more bet buys fold equity and builds the pot for when you hit.'),
    ],
  },
  {
    id: 'limit-river', unit: "Limit hold'em", title: 'The river call', minTrack: 'kid', concept: 'limit-river-calls',
    steps: [
      read('By the river the pot is often eight to ten big bets. A call might be getting 10 to 1, so the bettor only needs to bluff one time in ten for your call to win. With any hand that beats a bluff, call. Folding the winner costs the whole pot; calling and losing costs one bet.',
        'At the end of a limit hand the pot is big and the last bet is small. If you have a pair, call. Being wrong costs you one bet. Folding the winner costs the whole pot.'),
      video('limit-river-calls'),
      q('The pot is 40 and the river bet is 4. What are your pot odds?', ['4 to 1', '10 to 1', '11 to 1', '40 to 1'], 2, 'You call 4 to win 44 (the pot plus the bet): 11 to 1. You need to win about 1 time in 12.'),
      q('You have middle pair on the river in a big pot. The opponent bets. Without a strong read you should usually:', ['Call', 'Fold'], 0, 'With the price you are getting, a few bluffs are enough to make the call pay.'),
      q('In a re-raised pot, can ace high be worth a value bet on the river?', ['Never', 'Yes, worse aces often call'], 1, 'The other player knows you re-raise missed hands, so he pays off with worse aces.'),
    ],
  },
  // ---------- Pot-limit Omaha ----------
  {
    id: 'plo-how-it-works', unit: 'Pot-limit Omaha', title: 'Four cards, use two', minTrack: 'kid', concept: 'plo-basics',
    steps: [
      read("Omaha deals you four cards instead of two. Your final hand must use exactly two of your cards and exactly three from the board, never more or fewer. The betting is pot-limit: the biggest bet or raise is the size of the pot. With blinds of 1 and 2, the first player in can raise to 7 at most: call 2 to make the pot 5, then raise 5 more.",
        'In Omaha you get four cards, but you must use exactly two of them with three cards from the middle. The biggest bet you can make is the size of the pot.', ['Ah', 'Kd', 'Kc', '5s']),
      video('plo-basics'),
      q('You have A♥ K♦ K♣ 5♠. The board is Q♥ 7♥ 2♥ 3♥ 9♣. Do you have a flush?', ['Yes, the ace-high flush', 'No: you only hold one heart'], 1, 'You must use exactly two of your cards. With only one heart you cannot make a flush, even with four hearts on the board.', { cards: ['Ah', 'Kd', 'Kc', '5s'], board: ['Qh', '7h', '2h', '3h', '9c'] }),
      q('You have A♠ Q♦ 4♣ 3♥. The board is 9♣ 9♦ K♥ K♠ 2♣. What is your best hand?', ['Two pair, kings and nines', 'A pair of kings with an ace and queen', 'Three of a kind'], 1, 'Two from your hand (A and Q) plus three from the board (K, K and a nine). You cannot use both board pairs because that would be four board cards.', { cards: ['As', 'Qd', '4c', '3h'], board: ['9c', '9d', 'Kh', 'Ks', '2c'] }),
      q('Blinds are 1 and 2. The first player in raises the pot. To how much?', ['4', '6', '7', 'Any amount'], 2, 'Call 2 (pot becomes 5), then raise by 5: a total of 7.', { kidQuestion: 'Blinds are 1 and 2. What is the biggest first raise?' }),
    ],
  },
  {
    id: 'plo-good-hands', unit: 'Pot-limit Omaha', title: 'Which four cards to play', minTrack: 'kid', concept: 'plo-starting-hands',
    steps: [
      read('The best Omaha hands have four cards that work together: big pairs with connected, suited side cards (A-A-K-K or A-A-J-10 with two suits), and runs of four connected cards like 9-10-J-Q. Two cards of one suit plus two of another ("double suited") is better than one suit, and high cards beat low cards. Aces with two random cards are much weaker than they look against more than one player.',
        'Good Omaha hands have cards that help each other: big pairs, cards in a row, and pairs of suits. Four cards that do not connect are a fold.', ['Ah', 'As', 'Kh', 'Ks']),
      video('plo-starting-hands'),
      q('Which hand is stronger?', ['A♥ A♠ K♥ K♠', 'A♥ A♦ J♣ 4♠'], 0, 'Both have aces, but A-A-K-K double suited can make the nut flush two ways and has more ways to win. A-A-J-4 with no suits needs the aces to hold up.'),
      q('Which run would you rather have?', ['K-Q-J-10', '7-6-5-4'], 0, 'High runs make the higher straights and pairs. Low runs win less often when everyone has high cards.'),
      q('5♣ 5♦ 3♥ 10♠ is:', ['A strong pair', 'Junk: a small pair with cards that do not work together'], 1, 'Small pairs with disconnected, unsuited cards rarely win big pots in Omaha.', { cards: ['5c', '5d', '3h', 'Ts'] }),
    ],
  },
  {
    id: 'plo-play-position', unit: 'Pot-limit Omaha', title: 'Position is power', minTrack: 'teen', concept: 'plo-position',
    steps: [
      read("Position matters more in Omaha than in hold'em, because almost any board can hit someone and the last player to act sees what everyone does first. Play many more hands on the button than in the early seats. Hands run close in Omaha: even against aces most decent hands have 35 to 40%. So if a hand was good enough to raise on the button and the blind re-raises, calling is usually right. If a player checks the turn, they usually do not have a made hand, which is a good moment to bet."),
      video('plo-position'),
      q('You raise the button with J-9-8-6 double suited. The big blind re-raises. You usually:', ['Fold, he has aces', 'Call: good price, position, and hands run close', 'Four-bet all in'], 1, 'Against aces this hand still has plenty of equity, you are getting about 2 to 1, and you act last after the flop.', { cards: ['Jh', '9s', '8h', '6s'] }),
      q('Where should you play the most hands in Omaha?', ['Under the gun', 'Small blind', 'Button'], 2, 'The button acts last on every street after the flop: position is power.'),
    ],
  },
  {
    id: 'plo-big-pots', unit: 'Pot-limit Omaha', title: 'Big pots need big hands', minTrack: 'teen', concept: 'plo-nut-hands',
    steps: [
      read("Two pair is much weaker in Omaha than in hold'em. You have 10-9-6-5 and the flop is 10-9-3 with two spades. Top two pair feels great, but against K-Q-J-3 with two spades the opponent has a pair, a flush draw and a big straight draw, and your hand is about a 2 to 1 underdog. Draw to the best possible hand (the ace-high flush, the top straight), and when you get all your chips in deep, bring the big guns. Blockers help too: the ace of the flush suit alone means nobody can hold the nut flush.", undefined, ['Th', '9d', '6h', '5d']),
      video('plo-nut-hands'),
      q('Top two pair on a flop with a flush draw and straight draws, against a big bet. In Omaha you should:', ["Get it all in, top two is huge", 'Be careful: against big draws top two can be an underdog'], 1, 'Big draws in Omaha can have 15 or more outs and be the favorite. Wait for a safe turn before going big.', { cards: ['Th', '9d', '6h', '5d'], board: ['Ts', '9c', '3s'] }),
      q('You hold K♥ Q♥ in your four cards and make a flush. Why be careful?', ['Flushes always win', 'Someone with the A♥ and another heart has a bigger flush'], 1, 'In Omaha flushes are common. Only the ace-high flush is the nuts.'),
      q('Three hearts are on the board. You have the A♥ and no other heart. What do you know?', ['You have the nut flush', 'Nobody else can have the nut flush'], 1, 'You hold the card the nut flush needs. That makes a big bet a strong bluff.', { cards: ['Ah', 'Kc', 'Kd', '9s'], board: ['Qh', '7h', '2h'] }),
    ],
  },
];

export const TRACK_ORDER: Track[] = ['little', 'kid', 'teen', 'adult'];
export const lessonsForTrack = (t: Track) => LESSONS.filter((l) => TRACK_ORDER.indexOf(l.minTrack) <= TRACK_ORDER.indexOf(t));
