-- =============================================================================
-- gamer_cred — 000057 Rate Rush, phase 3: community games (2026-12-07)
--
-- Any list of up to 100 games is a Rate Rush game ("▶ Play in Rate Rush"),
-- smart lists too (the generation Top 50s). There is no second list system.
--
-- 1. lists.rate_rush_game: the game the creator picked (Star / Tier / Score
--    Rush). Null plays as Star Rush.
-- 2. private.rate_rush_list_game_ids: a list's games in order (a smart list's
--    from its saved result), for a player who can see the list.
-- 3. Rounds of kind 'list' (list_id): 10 cards at a time. Each new round deals
--    the next games you haven't answered in this list, so progress carries
--    over. Games you've rated can be kept (the 'kept' answer, 000056).
-- 4. rate_rush_list_sends: send a public list to friends. It waits in their
--    Play hub and Home card until they've played every game, or decline.
-- 5. rate_rush_list_posts: the creator's opt-in feed post ("made a Rate Rush
--    game"), in the Community and Friends feeds, with an optional caption
--    (word filter, ⚑ Report target 'rush_post', blocked players hidden,
--    5 an hour). Public lists only.
-- 6. rate_rush_community_games: Play → Community games (New / Popular /
--    search): public lists of 5–100 games.
-- 7. rate_rush_list_info / _results / _people: your progress; totals for
--    everyone (players, average, spread); side by side with the creator and
--    your friends. A game's numbers show only once you've answered it, and
--    strangers are only ever counted, never named.
-- =============================================================================

-- ---- 1. the list setting -----------------------------------------------------------------------
alter table public.lists
  add column if not exists rate_rush_game text
  constraint lists_rate_rush_game_check check (rate_rush_game is null or rate_rush_game in ('stars', 'tier', 'numeric'));

-- ---- 2. a list's games -------------------------------------------------------------------------
-- Null when the list doesn't exist, is someone else's private list, or its
-- owner is blocked (either way). Lists hold up to 250 games, smart lists 500;
-- Rate Rush plays lists of up to 100.
create or replace function private.rate_rush_list_game_ids(p_list_id uuid)
returns bigint[]
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_list public.lists;
  v_result jsonb;
begin
  select * into v_list from public.lists l
   where l.id = p_list_id
     and (l.is_public or l.user_id = (select auth.uid()))
     and not (l.user_id = any ((select private.hidden_user_ids())::uuid[]));
  if not found then
    return null;
  end if;
  if v_list.smart_rule is not null then
    select c.result into v_result from public.smart_list_cache c where c.list_id = p_list_id;
    if v_result is null then
      v_result := public.smart_list_refresh(p_list_id);
    end if;
    return array(
      select (e.g ->> 'gameId')::bigint
        from jsonb_array_elements(coalesce(v_result -> 'games', '[]'::jsonb)) with ordinality as e(g, n)
       order by e.n);
  end if;
  return array(select i.game_id from public.list_items i where i.list_id = p_list_id order by i.position, i.game_id);
end;
$$;

revoke all on function private.rate_rush_list_game_ids(uuid) from public, anon;
grant execute on function private.rate_rush_list_game_ids(uuid) to authenticated;

-- ---- 3. list rounds ----------------------------------------------------------------------------
alter table public.rate_rush_rounds
  add column if not exists list_id uuid references public.lists (id) on delete cascade;

alter table public.rate_rush_rounds drop constraint if exists rate_rush_rounds_kind_check;
alter table public.rate_rush_rounds add constraint rate_rush_rounds_kind_check
  check (kind in ('quick', 'daily', 'theme', 'challenge', 'list'));
alter table public.rate_rush_rounds drop constraint if exists rate_rush_rounds_kind_fields;
alter table public.rate_rush_rounds add constraint rate_rush_rounds_kind_fields check (
  (kind = 'theme') = (theme is not null)
  and (kind = 'daily') = (daily_day is not null)
  and (kind = 'challenge') = (challenge_id is not null)
  and (kind = 'list') = (list_id is not null)
);

-- One unfinished round per list; the list's players and your progress.
create unique index if not exists uq_rate_rush_rounds_open_list on public.rate_rush_rounds (user_id, list_id)
  where finished_at is null and kind = 'list';
create index if not exists idx_rate_rush_rounds_list on public.rate_rush_rounds (list_id, user_id) where list_id is not null;

-- As 000056, plus list rounds: the list's game, and its next 10 games you
-- haven't answered yet (in list order).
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
    elsif new.kind = 'list' then
      v_ids := private.rate_rush_list_game_ids(new.list_id);
      if v_ids is null then
        raise exception 'This list is private or has gone.' using errcode = 'RR004';
      end if;
      if cardinality(v_ids) > 100 then
        raise exception 'Lists with more than 100 games can''t be played in Rate Rush.' using errcode = 'RR009';
      end if;
      select coalesce(l.rate_rush_game, 'stars') into v_game from public.lists l where l.id = new.list_id;
      new.game := v_game;
      new.game_ids := array(
        select t.id
          from unnest(v_ids) with ordinality as t(id, n)
         where not exists (
           select 1
             from public.rate_rush_round_items i
             join public.rate_rush_rounds r on r.id = i.round_id
            where r.user_id = new.user_id and r.kind = 'list' and r.list_id = new.list_id and i.game_id = t.id)
         order by t.n
         limit 10);
      if cardinality(new.game_ids) = 0 then
        raise exception 'You''ve played every game in this list.' using errcode = 'RR008';
      end if;
    end if;
  else
    new.user_id := old.user_id;
    new.game := old.game;
    new.game_ids := old.game_ids;
    new.kind := old.kind;
    new.theme := old.theme;
    new.daily_day := old.daily_day;
    new.challenge_id := old.challenge_id;
    new.list_id := old.list_id;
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

-- Your unfinished round for this list, or the next 10 games. Null when you've
-- answered every game in it.
create or replace function public.rate_rush_start_list(p_list_id uuid)
returns public.rate_rush_rounds
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_round public.rate_rush_rounds;
begin
  if v_me is null then
    raise exception 'Sign in to play.' using errcode = '28000';
  end if;
  select * into v_round from public.rate_rush_rounds r
   where r.user_id = v_me and r.kind = 'list' and r.list_id = p_list_id and r.finished_at is null;
  if found then
    return v_round;
  end if;
  begin
    -- The stamp trigger deals the games and sets the list's game.
    insert into public.rate_rush_rounds (user_id, game, game_ids, kind, list_id)
    values (v_me, 'stars', '{}', 'list', p_list_id)
    returning * into v_round;
  exception when sqlstate 'RR008' then
    return null;
  end;
  return v_round;
end;
$$;

-- ---- 4. send to friends ------------------------------------------------------------------------
create table if not exists public.rate_rush_list_sends (
  id         uuid primary key default gen_random_uuid(),
  list_id    uuid not null references public.lists (id) on delete cascade,
  from_user  uuid not null references public.profiles (id) on delete cascade,
  to_user    uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint rate_rush_list_sends_not_self check (from_user <> to_user),
  constraint rate_rush_list_sends_once unique (list_id, from_user, to_user)
);

comment on table public.rate_rush_list_sends is
  'Rate Rush community games sent to friends (000057). Visible to the two players.';

create index if not exists idx_rate_rush_list_sends_to on public.rate_rush_list_sends (to_user, created_at desc);
create index if not exists idx_rate_rush_list_sends_from on public.rate_rush_list_sends (from_user, created_at desc);

alter table public.rate_rush_list_sends enable row level security;

drop policy if exists "rate_rush_list_sends: players read" on public.rate_rush_list_sends;
create policy "rate_rush_list_sends: players read" on public.rate_rush_list_sends
  for select to authenticated using ((select auth.uid()) in (from_user, to_user));
drop policy if exists "rate_rush_list_sends: hide blocked" on public.rate_rush_list_sends;
create policy "rate_rush_list_sends: hide blocked" on public.rate_rush_list_sends as restrictive
  for select to authenticated using (
    not (from_user = any ((select private.hidden_user_ids())::uuid[]))
    and not (to_user = any ((select private.hidden_user_ids())::uuid[]))
  );
-- Public lists only, to accepted friends only.
drop policy if exists "rate_rush_list_sends: send to friends" on public.rate_rush_list_sends;
create policy "rate_rush_list_sends: send to friends" on public.rate_rush_list_sends
  for insert to authenticated with check (
    (select auth.uid()) = from_user
    and exists (
      select 1 from public.friendships f
       where f.status = 'accepted'
         and ((f.user_id = from_user and f.friend_id = to_user) or (f.user_id = to_user and f.friend_id = from_user))
    )
    and exists (select 1 from public.lists l where l.id = list_id and l.is_public)
  );
-- Either player can drop it (decline / cancel).
drop policy if exists "rate_rush_list_sends: players delete" on public.rate_rush_list_sends;
create policy "rate_rush_list_sends: players delete" on public.rate_rush_list_sends
  for delete to authenticated using ((select auth.uid()) in (from_user, to_user));
drop policy if exists "rate_rush_list_sends: members insert" on public.rate_rush_list_sends;
create policy "rate_rush_list_sends: members insert" on public.rate_rush_list_sends as restrictive
  for insert to authenticated with check (not (select public.is_guest()));
drop policy if exists "rate_rush_list_sends: members delete" on public.rate_rush_list_sends;
create policy "rate_rush_list_sends: members delete" on public.rate_rush_list_sends as restrictive
  for delete to authenticated using (not (select public.is_guest()));

drop trigger if exists rate_rush_list_sends_stamp on public.rate_rush_list_sends;
create trigger rate_rush_list_sends_stamp before insert on public.rate_rush_list_sends
  for each row execute function public.stamp_created();

drop trigger if exists rate_rush_list_sends_hourly_limit on public.rate_rush_list_sends;
create trigger rate_rush_list_sends_hourly_limit before insert on public.rate_rush_list_sends
  for each row execute function private.hourly_insert_limit(
    'from_user', 'rate_rush_list_send', '60', 'You''ve sent a lot of games this hour. Try again in a bit.');

-- Send a public, playable list to friends (others are skipped). Returns how
-- many were sent; a friend you already sent it to is skipped.
create or replace function public.rate_rush_send_list(p_list_id uuid, p_friend_ids uuid[])
returns integer
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_ids bigint[];
  v_count integer;
begin
  if coalesce(cardinality(p_friend_ids), 0) = 0 then
    return 0;
  end if;
  if cardinality(p_friend_ids) > 20 then
    raise exception 'Pick up to 20 friends at a time.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.lists l where l.id = p_list_id and l.is_public) then
    raise exception 'Only public lists can be sent. Make the list public first.' using errcode = 'RR010';
  end if;
  v_ids := private.rate_rush_list_game_ids(p_list_id);
  if coalesce(cardinality(v_ids), 0) not between 1 and 100 then
    raise exception 'Lists of 1 to 100 games can be played in Rate Rush.' using errcode = 'RR009';
  end if;

  insert into public.rate_rush_list_sends (list_id, from_user, to_user)
  select p_list_id, v_me, f.id
    from (select distinct unnest(p_friend_ids) as id) f
   where f.id <> v_me
     and exists (
       select 1 from public.friendships x
        where x.status = 'accepted'
          and ((x.user_id = v_me and x.friend_id = f.id) or (x.user_id = f.id and x.friend_id = v_me))
     )
  on conflict on constraint rate_rush_list_sends_once do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Games sent to you and by you, with the list and the receiver's progress
-- (answered of game_count). A received one waits until answered = game_count.
create or replace function public.rate_rush_my_list_sends()
returns table (
  id               uuid,
  direction        text,
  other_id         uuid,
  other_username   text,
  other_avatar_url text,
  list_id          uuid,
  list_title       text,
  game             text,
  game_count       integer,
  answered         integer,
  created_at       timestamptz
)
language sql
volatile
security definer
set search_path = ''
as $$
  select s.id,
         case when s.to_user = (select auth.uid()) then 'received' else 'sent' end,
         p.id, p.username, p.avatar_url,
         l.id, l.title, coalesce(l.rate_rush_game, 'stars'),
         cardinality(g.ids),
         (select count(distinct i.game_id)::integer
            from public.rate_rush_round_items i
            join public.rate_rush_rounds r on r.id = i.round_id
           where r.user_id = s.to_user and r.kind = 'list' and r.list_id = s.list_id and i.game_id = any (g.ids)),
         s.created_at
    from (
      select x.* from public.rate_rush_list_sends x
       where (select auth.uid()) in (x.from_user, x.to_user)
       order by x.created_at desc
       limit 100
    ) s
    join public.lists l on l.id = s.list_id
    join public.profiles p on p.id = case when s.to_user = (select auth.uid()) then s.from_user else s.to_user end
    cross join lateral (select private.rate_rush_list_game_ids(l.id) as ids) g
   where g.ids is not null
     and not (p.id = any ((select private.hidden_user_ids())::uuid[]))
   order by s.created_at desc;
$$;

-- ---- 5. feed posts -----------------------------------------------------------------------------
alter type public.report_target add value if not exists 'rush_post';

create table if not exists public.rate_rush_list_posts (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  -- One post per list (take it down to post it again).
  list_id    uuid not null unique references public.lists (id) on delete cascade,
  caption    text check (caption is null or char_length(caption) between 1 and 140),
  created_at timestamptz not null default now()
);

comment on table public.rate_rush_list_posts is
  'Rate Rush community games posted to the feeds by their creator (000057). Caption is public text (filtered, reportable).';

create index if not exists idx_rate_rush_list_posts_created on public.rate_rush_list_posts (created_at desc);
create index if not exists idx_rate_rush_list_posts_user_created on public.rate_rush_list_posts (user_id, created_at desc);

alter table public.rate_rush_list_posts enable row level security;

-- Readable while the list is (a list made private takes its post with it).
drop policy if exists "rate_rush_list_posts: read with the list" on public.rate_rush_list_posts;
create policy "rate_rush_list_posts: read with the list" on public.rate_rush_list_posts
  for select to authenticated using (
    exists (select 1 from public.lists l where l.id = list_id and (l.is_public or l.user_id = (select auth.uid())))
  );
drop policy if exists "rate_rush_list_posts: hide blocked" on public.rate_rush_list_posts;
create policy "rate_rush_list_posts: hide blocked" on public.rate_rush_list_posts as restrictive
  for select to authenticated using (not (user_id = any ((select private.hidden_user_ids())::uuid[])));
drop policy if exists "rate_rush_list_posts: creator posts a public list" on public.rate_rush_list_posts;
create policy "rate_rush_list_posts: creator posts a public list" on public.rate_rush_list_posts
  for insert to authenticated with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.lists l where l.id = list_id and l.user_id = (select auth.uid()) and l.is_public)
  );
drop policy if exists "rate_rush_list_posts: owner delete" on public.rate_rush_list_posts;
create policy "rate_rush_list_posts: owner delete" on public.rate_rush_list_posts
  for delete to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "rate_rush_list_posts: members insert" on public.rate_rush_list_posts;
create policy "rate_rush_list_posts: members insert" on public.rate_rush_list_posts as restrictive
  for insert to authenticated with check (not (select public.is_guest()));
drop policy if exists "rate_rush_list_posts: members delete" on public.rate_rush_list_posts;
create policy "rate_rush_list_posts: members delete" on public.rate_rush_list_posts as restrictive
  for delete to authenticated using (not (select public.is_guest()));

-- The list must be playable; a blank caption is no caption.
create or replace function public.rate_rush_list_posts_stamp()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_ids bigint[];
begin
  new.caption := nullif(btrim(new.caption), '');
  new.created_at := now();
  v_ids := private.rate_rush_list_game_ids(new.list_id);
  if coalesce(cardinality(v_ids), 0) not between 1 and 100 then
    raise exception 'Lists of 1 to 100 games can be posted as Rate Rush games.' using errcode = 'RR009';
  end if;
  return new;
end;
$$;

drop trigger if exists rate_rush_list_posts_stamp on public.rate_rush_list_posts;
create trigger rate_rush_list_posts_stamp before insert on public.rate_rush_list_posts
  for each row execute function public.rate_rush_list_posts_stamp();

drop trigger if exists rate_rush_list_posts_reject_objectionable on public.rate_rush_list_posts;
create trigger rate_rush_list_posts_reject_objectionable before insert or update of caption on public.rate_rush_list_posts
  for each row execute function public.reject_objectionable('caption');

drop trigger if exists rate_rush_list_posts_hourly_limit on public.rate_rush_list_posts;
create trigger rate_rush_list_posts_hourly_limit before insert on public.rate_rush_list_posts
  for each row execute function private.hourly_insert_limit(
    'user_id', 'rate_rush_list_post', '5', 'You''ve posted a lot of games this hour. Try again in a bit.');

-- ---- reports: 'rush_post' (same as 000043, plus posts) -------------------------------------------
create or replace function public.content_reports_set_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
begin
  case new.target_type::text
    when 'review' then
      select r.user_id into v_owner from public.reviews r where r.id = private.try_uuid(new.target_id) and r.status = 'published';
    when 'list' then
      select l.user_id into v_owner from public.lists l where l.id = private.try_uuid(new.target_id);
    when 'user' then
      select p.id into v_owner from public.profiles p where p.id = private.try_uuid(new.target_id);
    when 'rating' then
      -- target_id is the game; the rating must really be this player's.
      select q.user_id into v_owner from public.game_ratings q
       where q.game_id = private.try_bigint(new.target_id) and q.user_id = new.target_user_id;
    when 'comment' then
      select c.user_id into v_owner from public.review_comments c where c.id = private.try_uuid(new.target_id);
    when 'rush_post' then
      select q.user_id into v_owner from public.rate_rush_list_posts q where q.id = private.try_uuid(new.target_id);
  end case;
  if v_owner is null then
    raise exception 'That content no longer exists.' using errcode = 'SF007';
  end if;
  new.target_user_id := v_owner;
  return new;
end;
$$;

drop function if exists public.admin_reports(public.report_status, integer);
create function public.admin_reports(p_status public.report_status default 'open', p_limit integer default 100)
returns table (
  id uuid,
  created_at timestamptz,
  target_type public.report_target,
  target_id text,
  target_user_id uuid,
  target_username text,
  reporter_username text,
  reason public.report_reason,
  details text,
  preview text,
  content_exists boolean,
  status public.report_status,
  open_reports_on_target integer,
  context_id text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select public.is_app_admin()) then
    raise exception 'Only app admins can review reports.' using errcode = 'LS001';
  end if;
  return query
  select r.id, r.created_at, r.target_type, r.target_id, r.target_user_id,
         tu.username, ru.username, r.reason, r.details,
         case r.target_type::text
           when 'review' then (select left(coalesce(v.content, '(score only)'), 400) from public.reviews v where v.id = private.try_uuid(r.target_id))
           when 'list' then (select l.title || coalesce(' — ' || left(l.description, 300), '') from public.lists l where l.id = private.try_uuid(r.target_id))
           when 'rating' then (select 'Rated game #' || q.game_id || ': ' || q.rating || '/100' from public.game_ratings q
                               where q.user_id = r.target_user_id and q.game_id = private.try_bigint(r.target_id))
           when 'comment' then (select left(c.content, 400) from public.review_comments c where c.id = private.try_uuid(r.target_id))
           when 'rush_post' then (select 'Rate Rush game: ' || l.title || coalesce(' — ' || q.caption, '')
                                    from public.rate_rush_list_posts q join public.lists l on l.id = q.list_id
                                   where q.id = private.try_uuid(r.target_id))
           when 'user' then tu.username
         end,
         case r.target_type::text
           when 'review' then exists (select 1 from public.reviews v where v.id = private.try_uuid(r.target_id))
           when 'list' then exists (select 1 from public.lists l where l.id = private.try_uuid(r.target_id))
           when 'rating' then exists (select 1 from public.game_ratings q where q.user_id = r.target_user_id and q.game_id = private.try_bigint(r.target_id))
           when 'comment' then exists (select 1 from public.review_comments c where c.id = private.try_uuid(r.target_id))
           when 'rush_post' then exists (select 1 from public.rate_rush_list_posts q where q.id = private.try_uuid(r.target_id))
           when 'user' then tu.id is not null
         end,
         r.status,
         (select count(*)::integer from public.content_reports o
           where o.target_type = r.target_type and o.target_id = r.target_id
             and o.target_user_id = r.target_user_id and o.status = 'open'),
         case r.target_type::text
           when 'comment' then (select c.review_id::text from public.review_comments c where c.id = private.try_uuid(r.target_id))
           when 'rush_post' then (select q.list_id::text from public.rate_rush_list_posts q where q.id = private.try_uuid(r.target_id))
         end
  from public.content_reports r
  left join public.profiles tu on tu.id = r.target_user_id
  left join public.profiles ru on ru.id = r.reporter_id
  where r.status = p_status
  order by r.created_at asc
  limit least(greatest(coalesce(p_limit, 100), 1), 500);
end;
$$;

revoke execute on function public.admin_reports(public.report_status, integer) from public, anon;
grant execute on function public.admin_reports(public.report_status, integer) to authenticated;

-- Removing a post takes down the post (the list stays; report the list for that).
create or replace function public.admin_resolve_reports(
  p_target_type public.report_target,
  p_target_id text,
  p_target_user uuid,
  p_remove boolean,
  p_note text default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if not public.is_app_admin() then
    raise exception 'Only app admins can resolve reports.' using errcode = 'LS001';
  end if;
  if p_remove then
    case p_target_type::text
      when 'review' then delete from public.reviews where id = private.try_uuid(p_target_id);
      when 'list' then delete from public.lists where id = private.try_uuid(p_target_id);
      when 'rating' then
        -- A published review needs its score: removing the rating removes that review too.
        delete from public.reviews where user_id = p_target_user and game_id = private.try_bigint(p_target_id);
        delete from public.game_ratings where user_id = p_target_user and game_id = private.try_bigint(p_target_id);
      when 'comment' then delete from public.review_comments where id = private.try_uuid(p_target_id);
      when 'rush_post' then delete from public.rate_rush_list_posts where id = private.try_uuid(p_target_id);
      when 'user' then
        raise exception 'Remove users with the account function (it deletes the sign-in too).' using errcode = 'SF004';
    end case;
  end if;
  update public.content_reports
     set status = case when p_remove then 'actioned'::public.report_status else 'dismissed'::public.report_status end,
         resolved_at = now(), resolved_by = auth.uid(), resolution_note = p_note
   where target_type = p_target_type and target_id = p_target_id and status = 'open'
     -- A rating report is about one player's rating of the game, not every rating of it.
     and (p_target_type::text <> 'rating' or target_user_id = p_target_user);
  get diagnostics v_count = row_count;
  perform public.log_admin_action(
    case when p_remove then 'reports.remove' else 'reports.dismiss' end,
    p_target_type::text, p_target_id,
    jsonb_build_object('targetUser', p_target_user, 'reports', v_count, 'note', p_note));
  return v_count;
end;
$$;

-- ---- 6. Play → Community games --------------------------------------------------------------------
-- Public lists of 5–100 games. 'new': newest post (or list); 'popular': most
-- players. p_search matches the title.
create or replace function public.rate_rush_community_games(
  p_sort text default 'new',
  p_search text default null,
  p_limit integer default 30,
  p_offset integer default 0
)
returns table (
  list_id          uuid,
  title            text,
  owner_id         uuid,
  owner_username   text,
  owner_avatar_url text,
  game             text,
  game_count       integer,
  players          integer,
  preview_game_ids bigint[],
  posted_at        timestamptz,
  created_at       timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_term text := nullif(btrim(coalesce(p_search, '')), '');
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in to play.' using errcode = '28000';
  end if;
  return query
  with candidates as (
    select l.id, l.title, l.user_id, l.rate_rush_game, l.smart_rule, l.created_at, q.created_at as posted_at
      from public.lists l
      left join public.rate_rush_list_posts q on q.list_id = l.id
     where l.is_public
       and not (l.user_id = any ((select private.hidden_user_ids())::uuid[]))
       and (v_term is null
            or l.title ilike '%' || replace(replace(replace(left(v_term, 80), '\', '\\'), '%', '\%'), '_', '\_') || '%')
  ),
  sized as (
    select c.*,
           case when c.smart_rule is null
                then array(select i.game_id from public.list_items i where i.list_id = c.id order by i.position, i.game_id)
                else array(select (e.g ->> 'gameId')::bigint
                             from public.smart_list_cache sc
                             cross join lateral jsonb_array_elements(coalesce(sc.result -> 'games', '[]'::jsonb)) with ordinality as e(g, n)
                            where sc.list_id = c.id
                            order by e.n)
           end as ids
      from candidates c
  ),
  playable as (
    select s.* from sized s where cardinality(s.ids) between 5 and 100
  ),
  plays as (
    select r.list_id, count(distinct r.user_id)::integer as players
      from public.rate_rush_rounds r
     where r.kind = 'list' and r.list_id in (select p.id from playable p)
     group by r.list_id
  )
  select p.id, p.title, p.user_id, pr.username, pr.avatar_url,
         coalesce(p.rate_rush_game, 'stars'), cardinality(p.ids), coalesce(pl.players, 0),
         p.ids[1:4], p.posted_at, p.created_at
    from playable p
    join public.profiles pr on pr.id = p.user_id
    left join plays pl on pl.list_id = p.id
   order by case when p_sort = 'popular' then coalesce(pl.players, 0) end desc nulls last,
            coalesce(p.posted_at, p.created_at) desc, p.id
   limit least(greatest(coalesce(p_limit, 30), 1), 50)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

-- ---- 7. progress, results, side by side ---------------------------------------------------------------
-- For the list page: the game, size, whether it can be played, your progress
-- and how many players have played it. No row when you can't see the list.
create or replace function public.rate_rush_list_info(p_list_id uuid)
returns table (
  game          text,
  game_count    integer,
  playable      boolean,
  answered      integer,
  open_round_id uuid,
  players       integer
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
    select coalesce(l.rate_rush_game, 'stars'),
           cardinality(v_ids),
           cardinality(v_ids) between 1 and 100,
           (select count(distinct i.game_id)::integer
              from public.rate_rush_round_items i
              join public.rate_rush_rounds r on r.id = i.round_id
             where r.user_id = v_me and r.kind = 'list' and r.list_id = p_list_id and i.game_id = any (v_ids)),
           (select r.id from public.rate_rush_rounds r
             where r.user_id = v_me and r.kind = 'list' and r.list_id = p_list_id and r.finished_at is null),
           (select count(distinct r.user_id)::integer from public.rate_rush_rounds r where r.kind = 'list' and r.list_id = p_list_id)
      from public.lists l
     where l.id = p_list_id;
end;
$$;

-- Every game of the list in order, with your answer and, once you've answered
-- it: how many players rated it here, their average and spread (1–100), and
-- the creator's score.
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
         case when m.game_id is not null and v_owner <> v_me then cr.rating end
    from list_games g
    left join mine m on m.game_id = g.id
    left join totals t on t.game_id = g.id
    left join public.game_ratings cr on cr.user_id = v_owner and cr.game_id = g.id
   order by g.n;
end;
$$;

-- Side by side: the creator and your friends who've played this list, with
-- their scores for the games you've answered. Strangers are never listed.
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
  select pp.id, pr.username, pr.avatar_url, pp.is_creator, q.game_id, q.rating
    from people pp
    join public.profiles pr on pr.id = pp.id
    join public.game_ratings q on q.user_id = pp.id and q.game_id in (select a.game_id from answered a)
   order by pp.is_creator desc, pr.username, q.game_id;
end;
$$;

-- ---- the Play menu and Home card (000056 + community games waiting) ---------------------------
drop function if exists public.rate_rush_status();
create function public.rate_rush_status()
returns table (
  day                date,
  daily_size         integer,
  daily_round_id     uuid,
  daily_game         text,
  daily_answered     integer,
  daily_finished     boolean,
  guessed            integer,
  guess_points       integer,
  challenges_waiting integer,
  list_sends_waiting integer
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
           (select count(*)::integer from public.rate_rush_challenges c where c.to_user = v_me and c.played_at is null),
           (select count(*)::integer from public.rate_rush_my_list_sends() s
             where s.direction = 'received' and s.answered < s.game_count)
      from (select 1) one
      left join public.rate_rush_rounds r on r.user_id = v_me and r.kind = 'daily' and r.daily_day = v_today;
end;
$$;

-- ---- the feed (000056 + community game posts and their list) ------------------------------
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
  game_ids bigint[],
  list_id uuid,
  list_title text,
  list_game_count integer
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
             null::bigint[] as game_ids,
             null::uuid as list_id,
             null::text as list_title,
             null::integer as list_game_count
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
             null::bigint[],
             null::uuid,
             null::text,
             null::integer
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
           null::bigint[] as game_ids,
           null::uuid as list_id,
           null::text as list_title,
           null::integer as list_game_count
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
           null::bigint[] as game_ids,
           null::uuid as list_id,
           null::text as list_title,
           null::integer as list_game_count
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
           null::bigint[] as game_ids,
           null::uuid as list_id,
           null::text as list_title,
           null::integer as list_game_count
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
           s.game_ids,
           null::uuid as list_id,
           null::text as list_title,
           null::integer as list_game_count
    from public.rate_rush_shares s, params
    where p_scope = 'friends'
      and s.user_id in (select id from friends)
      and cardinality(s.game_ids) > 0
      and (p_before is null
           or (s.created_at, 'rate_rush:' || s.id::text) < (p_before, params.before_key))
    order by 3 desc, 1 desc
    limit (select lim from params)
  ),
  -- Community games posted by their creator (000057): everyone's in Community, friends' in Friends.
  rate_rush_list_items as (
    select 'rush_post:' || x.id::text as item_key,
           'rate_rush_list'::text as kind,
           x.created_at as occurred_at,
           x.user_id as actor_id,
           g.ids[1] as game_id,
           null::uuid as review_id,
           null::smallint as rating,
           null::public.rating_scale as rating_input_scale,
           null::text as rating_input,
           x.caption as excerpt,
           null::smallint as slot_index,
           null::smallint as preliminary_score,
           null::public.rating_scale as preliminary_input_scale,
           null::text as preliminary_input,
           false as is_replay,
           false as has_spoilers,
           g.ids[1:4] as game_ids,
           x.list_id,
           x.title as list_title,
           cardinality(g.ids) as list_game_count
    from (
      select q.id, q.user_id, q.list_id, q.caption, q.created_at, l.title
        from public.rate_rush_list_posts q
        join public.lists l on l.id = q.list_id, params
       where (p_scope = 'community' or (p_scope = 'friends' and q.user_id in (select id from friends)))
         and (p_before is null
              or (q.created_at, 'rush_post:' || q.id::text) < (p_before, params.before_key))
       order by q.created_at desc, 'rush_post:' || q.id::text desc
       limit (select lim from params)
    ) x
    cross join lateral (select private.rate_rush_list_game_ids(x.list_id) as ids) g
    where cardinality(g.ids) > 0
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
    union all
    select * from rate_rush_list_items
  )
  select m.item_key, m.kind, m.occurred_at, m.actor_id,
         p.username, p.avatar_url,
         m.game_id, m.review_id, m.rating, m.rating_input_scale, m.rating_input,
         m.excerpt, m.slot_index, m.preliminary_score, m.preliminary_input_scale, m.preliminary_input,
         m.is_replay, m.has_spoilers, m.game_ids,
         m.list_id, m.list_title, m.list_game_count
  from merged m
  join public.profiles p on p.id = m.actor_id
  order by m.occurred_at desc, m.item_key desc
  limit (select lim from params);
$$;

grant execute on function public.activity_feed(text, timestamptz, text, integer) to authenticated;
revoke execute on function public.activity_feed(text, timestamptz, text, integer) from public, anon;

-- ---- grants --------------------------------------------------------------------------------------
revoke execute on function public.rate_rush_start_list(uuid) from public, anon;
grant execute on function public.rate_rush_start_list(uuid) to authenticated;
revoke execute on function public.rate_rush_send_list(uuid, uuid[]) from public, anon;
grant execute on function public.rate_rush_send_list(uuid, uuid[]) to authenticated;
revoke execute on function public.rate_rush_my_list_sends() from public, anon;
grant execute on function public.rate_rush_my_list_sends() to authenticated;
revoke execute on function public.rate_rush_community_games(text, text, integer, integer) from public, anon;
grant execute on function public.rate_rush_community_games(text, text, integer, integer) to authenticated;
revoke execute on function public.rate_rush_list_info(uuid) from public, anon;
grant execute on function public.rate_rush_list_info(uuid) to authenticated;
revoke execute on function public.rate_rush_list_results(uuid) from public, anon;
grant execute on function public.rate_rush_list_results(uuid) to authenticated;
revoke execute on function public.rate_rush_list_people(uuid) from public, anon;
grant execute on function public.rate_rush_list_people(uuid) to authenticated;
revoke execute on function public.rate_rush_status() from public, anon;
grant execute on function public.rate_rush_status() to authenticated;
