"""
Paint the template backgrounds in public/backgrounds/.

Not part of the runtime: the JPEGs are committed. Every picture is drawn here
rather than downloaded, so there is no licence to track, and each one is kept
dark enough in the middle for white lyrics to read without a panel.

    python3 scripts/make-backgrounds.py
"""
import math
import os
import random

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

W, H = 1920, 1080
OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'backgrounds')
YY, XX = np.mgrid[0:H, 0:W].astype(np.float32)


def lerp(a, b, t):
    return a + (b - a) * t


def vertical(stops):
    """Gradient top to bottom through (position, (r, g, b)) stops."""
    t = YY / (H - 1)
    out = np.zeros((H, W, 3), np.float32)
    for (p0, c0), (p1, c1) in zip(stops, stops[1:]):
        mask = (t >= p0) & (t <= p1)
        k = ((t - p0) / max(p1 - p0, 1e-6))[..., None]
        out = np.where(mask[..., None], lerp(np.array(c0, np.float32), np.array(c1, np.float32), k), out)
    return out


def glow(img, cx, cy, radius, colour, strength=1.0):
    d = np.sqrt((XX - cx) ** 2 + (YY - cy) ** 2) / radius
    k = (np.exp(-d * d) * strength)[..., None]
    return img + np.array(colour, np.float32) * k


def vignette(img, amount=0.45):
    d = np.sqrt(((XX - W / 2) / (W / 2)) ** 2 + ((YY - H / 2) / (H / 2)) ** 2)
    return img * (1 - amount * np.clip(d - 0.35, 0, 1) ** 1.5)[..., None]


def grain(img, amount=3.0, seed=1):
    rng = np.random.default_rng(seed)
    return img + rng.normal(0, amount, (H, W, 1)).astype(np.float32)


def to_image(arr):
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), 'RGB')


def ridge(seed, base, amp, rough=6):
    """A hill line across the width, as y per x."""
    rng = random.Random(seed)
    ys = np.full(W, base, np.float32)
    for octave in range(rough):
        freq = 2 ** octave
        phase = rng.random() * math.tau
        ys += amp / (octave + 1) ** 1.3 * np.sin(np.arange(W) / W * math.tau * freq * 0.7 + phase)
    return ys


def fill_below(img, ys, colour, soft=1.5):
    mask = np.clip((YY - ys[None, :]) / soft + 0.5, 0, 1)[..., None]
    return img * (1 - mask) + np.array(colour, np.float32) * mask


def draw_cross(draw, cx, base_y, height, colour):
    beam = height * 0.075
    draw.rectangle([cx - beam / 2, base_y - height, cx + beam / 2, base_y], fill=colour)
    arm_y = base_y - height * 0.72
    draw.rectangle([cx - height * 0.27, arm_y - beam / 2, cx + height * 0.27, arm_y + beam / 2], fill=colour)


def save(name, img):
    img.save(os.path.join(OUT, f'{name}.jpg'), quality=82, optimize=True, progressive=True)
    print('wrote', name)


# ── The one from the countdown screenshots ─────────────────────────────────
def atardecer():
    img = vertical([(0, (14, 22, 58)), (0.55, (34, 58, 112)), (1, (52, 82, 140))])
    img = glow(img, 1700, 200, 700, (120, 80, 30), 0.6)
    pil = to_image(img)
    d = ImageDraw.Draw(pil)
    d.ellipse((1300, -200, 2200, 700), fill=(214, 172, 104))
    pil = pil.filter(ImageFilter.GaussianBlur(1.2))
    arr = vignette(np.asarray(pil, np.float32), 0.3)
    save('cielo-atardecer', to_image(grain(arr, 2.5)))


def amanecer():
    img = vertical([(0, (18, 24, 54)), (0.45, (72, 66, 110)), (0.72, (214, 128, 92)), (0.8, (246, 196, 132)), (1, (60, 40, 50))])
    img = glow(img, W / 2, 0.8 * H, 420, (255, 200, 120), 0.9)
    img = fill_below(img, ridge(3, 0.84 * H, 18), (28, 20, 30), 2)
    img = vignette(img, 0.4)
    save('amanecer', to_image(grain(img)))


def cruz_amanecer():
    img = vertical([(0, (20, 18, 40)), (0.5, (96, 62, 92)), (0.78, (232, 150, 92)), (1, (250, 210, 150))])
    img = glow(img, 0.78 * W, 0.76 * H, 360, (255, 210, 140), 1.0)
    hill = ridge(8, 0.83 * H, 30, 4)
    hill -= 90 * np.exp(-((np.arange(W) - 0.78 * W) / 260) ** 2)
    img = fill_below(img, hill, (22, 14, 22), 2)
    pil = to_image(img)
    d = ImageDraw.Draw(pil)
    top = float(hill[int(0.78 * W)])
    draw_cross(d, 0.78 * W, top + 6, 330, (22, 14, 22))
    arr = vignette(np.asarray(pil, np.float32), 0.45)
    save('cruz-amanecer', to_image(grain(arr)))


def calvario():
    img = vertical([(0, (24, 14, 22)), (0.55, (88, 34, 34)), (0.82, (196, 92, 52)), (1, (232, 150, 90))])
    img = glow(img, W / 2, 0.86 * H, 520, (255, 170, 100), 0.7)
    hill = ridge(5, 0.88 * H, 12, 3) - 150 * np.exp(-((np.arange(W) - W / 2) / 420) ** 2)
    img = fill_below(img, hill, (16, 8, 12), 2)
    pil = to_image(img)
    d = ImageDraw.Draw(pil)
    for x, h in ((W / 2, 300), (W / 2 - 260, 210), (W / 2 + 260, 210)):
        draw_cross(d, x, float(hill[int(x)]) + 8, h, (16, 8, 12))
    arr = vignette(np.asarray(pil, np.float32), 0.5)
    save('calvario', to_image(grain(arr)))


def luz_celestial():
    img = vertical([(0, (40, 46, 70)), (1, (8, 10, 22))])
    ang = np.arctan2(XX - W * 0.5, YY + 300)
    rays = (0.5 + 0.5 * np.sin(ang * 26)) ** 6 + 0.6 * (0.5 + 0.5 * np.sin(ang * 11 + 1.3)) ** 8
    fade = np.exp(-((YY + 300) / 1100) ** 2) * np.exp(-(ang / 0.55) ** 2)
    img = img + (np.array((255, 236, 196), np.float32) * (rays * fade * 0.55)[..., None])
    img = glow(img, W / 2, -120, 520, (255, 236, 200), 0.8)
    pil = to_image(img).filter(ImageFilter.GaussianBlur(6))
    arr = vignette(np.asarray(pil, np.float32), 0.35)
    save('luz-celestial', to_image(grain(arr)))


def cielo_estrellado():
    img = vertical([(0, (4, 6, 18)), (0.7, (14, 22, 52)), (1, (30, 40, 80))])
    band = np.exp(-(((YY - 0.35 * H) - 0.35 * (XX - W / 2)) / 220) ** 2)
    img = img + np.array((50, 46, 80), np.float32) * band[..., None] * 0.5
    pil = to_image(img)
    d = ImageDraw.Draw(pil)
    rng = random.Random(7)
    for _ in range(1400):
        x, y = rng.random() * W, rng.random() ** 1.3 * H * 0.9
        r = rng.choice([0.6, 0.8, 1.0, 1.0, 1.4, 2.0])
        v = rng.randint(140, 255)
        d.ellipse((x - r, y - r, x + r, y + r), fill=(v, v, min(255, v + 15)))
    pil = pil.filter(ImageFilter.GaussianBlur(0.6))
    arr = np.asarray(pil, np.float32)
    arr = fill_below(arr, ridge(11, 0.92 * H, 14, 5), (6, 8, 16), 2)
    save('cielo-estrellado', to_image(vignette(arr, 0.3)))


def montes():
    """Alzaré mis ojos a los montes (Salmo 121)."""
    img = vertical([(0, (52, 78, 120)), (0.6, (150, 168, 190)), (1, (190, 196, 204))])
    img = glow(img, 0.3 * W, 0.42 * H, 300, (255, 236, 200), 0.5)
    layers = [(0.55, 70, (104, 124, 156)), (0.64, 60, (74, 92, 124)), (0.74, 50, (48, 62, 90)), (0.86, 36, (26, 34, 54))]
    for i, (base, amp, col) in enumerate(layers):
        img = fill_below(img, ridge(20 + i, base * H, amp, 6), col, 3)
    img = vignette(img * 0.82, 0.4)
    save('montes', to_image(grain(img)))


def aguas():
    """Bautismo: still water under soft light."""
    img = vertical([(0, (16, 52, 84)), (0.5, (10, 34, 60)), (1, (4, 14, 30))])
    img = glow(img, W / 2, -60, 760, (150, 220, 240), 0.55)
    # Ripples bunch up toward the horizon at the top, as water does, and the
    # light on them breaks into short glints rather than running edge to edge.
    phase = YY ** 0.75 * 1.4 + 0.6 * np.sin(XX / 140 + YY / 90) + 0.3 * np.sin(XX / 41)
    ripple = np.clip(np.sin(phase), 0, 1) ** 10
    broken = np.clip(np.sin(XX / 60 + 3 * np.sin(YY / 37)) * np.sin(XX / 23 + YY / 11), 0, 1)
    light = np.exp(-((XX - W / 2) / 520) ** 2) * (0.2 + (1 - YY / H) ** 2)
    img = img + np.array((150, 215, 235), np.float32) * (ripple * broken * light * 0.7)[..., None]
    pil = to_image(img).filter(ImageFilter.GaussianBlur(1.5))
    arr = vignette(np.asarray(pil, np.float32), 0.45)
    save('aguas', to_image(grain(arr)))


def santa_cena():
    """Warm candle light on deep wine red."""
    img = vertical([(0, (34, 8, 14)), (1, (18, 4, 8))])
    rng = random.Random(4)
    for _ in range(26):
        x, y = rng.random() * W, rng.random() * H
        r = rng.uniform(40, 150)
        img = glow(img, x, y, r, (230, 150, 70), rng.uniform(0.12, 0.35))
    img = glow(img, 0.5 * W, 0.6 * H, 600, (120, 40, 30), 0.5)
    img = vignette(img, 0.5)
    save('santa-cena', to_image(grain(img)))


def vitral():
    """Stained glass, dimmed so it sits behind words."""
    rng = random.Random(12)
    small = Image.new('RGB', (W // 2, H // 2), (12, 10, 16))
    d = ImageDraw.Draw(small)
    pts = [(rng.random() * W / 2, rng.random() * H / 2) for _ in range(70)]
    palette = [(150, 30, 40), (30, 70, 150), (200, 150, 40), (40, 120, 80), (110, 40, 120), (30, 110, 140)]
    sy, sx = np.mgrid[0:H // 2, 0:W // 2]
    best = np.full(sx.shape, 1e9)
    idx = np.zeros(sx.shape, int)
    for i, (px, py) in enumerate(pts):
        dist = (sx - px) ** 2 + (sy - py) ** 2
        closer = dist < best
        best[closer] = dist[closer]
        idx[closer] = i
    colours = np.array([palette[rng.randrange(len(palette))] for _ in pts], np.float32)
    arr = colours[idx]
    # Lead lines where a cell meets its neighbour.
    edge = (idx != np.roll(idx, 1, 0)) | (idx != np.roll(idx, 1, 1))
    arr[edge] = (10, 8, 12)
    pil = Image.fromarray(arr.astype(np.uint8)).resize((W, H), Image.BICUBIC).filter(ImageFilter.GaussianBlur(1.5))
    arr = np.asarray(pil, np.float32) * 0.34
    # Darker where the words sit, the glass glowing toward the edges.
    centre = np.exp(-(((XX - W / 2) / 700) ** 2 + ((YY - H / 2) / 420) ** 2))
    arr = arr * (1 - 0.45 * centre)[..., None]
    save('vitral', to_image(grain(vignette(arr, 0.55))))


def azul_sereno():
    img = vertical([(0, (22, 34, 66)), (1, (8, 12, 28))])
    img = glow(img, 0.2 * W, 0.15 * H, 800, (40, 70, 120), 0.6)
    img = glow(img, 0.85 * W, 0.9 * H, 700, (30, 40, 90), 0.5)
    save('azul-sereno', to_image(grain(vignette(img, 0.3))))


def destellos_dorados():
    img = vertical([(0, (24, 18, 12)), (1, (10, 8, 6))])
    rng = random.Random(21)
    for _ in range(60):
        x, y = rng.random() * W, rng.gauss(0.55, 0.22) * H
        img = glow(img, x, y, rng.uniform(20, 90), (240, 190, 110), rng.uniform(0.1, 0.45))
    pil = to_image(img).filter(ImageFilter.GaussianBlur(3))
    save('destellos-dorados', to_image(grain(vignette(np.asarray(pil, np.float32), 0.45))))


def lino():
    """Quiet linen grey for long readings."""
    rng = np.random.default_rng(5)
    base = np.array((52, 50, 48), np.float32)
    weave = rng.normal(0, 4, (H, 1, 1)) + rng.normal(0, 4, (1, W, 1))
    img = base + weave.astype(np.float32)
    img = glow(img, W / 2, H / 2, 900, (16, 14, 10), 0.6)
    save('lino', to_image(grain(vignette(img, 0.5), 2)))


def verde_paz():
    img = vertical([(0, (14, 40, 34)), (1, (6, 18, 16))])
    img = glow(img, 0.75 * W, 0.2 * H, 650, (90, 140, 90), 0.45)
    for i, (base, amp, col) in enumerate([(0.8, 40, (12, 34, 26)), (0.9, 26, (6, 20, 16))]):
        img = fill_below(img, ridge(40 + i, base * H, amp, 5), col, 3)
    save('verde-paz', to_image(grain(vignette(img, 0.35))))


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    for paint in (atardecer, amanecer, cruz_amanecer, calvario, luz_celestial, cielo_estrellado,
                  montes, aguas, santa_cena, vitral, azul_sereno, destellos_dorados, verde_paz, lino):
        paint()
