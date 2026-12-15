import { fireEvent, render, screen } from '@testing-library/react-native';

import type { QuizAnswer } from '@/services/quiz';

import { LadderQuestion, OddTierQuestion } from '../TierQuestions';

const answered = (answer: QuizAnswer['answer'], reveal: QuizAnswer['reveal'], points: number, correct: boolean): QuizAnswer => ({
  q: 0,
  hints: 0,
  answer,
  reveal,
  correct,
  points,
  answeredAt: '2026-12-14T00:00:00Z',
});

const four = [
  { id: 1, name: 'Alpha' },
  { id: 2, name: 'Beta' },
  { id: 3, name: 'Gamma' },
  { id: 4, name: 'Delta' },
];

describe('tier quiz cards', () => {
  it('Odd Tier Out: pick one, lock in; then every game shows its tier', async () => {
    const onAnswer = jest.fn();
    const question = { games: four, choices: [1, 2, 3, 4] };
    const { rerender } = await render(<OddTierQuestion question={question} answer={undefined} busy={false} onAnswer={onAnswer} games={undefined} loading={false} />);
    await fireEvent.press(screen.getByRole('radio', { name: 'Gamma' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Lock in' }));
    expect(onAnswer).toHaveBeenCalledWith(3);

    await rerender(
      <OddTierQuestion
        question={question}
        answer={answered(3, { answers: [4], tier: 5, odd_tier: 3 }, 0, false)}
        busy={false}
        onAnswer={onAnswer}
        games={undefined}
        loading={false}
      />,
    );
    expect(screen.getByText('The other three are A; Delta is C.')).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Delta, tier C, the odd one out' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Gamma, tier A' })).toBeTruthy();
  });

  it('Tier Ladder: the next tier stays hidden until you call it', async () => {
    const onAnswer = jest.fn();
    const question = { from: four[0]!, game: four[1]!, choices: ['higher', 'same', 'lower'] as const };
    const props = { question: { ...question, choices: [...question.choices] }, busy: false, onAnswer, games: undefined, loading: false, fromTier: 6 };
    const { rerender } = await render(<LadderQuestion {...props} answer={undefined} />);
    expect(screen.getByLabelText('From: Alpha, tier A+')).toBeTruthy();
    expect(screen.getByLabelText('Next: Beta, tier hidden')).toBeTruthy();
    await fireEvent.press(screen.getByRole('radio', { name: '▼ Lower' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Lock in' }));
    expect(onAnswer).toHaveBeenCalledWith('lower');

    await rerender(<LadderQuestion {...props} answer={answered('lower', { answers: ['lower'], tier: 4, crowd: 74 }, 100, true)} />);
    expect(screen.getByLabelText('Next: Beta, tier B')).toBeTruthy();
    expect(screen.getByText('Beta is B (avg 74).')).toBeTruthy();
    expect(screen.getByText(/Right! · \+100/)).toBeTruthy();
  });

  it('Tier Ladder: no lock in until the starting tier is known', async () => {
    await render(
      <LadderQuestion
        question={{ from: four[0]!, game: four[1]!, choices: ['higher', 'same', 'lower'] }}
        answer={undefined}
        busy={false}
        onAnswer={jest.fn()}
        games={undefined}
        loading={false}
        fromTier={null}
      />,
    );
    await fireEvent.press(screen.getByRole('radio', { name: '= Same' }));
    expect(screen.getByRole('button', { name: 'Lock in' }).props.accessibilityState).toMatchObject({ disabled: true });
  });
});
