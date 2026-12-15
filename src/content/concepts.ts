import timestampsJson from './timestamps.json';

/**
 * Concept library.
 *
 * Each concept is one idea the coach can point at after a hand. The
 * explanations are written fresh for this app; the "watch" links send the
 * player to the videos on Daniel's channel where he teaches the same idea.
 * The coach is never presented as Daniel: it teaches the ideas and credits
 * his videos as the source to go deeper.
 *
 * Timestamps come from src/content/timestamps.json, which
 * scripts/index-transcripts.py builds by searching the video transcripts for
 * where each concept is discussed. A video with no timestamp yet links to the start.
 */

export type ConceptId =
  | 'hand-rankings' | 'position' | 'starting-hands' | 'raise-sizing' | 'limping' | 'blind-defense'
  | 'three-bet' | 'pot-odds' | 'ranges' | 'range-advantage' | 'bet-sizing' | 'value-betting'
  | 'semi-bluff' | 'bluffing' | 'blockers' | 'overbets' | 'balance-vs-exploit' | 'check-raise'
  | 'big-hands' | 'suited-connectors' | 'tricky-pairs' | 'short-stack' | 'tournament-stages'
  | 'bubble' | 'big-stack' | 'mindset' | 'hand-reading-folds' | 'heads-up' | 'common-mistakes'
  | 'calling-down' | 'continuation-bet' | 'multiway' | 'player-types'
  | 'limit-basics' | 'limit-three-bet' | 'limit-aggression' | 'limit-river-calls'
  | 'plo-basics' | 'plo-starting-hands' | 'plo-position' | 'plo-nut-hands' | 'plo-blockers';

export interface VideoRef {
  id: string;
  /** Why this video, in a few words. */
  note: string;
}

export interface Concept {
  id: ConceptId;
  title: string;
  /** 1 = first week, 4 = advanced. Controls which profiles see it. */
  level: 1 | 2 | 3 | 4;
  /** Adult explanation, plain English. */
  summary: string;
  /** Same idea for a 9 to 12 year old. */
  kidSummary: string;
  keyPoints: string[];
  videos: VideoRef[];
  /** Words the transcript indexer searches for. */
  keywords: string[];
  /** Set for concepts that belong to one game only. Unset means it applies to hold'em in general. */
  game?: 'limit-holdem' | 'plo';
}

export const CONCEPTS: Concept[] = [
  {
    id: 'hand-rankings', title: 'Hand rankings', level: 1,
    summary: 'From best to worst: straight flush, four of a kind, full house, flush, straight, three of a kind, two pair, one pair, high card. You use the best five cards out of your two and the five on the board.',
    kidSummary: 'Some hands beat others. A flush (five of the same suit) beats a straight (five in a row). Pairs are good, three of a kind is better, and the best hand uses any five of your seven cards.',
    keyPoints: ['Best five of seven cards', 'Flush beats straight', 'Full house beats flush', 'Kickers break ties between equal pairs'],
    videos: [{ id: '-cu4kQhARJI', note: 'How to play limit hold\'em, rules and basics' }],
    keywords: ['flush beats', 'full house', 'hand rankings', 'best five', 'straight flush', 'four of a kind', 'kicker'],
  },
  {
    id: 'position', title: 'Position', level: 1,
    summary: 'Acting last is a huge edge: you see what everyone did before you decide. Play fewer hands from early seats and more from the cutoff and button. The button is the most profitable seat at the table.',
    kidSummary: 'Going last is like getting to peek. When you act after everyone else, you know what they did. So play more hands on the button and fewer when you have to go first.',
    keyPoints: ['The button acts last after the flop', 'Tight from early position, wider on the button', 'Out of position, keep pots smaller'],
    videos: [
      { id: '1jo17-hzVXM', note: 'How to Win at Poker in 2024, part 1' },
      { id: 'v9m0Mm3cmQ8', note: '6-max theory, part 1' },
    ],
    keywords: ['in position', 'out of position', 'on the button', 'position', 'the cutoff', 'under the gun', 'acting last', 'last to act'],
  },
  {
    id: 'starting-hands', title: 'Starting hands and opening ranges', level: 1,
    summary: 'Have a plan for which hands you raise from each seat. Pairs, suited aces and high cards play well; weak offsuit hands like K4 or J6 lose money. Raise or fold when you are first in, rather than limping.',
    kidSummary: 'Not every hand is worth playing. Big pairs and two high cards are great. Little mismatched cards like 7 and 2 are trash. Fold the trash, and when you do play, raise.',
    keyPoints: ['Earlier seat means a tighter range', 'Suited and connected hands play better than offsuit gaps', 'Open by raising'],
    videos: [
      { id: 'f7rLc7mx000', note: 'Poker ranges explained' },
      { id: 'o3P7GRJgFhU', note: 'How to construct ranges' },
    ],
    keywords: ['opening range', 'open range', 'starting hand', 'starting hands', 'raise first in', 'open raise', 'open from', 'opening hands', 'fold preflop'],
  },
  {
    id: 'raise-sizing', title: 'How much to raise', level: 2,
    summary: 'Modern opens are small: about 2 to 2.5 big blinds online and in tournaments, a bit bigger live or from the small blind, plus one big blind for each limper. Small opens risk less to steal the same blinds.',
    kidSummary: 'When you raise first, don\'t go crazy. About two or three times the big blind is plenty. Add a little more for each person who just called.',
    keyPoints: ['2 to 2.5x online and in tournaments', 'Add 1 big blind per limper', 'Same size with every hand so you don\'t give it away'],
    videos: [{ id: 'WqRUyYQcc5U', note: 'How much should you raise?' }],
    keywords: ['raise size', 'open size', 'two and a half', '2.5x', 'three x', '3x', 'min raise', 'min-raise', 'raise to', 'sizing preflop'],
  },
  {
    id: 'limping', title: 'Limping', level: 2,
    summary: 'Limping first in usually loses: you give up the chance to win the blinds right away and invite a raise. There are exceptions (small blind strategies, very deep stacks, specific players), and Daniel explores when it works and when it goes wrong.',
    kidSummary: 'Limping means just calling the big blind instead of raising. Most of the time it\'s weaker than raising, because raising can win the pot right away.',
    keyPoints: ['First in: raise or fold most of the time', 'Over-limpers can be raised to isolate them', 'Limping has niche uses, not a default'],
    videos: [
      { id: 'gpeOKak-eYE', note: 'Limpin\' is pimpin\'' },
      { id: 'yfXA7IoybXI', note: 'When limping goes wrong' },
      { id: 'UxV1j6cS7NY', note: 'How to limp?' },
    ],
    keywords: ['limp', 'limping', 'limped', 'limper', 'limpers', 'open limp', 'over limp', 'overlimp'],
  },
  {
    id: 'blind-defense', title: 'Defending the big blind', level: 2,
    summary: 'The big blind already has chips in and closes the action, so it gets a great price to call. Against a small late-position open you should defend a wide range, including many suited and connected hands.',
    kidSummary: 'In the big blind you already paid, so calling a small raise is cheap. Don\'t give up too easily, especially when the raiser is on the button.',
    keyPoints: ['You are getting a discount', 'Defend wider against late opens', 'Fold more against early-position raises'],
    videos: [
      { id: 'RYAY0PwO3lo', note: 'Defending your blinds' },
      { id: 'ueqMt7Z4DJQ', note: 'Battling from the big blind' },
    ],
    keywords: ['big blind', 'defend', 'defending', 'blind defense', 'from the blinds', 'small blind', 'closing the action'],
  },
  {
    id: 'three-bet', title: '3-betting and the squeeze', level: 3,
    summary: 'A 3-bet is the first re-raise. Use it with strong hands for value and with some hands that block big pairs (like A5 suited) as bluffs. A squeeze is a 3-bet after a raise and a call, when the caller is rarely strong.',
    kidSummary: 'Re-raising (a 3-bet) with your best hands builds a bigger pot. Sometimes you can re-raise with a sneaky hand to make people fold.',
    keyPoints: ['Value: big pairs, AK, AQ', 'Bluffs: suited aces and suited connectors', 'Bigger out of position, about 3x in position'],
    videos: [{ id: 'l-iUwYGTMjE', note: 'The squeeze play' }],
    keywords: ['three bet', '3-bet', '3 bet', 'three-bet', 'squeeze', 're-raise', 'reraise', 'four bet', '4-bet', 'light three'],
  },
  {
    id: 'pot-odds', title: 'Pot odds', level: 2,
    summary: 'Compare the price to the chance you win. If you must call 50 into a pot of 100, you put in 50 to win 150, so you need to win at least one time in three (33%). If your equity is higher than that, calling makes money over time.',
    kidSummary: 'If the pot is big and calling is cheap, you don\'t need to win very often for calling to be smart. Price small, pot big: call more. Price big, pot small: fold more.',
    keyPoints: ['Needed equity = call / (pot + call)', 'Draws: about 4% per out on the flop with two cards to come, 2% per out with one', 'Implied odds count money you can win later'],
    videos: [{ id: 'Zi-Fy9A6D9Y', note: 'Pot odds, ranges, and bluffing versus short stacks' }],
    keywords: ['pot odds', 'the price', 'getting two to one', 'to one', 'equity', 'odds', 'priced in', 'need to win'],
  },
  {
    id: 'ranges', title: 'Thinking in ranges', level: 2,
    summary: 'Don\'t put an opponent on one exact hand. Think about every hand they could have given how they played, then ask how your hand does against that whole group. Each action they take removes some hands.',
    kidSummary: 'You can\'t see their cards, so think about all the hands they could have. Big raises usually mean good hands. Checking usually means weaker ones.',
    keyPoints: ['Start from their preflop range', 'Bets and raises make the range stronger', 'Checks usually cap it'],
    videos: [
      { id: 'o3P7GRJgFhU', note: 'How to construct ranges' },
      { id: 'f7rLc7mx000', note: 'Poker ranges explained' },
    ],
    keywords: ['range', 'ranges', 'their range', 'my range', 'his range', 'hand reading', 'what hands', 'combos', 'combinations'],
  },
  {
    id: 'range-advantage', title: 'Range advantage', level: 3,
    summary: 'On some boards the preflop raiser has many more strong hands than the caller (think A-K-x after a raise). With that edge you can bet small and often. On low connected boards the caller has more straights and sets, so slow down.',
    kidSummary: 'If the cards on the board are better for the kind of hands you started with, you can bet a lot. If they help the other player more, be careful.',
    keyPoints: ['High dry boards favor the raiser', 'Low connected boards favor the caller', 'Range edge means small, frequent bets'],
    videos: [{ id: 'riyI6kKBl4A', note: 'Range advantage bullying' }],
    keywords: ['range advantage', 'nut advantage', 'bully', 'bullying', 'board favors', 'my board', 'his board', 'connects with'],
  },
  {
    id: 'continuation-bet', title: 'Continuation bets', level: 2,
    summary: 'The preflop raiser often bets the flop again (a continuation bet). It works best heads-up on dry boards where your range is stronger. Against several players or on wet boards, check more.',
    kidSummary: 'If you raised before the flop, betting again after the flop often wins the pot, especially against just one player.',
    keyPoints: ['Heads-up and dry board: bet small often', 'Multiway: bet much less often', 'Have a plan for the turn'],
    videos: [{ id: 'riyI6kKBl4A', note: 'Range advantage bullying' }],
    keywords: ['c-bet', 'continuation bet', 'continuation', 'cbet', 'c bet', 'continue betting', 'bet the flop'],
  },
  {
    id: 'bet-sizing', title: 'Bet sizing', level: 3,
    summary: 'Your bet size should match your goal. Small bets on dry boards when you have the range edge; bigger bets on wet boards to charge draws and when your range is polarized (very strong or bluffs).',
    kidSummary: 'How much you bet matters. Bet bigger when the other player could be chasing a flush or straight, so it costs them to keep going.',
    keyPoints: ['Small with a range edge on dry boards', 'Big on wet boards and polarized rivers', 'Never bet an amount that only better hands call'],
    videos: [{ id: 'jKDbyWw1YKo', note: 'The importance of bet sizing' }],
    keywords: ['bet sizing', 'sizing', 'small bet', 'big bet', 'third pot', 'half pot', 'two thirds', 'pot sized', 'block bet'],
  },
  {
    id: 'value-betting', title: 'Value betting', level: 2,
    summary: 'A value bet wants a worse hand to call. If you are ahead of the hands that would call, bet; checking strong hands on the river leaves money on the table. Ask "what worse hands call me?" before you check.',
    kidSummary: 'When you have the best hand, bet so the other player can pay you. If you check, they might check too and you win less.',
    keyPoints: ['Bet when worse hands will call', 'Thin value: top pair can bet the river against loose players', 'Check-call when only better hands call and worse hands bluff'],
    videos: [
      { id: 'G-HiElgeQfk', note: 'Should you check or bet for value?' },
      { id: 'cfJgpkzP_J0', note: 'Value bet or check-call?' },
      { id: 'QcXsYWBaEx0', note: 'High Stakes Poker Takes 01, value betting' },
    ],
    keywords: ['value bet', 'value', 'thin value', 'get paid', 'for value', 'worse hands call', 'bet for value', 'value town'],
  },
  {
    id: 'semi-bluff', title: 'Semi-bluffs and free cards', level: 3,
    summary: 'Betting a draw wins two ways: they fold now, or you hit and win a big pot. Checking a draw takes a free card instead. Strong draws (flush plus straight draw, nut flush draws) are the best semi-bluffs.',
    kidSummary: 'If you are one card away from a flush, betting can make them fold, and if they call you might still hit your card.',
    keyPoints: ['Bet draws that have lots of outs', 'Fold equity plus draw equity', 'Taking a free card in position is fine too'],
    videos: [
      { id: 'g3ns5VQ_XTo', note: 'Aggressive bet or free card?' },
      { id: 'vhZw2CfPLiE', note: 'The semi-bluff' },
    ],
    keywords: ['semi bluff', 'semi-bluff', 'flush draw', 'straight draw', 'free card', 'outs', 'combo draw', 'gutshot', 'open ended'],
  },
  {
    id: 'bluffing', title: 'Bluffing and barreling', level: 3,
    summary: 'Good bluffs tell a believable story and target players who can fold. The best bluffs are hands with no showdown value that block the calls. Firing again on the turn and river (barreling) works on scare cards that help your range.',
    kidSummary: 'A bluff is betting with a bad hand to make someone fold a better one. Only bluff people who fold, and make it look like the hand you could have.',
    keyPoints: ['Bluff players who can fold, never stations', 'Pick hands with no showdown value', 'Scare cards that help your range are great barrel cards'],
    videos: [
      { id: 'DjPSzEfTLMU', note: 'Three barrel bluff' },
      { id: 'Yq3P9V-A3oM', note: 'Huge bluff with complete air' },
    ],
    keywords: ['bluff', 'bluffing', 'barrel', 'triple barrel', 'double barrel', 'air', 'give up', 'fold equity'],
  },
  {
    id: 'blockers', title: 'Blockers', level: 4,
    summary: 'Cards in your hand remove combinations from your opponent\'s range. Holding the ace of the flush suit makes the nut flush less likely for them, so it\'s a good card to bluff with. Reverse blockers are cards you want them to have (holding them blocks their folds).',
    kidSummary: 'If you have the Ace of hearts, nobody else can. That makes it less likely they have the best heart flush.',
    keyPoints: ['Block their strong calls when you bluff', 'Don\'t block their bluffs when you call', 'Unblock their folding hands'],
    videos: [
      { id: 'SEuVHoiMZAk', note: 'What would you do? And blockers' },
      { id: '83DO-5LwySE', note: 'Reverse blockers' },
    ],
    keywords: ['blocker', 'blockers', 'block', 'unblock', 'unblocking', 'holding the ace of', 'nut blocker'],
  },
  {
    id: 'overbets', title: 'Overbets', level: 4,
    summary: 'Betting more than the pot puts maximum pressure on a capped range. Use it when you can have the nuts and they mostly can\'t, both with the nuts and with some bluffs.',
    kidSummary: 'Sometimes betting more than the whole pot is right, when you could have the very best hand and they can\'t.',
    keyPoints: ['Use when you have the nut advantage', 'Their range must be capped', 'Balance with some bluffs'],
    videos: [
      { id: 'YtoXXUT8jvc', note: 'The overbet bluff (HSP Takes)' },
      { id: 'i30ju4ml9t0', note: 'The overbet bluff (Old School vs New School)' },
    ],
    keywords: ['overbet', 'over bet', 'overbetting', 'more than the pot', 'over the pot', 'two times pot'],
  },
  {
    id: 'balance-vs-exploit', title: 'Balance (GTO) versus exploiting', level: 4,
    summary: 'Balanced play mixes bluffs and value so you can\'t be exploited. Exploiting means deviating to punish someone\'s leak: bluff the player who folds too much, value bet the one who calls too much. Know the baseline, then adjust.',
    kidSummary: 'Against good players, mix it up so they can\'t read you. Against players with an obvious habit, do what beats that habit.',
    keyPoints: ['The solver baseline is the starting point', 'Spot the leak, then exploit it', 'Don\'t exploit without a read'],
    videos: [
      { id: 'uyATO2gRDfI', note: 'How important is balance?' },
      { id: 'ieWstccbjyU', note: 'When not to play GTO' },
      { id: 'iPByaVUKI90', note: 'How to use modern poker theory' },
    ],
    keywords: ['balance', 'balanced', 'gto', 'solver', 'exploit', 'exploitative', 'exploiting', 'game theory', 'frequencies', 'mixed strategy'],
  },
  {
    id: 'check-raise', title: 'Check-raising', level: 3,
    summary: 'Checking and then raising after they bet lets you build a big pot with strong hands and pressure their continuation bets with draws. It\'s most useful from the big blind on boards that hit your range.',
    kidSummary: 'A sneaky move: check, let them bet, then raise. Use it with strong hands and good draws.',
    keyPoints: ['Strong hands and strong draws', 'Best on boards that favor the caller', 'Don\'t check-raise and give up'],
    videos: [{ id: '08HExqrIYhM', note: 'Is check-raising making a comeback?' }],
    keywords: ['check raise', 'check-raise', 'check raising', 'check raised', 'checkraise'],
  },
  {
    id: 'big-hands', title: 'Playing big hands', level: 2,
    summary: 'With sets and other monsters, build the pot: bet and raise, especially on wet boards where draws pay you and can also beat you. Slow-playing is for dry boards where there\'s little to fear.',
    kidSummary: 'When you have a super strong hand, bet it! People with draws and pairs will pay you.',
    keyPoints: ['Fast-play on wet boards', 'Slow-play only on dry boards', 'Plan to get stacks in by the river'],
    videos: [
      { id: 'RkLFZAGO7HA', note: 'How to play top set' },
      { id: 'B8vprusjlGs', note: 'The Johnny Chan play' },
    ],
    keywords: ['top set', 'slow play', 'slowplay', 'trap', 'monster', 'the nuts', 'set over set', 'pocket aces', 'aces'],
  },
  {
    id: 'suited-connectors', title: 'Suited connectors', level: 2,
    summary: 'Hands like 87 suited rarely make a pair worth much, but they make straights and flushes that win big pots. They play best in position with deep stacks and are good 3-bet bluffs.',
    kidSummary: 'Cards next to each other with the same suit, like 8 and 7 of hearts, can make straights and flushes. They\'re fun but play them when it\'s cheap.',
    keyPoints: ['Best in position and deep', 'Win big pots, lose small ones', 'Good semi-bluff candidates'],
    videos: [{ id: 'Qs77uLRgisA', note: 'Getting tricky with suited connectors' }],
    keywords: ['suited connector', 'suited connectors', 'connectors', 'suited gapper', 'implied odds', 'eight seven suited', 'seven six suited'],
  },
  {
    id: 'tricky-pairs', title: 'Tricky pairs like jacks', level: 2,
    summary: 'Pocket jacks and tens are strong preflop but face overcards on most flops. Raise them, but don\'t marry them when a big bet comes on an ace or king board.',
    kidSummary: 'Jacks are good, but an Ace or King on the board can beat them. Be careful when someone bets big.',
    keyPoints: ['Raise preflop', 'Overcards on the flop are trouble', 'Fold to heavy action on bad boards'],
    videos: [
      { id: 'W1grXsuZEE8', note: 'Do you hate pocket jacks?' },
      { id: 'WlCt0yIDDYU', note: 'Huge pot with pocket jacks' },
    ],
    keywords: ['pocket jacks', 'jacks', 'pocket tens', 'queens', 'overcard', 'overcards', 'middle pair'],
  },
  {
    id: 'short-stack', title: 'Short stacks: push or fold', level: 3,
    summary: 'Under about 12 big blinds, a normal raise commits most of your stack, so go all-in or fold. Shove wider from late position and when fewer players are left to act. Call shoves based on the shover\'s range and the price.',
    kidSummary: 'With only a few chips, don\'t just call. Go all-in with good hands or fold. Late seats can go all-in with more hands.',
    keyPoints: ['Under 12bb: all-in or fold', 'Shove wider from the button and small blind', 'Calling a shove needs a stronger hand than shoving'],
    videos: [{ id: 'Zi-Fy9A6D9Y', note: 'Pot odds and bluffing versus short stacks' }],
    keywords: ['short stack', 'shove', 'jam', 'all in', 'push', 'push fold', 'ten big blinds', 'fifteen big blinds', 're-shove', 'reshove'],
  },
  {
    id: 'tournament-stages', title: 'Tournament stages', level: 3,
    summary: 'Early: deep stacks, play solid, avoid big early risks. Middle: antes make stealing valuable, so open and 3-bet more. Late and in the money: stack sizes and pay jumps drive every decision.',
    kidSummary: 'At the start of a tournament, play carefully. As the blinds go up, you have to fight for chips more.',
    keyPoints: ['Early: patience', 'Middle: antes make steals worth more', 'Late: stack sizes and pay jumps matter'],
    videos: [
      { id: '-hquZ2ZKcXM', note: 'Early stage strategy' },
      { id: 'wXAIPJIQd9w', note: 'Middle stages strategy' },
      { id: 'qmphcYyq-Wc', note: 'Late stage strategy in the money' },
      { id: 'mle3kxqKYNE', note: 'Tournaments, early stages' },
    ],
    keywords: ['early stage', 'middle stage', 'late stage', 'antes', 'blinds go up', 'deep stack', 'level', 'big blind ante', 'final table'],
  },
  {
    id: 'bubble', title: 'Bubble play and pay jumps', level: 3,
    summary: 'Near the money, busting costs more than doubling up gains (that\'s ICM). Medium stacks should tighten up calling ranges; big stacks can attack them because they can\'t call light.',
    kidSummary: 'Right before the prizes start, losing hurts more than winning helps. Be careful calling all-ins, and if you have lots of chips, push people around.',
    keyPoints: ['Calling ranges tighten on the bubble', 'Big stacks attack medium stacks', 'Short stacks still shove'],
    videos: [
      { id: 'U5bXE0McJh0', note: 'Bubble play' },
      { id: 'h5azci4-TL8', note: 'Poker concepts in action: bubble play and all-ins' },
    ],
    keywords: ['bubble', 'icm', 'pay jump', 'in the money', 'min cash', 'payout', 'ladder'],
  },
  {
    id: 'big-stack', title: 'Playing a big stack', level: 3,
    summary: 'A big stack can pressure everyone who can\'t afford to lose. Open more, attack the medium stacks, and avoid flips with the one stack that can hurt you.',
    kidSummary: 'If you have the most chips, others are scared of you. Use that, but don\'t take silly risks.',
    keyPoints: ['Pressure medium stacks', 'Avoid other big stacks', 'Don\'t spew chips back'],
    videos: [{ id: 'QDCnPzOPW1w', note: 'How to play a big stack' }],
    keywords: ['big stack', 'chip lead', 'chip leader', 'cover', 'covering', 'pressure'],
  },
  {
    id: 'mindset', title: 'Bad beats, tilt and bankroll', level: 1,
    summary: 'You can play a hand perfectly and lose. Judge decisions, not results. Take a break when you\'re upset, play stakes you can afford, and quit when you\'re not playing your best.',
    kidSummary: 'Sometimes you do everything right and still lose. That\'s poker. If you feel mad, take a break. Good decisions win over time.',
    keyPoints: ['Decisions over results', 'Take breaks on tilt', 'Bankroll for the swings'],
    videos: [
      { id: 'QXqFxHiajuI', note: 'How to deal with bad beats' },
      { id: 'Ti82C_D0rZU', note: 'When to quit a poker game' },
      { id: 's74Ad000wn0', note: 'What is a good bankroll?' },
    ],
    keywords: ['bad beat', 'tilt', 'bankroll', 'variance', 'downswing', 'mindset', 'mental', 'emotion', 'results oriented', 'frustrated'],
  },
  {
    id: 'hand-reading-folds', title: 'Big folds and hero calls', level: 4,
    summary: 'Sometimes the story only makes sense if you\'re beat, and folding a strong hand is right. Other times their line is full of bluffs and a light call is right. Count their value hands and bluffs before deciding.',
    kidSummary: 'Even a good hand can be beat. If the other player\'s betting says "I have something huge," folding can be the smart play.',
    keyPoints: ['List their value hands and bluffs', 'Story that only fits strength: fold', 'Missed draws in their range: call'],
    videos: [
      { id: 'hc1ETj1rPTk', note: 'Best fold ever?' },
      { id: 'XKOCwd4QQwM', note: 'Insane fold at the Super High Roller Bowl' },
      { id: 'DloHBNtlHDI', note: 'What hand do you beat?' },
      { id: 'Cq10Ob8mz6M', note: 'Great call or great bluff?' },
    ],
    keywords: ['hero call', 'what do you beat', 'laydown', 'lay down', 'big fold', 'what hands', 'fold here', 'good fold'],
  },
  {
    id: 'heads-up', title: 'Heads-up play', level: 4,
    summary: 'One on one, ranges are very wide and aggression wins. Raise most buttons, defend the big blind a lot, and value bet thinner.',
    kidSummary: 'With just two players, you play lots of hands. Don\'t wait for aces.',
    keyPoints: ['Raise most buttons', 'Defend wide', 'Top pair is a big hand'],
    videos: [{ id: 'ldxWGbOuztE', note: 'Heads up for a fortune' }],
    keywords: ['heads up', 'heads-up', 'one on one'],
  },
  {
    id: 'common-mistakes', title: 'Common leaks', level: 1,
    summary: 'The usual leaks: playing too many hands, calling too much, bluffing people who never fold, and playing tired or upset. Fix those first.',
    kidSummary: 'Most people lose because they play too many hands and call too much. Be picky and be brave with your good hands.',
    keyPoints: ['Too many hands', 'Too many calls', 'Bluffing the wrong people'],
    videos: [
      { id: 'QTMhuD0XEcY', note: 'Top 5 reasons you\'re losing at poker' },
      { id: 'iItSlwxcHr8', note: 'Big mistake? How to Win at Poker in 2024, part 5' },
    ],
    keywords: ['mistake', 'mistakes', 'leak', 'leaks', 'losing players', 'amateur', 'recreational', 'biggest error'],
  },
  {
    id: 'calling-down', title: 'Defending against aggression', level: 3,
    summary: 'If you fold too often to bets, aggressive players print money. Defend enough of your range (minimum defense frequency) and choose calls with hands that beat bluffs.',
    kidSummary: 'If you always fold when someone bets, they\'ll bet every time. Sometimes you have to call.',
    keyPoints: ['Minimum defense = pot / (pot + bet)', 'Call with bluff-catchers', 'Fold more versus players who never bluff'],
    videos: [{ id: '50HAidyrTQ0', note: 'Defense wins championships' }],
    keywords: ['call down', 'calling down', 'bluff catcher', 'bluff catch', 'bluffcatch', 'pay off', 'crying call'],
  },
  {
    id: 'multiway', title: 'Multiway pots', level: 2,
    summary: 'With more players in the pot, someone is more likely to have a strong hand. Bluff less, value bet more carefully, and lean on hands that make the nuts.',
    kidSummary: 'With lots of players in the hand, someone probably has something. Bluff less.',
    keyPoints: ['Bluff less', 'Top pair is weaker multiway', 'Nut draws gain value'],
    videos: [{ id: 'ZuP8c2eVWs8', note: 'Fighting for pots and taking a stand' }],
    keywords: ['multiway', 'multi-way', 'three way', 'four way', 'multiple players', 'several callers'],
  },
  {
    id: 'player-types', title: 'Reading player types', level: 1,
    summary: 'Tight players fold a lot and bet only good hands. Loose players play lots of hands. Calling stations never fold, so never bluff them. Maniacs bet everything, so call them down lighter. Name the type, then adjust.',
    kidSummary: 'Some players are scared (they fold a lot), some never fold, some bet like crazy. Figure out which one you\'re playing.',
    keyPoints: ['Tight-passive: respect raises', 'Station: value bet, never bluff', 'Maniac: call down, let them bluff'],
    videos: [{ id: 'gXRQqpSID-Y', note: 'Bluffing to victory, Old School vs New School' }],
    keywords: ['tight', 'loose', 'aggressive', 'calling station', 'maniac', 'nit', 'fish', 'recreational', 'reg', 'passive'],
  },
  // ---------------------------------------------------------------- limit hold'em
  {
    id: 'limit-basics', title: "How limit hold'em works", level: 1, game: 'limit-holdem',
    summary: "Same cards and same hand rankings as no-limit, but every bet is a fixed size. Before the flop and on the flop you bet or raise one small bet (the big blind); on the turn and river it doubles to one big bet. Each street allows a bet and three raises, then it is capped. Nobody can move all in to push you off a hand, so the game is about winning many small edges, not one big bluff.",
    kidSummary: 'Limit is hold\'em where every bet is the same size. Early bets are small and the last two rounds are double. Nobody can go all-in to scare you, so you win by betting your good hands over and over.',
    keyPoints: ['Small bet before the flop and on the flop, big bet on the turn and river', 'A bet and three raises per street, then capped', 'You cannot be bluffed off a hand by a giant bet', 'Value bet more, bluff less'],
    videos: [{ id: '-cu4kQhARJI', note: "How to play limit hold'em" }],
    keywords: ['limit hold', 'limit holdem', 'small bet', 'big bet', 'capped', 'cap'],
  },
  {
    id: 'limit-three-bet', title: 'Three-bet or fold', level: 2, game: 'limit-holdem',
    summary: "Facing a raise in limit, if the hand is worth playing it is usually worth a re-raise. Re-raising takes control, thins the field so hands like AJ play heads up in position, and costs only one more small bet. The main exception is the big blind against a button raise, where calling is fine. Small pairs follow the same rule: re-raise or fold, because calling invites a three- or four-way pot, the worst spot for a small pair.",
    kidSummary: 'In limit, if someone raises and you want to play, raise again. Just calling lets more players in, and that is bad for most hands.',
    keyPoints: ['Playing a hand against a raise? Re-raise it', 'Exception: big blind against a button raise', 'Small pairs: re-raise or fold, never just call', 'Small pairs like heads up or five-plus players, not three or four'],
    videos: [{ id: '-cu4kQhARJI', note: 'Three-betting in limit hold\'em' }],
    keywords: ['three bet', '3-bet', 're-raise', 'small pairs', 'take control'],
  },
  {
    id: 'limit-aggression', title: 'Pound it: pairs and draws', level: 2, game: 'limit-holdem',
    summary: "In limit, any pair is a hand to play fast. With top pair on a wet board you can raise, re-raise and even cap, because the worst case costs one more bet and the opponent's range is full of draws and weaker pairs. Draws, even gutshots, are good check-raises too: you were calling anyway, and the raise can win the pot outright. On the turn and river, do not wait for the nuts to raise; bottom two pair and even one pair can raise for value against players who bet a lot.",
    kidSummary: 'In limit, if you make a pair, bet and raise with it. Draws can raise too. It only costs one more bet, so be the one pushing.',
    keyPoints: ['A pair is a hand worth raising with', 'Check-raise draws, even gutshots, sometimes', 'Raise the turn without the nuts', 'Being the aggressor wins the small pots that add up'],
    videos: [{ id: '-cu4kQhARJI', note: 'Playing pairs and draws in limit' }],
    keywords: ['aggressive', 'pound it', 'check raise', 'raise the turn', 'draws'],
  },
  {
    id: 'limit-river-calls', title: "Don't get bluffed on the river", level: 2, game: 'limit-holdem',
    summary: "By the river in limit the pot is often eight to ten big bets or more, so a call can be getting 8 or 10 to 1. You only need the bettor to bluff about one time in ten for the call to pay. With any real hand, top pair, middle pair, sometimes ace high, call unless you have a strong reason not to. A wrong fold gives up the whole pot; a wrong call costs one bet.",
    kidSummary: 'At the end of a limit hand the pot is big and the last bet is small. If you have any pair, call. Folding the winner costs a lot more than calling and losing.',
    keyPoints: ['Count the pot: river calls often get 8 to 1 or better', 'Call with any hand that beats a bluff', 'A bad fold costs the pot, a bad call costs one bet', 'Value bet thin: ace high can bet three streets'],
    videos: [{ id: '-cu4kQhARJI', note: 'River decisions in limit' }],
    keywords: ['river', 'call', 'ten to one', 'bluffed', 'pay off', 'thin value'],
  },
  {
    id: 'plo-basics', title: 'How pot-limit Omaha works', level: 1, game: 'plo',
    summary: "Omaha deals four hole cards instead of two, and your hand must use exactly two of them with exactly three from the board. Four hearts on the board and one heart in your hand is not a flush. The betting is pot-limit: the biggest bet or raise is the size of the pot, so nobody can shove 100 big blinds in before the flop. With four cards everyone has more draws and stronger hands, so the winning hand is usually bigger than in hold'em.",
    kidSummary: 'Omaha gives you four cards, but you must use exactly two of them plus three from the middle. The biggest bet you can make is the size of the pot.',
    keyPoints: ['Four hole cards: use exactly two, plus three from the board', 'One suited card plus four on the board is not a flush', 'Biggest bet = the size of the pot', 'Hands run much closer than in hold\'em, so winning hands are bigger'],
    videos: [{ id: 'J1LodFZtAKM', note: 'How to play pot-limit Omaha' }],
    keywords: ['pot limit', 'omaha', 'four cards', 'two cards from your hand', 'bet the pot', 'plo'],
  },
  {
    id: 'plo-starting-hands', title: 'Omaha starting hands', level: 1, game: 'plo',
    summary: "The best Omaha hands are high pairs with something extra, like AAKK or AAJT double suited, and connected runs like KQJT or 9-10-J-Q, ideally double suited. Aces with two random cards (AAJ4 with no suits) are not that strong against more than one player. High cards beat low cards because they make the higher straights and flushes. Cards that work with nothing, like a lone pair of fives with junk or AK96 with no suits, are hands to avoid early on.",
    kidSummary: 'Good Omaha hands have cards that work together: big pairs, cards in a row, and two of the same suit. Four random cards that do not connect are trouble.',
    keyPoints: ['Best: big pairs with connected, suited side cards', 'Runs of four connected cards are strong', 'Double suited beats single suited beats no suits', 'High cards beat low cards; avoid hands that do not work together'],
    videos: [{ id: 'J1LodFZtAKM', note: 'Which Omaha hands to play' }],
    keywords: ['double suited', 'aces', 'run', 'rundown', 'connected', 'suited', 'high cards'],
  },
  {
    id: 'plo-position', title: 'Position is power in Omaha', level: 2, game: 'plo',
    summary: "Position matters even more in Omaha than in hold'em, because almost any board can hit someone's range and the last player to act gets to see what everyone does first. Play more hands on the button and fewer from early seats and the small blind, where limping is common when stacks are deep. If a hand was good enough to raise in position, it is usually good enough to call a re-raise: hands run close in Omaha and you are getting a good price.",
    kidSummary: 'Acting last is even more important in Omaha. Play more hands on the button and fewer in the early seats.',
    keyPoints: ['Play many more hands on the button than up front', 'The small blind deep: limp or fold more, raise less', 'Raised in position and got re-raised? Usually call', 'In position you can bluff when the opponent checks the turn'],
    videos: [{ id: 'J1LodFZtAKM', note: 'Why position matters more in PLO' }],
    keywords: ['position', 'button', 'small blind', 'out of position', 'in position'],
  },
  {
    id: 'plo-nut-hands', title: 'Big pots need big hands', level: 2, game: 'plo',
    summary: "In Omaha everyone has four cards, so two pair and small flushes lose much more often than in hold'em. Top two pair against a pair plus a flush draw and a wrap (a straight draw with many outs) can be a 2 to 1 underdog on the flop. Draw to the best possible hand, not the second best, and do not stack off with top two pair on a wet board. When you do have a made hand on a scary board, betting is often better than checking and giving free cards.",
    kidSummary: 'In Omaha you need a really good hand to win a big pot. Two pair is not as good as in hold\'em, and a small flush can lose to a bigger one.',
    keyPoints: ['Two pair is nowhere near as strong as in hold\'em', 'Draw to the nuts: the ace-high flush, the top straight', 'Wraps can have 13 to 20 outs and be the favorite', 'Getting it all in 100 big blinds deep? Bring the big guns'],
    videos: [{ id: 'J1LodFZtAKM', note: 'Two pair and big pots in PLO' }],
    keywords: ['nuts', 'nut flush', 'wrap', 'two pair', 'top two', 'big guns', 'drawing dead'],
  },
  {
    id: 'plo-blockers', title: 'Blockers and bluffs in Omaha', level: 3, game: 'plo',
    summary: "Blockers matter much more in Omaha because people play suited and connected cards so often. If you hold the ace of hearts with no other heart and three hearts reach the board, nobody else can have the nut flush, so a big bet often folds out smaller flushes, sets and two pair. Holding two of the cards that make the top straight works the same way. Before bluffing, check that the opponent is the kind of player who can fold.",
    kidSummary: 'If you hold the card someone needs for the best hand, they cannot have it. Good players use that to bluff.',
    keyPoints: ['Ace of the flush suit alone: nobody has the nut flush', 'Holding the straight cards makes the nut straight less likely', 'You can call a flop with just the ace of the suit and bluff later', 'Only bluff players who can fold'],
    videos: [{ id: 'J1LodFZtAKM', note: 'Blockers in Omaha' }],
    keywords: ['blocker', 'blockers', 'ace of', 'bluff', 'nobody has the nuts'],
  },
];

export const CONCEPT_BY_ID = Object.fromEntries(CONCEPTS.map((c) => [c.id, c])) as Record<ConceptId, Concept>;

export interface TimestampHit {
  videoId: string;
  start: number;
}

const TIMESTAMPS = timestampsJson as Record<string, TimestampHit[]>;

/** Video links for a concept, with the best timestamp found in each transcript. */
export function conceptVideos(id: ConceptId): { id: string; note: string; start?: number }[] {
  const c = CONCEPT_BY_ID[id];
  const hits = TIMESTAMPS[id] ?? [];
  const out = c.videos.map((v) => ({ ...v, start: hits.find((h) => h.videoId === v.id)?.start }));
  // Extra moments the indexer found in other videos.
  for (const h of hits) {
    if (!out.some((o) => o.id === h.videoId) && out.length < 5) out.push({ id: h.videoId, note: 'Also covered here', start: h.start });
  }
  return out;
}
