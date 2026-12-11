import { useEffect, useState } from "react";
import { motion } from "motion/react";
import mark from "../assets/brand/vanta-mark.png";
import { setUsername, signOut, usernameFree, type User } from "../lib/auth";
import { checkUsername, normalizeUsername, suggestUsername } from "../lib/validate";

/** Shown once after Google sign-up (or any account without a username). Friends will find you by this. */
export function ChooseUsername({ user, onDone }: { user: User; onDone: (username: string) => void }) {
  const [name, setName] = useState(() => suggestUsername(user.email || user.name));
  const [free, setFree] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const u = normalizeUsername(name);
  const local = checkUsername(u);

  useEffect(() => {
    setFree(null);
    if (local) return;
    const t = setTimeout(() => usernameFree(u).then(setFree), 350);
    return () => clearTimeout(t);
  }, [u, local]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (local) return setErr(local);
    setBusy(true);
    setErr(null);
    const r = await setUsername(u);
    setBusy(false);
    if (r.error !== undefined) return setErr(r.error);
    onDone(r.username);
  };

  const hint = local && u.length > 0 ? { k: "error", t: local } : free === false ? { k: "error", t: "That username is taken." } : free ? { k: "ok", t: `@${u} is available` } : null;

  return (
    <div className="au">
      <i className="au-glow a" />
      <i className="au-glow b" />
      <motion.main className="au-pane" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}>
        <img className="au-mark" style={{ display: "block" }} src={mark} alt="Vanta" />
        <h1>Pick a username</h1>
        <p className="au-sub">This is how friends will find you on Vanta. You can change it later.</p>
        <form onSubmit={submit} noValidate>
          <label>
            <span>Username</span>
            <div className="au-at">
              <b>@</b>
              <input autoFocus autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={20} value={name} onChange={(e) => setName(e.target.value)} />
            </div>
          </label>
          {hint && <p className={`au-hint ${hint.k}`}>{hint.t}</p>}
          {err && <p className="au-msg error">{err}</p>}
          <button className="au-go" type="submit" disabled={busy || !!local || free === false}>
            {busy ? "One moment…" : "Continue"}
          </button>
        </form>
        <p className="au-switch">
          <button onClick={() => signOut().then(() => location.reload())}>Use a different account</button>
        </p>
      </motion.main>
    </div>
  );
}
