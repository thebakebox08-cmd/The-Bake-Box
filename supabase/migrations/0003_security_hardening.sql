-- Security hardening: least-privilege reads and a single server-side admin gate.
-- Run in Supabase Dashboard -> SQL Editor -> New query -> Run, or apply with the
-- Supabase CLI. Safe to re-run.

-- ---------------------------------------------------------------------------
-- 1. Stop anonymous reads of the WhatsApp business number.
--    The storefront only needs display settings; the Worker reads the number
--    with the service role key. Column-level grants keep the public UI working.
-- ---------------------------------------------------------------------------
revoke all on public.settings_store from anon;
grant select (id, "storeHours", "storeLocation", "currencySymbol", "updatedAt")
  on public.settings_store to anon;

-- ---------------------------------------------------------------------------
-- 2. Remove any blanket write grants from anon.
-- ---------------------------------------------------------------------------
revoke insert, update, delete on public.products from anon;
revoke insert, update, delete on public.settings_store from anon;
revoke insert, update, delete on public.settings_customstudio from anon;

-- Supabase grants these by default; the API never needs them.
revoke truncate, references, trigger on public.products from anon, authenticated;
revoke truncate, references, trigger on public.settings_store from anon, authenticated;
revoke truncate, references, trigger on public.settings_customstudio from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Enforce the same admin predicate the UI uses: app_metadata.role = admin.
-- ---------------------------------------------------------------------------
drop policy if exists "admin write products" on public.products;
create policy "admin write products" on public.products
  for all to authenticated
  using (coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin')
  with check (coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin');

drop policy if exists "admin write store settings" on public.settings_store;
create policy "admin write store settings" on public.settings_store
  for update to authenticated
  using (coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin')
  with check (coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin');

drop policy if exists "admin write studio settings" on public.settings_customstudio;
create policy "admin write studio settings" on public.settings_customstudio
  for update to authenticated
  using (coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin')
  with check (coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin');
