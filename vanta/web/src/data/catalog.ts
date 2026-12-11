export type Track = {
  id: string;
  title: string;
  artist: string;
  album: string;
  cover: string;
  duration: number;
  remote?: boolean;
};

// Songs now come from the live music service (see lib/shelves.ts). Nothing is bundled.
export const catalog: Track[] = [];

const hue = (s: string) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h % 360;
};

// Generated gradient art for mood and genre tiles. Not a song cover.
export const coverUrl = (id: string) => {
  const a = hue(id);
  const b = (a + 55) % 360;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${a} 70% 48%)"/><stop offset="1" stop-color="hsl(${b} 75% 22%)"/></linearGradient></defs><rect width="240" height="240" fill="url(#g)"/></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
};

export const placeholder: Track = { id: "none", title: "Nothing playing", artist: "Pick a song to start", album: "", cover: `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#1b1b21"/></svg>')}`, duration: 0 };
