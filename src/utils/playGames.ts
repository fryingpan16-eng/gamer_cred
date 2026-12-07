/**
 * Play games beside the Rate Rush rounds (migration 000061): Re-rate, Higher
 * or Lower, Guess the Friend and Year Guess. Scoring happens in the database;
 * these are the shared labels and the maths the screens show.
 */
import type { RateRushItem } from '@/services/rateRush';
import type { YearGuessMode } from '@/types/database.types';

import { isRateRushTheme, themeLabel } from './rateRush';

/** Re-rate brings back ratings at least this old (and not re-rated this recently). */
export const RERATE_MIN_DAYS = 30;

/** How close a new score is to the old one: 100 = the same, 1 point lost per point of change (1–100 scale). */
export function consistency(before: number, now: number): number {
  return Math.max(0, 100 - Math.abs(before - now));
}

export type RerateSummary = {
  /** Average consistency over the games you scored, or null if none. */
  consistency: number | null;
  scored: number;
  changed: number;
  /** The biggest change of mind. */
  biggest: { gameId: number; before: number; now: number } | null;
};

/** Sums up a Re-rate round from its answers (each keeps the score from before it). */
export function rerateSummary(items: readonly RateRushItem[]): RerateSummary {
  const pairs = items
    .filter((i) => i.rating !== null && i.prev_rating !== null)
    .map((i) => ({ gameId: i.game_id, before: i.prev_rating!, now: i.rating! }));
  if (pairs.length === 0) return { consistency: null, scored: 0, changed: 0, biggest: null };
  const total = pairs.reduce((n, p) => n + consistency(p.before, p.now), 0);
  const changed = pairs.filter((p) => p.before !== p.now);
  const biggest = changed.reduce<(typeof pairs)[number] | null>(
    (best, p) => (best === null || Math.abs(p.now - p.before) > Math.abs(best.now - best.before) ? p : best),
    null,
  );
  return { consistency: Math.round(total / pairs.length), scored: pairs.length, changed: changed.length, biggest };
}

export function consistencyVerdict(score: number): string {
  if (score >= 95) return 'Rock solid';
  if (score >= 85) return 'Steady';
  if (score >= 70) return 'Wavering';
  return 'Changed your mind';
}

/** Higher or Lower: a line for a finished run. */
export function holVerdict(score: number): string {
  if (score >= 20) return 'Legendary';
  if (score >= 10) return 'On fire';
  if (score >= 5) return 'Nice run';
  if (score >= 1) return 'Warming up';
  return 'Unlucky';
}

/** Year Guess's slider range. */
export const YEAR_GUESS_MIN = 1970;
export function yearGuessMax(now = new Date()): number {
  return now.getUTCFullYear();
}

/** Year Guess: 100 for the year, 20 off per year out (as the database). */
export function yearPoints(guess: number, actual: number): number {
  return Math.max(0, 100 - 20 * Math.abs(guess - actual));
}

export const GENERATION_CHOICES = ['3', '4', '5', '6', '7', '8', '9', 'pc'] as const;

/** A guess or answer as shown: "1998", "Gen 6", "PC". */
export function yearAnswerLabel(mode: YearGuessMode, value: string | null): string {
  if (value === null) return '—';
  if (mode === 'year') return value;
  return isRateRushTheme(value) ? themeLabel(value) : value;
}

export const YEAR_GUESS_MODES: readonly { id: YearGuessMode; name: string; blurb: string }[] = [
  { id: 'year', name: 'Release year', blurb: 'Guess the year each game came out.' },
  { id: 'generation', name: 'Console generation', blurb: 'Guess which generation each game launched in.' },
];

export function isYearGuessMode(value: unknown): value is YearGuessMode {
  return value === 'year' || value === 'generation';
}
