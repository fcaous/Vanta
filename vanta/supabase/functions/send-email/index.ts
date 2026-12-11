// Supabase Auth "Send Email" hook. Supabase calls this instead of using its built-in mailer,
// and we deliver through Resend from your own domain with Vanta-branded messages.
//
// Secrets (supabase secrets set ...):
//   RESEND_API_KEY          from resend.com
//   SEND_EMAIL_HOOK_SECRET  the "v1,whsec_..." value Supabase shows when you enable the hook
//   MAIL_FROM               e.g. "Vanta <accounts@yourdomain.com>" (domain must be verified in Resend)
import { Webhook } from "https://esm.sh/standardwebhooks@1.0.0";
import { isKind, render } from "./templates.ts";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const fail = (status: number, message: string) => json(status, { error: { http_code: status, message } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return fail(405, "method not allowed");

  const secret = Deno.env.get("SEND_EMAIL_HOOK_SECRET")?.replace("v1,whsec_", "");
  const apiKey = Deno.env.get("RESEND_API_KEY");
  const from = Deno.env.get("MAIL_FROM");
  if (!secret || !apiKey || !from) return fail(500, "email hook is not configured");

  const payload = await req.text();
  let data: {
    user: { email: string; new_email?: string };
    email_data: { token: string; token_new?: string; email_action_type: string };
  };
  try {
    data = new Webhook(secret).verify(payload, Object.fromEntries(req.headers)) as typeof data;
  } catch {
    return fail(401, "bad signature");
  }

  const { user, email_data: e } = data;
  const kind = e.email_action_type;
  if (!isKind(kind)) return fail(400, `unsupported email type: ${kind}`);

  // With "secure email change" Supabase sends one code to the old address and one to the new.
  const sends: { to: string; code: string }[] = [];
  if (kind === "email_change") {
    if (e.token) sends.push({ to: user.email, code: e.token });
    if (e.token_new && user.new_email) sends.push({ to: user.new_email, code: e.token_new });
    if (!sends.length && e.token) sends.push({ to: user.new_email ?? user.email, code: e.token });
  } else {
    sends.push({ to: user.email, code: e.token });
  }

  for (const s of sends) {
    const m = render(kind, s.code);
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [s.to], subject: m.subject, html: m.html, text: m.text }),
    });
    if (!r.ok) {
      console.error("resend failed", r.status, await r.text());
      return fail(502, "could not send email");
    }
  }
  return json(200, {});
});
