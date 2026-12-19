-- Free OpenStreetMap/OSRM delivery location picker and Rapido-style delivery rates
alter table public.settings_store
  add column if not exists baker_lat double precision,
  add column if not exists baker_lng double precision,
  add column if not exists baker_address text not null default '',
  add column if not exists delivery_base_fare numeric not null default 20,
  add column if not exists delivery_per_km_rate numeric not null default 10,
  add column if not exists delivery_free_km numeric not null default 0,
  add column if not exists delivery_buffer_fee numeric not null default 10;

grant select (
  baker_lat, baker_lng, baker_address,
  delivery_base_fare, delivery_per_km_rate, delivery_free_km, delivery_buffer_fee
) on public.settings_store to anon;

alter table public.orders
  add column if not exists delivery_lat double precision,
  add column if not exists delivery_lng double precision,
  add column if not exists delivery_distance_km numeric,
  add column if not exists delivery_fee numeric not null default 0;
