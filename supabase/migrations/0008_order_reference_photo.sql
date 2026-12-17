-- Add referencePhotoPath column to public.orders so /api/orders/:id/photo can
-- stream the saved private Storage object from the same origin.
alter table public.orders add column if not exists "referencePhotoPath" text;
