import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import type { AwardsAnswer, AwardsRound } from '@/services/awards';

import { AwardsNight } from '../AwardsNight';

const mockMutate = jest.fn();
const mockRefetch = jest.fn();
const mockState: { round: AwardsRound | null; answers: AwardsAnswer[] } = { round: null, answers: [] };

jest.mock('@/hooks/useAwards', () => ({
  useAwardsMatch: () => ({ isPending: false, error: null }),
  useCeremonies: () => ({ data: [], isPending: false, error: null }),
  useAwardsRound: () => ({ data: mockState.round, isPending: false, isFetching: false, error: null, refetch: mockRefetch }),
  useAwardsAnswers: () => ({ data: mockState.answers, isPending: false, error: null }),
  useAnswerAwards: () => ({ mutate: mockMutate, isPending: false }),
}));
jest.mock('@/hooks/useGames', () => ({ useGameLookup: () => ({ data: undefined, isFetching: false }) }));
jest.mock('@/components/profile/CoverTile', () => ({ CoverTile: (): ReactNode => null }));
jest.mock('@/components/search/IgdbAttribution', () => ({ IgdbAttribution: (): ReactNode => null }));
jest.mock('@/utils/haptics', () => ({ tapHaptic: jest.fn(), successHaptic: jest.fn() }));
jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn(), navigate: jest.fn() } }));

const choices = [
  { id: 1, name: 'God of War' },
  { id: 2, name: 'Celeste' },
  { id: 3, name: 'Red Dead Redemption 2' },
  { id: 4, name: 'Monster Hunter: World' },
];
const round: AwardsRound = {
  id: 'r1',
  show: 'tga',
  year: 2018,
  score: 0,
  finishedAt: null,
  questions: [
    { type: 'snub', show: 'tga', year: 2018, category: 'Best Narrative', choices },
    { type: 'winner', show: 'tga', year: 2018, category: 'Game of the Year', choices },
  ],
};
const answered = (q: number, answer: number, correct: boolean, reveal: AwardsAnswer['reveal']): AwardsAnswer => ({
  q,
  answer,
  reveal,
  correct,
  points: correct ? 100 : 0,
});
const nominees = [
  { name: 'Red Dead Redemption 2', won: true },
  { name: 'God of War', won: false },
  { name: 'Detroit: Become Human', won: false },
];

beforeEach(() => {
  mockMutate.mockReset();
  mockState.round = round;
  mockState.answers = [];
});

describe('AwardsNight', () => {
  it('asks the first open question; Lock in waits for a pick and sends it', async () => {
    await render(<AwardsNight ceremony={{ show: 'tga', year: 2018 }} />);
    expect(screen.getByText('Which of these was NOT nominated for Best Narrative?')).toBeTruthy();
    expect(screen.getByText(/The Game Awards 2018 · Best Narrative/)).toBeTruthy();
    const lock = () => screen.getByRole('button', { name: 'Lock in' });
    expect(lock().props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(screen.getByRole('radio', { name: 'Celeste' }));
    await fireEvent.press(lock());
    expect(mockMutate).toHaveBeenCalledWith({ q: 0, answer: 2 }, expect.anything());
  });

  it('coming back to a round opens its first unanswered question', async () => {
    mockState.answers = [answered(0, 3, false, { answer: 2, nominees })];
    await render(<AwardsNight ceremony={{ show: 'tga', year: 2018 }} />);
    expect(screen.getByText('And the Game of the Year goes to…')).toBeTruthy();
    expect(screen.getByText(/2 of 2/)).toBeTruthy();
  });

  it('shows the reveal for the question just answered, then moves on', async () => {
    mockMutate.mockImplementation((_vars, opts: { onSuccess: (row: AwardsAnswer) => void }) => {
      const row = answered(0, 3, false, { answer: 2, nominees });
      mockState.answers = [row];
      opts.onSuccess(row);
    });
    const view = await render(<AwardsNight ceremony={{ show: 'tga', year: 2018 }} />);
    await fireEvent.press(screen.getByRole('radio', { name: 'Red Dead Redemption 2' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Lock in' }));
    await view.rerender(<AwardsNight ceremony={{ show: 'tga', year: 2018 }} />);
    expect(screen.getByText(/Not quite · \+0/)).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Celeste, the answer' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Red Dead Redemption 2, your pick' })).toBeTruthy();
    expect(screen.getByText('The nominees')).toBeTruthy();
    expect(screen.getByText('Detroit: Become Human')).toBeTruthy(); // not among the choices, still listed
    await fireEvent.press(screen.getByRole('button', { name: 'Next ›' }));
    expect(screen.getByText('And the Game of the Year goes to…')).toBeTruthy();
  });

  it('year questions: four years, and every year it won once answered', async () => {
    mockState.round = {
      ...round,
      show: null,
      year: null,
      questions: [{ type: 'year', show: 'spike', category: 'Best Shooter', game: { id: 9, name: 'Halo 3' }, choices: [2005, 2007, 2009, 2011] }],
    };
    const view = await render(<AwardsNight ceremony="mix" />);
    expect(screen.getByText('In which year did Halo 3 win Best Shooter at the Spike Video Game Awards?')).toBeTruthy();
    await fireEvent.press(screen.getByRole('radio', { name: '2007' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Lock in' }));
    expect(mockMutate).toHaveBeenCalledWith({ q: 0, answer: 2007 }, expect.anything());
    mockState.answers = [answered(0, 2007, true, { answer: 2007, years: [2007, 2008] })];
    await view.rerender(<AwardsNight ceremony="mix" />);
    // All answered: the results.
    expect(screen.getByText(/Hall of Famer/)).toBeTruthy();
    expect(screen.getByText('Halo 3 · Best Shooter')).toBeTruthy();
  });

  it('results: the score, a verdict and a line per question; Play again deals anew', async () => {
    mockState.answers = [answered(0, 2, true, { answer: 2, nominees }), answered(1, 4, false, { answer: 1, nominees })];
    await render(<AwardsNight ceremony={{ show: 'tga', year: 2018 }} />);
    expect(screen.getByText(/The Game Awards 2018 · Results/)).toBeTruthy();
    expect(screen.getByText(/Nominated/)).toBeTruthy(); // 100 of 200
    expect(screen.getByText('Best Narrative')).toBeTruthy();
    expect(screen.getByText('Game of the Year')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Play again' }));
    expect(mockRefetch).toHaveBeenCalled();
  });

  it('a ceremony that cannot be dealt says so and offers the list', async () => {
    mockState.round = null;
    await render(<AwardsNight ceremony={{ show: 'spike', year: 2003 }} />);
    expect(screen.getByText(/isn't ready yet/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Pick a ceremony' })).toBeTruthy();
  });
});
