-- Usernames for real accounts (and the friends tab later).
-- Safe to run more than once.

alter table public.profiles add column if not exists username text;

-- 3-20 chars, lowercase letters, digits, "_" and ".", must start and end with a letter or digit.
alter table public.profiles drop constraint if exists profiles_username_format;
alter table public.profiles add constraint profiles_username_format
  check (username is null or username ~ '^[a-z0-9](?:[a-z0-9_.]{1,18})[a-z0-9]$');

create unique index if not exists profiles_username_key on public.profiles (lower(username));

create or replace function public.username_reserved(u text) returns boolean
language sql immutable as $$
  select lower(u) = any (array[
    'admin','administrator','root','support','help','staff','team','mod','moderator',
    'vanta','vantamusic','official','security','system','null','undefined','anonymous',
    'me','you','everyone','api','www','mail','noreply','no_reply','settings','login','signup'
  ]);
$$;

-- Anyone (including signed-out users on the create-account screen) can ask if a name is free.
create or replace function public.username_available(u text) returns boolean
language sql stable security definer set search_path = public as $$
  select u ~ '^[a-z0-9](?:[a-z0-9_.]{1,18})[a-z0-9]$'
     and not public.username_reserved(u)
     and not exists (select 1 from public.profiles where lower(username) = lower(u));
$$;
revoke all on function public.username_available(text) from public;
grant execute on function public.username_available(text) to anon, authenticated;

-- Friends tab (later): look someone up by exact username. Returns only public fields, never email.
create or replace function public.find_user(u text) returns table (id uuid, username text, display_name text, avatar_url text)
language sql stable security definer set search_path = public as $$
  select p.id, p.username, p.display_name, p.avatar_url
  from public.profiles p
  where auth.uid() is not null and lower(p.username) = lower(u);
$$;
revoke all on function public.find_user(text) from public;
grant execute on function public.find_user(text) to authenticated;

-- New accounts: take the username from sign-up metadata when it is valid and free.
-- Google accounts arrive without one; the app asks them to pick one right after sign-in.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  wanted text := lower(nullif(trim(new.raw_user_meta_data ->> 'username'), ''));
  shown text;
begin
  if wanted is not null and not public.username_available(wanted) then
    wanted := null;
  end if;
  shown := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    wanted,
    split_part(new.email, '@', 1)
  );
  begin
    insert into public.profiles (id, display_name, username, avatar_url)
    values (new.id, shown, wanted, nullif(new.raw_user_meta_data ->> 'avatar_url', ''));
  exception when unique_violation then
    -- someone took the name between the check and the insert
    insert into public.profiles (id, display_name, avatar_url)
    values (new.id, shown, nullif(new.raw_user_meta_data ->> 'avatar_url', ''));
  end;
  return new;
end;
$$;

-- Users may change their own username, but never to a reserved one.
create or replace function public.guard_username() returns trigger
language plpgsql as $$
begin
  if new.username is not null and new.username is distinct from old.username and public.username_reserved(new.username) then
    raise exception 'That username is not available' using errcode = '23505';
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_guard_username on public.profiles;
create trigger profiles_guard_username before update on public.profiles
for each row execute function public.guard_username();
