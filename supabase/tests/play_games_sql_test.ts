/**
 * Migrations 000060 + 000061: rating history (with its privacy setting) and
 * the Play games Re-rate, Higher or Lower, Guess the Friend and Year Guess.
 *   cd supabase/tests && deno test -A
 */
import type { PGlite } from '@electric-sql/pglite';
import { assertEquals, assertNotEquals, assertRejects } from '@std/assert';

import { asOwner, asUser, freshDb, ME, OTHER, THIRD } from './_setup.ts';

const rateDirect = (db: PGlite, uid: string, gameId: number, score: number, input = String(score), scale = 'numeric') =>
  asOwner(db, `insert into public.game_ratings (user_id, game_id, rating, rating_input_scale, rating_input)
               values ('${uid}', ${gameId}, ${score}, '${scale}', '${input}')
               on conflict (user_id, game_id) do update
                 set rating = excluded.rating, rating_input_scale = excluded.rating_input_scale, rating_input = excluded.rating_input`);
const befriend = (db: PGlite, a: string, b: string) =>
  asOwner(db, `insert into public.friendships (user_id, friend_id, status) values ('${a}', '${b}', 'accepted')`);
const history = async (db: PGlite, viewer: string, uid: string, gameId?: number) =>
  (await asUser<{ game_id: number; rated_day: string; rating: number; rating_input: string }>(db, viewer,
    `select game_id, rated_day::text, rating, rating_input from public.rating_history
      where user_id = $1 ${gameId ? `and game_id = ${gameId}` : ''} order by game_id, rated_day`, [uid]))
    .map((h) => [Number(h.game_id), h.rated_day, h.rating, h.rating_input]);
/** Pretend an entry (and the rating) was made `days` ago. */
const age = (db: PGlite, uid: string, gameId: number, days: number) =>
  Promise.all([
    asOwner(db, `update public.rating_history set rated_day = rated_day - ${days}, rated_at = rated_at - interval '${days} days'
                  where user_id = '${uid}' and game_id = ${gameId}`),
  ]).then(() => asOwner(db, `alter table public.game_ratings disable trigger user`))
    .then(() => asOwner(db, `update public.game_ratings set updated_at = now() - interval '${days} days', created_at = now() - interval '${days} days'
                              where user_id = '${uid}' and game_id = ${gameId}`))
    .then(() => asOwner(db, `alter table public.game_ratings enable trigger user`));
const today = async (db: PGlite) => (await asOwner<{ d: string }>(db, `select ((now() at time zone 'utc')::date)::text d`))[0]!.d;

Deno.test('Rating history: one entry per day, Undo leaves no noise, removing keeps the past', async () => {
  const db = await freshDb();
  const d = await today(db);
  await rateDirect(db, ME, 1, 60, '3', 'stars');
  await rateDirect(db, ME, 1, 70, '3.5', 'stars');
  await rateDirect(db, ME, 1, 80, '4', 'stars'); // same day: one entry
  assertEquals(await history(db, ME, ME, 1), [[1, d, 80, '4']]);
  await asOwner(db, `update public.game_ratings set platform_id = 6 where user_id = '${ME}'`); // platform only
  assertEquals((await history(db, ME, ME, 1)).length, 1);

  await age(db, ME, 1, 40);
  const old = (await history(db, ME, ME, 1))[0]![1];
  await rateDirect(db, ME, 1, 50, 'C', 'tier'); // a new day: a new entry, as given
  assertEquals(await history(db, ME, ME, 1), [[1, old, 80, '4'], [1, d, 50, 'C']]);
  await rateDirect(db, ME, 1, 80, '4', 'stars'); // back to the score before today: today's entry goes
  assertEquals(await history(db, ME, ME, 1), [[1, old, 80, '4']]);
  await rateDirect(db, ME, 1, 30, '30');
  await asOwner(db, `delete from public.game_ratings where user_id = '${ME}' and game_id = 1`);
  assertEquals(await history(db, ME, ME, 1), [[1, old, 80, '4']]); // the past stays

  // Practice scores never reach the history.
  await asOwner(db, `insert into public.rate_rush_pool (game_id, rank) values (9, 1)`);
  await asUser(db, ME, 'update public.profiles set rate_rush_practice = true where id = $1', [ME]);
  const [round] = await asUser<{ r: { id: string } }>(db, ME, `select to_jsonb(public.rate_rush_start('numeric')) r`);
  await asUser(db, ME, `select public.rate_rush_answer($1, 9, 'rated', 40::smallint, 'numeric', '40', null)`, [round!.r.id]);
  assertEquals(await history(db, ME, ME, 9), []);

  // Nobody writes it directly.
  await assertRejects(() =>
    asUser(db, ME, `insert into public.rating_history (user_id, game_id, rated_day, rating, rating_input_scale, rating_input)
                    values ($1, 5, current_date, 50, 'numeric', '50')`, [ME]));

  // Changes and years.
  const [change] = await asUser<{ game_id: number; entries: number; first_rating: number; last_rating: number }>(db, ME,
    'select game_id, entries, first_rating, last_rating from public.rating_history_changes($1)', [ME]);
  assertEquals(change, undefined); // game 1 has one entry left
  await rateDirect(db, ME, 1, 20, '20');
  const [c2] = await asUser<{ game_id: number; entries: number; first_rating: number; last_rating: number }>(db, ME,
    'select game_id, entries, first_rating, last_rating from public.rating_history_changes($1)', [ME]);
  assertEquals([Number(c2!.game_id), c2!.entries, c2!.first_rating, c2!.last_rating], [1, 2, 80, 20]);
  const years = await asUser<{ ratings: number }>(db, ME, 'select ratings from public.rating_history_by_year($1)', [ME]);
  assertEquals(years.reduce((n, y) => n + y.ratings, 0), 2);
});

Deno.test('Rating history: private by default, then friends or everyone; blocked players never; follows merges', async () => {
  const db = await freshDb();
  await rateDirect(db, ME, 100, 70);
  await befriend(db, ME, OTHER);
  assertEquals((await history(db, ME, ME)).length, 1);
  assertEquals(await history(db, OTHER, ME), []); // private
  await asUser(db, ME, `update public.profiles set rating_history_visibility = 'friends' where id = $1`, [ME]);
  assertEquals((await history(db, OTHER, ME)).length, 1);
  assertEquals(await history(db, THIRD, ME), []);
  await asUser(db, ME, `update public.profiles set rating_history_visibility = 'public' where id = $1`, [ME]);
  assertEquals((await history(db, THIRD, ME)).length, 1);
  await asOwner(db, `insert into public.user_blocks (blocker_id, blocked_id) values ('${ME}', '${THIRD}')`);
  assertEquals(await history(db, THIRD, ME), []);
  await assertRejects(() => asUser(db, ME, `update public.profiles set rating_history_visibility = 'nobody' where id = $1`, [ME]));

  // A merge moves the history to the original.
  await asOwner(db, 'select public.merge_game_version(100, 200)');
  assertEquals((await history(db, ME, ME)).map((h) => h[0]), [200]);
});

Deno.test('Re-rate: ratings 30+ days old, old score kept on the answer (practice too), not dealt again for 30 days', async () => {
  const db = await freshDb();
  for (let g = 1; g <= 12; g++) {
    await rateDirect(db, ME, g, 60);
    if (g <= 10) await age(db, ME, g, 45);
  }
  const start = async () => {
    const [row] = await asUser<{ r: { id: string; kind: string; game_ids: number[] } | null }>(db, ME,
      `select to_jsonb(public.rate_rush_start_rerate('numeric')) r`);
    return row!.r && row!.r.id ? { ...row!.r, game_ids: row!.r.game_ids.map(Number) } : null;
  };
  const round = (await start())!;
  assertEquals(round.kind, 're_rate');
  assertEquals(round.game_ids.length, 10);
  assertEquals(round.game_ids.includes(11) || round.game_ids.includes(12), false); // rated today
  assertEquals((await start())!.id, round.id); // resumes

  const [a, b] = round.game_ids;
  await asUser(db, ME, `select public.rate_rush_answer($1, $2, 'rated', 90::smallint, 'numeric', '90', null)`, [round.id, a]);
  await asUser(db, ME, 'update public.profiles set rate_rush_practice = true where id = $1', [ME]);
  await asUser(db, ME, `select public.rate_rush_answer($1, $2, 'rated', 20::smallint, 'numeric', '20', null)`, [round.id, b]);
  const items = await asUser<{ game_id: number; rating: number; prev_rating: number; practice: boolean }>(db, ME,
    'select game_id, rating, prev_rating, practice from public.rate_rush_round_items where round_id = $1 order by answered_at', [round.id]);
  assertEquals(items.map((i) => [Number(i.game_id), i.rating, i.prev_rating, i.practice]), [[a, 90, 60, false], [b, 20, 60, true]]);
  const [saved] = await asOwner<{ rating: number }>(db, `select rating from public.game_ratings where user_id = '${ME}' and game_id = ${b}`);
  assertEquals(saved!.rating, 60); // practice: unchanged

  for (const g of round.game_ids.slice(2)) {
    await asUser(db, ME, `select public.rate_rush_answer($1, $2, 'kept')`, [round.id, g]);
  }
  // Every 30+ day rating was re-rated just now: nothing to deal.
  assertEquals(await start(), null);
  const [st] = await asUser<{ rerate_ready: number }>(db, ME, 'select rerate_ready from public.rate_rush_more_status()');
  assertEquals(st!.rerate_ready, 0);
});

Deno.test('Higher or Lower: right answers carry on, a wrong one ends the run; friends board', async () => {
  const db = await freshDb();
  // Crowd scores 10, 20 … 100 (IGDB's, nobody on GamerCred yet).
  await asOwner(db, `insert into public.rate_rush_pool (game_id, rank, igdb_rating, igdb_rating_count)
                     select g, g, g * 10, 100 from generate_series(1, 10) g`);
  await befriend(db, ME, OTHER);
  type Run = { id: string; current_game: number; current_crowd: number; next_game: number | null; score: number; ended_at: string | null };
  const start = async (uid = ME) => (await asUser<{ r: Run }>(db, uid, 'select to_jsonb(public.rate_rush_hol_start()) r'))[0]!.r;
  const guess = async (run: Run, higher: boolean, uid = ME) =>
    (await asUser<{ correct: boolean; revealed_crowd: number; run: Run }>(db, uid,
      'select correct, revealed_crowd, run from public.rate_rush_hol_guess($1, $2)', [run.id, higher]))[0]!;

  let run = await start();
  assertEquals((await start()).id, run.id); // resumes
  assertEquals(Number(run.current_crowd), Number(run.current_game) * 10);
  // Play right three times (the next game's crowd = its id × 10).
  for (let i = 0; i < 3; i++) {
    const higher = Number(run.next_game) > Number(run.current_game);
    const r = await guess(run, higher);
    assertEquals(r.correct, true);
    run = r.run;
  }
  assertEquals(run.score, 3);
  const wrong = await guess(run, Number(run.next_game) < Number(run.current_game));
  assertEquals([wrong.correct, wrong.run.score, wrong.run.ended_at !== null], [false, 3, true]);
  await assertRejects(() => guess(run, true)); // ended
  assertNotEquals((await start()).id, run.id); // a new run

  // OTHER scores 0; THIRD isn't a friend.
  const theirs = await start(OTHER);
  await guess(theirs, Number(theirs.next_game) < Number(theirs.current_game), OTHER);
  const board = await asUser<{ username: string; best_today: number; best_ever: number; is_me: boolean }>(db, ME,
    'select username, best_today, best_ever, is_me from public.rate_rush_hol_board()');
  assertEquals(board.map((b) => [b.is_me, b.best_today, b.best_ever]), [[true, 3, 3], [false, 0, 0]]);
  // Nobody writes runs directly (no update policy: the update touches nothing).
  await asUser(db, ME, 'update public.rate_rush_hol_runs set score = 99 where user_id = $1', [ME]);
  const [best] = await asOwner<{ s: number }>(db, `select max(score) s from public.rate_rush_hol_runs where user_id = '${ME}'`);
  assertEquals(best!.s, 3);
});

Deno.test('Guess the Friend: friends only, their current saved ratings, points by closeness', async () => {
  const db = await freshDb();
  await befriend(db, ME, OTHER);
  for (let g = 1; g <= 12; g++) await rateDirect(db, OTHER, g, g <= 6 ? 80 : 40, g <= 6 ? 'A' : 'C', 'tier');
  type FRound = { id: string; game_ids: number[]; finished_at: string | null };
  const start = async (friend: string) =>
    (await asUser<{ r: FRound | null }>(db, ME, 'select to_jsonb(public.rate_rush_friend_start($1)) r', [friend]))[0]!.r;
  await assertRejects(() => start(THIRD)); // not a friend
  await assertRejects(() => start(ME));
  const round = (await start(OTHER))!;
  const ids = round.game_ids.map(Number);
  assertEquals(ids.length, 10);
  assertEquals((await start(OTHER))!.id, round.id);

  const guess = (gameId: number, value: number) =>
    asUser<{ actual: number; actual_input: string; points: number }>(db, ME,
      'select actual, actual_input, points from public.rate_rush_friend_guess($1, $2, $3::smallint)', [round.id, gameId, value]);
  const first = ids[0]!;
  const [r1] = await guess(first, 80);
  const expected = first <= 6 ? [80, 'A', 100] : [40, 'C', 20];
  assertEquals([r1!.actual, r1!.actual_input, r1!.points], expected);
  await assertRejects(() => guess(first, 80)); // final
  await assertRejects(() => guess(ids[1]!, 55)); // ½-star steps only
  // A rating they removed scores 0.
  await asOwner(db, `delete from public.game_ratings where user_id = '${OTHER}' and game_id = ${ids[1]}`);
  const [r2] = await guess(ids[1]!, 50);
  assertEquals([r2!.actual, r2!.points], [null, 0]);
  for (const g of ids.slice(2)) await guess(g, 60);
  const [done] = await asUser<{ finished_at: string | null }>(db, ME, 'select finished_at from public.rate_rush_friend_rounds where id = $1', [round.id]);
  assertNotEquals(done!.finished_at, null);
  // Next round prefers games not guessed yet.
  const next = (await start(OTHER))!;
  assertEquals(next.game_ids.map(Number).filter((g) => !ids.includes(g)).length >= 1, true);
  // OTHER can't see ME's guesses about them.
  assertEquals((await asUser(db, OTHER, 'select * from public.rate_rush_friend_guesses')).length, 0);
});

Deno.test('Year Guess: year and generation rounds, scored by closeness', async () => {
  const db = await freshDb();
  // 1–6: NES (Gen 3), released 1985 + id; 7–12: PS4 (Gen 8), released 2013 + id - 6.
  await asOwner(db, `insert into public.games (igdb_id, name, release_year, launch_platform_ids, release_platform_ids)
                     select g, 'Game ' || g,
                            case when g <= 6 then 1985 + g else 2007 + g end,
                            case when g <= 6 then '{18}'::bigint[] else '{48}'::bigint[] end,
                            case when g <= 6 then '{18}'::bigint[] else '{48}'::bigint[] end
                       from generate_series(1, 12) g`);
  await asOwner(db, `insert into public.rate_rush_pool (game_id, rank) select g, g from generate_series(1, 12) g`);
  type YRound = { id: string; mode: string; game_ids: number[] };
  const start = async (mode: string) =>
    (await asUser<{ r: YRound | null }>(db, ME, 'select to_jsonb(public.rate_rush_year_start($1)) r', [mode]))[0]!.r;
  const guess = (round: YRound, gameId: number, value: string) =>
    asUser<{ actual: string; points: number }>(db, ME, 'select actual, points from public.rate_rush_year_guess($1, $2, $3)', [round.id, gameId, value]);

  const year = (await start('year'))!;
  const g = Number(year.game_ids[0]);
  const actual = g <= 6 ? 1985 + g : 2007 + g;
  const [y1] = await guess(year, g, String(actual + 2));
  assertEquals([y1!.actual, y1!.points], [String(actual), 60]);
  await assertRejects(() => guess(year, Number(year.game_ids[1]), 'soon'));

  const gen = (await start('generation'))!;
  const h = Number(gen.game_ids[0]);
  const [g1] = await guess(gen, h, h <= 6 ? '4' : '8');
  assertEquals([g1!.actual, g1!.points], h <= 6 ? ['3', 50] : ['8', 100]);
  const [g2] = await guess(gen, Number(gen.game_ids[1]), 'pc');
  assertEquals(g2!.points, 0);
  await assertRejects(() => asUser(db, ME, 'select public.rate_rush_year_start($1)', ['decade']));
});
