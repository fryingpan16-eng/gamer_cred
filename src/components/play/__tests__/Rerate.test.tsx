import { fireEvent, render, screen } from '@testing-library/react-native';

import { RerateReveal } from '../Rerate';

describe('RerateReveal', () => {
  const before = { numeric: 60, inputScale: 'stars' as const, input: '3' };

  it('shows then and now with consistency, and offers to keep the old score', async () => {
    const onKeepOld = jest.fn();
    await render(<RerateReveal reveal={{ rating: { numeric: 90, inputScale: 'stars', input: '4.5' }, before }} game="stars" onKeepOld={onKeepOld} busy={false} />);
    expect(screen.getByText(/Before:/)).toBeTruthy();
    expect(screen.getByText(/70% · Wavering/)).toBeTruthy();
    await fireEvent.press(screen.getByText(/^Keep /));
    expect(onKeepOld).toHaveBeenCalled();
  });

  it('has nothing to keep when the score is the same, or already kept', async () => {
    await render(<RerateReveal reveal={{ rating: before, kept: true, before }} game="stars" onKeepOld={jest.fn()} busy={false} />);
    expect(screen.getByText(/100% · Rock solid/)).toBeTruthy();
    expect(screen.queryByText(/^Keep /)).toBeNull();
  });
});
