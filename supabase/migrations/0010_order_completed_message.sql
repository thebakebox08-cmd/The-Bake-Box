-- Editable "Order Completed" WhatsApp message template for /admin
alter table public.settings_store
  add column if not exists "orderCompletedMessage" text not null default '';
