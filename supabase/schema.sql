create extension if not exists "pgcrypto";

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  avatar_url text,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, split_part(new.email, '@', 1));
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from public.profiles where id = auth.uid()), false);
$$;

create table public.playlists (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users (id) on delete cascade,
  name text not null,
  cover text,
  is_public boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.playlist_tracks (
  playlist_id uuid not null references public.playlists (id) on delete cascade,
  position integer not null,
  track_id text not null,
  track jsonb not null,
  added_at timestamptz not null default now(),
  primary key (playlist_id, position)
);

create table public.liked_tracks (
  user_id uuid not null references auth.users (id) on delete cascade,
  track_id text not null,
  track jsonb not null,
  liked_at timestamptz not null default now(),
  primary key (user_id, track_id)
);

create table public.play_history (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  track_id text not null,
  track jsonb not null,
  seconds integer not null default 0,
  played_at timestamptz not null default now()
);
create index play_history_user_time on public.play_history (user_id, played_at desc);

create table public.user_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table public.app_config (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.app_releases (
  id uuid primary key default gen_random_uuid(),
  platform text not null check (platform in ('android', 'windows', 'linux', 'macos', 'ios', 'web')),
  version text not null,
  build integer not null,
  url text not null,
  notes text,
  mandatory boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.playlists enable row level security;
alter table public.playlist_tracks enable row level security;
alter table public.liked_tracks enable row level security;
alter table public.play_history enable row level security;
alter table public.user_settings enable row level security;
alter table public.app_config enable row level security;
alter table public.announcements enable row level security;
alter table public.app_releases enable row level security;

create policy "profiles read own or admin" on public.profiles for select using (id = auth.uid() or public.is_admin());
create policy "profiles update own" on public.profiles for update using (id = auth.uid()) with check (id = auth.uid() and is_admin = (select is_admin from public.profiles where id = auth.uid()));
create policy "profiles admin all" on public.profiles for all using (public.is_admin()) with check (public.is_admin());

create policy "playlists owner all" on public.playlists for all using (owner = auth.uid()) with check (owner = auth.uid());
create policy "playlists public read" on public.playlists for select using (is_public);

create policy "playlist tracks owner all" on public.playlist_tracks for all
  using (exists (select 1 from public.playlists p where p.id = playlist_id and p.owner = auth.uid()))
  with check (exists (select 1 from public.playlists p where p.id = playlist_id and p.owner = auth.uid()));
create policy "playlist tracks public read" on public.playlist_tracks for select
  using (exists (select 1 from public.playlists p where p.id = playlist_id and p.is_public));

create policy "liked owner all" on public.liked_tracks for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "history owner all" on public.play_history for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "settings owner all" on public.user_settings for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "config public read" on public.app_config for select using (true);
create policy "config admin write" on public.app_config for all using (public.is_admin()) with check (public.is_admin());

create policy "announcements public read" on public.announcements for select using (active or public.is_admin());
create policy "announcements admin write" on public.announcements for all using (public.is_admin()) with check (public.is_admin());

create policy "releases public read" on public.app_releases for select using (true);
create policy "releases admin write" on public.app_releases for all using (public.is_admin()) with check (public.is_admin());

insert into public.app_config (key, value) values
  ('maintenance', '{"enabled": false, "message": ""}'),
  ('min_build_android', '1'),
  ('feature_flags', '{"lyrics": true, "downloads": true, "import": true}')
on conflict (key) do nothing;

create table public.tracks (
  short text primary key,
  key text not null unique,
  title text not null,
  artist text not null,
  album text,
  duration_s integer not null default 0,
  cover text,
  source text not null,
  source_id text not null,
  plays integer not null default 0,
  first_played_at timestamptz not null default now(),
  last_played_at timestamptz not null default now()
);

create table public.lyrics_sync (
  track_key text primary key,
  version integer not null default 1,
  source text not null,
  lines jsonb not null,
  created_at timestamptz not null default now()
);

alter table public.tracks enable row level security;
alter table public.lyrics_sync enable row level security;

create policy "tracks public read" on public.tracks for select using (true);
create policy "tracks signed-in insert" on public.tracks for insert to authenticated with check (true);
create policy "tracks signed-in update" on public.tracks for update to authenticated using (true) with check (true);
create policy "lyrics sync public read" on public.lyrics_sync for select using (true);
create policy "lyrics sync admin write" on public.lyrics_sync for all using (public.is_admin()) with check (public.is_admin());

insert into public.app_config (key, value) values
  ('discord_url', '""'),
  ('latest_build_android', '1'),
  ('latest_build_windows', '1'),
  ('latest_build_linux', '1'),
  ('min_build_windows', '1'),
  ('min_build_linux', '1')
on conflict (key) do nothing;

-- Usernames (also in migrations/20261210_usernames.sql)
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
