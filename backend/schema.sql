-- Fresh, dedicated Supabase project only. This restricts signups project-wide.
-- Configure the single email privately after setup. Never commit that value.
begin;
create schema finansist_private;
revoke all on schema finansist_private from public, anon, authenticated;
grant usage on schema finansist_private to supabase_auth_admin, authenticated;
create table finansist_private.allowed_owner (
  singleton boolean primary key default true check(singleton),
  email text not null unique check(email=lower(btrim(email)))
);
alter table finansist_private.allowed_owner enable row level security;
revoke all on finansist_private.allowed_owner from public,anon,authenticated;
grant select on finansist_private.allowed_owner to supabase_auth_admin;
create policy read_by_auth on finansist_private.allowed_owner for select to supabase_auth_admin using (true);
create function finansist_private.restrict_signup() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if new.email is null or new.is_anonymous is true or not exists
    (select 1 from finansist_private.allowed_owner o where o.email=lower(new.email)) then
    raise exception 'Personal account only' using errcode='42501';
  end if;
  return new;
end $$;
revoke all on function finansist_private.restrict_signup() from public,anon,authenticated;
grant execute on function finansist_private.restrict_signup() to supabase_auth_admin;
create trigger finansist_personal_access before insert or update of email on auth.users
for each row execute function finansist_private.restrict_signup();

create function finansist_private.active_owner() returns boolean language sql stable
security definer set search_path='' as $$
 select exists(
  select 1 from auth.users u
  join finansist_private.allowed_owner o on o.email=lower(u.email)
  join auth.sessions s on s.user_id=u.id and s.id=(auth.jwt()->>'session_id')::uuid
  where u.id=auth.uid() and u.email_confirmed_at is not null and u.deleted_at is null
    and not coalesce(u.is_anonymous,false) and (u.banned_until is null or u.banned_until<now())
    and (s.not_after is null or s.not_after>now())
 );
$$;
revoke all on function finansist_private.active_owner() from public, anon, authenticated;
grant execute on function finansist_private.active_owner() to authenticated;

create table public.finansist_ledger (
 owner_id uuid primary key default auth.uid() references auth.users(id) on delete restrict,
 revision uuid not null,
 payload jsonb not null,
 updated_at timestamptz not null default now(),
 constraint valid_finance_payload check ((
    jsonb_typeof(payload)='object' and payload->>'currency'='RUB' and payload->>'schema'='1'
    and jsonb_typeof(payload->'accounts')='array' and jsonb_array_length(payload->'accounts')>=1
    and jsonb_typeof(payload->'debts')='array' and jsonb_typeof(payload->'plans')='array'
    and jsonb_typeof(payload->'ops')='array' and payload->>'revision'=revision::text
    and octet_length(payload::text)<=16777216
 ) is true)
);
alter table public.finansist_ledger enable row level security;
revoke all on table public.finansist_ledger from public, anon, authenticated;
grant select on table public.finansist_ledger to authenticated;
grant insert (revision,payload),update(revision,payload) on table public.finansist_ledger to authenticated;
create policy personal_ledger on public.finansist_ledger for all to authenticated
using (owner_id=(select auth.uid()) and (select finansist_private.active_owner()))
with check (owner_id=(select auth.uid()) and (select finansist_private.active_owner()));
create function finansist_private.stamp() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.revision=old.revision then raise exception 'Expected new revision'; end if;
 new.updated_at=now();
 return new;
end $$;
revoke all on function finansist_private.stamp() from public,anon,authenticated;
create trigger ledger_modified before update on public.finansist_ledger for each row execute function finansist_private.stamp();
commit;

