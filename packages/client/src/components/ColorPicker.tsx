import { useEffect, useId, useState } from 'react';
import { PLAYER_PALETTE, colorClashWith } from '@cumor/shared';

interface Props {
  value: string;
  onChange: (color: string) => void;
  others?: { name: string; color: string }[]; // Odadaki diğer oyuncular: renklerine çok yakın seçenekler kapanır
  size?: 'sm' | 'md';
  label: string;
}

export const colorName = (color: string) => PLAYER_PALETTE.find(p => p.color === color.toLowerCase())?.name ?? `Özel renk (${color})`;

// Hazır palet + tarayıcının renk seçicisiyle özel renk. Kesin kontrol sunucuda; burada sadece yol gösterilir.
export function ColorPicker({ value, onChange, others = [], size = 'md', label }: Props) {
  const labelId = useId();
  const [custom, setCustom] = useState(value);
  useEffect(() => setCustom(value), [value]);
  const customClash = colorClashWith(custom, others);
  const isCustom = !PLAYER_PALETTE.some(p => p.color === value.toLowerCase());
  const showCustom = isCustom || custom.toLowerCase() !== value.toLowerCase();
  const dim = size === 'sm' ? 'w-8 h-8' : 'w-9 h-9';
  const ring = 'border-2 transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400';

  return (
    <div>
      <span className="label" id={labelId}>{label}: {colorName(value)}</span>
      <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-labelledby={labelId}>
        {PLAYER_PALETTE.map(({ color, name }) => {
          const clash = colorClashWith(color, others);
          const selected = value.toLowerCase() === color;
          return (
            <button key={color} type="button" role="radio" aria-checked={selected} disabled={!!clash}
              aria-label={clash ? `${name} (${clash.name} oyuncusunun rengine çok yakın)` : name}
              title={clash ? `${clash.name} oyuncusunun rengine çok yakın` : name}
              onClick={() => onChange(color)}
              className={`${dim} rounded-full ${ring} ${selected ? 'border-amber-400 scale-110 shadow-[0_0_0_3px_rgba(251,191,36,0.25)]' : 'border-slate-600 hover:scale-105'} disabled:opacity-20 disabled:cursor-not-allowed disabled:hover:scale-100`}
              style={{ backgroundColor: color }} />
          );
        })}
        {/* Özel renk: sürüklerken her adımda göndermemek için "Seç" ile uygulanır */}
        <span className="flex items-center gap-1.5 pl-2 border-l border-slate-700">
          {/* Gökkuşağı çarkı: ortası seçilen özel renk; tarayıcının kare renk kutusu görünmez ama tıklanır */}
          <label title="Özel renk"
            className={`relative ${dim} shrink-0 rounded-full cursor-pointer transition-transform focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-amber-400 ${isCustom ? 'scale-110 shadow-[0_0_0_3px_rgba(251,191,36,0.6)]' : 'hover:scale-105'}`}
            style={{ background: 'conic-gradient(#ff0000, #ffff00, #00ff00, #00ffff, #0000ff, #ff00ff, #ff0000)' }}>
            {/* Artı SVG: yazı karakteri "+" font ölçüleri yüzünden tam ortaya oturmuyordu */}
            <span aria-hidden className="absolute inset-[5px] rounded-full border-2 border-slate-900 flex items-center justify-center text-slate-200"
              style={{ backgroundColor: showCustom ? custom : '#0f172a' }}>
              {!showCustom && <svg viewBox="0 0 10 10" className="w-2.5 h-2.5"><path d="M5 1v8M1 5h8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>}
            </span>
            <input type="color" value={custom} onChange={e => setCustom(e.target.value)} aria-label="Özel renk seç"
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" />
          </label>
          {custom.toLowerCase() !== value.toLowerCase() && (
            <button type="button" onClick={() => onChange(custom)} disabled={!!customClash}
              className="btn btn-ghost !px-2 !py-1 text-xs disabled:opacity-50 disabled:cursor-not-allowed"
              title={customClash ? `${customClash.name} oyuncusunun rengine çok yakın` : 'Bu rengi kullan'}>
              {customClash ? `${customClash.name} rengine çok yakın` : 'Seç'}
            </button>
          )}
        </span>
      </div>
    </div>
  );
}
