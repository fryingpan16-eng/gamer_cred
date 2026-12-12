/**
 * Migration 000062: the quiz games (Zoom Out, Studio Match, Platform
 * Detective, Odd One Out, Timeline, Series Order).
 *   cd supabase/tests && deno test -A
 */
import type { PGlite } from '@electric-sql/pglite';
import { assert, assertEquals, assertRejects } from '@std/assert';

import { asOwner, asUser, freshDb, ME, OTHER } from './_setup.ts';

type Round = { id: string; kind: string; questions: Q[]; score: number; finished_at: string | null };
type Q = {
  cover?: string;
  choices?: (number | string | { id: number; name: string })[];
  game?: number;
  games?: { id: number; name: string }[];
  series?: string;
};
type Answer = { q: number; hints: number; correct: boolean; points: number; reveal: Record<string, unknown> };

/**
 * 120 pool games: 30 studios of 4, 23 release years, three genres, launch
 * consoles in four patterns, two series ("Saga": 1–6, "Quad": 20–23).
 */
async function seed(db: PGlite) {
  await asOwner(db, `
    insert into public.games (igdb_id, name, release_year, genres, developers, collections, cover_image_id, entry_type, launch_platform_ids, release_platform_ids)
    select g, 'Game ' || g, 1995 + (g % 23),
           array[(array['Action', 'RPG', 'Puzzle'])[1 + g % 3]],
           array['Studio ' || (g % 30)],
           case when g between 1 and 6 then array['Saga'] when g between 20 and 23 then array['Quad'] else '{}' end,
           'co' || g, 'game',
           case g % 4 when 0 then array[48, 49] when 1 then array[130] when 2 then array[6, 48] else array[167] end,
           case g % 4 when 0 then array[48, 49] when 1 then array[130] when 2 then array[6, 48] else array[167] end
      from generate_series(1, 120) g`);
  await asOwner(db, `update public.games set release_year = 2000 + igdb_id where igdb_id between 1 and 6 or igdb_id between 20 and 23`);
  await asOwner(db, `insert into public.rate_rush_pool (game_id, rank, igdb_rating) select g, g, 70 from generate_series(1, 120) g`);
}

const start = async (db: PGlite, uid: string, kind: string) =>
  (await asUser<{ r: Round | null }>(db, uid, `select to_jsonb(public.quiz_start($1)) r`, [kind]))[0]!.r;
const answer = async (db: PGlite, uid: string, roundId: string, q: number, value: unknown) =>
  (await asUser<{ r: Answer }>(db, uid, `select to_jsonb(public.quiz_answer($1, $2, $3::jsonb)) r`, [roundId, q, JSON.stringify(value)]))[0]!.r;
const keyOf = async (db: PGlite, roundId: string, q: number) =>
  (await asOwner<{ key: Record<string, unknown> }>(db, `select key from private.quiz_keys where round_id = '${roundId}' and q = ${q}`))[0]!.key;
const subjectsOf = async (db: PGlite, roundId: string) =>
  (await asOwner<{ subject: number }>(db, `select subject from private.quiz_keys where round_id = '${roundId}' and subject is not null`)).map((r) => Number(r.subject));

Deno.test('Quiz games: no pool, no quiz; strangers are kept out; answers stay hidden', async () => {
  const db = await freshDb();
  assertEquals(await start(db, ME, 'zoom'), null);
  await seed(db);
  await assertRejects(() => start(db, ME, 'trivia'), Error, 'Unknown quiz');

  const round = (await start(db, ME, 'zoom'))!;
  assertEquals((await start(db, ME, 'zoom'))!.id, round.id); // the open round comes back
  // The round you get holds nothing but the questions (the games asked about are the Zoom Out answers).
  assertEquals(Object.keys(round).sort(), ['created_at', 'finished_at', 'id', 'kind', 'questions', 'score', 'user_id']);
  await assertRejects(() => asUser(db, ME, `select public.quiz_answer($1, 0, null)`, [round.id]), Error, 'Pick an answer'); // SQL null, not JSON null
  // Players read their own rounds, never the answers or anyone else's round.
  await assertRejects(() => asUser(db, ME, `select * from private.quiz_keys`));
  assertEquals((await asUser(db, OTHER, `select * from public.quiz_rounds`)).length, 0);
  await assertRejects(() => asUser(db, ME, `insert into public.quiz_answers (round_id, user_id, q, points) values ($1, $2, 0, 100)`, [round.id, ME]));
  await asUser(db, ME, `update public.quiz_rounds set score = 9999 where id = $1`, [round.id]); // no write policy: changes nothing
  assertEquals((await asOwner<{ score: number }>(db, `select score from public.quiz_rounds where id = '${round.id}'`))[0]!.score, 0);
  await assertRejects(() => answer(db, OTHER, round.id, 0, 1), Error, 'ended');
});

Deno.test('Zoom Out: 4 names, each zoom out costs 25, final answers, the round adds up', async () => {
  const db = await freshDb();
  await seed(db);
  const round = (await start(db, ME, 'zoom'))!;
  assertEquals(round.questions.length, 10);
  for (const q of round.questions) {
    assertEquals(q.choices!.length, 4);
    assert(q.cover!.startsWith('co'));
  }
  const key0 = (await keyOf(db, round.id, 0)).id as number;
  assert((round.questions[0]!.choices as { id: number }[]).some((c) => c.id === key0));
  assertEquals(`co${key0}`, round.questions[0]!.cover);

  await asUser(db, ME, `select public.quiz_hint($1, 0)`, [round.id]);
  await asUser(db, ME, `select public.quiz_hint($1, 0)`, [round.id]);
  const right = await answer(db, ME, round.id, 0, key0);
  assertEquals([right.correct, right.points, right.hints, right.reveal.id], [true, 50, 2, key0]);
  await assertRejects(() => answer(db, ME, round.id, 0, key0), Error, 'answered');
  await assertRejects(() => asUser(db, ME, `select public.quiz_hint($1, 0)`, [round.id]), Error, 'answered');
  await assertRejects(() => answer(db, ME, round.id, 1, 99999), Error, 'Pick one');

  let total = 50;
  for (let q = 1; q < 10; q++) {
    const key = (await keyOf(db, round.id, q)).id as number;
    const wrong = (round.questions[q]!.choices as { id: number }[]).find((c) => c.id !== key)!.id;
    const a = await answer(db, ME, round.id, q, q % 2 ? key : wrong);
    total += a.points;
  }
  const [done] = await asOwner<{ score: number; finished: boolean }>(db,
    `select score, finished_at is not null finished from public.quiz_rounds where id = '${round.id}'`);
  assertEquals([done!.score, done!.finished], [total, true]);
  const [status] = await asUser<{ best: number; played: number }>(db, ME, `select best, played from public.quiz_status() where kind = 'zoom'`);
  assertEquals([status!.best, status!.played], [total, 1]);

  // The next round asks about other games.
  const next = (await start(db, ME, 'zoom'))!;
  const before = await subjectsOf(db, round.id);
  assertEquals(before.length, 10);
  assertEquals((await subjectsOf(db, next.id)).filter((id) => before.includes(id)), []);
});

Deno.test('Studio Match and Platform Detective', async () => {
  const db = await freshDb();
  await seed(db);
  const studio = (await start(db, ME, 'studio'))!;
  const q0 = studio.questions[0]!;
  assertEquals(new Set(q0.choices).size, 4);
  const devs = (await keyOf(db, studio.id, 0)).developers as string[];
  assert(devs.includes(q0.choices!.find((c) => devs.includes(c as string)) as string));
  assertEquals(q0.choices!.filter((c) => devs.includes(c as string)).length, 1);
  assertEquals((await answer(db, ME, studio.id, 0, devs[0])).points, 100);
  const devs1 = (await keyOf(db, studio.id, 1)).developers as string[];
  assertEquals((await answer(db, ME, studio.id, 1, (studio.questions[1]!.choices as string[]).find((c) => !devs1.includes(c)))).points, 0);

  const platform = (await start(db, ME, 'platform'))!;
  for (let q = 0; q < 10; q++) {
    const choices = platform.questions[q]!.choices as number[];
    const launch = (await keyOf(db, platform.id, q)).launch as number[];
    assertEquals(choices.length, 6);
    assert(launch.every((l) => choices.includes(l)));
    // Decoys are consoles it never came out on.
    const [g] = await asOwner<{ release_platform_ids: number[] }>(db, `select release_platform_ids from public.games where igdb_id = ${platform.questions[q]!.game}`);
    assertEquals(choices.filter((c) => !launch.includes(c)).filter((c) => g!.release_platform_ids.map(Number).includes(c)), []);
    if (q === 0) assertEquals((await answer(db, ME, platform.id, q, launch)).points, 100);
    if (q === 1) {
      const wrong = choices.find((c) => !launch.includes(c))!;
      const a = await answer(db, ME, platform.id, q, [...launch, wrong]);
      assertEquals([a.correct, a.points], [false, Math.max(0, Math.round((100 * (launch.length - 1)) / launch.length))]);
    }
  }
  await assertRejects(() => answer(db, ME, platform.id, 2, [999]), Error, 'consoles shown');
  await assertRejects(() => answer(db, ME, platform.id, 2, []), Error, 'at least one');
  // A pile of repeats is refused; a few are folded into one (that's what's saved).
  const pick = (platform.questions[2]!.choices as number[])[0]!;
  await assertRejects(() => answer(db, ME, platform.id, 2, Array(5000).fill(pick)), Error, 'consoles shown');
  assertEquals((await asUser<{ answer: number[] }>(db, ME, `select answer from public.quiz_answers where round_id = $1 and q = 2`, [platform.id])).length, 0);
  await answer(db, ME, platform.id, 2, [pick, pick, pick]);
  const [saved] = await asUser<{ answer: number[] }>(db, ME, `select answer from public.quiz_answers where round_id = $1 and q = 2`, [platform.id]);
  assertEquals(saved!.answer.map(Number), [pick]);
});

Deno.test('Quiz games: dealing is rate limited even when no round comes of it', async () => {
  const db = await freshDb();
  // No series data: every call deals and finds nothing.
  for (let i = 0; i < 120; i++) assertEquals(await start(db, ME, 'series'), null);
  await assertRejects(() => start(db, ME, 'series'), Error, 'a lot of quizzes');
});

Deno.test('Odd One Out: only one game can be the odd one', async () => {
  const db = await freshDb();
  await seed(db);
  const round = (await start(db, ME, 'odd'))!;
  assertEquals(round.questions.length, 10);
  for (let q = 0; q < 10; q++) {
    const ids = round.questions[q]!.games!.map((g) => g.id);
    const key = await keyOf(db, round.id, q);
    const odd = key.odd as number;
    assert(ids.includes(odd));
    const linkOf = async (set: number[]) =>
      (await asOwner<{ l: string | null }>(db, `select private.quiz_link_of(array[${set.join(',')}]::bigint[]) l`))[0]!.l;
    assert((await linkOf(ids.filter((i) => i !== odd))) !== null);
    for (const other of ids.filter((i) => i !== odd)) assertEquals(await linkOf(ids.filter((i) => i !== other)), null);
    assert((key.link as string).startsWith('The other three'));
  }
  const odd = (await keyOf(db, round.id, 0)).odd as number;
  const a = await answer(db, ME, round.id, 0, odd);
  assertEquals([a.correct, a.points, a.reveal.odd], [true, 100, odd]);
});

Deno.test('Timeline and Series Order: pairs in the right order', async () => {
  const db = await freshDb();
  await seed(db);
  const timeline = (await start(db, ME, 'timeline'))!;
  assertEquals(timeline.questions.length, 5);
  const order = (await keyOf(db, timeline.id, 0)).order as number[];
  const years = (await keyOf(db, timeline.id, 0)).years as number[];
  assertEquals(new Set(years).size, 5);
  assertEquals([...years].sort(), years);
  assertEquals((await answer(db, ME, timeline.id, 0, order)).points, 100);
  assertEquals((await answer(db, ME, timeline.id, 1, [...((await keyOf(db, timeline.id, 1)).order as number[])].reverse())).points, 0);
  const swapped = [...((await keyOf(db, timeline.id, 2)).order as number[])];
  [swapped[0], swapped[1]] = [swapped[1]!, swapped[0]!];
  assertEquals((await answer(db, ME, timeline.id, 2, swapped)).points, 90); // 9 of 10 pairs
  await assertRejects(() => answer(db, ME, timeline.id, 3, order), Error, 'every game');

  // An excluded game (game_overrides) is never asked about: "Saga" keeps 5 of its 6.
  await asOwner(db, `insert into public.game_overrides (igdb_id, action) values (1, 'exclude')`);
  const series = (await start(db, ME, 'series'))!;
  assertEquals(series.questions.length, 2); // "Saga" and "Quad"
  assert(series.questions.every((s) => s.games!.every((g) => Number(g.id) !== 1)));
  for (let q = 0; q < 2; q++) {
    const s = series.questions[q]!;
    assert(['Saga', 'Quad'].includes(s.series!));
    assertEquals(s.games!.length, s.series === 'Saga' ? 5 : 4);
  }
  const key = (await keyOf(db, series.id, 0)).order as number[];
  assertEquals((await answer(db, ME, series.id, 0, key)).correct, true);
  await answer(db, ME, series.id, 1, (await keyOf(db, series.id, 1)).order);

  // One new series ("Trio") and two you just played: a full round with repeats, not a round of one.
  await asOwner(db, `update public.games set collections = array['Trio'], release_year = 2040 + igdb_id where igdb_id between 40 and 43`);
  const again = (await start(db, ME, 'series'))!;
  assertEquals(again.questions.map((s) => s.series).sort(), ['Quad', 'Saga', 'Trio']);
});
