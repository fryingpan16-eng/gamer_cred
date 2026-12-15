/**
 * Tier Drop (migration 000070): pure helpers for the board. Tiers are ranks
 * 1 (F) … 7 (S), as Guess the Crowd counts them (`rankTier`).
 */
import { GUESS_TIERS, guessPoints } from './rateRush';

export const TIER_DROP_SIZE = 8;
export const TIER_DROP_MAX = TIER_DROP_SIZE * 100;

/** The board's rows, best first: 7 (S) … 1 (F). */
export const TIER_DROP_ROWS: readonly number[] = GUESS_TIERS.map((_, i) => GUESS_TIERS.length - i);

export type Placements = readonly (number | null)[];

export const emptyPlacements = (size = TIER_DROP_SIZE): (number | null)[] => Array.from({ length: size }, () => null);

/** Put game `index` in tier `rank` (or back in the tray with null). */
export function placeGame(placements: Placements, index: number, rank: number | null): (number | null)[] {
  return placements.map((p, i) => (i === index ? rank : p));
}

export function allPlaced(placements: Placements): placements is readonly number[] {
  return placements.length > 0 && placements.every((p) => p !== null);
}

/** The server's scoring: the crowd's tier is 100, one tier off 40, else 0. */
export function tierDropScore(placements: readonly number[], tiers: readonly number[]): number {
  return placements.reduce((sum, p, i) => sum + guessPoints(p, tiers[i] ?? 0), 0);
}

export function tierDropVerdict(score: number): string {
  const share = score / TIER_DROP_MAX;
  if (share >= 0.9) return 'Crowd whisperer';
  if (share >= 0.7) return 'In tune';
  if (share >= 0.5) return 'Close enough';
  if (share >= 0.3) return 'Hot takes';
  return 'Contrarian';
}
