import React from 'react';
import { X } from 'lucide-react';
import { STUDIO_INSPIRATIONS } from '../game/data';

export interface RunSummarySnapshot {
  victory: boolean;
  wave: number;
  kills: number;
  eggsCaptured: number;
  totalGoldEarned: number;
  mergesCount: number;
  damageTaken: number;
}

interface PauseModalProps {
  onResume: () => void;
  onRestart: () => void;
  onTitle: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({ onResume, onRestart, onTitle }) => (
  <div className="fixed inset-0 z-30 bg-[#05080e]/80 flex items-center justify-center p-6">
    <div className="w-full max-w-sm bg-[#111827] border border-slate-700 rounded-xl p-6 shadow-2xl">
      <h2 className="font-display text-2xl font-bold text-white mb-1">Run Paused</h2>
      <p className="text-sm text-slate-400 mb-6">Simulation frozen. Ready when you are.</p>
      <div className="flex flex-col gap-2.5">
        <button
          type="button"
          onClick={onResume}
          className="w-full py-2.5 px-4 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm cursor-pointer"
        >
          Resume
        </button>
        <button
          type="button"
          onClick={onRestart}
          className="w-full py-2.5 px-4 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold text-sm cursor-pointer"
        >
          Restart Run
        </button>
        <button
          type="button"
          onClick={onTitle}
          className="w-full py-2.5 px-4 rounded-lg bg-transparent border border-slate-700 hover:border-slate-500 text-slate-300 font-semibold text-sm cursor-pointer"
        >
          Return to Title
        </button>
      </div>
    </div>
  </div>
);

interface GameOverModalProps {
  summary: RunSummarySnapshot;
  onPlayAgain: () => void;
  onTitle: () => void;
}

export const GameOverModal: React.FC<GameOverModalProps> = ({ summary, onPlayAgain, onTitle }) => (
  <div className="fixed inset-0 z-30 bg-[#05080e]/85 flex items-center justify-center p-6">
    <div className="w-full max-w-md bg-[#111827] border border-slate-700 rounded-xl p-6 shadow-2xl">
      <div className="mb-4">
        <h2 className={`font-display text-3xl font-extrabold ${summary.victory ? 'text-amber-400' : 'text-red-400'}`}>
          {summary.victory ? 'Atlas Conquered!' : 'Busted in the Map'}
        </h2>
        <p className="text-sm text-slate-300 mt-1">
          {summary.victory
            ? 'Your mutated pet squad broke the Atlas Vault.'
            : `Eliminated on Atlas Tier ${summary.wave}. Your Kennel Pets & Eggs stay saved for the next run!`}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 mb-6">
        <div className="rounded-lg bg-[#0b111b] border border-slate-800 p-3">
          <div className="text-xs text-slate-400">Atlas Tier Reached</div>
          <div className="font-mono-num text-xl font-bold text-white">Tier {summary.wave}</div>
        </div>
        <div className="rounded-lg bg-[#0b111b] border border-slate-800 p-3">
          <div className="text-xs text-slate-400">Kills · Eggs Snared</div>
          <div className="font-mono-num text-xl font-bold text-emerald-400">
            {summary.kills} · {summary.eggsCaptured}
          </div>
        </div>
        <div className="rounded-lg bg-[#0b111b] border border-slate-800 p-3">
          <div className="text-xs text-slate-400">Total Gold</div>
          <div className="font-mono-num text-xl font-bold text-amber-400">{summary.totalGoldEarned}</div>
        </div>
        <div className="rounded-lg bg-[#0b111b] border border-slate-800 p-3">
          <div className="text-xs text-slate-400">Merges · Dmg Taken</div>
          <div className="font-mono-num text-xl font-bold text-slate-100">
            {summary.mergesCount} · {summary.damageTaken}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <button
          type="button"
          data-start="true"
          onClick={onPlayAgain}
          className="flex-1 py-3 px-4 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display font-bold text-sm cursor-pointer"
        >
          Play Again
        </button>
        <button
          type="button"
          onClick={onTitle}
          className="py-3 px-4 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-sm cursor-pointer"
        >
          Title
        </button>
      </div>
    </div>
  </div>
);

interface StudioGuideModalProps {
  onClose: () => void;
}

export const StudioGuideModal: React.FC<StudioGuideModalProps> = ({ onClose }) => (
  <div className="fixed inset-0 z-40 bg-[#05080e]/85 flex items-center justify-center p-4 md:p-6">
    <div className="w-full max-w-3xl max-h-[88vh] overflow-y-auto bg-[#111827] border border-slate-700 rounded-xl p-6 shadow-2xl">
      <div className="flex items-center justify-between gap-4 mb-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-white">Endgame Loop &amp; Pet Breeding Guide</h2>
          <p className="text-sm text-slate-400">
            Why the endgame stays deep: Atlas map crafting, genetic pet breeding, and Vaal mutations
          </p>
        </div>
        <button
          type="button"
          aria-label="Close guide"
          onClick={onClose}
          className="w-9 h-9 rounded-lg bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-slate-200 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-5">
        <div className="rounded-lg bg-[#0b111b] border border-sky-500/40 p-3.5">
          <div className="font-semibold text-sm text-sky-300 mb-1">1. Snare &amp; Hatch Wild Strays</div>
          <p className="text-xs text-slate-300 leading-relaxed">
            Cyan Wild Beasts roam every map. Damage one below 65% HP and press [E] Snare to capture it into a Mutant Egg, saved permanently in your Kennel.
          </p>
        </div>
        <div className="rounded-lg bg-[#0b111b] border border-fuchsia-500/40 p-3.5">
          <div className="font-semibold text-sm text-fuchsia-300 mb-1">2. Breed &amp; Vaal-Mutate Pets</div>
          <p className="text-xs text-slate-300 leading-relaxed">
            Splice two pets in the Hideout Breeder to inherit combined traits, climb Generations (+3 ATK/Gen), and roll Poly-Tail or Prismatic Helix mutations.
          </p>
        </div>
        <div className="rounded-lg bg-[#0b111b] border border-amber-500/40 p-3.5">
          <div className="font-semibold text-sm text-amber-300 mb-1">3. Craft &amp; Corrupt Atlas Maps</div>
          <p className="text-xs text-slate-300 leading-relaxed">
            Use Shards &amp; Vaal Orbs on the Atlas Map Device to roll higher Pack Size, Twin Overlords, and T4–T7 Loot Beams across Tiers 1–10.
          </p>
        </div>
        <div className="rounded-lg bg-[#0b111b] border border-emerald-500/40 p-3.5">
          <div className="font-semibold text-sm text-emerald-300 mb-1">4. Portal Extract or Push Endless</div>
          <p className="text-xs text-slate-300 leading-relaxed">
            Slaying the Overlord opens an Extraction Portal. Step in to bank loot in the Hideout, or stay to fight Endless Abyssal Overlords every 24s!
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-4">
        {STUDIO_INSPIRATIONS.map((item) => (
          <div key={item.title} className="rounded-lg bg-[#0b111b] border border-slate-800 p-3">
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="font-semibold text-xs text-white">{item.title}</span>
              <span className="text-[11px] text-amber-400 font-medium">{item.category}</span>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">{item.mechanicInGame}</p>
          </div>
        ))}
      </div>
    </div>
  </div>
);
