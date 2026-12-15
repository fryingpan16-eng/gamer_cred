/**
 * Migration 000070: the tier games (Tier Drop, Odd Tier Out, Tier Ladder).
 *   cd supabase/tests && deno test -A
 */
import type { PGlite } from '@electric-sql/pglite';
import { assert, assertEquals, assertNotEquals, assertRejects } from '@std/assert';

import { asOwner, asUser, freshDb, ME, OTHER, setGuest, THIRD } from './_setup.ts';

type Board = {
  id: string;
  kind: string;
  day: string;
  game_ids: number[];
  placements: number[] | null;
  tiers: number[] | null;
  crowds: number[] | null;
  points: number[] | null;
  score: number;
  finished_at: string | null;
};
type GameRef = { id: number; name: string };
type Q = { games?: GameRef[]; choices?: (number | string)[]; from?: GameRef; game?: GameRef; from_tier?: number; from_crowd?: number };
type Round = { id: string; kind: string; questions: Q[] };
type Key = { answers: (number | string)[]; tier: number; odd_tier?: number; crowd?: number };

/** 300 pool games (rank = id), IGDB scores 30–99 across every tier. */
async function seed(db: PGlite) {
  await asOwner(db, `insert into public.games (igdb_id, name, entry_type) select g, 'Game ' || g, 'game' from generate_series(1, 300) g`);
  await asOwner(db, `insert into public.rate_rush_pool (game_id, rank, igdb_rating, igdb_rating_count)
                     select g, g, 30 + (g * 7) % 70, 100 from generate_series(1, 300) g`);
}

const rank = (score: number) => (score >= 96 ? 7 : score >= 90 ? 6 : score >= 80 ? 5 : score >= 70 ? 4 : score >= 60 ? 3 : score >= 50 ? 2 : 1);
const nums = (a: (number | string)[] | null) => (a ?? []).map(Number);

const startBoard = async (db: PGlite, uid: string, kind: string) =>
  (await asUser<{ b: Board | null }>(db, uid, `select to_jsonb(public.tier_drop_start($1)) b`, [kind]))[0]!.b;
const submit = async (db: PGlite, uid: string, id: string, placements: number[]) =>
  (await asUser<{ b: Board }>(db, uid, `select to_jsonb(public.tier_drop_submit($1, $2::smallint[])) b`, [id, placements]))[0]!.b;
const keysOf = async (db: PGlite, id: string) =>
  nums((await asOwner<{ tiers: number[] }>(db, `select tiers from private.tier_drop_keys where board_id = '${id}'`))[0]!.tiers);
const secretIds = async (db: PGlite) =>
  nums((await asUser<{ ids: number[] }>(db, ME, `select coalesce((select game_ids from public.rate_rush_daily), '{}') || coalesce((select game_ids from public.tier_drop_daily), '{}') as ids`))[0]!.ids);

Deno.test('Tier crowd (000070): the pool in one pass gives the same tiers as rate_rush_crowd_tier, most rated included', async () => {
  const db = await freshDb({ through: 70 });
  await seed(db);
  const users = Array.from({ length: 10 }, (_, i) => `00000000-0000-0000-0000-0000000003${String(i).padStart(2, '0')}`);
  await asOwner(db, `insert into auth.users (id) select unnest(array['${users.join("','")}']::uuid[])`);
  await asOwner(db, `insert into public.profiles (id, username) select u, 'p' || right(u::text, 3) from unnest(array['${users.join("','")}']::uuid[]) u`);
  // Game 1: six S and four F: average 76 (B), most rated S.
  for (const [i, u] of users.entries()) {
    const score = i < 6 ? 100 : 40;
    await asOwner(db, `insert into public.game_ratings (user_id, game_id, rating, rating_input_scale, rating_input) values ('${u}', 1, ${score}, 'numeric', '${score}')`);
  }
  const rows = await asOwner<{ game_id: number; crowd: number; tier: number; expected: number }>(
    db,
    `select c.game_id, c.crowd, c.tier, private.rate_rush_crowd_tier(c.game_id, c.crowd) as expected from private.tier_crowd(500) c`,
  );
  assertEquals(rows.length, 300);
  for (const r of rows) assertEquals(r.tier, r.expected, `game ${r.game_id}`);
  const one = rows.find((r) => Number(r.game_id) === 1)!;
  assertEquals([one.crowd, one.tier], [76, 7]);
});

Deno.test('Tier Drop (000070): one Daily for everyone, answers hidden until placed, scored 100 / 40 / 0, friends board after', async () => {
  const db = await freshDb({ through: 70 });
  assertEquals(await startBoard(db, ME, 'daily'), null); // no pool yet
  await seed(db);
  await assertRejects(() => startBoard(db, ME, 'weekly'), Error, 'Unknown board');

  const mine = (await startBoard(db, ME, 'daily'))!;
  assertEquals(mine.game_ids.length, 8);
  assertEquals([mine.tiers, mine.crowds, mine.placements], [null, null, null]); // nothing given away
  assertEquals((await startBoard(db, ME, 'daily'))!.id, mine.id);
  const theirs = (await startBoard(db, OTHER, 'daily'))!;
  assertEquals(nums(theirs.game_ids), nums(mine.game_ids)); // the same board for everyone
  // Never one of today's Guess the Crowd games.
  const rr = nums((await asUser<{ ids: number[] }>(db, ME, 'select game_ids as ids from public.rate_rush_daily'))[0]!.ids);
  assert(nums(mine.game_ids).every((g) => !rr.includes(g)));
  // The keys are the crowd's tiers.
  const keys = await keysOf(db, mine.id);
  const crowd = await asOwner<{ game_id: number; tier: number }>(db, `select game_id, tier from private.tier_crowd(400)`);
  assertEquals(keys, nums(mine.game_ids).map((g) => crowd.find((c) => Number(c.game_id) === g)!.tier));
  // Spread over at least four tiers (the seed has all seven).
  assert(new Set(keys).size >= 4);

  // Nobody reads the keys, or anyone else's board.
  await assertRejects(() => asUser(db, ME, 'select * from private.tier_drop_keys'));
  await assertRejects(() => asUser(db, ME, 'select * from private.tier_drop_daily_keys'));
  assertEquals((await asUser(db, ME, 'select id from public.tier_drop_boards')).length, 1);
  await assertRejects(() => submit(db, OTHER, mine.id, keys), Error, "isn't yours");

  // Friends' scores only once you've placed yours.
  await asOwner(db, `insert into public.friendships (user_id, friend_id, status) values ('${ME}', '${OTHER}', 'accepted')`);
  assertEquals((await asUser(db, ME, 'select * from public.tier_drop_daily_board()')).length, 0);

  await assertRejects(() => submit(db, ME, mine.id, keys.slice(0, 7)), Error, 'every game');
  await assertRejects(() => submit(db, ME, mine.id, [...keys.slice(0, 7), 8]), Error, 'every game');
  // Spot on for all but two: one a tier off, one far off.
  const placed = [...keys];
  placed[0] = keys[0]! === 7 ? 6 : keys[0]! + 1;
  placed[1] = keys[1]! <= 4 ? keys[1]! + 3 : keys[1]! - 3;
  const done = await submit(db, ME, mine.id, placed);
  assertEquals(nums(done.points), [40, 0, 100, 100, 100, 100, 100, 100]);
  assertEquals(done.score, 640);
  assertEquals(nums(done.tiers), keys);
  await assertRejects(() => submit(db, ME, mine.id, keys), Error, 'already placed');

  await submit(db, OTHER, theirs.id, keys);
  const board = await asUser<{ username: string; score: number; is_me: boolean }>(db, ME, 'select username, score, is_me from public.tier_drop_daily_board()');
  assertEquals(board.map((b) => b.score), [800, 640]);
  // Strangers aren't on it.
  await startBoard(db, THIRD, 'daily').then((b) => submit(db, THIRD, b!.id, keys));
  assertEquals((await asUser(db, ME, 'select * from public.tier_drop_daily_board()')).length, 2);

  const status = (await asUser<{ daily_done: boolean; daily_score: number }>(db, ME, 'select * from public.tier_drop_status()'))[0]!;
  assertEquals([status.daily_done, status.daily_score], [true, 640]);

  // Guests can't play.
  await setGuest(db, true);
  await assertRejects(() => startBoard(db, ME, 'practice'), Error, 'Sign up');
  await setGuest(db, false);
});

Deno.test('Tier Drop practice (000070): one open board, never today\'s Daily games, no answers until placed', async () => {
  const db = await freshDb({ through: 70 });
  await seed(db);
  const p = (await startBoard(db, ME, 'practice'))!;
  assertEquals(p.kind, 'practice');
  assertEquals((await startBoard(db, ME, 'practice'))!.id, p.id);
  const secret = await secretIds(db);
  assertEquals(secret.length, 18); // both Dailies were made first
  assert(nums(p.game_ids).every((g) => !secret.includes(g)));
  const keys = await keysOf(db, p.id);
  assertEquals((await submit(db, ME, p.id, keys)).score, 800);
  const next = (await startBoard(db, ME, 'practice'))!;
  assertNotEquals(next.id, p.id);
  // Last week's practice games are kept out while there are others.
  assert(nums(next.game_ids).every((g) => !nums(p.game_ids).includes(g)));
  const status = (await asUser<{ practice_best: number; practice_played: number; practice_open: boolean }>(db, ME, 'select * from public.tier_drop_status()'))[0]!;
  assertEquals([status.practice_best, status.practice_played, status.practice_open], [800, 1, true]);
});

const startQuiz = async (db: PGlite, uid: string, kind: string) =>
  (await asUser<{ r: Round | null }>(db, uid, `select to_jsonb(public.quiz_start($1)) r`, [kind]))[0]!.r;
const answer = async (db: PGlite, uid: string, roundId: string, q: number, value: unknown) =>
  (await asUser<{ r: { correct: boolean; points: number; reveal: Key } }>(db, uid, `select to_jsonb(public.quiz_answer($1, $2, $3::jsonb)) r`, [
    roundId,
    q,
    JSON.stringify(value),
  ]))[0]!.r;
const keyOf = async (db: PGlite, roundId: string, q: number) =>
  (await asOwner<{ key: Key }>(db, `select key from private.quiz_keys where round_id = '${roundId}' and q = ${q}`))[0]!.key;
const tierOf = async (db: PGlite) => {
  const rows = await asOwner<{ game_id: number; tier: number }>(db, `select game_id, tier from private.tier_crowd(500)`);
  return new Map(rows.map((r) => [Number(r.game_id), r.tier]));
};

Deno.test('Odd Tier Out (000070): three share a crowd tier; 2+ tiers away early, one tier late; scored as a pick', async () => {
  const db = await freshDb({ through: 70 });
  await seed(db);
  const round = (await startQuiz(db, ME, 'odd_tier'))!;
  assertEquals(round.questions.length, 10);
  const tiers = await tierOf(db);
  const secret = await secretIds(db);
  const seen = new Set<number>();
  for (const [i, q] of round.questions.entries()) {
    const ids = q.games!.map((g) => Number(g.id));
    assertEquals(ids.length, 4);
    assertEquals(nums(q.choices!).sort(), [...ids].sort());
    for (const id of ids) {
      assert(!secret.includes(id), 'no Daily games');
      assert(!seen.has(id), 'no game twice in a round');
      seen.add(id);
    }
    const key = await keyOf(db, round.id, i);
    const odd = Number(key.answers[0]);
    const three = ids.filter((id) => id !== odd);
    assert(three.every((id) => tiers.get(id) === key.tier));
    assertEquals(tiers.get(odd), key.odd_tier);
    const gap = Math.abs(key.odd_tier! - key.tier);
    if (i < 5) assert(gap >= 2, `q${i} gap ${gap}`);
    else assertEquals(gap, 1, `q${i}`);
  }
  const k0 = await keyOf(db, round.id, 0);
  const right = await answer(db, ME, round.id, 0, Number(k0.answers[0]));
  assertEquals([right.correct, right.points, right.reveal.tier], [true, 100, k0.tier]);
  const k1 = await keyOf(db, round.id, 1);
  const notOdd = round.questions[1]!.games!.map((g) => Number(g.id)).find((id) => id !== Number(k1.answers[0]))!;
  assertEquals((await answer(db, ME, round.id, 1, notOdd)).points, 0);
  await assertRejects(() => answer(db, ME, round.id, 2, 999999), Error, 'Pick one of the choices');
});

Deno.test('Tier Ladder (000070): a chain of 10, only the first starting tier shown, Higher / Same / Lower by crowd tier', async () => {
  const db = await freshDb({ through: 70 });
  await seed(db);
  const round = (await startQuiz(db, ME, 'ladder'))!;
  assertEquals(round.questions.length, 10);
  const tiers = await tierOf(db);
  const q0 = round.questions[0]!;
  assertEquals(q0.from_tier, tiers.get(Number(q0.from!.id)));
  const rels = new Set<string>();
  for (const [i, q] of round.questions.entries()) {
    assertEquals(q.choices, ['higher', 'same', 'lower']);
    if (i > 0) {
      assertEquals(Number(q.from!.id), Number(round.questions[i - 1]!.game!.id)); // the chain
      assertEquals(q.from_tier, undefined); // never shown ahead
    }
    const key = await keyOf(db, round.id, i);
    const before = tiers.get(Number(q.from!.id))!;
    const after = tiers.get(Number(q.game!.id))!;
    assertEquals(key.answers, [after > before ? 'higher' : after < before ? 'lower' : 'same']);
    assertEquals(key.tier, after);
    rels.add(String(key.answers[0]));
  }
  const k0 = await keyOf(db, round.id, 0);
  const res = await answer(db, ME, round.id, 0, k0.answers[0]);
  assertEquals([res.points, res.reveal.tier], [100, k0.tier]);
  const k1 = await keyOf(db, round.id, 1);
  const wrong = ['higher', 'same', 'lower'].find((r) => r !== k1.answers[0])!;
  assertEquals((await answer(db, ME, round.id, 1, wrong)).points, 0);
  await assertRejects(() => answer(db, ME, round.id, 2, 'sideways'), Error, 'Pick one of the choices');
  // The status tiles know the new kinds.
  const kinds = (await asUser<{ kind: string }>(db, ME, 'select kind from public.quiz_status()')).map((r) => r.kind);
  assert(kinds.includes('odd_tier') && kinds.includes('ladder'));
});
