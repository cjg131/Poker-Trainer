// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { ReviewPanel } from '../ReviewPanel';
import { HandReview } from '../../coach/analyze';

afterEach(cleanup);

it.each([['preflop', 'Before the flop'], ['third', 'Third street'], ['seventh', 'Seventh street'], ['predraw', 'Before the first draw'], ['draw2', 'After the second draw']])('names the %s round', (street, label) => {
  const review = {
    handNumber: 1, mode: 'cash', heroCards: ['As', 'Kd'], board: [], net: 0, netBb: 0, score: 90, villainStory: [], notes: [], concepts: [],
    decisions: [{ street, action: 'Called', verdict: 'good', headline: 'Good call', detail: 'x', kidDetail: 'y', board: [], concepts: [], position: 'BTN' }],
  } as unknown as HandReview;
  render(<ReviewPanel review={review} kid={false} onClose={() => {}} />);
  expect(screen.getByText(label)).toBeTruthy();
});
