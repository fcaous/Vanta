import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

// PKCE keeps Google sign-in safe in the desktop app: the code that comes back through the browser
// is useless without the verifier stored here.
export const supabase = url && key ? createClient(url, key, { auth: { flowType: "pkce", persistSession: true, autoRefreshToken: true } }) : null;

export const supabaseUrl = url ?? "";
export const supabaseKey = key ?? "";

/**
 * Demo mode lets anyone in with any email, so it exists only while developing and in the
 * single-file test page. A release build that was made without Supabase keys is *not* demo mode:
 * it refuses to sign anyone in (see `unconfigured`).
 */
export const demoMode = !supabase && (import.meta.env.DEV || import.meta.env.MODE === "artifact");
export const unconfigured = !supabase && !demoMode;

export const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
export const isAndroidApp = isTauri && /Android/i.test(navigator.userAgent);
