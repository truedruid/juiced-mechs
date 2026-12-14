import React from 'react';
import { LevelDraftDef } from '../game/data';

interface LevelDraftModalProps {
  level: number;
  choices: LevelDraftDef[];
  onPick: (choiceId: string) => void;
}

export const LevelDraftModal: React.FC<LevelDraftModalProps> = ({ level, choices, onPick }) => (
  <div className="fixed inset-0 z-30 bg-[#05080e]/80 flex items-center justify-center p-4">
    <div className="w-full max-w-2xl bg-[#111827] border border-amber-500/50 rounded-xl p-6 shadow-2xl">
      <div className="mb-4">
        <h2 className="font-display text-2xl font-bold text-amber-300">
          Level {level} Field Draft
        </h2>
        <p className="text-sm text-slate-400">
          Choose 1 combat surge to carry through the rest of this map.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {choices.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => onPick(c.id)}
            className="text-left p-4 rounded-lg bg-[#0b111b] border border-slate-700 hover:border-emerald-400 transition-colors flex flex-col justify-between gap-2 cursor-pointer"
          >
            <div>
              <div className="text-[11px] font-mono-num font-bold text-amber-400 mb-1">{c.tag}</div>
              <div className="font-display text-base font-bold text-white mb-1">{c.title}</div>
              <p className="text-xs text-slate-300 leading-relaxed">{c.desc}</p>
            </div>
            <div className="text-xs font-bold text-emerald-400 pt-2">Select Upgrade</div>
          </button>
        ))}
      </div>
    </div>
  </div>
);
