import { Fragment, useEffect, useRef } from "react";
import type { LLine } from "./parse";

export type Mode = "syllable" | "word" | "line";

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const LEAD = 0.7;
const HOLD = 1;

type Unit = { s: number; e: number };

function units(l: LLine, mode: Mode): Unit[] {
  const first = l.syl[0].s;
  const last = l.syl[l.syl.length - 1].e;
  if (mode === "line") return l.syl.map(() => ({ s: first, e: last }));
  if (mode === "syllable") return l.syl.map((x) => ({ s: x.s, e: x.e }));
  const out: Unit[] = [];
  let from = 0;
  l.syl.forEach((x, i) => {
    if (x.t.endsWith(" ") || i === l.syl.length - 1) {
      const u = { s: l.syl[from].s, e: x.e };
      for (let k = from; k <= i; k++) out.push(u);
      from = i + 1;
    }
  });
  return out;
}

function words(l: LLine): number[][] {
  const out: number[][] = [];
  let cur: number[] = [];
  l.syl.forEach((x, i) => {
    cur.push(i);
    if (x.t.endsWith(" ") || i === l.syl.length - 1) {
      out.push(cur);
      cur = [];
    }
  });
  return out;
}

export function Lyrics({
  lines,
  getTime,
  onSeek,
  mode = "syllable",
}: {
  lines: LLine[];
  getTime: () => number;
  onSeek: (s: number) => void;
  mode?: Mode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const rows = useRef<(HTMLDivElement | null)[]>([]);
  const syls = useRef<HTMLSpanElement[][]>([]);

  useEffect(() => {
    const U = lines.map((l) => units(l, mode));
    const cache = lines.map((l) => l.syl.map(() => -1));
    const setP = (i: number, k: number, v: number) => {
      const el = syls.current[i]?.[k];
      if (!el) return;
      const old = cache[i][k];
      if (old === v || (v > 0 && v < 1 && Math.abs(old - v) < 0.004)) return;
      cache[i][k] = v;
      el.style.setProperty("--p", v.toFixed(3));
      const on = v > 0 && v < 1;
      if ((el.dataset.on === "1") !== on) el.dataset.on = on ? "1" : "0";
    };
    const setRow = (i: number, v: number) => lines[i].syl.forEach((_, k) => setP(i, k, v));

    let lastMain = -2;
    let lastT = -1;
    let raf = 0;

    const tick = () => {
      const t = getTime();
      let mi = -1;
      for (let i = 0; i < lines.length; i++) if (!lines[i].bg && lines[i].start <= t + 0.02) mi = i;
      const jumped = lastT < 0 || Math.abs(t - lastT) > 1.2;
      lastT = t;

      if (mi !== lastMain || jumped) {
        lines.forEach((l, i) => {
          if (l.bg) return;
          const el = rows.current[i];
          if (!el) return;
          el.dataset.state = i === mi ? "on" : i < mi ? "past" : "next";
          el.style.setProperty("--d", String(Math.min(4, Math.abs(i - mi))));
          if (i !== mi) setRow(i, i < mi ? 1 : 0);
        });
        if (mi !== lastMain) {
          const el = rows.current[mi];
          const c = box.current;
          if (el && c) c.scrollTo({ top: el.offsetTop - c.clientHeight * 0.3 + el.offsetHeight / 2, behavior: "smooth" });
        }
        lastMain = mi;
      }

      for (let i = 0; i < lines.length; i++) {
        const l = lines[i];
        const el = rows.current[i];
        if (!el) continue;
        if (l.bg) {
          const open = t >= l.start - LEAD && t <= l.end + HOLD ? "1" : "0";
          if (el.dataset.open !== open) el.dataset.open = open;
          if (t < l.start) setRow(i, 0);
          else if (t > l.end) setRow(i, 1);
        }
        const live = l.bg ? t >= l.start && t <= l.end : i === mi;
        if (live) for (let k = 0; k < l.syl.length; k++) setP(i, k, clamp((t - U[i][k].s) / Math.max(0.05, U[i][k].e - U[i][k].s)));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [lines, getTime, mode]);

  return (
    <div className="lyrics" ref={box}>
      {lines.map((l, i) => {
        syls.current[i] = [];
        const body = words(l).map((w, wi) => (
          <Fragment key={wi}>
            {wi > 0 && " "}
            <span className="w">
              {w.map((k) => (
                <span
                  key={k}
                  className={`sy${l.syl[k].e - l.syl[k].s > 0.9 ? " hold" : ""}`}
                  ref={(el) => {
                    if (el) syls.current[i][k] = el;
                  }}
                >
                  {l.syl[k].t.trimEnd()}
                </span>
              ))}
            </span>
          </Fragment>
        ));
        return l.bg ? (
          <div
            key={i}
            ref={(el) => {
              rows.current[i] = el;
            }}
            className="lline bg"
            data-open="0"
            onClick={() => onSeek(l.start)}
          >
            <div className="bginner">{body}</div>
          </div>
        ) : (
          <div
            key={i}
            ref={(el) => {
              rows.current[i] = el;
            }}
            className="lline"
            data-state="next"
            onClick={() => onSeek(l.start)}
          >
            {body}
          </div>
        );
      })}
    </div>
  );
}
