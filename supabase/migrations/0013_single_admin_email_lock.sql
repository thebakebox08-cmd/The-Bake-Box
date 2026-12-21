-- Security hardening: lock every admin write policy to the single owner
-- Gmail plus the admin role. Earlier migrations accepted any authenticated
-- user with app_metadata.role = 'admin'.
-- Safe to re-run (drop policy if exists / create policy).

-- ---------------------------------------------------------------------------
-- 1. Products
-- ---------------------------------------------------------------------------
drop policy if exists "admin write products" on public.products;
create policy "admin write products" on public.products
  for all to authenticated
  using (
    lower(coalesce(auth.jwt() ->> 'email', '')) = 'thebakebox08@gmail.com'
    and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin'
  )
  with check (
    lower(coalesce(auth.jwt() ->> 'email', '')) = 'thebakebox08@gmail.com'
    and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin'
  );

-- ---------------------------------------------------------------------------
-- 2. Store settings
-- ---------------------------------------------------------------------------
drop policy if exists "admin write store settings" on public.settings_store;
create policy "admin write store settings" on public.settings_store
  for update to authenticated
  using (
    lower(coalesce(auth.jwt() ->> 'email', '')) = 'thebakebox08@gmail.com'
    and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin'
  )
  with check (
    lower(coalesce(auth.jwt() ->> 'email', '')) = 'thebakebox08@gmail.com'
    and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin'
  );

-- ---------------------------------------------------------------------------
-- 3. Custom studio settings
-- ---------------------------------------------------------------------------
drop policy if exists "admin write studio settings" on public.settings_customstudio;
create policy "admin write studio settings" on public.settings_customstudio
  for update to authenticated
  using (
    lower(coalesce(auth.jwt() ->> 'email', '')) = 'thebakebox08@gmail.com'
    and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin'
  )
  with check (
    lower(coalesce(auth.jwt() ->> 'email', '')) = 'thebakebox08@gmail.com'
    and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin'
  );

-- ---------------------------------------------------------------------------
-- 4. Categories
-- ---------------------------------------------------------------------------
drop policy if exists "admin write categories" on public.categories;
create policy "admin write categories" on public.categories
  for all to authenticated
  using (
    lower(coalesce(auth.jwt() ->> 'email', '')) = 'thebakebox08@gmail.com'
    and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin'
  )
  with check (
    lower(coalesce(auth.jwt() ->> 'email', '')) = 'thebakebox08@gmail.com'
    and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin'
  );

-- ---------------------------------------------------------------------------
-- 5. Orders (customer orders are written by the Worker with the service role)
-- ---------------------------------------------------------------------------
drop policy if exists "admin read orders" on public.orders;
create policy "admin read orders" on public.orders
  for select to authenticated
  using (
    lower(coalesce(auth.jwt() ->> 'email', '')) = 'thebakebox08@gmail.com'
    and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin'
  );

drop policy if exists "admin update orders" on public.orders;
create policy "admin update orders" on public.orders
  for update to authenticated
  using (
    lower(coalesce(auth.jwt() ->> 'email', '')) = 'thebakebox08@gmail.com'
    and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin'
  )
  with check (
    lower(coalesce(auth.jwt() ->> 'email', '')) = 'thebakebox08@gmail.com'
    and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin'
  );

drop policy if exists "admin delete orders" on public.orders;
create policy "admin delete orders" on public.orders
  for delete to authenticated
  using (
    lower(coalesce(auth.jwt() ->> 'email', '')) = 'thebakebox08@gmail.com'
    and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin'
  );
