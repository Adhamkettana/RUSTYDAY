-- Differential read for foreground native clients. No personal data outside the authenticated owner.
begin;
create or replace function public.rustyday_delta(p_owner uuid, p_seen jsonb, p_kinds text[])
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or p_owner is distinct from auth.uid() or jsonb_typeof(p_seen) is distinct from 'object' then
   raise exception 'Invalid owner or index';
 end if;
 with remote as (
   select record_id as id, revision as rev, payload as item, coalesce(payload->>'changeId','') as cid,
      case when payload->>'kind' <> 'notice' then 0 when payload->>'del'='true' then 2 when payload->>'done'='true' then 1 else 0 end as state
   from public.rustyday_records where owner_id=auth.uid() and payload->>'kind'=any(p_kinds)
     and (coalesce(payload->>'origin','')='' or payload->>'del'='true')
 ), here as (
   select key as id,(value->>0)::bigint as rev,coalesce(value->>1,'') as cid,coalesce((value->>2)::int,0) as state from jsonb_each(p_seen)
 ), incoming as (
   select r.item from remote r left join here h using(id)
   where h.id is null or r.state>h.state or (r.state=h.state and (r.rev>h.rev or (r.rev=h.rev and r.cid<>h.cid)))
   order by r.id limit 100
 ), outgoing as (
   select h.id,r.rev from here h left join remote r using(id)
   where r.id is null or h.state>r.state or (h.state=r.state and h.rev>r.rev)
   order by h.id limit 100
 )
 select case when not exists(select from incoming) and not exists(select from outgoing) then null else jsonb_build_object('items',coalesce((select jsonb_agg(item) from incoming),'[]'::jsonb),
 'wanted',coalesce((select jsonb_object_agg(id,coalesce(rev,0)) from outgoing),'{}'::jsonb),'owner',auth.uid()) end into result;
 return result;
end;$$;
revoke all on function public.rustyday_delta(uuid,jsonb,text[]) from public,anon;
grant execute on function public.rustyday_delta(uuid,jsonb,text[]) to authenticated;
notify pgrst,'reload schema';
commit;
