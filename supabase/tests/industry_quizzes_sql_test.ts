/**
 * Migration 000066: the Industry quizzes (Who Owns Them Now?, Engine Room,
 * Made Where?, First Out, Dev or Publisher, Best-Seller Showdown, Who Scored
 * It?, and the mix) on the quiz engine (000062).
 *   cd supabase/tests && deno test -A
 */
import type { PGlite } from '@electric-sql/pglite';
import { assert, assertEquals, assertRejects } from '@std/assert';

import { asOwner, asUser, freshDb, ME } from './_setup.ts';

type Q = {
  type: string;
  choices: (string | number)[];
  game?: number | null;
  name?: string;
  studio?: string;
  role?: string;
  kind?: string;
  items?: { name: string; year: number | null; game: number | null }[];
};
type Round = { id: string; kind: string; questions: Q[]; score: number; finished_at: string | null };
type Key = { answers?: (string | number)[]; roles?: { dev: string[]; pub: string[] }; later?: number[]; figures?: { name: string; millions: number }[] };
type Answer = { q: number; correct: boolean; points: number; reveal: Key };

const ENGINES = ["'{Unreal Engine 4}'", "'{Unreal Engine 5}'", "'{Unity}'", "'{Frostbite 3}'", "'{RE Engine}'", "'{Source 2}'", "'{id Tech 7}'", "'{Decima,Havok}'"];

/**
 * 120 pool games: 30 studios (5 countries), 12 publishers (every 10th game
 * self-published), 8 engine patterns, platforms that came later or didn't;
 * plus owners, best-sellers and credits.
 */
async function seed(db: PGlite, { sources = true } = {}) {
  await asOwner(db, `
    insert into public.games (igdb_id, name, release_year, genres, developers, publishers, engines, entry_type, launch_platform_ids, release_platform_ids)
    select g, 'Game ' || g, 1995 + (g % 23),
           array[(array['Action', 'RPG', 'Puzzle'])[1 + g % 3]],
           array['Studio ' || (g % 30)],
           case when g % 10 = 0 then array['Studio ' || (g % 30)] else array['Pub ' || (g % 12)] end,
           case g % 8 ${ENGINES.map((e, i) => `when ${i} then ${e}::text[]`).join(' ')} end,
           'game',
           case g % 4 when 0 then array[48] when 1 then array[6] when 2 then array[130] else array[9] end,
           case g % 4 when 0 then array[48, 6, 130, 167] when 1 then array[6, 48, 49] when 2 then array[130] else array[9, 48, 6, 169] end
      from generate_series(1, 120) g`);
  await asOwner(db, `insert into public.rate_rush_pool (game_id, rank, igdb_rating) select g, g, 70 from generate_series(1, 120) g`);
  await ownerScript(db, `
    insert into private.country_names (code, name) select * from (values (840, 'United States'), (392, 'Japan'), (826, 'United Kingdom'), (124, 'Canada'), (250, 'France'), (276, 'Germany')) c (code, name) on conflict do nothing;
    insert into public.studio_countries (name, country)
    select 'Studio ' || s, (array[840, 392, 826, 124, 250])[1 + s % 5] from generate_series(0, 29) s`);
  if (!sources) return;
  await ownerScript(db, `
    insert into private.industry_owners (studio_qid, studio, owner, chain, since, known_for, links)
    select 1000 + s, 'Owned Studio ' || s, (array['Owner A', 'Owner B', 'Owner C', 'Owner D'])[1 + s % 4],
           'Group → ' || (array['Owner A', 'Owner B', 'Owner C', 'Owner D'])[1 + s % 4], 2000 + s, 'Hit ' || s, 10 + s
      from generate_series(1, 16) s;
    insert into private.industry_sales (kind, name, millions, year, slug) values
      ('game', 'Seller 1', 200, 2011, 'sg1'), ('game', 'Seller 2', 100, 2013, 'sg2'), ('game', 'Seller 3', 95, 2017, null),
      ('game', 'Seller 4', 60, 2008, null), ('game', 'Seller 5', 50, 2006, null), ('game', 'Seller 6', 40, 2020, null),
      ('game', 'Seller 7', 33, 2001, null), ('game', 'Seller 8', 30, 2004, null), ('game', 'Seller 9', 21, 2019, null),
      ('game', 'Seller 10', 20, 2015, null), ('game', 'Seller 11', 12, 1996, null), ('game', 'Seller 12', 11, 1998, null),
      ('console', 'Box 1', 160, 2000, null), ('console', 'Box 2', 155, 2004, null), ('console', 'Box 3', 117, 2013, null),
      ('console', 'Box 4', 100, 2006, null), ('console', 'Box 5', 50, 2020, null), ('console', 'Box 6', 30, 1994, null),
      ('console', 'Box 7', 20, 1998, null), ('console', 'Box 8', 10, 1989, null);
    insert into public.award_games (slug, igdb_id, checked_at) values ('sg1', 1, now()), ('sg2', null, now());
    -- 24 scored games, 1990–2013: one composer each (every third two), the even ones a director too.
    insert into private.industry_credits (game_qid, slug, game, year, role, person, links)
    select 5000 + n, 'cg' || n, 'Scored ' || n, 1990 + n, 'composer', 'Composer ' || n, 20 + n from generate_series(1, 24) n
    union all
    select 5000 + n, 'cg' || n, 'Scored ' || n, 1990 + n, 'composer', 'Composer ' || (n + 100), 20 + n from generate_series(3, 24, 3) n
    union all
    select 5000 + n, 'cg' || n, 'Scored ' || n, 1990 + n, 'director', 'Director ' || n, 20 + n from generate_series(2, 24, 2) n;
    -- Composer 5 also directed game 6: never a wrong answer for game 6.
    insert into private.industry_credits (game_qid, slug, game, year, role, person, links) values (5006, 'cg6', 'Scored 6', 1996, 'director', 'Composer 5', 26);
    insert into public.award_games (slug, igdb_id, checked_at) select 'cg' || n, n, now() from generate_series(1, 6) n;`);
}

/** Several statements, one at a time (asOwner prepares one). */
async function ownerScript(db: PGlite, sql: string) {
  for (const statement of sql.split(/;\s*\n/).map((s) => s.trim()).filter((s) => s && !/^--[^\n]*$/.test(s))) await asOwner(db, statement);
}

const start = async (db: PGlite, kind: string) => (await asUser<{ r: Round | null }>(db, ME, `select to_jsonb(public.quiz_start($1)) r`, [kind]))[0]!.r;
const answer = async (db: PGlite, roundId: string, q: number, value: unknown) =>
  (await asUser<{ r: Answer }>(db, ME, `select to_jsonb(public.quiz_answer($1, $2, $3::jsonb)) r`, [roundId, q, JSON.stringify(value)]))[0]!.r;
const keyOf = async (db: PGlite, roundId: string, q: number) =>
  (await asOwner<{ key: Key }>(db, `select key from private.quiz_keys where round_id = '${roundId}' and q = ${q}`))[0]!.key;
const game = async (db: PGlite, id: number) =>
  (await asOwner<{ engines: string[]; launch_platform_ids: number[]; release_platform_ids: number[] }>(db, `select * from public.games where igdb_id = ${id}`))[0]!;

/** A pick-one question: exactly one choice is right; the right one scores 100. */
const rightChoice = (q: Q, key: Key) => {
  const right = q.choices.filter((c) => key.answers!.some((a) => String(a) === String(c)));
  assertEquals(right.length, 1, `${q.type}: ${JSON.stringify(q)} / ${JSON.stringify(key)}`);
  return right[0]!;
};

Deno.test('Industry quizzes: nothing to ask, no round; each deals 10 well-formed questions', async () => {
  const db = await freshDb({ through: 66 });
  for (const kind of ['owner', 'engine', 'country', 'first', 'devpub', 'sales', 'credits', 'industry']) assertEquals(await start(db, kind), null);
  await seed(db);
  for (const kind of ['owner', 'engine', 'country', 'first', 'devpub', 'sales', 'credits']) {
    const round = (await start(db, kind))!;
    assertEquals(round.questions.length, 10, kind);
    for (const [i, q] of round.questions.entries()) {
      assertEquals(q.type, kind);
      const key = await keyOf(db, round.id, i);
      assertEquals(new Set(q.choices.map(String)).size, q.choices.length, 'no choice twice');
      if (kind === 'devpub') {
        assertEquals(q.choices.length, 4);
        assertEquals(q.choices.filter((c) => key.roles!.dev.includes(String(c))).length, 1);
        assertEquals(q.choices.filter((c) => key.roles!.pub.includes(String(c))).length, 1);
      } else {
        assertEquals(q.choices.length, kind === 'sales' ? 2 : kind === 'first' ? (q.choices.length >= 3 ? q.choices.length : -1) : 4, kind);
        rightChoice(q, key);
      }
      // What the player sees never holds the answer.
      assertEquals(Object.keys(q).some((k) => ['answers', 'roles', 'figures', 'chain', 'later'].includes(k)), false);
    }
  }
  // Unknown types never reach the generic scorer: the hidden key decides.
  const status = await asUser<{ kind: string }>(db, ME, `select kind from public.quiz_status()`);
  assert(['owner', 'industry'].every((k) => status.some((s) => s.kind === k)));
});

Deno.test('Engine Room: wrong answers are other engine families; First Out: every choice is a console it came out on', async () => {
  const db = await freshDb({ through: 66 });
  await seed(db);
  const engine = (await start(db, 'engine'))!;
  for (const q of engine.questions) {
    const g = await game(db, q.game!);
    const families = g.engines.map((e) => e.toLowerCase().split(' ')[0]);
    const wrong = q.choices.filter((c) => !g.engines.includes(String(c)));
    assertEquals(wrong.length, 3);
    for (const c of wrong) assert(!families.includes(String(c).toLowerCase().split(' ')[0]), `${g.engines} vs ${c}`);
  }
  const first = (await start(db, 'first'))!;
  for (const [i, q] of first.questions.entries()) {
    const g = await game(db, q.game!);
    assert(q.choices.every((c) => g.release_platform_ids.includes(Number(c))));
    assertEquals(q.choices.filter((c) => g.launch_platform_ids.includes(Number(c))).length, 1);
    const key = await keyOf(db, first.id, i);
    assertEquals(key.later, g.release_platform_ids.filter((p) => !g.launch_platform_ids.includes(p)));
  }
  // Scoring: the launch console is right, a later one isn't; anything else is refused.
  const key0 = await keyOf(db, first.id, 0);
  const right = rightChoice(first.questions[0]!, key0);
  const wrong = first.questions[0]!.choices.find((c) => c !== right)!;
  assertEquals((await answer(db, first.id, 0, wrong)).points, 0);
  assertEquals((await answer(db, first.id, 1, rightChoice(first.questions[1]!, await keyOf(db, first.id, 1)))).points, 100);
  await assertRejects(() => answer(db, first.id, 2, 999), Error, 'Pick one of the choices');
  await assertRejects(() => answer(db, first.id, 2, [first.questions[2]!.choices[0]]), Error, 'Pick one of the choices');
});

Deno.test('Dev or Publisher: 50 points a role; both picks needed, from the choices', async () => {
  const db = await freshDb({ through: 66 });
  await seed(db);
  const round = (await start(db, 'devpub'))!;
  const pick = async (i: number) => {
    const key = await keyOf(db, round.id, i);
    const q = round.questions[i]!;
    const dev = q.choices.find((c) => key.roles!.dev.includes(String(c)))!;
    const pub = q.choices.find((c) => key.roles!.pub.includes(String(c)))!;
    const other = q.choices.find((c) => c !== dev && c !== pub)!;
    return { dev, pub, other };
  };
  // Self-published games (every 10th) never come up.
  assert(round.questions.every((q) => q.game! % 10 !== 0));
  const a = await pick(0);
  await assertRejects(() => answer(db, round.id, 0, { dev: a.dev }), Error, 'Pick a choice for each one');
  await assertRejects(() => answer(db, round.id, 0, { dev: a.dev, pub: 'Nobody' }), Error, 'Pick a choice for each one');
  await assertRejects(() => answer(db, round.id, 0, { dev: a.dev, pub: a.pub, extra: a.other }), Error, 'Pick a choice for each one');
  const both = await answer(db, round.id, 0, { dev: a.dev, pub: a.pub });
  assertEquals([both.points, both.correct], [100, true]);
  const b = await pick(1);
  assertEquals((await answer(db, round.id, 1, { dev: b.dev, pub: b.other })).points, 50);
  const c = await pick(2);
  const swapped = await answer(db, round.id, 2, { dev: c.pub, pub: c.dev });
  assertEquals([swapped.points, swapped.correct], [0, false]);
  assertEquals(swapped.reveal.roles!.dev.length >= 1, true); // the answer comes back once answered
});

Deno.test('Best-Seller Showdown: never a close call, the bigger seller wins; Who Scored It? never offers anyone credited', async () => {
  const db = await freshDb({ through: 66 });
  await seed(db);
  const sales = (await start(db, 'sales'))!;
  const seen = new Set<string>();
  for (const [i, q] of sales.questions.entries()) {
    const key = await keyOf(db, sales.id, i);
    const [x, y] = key.figures!;
    assert(Math.max(x!.millions, y!.millions) >= 1.25 * Math.min(x!.millions, y!.millions));
    assertEquals(key.answers, [x!.millions > y!.millions ? x!.name : y!.name]);
    const pair = q.items!.map((it) => it.name).sort().join('|');
    assert(!seen.has(pair), 'never the same pair twice');
    seen.add(pair);
    if (q.items!.some((it) => it.name === 'Seller 1')) assertEquals(q.items!.find((it) => it.name === 'Seller 1')!.game, 1); // its cover
  }
  const right = await answer(db, sales.id, 0, rightChoice(sales.questions[0]!, await keyOf(db, sales.id, 0)));
  assertEquals(right.points, 100);
  assertEquals(right.reveal.figures!.length, 2);

  const credits = (await start(db, 'credits'))!;
  // The games people play come first (scored games 1–6 are linked to pool games).
  assertEquals(credits.questions.filter((q) => q.game !== null).length, 6);
  for (const [i, q] of credits.questions.entries()) {
    const key = await keyOf(db, credits.id, i);
    const credited = (await asOwner<{ person: string }>(db, `select person from private.industry_credits where game = '${q.name}'`)).map((r) => r.person);
    rightChoice(q, key);
    assertEquals(q.choices.filter((c) => credited.includes(String(c))).length, 1, `${q.name}: ${q.choices}`);
    assert(key.answers!.every((a) => credited.includes(String(a))));
  }
});

Deno.test('Industry Mix: ten from all seven types, scored by type; Made Where? and owners hold up', async () => {
  const db = await freshDb({ through: 66 });
  await seed(db);
  const mix = (await start(db, 'industry'))!;
  assertEquals(mix.questions.length, 10);
  const types = new Set(mix.questions.map((q) => q.type));
  assertEquals(types.size, 7);
  let total = 0;
  for (const [i, q] of mix.questions.entries()) {
    const key = await keyOf(db, mix.id, i);
    const value = q.type === 'devpub'
      ? { dev: q.choices.find((c) => key.roles!.dev.includes(String(c))), pub: q.choices.find((c) => key.roles!.pub.includes(String(c))) }
      : rightChoice(q, key);
    const row = await answer(db, mix.id, i, value);
    assertEquals(row.points, 100, q.type);
    total += row.points;
  }
  const done = (await asOwner<{ score: number; finished_at: string | null }>(db, `select score, finished_at from public.quiz_rounds where id = '${mix.id}'`))[0]!;
  assertEquals([done.score, done.finished_at !== null], [total, true]);

  const country = (await start(db, 'country'))!;
  for (const [i, q] of country.questions.entries()) {
    const s = Number(q.studio!.replace('Studio ', ''));
    assertEquals((await keyOf(db, country.id, i)).answers, [['United States', 'Japan', 'United Kingdom', 'Canada', 'France'][s % 5]!]);
    assert(!q.choices.includes('Germany'), 'only countries some studio is from');
  }
  const owner = (await start(db, 'owner'))!;
  assertEquals(new Set(owner.questions.map((q) => q.studio)).size, 10);
});

Deno.test('Combined games, as on game pages: two listings of one game never meet; credits on either count', async () => {
  const db = await freshDb({ through: 66 });
  await seed(db);
  // "Seller 2" is another listing of Seller 1's game; "Scored 7" folds into game 1 like "Scored 1".
  await asOwner(db, `update public.award_games set igdb_id = 1 where slug in ('sg2')`);
  await asOwner(db, `insert into public.award_games (slug, igdb_id, checked_at) values ('cg7', 1, now())`);
  for (let n = 0; n < 4; n++) {
    const sales = (await start(db, 'sales'))!;
    for (const q of sales.questions) assert(!(q.items!.some((i) => i.name === 'Seller 1') && q.items!.some((i) => i.name === 'Seller 2')));
    const credits = (await start(db, 'credits'))!;
    const games = credits.questions.map((q) => q.game).filter((g) => g !== null);
    assertEquals(new Set(games).size, games.length, 'one question per combined game');
    for (const [i, q] of credits.questions.entries()) {
      if (q.game !== 1) continue;
      const key = await keyOf(db, credits.id, i);
      const credited = (await asOwner<{ person: string }>(db, `select person from private.industry_credits where game_qid in (5001, 5007) and role = '${q.role}'`)).map((r) => r.person);
      assertEquals([...key.answers!].sort(), [...new Set(credited)].sort());
      const everyone = (await asOwner<{ person: string }>(db, `select person from private.industry_credits where game_qid in (5001, 5007)`)).map((r) => r.person);
      assertEquals(q.choices.filter((c) => everyone.includes(String(c))).length, 1);
    }
    for (const r of [sales, credits]) await asOwner(db, `update public.quiz_rounds set finished_at = now() where id = '${r.id}'`);
  }
});

Deno.test('Industry quizzes on the real data (000067): owners, best-sellers and credits deal fast, one right answer each', async () => {
  const db = await freshDb({ through: 67 });
  await seed(db, { sources: false });
  for (const kind of ['owner', 'sales', 'credits', 'industry']) {
    for (let n = 0; n < 3; n++) {
      const t0 = performance.now();
      const round = (await start(db, kind))!;
      assert(performance.now() - t0 < 3000, `${kind} took ${performance.now() - t0}ms`);
      assertEquals(round.questions.length, 10, kind);
      for (const [i, q] of round.questions.entries()) {
        const key = await keyOf(db, round.id, i);
        if (q.type === 'devpub') continue;
        const right = rightChoice(q, key);
        if (q.type === 'credits') {
          const credited = (await asOwner<{ person: string }>(db, `select person from private.industry_credits where game = '${q.name!.replaceAll("'", "''")}'`)).map((r) => r.person);
          assertEquals(q.choices.filter((c) => credited.includes(String(c))).length, 1, `${q.name}: ${q.choices}`);
        }
        if (q.type === 'owner') {
          const owned = (await asOwner<{ owner: string }>(db, `select owner from private.industry_owners where studio = '${q.studio!.replaceAll("'", "''")}'`)).map((r) => r.owner);
          assertEquals(owned, [right]);
        }
      }
      // Finish it (all wrong where there's a wrong one) so the next deal is new.
      for (const [i, q] of round.questions.entries()) {
        const key = await keyOf(db, round.id, i);
        await answer(db, round.id, i, q.type === 'devpub' ? { dev: q.choices[0], pub: q.choices[1] } : q.choices.find((c) => !key.answers!.map(String).includes(String(c)))!);
      }
    }
  }
});
