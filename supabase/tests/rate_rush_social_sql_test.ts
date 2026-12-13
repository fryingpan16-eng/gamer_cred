/**
 * Migration 000056: Rate Rush phase 2 — the Daily Round, Guess the Crowd,
 * themed rounds, challenges, taste twins and Share to Friends.
 *   cd supabase/tests && deno test -A
 */
import type { PGlite } from '@electric-sql/pglite';
import { assertEquals, assertNotEquals, assertRejects } from '@std/assert';

import { asOwner, asUser, freshDb, ME, OTHER, THIRD } from './_setup.ts';

type Round = { id: string; game: string; kind: string; game_ids: number[]; finished_at: string | null; challenge_id: string | null };

/** Pool games 1..n (rank = id), IGDB score 70 from 100 ratings. */
const seedPool = (db: PGlite, n: number) =>
  asOwner(db, `insert into public.rate_rush_pool (game_id, rank, igdb_rating, igdb_rating_count)
               select g, g, 70, 100 from generate_series(1, ${n}) g`);

const call = async (db: PGlite, uid: string, sql: string, params: unknown[] = []): Promise<Round | null> => {
  const [row] = await asUser<{ r: Round | null }>(db, uid, `select to_jsonb(${sql}) r`, params);
  const r = row!.r;
  return r && r.id ? { ...r, game_ids: r.game_ids.map(Number) } : null;
};
const startQuick = (db: PGlite, uid: string, game = 'stars') => call(db, uid, 'public.rate_rush_start($1)', [game]);
const startDaily = (db: PGlite, uid: string, game = 'stars') => call(db, uid, 'public.rate_rush_start_daily($1)', [game]);
const startTheme = (db: PGlite, uid: string, theme: string, game = 'stars') =>
  call(db, uid, 'public.rate_rush_start_theme($1, $2)', [game, theme]);
const startChallenge = (db: PGlite, uid: string, id: string) => call(db, uid, 'public.rate_rush_start_challenge($1)', [id]);

const STARS: Record<string, [number, string]> = { stars: [80, '4'], tier: [80, 'A'], numeric: [80, '80'] };
const rate = (db: PGlite, uid: string, round: Round, gameId: number, score?: [number, string]) => {
  const [value, input] = score ?? STARS[round.game]!;
  return asUser(db, uid, `select public.rate_rush_answer($1, $2, 'rated', $3::smallint, $4::public.rating_scale, $5, null)`, [
    round.id,
    gameId,
    value,
    round.game,
    input,
  ]);
};
const keep = (db: PGlite, uid: string, round: Round, gameId: number) =>
  asUser(db, uid, `select public.rate_rush_answer($1, $2, 'kept')`, [round.id, gameId]);
const finish = async (db: PGlite, uid: string, round: Round) => {
  for (const g of round.game_ids) await rate(db, uid, round, g);
};
const rateDirect = (db: PGlite, uid: string, gameId: number, score: number) =>
  asUser(db, uid, `insert into public.game_ratings (user_id, game_id, rating, rating_input_scale, rating_input) values ($1, $2, $3, 'numeric', $4)
                   on conflict (user_id, game_id) do update set rating = excluded.rating, rating_input = excluded.rating_input`, [
    uid,
    gameId,
    score,
    String(score),
  ]);
const befriend = (db: PGlite, a: string, b: string, status = 'accepted') =>
  asOwner(db, `insert into public.friendships (user_id, friend_id, status) values ('${a}', '${b}', '${status}')`);

Deno.test('Daily Round: one set for everyone, played once in any game; rated games can be kept', async () => {
  const db = await freshDb();
  await seedPool(db, 30);
  const mine = (await startDaily(db, ME, 'stars'))!;
  assertEquals(mine.kind, 'daily');
  assertEquals(mine.game_ids.length, 10);
  // The same set for everyone, and the same round again in another game.
  const theirs = (await startDaily(db, OTHER, 'tier'))!;
  assertEquals(theirs.game_ids, mine.game_ids);
  const again = (await startDaily(db, ME, 'numeric'))!;
  assertEquals([again.id, again.game], [mine.id, 'stars']);

  // You can't make your own "daily" with other games, or one for another day.
  await assertRejects(() =>
    asUser(db, ME, `insert into public.rate_rush_rounds (user_id, game, game_ids, kind, daily_day)
                    values ($1, 'tier', '{1}', 'daily', public.rate_rush_today() - 1)`, [ME]),
  );

  // A game rated before: Keep it (no change), or pick a new score.
  const [a, b] = mine.game_ids as [number, number];
  await rateDirect(db, ME, a, 55);
  await rateDirect(db, ME, b, 45);
  await keep(db, ME, mine, a);
  await assertRejects(() => keep(db, ME, mine, mine.game_ids[2]!)); // nothing to keep
  await rate(db, ME, mine, b);
  const ratings = await asOwner<{ game_id: number; rating: number }>(db,
    `select game_id, rating from public.game_ratings where user_id = '${ME}' order by game_id`);
  assertEquals(new Map(ratings.map((r) => [Number(r.game_id), r.rating])).get(a), 55);
  assertEquals(new Map(ratings.map((r) => [Number(r.game_id), r.rating])).get(b), 80);
  const [kept] = await asUser<{ outcome: string; rating: number }>(db, ME,
    'select outcome, rating from public.rate_rush_round_items where round_id = $1 and game_id = $2', [mine.id, a]);
  assertEquals(kept, { outcome: 'kept', rating: 55 });
  // Undo the new score: back to 45. Undo Keep: the rating stays.
  await asUser(db, ME, 'select public.rate_rush_undo($1)', [mine.id]);
  await asUser(db, ME, 'select public.rate_rush_undo($1)', [mine.id]);
  const after = await asOwner<{ game_id: number; rating: number }>(db,
    `select game_id, rating from public.game_ratings where user_id = '${ME}' order by game_id`);
  assertEquals(after.map((r) => r.rating).sort(), [45, 55]);

  // Quick rounds don't wait on the daily's games.
  const quick = (await startQuick(db, ME))!;
  assertEquals(quick.kind, 'quick');
});

Deno.test('Guess the Crowd: hidden target, scored by the server, one go each; the board shows friends after you play', async () => {
  const db = await freshDb();
  await seedPool(db, 30);
  await befriend(db, ME, OTHER);
  await befriend(db, ME, THIRD, 'pending');
  const [daily] = await asUser<{ day: string; game_ids: number[] }>(db, ME, 'select day, game_ids from public.rate_rush_daily_today()');
  const ids = daily!.game_ids.map(Number);
  // Targets are frozen: a rating made after the set doesn't move them.
  await rateDirect(db, THIRD, ids[0]!, 10);

  assertEquals((await asUser(db, ME, 'select * from public.rate_rush_daily_targets')).length, 0);
  const guess = async (uid: string, gameId: number, value: number) =>
    (await asUser<{ points: number; crowd: number; source: string }>(db, uid,
      'select points, crowd, source from public.rate_rush_guess($1, $2::smallint)', [gameId, value]))[0]!;
  assertEquals(await guess(ME, ids[0]!, 60), { points: 80, crowd: 70, source: 'igdb' }); // 10 off → 80
  assertEquals((await asUser(db, ME, 'select * from public.rate_rush_daily_targets')).length, 1); // only that one
  await assertRejects(() => guess(ME, ids[0]!, 70)); // final
  await assertRejects(() => guess(ME, 999, 70)); // not today's
  await assertRejects(() => guess(ME, ids[1]!, 65)); // half steps only
  // Points are the server's.
  await asUser(db, ME, `insert into public.rate_rush_guesses (user_id, day, game_id, guess, points)
                        values ($1, public.rate_rush_today(), $2, 100, 100)`, [ME, ids[1]]);
  const [row] = await asUser<{ points: number }>(db, ME, 'select points from public.rate_rush_guesses where game_id = $1', [ids[1]]);
  assertEquals(row!.points, 40); // 30 off

  const board = (uid: string) =>
    asUser<{ user_id: string; points: number; guessed: number; is_me: boolean }>(db, uid, 'select * from public.rate_rush_daily_board()');
  assertEquals(await board(ME), []); // not until you've played
  for (const id of ids.slice(2)) await guess(ME, id, 70);
  for (const id of ids) await guess(OTHER, id, 70);
  for (const id of ids) await guess(THIRD, id, 70);
  const rows = await board(ME);
  assertEquals(rows.map((r) => [r.user_id, r.points, r.guessed, r.is_me]), [
    [OTHER, 1000, 10, false],
    [ME, 920, 10, true],
  ]); // the pending friend isn't on it
  // Blocked players drop off.
  await asOwner(db, `insert into public.user_blocks (blocker_id, blocked_id) values ('${ME}', '${OTHER}')`);
  assertEquals((await board(ME)).map((r) => r.user_id), [ME]);
});

Deno.test('themed rounds: games of one generation from its own list', async () => {
  const db = await freshDb();
  // 1–12: NES games (Gen 3); 13–24: PS4 games (Gen 8). The Gen 3 list also holds a PS4 game.
  await asOwner(db, `insert into public.games (igdb_id, name, launch_platform_ids, release_platform_ids)
                     select g, 'Game ' || g, case when g <= 12 then '{18}'::bigint[] else '{48}'::bigint[] end,
                            case when g <= 12 then '{18}'::bigint[] else '{48}'::bigint[] end
                       from generate_series(1, 24) g`);
  await asOwner(db, `insert into public.rate_rush_theme_pool (theme, game_id, rank) select '3', g, g from generate_series(1, 13) g`);
  await rateDirect(db, ME, 1, 70);
  const round = (await startTheme(db, ME, '3'))!;
  assertEquals(round.kind, 'theme');
  assertEquals(round.game_ids.length, 10);
  assertEquals(round.game_ids.every((g) => g >= 2 && g <= 12), true);
  assertEquals((await startTheme(db, ME, '3'))!.id, round.id); // resumes
  assertNotEquals((await startTheme(db, ME, '3', 'tier'))?.id, round.id);
  assertEquals(await startTheme(db, ME, '8'), null); // no Gen 8 list yet
  await assertRejects(() => startTheme(db, ME, 'mobile'));
});

Deno.test('challenges: friends only, the same games in the same game, played and compared', async () => {
  const db = await freshDb();
  await seedPool(db, 20);
  await befriend(db, ME, OTHER);
  const round = (await startQuick(db, ME, 'tier'))!;
  const send = (ids: string[]) =>
    asUser<{ n: number }>(db, ME, 'select public.rate_rush_send_challenge($1, $2::uuid[]) n', [round.id, ids]);
  await assertRejects(() => send([OTHER])); // not finished yet
  await finish(db, ME, round);
  assertEquals((await send([OTHER, THIRD]))[0]!.n, 1); // THIRD isn't a friend
  assertEquals((await send([OTHER]))[0]!.n, 0); // already sent
  // A direct insert to a stranger is refused.
  await assertRejects(() =>
    asUser(db, ME, `insert into public.rate_rush_challenges (from_user, to_user, from_round, game, game_ids)
                    values ($1, $2, $3, 'stars', '{1}')`, [ME, THIRD, round.id]),
  );

  const list = (uid: string) =>
    asUser<{ id: string; direction: string; other_id: string; game: string; played_at: string | null }>(db, uid,
      'select id, direction, other_id, game, played_at from public.rate_rush_my_challenges()');
  const [received] = await list(OTHER);
  assertEquals([received!.direction, received!.other_id, received!.game, received!.played_at], ['received', ME, 'tier', null]);
  assertEquals((await list(ME))[0]!.direction, 'sent');
  assertEquals(await list(THIRD), []);
  await assertRejects(() => startChallenge(db, THIRD, received!.id));

  const theirs = (await startChallenge(db, OTHER, received!.id))!;
  assertEquals([theirs.kind, theirs.game, theirs.game_ids], ['challenge', 'tier', round.game_ids]);
  assertEquals((await startChallenge(db, OTHER, received!.id))!.id, theirs.id);
  const [status] = await asUser<{ challenges_waiting: number }>(db, OTHER, 'select challenges_waiting from public.rate_rush_status()');
  assertEquals(status!.challenges_waiting, 1);
  for (const g of theirs.game_ids) await rate(db, OTHER, theirs, g, [50, 'C']);
  assertNotEquals((await list(ME))[0]!.played_at, null);

  const scores = await asUser<{ game_id: number; from_rating: number; to_rating: number }>(db, ME,
    'select game_id, from_rating, to_rating from public.rate_rush_challenge_scores($1)', [received!.id]);
  assertEquals(scores.length, 10);
  assertEquals(scores.map((s) => Number(s.game_id)), round.game_ids);
  assertEquals(scores.every((s) => s.from_rating === 80 && s.to_rating === 50), true);
  assertEquals((await asUser(db, THIRD, 'select * from public.rate_rush_challenge_scores($1)', [received!.id])).length, 0);

  // Declining removes their round too (their ratings stay).
  await asUser(db, OTHER, 'delete from public.rate_rush_challenges where id = $1', [received!.id]);
  assertEquals((await asOwner(db, `select 1 from public.rate_rush_rounds where id = '${theirs.id}'`)).length, 0);
  assertEquals((await asOwner(db, `select 1 from public.game_ratings where user_id = '${OTHER}'`)).length, 10);
});

Deno.test('taste twins: closest ratings over 5+ shared games; players can opt out', async () => {
  const db = await freshDb();
  for (let g = 1; g <= 6; g++) {
    await rateDirect(db, ME, g, 80);
    await rateDirect(db, OTHER, g, 75);
    await rateDirect(db, THIRD, g, 30);
  }
  const twins = () => asUser<{ user_id: string; shared: number; match: number }>(db, ME, 'select user_id, shared, match from public.rate_rush_taste_twins()');
  assertEquals((await twins()).map((t) => [t.user_id, t.shared, t.match]), [
    [OTHER, 6, 95],
    [THIRD, 6, 50],
  ]);
  await asUser(db, THIRD, 'update public.profiles set taste_twins_visible = false where id = $1', [THIRD]);
  assertEquals((await twins()).map((t) => t.user_id), [OTHER]);
  // Fewer than 5 games in common: not a twin.
  await asOwner(db, `delete from public.game_ratings where user_id = '${OTHER}' and game_id <= 2`);
  assertEquals(await twins(), []);
});

Deno.test('Share to Friends: a finished round summary for friends only, made by the server', async () => {
  const db = await freshDb();
  await seedPool(db, 20);
  await befriend(db, ME, OTHER);
  const round = (await startQuick(db, ME))!;
  const share = () => asUser(db, ME, `insert into public.rate_rush_shares (user_id, round_id, rated, hot_takes) values ($1, $2, 99, 99)`, [ME, round.id]);
  await assertRejects(share); // not finished
  await asUser(db, ME, `select public.rate_rush_answer($1, $2, 'skipped')`, [round.id, round.game_ids[0]]);
  await rate(db, ME, round, round.game_ids[1]!, [10, '½']);
  for (const g of round.game_ids.slice(2)) await rate(db, ME, round, g);
  await share();
  const [row] = await asUser<{ rated: number; skipped: number; hot_takes: number; game_ids: number[] }>(db, ME,
    'select rated, skipped, hot_takes, game_ids from public.rate_rush_shares');
  assertEquals([row!.rated, row!.skipped, row!.hot_takes, row!.game_ids.length], [9, 1, 1, 9]);
  await assertRejects(share); // once per round

  const feed = (uid: string) =>
    asUser<{ kind: string; excerpt: string; game_ids: number[] | null }>(db, uid,
      `select kind, excerpt, game_ids from public.activity_feed('friends') where kind = 'rate_rush'`);
  const [item] = await feed(OTHER);
  assertEquals(item!.excerpt, 'Star Rush: rated 9 of 10 · 1 hot take');
  assertEquals(item!.game_ids!.length, 9);
  assertEquals(await feed(THIRD), []);
  assertEquals((await asUser(db, THIRD, 'select * from public.rate_rush_shares')).length, 0);
});

Deno.test('status: the Daily, your guesses and waiting challenges in one call', async () => {
  const db = await freshDb();
  type Status = { daily_size: number; daily_round_id: string | null; daily_answered: number; daily_finished: boolean; guessed: number };
  const status = async () =>
    (await asUser<Status>(db, ME, 'select daily_size, daily_round_id, daily_answered, daily_finished, guessed from public.rate_rush_status()'))[0]!;
  assertEquals((await status()).daily_size, 0); // no pool, no Daily
  await seedPool(db, 30);
  assertEquals(await status(), { daily_size: 10, daily_round_id: null, daily_answered: 0, daily_finished: false, guessed: 0 });
  const daily = (await startDaily(db, ME))!;
  await rate(db, ME, daily, daily.game_ids[0]!);
  assertEquals(await status(), { daily_size: 10, daily_round_id: daily.id, daily_answered: 1, daily_finished: false, guessed: 0 });
});

Deno.test('Guess the Crowd by tier (000069): the right tier 100, one off 40, else 0; the tiers mirror the rubric', async () => {
  const db = await freshDb({ through: 69 });
  // The SQL tier ranks follow ratingRubric.ts's ranges (both S tiers are one: 7).
  const rank = async (score: number) =>
    (await asOwner<{ r: number }>(db, `select public.rate_rush_tier_rank(${score}) as r`))[0]!.r;
  const edges: [number, number][] = [[1, 1], [49, 1], [50, 2], [59, 2], [60, 3], [69, 3], [70, 4], [79, 4], [80, 5], [89, 5], [90, 6], [95, 6], [96, 7], [100, 7]];
  for (const [score, r] of edges) assertEquals(await rank(score), r, `score ${score}`);

  await seedPool(db, 30);
  const [daily] = await asUser<{ day: string; game_ids: number[] }>(db, ME, 'select day, game_ids from public.rate_rush_daily_today()');
  const ids = daily!.game_ids.map(Number);
  // Frozen with the set: no GamerCred ratings, so the tier of IGDB's 70 (B).
  assertEquals((await asOwner<{ t: number }>(db, `select crowd_tier as t from public.rate_rush_daily_targets where game_id = ${ids[0]}`))[0]!.t, 4);
  await asOwner(db, `update public.rate_rush_daily_targets set crowd = 87, crowd_tier = 5 where game_id = ${ids[0]}`); // A
  await asOwner(db, `update public.rate_rush_daily_targets set crowd = 92, crowd_tier = 6 where game_id in (${ids[1]}, ${ids[2]}, ${ids[3]})`); // A+
  const guess = async (gameId: number, tier: number) =>
    (await asUser<{ points: number; crowd: number }>(db, ME, 'select points, crowd from public.rate_rush_guess($1, $2::smallint)', [gameId, tier]))[0]!;
  assertEquals(await guess(ids[0]!, 5), { points: 100, crowd: 87 }); // A, spot on
  assertEquals((await guess(ids[1]!, 7)).points, 40); // S: one tier off A+
  assertEquals((await guess(ids[2]!, 4)).points, 0); // B: two off
  await assertRejects(() => guess(ids[3]!, 8)); // no such tier
  await assertRejects(() => guess(ids[3]!, 0));
});

Deno.test('Guess the Crowd crowd tier (000069): the most rated tier from 10 ratings, ties to the average, else the average', async () => {
  const db = await freshDb({ through: 69 });
  const users = Array.from({ length: 12 }, (_, i) => `00000000-0000-0000-0000-0000000002${String(i).padStart(2, '0')}`);
  await asOwner(db, `insert into auth.users (id) select unnest(array['${users.join("','")}']::uuid[])`);
  await asOwner(db, `insert into public.profiles (id, username) select u, 'p' || right(u::text, 3) from unnest(array['${users.join("','")}']::uuid[]) u`);
  const rateAll = async (gameId: number, scores: number[]) => {
    for (const [i, score] of scores.entries()) await rateDirect(db, users[i]!, gameId, score);
  };
  const tier = async (gameId: number, crowd: number) =>
    (await asOwner<{ t: number }>(db, `select private.rate_rush_crowd_tier(${gameId}, ${crowd}) as t`))[0]!.t;

  // 9 ratings: too few, the average's tier.
  await rateAll(1, [100, 100, 100, 98, 97, 40, 40, 40, 40]);
  assertEquals(await tier(1, 73), 4);
  // 10: five S beat the average (B).
  await rateAll(1, [100, 100, 100, 98, 97, 40, 40, 40, 40, 85]);
  assertEquals(await tier(1, 74), 7);
  // A 5–5 tie of S and C: the one nearer the average's tier.
  await rateAll(2, [100, 100, 100, 100, 100, 65, 65, 65, 65, 65]);
  assertEquals(await tier(2, 82), 7); // A: S is two away, C three
  assertEquals(await tier(2, 72), 3); // B: C is one away
  // Equally near: the higher one.
  await rateAll(3, [92, 92, 92, 92, 92, 75, 75, 75, 75, 75]);
  assertEquals(await tier(3, 84), 6); // A: A+ and B both one away
});
