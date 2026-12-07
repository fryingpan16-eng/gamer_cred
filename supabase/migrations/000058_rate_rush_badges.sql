-- =============================================================================
-- gamer_cred — 000058 Rate Rush, phase 4: badges (2026-12-07)
--
-- Cosmetic profile badges, earned by playing. They never affect rankings,
-- scores or lists. Worked out by the database when you finish a round:
--
--   century           100 games rated in Rate Rush.
--   generation_sweep  A finished themed round in every generation (3–9, PC).
--   completionist     Every game answered in a community game of 25+ games.
--   harsh_critic /    Over your latest 100 Rate Rush ratings with a crowd
--   softie            number (50 at least), you rate 10+ points below / above
--                     the crowd on average. These two follow your current
--                     ratings; the others are kept once earned.
--
-- Everyone signed in can see a player's badges (blocked players hidden).
-- Only the finishing-a-round trigger writes them.
-- =============================================================================

create table if not exists public.rate_rush_badges (
  user_id   uuid not null references public.profiles (id) on delete cascade,
  badge     text not null check (badge in ('century', 'generation_sweep', 'completionist', 'harsh_critic', 'softie')),
  earned_at timestamptz not null default now(),
  primary key (user_id, badge)
);

comment on table public.rate_rush_badges is
  'Rate Rush profile badges (000058). Cosmetic only; written by private.rate_rush_award_badges.';

alter table public.rate_rush_badges enable row level security;

drop policy if exists "rate_rush_badges: read" on public.rate_rush_badges;
create policy "rate_rush_badges: read" on public.rate_rush_badges
  for select to authenticated using (true);
drop policy if exists "rate_rush_badges: hide blocked" on public.rate_rush_badges;
create policy "rate_rush_badges: hide blocked" on public.rate_rush_badges as restrictive
  for select to authenticated using (not (user_id = any ((select private.hidden_user_ids())::uuid[])));
-- No insert / update / delete policies: players can't write badges.

create or replace function private.rate_rush_award_badges()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := new.user_id;
  v_n integer;
  v_gap numeric;
  v_ids bigint[];
  v_mood text;
begin
  -- Century.
  select count(distinct i.game_id) into v_n
    from public.rate_rush_round_items i
   where i.user_id = v_user and i.outcome in ('rated', 'kept');
  if v_n >= 100 then
    insert into public.rate_rush_badges (user_id, badge) values (v_user, 'century') on conflict do nothing;
  end if;

  -- Generation Sweep.
  if new.kind = 'theme' then
    select count(distinct r.theme) into v_n
      from public.rate_rush_rounds r
     where r.user_id = v_user and r.kind = 'theme' and r.finished_at is not null;
    if v_n >= 8 then
      insert into public.rate_rush_badges (user_id, badge) values (v_user, 'generation_sweep') on conflict do nothing;
    end if;
  end if;

  -- Completionist.
  if new.kind = 'list' then
    v_ids := private.rate_rush_list_game_ids(new.list_id);
    if coalesce(cardinality(v_ids), 0) >= 25
       and not exists (
         select 1 from unnest(v_ids) t(id)
          where not exists (
            select 1
              from public.rate_rush_round_items i
              join public.rate_rush_rounds r on r.id = i.round_id
             where r.user_id = v_user and r.kind = 'list' and r.list_id = new.list_id and i.game_id = t.id))
    then
      insert into public.rate_rush_badges (user_id, badge) values (v_user, 'completionist') on conflict do nothing;
    end if;
  end if;

  -- Harsh Critic / Softie: your current scores against the crowd.
  v_ids := array(
    select x.game_id
      from (select i.game_id, max(i.answered_at) as at
              from public.rate_rush_round_items i
             where i.user_id = v_user and i.outcome in ('rated', 'kept')
             group by i.game_id) x
     order by x.at desc
     limit 100);
  select count(*)::integer, avg(q.rating - c.crowd)
    into v_n, v_gap
    from public.rate_rush_crowd(v_ids) c
    join public.game_ratings q on q.user_id = v_user and q.game_id = c.game_id
   where c.crowd is not null;
  v_mood := case
    when v_n >= 50 and v_gap <= -10 then 'harsh_critic'
    when v_n >= 50 and v_gap >= 10 then 'softie'
  end;
  delete from public.rate_rush_badges
   where user_id = v_user and badge in ('harsh_critic', 'softie') and badge is distinct from v_mood;
  if v_mood is not null then
    insert into public.rate_rush_badges (user_id, badge) values (v_user, v_mood) on conflict do nothing;
  end if;
  return null;
end;
$$;

revoke all on function private.rate_rush_award_badges() from public, anon, authenticated;

drop trigger if exists rate_rush_rounds_award_badges on public.rate_rush_rounds;
create trigger rate_rush_rounds_award_badges
  after update of finished_at on public.rate_rush_rounds
  for each row
  when (new.finished_at is not null and old.finished_at is null)
  execute function private.rate_rush_award_badges();

-- Progress toward the badges, for the Play tab.
create or replace function public.rate_rush_badge_progress()
returns table (rated integer, generations integer)
language sql
stable
security invoker
set search_path = ''
as $$
  select (select count(distinct i.game_id)::integer
            from public.rate_rush_round_items i
           where i.user_id = (select auth.uid()) and i.outcome in ('rated', 'kept')),
         (select count(distinct r.theme)::integer
            from public.rate_rush_rounds r
           where r.user_id = (select auth.uid()) and r.kind = 'theme' and r.finished_at is not null);
$$;

revoke execute on function public.rate_rush_badge_progress() from public, anon;
grant execute on function public.rate_rush_badge_progress() to authenticated;
