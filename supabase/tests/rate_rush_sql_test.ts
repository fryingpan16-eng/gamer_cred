/**
 * Migration 000055: Rate Rush — the pool, rounds of 10 (start / answer / undo),
 * skips that come back after 6 months, the crowd number and friends' scores.
 *   cd supabase/tests && deno test -A
 */
import type { PGlite } from '@electric-sql/pglite';
import { assertEquals, assertNotEquals, assertRejects } from '@std/assert';

import { asOwner, asUser, freshDb, ME, OTHER, setGuest, THIRD } from './_setup.ts';

type Round = { id: string; game: string; game_ids: number[]; finished_at: string | null } | null;

/** Pool games 1..n (rank = id), IGDB score 70 from 100 ratings. */
const seedPool = (db: PGlite, n: number) =>
  asOwner(db, `insert into public.rate_rush_pool (game_id, rank, igdb_rating, igdb_rating_count)
               select g, g, 70, 100 from generate_series(1, ${n}) g`);

const start = async (db: PGlite, uid: string, game = 'stars'): Promise<Round> => {
  const [row] = await asUser<{ r: Round }>(db, uid, 'select to_jsonb(public.rate_rush_start($1)) r', [game]);
  const r = row!.r;
  return r && r.id ? { ...r, game_ids: r.game_ids.map(Number) } : null;
};

const rate = (db: PGlite, uid: string, roundId: string, gameId: number, score: number, scale = 'stars', input = '4') =>
  asUser(db, uid, `select public.rate_rush_answer($1, $2, 'rated', $3::smallint, $4::public.rating_scale, $5, null)`, [
    roundId,
    gameId,
    score,
    scale,
    input,
  ]);
const answer = (db: PGlite, uid: string, roundId: string, gameId: number, outcome: 'skipped' | 'backlog') =>
  asUser(db, uid, 'select public.rate_rush_answer($1, $2, $3)', [roundId, gameId, outcome]);
const undo = async (db: PGlite, uid: string, roundId: string) =>
  (await asUser<{ g: number | null }>(db, uid, 'select public.rate_rush_undo($1) g', [roundId]))[0]!.g;

const myRating = async (db: PGlite, uid: string, gameId: number) =>
  (await asOwner<{ rating: number }>(db, `select rating from public.game_ratings where user_id = '${uid}' and game_id = ${gameId}`))[0]?.rating ?? null;
const finished = async (db: PGlite, roundId: string) =>
  (await asOwner<{ f: string | null }>(db, `select finished_at f from public.rate_rush_rounds where id = '${roundId}'`))[0]!.f !== null;

Deno.test('a round is 10 pool games you have not rated, reviewed, backlogged or recently skipped; it resumes until finished', async () => {
  const db = await freshDb();
  await seedPool(db, 30);
  await asUser(db, ME, `insert into public.game_ratings (user_id, game_id, rating, rating_input_scale, rating_input) values ($1, 1, 80, 'numeric', '80')`, [ME]);
  await asOwner(db, `insert into public.reviews (user_id, game_id, status) values ('${ME}', 2, 'draft')`);
  await asUser(db, ME, 'insert into public.game_backlog (user_id, game_id) values ($1, 3)', [ME]);
  await asUser(db, ME, 'insert into public.rate_rush_skips (user_id, game_id) values ($1, 4)', [ME]);
  await asUser(db, ME, 'insert into public.rate_rush_skips (user_id, game_id) values ($1, 5)', [ME]);
  // Game 5 was skipped 7 months ago: it's back.
  await asOwner(db, 'alter table public.rate_rush_skips disable trigger rate_rush_skips_stamp');
  await asOwner(db, `update public.rate_rush_skips set skipped_at = now() - interval '7 months' where game_id = 5`);
  await asOwner(db, 'alter table public.rate_rush_skips enable trigger rate_rush_skips_stamp');

  const seen = new Set<number>();
  for (let i = 0; i < 20; i++) {
    const r = (await start(db, OTHER))!;
    r.game_ids.forEach((g) => seen.add(g));
    await asOwner(db, `delete from public.rate_rush_rounds where id = '${r.id}'`);
  }
  const round = (await start(db, ME))!;
  assertEquals(round.game_ids.length, 10);
  assertEquals(round.game_ids.some((g) => [1, 2, 3, 4].includes(g)), false);
  assertEquals(new Set(round.game_ids).size, 10);

  // Same open round until it's finished; another game gets different cards.
  assertEquals((await start(db, ME))!.id, round.id);
  const tier = (await start(db, ME, 'tier'))!;
  assertNotEquals(tier.id, round.id);
  assertEquals(tier.game_ids.some((g) => round.game_ids.includes(g)), false);
  await assertRejects(() => start(db, ME, 'rounded'));
  // Played-out pool: null.
  await asOwner(db, 'delete from public.rate_rush_pool where game_id not in (select unnest(game_ids) from public.rate_rush_rounds) and game_id > 4');
  assertEquals(await start(db, ME, 'numeric'), null);
  assertEquals(seen.size > 10, true); // random, not a fixed list
});

Deno.test('answers: a rating is a normal quick rating in the game\'s scale; skips and Want to play; the round finishes', async () => {
  const db = await freshDb();
  await seedPool(db, 10);
  const r = (await start(db, ME))!;
  const [a, b, c, ...rest] = r.game_ids as [number, number, number, ...number[]];

  await rate(db, ME, r.id, a, 80, 'stars', '4');
  assertEquals(await myRating(db, ME, a), 80);
  await assertRejects(() => rate(db, ME, r.id, b, 80, 'numeric', '80')); // Star Rush takes stars only
  await rate(db, ME, r.id, a, 90, 'stars', '4.5'); // changing the rating is fine
  assertEquals(await myRating(db, ME, a), 90);
  await assertRejects(() => answer(db, ME, r.id, a, 'skipped')); // anything else needs Undo first

  await answer(db, ME, r.id, b, 'skipped');
  await answer(db, ME, r.id, c, 'backlog');
  assertEquals((await asUser(db, ME, 'select 1 from public.rate_rush_skips where game_id = $1', [b])).length, 1);
  assertEquals((await asUser(db, ME, 'select 1 from public.game_backlog where game_id = $1', [c])).length, 1);
  await assertRejects(() => answer(db, ME, r.id, 999, 'skipped')); // not in the round

  // Someone else can't answer, read or undo my round.
  await assertRejects(() => answer(db, OTHER, r.id, rest[0]!, 'skipped'));
  await assertRejects(() => undo(db, OTHER, r.id));
  assertEquals((await asUser(db, OTHER, 'select * from public.rate_rush_round_items')).length, 0);
  assertEquals((await asUser(db, OTHER, 'select * from public.rate_rush_skips')).length, 0);

  assertEquals(await finished(db, r.id), false);
  for (const g of rest) await answer(db, ME, r.id, g, 'skipped');
  assertEquals(await finished(db, r.id), true);
  // A finished round no longer resumes.
  assertNotEquals((await start(db, ME))?.id, r.id);
});

Deno.test('undo puts things back, newest first, and reopens a finished round', async () => {
  const db = await freshDb();
  await seedPool(db, 10);
  const r = (await start(db, ME))!;
  const [a, b, c, ...rest] = r.game_ids as [number, number, number, ...number[]];
  await rate(db, ME, r.id, a, 60, 'stars', '3');
  await answer(db, ME, r.id, b, 'skipped');
  await answer(db, ME, r.id, c, 'backlog');
  for (const g of rest) await answer(db, ME, r.id, g, 'skipped');
  assertEquals(await finished(db, r.id), true);

  for (const g of [...rest].reverse()) assertEquals(Number(await undo(db, ME, r.id)), g);
  assertEquals(await finished(db, r.id), false);
  assertEquals(Number(await undo(db, ME, r.id)), c);
  assertEquals((await asUser(db, ME, 'select 1 from public.game_backlog where game_id = $1', [c])).length, 0);
  assertEquals(Number(await undo(db, ME, r.id)), b);
  assertEquals((await asUser(db, ME, 'select 1 from public.rate_rush_skips where game_id = $1', [b])).length, 0);
  assertEquals(Number(await undo(db, ME, r.id)), a);
  assertEquals(await myRating(db, ME, a), null);
  assertEquals(await undo(db, ME, r.id), null);

  // A rating made elsewhere mid-round (e.g. a review) comes back on undo.
  await asUser(db, ME, `insert into public.game_ratings (user_id, game_id, rating, rating_input_scale, rating_input) values ($1, $2, 40, 'numeric', '40')`, [ME, a]);
  await rate(db, ME, r.id, a, 100, 'stars', '5');
  assertEquals(await myRating(db, ME, a), 100);
  await undo(db, ME, r.id);
  assertEquals(await myRating(db, ME, a), 40);
});

Deno.test('guests cannot play; the pool is read-only for players', async () => {
  const db = await freshDb();
  await seedPool(db, 10);
  await setGuest(db, true);
  await assertRejects(() => start(db, ME));
  await setGuest(db, false);
  await assertRejects(() => asUser(db, ME, 'insert into public.rate_rush_pool (game_id, rank) values (99, 99)'));
  await asUser(db, ME, 'delete from public.rate_rush_pool');
  assertEquals((await asUser(db, ME, 'select * from public.rate_rush_pool')).length, 10);
  await asUser(db, ME, 'update public.profiles set rate_rush_card_hidden = true where id = $1', [ME]);
  assertEquals((await asOwner<{ h: boolean }>(db, `select rate_rush_card_hidden h from public.profiles where id = '${ME}'`))[0]!.h, true);
});

Deno.test('crowd: IGDB until 5 other players rated it, then GamerCred; your own rating never counts', async () => {
  const db = await freshDb();
  await seedPool(db, 2);
  const crowd = async () =>
    (await asUser<{ crowd: number; crowd_count: number; source: string }>(db, ME, 'select crowd, crowd_count, source from public.rate_rush_crowd($1) where game_id = 1', [[1]]))[0]!;
  assertEquals(await crowd(), { crowd: 70, crowd_count: 100, source: 'igdb' });

  const users = Array.from({ length: 5 }, (_, i) => `00000000-0000-0000-0000-0000000001${String(i).padStart(2, '0')}`);
  await asOwner(db, `insert into auth.users (id) select unnest(array['${users.join("','")}']::uuid[])`);
  await asOwner(db, `insert into public.profiles (id, username) select u, 'p' || right(u::text, 3) from unnest(array['${users.join("','")}']::uuid[]) u`);
  await asUser(db, ME, `insert into public.game_ratings (user_id, game_id, rating, rating_input_scale, rating_input) values ($1, 1, 10, 'numeric', '10')`, [ME]);
  for (const u of users.slice(0, 4)) {
    await asUser(db, u, `insert into public.game_ratings (user_id, game_id, rating, rating_input_scale, rating_input) values ($1, 1, 90, 'numeric', '90')`, [u]);
  }
  assertEquals((await crowd()).source, 'igdb'); // 4 others + me: not yet
  await asUser(db, users[4]!, `insert into public.game_ratings (user_id, game_id, rating, rating_input_scale, rating_input) values ($1, 1, 80, 'numeric', '80')`, [users[4]]);
  assertEquals(await crowd(), { crowd: 88, crowd_count: 5, source: 'gamercred' });

  // Not in the pool or catalog and unrated: no crowd number.
  const [none] = await asUser<{ crowd: number | null; source: string | null }>(db, ME, 'select crowd, source from public.rate_rush_crowd($1)', [[777]]);
  assertEquals(none, { crowd: null, source: null });
});

Deno.test("friends' ratings: accepted friends only, with their newest published review", async () => {
  const db = await freshDb();
  await asOwner(db, `insert into public.friendships (user_id, friend_id, status) values ('${ME}', '${OTHER}', 'accepted'), ('${ME}', '${THIRD}', 'pending')`);
  for (const u of [OTHER, THIRD]) {
    await asUser(db, u, `insert into public.game_ratings (user_id, game_id, rating, rating_input_scale, rating_input) values ($1, 7, 60, 'numeric', '60')`, [u]);
  }
  await asOwner(db, `insert into public.reviews (user_id, game_id, rating, rating_input_scale, rating_input, status) values ('${OTHER}', 7, 60, 'numeric', '60', 'published')`);
  const rows = await asUser<{ user_id: string; game_id: number; review_id: string | null }>(db, ME, 'select user_id, game_id, review_id from public.rate_rush_friend_ratings($1)', [[7, 8]]);
  assertEquals(rows.length, 1);
  assertEquals(rows[0]!.user_id, OTHER);
  assertNotEquals(rows[0]!.review_id, null);
});
