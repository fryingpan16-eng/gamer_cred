import { fireEvent, render, screen } from '@testing-library/react-native';

import type { IndustryQuestion as Question, QuizAnswer } from '@/services/quiz';
import { isIndustryQuiz, isQuizKind, millionsLabel, quizInfo } from '@/utils/quiz';

import { IndustryQuestion, ownerNote } from '../IndustryQuestions';

const answered = (answer: QuizAnswer['answer'], reveal: QuizAnswer['reveal'], points: number, correct: boolean): QuizAnswer => ({
  q: 0,
  hints: 0,
  answer,
  reveal,
  correct,
  points,
  answeredAt: '2026-12-10T00:00:00Z',
});
const card = (question: Question, answer?: QuizAnswer, onAnswer = jest.fn()) =>
  render(<IndustryQuestion question={question} answer={answer} busy={false} onAnswer={onAnswer} games={undefined} loading={false} />);

describe('Industry quiz cards', () => {
  it('Who Owns Them Now?: pick one, lock in, then the chain', async () => {
    const onAnswer = jest.fn();
    const question: Question = { type: 'owner', studio: 'Id Software', known_for: 'Quake', choices: ['Sony', 'Microsoft', 'Tencent', 'Ubisoft'] };
    const { rerender } = await card(question, undefined, onAnswer);
    expect(screen.getByText('Made Quake')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Lock in' }).props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(screen.getByRole('radio', { name: 'Microsoft' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Lock in' }));
    expect(onAnswer).toHaveBeenCalledWith('Microsoft');

    await rerender(
      <IndustryQuestion
        question={question}
        answer={answered('Sony', { answers: ['Microsoft'], chain: 'ZeniMax Media → Microsoft', since: 2009 }, 0, false)}
        busy={false}
        onAnswer={jest.fn()}
        games={undefined}
        loading={false}
      />,
    );
    expect(screen.getByText('✓ Microsoft')).toBeTruthy();
    expect(screen.getByText('✗ Sony')).toBeTruthy();
    expect(screen.getByText('Owned through ZeniMax Media → Microsoft. Joined ZeniMax Media in 2009.')).toBeTruthy();
  });

  it('First Out: consoles by name; the reveal says where it went next', async () => {
    const onAnswer = jest.fn();
    const question: Question = { type: 'first', game: 7, name: 'Delta', year: 2013, choices: [48, 6, 130] };
    const { rerender } = await card(question, undefined, onAnswer);
    await fireEvent.press(screen.getByRole('radio', { name: 'PC (Windows)' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Lock in' }));
    expect(onAnswer).toHaveBeenCalledWith(6);
    await rerender(
      <IndustryQuestion
        question={question}
        answer={answered(6, { answers: [48], later: [6, 130] }, 0, false)}
        busy={false}
        onAnswer={jest.fn()}
        games={undefined}
        loading={false}
      />,
    );
    expect(screen.getByText('✓ PlayStation 4')).toBeTruthy();
    expect(screen.getByText('First out on PlayStation 4, later PC (Windows), Nintendo Switch.')).toBeTruthy();
  });

  it('Dev or Publisher: needs both picks; half marks show which half was right', async () => {
    const onAnswer = jest.fn();
    const question: Question = { type: 'devpub', game: 3, name: 'Gamma', year: 2010, choices: ['Maker', 'Seller', 'Other', 'Someone'] };
    const { rerender } = await card(question, undefined, onAnswer);
    const lock = () => screen.getByRole('button', { name: 'Lock in' });
    await fireEvent.press(screen.getByRole('radio', { name: 'Made it: Maker' }));
    expect(lock().props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(screen.getByRole('radio', { name: 'Published it: Other' }));
    await fireEvent.press(lock());
    expect(onAnswer).toHaveBeenCalledWith({ dev: 'Maker', pub: 'Other' });
    await rerender(
      <IndustryQuestion
        question={question}
        answer={answered({ dev: 'Maker', pub: 'Other' }, { roles: { dev: ['Maker'], pub: ['Seller'] } }, 50, false)}
        busy={false}
        onAnswer={jest.fn()}
        games={undefined}
        loading={false}
      />,
    );
    expect(screen.getByText(/Not quite · \+50/)).toBeTruthy();
    expect(screen.getByText('Made by Maker; published by Seller.')).toBeTruthy();
  });

  it('Best-Seller Showdown: tap one of two, then both figures', async () => {
    const onAnswer = jest.fn();
    const question: Question = {
      type: 'sales',
      kind: 'console',
      items: [
        { name: 'Wii', year: 2006, game: null },
        { name: 'Quest 2', year: 2020, game: null },
      ],
      choices: ['Wii', 'Quest 2'],
    };
    const { rerender } = await card(question, undefined, onAnswer);
    expect(screen.getByText('Which console sold more?')).toBeTruthy();
    await fireEvent.press(screen.getByRole('radio', { name: 'Wii' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Lock in' }));
    expect(onAnswer).toHaveBeenCalledWith('Wii');
    await rerender(
      <IndustryQuestion
        question={question}
        answer={answered('Wii', { answers: ['Wii'], figures: [{ name: 'Wii', millions: 101.63 }, { name: 'Quest 2', millions: 20 }] }, 100, true)}
        busy={false}
        onAnswer={jest.fn()}
        games={undefined}
        loading={false}
      />,
    );
    expect(screen.getByLabelText('Wii, sold more')).toBeTruthy();
    expect(screen.getByText(`Wii: ${millionsLabel(101.63)} · Quest 2: ${millionsLabel(20)}`)).toBeTruthy();
  });

  it('Who Scored It?: asks for the job; several credited names are all listed', async () => {
    const question: Question = { type: 'credits', role: 'composer', game: null, name: 'Max Payne', year: 2001, choices: ['A', 'B', 'C', 'D'] };
    await card(question, answered('A', { answers: ['A', 'Z'], role: 'composer' }, 100, true));
    expect(screen.getByText('Who composed the music?')).toBeTruthy();
    expect(screen.getByText('Music by A, Z.')).toBeTruthy();
  });

  it('helpers: industry kinds, owner notes', () => {
    expect(isQuizKind('industry')).toBe(true);
    expect(isIndustryQuiz('engine')).toBe(true);
    expect(isIndustryQuiz('zoom')).toBe(false);
    expect(quizInfo('sales').name).toBe('Best-Seller Showdown');
    expect(ownerNote('Electronic Arts', null)).toBeNull();
    expect(ownerNote('Electronic Arts', 2007)).toBe('Joined Electronic Arts in 2007.');
    expect(ownerNote(undefined, 2007)).toBeNull();
  });
});
