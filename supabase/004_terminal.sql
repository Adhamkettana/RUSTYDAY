-- Preserve terminal reminder and queue states when offline writers reconnect.
begin;
create or replace function public.rustyday_terminal_guard()
returns trigger language plpgsql set search_path='' as $$
begin
 if old.payload->>'kind' in ('notice','request') then
   if old.payload->>'del'='true' or
     (old.payload->>'done'='true' and coalesce(new.payload->>'del','false')<>'true') then
      return null;
   end if;
 end if;
 return new;
end;$$;
revoke all on function public.rustyday_terminal_guard() from public,anon,authenticated;
drop trigger if exists rustyday_terminal on public.rustyday_records;
create trigger rustyday_terminal before update on public.rustyday_records
for each row execute function public.rustyday_terminal_guard();
commit;
