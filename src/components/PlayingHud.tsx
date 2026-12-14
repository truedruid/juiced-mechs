import React from 'react';
import { Pause, RotateCcw, Volume2, VolumeX, Crosshair, Sparkles, Swords } from 'lucide-react';
import { ElemTool } from '../game/data';
import { PlayerArmId } from '../game/engine';

export interface HudSnapshot {
  hp: number;
  maxHp: number;
  ghostHp: number;
  wave: number;
  mapName: string;
  mapTier: number;
  mapCorrupted: boolean;
  quota: number;
  quotaTarget: number;
  xp: number;
  nextLevelXp: number;
  level: number;
  gold: number;
  shards: number;
  vaalOrbs: number;
  eggsCount: number;
  waveTimer: number;
  kills: number;
  activeArm: PlayerArmId;
  activeTool: ElemTool;
  toolCooldowns: Record<ElemTool, number>;
  dashCd: number;
  burstCd: number;
  snareCd: number;
  weaponsCount: number;
  relicsCount: number;
  petsCount: number;
  unionsCount: number;
  bossSpawned: boolean;
  bossDefeated: boolean;
  streak: number;
  streakMult: number;
}

interface PlayingHudProps {
  hud: HudSnapshot;
  audioEnabled: boolean;
  onSelectTool: (tool: ElemTool) => void;
  onCycleArm: () => void;
  onTriggerDash: () => void;
  onTriggerBurst: () => void;
  onTriggerSnare: () => void;
  onExtractPortal: () => void;
  onToggleMute: () => void;
  onPause: () => void;
  onRestart: () => void;
}

const TOOL_ITEMS: Array<{ id: ElemTool; keyLabel: string; name: string; role: string; activeRing: string }> = [
  { id: 'water', keyLabel: '1', name: 'Water', role: 'Wet · Slip', activeRing: 'border-sky-400 bg-sky-950/80 text-sky-100' },
  { id: 'oil', keyLabel: '2', name: 'Oil', role: 'Transmute', activeRing: 'border-purple-400 bg-purple-950/80 text-purple-100' },
  { id: 'fire', keyLabel: '3', name: 'Fire', role: 'Ignite', activeRing: 'border-orange-400 bg-orange-950/80 text-orange-100' },
  { id: 'shock', keyLabel: '4', name: 'Shock', role: 'Overload', activeRing: 'border-yellow-400 bg-yellow-950/80 text-yellow-100' },
];

export const PlayingHud: React.FC<PlayingHudProps> = ({
  hud,
  audioEnabled,
  onSelectTool,
  onCycleArm,
  onTriggerDash,
  onTriggerBurst,
  onTriggerSnare,
  onExtractPortal,
  onToggleMute,
  onPause,
  onRestart,
}) => {
  const hpPct = Math.max(0, Math.min(100, (hud.hp / Math.max(1, hud.maxHp)) * 100));
  const ghostPct = Math.max(hpPct, Math.min(100, (hud.ghostHp / Math.max(1, hud.maxHp)) * 100));
  const quotaPct = Math.max(0, Math.min(100, (hud.quota / Math.max(1, hud.quotaTarget)) * 100));
  const xpPct = Math.max(0, Math.min(100, (hud.xp / Math.max(1, hud.nextLevelXp)) * 100));
  const lowHp = hpPct <= 30;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none flex flex-col justify-between p-3 sm:p-4 md:p-5">
      {lowHp && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{ boxShadow: 'inset 0 0 90px rgba(239, 68, 68, 0.35)' }}
        />
      )}

      {/* Top Perimeter Clusters */}
      <div className="flex flex-wrap sm:flex-nowrap items-start justify-between gap-2 md:gap-4">
        {/* Top-Left: Vitality, Map Objective & Squad */}
        <div className="flex flex-col gap-1 sm:gap-1.5 bg-[#0f172a]/92 border border-slate-700/80 rounded-xl px-3 py-2 md:px-4 md:py-3 shadow-lg pointer-events-auto w-full sm:w-auto sm:min-w-[260px]">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Vitality · Lv.{hud.level}
            </span>
            <span className="font-mono-num text-sm font-bold text-white">
              {Math.round(hud.hp)} / {Math.round(hud.maxHp)}
            </span>
          </div>
          <div className="relative h-2.5 w-full rounded-full bg-slate-900 overflow-hidden border border-slate-800">
            <div className="absolute inset-y-0 left-0 bg-amber-300/60" style={{ width: `${ghostPct}%` }} />
            <div
              className={`absolute inset-y-0 left-0 ${lowHp ? 'bg-red-500' : 'bg-emerald-500'}`}
              style={{ width: `${hpPct}%` }}
            />
          </div>

          <div className="flex items-baseline justify-between gap-3 pt-0.5">
            <span className={`text-[11px] font-bold uppercase tracking-wider truncate ${hud.mapCorrupted ? 'text-red-400' : 'text-emerald-400'}`}>
              {hud.mapName}
            </span>
            <span className="font-mono-num text-xs font-bold text-emerald-300 shrink-0">
              {hud.bossDefeated
                ? 'PORTAL OPEN'
                : hud.bossSpawned
                ? 'OVERLORD ACTIVE'
                : `${Math.round(hud.quota)} / ${Math.round(hud.quotaTarget)}`}
            </span>
          </div>
          <div className="relative h-1.5 w-full rounded-full bg-slate-900 overflow-hidden border border-slate-800">
            <div className="absolute inset-y-0 left-0 bg-emerald-400" style={{ width: `${quotaPct}%` }} />
          </div>
          <div className="relative h-1 w-full rounded-full bg-slate-900 overflow-hidden">
            <div className="absolute inset-y-0 left-0 bg-sky-400" style={{ width: `${xpPct}%` }} />
          </div>

          <div className="flex items-center justify-between gap-3 text-[11px] text-slate-400 font-mono-num pt-0.5">
            <span>Pets {hud.petsCount} · Unions {hud.unionsCount}</span>
            <span>
              {hud.streakMult > 1.01
                ? `Streak ×${hud.streakMult.toFixed(1)} · Gear ${hud.weaponsCount}/6`
                : `Eggs ${hud.eggsCount} · Gear ${hud.weaponsCount}/6`}
            </span>
          </div>
        </div>

        {/* Top-Right: Economy, Portal CTA & Utility Icon Buttons */}
        <div className="flex flex-wrap sm:flex-nowrap items-center justify-between sm:justify-end gap-2 md:gap-3 pointer-events-auto w-full sm:w-auto">
          {hud.bossDefeated && (
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onExtractPortal();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display font-bold text-xs shadow-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Extract to Hideout</span>
            </button>
          )}

          <div className="flex items-center gap-2.5 sm:gap-3 bg-[#0f172a]/92 border border-slate-700/80 rounded-xl px-3 py-1.5 sm:py-2 md:px-4 md:py-2.5 shadow-lg">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Gold</div>
              <div className="font-mono-num text-sm sm:text-base font-bold text-amber-400 leading-tight">{Math.round(hud.gold)}</div>
            </div>
            <div className="h-6 w-px bg-slate-800" />
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Shards</div>
              <div className="font-mono-num text-sm sm:text-base font-bold text-sky-400 leading-tight">{Math.round(hud.shards)}</div>
            </div>
            <div className="h-6 w-px bg-slate-800" />
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
                {hud.bossDefeated ? 'Portal' : 'Boss'}
              </div>
              <div className={`font-mono-num text-sm sm:text-base font-bold leading-tight ${hud.bossDefeated ? 'text-emerald-400' : 'text-white'}`}>
                {hud.bossDefeated ? 'OPEN' : hud.bossSpawned ? 'LIVE' : `${Math.max(0, Math.ceil(hud.waveTimer - 10))}s`}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              tabIndex={-1}
              aria-label="Toggle Mute [M]"
              title="Mute [M]"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              className="w-9 h-9 md:w-10 md:h-10 rounded-lg bg-[#0f172a]/92 border border-slate-700/80 flex items-center justify-center text-slate-200 hover:border-amber-400/70 hover:text-white transition-colors cursor-pointer"
            >
              {audioEnabled ? <Volume2 className="w-4 h-4 text-emerald-400" /> : <VolumeX className="w-4 h-4 text-slate-400" />}
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Pause Game [P]"
              title="Pause [P]"
              onClick={(e) => {
                e.currentTarget.blur();
                onPause();
              }}
              className="w-9 h-9 md:w-10 md:h-10 rounded-lg bg-[#0f172a]/92 border border-slate-700/80 flex items-center justify-center text-slate-200 hover:border-amber-400/70 hover:text-white transition-colors cursor-pointer"
            >
              <Pause className="w-4 h-4" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Restart Run [R]"
              title="Restart [R]"
              onClick={(e) => {
                e.currentTarget.blur();
                onRestart();
              }}
              className="w-9 h-9 md:w-10 md:h-10 rounded-lg bg-[#0f172a]/92 border border-slate-700/80 flex items-center justify-center text-slate-200 hover:border-red-400/70 hover:text-white transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Bottom-Center Elemental, Arm, Snare & Overdrive Dock */}
      <div className="flex flex-col items-center">
        <div className="hidden sm:block text-[11px] font-mono-num text-slate-400/90 mb-1.5 hud-stroke">
          LMB: Attack (Hold Spear to Warp) · C / Tab: Swap Arm · Dash + LMB: Rush · RMB / Q / 1–4: Floor Cast
        </div>
        <div className="grid grid-cols-4 sm:flex sm:flex-wrap items-center justify-center gap-1.5 sm:gap-2 bg-[#0f172a]/92 border border-slate-700/80 rounded-xl p-2 sm:px-3 sm:py-2 shadow-xl pointer-events-auto w-full sm:w-auto">
          {TOOL_ITEMS.map((item) => {
            const active = hud.activeTool === item.id;
            const cd = hud.toolCooldowns[item.id] || 0;
            return (
              <button
                key={item.id}
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSelectTool(item.id);
                }}
                className={`relative px-2 py-1.5 sm:px-3 sm:py-2 rounded-lg border text-left transition-colors sm:min-w-[94px] whitespace-nowrap shrink-0 cursor-pointer ${
                  active ? item.activeRing : 'border-slate-700/70 bg-slate-900/80 text-slate-300 hover:border-slate-500'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono-num text-[10px] font-bold px-1 py-0.5 rounded bg-slate-950/80 text-slate-200">
                    [{item.keyLabel}]
                  </span>
                  <span className="text-xs font-bold">{item.name}</span>
                  {cd > 0.05 && <span className="font-mono-num text-[10px] text-amber-300">{cd.toFixed(1)}</span>}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5 truncate hidden sm:block">{item.role}</div>
              </button>
            );
          })}

          <div className="h-8 w-px bg-slate-800 mx-0.5 hidden sm:block" />

          <button
            type="button"
            tabIndex={-1}
            aria-label="Swap Manual Arm [C]"
            onClick={(e) => {
              e.currentTarget.blur();
              onCycleArm();
            }}
            className={`px-2 py-1.5 sm:px-3 sm:py-2 rounded-lg border text-left sm:min-w-[106px] whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              hud.activeArm === 'warp_spear'
                ? 'border-red-400 bg-red-950/70 text-red-100 hover:bg-red-900/70'
                : hud.activeArm === 'aegis_shield'
                ? 'border-cyan-400 bg-cyan-950/70 text-cyan-100 hover:bg-cyan-900/70'
                : 'border-emerald-400/80 bg-emerald-950/60 text-emerald-100 hover:bg-emerald-900/60'
            }`}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="font-mono-num text-[10px] font-bold px-1 py-0.5 rounded bg-slate-950/80 text-slate-200">[C]</span>
              <span className="text-xs font-bold inline-flex items-center gap-1">
                <Swords className="w-3 h-3 hidden sm:inline" />
                {hud.activeArm === 'warp_spear' ? 'Spear' : hud.activeArm === 'aegis_shield' ? 'Shield' : 'Bolts'}
              </span>
            </div>
            <div className="text-[10px] text-slate-300/80 mt-0.5 truncate hidden sm:block">
              {hud.activeArm === 'warp_spear' ? 'Hold = Warp' : hud.activeArm === 'aegis_shield' ? '5× Rebound' : 'Rapid Fire'}
            </div>
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onTriggerSnare();
            }}
            className={`px-2 py-1.5 sm:px-3 sm:py-2 rounded-lg border text-left sm:min-w-[96px] whitespace-nowrap shrink-0 cursor-pointer ${
              hud.snareCd <= 0.05
                ? 'border-sky-400/80 bg-sky-950/60 text-sky-100 hover:bg-sky-900/60'
                : 'border-slate-700/80 bg-slate-900/80 text-slate-400'
            }`}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="font-mono-num text-[10px] font-bold px-1 py-0.5 rounded bg-slate-950/80 text-sky-300">[E]</span>
              <span className="text-xs font-bold inline-flex items-center gap-1">
                <Crosshair className="w-3 h-3 hidden sm:inline" />
                Snare
              </span>
              {hud.snareCd > 0.05 && <span className="font-mono-num text-[10px] text-amber-300">{Math.ceil(hud.snareCd)}s</span>}
            </div>
            <div className="text-[10px] text-slate-400 mt-0.5 truncate hidden sm:block">Capture &lt;65%</div>
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onTriggerDash();
            }}
            className="px-2 py-1.5 sm:px-3 sm:py-2 rounded-lg border border-slate-700/80 bg-slate-900/80 hover:border-sky-400 text-left sm:min-w-[88px] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <div className="flex items-center justify-between gap-1">
              <span className="font-mono-num text-[10px] font-bold px-1 py-0.5 rounded bg-slate-950/80 text-sky-300">SPC</span>
              <span className="text-xs font-bold text-slate-100">Dash</span>
              {hud.dashCd > 0.05 && <span className="font-mono-num text-[10px] text-amber-300">{Math.ceil(hud.dashCd)}s</span>}
            </div>
            <div className="text-[10px] text-slate-400 mt-0.5 truncate hidden sm:block">Invuln Evade</div>
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onTriggerBurst();
            }}
            className={`px-1.5 py-1.5 sm:px-3 sm:py-2 rounded-lg border text-left sm:min-w-[100px] whitespace-nowrap shrink-0 cursor-pointer overflow-hidden ${
              hud.burstCd <= 0.05
                ? 'border-amber-400 bg-amber-950/70 text-amber-100 hover:bg-amber-900/70'
                : 'border-slate-700/80 bg-slate-900/80 text-slate-400'
            }`}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="font-mono-num text-[10px] font-bold px-1 py-0.5 rounded bg-slate-950/80 text-amber-300">[F]</span>
              <span className="text-xs font-bold truncate">
                <span className="sm:hidden">Burst</span>
                <span className="hidden sm:inline">Overdrive</span>
              </span>
              {hud.burstCd > 0.05 && <span className="font-mono-num text-[10px] text-amber-300">{Math.ceil(hud.burstCd)}s</span>}
            </div>
            <div className="text-[10px] text-slate-400 mt-0.5 truncate hidden sm:block">Squad + Gems</div>
          </button>
        </div>
      </div>
    </div>
  );
};
