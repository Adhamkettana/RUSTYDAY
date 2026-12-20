-- RUSTYDAY application sync store. Run once in the chosen Supabase project.
-- This migration is independent of the earlier relational design sketch.
begin;
create table if not exists public.rustyday_records(
 owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 record_id text not null check(length(record_id) between 1 and 160),
 revision bigint not null check(revision>0),
 payload jsonb not null check(jsonb_typeof(payload)='object' and pg_column_size(payload)<100000),
 updated_at timestamptz not null default now(),
 primary key(owner_id,record_id),
 check(payload->>'id'=record_id and (payload->>'rev')::bigint=revision)
);
alter table public.rustyday_records enable row level security;
revoke all on public.rustyday_records from public, anon, authenticated;
grant select on public.rustyday_records to authenticated;
drop policy if exists read_own on public.rustyday_records;
create policy read_own on public.rustyday_records for select to authenticated using(owner_id=(select auth.uid()));
create or replace function public.rustyday_apply(changes jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare owner uuid:=auth.uid();
begin
 if owner is null or jsonb_typeof(changes)<>'array' or jsonb_array_length(changes)>200 then
  raise exception 'invalid batch';
 end if;
 insert into public.rustyday_records(owner_id,record_id,revision,payload)
 select owner,v->>'id',(v->>'rev')::bigint,v from jsonb_array_elements(changes) v
 on conflict(owner_id,record_id) do update
 set revision=excluded.revision,payload=excluded.payload,updated_at=now()
 where excluded.revision>rustyday_records.revision;
end;$$;
revoke all on function public.rustyday_apply(jsonb) from public,anon;
grant execute on function public.rustyday_apply(jsonb) to authenticated;
do $$begin
 if exists(select from pg_publication where pubname='supabase_realtime')
 and not exists(select from pg_publication_tables where pubname='supabase_realtime' and tablename='rustyday_records' and schemaname='public') then
 alter publication supabase_realtime add table public.rustyday_records;
 end if;
end;$$;
commit;
