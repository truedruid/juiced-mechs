import React from 'react';
import { Volume2, VolumeX, BookOpen } from 'lucide-react';

interface TitleScreenProps {
  onStart: () => void;
  onOpenGuide: () => void;
  audioEnabled: boolean;
  onToggleAudio: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  onStart,
  onOpenGuide,
  audioEnabled,
  onToggleAudio,
}) => {
  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-8 md:p-14 pointer-events-none select-none">
      <div className="flex justify-end pointer-events-auto">
        <button
          type="button"
          onClick={onToggleAudio}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#111827] border border-slate-700/80 text-sm font-medium text-slate-200 hover:border-amber-400/60 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {audioEnabled ? <Volume2 className="w-4 h-4 text-emerald-400" /> : <VolumeX className="w-4 h-4 text-slate-400" />}
          <span>{audioEnabled ? 'Audio: ON' : 'Audio: OFF'}</span>
        </button>
      </div>

      <div className="max-w-xl my-auto pointer-events-auto">
        <div className="mb-5 flex items-center gap-4">
          <svg viewBox="0 0 64 64" className="w-16 h-16 shrink-0" aria-hidden="true">
            <circle cx="32" cy="32" r="29" fill="#0f172a" stroke="#f59e0b" strokeWidth="3" />
            <circle cx="32" cy="32" r="22" fill="none" stroke="#10b981" strokeWidth="1.5" strokeDasharray="4 4" />
            <path
              d="M32 16 C37 16 40 21 36 26 C42 23 47 26 47 32 C47 38 41 40 36 37 C39 42 36 48 32 48 C28 48 25 42 28 37 C23 40 17 38 17 32 C17 26 22 23 28 26 C24 21 27 16 32 16 Z"
              fill="#10b981"
              stroke="#fde047"
              strokeWidth="2"
            />
            <circle cx="32" cy="32" r="4.5" fill="#fde047" />
          </svg>
          <div>
            <h1 className="font-display text-4xl md:text-6xl font-extrabold tracking-tight text-white hud-stroke text-balance leading-[1.02]">
              juiced survivorslike
            </h1>
          </div>
        </div>

        <p className="text-base md:text-lg text-slate-300 max-w-md mb-8 leading-relaxed hud-stroke">
          Survivorslike elemental combat meets PoE Atlas endgame. Snare wild beasts into mutated eggs, breed apex pet squads, and corrupt high-tier maps &amp; loot.
        </p>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            data-start="true"
            onClick={onStart}
            className="px-7 py-3.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 active:scale-[0.98] text-slate-950 font-display font-bold text-base tracking-wide transition-all shadow-lg shadow-emerald-950/50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Start Run
          </button>

          <button
            type="button"
            onClick={onOpenGuide}
            className="inline-flex items-center gap-2 px-5 py-3.5 rounded-lg bg-[#131C2B] hover:bg-[#192438] border border-slate-700 text-slate-100 font-semibold text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <BookOpen className="w-4 h-4 text-amber-400" />
            <span>Endgame &amp; Breeding Guide</span>
          </button>
        </div>
      </div>

      <div className="text-xs md:text-sm text-slate-400 font-mono-num tracking-wide hud-stroke">
        WASD Move · LMB Attack (Hold Warp Spear) · C Swap Arm · RMB / Q Floor Cast · 1–4 Elements · Space Dash · E Snare · F Overdrive
      </div>
    </div>
  );
};
