-- The Bake Box — full site content, priced custom-cake options, and order capture.
-- Run in Supabase Dashboard -> SQL Editor -> New query -> Run, or apply with the
-- Supabase CLI. Safe to re-run.

-- ---------------------------------------------------------------------------
-- 1. Menu categories (public read, admin write)
-- ---------------------------------------------------------------------------
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  description text not null default '',
  image text not null default '',
  "sortOrder" integer not null default 0,
  "isActive" boolean not null default true,
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now()
);

alter table public.categories enable row level security;

grant select on public.categories to anon, authenticated;
grant insert, update, delete on public.categories to authenticated;
revoke insert, update, delete on public.categories from anon;
grant all on public.categories to service_role;
revoke truncate, references, trigger on public.categories from anon, authenticated;

drop policy if exists "public read categories" on public.categories;
create policy "public read categories" on public.categories
  for select to anon, authenticated using (true);

drop policy if exists "admin write categories" on public.categories;
create policy "admin write categories" on public.categories
  for all to authenticated
  using (coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin')
  with check (coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin');

-- ---------------------------------------------------------------------------
-- 2. Storefront copy + contact columns on settings_store
--    whatsappNumber stays excluded from the anon grant below.
-- ---------------------------------------------------------------------------
alter table public.settings_store
  add column if not exists "bakeryName" text not null default 'THE BAKE BOX',
  add column if not exists tagline text not null default 'Handcrafted Cakes & Artisanal Bakes',
  add column if not exists "phoneDisplay" text not null default '+91 88221 02434',
  add column if not exists email text not null default 'thebakebox08@gmail.com',
  add column if not exists address text not null default 'Borborua, near Dristi Opticals, Dibrugarh, Assam 786007',
  add column if not exists "mapUrl" text not null default 'https://www.google.com/maps/search/?api=1&query=THE+BAKE+BOX+Borborua+Dibrugarh+Assam+786007',
  add column if not exists "pickupInfo" text not null default 'Freshly boxed orders are ready for complimentary store pickup at our Dibrugarh kitchen. Same-day pickup is available for select menu items.',
  add column if not exists "deliveryInfo" text not null default 'Local doorstep delivery across Dibrugarh town via temperature-conscious couriers. Custom cakes require a minimum 24-hour advance notice.',
  add column if not exists "aboutText" text not null default 'Born from a love for slow-baked sponge, pure Belgian couverture chocolate, and seasonal Indian flavours, THE BAKE BOX crafts every cake fresh to order in small batches in Dibrugarh, Assam. Whether it is a milestone birthday, an intimate anniversary, or a quiet afternoon craving, every box leaves our kitchen warm, honest, and beautifully finished.',
  add column if not exists "heroEyebrow" text not null default 'FRESHLY HANDCRAFTED EVERY MORNING',
  add column if not exists "heroTitle" text not null default E'Freshly Baked,\nJust for You!',
  add column if not exists "heroSubtitle" text not null default 'Artisanal celebration cakes, flaky pastries, and decadent jar cakes baked fresh daily with real butter, single-origin cocoa, and pure warmth.',
  add column if not exists "heroImage" text not null default '/src/assets/images/hero_chocolate_truffle_1796994986907.webp',
  add column if not exists "offerEnabled" boolean not null default true,
  add column if not exists "offerTitle" text not null default 'Weekend Celebration Offer',
  add column if not exists "offerText" text not null default 'Complimentary handcrafted chocolate truffle jar on custom cake orders above ₹1,500.',
  add column if not exists "instagramUrl" text not null default 'https://instagram.com',
  add column if not exists "facebookUrl" text not null default 'https://facebook.com';

-- ---------------------------------------------------------------------------
-- 3. Priced custom-cake options on settings_customstudio
-- ---------------------------------------------------------------------------
alter table public.settings_customstudio
  add column if not exists "cakeFlavours" jsonb not null default '[]'::jsonb,
  add column if not exists "cakeWeights" jsonb not null default '[]'::jsonb,
  add column if not exists "cakeToppings" jsonb not null default '[]'::jsonb,
  add column if not exists "egglessEnabled" boolean not null default true,
  add column if not exists "egglessPrice" numeric not null default 100;

update public.settings_customstudio
set "cakeFlavours" = '[
      {"id":"fl-1","name":"Belgian Dark Chocolate","price":0,"active":true},
      {"id":"fl-2","name":"Classic Vanilla Bean","price":0,"active":true},
      {"id":"fl-3","name":"Red Velvet Cream Cheese","price":150,"active":true},
      {"id":"fl-4","name":"Royal Rasmalai Pistachio","price":200,"active":true},
      {"id":"fl-5","name":"Lotus Biscoff Caramel","price":250,"active":true},
      {"id":"fl-6","name":"Fresh Strawberry & Cream","price":120,"active":true}
    ]'::jsonb,
    "cakeWeights" = '[
      {"id":"wt-1","name":"500g (Serves 4–6)","price":750,"active":true},
      {"id":"wt-2","name":"1 kg (Serves 8–12)","price":1400,"active":true},
      {"id":"wt-3","name":"1.5 kg (Serves 14–18)","price":2050,"active":true},
      {"id":"wt-4","name":"2 kg Two-Tier (Serves 20–25)","price":2800,"active":true}
    ]'::jsonb,
    "cakeToppings" = '[
      {"id":"tp-1","name":"Fresh Seasonal Berries","price":180,"active":true},
      {"id":"tp-2","name":"Belgian Chocolate Drip & Shards","price":140,"active":true},
      {"id":"tp-3","name":"Roasted Hazelnut & Ferrero Garnish","price":220,"active":true},
      {"id":"tp-4","name":"Edible Gold Leaf & Macarons","price":280,"active":true},
      {"id":"tp-5","name":"Swiss Meringue Buttercream Finish","price":160,"active":true},
      {"id":"tp-6","name":"Pistachio & Rose Petal Crown","price":150,"active":true}
    ]'::jsonb,
    "egglessEnabled" = true,
    "egglessPrice" = 100,
    "updatedAt" = now()
where id = 1
  and jsonb_array_length(coalesce("cakeWeights", '[]'::jsonb)) = 0;

-- ---------------------------------------------------------------------------
-- 4. Orders (written only by the Worker with the service role key)
--    Rows expire 72 hours after creation and are purged by a Worker cron.
-- ---------------------------------------------------------------------------
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  ref text not null unique,
  "createdAt" timestamptz not null default now(),
  "expiresAt" timestamptz not null default (now() + interval '72 hours'),
  status text not null default 'Pending',
  type text not null default 'Storefront Order',
  "customerName" text not null,
  "customerPhone" text not null,
  fulfillment text not null default 'Store Pickup',
  address text not null default '',
  "requiredDate" text not null default '',
  notes text not null default '',
  items jsonb not null default '[]'::jsonb,
  total numeric not null default 0,
  "updatedAt" timestamptz not null default now()
);

create index if not exists orders_expires_idx on public.orders ("expiresAt");
create index if not exists orders_created_idx on public.orders ("createdAt" desc);

alter table public.orders enable row level security;

revoke all on public.orders from anon;
grant select, update, delete on public.orders to authenticated;
grant all on public.orders to service_role;
revoke truncate, references, trigger on public.orders from anon, authenticated;

drop policy if exists "admin read orders" on public.orders;
create policy "admin read orders" on public.orders
  for select to authenticated
  using (coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin');

drop policy if exists "admin update orders" on public.orders;
create policy "admin update orders" on public.orders
  for update to authenticated
  using (coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin')
  with check (coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin');

drop policy if exists "admin delete orders" on public.orders;
create policy "admin delete orders" on public.orders
  for delete to authenticated
  using (coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin');

-- ---------------------------------------------------------------------------
-- 5. Public storefront grant: every display column except whatsappNumber.
-- ---------------------------------------------------------------------------
revoke all on public.settings_store from anon;
grant select (
  id, "storeHours", "storeLocation", "currencySymbol", "updatedAt",
  "bakeryName", tagline, "phoneDisplay", email, address, "mapUrl",
  "pickupInfo", "deliveryInfo", "aboutText", "heroEyebrow", "heroTitle",
  "heroSubtitle", "heroImage", "offerEnabled", "offerTitle", "offerText",
  "instagramUrl", "facebookUrl"
) on public.settings_store to anon;

grant select on public.settings_store to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Rename legacy product categories and seed the starting shelves.
-- ---------------------------------------------------------------------------
update public.products set category = case category
  when 'cakes' then 'Signature Cakes'
  when 'boxes' then 'Dessert Boxes'
  when 'pastries' then 'Fresh Pastries'
  else category end
where category in ('cakes', 'boxes', 'pastries');

insert into public.categories (name, description, image, "sortOrder") values
  ('Signature Cakes', 'Hand-frosted celebration layer cakes for birthdays, anniversaries, and milestones.', '/src/assets/images/cake_cherry_vanilla_1796994987226.webp', 1),
  ('Dessert Boxes', 'Curated pastry and dessert keepsake boxes, packed for gifting.', '/src/assets/images/box_assorted_pastries_1796994987233.webp', 2),
  ('Fresh Pastries', 'Delicate layered slices and tarts baked fresh every morning.', '/src/assets/images/pastry_pistachio_tart_1796994986663.webp', 3)
on conflict (name) do nothing;
