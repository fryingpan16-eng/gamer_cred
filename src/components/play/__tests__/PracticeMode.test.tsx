import { fireEvent, render, screen } from '@testing-library/react-native';

import { PracticeSwitch } from '../PracticeMode';

let mockPractice = false;
const mockMutate = jest.fn();
jest.mock('@/hooks/useRateRush', () => ({
  useRateRushPractice: () => mockPractice,
  useSetRateRushPractice: () => ({ mutate: mockMutate, isPending: false }),
}));

describe('PracticeSwitch', () => {
  beforeEach(() => mockMutate.mockClear());

  it('saves ratings by default; unticking turns practice on', async () => {
    mockPractice = false;
    await render(<PracticeSwitch />);
    const box = screen.getByRole('checkbox', { name: 'Save my Rate Rush ratings to my profile' });
    expect(box.props.accessibilityState).toMatchObject({ checked: true });
    await fireEvent.press(box);
    expect(mockMutate).toHaveBeenCalledWith(true);
  });

  it('in practice mode it says scores stay in Rate Rush; ticking saves again', async () => {
    mockPractice = true;
    await render(<PracticeSwitch />);
    const box = screen.getByRole('checkbox', { name: 'Save my Rate Rush ratings to my profile' });
    expect(box.props.accessibilityState).toMatchObject({ checked: false });
    expect(box.props.accessibilityHint).toMatch(/Practice mode/);
    await fireEvent.press(box);
    expect(mockMutate).toHaveBeenCalledWith(false);
  });
});
