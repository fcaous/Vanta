-- Discord Rich Presence settings and the invite link. Safe to run more than once.
-- Everything here is editable in the admin panel (?admin=1), table app_config.

insert into public.app_config (key, value) values (
  'discord_rpc',
  '{"enabled": true, "client_id": "", "button_label": "Join Discord", "button_url": "https://discord.gg/sE6uwXRwGX", "large_image": "vanta", "large_text": "Vanta"}'
) on conflict (key) do nothing;

update public.app_config set value = '"https://discord.gg/sE6uwXRwGX"'::jsonb, updated_at = now() where key = 'discord_url';
