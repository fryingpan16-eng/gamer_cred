-- 000053: generation lists say "games and remakes" in their description
-- (the rule line in the app now just says "games").

create or replace function private.seed_generation_lists()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
  v_count integer := 0;
  v_rows  integer;
  s       record;
begin
  select a.user_id into v_owner
    from public.app_admins a
    join public.profiles p on p.id = a.user_id
   where a.is_owner;
  if v_owner is null then
    return 0; -- no owner yet (a fresh database): the app_admins trigger below seeds them later
  end if;

  -- lists_before_write lets only a signed-in admin set a smart rule; this is the database itself.
  alter table public.lists disable trigger lists_before_write;
  for s in
    select * from (values
      ('1', 'Top 250: 1st Generation (1972–1983)'),
      ('2', 'Top 250: 2nd Generation (1976–1992)'),
      ('3', 'Top 250: 3rd Generation (1983–2003)'),
      ('4', 'Top 250: 4th Generation (1987–2004)'),
      ('5', 'Top 250: 5th Generation (1993–2006)'),
      ('6', 'Top 250: 6th Generation (1998–2013)'),
      ('7', 'Top 250: 7th Generation (2005–2017)'),
      ('8', 'Top 250: 8th Generation (2012–2020s)'),
      ('9', 'Top 250: 9th Generation (2020–present)'),
      ('pc', 'Top 250: PC & computers'),
      ('arcade', 'Top 250: Arcade'),
      ('mobile', 'Top 250: Mobile')
    ) v(grp, title)
  loop
    insert into public.lists (user_id, title, description, is_ranked, is_public, smart_rule, system_key)
    values (
      v_owner,
      s.title,
      case when s.grp ~ '^[1-9]$'
        then 'The best-rated games and remakes first released in this console generation, by Gamer Cred average. Updated every night.'
        else 'The best-rated games and remakes first released here, by Gamer Cred average. Updated every night.'
      end,
      true,
      true,
      jsonb_build_object(
        'rankBy', 'average', 'entryTypes', jsonb_build_array('game', 'remake'), 'tiers', '[]'::jsonb,
        'yearFrom', null, 'yearTo', null, 'genres', '[]'::jsonb, 'platformId', null,
        'generation', s.grp, 'limit', 250),
      'generation:' || s.grp
    )
    on conflict (system_key) where system_key is not null do nothing;
    get diagnostics v_rows = row_count;
    v_count := v_count + v_rows;
  end loop;
  alter table public.lists enable trigger lists_before_write;
  return v_count;
end;
$$;

revoke all on function private.seed_generation_lists() from public, anon, authenticated;

-- Lists already seeded: update only those still carrying the original wording.
update public.lists
   set description = replace(description, 'The best-rated games first released', 'The best-rated games and remakes first released')
 where system_key like 'generation:%'
   and description like 'The best-rated games first released%';
