-- =============================================================================
-- gamer_cred — 000055 Rate Rush, phase 1 (2026-12-07)
--
-- The Play tab's quick-rating game: rounds of 10 popular games, rated in one
-- of three games (Star Rush = stars, Tier Rush = tier, Score Rush = 1–100).
-- Every rating is a normal quick rating (game_ratings): it counts everywhere,
-- takes the game off the backlog (000035) and never creates a review.
--
-- 1. rate_rush_pool: IGDB's most played games (top 1,000), written weekly by
--    igdb-proxy (`popular`) with the service role. Readable by signed-in players.
-- 2. profiles.rate_rush_card_hidden: the pinned Home card's ✕ (Settings undoes it).
-- 3. rate_rush_skips: "Didn't play". A skipped game comes back after 6 months.
-- 4. rate_rush_rounds + rate_rush_round_items: a round's 10 games and what the
--    player did with each (rated / skipped / backlog), kept so a round resumes
--    after leaving and Undo can put things back. Owner-only.
-- 5. rate_rush_start / rate_rush_answer / rate_rush_undo: the round's moves,
--    SECURITY INVOKER so every write goes through the tables' own RLS (members
--    only, owner only) and triggers.
-- 6. rate_rush_crowd: the crowd number per game — GamerCred's average once a
--    game has 5+ other players' ratings, IGDB's community score until then.
-- 7. rate_rush_friend_ratings: accepted friends' scores for a round's games
--    (friend match, friends on the card). Security invoker: RLS hides blocked
--    players.
-- =============================================================================

-- ---- 1. the pool ---------------------------------------------------------------------------
create table if not exists public.rate_rush_pool (
  game_id           bigint primary key check (game_id > 0),
  rank              integer not null check (rank > 0),
  -- IGDB's community (user) score 0–100 and how many ratings it's from.
  igdb_rating       smallint check (igdb_rating between 0 and 100),
  igdb_rating_count integer not null default 0 check (igdb_rating_count >= 0),
  refreshed_at      timestamptz not null default now()
);

comment on table public.rate_rush_pool is
  'Rate Rush: IGDB''s most played games (000055). Written only by igdb-proxy (service role).';

create index if not exists idx_rate_rush_pool_rank on public.rate_rush_pool (rank);

alter table public.rate_rush_pool enable row level security;

drop policy if exists "rate_rush_pool: read" on public.rate_rush_pool;
create policy "rate_rush_pool: read" on public.rate_rush_pool
  for select to authenticated using (true);

-- ---- 2. Home card setting ------------------------------------------------------------------
alter table public.profiles
  add column if not exists rate_rush_card_hidden boolean not null default false;

-- ---- 3. skips ------------------------------------------------------------------------------
create table if not exists public.rate_rush_skips (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  game_id    bigint not null check (game_id > 0),
  skipped_at timestamptz not null default now(),
  primary key (user_id, game_id)
);

comment on table public.rate_rush_skips is
  'Rate Rush "Didn''t play" (000055). Private; a skip lasts 6 months.';

create index if not exists idx_rate_rush_skips_user_time on public.rate_rush_skips (user_id, skipped_at desc);
create index if not exists idx_rate_rush_skips_game on public.rate_rush_skips (game_id);

-- ---- 4. rounds -----------------------------------------------------------------------------
create table if not exists public.rate_rush_rounds (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  game        text not null check (game in ('stars', 'tier', 'numeric')),
  game_ids    bigint[] not null check (cardinality(game_ids) between 1 and 10 and 0 < all (game_ids)),
  created_at  timestamptz not null default now(),
  finished_at timestamptz
);

comment on table public.rate_rush_rounds is
  'Rate Rush rounds (000055): 10 games per round, one unfinished round per player and game. Private.';

create index if not exists idx_rate_rush_rounds_user_created on public.rate_rush_rounds (user_id, created_at desc);
create unique index if not exists uq_rate_rush_rounds_open on public.rate_rush_rounds (user_id, game) where finished_at is null;

create table if not exists public.rate_rush_round_items (
  round_id                uuid not null references public.rate_rush_rounds (id) on delete cascade,
  user_id                 uuid not null references public.profiles (id) on delete cascade,
  game_id                 bigint not null check (game_id > 0),
  outcome                 text not null check (outcome in ('rated', 'skipped', 'backlog')),
  rating                  smallint check (rating between 1 and 100),
  rating_input_scale      public.rating_scale,
  rating_input            text check (char_length(rating_input) between 1 and 16),
  -- The quick rating before this round touched it (Undo puts it back).
  prev_rating             smallint check (prev_rating between 1 and 100),
  prev_rating_input_scale public.rating_scale,
  prev_rating_input       text check (char_length(prev_rating_input) between 1 and 16),
  prev_platform_id        bigint,
  answered_at             timestamptz not null default now(),
  primary key (round_id, game_id),
  constraint rate_rush_items_rated_has_rating check ((outcome = 'rated') = (rating is not null))
);

create index if not exists idx_rate_rush_items_user on public.rate_rush_round_items (user_id, answered_at desc);

-- ---- RLS: all three are the owner's alone; guests read-only ---------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['rate_rush_skips', 'rate_rush_rounds', 'rate_rush_round_items'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "%s: owner read" on public.%I', t, t);
    execute format('create policy "%s: owner read" on public.%I for select to authenticated using ((select auth.uid()) = user_id)', t, t);
    execute format('drop policy if exists "%s: owner insert" on public.%I', t, t);
    execute format('create policy "%s: owner insert" on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)', t, t);
    execute format('drop policy if exists "%s: owner update" on public.%I', t, t);
    execute format('create policy "%s: owner update" on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t, t);
    execute format('drop policy if exists "%s: owner delete" on public.%I', t, t);
    execute format('create policy "%s: owner delete" on public.%I for delete to authenticated using ((select auth.uid()) = user_id)', t, t);
    execute format('drop policy if exists "%s: members insert" on public.%I', t, t);
    execute format('create policy "%s: members insert" on public.%I as restrictive for insert to authenticated with check (not (select public.is_guest()))', t, t);
    execute format('drop policy if exists "%s: members update" on public.%I', t, t);
    execute format('create policy "%s: members update" on public.%I as restrictive for update to authenticated using (not (select public.is_guest()))', t, t);
    execute format('drop policy if exists "%s: members delete" on public.%I', t, t);
    execute format('create policy "%s: members delete" on public.%I as restrictive for delete to authenticated using (not (select public.is_guest()))', t, t);
  end loop;
end;
$$;

-- ---- server-owned times + hourly caps ------------------------------------------------------
create or replace function public.rate_rush_skips_stamp()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    new.user_id := old.user_id;
  end if;
  new.skipped_at := now();
  return new;
end;
$$;

drop trigger if exists rate_rush_skips_stamp on public.rate_rush_skips;
create trigger rate_rush_skips_stamp before insert or update on public.rate_rush_skips
  for each row execute function public.rate_rush_skips_stamp();

create or replace function public.rate_rush_rounds_stamp()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.finished_at := null;
  else
    new.user_id := old.user_id;
    new.game := old.game;
    new.game_ids := old.game_ids;
    new.created_at := old.created_at;
    if new.finished_at is not null and old.finished_at is null then
      new.finished_at := now();
    elsif new.finished_at is not null then
      new.finished_at := old.finished_at;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists rate_rush_rounds_stamp on public.rate_rush_rounds;
create trigger rate_rush_rounds_stamp before insert or update on public.rate_rush_rounds
  for each row execute function public.rate_rush_rounds_stamp();

-- An item belongs to its round's owner and to one of the round's games.
create or replace function public.rate_rush_items_stamp()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    new.round_id := old.round_id;
    new.user_id := old.user_id;
    new.game_id := old.game_id;
  elsif not exists (
    select 1 from public.rate_rush_rounds r
     where r.id = new.round_id and r.user_id = new.user_id and new.game_id = any (r.game_ids)
  ) then
    raise exception 'That game isn''t in this round.' using errcode = 'RR001';
  end if;
  new.answered_at := now();
  return new;
end;
$$;

drop trigger if exists rate_rush_items_stamp on public.rate_rush_round_items;
create trigger rate_rush_items_stamp before insert or update on public.rate_rush_round_items
  for each row execute function public.rate_rush_items_stamp();

drop trigger if exists rate_rush_rounds_hourly_limit on public.rate_rush_rounds;
create trigger rate_rush_rounds_hourly_limit before insert on public.rate_rush_rounds
  for each row execute function private.hourly_insert_limit(
    'user_id', 'rate_rush_round', '120', 'You''ve played a lot of rounds this hour. Take a breather and try again soon.');

drop trigger if exists rate_rush_skips_hourly_limit on public.rate_rush_skips;
create trigger rate_rush_skips_hourly_limit before insert on public.rate_rush_skips
  for each row execute function private.hourly_insert_limit(
    'user_id', 'rate_rush_skip', '1000', 'You''ve skipped a lot of games this hour. Try again in a bit.');

-- ---- merged game ids (000042) ---------------------------------------------------------------
drop trigger if exists a_redirect_merged_game on public.rate_rush_skips;
create trigger a_redirect_merged_game before insert or update of game_id on public.rate_rush_skips
  for each row execute function private.redirect_merged_game();

create or replace function private.rate_rush_follow_merge()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.rate_rush_skips d
   where d.game_id = new.from_id
     and exists (select 1 from public.rate_rush_skips k where k.user_id = d.user_id and k.game_id = new.to_id);
  update public.rate_rush_skips set game_id = new.to_id where game_id = new.from_id;
  delete from public.rate_rush_pool where game_id = new.from_id;
  return null;
end;
$$;

revoke all on function private.rate_rush_follow_merge() from public, anon, authenticated;

drop trigger if exists game_merges_move_rate_rush on public.game_merges;
create trigger game_merges_move_rate_rush
  after insert or update of to_id on public.game_merges
  for each row execute function private.rate_rush_follow_merge();

-- ---- 5. round moves ------------------------------------------------------------------------

-- The open round for this game, or a new one: up to 10 pool games the player
-- hasn't rated, reviewed, backlogged, skipped in the last 6 months or got in
-- another open round. Weighted random (Efraimidis–Spirakis), leaning toward
-- the most played. Null when nothing is left.
create or replace function public.rate_rush_start(p_game text)
returns public.rate_rush_rounds
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_round public.rate_rush_rounds;
  v_ids bigint[];
begin
  if v_me is null then
    raise exception 'Sign in to play.' using errcode = '28000';
  end if;
  if p_game is null or p_game not in ('stars', 'tier', 'numeric') then
    raise exception 'Unknown game.' using errcode = '22023';
  end if;

  select * into v_round from public.rate_rush_rounds r
   where r.user_id = v_me and r.game = p_game and r.finished_at is null;
  if found then
    return v_round;
  end if;

  select array_agg(c.game_id order by c.k desc) into v_ids
    from (
      select p.game_id, ln(1 - random()) * (p.rank + 100) as k
        from public.rate_rush_pool p
       where not exists (select 1 from public.game_ratings q where q.user_id = v_me and q.game_id = p.game_id)
         and not exists (select 1 from public.reviews v where v.user_id = v_me and v.game_id = p.game_id)
         and not exists (select 1 from public.game_backlog b where b.user_id = v_me and b.game_id = p.game_id)
         and not exists (select 1 from public.rate_rush_skips s
                          where s.user_id = v_me and s.game_id = p.game_id and s.skipped_at > now() - interval '6 months')
         and not exists (select 1 from public.rate_rush_rounds o
                          where o.user_id = v_me and o.finished_at is null and p.game_id = any (o.game_ids))
       order by k desc
       limit 10
    ) c;

  if v_ids is null then
    return null;
  end if;

  insert into public.rate_rush_rounds (user_id, game, game_ids) values (v_me, p_game, v_ids)
  returning * into v_round;
  return v_round;
end;
$$;

-- Rate, skip ("Didn't play") or backlog ("Want to play") one of the round's
-- games. Changing a rating already given in this round is allowed; anything
-- else needs Undo first. Finishes the round when every game is answered.
create or replace function public.rate_rush_answer(
  p_round_id uuid,
  p_game_id bigint,
  p_outcome text,
  p_rating smallint default null,
  p_rating_input_scale public.rating_scale default null,
  p_rating_input text default null,
  p_platform_id bigint default null
)
returns public.rate_rush_rounds
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_round public.rate_rush_rounds;
  v_item public.rate_rush_round_items;
  v_prev public.game_ratings;
  v_answered integer;
begin
  select * into v_round from public.rate_rush_rounds r where r.id = p_round_id and r.user_id = v_me for update;
  if not found then
    raise exception 'This round isn''t yours or has gone.' using errcode = 'RR002';
  end if;
  if not (p_game_id = any (v_round.game_ids)) then
    raise exception 'That game isn''t in this round.' using errcode = 'RR001';
  end if;
  if p_outcome not in ('rated', 'skipped', 'backlog') then
    raise exception 'Unknown answer.' using errcode = '22023';
  end if;

  select * into v_item from public.rate_rush_round_items i where i.round_id = p_round_id and i.game_id = p_game_id;
  if found and not (v_item.outcome = 'rated' and p_outcome = 'rated') then
    raise exception 'Undo that answer first.' using errcode = 'RR003';
  end if;

  if p_outcome = 'rated' then
    if p_rating is null or p_rating_input is null or p_rating_input_scale::text is distinct from v_round.game then
      raise exception 'A rating in this game''s scale is needed.' using errcode = '22023';
    end if;
    if v_item.round_id is null then
      select * into v_prev from public.game_ratings q where q.user_id = v_me and q.game_id = p_game_id;
    end if;
    insert into public.game_ratings (user_id, game_id, rating, rating_input_scale, rating_input, platform_id)
    values (v_me, p_game_id, p_rating, p_rating_input_scale, p_rating_input, p_platform_id)
    on conflict (user_id, game_id) do update
      set rating = excluded.rating,
          rating_input_scale = excluded.rating_input_scale,
          rating_input = excluded.rating_input,
          platform_id = coalesce(excluded.platform_id, public.game_ratings.platform_id);
  elsif p_outcome = 'skipped' then
    insert into public.rate_rush_skips (user_id, game_id) values (v_me, p_game_id)
    on conflict (user_id, game_id) do update set skipped_at = now();
  else
    insert into public.game_backlog (user_id, game_id) values (v_me, p_game_id)
    on conflict (user_id, game_id) do nothing;
  end if;

  if v_item.round_id is null then
    insert into public.rate_rush_round_items (
      round_id, user_id, game_id, outcome, rating, rating_input_scale, rating_input,
      prev_rating, prev_rating_input_scale, prev_rating_input, prev_platform_id)
    values (
      p_round_id, v_me, p_game_id, p_outcome,
      case when p_outcome = 'rated' then p_rating end,
      case when p_outcome = 'rated' then p_rating_input_scale end,
      case when p_outcome = 'rated' then p_rating_input end,
      v_prev.rating, v_prev.rating_input_scale, v_prev.rating_input, v_prev.platform_id);
  else
    update public.rate_rush_round_items
       set rating = p_rating, rating_input_scale = p_rating_input_scale, rating_input = p_rating_input
     where round_id = p_round_id and game_id = p_game_id;
  end if;

  select count(*) into v_answered from public.rate_rush_round_items i where i.round_id = p_round_id;
  update public.rate_rush_rounds
     set finished_at = case when v_answered >= cardinality(v_round.game_ids) then now() end
   where id = p_round_id
  returning * into v_round;
  return v_round;
end;
$$;

-- Undo the round's latest answer: the rating goes back to what it was before
-- the round (or away), a skip or backlog add is taken back. Reopens a
-- finished round. Returns the game id, or null when there is nothing to undo.
create or replace function public.rate_rush_undo(p_round_id uuid)
returns bigint
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_item public.rate_rush_round_items;
begin
  perform 1 from public.rate_rush_rounds r where r.id = p_round_id and r.user_id = v_me for update;
  if not found then
    raise exception 'This round isn''t yours or has gone.' using errcode = 'RR002';
  end if;

  select * into v_item from public.rate_rush_round_items i
   where i.round_id = p_round_id
   order by i.answered_at desc, i.game_id desc
   limit 1;
  if not found then
    return null;
  end if;

  if v_item.outcome = 'rated' then
    if v_item.prev_rating is null then
      delete from public.game_ratings where user_id = v_me and game_id = v_item.game_id;
    else
      update public.game_ratings
         set rating = v_item.prev_rating,
             rating_input_scale = v_item.prev_rating_input_scale,
             rating_input = v_item.prev_rating_input,
             platform_id = v_item.prev_platform_id
       where user_id = v_me and game_id = v_item.game_id;
    end if;
  elsif v_item.outcome = 'skipped' then
    delete from public.rate_rush_skips where user_id = v_me and game_id = v_item.game_id;
  else
    delete from public.game_backlog where user_id = v_me and game_id = v_item.game_id;
  end if;

  delete from public.rate_rush_round_items where round_id = p_round_id and game_id = v_item.game_id;
  update public.rate_rush_rounds set finished_at = null where id = p_round_id;
  return v_item.game_id;
end;
$$;

-- ---- 6. the crowd --------------------------------------------------------------------------
-- Per game: GamerCred's average of OTHER players' ratings once there are 5,
-- else IGDB's community score (the pool's, else the catalog's), else whatever
-- GamerCred has. `crowd` is on the 1–100 scale.
create or replace function public.rate_rush_crowd(p_game_ids bigint[])
returns table (game_id bigint, crowd smallint, crowd_count integer, source text)
language sql
stable
security invoker
set search_path = ''
as $$
  with ids as (
    select distinct g.id from unnest(p_game_ids[1:100]) g(id) where g.id is not null
  ),
  ours as (
    select q.game_id, avg(q.rating) as avg_rating, count(*)::integer as n
      from public.game_ratings q
     where q.game_id in (select id from ids) and q.user_id is distinct from (select auth.uid())
     group by q.game_id
  )
  select i.id,
         case
           when o.n >= 5 then round(o.avg_rating)::smallint
           when p.igdb_rating is not null then greatest(p.igdb_rating, 1)::smallint
           when g.community_rating is not null then greatest(g.community_rating, 1)::smallint
           when o.n > 0 then round(o.avg_rating)::smallint
         end,
         case
           when o.n >= 5 then o.n
           when p.igdb_rating is not null then p.igdb_rating_count
           when g.community_rating is not null then 0
           else coalesce(o.n, 0)
         end,
         case
           when o.n >= 5 then 'gamercred'
           when p.igdb_rating is not null or g.community_rating is not null then 'igdb'
           when o.n > 0 then 'gamercred'
         end
    from ids i
    left join ours o on o.game_id = i.id
    left join public.rate_rush_pool p on p.game_id = i.id
    left join public.games g on g.igdb_id = i.id;
$$;

-- ---- 7. friends' scores for a round --------------------------------------------------------
create or replace function public.rate_rush_friend_ratings(p_game_ids bigint[])
returns table (
  game_id            bigint,
  user_id            uuid,
  username           text,
  avatar_url         text,
  rating             smallint,
  rating_input_scale public.rating_scale,
  rating_input       text,
  review_id          uuid
)
language sql
stable
security invoker
set search_path = ''
as $$
  with friends as (
    select case when f.user_id = (select auth.uid()) then f.friend_id else f.user_id end as id
      from public.friendships f
     where f.status = 'accepted' and (select auth.uid()) in (f.user_id, f.friend_id)
  )
  select q.game_id, q.user_id, p.username, p.avatar_url,
         q.rating, q.rating_input_scale, q.rating_input, r.id
    from public.game_ratings q
    join friends fr on fr.id = q.user_id
    join public.profiles p on p.id = q.user_id
    left join lateral (
      select r.id from public.reviews r
       where r.user_id = q.user_id and r.game_id = q.game_id and r.status = 'published'
       order by r.created_at desc, r.id desc
       limit 1
    ) r on true
   where q.game_id = any (p_game_ids[1:100])
   order by q.game_id, q.updated_at desc
   limit 1000;
$$;

-- ---- grants --------------------------------------------------------------------------------
revoke execute on function public.rate_rush_start(text) from public, anon;
grant execute on function public.rate_rush_start(text) to authenticated;
revoke execute on function public.rate_rush_answer(uuid, bigint, text, smallint, public.rating_scale, text, bigint) from public, anon;
grant execute on function public.rate_rush_answer(uuid, bigint, text, smallint, public.rating_scale, text, bigint) to authenticated;
revoke execute on function public.rate_rush_undo(uuid) from public, anon;
grant execute on function public.rate_rush_undo(uuid) to authenticated;
revoke execute on function public.rate_rush_crowd(bigint[]) from public, anon;
grant execute on function public.rate_rush_crowd(bigint[]) to authenticated;
revoke execute on function public.rate_rush_friend_ratings(bigint[]) from public, anon;
grant execute on function public.rate_rush_friend_ratings(bigint[]) to authenticated;
revoke execute on function public.rate_rush_skips_stamp() from public, anon, authenticated;
revoke execute on function public.rate_rush_rounds_stamp() from public, anon, authenticated;
revoke execute on function public.rate_rush_items_stamp() from public, anon, authenticated;
