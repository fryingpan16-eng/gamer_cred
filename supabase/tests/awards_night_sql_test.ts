/**
 * Migration 000064: Awards Night (The Game Awards / Spike Video Game Awards).
 *   cd supabase/tests && deno test -A
 */
import type { PGlite } from '@electric-sql/pglite';
import { assert, assertEquals, assertRejects } from '@std/assert';

import { asOwner, asUser, freshDb, ME, OTHER, setGuest } from './_setup.ts';

type Choice = { id: number; name: string };
type Q = { type: string; show: string; year?: number; category: string; choices: (Choice | number)[]; game?: Choice };
type Round = { id: string; show: string | null; year: number | null; questions: Q[]; score: number; finished_at: string | null };
type Key = { answer: number; nominees?: { name: string; won: boolean }[]; years?: number[] };
type Answer = { q: number; answer: number; correct: boolean; points: number; reveal: Key };

/**
 * Games 1–40 (1–30 from 2018, 31–35 from 2017, 36–40 from 2019), all in the pool.
 * The Game Awards 2018: six categories; Best Indie also lists "Game 17", which
 * has no IGDB link (so game 17 must never be dealt as "not nominated" there).
 * 2017: Game of the Year 31–34 (31 won); 2014: 36–38 (36 won), so the show
 * runs 2014–2018 and year questions have years to choose from.
 */
const CATEGORIES: [string, number[], number | null][] = [
  ['Game of the Year', [1, 2, 3, 4, 5], 1],
  ['Best Role Playing', [6, 7, 8, 9], 6],
  ['Best Action', [10, 11, 12, 13], 10],
  ['Best Indie', [14, 15, 16], 14],
  ['Best Fighting', [18, 19, 20], 18],
  ['Best Sports/Racing', [21, 22, 23], 21],
];

/** The award key the importer writes ("Best Sports/Racing" → bestsportsracing). */
const award = (category: string) => category.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Several statements as the owner. */
const run = async (db: PGlite, sql: string) => void (await db.exec(`reset role; ${sql}`));

async function seed(db: PGlite) {
  await run(db, `
    insert into public.games (igdb_id, name, release_year, genres, entry_type)
    select g, 'Game ' || g, case when g <= 30 then 2018 when g <= 35 then 2017 else 2019 end,
           array[(array['Action', 'RPG', 'Puzzle'])[1 + g % 3]], 'game'
      from generate_series(1, 40) g;
    insert into public.rate_rush_pool (game_id, rank, igdb_rating) select g, g, 70 from generate_series(1, 40) g;`);
  const rows = CATEGORIES.flatMap(([category, ids, winner]) =>
    ids.map((id) => `('tga', 2018, '${category}', '${award(category)}', ${id === winner}, 'g${id}', 'Game ${id}')`),
  );
  rows.push(`('tga', 2018, 'Best Indie', 'bestindie', false, null, 'Game 17')`);
  rows.push(...[31, 32, 33, 34].map((id) => `('tga', 2017, 'Game of the Year', 'gameoftheyear', ${id === 31}, 'g${id}', 'Game ${id}')`));
  rows.push(...[36, 37, 38].map((id) => `('tga', 2014, 'Game of the Year', 'gameoftheyear', ${id === 36}, 'g${id}', 'Game ${id}')`));
  await run(db, `
    insert into private.award_nominations (show, year, category, award, won, slug, title) values ${rows.join(', ')};
    insert into public.award_games (slug, igdb_id, checked_at)
    select distinct slug, substr(slug, 2)::bigint, now() from private.award_nominations where slug is not null;`);
}

const start = async (db: PGlite, uid: string, show: string | null, year: number | null) =>
  (await asUser<{ r: Round | null }>(db, uid, `select to_jsonb(public.awards_start($1, $2)) r`, [show, year]))[0]!.r;
const answer = async (db: PGlite, uid: string, roundId: string, q: number, value: number) =>
  (await asUser<{ r: Answer }>(db, uid, `select to_jsonb(public.awards_answer($1, $2, $3)) r`, [roundId, q, value]))[0]!.r;
const keyOf = async (db: PGlite, roundId: string, q: number) =>
  (await asOwner<{ key: Key }>(db, `select key from private.awards_keys where round_id = '${roundId}' and q = ${q}`))[0]!.key;
const idsOf = (q: Q) => q.choices.map((c) => (typeof c === 'number' ? c : c.id));

/** Checks a question against the seed: exactly one right answer, and it's the key's. */
function checkQuestion(q: Q, key: Key) {
  const nominees = new Map(CATEGORIES.map(([c, ids, w]) => [c, { ids, w }]));
  const cat =
    q.year === 2017 ? { ids: [31, 32, 33, 34], w: 31 } : q.year === 2014 ? { ids: [36, 37, 38], w: 36 } : nominees.get(q.category)!;
  const ids = idsOf(q);
  assertEquals(new Set(ids).size, ids.length, 'no repeated choices');
  if (q.type === 'nominee') {
    assertEquals(ids.length, 4);
    assertEquals(ids.filter((i) => cat.ids.includes(i) || (q.category === 'Best Indie' && i === 17)), [key.answer]);
  } else if (q.type === 'winner') {
    assert(ids.every((i) => cat.ids.includes(i)));
    assertEquals(key.answer, cat.w);
  } else if (q.type === 'snub') {
    assertEquals(ids.length, 4);
    assertEquals(ids.filter((i) => !cat.ids.includes(i)), [key.answer]);
    assert(!(q.category === 'Best Indie' && key.answer === 17), 'an unlinked nominee is still a nominee');
  } else {
    assertEquals(q.type, 'year');
    assertEquals(ids.length, 4);
    assertEquals(ids.filter((y) => key.years!.includes(y)).length, 1);
  }
  if (q.type !== 'year') {
    // The reveal lists every nominee, the unlinked one too, winner first.
    const names = key.nominees!.map((n) => n.name);
    if (q.category === 'Best Indie') assert(names.includes('Game 17'));
    if (cat.w !== null && q.year !== 2026) assertEquals(key.nominees![0], { name: `Game ${cat.w}`, won: true });
  }
}

Deno.test('Awards Night: nothing to play without data; guests and strangers are kept out; answers stay hidden', async () => {
  const db = await freshDb();
  assertEquals(await asUser(db, ME, `select * from public.awards_ceremonies()`), []);
  assertEquals(await start(db, ME, 'tga', 2018), null);
  await seed(db);
  await assertRejects(() => start(db, ME, 'oscars', 2018), Error, 'Unknown ceremony');
  await assertRejects(() => start(db, ME, 'tga', null), Error, 'Unknown ceremony');
  await setGuest(db, true);
  await assertRejects(() => start(db, ME, 'tga', 2018), Error, 'Sign up');
  await setGuest(db, false);

  const round = (await start(db, ME, 'tga', 2018))!;
  assertEquals((await start(db, ME, 'tga', 2018))!.id, round.id); // the open round comes back
  assertEquals(Object.keys(round).sort(), ['created_at', 'finished_at', 'id', 'questions', 'score', 'show', 'user_id', 'year']);
  for (const q of round.questions) assertEquals(Object.keys(q).sort(), ['category', 'choices', 'show', 'type', 'year']);

  // Nobody reads the history, the slugs or the keys; nobody writes rounds or answers.
  await assertRejects(() => asUser(db, ME, `select * from private.award_nominations`), Error, 'permission denied');
  await assertRejects(() => asUser(db, ME, `select * from public.award_games`), Error, 'permission denied');
  await assertRejects(() => asUser(db, ME, `select * from private.awards_keys`), Error, 'permission denied');
  await assertRejects(() => asUser(db, ME, `select * from private.award_noms(null, null)`), Error, 'permission denied');
  await assertRejects(
    () => asUser(db, ME, `insert into public.awards_answers (round_id, user_id, q, answer, reveal, correct, points) values ($1, $2, 0, 1, '{}', true, 100)`, [round.id, ME]),
    Error,
  );
  await asUser(db, ME, `update public.awards_rounds set score = 1000`); // no update policy: changes nothing
  assertEquals((await asOwner<{ score: number }>(db, `select score from public.awards_rounds where id = '${round.id}'`))[0]!.score, 0);
  assertEquals(await asUser(db, OTHER, `select id from public.awards_rounds`), []);
  await assertRejects(() => answer(db, OTHER, round.id, 0, idsOf(round.questions[0]!)[0]!), Error, 'This round has ended');
  for (const fn of ['awards_start(text, integer)', 'awards_answer(uuid, integer, bigint)', 'awards_ceremonies()']) {
    assertEquals((await asOwner<{ ok: boolean }>(db, `select has_function_privilege('anon', 'public.${fn}', 'execute') ok`))[0]!.ok, false, fn);
  }
});

Deno.test('Awards Night: a ceremony asks each category once, ends on Game of the Year, and every question has one right answer', async () => {
  const db = await freshDb();
  await seed(db);
  for (let i = 0; i < 25; i++) {
    const rows = await asOwner<{ question: Q; key: Key }>(db, `select * from private.awards_build('tga', 2018, 10, '{}')`);
    assertEquals(rows.length, 6);
    assertEquals(new Set(rows.map((r) => r.question.category)).size, 6);
    const last = rows[5]!;
    assertEquals([last.question.category, last.question.type], ['Game of the Year', 'winner']);
    for (const r of rows) {
      assertEquals([r.question.show, r.question.year], ['tga', 2018]);
      checkQuestion(r.question, r.key);
    }
  }
  // The three kinds all turn up.
  const kinds = await asOwner<{ t: string }>(db, `
    select distinct b.question ->> 'type' t from generate_series(1, 10) s cross join lateral private.awards_build('tga', 2018, 10, '{}') b`);
  assertEquals(kinds.map((k) => k.t).sort(), ['nominee', 'snub', 'winner']);
});

Deno.test('Awards Night: answering scores on the server, once, from the choices; the round finishes with its score', async () => {
  const db = await freshDb();
  await seed(db);
  const round = (await start(db, ME, 'tga', 2018))!;
  const key0 = await keyOf(db, round.id, 0);
  const wrong = idsOf(round.questions[0]!).find((i) => i !== key0.answer)!;
  await assertRejects(() => answer(db, ME, round.id, 0, 999), Error, 'Pick one of the choices');
  await assertRejects(() => answer(db, ME, round.id, 9, key0.answer), Error, "isn't in this round");
  const a = await answer(db, ME, round.id, 0, wrong);
  assertEquals([a.correct, a.points], [false, 0]);
  assertEquals(a.reveal.answer, key0.answer);
  await assertRejects(() => answer(db, ME, round.id, 0, key0.answer), Error, "You've answered that one");

  for (let q = 1; q < round.questions.length; q++) {
    const r = await answer(db, ME, round.id, q, (await keyOf(db, round.id, q)).answer);
    assertEquals([r.correct, r.points], [true, 100]);
  }
  const done = (await asUser<{ score: number; finished_at: string | null }>(db, ME, `select score, finished_at from public.awards_rounds where id = $1`, [round.id]))[0]!;
  assertEquals(done.score, 500);
  assert(done.finished_at !== null);
  await assertRejects(() => answer(db, ME, round.id, 1, 1), Error, 'This round has ended');

  const cer = await asUser<{ show: string | null; year: number | null; best: number; played: number; open_total: number | null }>(
    db, ME, `select show, year, best, played, open_total from public.awards_ceremonies()`);
  // The mix first, then the ceremonies with enough categories (2017 has only one).
  assertEquals(cer.map((c) => [c.show, c.year]), [[null, null], ['tga', 2018]]);
  assertEquals([cer[1]!.best, cer[1]!.played, cer[1]!.open_total], [500, 1, null]);
});

Deno.test('Awards Night: starting another ceremony ends the open round; the mix asks years too', async () => {
  const db = await freshDb();
  await seed(db);
  const first = (await start(db, ME, 'tga', 2018))!;
  await answer(db, ME, first.id, 0, (await keyOf(db, first.id, 0)).answer);
  const mix = (await start(db, ME, null, null))!;
  assert(mix.id !== first.id);
  const ended = (await asUser<{ score: number; finished_at: string | null }>(db, ME, `select score, finished_at from public.awards_rounds where id = $1`, [first.id]))[0]!;
  assertEquals(ended.score, 100);
  assert(ended.finished_at !== null);
  const open = await asUser<{ open_answered: number; open_total: number | null }>(db, ME, `select open_answered, open_total from public.awards_ceremonies() where show is null`);
  assertEquals(open[0]!.open_total, mix.questions.length);

  // Year questions: the winner's year among others it didn't win; any year it won counts.
  let years = 0;
  for (let i = 0; i < 40; i++) {
    for (const r of await asOwner<{ question: Q; key: Key }>(db, `select * from private.awards_build(null, null, 10, '{}')`)) {
      checkQuestion(r.question, r.key);
      if (r.question.type === 'year') {
        years++;
        assertEquals(Object.keys(r.question).sort(), ['category', 'choices', 'game', 'show', 'type']);
      }
    }
  }
  assert(years > 0, 'the mix asks years');
});

Deno.test('Awards Night: excluded games are never dealt; merges follow; a ceremony without a winner yet still plays', async () => {
  const db = await freshDb();
  await seed(db);
  await asOwner(db, `insert into public.game_overrides (igdb_id, action) values (25, 'exclude'), (7, 'exclude')`);
  for (let i = 0; i < 15; i++) {
    for (const r of await asOwner<{ question: Q }>(db, `select * from private.awards_build('tga', 2018, 10, '{}')`)) {
      assert(!idsOf(r.question).includes(25) && !idsOf(r.question).includes(7));
    }
  }
  await run(db, `
    insert into public.games (igdb_id, name, release_year, entry_type) values (99, 'Game 6 Remastered', 2018, 'game');
    insert into public.game_merges (from_id, to_id) values (6, 99);`);
  assertEquals((await asOwner<{ igdb_id: number }>(db, `select igdb_id from public.award_games where slug = 'g6'`))[0]!.igdb_id, 99);

  // Nominees announced, ceremony not held yet: no winner questions, the finale asks something else.
  await asOwner(db, `update private.award_nominations set won = false where year = 2018`);
  for (let i = 0; i < 10; i++) {
    const rows = await asOwner<{ question: Q }>(db, `select * from private.awards_build('tga', 2018, 10, '{}')`);
    assert(rows.length >= 5);
    assert(rows.every((r) => r.question.type !== 'winner'));
    assertEquals(rows.at(-1)!.question.category, 'Game of the Year');
  }
});

Deno.test('Awards Night: the real award history builds a full round for every ceremony', async () => {
  const db = await freshDb({ through: 65 });
  // Stand-in games for every slug (named after the record, out in the ceremony's year), all in the pool.
  await run(db, `
    update public.award_games a set igdb_id = s.n, checked_at = now()
      from (select slug, row_number() over (order by slug) n from public.award_games) s where s.slug = a.slug;
    insert into public.games (igdb_id, name, release_year, entry_type)
    select distinct on (a.igdb_id) a.igdb_id, n.title, n.year, 'game'
      from public.award_games a join private.award_nominations n on n.slug = a.slug
     order by a.igdb_id, n.year;
    insert into public.rate_rush_pool (game_id, rank, igdb_rating) select igdb_id, igdb_id, 70 from public.games;
    -- A realistic pool around them: 3,000 more games, 2002–2027.
    insert into public.games (igdb_id, name, release_year, entry_type)
    select 100000 + g, 'Filler ' || g, 2002 + g % 26, 'game' from generate_series(1, 3000) g;
    insert into public.rate_rush_pool (game_id, rank, igdb_rating) select 100000 + g, 100000 + g, 70 from generate_series(1, 3000) g;`);
  const ceremonies = await asUser<{ show: string | null; year: number | null }>(db, ME, `select show, year from public.awards_ceremonies()`);
  assertEquals(ceremonies.filter((c) => c.show === 'spike').length, 11);
  assert(ceremonies.filter((c) => c.show === 'tga').length >= 12);
  for (const c of ceremonies.filter((x) => x.show !== null)) {
    const t = performance.now();
    const rows = await asOwner<{ question: Q }>(db, `select * from private.awards_build('${c.show}', ${c.year}, 10, '{}')`);
    // Dealing stays quick with a big games table (it once scanned every game per decoy: 16 s a round).
    assert(performance.now() - t < 3000, `${c.show} ${c.year}: ${(performance.now() - t).toFixed(0)} ms`);
    assertEquals(rows.length, 10, `${c.show} ${c.year}`);
    assertEquals(rows.at(-1)!.question.category, 'Game of the Year', `${c.show} ${c.year}`);
  }
});

Deno.test('Awards Night: a renamed award still counts: its nominees under the old name are never dealt as "not nominated"', async () => {
  const db = await freshDb();
  await seed(db);
  // 2019 renames Best Fighting; 2017's Best Fighting nominees (35, 39) came out near 2018's.
  await run(db, `
    insert into private.award_nominations (show, year, category, award, won, slug, title) values
      ('tga', 2017, 'Best Fighting Game', 'bestfighting', true, 'g35', 'Game 35'),
      ('tga', 2017, 'Best Fighting Game', 'bestfighting', false, 'g39', 'Game 39'),
      ('tga', 2019, 'Best Fighting Game', 'bestfighting', true, 'g40', 'Game 40'),
      ('tga', 2019, 'Best Fighting Game', 'bestfighting', false, 'g19', 'Game 19');
    insert into public.award_games (slug, igdb_id, checked_at) values ('g39', 39, now()), ('g40', 40, now()), ('g35', 35, now())
      on conflict (slug) do update set igdb_id = excluded.igdb_id, checked_at = excluded.checked_at;`);
  for (let i = 0; i < 40; i++) {
    for (const type of ['nominee', 'snub']) {
      for (const r of await asOwner<{ question: Q; key: Key }>(db, `select * from private.awards_question('tga', 2018, 'Best Fighting', '${type}')`)) {
        const notNominated = type === 'nominee' ? idsOf(r.question).filter((x) => x !== r.key.answer) : [r.key.answer];
        for (const id of notNominated) assert(![35, 39, 40, 19].includes(id), `${type}: ${id} was nominated under the other name`);
      }
    }
  }
  // "Which year": Game 18 won Best Fighting in 2018 and (renamed) 2019... give it the 2019 win too.
  await run(db, `update private.award_nominations set slug = 'g18' where year = 2019 and slug = 'g40'`);
  for (let i = 0; i < 20; i++) {
    const [r] = await asOwner<{ question: Q; key: Key }>(db, `select * from private.awards_question('tga', 2018, 'Best Fighting', 'year')`);
    assertEquals(r!.key.years!.sort(), [2018, 2019]);
    assertEquals((r!.question.choices as number[]).filter((y) => y === 2019), [], 'a year it also won is never a wrong choice');
  }
});

Deno.test('Awards Night: a ceremony that cannot be dealt leaves the open round alone; the mix remembers year questions too', async () => {
  const db = await freshDb();
  await seed(db);
  const open = (await start(db, ME, 'tga', 2018))!;
  assertEquals(await start(db, ME, 'tga', 2017), null); // one category: not enough to deal
  const still = (await asUser<{ finished_at: string | null }>(db, ME, `select finished_at from public.awards_rounds where id = $1`, [open.id]))[0]!;
  assertEquals(still.finished_at, null);
  assertEquals((await start(db, ME, 'tga', 2018))!.id, open.id);

  // Mix rounds don't repeat a ceremony's category while fresh ones are left, year questions included.
  await asOwner(db, `update public.awards_rounds set finished_at = now() where id = '${open.id}'`);
  const mix = (await start(db, ME, null, null))!;
  await asOwner(db, `update public.awards_rounds set finished_at = now() where id = '${mix.id}'`);
  const asked = new Set<string>();
  for (const [i, q] of mix.questions.entries()) {
    const year = q.type === 'year' ? (await keyOf(db, mix.id, i)).answer : q.year;
    asked.add(`${q.show}:${year}:${q.category}`);
  }
  const recent = await asOwner<{ question: Q; key: Key }>(db, `select * from private.awards_build(null, null, 10, '${`{${[...asked].map((a) => `"${a}"`).join(',')}}`}')`);
  for (const r of recent) {
    const year = r.question.type === 'year' ? r.key.answer : r.question.year;
    assert(!asked.has(`${r.question.show}:${year}:${r.question.category}`));
  }
});
