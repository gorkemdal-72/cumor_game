# Cumor fiziksel set: ikonlar, arazi cizimleri, pullar. Hepsi mm olcekli SVG metni uretir.
import math
import random

INK = '#1b2333'
PAPER = '#f4ecdc'
GOLD = '#c79a2c'
VERMILION = '#b5341d'
NAVY = '#16233a'
BURGUNDY = '#5f1a26'

SERIF = "Cambria, Georgia, serif"
SANS = "Bahnschrift, 'Segoe UI', sans-serif"


def n(v):
    return f"{v:.2f}".rstrip('0').rstrip('.')


def pts(p):
    return ' '.join(f"{n(x)},{n(y)}" for x, y in p)


def poly(p, fill, stroke='none', sw=0):
    return f'<polygon points="{pts(p)}" fill="{fill}" stroke="{stroke}" stroke-width="{n(sw)}" stroke-linejoin="round"/>'


def circle(x, y, r, fill, stroke='none', sw=0, extra=''):
    return f'<circle cx="{n(x)}" cy="{n(y)}" r="{n(r)}" fill="{fill}" stroke="{stroke}" stroke-width="{n(sw)}" {extra}/>'


def rect(x, y, w, h, fill, rx=0, stroke='none', sw=0):
    return f'<rect x="{n(x)}" y="{n(y)}" width="{n(w)}" height="{n(h)}" rx="{n(rx)}" fill="{fill}" stroke="{stroke}" stroke-width="{n(sw)}"/>'


def line(x1, y1, x2, y2, stroke, sw, extra=''):
    return f'<line x1="{n(x1)}" y1="{n(y1)}" x2="{n(x2)}" y2="{n(y2)}" stroke="{stroke}" stroke-width="{n(sw)}" stroke-linecap="round" {extra}/>'


def text(x, y, s, size, fill, font=SANS, weight=400, anchor='middle', spacing=0):
    return (f'<text x="{n(x)}" y="{n(y)}" font-family="{font}" font-size="{n(size)}" font-weight="{weight}" '
            f'fill="{fill}" text-anchor="{anchor}" letter-spacing="{n(spacing)}">{s}</text>')


def place(svg, x, y, size):
    """100x100 ikon koordinatlarini (x,y) sol ustune size mm olarak yerlestirir."""
    return f'<g transform="translate({n(x)} {n(y)}) scale({n(size / 100)})">{svg}</g>'


def rosette(cx, cy, R, color, lobes=12, rings=7, sw=0.1, opacity=0.5):
    """Banknot tarzi guilloche deseni."""
    out = []
    for i in range(rings):
        base = R * (0.3 + 0.7 * (i + 1) / rings)
        for phase in (0, math.pi / lobes):
            d = []
            steps = lobes * 16  # az orneklemde dalgalar kosegen gorunur
            for k in range(steps + 1):
                t = 2 * math.pi * k / steps
                r = base * (1 + 0.09 * math.cos(lobes * t + phase))
                d.append(f"{'M' if k == 0 else 'L'}{n(cx + r * math.cos(t))} {n(cy + r * math.sin(t))}")
            out.append(''.join(d) + 'Z')
    return f'<path d="{"".join(out)}" fill="none" stroke="{color}" stroke-width="{n(sw)}" opacity="{opacity}"/>'


# ---------------------------------------------------------------- ikonlar (100x100)

def i_wheat(a='#f3c93c', d='#7a5410'):
    stalk = line(50, 94, 50, 20, d, 3)
    for k in range(5):
        y = 25 + k * 9.5
        stalk += f'<ellipse cx="42" cy="{y}" rx="5" ry="8.2" transform="rotate(-30 42 {y})" fill="{a}" stroke="{d}" stroke-width="1.6"/>'
        stalk += f'<ellipse cx="58" cy="{y}" rx="5" ry="8.2" transform="rotate(30 58 {y})" fill="{a}" stroke="{d}" stroke-width="1.6"/>'
    stalk += f'<ellipse cx="50" cy="13" rx="5" ry="9" fill="{a}" stroke="{d}" stroke-width="1.6"/>'
    out = ''.join(f'<g transform="rotate({r} 50 92)">{stalk}</g>' for r in (-26, 26, 0))
    return out + rect(39, 70, 22, 6, d, 2)


def i_logs(a='#c98f55', d='#4a2d15'):
    out = ''
    for x, y in ((21, 73), (50, 73), (79, 73), (35.5, 48), (64.5, 48), (50, 23)):
        out += circle(x, y, 15, a, d, 2.6)
        out += circle(x, y, 9.6, 'none', d, 1.3)
        out += circle(x, y, 4.6, 'none', d, 1.3)
        out += circle(x, y, 1.2, d)
    return out


def _cuboid(x, y, w, h, top, left, right, d):
    """Izometrik blok; (x,y) ust yuzun on kosesi."""
    dx, dy = w * 0.866, w * 0.5
    t = [(x, y), (x + dx, y - dy), (x, y - 2 * dy), (x - dx, y - dy)]
    out = poly(t, top, d, 1.6)
    out += poly([(x - dx, y - dy), (x, y), (x, y + h), (x - dx, y - dy + h)], left, d, 1.6)
    out += poly([(x + dx, y - dy), (x, y), (x, y + h), (x + dx, y - dy + h)], right, d, 1.6)
    return out


def i_blocks(top='#e4ddcf', left='#a9a294', right='#c6bfb1', d='#37322a'):
    out = _cuboid(30, 72, 21, 15, top, left, right, d)
    out += _cuboid(70, 72, 21, 15, top, left, right, d)
    out += _cuboid(50, 47, 21, 15, top, left, right, d)
    for ox, oy in ((-7, -10.5), (7, -10.5)):
        hole = [(50 + ox, 47 + oy + 4), (50 + ox + 3.8, 47 + oy + 1.8), (50 + ox, 47 + oy - 0.4), (50 + ox - 3.8, 47 + oy + 1.8)]
        out += poly(hole, '#6e685c', d, 1)
    return out


def i_spool(a='#d9574a', f='#caa778', d='#3f2a18'):
    out = rect(28, 22, 44, 56, a, 3, d, 2.4)
    for k in range(9):
        y = 27 + k * 5.8
        out += line(29, y, 71, y + 3, '#ffffff', 1.2, 'opacity="0.5"')
    out += rect(17, 11, 66, 11, f, 3, d, 2.4)
    out += rect(17, 78, 66, 11, f, 3, d, 2.4)
    out += f'<path d="M71 58 C88 62 92 76 84 94" fill="none" stroke="{a}" stroke-width="2.4" stroke-linecap="round"/>'
    return out


def i_gem(d='#0e3a4d'):
    g = [(8, 40), (29, 40), (50, 40), (71, 40), (92, 40)]
    tl, tr = (27, 16), (73, 16)
    out = poly([tl, tr, g[3], g[1]], '#bff0fb', d, 2)
    out += poly([tl, g[1], g[0]], '#7fd6ec', d, 2)
    out += poly([tr, g[3], g[4]], '#55bcd9', d, 2)
    b = (50, 92)
    out += poly([g[0], g[1], b], '#5ec7e0', d, 2)
    out += poly([g[1], g[2], b], '#a6e9f7', d, 2)
    out += poly([g[2], g[3], b], '#49b2d0', d, 2)
    out += poly([g[3], g[4], b], '#2f93b4', d, 2)
    return out


def i_coin(a='#e3b63e', d='#5e4410'):
    out = circle(50, 50, 42, a, d, 3) + circle(50, 50, 33, 'none', d, 1.6)
    star = []
    for k in range(16):
        r = 22 if k % 2 == 0 else 9
        t = math.pi * k / 8
        star.append((50 + r * math.sin(t), 50 - r * math.cos(t)))
    return out + poly(star, d)


def i_officer(suit=NAVY, skin='#e9c7a0', accent=VERMILION):
    out = f'<path d="M12 96 C12 72 32 62 50 62 C68 62 88 72 88 96 Z" fill="{suit}"/>'
    out += poly([(36, 62), (64, 62), (50, 88)], '#ffffff')
    out += poly([(46, 64), (54, 64), (56, 80), (50, 90), (44, 80)], accent)
    out += circle(50, 42, 17, skin, INK, 1.6)
    out += f'<path d="M34 28 C34 8 66 8 66 28 Z" fill="{suit}"/>'
    out += rect(25, 26, 50, 5, suit, 2.5)
    out += circle(44, 43, 1.7, INK) + circle(56, 43, 1.7, INK)
    out += f'<path d="M43 50 Q50 47 57 50" fill="none" stroke="{INK}" stroke-width="1.6" stroke-linecap="round"/>'
    return out


def i_bomb(a=INK, s='#f0a21f'):
    out = circle(44, 60, 31, a)
    out += '<path d="M26 50 A22 22 0 0 1 42 38" fill="none" stroke="#ffffff" stroke-width="3.4" stroke-linecap="round" opacity="0.6"/>'
    out += f'<g transform="rotate(38 66 34)">{rect(58, 24, 16, 13, a, 2)}</g>'
    out += f'<path d="M70 28 C76 16 84 22 86 14" fill="none" stroke="#6e5a3a" stroke-width="3" stroke-linecap="round"/>'
    spark = []
    for k in range(14):
        r = 11 if k % 2 == 0 else 4.5
        t = math.pi * k / 7
        spark.append((87 + r * math.sin(t), 12 - r * math.cos(t)))
    return out + poly(spark, s)


def i_tower(a='#2a2430', w='#f0c75a'):
    out = rect(9, 48, 24, 46, '#4a4453') + rect(67, 36, 24, 58, '#4a4453') + rect(31, 8, 38, 86, a)
    out += rect(46, 2, 8, 7, a)
    for r in range(8):
        for c in range(3):
            lit = (r * 3 + c * 5) % 4 != 0
            out += rect(36 + c * 10.5, 13 + r * 9.6, 7, 6, w if lit else '#5b5463')
    for x0, y0, rows in ((13, 54, 4), (71, 42, 5)):
        for r in range(rows):
            for c in range(2):
                out += rect(x0 + c * 9, y0 + r * 9.6, 6, 5.5, w if (r + c) % 2 else '#6e6878')
    return out


def i_shield(a='#1f6b6b', c='#ffffff'):
    out = f'<path d="M50 5 L88 18 V48 C88 72 70 88 50 96 C30 88 12 72 12 48 V18 Z" fill="{a}" stroke="{INK}" stroke-width="2.4"/>'
    out += f'<path d="M50 14 L80 24 V48 C80 66 66 80 50 87 C34 80 20 66 20 48 V24 Z" fill="none" stroke="{c}" stroke-width="1.6" opacity="0.7"/>'
    out += f'<path d="M32 50 L45 64 L70 34" fill="none" stroke="{c}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>'
    return out


def i_trophy(a='#e3b63e', d='#5e4410'):
    out = f'<path d="M26 14 H14 C12 38 22 46 34 48 M74 14 H86 C88 38 78 46 66 48" fill="none" stroke="{d}" stroke-width="4.5" stroke-linecap="round"/>'
    out += f'<path d="M26 8 H74 C74 40 66 54 50 58 C34 54 26 40 26 8 Z" fill="{a}" stroke="{d}" stroke-width="2.6"/>'
    out += rect(45, 58, 10, 18, a, 0, d, 2.2) + rect(30, 76, 40, 7, a, 2, d, 2.2) + rect(24, 83, 52, 9, d, 2)
    star = []
    for k in range(10):
        r = 12 if k % 2 == 0 else 5
        t = math.pi * k / 5
        star.append((50 + r * math.sin(t), 28 - r * math.cos(t)))
    return out + poly(star, d)


def i_hardhat(a='#f0a21f', d='#5a3a0b'):
    out = poly([(24, 96), (76, 96), (60, 70), (40, 70)], '#4a4d55')
    out += line(50, 73, 50, 80, '#ffffff', 2.6) + line(50, 85, 50, 94, '#ffffff', 3)
    out += f'<path d="M14 52 A36 36 0 0 1 86 52 Z" fill="{a}" stroke="{d}" stroke-width="2.4"/>'
    out += rect(43, 13, 14, 39, '#ffc85a', 3, d, 2)
    out += rect(6, 52, 88, 9, a, 4, d, 2.4)
    return out


def i_crate(a='#b98549', d='#47290f'):
    out = rect(13, 19, 74, 70, a, 2, d, 3)
    for y in (33, 47, 61, 75):
        out += line(13, y, 87, y, d, 1.3)
    out += line(23, 29, 77, 79, d, 5) + line(77, 29, 23, 79, d, 5)
    out += rect(13, 19, 11, 70, '#9a6a35', 0, d, 2.4) + rect(76, 19, 11, 70, '#9a6a35', 0, d, 2.4)
    out += rect(13, 19, 74, 10, '#9a6a35', 0, d, 2.4) + rect(13, 79, 74, 10, '#9a6a35', 0, d, 2.4)
    return out


def i_globe(a='#3a6fb0', l='#8fc97a', d=INK):
    out = circle(50, 44, 36, a, d, 2.6)
    out += '<path d="M28 22 C40 16 52 20 50 30 C48 38 36 36 32 44 C30 50 22 46 20 38 Z" fill="%s"/>' % l
    out += '<path d="M58 40 C70 36 82 42 80 54 C78 66 66 74 60 68 C56 62 62 56 56 50 Z" fill="%s"/>' % l
    for rx in (14, 28):
        out += f'<ellipse cx="50" cy="44" rx="{rx}" ry="36" fill="none" stroke="{d}" stroke-width="1"/>'
    for y in (22, 44, 66):
        half = math.sqrt(36 ** 2 - (y - 44) ** 2)
        out += line(50 - half, y, 50 + half, y, d, 1)
    out += f'<path d="M14 72 A44 44 0 0 0 86 72" fill="none" stroke="{d}" stroke-width="3" stroke-linecap="round"/>'
    return out + rect(46, 86, 8, 6, d) + rect(30, 92, 40, 5, d, 2)


def i_road(a='#3b3f48', c='#f3d675'):
    p = 'M16 94 C16 62 80 66 80 42 C80 22 40 30 34 6'
    return (f'<path d="{p}" fill="none" stroke="{a}" stroke-width="20" stroke-linecap="butt"/>'
            f'<path d="{p}" fill="none" stroke="{c}" stroke-width="3" stroke-dasharray="8 7"/>')


def i_medal(a='#e3b63e', d='#5e4410', r1=VERMILION, r2='#7e1f12'):
    out = poly([(30, 2), (50, 2), (58, 40), (42, 44)], r1) + poly([(70, 2), (50, 2), (42, 40), (58, 44)], r2)
    out += circle(50, 62, 32, a, d, 3) + circle(50, 62, 24, 'none', d, 1.4)
    return out + place(i_officer(suit=d, skin='#f4dc96', accent=d), 31, 42, 38)


def i_rubble(d='#2d2a26'):
    out = poly([(4, 90), (22, 62), (42, 74), (56, 54), (76, 68), (96, 90)], '#7b7468', d, 2.4)
    out += poly([(26, 76), (40, 66), (50, 80), (36, 88)], '#a39b8c', d, 2)
    out += poly([(58, 74), (74, 72), (80, 86), (62, 88)], '#b6ae9f', d, 2)
    out += poly([(32, 44), (50, 36), (56, 50), (38, 56)], '#d4b16a', d, 2)
    out += poly([(62, 24), (74, 30), (68, 42), (58, 36)], '#b6ae9f', d, 2)
    out += poly([(16, 34), (26, 30), (28, 44), (18, 46)], '#a39b8c', d, 2)
    return out


def i_house(a='#c75a3a', d=INK):
    return (poly([(50, 12), (92, 48), (80, 48), (80, 90), (20, 90), (20, 48), (8, 48)], a, d, 3)
            + rect(42, 62, 16, 28, d))


def i_city(a='#c75a3a', d=INK):
    return (poly([(6, 90), (6, 52), (30, 34), (48, 52), (48, 26), (58, 26), (58, 14), (68, 14), (68, 26), (78, 26), (78, 14), (88, 14), (88, 26), (94, 26), (94, 90)], a, d, 3)
            + rect(18, 66, 14, 24, d) + rect(62, 42, 18, 12, d))


def i_roadbar(a='#c75a3a', d=INK):
    return f'<g transform="rotate(-32 50 50)">{rect(6, 38, 88, 24, a, 3, d, 3)}</g>'


def i_card(a='#6e2a33', d=INK):
    return (rect(20, 8, 60, 84, a, 7, d, 3) + rosette(50, 50, 21, '#f4ecdc', lobes=8, rings=3, sw=1.1, opacity=0.9))


RESOURCE_ICONS = {'food': i_wheat, 'lumber': i_logs, 'concrete': i_blocks, 'textile': i_spool, 'diamond': i_gem}


# ---------------------------------------------------------------- araziler (84x96 mm hucre)

def _band(y, rng, amp, W=84, H=96, fill='#000'):
    a, b = rng.uniform(-amp, amp), rng.uniform(-amp, amp)
    return (f'<path d="M-2 {n(y)} C{n(W * .3)} {n(y + a)} {n(W * .65)} {n(y + b)} {W + 2} {n(y + a * .5)} '
            f'V{H + 2} H-2 Z" fill="{fill}"/>')


def t_forest(rng):
    out = rect(0, 0, 84, 96, '#174a2c')
    out += _band(30, rng, 6, fill='#1b5533') + _band(62, rng, 6, fill='#1f5f39')
    trees = sorted(((rng.uniform(0, 84), rng.uniform(0, 100)) for _ in range(62)), key=lambda p: p[1])
    tones = ['#2f7f49', '#27703f', '#3a8d54', '#216536', '#469a5e']
    for x, y in trees:
        s = 6 + y / 100 * 6.5
        c1, c2 = rng.choice(tones), rng.choice(tones)
        out += f'<ellipse cx="{n(x + s * .15)}" cy="{n(y + .4)}" rx="{n(s * .5)}" ry="{n(s * .13)}" fill="#0e3620" opacity="0.65"/>'
        out += rect(x - s * .07, y - s * .35, s * .14, s * .35, '#4a2f1b')
        for k, (w, top, bot) in enumerate(((.5, 1.05, .25), (.41, 1.45, .68), (.31, 1.82, 1.08))):
            col = c1 if k % 2 == 0 else c2
            out += poly([(x - s * w, y - s * bot), (x + s * w, y - s * bot), (x, y - s * top)], col)
            out += poly([(x + s * w, y - s * bot), (x, y - s * bot), (x, y - s * top)], 'rgba(14,54,32,.28)')
    return out


def t_fields(rng):
    tones = ['#efbf2c', '#f6d355', '#e2ab1d', '#f9df77', '#e9b625']
    out = rect(0, 0, 84, 96, tones[0])
    for i, y in enumerate(range(8, 100, 12)):
        out += _band(y, rng, 4.5, fill=tones[(i + 1) % len(tones)])
    for y in range(4, 100, 3):
        for _ in range(9):
            x = rng.uniform(0, 84)
            h = 1.2 + y / 100 * 2.6
            out += line(x, y, x + rng.uniform(-.5, .5), y - h, '#a87a10', .24)
    for _ in range(9):
        x, y = rng.uniform(4, 80), rng.uniform(6, 92)
        out += place(i_wheat('#f8e08a', '#8a6210'), x - 4.5, y - 4.5, 9)
    return out


def t_hills(rng):
    tones = ['#c2602f', '#ad4d25', '#cf7238', '#a2441f', '#b95729']
    out = rect(0, 0, 84, 96, '#b5532a')
    ys = list(range(6, 100, 13))
    for i, y in enumerate(ys):
        out += _band(y, rng, 4, fill=tones[i % len(tones)])
        for _ in range(14):
            x, yy = rng.uniform(0, 84), y + rng.uniform(3, 11)
            out += rect(x, yy, 3.2, 1.3, 'none', 0, '#7c3314', .22)
    stacks = sorted(((rng.uniform(6, 78), rng.uniform(10, 90)) for _ in range(9)), key=lambda p: p[1])
    for x, y in stacks:
        out += place(i_blocks(), x - 7.5, y - 7.5, 15)
    return out


def _sheep(x, y, s, rng):
    out = f'<ellipse cx="{n(x)}" cy="{n(y + s * .62)}" rx="{n(s * .62)}" ry="{n(s * .12)}" fill="#4a8a3c" opacity="0.55"/>'
    for lx in (-.3, -.1, .14, .32):
        out += line(x + lx * s, y + s * .2, x + lx * s, y + s * .6, '#2a2a2a', s * .08)
    for dx, dy, r in ((-.32, 0, .24), (-.1, -.17, .27), (.15, -.15, .26), (.34, .02, .22), (.1, .1, .3), (-.15, .1, .29)):
        out += circle(x + dx * s, y + dy * s, r * s, '#fbf7ec', '#cfc7b4', .12)
    out += f'<ellipse cx="{n(x + .56 * s)}" cy="{n(y - .08 * s)}" rx="{n(.15 * s)}" ry="{n(.2 * s)}" fill="#2a2a2a"/>'
    return out


def t_pasture(rng):
    tones = ['#a8e097', '#93d382', '#a0da8e', '#86c975', '#99d687']
    out = rect(0, 0, 84, 96, '#b4e6a3')
    for i, y in enumerate(range(10, 100, 15)):
        out += _band(y, rng, 6, fill=tones[i % len(tones)])
    for _ in range(95):
        x, y = rng.uniform(0, 84), rng.uniform(0, 96)
        out += f'<path d="M{n(x)} {n(y)} l-.7 -1.5 M{n(x)} {n(y)} l0 -1.9 M{n(x)} {n(y)} l.7 -1.5" stroke="#58a548" stroke-width=".24" fill="none" stroke-linecap="round"/>'
    for _ in range(26):
        x, y = rng.uniform(0, 84), rng.uniform(0, 96)
        out += circle(x, y, .5, rng.choice(['#fff7c9', '#ffffff', '#f7c6d6']))
    flock = sorted(((rng.uniform(8, 76), rng.uniform(12, 88)) for _ in range(9)), key=lambda p: p[1])
    for x, y in flock:
        out += _sheep(x, y, 6.5 + y / 96 * 3.5, rng)
    return out


def _peak(x, base, w, h, rng):
    top = (x, base - h)
    mid = (x + rng.uniform(-w * .08, w * .08), base)
    out = poly([(x - w / 2, base), mid, top], '#8e99a5')
    out += poly([(x + w / 2, base), mid, top], '#5a6673')
    t = rng.uniform(.26, .36)
    sl, sr = (x - w / 2 * t, base - h * (1 - t)), (x + w / 2 * t, base - h * (1 - t))
    jag = [sl, (x - w * .07, base - h * (1 - t) + h * .06), (x, base - h * (1 - t) - h * .01),
           (x + w * .07, base - h * (1 - t) + h * .07), sr]
    return out + poly([top] + jag[::-1], '#f4f7fa')


def t_mountains(rng):
    out = rect(0, 0, 84, 96, '#a7b3bd') + rect(0, 0, 84, 30, '#c2ccd4')
    rows = ((30, 6, 30, 26), (50, 6, 34, 30), (68, 5, 36, 30), (88, 5, 38, 32), (106, 5, 40, 34))
    for base, count, w, h in rows:
        for i in range(count):
            x = (i + .5) * 84 / (count - 1) + rng.uniform(-6, 6) - 8
            out += _peak(x, base + rng.uniform(-3, 3), w * rng.uniform(.8, 1.1), h * rng.uniform(.8, 1.1), rng)
        out += _band(base - 1, rng, 1.6, fill='rgba(76,87,99,.28)')
    for _ in range(10):
        x, y = rng.uniform(6, 78), rng.uniform(26, 92)
        out += place(i_gem(), x - 3.2, y - 3.2, 6.4)
    return out


def t_desert(rng):
    tones = ['#efcb8f', '#e4b673', '#f2d39e', '#dcaa64', '#ebc283']
    out = rect(0, 0, 84, 96, '#f3d8a6')
    out += rosette(62, 20, 11, '#b5742a', lobes=10, rings=3, sw=.2, opacity=.8) + circle(62, 20, 5, '#f2a93a')
    for i, y in enumerate(range(20, 100, 13)):
        out += _band(y, rng, 9, fill=tones[i % len(tones)])
        for k in range(3):
            yy = y + 3 + k * 2.6
            out += (f'<path d="M-2 {n(yy)} C25 {n(yy + rng.uniform(-5, 5))} 55 {n(yy + rng.uniform(-5, 5))} 86 {n(yy)}" '
                    f'fill="none" stroke="#b98a48" stroke-width=".2" opacity=".75"/>')
    for x, y, s in ((18, 44, 1), (68, 80, 1.2)):
        out += f'<path d="M{x} {y} v{-13 * s} M{x} {y - 6 * s} h{-4 * s} v{-4 * s} M{x} {y - 8 * s} h{4 * s} v{-4 * s}" fill="none" stroke="#3f7a44" stroke-width="{2 * s}" stroke-linecap="round" stroke-linejoin="round"/>'
    for _ in range(16):
        x, y = rng.uniform(0, 84), rng.uniform(32, 96)
        out += f'<ellipse cx="{n(x)}" cy="{n(y)}" rx="{n(rng.uniform(.5, 1.3))}" ry=".5" fill="#a67a3e"/>'
    return out


TERRAINS = {
    'fields': ('TARLA', 'Gıda', t_fields, 'food'),
    'forest': ('ORMAN', 'Kereste', t_forest, 'lumber'),
    'hills': ('TEPE', 'Beton', t_hills, 'concrete'),
    'pasture': ('MERA', 'Tekstil', t_pasture, 'textile'),
    'mountains': ('DAĞ', 'Elmas', t_mountains, 'diamond'),
    'desert': ('ÇÖL', 'Üretim yok', t_desert, None),
}


def five_mark(x, y, r=2.4):
    """5 kisilik setin ek parcalarini ayiran isaret."""
    return circle(x, y, r, INK, '#ffffff', .3) + text(x, y + r * .56, '5', r * 1.5, '#ffffff', SANS, 700)


def tile(kind, seed, five=False):
    """84x96 mm arazi sticker'i (3 mm tasma payli). Etiket, kenar ve kose tasinin altinda kalmayacak yerde."""
    name, res, fn, icon = TERRAINS[kind]
    rng = random.Random(seed)
    out = fn(rng)
    out += rect(25, 74.5, 34, 8.6, INK, 4.3, '#ffffff', .25)
    out += text(42, 78.3, name, 3.2, '#ffffff', SERIF, 700, spacing=.3)
    out += text(42, 81.6, res, 2.1, '#e8dcbd', SANS, 400)
    if five:
        out += five_mark(42, 16)
    return out


# ---------------------------------------------------------------- pullar (34x34 mm hucre)

PIPS = {2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 8: 5, 9: 4, 10: 3, 11: 2, 12: 1}


def number_token(v, five=False):
    hot = v in (6, 8)
    fg = VERMILION if hot else INK
    out = rect(0, 0, 34, 34, PAPER)
    out += rosette(17, 17, 12.4, GOLD, lobes=16, rings=2, sw=.14, opacity=.75)
    out += circle(17, 17, 9.9, PAPER)
    out += circle(17, 17, 12.7, 'none', fg, .3, 'stroke-dasharray=".5 .55"')
    out += text(17, 21.3, str(v), 12.5 if v < 10 else 10.8, fg, SERIF, 700)
    w = PIPS[v]
    for k in range(w):
        out += rect(17 + (k - (w - 1) / 2) * 1.75 - .42, 23.1, .84, 2, fg, .3)
    if five:
        out += five_mark(17, 7.3, 1.7)
    return out


COIN_STYLES = {1: ('#c98e57', '#5c3414', '#e2b48a'), 5: ('#c9ced4', '#3c434b', '#e8ecef'), 10: ('#e6bb42', '#5e4410', '#f6dd8e')}


def coin(v, uid):
    base, d, hi = COIN_STYLES[v]
    out = rect(0, 0, 34, 34, base)
    out += circle(17, 17, 13, 'none', d, .3)
    out += rosette(17, 17, 7.9, d, lobes=14, rings=2, sw=.12, opacity=.5)
    out += circle(17, 17, 7.3, hi, d, .25)
    out += (f'<path id="c{uid}" d="M17 6.2 a10.8 10.8 0 1 1 -.01 0" fill="none"/>'
            f'<text font-family="{SANS}" font-size="1.85" font-weight="600" fill="{d}" letter-spacing=".38">'
            f'<textPath href="#c{uid}">CUMOR · ALTIN · CUMOR · ALTIN · CUMOR · ALTIN ·</textPath></text>')
    out += text(17, 20.1 if v < 10 else 19.8, str(v), 9 if v < 10 else 7.8, d, SERIF, 700)
    return out


def debris_token():
    out = rect(0, 0, 34, 34, '#e0b53a')
    for k in range(-4, 10):
        out += poly([(k * 6, 0), (k * 6 + 3, 0), (k * 6 + 37, 34), (k * 6 + 34, 34)], INK)
    out += circle(17, 17, 10.6, '#efe7d4', INK, .4)
    out += place(i_rubble(), 10.5, 8.2, 13)
    return out + text(17, 24.1, 'ENKAZ', 2.5, INK, SERIF, 700, spacing=.2)


def vp_token():
    out = rect(0, 0, 34, 34, NAVY)
    out += rosette(17, 17, 12.4, GOLD, lobes=14, rings=2, sw=.14, opacity=.85)
    out += circle(17, 17, 9.8, NAVY)
    out += text(17, 19.3, '+1', 8, '#f6e6b0', SERIF, 700)
    return out + text(17, 23.3, 'VP', 2.6, '#e4bf6a', SANS, 600, spacing=.3)


def cartel_token():
    out = rect(0, 0, 34, 34, '#231e29')
    out += rosette(17, 17, 12.4, GOLD, lobes=14, rings=2, sw=.14, opacity=.8)
    out += circle(17, 17, 9.8, '#231e29')
    out += place(i_tower('#efe7d4', GOLD), 11, 7.5, 12)
    return out + text(17, 24, 'KARTEL', 2.5, '#efe7d4', SERIF, 700, spacing=.2)
