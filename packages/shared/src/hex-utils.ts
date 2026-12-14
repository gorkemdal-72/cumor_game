// packages/shared/src/hex-utils.ts
import { type Building, BuildingType } from './types.js';

export function hexToPixel(q: number, r: number, size: number) {
  // Pointy-topped (Sivri uç yukarı) standart Catan matematiği
  const x = size * (Math.sqrt(3) * q + (Math.sqrt(3) / 2) * r);
  const y = size * (3 / 2) * r;
  return { x, y };
}

export function getHexCorners(x: number, y: number, size: number) {
  const corners = [];
  for (let i = 0; i < 6; i++) {
    const angle_deg = 60 * i - 30; // 30 derece ofset sivri ucun yukarıda olmasını sağlar
    const angle_rad = (Math.PI / 180) * angle_deg;
    corners.push({
      x: x + size * Math.cos(angle_rad),
      y: y + size * Math.sin(angle_rad)
    });
  }
  return corners;
}

const vertexPos = (q: number, r: number, i: number, size: number) => {
  const { x, y } = hexToPixel(q, r, size);
  return getHexCorners(x, y, size)[i];
};

// KÖY KURALI (sunucu doğrular, istemci uygun köşeleri gösterir): kurulamıyorsa nedenini, kurulabiliyorsa null döner
export function settlementBlocker(buildings: Building[], coord: { q: number; r: number; vertexIndex: number }, playerId: string, needRoad: boolean, size = 50): string | null {
  const target = vertexPos(coord.q, coord.r, coord.vertexIndex, size);
  const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
  const townDistances = buildings
    .filter(b => (b.type === BuildingType.SETTLEMENT || b.type === BuildingType.CITY) && b.coord.vertexIndex !== undefined)
    .map(b => dist(target, vertexPos(b.coord.q, b.coord.r, b.coord.vertexIndex!, size)));
  if (townDistances.some(d => d < 5)) return "Bu köşe dolu!";
  // MESAFE KURALI: 2 yol mesafesi (yaklaşık 1 altıgen kenarı)
  if (townDistances.some(d => d < size + 5)) return "Çok yakın! Yapılar arası en az 2 yol mesafesi olmalı.";
  if (needRoad && !buildings.some(b => b.ownerId === playerId && b.type === BuildingType.ROAD && b.coord.edgeIndex !== undefined &&
      [b.coord.edgeIndex, (b.coord.edgeIndex + 1) % 6].some(i => dist(target, vertexPos(b.coord.q, b.coord.r, i, size)) < 5))) {
    return "Kendi yolunla bağlantı yok!";
  }
  return null;
}
