-- =============================================================================
-- gamer_cred — 000056 Rate Rush, phase 2: social and modes (2026-12-07)
--
-- 1. Rounds gain a kind: quick (000055), daily, theme (one console
--    generation) or challenge. Items gain a 'kept' answer: a game you'd rated
--    before, confirmed as it is (Daily Rounds and challenges deal games you may
--    have rated already).
-- 2. rate_rush_theme_pool: per-generation popularity lists (Gen 3 … Gen 9, PC),
--    written by igdb-proxy (`popular` + generation), so old generations don't
--    run dry. A game's generation is still platform_group_of() (000051).
-- 3. Daily Round: one set of 10 for everyone each day (midnight UTC), made by
--    the first player of the day. Each game's crowd number is frozen with it
--    (rate_rush_daily_targets) so Guess the Crowd has one target for everyone.
-- 4. Round starts: rate_rush_start (quick), _start_daily (once a day, in any
--    of the three rating games), _start_theme, _start_challenge.
-- 5. Guess the Crowd: rate_rush_guesses, scored by the server (100 for spot
--    on, 2 points off per point of distance). A target stays hidden until you
--    guess it. rate_rush_daily_board: you + friends, after you've played.
-- 6. Challenges: send a finished round's games to friends; they play them in
--    the same game; side by side after (rate_rush_challenge_scores).
-- 7. Taste twins: players whose ratings match yours most
--    (profiles.taste_twins_visible, on by default; Settings → Privacy).
-- 8. Share to Friends: an opt-in round summary (no free text) in the Friends
--    feed; activity_feed gains 'rate_rush' items and a game_ids column.
-- =============================================================================

create or replace function public.rate_rush_today()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'utc')::date;
$$;

revoke execute on function public.rate_rush_today() from public, anon;
grant execute on function public.rate_rush_today() to authenticated;

-- ---- 2. themed pools (before the rounds that use them) ----------------------------------------
create table if not exists public.rate_rush_theme_pool (
  theme        text not null check (theme in ('3', '4', '5', '6', '7', '8', '9', 'pc')),
  game_id      bigint not null check (game_id > 0),
  rank         integer not null check (rank > 0),
  refreshed_at timestamptz not null default now(),
  primary key (theme, game_id)
);

comment on table public.rate_rush_theme_pool is
  'Rate Rush themed rounds (000056): each generation''s most rated games. Written only by igdb-proxy (service role).';

create index if not exists idx_rate_rush_theme_pool_rank on public.rate_rush_theme_pool (theme, rank);

alter table public.rate_rush_theme_pool enable row level security;

drop policy if exists "rate_rush_theme_pool: read" on public.rate_rush_theme_pool;
create policy "rate_rush_theme_pool: read" on public.rate_rush_theme_pool
  for select to authenticated using (true);

-- ---- 3. the Daily Round ------------------------------------------------------------------------
create table if not exists public.rate_rush_daily (
  day        date primary key,
  game_ids   bigint[] not null check (cardinality(game_ids) between 1 and 10 and 0 < all (game_ids)),
  created_at timestamptz not null default now()
);

comment on table public.rate_rush_daily is
  'Rate Rush Daily Round (000056): one set of games for everyone per UTC day. Written by rate_rush_daily_today().';

alter table public.rate_rush_daily enable row level security;

drop policy if exists "rate_rush_daily: read" on public.rate_rush_daily;
create policy "rate_rush_daily: read" on public.rate_rush_daily
  for select to authenticated using (true);

-- Each daily game's crowd number, frozen when the set is made.
create table if not exists public.rate_rush_daily_targets (
  day         date not null references public.rate_rush_daily (day) on delete cascade,
  game_id     bigint not null check (game_id > 0),
  crowd       smallint not null check (crowd between 1 and 100),
  crowd_count integer not null default 0 check (crowd_count >= 0),
  source      text not null check (source in ('gamercred', 'igdb')),
  primary key (day, game_id)
);

alter table public.rate_rush_daily_targets enable row level security;

-- ---- 5. Guess the Crowd (the targets' read policy needs it) -----------------------------------
create table if not exists public.rate_rush_guesses (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  day        date not null,
  game_id    bigint not null,
  -- Star scale in half steps: ½★ = 10 … 5★ = 100.
  guess      smallint not null check (guess between 10 and 100 and guess % 10 = 0),
  points     smallint not null default 0 check (points between 0 and 100),
  guessed_at timestamptz not null default now(),
  primary key (user_id, day, game_id),
  foreign key (day, game_id) references public.rate_rush_daily_targets (day, game_id) on delete cascade
);

comment on table public.rate_rush_guesses is
  'Guess the Crowd (000056): one guess per player per daily game, final, scored by the server. Private; friends see daily totals only.';

create index if not exists idx_rate_rush_guesses_day on public.rate_rush_guesses (day, user_id);

alter table public.rate_rush_guesses enable row level security;

drop policy if exists "rate_rush_guesses: owner read" on public.rate_rush_guesses;
create policy "rate_rush_guesses: owner read" on public.rate_rush_guesses
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "rate_rush_guesses: owner insert" on public.rate_rush_guesses;
create policy "rate_rush_guesses: owner insert" on public.rate_rush_guesses
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "rate_rush_guesses: members insert" on public.rate_rush_guesses;
create policy "rate_rush_guesses: members insert" on public.rate_rush_guesses as restrictive
  for insert to authenticated with check (not (select public.is_guest()));

-- A target shows once you've guessed it (or the day is over).
drop policy if exists "rate_rush_daily_targets: after guessing" on public.rate_rush_daily_targets;
create policy "rate_rush_daily_targets: after guessing" on public.rate_rush_daily_targets
  for select to authenticated using (
    day < (select public.rate_rush_today())
    or exists (
      select 1 from public.rate_rush_guesses g
       where g.user_id = (select auth.uid())
         and g.day = rate_rush_daily_targets.day
         and g.game_id = rate_rush_daily_targets.game_id
    )
  );

-- The day and the points are the server's.
create or replace function private.rate_rush_guesses_stamp()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_target smallint;
begin
  if new.day is distinct from public.rate_rush_today() then
    raise exception 'That Daily has ended. Today''s is ready.' using errcode = 'RR005';
  end if;
  select t.crowd into v_target from public.rate_rush_daily_targets t where t.day = new.day and t.game_id = new.game_id;
  if v_target is null then
    raise exception 'That game isn''t in today''s Daily.' using errcode = 'RR001';
  end if;
  new.points := greatest(0, 100 - 2 * abs(new.guess - v_target));
  new.guessed_at := now();
  return new;
end;
$$;

revoke all on function private.rate_rush_guesses_stamp() from public, anon, authenticated;

drop trigger if exists rate_rush_guesses_stamp on public.rate_rush_guesses;
create trigger rate_rush_guesses_stamp before insert on public.rate_rush_guesses
  for each row execute function private.rate_rush_guesses_stamp();

-- ---- 6. challenges -----------------------------------------------------------------------------
create table if not exists public.rate_rush_challenges (
  id         uuid primary key default gen_random_uuid(),
  from_user  uuid not null references public.profiles (id) on delete cascade,
  to_user    uuid not null references public.profiles (id) on delete cascade,
  from_round uuid references public.rate_rush_rounds (id) on delete set null,
  game       text not null check (game in ('stars', 'tier', 'numeric')),
  game_ids   bigint[] not null check (cardinality(game_ids) between 1 and 10 and 0 < all (game_ids)),
  created_at timestamptz not null default now(),
  -- When the friend finished it (set by the server).
  played_at  timestamptz,
  constraint rate_rush_challenges_not_self check (from_user <> to_user),
  constraint rate_rush_challenges_once unique (from_round, to_user)
);

comment on table public.rate_rush_challenges is
  'Rate Rush challenges (000056): a finished round''s games sent to a friend. Seen by the two players only.';

create index if not exists idx_rate_rush_challenges_to on public.rate_rush_challenges (to_user, created_at desc);
create index if not exists idx_rate_rush_challenges_from on public.rate_rush_challenges (from_user, created_at desc);

alter table public.rate_rush_challenges enable row level security;

drop policy if exists "rate_rush_challenges: players read" on public.rate_rush_challenges;
create policy "rate_rush_challenges: players read" on public.rate_rush_challenges
  for select to authenticated using ((select auth.uid()) in (from_user, to_user));
drop policy if exists "rate_rush_challenges: hide blocked" on public.rate_rush_challenges;
create policy "rate_rush_challenges: hide blocked" on public.rate_rush_challenges as restrictive
  for select to authenticated using (
    not (from_user = any ((select private.hidden_user_ids())::uuid[]))
    and not (to_user = any ((select private.hidden_user_ids())::uuid[]))
  );
-- Only to accepted friends.
drop policy if exists "rate_rush_challenges: send to friends" on public.rate_rush_challenges;
create policy "rate_rush_challenges: send to friends" on public.rate_rush_challenges
  for insert to authenticated with check (
    (select auth.uid()) = from_user
    and exists (
      select 1 from public.friendships f
       where f.status = 'accepted'
         and ((f.user_id = from_user and f.friend_id = to_user) or (f.user_id = to_user and f.friend_id = from_user))
    )
  );
-- Either player can drop it (decline / cancel).
drop policy if exists "rate_rush_challenges: players delete" on public.rate_rush_challenges;
create policy "rate_rush_challenges: players delete" on public.rate_rush_challenges
  for delete to authenticated using ((select auth.uid()) in (from_user, to_user));
drop policy if exists "rate_rush_challenges: members insert" on public.rate_rush_challenges;
create policy "rate_rush_challenges: members insert" on public.rate_rush_challenges as restrictive
  for insert to authenticated with check (not (select public.is_guest()));
drop policy if exists "rate_rush_challenges: members delete" on public.rate_rush_challenges;
create policy "rate_rush_challenges: members delete" on public.rate_rush_challenges as restrictive
  for delete to authenticated using (not (select public.is_guest()));

-- The games and the game come from the sender's own finished round.
create or replace function public.rate_rush_challenges_stamp()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_round public.rate_rush_rounds;
begin
  select * into v_round from public.rate_rush_rounds r
   where r.id = new.from_round and r.user_id = new.from_user and r.finished_at is not null;
  if not found then
    raise exception 'Finish the round before you send it.' using errcode = 'RR007';
  end if;
  new.game := v_round.game;
  new.game_ids := v_round.game_ids;
  new.created_at := now();
  new.played_at := null;
  return new;
end;
$$;

drop trigger if exists rate_rush_challenges_stamp on public.rate_rush_challenges;
create trigger rate_rush_challenges_stamp before insert on public.rate_rush_challenges
  for each row execute function public.rate_rush_challenges_stamp();

drop trigger if exists rate_rush_challenges_hourly_limit on public.rate_rush_challenges;
create trigger rate_rush_challenges_hourly_limit before insert on public.rate_rush_challenges
  for each row execute function private.hourly_insert_limit(
    'from_user', 'rate_rush_challenge', '60', 'You''ve sent a lot of challenges this hour. Try again in a bit.');

-- ---- 1. rounds: kinds and 'kept' ---------------------------------------------------------------
alter table public.rate_rush_rounds
  add column if not exists kind         text not null default 'quick',
  add column if not exists theme        text,
  add column if not exists daily_day    date,
  add column if not exists challenge_id uuid references public.rate_rush_challenges (id) on delete cascade;

alter table public.rate_rush_rounds drop constraint if exists rate_rush_rounds_kind_check;
alter table public.rate_rush_rounds add constraint rate_rush_rounds_kind_check
  check (kind in ('quick', 'daily', 'theme', 'challenge'));
alter table public.rate_rush_rounds drop constraint if exists rate_rush_rounds_theme_check;
alter table public.rate_rush_rounds add constraint rate_rush_rounds_theme_check
  check (theme is null or theme in ('3', '4', '5', '6', '7', '8', '9', 'pc'));
alter table public.rate_rush_rounds drop constraint if exists rate_rush_rounds_kind_fields;
alter table public.rate_rush_rounds add constraint rate_rush_rounds_kind_fields check (
  (kind = 'theme') = (theme is not null)
  and (kind = 'daily') = (daily_day is not null)
  and (kind = 'challenge') = (challenge_id is not null)
);

drop index if exists public.uq_rate_rush_rounds_open;
create unique index if not exists uq_rate_rush_rounds_open_quick on public.rate_rush_rounds (user_id, game)
  where finished_at is null and kind = 'quick';
create unique index if not exists uq_rate_rush_rounds_open_theme on public.rate_rush_rounds (user_id, game, theme)
  where finished_at is null and kind = 'theme';
-- One Daily Round a day, in whichever game; one go at each challenge.
create unique index if not exists uq_rate_rush_rounds_daily on public.rate_rush_rounds (user_id, daily_day) where kind = 'daily';
create unique index if not exists uq_rate_rush_rounds_challenge on public.rate_rush_rounds (user_id, challenge_id) where kind = 'challenge';
create index if not exists idx_rate_rush_rounds_challenge on public.rate_rush_rounds (challenge_id) where challenge_id is not null;

alter table public.rate_rush_round_items drop constraint if exists rate_rush_round_items_outcome_check;
alter table public.rate_rush_round_items add constraint rate_rush_round_items_outcome_check
  check (outcome in ('rated', 'kept', 'skipped', 'backlog'));
alter table public.rate_rush_round_items drop constraint if exists rate_rush_items_rated_has_rating;
alter table public.rate_rush_round_items add constraint rate_rush_items_rated_has_rating
  check ((outcome in ('rated', 'kept')) = (rating is not null));

-- Server-owned fields. A Daily Round deals today's set; a challenge deals the
-- challenge's games in the sender's game.
create or replace function public.rate_rush_rounds_stamp()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_ids bigint[];
  v_game text;
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.finished_at := null;
    if new.kind = 'daily' then
      if new.daily_day is distinct from public.rate_rush_today() then
        raise exception 'That Daily Round has ended.' using errcode = 'RR005';
      end if;
      select d.game_ids into v_ids from public.rate_rush_daily d where d.day = new.daily_day;
      if v_ids is null then
        raise exception 'Today''s Daily Round isn''t ready yet.' using errcode = 'RR005';
      end if;
      new.game_ids := v_ids;
    elsif new.kind = 'challenge' then
      select c.game, c.game_ids into v_game, v_ids from public.rate_rush_challenges c
       where c.id = new.challenge_id and c.to_user = new.user_id;
      if v_ids is null then
        raise exception 'This challenge has gone.' using errcode = 'RR004';
      end if;
      new.game := v_game;
      new.game_ids := v_ids;
    end if;
  else
    new.user_id := old.user_id;
    new.game := old.game;
    new.game_ids := old.game_ids;
    new.kind := old.kind;
    new.theme := old.theme;
    new.daily_day := old.daily_day;
    new.challenge_id := old.challenge_id;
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

-- A finished challenge round marks the challenge played (Undo unmarks it).
create or replace function private.rate_rush_challenge_played()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.rate_rush_challenges
     set played_at = new.finished_at
   where id = new.challenge_id and to_user = new.user_id;
  return null;
end;
$$;

revoke all on function private.rate_rush_challenge_played() from public, anon, authenticated;

drop trigger if exists rate_rush_rounds_challenge_played on public.rate_rush_rounds;
create trigger rate_rush_rounds_challenge_played
  after update of finished_at on public.rate_rush_rounds
  for each row
  when (new.kind = 'challenge' and new.finished_at is distinct from old.finished_at)
  execute function private.rate_rush_challenge_played();

-- ---- merged game ids: themed pools too -------------------------------------------------------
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
  delete from public.rate_rush_theme_pool where game_id = new.from_id;
  return null;
end;
$$;

-- ---- 3. today's Daily set (made by the first player of the day) --------------------------------
-- Ten of the 400 most played games that have a crowd number, none from the
-- last two weeks' sets. Each one's crowd (everyone's ratings: GamerCred's
-- average from 5 ratings, else IGDB's score) is frozen for Guess the Crowd.
-- Null while the pool is empty.
create or replace function public.rate_rush_daily_today()
returns public.rate_rush_daily
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_day date := public.rate_rush_today();
  v_row public.rate_rush_daily;
  v_ids bigint[];
  v_crowd smallint[];
  v_counts integer[];
  v_sources text[];
begin
  if auth.uid() is null then
    raise exception 'Sign in to play.' using errcode = '28000';
  end if;
  select * into v_row from public.rate_rush_daily d where d.day = v_day;
  if found then
    return v_row;
  end if;

  select array_agg(c.game_id order by c.k desc), array_agg(c.crowd order by c.k desc),
         array_agg(c.crowd_count order by c.k desc), array_agg(c.source order by c.k desc)
    into v_ids, v_crowd, v_counts, v_sources
    from (
      select x.game_id, x.crowd, x.crowd_count, x.source, ln(1 - random()) * (x.rank + 50) as k
        from (
          select p.game_id, p.rank,
                 case when o.n >= 5 then round(o.avg_rating)::smallint else greatest(p.igdb_rating, 1)::smallint end as crowd,
                 case when o.n >= 5 then o.n else p.igdb_rating_count end as crowd_count,
                 case when o.n >= 5 then 'gamercred' else 'igdb' end as source
            from public.rate_rush_pool p
            left join lateral (
              select avg(q.rating) as avg_rating, count(*)::integer as n
                from public.game_ratings q where q.game_id = p.game_id
            ) o on true
           where p.rank <= 400
             and (p.igdb_rating is not null or o.n >= 5)
             and not exists (select 1 from public.rate_rush_daily d
                              where d.day > v_day - 14 and p.game_id = any (d.game_ids))
        ) x
       order by k desc
       limit 10
    ) c;

  if v_ids is null then
    return null;
  end if;

  insert into public.rate_rush_daily (day, game_ids) values (v_day, v_ids)
  on conflict (day) do nothing;
  if not found then
    -- Someone else made it a moment ago.
    select * into v_row from public.rate_rush_daily d where d.day = v_day;
    return v_row;
  end if;
  insert into public.rate_rush_daily_targets (day, game_id, crowd, crowd_count, source)
  select v_day, u.id, u.crowd, u.n, u.src from unnest(v_ids, v_crowd, v_counts, v_sources) as u(id, crowd, n, src);

  select * into v_row from public.rate_rush_daily d where d.day = v_day;
  return v_row;
end;
$$;

-- ---- 4. round starts ---------------------------------------------------------------------------
-- Quick round: as 000055, now only quick rounds count as "the open round", and
-- only quick / themed open rounds hold games back.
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
   where r.user_id = v_me and r.game = p_game and r.kind = 'quick' and r.finished_at is null;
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
                          where o.user_id = v_me and o.finished_at is null and o.kind in ('quick', 'theme')
                            and p.game_id = any (o.game_ids))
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

-- Themed round: the open one for this game and generation, or 10 new cards
-- from that generation's list (games really of that generation only).
create or replace function public.rate_rush_start_theme(p_game text, p_theme text)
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
  if p_theme is null or p_theme not in ('3', '4', '5', '6', '7', '8', '9', 'pc') then
    raise exception 'Unknown generation.' using errcode = '22023';
  end if;

  select * into v_round from public.rate_rush_rounds r
   where r.user_id = v_me and r.game = p_game and r.kind = 'theme' and r.theme = p_theme and r.finished_at is null;
  if found then
    return v_round;
  end if;

  select array_agg(c.game_id order by c.k desc) into v_ids
    from (
      select p.game_id, ln(1 - random()) * (p.rank + 50) as k
        from public.rate_rush_theme_pool p
        join public.games g on g.igdb_id = p.game_id
       where p.theme = p_theme
         and public.platform_group_of(g.launch_platform_ids, g.release_platform_ids) = p_theme
         and not exists (select 1 from public.game_ratings q where q.user_id = v_me and q.game_id = p.game_id)
         and not exists (select 1 from public.reviews v where v.user_id = v_me and v.game_id = p.game_id)
         and not exists (select 1 from public.game_backlog b where b.user_id = v_me and b.game_id = p.game_id)
         and not exists (select 1 from public.rate_rush_skips s
                          where s.user_id = v_me and s.game_id = p.game_id and s.skipped_at > now() - interval '6 months')
         and not exists (select 1 from public.rate_rush_rounds o
                          where o.user_id = v_me and o.finished_at is null and o.kind in ('quick', 'theme')
                            and p.game_id = any (o.game_ids))
       order by k desc
       limit 10
    ) c;

  if v_ids is null then
    return null;
  end if;

  insert into public.rate_rush_rounds (user_id, game, game_ids, kind, theme) values (v_me, p_game, v_ids, 'theme', p_theme)
  returning * into v_round;
  return v_round;
end;
$$;

-- Daily Round: yours for today (in whichever game you started it), or a new
-- one in p_game. Null while there's no Daily (empty pool).
create or replace function public.rate_rush_start_daily(p_game text)
returns public.rate_rush_rounds
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_daily public.rate_rush_daily;
  v_round public.rate_rush_rounds;
begin
  if v_me is null then
    raise exception 'Sign in to play.' using errcode = '28000';
  end if;
  if p_game is null or p_game not in ('stars', 'tier', 'numeric') then
    raise exception 'Unknown game.' using errcode = '22023';
  end if;
  select * into v_daily from public.rate_rush_daily_today();
  if v_daily.day is null then
    return null;
  end if;

  select * into v_round from public.rate_rush_rounds r
   where r.user_id = v_me and r.kind = 'daily' and r.daily_day = v_daily.day;
  if found then
    return v_round;
  end if;

  insert into public.rate_rush_rounds (user_id, game, game_ids, kind, daily_day)
  values (v_me, p_game, v_daily.game_ids, 'daily', v_daily.day)
  returning * into v_round;
  return v_round;
end;
$$;

-- A challenge sent to you: your round for it, or a new one (its games, its game).
create or replace function public.rate_rush_start_challenge(p_challenge_id uuid)
returns public.rate_rush_rounds
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_challenge public.rate_rush_challenges;
  v_round public.rate_rush_rounds;
begin
  select * into v_challenge from public.rate_rush_challenges c where c.id = p_challenge_id and c.to_user = v_me;
  if not found then
    raise exception 'This challenge has gone.' using errcode = 'RR004';
  end if;

  select * into v_round from public.rate_rush_rounds r
   where r.user_id = v_me and r.kind = 'challenge' and r.challenge_id = p_challenge_id;
  if found then
    return v_round;
  end if;

  insert into public.rate_rush_rounds (user_id, game, game_ids, kind, challenge_id)
  values (v_me, v_challenge.game, v_challenge.game_ids, 'challenge', p_challenge_id)
  returning * into v_round;
  return v_round;
end;
$$;

-- ---- answers: 'kept' -----------------------------------------------------------------------------
-- As 000055, plus 'kept': confirm the rating you already had (first answer
-- only; you can still change it to a new score after).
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
  if p_outcome is null or p_outcome not in ('rated', 'kept', 'skipped', 'backlog') then
    raise exception 'Unknown answer.' using errcode = '22023';
  end if;

  select * into v_item from public.rate_rush_round_items i where i.round_id = p_round_id and i.game_id = p_game_id;
  if found and not (v_item.outcome in ('rated', 'kept') and p_outcome = 'rated') then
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
  elsif p_outcome = 'kept' then
    select * into v_prev from public.game_ratings q where q.user_id = v_me and q.game_id = p_game_id;
    if not found then
      raise exception 'There''s no rating to keep.' using errcode = '22023';
    end if;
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
      case p_outcome when 'rated' then p_rating when 'kept' then v_prev.rating end,
      case p_outcome when 'rated' then p_rating_input_scale when 'kept' then v_prev.rating_input_scale end,
      case p_outcome when 'rated' then p_rating_input when 'kept' then v_prev.rating_input end,
      v_prev.rating, v_prev.rating_input_scale, v_prev.rating_input, v_prev.platform_id);
  else
    update public.rate_rush_round_items
       set outcome = 'rated', rating = p_rating, rating_input_scale = p_rating_input_scale, rating_input = p_rating_input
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

-- As 000055; a 'kept' answer has nothing to put back.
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
  elsif v_item.outcome = 'backlog' then
    delete from public.game_backlog where user_id = v_me and game_id = v_item.game_id;
  end if;

  delete from public.rate_rush_round_items where round_id = p_round_id and game_id = v_item.game_id;
  update public.rate_rush_rounds set finished_at = null where id = p_round_id;
  return v_item.game_id;
end;
$$;

-- ---- 5. guessing + the board -----------------------------------------------------------------------
-- Guess one of today's games (final). Returns your points and the target.
create or replace function public.rate_rush_guess(p_game_id bigint, p_guess smallint)
returns table (game_id bigint, guess smallint, points smallint, crowd smallint, crowd_count integer, source text)
language plpgsql
volatile
security invoker
set search_path = ''
as $$
#variable_conflict use_column
begin
  begin
    insert into public.rate_rush_guesses (user_id, day, game_id, guess)
    values (auth.uid(), public.rate_rush_today(), p_game_id, p_guess);
  exception when unique_violation then
    raise exception 'You''ve already guessed this one.' using errcode = 'RR006';
  end;
  return query
    select g.game_id, g.guess, g.points, t.crowd, t.crowd_count, t.source
      from public.rate_rush_guesses g
      join public.rate_rush_daily_targets t on t.day = g.day and t.game_id = g.game_id
     where g.user_id = auth.uid() and g.day = public.rate_rush_today() and g.game_id = p_game_id;
end;
$$;

-- You and your friends' Guess the Crowd totals for a day; empty until you've
-- guessed every game (a past day is open). Totals only: never anyone's guesses.
create or replace function public.rate_rush_daily_board(p_day date default null)
returns table (user_id uuid, username text, avatar_url text, points integer, guessed integer, is_me boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_me uuid := auth.uid();
  v_day date := coalesce(p_day, public.rate_rush_today());
  v_size integer;
begin
  if v_me is null then
    return;
  end if;
  select cardinality(d.game_ids) into v_size from public.rate_rush_daily d where d.day = v_day;
  if v_size is null then
    return;
  end if;
  if v_day >= public.rate_rush_today()
     and (select count(*) from public.rate_rush_guesses g where g.user_id = v_me and g.day = v_day) < v_size then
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
    select p.id, p.username, p.avatar_url, sum(g.points)::integer, count(*)::integer, p.id = v_me
      from people x
      join public.rate_rush_guesses g on g.user_id = x.id and g.day = v_day
      join public.profiles p on p.id = x.id
     where not (x.id = any (private.hidden_user_ids()))
     group by p.id, p.username, p.avatar_url
     order by 4 desc, 5 desc, 2
     limit 100;
end;
$$;

-- ---- the Play menu and Home card in one call ------------------------------------------------------
create or replace function public.rate_rush_status()
returns table (
  day                date,
  daily_size         integer,
  daily_round_id     uuid,
  daily_game         text,
  daily_answered     integer,
  daily_finished     boolean,
  guessed            integer,
  guess_points       integer,
  challenges_waiting integer
)
language plpgsql
volatile
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_me uuid := auth.uid();
  v_today date := public.rate_rush_today();
  v_daily public.rate_rush_daily;
begin
  if v_me is null then
    raise exception 'Sign in to play.' using errcode = '28000';
  end if;
  select * into v_daily from public.rate_rush_daily_today();
  return query
    select v_today,
           coalesce(cardinality(v_daily.game_ids), 0),
           r.id,
           r.game,
           coalesce((select count(*)::integer from public.rate_rush_round_items i where i.round_id = r.id), 0),
           coalesce(r.finished_at is not null, false),
           (select count(*)::integer from public.rate_rush_guesses g where g.user_id = v_me and g.day = v_today),
           (select coalesce(sum(g.points), 0)::integer from public.rate_rush_guesses g where g.user_id = v_me and g.day = v_today),
           (select count(*)::integer from public.rate_rush_challenges c where c.to_user = v_me and c.played_at is null)
      from (select 1) one
      left join public.rate_rush_rounds r on r.user_id = v_me and r.kind = 'daily' and r.daily_day = v_today;
end;
$$;

-- ---- 6. challenge moves ------------------------------------------------------------------------
-- Send a finished round to friends (accepted friends only; others are
-- skipped). Returns how many were sent (a friend already sent this round is skipped).
create or replace function public.rate_rush_send_challenge(p_round_id uuid, p_friend_ids uuid[])
returns integer
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_round public.rate_rush_rounds;
  v_count integer;
begin
  if coalesce(cardinality(p_friend_ids), 0) = 0 then
    return 0;
  end if;
  if cardinality(p_friend_ids) > 20 then
    raise exception 'Pick up to 20 friends at a time.' using errcode = '22023';
  end if;
  select * into v_round from public.rate_rush_rounds r where r.id = p_round_id and r.user_id = v_me and r.finished_at is not null;
  if not found then
    raise exception 'Finish the round before you send it.' using errcode = 'RR007';
  end if;

  insert into public.rate_rush_challenges (from_user, to_user, from_round, game, game_ids)
  select v_me, f.id, p_round_id, v_round.game, v_round.game_ids
    from (select distinct unnest(p_friend_ids) as id) f
   where f.id <> v_me
     and exists (
       select 1 from public.friendships x
        where x.status = 'accepted'
          and ((x.user_id = v_me and x.friend_id = f.id) or (x.user_id = f.id and x.friend_id = v_me))
     )
  on conflict (from_round, to_user) do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Your challenges both ways, with the other player.
create or replace function public.rate_rush_my_challenges()
returns table (
  id               uuid,
  direction        text,
  other_id         uuid,
  other_username   text,
  other_avatar_url text,
  game             text,
  game_ids         bigint[],
  created_at       timestamptz,
  played_at        timestamptz
)
language sql
stable
security invoker
set search_path = ''
as $$
  select c.id,
         case when c.to_user = (select auth.uid()) then 'received' else 'sent' end,
         p.id, p.username, p.avatar_url, c.game, c.game_ids, c.created_at, c.played_at
    from public.rate_rush_challenges c
    join public.profiles p on p.id = case when c.to_user = (select auth.uid()) then c.from_user else c.to_user end
   where (select auth.uid()) in (c.from_user, c.to_user)
   order by c.created_at desc
   limit 100;
$$;

-- Side by side: both players' current scores for the challenge's games.
create or replace function public.rate_rush_challenge_scores(p_challenge_id uuid)
returns table (game_id bigint, game_order integer, from_rating smallint, to_rating smallint)
language sql
stable
security invoker
set search_path = ''
as $$
  select g.id, g.n::integer, fr.rating, tr.rating
    from public.rate_rush_challenges c
    cross join lateral unnest(c.game_ids) with ordinality as g(id, n)
    left join public.game_ratings fr on fr.user_id = c.from_user and fr.game_id = g.id
    left join public.game_ratings tr on tr.user_id = c.to_user and tr.game_id = g.id
   where c.id = p_challenge_id
   order by g.n;
$$;

-- ---- 7. taste twins --------------------------------------------------------------------------------
alter table public.profiles
  add column if not exists taste_twins_visible boolean not null default true;

-- Players whose ratings are closest to yours, over at least 5 games you've
-- both rated (your latest 500). Ranked by match, weighted by games in common.
-- Players who turned taste twins off never show; RLS hides blocked players.
create or replace function public.rate_rush_taste_twins(p_limit integer default 10)
returns table (user_id uuid, username text, avatar_url text, shared integer, match integer)
language sql
stable
security invoker
set search_path = ''
as $$
  with mine as (
    select q.game_id, q.rating
      from public.game_ratings q
     where q.user_id = (select auth.uid())
     order by q.updated_at desc
     limit 500
  ),
  pairs as (
    select q.user_id, count(*)::integer as shared, avg(abs(q.rating - m.rating)) as gap
      from mine m
      join public.game_ratings q on q.game_id = m.game_id
     where q.user_id <> (select auth.uid())
     group by q.user_id
    having count(*) >= 5
  )
  select p.id, p.username, p.avatar_url, x.shared, greatest(0, round(100 - x.gap))::integer
    from pairs x
    join public.profiles p on p.id = x.user_id
   where p.taste_twins_visible
   order by (100 - x.gap) * x.shared / (x.shared + 5.0) desc, x.shared desc, p.username
   limit least(greatest(coalesce(p_limit, 10), 1), 25);
$$;

-- ---- 8. Share to Friends ---------------------------------------------------------------------------
create table if not exists public.rate_rush_shares (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  round_id   uuid not null unique references public.rate_rush_rounds (id) on delete cascade,
  game       text not null check (game in ('stars', 'tier', 'numeric')),
  kind       text not null check (kind in ('quick', 'daily', 'theme', 'challenge')),
  theme      text,
  rated      integer not null default 0 check (rated >= 0),
  skipped    integer not null default 0 check (skipped >= 0),
  wanted     integer not null default 0 check (wanted >= 0),
  hot_takes  integer not null default 0 check (hot_takes >= 0),
  -- The games rated (covers in the feed; never the scores).
  game_ids   bigint[] not null default '{}',
  created_at timestamptz not null default now()
);

comment on table public.rate_rush_shares is
  'Rate Rush Share to Friends (000056): a round summary in friends'' feeds. Counts only, no text, no single scores.';

create index if not exists idx_rate_rush_shares_user_created on public.rate_rush_shares (user_id, created_at desc);

alter table public.rate_rush_shares enable row level security;

drop policy if exists "rate_rush_shares: owner and friends read" on public.rate_rush_shares;
create policy "rate_rush_shares: owner and friends read" on public.rate_rush_shares
  for select to authenticated using (
    (select auth.uid()) = user_id
    or exists (
      select 1 from public.friendships f
       where f.status = 'accepted'
         and ((f.user_id = (select auth.uid()) and f.friend_id = rate_rush_shares.user_id)
              or (f.friend_id = (select auth.uid()) and f.user_id = rate_rush_shares.user_id))
    )
  );
drop policy if exists "rate_rush_shares: hide blocked" on public.rate_rush_shares;
create policy "rate_rush_shares: hide blocked" on public.rate_rush_shares as restrictive
  for select to authenticated using (not (user_id = any ((select private.hidden_user_ids())::uuid[])));
drop policy if exists "rate_rush_shares: owner insert" on public.rate_rush_shares;
create policy "rate_rush_shares: owner insert" on public.rate_rush_shares
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "rate_rush_shares: owner delete" on public.rate_rush_shares;
create policy "rate_rush_shares: owner delete" on public.rate_rush_shares
  for delete to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "rate_rush_shares: members insert" on public.rate_rush_shares;
create policy "rate_rush_shares: members insert" on public.rate_rush_shares as restrictive
  for insert to authenticated with check (not (select public.is_guest()));
drop policy if exists "rate_rush_shares: members delete" on public.rate_rush_shares;
create policy "rate_rush_shares: members delete" on public.rate_rush_shares as restrictive
  for delete to authenticated using (not (select public.is_guest()));

-- Everything in a share comes from the finished round itself.
create or replace function public.rate_rush_shares_stamp()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_round public.rate_rush_rounds;
begin
  select * into v_round from public.rate_rush_rounds r
   where r.id = new.round_id and r.user_id = new.user_id and r.finished_at is not null;
  if not found then
    raise exception 'Finish the round before you share it.' using errcode = 'RR007';
  end if;
  new.game := v_round.game;
  new.kind := v_round.kind;
  new.theme := v_round.theme;
  select count(*) filter (where i.outcome in ('rated', 'kept'))::integer,
         count(*) filter (where i.outcome = 'skipped')::integer,
         count(*) filter (where i.outcome = 'backlog')::integer,
         coalesce(array_agg(i.game_id order by i.answered_at, i.game_id) filter (where i.outcome in ('rated', 'kept')), '{}')
    into new.rated, new.skipped, new.wanted, new.game_ids
    from public.rate_rush_round_items i
   where i.round_id = new.round_id;
  if new.rated = 0 then
    raise exception 'Rate a game before you share the round.' using errcode = 'RR007';
  end if;
  select count(*)::integer into new.hot_takes
    from public.rate_rush_round_items i
    join public.rate_rush_crowd(v_round.game_ids) c on c.game_id = i.game_id
   where i.round_id = new.round_id
     and i.outcome in ('rated', 'kept')
     and c.crowd is not null
     and abs(i.rating - c.crowd) >= 30;
  new.created_at := now();
  return new;
end;
$$;

drop trigger if exists rate_rush_shares_stamp on public.rate_rush_shares;
create trigger rate_rush_shares_stamp before insert on public.rate_rush_shares
  for each row execute function public.rate_rush_shares_stamp();

drop trigger if exists rate_rush_shares_hourly_limit on public.rate_rush_shares;
create trigger rate_rush_shares_hourly_limit before insert on public.rate_rush_shares
  for each row execute function private.hourly_insert_limit(
    'user_id', 'rate_rush_share', '30', 'You''ve shared a lot of rounds this hour. Try again in a bit.');

-- The feed line for a share, e.g. "Star Rush · Daily Round: rated 8 of 10 · 2 hot takes".
create or replace function public.rate_rush_share_summary(s public.rate_rush_shares)
returns text
language sql
immutable
set search_path = ''
as $$
  select (case s.game when 'stars' then 'Star Rush' when 'tier' then 'Tier Rush' else 'Score Rush' end)
      || case s.kind
           when 'daily' then ' · Daily Round'
           when 'theme' then ' · ' || case when s.theme = 'pc' then 'PC' else 'Gen ' || s.theme end || ' round'
           when 'challenge' then ' · Challenge'
           else ''
         end
      || ': rated ' || s.rated || ' of ' || (s.rated + s.skipped + s.wanted)
      || case when s.hot_takes > 0 then ' · ' || s.hot_takes || ' hot take' || case when s.hot_takes = 1 then '' else 's' end else '' end;
$$;

revoke execute on function public.rate_rush_share_summary(public.rate_rush_shares) from public, anon;
grant execute on function public.rate_rush_share_summary(public.rate_rush_shares) to authenticated;

-- ---- the feed: 000049 + 'rate_rush' items and game_ids ---------------------------------------------
drop function if exists public.activity_feed(text, timestamptz, text, integer);
create function public.activity_feed(
  p_scope text default 'friends',
  p_before timestamptz default null,
  p_before_key text default null,
  p_limit integer default 20
)
returns table (
  item_key text,
  kind text,
  occurred_at timestamptz,
  actor_id uuid,
  actor_username text,
  actor_avatar_url text,
  game_id bigint,
  review_id uuid,
  rating smallint,
  rating_input_scale public.rating_scale,
  rating_input text,
  excerpt text,
  slot_index smallint,
  preliminary_score smallint,
  preliminary_input_scale public.rating_scale,
  preliminary_input text,
  is_replay boolean,
  has_spoilers boolean,
  game_ids bigint[]
)
language sql
stable
security invoker
set search_path = ''
as $$
  with params as (
    select least(greatest(coalesce(p_limit, 20), 1), 50) as lim,
           coalesce(p_before_key, '') as before_key
  ),
  friends as (
    select case when f.user_id = auth.uid() then f.friend_id else f.user_id end as id
    from public.friendships f
    where f.status = 'accepted' and auth.uid() in (f.user_id, f.friend_id)
  ),
  review_items as (
    (
      select 'review:' || r.id::text as item_key,
             'review'::text as kind,
             r.published_at as occurred_at,
             r.user_id as actor_id,
             r.game_id,
             r.id as review_id,
             r.rating,
             r.rating_input_scale,
             r.rating_input,
             left(r.content, 280) as excerpt,
             null::smallint as slot_index,
             null::smallint as preliminary_score,
             null::public.rating_scale as preliminary_input_scale,
             null::text as preliminary_input,
             r.is_replay,
             r.has_spoilers,
             null::bigint[] as game_ids
      from public.reviews r, params
      where p_scope = 'community'
        and r.status = 'published'
        and r.published_at <= coalesce(p_before, 'infinity'::timestamptz)
        and (p_before is null
             or (r.published_at, 'review:' || r.id::text) < (p_before, params.before_key))
      order by r.published_at desc, 1 desc
      limit (select lim from params)
    )
    union all
    (
      select 'review:' || r.id::text,
             'review'::text,
             r.published_at,
             r.user_id,
             r.game_id,
             r.id,
             r.rating,
             r.rating_input_scale,
             r.rating_input,
             left(r.content, 280),
             null::smallint,
             null::smallint,
             null::public.rating_scale,
             null::text,
             r.is_replay,
             r.has_spoilers,
             null::bigint[]
      from public.reviews r, params
      where p_scope = 'friends'
        and r.status = 'published'
        and r.user_id in (select id from friends)
        and r.published_at <= coalesce(p_before, 'infinity'::timestamptz)
        and (p_before is null
             or (r.published_at, 'review:' || r.id::text) < (p_before, params.before_key))
      order by r.published_at desc, 1 desc
      limit (select lim from params)
    )
  ),
  now_playing_items as (
    select 'now_playing:' || n.user_id::text || ':' || n.slot_index as item_key,
           'now_playing'::text as kind,
           n.updated_at as occurred_at,
           n.user_id as actor_id,
           n.game_id,
           null::uuid as review_id,
           null::smallint as rating,
           null::public.rating_scale as rating_input_scale,
           null::text as rating_input,
           left(n.notes, 280) as excerpt,
           n.slot_index,
           n.preliminary_score,
           n.preliminary_input_scale,
           n.preliminary_input,
           false as is_replay,
           false as has_spoilers,
           null::bigint[] as game_ids
    from public.now_playing n, params
    where p_scope = 'friends'
      and n.user_id in (select id from friends)
      and (p_before is null
           or (n.updated_at, 'now_playing:' || n.user_id::text || ':' || n.slot_index) < (p_before, params.before_key))
    order by 3 desc, 1 desc
    limit (select lim from params)
  ),
  like_items as (
    select 'like:' || l.user_id::text || ':' || l.game_id as item_key,
           'like'::text as kind,
           l.created_at as occurred_at,
           l.user_id as actor_id,
           l.game_id,
           null::uuid as review_id,
           null::smallint as rating,
           null::public.rating_scale as rating_input_scale,
           null::text as rating_input,
           null::text as excerpt,
           null::smallint as slot_index,
           null::smallint as preliminary_score,
           null::public.rating_scale as preliminary_input_scale,
           null::text as preliminary_input,
           false as is_replay,
           false as has_spoilers,
           null::bigint[] as game_ids
    from public.game_likes l, params
    where p_scope = 'friends'
      and l.user_id in (select id from friends)
      and (p_before is null
           or (l.created_at, 'like:' || l.user_id::text || ':' || l.game_id) < (p_before, params.before_key))
    order by 3 desc, 1 desc
    limit (select lim from params)
  ),
  replay_items as (
    select 'replay:' || x.id::text as item_key,
           'replay'::text as kind,
           x.created_at as occurred_at,
           x.user_id as actor_id,
           x.game_id,
           null::uuid as review_id,
           null::smallint as rating,
           null::public.rating_scale as rating_input_scale,
           null::text as rating_input,
           null::text as excerpt,
           null::smallint as slot_index,
           null::smallint as preliminary_score,
           null::public.rating_scale as preliminary_input_scale,
           null::text as preliminary_input,
           true as is_replay,
           false as has_spoilers,
           null::bigint[] as game_ids
    from public.game_replays x, params
    where p_scope = 'friends'
      and x.user_id in (select id from friends)
      and (p_before is null
           or (x.created_at, 'replay:' || x.id::text) < (p_before, params.before_key))
    order by 3 desc, 1 desc
    limit (select lim from params)
  ),
  rate_rush_items as (
    select 'rate_rush:' || s.id::text as item_key,
           'rate_rush'::text as kind,
           s.created_at as occurred_at,
           s.user_id as actor_id,
           s.game_ids[1] as game_id,
           null::uuid as review_id,
           null::smallint as rating,
           null::public.rating_scale as rating_input_scale,
           null::text as rating_input,
           public.rate_rush_share_summary(s) as excerpt,
           null::smallint as slot_index,
           null::smallint as preliminary_score,
           null::public.rating_scale as preliminary_input_scale,
           null::text as preliminary_input,
           false as is_replay,
           false as has_spoilers,
           s.game_ids
    from public.rate_rush_shares s, params
    where p_scope = 'friends'
      and s.user_id in (select id from friends)
      and cardinality(s.game_ids) > 0
      and (p_before is null
           or (s.created_at, 'rate_rush:' || s.id::text) < (p_before, params.before_key))
    order by 3 desc, 1 desc
    limit (select lim from params)
  ),
  merged as (
    select * from review_items
    union all
    select * from now_playing_items
    union all
    select * from like_items
    union all
    select * from replay_items
    union all
    select * from rate_rush_items
  )
  select m.item_key, m.kind, m.occurred_at, m.actor_id,
         p.username, p.avatar_url,
         m.game_id, m.review_id, m.rating, m.rating_input_scale, m.rating_input,
         m.excerpt, m.slot_index, m.preliminary_score, m.preliminary_input_scale, m.preliminary_input,
         m.is_replay, m.has_spoilers, m.game_ids
  from merged m
  join public.profiles p on p.id = m.actor_id
  order by m.occurred_at desc, m.item_key desc
  limit (select lim from params);
$$;

grant execute on function public.activity_feed(text, timestamptz, text, integer) to authenticated;
revoke execute on function public.activity_feed(text, timestamptz, text, integer) from public, anon;

-- ---- grants --------------------------------------------------------------------------------------
revoke execute on function public.rate_rush_daily_today() from public, anon;
grant execute on function public.rate_rush_daily_today() to authenticated;
revoke execute on function public.rate_rush_start_theme(text, text) from public, anon;
grant execute on function public.rate_rush_start_theme(text, text) to authenticated;
revoke execute on function public.rate_rush_start_daily(text) from public, anon;
grant execute on function public.rate_rush_start_daily(text) to authenticated;
revoke execute on function public.rate_rush_start_challenge(uuid) from public, anon;
grant execute on function public.rate_rush_start_challenge(uuid) to authenticated;
revoke execute on function public.rate_rush_guess(bigint, smallint) from public, anon;
grant execute on function public.rate_rush_guess(bigint, smallint) to authenticated;
revoke execute on function public.rate_rush_daily_board(date) from public, anon;
grant execute on function public.rate_rush_daily_board(date) to authenticated;
revoke execute on function public.rate_rush_status() from public, anon;
grant execute on function public.rate_rush_status() to authenticated;
revoke execute on function public.rate_rush_send_challenge(uuid, uuid[]) from public, anon;
grant execute on function public.rate_rush_send_challenge(uuid, uuid[]) to authenticated;
revoke execute on function public.rate_rush_my_challenges() from public, anon;
grant execute on function public.rate_rush_my_challenges() to authenticated;
revoke execute on function public.rate_rush_challenge_scores(uuid) from public, anon;
grant execute on function public.rate_rush_challenge_scores(uuid) to authenticated;
revoke execute on function public.rate_rush_taste_twins(integer) from public, anon;
grant execute on function public.rate_rush_taste_twins(integer) to authenticated;
