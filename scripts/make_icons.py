"""Draws the app icon and the menu-bar template icon into assets/ (needs Pillow)."""
from pathlib import Path
from PIL import Image, ImageDraw

ASSETS = Path(__file__).resolve().parent.parent / "assets"
ASSETS.mkdir(exist_ok=True)


def app_icon(size=1024):
    s = 4  # supersampling for smooth edges
    W = size * s
    img = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    pad = int(W * 0.09)
    # background tile with a soft vertical gradient
    tile = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    g = ImageDraw.Draw(tile)
    for y in range(W):
        t = y / W
        c = (int(18 + 10 * t), int(28 + 14 * t), int(48 + 30 * t), 255)
        g.line([(0, y), (W, y)], fill=c)
    mask = Image.new("L", (W, W), 0)
    ImageDraw.Draw(mask).rounded_rectangle([pad, pad, W - pad, W - pad], radius=int(W * 0.2), fill=255)
    img.paste(tile, (0, 0), mask)
    # faint grid
    for i in range(1, 4):
        y = pad + i * (W - 2 * pad) / 4
        d.line([(pad * 1.6, y), (W - pad * 1.6, y)], fill=(255, 255, 255, 28), width=int(W * 0.006))
    # rising line
    pts = [(0.22, 0.66), (0.40, 0.50), (0.53, 0.58), (0.76, 0.34)]
    P = [(x * W, y * W) for x, y in pts]
    d.line(P, fill=(255, 255, 255, 255), width=int(W * 0.055), joint="curve")
    for p in P[:-1]:
        r = W * 0.0275
        d.ellipse([p[0] - r, p[1] - r, p[0] + r, p[1] + r], fill=(255, 255, 255, 255))
    # green end point with a halo
    ex, ey = P[-1]
    for r, a in ((W * 0.085, 60), (W * 0.055, 255)):
        d.ellipse([ex - r, ey - r, ex + r, ey + r], fill=(46, 204, 113, a))
    return img.resize((size, size), Image.LANCZOS)


def tray_icon(size):
    s = 8
    W = size * s
    img = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    pts = [(0.10, 0.80), (0.38, 0.50), (0.58, 0.66), (0.90, 0.24)]
    P = [(x * W, y * W) for x, y in pts]
    d.line(P, fill=(0, 0, 0, 255), width=int(W * 0.13), joint="curve")
    ex, ey = P[-1]
    r = W * 0.12
    d.ellipse([ex - r, ey - r, ex + r, ey + r], fill=(0, 0, 0, 255))
    return img.resize((size, size), Image.LANCZOS)


app_icon().save(ASSETS / "icon.png")
app_icon(256).save(ASSETS / "icon-256.png")
tray_icon(16).save(ASSETS / "trayTemplate.png")
tray_icon(32).save(ASSETS / "trayTemplate@2x.png")
print("icons written to", ASSETS)
app_icon(256).save(ASSETS.parent / "src" / "renderer" / "icon.png")
