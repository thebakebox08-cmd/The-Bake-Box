-- Web Push subscriptions for customer order-status notifications.
-- Written only by the Worker using the service role; no anon/authenticated policies.

create table if not exists public.order_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  order_ref text not null,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  constraint order_push_subscriptions_order_ref_endpoint_key unique (order_ref, endpoint)
);

create index if not exists order_push_subscriptions_order_ref_idx
  on public.order_push_subscriptions (order_ref);

alter table public.order_push_subscriptions enable row level security;

revoke all on table public.order_push_subscriptions from anon, authenticated;
grant all on table public.order_push_subscriptions to service_role;
