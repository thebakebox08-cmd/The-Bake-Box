-- Temporary Custom Cake reference picture storage and metadata.
-- Image bytes live only in the existing private Supabase Storage bucket
-- `cake-reference-images`. These tables hold object metadata, cleanup retries,
-- and the atomic per-session active path. Service role only: no
-- anon/authenticated access. Existing bucket objects are not modified here.

-- Keep the existing bucket private, allow the approved image formats, and set
-- the exact 5 MB upload limit. Additive/idempotent: no objects are deleted.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'cake-reference-images',
  'cake-reference-images',
  false,
  5000000,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- One row per upload session = one active image server-side.
create table if not exists public.cake_picture_sessions (
  session_id uuid primary key,
  object_path text not null unique,
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes integer not null check (size_bytes > 0 and size_bytes <= 5000000),
  uploaded_at timestamptz not null default now(),
  expires_at timestamptz not null,
  updated_at timestamptz not null default now()
);

create index if not exists cake_picture_sessions_expires_idx
  on public.cake_picture_sessions (expires_at);

alter table public.cake_picture_sessions enable row level security;
revoke all on public.cake_picture_sessions from public, anon, authenticated;
grant all on public.cake_picture_sessions to service_role;

-- Failed Storage object deletions are retried by the hourly Worker cron.
create table if not exists public.cake_picture_cleanup_queue (
  object_path text primary key,
  reason text not null default 'delete_failed',
  attempts integer not null default 0,
  last_error text not null default '',
  next_attempt_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists cake_picture_cleanup_next_idx
  on public.cake_picture_cleanup_queue (next_attempt_at);

alter table public.cake_picture_cleanup_queue enable row level security;
revoke all on public.cake_picture_cleanup_queue from public, anon, authenticated;
grant all on public.cake_picture_cleanup_queue to service_role;

-- Atomically swap a session's active object and return the previous path.
-- The insert-on-conflict + row lock keeps concurrent replacement safe and
-- ensures an old path is never silently dropped from cleanup.
create or replace function public.replace_cake_picture_session(
  p_session_id uuid,
  p_object_path text,
  p_mime_type text,
  p_size_bytes integer,
  p_expires_at timestamptz
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  previous_path text;
begin
  insert into public.cake_picture_sessions (
    session_id, object_path, mime_type, size_bytes, uploaded_at, expires_at, updated_at
  )
  values (
    p_session_id, p_object_path, p_mime_type, p_size_bytes, now(), p_expires_at, now()
  )
  on conflict (session_id) do nothing;

  if found then
    return null;
  end if;

  select object_path into previous_path
  from public.cake_picture_sessions
  where session_id = p_session_id
  for update;

  update public.cake_picture_sessions
  set
    object_path = p_object_path,
    mime_type = p_mime_type,
    size_bytes = p_size_bytes,
    uploaded_at = now(),
    expires_at = p_expires_at,
    updated_at = now()
  where session_id = p_session_id;

  return previous_path;
end;
$$;

revoke all on function public.replace_cake_picture_session(uuid, text, text, integer, timestamptz)
  from public, anon, authenticated;
grant execute on function public.replace_cake_picture_session(uuid, text, text, integer, timestamptz)
  to service_role;
