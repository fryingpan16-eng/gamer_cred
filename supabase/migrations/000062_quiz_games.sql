-- =============================================================================
-- gamer_cred — 000062 Quiz games (2026-12-09)
--
-- Six quick quizzes on the Play tab, all from IGDB data we already keep in
-- public.games (the Rate Rush pool's 1,000 most played games):
--
--   zoom      Zoom Out: a cover starts zoomed into one spot; name the game
--             (4 choices). Each "zoom out" step costs 25 of its 100 points.
--   studio    Studio Match: which studio made it? (4 choices; the wrong ones
--             made games in the same genres around the same years.)
--   platform  Platform Detective: which of these consoles did it launch on?
--             Pick all that apply (6 choices, the decoys from the same era
--             and never ones it came out on later).
--   odd       Odd One Out: 4 games, 3 share a studio, a series or a release
--             year. Pick the one that doesn't (built so only one answer works).
--   timeline  Timeline: put 5 games in release order.
--   series    Series Order: put a series' games in release order.
--
-- One engine for all six: a round's questions are in quiz_rounds (what you
-- see), the answers in private.quiz_keys (nobody can read them), and
-- quiz_answer() scores on the server and only then hands back the answer.
-- Rounds: 10 questions (Timeline and Series Order: 5). Guests can't play.
--
-- Also: public.games keeps each game's cover (image id) and its IGDB series
-- ("collections"), written by igdb-proxy like the rest of the row.
-- =============================================================================

-- ---- 1. the game data the quizzes need -----------------------------------------------------------
alter table public.games add column if not exists cover_image_id text;
alter table public.games add column if not exists collections text[] not null default '{}';

comment on column public.games.cover_image_id is 'IGDB cover image id (000062), written by igdb-proxy. Zoom Out shows it.';
comment on column public.games.collections is 'IGDB series ("collections", 000062), written by igdb-proxy. Odd One Out and Series Order read them.';

-- Covers we already have cached (the rest arrive with igdb-proxy's next write of each game).
update public.games g
   set cover_image_id = c.data -> 'results' -> 0 ->> 'coverImageId'
  from public.igdb_cache c
 where c.cache_key = 'game:v3:igdb:' || g.igdb_id
   and g.cover_image_id is null
   and jsonb_typeof(c.data -> 'results' -> 0 -> 'coverImageId') = 'string';

-- ---- 2. rounds, answers and the hidden keys ------------------------------------------------------
create table if not exists public.quiz_rounds (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  kind        text not null check (kind in ('zoom', 'studio', 'platform', 'odd', 'timeline', 'series')),
  -- What the player sees, one object per question (never the answer).
  questions   jsonb not null check (jsonb_typeof(questions) = 'array' and jsonb_array_length(questions) between 1 and 10),
  score       integer not null default 0,
  created_at  timestamptz not null default now(),
  finished_at timestamptz
);

comment on table public.quiz_rounds is
  'Quiz games (000062): one round of one quiz. Written only by quiz_start / quiz_answer; answers live in private.quiz_keys.';

create unique index if not exists uq_quiz_rounds_open on public.quiz_rounds (user_id, kind) where finished_at is null;
create index if not exists idx_quiz_rounds_user_kind on public.quiz_rounds (user_id, kind, created_at desc);

create table if not exists public.quiz_answers (
  round_id    uuid not null references public.quiz_rounds (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  q           smallint not null check (q between 0 and 9),
  -- Zoom Out: how many times you zoomed out before answering (0–3).
  hints       smallint not null default 0 check (hints between 0 and 3),
  answer      jsonb,
  -- The answer, handed back once you've answered.
  reveal      jsonb,
  correct     boolean,
  points      smallint check (points between 0 and 100),
  answered_at timestamptz,
  primary key (round_id, q)
);

create index if not exists idx_quiz_answers_user on public.quiz_answers (user_id);

create table if not exists private.quiz_keys (
  round_id uuid not null references public.quiz_rounds (id) on delete cascade,
  q        smallint not null,
  key      jsonb not null,
  -- The game asked about, so it isn't asked again for 30 days. Kept here, not
  -- in quiz_rounds: in Zoom Out and Odd One Out it IS the answer.
  subject  bigint,
  primary key (round_id, q)
);

alter table private.quiz_keys enable row level security; -- no policies: only the functions below read it
revoke all on table private.quiz_keys from public, anon, authenticated;

alter table public.quiz_rounds enable row level security;
alter table public.quiz_answers enable row level security;
drop policy if exists "quiz_rounds: owner read" on public.quiz_rounds;
create policy "quiz_rounds: owner read" on public.quiz_rounds
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "quiz_answers: owner read" on public.quiz_answers;
create policy "quiz_answers: owner read" on public.quiz_answers
  for select to authenticated using ((select auth.uid()) = user_id);
-- No insert / update / delete policies: the functions below write.

drop trigger if exists quiz_rounds_hourly_limit on public.quiz_rounds;
create trigger quiz_rounds_hourly_limit before insert on public.quiz_rounds
  for each row execute function private.hourly_insert_limit(
    'user_id', 'quiz_round', '60', 'That''s a lot of quizzes this hour. Try again in a bit.');

-- ---- 3. shared helpers -----------------------------------------------------------------------------
-- The pool's games with their stored data. Subjects come from the 500 most
-- played (recognisable), decoys from all 1,000. A game an admin excluded
-- (game_overrides) is left out at once, not at the pool's next weekly build.
create or replace function private.quiz_games(p_max_rank integer)
returns setof public.games
language sql
stable
security definer
set search_path = ''
as $$
  select g.*
    from public.rate_rush_pool p
    join public.games g on g.igdb_id = p.game_id
   where p.rank <= p_max_rank
     and coalesce(g.entry_type, 'game') in ('game', 'remake')
     and not exists (select 1 from public.game_overrides o where o.igdb_id = g.igdb_id and o.action = 'exclude');
$$;

-- What all these games have in common, in words, or null: a studio, an IGDB
-- series, or a release year. Odd One Out uses it to make sure only one game
-- can be the odd one.
create or replace function private.quiz_link_of(p_ids bigint[])
returns text
language sql
stable
security definer
set search_path = ''
as $$
  with g as (select * from public.games x where x.igdb_id = any (p_ids))
  select case
    when (select count(*) from g) < cardinality(p_ids) then null
    else coalesce(
      (select 'All made by ' || d
         from unnest((select g1.developers from g g1 limit 1)) d
        where (select bool_and(d = any (x.developers)) from g x)
        limit 1),
      (select 'All in the ' || c || ' series'
         from unnest((select g1.collections from g g1 limit 1)) c
        where (select bool_and(c = any (x.collections)) from g x)
        limit 1),
      (select 'All released in ' || min(x.release_year)
         from g x
       having count(distinct x.release_year) = 1 and count(x.release_year) = count(*))
    )
  end;
$$;

-- Pairs in the right order, out of all pairs, as 0–100 (Timeline, Series Order).
create or replace function private.quiz_order_points(p_answer bigint[], p_order bigint[])
returns smallint
language sql
immutable
set search_path = ''
as $$
  select round(100.0 * count(*) / greatest(cardinality(p_order) * (cardinality(p_order) - 1) / 2, 1))::smallint
    from unnest(p_order) with ordinality k1 (id, i)
    join unnest(p_order) with ordinality k2 (id, j) on k1.i < k2.j
    join unnest(p_answer) with ordinality a1 (id, pi) on a1.id = k1.id
    join unnest(p_answer) with ordinality a2 (id, pj) on a2.id = k2.id
   where a1.pi < a2.pj;
$$;

-- ---- 4. building a round, one function per quiz ------------------------------------------------------
-- Each returns up to p_n questions: (what you see, the hidden answer, the game asked about).

create or replace function private.quiz_build_zoom(p_n integer, p_exclude bigint[])
returns table (question jsonb, key jsonb, subject bigint)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_game record;
  v_choices jsonb;
begin
  for v_game in
    select g.igdb_id, g.name, g.cover_image_id, g.genres, g.release_year, g.collections
      from private.quiz_games(500) g
     where g.cover_image_id is not null and not (g.igdb_id = any (p_exclude))
     order by random()
     limit p_n
  loop
    -- Three wrong names: similar games (genre, years), never from the same series.
    select jsonb_agg(jsonb_build_object('id', c.igdb_id, 'name', c.name) order by random()) into v_choices
      from (
        select v_game.igdb_id as igdb_id, v_game.name as name
        union all
        (select d.igdb_id, d.name
           from private.quiz_games(1000) d
          where d.igdb_id <> v_game.igdb_id
            and lower(d.name) <> lower(v_game.name)
            and not (d.collections && v_game.collections)
          order by (d.genres && v_game.genres) desc,
                   abs(coalesce(d.release_year, 0) - coalesce(v_game.release_year, 0)) <= 5 desc,
                   random()
          limit 3)
      ) c;
    if jsonb_array_length(v_choices) < 4 then
      continue;
    end if;
    question := jsonb_build_object(
      'cover', v_game.cover_image_id,
      -- Where the zoom starts (fractions of the cover).
      'fx', round((0.2 + random() * 0.6)::numeric, 2),
      'fy', round((0.2 + random() * 0.6)::numeric, 2),
      'choices', v_choices);
    key := jsonb_build_object('id', v_game.igdb_id, 'name', v_game.name);
    subject := v_game.igdb_id;
    return next;
  end loop;
end;
$$;

create or replace function private.quiz_build_studio(p_n integer, p_exclude bigint[])
returns table (question jsonb, key jsonb, subject bigint)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_game record;
  v_decoys text[];
begin
  for v_game in
    select g.igdb_id, g.name, g.release_year, g.genres, g.developers
      from private.quiz_games(500) g
     where cardinality(g.developers) between 1 and 3 and not (g.igdb_id = any (p_exclude))
     order by random()
     limit p_n
  loop
    -- Studios behind games in the same genres around the same years.
    select array_agg(x.dev) into v_decoys
      from (
        select dd as dev
          from private.quiz_games(1000) d
          cross join lateral unnest(d.developers) dd
         where not (dd = any (v_game.developers))
         group by dd
         order by bool_or(d.genres && v_game.genres
                          and abs(coalesce(d.release_year, 0) - coalesce(v_game.release_year, 0)) <= 6) desc,
                  bool_or(d.genres && v_game.genres) desc,
                  random()
         limit 3
      ) x;
    if coalesce(cardinality(v_decoys), 0) < 3 then
      continue;
    end if;
    question := jsonb_build_object(
      'game', v_game.igdb_id, 'name', v_game.name, 'year', v_game.release_year,
      'choices', (select jsonb_agg(c order by random()) from unnest(v_decoys || v_game.developers[1]) c));
    key := jsonb_build_object('developers', to_jsonb(v_game.developers));
    subject := v_game.igdb_id;
    return next;
  end loop;
end;
$$;

-- The consoles Platform Detective asks about (src/constants/platforms.ts, minus Mac / Linux / PC handhelds).
create or replace function private.quiz_platforms()
returns bigint[]
language sql
immutable
set search_path = ''
as $$
  select array[6, 167, 48, 9, 8, 7, 46, 38, 169, 49, 12, 11, 508, 130, 41, 5, 21, 4, 19, 18, 37, 20, 24, 22, 33, 23, 32, 29, 39, 34]::bigint[];
$$;

create or replace function private.quiz_build_platform(p_n integer, p_exclude bigint[])
returns table (question jsonb, key jsonb, subject bigint)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_game record;
  v_launch bigint[];
  v_group text;
  v_decoys bigint[];
begin
  for v_game in
    select g.igdb_id, g.name, g.release_year, g.launch_platform_ids, g.release_platform_ids
      from private.quiz_games(500) g
     where (select count(*) from unnest(g.launch_platform_ids) l where l = any (private.quiz_platforms())) between 1 and 4
       and not (g.igdb_id = any (p_exclude))
     order by random()
     limit p_n
  loop
    v_launch := array(select l from unnest(v_game.launch_platform_ids) l where l = any (private.quiz_platforms()) order by l);
    v_group := public.platform_group_of(v_game.launch_platform_ids, v_game.release_platform_ids);
    -- Consoles of the same era it never came out on.
    select array_agg(x.pid) into v_decoys
      from (
        select pid
          from unnest(private.quiz_platforms()) pid
          left join public.platform_generations pg on pg.platform_id = pid
         where not (pid = any (v_game.release_platform_ids)) and not (pid = any (v_launch))
         order by case
                    when v_group ~ '^[0-9]$' and pg.generation ~ '^[0-9]$' then abs(v_group::integer - pg.generation::integer) <= 1
                    else coalesce(pg.generation, '') in ('7', '8', '9', 'pc', 'mobile')
                  end desc,
                  random()
         limit 6 - cardinality(v_launch)
      ) x;
    question := jsonb_build_object(
      'game', v_game.igdb_id, 'name', v_game.name, 'year', v_game.release_year,
      'choices', (select jsonb_agg(c order by random()) from unnest(v_launch || coalesce(v_decoys, '{}')) c));
    key := jsonb_build_object('launch', to_jsonb(v_launch));
    subject := v_game.igdb_id;
    return next;
  end loop;
end;
$$;

create or replace function private.quiz_build_odd(p_n integer)
returns table (question jsonb, key jsonb, subject bigint)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_used bigint[] := '{}';
  v_type text;
  v_value text;
  v_three bigint[];
  v_odd bigint;
  v_four bigint[];
  v_ok boolean;
  v_one bigint;
  v_tries integer;
  v_genres text[];
begin
  for i in 1 .. p_n loop
    v_tries := 0;
    loop
      v_tries := v_tries + 1;
      exit when v_tries > 40;
      v_type := (array['developer', 'series', 'year'])[1 + floor(random() * 3)::integer];
      v_three := null;
      v_value := null;

      if v_type = 'developer' then
        select dd into v_value
          from private.quiz_games(1000) d cross join lateral unnest(d.developers) dd
         group by dd having count(*) >= 3 order by random() limit 1;
        select array_agg(x.igdb_id) into v_three
          from (select d.igdb_id from private.quiz_games(1000) d
                 where v_value = any (d.developers) and not (d.igdb_id = any (v_used)) order by random() limit 3) x;
      elsif v_type = 'series' then
        select cc into v_value
          from private.quiz_games(1000) d cross join lateral unnest(d.collections) cc
         group by cc having count(*) >= 3 order by random() limit 1;
        select array_agg(x.igdb_id) into v_three
          from (select d.igdb_id from private.quiz_games(1000) d
                 where v_value = any (d.collections) and not (d.igdb_id = any (v_used)) order by random() limit 3) x;
      else
        select d.release_year::text into v_value
          from private.quiz_games(1000) d where d.release_year is not null
         group by d.release_year having count(*) >= 3 order by random() limit 1;
        select array_agg(x.igdb_id) into v_three
          from (select d.igdb_id from private.quiz_games(1000) d
                 where d.release_year::text = v_value and not (d.igdb_id = any (v_used)) order by random() limit 3) x;
      end if;
      continue when v_value is null or coalesce(cardinality(v_three), 0) < 3;

      -- The odd one: close enough to fool you (same genres, or a year or two off).
      select g.genres into v_genres from public.games g where g.igdb_id = v_three[1];
      select d.igdb_id into v_odd
        from private.quiz_games(1000) d
       where not (d.igdb_id = any (v_three || v_used))
         and case v_type
               when 'developer' then not (v_value = any (d.developers))
               when 'series' then not (v_value = any (d.collections))
               else d.release_year is not null and d.release_year::text <> v_value
             end
       order by case v_type
                  when 'year' then abs(d.release_year - v_value::integer) <= 2
                  else d.genres && v_genres
                end desc,
                random()
       limit 1;
      continue when v_odd is null;

      -- Only one right answer: no other three of the four may share anything.
      v_four := v_three || v_odd;
      v_ok := true;
      foreach v_one in array v_three loop
        if private.quiz_link_of(array_remove(v_four, v_one)) is not null then
          v_ok := false;
        end if;
      end loop;
      continue when not v_ok;

      v_used := v_used || v_four;
      question := jsonb_build_object('games', (
        select jsonb_agg(jsonb_build_object('id', g.igdb_id, 'name', g.name) order by random())
          from public.games g where g.igdb_id = any (v_four)));
      key := jsonb_build_object(
        'odd', v_odd,
        'link', case v_type
                  when 'developer' then 'The other three were made by ' || v_value
                  when 'series' then 'The other three are in the ' || v_value || ' series'
                  else 'The other three came out in ' || v_value
                end);
      subject := v_odd;
      return next;
      exit;
    end loop;
  end loop;
end;
$$;

create or replace function private.quiz_build_timeline(p_n integer)
returns table (question jsonb, key jsonb, subject bigint)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_used bigint[] := '{}';
  v_ids bigint[];
begin
  for i in 1 .. p_n loop
    -- Five games, five different years.
    select array_agg(z.igdb_id) into v_ids
      from (
        select y.igdb_id
          from (select distinct on (g.release_year) g.igdb_id
                  from private.quiz_games(500) g
                 where g.release_year is not null and not (g.igdb_id = any (v_used))
                 order by g.release_year, random()) y
         order by random()
         limit 5
      ) z;
    exit when coalesce(cardinality(v_ids), 0) < 5;
    v_used := v_used || v_ids;
    question := jsonb_build_object('games', (
      select jsonb_agg(jsonb_build_object('id', g.igdb_id, 'name', g.name) order by random())
        from public.games g where g.igdb_id = any (v_ids)));
    key := (select jsonb_build_object('order', jsonb_agg(g.igdb_id order by g.release_year),
                                      'years', jsonb_agg(g.release_year order by g.release_year))
              from public.games g where g.igdb_id = any (v_ids));
    subject := null;
    return next;
  end loop;
end;
$$;

create or replace function private.quiz_build_series(p_n integer, p_exclude text[])
returns table (question jsonb, key jsonb, subject bigint)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_series text;
  v_ids bigint[];
begin
  -- Series with 4+ main games in different years, at least one of them among the most played.
  for v_series in
    select s.name
      from (
        select c as name
          from public.games g
          cross join lateral unnest(g.collections) c
          left join public.rate_rush_pool p on p.game_id = g.igdb_id and p.rank <= 1000
         where coalesce(g.entry_type, 'game') = 'game' and g.release_year is not null
           -- public.games keeps every game ever looked up, excluded ones too.
           and not exists (select 1 from public.game_overrides o where o.igdb_id = g.igdb_id and o.action = 'exclude')
         group by c
        having count(distinct g.release_year) >= 4 and count(p.game_id) >= 1
      ) s
     where not (s.name = any (p_exclude))
     order by random()
     limit p_n
  loop
    -- Up to five of them, one per year, favouring the ones people play.
    select array_agg(z.igdb_id) into v_ids
      from (
        select y.igdb_id
          from (select distinct on (g.release_year) g.igdb_id, (p.game_id is not null) as popular
                  from public.games g
                  left join public.rate_rush_pool p on p.game_id = g.igdb_id
                 where v_series = any (g.collections) and coalesce(g.entry_type, 'game') = 'game' and g.release_year is not null
                   and not exists (select 1 from public.game_overrides o where o.igdb_id = g.igdb_id and o.action = 'exclude')
                 order by g.release_year, (p.game_id is not null) desc, random()) y
         order by y.popular desc, random()
         limit 5
      ) z;
    continue when coalesce(cardinality(v_ids), 0) < 4;
    question := jsonb_build_object('series', v_series, 'games', (
      select jsonb_agg(jsonb_build_object('id', g.igdb_id, 'name', g.name) order by random())
        from public.games g where g.igdb_id = any (v_ids)));
    key := (select jsonb_build_object('order', jsonb_agg(g.igdb_id order by g.release_year),
                                      'years', jsonb_agg(g.release_year order by g.release_year))
              from public.games g where g.igdb_id = any (v_ids));
    subject := null;
    return next;
  end loop;
end;
$$;

revoke all on function private.quiz_games(integer) from public, anon, authenticated;
revoke all on function private.quiz_link_of(bigint[]) from public, anon, authenticated;
revoke all on function private.quiz_order_points(bigint[], bigint[]) from public, anon, authenticated;
revoke all on function private.quiz_platforms() from public, anon, authenticated;
revoke all on function private.quiz_build_zoom(integer, bigint[]) from public, anon, authenticated;
revoke all on function private.quiz_build_studio(integer, bigint[]) from public, anon, authenticated;
revoke all on function private.quiz_build_platform(integer, bigint[]) from public, anon, authenticated;
revoke all on function private.quiz_build_odd(integer) from public, anon, authenticated;
revoke all on function private.quiz_build_timeline(integer) from public, anon, authenticated;
revoke all on function private.quiz_build_series(integer, text[]) from public, anon, authenticated;

-- Every quiz there is (later quizzes replace this and private.quiz_build).
create or replace function private.quiz_kinds()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['zoom', 'studio', 'platform', 'odd', 'timeline', 'series'];
$$;

-- Up to p_n questions of one quiz, not about the games (or series) in p_recent.
create or replace function private.quiz_build(p_kind text, p_n integer, p_recent bigint[], p_recent_series text[])
returns table (question jsonb, key jsonb, subject bigint)
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if p_kind = 'zoom' then
    return query select * from private.quiz_build_zoom(p_n, p_recent);
  elsif p_kind = 'studio' then
    return query select * from private.quiz_build_studio(p_n, p_recent);
  elsif p_kind = 'platform' then
    return query select * from private.quiz_build_platform(p_n, p_recent);
  elsif p_kind = 'odd' then
    return query select * from private.quiz_build_odd(p_n);
  elsif p_kind = 'timeline' then
    return query select * from private.quiz_build_timeline(p_n);
  elsif p_kind = 'series' then
    return query select * from private.quiz_build_series(p_n, p_recent_series);
  end if;
end;
$$;

revoke all on function private.quiz_kinds() from public, anon;
grant execute on function private.quiz_kinds() to authenticated; -- quiz_status (security invoker) lists them
revoke all on function private.quiz_build(text, integer, bigint[], text[]) from public, anon, authenticated;

-- ---- 5. playing ------------------------------------------------------------------------------------------
-- Your open round of this quiz, or a new one. Null when there aren't enough
-- games yet (no pool, or Series Order before the series data has arrived).
create or replace function public.quiz_start(p_kind text)
returns public.quiz_rounds
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_round public.quiz_rounds;
  v_size integer;
  v_recent bigint[];
  v_recent_series text[];
  v_rows jsonb;
begin
  if v_me is null or (select public.is_guest()) then
    raise exception 'Sign up to play.' using errcode = '28000';
  end if;
  if p_kind is null or not (p_kind = any (private.quiz_kinds())) then
    raise exception 'Unknown quiz.' using errcode = '22023';
  end if;
  select * into v_round from public.quiz_rounds r where r.user_id = v_me and r.kind = p_kind and r.finished_at is null;
  if found then
    return v_round;
  end if;

  -- Dealing is the costly part. Count every deal, even one that ends with no
  -- new round (not enough games yet, or many calls at once that all find the
  -- same open round); the insert trigger only counts rounds actually made.
  if not public.take_rate_limit(v_me, 'quiz_deal', 120, 3600) then
    raise exception 'That''s a lot of quizzes this hour. Try again in a bit.' using errcode = 'RL001';
  end if;

  v_size := case when p_kind in ('timeline', 'series') then 5 else 10 end;
  -- Games (or series) you were asked about in this quiz in the last 30 days.
  select coalesce(array_agg(distinct k.subject) filter (where k.subject is not null), '{}') into v_recent
    from public.quiz_rounds r join private.quiz_keys k on k.round_id = r.id
   where r.user_id = v_me and r.kind = p_kind and r.created_at > now() - interval '30 days';
  select coalesce(array_agg(distinct q ->> 'series'), '{}') into v_recent_series
    from public.quiz_rounds r cross join lateral jsonb_array_elements(r.questions) q
   where r.user_id = v_me and r.kind = 'series' and p_kind = 'series' and r.created_at > now() - interval '30 days';

  for attempt in 1 .. 2 loop
    select jsonb_agg(to_jsonb(b)) into v_rows from private.quiz_build(p_kind, v_size, v_recent, v_recent_series) b;
    -- Not enough new ones: allow repeats. (Series Order then takes as many as there are.)
    exit when coalesce(jsonb_array_length(v_rows), 0) >= v_size;
    v_recent := '{}';
    v_recent_series := '{}';
  end loop;
  if v_rows is null or (p_kind <> 'series' and jsonb_array_length(v_rows) < v_size) then
    return null;
  end if;

  begin
    insert into public.quiz_rounds (user_id, kind, questions)
    values (v_me, p_kind, (select jsonb_agg(e -> 'question' order by n) from jsonb_array_elements(v_rows) with ordinality x (e, n)))
    returning * into v_round;
  exception when unique_violation then
    -- Started twice at once (a double tap): the other call's round is the one.
    select * into v_round from public.quiz_rounds r where r.user_id = v_me and r.kind = p_kind and r.finished_at is null;
    return v_round;
  end;
  insert into private.quiz_keys (round_id, q, key, subject)
  select v_round.id, (n - 1)::smallint, e -> 'key', (e ->> 'subject')::bigint
    from jsonb_array_elements(v_rows) with ordinality x (e, n);
  return v_round;
end;
$$;

-- Zoom Out: zoom out one step (at most 3) before you answer.
create or replace function public.quiz_hint(p_round_id uuid, p_q integer)
returns public.quiz_answers
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_round public.quiz_rounds;
  v_row public.quiz_answers;
begin
  select * into v_round from public.quiz_rounds r where r.id = p_round_id and r.user_id = v_me and r.finished_at is null;
  if not found then
    raise exception 'This round has ended.' using errcode = 'RR011';
  end if;
  if v_round.kind <> 'zoom' then
    raise exception 'No hints in this quiz.' using errcode = '22023';
  end if;
  if p_q is null or p_q < 0 or p_q >= jsonb_array_length(v_round.questions) then
    raise exception 'That question isn''t in this round.' using errcode = 'RR001';
  end if;
  insert into public.quiz_answers (round_id, user_id, q, hints) values (p_round_id, v_me, p_q, 1)
  on conflict (round_id, q) do update
    set hints = least(public.quiz_answers.hints + 1, 3)
    where public.quiz_answers.answered_at is null
  returning * into v_row;
  if v_row is null then
    raise exception 'You''ve answered that one.' using errcode = 'RR003';
  end if;
  return v_row;
end;
$$;

-- Answer one question (final). Scored here, then the answer comes back in `reveal`.
--   zoom      a game id from the choices: 100, minus 25 per zoom out
--   studio    a studio from the choices: 100 or 0
--   platform  an array of platform ids from the choices: 100 × (right − wrong) / launch consoles, at least 0
--   odd       a game id: 100 or 0
--   timeline / series   all the game ids, oldest first: the share of pairs in the right order
-- And two shapes any later quiz can use, told apart by the hidden key:
--   key.answers   one of question.choices: 100 if it's among the answers
--   key.roles     {role: one of question.choices} for each role: an equal share per right one
create or replace function public.quiz_answer(p_round_id uuid, p_q integer, p_answer jsonb)
returns public.quiz_answers
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_round public.quiz_rounds;
  v_question jsonb;
  v_key jsonb;
  v_prev public.quiz_answers;
  v_hints integer := 0;
  v_correct boolean;
  v_points integer;
  v_reveal jsonb;
  v_ids bigint[];
  v_choices bigint[];
  v_launch bigint[];
  v_order bigint[];
  v_row public.quiz_answers;
  -- What's saved as your answer: what you sent, or its tidy form.
  v_saved jsonb := p_answer;
begin
  select * into v_round from public.quiz_rounds r
   where r.id = p_round_id and r.user_id = v_me and r.finished_at is null
   for update;
  if not found then
    raise exception 'This round has ended.' using errcode = 'RR011';
  end if;
  if p_q is null or p_q < 0 or p_q >= jsonb_array_length(v_round.questions) then
    raise exception 'That question isn''t in this round.' using errcode = 'RR001';
  end if;
  -- (The checks below would let a missing answer through as a 0.)
  if p_answer is null then
    raise exception 'Pick an answer.' using errcode = '22023';
  end if;
  select * into v_prev from public.quiz_answers a where a.round_id = p_round_id and a.q = p_q;
  if found then
    if v_prev.answered_at is not null then
      raise exception 'You''ve answered that one.' using errcode = 'RR003';
    end if;
    v_hints := v_prev.hints;
  end if;
  v_question := v_round.questions -> p_q;
  select k.key into v_key from private.quiz_keys k where k.round_id = p_round_id and k.q = p_q;
  v_reveal := v_key;

  if v_key ? 'answers' then
    if jsonb_typeof(p_answer) not in ('string', 'number') or not (v_question -> 'choices' @> jsonb_build_array(p_answer)) then
      raise exception 'Pick one of the choices.' using errcode = '22023';
    end if;
    v_correct := v_key -> 'answers' @> jsonb_build_array(p_answer);
    v_points := case when v_correct then 100 else 0 end;

  elsif v_key ? 'roles' then
    if jsonb_typeof(p_answer) <> 'object'
       or (select array_agg(r order by r) from jsonb_object_keys(p_answer) r)
          is distinct from (select array_agg(r order by r) from jsonb_object_keys(v_key -> 'roles') r)
       or exists (select 1 from jsonb_each(p_answer) e where jsonb_typeof(e.value) <> 'string' or not (v_question -> 'choices' @> jsonb_build_array(e.value))) then
      raise exception 'Pick a choice for each one.' using errcode = '22023';
    end if;
    v_points := round(100.0 * (select count(*) from jsonb_each(p_answer) e where v_key -> 'roles' -> e.key @> jsonb_build_array(e.value))
                      / (select count(*) from jsonb_object_keys(v_key -> 'roles')))::integer;
    v_correct := v_points = 100;

  elsif v_round.kind in ('zoom', 'odd') then
    v_choices := array(select (c ->> 'id')::bigint
                         from jsonb_array_elements(v_question -> (case when v_round.kind = 'zoom' then 'choices' else 'games' end)) c);
    if jsonb_typeof(p_answer) <> 'number' or not ((p_answer #>> '{}')::bigint = any (v_choices)) then
      raise exception 'Pick one of the games.' using errcode = '22023';
    end if;
    if v_round.kind = 'zoom' then
      v_correct := (p_answer #>> '{}')::bigint = (v_key ->> 'id')::bigint;
      v_points := case when v_correct then 100 - 25 * v_hints else 0 end;
    else
      v_correct := (p_answer #>> '{}')::bigint = (v_key ->> 'odd')::bigint;
      v_points := case when v_correct then 100 else 0 end;
    end if;

  elsif v_round.kind = 'studio' then
    if jsonb_typeof(p_answer) <> 'string' or not (v_question -> 'choices' ? (p_answer #>> '{}')) then
      raise exception 'Pick one of the studios.' using errcode = '22023';
    end if;
    v_correct := v_key -> 'developers' ? (p_answer #>> '{}');
    v_points := case when v_correct then 100 else 0 end;

  elsif v_round.kind = 'platform' then
    v_choices := array(select c::bigint from jsonb_array_elements_text(v_question -> 'choices') c);
    if jsonb_typeof(p_answer) <> 'array' or jsonb_array_length(p_answer) = 0
       or exists (select 1 from jsonb_array_elements(p_answer) e where jsonb_typeof(e) <> 'number') then
      raise exception 'Pick at least one console.' using errcode = '22023';
    end if;
    -- No longer than the choices (a huge list of repeats would otherwise be stored).
    if jsonb_array_length(p_answer) > cardinality(v_choices) then
      raise exception 'Pick from the consoles shown.' using errcode = '22023';
    end if;
    v_ids := array(select distinct e::bigint from jsonb_array_elements_text(p_answer) e);
    if not (v_ids <@ v_choices) then
      raise exception 'Pick from the consoles shown.' using errcode = '22023';
    end if;
    v_saved := to_jsonb(v_ids);
    v_launch := array(select l::bigint from jsonb_array_elements_text(v_key -> 'launch') l);
    v_correct := v_ids @> v_launch and v_launch @> v_ids;
    v_points := greatest(0, round(100.0 * (
                  (select count(*) from unnest(v_ids) i where i = any (v_launch))
                  - (select count(*) from unnest(v_ids) i where not (i = any (v_launch)))) / cardinality(v_launch)))::integer;

  else -- timeline, series
    v_choices := array(select (c ->> 'id')::bigint from jsonb_array_elements(v_question -> 'games') c);
    if jsonb_typeof(p_answer) <> 'array'
       or exists (select 1 from jsonb_array_elements(p_answer) e where jsonb_typeof(e) <> 'number') then
      raise exception 'Put every game in order.' using errcode = '22023';
    end if;
    v_ids := array(select e::bigint from jsonb_array_elements_text(p_answer) e);
    if cardinality(v_ids) <> cardinality(v_choices)
       or (select array_agg(i order by i) from unnest(v_ids) i) <> (select array_agg(i order by i) from unnest(v_choices) i) then
      raise exception 'Put every game in order.' using errcode = '22023';
    end if;
    v_order := array(select o::bigint from jsonb_array_elements_text(v_key -> 'order') o);
    v_points := private.quiz_order_points(v_ids, v_order);
    v_correct := v_ids = v_order;
  end if;

  insert into public.quiz_answers (round_id, user_id, q, hints, answer, reveal, correct, points, answered_at)
  values (p_round_id, v_me, p_q, v_hints, v_saved, v_reveal, v_correct, v_points, now())
  on conflict (round_id, q) do update
    set answer = excluded.answer, reveal = excluded.reveal, correct = excluded.correct,
        points = excluded.points, answered_at = excluded.answered_at
  returning * into v_row;

  if (select count(*) from public.quiz_answers a where a.round_id = p_round_id and a.answered_at is not null)
     >= jsonb_array_length(v_round.questions) then
    update public.quiz_rounds
       set finished_at = now(),
           score = (select coalesce(sum(a.points), 0) from public.quiz_answers a where a.round_id = p_round_id)
     where id = p_round_id;
  end if;
  return v_row;
end;
$$;

-- The Play tab's quiz tiles: your best and last score, and a round you left open.
create or replace function public.quiz_status()
returns table (kind text, best integer, last_score integer, played integer, open_answered integer, open_total integer)
language sql
stable
security invoker
set search_path = ''
as $$
  select k.kind,
         coalesce((select max(r.score) from public.quiz_rounds r
                    where r.user_id = (select auth.uid()) and r.kind = k.kind and r.finished_at is not null), 0),
         (select r.score from public.quiz_rounds r
           where r.user_id = (select auth.uid()) and r.kind = k.kind and r.finished_at is not null
           order by r.finished_at desc limit 1),
         (select count(*)::integer from public.quiz_rounds r
           where r.user_id = (select auth.uid()) and r.kind = k.kind and r.finished_at is not null),
         (select count(*)::integer from public.quiz_rounds r join public.quiz_answers a on a.round_id = r.id
           where r.user_id = (select auth.uid()) and r.kind = k.kind and r.finished_at is null and a.answered_at is not null),
         (select jsonb_array_length(r.questions) from public.quiz_rounds r
           where r.user_id = (select auth.uid()) and r.kind = k.kind and r.finished_at is null)
    from unnest(private.quiz_kinds()) k (kind);
$$;

revoke execute on function public.quiz_start(text) from public, anon;
grant execute on function public.quiz_start(text) to authenticated;
revoke execute on function public.quiz_hint(uuid, integer) from public, anon;
grant execute on function public.quiz_hint(uuid, integer) to authenticated;
revoke execute on function public.quiz_answer(uuid, integer, jsonb) from public, anon;
grant execute on function public.quiz_answer(uuid, integer, jsonb) to authenticated;
revoke execute on function public.quiz_status() from public, anon;
grant execute on function public.quiz_status() to authenticated;
