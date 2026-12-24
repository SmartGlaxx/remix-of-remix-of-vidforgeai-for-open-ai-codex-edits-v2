create type public.app_role as enum ('admin');

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  unique (user_id, role)
);

grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;

alter table public.user_roles enable row level security;

create policy "Users read their own roles"
on public.user_roles
for select
to authenticated
using (user_id = (select auth.uid()));

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_roles
    where user_id = _user_id
      and role = _role
  )
$$;

revoke execute on function public.has_role(uuid, public.app_role) from public, anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated, service_role;

create or replace function public.assign_owner_admin_role()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.email_confirmed_at is not null and lower(new.email) in (
    'smartegbuchulem@gmail.com',
    'smartucheegbuchulem@gmail.com',
    'mailsmartcodes@gmail.com'
  ) then
    insert into public.user_roles (user_id, role)
    values (new.id, 'admin')
    on conflict (user_id, role) do nothing;
  end if;
  return new;
end;
$$;

create trigger assign_admin_role_on_signup
after insert on auth.users
for each row execute function public.assign_owner_admin_role();

create trigger assign_admin_role_on_email_confirmation
after update of email, email_confirmed_at on auth.users
for each row execute function public.assign_owner_admin_role();

insert into public.user_roles (user_id, role)
select id, 'admin'::public.app_role
from auth.users
where email_confirmed_at is not null
  and lower(email) in (
    'smartegbuchulem@gmail.com',
    'smartucheegbuchulem@gmail.com',
    'mailsmartcodes@gmail.com'
  )
on conflict (user_id, role) do nothing;