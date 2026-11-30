-- Profile photos (issue #104): one public bucket, one file per student, named avatars/<user id>.jpg.
-- Public: anyone with a photo's link can see it. Links use the student's random user id, so they
-- can't be guessed, and with no SELECT policy on storage.objects nobody can list the files.
-- Only the server uploads, using the service-role key (which skips storage policies), so no
-- insert/update policies are needed and the app can never write here directly.
-- The size and type limits repeat the server's own checks as a second safety net.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 65536, array['image/jpeg'])
on conflict (id) do nothing;
