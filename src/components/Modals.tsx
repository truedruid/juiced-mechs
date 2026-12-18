import React from 'react';
import {
  MetaUpgrades,
  getDashChargeUpgradeCost,
  getHasteUpgradeCost,
  getStartTierUpgradeCost,
} from '../game/meta';

export type GameModeId = 'training_range' | 'standard' | 'boss_rush' | 'elemental_chaos' | 'pet_swarm' | 'new_game' | 'heist_racer';

export interface RunSummarySnapshot {
  victory: boolean;
  wave: number;
  kills: number;
  eggsCaptured: number;
  totalGoldEarned: number;
  mergesCount: number;
  damageTaken: number;
}

interface MenuModalProps {
  currentMode: GameModeId;
  highestTier: number;
  savedPetsCount: number;
  savedEggsCount: number;
  audioEnabled: boolean;
  labOpen: boolean;
  neonVfx: boolean;
  showDamageText: boolean;
  combatLog: Array<{ id: number; t: number; text: string; color: string }>;
  rollingDps: number;
  peakHit: number;
  reactionsTotal: number;
  reactionBreakdown: {
    steam: number;
    transmute_oil: number;
    ignite_pool: number;
    shock_pool: number;
    overload: number;
  };
  metaUpgrades: MetaUpgrades;
  bankedShards: number;
  onUpgradeDash: () => void;
  onUpgradeStartTier: () => void;
  onUpgradeHaste: () => void;
  onResume: () => void;
  onOpenLauncher: () => void;
  onSelectMode: (mode: GameModeId) => void;
  onOpenHideout: () => void;
  onUnlockAllTiers: () => void;
  onResetMeta: () => void;
  onToggleLab: () => void;
  onToggleAudio: () => void;
  onToggleNeonVfx: () => void;
  onToggleDamageText: () => void;
  onResetMetrics: () => void;
  onClearCombatLog: () => void;
  onRestart: () => void;
}

const MODES: Array<{ id: GameModeId; label: string; desc: string }> = [
  { id: 'training_range', label: 'Training Range', desc: 'Empty stage + static & moving dummies' },
  { id: 'standard', label: 'Standard Arena', desc: 'Normal Atlas wave progression' },
  { id: 'boss_rush', label: 'Boss Rush', desc: 'Immediate Overlord + 30g + 2 weapons' },
  { id: 'elemental_chaos', label: 'Elemental Chaos', desc: 'Pre-painted puddles + 25g + free rolls' },
  { id: 'pet_swarm', label: 'Pet Swarm', desc: '+3 Wild Eggs + 3 Vaal Orbs + 20g' },
  { id: 'new_game', label: 'New Game', desc: 'mech x mech' },
  { id: 'heist_racer', label: 'Apex Zoid: Heist-Racer', desc: 'Zoids × AcceleRacers × PoE Heist-Racer' },
];

export const MenuModal: React.FC<MenuModalProps> = ({
  currentMode,
  highestTier,
  savedPetsCount,
  savedEggsCount,
  audioEnabled,
  labOpen,
  neonVfx,
  showDamageText,
  combatLog,
  rollingDps,
  peakHit,
  reactionsTotal,
  reactionBreakdown,
  metaUpgrades,
  bankedShards,
  onUpgradeDash,
  onUpgradeStartTier,
  onUpgradeHaste,
  onResume,
  onOpenLauncher,
  onSelectMode,
  onOpenHideout,
  onUnlockAllTiers,
  onResetMeta,
  onToggleLab,
  onToggleAudio,
  onToggleNeonVfx,
  onToggleDamageText,
  onResetMetrics,
  onClearCombatLog,
  onRestart,
}) => {
  const rowBtn =
    'w-full px-2.5 py-1.5 border border-slate-800 bg-slate-900/80 hover:border-slate-500 text-slate-200 text-xs cursor-pointer text-left';
  const dashCost = getDashChargeUpgradeCost(metaUpgrades.extraDashCharges);
  const tierCost = getStartTierUpgradeCost(metaUpgrades.startingWeaponTier);
  const hasteCost = getHasteUpgradeCost(metaUpgrades.cooldownHasteRank);

  return (
    <div
      className="fixed inset-0 z-30 bg-black/45 font-mono-num"
      onClick={onResume}
    >
      <aside
        onClick={(e) => e.stopPropagation()}
        className="fixed inset-y-0 left-0 w-72 max-w-[85vw] bg-[#0b0f17] border-r border-slate-700 p-3 flex flex-col gap-3 overflow-y-auto text-xs"
      >
        <div className="flex items-center justify-between border-b border-slate-800 pb-2">
          <span className="font-bold text-white">MENU</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onOpenLauncher}
              className="px-2 py-0.5 border border-amber-500/70 bg-amber-950/30 text-amber-200 cursor-pointer"
            >
              Launcher
            </button>
            <button
              type="button"
              onClick={onResume}
              className="px-2 py-0.5 border border-emerald-500 bg-emerald-950/60 text-emerald-300 cursor-pointer"
            >
              Close [Esc]
            </button>
          </div>
        </div>

        {/* Modes / More Games List */}
        <div className="flex flex-col gap-1">
          <div className="text-[10px] text-slate-400">MODES / STAGES</div>
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onSelectMode(m.id)}
              className={`w-full px-2.5 py-2 border text-left cursor-pointer ${
                currentMode === m.id
                  ? 'border-amber-400 bg-amber-950/30 text-amber-200'
                  : 'border-slate-800 bg-slate-900/70 hover:border-slate-500 text-slate-200'
              }`}
            >
              <div className="font-bold">{m.label}</div>
              <div className="text-[10px] text-slate-400">{m.desc}</div>
            </button>
          ))}
        </div>

        {/* Meta Upgrade Tree */}
        <div className="flex flex-col gap-1 border-t border-slate-800 pt-2">
          <div className="flex items-center justify-between text-[10px] text-slate-400">
            <span>META UPGRADE TREE</span>
            <span className="text-sky-300">Shards: {Math.round(bankedShards)}</span>
          </div>
          <button
            type="button"
            disabled={dashCost === 0 || bankedShards < dashCost}
            onClick={onUpgradeDash}
            className={`${rowBtn} flex items-center justify-between disabled:opacity-50 disabled:cursor-not-allowed`}
          >
            <span>Extra Dash ({metaUpgrades.extraDashCharges}/2)</span>
            <span className={dashCost === 0 ? 'text-emerald-400' : 'text-sky-300'}>
              {dashCost === 0 ? 'MAX' : `${dashCost}S`}
            </span>
          </button>
          <button
            type="button"
            disabled={tierCost === 0 || bankedShards < tierCost}
            onClick={onUpgradeStartTier}
            className={`${rowBtn} flex items-center justify-between disabled:opacity-50 disabled:cursor-not-allowed`}
          >
            <span>Start Weapon T{metaUpgrades.startingWeaponTier}/3</span>
            <span className={tierCost === 0 ? 'text-emerald-400' : 'text-sky-300'}>
              {tierCost === 0 ? 'MAX' : `${tierCost}S`}
            </span>
          </button>
          <button
            type="button"
            disabled={hasteCost === 0 || bankedShards < hasteCost}
            onClick={onUpgradeHaste}
            className={`${rowBtn} flex items-center justify-between disabled:opacity-50 disabled:cursor-not-allowed`}
          >
            <span>CD Haste -{metaUpgrades.cooldownHasteRank * 12}% ({metaUpgrades.cooldownHasteRank}/3)</span>
            <span className={hasteCost === 0 ? 'text-emerald-400' : 'text-sky-300'}>
              {hasteCost === 0 ? 'MAX' : `${hasteCost}S`}
            </span>
          </button>
        </div>

        {/* Meta Features List */}
        <div className="flex flex-col gap-1 border-t border-slate-800 pt-2">
          <div className="flex items-center justify-between text-[10px] text-slate-400">
            <span>META FEATURES</span>
            <span>T{highestTier}/10 · P:{savedPetsCount} · E:{savedEggsCount}</span>
          </div>
          <button type="button" onClick={onOpenHideout} className={rowBtn}>
            Hideout (Shop / Pets / Atlas / Forge)
          </button>
          <button type="button" onClick={onUnlockAllTiers} className={rowBtn}>
            Unlock Atlas T1–T10
          </button>
          <button
            type="button"
            onClick={onResetMeta}
            className="w-full px-2.5 py-1.5 border border-red-900/70 bg-red-950/25 hover:border-red-500 text-red-300 text-xs cursor-pointer text-left"
          >
            Reset Meta Save
          </button>
        </div>

        {/* Display & VFX Toggles */}
        <div className="flex flex-col gap-1 border-t border-slate-800 pt-2">
          <div className="text-[10px] text-slate-400">DISPLAY &amp; VFX</div>
          <button
            type="button"
            onClick={onToggleNeonVfx}
            className={`${rowBtn} flex items-center justify-between`}
          >
            <span>Neon Bloom &amp; VFX</span>
            <span className={neonVfx ? 'text-amber-300 font-bold' : 'text-slate-400'}>
              {neonVfx ? 'ON' : 'OFF'}
            </span>
          </button>
          <button
            type="button"
            onClick={onToggleDamageText}
            className={`${rowBtn} flex items-center justify-between`}
          >
            <span>Damage &amp; World Text</span>
            <span className={showDamageText ? 'text-amber-300 font-bold' : 'text-slate-400'}>
              {showDamageText ? 'ON' : 'OFF'}
            </span>
          </button>
        </div>

        {/* Combat Log & Telemetry */}
        <div className="flex flex-col gap-1.5 border-t border-slate-800 pt-2">
          <div className="flex items-center justify-between text-[10px] text-slate-400">
            <span>COMBAT LOG</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onResetMetrics}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={onClearCombatLog}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                Clear
              </button>
            </div>
          </div>
          <div className="bg-slate-950/90 border border-slate-800 px-2 py-1.5 text-[10px] space-y-0.5">
            <div className="flex items-center justify-between">
              <span className="text-emerald-300 font-bold">DPS(5s): {Math.round(rollingDps)}</span>
              <span className="text-amber-300">Peak: {Math.round(peakHit)}</span>
            </div>
            <div className="text-sky-300">
              Rx:{reactionsTotal} · Stm:{reactionBreakdown.steam} Oil:{reactionBreakdown.transmute_oil} Ign:{reactionBreakdown.ignite_pool} Shk:{reactionBreakdown.shock_pool} Ovl:{reactionBreakdown.overload}
            </div>
          </div>
          <div className="max-h-36 overflow-y-auto bg-slate-950/90 border border-slate-800 p-1.5 flex flex-col gap-0.5 text-[10px]">
            {combatLog.length === 0 ? (
              <div className="text-slate-500">No events logged yet.</div>
            ) : (
              [...combatLog].reverse().map((entry) => (
                <div key={entry.id} className="flex items-baseline gap-1.5 leading-tight">
                  <span className="text-slate-500 shrink-0">{entry.t.toFixed(1)}s</span>
                  <span style={{ color: entry.color }} className="truncate">
                    {entry.text}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Tools & Run */}
        <div className="flex flex-col gap-1 border-t border-slate-800 pt-2">
          <div className="text-[10px] text-slate-400">RUN</div>
          <button type="button" onClick={onToggleLab} className={rowBtn}>
            Mechanics Lab: {labOpen ? 'ON' : 'OFF'} [L]
          </button>
          <button type="button" onClick={onToggleAudio} className={rowBtn}>
            Audio: {audioEnabled ? 'ON' : 'OFF'} [M]
          </button>
          <button type="button" onClick={onRestart} className={rowBtn}>
            Restart Current Mode [R]
          </button>
        </div>
      </aside>
    </div>
  );
};

interface GameOverModalProps {
  summary: RunSummarySnapshot;
  onPlayAgain: () => void;
}

export const GameOverModal: React.FC<GameOverModalProps> = ({ summary, onPlayAgain }) => (
  <div className="fixed inset-0 z-30 bg-[#05080e]/80 flex items-center justify-center p-4 font-mono-num">
    <div className="w-72 bg-[#0b0f17] border border-slate-700 p-4 flex flex-col gap-2 text-xs">
      <div className={`font-bold ${summary.victory ? 'text-amber-300' : 'text-red-400'}`}>
        {summary.victory ? 'RUN CLEARED' : 'GAME OVER'}
      </div>
      <div className="text-slate-300 space-y-0.5">
        <div>Tier: {summary.wave}</div>
        <div>Kills: {summary.kills} · Eggs: {summary.eggsCaptured}</div>
        <div>Gold: {summary.totalGoldEarned} · Merges: {summary.mergesCount}</div>
        <div>Dmg Taken: {summary.damageTaken}</div>
      </div>
      <button
        type="button"
        data-start="true"
        onClick={onPlayAgain}
        className="mt-1 py-1.5 px-3 border border-emerald-500 bg-emerald-950/60 text-emerald-300 font-bold cursor-pointer"
      >
        Restart Run
      </button>
    </div>
  </div>
);
