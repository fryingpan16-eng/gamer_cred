-- =============================================================================
-- gamer_cred — 000066 Industry quizzes (2026-12-10)
--
-- Seven more quizzes on the quiz engine (000062), in their own Industry panel
-- on the Play tab:
--
--   owner    Who Owns Them Now? A studio: who owns it today? (Wikidata)
--   engine   Engine Room: which engine was this game built on? (IGDB)
--   country  Made Where? Which country is this studio from? (IGDB)
--   first    First Out: it came out on all four; which one got it first? (IGDB)
--   devpub   Dev or Publisher: which company made it, which one published it? (IGDB)
--   sales    Best-Seller Showdown: which of these two sold more? (Wikipedia)
--   credits  Who Scored It? Who composed (or directed) this game? (Wikidata)
--   industry Industry Mix: ten questions from all seven.
--
-- Every question carries its `type` and scores through quiz_answer's two
-- shared shapes (key.answers: pick one; key.roles: Dev or Publisher's two
-- picks). Rounds of 10.
--
-- The IGDB facts arrive with igdb-proxy's writes of each game (the pool's
-- weekly rebuild rewrites all 1,000): public.games.engines / .publishers, and
-- the developers' countries in public.studio_countries. The Wikipedia /
-- Wikidata facts are a generated migration (scripts/generate-industry.py,
-- 000067): private.industry_owners / _sales / _credits, private.country_names.
-- Their games' IGDB slugs go into public.award_games, which igdb-proxy's
-- 'awards' action already matches to games (covers on the cards).
-- =============================================================================

-- ---- 1. the data ---------------------------------------------------------------------------------
alter table public.games add column if not exists engines text[] not null default '{}';
alter table public.games add column if not exists publishers text[] not null default '{}';

comment on column public.games.engines is 'IGDB game engines (000066): the original''s first, then its remasters'' and other versions'' (one combined game, as on game pages). Written by igdb-proxy; Engine Room reads them.';
comment on column public.games.publishers is 'IGDB publishers (000066), written by igdb-proxy. Dev or Publisher reads them.';

-- Where each developer is based (IGDB company country, ISO 3166-1 numeric), by
-- the name public.games.developers uses. Written only by igdb-proxy.
create table if not exists public.studio_countries (
  name       text primary key,
  country    smallint not null check (country between 1 and 999),
  updated_at timestamptz not null default now()
);

comment on table public.studio_countries is
  'Made Where? (000066): each developer''s country (ISO 3166-1 numeric), written only by igdb-proxy. Not readable by players.';

alter table public.studio_countries enable row level security; -- no policies
revoke all on table public.studio_countries from public, anon, authenticated;

create table if not exists private.country_names (
  code smallint primary key,
  name text not null
);

-- Studios and who owns them today (the top of the ownership chain).
create table if not exists private.industry_owners (
  studio_qid bigint primary key,   -- Wikidata item number (Q…)
  studio     text not null,
  owner      text not null,
  chain      text not null,        -- "PlayStation Studios → Sony Interactive Entertainment → Sony"
  since      smallint,             -- when it joined its parent, if Wikidata knows
  known_for  text,                 -- its best-known game
  links      integer not null      -- Wikipedia languages: how well known it is
);

create table if not exists private.industry_sales (
  kind     text not null check (kind in ('game', 'console')),
  name     text not null,
  millions numeric not null check (millions > 0),
  year     smallint,
  slug     text,                   -- IGDB slug (games), for the cover
  primary key (kind, name)
);

create table if not exists private.industry_credits (
  game_qid bigint not null,
  slug     text not null,
  game     text not null,
  year     smallint not null,
  role     text not null check (role in ('composer', 'director')),
  person   text not null,
  links    integer not null,
  primary key (game_qid, role, person)
);

create index if not exists idx_industry_credits_role_year on private.industry_credits (role, year);

alter table private.country_names enable row level security; -- no policies: only the functions below read them
alter table private.industry_owners enable row level security;
alter table private.industry_sales enable row level security;
alter table private.industry_credits enable row level security;
revoke all on table private.country_names from public, anon, authenticated;
revoke all on table private.industry_owners from public, anon, authenticated;
revoke all on table private.industry_sales from public, anon, authenticated;
revoke all on table private.industry_credits from public, anon, authenticated;

-- ---- 2. the new kinds ----------------------------------------------------------------------------
alter table public.quiz_rounds drop constraint if exists quiz_rounds_kind_check;
alter table public.quiz_rounds add constraint quiz_rounds_kind_check check (kind in (
  'zoom', 'studio', 'platform', 'odd', 'timeline', 'series',
  'owner', 'engine', 'country', 'first', 'devpub', 'sales', 'credits', 'industry'));

create or replace function private.quiz_kinds()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['zoom', 'studio', 'platform', 'odd', 'timeline', 'series',
               'owner', 'engine', 'country', 'first', 'devpub', 'sales', 'credits', 'industry'];
$$;

-- ---- 3. building the questions ---------------------------------------------------------------------

-- An engine's family, so a game on "Unreal Engine 4" never gets "Unreal Engine 5" as a wrong answer.
create or replace function private.quiz_engine_family(p_engine text)
returns text
language sql
immutable
set search_path = ''
as $$
  select trim(regexp_replace(lower(p_engine), '(\s+(v?\d+(\.\d+)*|[ivx]+|engine|tech))+$', ''));
$$;

-- The engines the most played games use, and how often (at least twice).
create or replace function private.quiz_engine_use()
returns table (engine text, family text, uses integer, years smallint[])
language sql
stable
security definer
set search_path = ''
as $$
  select e, private.quiz_engine_family(e), count(*)::integer,
         coalesce(array_agg(g.release_year) filter (where g.release_year is not null), '{}')
    from private.quiz_games(1000) g cross join lateral unnest(g.engines) e
   group by e
  having count(*) >= 2;
$$;

-- Engine Room: one of the game's engines and three of other families, all used
-- by at least two of the most played games (no one-off in-house names to spot). The engines are the
-- combined game's (remasters and other versions count; the shown answer is the original's when known).
create or replace function private.quiz_build_engine(p_n integer, p_exclude bigint[])
returns table (question jsonb, key jsonb, subject bigint)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_game record;
  v_answer text;
  v_decoys text[];
  v_known text[];
begin
  v_known := array(select u.engine from private.quiz_engine_use() u);
  for v_game in
    select g.igdb_id, g.name, g.release_year, g.engines
      from private.quiz_games(500) g
     where cardinality(g.engines) between 1 and 4 and not (g.igdb_id = any (p_exclude))
       and g.engines && v_known
     order by random()
     limit p_n * 2
  loop
    select u.engine into v_answer from private.quiz_engine_use() u
     where u.engine = any (v_game.engines) order by array_position(v_game.engines, u.engine) limit 1;
    select array_agg(x.engine) into v_decoys
      from (
        select u.engine
          from private.quiz_engine_use() u
         where not (u.family = any (array(select private.quiz_engine_family(e) from unnest(v_game.engines) e)))
         order by exists (select 1 from unnest(u.years) y where abs(y - coalesce(v_game.release_year, y)) <= 5) desc,
                  random()
         limit 3
      ) x;
    continue when coalesce(cardinality(v_decoys), 0) < 3;
    question := jsonb_build_object(
      'type', 'engine', 'game', v_game.igdb_id, 'name', v_game.name, 'year', v_game.release_year,
      'choices', (select jsonb_agg(c order by random()) from unnest(v_decoys || v_answer) c));
    key := jsonb_build_object('answers', to_jsonb(v_game.engines));
    subject := v_game.igdb_id;
    return next;
    p_n := p_n - 1;
    exit when p_n <= 0;
  end loop;
end;
$$;

-- Made Where? A studio behind one of the most played games, and its country.
-- The wrong countries are other studios' (no countries nobody makes games in).
create or replace function private.quiz_build_country(p_n integer, p_exclude bigint[])
returns table (question jsonb, key jsonb, subject bigint)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_row record;
  v_decoys text[];
begin
  for v_row in
    select x.* from (
      select distinct on (s.name) s.name as studio, cn.name as country, g.igdb_id, g.name as game, g.release_year
        from private.quiz_games(500) g
        cross join lateral unnest(g.developers) d
        join public.studio_countries s on s.name = d
        join private.country_names cn on cn.code = s.country
       where not (hashtextextended(s.name, 0) = any (p_exclude))
       order by s.name, random()
    ) x
    order by random()
    limit p_n
  loop
    select array_agg(y.name) into v_decoys
      from (
        select cn.name
          from public.studio_countries s join private.country_names cn on cn.code = s.country
         where cn.name <> v_row.country
         group by cn.name
         order by count(*) >= 2 desc, random()
         limit 3
      ) y;
    continue when coalesce(cardinality(v_decoys), 0) < 3;
    question := jsonb_build_object(
      'type', 'country', 'studio', v_row.studio, 'game', v_row.igdb_id, 'name', v_row.game, 'year', v_row.release_year,
      'choices', (select jsonb_agg(c order by random()) from unnest(v_decoys || v_row.country) c));
    key := jsonb_build_object('answers', jsonb_build_array(v_row.country));
    subject := hashtextextended(v_row.studio, 0);
    return next;
  end loop;
end;
$$;

-- First Out: a game that came to more consoles later. The choices are all
-- consoles it came out on: one it launched on, then up to three it reached later.
create or replace function private.quiz_build_first(p_n integer, p_exclude bigint[])
returns table (question jsonb, key jsonb, subject bigint)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_game record;
  v_launch bigint[];
  v_later bigint[];
begin
  for v_game in
    select g.igdb_id, g.name, g.release_year, g.launch_platform_ids, g.release_platform_ids
      from private.quiz_games(500) g
     where not (g.igdb_id = any (p_exclude))
       and exists (select 1 from unnest(g.launch_platform_ids) l where l = any (private.quiz_platforms()))
       and (select count(*) from unnest(g.release_platform_ids) r
             where r = any (private.quiz_platforms()) and not (r = any (g.launch_platform_ids))) >= 2
     order by random()
     limit p_n
  loop
    v_launch := array(select l from unnest(v_game.launch_platform_ids) l where l = any (private.quiz_platforms()));
    -- Later consoles in the order they got it (release_platform_ids is in release order).
    v_later := array(select r from unnest(v_game.release_platform_ids) with ordinality u (r, n)
                      where r = any (private.quiz_platforms()) and not (r = any (v_game.launch_platform_ids))
                      order by n);
    question := jsonb_build_object(
      'type', 'first', 'game', v_game.igdb_id, 'name', v_game.name, 'year', v_game.release_year,
      'choices', (select jsonb_agg(c order by random())
                    from unnest(array[v_launch[1 + floor(random() * cardinality(v_launch))::integer]] || v_later[1:3]) c));
    key := jsonb_build_object('answers', to_jsonb(v_launch), 'later', to_jsonb(v_later));
    subject := v_game.igdb_id;
    return next;
  end loop;
end;
$$;

-- Dev or Publisher: a game made by one company and published by another. Four
-- companies: its developer, its publisher and two more from similar games.
create or replace function private.quiz_build_devpub(p_n integer, p_exclude bigint[])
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
    select g.igdb_id, g.name, g.release_year, g.genres, g.developers, g.publishers
      from private.quiz_games(500) g
     where cardinality(g.developers) between 1 and 3 and cardinality(g.publishers) between 1 and 3
       and not (g.developers && g.publishers)
       and not (g.igdb_id = any (p_exclude))
     order by random()
     limit p_n
  loop
    select array_agg(x.c) into v_decoys
      from (
        select c
          from private.quiz_games(1000) d
          cross join lateral unnest(d.developers || d.publishers) c
         where not (c = any (v_game.developers || v_game.publishers))
         group by c
         order by bool_or(d.genres && v_game.genres and abs(coalesce(d.release_year, 0) - coalesce(v_game.release_year, 0)) <= 6) desc,
                  random()
         limit 2
      ) x;
    continue when coalesce(cardinality(v_decoys), 0) < 2;
    question := jsonb_build_object(
      'type', 'devpub', 'game', v_game.igdb_id, 'name', v_game.name, 'year', v_game.release_year,
      'choices', (select jsonb_agg(c order by random()) from unnest(v_decoys || v_game.developers[1] || v_game.publishers[1]) c));
    key := jsonb_build_object('roles', jsonb_build_object('dev', to_jsonb(v_game.developers), 'pub', to_jsonb(v_game.publishers)));
    subject := v_game.igdb_id;
    return next;
  end loop;
end;
$$;

-- Who Owns Them Now? A well-known studio, its owner and three other owners.
create or replace function private.quiz_build_owner(p_n integer, p_exclude bigint[])
returns table (question jsonb, key jsonb, subject bigint)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_row private.industry_owners;
  v_decoys text[];
begin
  for v_row in
    select o.* from private.industry_owners o
     where not (o.studio_qid = any (p_exclude))
     order by o.links * random() desc  -- the better known, the likelier
     limit p_n
  loop
    select array_agg(x.owner) into v_decoys
      from (select o.owner from private.industry_owners o where o.owner <> v_row.owner
             group by o.owner order by count(*) * random() desc limit 3) x;
    continue when coalesce(cardinality(v_decoys), 0) < 3;
    question := jsonb_build_object(
      'type', 'owner', 'studio', v_row.studio, 'known_for', v_row.known_for,
      'choices', (select jsonb_agg(c order by random()) from unnest(v_decoys || v_row.owner) c));
    key := jsonb_build_object('answers', jsonb_build_array(v_row.owner), 'chain', v_row.chain, 'since', v_row.since);
    subject := v_row.studio_qid;
    return next;
  end loop;
end;
$$;

-- Best-Seller Showdown: two games (or two consoles); which sold more? Never a
-- close call: the bigger seller sold at least a quarter more (sources differ).
-- Each one comes up once a round while there are fresh ones; never the same pair twice.
create or replace function private.quiz_build_sales(p_n integer)
returns table (question jsonb, key jsonb, subject bigint)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_used text[] := '{}';
  v_pairs text[] := '{}';
  v_made integer := 0;
  v_kind text;
  v_a record;
  v_b record;
  v_items jsonb;
begin
  for attempt in 1 .. p_n * 4 loop
    exit when v_made >= p_n;
    v_kind := case when random() < 0.6 then 'game' else 'console' end;
    select s.* into v_a from private.industry_sales s
     where s.kind = v_kind order by s.name = any (v_used), random() limit 1;
    continue when v_a is null;
    select s.* into v_b from private.industry_sales s
     where s.kind = v_kind and s.name <> v_a.name
       and greatest(s.millions, v_a.millions) >= 1.25 * least(s.millions, v_a.millions)
       -- Never two listings of one catalogue game (as on its game page).
       and coalesce(s.slug <> v_a.slug, true)
       and not exists (select 1 from public.award_games x join public.award_games y on y.igdb_id = x.igdb_id
                        where x.slug = s.slug and y.slug = v_a.slug)
       and not (least(s.name, v_a.name) || '|' || greatest(s.name, v_a.name) = any (v_pairs))
     order by s.name = any (v_used), random() limit 1;
    continue when v_b is null;
    v_used := v_used || v_a.name || v_b.name;
    v_pairs := v_pairs || (least(v_a.name, v_b.name) || '|' || greatest(v_a.name, v_b.name));
    select jsonb_agg(jsonb_build_object('name', x.name, 'year', x.year, 'game', a.igdb_id) order by random()) into v_items
      from (select v_a.name, v_a.year, v_a.slug union all select v_b.name, v_b.year, v_b.slug) x (name, year, slug)
      left join public.award_games a on a.slug = x.slug;
    question := jsonb_build_object(
      'type', 'sales', 'kind', v_kind, 'items', v_items,
      'choices', (select jsonb_agg(e -> 'name') from jsonb_array_elements(v_items) e));
    key := jsonb_build_object(
      'answers', jsonb_build_array(case when v_a.millions > v_b.millions then v_a.name else v_b.name end),
      'figures', jsonb_build_array(jsonb_build_object('name', v_a.name, 'millions', v_a.millions),
                                   jsonb_build_object('name', v_b.name, 'millions', v_b.millions)));
    subject := null;
    v_made := v_made + 1;
    return next;
  end loop;
end;
$$;

-- Who Scored It? A well-known game's composer (or director) and three people
-- in the same job on games of the same years, never anyone credited on it.
-- A game is our catalogue entry, as on its game page: Wikidata items whose
-- slugs fold into one game (an edition, a remaster) are one question, and
-- anyone credited on any of them counts as right.
create or replace function private.quiz_build_credits(p_n integer, p_exclude bigint[])
returns table (question jsonb, key jsonb, subject bigint)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_row record;
  v_people text[];
  v_decoys text[];
begin
  for v_row in
    select x.* from (
      select distinct on (coalesce(a.igdb_id, -c.game_qid)) c.game_qid, c.game, c.year, c.role, c.links, a.igdb_id,
             (p.game_id is not null) as played
        from private.industry_credits c
        left join public.award_games a on a.slug = c.slug
        left join public.rate_rush_pool p on p.game_id = a.igdb_id
       where not (coalesce(a.igdb_id, c.game_qid) = any (p_exclude))
       order by coalesce(a.igdb_id, -c.game_qid), c.links desc, random()
    ) x
    -- Games people play first, then the best known.
    order by x.played desc, x.links * random() desc
    limit p_n
  loop
    v_people := array(select distinct c.person
                        from private.industry_credits c left join public.award_games a on a.slug = c.slug
                       where c.role = v_row.role and (c.game_qid = v_row.game_qid or a.igdb_id = v_row.igdb_id));
    select array_agg(y.person) into v_decoys
      from (
        select c.person
          from private.industry_credits c
         where c.role = v_row.role
           and c.person not in (select k.person
                                  from private.industry_credits k left join public.award_games a on a.slug = k.slug
                                 where k.game_qid = v_row.game_qid or a.igdb_id = v_row.igdb_id)
         group by c.person
         order by bool_or(abs(c.year - v_row.year) <= 6) desc, max(c.links) * random() desc
         limit 3
      ) y;
    continue when coalesce(cardinality(v_decoys), 0) < 3;
    question := jsonb_build_object(
      'type', 'credits', 'role', v_row.role, 'game', v_row.igdb_id, 'name', v_row.game, 'year', v_row.year,
      'choices', (select jsonb_agg(c order by random())
                    from unnest(v_decoys || v_people[1 + floor(random() * cardinality(v_people))::integer]) c));
    key := jsonb_build_object('answers', to_jsonb(v_people), 'role', v_row.role);
    subject := coalesce(v_row.igdb_id, v_row.game_qid);
    return next;
  end loop;
end;
$$;

-- Industry Mix: ten from all seven, at least one of each that has questions.
create or replace function private.quiz_build_industry(p_n integer, p_exclude bigint[])
returns table (question jsonb, key jsonb, subject bigint)
language sql
volatile
security definer
set search_path = ''
as $$
  select x.question, x.key, x.subject
    from (
      select b.question, b.key, b.subject,
             row_number() over (partition by t order by random()) as n
        from unnest(array['owner', 'engine', 'country', 'first', 'devpub', 'sales', 'credits']) t
        cross join lateral private.quiz_build(t, 3, p_exclude, '{}') b
    ) x
   order by x.n = 1 desc, random()
   limit p_n;
$$;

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
  elsif p_kind = 'owner' then
    return query select * from private.quiz_build_owner(p_n, p_recent);
  elsif p_kind = 'engine' then
    return query select * from private.quiz_build_engine(p_n, p_recent);
  elsif p_kind = 'country' then
    return query select * from private.quiz_build_country(p_n, p_recent);
  elsif p_kind = 'first' then
    return query select * from private.quiz_build_first(p_n, p_recent);
  elsif p_kind = 'devpub' then
    return query select * from private.quiz_build_devpub(p_n, p_recent);
  elsif p_kind = 'sales' then
    return query select * from private.quiz_build_sales(p_n);
  elsif p_kind = 'credits' then
    return query select * from private.quiz_build_credits(p_n, p_recent);
  elsif p_kind = 'industry' then
    -- Mixed questions come back in random order.
    return query select * from private.quiz_build_industry(p_n, p_recent) order by random();
  end if;
end;
$$;

revoke all on function private.quiz_engine_family(text) from public, anon, authenticated;
revoke all on function private.quiz_engine_use() from public, anon, authenticated;
revoke all on function private.quiz_build_engine(integer, bigint[]) from public, anon, authenticated;
revoke all on function private.quiz_build_country(integer, bigint[]) from public, anon, authenticated;
revoke all on function private.quiz_build_first(integer, bigint[]) from public, anon, authenticated;
revoke all on function private.quiz_build_devpub(integer, bigint[]) from public, anon, authenticated;
revoke all on function private.quiz_build_owner(integer, bigint[]) from public, anon, authenticated;
revoke all on function private.quiz_build_sales(integer) from public, anon, authenticated;
revoke all on function private.quiz_build_credits(integer, bigint[]) from public, anon, authenticated;
revoke all on function private.quiz_build_industry(integer, bigint[]) from public, anon, authenticated;
