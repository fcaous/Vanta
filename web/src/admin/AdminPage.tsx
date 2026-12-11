import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import "./admin.css";

/** Every table the admin can edit. Add a row here to expose another table. */
const TABLES = [
  { table: "app_config", pk: "key", label: "Settings", hint: "Feature switches, links and limits. Changes reach apps without an update.", fresh: { key: "new_setting", value: {} } },
  { table: "announcements", pk: "id", label: "Announcements", hint: "Messages shown to everyone while active.", fresh: { title: "", body: "", active: true } },
  { table: "app_releases", pk: "id", label: "Releases", hint: "Versions. Shown on the update screen.", fresh: { platform: "windows", version: "0.2.0", build: 2, url: "", notes: "", mandatory: false } },
] as const;

type Row = Record<string, unknown> & { _new?: boolean };

export function AdminPage() {
  const [authed, setAuthed] = useState<"checking" | "out" | "not-admin" | "in">("checking");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [tab, setTab] = useState<(typeof TABLES)[number]["table"]>("app_config");

  const check = async () => {
    if (!supabase) return setAuthed("out");
    const { data } = await supabase.auth.getSession();
    if (!data.session) return setAuthed("out");
    const { data: me } = await supabase.from("profiles").select("is_admin").eq("id", data.session.user.id).maybeSingle();
    setAuthed(me?.is_admin ? "in" : "not-admin");
  };

  useEffect(() => {
    void check();
  }, []);

  const signIn = async () => {
    setErr("");
    if (!supabase) return setErr("Supabase isn't configured in this build.");
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) return setErr("Wrong email or password.");
    await check();
  };

  if (authed === "checking") return <div className="adm-wrap" />;

  if (authed !== "in")
    return (
      <div className="adm-wrap adm-login">
        <h1>Vanta admin</h1>
        {authed === "not-admin" ? (
          <p className="adm-err">This account isn't an admin.</p>
        ) : (
          <>
            <input placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
            <input placeholder="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" onKeyDown={(e) => e.key === "Enter" && signIn()} />
            {err && <p className="adm-err">{err}</p>}
            <button onClick={signIn}>Sign in</button>
          </>
        )}
      </div>
    );

  const meta = TABLES.find((t) => t.table === tab)!;
  return (
    <div className="adm-wrap">
      <header className="adm-top">
        <h1>Vanta admin</h1>
        <button className="adm-ghost" onClick={() => void supabase?.auth.signOut().then(() => setAuthed("out"))}>Sign out</button>
      </header>
      <nav className="adm-tabs">
        {TABLES.map((t) => (
          <button key={t.table} aria-pressed={tab === t.table} onClick={() => setTab(t.table)}>
            {t.label}
          </button>
        ))}
      </nav>
      <p className="adm-hint">{meta.hint}</p>
      <TableEditor key={tab} table={meta.table} pk={meta.pk} fresh={meta.fresh} />
    </div>
  );
}

function TableEditor({ table, pk, fresh }: { table: string; pk: string; fresh: Record<string, unknown> }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [msg, setMsg] = useState("");

  const load = async () => {
    if (!supabase) return;
    const { data, error } = await supabase.from(table).select("*");
    if (error) return setMsg(error.message);
    setRows(((data ?? []) as Row[]).sort((a, b) => String(a[pk]).localeCompare(String(b[pk]))));
  };

  useEffect(() => {
    void load();
  }, [table]);

  const save = async (r: Row, text: string) => {
    setMsg("");
    let obj: Row;
    try {
      obj = JSON.parse(text) as Row;
    } catch (e) {
      return setMsg(`Not valid JSON: ${(e as Error).message}`);
    }
    if (table === "app_config") obj.updated_at = new Date().toISOString();
    const { error } = await supabase!.from(table).upsert(obj, { onConflict: pk });
    if (error) return setMsg(error.message);
    setMsg("Saved. Apps pick this up within a few minutes.");
    void load();
    void r;
  };

  const remove = async (id: unknown) => {
    if (!confirm("Delete this row?")) return;
    const { error } = await supabase!.from(table).delete().eq(pk, id as string);
    if (error) return setMsg(error.message);
    void load();
  };

  const toggle = async (r: Row) => {
    const v = { ...(r.value as Record<string, unknown>), enabled: !(r.value as { enabled?: boolean }).enabled };
    await save(r, JSON.stringify({ ...r, value: v, _new: undefined }));
  };

  const clean = (r: Row) => {
    const { _new, ...rest } = r;
    void _new;
    return rest;
  };

  return (
    <div className="adm-list">
      <div className="adm-actions">
        <button onClick={() => setRows((x) => [{ ...fresh, _new: true }, ...x])}>+ Add</button>
        <button className="adm-ghost" onClick={load}>Reload</button>
      </div>
      {msg && <p className="adm-msg">{msg}</p>}
      {rows.map((r) => (
        <RowCard key={String(r[pk] ?? `new-${Math.random()}`)} row={r} pk={pk} toggle={toggle} save={save} remove={remove} clean={clean} />
      ))}
      {rows.length === 0 && <p className="adm-hint">Nothing here yet.</p>}
    </div>
  );
}

function RowCard({ row, pk, toggle, save, remove, clean }: { row: Row; pk: string; toggle: (r: Row) => void; save: (r: Row, t: string) => void; remove: (id: unknown) => void; clean: (r: Row) => Row }) {
  const value = row.value as { enabled?: unknown } | undefined;
  const hasSwitch = value && typeof value === "object" && typeof value.enabled === "boolean";
  const [text, setText] = useState(() => JSON.stringify(clean(row), null, 2));
  const dirty = text !== JSON.stringify(clean(row), null, 2);
  return (
    <section className="adm-card">
      <header>
        <b>{row[pk] ? String(row[pk]) : "New row"}</b>
        {hasSwitch && (
          <button className={`adm-switch${value!.enabled ? " on" : ""}`} aria-pressed={!!value!.enabled} onClick={() => toggle(row)}>
            <i />
            {value!.enabled ? "On" : "Off"}
          </button>
        )}
      </header>
      <textarea value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} rows={Math.min(14, text.split("\n").length + 1)} />
      <footer>
        <button disabled={!dirty} onClick={() => save(row, text)}>Save</button>
        {row[pk] !== undefined && !row._new && (
          <button className="adm-danger" onClick={() => remove(row[pk])}>
            Delete
          </button>
        )}
      </footer>
    </section>
  );
}
