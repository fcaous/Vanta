# Vanta

Music player. Rust core, React UI, Tauri 2 shell. Android first, then Windows, Linux and the rest. Supabase keeps accounts, playlists, likes and history in sync across devices.

## Layout

- `core/` Rust crate: `Provider` trait, in-app YouTube Music resolver (`innertube.rs`, no external binary, works on Android), lrclib synced lyrics. `yt.rs` (yt-dlp) is desktop-only behind the `ytdlp` feature.
- `server/resolver/` Optional fallback server: proxies audio when on-device extraction is blocked.
- `web/` React + TypeScript UI. This is the real app UI used by every platform.
- `web/src-tauri/` Tauri 2 shell (desktop and Android). Exposes the Rust core as commands: `search`, `stream_url`, `lyrics`, `import_playlist`.
- `supabase/schema.sql` Database, row level security, admin tables (`app_config`, `announcements`, `app_releases`).
- `tools/` Placeholder art generator and screenshot scripts.
- `.github/workflows/android-apk.yml` Builds, signs and publishes the APK.

## Run the UI

```
cd web
npm install
npm run dev
```

Without Supabase keys, `npm run dev` runs in demo mode (any username or email plus an 8+ character password signs in). Release builds have no demo mode and refuse to sign anyone in. See `supabase/SETUP-AUTH.md` for accounts, Google and email setup.

## Hear real songs on your computer

The published test page cannot reach other sites, so real songs need the resolver server running on your machine.

```
pip install yt-dlp
cd server/resolver
RESOLVER_KEY=pick-a-secret node index.mjs
```

On Windows PowerShell use `$env:RESOLVER_KEY="pick-a-secret"; node index.mjs`. Then in another terminal:

```
cd web
npm install
npm run dev
```

Open `http://localhost:5173/?resolver=http://localhost:8787&key=pick-a-secret`. The address is remembered after the first visit. To try it on your phone, use your computer's local IP address in both places. Search, playback and lyrics then run through the server. The APK does the same work on the device itself.

## Single-file test build

```
cd web
npm run build:artifact
```

Outputs `web/dist-artifact/index.html`.

## Build the APK locally

Needs Rust (stable), JDK 17, Android SDK + NDK 27, and `NDK_HOME` set.

```
cd web
npm install
npx tauri android init
npx tauri android build --apk
```

## Build the Windows app locally

Needs Rust (stable, MSVC toolchain), Node 20+, and the Visual Studio C++ Build Tools. WebView2 ships with Windows 10/11.

```
cd web
npm install
npx tauri build --bundles nsis
```

The installer is `web/src-tauri/target/release/bundle/nsis/Vanta_0.1.0_x64-setup.exe`. For a quick run without installing: `npx tauri dev`.

## Build the Windows installer on GitHub

Run the "Windows installer" workflow by hand, or push a tag like `v0.1.0`. It attaches `Vanta-setup.exe` to the run (and the release for tags). It needs no signing secrets; Windows SmartScreen will warn until the installer is code-signed.

## Build the APK on GitHub

Add these repository secrets, then push a tag like `v0.1.0` or run the workflow by hand. The signed `vanta.apk` is attached to the release.

- `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
- `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`

Create the keystore once and keep it safe, because every future update must be signed with the same key:

```
keytool -genkeypair -v -keystore vanta.jks -alias vanta -keyalg RSA -keysize 2048 -validity 10000
base64 -w0 vanta.jks
```

## Supabase

Run `supabase/schema.sql` in the SQL editor, copy the project URL and anon key into `web/.env` (see `.env.example`), and set `is_admin = true` on your own row in `profiles` to use the admin tables.

## Known gaps

- Songs are no longer bundled. Home, New and Top Charts load real songs from YouTube Music's Songs search. In a plain browser that needs the resolver server.
- The Windows layout (sidebar, top search bar, bottom player) shows when the window is 900px or wider. Library, Downloads and the full-screen player still use the phone layouts inside it.
- Stream resolution runs on the device through YouTube's app API. YouTube changes client versions and token rules often; update `innertube_clients` in `app_config` (Supabase) instead of shipping a new APK, and keep the fallback server running as a safety net.
- The resolver's network behavior is untested; it compiles and its parsing tests pass.
- The admin panel UI is not built yet; the tables it will use are in the schema.
