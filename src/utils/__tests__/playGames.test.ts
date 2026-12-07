import type { RateRushItem } from '@/services/rateRush';

import {
  consistency,
  consistencyVerdict,
  holVerdict,
  isYearGuessMode,
  rerateSummary,
  yearAnswerLabel,
  yearGuessMax,
  yearPoints,
} from '../playGames';

const item = (gameId: number, prev: number | null, rating: number | null, outcome: RateRushItem['outcome'] = 'rated'): RateRushItem => ({
  round_id: 'r',
  user_id: 'u',
  game_id: gameId,
  outcome,
  rating,
  rating_input_scale: rating === null ? null : 'numeric',
  rating_input: rating === null ? null : String(rating),
  prev_rating: prev,
  prev_rating_input_scale: prev === null ? null : 'numeric',
  prev_rating_input: prev === null ? null : String(prev),
  prev_platform_id: null,
  answered_at: '2026-12-07T00:00:00Z',
  practice: false,
});

describe('Re-rate', () => {
  it('scores consistency on the 1–100 scale', () => {
    expect(consistency(80, 80)).toBe(100);
    expect(consistency(80, 60)).toBe(80);
    expect(consistency(10, 100)).toBe(10);
  });

  it('sums up a round: average, changes and the biggest change of mind', () => {
    const s = rerateSummary([item(1, 80, 80, 'kept'), item(2, 60, 90), item(3, 50, 40), item(4, null, null, 'skipped')]);
    expect(s).toEqual({ consistency: 87, scored: 3, changed: 2, biggest: { gameId: 2, before: 60, now: 90 } });
    expect(rerateSummary([])).toEqual({ consistency: null, scored: 0, changed: 0, biggest: null });
    expect(consistencyVerdict(100)).toBe('Rock solid');
    expect(consistencyVerdict(50)).toBe('Changed your mind');
  });
});

describe('Higher or Lower', () => {
  it('has a line for every score', () => {
    expect(holVerdict(0)).toBe('Unlucky');
    expect(holVerdict(7)).toBe('Nice run');
    expect(holVerdict(25)).toBe('Legendary');
  });
});

describe('Year Guess', () => {
  it('scores 20 off per year out, as the database', () => {
    expect(yearPoints(1998, 1998)).toBe(100);
    expect(yearPoints(2000, 1998)).toBe(60);
    expect(yearPoints(1990, 1998)).toBe(0);
  });

  it('labels answers by mode', () => {
    expect(yearAnswerLabel('year', '1998')).toBe('1998');
    expect(yearAnswerLabel('generation', 'pc')).toBe('PC');
    expect(yearAnswerLabel('generation', '6')).toMatch(/6/);
    expect(yearAnswerLabel('year', null)).toBe('—');
    expect(isYearGuessMode('generation')).toBe(true);
    expect(isYearGuessMode('decade')).toBe(false);
    expect(yearGuessMax(new Date('2026-06-01T00:00:00Z'))).toBe(2026);
  });
});
