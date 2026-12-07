-- =============================================================================
-- gamer_cred — 000060 Rating history (2026-12-07)
--
-- Every score you give a game is kept, so you can see how your taste changes.
-- game_ratings stays the one active rating (profiles, Stats, crowd numbers
-- and lists are unchanged); rating_history is the trail behind it.
--
--   * Written only by a trigger on game_ratings: the game page, Rate Rush,
--     Re-rate and review scores all land here the same way. Practice scores
--     (000059) never reach game_ratings, so never reach the history.
--   * One entry per game per day (UTC): changes the same day replace each
--     other, and an entry that ends up equal to the one before it is dropped,
--     so quick taps and Rate Rush's Undo leave no noise.
--   * Removing a rating keeps the older entries (only today's goes).
--   * Kept as given (stars / tier / 1–100), with the 1–100 score beside it.
--   * Existing ratings become the first entry, dated when they were last set.
--   * Follows game merges (remasters, other versions); cascades with the account.
--
-- Who can see it: profiles.rating_history_visibility, 'private' (default,
-- only you), 'friends' or 'public' (every signed-in player). Your current
-- ratings stay public whatever you pick. Blocked players never see it.
-- =============================================================================

-- ---- 1. the setting -------------------------------------------------------------------------------
alter table public.profiles
  add column if not exists rating_history_visibility text not null default 'private'
  constraint profiles_rating_history_visibility check (rating_history_visibility in ('private', 'friends', 'public'));

comment on column public.profiles.rating_history_visibility is
  'Who can see this player''s rating history (000060): private (default), friends or public.';

-- ---- 2. the history -------------------------------------------------------------------------------
create table if not exists public.rating_history (
  user_id            uuid not null references public.profiles (id) on delete cascade,
  game_id            bigint not null check (game_id > 0),
  rated_day          date not null,
  rating             smallint not null check (rating between 1 and 100),
  rating_input_scale public.rating_scale not null,
  rating_input       text not null check (char_length(rating_input) between 1 and 16),
  rated_at           timestamptz not null default now(),
  primary key (user_id, game_id, rated_day)
);

comment on table public.rating_history is
  'Every score a player gave a game, one per day (000060). Written by the game_ratings trigger only. Visibility: profiles.rating_history_visibility.';

create index if not exists idx_rating_history_user_time on public.rating_history (user_id, rated_at desc);
create index if not exists idx_rating_history_game on public.rating_history (game_id);

alter table public.rating_history enable row level security;

-- Yours always; someone else's when they share it with everyone, or with friends and you're one.
drop policy if exists "rating_history: read" on public.rating_history;
create policy "rating_history: read" on public.rating_history
  for select to authenticated using (
    (select auth.uid()) = user_id
    or exists (
      select 1 from public.profiles p
       where p.id = user_id
         and (p.rating_history_visibility = 'public'
              or (p.rating_history_visibility = 'friends'
                  and exists (select 1 from public.friendships f
                               where f.status = 'accepted'
                                 and ((f.user_id = p.id and f.friend_id = (select auth.uid()))
                                      or (f.friend_id = p.id and f.user_id = (select auth.uid()))))))
    )
  );
drop policy if exists "rating_history: hide blocked" on public.rating_history;
create policy "rating_history: hide blocked" on public.rating_history
  as restrictive for select to authenticated using (not (user_id = any ((select private.hidden_user_ids())::uuid[])));
-- No insert / update / delete policies: only the trigger writes.

-- ---- 3. the trigger -------------------------------------------------------------------------------
create or replace function private.rating_history_record()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_day date := (now() at time zone 'utc')::date;
  v_user uuid := coalesce(new.user_id, old.user_id);
  v_game bigint := coalesce(new.game_id, old.game_id);
  v_before public.rating_history;
begin
  -- A merge moves rows itself (follow-merge trigger below).
  if private.merging_games() then
    return null;
  end if;

  if tg_op = 'DELETE' then
    delete from public.rating_history where user_id = v_user and game_id = v_game and rated_day = v_day;
    return null;
  end if;
  if tg_op = 'UPDATE'
     and (new.rating, new.rating_input_scale, new.rating_input) is not distinct from (old.rating, old.rating_input_scale, old.rating_input) then
    return null; -- only the platform changed
  end if;

  select * into v_before from public.rating_history h
   where h.user_id = v_user and h.game_id = v_game and h.rated_day < v_day
   order by h.rated_day desc
   limit 1;
  if found and (v_before.rating, v_before.rating_input_scale, v_before.rating_input)
               is not distinct from (new.rating, new.rating_input_scale, new.rating_input) then
    -- Back to the score you had before today (Undo, a change of heart): no new entry.
    delete from public.rating_history where user_id = v_user and game_id = v_game and rated_day = v_day;
    return null;
  end if;

  insert into public.rating_history (user_id, game_id, rated_day, rating, rating_input_scale, rating_input, rated_at)
  values (v_user, v_game, v_day, new.rating, new.rating_input_scale, new.rating_input, now())
  on conflict (user_id, game_id, rated_day) do update
    set rating = excluded.rating,
        rating_input_scale = excluded.rating_input_scale,
        rating_input = excluded.rating_input,
        rated_at = excluded.rated_at;
  return null;
end;
$$;

revoke all on function private.rating_history_record() from public, anon, authenticated;

drop trigger if exists game_ratings_record_history on public.game_ratings;
create trigger game_ratings_record_history
  after insert or update or delete on public.game_ratings
  for each row execute function private.rating_history_record();

-- Merges: the history moves to the original. A day both versions were rated
-- keeps the original's entry.
create or replace function private.rating_history_follow_merge()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.rating_history d
   where d.game_id = new.from_id
     and exists (select 1 from public.rating_history k
                  where k.user_id = d.user_id and k.game_id = new.to_id and k.rated_day = d.rated_day);
  update public.rating_history set game_id = new.to_id where game_id = new.from_id;
  return null;
end;
$$;

revoke all on function private.rating_history_follow_merge() from public, anon, authenticated;

drop trigger if exists game_merges_move_rating_history on public.game_merges;
create trigger game_merges_move_rating_history
  after insert or update of to_id on public.game_merges
  for each row execute function private.rating_history_follow_merge();

-- ---- 4. existing ratings become the first entry ---------------------------------------------------------
insert into public.rating_history (user_id, game_id, rated_day, rating, rating_input_scale, rating_input, rated_at)
select q.user_id, q.game_id, (q.updated_at at time zone 'utc')::date, q.rating, q.rating_input_scale, q.rating_input, q.updated_at
  from public.game_ratings q
on conflict do nothing;

-- ---- 5. reading it (RLS decides who sees what) ------------------------------------------------------------
-- Games whose score changed: first and latest entries, newest change first.
create or replace function public.rating_history_changes(p_user_id uuid, p_limit integer default 50)
returns table (
  game_id           bigint,
  entries           integer,
  first_rating      smallint,
  first_input_scale public.rating_scale,
  first_input       text,
  first_at          timestamptz,
  last_rating       smallint,
  last_input_scale  public.rating_scale,
  last_input        text,
  last_at           timestamptz
)
language sql
stable
security invoker
set search_path = ''
as $$
  with h as (
    select r.*,
           count(*) over (partition by r.game_id) as n,
           row_number() over (partition by r.game_id order by r.rated_day) as up,
           row_number() over (partition by r.game_id order by r.rated_day desc) as down
      from public.rating_history r
     where r.user_id = p_user_id
  )
  select f.game_id, f.n::integer,
         f.rating, f.rating_input_scale, f.rating_input, f.rated_at,
         l.rating, l.rating_input_scale, l.rating_input, l.rated_at
    from h f
    join h l on l.game_id = f.game_id and l.down = 1
   where f.up = 1 and f.n > 1
   order by l.rated_at desc
   limit least(greatest(coalesce(p_limit, 50), 1), 200);
$$;

-- Your scores by the year you gave them: are you getting harsher or softer?
create or replace function public.rating_history_by_year(p_user_id uuid)
returns table (year integer, ratings integer, average numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  select extract(year from r.rated_day)::integer, count(*)::integer, round(avg(r.rating), 1)
    from public.rating_history r
   where r.user_id = p_user_id
   group by 1
   order by 1;
$$;

revoke execute on function public.rating_history_changes(uuid, integer) from public, anon;
grant execute on function public.rating_history_changes(uuid, integer) to authenticated;
revoke execute on function public.rating_history_by_year(uuid) from public, anon;
grant execute on function public.rating_history_by_year(uuid) to authenticated;
