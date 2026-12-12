-- =============================================================================
-- gamer_cred — 000063 Security tidy-ups (2026-12-10)
--
-- From Supabase's security advisor (site-wide check, 2026-12-10). Nothing here
-- was reachable as an exploit; it closes doors that should never have been open.
--
--   1. private.try_uuid / try_bigint get a fixed search_path like every other
--      function (they only use built-ins, so nothing changes).
--   2. Trigger functions can't be called by anyone: Postgres checks EXECUTE
--      only when a trigger is created, never when it fires, and a trigger
--      function can't run outside a trigger anyway. This just takes them off
--      the API's list of callable functions.
-- =============================================================================

alter function private.try_uuid(text) set search_path = '';
alter function private.try_bigint(text) set search_path = '';

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.handle_new_user()',
    'public.content_reports_set_owner()',
    'public.friendships_block_guard()',
    'public.rating_leaves_backlog()',
    'public.smart_list_rule_changed()'
  ] loop
    if to_regprocedure(f) is not null then
      execute format('revoke execute on function %s from public, anon, authenticated', f);
    end if;
  end loop;
end;
$$;
