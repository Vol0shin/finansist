-- Run once after schema.sql. The single random key is part of the backup of this project.
-- Do not reset the key when updating the function.
begin;
create table if not exists finansist_private.login_guard (
  singleton boolean primary key default true check(singleton),
  signing_key text not null default encode(extensions.gen_random_bytes(32),'hex'),
  tries timestamptz[] not null default '{}'
);
insert into finansist_private.login_guard(singleton) values(true) on conflict do nothing;
alter table finansist_private.login_guard enable row level security;
revoke all on table finansist_private.login_guard from public, anon, authenticated;
grant usage on schema finansist_private to service_role;
grant select on finansist_private.allowed_owner, finansist_private.login_guard to service_role;
grant update(tries) on finansist_private.login_guard to service_role;

-- Called solely by the server function. Serialize attempts across all clients.
create or replace function public.finansist_login_guard(p_email text,p_success boolean)
returns text language plpgsql volatile security invoker set search_path='' as $$
declare
  prior timestamptz[];
  recent timestamptz[];
  key_value text;
  ts timestamptz;
begin
  if not exists (select 1 from finansist_private.allowed_owner where email=p_email) then
    return 'denied';
  end if;
  select tries, signing_key into strict prior,key_value
    from finansist_private.login_guard where singleton for update;
  if p_success is true then
    update finansist_private.login_guard set tries='{}' where singleton;
    return 'ok';
  end if;
  ts:=clock_timestamp();
  recent:=array(select t from unnest(prior) t where t>ts-interval '24 hours');
  if cardinality(recent)>=20 then return 'daily'; end if;
  if (select count(*) from unnest(recent) t where t>ts-interval '15 minutes')>=5 then
    return 'wait';
  end if;
  update finansist_private.login_guard set tries=array_append(recent,ts) where singleton;
  return key_value;
end $$;
revoke all on function public.finansist_login_guard(text,boolean) from public,anon,authenticated;
grant execute on function public.finansist_login_guard(text,boolean) to service_role;
commit;
