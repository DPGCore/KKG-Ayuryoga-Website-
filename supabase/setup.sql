-- Database for the GitHub Pages site (Supabase). Run once in Supabase → SQL Editor.
-- Accounts (sign-up, login, forgot password) use Supabase Auth; this adds profiles and booking/order requests.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null default '',
  email text,
  phone text,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.requests (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('booking', 'order')),
  item_slug text not null,
  item_title text not null,
  details jsonb not null default '{}'::jsonb,
  amount_paise integer not null check (amount_paise >= 0),
  status text not null default 'new' check (status in ('new', 'confirmed', 'paid', 'completed', 'cancelled')),
  created_at timestamptz not null default now()
);
create index if not exists requests_user_idx on public.requests(user_id, created_at desc);

-- Profile row for every new account, from the sign-up form's name and phone.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, name, email, phone)
  values (new.id, coalesce(new.raw_user_meta_data->>'name', ''), new.email, new.raw_user_meta_data->>'phone')
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select is_admin from public.profiles where id = auth.uid()), false);
$$;

alter table public.profiles enable row level security;
alter table public.requests enable row level security;

drop policy if exists "read own profile or admin" on public.profiles;
create policy "read own profile or admin" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));
drop policy if exists "update own profile" on public.profiles;
create policy "update own profile" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

drop policy if exists "read own requests or admin" on public.requests;
create policy "read own requests or admin" on public.requests for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
drop policy if exists "create own requests" on public.requests;
create policy "create own requests" on public.requests for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'new');
drop policy if exists "admin updates requests" on public.requests;
create policy "admin updates requests" on public.requests for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- Users may change only their name and phone; is_admin is set here by the owner.
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (name, phone) on public.profiles to authenticated;
revoke all on public.requests from anon, authenticated;
grant select, insert on public.requests to authenticated;
grant update (status) on public.requests to authenticated;

-- Make the doctor an admin (after she has signed up on the site):
-- update public.profiles set is_admin = true where email = 'hitenanup@gmail.com';

-- No email verification: new accounts are active straight away.
-- (Also switch off Authentication → Sign In / Providers → Email → "Confirm email" in the dashboard.)
create or replace function public.auto_confirm_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.email_confirmed_at := coalesce(new.email_confirmed_at, now());
  return new;
end $$;
drop trigger if exists on_auth_user_autoconfirm on auth.users;
create trigger on_auth_user_autoconfirm before insert on auth.users
  for each row execute function public.auto_confirm_email();

-- Mobile OTP verification (SMS via Twilio, set up in Authentication → Sign In / Providers → Phone).
alter table public.profiles add column if not exists phone_verified boolean not null default false;
create or replace function public.sync_verified_phone() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.phone_confirmed_at is not null and coalesce(new.phone, '') <> ''
     and (old.phone_confirmed_at is distinct from new.phone_confirmed_at or old.phone is distinct from new.phone) then
    update public.profiles set phone = '+' || ltrim(new.phone, '+'), phone_verified = true where id = new.id;
  end if;
  return new;
end $$;
drop trigger if exists on_auth_user_phone_verified on auth.users;
create trigger on_auth_user_phone_verified after update of phone, phone_confirmed_at on auth.users
  for each row execute function public.sync_verified_phone();
-- The mobile number changes only through OTP verification.
revoke update on public.profiles from authenticated;
grant update (name) on public.profiles to authenticated;

-- Free mobile verification (default): the client sends a WhatsApp message to the clinic from the number
-- on their account, and an admin presses "Mark verified" in /admin.
create or replace function public.set_phone_verified(target uuid, verified boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Only an admin can do this'; end if;
  update public.profiles set phone_verified = verified where id = target;
end $$;
create or replace function public.update_my_phone(new_phone text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Please log in again'; end if;
  if new_phone !~ '^\+91[6-9][0-9]{9}$' then raise exception 'Enter a valid 10-digit Indian mobile number'; end if;
  update public.profiles set phone = new_phone, phone_verified = false
  where id = auth.uid() and phone is distinct from new_phone;
end $$;
revoke execute on function public.set_phone_verified(uuid, boolean) from public, anon;
revoke execute on function public.update_my_phone(text) from public, anon;
grant execute on function public.set_phone_verified(uuid, boolean) to authenticated;
grant execute on function public.update_my_phone(text) to authenticated;
