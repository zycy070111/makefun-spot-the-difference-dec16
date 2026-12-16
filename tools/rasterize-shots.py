#!/usr/bin/env python3
"""Rasterise screenshots from the game's own recorded canvas ops.

Input: shots.json produced by tools/record-shots.mjs (the real game script
executed against a recording 2D context). Each panel is drawn op-by-op with
PIL at 2x and downscaled; the surrounding page chrome mirrors game/index.html
so the capture reads like the browser page. Used because this machine has no
usable headless browser; in a desktop browser the same page renders natively.
"""
import json, math, os, re, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
SERIF = '/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf'
SERIF_B = '/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf'
SERIF_I = '/usr/share/fonts/truetype/liberation/LiberationSerif-Italic.ttf'
_fonts = {}
def font(size, bold=False, italic=False):
    key = (round(size), bold, italic)
    if key not in _fonts:
        _fonts[key] = ImageFont.truetype(SERIF_B if bold else SERIF_I if italic else SERIF, round(size))
    return _fonts[key]

def parse_color(c):
    if isinstance(c, dict):
        return c
    c = c.strip()
    if c.startswith('#'):
        h = c[1:]
        if len(h) == 3: h = ''.join(ch * 2 for ch in h)
        return tuple(int(h[i:i+2], 16) for i in (0, 2, 4)) + (255,)
    m = re.match(r'rgba?\(([^)]+)\)', c)
    if m:
        parts = [float(p) for p in m.group(1).split(',')]
        a = int(parts[3] * 255) if len(parts) > 3 else 255
        return (int(parts[0]), int(parts[1]), int(parts[2]), a)
    return (0, 0, 0, 255)

def gradient_image(spec, w, h, scale):
    """RGBA gradient layer the size of the panel."""
    stops = [(float(o), parse_color(c)) for o, c in spec['stops']]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    if spec['grad'] == 'linear':
        x0, y0, x1, y1 = [v * scale for v in spec['coords']]
        dx, dy = x1 - x0, y1 - y0
        t = ((xx - x0) * dx + (yy - y0) * dy) / max(1.0, dx * dx + dy * dy)
    else:
        cx, cy, r0, _x1, _y1, r1 = spec['coords']
        cx, cy, r0, r1 = cx * scale, cy * scale, r0 * scale, r1 * scale
        t = (np.hypot(xx - cx, yy - cy) - r0) / max(1.0, r1 - r0)
    t = np.clip(t, 0, 1)
    img = np.zeros((h, w, 4), np.float32)
    for i in range(len(stops) - 1):
        o0, c0 = stops[i]; o1, c1 = stops[i + 1]
        m = (t >= o0) & (t <= o1)
        f = np.where(m, (t - o0) / max(1e-6, o1 - o0), 0)
        for ch in range(4):
            img[..., ch] = np.where(m, c0[ch] + (c1[ch] - c0[ch]) * f, img[..., ch])
    img[t < stops[0][0]] = stops[0][1]
    img[t > stops[-1][0]] = stops[-1][1]
    return Image.fromarray(img.astype(np.uint8), 'RGBA')

def draw_panel(ops, scale=2):
    W, H = 640 * scale, 480 * scale
    base = Image.new('RGBA', (W, H), (13, 21, 38, 255))
    for op in ops:
        overlay = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        d = ImageDraw.Draw(overlay)
        pts = [(x * scale, y * scale) for x, y in op.get('pts', [])]
        color = parse_color(op['c']) if 'c' in op else (0, 0, 0, 255)
        if op['t'] == 'fill' and len(pts) > 2:
            if isinstance(color, dict):
                grad = gradient_image(color, W, H, scale)
                mask = Image.new('L', (W, H), 0)
                ImageDraw.Draw(mask).polygon(pts, fill=255)
                overlay.paste(grad, (0, 0), mask)
            else:
                d.polygon(pts, fill=color)
        elif op['t'] == 'stroke' and len(pts) > 1:
            wdt = max(1, round(op.get('w', 1) * scale))
            dash = op.get('dash') or []
            if dash:
                segs, acc, on = [], 0.0, True
                di = 0; remain = dash[0] * scale
                for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
                    seg = math.hypot(x1 - x0, y1 - y0); done = 0.0
                    while done < seg:
                        step = min(remain, seg - done)
                        if on:
                            a = (x0 + (x1 - x0) * done / seg, y0 + (y1 - y0) * done / seg)
                            b = (x0 + (x1 - x0) * (done + step) / seg, y0 + (y1 - y0) * (done + step) / seg)
                            segs.append((a, b))
                        done += step; remain -= step
                        if remain <= 0:
                            di = (di + 1) % len(dash); remain = dash[di] * scale; on = not on
                for a, b in segs:
                    d.line([a, b], fill=color, width=wdt)
            else:
                d.line(pts, fill=color, width=wdt, joint='curve')
                r = wdt / 2
                for x, y in (pts[0], pts[-1]):
                    d.ellipse([x - r, y - r, x + r, y + r], fill=color)
        elif op['t'] == 'text':
            anchor = {'center': 'mm', 'left': 'lm', 'right': 'rm'}.get(op.get('align'), 'lm')
            d.text((op['x'] * scale, op['y'] * scale), op['s'],
                   font=font(op['size'] * scale, op.get('bold')), fill=color, anchor=anchor)
        if op.get('clip'):
            mask = Image.new('L', (W, H), 0)
            ImageDraw.Draw(mask).polygon([(x * scale, y * scale) for x, y in op['clip']], fill=255)
            alpha = np.minimum(np.asarray(overlay)[..., 3], np.asarray(mask))
            arr = np.asarray(overlay).copy(); arr[..., 3] = alpha
            overlay = Image.fromarray(arr, 'RGBA')
        base.alpha_composite(overlay)
    return base.resize((640, 480), Image.LANCZOS).convert('RGB')

INK, DIM, GOLD, ACCENT = (244, 234, 210), (185, 196, 222), (242, 193, 78), (232, 106, 94)

def pill(d, cx, cy, text, active=False, size=15):
    f = font(size, active)
    w = d.textlength(text, font=f) + 34
    d.rounded_rectangle([cx - w / 2, cy - 17, cx + w / 2, cy + 17], 17,
                        fill=GOLD if active else (35, 47, 79),
                        outline=GOLD if active else (74, 91, 138), width=1)
    d.text((cx, cy), text, font=f, fill=(36, 26, 5) if active else INK, anchor='mm')
    return w

def compose(shot):
    W, H = 1400, 884
    top = np.array([44, 61, 104], np.float32); bot = np.array([16, 24, 46], np.float32)
    t = np.linspace(0, 1, H)[:, None, None]
    img = Image.fromarray((top * (1 - t) + bot * t).astype(np.uint8).repeat(W, 1), 'RGB')
    d = ImageDraw.Draw(img)
    # title with gold "Mail"
    f = font(36, True)
    parts = [('NIGHT ', INK), ('MAIL', GOLD), (' EXPRESS', INK)]
    total = sum(d.textlength(s, font=f) for s, _ in parts)
    x = (W - total) / 2
    for s, col in parts:
        d.text((x, 40), s, font=f, fill=col, anchor='lm'); x += d.textlength(s, font=f)
    d.text((W / 2, 74), 'The conductor swears the two carriages are identical. They are not — '
           'find every difference before the next station.', font=font(15, italic=True), fill=DIM, anchor='mm')
    # tabs + chips + buttons row
    scenes = ['1 · Sleeper Cabin', '2 · Alpine Halt', '3 · Dining Car']
    widths = [d.textlength(s, font=font(15, True)) + 34 for s in scenes]
    hud = shot['hud']
    chips = [('Still hiding', hud['remain'], ACCENT), ('Found', hud['found'], GOLD),
             ('Time', hud['time'], GOLD), ('Score', hud['score'], GOLD), ('Misses', hud['misses'], GOLD)]
    chip_w = [max(104, d.textlength(v, font=font(24, True)) + 30) for _, v, _ in chips]
    btns = [hud['hint'] or 'Hint (3)', 'Restart scene', 'Sound: on']
    btn_w = [d.textlength(s, font=font(15)) + 34 for s in btns]
    row_w = sum(widths) + 12 + sum(chip_w) + 8 * 4 + sum(btn_w) + 20 + 16
    x = (W - row_w) / 2; cy = 122
    for s, w in zip(scenes, widths):
        pill(d, x + w / 2, cy, s, active=(s == shot['scene'])); x += w + 6
    x += 14
    for (label, val, col), w in zip(chips, chip_w):
        d.rounded_rectangle([x, cy - 26, x + w, cy + 26], 12, fill=(27, 39, 66), outline=(58, 74, 120))
        d.text((x + w / 2, cy - 13), label, font=font(13), fill=DIM, anchor='mm')
        d.text((x + w / 2, cy + 11), val, font=font(24 if label == 'Still hiding' else 20, True), fill=col, anchor='mm')
        x += w + 8
    x += 12
    for s, w in zip(btns, btn_w):
        pill(d, x + w / 2, cy, s); x += w + 8
    d.text((W / 2, 166), hud['msg'], font=font(15, italic=True), fill=DIM, anchor='mm')
    # panels
    pa, pb = draw_panel(shot['a']), draw_panel(shot['b'])
    px = (W - (640 * 2 + 24 + 16)) // 2; py = 188
    for i, panel in enumerate((pa, pb)):
        fx = px + i * (640 + 12 + 16)
        d.rounded_rectangle([fx - 6, py - 6, fx + 646, py + 486], 10, fill=(107, 74, 42))
        d.rounded_rectangle([fx - 2, py - 2, fx + 642, py + 482], 6, outline=(201, 155, 95), width=2)
        img.paste(panel, (fx, py))
        cap = '— the carriage as you left it —' if i == 0 else '— the carriage as you found it —'
        d.text((fx + 320, py + 508), cap, font=font(14, italic=True), fill=DIM, anchor='mm')
    d.text((W / 2, py + 548), 'Mouse: click either picture  ·  Keyboard: arrows steer the brass ring, '
           'Enter marks, Tab switches picture, H hint, R restart, 1–3 scenes, M sound.',
           font=font(13.5), fill=DIM, anchor='mm')
    d.text((W / 2, py + 572), 'Finds chain within 12 seconds for a streak bonus. '
           'A miss costs 25 points; a hint costs 40. Par times earn stars.',
           font=font(13.5), fill=DIM, anchor='mm')
    if hud.get('winShown'):
        overlay = Image.new('RGBA', (W, H), (8, 12, 24, 185))
        img.paste(Image.alpha_composite(img.convert('RGBA'), overlay).convert('RGB'), (0, 0))
        d = ImageDraw.Draw(img)
        cw, chh = 620, 300; cx0, cy0 = (W - cw) / 2, (H - chh) / 2
        d.rounded_rectangle([cx0, cy0, cx0 + cw, cy0 + chh], 18, fill=(30, 43, 76), outline=GOLD, width=2)
        title = hud['winTitle'].upper()
        tsize = 28
        while d.textlength(title, font=font(tsize, True)) > cw - 48 and tsize > 16:
            tsize -= 2
        d.text((W / 2, cy0 + 52), title, font=font(tsize, True), fill=GOLD, anchor='mm')
        star_font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 36)
        d.text((W / 2, cy0 + 102), ' '.join(hud['winStars']), font=star_font, fill=GOLD, anchor='mm')
        d.text((W / 2, cy0 + 148), hud['winLine'], font=font(16), fill=INK, anchor='mm')
        d.text((W / 2, cy0 + 182), hud['winScore'], font=font(17, True), fill=INK, anchor='mm')
        pill(d, W / 2 - 105, cy0 + 238, 'Back to scene 1')
        pill(d, W / 2 + 105, cy0 + 238, 'Play again')
    return img

def main():
    src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'shots.json')
    shots = json.load(open(src))
    outdir = os.path.join(ROOT, 'screenshots')
    os.makedirs(outdir, exist_ok=True)
    for shot in shots:
        img = compose(shot)
        path = os.path.join(outdir, shot['file'])
        img.save(path, 'JPEG', quality=84)
        print(path, img.size, os.path.getsize(path), 'bytes')

if __name__ == '__main__':
    main()
