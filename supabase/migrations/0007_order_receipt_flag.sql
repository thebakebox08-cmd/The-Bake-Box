-- Add hasReferencePhoto column to the orders table.
-- This flag is set when a reference picture was previewed locally
-- (never uploaded to Meta). Used by the thermal receipt flow
-- to append "Ref. Photo: Attach in WhatsApp" on the printout.

alter table public.orders add column if not exists "hasReferencePhoto" boolean not null default false;
