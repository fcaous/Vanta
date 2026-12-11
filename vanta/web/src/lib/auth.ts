import type { Session } from "@supabase/supabase-js";
import { invoke } from "@tauri-apps/api/core";
import { demoMode, isAndroidApp, isTauri, supabase, supabaseKey, supabaseUrl } from "./supabase";
import { checkPassword, checkUsername, normalizeUsername } from "./validate";

/** `username` is null when the account has none yet (Google sign-ups), undefined when unknown. */
export type User = { id: string; email: string; name: string; username?: string | null; avatar?: string };
export type Result<T = {}> = ({ error?: undefined } & T) | { error: string };
export type AuthOk = Result<{ user: User }>;
export type NeedsCode = { needsCode: string };

export const googleSupported = !!supabase && !isAndroidApp;

// Only reachable in development and the test page (see demoMode). Release builds never get here.
const demoUser = (who: string): User => {
  const name = who.split("@")[0] || "demo";
  return { id: who.toLowerCase(), email: who.includes("@") ? who : "", name, username: normalizeUsername(name) };
};
const NOT_CONFIGURED = "This build of Vanta isn't connected to an account server. Please install the latest version.";
const BAD_LOGIN = "Incorrect username or password.";

// While someone is resetting a password they are briefly signed in. Don't let the app treat that as a login.
let holding = false;

const nice = (m: string) => {
  const l = m.toLowerCase();
  if (l.includes("invalid login")) return BAD_LOGIN;
  if (l.includes("token has expired") || l.includes("invalid") && l.includes("token")) return "That code is wrong or has expired. Request a new one.";
  if (l.includes("rate limit") || l.includes("too many")) return "Too many attempts. Wait a minute and try again.";
  if (l.includes("same password")) return "Choose a password you haven't used before.";
  if (l.includes("weak") || l.includes("password should")) return "That password is too weak. Try something longer.";
  if (l.includes("failed to fetch") || l.includes("networkerror") || l.includes("load failed")) return "Can't reach the server. Check your connection.";
  return m;
};

async function profile(id: string): Promise<{ username: string | null; name?: string; avatar?: string } | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.from("profiles").select("username, display_name, avatar_url").eq("id", id).maybeSingle();
  if (error || !data) return null;
  return { username: data.username, name: data.display_name ?? undefined, avatar: data.avatar_url ?? undefined };
}

async function toUser(s: Session | null): Promise<User | null> {
  if (!s?.user) return null;
  const email = s.user.email ?? "";
  const meta = s.user.user_metadata ?? {};
  const p = await profile(s.user.id);
  return {
    id: s.user.id,
    email,
    name: p?.name || p?.username || (meta.full_name as string | undefined) || (meta.name as string | undefined) || email.split("@")[0],
    username: p ? p.username : undefined,
    avatar: p?.avatar || (meta.avatar_url as string | undefined),
  };
}

export async function currentUser(): Promise<User | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return toUser(data.session);
}

export function onAuth(cb: (u: User | null) => void) {
  if (!supabase) return () => {};
  let last: User | null = null;
  const { data } = supabase.auth.onAuthStateChange((event, s) => {
    if (holding || event === "TOKEN_REFRESHED" || event === "PASSWORD_RECOVERY") return;
    // supabase-js re-fires SIGNED_IN on window focus; don't hit the database each time.
    if (event === "SIGNED_IN" && s?.user && last?.id === s.user.id) return;
    // Don't call back into supabase from inside this callback (it would deadlock the auth lock).
    setTimeout(async () => {
      last = await toUser(s);
      cb(last);
    }, 0);
  });
  return () => data.subscription.unsubscribe();
}

/** Sign in with a username or an email. */
export async function signIn(identifier: string, password: string): Promise<AuthOk | NeedsCode | { error: string }> {
  const id = identifier.trim().toLowerCase().replace(/^@/, "");
  if (!supabase) return demoMode && id && password.length >= 8 ? { user: demoUser(id) } : { error: demoMode ? BAD_LOGIN : NOT_CONFIGURED };
  if (!id || !password) return { error: BAD_LOGIN };

  if (id.includes("@")) {
    const { data, error } = await supabase.auth.signInWithPassword({ email: id, password });
    if (error) {
      if (error.message.toLowerCase().includes("not confirmed")) return { needsCode: id };
      return { error: nice(error.message) };
    }
    const user = await toUser(data.session);
    return user ? { user } : { error: BAD_LOGIN };
  }

  // Usernames are resolved on the server so nobody can look up another person's email.
  let res: Response;
  try {
    res = await fetch(`${supabaseUrl}/functions/v1/sign-in`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: supabaseKey, Authorization: `Bearer ${supabaseKey}` },
      body: JSON.stringify({ identifier: id, password }),
    });
  } catch {
    return { error: "Can't reach the server. Check your connection." };
  }
  const body = (await res.json().catch(() => ({}))) as { session?: { access_token: string; refresh_token: string }; error?: string; code?: string; email?: string };
  if (body.code === "email_not_confirmed" && body.email) return { needsCode: body.email };
  if (!res.ok || !body.session) return { error: res.status === 429 ? nice("rate limit") : body.error || BAD_LOGIN };
  const { data, error } = await supabase.auth.setSession(body.session);
  if (error) return { error: nice(error.message) };
  const user = await toUser(data.session);
  return user ? { user } : { error: BAD_LOGIN };
}

export async function usernameFree(name: string): Promise<boolean | null> {
  const u = normalizeUsername(name);
  if (checkUsername(u)) return false;
  if (!supabase) return true;
  const { data, error } = await supabase.rpc("username_available", { u });
  return error ? null : data === true;
}

export async function signUp(username: string, email: string, password: string): Promise<AuthOk | NeedsCode | { error: string }> {
  const name = normalizeUsername(username);
  const bad = checkUsername(name) || checkPassword(password, { username: name, email });
  if (bad) return { error: bad };
  if (!supabase) return demoMode ? { user: { ...demoUser(email), name, username: name } } : { error: NOT_CONFIGURED };
  if ((await usernameFree(name)) === false) return { error: "That username is taken." };
  const { data, error } = await supabase.auth.signUp({ email: email.trim(), password, options: { data: { username: name } } });
  if (error) return { error: nice(error.message) };
  // With email confirmation on, an existing address comes back as a user with no identities.
  if (data.user && data.user.identities?.length === 0) return { error: "An account with this email already exists. Try signing in." };
  if (!data.session) return { needsCode: email.trim() };
  const user = await toUser(data.session);
  return user ? { user } : { needsCode: email.trim() };
}

export async function verifySignupCode(email: string, code: string): Promise<AuthOk> {
  if (!supabase) return { error: NOT_CONFIGURED };
  const { data, error } = await supabase.auth.verifyOtp({ email, token: code.replace(/\s/g, ""), type: "signup" });
  if (error) return { error: nice(error.message) };
  const user = await toUser(data.session);
  return user ? { user } : { error: "Couldn't finish signing in. Try again." };
}

export async function resendSignupCode(email: string): Promise<Result> {
  if (!supabase) return { error: NOT_CONFIGURED };
  const { error } = await supabase.auth.resend({ type: "signup", email });
  return error ? { error: nice(error.message) } : {};
}

/** Always reports success so the screen can't be used to discover which emails have accounts. */
export async function requestReset(email: string): Promise<Result> {
  if (!supabase) return { error: NOT_CONFIGURED };
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim());
  if (error && /rate limit|too many|fetch/i.test(error.message)) return { error: nice(error.message) };
  return {};
}

/** Step 1 of a reset: check the emailed code. The session is held back from the app until step 2 finishes. */
export async function verifyResetCode(email: string, code: string): Promise<Result> {
  if (!supabase) return { error: NOT_CONFIGURED };
  holding = true;
  const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.replace(/\s/g, ""), type: "recovery" });
  if (error) {
    holding = false;
    return { error: nice(error.message) };
  }
  return {};
}

/** Step 2 of a reset: set the new password and finish signing in. */
export async function finishReset(password: string): Promise<AuthOk> {
  if (!supabase) return { error: NOT_CONFIGURED };
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: nice(error.message) };
  holding = false;
  const { data: s } = await supabase.auth.getSession();
  const user = await toUser(s.session);
  return user ? { user } : { error: "Password changed. Please sign in." };
}

export async function abortReset() {
  holding = false;
  await supabase?.auth.signOut();
}

export async function setUsername(name: string): Promise<Result<{ username: string }>> {
  const u = normalizeUsername(name);
  const bad = checkUsername(u);
  if (bad) return { error: bad };
  if (!supabase) return { username: u };
  const { data: s } = await supabase.auth.getUser();
  if (!s.user) return { error: "You're signed out. Sign in again." };
  const { error } = await supabase.from("profiles").update({ username: u }).eq("id", s.user.id);
  if (error) return { error: error.code === "23505" ? "That username is taken." : nice(error.message) };
  return { username: u };
}

// ---- Google -------------------------------------------------------------------------------------

/**
 * Desktop app: open the system browser and catch the redirect on a one-shot loopback port.
 * Browser: normal full-page redirect (the session is picked up when the page loads again).
 * Returns `{}` when the page is about to navigate away.
 */
export async function signInWithGoogle(): Promise<AuthOk | { error: string } | { redirected: true }> {
  if (!supabase) return { error: NOT_CONFIGURED };
  if (!isTauri) {
    const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + location.pathname } });
    return error ? { error: nice(error.message) } : { redirected: true };
  }
  try {
    const port = await invoke<number>("oauth_begin");
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `http://127.0.0.1:${port}/callback`, skipBrowserRedirect: true, queryParams: { prompt: "select_account" } },
    });
    if (error || !data.url) {
      invoke("oauth_cancel").catch(() => {});
      return { error: error ? nice(error.message) : "Couldn't start Google sign-in." };
    }
    const waiting = invoke<string>("oauth_finish");
    await invoke("open_url", { url: data.url });
    const target = await waiting;
    const q = new URL(target, "http://127.0.0.1").searchParams;
    const err = q.get("error_description") || q.get("error");
    if (err) return { error: err === "access_denied" ? "Google sign-in was cancelled." : err };
    const code = q.get("code");
    if (!code) return { error: "Google sign-in didn't finish. Try again." };
    const res = await supabase.auth.exchangeCodeForSession(code);
    if (res.error) return { error: nice(res.error.message) };
    const user = await toUser(res.data.session);
    return user ? { user } : { error: "Couldn't finish signing in. Try again." };
  } catch (e) {
    const m = String(e);
    return { error: m === "cancelled" ? "Google sign-in was cancelled." : m.replace(/^Error:\s*/, "") };
  }
}

export function cancelGoogle() {
  if (isTauri) invoke("oauth_cancel").catch(() => {});
}

export async function signOut() {
  holding = false;
  await supabase?.auth.signOut();
}
