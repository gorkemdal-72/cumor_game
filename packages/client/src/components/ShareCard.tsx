import { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import type { Player } from '@cumor/shared';
import { Modal } from './Modal';

interface Props {
  players: Player[];
  myId: string | null;
  winnerId: string;
  onClose: () => void;
}

const W = 1080, H = 1920; // Instagram/WhatsApp hikâyesi (9:16)
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

// "4 kişiyle oynadım, 10 puanla kazandım!" — izleyen biri değilse kendi sonucunu anlatır
export function shareHeadline(players: Player[], myId: string | null, winnerId: string) {
  const ranked = [...players].sort((a, b) => b.victoryPoints - a.victoryPoints);
  const me = ranked.find(p => p.id === myId);
  const winner = ranked.find(p => p.id === winnerId);
  if (!me) return `${players.length} kişilik maçı ${winner?.name ?? '?'} ${winner?.victoryPoints ?? 0} puanla kazandı!`;
  if (me.id === winnerId) return `${players.length} kişiyle oynadım, ${me.victoryPoints} puanla kazandım!`;
  // Kazanan turu bitiren olduğu için puan sırası ile kazanan farklı olabilir: kazananı başa al
  const order = [winner!, ...ranked.filter(p => p.id !== winnerId)];
  return `${players.length} kişiyle oynadım, ${me.victoryPoints} puanla ${order.indexOf(me) + 1}. oldum!`;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > maxWidth) { lines.push(line); line = word; } else line = next;
  }
  return [...lines, line];
}

function fit(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let s = text;
  while (s && ctx.measureText(s + '…').width > maxWidth) s = s.slice(0, -1);
  return s + '…';
}

function draw(players: Player[], myId: string | null, winnerId: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d')!;
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#422006'); bg.addColorStop(0.45, '#0f172a'); bg.addColorStop(1, '#020617');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';

  ctx.fillStyle = '#facc15'; ctx.font = `900 120px ${FONT}`;
  ctx.fillText('CUMOR', W / 2, 220);
  ctx.font = `200px ${FONT}`;
  ctx.fillText('🏆', W / 2, 470);

  ctx.fillStyle = '#ffffff'; ctx.font = `800 76px ${FONT}`;
  const lines = wrap(ctx, shareHeadline(players, myId, winnerId), W - 160);
  lines.forEach((l, i) => ctx.fillText(l, W / 2, 700 + i * 96));

  // Skor tablosu: kazanan en üstte
  const ranked = [...players].sort((a, b) => b.victoryPoints - a.victoryPoints);
  const order = [ranked.find(p => p.id === winnerId) ?? ranked[0], ...ranked.filter(p => p.id !== winnerId)];
  const top = 700 + lines.length * 96 + 80;
  order.forEach((p, i) => {
    const y = top + i * 150;
    const mine = p.id === myId;
    ctx.fillStyle = i === 0 ? 'rgba(234,179,8,0.22)' : mine ? 'rgba(148,163,184,0.22)' : 'rgba(51,65,85,0.45)';
    ctx.beginPath(); ctx.roundRect(100, y, W - 200, 124, 28); ctx.fill();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#cbd5e1'; ctx.font = `800 52px ${FONT}`;
    ctx.fillText(i === 0 ? '🥇' : `${i + 1}.`, 140, y + 64);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(270, y + 62, 30, 0, Math.PI * 2); ctx.fill();
    ctx.font = `800 52px ${FONT}`;
    const score = `${p.victoryPoints} puan`, scoreWidth = ctx.measureText(score).width;
    ctx.fillStyle = '#ffffff'; ctx.font = `${mine ? 800 : 600} 52px ${FONT}`;
    ctx.fillText(fit(ctx, p.name + (mine ? ' (ben)' : ''), W - 140 - scoreWidth - 40 - 330), 330, y + 64);
    ctx.textAlign = 'right'; ctx.fillStyle = '#facc15'; ctx.font = `800 52px ${FONT}`;
    ctx.fillText(score, W - 140, y + 64);
    ctx.textAlign = 'center';
  });

  ctx.fillStyle = '#facc15'; ctx.font = `800 64px ${FONT}`;
  ctx.fillText('Sen de gel, birlikte oynayalım!', W / 2, H - 260);
  ctx.fillStyle = '#94a3b8'; ctx.font = `600 52px ${FONT}`;
  ctx.fillText(window.location.host, W / 2, H - 170);
  return c;
}

// Maç sonu paylaşılabilir görsel: önizleme + telefonun paylaş menüsü (dosya destekliyse) + indir
export function ShareCard({ players, myId, winnerId, onClose }: Props) {
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let objectUrl: string | null = null;
    document.fonts.ready.then(() => draw(players, myId, winnerId).toBlob(blob => {
      if (!blob) return;
      objectUrl = URL.createObjectURL(blob);
      setFile(new File([blob], 'cumor-mac-sonucu.png', { type: 'image/png' }));
      setUrl(objectUrl);
    }, 'image/png'));
    return () => { if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [players, myId, winnerId]);

  const canShareFile = !!file && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
  const share = () => navigator.share({ files: [file!], text: `${shareHeadline(players, myId, winnerId)} ${window.location.origin}` })
    .catch(e => { if (e?.name !== 'AbortError') toast.error('Paylaşılamadı, görseli indirip paylaşabilirsin.'); });

  return (
    <Modal title="Sonucunu paylaş" onClose={onClose} maxWidth="max-w-sm"
      footer={
        <div className="flex gap-2">
          {canShareFile && <button onClick={share} className="btn btn-primary flex-1">Paylaş</button>}
          <a href={url ?? undefined} download="cumor-mac-sonucu.png" aria-disabled={!url}
            className={`btn ${canShareFile ? 'btn-secondary' : 'btn-primary'} flex-1 ${url ? '' : 'pointer-events-none opacity-50'}`}>İndir</a>
        </div>
      }>
      {url
        ? <img src={url} alt={shareHeadline(players, myId, winnerId)} className="w-full rounded-xl border border-slate-700" />
        : <div className="aspect-[9/16] w-full rounded-xl bg-slate-800 animate-pulse" aria-label="Görsel hazırlanıyor" />}
      <p className="text-xs text-slate-400 mt-3">Hikâye boyutunda (1080×1920). Instagram veya WhatsApp durumunda paylaşabilirsin.</p>
    </Modal>
  );
}
