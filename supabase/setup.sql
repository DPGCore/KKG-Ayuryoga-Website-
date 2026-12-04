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

-- ---------------------------------------------------------------------------
-- Owners can delete a client's account. The deleted client's email and mobile
-- number cannot be used to sign up again for one year.
create table if not exists public.signup_blocks (
  id bigserial primary key,
  email text,
  phone10 text,
  name text,
  removed_at timestamptz not null default now(),
  blocked_until timestamptz not null,
  removed_by uuid
);
create index if not exists signup_blocks_email_idx on public.signup_blocks (email);
create index if not exists signup_blocks_phone_idx on public.signup_blocks (phone10);
alter table public.signup_blocks enable row level security;
drop policy if exists "admin reads signup blocks" on public.signup_blocks;
create policy "admin reads signup blocks" on public.signup_blocks for select to authenticated using (public.is_admin());
drop policy if exists "admin removes signup blocks" on public.signup_blocks;
create policy "admin removes signup blocks" on public.signup_blocks for delete to authenticated using (public.is_admin());
revoke all on public.signup_blocks from anon, authenticated;
grant select, delete on public.signup_blocks to authenticated;

create or replace function public.phone_last10(p text) returns text
  language sql immutable set search_path = public
as $$ select nullif(right(regexp_replace(coalesce(p, ''), '\D', '', 'g'), 10), '') $$;

-- When may this email / mobile sign up again? Null = now.
create or replace function public.signup_blocked_until(p_email text, p_phone text default null) returns timestamptz
  language sql stable security definer set search_path = public
as $$
  select max(blocked_until) from public.signup_blocks
  where blocked_until > now()
    and ((p_email is not null and email = lower(trim(p_email)))
      or (length(public.phone_last10(p_phone)) = 10 and phone10 = public.phone_last10(p_phone)))
$$;
revoke execute on function public.signup_blocked_until(text, text) from public;
grant execute on function public.signup_blocked_until(text, text) to anon, authenticated;

create or replace function public.block_removed_signup() returns trigger
  language plpgsql security definer set search_path = public
as $$
declare until timestamptz;
begin
  until := public.signup_blocked_until(new.email, coalesce(new.raw_user_meta_data->>'phone', new.phone));
  if until is not null then
    raise exception 'signup_blocked_until %', to_char(until at time zone 'Asia/Kolkata', 'YYYY-MM-DD');
  end if;
  return new;
end $$;
drop trigger if exists on_auth_user_block_removed on auth.users;
create trigger on_auth_user_block_removed before insert on auth.users
  for each row execute function public.block_removed_signup();

-- Owner deletes a client: account, profile and saved bookings go; email and mobile are blocked for one year.
create or replace function public.admin_delete_client(target uuid) returns timestamptz
  language plpgsql security definer set search_path = public
as $$
declare rec public.profiles%rowtype; em text; until timestamptz := now() + interval '1 year';
begin
  if not public.is_admin() then raise exception 'Only owners can delete accounts.'; end if;
  if target = auth.uid() then raise exception 'You cannot delete your own account here.'; end if;
  select * into rec from public.profiles where id = target;
  if found and rec.is_admin then raise exception 'Owner accounts cannot be deleted.'; end if;
  select email into em from auth.users where id = target;
  if em is null and not found then raise exception 'This client no longer exists.'; end if;
  insert into public.signup_blocks (email, phone10, name, blocked_until, removed_by)
    values (lower(em), public.phone_last10(rec.phone), rec.name, until, auth.uid());
  delete from auth.users where id = target;
  return until;
end $$;
revoke execute on function public.admin_delete_client(uuid) from public, anon;
grant execute on function public.admin_delete_client(uuid) to authenticated;
