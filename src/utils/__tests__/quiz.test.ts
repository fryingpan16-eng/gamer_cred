import { isQuizKind, quizScoreLabel, quizVerdict, QUIZZES, toggleInOrder, zoomOffset, zoomPoints, zoomScale } from '../quiz';

describe('quiz helpers', () => {
  it('knows the six quizzes', () => {
    expect(QUIZZES.map((q) => q.id)).toEqual(['zoom', 'studio', 'platform', 'odd', 'timeline', 'series']);
    expect(isQuizKind('odd')).toBe(true);
    expect(isQuizKind('trivia')).toBe(false);
  });

  it('zooms out in three steps, 25 points each', () => {
    expect([0, 1, 2, 3, 9].map(zoomScale)).toEqual([4, 2.6, 1.7, 1, 1]);
    expect([0, 1, 2, 3, 9].map(zoomPoints)).toEqual([100, 75, 50, 25, 25]);
  });

  it('keeps the focus point central without showing the edge', () => {
    const size = { width: 200, height: 300 };
    expect(zoomOffset({ fx: 0.5, fy: 0.5 }, 4, size)).toEqual({ translateX: 0, translateY: 0 });
    // Left of centre at 4×: moved right, by 4 × 0.3 × 200 = 240 (inside the 300 limit).
    expect(zoomOffset({ fx: 0.2, fy: 0.5 }, 4, size).translateX).toBeCloseTo(240);
    // At 1.7× the same point would pull the edge in: clamped to (1.7 − 1) × 200 / 2 = 70.
    expect(zoomOffset({ fx: 0.2, fy: 0.5 }, 1.7, size).translateX).toBeCloseTo(70);
    expect(zoomOffset({ fx: 0.8, fy: 0.8 }, 1, size)).toEqual({ translateX: 0, translateY: 0 });
  });

  it('orders by tapping, and un-taps from the end', () => {
    expect(toggleInOrder([], 5)).toEqual([5]);
    expect(toggleInOrder([5, 3], 1)).toEqual([5, 3, 1]);
    expect(toggleInOrder([5, 3, 1], 3)).toEqual([5]);
  });

  it('labels a score', () => {
    expect(quizScoreLabel(720, 10)).toBe('720 / 1,000');
    expect(quizVerdict(950, 10)).toBe('Encyclopedic');
    expect(quizVerdict(100, 5)).toBe('Rough round');
  });
});
