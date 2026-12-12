/**
 * Migration 000068: dropped games — drop_game, visibility (as Now Playing),
 * blocking, guests, picking a game back up, the Backlog option and merges.
 *   cd supabase/tests && deno test -A
 */
import type { PGlite } from '@electric-sql/pglite';
import { assertEquals, assertRejects } from '@std/assert';

import { asOwner, asUser, freshDb, ME, OTHER, setGuest, THIRD } from './_setup.ts';

const play = (db: PGlite, uid: string, slot: number, gameId: number) =>
  asUser(db, uid, 'insert into public.now_playing (user_id, slot_index, game_id) values ($1, $2, $3)', [uid, slot, gameId]);
const drop = (db: PGlite, uid: string, slot: number, reason: string | null = null, progress: string | null = null, leaveBacklog = false) =>
  asUser(db, uid, 'select public.drop_game($1::smallint, $2, $3, $4)', [slot, reason, progress, leaveBacklog]);
const dropsOf = async (db: PGlite, viewer: string, owner: string) =>
  (await asUser<{ game_id: number; reason: string | null; progress: string | null }>(
    db,
    viewer,
    'select game_id, reason, progress from public.game_drops where user_id = $1 order by game_id',
    [owner],
  )).map((r) => `${Number(r.game_id)}:${r.reason ?? '-'}:${r.progress ?? '-'}`);
const slotsOf = async (db: PGlite, uid: string) =>
  (await asOwner<{ slot_index: number }>(db, `select slot_index from public.now_playing where user_id = '${uid}' order by slot_index`)).map((r) => r.slot_index);

Deno.test('dropping frees the slot and records the reason; dropping again updates it; picking it back up clears it', async () => {
  const db = await freshDb({ through: 68 });
  await play(db, ME, 1, 10);
  await play(db, ME, 2, 20);
  await drop(db, ME, 1, 'too_hard', 'partway');
  assertEquals(await slotsOf(db, ME), [2]);
  assertEquals(await dropsOf(db, ME, ME), ['10:too_hard:partway']);
  await assertRejects(() => drop(db, ME, 1), Error, 'empty');
  await assertRejects(() => drop(db, ME, 2, 'bored')); // not a reason we offer

  // Back into Now Playing (the picker or "Pick it back up"): no longer dropped.
  await play(db, ME, 3, 10);
  assertEquals(await dropsOf(db, ME, ME), []);
  await drop(db, ME, 3, 'no_time', null);
  await play(db, ME, 3, 10);
  await drop(db, ME, 3, null, 'nearly_done');
  assertEquals(await dropsOf(db, ME, ME), ['10:-:nearly_done']);
  // Only you write yours.
  await assertRejects(() => asUser(db, OTHER, `insert into public.game_drops (user_id, game_id) values ('${ME}', 5)`));
  await asUser(db, OTHER, 'delete from public.game_drops');
  assertEquals((await dropsOf(db, ME, ME)).length, 1);
});

Deno.test('the Backlog stays unless asked; the rating stays', async () => {
  const db = await freshDb({ through: 68 });
  await asUser(db, ME, 'insert into public.game_backlog (user_id, game_id) values ($1, 10), ($1, 20)', [ME]);
  await play(db, ME, 1, 10);
  await play(db, ME, 2, 20);
  await drop(db, ME, 1);
  await drop(db, ME, 2, 'lost_interest', 'just_started', true);
  const backlog = await asUser<{ game_id: number }>(db, ME, 'select game_id from public.game_backlog where user_id = $1', [ME]);
  assertEquals(backlog.map((r) => Number(r.game_id)), [10]);
});

Deno.test('seen like Now Playing: public, friends or private; never by blocked players; guests cannot drop', async () => {
  const db = await freshDb({ through: 68 });
  await play(db, ME, 1, 10);
  await drop(db, ME, 1, 'buggy');
  assertEquals(await dropsOf(db, OTHER, ME), ['10:buggy:-']);

  await asOwner(db, `update public.profiles set now_playing_visibility = 'friends' where id = '${ME}'`);
  assertEquals(await dropsOf(db, OTHER, ME), []);
  await asOwner(db, `insert into public.friendships (user_id, friend_id, status) values ('${ME}', '${OTHER}', 'accepted')`);
  assertEquals(await dropsOf(db, OTHER, ME), ['10:buggy:-']);
  assertEquals(await dropsOf(db, THIRD, ME), []);

  await asOwner(db, `update public.profiles set now_playing_visibility = 'private' where id = '${ME}'`);
  assertEquals(await dropsOf(db, OTHER, ME), []);
  assertEquals(await dropsOf(db, ME, ME), ['10:buggy:-']);

  await asOwner(db, `update public.profiles set now_playing_visibility = 'public' where id = '${ME}'`);
  await asUser(db, ME, 'select public.block_user($1)', [THIRD]);
  assertEquals(await dropsOf(db, THIRD, ME), []);

  await asOwner(db, `insert into public.now_playing (user_id, slot_index, game_id) values ('${THIRD}', 1, 30)`);
  await setGuest(db, true);
  await assertRejects(() => drop(db, THIRD, 1));
});

Deno.test('merged game ids: drops move to the original once; the server keeps the time', async () => {
  const db = await freshDb({ through: 68 });
  await play(db, ME, 1, 100);
  await drop(db, ME, 1, 'not_for_me');
  await play(db, ME, 1, 200);
  await drop(db, ME, 1, 'no_time');
  await play(db, OTHER, 1, 100);
  await drop(db, OTHER, 1);
  // Back-date it (the stamp trigger would set now).
  await db.exec(`alter table public.game_drops disable trigger game_drops_stamp;
    update public.game_drops set dropped_at = '2020-01-01' where user_id = '${OTHER}';
    alter table public.game_drops enable trigger game_drops_stamp;`);
  await asOwner(db, 'select public.merge_game_version(100, 200)');
  assertEquals(await dropsOf(db, ME, ME), ['200:no_time:-']);
  assertEquals(await dropsOf(db, OTHER, OTHER), ['200:-:-']);
  const kept = await asOwner<{ y: number }>(db, `select extract(year from dropped_at)::int as y from public.game_drops where user_id = '${OTHER}'`);
  assertEquals(kept[0]!.y, 2020);
});
