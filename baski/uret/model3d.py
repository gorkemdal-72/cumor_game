# 3D baski modelleri (mm): sadece standart kutuphane. write_all() her modeli STL yazar ve su gecirmezligini kontrol eder.
import math
import struct
from collections import Counter

ROAD = [(0, 0), (6, 0), (6, 5), (5, 6), (1, 6), (0, 5)]
VILLAGE = [(0, 0), (14, 0), (14, 9), (11.6, 11.4), (11.6, 15), (9.6, 15), (9.6, 13.4), (7, 16), (0, 9)]
CITY = [(0, 0), (20, 0), (20, 22), (18, 22), (18, 20), (16.5, 20), (16.5, 22), (14.5, 22), (14.5, 20),
        (13, 20), (13, 22), (11, 22), (11, 11), (5.5, 16), (0, 11)]
OFFICER = [(0, 0), (9, 0), (9, 1.5), (7, 3), (5, 8), (5.5, 15), (4.2, 18.5), (3, 19.5), (4.2, 21), (4.8, 23), (4.4, 24.2),
           (7, 25.4), (7, 26.2), (3.8, 26.2), (3.8, 29.5), (3, 30.5), (0, 30.5)]


def _area(p):
    return sum(p[i][0] * p[(i + 1) % len(p)][1] - p[(i + 1) % len(p)][0] * p[i][1] for i in range(len(p))) / 2


def triangulate(poly):
    """Ear clipping; poly saat yonu tersine basit cokgen, indeks ucluleri doner."""
    assert _area(poly) > 0
    idx = list(range(len(poly)))
    out = []

    def inside(p, a, b, c):
        d = [(b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]),
             (c[0] - b[0]) * (p[1] - b[1]) - (c[1] - b[1]) * (p[0] - b[0]),
             (a[0] - c[0]) * (p[1] - c[1]) - (a[1] - c[1]) * (p[0] - c[0])]
        return all(v >= 0 for v in d)

    while len(idx) > 3:
        for i in range(len(idx)):
            ia, ib, ic = idx[i - 1], idx[i], idx[(i + 1) % len(idx)]
            a, b, c = poly[ia], poly[ib], poly[ic]
            if (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) <= 0:
                continue
            if any(inside(poly[j], a, b, c) for j in idx if j not in (ia, ib, ic)):
                continue
            out.append((ia, ib, ic))
            idx.pop(i)
            break
        else:
            raise ValueError('cokgen uclenemedi')
    out.append(tuple(idx))
    return out


def extrude(profile, depth):
    """Profil (x,z), y boyunca depth kadar uzar."""
    tris = []
    v0 = [(x, 0.0, z) for x, z in profile]
    v1 = [(x, float(depth), z) for x, z in profile]
    for a, b, c in triangulate(profile):
        tris.append((v0[a], v0[b], v0[c]))
        tris.append((v1[c], v1[b], v1[a]))
    for i in range(len(profile)):
        j = (i + 1) % len(profile)
        tris.append((v0[i], v1[i], v1[j]))
        tris.append((v0[i], v1[j], v0[j]))
    return tris


def lathe(profile, seg=64):
    """Profil (r,z), z ekseni etrafinda doner; ilk ve son nokta eksende (r=0)."""
    def ring(r, z):
        return [(r * math.cos(2 * math.pi * k / seg), r * math.sin(2 * math.pi * k / seg), float(z)) for k in range(seg)]
    tris = []
    for (r0, z0), (r1, z1) in zip(profile, profile[1:]):
        a, b = ring(r0, z0), ring(r1, z1)
        for k in range(seg):
            m = (k + 1) % seg
            if r0 == 0:
                tris.append(((0.0, 0.0, float(z0)), b[m], b[k]))
            elif r1 == 0:
                tris.append((a[k], a[m], (0.0, 0.0, float(z1))))
            else:
                tris.append((a[k], a[m], b[m]))
                tris.append((a[k], b[m], b[k]))
    return tris


def volume(tris):
    return sum((a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6
               for a, b, c in tris)


def check(tris, size):
    """Her kenar tam iki yuze, ters yonde ait olmali; hacim pozitif; olcu dogru."""
    edges = Counter()
    key = lambda p: tuple(round(c, 4) for c in p)
    for a, b, c in tris:
        for u, v in ((a, b), (b, c), (c, a)):
            edges[(key(u), key(v))] += 1
    assert all(c == 1 and edges[(v, u)] == 1 for (u, v), c in edges.items()), 'model su gecirmez degil'
    assert volume(tris) > 0, 'normal yonu ters'
    got = [max(p[i] for t in tris for p in t) - min(p[i] for t in tris for p in t) for i in range(3)]
    assert all(abs(g - s) < .01 for g, s in zip(got, size)), (got, size)


def write_stl(path, tris):
    with open(path, 'wb') as f:
        f.write(b'CUMOR'.ljust(80, b' ') + struct.pack('<I', len(tris)))
        for a, b, c in tris:
            u = [b[i] - a[i] for i in range(3)]
            v = [c[i] - a[i] for i in range(3)]
            nx, ny, nz = u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]
            ln = math.sqrt(nx * nx + ny * ny + nz * nz) or 1
            f.write(struct.pack('<12fH', nx / ln, ny / ln, nz / ln, *a, *b, *c, 0))


def models():
    # boyu x ekseninde olsun diye x ve y yer degistirir; bu yuzleri ters cevirir, ucgen sirasi da degisir
    road = [tuple((p[1], p[0], p[2]) for p in (t[0], t[2], t[1])) for t in extrude(ROAD, 35)]
    return {
        'yol': (road, (35, 6, 6)),
        'koy': (extrude(VILLAGE, 11), (14, 11, 16)),
        'sehir': (extrude(CITY, 12), (20, 12, 22)),
        'vergi_memuru': (lathe(OFFICER), (18, 18, 30.5)),
    }


def write_all(folder):
    folder.mkdir(parents=True, exist_ok=True)
    for name, (tris, size) in models().items():
        check(tris, size)
        write_stl(folder / f'{name}.stl', tris)
        print(f'{name}.stl: {len(tris)} ucgen, {volume(tris) / 1000:.2f} cm3')


def preview_html():
    """Izometrik golgeli onizleme; ressam algoritmasi."""
    def unit(a):
        ln = math.sqrt(sum(c * c for c in a)) or 1
        return [c / ln for c in a]

    def dot(a, b):
        return sum(x * y for x, y in zip(a, b))

    def cross(a, b):
        return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])

    cam = unit((.55, -.7, .55))  # kameraya dogru yon
    right = unit(cross((-cam[0], -cam[1], -cam[2]), (0, 0, 1)))
    up = cross(right, (-cam[0], -cam[1], -cam[2]))
    light = unit((-.3, -.75, .6))
    colors = {'yol': '#2b63c0', 'koy': '#c9352a', 'sehir': '#e8842a', 'vergi_memuru': '#23272f'}
    parts, x = '', 8
    for name, (tris, size) in models().items():
        cx, cy = size[0] / 2, size[1] / 2
        faces = []
        for t in tris:
            nrm = unit(cross([t[1][i] - t[0][i] for i in range(3)], [t[2][i] - t[0][i] for i in range(3)]))
            if dot(nrm, cam) <= 0:
                continue
            q = [(p[0] - cx, p[1] - cy, p[2]) for p in t]
            faces.append((sum(dot(p, cam) for p in q), [(dot(p, right), dot(p, up)) for p in q], dot(nrm, light)))
        faces.sort(key=lambda f: f[0])
        hue = colors[name]
        r, g, b = int(hue[1:3], 16), int(hue[3:5], 16), int(hue[5:7], 16)
        body = ''
        for _, pr, s in faces:
            s = .62 + max(0, s) * .6
            if name == 'vergi_memuru':
                s += .45
            col = f'rgb({min(255, int(r * s))},{min(255, int(g * s))},{min(255, int(b * s))})'
            body += f'<polygon points="{" ".join(f"{a:.2f},{-c:.2f}" for a, c in pr)}" fill="{col}" stroke="{col}" stroke-width=".06"/>'
        parts += f'<g transform="translate({x + 22} 46)">{body}<text y="10" text-anchor="middle" font-family="Segoe UI" font-size="3.2" fill="#333">{name} · {size[0]}×{size[1]}×{size[2]} mm</text></g>'
        x += 50
    return (f'<!doctype html><meta charset="utf-8"><style>html,body{{margin:0;background:#f4ecdc}}svg{{display:block}}</style>'
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 215 62" width="1200" height="346">{parts}</svg>')
