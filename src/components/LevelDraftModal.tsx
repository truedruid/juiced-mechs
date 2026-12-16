import React from 'react';
import { LevelDraftDef } from '../game/data';

interface LevelDraftModalProps {
  level: number;
  choices: LevelDraftDef[];
  onPick: (choiceId: string) => void;
}

export const LevelDraftModal: React.FC<LevelDraftModalProps> = ({ level, choices, onPick }) => (
  <div className="fixed inset-0 z-30 bg-[#05080e]/75 flex items-center justify-center p-4 font-mono-num">
    <div className="w-full max-w-xl bg-[#0b0f17] border border-slate-700 p-4">
      <div className="text-xs font-bold text-amber-300 mb-2">LEVEL {level} DRAFT</div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
        {choices.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => onPick(c.id)}
            className="text-left p-2.5 border border-slate-700 hover:border-emerald-400 bg-[#0f1622] cursor-pointer flex flex-col justify-between gap-1.5"
          >
            <div>
              <div className="text-[10px] text-amber-400">{c.tag}</div>
              <div className="text-xs font-bold text-white">{c.title}</div>
              <div className="text-[11px] text-slate-400 mt-0.5">{c.desc}</div>
            </div>
          </button>
        ))}
      </div>
    </div>
  </div>
);
