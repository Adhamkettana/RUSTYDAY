-- Only narrow access to the app's private bucket. Existing rules for other buckets are unchanged.
begin;
drop policy if exists rustyday_library_owner_scope on storage.objects;
create policy rustyday_library_owner_scope on storage.objects as restrictive
for all to anon, authenticated
using (bucket_id is distinct from 'rustyday-library' or
  ((select auth.uid()) is not null and (storage.foldername(name))[1]=(select auth.uid()::text)))
with check (bucket_id is distinct from 'rustyday-library' or
  ((select auth.uid()) is not null and (storage.foldername(name))[1]=(select auth.uid()::text)));
commit;
