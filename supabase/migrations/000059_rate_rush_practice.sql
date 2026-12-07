-- =============================================================================
-- gamer_cred — 000059 Rate Rush, phase 5: practice mode (2026-12-07)
--
-- Settings → Rate Rush → "Save my Rate Rush ratings to my profile" (on by
-- default). Off = practice: a score given in Rate Rush stays in the round
-- (rate_rush_round_items.practice) and never reaches game_ratings, so it
-- isn't on your profile, in Stats, a game's score or crowd number, Trending,
-- smart lists or taste twins, and never takes a game off your Backlog.
--
-- Inside Rate Rush practice scores count like any other: round results,
-- hot takes, friend match, challenge side by side, community game results
-- and badges. Practice-rated games aren't dealt again in Quick or themed
-- rounds. Didn't play and Want to play work as before (they aren't ratings).
--
-- The mode is per answer: a new answer takes the setting at that moment; a
-- changed score keeps its answer's mode; Undo of a practice score touches
-- nothing else. Keep still needs a saved rating.
-- =============================================================================

-- ---- 1. the setting and the answer's mode -----------------------------------------------------
alter table public.profiles
  add column if not exists rate_rush_practice boolean not null default false;

comment on column public.profiles.rate_rush_practice is
  'Rate Rush practice mode (000059): true = Rate Rush scores are not saved as ratings.';

alter table public.rate_rush_round_items
  add column if not exists practice boolean not null default false;

comment on column public.rate_rush_round_items.practice is
  'Given in practice mode (000059): the rating lives only here, never in game_ratings.';

-- Quick / themed deals skip games you've practice-rated.
create index if not exists idx_rate_rush_items_practice on public.rate_rush_round_items (user_id, game_id)
  where practice and outcome = 'rated';

-- An answer's mode can't be changed afterwards.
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
    -- An answer keeps the mode it was given in (Undo relies on it).
    new.practice := old.practice;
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

-- ---- 2. deals: practice-rated games aren't dealt again --------------------------------------------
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
         and not exists (select 1 from public.rate_rush_round_items i
                          where i.user_id = v_me and i.game_id = p.game_id and i.practice and i.outcome = 'rated')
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
         and not exists (select 1 from public.rate_rush_round_items i
                          where i.user_id = v_me and i.game_id = p.game_id and i.practice and i.outcome = 'rated')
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

-- ---- 3. answers: practice scores stay in the round ----------------------------------------------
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
  end if;

  if p_outcome = 'rated' then
    if p_rating is null or p_rating_input is null or p_rating_input_scale::text is distinct from v_round.game then
      raise exception 'A rating in this game''s scale is needed.' using errcode = '22023';
    end if;
    if v_practice then
      null; -- practice: the score stays in the round, never in game_ratings
    else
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

-- ---- 4. Undo: a practice score has nothing to put back --------------------------------------------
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

  if v_item.outcome = 'rated' and v_item.practice then
    null; -- practice: nothing was saved outside the round
  elsif v_item.outcome = 'rated' then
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

-- ---- 5. challenge side by side: a practice answer shows its score -------------------------------
-- Now security definer (the other player's round items are private), so it
-- checks the caller is one of the two players and neither is blocked.
create or replace function public.rate_rush_challenge_scores(p_challenge_id uuid)
returns table (game_id bigint, game_order integer, from_rating smallint, to_rating smallint)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id, g.n::integer,
         case when fi.practice then fi.rating else fr.rating end,
         case when ti.practice then ti.rating else tr.rating end
    from public.rate_rush_challenges c
    cross join lateral unnest(c.game_ids) with ordinality as g(id, n)
    left join public.rate_rush_round_items fi on fi.round_id = c.from_round and fi.game_id = g.id
    left join lateral (
      select i.practice, i.rating
        from public.rate_rush_round_items i
        join public.rate_rush_rounds r on r.id = i.round_id
       where r.user_id = c.to_user and r.kind = 'challenge' and r.challenge_id = c.id and i.game_id = g.id
    ) ti on true
    left join public.game_ratings fr on fr.user_id = c.from_user and fr.game_id = g.id
    left join public.game_ratings tr on tr.user_id = c.to_user and tr.game_id = g.id
   where c.id = p_challenge_id
     and (select auth.uid()) in (c.from_user, c.to_user)
     and not (c.from_user = any ((select private.hidden_user_ids())::uuid[]))
     and not (c.to_user = any ((select private.hidden_user_ids())::uuid[]))
   order by g.n;
$$;

-- ---- 6. community game results: the creator's / a friend's practice score counts ------------------
create or replace function public.rate_rush_list_results(p_list_id uuid)
returns table (
  game_id        bigint,
  game_order     integer,
  my_outcome     text,
  my_rating      smallint,
  players        integer,
  average        numeric,
  spread         numeric,
  creator_rating smallint
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_me uuid := auth.uid();
  v_ids bigint[];
  v_owner uuid;
begin
  v_ids := private.rate_rush_list_game_ids(p_list_id);
  if v_ids is null then
    return;
  end if;
  select l.user_id into v_owner from public.lists l where l.id = p_list_id;
  return query
  with list_games as (
    select t.id, t.n::integer as n from unnest(v_ids) with ordinality as t(id, n)
  ),
  answers as (
    select r.user_id, i.game_id, i.outcome, i.rating, i.answered_at
      from public.rate_rush_round_items i
      join public.rate_rush_rounds r on r.id = i.round_id
     where r.kind = 'list' and r.list_id = p_list_id
  ),
  mine as (
    select distinct on (a.game_id) a.game_id, a.outcome, a.rating
      from answers a
     where a.user_id = v_me
     order by a.game_id, a.answered_at desc
  ),
  totals as (
    select a.game_id,
           count(distinct a.user_id)::integer as players,
           round(avg(a.rating), 1) as average,
           round(stddev_pop(a.rating), 1) as spread
      from answers a
     where a.rating is not null
     group by a.game_id
  )
  select g.id, g.n, m.outcome, m.rating,
         case when m.game_id is not null then coalesce(t.players, 0) end,
         case when m.game_id is not null then t.average end,
         case when m.game_id is not null then t.spread end,
         case when m.game_id is not null and v_owner <> v_me then (case when ci.practice then ci.rating else cr.rating end) end
    from list_games g
    left join mine m on m.game_id = g.id
    left join totals t on t.game_id = g.id
    left join public.game_ratings cr on cr.user_id = v_owner and cr.game_id = g.id
    left join lateral (
             select i.practice, i.rating
               from public.rate_rush_round_items i
               join public.rate_rush_rounds r on r.id = i.round_id
              where r.user_id = v_owner and r.kind = 'list' and r.list_id = p_list_id and i.game_id = g.id
              order by i.answered_at desc
              limit 1) ci on true
   order by g.n;
end;
$$;

create or replace function public.rate_rush_list_people(p_list_id uuid)
returns table (
  user_id    uuid,
  username   text,
  avatar_url text,
  is_creator boolean,
  game_id    bigint,
  rating     smallint
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_me uuid := auth.uid();
  v_ids bigint[];
begin
  v_ids := private.rate_rush_list_game_ids(p_list_id);
  if v_ids is null then
    return;
  end if;
  return query
  with answered as (
    select distinct i.game_id
      from public.rate_rush_round_items i
      join public.rate_rush_rounds r on r.id = i.round_id
     where r.user_id = v_me and r.kind = 'list' and r.list_id = p_list_id and i.game_id = any (v_ids)
  ),
  friends as (
    select case when f.user_id = v_me then f.friend_id else f.user_id end as id
      from public.friendships f
     where f.status = 'accepted' and v_me in (f.user_id, f.friend_id)
  ),
  people as (
    select x.id, bool_or(x.is_creator) as is_creator
      from (
        select l.user_id as id, true as is_creator from public.lists l where l.id = p_list_id
        union all
        select distinct r.user_id, false
          from public.rate_rush_rounds r
         where r.kind = 'list' and r.list_id = p_list_id and r.user_id in (select fr.id from friends fr)
      ) x
     where x.id <> v_me
       and not (x.id = any ((select private.hidden_user_ids())::uuid[]))
     group by x.id
  )
  select pp.id, pr.username, pr.avatar_url, pp.is_creator, s.game_id, s.rating
    from people pp
    join public.profiles pr on pr.id = pp.id
    cross join lateral (
      select a.game_id, case when li.practice then li.rating else q.rating end as rating
        from answered a
        left join public.game_ratings q on q.user_id = pp.id and q.game_id = a.game_id
        left join lateral (
                 select i.practice, i.rating
                   from public.rate_rush_round_items i
                   join public.rate_rush_rounds r on r.id = i.round_id
                  where r.user_id = pp.id and r.kind = 'list' and r.list_id = p_list_id and i.game_id = a.game_id
                  order by i.answered_at desc
                  limit 1) li on true
    ) s
   where s.rating is not null
   order by pp.is_creator desc, pr.username, s.game_id;
end;
$$;

-- ---- 7. badges: Harsh Critic / Softie read practice scores too ------------------------------------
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

  -- Harsh Critic / Softie: your current scores against the crowd. A game's
  -- score is its latest practice answer when that was practice (000059),
  -- else your saved rating.
  with latest as (
    select distinct on (i.game_id) i.game_id, i.practice, i.rating, i.answered_at
      from public.rate_rush_round_items i
     where i.user_id = v_user and i.outcome in ('rated', 'kept')
     order by i.game_id, i.answered_at desc
  ),
  recent as (
    select l.* from latest l order by l.answered_at desc limit 100
  ),
  scores as (
    select r.game_id, case when r.practice then r.rating else q.rating end as score
      from recent r
      left join public.game_ratings q on q.user_id = v_user and q.game_id = r.game_id
  )
  select count(*)::integer, avg(s.score - c.crowd)
    into v_n, v_gap
    from scores s
    join public.rate_rush_crowd(array(select r.game_id from recent r)) c on c.game_id = s.game_id
   where c.crowd is not null and s.score is not null;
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

-- ---- grants ----------------------------------------------------------------------------------------
revoke execute on function public.rate_rush_start(text) from public, anon;
grant execute on function public.rate_rush_start(text) to authenticated;
revoke execute on function public.rate_rush_start_theme(text, text) from public, anon;
grant execute on function public.rate_rush_start_theme(text, text) to authenticated;
revoke execute on function public.rate_rush_answer(uuid, bigint, text, smallint, public.rating_scale, text, bigint) from public, anon;
grant execute on function public.rate_rush_answer(uuid, bigint, text, smallint, public.rating_scale, text, bigint) to authenticated;
revoke execute on function public.rate_rush_undo(uuid) from public, anon;
grant execute on function public.rate_rush_undo(uuid) to authenticated;
revoke execute on function public.rate_rush_challenge_scores(uuid) from public, anon;
grant execute on function public.rate_rush_challenge_scores(uuid) to authenticated;
revoke execute on function public.rate_rush_list_results(uuid) from public, anon;
grant execute on function public.rate_rush_list_results(uuid) to authenticated;
revoke execute on function public.rate_rush_list_people(uuid) from public, anon;
grant execute on function public.rate_rush_list_people(uuid) to authenticated;
revoke all on function private.rate_rush_award_badges() from public, anon, authenticated;
