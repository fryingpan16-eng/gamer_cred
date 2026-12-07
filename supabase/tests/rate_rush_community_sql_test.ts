/**
 * Migrations 000057 + 000058: Rate Rush phase 3 (community games: lists played
 * 10 cards at a time, sends, feed posts, the browser, results) and phase 4
 * (badges).
 *   cd supabase/tests && deno test -A
 */
import type { PGlite } from '@electric-sql/pglite';
import { assertEquals, assertRejects } from '@std/assert';

import { asOwner, asUser, freshDb, ME, OTHER, THIRD } from './_setup.ts';

const FOURTH = '00000000-0000-0000-0000-00000000000d';

type Round = { id: string; game: string; kind: string; game_ids: number[]; list_id: string | null; finished_at: string | null };

const call = async (db: PGlite, uid: string, sql: string, params: unknown[] = []): Promise<Round | null> => {
  const [row] = await asUser<{ r: Round | null }>(db, uid, `select to_jsonb(${sql}) r`, params);
  const r = row!.r;
  return r && r.id ? { ...r, game_ids: r.game_ids.map(Number) } : null;
};
const startList = (db: PGlite, uid: string, listId: string) => call(db, uid, 'public.rate_rush_start_list($1)', [listId]);

const SCORE: Record<string, [number, string]> = { stars: [80, '4'], tier: [80, 'A'], numeric: [80, '80'] };
const rate = (db: PGlite, uid: string, round: Round, gameId: number, score?: [number, string]) => {
  const [value, input] = score ?? SCORE[round.game]!;
  return asUser(db, uid, `select public.rate_rush_answer($1, $2, 'rated', $3::smallint, $4::public.rating_scale, $5, null)`, [
    round.id,
    gameId,
    value,
    round.game,
    input,
  ]);
};
const finish = async (db: PGlite, uid: string, round: Round, score?: [number, string]) => {
  for (const g of round.game_ids) await rate(db, uid, round, g, score);
};
const rateDirect = (db: PGlite, uid: string, gameId: number, score: number) =>
  asOwner(db, `insert into public.game_ratings (user_id, game_id, rating, rating_input_scale, rating_input)
               values ('${uid}', ${gameId}, ${score}, 'numeric', '${score}')
               on conflict (user_id, game_id) do update set rating = excluded.rating, rating_input = excluded.rating_input`);
const befriend = (db: PGlite, a: string, b: string) =>
  asOwner(db, `insert into public.friendships (user_id, friend_id, status) values ('${a}', '${b}', 'accepted')`);

/** A list owned by `uid` holding games first..first+count-1, in that order. */
async function makeList(
  db: PGlite,
  uid: string,
  count: number,
  opts: { first?: number; title?: string; isPublic?: boolean; game?: string | null } = {},
): Promise<string> {
  const [row] = await asUser<{ id: string }>(
    db,
    uid,
    'insert into public.lists (user_id, title, is_public, rate_rush_game) values ($1, $2, $3, $4) returning id',
    [uid, opts.title ?? 'A list', opts.isPublic ?? true, opts.game ?? null],
  );
  const first = opts.first ?? 1;
  if (count > 0) {
    await asOwner(db, `insert into public.list_items (list_id, game_id, position)
                       select '${row!.id}', g, g - ${first} + 1 from generate_series(${first}, ${first + count - 1}) g`);
  }
  return row!.id;
}

const status = async (db: PGlite, uid: string) =>
  (await asUser<{ list_sends_waiting: number; challenges_waiting: number }>(db, uid,
    'select list_sends_waiting, challenges_waiting from public.rate_rush_status()'))[0]!;

Deno.test('Community games: lists of up to 100 games play 10 cards at a time in the list\'s game; progress carries over', async () => {
  const db = await freshDb();
  const list = await makeList(db, OTHER, 25, { first: 101, game: 'tier' });

  const first = (await startList(db, ME, list))!;
  assertEquals([first.kind, first.game, first.list_id], ['list', 'tier', list]);
  assertEquals(first.game_ids, Array.from({ length: 10 }, (_, i) => 101 + i));
  assertEquals((await startList(db, ME, list))!.id, first.id); // resumes
  // The server deals: a made-up set is replaced by the list's next games.
  await assertRejects(() =>
    asUser(db, ME, `insert into public.rate_rush_rounds (user_id, game, game_ids, kind, list_id) values ($1, 'stars', '{999}', 'list', $2)`, [ME, list]),
  ); // one unfinished round per list

  // A game you'd rated: keep it.
  await rateDirect(db, ME, 102, 55);
  await rate(db, ME, first, 101);
  await asUser(db, ME, `select public.rate_rush_answer($1, 102, 'kept')`, [first.id]);
  await asUser(db, ME, `select public.rate_rush_answer($1, 103, 'skipped')`, [first.id]);
  for (const g of first.game_ids.slice(3)) await rate(db, ME, first, g);

  const second = (await startList(db, ME, list))!;
  assertEquals(second.game_ids, Array.from({ length: 10 }, (_, i) => 111 + i));
  const [info] = await asUser<{ game: string; game_count: number; playable: boolean; answered: number; open_round_id: string; players: number }>(
    db, ME, 'select * from public.rate_rush_list_info($1)', [list]);
  assertEquals(info, { game: 'tier', game_count: 25, playable: true, answered: 10, open_round_id: second.id, players: 1 });

  await finish(db, ME, second);
  const third = (await startList(db, ME, list))!;
  assertEquals(third.game_ids, [121, 122, 123, 124, 125]);
  await finish(db, ME, third);
  assertEquals(await startList(db, ME, list), null); // every game answered

  // No game set: Star Rush. Private lists are the owner's alone; long lists can't be played.
  const plain = await makeList(db, OTHER, 3);
  assertEquals((await startList(db, ME, plain))!.game, 'stars');
  const hidden = await makeList(db, OTHER, 5, { isPublic: false });
  await assertRejects(() => startList(db, ME, hidden));
  assertEquals((await startList(db, OTHER, hidden))!.kind, 'list');
  assertEquals((await asUser(db, ME, 'select * from public.rate_rush_list_info($1)', [hidden])).length, 0);
  const long = await makeList(db, OTHER, 101);
  await assertRejects(() => startList(db, ME, long));
  const [longInfo] = await asUser<{ playable: boolean; game_count: number }>(db, ME, 'select playable, game_count from public.rate_rush_list_info($1)', [long]);
  assertEquals(longInfo, { playable: false, game_count: 101 });

  // Deleting the list takes its rounds with it (ratings stay: they're normal ratings).
  await asUser(db, OTHER, 'delete from public.lists where id = $1', [list]);
  assertEquals((await asUser(db, ME, `select id from public.rate_rush_rounds where kind = 'list' and list_id = $1`, [list])).length, 0);
  assertEquals((await asOwner<{ n: number }>(db, `select count(*)::int n from public.game_ratings where user_id = '${ME}' and game_id between 101 and 125`))[0]!.n, 24);
});

Deno.test('Community games: smart lists play from their saved result', async () => {
  const db = await freshDb();
  await asOwner(db, `insert into public.app_admins (user_id) values ('${OTHER}')`);
  const [row] = await asUser<{ id: string }>(db, OTHER,
    `insert into public.lists (user_id, title, smart_rule) values ($1, 'Top 50', '{"entryTypes":["game"]}') returning id`, [OTHER]);
  const games = Array.from({ length: 12 }, (_, i) => ({ rank: i + 1, gameId: 500 + i, average: 90, ratingCount: 5 }));
  await asOwner(db, `insert into public.smart_list_cache (list_id, result) values ('${row!.id}', '${JSON.stringify({ requirements: {}, games })}')`);
  const round = (await startList(db, ME, row!.id))!;
  assertEquals(round.game_ids, games.slice(0, 10).map((g) => g.gameId));
});

Deno.test('Results fill in as you go; side by side with the creator and friends only', async () => {
  const db = await freshDb();
  await asOwner(db, `insert into auth.users (id) values ('${FOURTH}')`);
  await asOwner(db, `insert into public.profiles (id, username) values ('${FOURTH}', 'stranger') on conflict (id) do nothing`);
  await befriend(db, ME, THIRD);
  const list = await makeList(db, OTHER, 5, { game: 'numeric' });
  for (const g of [1, 2, 3, 4, 5]) await rateDirect(db, OTHER, g, 70); // the creator's own scores

  const theirs = (await startList(db, THIRD, list))!;
  await finish(db, THIRD, theirs, [60, '60']);
  const stranger = (await startList(db, FOURTH, list))!;
  await finish(db, FOURTH, stranger, [100, '100']);

  const mine = (await startList(db, ME, list))!;
  await rate(db, ME, mine, 1);
  await rate(db, ME, mine, 2);

  type Row = { game_id: number; my_rating: number | null; players: number | null; average: string | null; spread: string | null; creator_rating: number | null };
  const results = await asUser<Row>(db, ME,
    'select game_id, my_rating, players, average::text, spread::text, creator_rating from public.rate_rush_list_results($1)', [list]);
  assertEquals(results.map((r) => Number(r.game_id)), [1, 2, 3, 4, 5]);
  assertEquals({ ...results[0]!, game_id: 1 }, { game_id: 1, my_rating: 80, players: 3, average: '80.0', spread: '16.3', creator_rating: 70 });
  // Not answered yet: nothing to see.
  assertEquals({ ...results[2]!, game_id: 3 }, { game_id: 3, my_rating: null, players: null, average: null, spread: null, creator_rating: null });

  type Person = { user_id: string; is_creator: boolean; game_id: number; rating: number };
  const people = async () =>
    (await asUser<Person>(db, ME, 'select user_id, is_creator, game_id, rating from public.rate_rush_list_people($1)', [list]))
      .map((p) => `${p.user_id === OTHER ? 'creator' : p.user_id === THIRD ? 'friend' : 'stranger'}:${p.is_creator}:${Number(p.game_id)}:${p.rating}`);
  assertEquals(await people(), ['creator:true:1:70', 'creator:true:2:70', 'friend:false:1:60', 'friend:false:2:60']);

  // A blocked friend drops out.
  await asOwner(db, `insert into public.user_blocks (blocker_id, blocked_id) values ('${ME}', '${THIRD}')`);
  assertEquals(await people(), ['creator:true:1:70', 'creator:true:2:70']);
});

Deno.test('Send to friends: public lists only, accepted friends only; it waits until every game is played', async () => {
  const db = await freshDb();
  await befriend(db, ME, OTHER);
  const list = await makeList(db, ME, 5, { title: 'Co-op nights' });

  assertEquals((await asUser<{ n: number }>(db, ME, 'select public.rate_rush_send_list($1, $2) n', [list, [OTHER, THIRD]]))[0]!.n, 1);
  assertEquals((await asUser<{ n: number }>(db, ME, 'select public.rate_rush_send_list($1, $2) n', [list, [OTHER]]))[0]!.n, 0); // once
  await assertRejects(() => // not a friend
    asUser(db, ME, 'insert into public.rate_rush_list_sends (list_id, from_user, to_user) values ($1, $2, $3)', [list, ME, THIRD]));

  type Send = { direction: string; list_title: string; game_count: number; answered: number };
  const [received] = await asUser<Send>(db, OTHER, 'select direction, list_title, game_count, answered from public.rate_rush_my_list_sends()');
  assertEquals(received, { direction: 'received', list_title: 'Co-op nights', game_count: 5, answered: 0 });
  assertEquals((await status(db, OTHER)).list_sends_waiting, 1);
  assertEquals((await asUser<Send>(db, ME, 'select direction from public.rate_rush_my_list_sends()'))[0]!.direction, 'sent');

  const round = (await startList(db, OTHER, list))!;
  await finish(db, OTHER, round);
  assertEquals((await status(db, OTHER)).list_sends_waiting, 0);
  assertEquals((await asUser<Send>(db, ME, 'select answered from public.rate_rush_my_list_sends()'))[0]!.answered, 5);

  // Private lists can't be sent.
  const secret = await makeList(db, ME, 5, { isPublic: false });
  await assertRejects(() => asUser(db, ME, 'select public.rate_rush_send_list($1, $2)', [secret, [OTHER]]));
  await assertRejects(() =>
    asUser(db, ME, 'insert into public.rate_rush_list_sends (list_id, from_user, to_user) values ($1, $2, $3)', [secret, ME, OTHER]));

  // Decline.
  await asUser(db, OTHER, 'delete from public.rate_rush_list_sends');
  assertEquals((await asUser(db, ME, 'select * from public.rate_rush_list_sends')).length, 0);
});

Deno.test('Feed posts: the creator posts a public list, in both feeds, caption filtered, reportable, blocked hidden', async () => {
  const db = await freshDb();
  await befriend(db, ME, OTHER);
  const list = await makeList(db, ME, 6, { title: 'Best 90s shooters' });
  const post = (uid: string, listId: string, caption: string | null) =>
    asUser<{ id: string; caption: string | null }>(db, uid,
      'insert into public.rate_rush_list_posts (user_id, list_id, caption) values ($1, $2, $3) returning id, caption', [uid, listId, caption]);

  await assertRejects(() => post(OTHER, list, null)); // not the creator
  await assertRejects(() => post(ME, list, 'fuck this list')); // word filter
  const [mine] = await post(ME, list, '  Rate these!  ');
  assertEquals(mine!.caption, 'Rate these!');
  await assertRejects(() => post(ME, list, null)); // one post per list

  type Item = { kind: string; excerpt: string | null; list_id: string; list_title: string; list_game_count: number; game_ids: number[] };
  const feed = async (uid: string, scope: string) =>
    (await asUser<Item>(db, uid, `select kind, excerpt, list_id, list_title, list_game_count, game_ids from public.activity_feed($1)`, [scope]))
      .filter((i) => i.kind === 'rate_rush_list');
  const [community] = await feed(THIRD, 'community');
  assertEquals({ ...community!, game_ids: community!.game_ids.map(Number) }, {
    kind: 'rate_rush_list', excerpt: 'Rate these!', list_id: list, list_title: 'Best 90s shooters', list_game_count: 6, game_ids: [1, 2, 3, 4],
  });
  assertEquals((await feed(OTHER, 'friends')).length, 1);
  assertEquals((await feed(THIRD, 'friends')).length, 0); // not a friend

  // ⚑ Report: the owner is filled in by the database.
  await asUser(db, THIRD, `insert into public.content_reports (reporter_id, target_type, target_id, target_user_id, reason)
                           values ($1, 'rush_post', $2, $1, 'spam')`, [THIRD, mine!.id]);
  assertEquals((await asOwner<{ target_user_id: string }>(db, 'select target_user_id from public.content_reports'))[0]!.target_user_id, ME);

  // Blocked players vanish; a list made private takes its post with it.
  await asOwner(db, `insert into public.user_blocks (blocker_id, blocked_id) values ('${THIRD}', '${ME}')`);
  assertEquals((await feed(THIRD, 'community')).length, 0);
  await asUser(db, ME, 'update public.lists set is_public = false where id = $1', [list]);
  assertEquals((await feed(OTHER, 'community')).length, 0);
  assertEquals((await feed(ME, 'community')).length, 1); // still yours

  // Private, empty and over-long lists can't be posted.
  await assertRejects(() => post(ME, list, null));
  const empty = await makeList(db, ME, 0);
  const huge = await makeList(db, ME, 101);
  await assertRejects(() => post(ME, empty, null));
  await assertRejects(() => post(ME, huge, null));

  // A smart list whose saved result is gone still loads in the feed (worked out again).
  await asOwner(db, `insert into public.app_admins (user_id) values ('${ME}')`);
  const [smart] = await asUser<{ id: string }>(db, ME,
    `insert into public.lists (user_id, title, smart_rule) values ($1, 'Smart', '{"entryTypes":["game"]}') returning id`, [ME]);
  await asOwner(db, `insert into public.smart_list_cache (list_id, result)
                     values ('${smart!.id}', '{"requirements":{},"games":[{"rank":1,"gameId":7,"average":90,"ratingCount":5}]}')`);
  await post(ME, smart!.id, null);
  await asOwner(db, `delete from public.smart_list_cache where list_id = '${smart!.id}'`);
  await feed(OTHER, 'community');
});

Deno.test('Community games browser: public lists of 5–100 games; new, popular and search', async () => {
  const db = await freshDb();
  const a = await makeList(db, ME, 5, { title: 'Cozy farming' });
  const b = await makeList(db, OTHER, 6, { title: 'Hard shooters', game: 'numeric' });
  await makeList(db, OTHER, 4, { title: 'Too short' });
  await makeList(db, OTHER, 8, { title: 'Secret', isPublic: false });
  await makeList(db, OTHER, 101, { title: 'Too long' });
  for (const uid of [ME, THIRD]) await startList(db, uid, b);
  await asUser(db, ME, 'insert into public.rate_rush_list_posts (user_id, list_id) values ($1, $2)', [ME, a]);

  type Game = { list_id: string; game: string; game_count: number; players: number; preview_game_ids: number[] };
  const browse = (sort: string, search: string | null = null) =>
    asUser<Game>(db, THIRD, 'select list_id, game, game_count, players, preview_game_ids from public.rate_rush_community_games($1, $2)', [sort, search]);
  assertEquals((await browse('new')).map((g) => g.list_id), [a, b]); // the post makes it newest
  const popular = await browse('popular');
  assertEquals(popular.map((g) => [g.list_id, g.players, g.game, g.game_count]), [[b, 2, 'numeric', 6], [a, 0, 'stars', 5]]);
  assertEquals(popular[0]!.preview_game_ids.map(Number), [1, 2, 3, 4]);
  assertEquals((await browse('new', 'shoot')).map((g) => g.list_id), [b]);
  assertEquals((await browse('new', '%')).length, 0); // wildcards are literal

  await asOwner(db, `insert into public.user_blocks (blocker_id, blocked_id) values ('${THIRD}', '${OTHER}')`);
  assertEquals((await browse('new')).map((g) => g.list_id), [a]);
});

Deno.test('Badges: century, harsh critic / softie, completionist, generation sweep; read-only and public', async () => {
  const db = await freshDb();
  await asOwner(db, `insert into public.rate_rush_pool (game_id, rank, igdb_rating, igdb_rating_count)
                     select g, g, 70, 100 from generate_series(1, 120) g`);
  const badges = async (uid = ME, viewer = ME) =>
    (await asUser<{ badge: string }>(db, viewer, 'select badge from public.rate_rush_badges where user_id = $1 order by badge', [uid])).map((b) => b.badge);

  // 100 games, each far below the crowd (70): Century and Harsh Critic.
  for (let i = 0; i < 10; i++) {
    const round = (await call(db, ME, `public.rate_rush_start('numeric')`))!;
    await finish(db, ME, round, [20, '20']);
    if (i === 4) assertEquals(await badges(), ['harsh_critic']); // 50 with a crowd
  }
  assertEquals(await badges(), ['century', 'harsh_critic']);
  const [progress] = await asUser<{ rated: number; generations: number }>(db, ME, 'select * from public.rate_rush_badge_progress()');
  assertEquals(progress, { rated: 100, generations: 0 });

  // Change your scores: Softie replaces Harsh Critic at the next finished round.
  await asOwner(db, `update public.game_ratings set rating = 95, rating_input = '95' where user_id = '${ME}'`);
  const list = await makeList(db, OTHER, 25, { first: 1001 });
  for (let i = 0; i < 3; i++) await finish(db, ME, (await startList(db, ME, list))!, [95, '95']);
  assertEquals(await badges(), ['century', 'completionist', 'softie']);

  // Generation Sweep: a finished themed round in all 8 generations.
  for (const theme of ['3', '4', '5', '6', '7', '8', '9', 'pc']) {
    const [r] = await asOwner<{ id: string }>(db,
      `insert into public.rate_rush_rounds (user_id, game, game_ids, kind, theme) values ('${ME}', 'stars', '{1}', 'theme', '${theme}') returning id`);
    await asOwner(db, `update public.rate_rush_rounds set finished_at = now() where id = '${r!.id}'`);
  }
  assertEquals(await badges(), ['century', 'completionist', 'generation_sweep', 'softie']);

  // Everyone can see them; nobody can write them; blocked players are hidden.
  assertEquals((await badges(ME, OTHER)).length, 4);
  await assertRejects(() => asUser(db, OTHER, `insert into public.rate_rush_badges (user_id, badge) values ($1, 'century')`, [OTHER]));
  await asOwner(db, `insert into public.user_blocks (blocker_id, blocked_id) values ('${OTHER}', '${ME}')`);
  assertEquals(await badges(ME, OTHER), []);
});
