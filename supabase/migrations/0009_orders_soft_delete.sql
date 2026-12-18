-- Add soft-delete support for customer orders (30-minute undo window)
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

CREATE INDEX IF NOT EXISTS orders_deleted_at_idx
  ON public.orders (deleted_at)
  WHERE deleted_at IS NOT NULL;
