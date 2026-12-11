import type { ReactNode, SVGProps } from "react";

type IconProps = Omit<SVGProps<SVGSVGElement>, "children"> & { filled?: boolean; size?: number };

function Svg({ filled, size, children, strokeWidth = 2.1, ...rest }: IconProps & { children: ReactNode }) {
  return (
    <svg
      width={size ?? 24}
      height={size ?? 24}
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      {...rest}
    >
      {children}
    </svg>
  );
}

export const HomeIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4.4 10.9 11 5.2a1.5 1.5 0 0 1 2 0l6.6 5.7c.5.4.8 1 .8 1.7v5.6a1.9 1.9 0 0 1-1.9 1.9H15.6v-4.6a1.2 1.2 0 0 0-1.2-1.2H9.6a1.2 1.2 0 0 0-1.2 1.2v4.6H5.5a1.9 1.9 0 0 1-1.9-1.9v-5.6c0-.7.3-1.3.8-1.7z" />
  </Svg>
);

export const SearchIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="10.8" cy="10.8" r="6.4" />
    <path d="m15.6 15.6 4.4 4.4" />
  </Svg>
);

export const LibraryIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3.6" y="4" width="4.8" height="16" rx="1.9" />
    <rect x="10.2" y="4" width="4.8" height="16" rx="1.9" />
    <rect x="16.4" y="4.8" width="4.4" height="15.2" rx="1.9" transform="rotate(-11 18.6 12.4)" />
  </Svg>
);

export const DownloadIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 4.2v10.2" />
    <path d="m7.6 10.2 4.4 4.4 4.4-4.4" />
    <path d="M5.2 19.2h13.6" />
  </Svg>
);

export const BellIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5.9 17.2c1.1-1 1.7-2.4 1.7-3.9v-2.8a4.4 4.4 0 0 1 8.8 0v2.8c0 1.5.6 2.9 1.7 3.9z" />
    <path d="M10 20.2a2.2 2.2 0 0 0 4 0" />
  </Svg>
);

export const SlidersIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 8h8.2M17.8 8H20" />
    <circle cx="15" cy="8" r="2.4" />
    <path d="M4 16h2.2M11.8 16H20" />
    <circle cx="9" cy="16" r="2.4" />
  </Svg>
);

export const PlayIcon = (p: IconProps) => (
  <Svg {...p} fill="currentColor" strokeWidth={p.strokeWidth ?? 2.4}>
    <path d="M8.2 6.2v11.6c0 .8.9 1.3 1.6.9l8.6-5.8c.6-.4.6-1.4 0-1.8L9.8 5.3c-.7-.5-1.6 0-1.6.9z" />
  </Svg>
);

export const PauseIcon = (p: IconProps) => (
  <Svg {...p} fill="currentColor" strokeWidth={p.strokeWidth ?? 1}>
    <rect x="6.2" y="4.8" width="4.1" height="14.4" rx="1.7" />
    <rect x="13.7" y="4.8" width="4.1" height="14.4" rx="1.7" />
  </Svg>
);

export const NextIcon = (p: IconProps) => (
  <Svg {...p} fill="currentColor" strokeWidth={p.strokeWidth ?? 2.2}>
    <path d="M5.4 6.8v10.4c0 .8.9 1.3 1.6.9l7.3-5.2c.6-.4.6-1.4 0-1.8L7 5.9c-.7-.5-1.6 0-1.6.9z" />
    <rect x="16.4" y="5.2" width="2.8" height="13.6" rx="1.4" />
  </Svg>
);

export const PrevIcon = (p: IconProps) => (
  <Svg {...p} fill="currentColor" strokeWidth={p.strokeWidth ?? 2.2}>
    <g transform="matrix(-1 0 0 1 24 0)">
      <path d="M5.4 6.8v10.4c0 .8.9 1.3 1.6.9l7.3-5.2c.6-.4.6-1.4 0-1.8L7 5.9c-.7-.5-1.6 0-1.6.9z" />
      <rect x="16.4" y="5.2" width="2.8" height="13.6" rx="1.4" />
    </g>
  </Svg>
);

export const ShuffleIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3.8 7.2h2.6c1.7 0 3.2.9 4.1 2.3l2.9 4.9c.9 1.4 2.4 2.3 4.1 2.3h1.9" />
    <path d="M3.8 16.8h2.6c1 0 2-.3 2.8-.9" />
    <path d="M13.6 8.3c.8-.7 1.8-1.1 2.9-1.1h1.9" />
    <path d="m16.8 4.4 3 2.8-3 2.8" />
    <path d="m16.8 14 3 2.8-3 2.8" />
  </Svg>
);

export const RepeatIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 11.4v-.8A3.8 3.8 0 0 1 7.8 6.8H19.6" />
    <path d="m16.8 4 2.9 2.8-2.9 2.8" />
    <path d="M20 12.6v.8a3.8 3.8 0 0 1-3.8 3.8H4.4" />
    <path d="m7.2 14.4-2.9 2.8 2.9 2.8" />
  </Svg>
);

export const RepeatOneIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 11.4v-.8A3.8 3.8 0 0 1 7.8 6.8H19.6" />
    <path d="m16.8 4 2.9 2.8-2.9 2.8" />
    <path d="M20 12.6v.8a3.8 3.8 0 0 1-3.8 3.8H4.4" />
    <path d="m7.2 14.4-2.9 2.8 2.9 2.8" />
    <path d="m10.9 10.6 1.5-1v5.8" />
  </Svg>
);

export const HeartIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 19.7c-5.7-3.9-8.4-7-8.4-10.2A4.4 4.4 0 0 1 12 7.8a4.4 4.4 0 0 1 8.4 1.7c0 3.2-2.7 6.3-8.4 10.200z" />
  </Svg>
);

export const PlusIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 5.4v13.2M5.4 12h13.2" />
  </Svg>
);

export const ChevronDownIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="m6.2 9.4 5.8 5.8 5.8-5.8" />
  </Svg>
);

export const EllipsisIcon = (p: IconProps) => (
  <Svg {...p} fill="currentColor" strokeWidth={1}>
    <circle cx="5.6" cy="12" r="1.9" />
    <circle cx="12" cy="12" r="1.9" />
    <circle cx="18.4" cy="12" r="1.9" />
  </Svg>
);

export const EllipsisVerticalIcon = (p: IconProps) => (
  <Svg {...p} fill="currentColor" strokeWidth={1}>
    <circle cx="12" cy="5.6" r="1.9" />
    <circle cx="12" cy="12" r="1.9" />
    <circle cx="12" cy="18.4" r="1.9" />
  </Svg>
);

export const CloseIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="m6.8 6.8 10.4 10.4M17.2 6.8 6.8 17.2" />
  </Svg>
);

export const EyeIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M2.9 12c1.8-3.5 5-5.9 9.1-5.900s7.3 2.4 9.1 5.900c-1.8 3.5-5 5.9-9.1 5.900S4.7 15.5 2.9 12z" />
    <circle cx="12" cy="12" r="2.8" />
  </Svg>
);

export const EyeOffIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M9.8 6.300c.7-.2 1.4-.3 2.2-.3 4.1 0 7.3 2.4 9.1 6a13 13 0 0 1-2.6 3.400M6.4 8.200A13 13 0 0 0 2.9 12c1.8 3.6 5 6 9.1 6 1.3 0 2.5-.3 3.6-.7" />
    <path d="M9.9 10a2.8 2.8 0 0 0 4 4" />
    <path d="m4.5 4.5 15 15" />
  </Svg>
);

export const HistoryIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4.2 12a7.8 7.8 0 1 0 2.3-5.5" />
    <path d="M4.1 4.400v3.800h3.8" />
    <path d="M12 8.200v4l2.8 1.8" />
  </Svg>
);

export const ArrowUpLeftIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M16.8 16.8 7.2 7.2" />
    <path d="M7.2 14.600V7.200h7.4" />
  </Svg>
);

const thumb = (
  <>
    <path d="M7.9 10.4 10.9 4.500a1.6 1.6 0 0 1 2.9.9v3.200h4.500a2 2 0 0 1 2 2.400l-1.3 6.600a2.6 2.6 0 0 1-2.5 2H7.900z" />
    <rect x="3.4" y="10.4" width="4.5" height="9.2" rx="1.5" />
  </>
);

export const ThumbUpIcon = (p: IconProps) => <Svg {...p}>{thumb}</Svg>;
export const ThumbDownIcon = (p: IconProps) => (
  <Svg {...p}>
    <g transform="matrix(1 0 0 -1 0 24)">{thumb}</g>
  </Svg>
);

export const SkipSecondsIcon = ({ forward, ...p }: IconProps & { forward?: boolean }) => (
  <Svg {...p}>
    <g transform={forward ? "matrix(-1 0 0 1 24 0)" : undefined}>
      <path d="M4.6 12.600a7.4 7.4 0 1 0 2.2-5.8" />
      <path d="M4.4 3.800v4h4" />
    </g>
    <text x="12" y="15.3" textAnchor="middle" fontSize="7.6" fontWeight="700" fill="currentColor" stroke="none" fontFamily="inherit">
      10
    </text>
  </Svg>
);

export const QueueIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4.4 7h10.400M4.4 12h10.400M4.4 17h6.2" />
    <path d="m16.6 14.8 4 2.3-4 2.300z" fill="currentColor" />
  </Svg>
);

export const ArrowUpIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 19.2V5.6" />
    <path d="m6.4 11.2 5.6-5.6 5.6 5.6" />
  </Svg>
);

export const CheckIcon = (p: IconProps) => (
  <Svg {...p} strokeWidth={p.strokeWidth ?? 2.8}>
    <path d="m5.4 12.8 4.4 4.4 8.8-9.6" />
  </Svg>
);

export const ChevronLeftIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="m14.6 6.2-5.8 5.8 5.8 5.8" />
  </Svg>
);

export const GridIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="4" y="4" width="6.6" height="6.6" rx="2" />
    <rect x="13.4" y="4" width="6.6" height="6.6" rx="2" />
    <rect x="4" y="13.4" width="6.6" height="6.6" rx="2" />
    <rect x="13.4" y="13.4" width="6.6" height="6.6" rx="2" />
  </Svg>
);

export const ListIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M9.4 6.5H20M9.4 12H20M9.4 17.5H20" />
    <path d="M4.6 6.5h.01M4.6 12h.01M4.6 17.5h.01" strokeWidth="3" />
  </Svg>
);

export const TrashIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4.8 7h14.4" />
    <path d="M9.4 7V5.5A1.5 1.5 0 0 1 10.9 4h2.2a1.5 1.5 0 0 1 1.5 1.5V7" />
    <path d="m6.7 7 .8 11.2A2 2 0 0 0 9.5 20h5a2 2 0 0 0 2-1.8L17.3 7" />
    <path d="M10.2 11v5M13.8 11v5" />
  </Svg>
);

export const ChevronRightIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="m9.4 6.2 5.8 5.8-5.8 5.8" />
  </Svg>
);

export const PaletteIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 4a8 8 0 1 0 0 16c1.1 0 1.8-.8 1.8-1.7 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-.9.7-1.6 1.6-1.600H16a4 4 0 0 0 4-4C20 6.7 16.4 4 12 4z" />
    <path d="M7.8 11h.01M10 7.600h.01M14.4 7.600h.01" strokeWidth="2.6" />
  </Svg>
);

export const LyricsIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5 6.500A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.500v7a2.5 2.5 0 0 1-2.5 2.500H11l-4 3.600V16A2.5 2.5 0 0 1 5 13.500z" />
    <path d="M8.6 8.600h6.800M8.6 11.600h4.2" />
  </Svg>
);

export const ServerIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="4" y="4.5" width="16" height="6" rx="2.2" />
    <rect x="4" y="13.5" width="16" height="6" rx="2.2" />
    <path d="M7.6 7.500h.01M7.6 16.500h.01" strokeWidth="2.8" />
  </Svg>
);

export const UserIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="8.6" r="3.6" />
    <path d="M4.8 19.400c.9-3.3 3.6-5 7.2-5s6.3 1.7 7.2 5" />
  </Svg>
);

export const InfoIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="8.2" />
    <path d="M12 11v5.200M12 7.900h.01" />
  </Svg>
);

export const LogOutIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M10 4.500H7.200A2.2 2.2 0 0 0 5 6.700v10.600a2.2 2.2 0 0 0 2.2 2.200H10" />
    <path d="m14.5 8 4 4-4 4M18.2 12H9.8" />
  </Svg>
);

export const MusicIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M9.5 17.500V6.800l9-1.800v10.7" />
    <circle cx="7.2" cy="17.6" r="2.3" />
    <circle cx="16.2" cy="15.8" r="2.3" />
  </Svg>
);

export const MinusIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5.4 12h13.2" />
  </Svg>
);

export const LinkIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M10 13.5a3.5 3.5 0 0 0 5 0l3-3a3.5 3.5 0 0 0-5-5l-.9.9" />
    <path d="M14 10.5a3.5 3.5 0 0 0-5 0l-3 3a3.5 3.5 0 0 0 5 5l.9-.9" />
  </Svg>
);
