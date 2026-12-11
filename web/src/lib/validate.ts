// Account field rules. The username rule is mirrored in the database (profiles_username_format)
// and in the sign-in edge function, so change all three together.

export const USERNAME_RE = /^[a-z0-9](?:[a-z0-9_.]{1,18})[a-z0-9]$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const RESERVED = new Set([
  "admin", "administrator", "root", "support", "help", "staff", "team", "mod", "moderator",
  "vanta", "vantamusic", "official", "security", "system", "null", "undefined", "anonymous",
  "me", "you", "everyone", "api", "www", "mail", "noreply", "no_reply", "settings", "login", "signup",
]);

const COMMON = new Set([
  "password", "password1", "password123", "12345678", "123456789", "1234567890", "qwertyui", "qwerty123",
  "iloveyou", "11111111", "00000000", "abcd1234", "letmein1", "welcome1", "admin123", "vantamusic",
]);

export const normalizeUsername = (s: string) => s.trim().replace(/^@/, "").toLowerCase();

export function checkUsername(raw: string): string | null {
  const u = normalizeUsername(raw);
  if (u.length < 3) return "Usernames need at least 3 characters.";
  if (u.length > 20) return "Usernames can be at most 20 characters.";
  if (!/^[a-z0-9_.]+$/.test(u)) return "Use only letters, numbers, dots and underscores.";
  if (!USERNAME_RE.test(u)) return "Start and end with a letter or number.";
  if (RESERVED.has(u)) return "That username isn't available.";
  return null;
}

export const checkEmail = (raw: string): string | null => (EMAIL_RE.test(raw.trim()) ? null : "Enter a valid email address.");

export function checkPassword(pw: string, ctx: { username?: string; email?: string } = {}): string | null {
  if (pw.length < 8) return "Your password needs at least 8 characters.";
  if (new TextEncoder().encode(pw).length > 72) return "That password is too long (72 characters max).";
  const low = pw.toLowerCase();
  if (COMMON.has(low) || /^(.)\1+$/.test(pw)) return "That password is too easy to guess. Try something longer.";
  const name = ctx.username ? normalizeUsername(ctx.username) : "";
  const local = ctx.email ? ctx.email.split("@")[0].toLowerCase() : "";
  if ((name && low === name) || (local && low === local)) return "Your password can't be your username or email.";
  return null;
}

export const checkCode = (raw: string): string | null => (/^\d{6}$/.test(raw.replace(/\s/g, "")) ? null : "Enter the 6-digit code from your email.");

/** Turns a display name or email into a valid username to suggest. */
export function suggestUsername(from: string): string {
  let s = from.split("@")[0].toLowerCase().normalize("NFKD").replace(/[^a-z0-9_.]+/g, "").replace(/^[._]+|[._]+$/g, "");
  if (s.length < 3) s = (s + "listener").slice(0, 12);
  return s.slice(0, 20).replace(/[._]+$/g, "");
}
