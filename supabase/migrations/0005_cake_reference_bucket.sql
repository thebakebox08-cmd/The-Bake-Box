-- Private bucket for temporary Custom Cake reference pictures.
-- The Worker uploads with the service role key and deletes files after 24 hours.
-- No table stores the image bytes or public URLs.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'cake-reference-images',
  'cake-reference-images',
  false,
  1000000,
  array['image/jpeg']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
