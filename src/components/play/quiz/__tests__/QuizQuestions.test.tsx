import { fireEvent, render, screen } from '@testing-library/react-native';

import type { QuizAnswer } from '@/services/quiz';

import { OrderQuestion, PlatformQuestion, ZoomQuestion } from '../QuizQuestions';

const games = [
  { id: 1, name: 'Alpha' },
  { id: 2, name: 'Beta' },
  { id: 3, name: 'Gamma' },
];
const answered = (answer: QuizAnswer['answer'], reveal: QuizAnswer['reveal'], points: number, correct: boolean): QuizAnswer => ({
  q: 0,
  hints: 0,
  answer,
  reveal,
  correct,
  points,
  answeredAt: '2026-12-09T00:00:00Z',
});

describe('quiz questions', () => {
  it('Timeline: tap oldest first, un-tap from the end, lock in the order', async () => {
    const onAnswer = jest.fn();
    await render(<OrderQuestion question={{ games }} answer={undefined} busy={false} onAnswer={onAnswer} games={undefined} loading={false} />);
    const lock = () => screen.getByRole('button', { name: 'Lock in' });
    expect(lock().props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(screen.getByLabelText('Gamma'));
    await fireEvent.press(screen.getByLabelText('Alpha'));
    await fireEvent.press(screen.getByLabelText('Gamma, number 1')); // takes both back
    await fireEvent.press(screen.getByLabelText('Beta'));
    await fireEvent.press(screen.getByLabelText('Alpha'));
    await fireEvent.press(screen.getByLabelText('Gamma'));
    await fireEvent.press(lock());
    expect(onAnswer).toHaveBeenCalledWith([2, 1, 3]);
  });

  it('Timeline: once answered, shows the release order with years and your places', async () => {
    await render(
      <OrderQuestion
        question={{ games }}
        answer={answered([2, 1, 3], { order: [1, 2, 3], years: [1998, 2004, 2011] }, 67, false)}
        busy={false}
        onAnswer={jest.fn()}
        games={undefined}
        loading={false}
      />,
    );
    expect(screen.getByText('1998 · you #2')).toBeTruthy();
    expect(screen.getByText('2011 · ✓')).toBeTruthy();
    expect(screen.getByText(/Not quite · \+67/)).toBeTruthy();
  });

  it('Platform Detective: pick several, then see the ones you missed', async () => {
    const onAnswer = jest.fn();
    const question = { game: 7, name: 'Delta', year: 2013, choices: [48, 130, 6] };
    const { rerender } = await render(<PlatformQuestion question={question} answer={undefined} busy={false} onAnswer={onAnswer} games={undefined} loading={false} />);
    await fireEvent.press(screen.getByRole('checkbox', { name: /PlayStation 4/ }));
    await fireEvent.press(screen.getByRole('checkbox', { name: /Nintendo Switch/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Lock in' }));
    expect(onAnswer).toHaveBeenCalledWith([48, 130]);
    await rerender(
      <PlatformQuestion question={question} answer={answered([48, 130], { launch: [48, 6] }, 0, false)} busy={false} onAnswer={onAnswer} games={undefined} loading={false} />,
    );
    expect(screen.getByText(/Also launched on PC \(Windows\)/)).toBeTruthy();
  });

  it('Zoom Out: zooming out costs points; the answer shows the whole cover', async () => {
    const onHint = jest.fn();
    const question = { cover: 'co1', fx: 0.3, fy: 0.6, choices: games };
    const { rerender } = await render(<ZoomQuestion question={question} answer={undefined} busy={false} onAnswer={jest.fn()} onHint={onHint} />);
    expect(screen.getByText('Worth 100')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Zoom out (−25)' }));
    expect(onHint).toHaveBeenCalled();
    await rerender(<ZoomQuestion question={question} answer={{ ...answered(null, null, 0, false), hints: 2, answeredAt: null }} busy={false} onAnswer={jest.fn()} onHint={onHint} />);
    expect(screen.getByText('Worth 50')).toBeTruthy();
    await rerender(<ZoomQuestion question={question} answer={answered(1, { id: 1, name: 'Alpha' }, 50, true)} busy={false} onAnswer={jest.fn()} onHint={onHint} />);
    expect(screen.getByLabelText('Alpha cover art')).toBeTruthy();
    expect(screen.getByText(/Right! · \+50/)).toBeTruthy();
  });
});
