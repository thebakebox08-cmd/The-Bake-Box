-- Link each temporary Custom Cake reference picture session to the saved order.
-- Additive and idempotent. The table stays service-role only; bucket privacy,
-- 5 MB limit, and hourly cleanup behavior are unchanged. Apply manually or with
-- the Supabase CLI after approval.

alter table public.cake_picture_sessions
  add column if not exists order_ref text,
  add column if not exists order_linked_at timestamptz;

create index if not exists cake_picture_sessions_order_ref_idx
  on public.cake_picture_sessions (order_ref)
  where order_ref is not null;

comment on column public.cake_picture_sessions.order_ref is
  'Order reference saved with the WhatsApp handoff; null until handoff is prepared.';
comment on column public.cake_picture_sessions.order_linked_at is
  'Timestamp when the upload session was linked to order_ref.';

revoke all on public.cake_picture_sessions from public, anon, authenticated;
grant all on public.cake_picture_sessions to service_role;
