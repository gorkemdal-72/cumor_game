// OYUNCU RENKLERİ: hazır palet + serbest renk. Kural sunucuda uygulanır, istemci aynı fonksiyonla yakın renkleri soluk gösterir.

// Hazır palet: renkler birbirinden en az MIN_COLOR_DISTANCE uzak (selfcheck doğrular)
export const PLAYER_PALETTE: { color: string; name: string }[] = [
  { color: '#ff0000', name: 'Kırmızı' },
  { color: '#1e88e5', name: 'Mavi' },
  { color: '#fb8c00', name: 'Turuncu' },
  { color: '#ffffff', name: 'Beyaz' },
  { color: '#2ecc71', name: 'Yeşil' },
  { color: '#9b59b6', name: 'Mor' },
  { color: '#e91e63', name: 'Pembe' },
  { color: '#00bcd4', name: 'Turkuaz' },
  { color: '#fdd835', name: 'Sarı' },
  { color: '#283593', name: 'Lacivert' },
  { color: '#2e7d32', name: 'Koyu yeşil' },
  { color: '#795548', name: 'Kahverengi' },
  { color: '#880e4f', name: 'Bordo' },
  { color: '#9e9e9e', name: 'Gri' },
  { color: '#212121', name: 'Siyah' },
  { color: '#f8bbd0', name: 'Açık pembe' },
];

// ΔE2000 bu değerin altındaysa iki renk tahtada karışır (eski 8 rengin en yakın çifti kırmızı-pembe ≈ 21)
export const MIN_COLOR_DISTANCE = 20;

export const isHexColor = (c: unknown): c is string => typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c);

function toLab(hex: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map(i => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const f = (t: number) => t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116;
  const x = f((r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047);
  const y = f(r * 0.2126 + g * 0.7152 + b * 0.0722);
  const z = f((r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

// CIEDE2000: insan gözünün iki rengi ne kadar farklı gördüğü (RGB farkı bunu iyi ölçmez)
export function colorDistance(hex1: string, hex2: string): number {
  const [L1, a1, b1] = toLab(hex1), [L2, a2, b2] = toLab(hex2);
  const rad = Math.PI / 180, p7 = (v: number) => v ** 7;
  const Cbar = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2;
  const G = 0.5 * (1 - Math.sqrt(p7(Cbar) / (p7(Cbar) + p7(25))));
  const ap1 = a1 * (1 + G), ap2 = a2 * (1 + G);
  const C1 = Math.hypot(ap1, b1), C2 = Math.hypot(ap2, b2);
  const hue = (a: number, b: number) => { const h = Math.atan2(b, a) / rad; return h < 0 ? h + 360 : h; };
  const h1 = hue(ap1, b1), h2 = hue(ap2, b2);
  let dh = h2 - h1;
  if (C1 * C2 === 0) dh = 0; else if (dh > 180) dh -= 360; else if (dh < -180) dh += 360;
  const dL = L2 - L1, dC = C2 - C1, dH = 2 * Math.sqrt(C1 * C2) * Math.sin(dh / 2 * rad);
  const Lbar = (L1 + L2) / 2, Cpbar = (C1 + C2) / 2;
  let hbar = h1 + h2;
  if (C1 * C2 !== 0) hbar = Math.abs(h1 - h2) > 180 ? (h1 + h2 + 360) / 2 : (h1 + h2) / 2;
  if (hbar >= 360) hbar -= 360;
  const T = 1 - 0.17 * Math.cos((hbar - 30) * rad) + 0.24 * Math.cos(2 * hbar * rad) + 0.32 * Math.cos((3 * hbar + 6) * rad) - 0.2 * Math.cos((4 * hbar - 63) * rad);
  const SL = 1 + 0.015 * (Lbar - 50) ** 2 / Math.sqrt(20 + (Lbar - 50) ** 2);
  const SC = 1 + 0.045 * Cpbar, SH = 1 + 0.015 * Cpbar * T;
  const RT = -2 * Math.sqrt(p7(Cpbar) / (p7(Cpbar) + p7(25))) * Math.sin(60 * Math.exp(-(((hbar - 275) / 25) ** 2)) * rad);
  return Math.sqrt((dL / SL) ** 2 + (dC / SC) ** 2 + (dH / SH) ** 2 + RT * (dC / SC) * (dH / SH));
}

// Renk başka bir oyuncununkine çok yakınsa o oyuncuyu döner (eski kayıtlardaki 'red' gibi adlar karşılaştırılmaz)
export function colorClashWith<T extends { color: string }>(color: string, others: T[]): T | undefined {
  return others.find(o => isHexColor(o.color) && colorDistance(color, o.color) < MIN_COLOR_DISTANCE);
}

export const firstFreeColor = (others: { color: string }[]) =>
  PLAYER_PALETTE.find(p => !colorClashWith(p.color, others))?.color;
