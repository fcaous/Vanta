import { motion } from "motion/react";
import type { ComponentType } from "react";
import { DownloadIcon, HomeIcon, LibraryIcon, SearchIcon } from "./Icons";

export type Tab = "home" | "search" | "library" | "downloads";

type Ico = ComponentType<{ filled?: boolean; size?: number; strokeWidth?: number }>;

const tabs: { id: Tab; label: string; Icon: Ico }[] = [
  { id: "home", label: "Home", Icon: HomeIcon },
  { id: "search", label: "Search", Icon: SearchIcon },
  { id: "library", label: "Library", Icon: LibraryIcon },
  { id: "downloads", label: "Downloads", Icon: DownloadIcon },
];

export function TabBar({ active, onChange }: { active: Tab; onChange: (t: Tab) => void }) {
  return (
    <nav className="tabbar glass">
      {tabs.map(({ id, label, Icon }) => (
        <button key={id} className="tab" aria-current={active === id ? "page" : undefined} onClick={() => onChange(id)}>
          {active === id && (
            <motion.span layoutId="tab-pill" className="tab-pill" transition={{ type: "spring", stiffness: 380, damping: 32 }} />
          )}
          <Icon size={24} filled={active === id && id === "home"} strokeWidth={active === id ? 2.4 : 2.1} />
          <span>{label}</span>
        </button>
      ))}
    </nav>
  );
}
