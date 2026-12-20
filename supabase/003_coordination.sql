-- Single delivery per authenticated account. Claims contain opaque identifiers only.
begin;
create table if not exists public.rustyday_claims (
 owner_id uuid not null references auth.users(id) on delete cascade,
 claim_key text not null check(length(claim_key) between 5 and 240),
 expires timestamptz not null,
 primary key (owner_id, claim_key)
);
alter table public.rustyday_claims enable row level security;
revoke all on public.rustyday_claims from public,anon,authenticated;
create or replace function public.rustyday_try_claim(p_key text,p_expires timestamptz,p_revision bigint default null)
returns boolean language plpgsql security definer set search_path='' as $$
declare owner uuid:=auth.uid();
begin
 if owner is null or p_key is null or length(p_key)>240 or p_expires is null
  or p_expires<=now() or p_expires>now()+interval '25 hours' then return false; end if;
 if left(p_key,4)='job:' then
  -- Verify the phone's last submitted version, cancellation and expiry before dispatch.
  perform 1 from public.rustyday_records where owner_id=owner and record_id=substr(p_key,5)
   and revision=p_revision and payload->>'kind'='request'
   and coalesce(payload->>'done','false')='false' and coalesce(payload->>'del','false')='false'
   and to_timestamp((payload->>'expires')::double precision/1000)>now()
   and p_expires>=to_timestamp((payload->>'expires')::double precision/1000)
   for update;
  if not found then return false; end if;
 elsif left(p_key,7)<>'notice:' then return false;
 end if;
 delete from public.rustyday_claims where owner_id=owner and expires<=now();
 insert into public.rustyday_claims values(owner,p_key,p_expires) on conflict do nothing;
 return found;
end;$$;
revoke all on function public.rustyday_try_claim(text,timestamptz,bigint) from public,anon;
grant execute on function public.rustyday_try_claim(text,timestamptz,bigint) to authenticated;
commit;
