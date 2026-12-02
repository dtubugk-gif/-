"""Generate an animated "חנוכה שמח" (Happy Hanukkah) GIF.

A menorah lights up candle by candle under a starry night sky,
with a shimmering golden greeting underneath.

Usage: python3 make_hanukkah_gif.py [output.gif]
"""
import math
import random
import sys

from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageChops

OUT = sys.argv[1] if len(sys.argv) > 1 else "hanukkah_sameach.gif"

SIZE = 480          # final size
S = 2               # supersampling factor
W = H = SIZE * S
FONT = "/usr/share/fonts/truetype/freefont/FreeSansBold.ttf"
TEXT = "חנוכה שמח"

SHAMASH_FRAMES = 6
FRAMES_PER_CANDLE = 5
HOLD_FRAMES = 34
N_FRAMES = SHAMASH_FRAMES + 8 * FRAMES_PER_CANDLE + HOLD_FRAMES

GOLD = (245, 196, 66)
GOLD_DARK = (176, 122, 22)
GOLD_LIGHT = (255, 232, 150)

rng = random.Random(5787)


# ---------------------------------------------------------------- background
def make_background():
    bg = Image.new("RGB", (W, H))
    px = bg.load()
    top, bottom = (6, 12, 40), (24, 46, 110)
    for y in range(H):
        t = y / (H - 1)
        c = tuple(int(top[i] + (bottom[i] - top[i]) * t) for i in range(3))
        for x in range(W):
            px[x, y] = c
    # soft warm halo behind the menorah
    halo = Image.new("L", (W, H), 0)
    ImageDraw.Draw(halo).ellipse((W * 0.12, H * 0.18, W * 0.88, H * 0.78), fill=90)
    halo = halo.filter(ImageFilter.GaussianBlur(110 * S // 2))
    warm = Image.new("RGB", (W, H), (120, 80, 30))
    bg = Image.composite(warm, bg, halo)
    return bg


STARS = [
    (rng.uniform(0, W), rng.uniform(0, H * 0.62), rng.uniform(1.0, 2.6) * S,
     rng.uniform(0, 2 * math.pi), rng.choice([1, 2]))
    for _ in range(70)
]


def draw_stars(img, f):
    d = ImageDraw.Draw(img)
    for x, y, r, phase, speed in STARS:
        a = 0.45 + 0.55 * (0.5 + 0.5 * math.sin(2 * math.pi * speed * f / N_FRAMES + phase))
        c = tuple(int(v * a) for v in (255, 250, 220))
        rr = r * (0.7 + 0.3 * a)
        d.ellipse((x - rr, y - rr, x + rr, y + rr), fill=c)
        if r > 2.1 * S:  # sparkle cross on the bigger stars
            L = rr * 3.2
            d.line((x - L, y, x + L, y), fill=c, width=1)
            d.line((x, y - L, x, y + L), fill=c, width=1)


# ------------------------------------------------------------------- menorah
CX = W // 2
SPACING = 46 * S
CUP_Y = 180 * S           # top of regular cups
SHAMASH_CUP_Y = 144 * S   # shamash sits higher
BASE_Y = 304 * S
CANDLE_H = 42 * S
CANDLE_W = 12 * S

# holder x positions, index 0..8 left→right, index 4 is shamash
HOLDERS = [CX + (i - 4) * SPACING for i in range(9)]
CANDLE_COLORS = [(90, 150, 255), (255, 255, 255)]


def draw_menorah(d):
    lw = 9 * S
    # arms: nested half-ellipses
    for k in range(1, 5):
        rx = k * SPACING
        ry = rx * 0.82
        box = (CX - rx, CUP_Y - ry, CX + rx, CUP_Y + ry)
        d.arc(box, 0, 180, fill=GOLD_DARK, width=lw + 4 * S)
        d.arc(box, 0, 180, fill=GOLD, width=lw)
    # central stem
    d.rectangle((CX - lw // 2 - 2 * S, SHAMASH_CUP_Y, CX + lw // 2 + 2 * S, BASE_Y), fill=GOLD_DARK)
    d.rectangle((CX - lw // 2, SHAMASH_CUP_Y, CX + lw // 2, BASE_Y), fill=GOLD)
    # knobs on the stem
    for y in (CUP_Y + 50 * S, CUP_Y + 100 * S):
        d.ellipse((CX - 12 * S, y - 8 * S, CX + 12 * S, y + 8 * S), fill=GOLD, outline=GOLD_DARK, width=2 * S)
    # base
    d.polygon([(CX - 20 * S, BASE_Y - 6 * S), (CX + 20 * S, BASE_Y - 6 * S),
               (CX + 75 * S, BASE_Y + 22 * S), (CX - 75 * S, BASE_Y + 22 * S)],
              fill=GOLD, outline=GOLD_DARK)
    d.rounded_rectangle((CX - 90 * S, BASE_Y + 20 * S, CX + 90 * S, BASE_Y + 34 * S),
                        radius=6 * S, fill=GOLD, outline=GOLD_DARK, width=2 * S)
    # cups
    for i, x in enumerate(HOLDERS):
        y = SHAMASH_CUP_Y if i == 4 else CUP_Y
        d.polygon([(x - 18 * S, y - 8 * S), (x + 18 * S, y - 8 * S),
                   (x + 10 * S, y + 6 * S), (x - 10 * S, y + 6 * S)],
                  fill=GOLD, outline=GOLD_DARK)
        d.line((x - 18 * S, y - 8 * S, x + 18 * S, y - 8 * S), fill=GOLD_LIGHT, width=2 * S)


def candle_top(i):
    y = SHAMASH_CUP_Y if i == 4 else CUP_Y
    return HOLDERS[i], y - 8 * S - CANDLE_H


def draw_candles(d):
    for i, x in enumerate(HOLDERS):
        _, top = candle_top(i)
        bottom = top + CANDLE_H
        base = (255, 220, 120) if i == 4 else CANDLE_COLORS[i % 2]
        d.rounded_rectangle((x - CANDLE_W // 2, top, x + CANDLE_W // 2, bottom),
                            radius=3 * S, fill=base)
        # spiral stripes
        stripe = (40, 90, 210) if base == (255, 255, 255) else (255, 255, 255)
        if i == 4:
            stripe = (230, 170, 60)
        for sy in range(top + 4 * S, bottom - 2 * S, 10 * S):
            d.line((x - CANDLE_W // 2, sy + 5 * S, x + CANDLE_W // 2, sy), fill=stripe, width=3 * S)
        d.line((x, top - 5 * S, x, top), fill=(60, 40, 30), width=2 * S)  # wick


def flame_polygon(x, y_base, scale, sway):
    """Teardrop flame anchored at its base."""
    h = 30 * S * scale
    w = 9 * S * scale
    pts = []
    for t in range(0, 41):
        a = t / 40 * 2 * math.pi
        # base circle-ish bottom, pointed top
        px = math.sin(a) * w
        py = -(1 - math.cos(a)) / 2 * h
        k = -py / h  # 0 at base, 1 at tip
        px *= (1 - k) ** 0.9 * 1.4 if k > 0.35 else 1
        px += sway * k * k * S
        pts.append((x + px, y_base + w * 0.6 + py))
    return pts


def flame_params(i, f):
    s = 1.0 + 0.10 * math.sin(2 * math.pi * (3 * f / N_FRAMES) + i * 1.7) \
            + 0.05 * math.sin(2 * math.pi * (7 * f / N_FRAMES) + i * 0.9)
    sway = 3.5 * math.sin(2 * math.pi * (4 * f / N_FRAMES) + i * 2.3)
    return s, sway


def lit_state(f):
    """Return dict candle_index -> ignite progress (0..1)."""
    state = {}
    if f >= 0:
        state[4] = min(1.0, (f + 1) / SHAMASH_FRAMES)
    # Light left→right (newest candle first), placing right→left as tradition.
    order = [0, 1, 2, 3, 5, 6, 7, 8]
    for n, idx in enumerate(order):
        start = SHAMASH_FRAMES + n * FRAMES_PER_CANDLE
        if f >= start:
            state[idx] = min(1.0, (f - start + 1) / 3)
    return state


def draw_flames(img, f, candles):
    glow = Image.new("RGB", (W, H), (0, 0, 0))
    gd = ImageDraw.Draw(glow)
    fl = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    fd = ImageDraw.Draw(fl)
    for i, p in lit_state(f).items():
        x, top = candle_top(i)
        s, sway = flame_params(i, f)
        s *= 0.3 + 0.7 * p
        r = 48 * S * s
        gd.ellipse((x - r, top - 20 * S - r, x + r, top - 20 * S + r), fill=(200, 120, 30))
        fd.polygon(flame_polygon(x, top - 6 * S, s, sway), fill=(255, 140, 20, 255))
        fd.polygon(flame_polygon(x, top - 6 * S, s * 0.72, sway * 0.7), fill=(255, 210, 60, 255))
        fd.polygon(flame_polygon(x, top - 6 * S, s * 0.42, sway * 0.4), fill=(255, 250, 220, 255))
        fd.ellipse((x - 3 * S, top - 6 * S, x + 3 * S, top), fill=(90, 140, 255, 200))
    glow = glow.filter(ImageFilter.GaussianBlur(22 * S))
    img = ImageChops.add(img, glow)
    img.paste(candles, (0, 0), candles)
    img.paste(fl, (0, 0), fl)
    return img


# ---------------------------------------------------------------------- text
def make_text_layers():
    size = 66 * S
    font = ImageFont.truetype(FONT, size)
    mask = Image.new("L", (W, H), 0)
    md = ImageDraw.Draw(mask)
    bbox = md.textbbox((0, 0), TEXT, font=font, direction="rtl")
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    tx = (W - tw) // 2 - bbox[0]
    ty = int(H * 0.885) - th // 2 - bbox[1]
    md.text((tx, ty), TEXT, font=font, fill=255, direction="rtl")
    outline = mask.filter(ImageFilter.MaxFilter(7 * S + 1))
    glow = mask.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(14 * S))
    text_box = (tx + bbox[0], ty + bbox[1], tx + bbox[2], ty + bbox[3])
    return mask, outline, glow, text_box


TEXT_MASK, TEXT_OUTLINE, TEXT_GLOW, TEXT_BOX = make_text_layers()


def gold_fill(f):
    """Vertical gold gradient with a diagonal shine sweeping across."""
    fill = Image.new("RGB", (W, H))
    d = ImageDraw.Draw(fill)
    x0, y0, x1, y1 = TEXT_BOX
    for y in range(y0 - 4, y1 + 5):
        t = (y - y0) / max(1, (y1 - y0))
        t = min(max(t, 0), 1)
        if t < 0.5:
            a, b, u = GOLD_LIGHT, GOLD, t / 0.5
        else:
            a, b, u = GOLD, GOLD_DARK, (t - 0.5) / 0.5
        d.line((0, y, W, y), fill=tuple(int(a[k] + (b[k] - a[k]) * u) for k in range(3)))
    # shine band
    shine = Image.new("L", (W, H), 0)
    sd = ImageDraw.Draw(shine)
    span = (x1 - x0) + 400 * S
    pos = x0 - 200 * S + span * ((f / N_FRAMES * 1.4) % 1.4)
    band = 40 * S
    sd.polygon([(pos - band, y1 + 20), (pos + band, y1 + 20),
                (pos + band + 80 * S, y0 - 20), (pos - band + 80 * S, y0 - 20)], fill=210)
    shine = shine.filter(ImageFilter.GaussianBlur(14 * S))
    fill = Image.composite(Image.new("RGB", (W, H), (255, 255, 235)), fill, shine)
    return fill


def draw_text(img, f):
    glow_col = Image.new("RGB", (W, H), (230, 150, 30))
    img = Image.composite(glow_col, img, TEXT_GLOW.point(lambda v: int(v * 0.75)))
    img = Image.composite(Image.new("RGB", (W, H), (70, 35, 5)), img, TEXT_OUTLINE)
    img = Image.composite(gold_fill(f), img, TEXT_MASK)
    return img


# ----------------------------------------------------------- falling sparkles
SPARKS = [(rng.uniform(0, W), rng.uniform(0, H), rng.uniform(1.5, 3.5) * S,
           rng.choice([1, 2]), rng.uniform(-1, 1)) for _ in range(28)]


def draw_sparks(img, f):
    d = ImageDraw.Draw(img)
    for x0, y0, r, speed, drift in SPARKS:
        t = f / N_FRAMES
        y = (y0 + speed * H * t) % H
        x = x0 + drift * 20 * S * math.sin(2 * math.pi * (t * speed) + x0)
        # 4-point star
        L, w = r * 2.6, r * 0.7
        d.polygon([(x, y - L), (x + w, y - w), (x + L, y), (x + w, y + w),
                   (x, y + L), (x - w, y + w), (x - L, y), (x - w, y - w)],
                  fill=(255, 225, 130))


# ---------------------------------------------------------------------- main
def main():
    bg = make_background()
    static = bg.copy()
    sd = ImageDraw.Draw(static)
    draw_menorah(sd)
    candles = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw_candles(ImageDraw.Draw(candles))
    static.paste(candles, (0, 0), candles)

    frames = []
    for f in range(N_FRAMES):
        img = bg.copy()
        draw_stars(img, f)
        layer = static.copy()
        # put stars behind menorah: composite stars only where static == bg
        diff = ImageChops.difference(static, bg).convert("L").point(lambda v: 255 if v > 0 else 0)
        img = Image.composite(layer, img, diff)
        img = draw_flames(img, f, candles)
        draw_sparks(img, f)
        img = draw_text(img, f)
        frames.append(img.resize((SIZE, SIZE), Image.LANCZOS))
        print(f"frame {f + 1}/{N_FRAMES}", end="\r")

    pal = frames[-1].quantize(colors=255, method=Image.Quantize.MEDIANCUT)
    pal_frames = [fr.quantize(palette=pal, dither=Image.Dither.NONE) for fr in frames]
    durations = [90] * N_FRAMES
    durations[-1] = 900
    pal_frames[0].save(OUT, save_all=True, append_images=pal_frames[1:],
                       duration=durations, loop=0, optimize=True)
    print(f"\nsaved {OUT}")


if __name__ == "__main__":
    main()
