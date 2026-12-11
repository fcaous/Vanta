import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { EyeIcon, EyeOffIcon } from "../components/Icons";
import mark from "../assets/brand/vanta-mark.png";
import { demoMode, unconfigured } from "../lib/supabase";
import {
  abortReset, cancelGoogle, finishReset, googleSupported, requestReset, resendSignupCode, signIn, signInWithGoogle,
  signUp, usernameFree, verifyResetCode, verifySignupCode, type User,
} from "../lib/auth";
import { checkCode, checkEmail, checkPassword, checkUsername, normalizeUsername } from "../lib/validate";

type View = "signin" | "signup" | "verify" | "forgot" | "reset";
type Msg = { kind: "error" | "info"; text: string } | null;

const perks = [
  ["Synced lyrics", "Follow every word as it plays."],
  ["Offline downloads", "Keep your favourites without a connection."],
  ["Your taste, learned", "Mixes built around what you actually play."],
];

const GoogleG = () => (
  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
);

function Password({ value, onChange, create, placeholder = "At least 8 characters", label = "Password" }: { value: string; onChange: (v: string) => void; create?: boolean; placeholder?: string; label?: string }) {
  const [show, setShow] = useState(false);
  return (
    <label>
      <span>{label}</span>
      <div className="au-pass">
        <input type={show ? "text" : "password"} autoComplete={create ? "new-password" : "current-password"} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
        <button type="button" aria-label={show ? "Hide password" : "Show password"} onClick={() => setShow((v) => !v)}>
          {show ? <EyeOffIcon size={19} /> : <EyeIcon size={19} />}
        </button>
      </div>
    </label>
  );
}

export function Login({ onDone }: { onDone: (u: User) => void }) {
  const [view, setView] = useState<View>("signin");
  const [identifier, setIdentifier] = useState("");
  const [username, setUsernameField] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [google, setGoogle] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const [free, setFree] = useState<boolean | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [codeFor, setCodeFor] = useState<"signup" | "reset">("signup");
  const verified = useRef(false); // reset code already accepted, only the new password is left

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  // live "is this username free" on the sign-up form
  const uname = normalizeUsername(username);
  const unameBad = view === "signup" && uname ? checkUsername(uname) : null;
  useEffect(() => {
    setFree(null);
    if (view !== "signup" || !uname || checkUsername(uname)) return;
    const t = setTimeout(() => usernameFree(uname).then(setFree), 400);
    return () => clearTimeout(t);
  }, [uname, view]);

  const go = (v: View) => {
    if (view === "reset" && verified.current) abortReset();
    verified.current = false;
    setView(v);
    setMsg(null);
    setCode("");
    setPassword("");
  };

  const toCode = (to: string, kind: "signup" | "reset", text: string) => {
    setEmail(to);
    setCodeFor(kind);
    setCooldown(30);
    setCode("");
    setPassword("");
    setView(kind === "signup" ? "verify" : "reset");
    setMsg({ kind: "info", text });
  };

  const fail = (text: string) => {
    setMsg({ kind: "error", text });
    return false;
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setMsg(null);

    if (view === "signin") {
      if (!identifier.trim()) return fail("Enter your username or email.");
      if (!password) return fail("Enter your password.");
      setBusy(true);
      const r = await signIn(identifier, password);
      setBusy(false);
      if ("needsCode" in r) {
        resendSignupCode(r.needsCode).catch(() => {});
        return toCode(r.needsCode, "signup", "Your email isn't confirmed yet. We sent you a new code.");
      }
      if (r.error !== undefined) return fail(r.error);
      return onDone(r.user);
    }

    if (view === "signup") {
      const bad = checkUsername(uname) || checkEmail(email) || checkPassword(password, { username: uname, email });
      if (bad) return fail(bad);
      setBusy(true);
      const r = await signUp(uname, email, password);
      setBusy(false);
      if ("needsCode" in r) return toCode(r.needsCode, "signup", `We emailed a 6-digit code to ${r.needsCode}.`);
      if (r.error !== undefined) return fail(r.error);
      return onDone(r.user);
    }

    if (view === "verify") {
      const bad = checkCode(code);
      if (bad) return fail(bad);
      setBusy(true);
      const r = await verifySignupCode(email, code);
      setBusy(false);
      if (r.error !== undefined) return fail(r.error);
      return onDone(r.user);
    }

    if (view === "forgot") {
      const bad = checkEmail(email);
      if (bad) return fail(bad);
      setBusy(true);
      const r = await requestReset(email);
      setBusy(false);
      if (r.error !== undefined) return fail(r.error);
      return toCode(email.trim(), "reset", `If ${email.trim()} has an account, we sent it a 6-digit code.`);
    }

    if (view === "reset") {
      const bad = (!verified.current && checkCode(code)) || checkPassword(password, { email });
      if (bad) return fail(bad);
      setBusy(true);
      if (!verified.current) {
        const v = await verifyResetCode(email, code);
        if (v.error !== undefined) {
          setBusy(false);
          return fail(v.error);
        }
        verified.current = true;
      }
      const r = await finishReset(password);
      setBusy(false);
      if (r.error !== undefined) return fail(r.error);
      verified.current = false;
      return onDone(r.user);
    }
  };

  const resend = async () => {
    if (cooldown > 0 || busy) return;
    setMsg(null);
    const r = codeFor === "signup" ? await resendSignupCode(email) : await requestReset(email);
    if (r.error !== undefined) return fail(r.error);
    setCooldown(30);
    setMsg({ kind: "info", text: "New code sent. Check your inbox (and spam)." });
  };

  const withGoogle = async () => {
    setMsg(null);
    setGoogle(true);
    const r = await signInWithGoogle();
    setGoogle(false);
    if ("redirected" in r) return;
    if (r.error !== undefined) return fail(r.error);
    onDone(r.user);
  };

  const tabbed = view === "signin" || view === "signup";
  const title: Record<View, [string, string]> = {
    signin: ["Welcome back", "Sign in to pick up where you left off."],
    signup: ["Create your account", "One account for every device you play on."],
    verify: ["Check your email", `Enter the 6-digit code we sent to ${email}.`],
    forgot: ["Reset your password", "We'll email you a code to set a new one."],
    reset: ["Set a new password", `Enter the code we sent to ${email} and choose a new password.`],
  };

  return (
    <div className="au">
      <i className="au-glow a" />
      <i className="au-glow b" />

      <aside className="au-brand">
        <img src={mark} alt="Vanta" />
        <h2>Music that feels like yours.</h2>
        <ul>
          {perks.map(([t, d]) => (
            <li key={t}>
              <b>{t}</b>
              <span>{d}</span>
            </li>
          ))}
        </ul>
      </aside>

      <motion.main className="au-pane" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}>
        <img className="au-mark" src={mark} alt="" />
        {tabbed && (
          <div className="au-tabs" role="tablist">
            <button role="tab" aria-selected={view === "signin"} onClick={() => go("signin")}>
              Sign in
            </button>
            <button role="tab" aria-selected={view === "signup"} onClick={() => go("signup")}>
              Create account
            </button>
          </div>
        )}

        <h1>{title[view][0]}</h1>
        <p className="au-sub">{title[view][1]}</p>

        {unconfigured && (
          <p className="au-msg error" role="alert">
            This build isn't connected to an account server, so nobody can sign in. Install the latest version of Vanta.
          </p>
        )}

        {tabbed && googleSupported && (
          <>
            <button className="au-google" type="button" onClick={withGoogle} disabled={google || busy}>
              <GoogleG />
              {google ? "Finish in your browser…" : "Continue with Google"}
            </button>
            {google && (
              <p className="au-wait">
                A browser window opened. <button onClick={() => { cancelGoogle(); }}>Cancel</button>
              </p>
            )}
            <div className="au-or">
              <span>or</span>
            </div>
          </>
        )}

        <form onSubmit={submit} noValidate>
          {view === "signin" && (
            <label>
              <span>Username or email</span>
              <input autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="username or you@example.com" value={identifier} onChange={(e) => setIdentifier(e.target.value)} />
            </label>
          )}

          {view === "signup" && (
            <>
              <label>
                <span>Username</span>
                <div className="au-at">
                  <b>@</b>
                  <input autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={21} placeholder="yourname" value={username} onChange={(e) => setUsernameField(e.target.value)} />
                </div>
              </label>
              {uname && (unameBad || free !== null) && (
                <p className={`au-hint ${unameBad || free === false ? "error" : "ok"}`}>{unameBad ? unameBad : free === false ? "That username is taken." : `@${uname} is available`}</p>
              )}
              <label>
                <span>Email</span>
                <input type="email" inputMode="email" autoComplete="email" autoCapitalize="none" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
              </label>
            </>
          )}

          {view === "forgot" && (
            <label>
              <span>Email</span>
              <input type="email" inputMode="email" autoComplete="email" autoCapitalize="none" autoFocus placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
          )}

          {(view === "verify" || view === "reset") && !verified.current && (
            <label>
              <span>6-digit code</span>
              <input className="au-code" inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={7} placeholder="000 000" value={code} onChange={(e) => setCode(e.target.value.replace(/[^\d ]/g, ""))} />
            </label>
          )}

          {(view === "signin" || view === "signup") && <Password value={password} onChange={setPassword} create={view === "signup"} />}
          {view === "reset" && <Password value={password} onChange={setPassword} create label="New password" />}

          {view === "signin" && (
            <button type="button" className="au-link" onClick={() => go("forgot")}>
              Forgot password?
            </button>
          )}

          {msg && <p className={`au-msg ${msg.kind}`} role={msg.kind === "error" ? "alert" : "status"}>{msg.text}</p>}

          <button className="au-go" type="submit" disabled={busy || google || unconfigured}>
            {busy
              ? "One moment…"
              : { signin: "Sign in", signup: "Create account", verify: "Confirm email", forgot: "Send code", reset: "Change password" }[view]}
          </button>
        </form>

        {(view === "verify" || view === "reset") && (
          <p className="au-switch">
            {cooldown > 0 ? (
              <span>Resend code in {cooldown}s</span>
            ) : (
              <button onClick={resend}>Resend code</button>
            )}
          </p>
        )}

        {demoMode && <p className="au-demo">Demo mode (development only): any username or email and a password of 8 or more characters will sign you in.</p>}

        <p className="au-switch">
          {tabbed ? (
            view === "signin" ? (
              <>New to Vanta? <button onClick={() => go("signup")}>Create one</button></>
            ) : (
              <>Already have an account? <button onClick={() => go("signin")}>Sign in</button></>
            )
          ) : (
            <button onClick={() => go("signin")}>Back to sign in</button>
          )}
        </p>
      </motion.main>
    </div>
  );
}
