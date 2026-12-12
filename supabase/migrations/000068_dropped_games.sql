-- =============================================================================
-- gamer_cred — 000068 dropped games
--
-- game_drops: games a player stopped playing. Dropping a game from a Now
-- Playing slot (drop_game) frees the slot and records it here, with an optional
-- reason and how far they got. One row per player and game; dropping it again
-- updates the row. Putting the game back into Now Playing ("Pick it back up",
-- or the game picker) removes it from here.
--
-- Who sees it: the same as Now Playing (profiles.now_playing_visibility: public,
-- friends or private), minus blocked players. No free text, so nothing to filter
-- or report. Ratings and the Backlog are independent: a dropped game keeps its
-- rating, and leaves the Backlog only if the player asks.
-- =============================================================================

create table public.game_drops (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  game_id    bigint not null check (game_id > 0),
  reason     text check (reason in ('lost_interest', 'too_hard', 'buggy', 'no_time', 'not_for_me')),
  progress   text check (progress in ('just_started', 'partway', 'nearly_done')),
  dropped_at timestamptz not null default now(),
  primary key (user_id, game_id)
);

comment on table public.game_drops is
  'Games a player dropped (000068). Visible like Now Playing (profiles.now_playing_visibility); written by drop_game.';

create index idx_game_drops_user_dropped on public.game_drops (user_id, dropped_at desc);
create index idx_game_drops_game on public.game_drops (game_id);

alter table public.game_drops enable row level security;

-- Yours always; someone else's by their Now Playing visibility.
create policy "game_drops: read by visibility" on public.game_drops
  for select to authenticated using (
    (select auth.uid()) = user_id
    or exists (
      select 1
        from public.profiles p
       where p.id = game_drops.user_id
         and (
           p.now_playing_visibility = 'public'
           or (
             p.now_playing_visibility = 'friends'
             and exists (
               select 1 from public.friendships f
                where f.status = 'accepted'
                  and ((f.user_id = (select auth.uid()) and f.friend_id = game_drops.user_id)
                    or (f.friend_id = (select auth.uid()) and f.user_id = game_drops.user_id))
             )
           )
         )
    )
  );
create policy "game_drops: hide blocked" on public.game_drops
  as restrictive for select to authenticated using (not (user_id = any ((select private.hidden_user_ids())::uuid[])));
create policy "game_drops: owner insert" on public.game_drops
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "game_drops: owner update" on public.game_drops
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "game_drops: owner delete" on public.game_drops
  for delete to authenticated using ((select auth.uid()) = user_id);
create policy "game_drops: members insert" on public.game_drops
  as restrictive for insert to authenticated with check (not (select public.is_guest()));
create policy "game_drops: members update" on public.game_drops
  as restrictive for update to authenticated using (not (select public.is_guest()));
create policy "game_drops: members delete" on public.game_drops
  as restrictive for delete to authenticated using (not (select public.is_guest()));

-- The time is the server's: set on every drop (dropping again moves it to now), kept when a merge moves the row.
create or replace function public.game_drops_stamp()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    new.user_id := old.user_id;
    if new.game_id is distinct from old.game_id then
      new.dropped_at := old.dropped_at;
      return new;
    end if;
  end if;
  new.dropped_at := now();
  return new;
end;
$$;

create trigger game_drops_stamp
  before insert or update on public.game_drops
  for each row execute function public.game_drops_stamp();

create trigger game_drops_hourly_limit before insert on public.game_drops
  for each row execute function private.hourly_insert_limit(
    'user_id', 'game_drop_insert', '200', 'You''ve dropped a lot of games this hour. Try again in a bit.');

-- ---- merged game ids (000042) ----------------------------------------------------------------
create trigger a_redirect_merged_game before insert or update of game_id on public.game_drops
  for each row execute function private.redirect_merged_game();

create or replace function private.game_drops_follow_merge()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.game_drops d
   where d.game_id = new.from_id
     and exists (select 1 from public.game_drops k where k.user_id = d.user_id and k.game_id = new.to_id);
  update public.game_drops set game_id = new.to_id where game_id = new.from_id;
  return null;
end;
$$;

revoke all on function private.game_drops_follow_merge() from public, anon, authenticated;

create trigger game_merges_move_drops
  after insert or update of to_id on public.game_merges
  for each row execute function private.game_drops_follow_merge();

-- ---- back into Now Playing = no longer dropped -----------------------------------------------
create or replace function private.now_playing_undrops()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.game_drops where user_id = new.user_id and game_id = new.game_id;
  return null;
end;
$$;

revoke all on function private.now_playing_undrops() from public, anon, authenticated;

create trigger now_playing_undrops
  after insert or update of game_id on public.now_playing
  for each row execute function private.now_playing_undrops();

-- ---- drop_game: the Now Playing slot's ⋯ → Drop ------------------------------------------------
-- One step: record the drop, free the slot (its running notes and score go with it,
-- as with Remove), and optionally take the game off the Backlog. Runs as the player.
create or replace function public.drop_game(
  p_slot smallint,
  p_reason text default null,
  p_progress text default null,
  p_leave_backlog boolean default false
)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_game bigint;
begin
  if v_me is null or public.is_guest() then
    raise exception 'Create a free account to track your games.' using errcode = '42501';
  end if;
  select n.game_id into v_game from public.now_playing n where n.user_id = v_me and n.slot_index = p_slot;
  if v_game is null then
    raise exception 'That Now Playing slot is empty.' using errcode = 'P0002';
  end if;
  insert into public.game_drops (user_id, game_id, reason, progress)
  values (v_me, v_game, p_reason, p_progress)
  on conflict (user_id, game_id) do update set reason = excluded.reason, progress = excluded.progress;
  delete from public.now_playing where user_id = v_me and slot_index = p_slot;
  if p_leave_backlog then
    delete from public.game_backlog where user_id = v_me and game_id = v_game;
  end if;
  return v_game;
end;
$$;

revoke execute on function public.drop_game(smallint, text, text, boolean) from public, anon;
grant execute on function public.drop_game(smallint, text, text, boolean) to authenticated;
