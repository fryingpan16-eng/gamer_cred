-- 000054: the seeded generation lists rank 50 games, not 250 ("Top 50: …").
-- The game page badge's rank follows (a game outside the top 50 shows no rank).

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
      ('1', 'Top 50: 1st Generation (1972–1983)'),
      ('2', 'Top 50: 2nd Generation (1976–1992)'),
      ('3', 'Top 50: 3rd Generation (1983–2003)'),
      ('4', 'Top 50: 4th Generation (1987–2004)'),
      ('5', 'Top 50: 5th Generation (1993–2006)'),
      ('6', 'Top 50: 6th Generation (1998–2013)'),
      ('7', 'Top 50: 7th Generation (2005–2017)'),
      ('8', 'Top 50: 8th Generation (2012–2020s)'),
      ('9', 'Top 50: 9th Generation (2020–present)'),
      ('pc', 'Top 50: PC & computers'),
      ('arcade', 'Top 50: Arcade'),
      ('mobile', 'Top 50: Mobile')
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
        'generation', s.grp, 'limit', 50),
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

-- Lists already seeded: new size, and the new title where the owner hasn't renamed it.
-- lists_before_write lets only a signed-in admin set a smart rule; this is the database itself.
alter table public.lists disable trigger lists_before_write;
update public.lists
   set smart_rule = jsonb_set(smart_rule, '{limit}', '50'::jsonb),
       title = case when title like 'Top 250: %' then 'Top 50: ' || substr(title, 10) else title end
 where system_key like 'generation:%';
alter table public.lists enable trigger lists_before_write;

-- The rule change dropped their saved results; work them out now so badges keep their ranks.
select public.smart_list_refresh(l.id) from public.lists l where l.system_key like 'generation:%';
