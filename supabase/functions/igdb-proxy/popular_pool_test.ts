import { assertEquals } from '@std/assert';

import { GAME_TYPE } from './curation.ts';
import { isPoolTheme, pickPopularityType, POOL_DATA_SINCE_MS, POOL_TTL_MS, poolIsCurrent, poolOriginalOf, rankPool, themePoolQuery } from './popular_pool.ts';

Deno.test('poolIsCurrent: a week, and nothing built before the quiz data', () => {
  const now = POOL_DATA_SINCE_MS + 2 * 24 * 60 * 60 * 1000;
  assertEquals(poolIsCurrent(new Date(POOL_DATA_SINCE_MS + 1000).toISOString(), now), true);
  assertEquals(poolIsCurrent(new Date(POOL_DATA_SINCE_MS - 1000).toISOString(), now), false); // before the quiz data: rebuild
  assertEquals(poolIsCurrent(new Date(now - POOL_TTL_MS - 1).toISOString(), now + 0), false); // a week old
  assertEquals(poolIsCurrent(null, now), false);
});

Deno.test('poolOriginalOf: editions, remasters and other versions count toward their original', () => {
  assertEquals(poolOriginalOf({ id: 2, version_parent: 1 }), 1); // GOTY edition
  assertEquals(poolOriginalOf({ id: 3, game_type: GAME_TYPE.REMASTER, parent_game: { id: 1 } }), 1);
  assertEquals(poolOriginalOf({ id: 4, game_type: GAME_TYPE.REMASTER, parent_game: 1 }), 1);
  assertEquals(poolOriginalOf({ id: 5, name: "Death Stranding Director's Cut", game_type: GAME_TYPE.EXPANDED_GAME, parent_game: 1 }), 1);
  assertEquals(poolOriginalOf({ id: 6, name: 'Persona 5 Royal', game_type: GAME_TYPE.EXPANDED_GAME, parent_game: 1 }), null); // kept separate
  assertEquals(poolOriginalOf({ id: 7, game_type: GAME_TYPE.REMAKE, parent_game: 1 }), null); // remakes are their own entry
  assertEquals(poolOriginalOf({ id: 8 }), null);
});

Deno.test('pickPopularityType: "Played", IGDB source first', () => {
  assertEquals(
    pickPopularityType([
      { id: 1, name: 'Visits', popularity_source: 121 },
      { id: 9, name: 'Played', popularity_source: 1 },
      { id: 4, name: 'Played', popularity_source: 121 },
    ]),
    4,
  );
  assertEquals(pickPopularityType([{ id: 9, name: 'played' }]), 9);
  assertEquals(pickPopularityType([{ id: 3, name: 'Played', external_popularity_source: 1 }, { id: 5, name: 'Played', external_popularity_source: 121 }]), 5);
  assertEquals(pickPopularityType([{ id: 1, name: 'Visits' }]), null);
});

Deno.test('rankPool: most played first, one entry per game, no DLC or collections, IGDB score kept', () => {
  const kept = new Map([
    [1, { entryType: 'game' as const, rating: 87.6, rating_count: 900 }],
    [2, { entryType: 'remake' as const }],
    [3, { entryType: 'dlc' as const, rating: 70 }],
    [4, { entryType: 'collection' as const }],
    [5, { entryType: 'expansion' as const, rating: 120, rating_count: 3 }],
  ]);
  const originals = new Map([[10, 1], [11, 2]]); // 10 = remaster of 1, 11 = edition of 2
  assertEquals(rankPool([10, 3, 4, 1, 99, 11, 2, 5], originals, kept), [
    { gameId: 1, rank: 1, igdbRating: 88, igdbRatingCount: 900 },
    { gameId: 2, rank: 2, igdbRating: null, igdbRatingCount: 0 },
    { gameId: 5, rank: 3, igdbRating: 100, igdbRatingCount: 3 },
  ]);
  assertEquals(rankPool([1, 2, 5], originals, kept, 2).length, 2);
});

Deno.test('themed rounds: generations 3–9 and PC; a generation list is its most rated games on any of its platforms', () => {
  assertEquals(['3', '9', 'pc'].every(isPoolTheme), true);
  assertEquals(['1', '2', 'mobile', 'arcade', 8, null].some(isPoolTheme), false);
  assertEquals(
    themePoolQuery('fields name;', [18, 99], 500),
    'fields name; where platforms = (18,99) & total_rating_count > 0; sort total_rating_count desc; limit 500; offset 500;',
  );
});
