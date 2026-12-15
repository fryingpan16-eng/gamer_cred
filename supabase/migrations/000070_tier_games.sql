-- =============================================================================
-- gamer_cred — 000070 Tier games (2026-12-14)
--
-- Three games about the crowd's TIER for a game (000069: the most rated tier
-- once a game has 10 GamerCred ratings, else the tier its average falls in):
--
--   Tier Drop     Put 8 games on an F–S tier list. Each game in the crowd's
--                 tier scores 100, one tier off 40 (best 800). One Daily board
--                 a day, the same for everyone, with a friends' board; plus
--                 practice boards whenever you like (they never count).
--   Odd Tier Out  A quiz kind (`odd_tier`): 4 games, 3 share a crowd tier.
--                 Pick the odd one. Questions 1–5: the odd one is 2+ tiers
--                 away; 6–10: just one tier.
--   Tier Ladder   A quiz kind (`ladder`): 10 cards, each one Higher, Same or
--                 Lower than the card before. Only the first card's starting
--                 tier is shown up front; each answer reveals the next one.
--
-- Both quizzes run on the quiz engine (000062) and use its "pick one" shape
-- (key.answers), so quiz_answer() scores them unchanged.
--
-- Fair play: crowd tiers of today's Daily games (Guess the Crowd's and Tier
-- Drop's) are kept out of practice boards and both quizzes, so nobody can look
-- the day's answers up in another game.
-- =============================================================================

-- ---- 1. the crowd's tier for the pool, in one pass ---------------------------------------------
-- Every pool game (rank <= p_max_rank, as the quizzes pick them) with a crowd
-- number: GamerCred's average from 5 ratings, else IGDB's score, and its tier as
-- private.rate_rush_crowd_tier() gives it (test-enforced: the same tiers).
create or replace function private.tier_crowd(p_max_rank integer)
returns table (game_id bigint, name text, crowd smallint, tier smallint, rank integer)
language sql
stable
security definer
set search_path = ''
as $$
  with g as (
    select q.igdb_id, q.name, p.igdb_rating, p.rank
      from private.quiz_games(p_max_rank) q
      join public.rate_rush_pool p on p.game_id = q.igdb_id
  ),
  r as (
    select gr.game_id, gr.rating from public.game_ratings gr where gr.game_id in (select g.igdb_id from g)
  ),
  s as (
    select r.game_id, avg(r.rating) as avg_rating, count(*) as n from r group by r.game_id
  ),
  b as (
    select g.igdb_id, g.name, g.rank, coalesce(s.n, 0) as n,
           case when s.n >= 5 then round(s.avg_rating)::smallint else greatest(g.igdb_rating, 1)::smallint end as crowd
      from g
      left join s on s.game_id = g.igdb_id
     where s.n >= 5 or g.igdb_rating is not null
  ),
  m as (
    select distinct on (t.game_id) t.game_id, t.tier
      from (select r.game_id, public.rate_rush_tier_rank(r.rating) as tier, count(*) as c from r group by 1, 2) t
      join b on b.igdb_id = t.game_id
     where b.n >= 10
     order by t.game_id, t.c desc, abs(t.tier - public.rate_rush_tier_rank(b.crowd)), t.tier desc
  )
  select b.igdb_id, b.name, b.crowd, coalesce(m.tier, public.rate_rush_tier_rank(b.crowd)), b.rank::integer
    from b
    left join m on m.game_id = b.igdb_id;
$$;

revoke all on function private.tier_crowd(integer) from public, anon, authenticated;

-- ---- 2. Tier Drop: tables ----------------------------------------------------------------------
-- Today's Daily board: the same 8 games for everyone (made by the first player of the day).
create table if not exists public.tier_drop_daily (
  day        date primary key,
  game_ids   bigint[] not null check (cardinality(game_ids) = 8),
  created_at timestamptz not null default now()
);

comment on table public.tier_drop_daily is
  'Tier Drop (000070): each UTC day''s Daily board, the same 8 games for everyone. Its crowd tiers are frozen in private.tier_drop_daily_keys.';

alter table public.tier_drop_daily enable row level security;
drop policy if exists "tier_drop_daily: read" on public.tier_drop_daily;
create policy "tier_drop_daily: read" on public.tier_drop_daily
  for select to authenticated using (true);

-- The Daily's answers, frozen when it's made, in game_ids order.
create table if not exists private.tier_drop_daily_keys (
  day    date primary key references public.tier_drop_daily (day) on delete cascade,
  tiers  smallint[] not null,
  crowds smallint[] not null
);

alter table private.tier_drop_daily_keys enable row level security; -- no policies: only the functions below read it
revoke all on table private.tier_drop_daily_keys from public, anon, authenticated;

-- Your boards: the Daily (one a day) and practice ones (one open at a time).
-- The answers arrive in tiers / crowds / points only once you've placed every game.
create table if not exists public.tier_drop_boards (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  kind        text not null check (kind in ('daily', 'practice')),
  day         date not null,
  game_ids    bigint[] not null check (cardinality(game_ids) = 8),
  -- Your tiers, in game_ids order: 1 F, 2 D, 3 C, 4 B, 5 A, 6 A+, 7 S.
  placements  smallint[] check (placements is null or (cardinality(placements) = 8 and 1 <= all (placements) and 7 >= all (placements))),
  tiers       smallint[],
  crowds      smallint[],
  points      smallint[],
  score       integer not null default 0 check (score between 0 and 800),
  created_at  timestamptz not null default now(),
  finished_at timestamptz
);

comment on table public.tier_drop_boards is
  'Tier Drop (000070): one board. Written only by tier_drop_start / tier_drop_submit; the answers (tiers, crowds) arrive with the score.';

create unique index if not exists uq_tier_drop_boards_daily on public.tier_drop_boards (user_id, day) where kind = 'daily';
create unique index if not exists uq_tier_drop_boards_practice_open on public.tier_drop_boards (user_id) where kind = 'practice' and finished_at is null;
create index if not exists idx_tier_drop_boards_user on public.tier_drop_boards (user_id, kind, created_at desc);
create index if not exists idx_tier_drop_boards_day on public.tier_drop_boards (day, user_id) where kind = 'daily';

create table if not exists private.tier_drop_keys (
  board_id uuid primary key references public.tier_drop_boards (id) on delete cascade,
  tiers    smallint[] not null,
  crowds   smallint[] not null
);

alter table private.tier_drop_keys enable row level security;
revoke all on table private.tier_drop_keys from public, anon, authenticated;

alter table public.tier_drop_boards enable row level security;
drop policy if exists "tier_drop_boards: owner read" on public.tier_drop_boards;
create policy "tier_drop_boards: owner read" on public.tier_drop_boards
  for select to authenticated using ((select auth.uid()) = user_id);
-- No insert / update / delete policies: the functions below write.

drop trigger if exists tier_drop_boards_hourly_limit on public.tier_drop_boards;
create trigger tier_drop_boards_hourly_limit before insert on public.tier_drop_boards
  for each row execute function private.hourly_insert_limit(
    'user_id', 'tier_drop_board', '60', 'That''s a lot of boards this hour. Try again in a bit.');

-- Today's Daily games (Guess the Crowd's and Tier Drop's): kept out of
-- anything that would show their crowd tier today.
create or replace function private.tier_secret_game_ids()
returns bigint[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select d.game_ids from public.rate_rush_daily d where d.day = public.rate_rush_today()), '{}')
      || coalesce((select d.game_ids from public.tier_drop_daily d where d.day = public.rate_rush_today()), '{}');
$$;

revoke all on function private.tier_secret_game_ids() from public, anon, authenticated;

-- ---- 3. Tier Drop: dealing ---------------------------------------------------------------------
-- 8 of the 400 most played games, leaning to the most popular, at least four
-- tiers apart where the pool allows (but not one of each, which would give the
-- answers away). Nothing when there aren't 8.
create or replace function private.tier_drop_deal(p_exclude bigint[])
returns table (game_ids bigint[], tiers smallint[], crowds smallint[])
language sql
volatile
security definer
set search_path = ''
as $$
  with c as (
    select x.game_id, x.tier, x.crowd, ln(1 - random()) * (x.rank + 50) as k
      from private.tier_crowd(400) x
     where not (x.game_id = any (coalesce(p_exclude, '{}')))
  ),
  spread as (
    select f.game_id
      from (select distinct on (c.tier) c.game_id from c order by c.tier, c.k desc) f
     order by random()
     limit 4
  ),
  pick as (
    select c.game_id, c.tier, c.crowd, random() as r
      from c
     order by (c.game_id in (select s.game_id from spread s)) desc, c.k desc
     limit 8
  )
  select array_agg(p.game_id order by p.r), array_agg(p.tier order by p.r), array_agg(p.crowd order by p.r)
    from pick p
  having count(*) = 8;
$$;

revoke all on function private.tier_drop_deal(bigint[]) from public, anon, authenticated;

-- Today's Daily board (made by the first player of the day), none of the last
-- two weeks' boards and none of today's Rate Rush Daily (Guess the Crowd)
-- games. Null while the pool is too small.
create or replace function public.tier_drop_today()
returns public.tier_drop_daily
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_day date := public.rate_rush_today();
  v_row public.tier_drop_daily;
  v_ids bigint[];
  v_tiers smallint[];
  v_crowds smallint[];
  v_rr bigint[];
begin
  if auth.uid() is null then
    raise exception 'Sign in to play.' using errcode = '28000';
  end if;
  select * into v_row from public.tier_drop_daily d where d.day = v_day;
  if found then
    return v_row;
  end if;

  -- Guess the Crowd's set first, so the two never share a game.
  v_rr := coalesce((public.rate_rush_daily_today()).game_ids, '{}');
  select d.game_ids, d.tiers, d.crowds into v_ids, v_tiers, v_crowds
    from private.tier_drop_deal(v_rr || coalesce(
      (select array_agg(g) from public.tier_drop_daily d cross join unnest(d.game_ids) g where d.day > v_day - 14), '{}')) d;
  if v_ids is null then
    -- A small pool: allow the last two weeks' games.
    select d.game_ids, d.tiers, d.crowds into v_ids, v_tiers, v_crowds from private.tier_drop_deal(v_rr) d;
  end if;
  if v_ids is null then
    return null;
  end if;

  insert into public.tier_drop_daily (day, game_ids) values (v_day, v_ids)
  on conflict (day) do nothing;
  if not found then
    -- Someone else made it a moment ago.
    select * into v_row from public.tier_drop_daily d where d.day = v_day;
    return v_row;
  end if;
  insert into private.tier_drop_daily_keys (day, tiers, crowds) values (v_day, v_tiers, v_crowds);
  select * into v_row from public.tier_drop_daily d where d.day = v_day;
  return v_row;
end;
$$;

-- Your board: today's Daily (`daily`), or your open practice board or a new one
-- (`practice`). Null when there aren't enough games yet.
create or replace function public.tier_drop_start(p_kind text)
returns public.tier_drop_boards
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_day date := public.rate_rush_today();
  v_board public.tier_drop_boards;
  v_daily public.tier_drop_daily;
  v_ids bigint[];
  v_tiers smallint[];
  v_crowds smallint[];
  v_secret bigint[];
begin
  if v_me is null or (select public.is_guest()) then
    raise exception 'Sign up to play.' using errcode = '28000';
  end if;
  if p_kind is null or p_kind not in ('daily', 'practice') then
    raise exception 'Unknown board.' using errcode = '22023';
  end if;

  if p_kind = 'daily' then
    select * into v_board from public.tier_drop_boards b where b.user_id = v_me and b.kind = 'daily' and b.day = v_day;
    if found then
      return v_board;
    end if;
    v_daily := public.tier_drop_today();
    if v_daily.day is null then
      return null;
    end if;
    begin
      insert into public.tier_drop_boards (user_id, kind, day, game_ids)
      values (v_me, 'daily', v_day, v_daily.game_ids)
      returning * into v_board;
    exception when unique_violation then
      select * into v_board from public.tier_drop_boards b where b.user_id = v_me and b.kind = 'daily' and b.day = v_day;
      return v_board;
    end;
    insert into private.tier_drop_keys (board_id, tiers, crowds)
    select v_board.id, k.tiers, k.crowds from private.tier_drop_daily_keys k where k.day = v_day;
    return v_board;
  end if;

  select * into v_board from public.tier_drop_boards b where b.user_id = v_me and b.kind = 'practice' and b.finished_at is null;
  if found then
    return v_board;
  end if;
  -- Dealing is the costly part: count every deal (see quiz_start).
  if not public.take_rate_limit(v_me, 'tier_drop_deal', 120, 3600) then
    raise exception 'That''s a lot of boards this hour. Try again in a bit.' using errcode = 'RL001';
  end if;
  perform public.tier_drop_today(); -- today's Dailies exist before they're kept out
  v_secret := private.tier_secret_game_ids();
  -- Not the games of your last week's practice boards, while there are others.
  select d.game_ids, d.tiers, d.crowds into v_ids, v_tiers, v_crowds
    from private.tier_drop_deal(v_secret || coalesce(
      (select array_agg(g) from public.tier_drop_boards b cross join unnest(b.game_ids) g
        where b.user_id = v_me and b.kind = 'practice' and b.created_at > now() - interval '7 days'), '{}')) d;
  if v_ids is null then
    select d.game_ids, d.tiers, d.crowds into v_ids, v_tiers, v_crowds from private.tier_drop_deal(v_secret) d;
  end if;
  if v_ids is null then
    return null;
  end if;
  begin
    insert into public.tier_drop_boards (user_id, kind, day, game_ids)
    values (v_me, 'practice', v_day, v_ids)
    returning * into v_board;
  exception when unique_violation then
    select * into v_board from public.tier_drop_boards b where b.user_id = v_me and b.kind = 'practice' and b.finished_at is null;
    return v_board;
  end;
  insert into private.tier_drop_keys (board_id, tiers, crowds) values (v_board.id, v_tiers, v_crowds);
  return v_board;
end;
$$;

-- Place every game (final): each in the crowd's tier scores 100, one tier off
-- 40, else 0. The board comes back with the answers.
create or replace function public.tier_drop_submit(p_board_id uuid, p_placements smallint[])
returns public.tier_drop_boards
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_board public.tier_drop_boards;
  v_tiers smallint[];
  v_crowds smallint[];
  v_points smallint[];
begin
  select * into v_board from public.tier_drop_boards b where b.id = p_board_id and b.user_id = v_me for update;
  if not found then
    raise exception 'That board isn''t yours.' using errcode = 'RR001';
  end if;
  if v_board.finished_at is not null then
    raise exception 'You''ve already placed this board.' using errcode = 'RR003';
  end if;
  if v_board.kind = 'daily' and v_board.day <> public.rate_rush_today() then
    raise exception 'That Daily has ended. Today''s is ready.' using errcode = 'RR005';
  end if;
  if p_placements is null or cardinality(p_placements) <> cardinality(v_board.game_ids)
     or exists (select 1 from unnest(p_placements) p where p is null or p not between 1 and 7) then
    raise exception 'Put every game in a tier.' using errcode = '22023';
  end if;
  select k.tiers, k.crowds into v_tiers, v_crowds from private.tier_drop_keys k where k.board_id = p_board_id;
  v_points := array(
    select (case abs(u.p - u.t) when 0 then 100 when 1 then 40 else 0 end)::smallint
      from unnest(p_placements, v_tiers) with ordinality u (p, t, n)
     order by u.n);
  update public.tier_drop_boards
     set placements = p_placements, tiers = v_tiers, crowds = v_crowds, points = v_points,
         score = (select coalesce(sum(x), 0) from unnest(v_points) x), finished_at = now()
   where id = p_board_id
  returning * into v_board;
  return v_board;
end;
$$;

-- You and your friends' Tier Drop Daily scores for a day; empty until you've
-- placed today's board (a past day is open). Scores only, never placements.
create or replace function public.tier_drop_daily_board(p_day date default null)
returns table (user_id uuid, username text, avatar_url text, score integer, is_me boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_me uuid := auth.uid();
  v_day date := coalesce(p_day, public.rate_rush_today());
begin
  if v_me is null then
    return;
  end if;
  if v_day >= public.rate_rush_today()
     and not exists (select 1 from public.tier_drop_boards b
                      where b.user_id = v_me and b.kind = 'daily' and b.day = v_day and b.finished_at is not null) then
    return;
  end if;
  return query
    with people as (
      select v_me as id
      union
      select case when f.user_id = v_me then f.friend_id else f.user_id end
        from public.friendships f
       where f.status = 'accepted' and v_me in (f.user_id, f.friend_id)
    )
    select p.id, p.username, p.avatar_url, b.score, p.id = v_me
      from people x
      join public.tier_drop_boards b on b.user_id = x.id and b.kind = 'daily' and b.day = v_day and b.finished_at is not null
      join public.profiles p on p.id = x.id
     where not (x.id = any (private.hidden_user_ids()))
     order by 4 desc, 2
     limit 100;
end;
$$;

-- The Play tab's Tier Drop tile.
create or replace function public.tier_drop_status()
returns table (daily_started boolean, daily_score integer, daily_done boolean, practice_open boolean, practice_best integer, practice_played integer)
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (select 1 from public.tier_drop_boards b
                  where b.user_id = (select auth.uid()) and b.kind = 'daily' and b.day = public.rate_rush_today()),
         (select b.score from public.tier_drop_boards b
           where b.user_id = (select auth.uid()) and b.kind = 'daily' and b.day = public.rate_rush_today() and b.finished_at is not null),
         exists (select 1 from public.tier_drop_boards b
                  where b.user_id = (select auth.uid()) and b.kind = 'daily' and b.day = public.rate_rush_today() and b.finished_at is not null),
         exists (select 1 from public.tier_drop_boards b
                  where b.user_id = (select auth.uid()) and b.kind = 'practice' and b.finished_at is null),
         coalesce((select max(b.score) from public.tier_drop_boards b
                    where b.user_id = (select auth.uid()) and b.kind = 'practice' and b.finished_at is not null), 0),
         (select count(*)::integer from public.tier_drop_boards b
           where b.user_id = (select auth.uid()) and b.kind = 'practice' and b.finished_at is not null);
$$;

revoke execute on function public.tier_drop_today() from public, anon;
grant execute on function public.tier_drop_today() to authenticated;
revoke execute on function public.tier_drop_start(text) from public, anon;
grant execute on function public.tier_drop_start(text) to authenticated;
revoke execute on function public.tier_drop_submit(uuid, smallint[]) from public, anon;
grant execute on function public.tier_drop_submit(uuid, smallint[]) to authenticated;
revoke execute on function public.tier_drop_daily_board(date) from public, anon;
grant execute on function public.tier_drop_daily_board(date) to authenticated;
revoke execute on function public.tier_drop_status() from public, anon;
grant execute on function public.tier_drop_status() to authenticated;

-- ---- 4. Odd Tier Out and Tier Ladder: two more quiz kinds -------------------------------------------
alter table public.quiz_rounds drop constraint if exists quiz_rounds_kind_check;
alter table public.quiz_rounds add constraint quiz_rounds_kind_check check (kind in (
  'zoom', 'studio', 'platform', 'odd', 'timeline', 'series',
  'owner', 'engine', 'country', 'first', 'devpub', 'sales', 'credits', 'industry',
  'odd_tier', 'ladder'));

create or replace function private.quiz_kinds()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['zoom', 'studio', 'platform', 'odd', 'timeline', 'series',
               'owner', 'engine', 'country', 'first', 'devpub', 'sales', 'credits', 'industry',
               'odd_tier', 'ladder'];
$$;

-- Odd Tier Out: 3 games share a crowd tier, the 4th doesn't. The first half
-- of the round's odd ones are 2+ tiers away, the second half just one (when
-- the pool has none that far, one tier).
--   question: {games: [{id, name}] ×4, choices: [ids]}
--   key:      {answers: [odd id], tier: the three's tier, odd_tier}
create or replace function private.quiz_build_odd_tier(p_n integer, p_exclude bigint[])
returns table (question jsonb, key jsonb, subject bigint)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_ids bigint[];
  v_tiers smallint[];
  v_used bigint[] := '{}';
  v_far boolean;
  v_tier smallint;
  v_three bigint[];
  v_odd bigint;
  v_odd_tier smallint;
begin
  perform public.tier_drop_today(); -- today's Dailies exist before they're kept out
  select array_agg(c.game_id), array_agg(c.tier) into v_ids, v_tiers
    from private.tier_crowd(500) c
   where not (c.game_id = any (coalesce(p_exclude, '{}') || private.tier_secret_game_ids()));
  if v_ids is null then
    return;
  end if;

  for i in 1 .. p_n loop
    v_far := i <= (p_n + 1) / 2;
    -- A tier with 3 unused games and an odd one at the right distance.
    select x.t into v_tier
      from (select u.t from unnest(v_ids, v_tiers) u (id, t) where not (u.id = any (v_used))
             group by u.t having count(*) >= 3) x
     where exists (select 1 from unnest(v_ids, v_tiers) o (id, t)
                    where not (o.id = any (v_used)) and abs(o.t - x.t) >= 1 and (not v_far or abs(o.t - x.t) >= 2))
     order by (exists (select 1 from unnest(v_ids, v_tiers) o (id, t)
                        where not (o.id = any (v_used))
                          and case when v_far then abs(o.t - x.t) >= 2 else abs(o.t - x.t) = 1 end)) desc,
              random()
     limit 1;
    exit when v_tier is null;
    v_three := array(select u.id from unnest(v_ids, v_tiers) u (id, t)
                      where u.t = v_tier and not (u.id = any (v_used)) order by random() limit 3);
    select o.id, o.t into v_odd, v_odd_tier
      from unnest(v_ids, v_tiers) o (id, t)
     where not (o.id = any (v_used)) and o.t <> v_tier
     order by (case when v_far then abs(o.t - v_tier) >= 2 else abs(o.t - v_tier) = 1 end) desc,
              abs(o.t - v_tier), random()
     limit 1;
    v_used := v_used || v_three || v_odd;
    question := jsonb_build_object(
      'games', (select jsonb_agg(jsonb_build_object('id', g.igdb_id, 'name', g.name) order by random())
                  from public.games g where g.igdb_id = any (v_three || v_odd)),
      'choices', to_jsonb(v_three || v_odd));
    key := jsonb_build_object('answers', jsonb_build_array(v_odd), 'tier', v_tier, 'odd_tier', v_odd_tier);
    subject := v_odd;
    return next;
  end loop;
end;
$$;

-- Tier Ladder: a chain of 11 games; each card asks if the next one's crowd
-- tier is Higher, Same or Lower than the one before (each answer about as
-- likely). Only the first card shows its starting tier; the rest come from
-- the answer before, so the round never shows an answer before it's given.
--   question: {from: {id, name}, game: {id, name}, choices: [higher, same, lower]}
--             (+ from_tier, from_crowd on the first card)
--   key:      {answers: [higher|same|lower], tier, crowd}: the new game's
create or replace function private.quiz_build_ladder(p_n integer, p_exclude bigint[])
returns table (question jsonb, key jsonb, subject bigint)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_ids bigint[];
  v_names text[];
  v_tiers smallint[];
  v_crowds smallint[];
  v_used bigint[];
  v_from bigint;
  v_from_name text;
  v_from_tier smallint;
  v_from_crowd smallint;
  v_rel text;
  v_next bigint;
  v_next_name text;
  v_next_tier smallint;
  v_next_crowd smallint;
begin
  perform public.tier_drop_today();
  select array_agg(c.game_id), array_agg(c.name), array_agg(c.tier), array_agg(c.crowd) into v_ids, v_names, v_tiers, v_crowds
    from private.tier_crowd(500) c
   where not (c.game_id = any (coalesce(p_exclude, '{}') || private.tier_secret_game_ids()));
  if coalesce(cardinality(v_ids), 0) < p_n + 1 then
    return;
  end if;

  select u.id, u.nm, u.t, u.c into v_from, v_from_name, v_from_tier, v_from_crowd
    from unnest(v_ids, v_names, v_tiers, v_crowds) u (id, nm, t, c) order by random() limit 1;
  v_used := array[v_from];

  for i in 1 .. p_n loop
    select r into v_rel
      from unnest(array['higher', 'same', 'lower']) r
     where exists (select 1 from unnest(v_ids, v_tiers) o (id, t)
                    where not (o.id = any (v_used))
                      and case r when 'higher' then o.t > v_from_tier when 'lower' then o.t < v_from_tier else o.t = v_from_tier end)
     order by random()
     limit 1;
    exit when v_rel is null;
    select o.id, o.nm, o.t, o.c into v_next, v_next_name, v_next_tier, v_next_crowd
      from unnest(v_ids, v_names, v_tiers, v_crowds) o (id, nm, t, c)
     where not (o.id = any (v_used))
       and case v_rel when 'higher' then o.t > v_from_tier when 'lower' then o.t < v_from_tier else o.t = v_from_tier end
     order by random()
     limit 1;
    question := jsonb_build_object(
      'from', jsonb_build_object('id', v_from, 'name', v_from_name),
      'game', jsonb_build_object('id', v_next, 'name', v_next_name),
      'choices', jsonb_build_array('higher', 'same', 'lower'))
      || case when i = 1 then jsonb_build_object('from_tier', v_from_tier, 'from_crowd', v_from_crowd) else '{}'::jsonb end;
    key := jsonb_build_object('answers', jsonb_build_array(v_rel), 'tier', v_next_tier, 'crowd', v_next_crowd);
    subject := v_next;
    return next;
    v_used := v_used || v_next;
    v_from := v_next;
    v_from_name := v_next_name;
    v_from_tier := v_next_tier;
    v_from_crowd := v_next_crowd;
  end loop;
end;
$$;

revoke all on function private.quiz_build_odd_tier(integer, bigint[]) from public, anon, authenticated;
revoke all on function private.quiz_build_ladder(integer, bigint[]) from public, anon, authenticated;

-- From 000066, plus the two tier quizzes.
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
  elsif p_kind = 'odd_tier' then
    return query select * from private.quiz_build_odd_tier(p_n, p_recent);
  elsif p_kind = 'ladder' then
    return query select * from private.quiz_build_ladder(p_n, p_recent);
  end if;
end;
$$;
