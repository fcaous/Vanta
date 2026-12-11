// Sign in with a username OR an email.
//
// The browser never learns which email belongs to a username: this function looks it up with the
// service role, signs in on the server, and returns only the session. Every failure gives the same
// message so it can't be used to find out which usernames or emails exist.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const out = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const BAD = "Incorrect username or password.";
const USERNAME = /^[a-z0-9](?:[a-z0-9_.]{1,18})[a-z0-9]$/;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return out(405, { error: "method not allowed" });

  let identifier = "";
  let password = "";
  try {
    const b = await req.json();
    identifier = String(b.identifier ?? "").trim().toLowerCase();
    password = String(b.password ?? "");
  } catch {
    return out(400, { error: BAD });
  }
  if (!identifier || !password || password.length > 256 || identifier.length > 254) return out(400, { error: BAD });

  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

  let email = identifier;
  if (!identifier.includes("@")) {
    if (!USERNAME.test(identifier)) return out(401, { error: BAD });
    const { data: p } = await admin.from("profiles").select("id").ilike("username", identifier).maybeSingle();
    if (!p) return out(401, { error: BAD });
    const { data: u } = await admin.auth.admin.getUserById(p.id);
    if (!u?.user?.email) return out(401, { error: BAD });
    email = u.user.email;
  }

  const anon = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { auth: { persistSession: false } });
  const { data, error } = await anon.auth.signInWithPassword({ email, password });
  if (error || !data.session) {
    // Unconfirmed emails are the one case the app needs to know about, so it can ask for the code.
    if (error?.message?.toLowerCase().includes("not confirmed")) return out(403, { error: "Confirm your email first.", code: "email_not_confirmed", email });
    return out(401, { error: BAD });
  }
  return out(200, { session: { access_token: data.session.access_token, refresh_token: data.session.refresh_token } });
});
