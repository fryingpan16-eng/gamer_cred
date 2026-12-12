/**
 * Migration 000063: security tidy-ups from Supabase's advisor.
 *   cd supabase/tests && deno test -A
 */
import { assertEquals } from '@std/assert';

import { asOwner, freshDb } from './_setup.ts';

Deno.test('Security tidy: trigger functions are not callable; helpers have a fixed search_path', async () => {
  const db = await freshDb();
  const rows = await asOwner<{ f: string; anon: boolean; auth: boolean }>(db, `
    select p.oid::regprocedure::text f,
           has_function_privilege('anon', p.oid, 'execute') anon,
           has_function_privilege('authenticated', p.oid, 'execute') auth
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prorettype = 'trigger'::regtype and p.prosecdef`);
  assertEquals(rows.filter((r) => r.anon || r.auth).map((r) => r.f), []);
  const helpers = await asOwner<{ f: string }>(db, `
    select p.proname f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'private') and p.proname not like 'test\\_%' and p.prolang <> (select oid from pg_language where lanname = 'c')
       and p.prolang <> (select oid from pg_language where lanname = 'internal')
       and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')`);
  assertEquals(helpers.map((h) => h.f), []);
});
