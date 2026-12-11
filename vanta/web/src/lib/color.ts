export type Palette = { c1: string; c2: string };

const cache = new Map<string, Palette>();

function rgb2hsv(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return [h, max ? d / max : 0, max];
}

function hsv2rgb(h: number, s: number, v: number): string {
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  const [r, g, b] =
    h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return `rgb(${Math.round((r + m) * 255)}, ${Math.round((g + m) * 255)}, ${Math.round((b + m) * 255)})`;
}

const vivid = (h: number, s: number, v: number) => hsv2rgb(h, Math.min(1, Math.max(s, 0.5)), Math.max(v, 0.88));

export function paletteOf(src: string): Promise<Palette> {
  const hit = cache.get(src);
  if (hit) return Promise.resolve(hit);
  return new Promise((resolve) => {
    const fallback: Palette = { c1: "rgb(255, 255, 255)", c2: "rgb(180, 180, 200)" };
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onerror = () => resolve(fallback);
    img.onload = () => {
      const size = 40;
      const cv = document.createElement("canvas");
      cv.width = cv.height = size;
      const cx = cv.getContext("2d", { willReadFrequently: true })!;
      cx.drawImage(img, 0, 0, size, size);
      const data = cx.getImageData(0, 0, size, size).data;
      const bins = Array.from({ length: 12 }, () => ({ w: 0, h: 0, s: 0, v: 0 }));
      for (let i = 0; i < data.length; i += 4) {
        const [h, s, v] = rgb2hsv(data[i], data[i + 1], data[i + 2]);
        const w = s * s * v + 0.02;
        const b = bins[Math.floor(h / 30) % 12];
        b.w += w;
        b.h += h * w;
        b.s += s * w;
        b.v += v * w;
      }
      const ranked = bins
        .map((b, i) => ({ i, w: b.w, h: b.w ? b.h / b.w : 0, s: b.w ? b.s / b.w : 0, v: b.w ? b.v / b.w : 0 }))
        .sort((a, b) => b.w - a.w);
      const top = ranked[0];
      const dist = (a: number, b: number) => Math.min(Math.abs(a - b), 12 - Math.abs(a - b));
      const second = ranked.find((r) => dist(r.i, top.i) >= 2 && r.w > top.w * 0.2);
      const p: Palette = {
        c1: vivid(top.h, top.s, top.v),
        c2: second ? vivid(second.h, second.s, second.v) : vivid((top.h + 40) % 360, top.s, top.v),
      };
      cache.set(src, p);
      resolve(p);
    };
    img.src = src;
  });
}
