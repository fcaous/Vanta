# Real accounts: one-time setup

The app now refuses to sign anyone in unless it was built with your Supabase keys. Do these once.

## 1. Database
Run `supabase/migrations/20261210_usernames.sql` in the Supabase SQL editor (safe to re-run). It adds usernames (3-20 chars, unique ignoring case, reserved names blocked), `username_available()`, and `find_user()` for the friends tab later.

## 2. Edge functions
```
supabase functions deploy sign-in
supabase functions deploy send-email --no-verify-jwt
```
`sign-in` lets people log in with a username without exposing anyone's email.

## 3. Real emails (Resend)
1. Create a Resend account, verify your sending domain, create an API key.
2. `supabase secrets set RESEND_API_KEY=... MAIL_FROM="Vanta <accounts@yourdomain.com>"`
3. Dashboard > Authentication > Hooks > **Send Email** > choose the `send-email` function, generate the secret, then `supabase secrets set SEND_EMAIL_HOOK_SECRET="v1,whsec_..."`.
4. Dashboard > Authentication > Providers > Email: keep **Confirm email** on. Set **Email OTP length** to 6.

Emails contain a 6-digit code the user types into the app (no links, so it works in the .exe). Branding lives in `functions/send-email/templates.ts`.

## 4. Google sign-in
1. Google Cloud Console > APIs & Services > Credentials > OAuth client ID, type **Web application**. Authorized redirect URI: `https://<your-project-ref>.supabase.co/auth/v1/callback`.
2. Supabase > Authentication > Providers > Google: paste the client ID and secret, enable.
3. Supabase > Authentication > URL Configuration > Redirect URLs: add `http://127.0.0.1:*/callback` (the desktop app listens on a random local port).

## 5. Build the .exe
Add repository secrets `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (the anon key is meant to be public; row level security protects data). The Windows workflow now fails if they are missing.

## Not covered yet
Google sign-in on the Android app (button is hidden there). Friend requests themselves (usernames and `find_user` are ready).
