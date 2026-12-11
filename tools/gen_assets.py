import numpy as np
from PIL import Image, ImageFilter, ImageDraw

rng = np.random.default_rng(7)
N = 560

def hexrgb(h):
    h = h.lstrip("#")
    return np.array([int(h[i:i+2], 16) for i in (0, 2, 4)], dtype=np.float32)

def mesh(colors, seed, blobs=5):
    r = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32) / N
    base = hexrgb(colors[0])
    img = np.ones((N, N, 3), np.float32) * base
    for i in range(blobs):
        c = hexrgb(colors[(i + 1) % len(colors)])
        cx, cy = r.random(), r.random()
        s = 0.18 + r.random() * 0.32
        w = np.exp(-(((xx - cx) ** 2 + (yy - cy) ** 2) / (2 * s * s)))[..., None]
        img = img * (1 - w) + c * w
    return img

def grain(img, amt=10, seed=1):
    r = np.random.default_rng(seed)
    n = r.normal(0, amt, (N, N, 1)).astype(np.float32)
    return np.clip(img + n, 0, 255)

def finish(img, name, shapes=None):
    im = Image.fromarray(grain(img).astype(np.uint8))
    if shapes:
        shapes(im)
    im.convert("RGB").save(f"web/src/assets/covers/{name}.jpg", quality=84)

def circle(im, cx, cy, r, fill, blur=0, outline=None, width=0):
    layer = Image.new("RGBA", im.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=fill, outline=outline, width=width)
    if blur:
        layer = layer.filter(ImageFilter.GaussianBlur(blur))
    im.paste(layer, (0, 0), layer)

covers = {
    "slow-hours":    (["#1b1030", "#7a3cff", "#ff6bd6", "#2a1a5e", "#ffb199"], 11),
    "glass-ocean":   (["#04141f", "#0a6c8f", "#22d3c5", "#082f49", "#7dd3fc"], 12),
    "ember-road":    (["#1a0804", "#c2410c", "#fb923c", "#7c1d0b", "#fde68a"], 13),
    "paper-moon":    (["#0f1420", "#cbd5e1", "#475569", "#1e293b", "#f8fafc"], 14),
    "velvet-static": (["#16050c", "#9f1239", "#f43f5e", "#3b0a1d", "#fda4af"], 15),
    "green-room":    (["#04140a", "#15803d", "#86efac", "#052e16", "#bef264"], 16),
    "night-bus":     (["#050816", "#1d4ed8", "#6366f1", "#0b1230", "#a5b4fc"], 17),
    "honey-tape":    (["#1c1304", "#b45309", "#fbbf24", "#78350f", "#fef3c7"], 18),
    "pink-noise":    (["#1a0613", "#be185d", "#f9a8d4", "#500724", "#fff1f2"], 19),
    "low-tide":      (["#06161a", "#0f766e", "#5eead4", "#134e4a", "#ecfeff"], 20),
    "violet-hour":   (["#0e0720", "#6d28d9", "#c084fc", "#2e1065", "#f5d0fe"], 21),
    "monolith":      (["#0a0a0a", "#52525b", "#d4d4d8", "#18181b", "#fafafa"], 22),
}

def shapes_for(name):
    def f(im):
        w = im.size[0]
        if name in ("slow-hours", "violet-hour"):
            circle(im, w * 0.5, w * 0.58, w * 0.22, (255, 255, 255, 200), blur=2)
        elif name in ("glass-ocean", "low-tide"):
            for i, rr in enumerate((0.12, 0.2, 0.3)):
                circle(im, w * 0.5, w * 0.5, w * rr, None, outline=(255, 255, 255, 140 - i * 30), width=3)
        elif name == "ember-road":
            circle(im, w * 0.5, w * 0.72, w * 0.26, (255, 237, 180, 235), blur=22)
        elif name == "paper-moon":
            circle(im, w * 0.62, w * 0.38, w * 0.17, (248, 250, 252, 255), blur=1)
        elif name == "monolith":
            d = ImageDraw.Draw(im)
            d.rectangle([w * 0.36, w * 0.2, w * 0.64, w * 0.8], fill=(10, 10, 10))
    return f

for i, (name, (cols, seed)) in enumerate(covers.items()):
    finish(mesh(cols, seed), name, shapes_for(name))

src = Image.open("logo-source.png").convert("L")
a = np.asarray(src).astype(np.float32) / 255.0
a = np.clip((a - 0.03) / 0.97, 0, 1) ** 0.9
ys, xs = np.where(a > 0.08)
x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
pad = 40
x0, y0 = max(0, x0 - pad), max(0, y0 - pad)
x1, y1 = min(a.shape[1], x1 + pad), min(a.shape[0], y1 + pad)
crop = a[y0:y1, x0:x1]
rgba = np.zeros((*crop.shape, 4), np.uint8)
rgba[..., :3] = 255
rgba[..., 3] = (crop * 255).astype(np.uint8)
m = Image.fromarray(rgba, "RGBA")
m.thumbnail((512, 512))
m.save("web/src/assets/brand/vanta-mark.png")
Image.open("logo-source.png").convert("RGB").resize((512, 512)).save("web/public/brand/vanta-icon.png")
print("ok", m.size)
