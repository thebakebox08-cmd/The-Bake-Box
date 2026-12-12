-- The Bake Box — Supabase schema (initial migration)
-- Run in Supabase Dashboard -> SQL Editor -> New query -> Run.
-- Column names are quoted camelCase on purpose: the React app reads raw rows
-- and casts them straight to `Product` / `StoreSettings` / `CustomStudioSettings`.

-- ---------------------------------------------------------------------------
-- products
-- ---------------------------------------------------------------------------
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text not null default 'cakes',
  "basePrice" numeric not null default 0,
  "flavorNote" text not null default '',
  description text not null default '',
  image text not null default '',
  "isVisibleInMenu" boolean not null default true,
  "isAvailable" boolean not null default true,
  "isFeatured" boolean not null default false,
  "egglessEnabled" boolean not null default true,
  "egglessPrice" numeric not null default 0,
  sizes jsonb not null default '[]'::jsonb,
  flavours jsonb not null default '[]'::jsonb,
  addons jsonb not null default '[]'::jsonb,
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- settings (single-row tables, id is always 1)
-- ---------------------------------------------------------------------------
create table if not exists public.settings_store (
  id integer primary key default 1 check (id = 1),
  "whatsappNumber" text not null default '',
  "storeHours" text not null default '',
  "storeLocation" text not null default '',
  "currencySymbol" text not null default '₹',
  "updatedAt" timestamptz not null default now()
);

create table if not exists public.settings_customstudio (
  id integer primary key default 1 check (id = 1),
  enabled boolean not null default true,
  badge text not null default '',
  heading text not null default '',
  description text not null default '',
  "highlight1Badge" text not null default '',
  "highlight1Title" text not null default '',
  "highlight1Sub" text not null default '',
  "highlight2Badge" text not null default '',
  "highlight2Title" text not null default '',
  "highlight2Sub" text not null default '',
  occasions jsonb not null default '[]'::jsonb,
  flavors jsonb not null default '[]'::jsonb,
  sizes jsonb not null default '[]'::jsonb,
  "minNoticeDays" integer not null default 0,
  "notesPlaceholder" text not null default '',
  "submitButtonText" text not null default 'Send Inquiry',
  "updatedAt" timestamptz not null default now()
);

insert into public.settings_store (id) values (1) on conflict (id) do nothing;
insert into public.settings_customstudio (id) values (1) on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- row level security
-- ---------------------------------------------------------------------------
alter table public.products enable row level security;
alter table public.settings_store enable row level security;
alter table public.settings_customstudio enable row level security;

grant select on public.products to anon, authenticated;
grant select on public.settings_store to anon, authenticated;
grant select on public.settings_customstudio to anon, authenticated;
grant insert, update, delete on public.products to authenticated;
grant update on public.settings_store to authenticated;
grant update on public.settings_customstudio to authenticated;

-- Public storefront can read the menu and settings.
drop policy if exists "public read products" on public.products;
create policy "public read products" on public.products
  for select to anon, authenticated using (true);

drop policy if exists "public read store settings" on public.settings_store;
create policy "public read store settings" on public.settings_store
  for select to anon, authenticated using (true);

drop policy if exists "public read studio settings" on public.settings_customstudio;
create policy "public read studio settings" on public.settings_customstudio
  for select to anon, authenticated using (true);

-- Only the configured admin mailbox may write.
drop policy if exists "admin write products" on public.products;
create policy "admin write products" on public.products
  for all to authenticated
  using (lower(coalesce(auth.jwt() ->> 'email', '')) = 'thebakebox08@gmail.com')
  with check (lower(coalesce(auth.jwt() ->> 'email', '')) = 'thebakebox08@gmail.com');

drop policy if exists "admin write store settings" on public.settings_store;
create policy "admin write store settings" on public.settings_store
  for update to authenticated
  using (lower(coalesce(auth.jwt() ->> 'email', '')) = 'thebakebox08@gmail.com')
  with check (lower(coalesce(auth.jwt() ->> 'email', '')) = 'thebakebox08@gmail.com');

drop policy if exists "admin write studio settings" on public.settings_customstudio;
create policy "admin write studio settings" on public.settings_customstudio
  for update to authenticated
  using (lower(coalesce(auth.jwt() ->> 'email', '')) = 'thebakebox08@gmail.com')
  with check (lower(coalesce(auth.jwt() ->> 'email', '')) = 'thebakebox08@gmail.com');

-- ---------------------------------------------------------------------------
-- realtime (optional: storefront currently refetches instead of subscribing)
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.products;
    exception when duplicate_object then null;
    end;
  end if;
end $$;
