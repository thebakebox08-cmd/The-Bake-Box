-- Editable "Home Delivery Ready" WhatsApp message template for /admin
alter table public.settings_store
  add column if not exists "orderCompletedDeliveryMessage" text not null default '';
