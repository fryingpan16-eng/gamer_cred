-- =============================================================================
-- gamer_cred — 000061 Play: Re-rate, Higher or Lower, Guess the Friend,
-- Year Guess (2026-12-07)
--
--   Re-rate          A Rate Rush round (kind 're_rate') of games you rated 30+
--                    days ago, your old score hidden until you answer. The new
--                    score becomes your rating (practice mode respected), or
--                    Keep the old one. Results show how consistent you were.
--   Higher or Lower  Is the next game's crowd score higher or lower? One run
--                    until you're wrong; friends' best today and ever.
--   Guess the Friend Guess a friend's current ratings (½–5 stars). Only their
--                    saved ratings: never practice scores or history.
--   Year Guess       Guess the release year (or console generation) of 10
--                    popular games.
--
-- The crowd number is rate_rush_crowd(): IGDB's score until 5 other GamerCred
-- players rated a game, then GamerCred's average (as Rate Rush).
-- Guessing games are written only through their security-definer functions
-- (points are the server's); each player reads only their own rows.
-- =============================================================================

-- ---- 1. Re-rate: a Rate Rush round kind ----------------------------------------------------------
alter table public.rate_rush_rounds drop constraint if exists rate_rush_rounds_kind_check;
alter table public.rate_rush_rounds add constraint rate_rush_rounds_kind_check
  check (kind in ('quick', 'daily', 'theme', 'challenge', 'list', 're_rate'));

create unique index if not exists uq_rate_rush_rounds_open_rerate on public.rate_rush_rounds (user_id, game)
  where finished_at is null and kind = 're_rate';

-- Your open Re-rate round in this game, or up to 10 games whose rating is 30+
-- days old and that you haven't re-rated in the last 30 days. Null when none.
create or replace function public.rate_rush_start_rerate(p_game text)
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
   where r.user_id = v_me and r.game = p_game and r.kind = 're_rate' and r.finished_at is null;
  if found then
    return v_round;
  end if;

  select array_agg(c.game_id) into v_ids
    from (
      select q.game_id
        from public.game_ratings q
       where q.user_id = v_me
         and q.updated_at < now() - interval '30 days'
         and not exists (
           select 1
             from public.rate_rush_round_items i
             join public.rate_rush_rounds r on r.id = i.round_id
            where r.user_id = v_me and r.kind = 're_rate' and i.game_id = q.game_id
              and i.answered_at > now() - interval '30 days')
         and not exists (
           select 1 from public.rate_rush_rounds o
            where o.user_id = v_me and o.kind = 're_rate' and o.finished_at is null and q.game_id = any (o.game_ids))
       order by random()
       limit 10
    ) c;

  if v_ids is null then
    return null;
  end if;

  insert into public.rate_rush_rounds (user_id, game, game_ids, kind) values (v_me, p_game, v_ids, 're_rate')
  returning * into v_round;
  return v_round;
end;
$$;

-- As 000059; every new answer now keeps the score from before it (prev_*),
-- in practice mode too, for Re-rate's reveal.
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
  v_practice boolean;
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
  -- Practice mode (000059): a changed score keeps its answer's mode; a new
  -- answer takes the player's setting.
  if v_item.round_id is not null then
    v_practice := v_item.practice;
  else
    select coalesce(p.rate_rush_practice, false) into v_practice from public.profiles p where p.id = v_me;
    -- The score before this answer, kept on every new answer (Re-rate shows it; Undo puts it back).
    select * into v_prev from public.game_ratings q where q.user_id = v_me and q.game_id = p_game_id;
  end if;

  if p_outcome = 'rated' then
    if p_rating is null or p_rating_input is null or p_rating_input_scale::text is distinct from v_round.game then
      raise exception 'A rating in this game''s scale is needed.' using errcode = '22023';
    end if;
    if v_practice then
      null; -- practice: the score stays in the round, never in game_ratings
    else
    insert into public.game_ratings (user_id, game_id, rating, rating_input_scale, rating_input, platform_id)
    values (v_me, p_game_id, p_rating, p_rating_input_scale, p_rating_input, p_platform_id)
    on conflict (user_id, game_id) do update
      set rating = excluded.rating,
          rating_input_scale = excluded.rating_input_scale,
          rating_input = excluded.rating_input,
          platform_id = coalesce(excluded.platform_id, public.game_ratings.platform_id);
    end if;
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
      prev_rating, prev_rating_input_scale, prev_rating_input, prev_platform_id, practice)
    values (
      p_round_id, v_me, p_game_id, p_outcome,
      case p_outcome when 'rated' then p_rating when 'kept' then v_prev.rating end,
      case p_outcome when 'rated' then p_rating_input_scale when 'kept' then v_prev.rating_input_scale end,
      case p_outcome when 'rated' then p_rating_input when 'kept' then v_prev.rating_input end,
      v_prev.rating, v_prev.rating_input_scale, v_prev.rating_input, v_prev.platform_id, v_practice);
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

-- ---- 2. Higher or Lower --------------------------------------------------------------------------
create table if not exists public.rate_rush_hol_runs (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  current_game  bigint not null,
  current_crowd smallint not null check (current_crowd between 1 and 100),
  next_game     bigint,
  score         integer not null default 0 check (score >= 0),
  seen          bigint[] not null default '{}',
  started_at    timestamptz not null default now(),
  ended_at      timestamptz
);

comment on table public.rate_rush_hol_runs is
  'Higher or Lower runs (000061). Written only by rate_rush_hol_start / _guess; the player reads their own.';

create unique index if not exists uq_rate_rush_hol_open on public.rate_rush_hol_runs (user_id) where ended_at is null;
create index if not exists idx_rate_rush_hol_user_score on public.rate_rush_hol_runs (user_id, started_at desc);

-- ---- 3. Guess the Friend ---------------------------------------------------------------------------
create table if not exists public.rate_rush_friend_rounds (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  friend_id   uuid not null references public.profiles (id) on delete cascade,
  game_ids    bigint[] not null check (cardinality(game_ids) between 1 and 10 and 0 < all (game_ids)),
  created_at  timestamptz not null default now(),
  finished_at timestamptz,
  constraint rate_rush_friend_rounds_not_self check (user_id <> friend_id)
);

create table if not exists public.rate_rush_friend_guesses (
  round_id     uuid not null references public.rate_rush_friend_rounds (id) on delete cascade,
  user_id      uuid not null references public.profiles (id) on delete cascade,
  game_id      bigint not null,
  guess        smallint not null check (guess between 1 and 100),
  actual       smallint check (actual between 1 and 100),
  actual_scale public.rating_scale,
  actual_input text,
  points       smallint not null check (points between 0 and 100),
  guessed_at   timestamptz not null default now(),
  primary key (round_id, game_id)
);

comment on table public.rate_rush_friend_rounds is
  'Guess the Friend (000061): 10 of a friend''s current ratings to guess. Private to the guesser.';

create unique index if not exists uq_rate_rush_friend_open on public.rate_rush_friend_rounds (user_id, friend_id) where finished_at is null;
create index if not exists idx_rate_rush_friend_rounds_user on public.rate_rush_friend_rounds (user_id, created_at desc);
create index if not exists idx_rate_rush_friend_rounds_friend on public.rate_rush_friend_rounds (friend_id);
create index if not exists idx_rate_rush_friend_guesses_user on public.rate_rush_friend_guesses (user_id, guessed_at desc);

-- ---- 4. Year Guess ---------------------------------------------------------------------------------
create table if not exists public.rate_rush_year_rounds (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  mode        text not null check (mode in ('year', 'generation')),
  game_ids    bigint[] not null check (cardinality(game_ids) between 1 and 10 and 0 < all (game_ids)),
  created_at  timestamptz not null default now(),
  finished_at timestamptz
);

-- guess / actual: a year ('1998') or a generation ('3'–'9', 'pc').
create table if not exists public.rate_rush_year_guesses (
  round_id   uuid not null references public.rate_rush_year_rounds (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  game_id    bigint not null,
  guess      text not null check (char_length(guess) between 1 and 4),
  actual     text check (char_length(actual) between 1 and 4),
  points     smallint not null check (points between 0 and 100),
  guessed_at timestamptz not null default now(),
  primary key (round_id, game_id)
);

comment on table public.rate_rush_year_rounds is 'Year Guess (000061): 10 games, guess the release year or generation. Private.';

create unique index if not exists uq_rate_rush_year_open on public.rate_rush_year_rounds (user_id, mode) where finished_at is null;
create index if not exists idx_rate_rush_year_rounds_user on public.rate_rush_year_rounds (user_id, created_at desc);

-- ---- 5. RLS: the player reads their own; only the functions write ----------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['rate_rush_hol_runs', 'rate_rush_friend_rounds', 'rate_rush_friend_guesses',
                           'rate_rush_year_rounds', 'rate_rush_year_guesses'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "%s: owner read" on public.%I', t, t);
    execute format('create policy "%s: owner read" on public.%I for select to authenticated using ((select auth.uid()) = user_id)', t, t);
  end loop;
end;
$$;

drop policy if exists "rate_rush_friend_rounds: hide blocked" on public.rate_rush_friend_rounds;
create policy "rate_rush_friend_rounds: hide blocked" on public.rate_rush_friend_rounds as restrictive
  for select to authenticated using (not (friend_id = any ((select private.hidden_user_ids())::uuid[])));

drop trigger if exists rate_rush_hol_runs_hourly_limit on public.rate_rush_hol_runs;
create trigger rate_rush_hol_runs_hourly_limit before insert on public.rate_rush_hol_runs
  for each row execute function private.hourly_insert_limit(
    'user_id', 'rate_rush_hol', '120', 'That''s a lot of runs this hour. Try again in a bit.');
drop trigger if exists rate_rush_friend_rounds_hourly_limit on public.rate_rush_friend_rounds;
create trigger rate_rush_friend_rounds_hourly_limit before insert on public.rate_rush_friend_rounds
  for each row execute function private.hourly_insert_limit(
    'user_id', 'rate_rush_friend_round', '60', 'That''s a lot of rounds this hour. Try again in a bit.');
drop trigger if exists rate_rush_year_rounds_hourly_limit on public.rate_rush_year_rounds;
create trigger rate_rush_year_rounds_hourly_limit before insert on public.rate_rush_year_rounds
  for each row execute function private.hourly_insert_limit(
    'user_id', 'rate_rush_year_round', '60', 'That''s a lot of rounds this hour. Try again in a bit.');

-- Merges: rounds that hold a merged-away game keep working (guesses keep their id).
create or replace function private.play_games_follow_merge()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.rate_rush_hol_runs set current_game = new.to_id where current_game = new.from_id;
  update public.rate_rush_hol_runs set next_game = new.to_id where next_game = new.from_id;
  return null;
end;
$$;

revoke all on function private.play_games_follow_merge() from public, anon, authenticated;

drop trigger if exists game_merges_move_play_games on public.game_merges;
create trigger game_merges_move_play_games
  after insert or update of to_id on public.game_merges
  for each row execute function private.play_games_follow_merge();

-- ---- 6. Higher or Lower: functions -------------------------------------------------------------------
-- A random game among the 500 most played with a crowd score (not in
-- p_exclude, and not scoring p_not exactly, so every pair has an answer).
create or replace function private.rate_rush_hol_pick(p_exclude bigint[], p_not smallint)
returns table (game_id bigint, crowd smallint)
language sql
volatile
security definer
set search_path = ''
as $$
  select c.game_id, c.crowd
    from public.rate_rush_crowd(array(
           select p.game_id from public.rate_rush_pool p
            where p.rank <= 500 and p.igdb_rating is not null and not (p.game_id = any (coalesce(p_exclude, '{}')))
            order by random()
            limit 30)) c
   where c.crowd is not null and c.crowd is distinct from p_not
   order by random()
   limit 1;
$$;

revoke all on function private.rate_rush_hol_pick(bigint[], smallint) from public, anon, authenticated;

-- Your run in progress, or a new one. Null while there's no pool yet.
create or replace function public.rate_rush_hol_start()
returns public.rate_rush_hol_runs
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_run public.rate_rush_hol_runs;
  v_first record;
  v_next record;
begin
  if v_me is null or (select public.is_guest()) then
    raise exception 'Sign up to play.' using errcode = '28000';
  end if;
  select * into v_run from public.rate_rush_hol_runs r where r.user_id = v_me and r.ended_at is null;
  if found then
    return v_run;
  end if;
  select * into v_first from private.rate_rush_hol_pick('{}', null);
  if v_first.game_id is null then
    return null;
  end if;
  select * into v_next from private.rate_rush_hol_pick(array[v_first.game_id], v_first.crowd);
  if v_next.game_id is null then
    return null;
  end if;
  insert into public.rate_rush_hol_runs (user_id, current_game, current_crowd, next_game, seen)
  values (v_me, v_first.game_id, v_first.crowd, v_next.game_id, array[v_first.game_id])
  returning * into v_run;
  return v_run;
end;
$$;

-- Higher (true) or lower (false) than the current game? A tie counts as right.
-- Right: the score goes up and the next game becomes the current one. Wrong:
-- the run ends. Returns the revealed crowd score and the run as it is now.
create or replace function public.rate_rush_hol_guess(p_run_id uuid, p_higher boolean)
returns table (correct boolean, revealed_game bigint, revealed_crowd smallint, run jsonb)
language plpgsql
volatile
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_me uuid := auth.uid();
  v_run public.rate_rush_hol_runs;
  v_crowd smallint;
  v_ok boolean;
  v_next record;
begin
  if p_higher is null then
    raise exception 'Pick higher or lower.' using errcode = '22023';
  end if;
  select * into v_run from public.rate_rush_hol_runs r
   where r.id = p_run_id and r.user_id = v_me and r.ended_at is null
   for update;
  if not found then
    raise exception 'This run has ended.' using errcode = 'RR011';
  end if;

  select c.crowd into v_crowd from public.rate_rush_crowd(array[v_run.next_game]) c;
  v_ok := v_crowd is null
          or (p_higher and v_crowd >= v_run.current_crowd)
          or (not p_higher and v_crowd <= v_run.current_crowd);

  if v_ok then
    select * into v_next from private.rate_rush_hol_pick(v_run.seen || v_run.next_game, v_crowd);
    update public.rate_rush_hol_runs
       set score = score + 1,
           current_game = v_run.next_game,
           current_crowd = coalesce(v_crowd, v_run.current_crowd),
           next_game = v_next.game_id,
           seen = v_run.seen || v_run.next_game,
           -- Nothing left to compare: a perfect run.
           ended_at = case when v_next.game_id is null then now() end
     where id = v_run.id
    returning * into v_run;
  else
    update public.rate_rush_hol_runs set ended_at = now() where id = v_run.id returning * into v_run;
  end if;

  return query select v_ok, case when v_ok then v_run.current_game else v_run.next_game end, v_crowd, to_jsonb(v_run);
end;
$$;

-- You and your friends: best run today (UTC) and ever.
create or replace function public.rate_rush_hol_board()
returns table (user_id uuid, username text, avatar_url text, best_today integer, best_ever integer, is_me boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with people as (
    select (select auth.uid()) as id
    union
    select case when f.user_id = (select auth.uid()) then f.friend_id else f.user_id end
      from public.friendships f
     where f.status = 'accepted' and (select auth.uid()) in (f.user_id, f.friend_id)
  )
  select p.id, p.username, p.avatar_url,
         coalesce(max(r.score) filter (where r.started_at >= (now() at time zone 'utc')::date at time zone 'utc'), 0)::integer,
         coalesce(max(r.score), 0)::integer,
         p.id = (select auth.uid())
    from people x
    join public.profiles p on p.id = x.id
    left join public.rate_rush_hol_runs r on r.user_id = p.id and r.ended_at is not null
   where not (p.id = any ((select private.hidden_user_ids())::uuid[]))
   group by p.id, p.username, p.avatar_url
  having p.id = (select auth.uid()) or max(r.score) is not null
   order by 4 desc, 5 desc, p.username;
$$;

-- ---- 7. Guess the Friend: functions ------------------------------------------------------------------
-- Your open round with this friend, or 10 of their current ratings you
-- haven't guessed yet (all of them once you've guessed everything). Null when
-- they've rated nothing. Friends only.
create or replace function public.rate_rush_friend_start(p_friend_id uuid)
returns public.rate_rush_friend_rounds
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_round public.rate_rush_friend_rounds;
  v_ids bigint[];
begin
  if v_me is null or (select public.is_guest()) then
    raise exception 'Sign up to play.' using errcode = '28000';
  end if;
  if p_friend_id is null or p_friend_id = v_me
     or p_friend_id = any ((select private.hidden_user_ids())::uuid[])
     or not exists (select 1 from public.friendships f
                     where f.status = 'accepted'
                       and ((f.user_id = v_me and f.friend_id = p_friend_id) or (f.user_id = p_friend_id and f.friend_id = v_me))) then
    raise exception 'You can only guess your friends'' ratings.' using errcode = 'RR012';
  end if;

  select * into v_round from public.rate_rush_friend_rounds r
   where r.user_id = v_me and r.friend_id = p_friend_id and r.finished_at is null;
  if found then
    return v_round;
  end if;

  select array_agg(c.game_id) into v_ids
    from (
      select q.game_id
        from public.game_ratings q
       where q.user_id = p_friend_id
       order by exists (select 1
                          from public.rate_rush_friend_guesses g
                          join public.rate_rush_friend_rounds r on r.id = g.round_id
                         where r.user_id = v_me and r.friend_id = p_friend_id and g.game_id = q.game_id),
                random()
       limit 10
    ) c;
  if v_ids is null then
    return null;
  end if;

  insert into public.rate_rush_friend_rounds (user_id, friend_id, game_ids) values (v_me, p_friend_id, v_ids)
  returning * into v_round;
  return v_round;
end;
$$;

-- Guess one game (final): ½–5 stars as 10–100. Points as Guess the Crowd
-- (100, minus 2 per point off). The friend's score is their current rating,
-- as they gave it (stars, tier or 1–100); a rating they removed scores 0.
create or replace function public.rate_rush_friend_guess(p_round_id uuid, p_game_id bigint, p_guess smallint)
returns public.rate_rush_friend_guesses
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_round public.rate_rush_friend_rounds;
  v_actual public.game_ratings;
  v_row public.rate_rush_friend_guesses;
begin
  select * into v_round from public.rate_rush_friend_rounds r
   where r.id = p_round_id and r.user_id = v_me and r.finished_at is null
   for update;
  if not found then
    raise exception 'This round has ended.' using errcode = 'RR011';
  end if;
  if not (p_game_id = any (v_round.game_ids)) then
    raise exception 'That game isn''t in this round.' using errcode = 'RR001';
  end if;
  if p_guess is null or p_guess not between 10 and 100 or p_guess % 10 <> 0 then
    raise exception 'Pick ½ to 5 stars.' using errcode = '22023';
  end if;
  if exists (select 1 from public.rate_rush_friend_guesses g where g.round_id = p_round_id and g.game_id = p_game_id) then
    raise exception 'You''ve guessed that one.' using errcode = 'RR003';
  end if;

  select * into v_actual from public.game_ratings q where q.user_id = v_round.friend_id and q.game_id = p_game_id;
  insert into public.rate_rush_friend_guesses (round_id, user_id, game_id, guess, actual, actual_scale, actual_input, points)
  values (p_round_id, v_me, p_game_id, p_guess, v_actual.rating, v_actual.rating_input_scale, v_actual.rating_input,
          case when v_actual.rating is null then 0 else greatest(0, 100 - 2 * abs(p_guess - v_actual.rating)) end)
  returning * into v_row;

  if (select count(*) from public.rate_rush_friend_guesses g where g.round_id = p_round_id) >= cardinality(v_round.game_ids) then
    update public.rate_rush_friend_rounds set finished_at = now() where id = p_round_id;
  end if;
  return v_row;
end;
$$;

-- ---- 8. Year Guess: functions --------------------------------------------------------------------------
-- Your open round in this mode, or 10 of the 500 most played games with a
-- release year (and, for generations, a console generation 3–9 or PC), none
-- you guessed in this mode in the last 30 days. Null while there's no pool.
create or replace function public.rate_rush_year_start(p_mode text)
returns public.rate_rush_year_rounds
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_round public.rate_rush_year_rounds;
  v_ids bigint[];
begin
  if v_me is null or (select public.is_guest()) then
    raise exception 'Sign up to play.' using errcode = '28000';
  end if;
  if p_mode is null or p_mode not in ('year', 'generation') then
    raise exception 'Unknown mode.' using errcode = '22023';
  end if;
  select * into v_round from public.rate_rush_year_rounds r
   where r.user_id = v_me and r.mode = p_mode and r.finished_at is null;
  if found then
    return v_round;
  end if;

  select array_agg(c.game_id) into v_ids
    from (
      select p.game_id
        from public.rate_rush_pool p
        join public.games g on g.igdb_id = p.game_id
       where p.rank <= 500
         and g.release_year is not null
         and (p_mode = 'year'
              or public.platform_group_of(g.launch_platform_ids, g.release_platform_ids) in ('3', '4', '5', '6', '7', '8', '9', 'pc'))
         and not exists (
           select 1
             from public.rate_rush_year_guesses y
             join public.rate_rush_year_rounds r on r.id = y.round_id
            where r.user_id = v_me and r.mode = p_mode and y.game_id = p.game_id
              and y.guessed_at > now() - interval '30 days')
       order by ln(1 - random()) * (p.rank + 100) desc
       limit 10
    ) c;
  if v_ids is null then
    return null;
  end if;

  insert into public.rate_rush_year_rounds (user_id, mode, game_ids) values (v_me, p_mode, v_ids)
  returning * into v_round;
  return v_round;
end;
$$;

-- Guess one game (final). Year: 100 for the year, 20 off per year out.
-- Generation: 100 for the right one, 50 for the next one over (3–9), else 0.
create or replace function public.rate_rush_year_guess(p_round_id uuid, p_game_id bigint, p_guess text)
returns public.rate_rush_year_guesses
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_round public.rate_rush_year_rounds;
  v_game public.games;
  v_actual text;
  v_points integer;
  v_row public.rate_rush_year_guesses;
begin
  select * into v_round from public.rate_rush_year_rounds r
   where r.id = p_round_id and r.user_id = v_me and r.finished_at is null
   for update;
  if not found then
    raise exception 'This round has ended.' using errcode = 'RR011';
  end if;
  if not (p_game_id = any (v_round.game_ids)) then
    raise exception 'That game isn''t in this round.' using errcode = 'RR001';
  end if;
  if exists (select 1 from public.rate_rush_year_guesses y where y.round_id = p_round_id and y.game_id = p_game_id) then
    raise exception 'You''ve guessed that one.' using errcode = 'RR003';
  end if;
  if v_round.mode = 'year' and (p_guess is null or p_guess !~ '^(19[5-9][0-9]|20[0-9][0-9])$') then
    raise exception 'Pick a year.' using errcode = '22023';
  end if;
  if v_round.mode = 'generation' and (p_guess is null or p_guess not in ('3', '4', '5', '6', '7', '8', '9', 'pc')) then
    raise exception 'Pick a generation.' using errcode = '22023';
  end if;

  select * into v_game from public.games g where g.igdb_id = p_game_id;
  if v_round.mode = 'year' then
    v_actual := v_game.release_year::text;
    v_points := case when v_actual is null then 0
                     else greatest(0, 100 - 20 * abs(p_guess::integer - v_actual::integer)) end;
  else
    v_actual := public.platform_group_of(v_game.launch_platform_ids, v_game.release_platform_ids);
    v_points := case
      when v_actual = p_guess then 100
      when v_actual ~ '^[3-9]$' and p_guess ~ '^[3-9]$' and abs(v_actual::integer - p_guess::integer) = 1 then 50
      else 0
    end;
  end if;

  insert into public.rate_rush_year_guesses (round_id, user_id, game_id, guess, actual, points)
  values (p_round_id, v_me, p_game_id, p_guess, v_actual, v_points)
  returning * into v_row;

  if (select count(*) from public.rate_rush_year_guesses y where y.round_id = p_round_id) >= cardinality(v_round.game_ids) then
    update public.rate_rush_year_rounds set finished_at = now() where id = p_round_id;
  end if;
  return v_row;
end;
$$;

-- ---- 9. the Play tab's tiles -----------------------------------------------------------------------------
create or replace function public.rate_rush_more_status()
returns table (
  rerate_ready      integer,
  hol_best          integer,
  hol_best_today    integer,
  hol_open          boolean,
  year_best         integer,
  generation_best   integer
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    (select count(*)::integer
       from public.game_ratings q
      where q.user_id = (select auth.uid()) and q.updated_at < now() - interval '30 days'
        and not exists (
          select 1 from public.rate_rush_round_items i join public.rate_rush_rounds r on r.id = i.round_id
           where r.user_id = (select auth.uid()) and r.kind = 're_rate' and i.game_id = q.game_id
             and i.answered_at > now() - interval '30 days')),
    (select coalesce(max(h.score), 0)::integer from public.rate_rush_hol_runs h where h.user_id = (select auth.uid()) and h.ended_at is not null),
    (select coalesce(max(h.score), 0)::integer from public.rate_rush_hol_runs h
      where h.user_id = (select auth.uid()) and h.ended_at is not null
        and h.started_at >= (now() at time zone 'utc')::date at time zone 'utc'),
    exists (select 1 from public.rate_rush_hol_runs h where h.user_id = (select auth.uid()) and h.ended_at is null),
    (select coalesce(max(t.total), 0)::integer from (
       select sum(y.points) as total from public.rate_rush_year_rounds r join public.rate_rush_year_guesses y on y.round_id = r.id
        where r.user_id = (select auth.uid()) and r.mode = 'year' and r.finished_at is not null group by r.id) t),
    (select coalesce(max(t.total), 0)::integer from (
       select sum(y.points) as total from public.rate_rush_year_rounds r join public.rate_rush_year_guesses y on y.round_id = r.id
        where r.user_id = (select auth.uid()) and r.mode = 'generation' and r.finished_at is not null group by r.id) t);
$$;

-- ---- grants ----------------------------------------------------------------------------------------------
revoke execute on function public.rate_rush_start_rerate(text) from public, anon;
grant execute on function public.rate_rush_start_rerate(text) to authenticated;
revoke execute on function public.rate_rush_answer(uuid, bigint, text, smallint, public.rating_scale, text, bigint) from public, anon;
grant execute on function public.rate_rush_answer(uuid, bigint, text, smallint, public.rating_scale, text, bigint) to authenticated;
revoke execute on function public.rate_rush_hol_start() from public, anon;
grant execute on function public.rate_rush_hol_start() to authenticated;
revoke execute on function public.rate_rush_hol_guess(uuid, boolean) from public, anon;
grant execute on function public.rate_rush_hol_guess(uuid, boolean) to authenticated;
revoke execute on function public.rate_rush_hol_board() from public, anon;
grant execute on function public.rate_rush_hol_board() to authenticated;
revoke execute on function public.rate_rush_friend_start(uuid) from public, anon;
grant execute on function public.rate_rush_friend_start(uuid) to authenticated;
revoke execute on function public.rate_rush_friend_guess(uuid, bigint, smallint) from public, anon;
grant execute on function public.rate_rush_friend_guess(uuid, bigint, smallint) to authenticated;
revoke execute on function public.rate_rush_year_start(text) from public, anon;
grant execute on function public.rate_rush_year_start(text) to authenticated;
revoke execute on function public.rate_rush_year_guess(uuid, bigint, text) from public, anon;
grant execute on function public.rate_rush_year_guess(uuid, bigint, text) to authenticated;
revoke execute on function public.rate_rush_more_status() from public, anon;
grant execute on function public.rate_rush_more_status() to authenticated;
