-- =============================================================================
-- gamer_cred — 000069 Guess the Crowd: guess the tier
--
-- Star guesses didn't fit crowd averages: averaging pulls nearly every game to
-- about 60–92, so most of the ten star choices were never the answer, and the
-- straight-line scoring (½★ = 10 … 5★ = 100) disagreed with the stars shown.
--
-- Now you guess the crowd's TIER, with the same seven chips as Tier Rush (one
-- S): F, D, C, B, A, A+, S, stored as a rank 1–7. The right tier scores 100,
-- one tier off 40, else 0.
--
-- The crowd's tier (rate_rush_daily_targets.crowd_tier, frozen with the set):
-- once a game has 10 GamerCred ratings, the tier most players gave it (the
-- mode: an average hides a game most players call S), ties going to the tier
-- nearest the average's, then the higher one. Below 10, and for IGDB's score,
-- the tier the average falls in. Tiers use the rubric's ranges
-- (src/constants/ratingRubric.ts; both S tiers are one here). The game page's
-- "Most rated" label mirrors this (mostRatedTier in src/utils/rating.ts).
-- The best day is still 1,000. Earlier guesses become the tier of their old
-- value and keep the points they scored.
-- =============================================================================

-- The crowd's tier rank, 1 (F) … 7 (S). Mirrors RATING_TIERS (test-enforced).
create or replace function public.rate_rush_tier_rank(p_score integer)
returns smallint
language sql
immutable
set search_path = ''
as $$
  select case
    when p_score >= 96 then 7 -- S (and the perfect S)
    when p_score >= 90 then 6 -- A+
    when p_score >= 80 then 5 -- A
    when p_score >= 70 then 4 -- B
    when p_score >= 60 then 3 -- C
    when p_score >= 50 then 2 -- D
    else 1                    -- F
  end::smallint;
$$;

revoke execute on function public.rate_rush_tier_rank(integer) from public, anon;
grant execute on function public.rate_rush_tier_rank(integer) to authenticated;

-- The crowd's tier for a game whose crowd number is p_crowd (see above).
create or replace function private.rate_rush_crowd_tier(p_game_id bigint, p_crowd integer)
returns smallint
language sql
stable
security definer
set search_path = ''
as $$
  with t as (
    select public.rate_rush_tier_rank(q.rating) as tier, count(*) as n
      from public.game_ratings q
     where q.game_id = p_game_id
     group by 1
  )
  select coalesce(
    (select t.tier from t
      where (select sum(t2.n) from t t2) >= 10
      order by t.n desc, abs(t.tier - public.rate_rush_tier_rank(p_crowd)), t.tier desc
      limit 1),
    public.rate_rush_tier_rank(p_crowd));
$$;

revoke all on function private.rate_rush_crowd_tier(bigint, integer) from public, anon, authenticated;

alter table public.rate_rush_daily_targets add column if not exists crowd_tier smallint;
update public.rate_rush_daily_targets set crowd_tier = public.rate_rush_tier_rank(crowd) where crowd_tier is null;
alter table public.rate_rush_daily_targets
  alter column crowd_tier set not null,
  add constraint rate_rush_daily_targets_crowd_tier_check check (crowd_tier between 1 and 7);

comment on column public.rate_rush_daily_targets.crowd_tier is
  'The crowd''s tier, 1 F … 7 S (000069): the most rated tier from 10 GamerCred ratings, else the average''s tier.';

-- Frozen with the set: rate_rush_daily_today() inserts the targets.
create or replace function private.rate_rush_daily_targets_tier()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.crowd_tier := private.rate_rush_crowd_tier(new.game_id, new.crowd);
  return new;
end;
$$;

revoke all on function private.rate_rush_daily_targets_tier() from public, anon, authenticated;

drop trigger if exists rate_rush_daily_targets_tier on public.rate_rush_daily_targets;
create trigger rate_rush_daily_targets_tier
  before insert on public.rate_rush_daily_targets
  for each row execute function private.rate_rush_daily_targets_tier();

alter table public.rate_rush_guesses drop constraint if exists rate_rush_guesses_guess_check;
update public.rate_rush_guesses set guess = public.rate_rush_tier_rank(guess);
alter table public.rate_rush_guesses
  add constraint rate_rush_guesses_guess_check check (guess between 1 and 7);

comment on column public.rate_rush_guesses.guess is
  'Your tier guess (000069): 1 F, 2 D, 3 C, 4 B, 5 A, 6 A+, 7 S.';

-- From 000056, now scored by tier.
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
  select t.crowd_tier into v_target from public.rate_rush_daily_targets t where t.day = new.day and t.game_id = new.game_id;
  if v_target is null then
    raise exception 'That game isn''t in today''s Daily.' using errcode = 'RR001';
  end if;
  new.points := case abs(new.guess - v_target)
                  when 0 then 100
                  when 1 then 40
                  else 0
                end;
  new.guessed_at := now();
  return new;
end;
$$;

revoke all on function private.rate_rush_guesses_stamp() from public, anon, authenticated;

-- From 000056, now also returning the crowd's tier.
drop function if exists public.rate_rush_guess(bigint, smallint);
create function public.rate_rush_guess(p_game_id bigint, p_guess smallint)
returns table (game_id bigint, guess smallint, points smallint, crowd smallint, crowd_count integer, source text, crowd_tier smallint)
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
    select g.game_id, g.guess, g.points, t.crowd, t.crowd_count, t.source, t.crowd_tier
      from public.rate_rush_guesses g
      join public.rate_rush_daily_targets t on t.day = g.day and t.game_id = g.game_id
     where g.user_id = auth.uid() and g.day = public.rate_rush_today() and g.game_id = p_game_id;
end;
$$;

revoke execute on function public.rate_rush_guess(bigint, smallint) from public, anon;
grant execute on function public.rate_rush_guess(bigint, smallint) to authenticated;
