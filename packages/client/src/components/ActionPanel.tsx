import { useState } from 'react';

interface ActionPanelProps {
  onBuildRoad: () => void;
  onBuildSettlement: () => void;
  onBuildCity: () => void; // EKLENDİ
  onEndTurn: () => void;
  isBuilding: 'road' | 'settlement' | 'city' | null; // GÜNCELLENDİ
  onCancelBuild: () => void;
  onBuyCard: () => void; // EKLENDİ
  devCardDeckCount?: number; // Destede kalan kart sayısı
}

export function ActionPanelContent({ onBuildRoad, onBuildSettlement, onBuildCity, onEndTurn, isBuilding, onCancelBuild, onBuyCard, devCardDeckCount }: ActionPanelProps) {
  return (
    <>
      {isBuilding ? (
        <button
          onClick={onCancelBuild}
          className="bg-red-500 hover:bg-red-600 text-white font-bold py-3 px-6 rounded-xl shadow-lg animate-pulse"
        >
          ❌ İPTAL ET
        </button>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 w-64">
            <button
              onClick={onBuildRoad}
              className="bg-slate-700 hover:bg-slate-600 text-white p-2 rounded-xl shadow-lg flex flex-col items-center gap-0.5 border border-slate-600 transition-all hover:scale-105"
              title="Yol İnşa Et: 1 Beton + 1 Kereste gerekir. Yollar köyleri birbirine bağlar."
            >
              <span className="text-2xl">🛣️</span>
              <span className="text-xs font-bold">YOL</span><span className="text-[10px] text-slate-300">1🧱 1🌲</span>
            </button>

            <button
              onClick={onBuildSettlement}
              className="bg-slate-700 hover:bg-slate-600 text-white p-2 rounded-xl shadow-lg flex flex-col items-center gap-0.5 border border-slate-600 transition-all hover:scale-105"
              title="Köy Kur: 1 Beton + 1 Kereste + 1 Tekstil + 1 Gıda. Her köy +1 VP ve kaynak üretir."
            >
              <span className="text-2xl">🏠</span>
              <span className="text-xs font-bold">KÖY</span><span className="text-[10px] text-slate-300">1🧱 1🌲 1🐑 1🌾</span>
            </button>

            {/* ŞEHİR BUTONU */}
            <button
              onClick={onBuildCity}
              className="bg-slate-700 hover:bg-slate-600 text-white p-2 rounded-xl shadow-lg flex flex-col items-center gap-0.5 border border-slate-600 transition-all hover:scale-105"
              title="Köyü Şehre Yükselt: 2 Gıda + 3 Elmas. Şehir +2 VP ve çift kaynak üretir."
            >
              <span className="text-2xl">🏰</span>
              <span className="text-xs font-bold">ŞEHİR</span><span className="text-[10px] text-slate-300">2🌾 3💎</span>
            </button>

            {/* KART ALMA BUTONU */}
            <button
              onClick={onBuyCard}
              className={`${devCardDeckCount === 0 ? 'bg-gray-600 opacity-50 cursor-not-allowed' : 'bg-purple-700 hover:bg-purple-600'} text-white p-2 rounded-xl shadow-lg flex flex-col items-center gap-0.5 border border-slate-600 transition-all hover:scale-105`}
              title={`Gelişim Kartı Satın Al: 1 Elmas + 1 Tekstil + 1 Gıda. Destede ${devCardDeckCount ?? '?'} kart kaldı.`}
              disabled={devCardDeckCount === 0}
            >
              <span className="text-2xl">🃏</span>
              <span className="text-xs font-bold">KART</span><span className="text-[10px] text-slate-300">1💎 1🐑 1🌾</span>
              {devCardDeckCount !== undefined && (
                <span className={`text-[9px] font-bold ${devCardDeckCount <= 5 ? 'text-red-300' : 'text-yellow-300'}`}>
                  Destede {devCardDeckCount} kart
                </span>
              )}
            </button>
          </div>

          <button
            onClick={onEndTurn}
            className="w-64 bg-blue-600 hover:bg-blue-500 text-white font-bold py-3 px-6 rounded-xl shadow-xl border-b-4 border-blue-800 active:border-b-0 active:translate-y-1 transition-all"
            title="Turunu bitir ve sırayı sonraki oyuncuya ver."
          >
            TURU BİTİR ⏭️
          </button>
        </>
      )}
    </>
  );
}

export function ActionPanel(props: ActionPanelProps) {
  return (
    <div className="hidden md:flex fixed right-1 bottom-40 xl:bottom-1 flex-col gap-2 z-50">
      <ActionPanelContent {...props} />
    </div>
  );
}

export function MobileActionPanel(props: ActionPanelProps) {
  return (
    <div className="md:hidden fixed bottom-44 left-0 w-full flex flex-col gap-3 z-50 items-center pointer-events-none">
      <div className="pointer-events-auto flex flex-col items-center gap-2">
        <ActionPanelContent {...props} />
      </div>
    </div>
  );
}