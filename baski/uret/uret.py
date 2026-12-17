# Cumor fiziksel set uretici: python baski/uret/uret.py
# Baski PDF'leri (Chrome ile vektorel), lazer SVG'leri ve onizleme PNG'leri yazar. Sayilar RoomManager.ts ile kontrol edilir.
import math
import re
import subprocess
import sys
import tempfile
from collections import Counter
from pathlib import Path

import belgeler
import model3d
import sanat as S

ROOT = Path(__file__).resolve().parents[1]
REPO = ROOT.parent
MATBAA, LAZER, ONIZLEME = ROOT / '1_matbaa', ROOT / '2_lazer', ROOT / 'onizleme'
CHROME = r'C:\Program Files\Google\Chrome\Application\chrome.exe'
TMP = Path(tempfile.mkdtemp(prefix='cumor_'))

A3 = (297, 420)
CARD = (69, 94)    # 63x88 + 3 mm tasma
TILE = (84, 96)    # sticker 78x90 + 3 mm tasma
TOKEN = (34, 34)   # sticker 28 + 3 mm tasma
AID = (111, 154)   # A6 + 3 mm tasma

# (ad, renk, oynanir, metin) - metinler gameInfo.ts'in masaya uyarlanmis hali
DEV = {
    'MERCENARY': ('Vergi Memuru', '#24374f', True, S.i_officer,
                  'Vergi Memuru taşını istediğin araziye taşı (o arazi üretmez). Orada binası olan bir rakibin elinden kapalı 1 kaynak çek; kaynağı yoksa 2 Altın al. Kart önünde açık kalır.'),
    'VICTORY_POINT': ('Zafer Puanı', '#9a7212', False, S.i_trophy,
                      'Gizli tut, oynanmaz. Elinde durduğu sürece +1 VP sayılır. Oyunu bitirirken göster.'),
    'SABOTAGE': ('Sabotaj', '#a02a1e', True, S.i_bomb,
                 'Bir rakip yolunu tahtadan kaldır, yerine Enkaz pulu koy. Rakibin Yol Sigortası varsa sabotaj engellenir, iki kart da harcanır.'),
    'CARTEL': ('Kartel', '#2a2430', True, S.i_tower,
               'Kartel pulunu önüne koy. Sıra sana dönene kadar sadece senin binaların üretir; rakipler zardan hiçbir şey almaz, yol altını dağıtılmaz.'),
    'INSURANCE': ('Yol Sigortası', '#1f6b6b', False, S.i_shield,
                  'Elinde durur, oynanmaz. Biri yoluna sabotaj yaparsa göster: yolun korunur, iki kart da harcanır.'),
    'ENGINEER': ('Mühendis', '#b85c17', True, S.i_hardhat, 'Hemen 2 yolu ücretsiz inşa et.'),
    'TRADER': ('Tüccar', '#7a5230', True, S.i_crate, 'Bankadan istediğin 3 kaynağı (Altın hariç) bedava al.'),
    'MERCATOR': ('Mercator', '#4a3a7c', True, S.i_globe,
                 'Bir kaynak türü söyle. Her rakip sana ondan 2 tane verir. Rakipte 1 tane varsa 1 kaynak + 1 Altın, hiç yoksa 2 Altın verir.'),
}
DEV_STD = dict(MERCENARY=14, VICTORY_POINT=5, SABOTAGE=2, CARTEL=2, INSURANCE=2, ENGINEER=2, TRADER=2, MERCATOR=1)
DEV_FIVE = dict(MERCENARY=21, VICTORY_POINT=7, SABOTAGE=3, CARTEL=3, INSURANCE=3, ENGINEER=3, TRADER=3, MERCATOR=2)
DEV_SPARE = dict(MERCENARY=2, VICTORY_POINT=1, SABOTAGE=2, CARTEL=2, INSURANCE=2, ENGINEER=2, TRADER=2, MERCATOR=2)

TILE_STD = dict(fields=5, forest=4, hills=4, pasture=3, mountains=2, desert=1)
TILE_FIVE = dict(fields=8, forest=8, hills=7, pasture=7, mountains=4, desert=3)
TILE_SPARE = dict(fields=2, forest=2, hills=2, pasture=2, mountains=2, desert=1)

NUM_STD = [2, 12, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11]
NUM_FIVE = [2, 2, 3, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6, 6, 8, 8, 8, 8, 9, 9, 9, 10, 10, 10, 10, 11, 11, 11, 11, 12, 12, 12]
NUM_SPARE = [2, 3, 4, 5, 6, 8, 9, 10, 11, 12]

RES = [('food', 'Gıda', 'Tarla', 1, '#d29c1b'), ('lumber', 'Kereste', 'Orman', 1, '#1f5b35'),
       ('concrete', 'Beton', 'Tepe', 2, '#a84a24'), ('textile', 'Tekstil', 'Mera', 2, '#5f9f50'),
       ('diamond', 'Elmas', 'Dağ', 3, '#4f5c69')]
RES_EACH = 32
COINS = {1: 54, 5: 34, 10: 22}
DEBRIS, CARTEL, VP_TOKENS = 8, 4, 10

ACH = [('En Uzun Yol', S.i_road, 'Kesintisiz en az 5 yolu olan ilk oyuncu alır. Daha uzun yol yapan kartı devralır.'),
       ('Vergi Rekortmeni', S.i_medal, 'En az 3 Vergi Memuru kartı açan ilk oyuncu alır. Daha fazla açan kartı devralır.')]
ACH_EACH = 2


def self_check():
    """Sete giren her sayi oyunun kendi kuraliyla ayni mi? Fark varsa uretim durur."""
    src = (REPO / 'packages/server/src/game/RoomManager.ts').read_text(encoding='utf-8')
    decks = re.findall(r'\.\.\.Array\((\d+)\)\.fill\(DevCardType\.(\w+)\)', src)
    five, std = decks[:8], decks[8:16]
    assert {k: int(v) for v, k in five} == DEV_FIVE, 'gelisim destesi (5 kisi) kodla uyusmuyor'
    assert {k: int(v) for v, k in std} == DEV_STD, 'gelisim destesi (3-4 kisi) kodla uyusmuyor'
    terr = re.findall(r'\.\.\.Array\((\d+)\)\.fill\(TerrainType\.(\w+)\)', src)
    assert {k.lower(): int(v) for v, k in terr[:6]} == TILE_FIVE, 'arazi (5 kisi) kodla uyusmuyor'
    nums = [list(map(int, m.split(','))) for m in re.findall(r'numbers = \[([\d, ]+)\]', src)]
    assert sorted(nums[0]) == sorted(NUM_FIVE) and sorted(nums[1]) == sorted(NUM_STD), 'sayi pullari kodla uyusmuyor'
    # 3-4 kisilik set 5 kisilik setin icinden cikabilmeli
    assert all(TILE_STD[k] <= TILE_FIVE[k] for k in TILE_STD) and all(DEV_STD[k] <= DEV_FIVE[k] for k in DEV_STD)
    assert not Counter(NUM_STD) - Counter(NUM_FIVE)


# ---------------------------------------------------------------- yerlesim

def svg(inner, w, h):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" style="position:absolute;left:0;top:0;width:{w}mm;height:{h}mm">{inner}</svg>'


def cell(inner, x, y, w, h):
    return f'<div style="position:absolute;left:{x}mm;top:{y}mm;width:{w}mm;height:{h}mm;overflow:hidden">{inner}</div>'


def doc(pages, w, h):
    body = ''.join(f'<section style="position:relative;width:{w}mm;height:{h}mm;overflow:hidden;break-after:page">{p}</section>' for p in pages)
    return (f'<!doctype html><html lang="tr"><meta charset="utf-8"><style>@page{{size:{w}mm {h}mm;margin:0}}'
            f'html,body{{margin:0;padding:0}}*{{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}}'
            f'section:last-child{{break-after:auto!important}}</style><body>{body}</body></html>')


def grid(items, size, label, sheet=A3, crop=3):
    """items'i sayfalara dizer; crop>0 ise giyotin icin kesim isaretleri koyar. Yerlesim sayfada ortalidir, cift yonde on-arka cakisir."""
    W, H = sheet
    cw, ch = size
    cols, rows = int((W - 16) // cw), int((H - 16) // ch)
    mx, my = (W - cols * cw) / 2, (H - rows * ch) / 2
    per = cols * rows
    pages = []
    chunks = [items[i:i + per] for i in range(0, len(items), per)]
    for pno, chunk in enumerate(chunks):
        p = ''
        for i, it in enumerate(chunk):
            p += cell(it, mx + (i % cols) * cw, my + (i // cols) * ch, cw, ch)
        marks = ''
        if crop:
            xs = [mx + c * cw + d for c in range(cols) for d in (crop, cw - crop)]
            ys = [my + r * ch + d for r in range(rows) for d in (crop, ch - crop)]
            for x in xs:
                marks += S.line(x, my - 5.5, x, my - 1, '#000', .1) + S.line(x, my + rows * ch + 1, x, my + rows * ch + 5.5, '#000', .1)
            for y in ys:
                marks += S.line(mx - 5.5, y, mx - 1, y, '#000', .1) + S.line(mx + cols * cw + 1, y, mx + cols * cw + 5.5, y, '#000', .1)
        if my >= 11:
            marks += S.text(W / 2, my - 7, f'{label} · sayfa {pno + 1}/{len(chunks)}', 2.6, '#666', S.SANS)
        p += svg(marks, W, H)
        pages.append(p)
    return pages


def contour_pages(count, size, shape, label, sheet=A3):
    """Sticker kesim makinesi icin ayni yerlesimde kontur cizgisi."""
    return grid([svg(shape, *size)] * count, size, label + ' KESİM ÇİZGİSİ', sheet, crop=0)


def hex_points(cx, cy, flat):
    r = flat / math.sqrt(3)
    return [(cx + r * math.cos(math.pi / 3 * i - math.pi / 6), cy + r * math.sin(math.pi / 3 * i - math.pi / 6)) for i in range(6)]


# ---------------------------------------------------------------- kartlar

def res_card(key, name, source, price, color):
    a = S.rect(0, 0, 69, 94, color)
    a += S.rosette(34.5, 41, 31, '#ffffff', lobes=14, rings=6, sw=.13, opacity=.42)
    a += S.rect(5.5, 5.5, 58, 83, 'none', 2, '#ffffff', .3)
    a += S.circle(34.5, 41, 19.5, S.PAPER, S.INK, .45) + S.circle(34.5, 41, 17.9, 'none', S.GOLD, .3)
    a += S.place(S.RESOURCE_ICONS[key](), 19.5, 26, 30)
    # el icinde yelpaze yapinca gorunen kose
    a += S.circle(12.3, 12.3, 4.7, S.PAPER, S.INK, .3) + S.place(S.RESOURCE_ICONS[key](), 8.5, 8.5, 7.6)
    a += S.circle(56.7, 12.3, 4.7, '#e3b63e', S.INK, .3) + S.text(56.7, 14.1, str(price), 5, S.INK, S.SERIF, 700)
    a += S.rect(5.5, 66, 58, 22.5, S.INK, 0)
    a += S.text(34.5, 76, name, 7.6, S.PAPER, S.SERIF, 700, spacing=.2)
    a += S.text(34.5, 81.4, f'{source} arazisinden gelir', 2.5, '#d8cdb4', S.SANS)
    a += S.text(34.5, 85.2, f'Bankaya satış: {price} Altın', 2.5, '#e3b63e', S.SANS, 600)
    return svg(a, 69, 94)


def dev_card(key, five=False):
    name, color, playable, icon, desc = DEV[key]
    a = S.rect(0, 0, 69, 94, S.PAPER)
    a += S.rosette(34.5, 37, 26, color, lobes=16, rings=5, sw=.1, opacity=.34)
    a += S.rect(5.5, 5.5, 58, 83, 'none', 1.5, color, .45) + S.rect(6.5, 6.5, 56, 81, 'none', 1, color, .13)
    a += S.rect(5.5, 5.5, 58, 11, color, 1.5)
    a += S.text(34.5, 13.1, name, 5.3, '#ffffff', S.SERIF, 700, spacing=.15)
    a += S.circle(34.5, 37, 15.5, '#fbf6ea', color, .5)
    a += S.place(icon(), 22.5, 25, 24)
    tag = 'OYNANIR' if playable else 'OYNANMAZ · ELDE DURUR'
    a += S.text(34.5, 56.7, tag, 2.15, color, S.SANS, 700, spacing=.3)
    a += S.line(14, 58.3, 55, 58.3, color, .2)
    if five:
        a += S.five_mark(11.3, 84.3, 1.7)
    a += S.text(34.5, 85.6, 'CUMOR · GELİŞİM', 1.8, color, S.SANS, 400, spacing=.3)
    body = (f'<div style="position:absolute;left:8.5mm;top:59.6mm;width:52mm;height:23mm;display:flex;align-items:center;'
            f'justify-content:center;text-align:center;font:400 2.72mm/1.22 \'Segoe UI\',sans-serif;color:{S.INK}">{desc}</div>')
    return svg(a, 69, 94) + body


def ach_card(name, icon, desc):
    a = S.rect(0, 0, 69, 94, S.NAVY)
    a += S.rosette(34.5, 37, 30, S.GOLD, lobes=16, rings=6, sw=.13, opacity=.55)
    a += S.rect(5.5, 5.5, 58, 83, 'none', 1.5, S.GOLD, .5)
    a += S.text(34.5, 14, name, 5 if len(name) > 12 else 5.8, '#f6e6b0', S.SERIF, 700, spacing=.15)
    a += S.circle(34.5, 37, 15.5, '#fbf6ea', S.GOLD, .6) + S.place(icon(), 22.5, 25, 24)
    a += S.rect(23, 54.5, 23, 8.5, S.GOLD, 4.2) + S.text(34.5, 60.7, '+2 VP', 4.4, S.NAVY, S.SERIF, 700)
    body = (f'<div style="position:absolute;left:9mm;top:64.5mm;width:51mm;height:21mm;display:flex;align-items:center;'
            f'justify-content:center;text-align:center;font:400 2.75mm/1.24 \'Segoe UI\',sans-serif;color:#f4ecdc">{desc}</div>')
    return svg(a, 69, 94) + body


def card_back(bg, fg, word):
    a = S.rect(0, 0, 69, 94, bg)
    a += S.rosette(34.5, 47, 42, fg, lobes=18, rings=9, sw=.13, opacity=.62)
    for x, y in ((12, 12), (57, 12), (12, 82), (57, 82)):
        a += S.rosette(x, y, 9, fg, lobes=10, rings=3, sw=.12, opacity=.6)
    a += S.circle(34.5, 47, 17.5, bg, fg, .5) + S.circle(34.5, 47, 16.3, 'none', fg, .18)
    a += S.text(34.5, 48.2, 'CUMOR', 6.1, fg, S.SERIF, 700, spacing=.55)
    a += S.text(34.5, 53, word, 2.25, fg, S.SANS, 600, spacing=.5)
    return svg(a, 69, 94)


def duplex(fronts, back, label):
    """Tek PDF: 1. sayfa on, 2. sayfa arka... Matbaada 'cift yon, uzun kenardan'."""
    f = grid(fronts, CARD, f'{label} · ÖN')
    b = grid([back] * len(fronts), CARD, f'{label} · ARKA')
    return [p for pair in zip(f, b) for p in pair]


def build_cards():
    res = [res_card(*r) for r in RES for _ in range(RES_EACH)]
    dev = []
    for k in DEV:
        dev += [dev_card(k)] * DEV_STD[k] + [dev_card(k, five=True)] * (DEV_FIVE[k] - DEV_STD[k]) + [dev_card(k)] * DEV_SPARE[k]
    for a in ACH:
        dev += [ach_card(*a)] * ACH_EACH
    assert len(res) == 160 and len(dev) == 64, (len(res), len(dev))
    return (duplex(res, card_back(S.NAVY, '#d9b254', 'KAYNAK'), 'Kaynak kartları'),
            duplex(dev, card_back(S.BURGUNDY, '#e4bf6a', 'GELİŞİM'), 'Gelişim kartları'))


# ---------------------------------------------------------------- stickerlar

def build_tiles():
    seq = []
    seed = 100
    for k in TILE_FIVE:
        for flag in [False] * TILE_STD[k] + [True] * (TILE_FIVE[k] - TILE_STD[k]) + [False] * TILE_SPARE[k]:
            seed += 7
            seq.append(svg(S.tile(k, seed, flag), *TILE))
    assert len(seq) == 48
    return grid(seq, TILE, 'Arazi sticker', crop=0)


def build_tokens():
    seq = []
    extra = Counter(NUM_FIVE) - Counter(NUM_STD)
    for v in sorted(set(NUM_FIVE)):
        seq += [svg(S.number_token(v), *TOKEN)] * NUM_STD.count(v)
        seq += [svg(S.number_token(v, True), *TOKEN)] * extra[v]
        seq += [svg(S.number_token(v), *TOKEN)] * NUM_SPARE.count(v)
    seq += [svg(S.debris_token(), *TOKEN)] * DEBRIS + [svg(S.cartel_token(), *TOKEN)] * CARTEL + [svg(S.vp_token(), *TOKEN)] * VP_TOKENS
    uid = 0
    for v, c in COINS.items():
        for _ in range(c):
            uid += 1
            seq.append(svg(S.coin(v, uid), *TOKEN))
    assert len(seq) == 176, len(seq)
    return grid(seq, TOKEN, 'Pul sticker', crop=0)


# ---------------------------------------------------------------- lazer

LASER_SHEET = (600, 400)
HEX_FLAT, DISC = 80, 30
LASER_HEX, LASER_DISC = 48, 176


def laser_sheets():
    """60x40 cm MDF levhalara yerlesim. Altigenler peteklenir, kalan alana daireler girer."""
    W, H = LASER_SHEET
    m, gap = 6, 2.5
    r = HEX_FLAT / 1.7320508
    dx, dy = HEX_FLAT + gap, 1.5 * r + gap * .9
    hexes, discs = LASER_HEX, LASER_DISC
    sheets = []
    while hexes or discs:
        items, y, row = [], m + r, 0
        while hexes and y + r <= H - m:
            x = m + HEX_FLAT / 2 + (dx / 2 if row % 2 else 0)
            while hexes and x + HEX_FLAT / 2 <= W - m:
                items.append(f'<polygon points="{S.pts(hex_points(x, y, HEX_FLAT))}"/>')
                hexes -= 1
                x += dx
            y += dy
            row += 1
        top = (y - dy + r + gap) if row else m
        if hexes == 0:
            yy = top + DISC / 2
            while discs and yy + DISC / 2 <= H - m:
                xx = m + DISC / 2
                while discs and xx + DISC / 2 <= W - m:
                    items.append(f'<circle cx="{S.n(xx)}" cy="{S.n(yy)}" r="{DISC / 2}"/>')
                    discs -= 1
                    xx += DISC + gap
                yy += DISC + gap
        sheets.append(items)
    return sheets


def write_laser():
    LAZER.mkdir(parents=True, exist_ok=True)
    total = 0
    for i, items in enumerate(laser_sheets(), 1):
        total += len(items)
        (LAZER / f'lazer_levha_{i}.svg').write_text(
            f'<svg xmlns="http://www.w3.org/2000/svg" width="{LASER_SHEET[0]}mm" height="{LASER_SHEET[1]}mm" '
            f'viewBox="0 0 {LASER_SHEET[0]} {LASER_SHEET[1]}"><g fill="none" stroke="#ff0000" stroke-width="0.1">{"".join(items)}</g></svg>',
            encoding='utf-8')
    assert total == LASER_HEX + LASER_DISC
    return i


# ---------------------------------------------------------------- cikti

def to_pdf(html, name):
    src = TMP / (Path(name).stem + '.html')
    src.write_text(html, encoding='utf-8')
    subprocess.run([CHROME, '--headless=new', '--disable-gpu', '--no-pdf-header-footer', f'--user-data-dir={TMP / "prof"}',
                    f'--print-to-pdf={MATBAA / name}', src.as_uri()], check=True, capture_output=True, timeout=300)
    data = (MATBAA / name).read_bytes()
    print(f'{name}: {len(re.findall(rb"/Type\s*/Page[^s]", data))} sayfa, {len(data) // 1024} KB')


def to_png(html, name, w, h):
    src = TMP / (Path(name).stem + '.html')
    src.write_text(html, encoding='utf-8')
    subprocess.run([CHROME, '--headless=new', '--disable-gpu', '--hide-scrollbars', f'--user-data-dir={TMP / "prof"}',
                    f'--screenshot={ONIZLEME / name}', f'--window-size={w},{h}', '--force-device-scale-factor=2', src.as_uri()],
                   check=True, capture_output=True, timeout=120)


def hex_clip_tile(kind, seed, token=None, five=False):
    """Onizleme: sticker'i MDF uzerine yapismis gibi gosterir."""
    pts = S.pts(hex_points(42, 48, 78))
    uid = f'h{seed}'
    out = f'<clipPath id="{uid}"><polygon points="{pts}"/></clipPath><g clip-path="url(#{uid})">{S.tile(kind, seed, five)}</g>'
    if token is not None:
        out += f'<g transform="translate(25 31)"><clipPath id="{uid}t"><circle cx="17" cy="17" r="14"/></clipPath><g clip-path="url(#{uid}t)">{S.number_token(token)}</g></g>'
    return out


def preview_board():
    kinds = ['fields', 'forest', 'hills', 'pasture', 'mountains', 'fields', 'forest', 'pasture', 'hills', 'desert',
             'fields', 'hills', 'forest', 'mountains', 'pasture', 'fields', 'forest', 'hills', 'fields']
    nums = [5, 9, 6, 11, 3, 8, 10, 4, 12, None, 2, 5, 9, 6, 3, 11, 4, 8, 10]
    # Her hucre 80 mm MDF altigeni; sticker kenardan 1 mm iceride.
    r = 80 / 1.7320508
    rows = [(-2, 3), (-1, 4), (0, 5), (1, 4), (2, 3)]
    out, k = S.rect(-10, -10, 480, 420, '#2a2f38'), 0
    for ry, count in rows:
        for c in range(count):
            x = 210 + (c - (count - 1) / 2) * 80
            y = 190 + ry * 1.5 * r
            out += f'<polygon points="{S.pts(hex_points(x, y, 80))}" fill="#c8b48e" stroke="#7a6a4c" stroke-width=".3"/>'
            out += f'<g transform="translate({x - 42:.2f} {y - 48:.2f})">{hex_clip_tile(kinds[k], 500 + k, nums[k])}</g>'
            k += 1
    # ornek taslar: kose ve kenar olcekleri gercek
    colors = ['#c9352a', '#2b63c0', '#e8842a', '#f2f0ea']
    def road(p1, p2, col):
        mx, my = (p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2
        a = math.degrees(math.atan2(p2[1] - p1[1], p2[0] - p1[0]))
        return f'<g transform="translate({mx:.2f} {my:.2f}) rotate({a:.1f})">{S.rect(-17.5, -3, 35, 6, col, .8, "#111", .5)}</g>'
    pieces = ''
    h0 = hex_points(210, 190, 80)
    pieces += road(h0[0], h0[1], colors[0]) + road(h0[1], h0[2], colors[0])
    pieces += S.place(S.i_house(colors[0]), h0[2][0] - 8, h0[2][1] - 10, 16)
    pieces += S.place(S.i_city(colors[0]), h0[0][0] - 11, h0[0][1] - 13, 22)
    h1 = hex_points(130, 190, 80)
    pieces += road(h1[3], h1[4], colors[1]) + S.place(S.i_house(colors[1]), h1[4][0] - 8, h1[4][1] - 10, 16)
    h2 = hex_points(170, 190 - 1.5 * r, 80)
    pieces += road(h2[4], h2[5], colors[2]) + S.place(S.i_house(colors[2]), h2[5][0] - 8, h2[5][1] - 10, 16)
    out += pieces
    return (f'<!doctype html><meta charset="utf-8"><style>html,body{{margin:0;background:#2a2f38}}svg{{display:block}}</style>'
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-10 -10 440 400" width="1100" height="1000">{out}</svg>')


def preview_parts():
    """Her tasarimdan birer ornek: tek sayfada kontrol ve kullaniciya onizleme."""
    cards = [res_card(*r) for r in RES] + [dev_card(k) for k in DEV] + [ach_card(*a) for a in ACH]
    cards += [card_back(S.NAVY, '#d9b254', 'KAYNAK'), card_back(S.BURGUNDY, '#e4bf6a', 'GELİŞİM')]
    tokens = [svg(S.number_token(v), *TOKEN) for v in sorted(set(NUM_FIVE))]
    tokens += [svg(S.number_token(6, True), *TOKEN), svg(S.debris_token(), *TOKEN), svg(S.cartel_token(), *TOKEN), svg(S.vp_token(), *TOKEN)]
    tokens += [svg(S.coin(v, f'p{v}'), *TOKEN) for v in COINS]
    # kartlar kesilmis, pullar sticker konturunda gosterilir
    p = ''
    for i, c in enumerate(cards):
        p += cell(f'<div style="position:absolute;left:-3mm;top:-3mm;width:69mm;height:94mm">{c}</div>',
                  6 + (i % 6) * 66, 6 + (i // 6) * 91, 63, 88)
    y0 = 6 + 3 * 91
    for i, t in enumerate(tokens):
        p += (f'<div style="position:absolute;left:{6 + (i % 13) * 30.2}mm;top:{y0 + (i // 13) * 30.2}mm;width:28mm;height:28mm;'
              f'border-radius:50%;overflow:hidden"><div style="position:absolute;left:-3mm;top:-3mm;width:34mm;height:34mm">{t}</div></div>')
    return (f'<!doctype html><html lang="tr"><meta charset="utf-8"><style>html,body{{margin:0;background:#3a3f48}}'
            f'</style><body><div style="position:relative;width:405mm;height:345mm">{p}</div></body></html>')


def preview_aid():
    p = cell(belgeler.aid_front(svg), 4, 4, 111, 154) + cell(belgeler.aid_back(svg), 119, 4, 111, 154)
    return (f'<!doctype html><html lang="tr"><meta charset="utf-8"><style>html,body{{margin:0;background:#3a3f48}}</style><body>'
            f'<div style="position:relative;width:234mm;height:162mm">{p}</div></body></html>')


def main():
    self_check()
    for d in (MATBAA, ONIZLEME):
        d.mkdir(parents=True, exist_ok=True)
    only = set(sys.argv[1:])
    want = lambda k: not only or k in only
    if want('kart'):
        res, dev = build_cards()
        to_pdf(doc(res, *A3), 'kaynak_kartlari_A3_cift_yon.pdf')
        to_pdf(doc(dev, *A3), 'gelisim_kartlari_A3_cift_yon.pdf')
    if want('sticker'):
        hex_shape = f'<polygon points="{S.pts(hex_points(42, 48, 78))}" fill="none" stroke="#ff00ff" stroke-width=".2"/>'
        disc_shape = S.circle(17, 17, 14, 'none', '#ff00ff', .2)
        to_pdf(doc(build_tiles(), *A3), 'arazi_sticker_A3.pdf')
        to_pdf(doc(contour_pages(48, TILE, hex_shape, 'Arazi'), *A3), 'arazi_sticker_A3_KESIM.pdf')
        to_pdf(doc(build_tokens(), *A3), 'pul_sticker_A3.pdf')
        to_pdf(doc(contour_pages(176, TOKEN, disc_shape, 'Pul'), *A3), 'pul_sticker_A3_KESIM.pdf')
    if want('belge'):
        front, back = belgeler.aid_front(svg), belgeler.aid_back(svg)
        fp, bp = grid([front] * 8, AID, 'Oyuncu rehberi · ÖN'), grid([back] * 8, AID, 'Oyuncu rehberi · ARKA')
        to_pdf(doc([p for pair in zip(fp, bp) for p in pair], *A3), 'oyuncu_rehberi_A3_cift_yon.pdf')
        to_pdf(belgeler.rulebook(), 'kural_kitabi_A4_cift_yon.pdf')
        to_pdf(belgeler.box_label(), 'kutu_etiketi_A4_sticker.pdf')
    if want('lazer'):
        print('lazer levha:', write_laser())
    if want('model'):
        model3d.write_all(ROOT / '3_3d_baski')
    if want('onizleme'):
        to_png(preview_board(), 'tahta_ornek.png', 1100, 1000)
        to_png(preview_parts(), 'kart_ve_pullar.png', 1531, 1304)
        to_png(preview_aid(), 'oyuncu_rehberi.png', 885, 613)
        to_png(model3d.preview_html(), 'taslar.png', 1200, 346)
    print('tamam')


if __name__ == '__main__':
    main()
