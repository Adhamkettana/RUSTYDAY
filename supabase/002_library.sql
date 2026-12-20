-- Optional private object storage. Apply after 001_sync.sql in a Supabase project.
begin;
insert into storage.buckets(id,name,public,file_size_limit)
values('rustyday-library','rustyday-library',false,26214400)
on conflict(id) do nothing;
do $$begin
if exists(select from storage.buckets where id='rustyday-library' and public) then
raise exception 'Library bucket must be private';end if;
end;$$;
drop policy if exists rustyday_files_read on storage.objects;
drop policy if exists rustyday_files_add on storage.objects;
drop policy if exists rustyday_files_remove on storage.objects;
create policy rustyday_files_read on storage.objects for select to authenticated
using(bucket_id='rustyday-library' and (storage.foldername(name))[1]=(select auth.uid()::text));
create policy rustyday_files_add on storage.objects for insert to authenticated
with check(bucket_id='rustyday-library' and (storage.foldername(name))[1]=(select auth.uid()::text));
create policy rustyday_files_remove on storage.objects for delete to authenticated
using(bucket_id='rustyday-library' and (storage.foldername(name))[1]=(select auth.uid()::text));
commit;
