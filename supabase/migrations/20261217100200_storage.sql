-- ─────────────────────────────────────────────────────────────────────────────
-- Maktora · storage
--
-- One PRIVATE bucket for everything a sender attaches to a letter. Nothing in
-- it is ever public: recipients get short-lived signed URLs from server code
-- after every access rule has passed.
--
-- Object path: <owner_id>/<letter_id>/<media_id>.<ext>
--
-- Uploads use signed upload URLs created by the server (service role) after it
-- has checked ownership, the plan's limits, the file type and the size. So the
-- `authenticated` role gets NO insert or update policy here: a signed-in user
-- cannot write arbitrary objects with the public key.
-- ─────────────────────────────────────────────────────────────────────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'letter-media',
  'letter-media',
  false,
  -- 100 MB: the largest allowed file (a 60-second film). Per-type limits are
  -- stricter and enforced by the server before it signs an upload.
  104857600,
  array[
    'image/jpeg', 'image/png', 'image/webp',
    'audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/webm', 'audio/ogg',
    'video/mp4', 'video/webm', 'video/quicktime'
  ]
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Owners may read (to create signed preview URLs) and delete objects in their
-- own folder only.
create policy "letter-media: owner reads own folder" on storage.objects
  for select to authenticated
  using (bucket_id = 'letter-media' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "letter-media: owner deletes own folder" on storage.objects
  for delete to authenticated
  using (bucket_id = 'letter-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
