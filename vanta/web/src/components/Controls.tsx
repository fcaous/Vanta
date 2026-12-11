import { motion } from "motion/react";

export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button className="switch" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}>
      <motion.i layout transition={{ type: "spring", stiffness: 520, damping: 34 }} />
    </button>
  );
}

export function Seg<T extends string>({ id, value, options, onChange }: { id: string; value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="seg2">
      {options.map((o) => (
        <button key={o.id} aria-pressed={value === o.id} onClick={() => onChange(o.id)}>
          {value === o.id && <motion.span layoutId={`seg2-${id}`} className="seg-pill" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}
