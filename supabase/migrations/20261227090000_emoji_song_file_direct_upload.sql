-- Round 15 (the team through the owner, 27.12): the song of the week may be a file, and the
-- team's pictures and songs go straight from the browser into the bucket.
-- Why: Vercel caps a server action's request body at 4.5MB – a 4.3MB GIF came back 413
-- FUNCTION_PAYLOAD_TOO_LARGE and the page "couldn't load" while the form promised 5MB.
alter table public.emoji_weeks add column if not exists song_path text not null default '';

-- The bucket takes audio too, up to 25MB (the form itself allows 12MB for a picture, 25MB for a song).
update storage.buckets
   set file_size_limit = 26214400,
       allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif',
                                  'audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/x-m4a', 'audio/aac', 'audio/ogg', 'audio/wav', 'audio/x-wav', 'audio/wave']
 where id = 'emoji';

-- The team uploads from the browser (RLS, like the members' forum pictures); deletes stay with the service role.
drop policy if exists "emoji team write" on storage.objects;
create policy "emoji team write" on storage.objects for insert
  with check (bucket_id = 'emoji' and public.is_admin());
