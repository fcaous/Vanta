// Branded Vanta emails. Pure functions, no runtime imports, so they run in Deno (the edge
// function) and in Node (the test).

export type EmailKind = "signup" | "recovery" | "magiclink" | "invite" | "email_change" | "email" | "reauthentication";

export type Rendered = { subject: string; html: string; text: string };

const COPY: Record<EmailKind, { subject: string; title: string; lead: string; note: string }> = {
  signup: {
    subject: "Confirm your Vanta account",
    title: "Confirm your email",
    lead: "Enter this code in Vanta to finish creating your account.",
    note: "If you didn't create a Vanta account, you can ignore this email.",
  },
  recovery: {
    subject: "Reset your Vanta password",
    title: "Reset your password",
    lead: "Enter this code in Vanta to choose a new password.",
    note: "If you didn't ask to reset your password, ignore this email. Your password stays the same.",
  },
  magiclink: {
    subject: "Your Vanta sign-in code",
    title: "Sign in to Vanta",
    lead: "Enter this code in Vanta to sign in.",
    note: "If you didn't try to sign in, you can ignore this email.",
  },
  email: {
    subject: "Your Vanta sign-in code",
    title: "Sign in to Vanta",
    lead: "Enter this code in Vanta to sign in.",
    note: "If you didn't try to sign in, you can ignore this email.",
  },
  invite: {
    subject: "You're invited to Vanta",
    title: "You're invited",
    lead: "Enter this code in Vanta to accept your invite and set up your account.",
    note: "If you weren't expecting this, you can ignore this email.",
  },
  email_change: {
    subject: "Confirm your new Vanta email",
    title: "Confirm your new email",
    lead: "Enter this code in Vanta to confirm the change of email address.",
    note: "If you didn't ask to change your email, secure your account by resetting your password.",
  },
  reauthentication: {
    subject: "Confirm it's you",
    title: "Confirm it's you",
    lead: "Enter this code in Vanta to confirm this change.",
    note: "If this wasn't you, reset your password right away.",
  },
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function isKind(k: string): k is EmailKind {
  return k in COPY;
}

/** Codes are 6 digits. Shown as "123 456" for easier reading, still pastes as digits. */
const spaced = (code: string) => (code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code);

export function render(kind: EmailKind, code: string): Rendered {
  const c = COPY[kind];
  const shown = esc(spaced(code));
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark light"><title>${esc(c.title)}</title></head>
<body style="margin:0;padding:0;background:#07070a;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#07070a;padding:40px 16px;">
<tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:440px;background:#101015;border:1px solid #23232b;border-radius:16px;">
<tr><td style="padding:34px 32px 8px;font-family:-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;">
<div style="font-size:15px;font-weight:800;letter-spacing:0.28em;color:#ffffff;">VANTA</div>
<h1 style="margin:26px 0 8px;font-size:24px;line-height:1.2;font-weight:760;color:#ffffff;">${esc(c.title)}</h1>
<p style="margin:0 0 22px;font-size:15px;line-height:1.55;color:#a6a6b3;">${esc(c.lead)}</p>
<div style="margin:0 0 22px;padding:18px 0;text-align:center;border-radius:12px;background:#07070a;border:1px solid #2a2a33;font-size:34px;font-weight:760;letter-spacing:0.18em;color:#ffffff;font-family:'SF Mono',Consolas,Menlo,monospace;">${shown}</div>
<p style="margin:0 0 6px;font-size:13px;line-height:1.5;color:#7b7b88;">This code expires in 1 hour and works once.</p>
<p style="margin:0 0 30px;font-size:13px;line-height:1.5;color:#7b7b88;">${esc(c.note)}</p>
</td></tr></table>
<p style="max-width:440px;margin:18px 0 0;font-family:-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;font-size:12px;color:#5d5d69;">Vanta will never ask you for this code anywhere except inside the app.</p>
</td></tr></table></body></html>`;
  const text = `${c.title}\n\n${c.lead}\n\n    ${spaced(code)}\n\nThis code expires in 1 hour and works once.\n${c.note}\n\nVanta will never ask you for this code anywhere except inside the app.\n`;
  return { subject: c.subject, html, text };
}
