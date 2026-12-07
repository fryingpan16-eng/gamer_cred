/**
 * Migration 000059: Rate Rush practice mode. Practice scores stay in the
 * round (never game_ratings) but count everywhere inside Rate Rush.
 *   cd supabase/tests && deno test -A
 */
import type { PGlite } from '@electric-sql/pglite';
import { assertEquals, assertRejects } from '@std/assert';

import { asOwner, asUser, freshDb, ME, OTHER, THIRD } from './_setup.ts';

type Round = { id: string; game: string; kind: string; game_ids: number[]; finished_at: string | null };

const call = async (db: PGlite, uid: string, sql: string, params: unknown[] = []): Promise<Round | null> => {
  const [row] = await asUser<{ r: Round | null }>(db, uid, `select to_jsonb(${sql}) r`, params);
  const r = row!.r;
  return r && r.id ? { ...r, game_ids: r.game_ids.map(Number) } : null;
};
const seedPool = (db: PGlite, from: number, to: number) =>
  asOwner(db, `insert into public.rate_rush_pool (game_id, rank, igdb_rating, igdb_rating_count)
               select g, g, 70, 100 from generate_series(${from}, ${to}) g`);
const startQuick = (db: PGlite, uid: string, game = 'numeric') => call(db, uid, 'public.rate_rush_start($1)', [game]);
const rate = (db: PGlite, uid: string, round: Round, gameId: number, score = 40) =>
  asUser(db, uid, `select public.rate_rush_answer($1, $2, 'rated', $3::smallint, 'numeric', $4, null)`, [round.id, gameId, score, String(score)]);
const answer = (db: PGlite, uid: string, round: Round, gameId: number, outcome: string) =>
  asUser(db, uid, `select public.rate_rush_answer($1, $2, $3)`, [round.id, gameId, outcome]);
const undo = (db: PGlite, uid: string, round: Round) => asUser(db, uid, 'select public.rate_rush_undo($1)', [round.id]);
const practice = (db: PGlite, uid: string, on: boolean) =>
  asUser(db, uid, 'update public.profiles set rate_rush_practice = $1 where id = $2', [on, uid]);
const saved = async (db: PGlite, uid: string) =>
  (await asOwner<{ game_id: number; rating: number }>(db, `select game_id, rating from public.game_ratings where user_id = '${uid}' order by game_id`))
    .map((r) => [Number(r.game_id), r.rating]);
const befriend = (db: PGlite, a: string, b: string) =>
  asOwner(db, `insert into public.friendships (user_id, friend_id, status) values ('${a}', '${b}', 'accepted')`);

Deno.test('Practice: scores stay in the round, never in game_ratings; the mode is per answer; Undo touches nothing else', async () => {
  const db = await freshDb();
  await seedPool(db, 1, 30);
  await practice(db, ME, true);

  const round = (await startQuick(db, ME))!;
  const [a, b, c, d] = round.game_ids;
  await rate(db, ME, round, a!, 40);
  await rate(db, ME, round, a!, 45); // changing a practice score keeps it practice
  assertEquals(await saved(db, ME), []);

  // Switching practice off mid-round: new answers are saved, the earlier one stays practice.
  await practice(db, ME, false);
  await rate(db, ME, round, b!, 60);
  await rate(db, ME, round, a!, 50);
  assertEquals(await saved(db, ME), [[b!, 60]]);
  const items = await asUser<{ game_id: number; rating: number; practice: boolean }>(db, ME,
    'select game_id, rating, practice from public.rate_rush_round_items where round_id = $1', [round.id]);
  const byGame = new Map(items.map((i) => [Number(i.game_id), [i.rating, i.practice]]));
  assertEquals([byGame.get(a!), byGame.get(b!)], [[50, true], [60, false]]);
  // An answer's mode can't be flipped afterwards.
  await asUser(db, ME, 'update public.rate_rush_round_items set practice = false where round_id = $1 and game_id = $2', [round.id, a]);
  assertEquals((await asOwner<{ practice: boolean }>(db, `select practice from public.rate_rush_round_items where game_id = ${a}`))[0]!.practice, true);

  // Undo (latest first: c, then a, then b): practice ones leave game_ratings alone.
  await practice(db, ME, true);
  await rateDirect(db, ME, c!, 90); // a rating you already had…
  await rate(db, ME, round, c!, 10); // …practice-rated: your rating stays 90
  assertEquals(await saved(db, ME), [[b!, 60], [c!, 90]].sort((x, y) => x[0]! - y[0]!));
  await undo(db, ME, round); // c (practice)
  await undo(db, ME, round); // a (practice)
  assertEquals(await saved(db, ME), [[b!, 60], [c!, 90]].sort((x, y) => x[0]! - y[0]!));
  await undo(db, ME, round); // b was saved: removed
  assertEquals(await saved(db, ME), [[c!, 90]]);

  // Keep still needs a saved rating; Want to play adds to the Backlog in practice too.
  await assertRejects(() => answer(db, ME, round, d!, 'kept'));
  await answer(db, ME, round, d!, 'backlog');
  const [bl] = await asOwner<{ n: number }>(db, `select count(*)::int n from public.game_backlog where user_id = '${ME}' and game_id = ${d}`);
  assertEquals(bl!.n, 1);
});

const rateDirect = (db: PGlite, uid: string, gameId: number, score: number) =>
  asOwner(db, `insert into public.game_ratings (user_id, game_id, rating, rating_input_scale, rating_input)
               values ('${uid}', ${gameId}, ${score}, 'numeric', '${score}')
               on conflict (user_id, game_id) do update set rating = excluded.rating, rating_input = excluded.rating_input`);

Deno.test('Practice: practice-rated games are not dealt again; the crowd ignores practice scores', async () => {
  const db = await freshDb();
  await seedPool(db, 1, 20);
  await practice(db, ME, true);
  const first = (await startQuick(db, ME))!;
  for (const g of first.game_ids) await rate(db, ME, first, g, 10);
  const second = (await startQuick(db, ME))!;
  assertEquals(second.game_ids.filter((g) => first.game_ids.includes(g)), []);
  for (const g of second.game_ids) await rate(db, ME, second, g, 10);
  assertEquals(await startQuick(db, ME), null); // the pool is used up

  // Five other players rate game 1 at 80; ME's practice 10 isn't in the crowd.
  for (let i = 0; i < 5; i++) {
    const uid = `00000000-0000-0000-0000-0000000001${i}0`;
    await asOwner(db, `insert into auth.users (id) values ('${uid}')`);
    await asOwner(db, `insert into public.profiles (id, username) values ('${uid}', 'crowd${i}')`);
    await rateDirect(db, uid, 1, 80);
  }
  const [crowd] = await asUser<{ crowd: number; source: string }>(db, OTHER, 'select crowd, source from public.rate_rush_crowd(array[1]::bigint[])');
  assertEquals([Number(crowd!.crowd), crowd!.source], [80, 'gamercred']);
});

Deno.test('Practice: challenge side by side and community game results show practice scores', async () => {
  const db = await freshDb();
  await seedPool(db, 1, 20);
  await befriend(db, ME, OTHER);
  await practice(db, ME, true);
  const round = (await startQuick(db, ME))!;
  for (const g of round.game_ids) await rate(db, ME, round, g, 30);
  await asUser(db, ME, 'select public.rate_rush_send_challenge($1, $2::uuid[])', [round.id, [OTHER]]);
  const [challenge] = await asUser<{ id: string }>(db, OTHER, 'select id from public.rate_rush_challenges');
  const theirs = (await call(db, OTHER, 'public.rate_rush_start_challenge($1)', [challenge!.id]))!;
  for (const g of theirs.game_ids) await rate(db, OTHER, theirs, g, 70);
  const scores = await asUser<{ from_rating: number; to_rating: number }>(db, OTHER,
    'select from_rating, to_rating from public.rate_rush_challenge_scores($1)', [challenge!.id]);
  assertEquals(scores.length, 10);
  assertEquals(scores.every((s) => s.from_rating === 30 && s.to_rating === 70), true);
  assertEquals((await asUser(db, THIRD, 'select * from public.rate_rush_challenge_scores($1)', [challenge!.id])).length, 0);
  await asOwner(db, `insert into public.user_blocks (blocker_id, blocked_id) values ('${OTHER}', '${ME}')`);
  assertEquals((await asUser(db, OTHER, 'select * from public.rate_rush_challenge_scores($1)', [challenge!.id])).length, 0);
  await asOwner(db, `delete from public.user_blocks`);

  // A list by OTHER: OTHER (the creator) and ME both play it in practice.
  const [list] = await asUser<{ id: string }>(db, OTHER,
    `insert into public.lists (user_id, title, is_public, rate_rush_game) values ($1, 'Practice list', true, 'numeric') returning id`, [OTHER]);
  await asOwner(db, `insert into public.list_items (list_id, game_id, position) select '${list!.id}', g, g - 100 from generate_series(101, 105) g`);
  await practice(db, OTHER, true);
  const playList = async (uid: string, score: number) => {
    const r = (await call(db, uid, 'public.rate_rush_start_list($1)', [list!.id]))!;
    for (const g of r.game_ids) await rate(db, uid, r, g, score);
  };
  await playList(OTHER, 90);
  await playList(ME, 50);
  assertEquals(await saved(db, ME), []);
  const results = await asUser<{ players: number; average: string; creator_rating: number }>(db, ME,
    'select players, average, creator_rating from public.rate_rush_list_results($1)', [list!.id]);
  assertEquals(results.map((r) => [r.players, Number(r.average), r.creator_rating]), Array(5).fill([2, 70, 90]));
  const people = await asUser<{ is_creator: boolean; rating: number }>(db, ME,
    'select is_creator, rating from public.rate_rush_list_people($1)', [list!.id]);
  assertEquals(people.length, 5);
  assertEquals(people.every((p) => p.is_creator && p.rating === 90), true);
});

Deno.test('Practice: badges count practice scores (Century, Harsh Critic)', async () => {
  const db = await freshDb();
  await seedPool(db, 1, 110);
  await practice(db, ME, true);
  for (let i = 0; i < 10; i++) {
    const round = (await startQuick(db, ME))!;
    for (const g of round.game_ids) await rate(db, ME, round, g, 20);
  }
  assertEquals(await saved(db, ME), []);
  const badges = (await asUser<{ badge: string }>(db, ME, 'select badge from public.rate_rush_badges where user_id = $1 order by badge', [ME]))
    .map((b) => b.badge);
  assertEquals(badges, ['century', 'harsh_critic']);
});
