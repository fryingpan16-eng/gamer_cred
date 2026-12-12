/**
 * Rate Rush pool (migration 000055): IGDB's most PLAYED games, not the
 * highest rated. IGDB keeps popularity numbers per game (popularity_primitives);
 * we take the "Played" kind, fold editions, remasters and other versions into
 * the one catalogue entry they belong to (remasters are never their own entry),
 * and keep the first POOL_SIZE real games.
 */
import { RATE_RUSH_THEMES, type EntryType, type RateRushTheme } from '../_shared/igdb-contract.ts';

import { GAME_TYPE, gameTypeOf, versionOriginalOf, type CurationFields } from './curation.ts';

/** Games in the pool. */
export const POOL_SIZE = 1000;
/** Popular ids fetched before folding and curation thin them out. */
export const POOL_CANDIDATES = 1500;
/** IGDB returns at most 500 rows per request. */
export const POOL_PAGE = 500;
/** The pool is rebuilt at most once a week. */
export const POOL_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/**
 * Pools built before this carry no quiz data (covers and IGDB series in
 * public.games, 000062): the first visit after the deploy rebuilds once.
 */
export const POOL_DATA_SINCE_MS = Date.parse('2026-12-09T00:00:00Z');

/** Still good: built within the week, and after the last change to what a build saves. */
export function poolIsCurrent(refreshedAt: string | null, now: number): boolean {
  if (refreshedAt === null) return false;
  const built = Date.parse(refreshedAt);
  return Number.isFinite(built) && built >= POOL_DATA_SINCE_MS && now - built < POOL_TTL_MS;
}

/** A pool smaller than this counts as missing (a refresh that went wrong). */
export const POOL_MIN_SIZE = 100;
/** IGDB's popularity kind used for the pool. */
export const POOL_POPULARITY_NAME = 'Played';
/** IGDB's own popularity source (the others are storefronts). */
export const IGDB_POPULARITY_SOURCE = 121;

/** Themed rounds (migration 000056): games kept per generation. */
export const THEME_POOL_SIZE = 300;
/** Most rated ids fetched per generation before folding and curation. */
export const THEME_POOL_CANDIDATES = 1000;
/** A generation list smaller than this counts as missing. */
export const THEME_POOL_MIN_SIZE = 20;

export function isPoolTheme(value: unknown): value is RateRushTheme {
  return typeof value === 'string' && (RATE_RUSH_THEMES as readonly string[]).includes(value);
}

/**
 * One generation's most RATED games on IGDB (how many players rated them, not
 * how well): IGDB has no "Played" numbers per platform, and the overall top
 * 1,000 holds few older games. `platforms = (…)` matches a release on any of
 * them; the database keeps only games whose generation really is this one.
 */
export function themePoolQuery(fields: string, platformIds: readonly number[], offset: number): string {
  return `${fields} where platforms = (${platformIds.join(',')}) & total_rating_count > 0; sort total_rating_count desc; limit ${POOL_PAGE}; offset ${offset};`;
}

/** Entry types worth rating card by card: no DLC, no collections. */
const POOL_ENTRY_TYPES: ReadonlySet<EntryType> = new Set(['game', 'remake', 'expansion']);

/**
 * The catalogue entry a popular IGDB id counts toward: an edition → its game,
 * a remaster or another version (Director's Cut…) → the original. Null = itself.
 */
export function poolOriginalOf(game: CurationFields): number | null {
  if (typeof game.version_parent === 'number' && game.version_parent !== game.id) return game.version_parent;
  if (gameTypeOf(game) === GAME_TYPE.REMASTER) {
    const parent = game.parent_game;
    const parentId = typeof parent === 'number' ? parent : parent?.id;
    return typeof parentId === 'number' && parentId !== game.id ? parentId : null;
  }
  return versionOriginalOf(game);
}

/** The popularity type id for "Played", preferring IGDB's own source. */
export function pickPopularityType(
  types: readonly { id: number; name?: string; popularity_source?: number; external_popularity_source?: number }[],
): number | null {
  const played = types.filter((t) => t.name?.trim().toLowerCase() === POOL_POPULARITY_NAME.toLowerCase());
  // IGDB renamed popularity_source to external_popularity_source in 2025; accept either.
  const fromIgdb = played.find((t) => (t.external_popularity_source ?? t.popularity_source) === IGDB_POPULARITY_SOURCE);
  return (fromIgdb ?? played[0])?.id ?? null;
}

export type PoolEntry = { gameId: number; rank: number; igdbRating: number | null; igdbRatingCount: number };

/**
 * Most played first. `originals`: popular id → the entry it folds into.
 * `kept`: catalogue entries that passed curation, with IGDB's community score.
 * The first time an entry shows up decides its rank; later hits (its
 * remaster, an edition) don't add it twice.
 */
export function rankPool(
  rankedIds: readonly number[],
  originals: ReadonlyMap<number, number>,
  kept: ReadonlyMap<number, { entryType: EntryType; rating?: number; rating_count?: number }>,
  max = POOL_SIZE,
): PoolEntry[] {
  const pool: PoolEntry[] = [];
  const seen = new Set<number>();
  for (const id of rankedIds) {
    if (pool.length >= max) break;
    const target = originals.get(id) ?? id;
    const game = kept.get(target);
    if (!game || seen.has(target) || !POOL_ENTRY_TYPES.has(game.entryType)) continue;
    seen.add(target);
    pool.push({
      gameId: target,
      rank: pool.length + 1,
      igdbRating: typeof game.rating === 'number' ? Math.min(100, Math.max(0, Math.round(game.rating))) : null,
      igdbRatingCount: game.rating_count ?? 0,
    });
  }
  return pool;
}
