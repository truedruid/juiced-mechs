import React from 'react';
import { ElemTool, ElementType } from '../game/data';
import { EnemyArchetype, PlayerArmId } from '../game/engine';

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
  dashCharges: number;
  dashMaxCharges: number;
  burstCd: number;
  snareCd: number;
  weaponsCount: number;
  weaponLabels: string[];
  relicsCount: number;
  petsCount: number;
  unionsCount: number;
  bossSpawned: boolean;
  bossDefeated: boolean;
  streak: number;
  streakMult: number;
  enemiesCount: number;
  modeName: string;
  isTrainingRange: boolean;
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
  isHeistRacer: boolean;
  heistPhase: 'RACE' | 'VAULT' | 'HEIST_LOUD' | 'EXTRACT';
  heatLevel: number;
  portalCountdown: number;
  trackSpeedKmh: number;
  overdriveCharge: number;
  anchorCd: number;
  nextAnchorKind: 'conductive_spike' | 'oil_drum';
}

export interface SandboxControls {
  open: boolean;
  godMode: boolean;
  timeScale: number;
  simPaused: boolean;
  dummyArmor: boolean;
  dummyShield: boolean;
  dummyWeakness: 'NONE' | ElementType;
  onToggleOpen: () => void;
  onToggleGod: () => void;
  onSetTimeScale: (scale: number) => void;
  onToggleSimPause: () => void;
  onStepFrame: () => void;
  onSpawnEnemy: (kind: EnemyArchetype) => void;
  onClearEnemies: () => void;
  onPaintFloor: (kind: 'water' | 'oil' | 'fire' | 'shock' | 'clear') => void;
  onHeal: () => void;
  onGrantResources: () => void;
  onGiveWeapon: () => void;
  onDropEgg: () => void;
  onTriggerDraft: () => void;
  onToggleDummyArmor: () => void;
  onToggleDummyShield: () => void;
  onCycleDummyWeakness: () => void;
  onSpawnDummySwarm: () => void;
  onResetRange: () => void;
  onResetMetrics: () => void;
}

interface PlayingHudProps {
  hud: HudSnapshot;
  audioEnabled: boolean;
  sandbox: SandboxControls;
  onSelectTool: (tool: ElemTool) => void;
  onCycleArm: () => void;
  onTriggerDash: () => void;
  onTriggerBurst: () => void;
  onTriggerSnare: () => void;
  onDeployAnchor: () => void;
  onExtractPortal: () => void;
  onOpenMenu: () => void;
  onOpenHideout: () => void;
  onToggleMute: () => void;
  onRestart: () => void;
}

const TOOLS: Array<{ id: ElemTool; key: string; label: string }> = [
  { id: 'water', key: '1', label: 'Water' },
  { id: 'oil', key: '2', label: 'Oil' },
  { id: 'fire', key: '3', label: 'Fire' },
  { id: 'shock', key: '4', label: 'Shock' },
];

export const PlayingHud: React.FC<PlayingHudProps> = ({
  hud,
  audioEnabled,
  sandbox,
  onSelectTool,
  onCycleArm,
  onTriggerDash,
  onTriggerBurst,
  onTriggerSnare,
  onDeployAnchor,
  onExtractPortal,
  onOpenMenu,
  onOpenHideout,
  onToggleMute,
  onRestart,
}) => {
  const hpPct = Math.max(0, Math.min(100, (hud.hp / Math.max(1, hud.maxHp)) * 100));
  const quotaPct = Math.max(0, Math.min(100, (hud.quota / Math.max(1, hud.quotaTarget)) * 100));
  const xpPct = Math.max(0, Math.min(100, (hud.xp / Math.max(1, hud.nextLevelXp)) * 100));

  const btn =
    'px-2 py-1 border border-slate-700 bg-[#0b0f17]/90 hover:border-slate-400 text-slate-200 text-[11px] font-mono-num cursor-pointer whitespace-nowrap';

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none flex flex-col justify-between p-2 font-mono-num text-[11px]">
      {/* Top Bar + Range DPS Meter */}
      <div className="flex flex-col gap-1">
        <div className="flex items-start justify-between gap-2">
          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 bg-[#0b0f17]/85 border border-slate-800 px-2 py-1">
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenMenu();
              }}
              className="px-2 py-0.5 border border-slate-600 bg-slate-900 hover:border-amber-400 text-white font-bold cursor-pointer"
            >
              Menu [Esc]
            </button>
            <span className="text-slate-400">{hud.modeName}</span>
            <span className="text-slate-300">T{hud.mapTier} · Lv.{hud.level}</span>
            <span className="text-slate-400">
              {hud.bossDefeated ? 'PORTAL' : hud.bossSpawned ? 'BOSS' : `${Math.round(hud.quota)}/${Math.round(hud.quotaTarget)}`}
            </span>
            <span className="text-amber-300">G:{Math.round(hud.gold)}</span>
            <span className="text-sky-300">S:{Math.round(hud.shards)}</span>
            <span className="text-red-300">V:{hud.vaalOrbs}</span>
            <span className="text-slate-400">E:{hud.enemiesCount}</span>
            <div className="w-16 flex flex-col gap-0.5 ml-1">
              <div className="h-1 bg-slate-900 overflow-hidden" title="Quota">
                <div className="h-full bg-amber-400" style={{ width: `${quotaPct}%` }} />
              </div>
              <div className="h-1 bg-slate-900 overflow-hidden" title="XP">
                <div className="h-full bg-sky-400" style={{ width: `${xpPct}%` }} />
              </div>
            </div>
          </div>

          <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-1">
            {hud.bossDefeated && (
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onExtractPortal();
                }}
                className="px-2 py-1 border border-emerald-500 bg-emerald-950/90 text-emerald-300 text-[11px] cursor-pointer"
              >
                Extract
              </button>
            )}
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                sandbox.onToggleOpen();
              }}
              className={`px-2 py-1 border text-[11px] cursor-pointer ${
                sandbox.open ? 'border-amber-400 bg-amber-950/80 text-amber-200' : 'border-slate-700 bg-[#0b0f17]/90 text-slate-200'
              }`}
            >
              [L] Lab
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenHideout();
              }}
              className={btn}
            >
              [H] Hideout
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              className={btn}
            >
              [M] {audioEnabled ? 'SFX' : 'Muted'}
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onRestart();
              }}
              className={btn}
            >
              [R] Reset
            </button>
          </div>
        </div>

        {/* Heist-Racer RaceHUD Strip */}
        {hud.isHeistRacer && (
          <div className="pointer-events-auto self-start flex flex-wrap items-center gap-2 bg-[#0b0f17]/85 border border-slate-800 px-2 py-1 text-[11px]">
            <span
              className={`font-bold ${
                hud.heistPhase === 'EXTRACT'
                  ? 'text-emerald-300'
                  : hud.heistPhase === 'HEIST_LOUD'
                  ? 'text-orange-300'
                  : 'text-sky-300'
              }`}
            >
              {hud.heistPhase}
            </span>
            <span className={hud.heatLevel >= 4 ? 'text-red-400 font-bold' : 'text-amber-300'}>
              HEAT {hud.heatLevel}/5
            </span>
            <span className="text-slate-200">{hud.trackSpeedKmh} km/h</span>
            <span className={hud.overdriveCharge >= 50 ? 'text-fuchsia-300 font-bold' : 'text-slate-400'}>
              OD:{Math.round(hud.overdriveCharge)}%
            </span>
            {hud.portalCountdown > 0 && (
              <span className={hud.portalCountdown <= 10 ? 'text-red-400 font-bold' : 'text-emerald-300 font-bold'}>
                PORTAL:{Math.ceil(hud.portalCountdown)}s
              </span>
            )}
          </div>
        )}

        {/* Live DPS & Reaction Meter (Training Range) */}
        {hud.isTrainingRange && (
          <div className="pointer-events-auto self-start flex flex-wrap items-center gap-2 bg-[#0b0f17]/85 border border-slate-800 px-2 py-1 text-[11px]">
            <span className="text-emerald-300 font-bold">DPS(5s): {Math.round(hud.rollingDps)}</span>
            <span className="text-amber-300">Peak: {Math.round(hud.peakHit)}</span>
            <span className="text-sky-300">
              Rx:{hud.reactionsTotal} (Stm:{hud.reactionBreakdown.steam} Oil:{hud.reactionBreakdown.transmute_oil} Ign:{hud.reactionBreakdown.ignite_pool} Shk:{hud.reactionBreakdown.shock_pool} Ovl:{hud.reactionBreakdown.overload})
            </span>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                sandbox.onResetMetrics();
              }}
              className="px-1.5 py-0.5 border border-slate-700 bg-slate-900 hover:border-slate-400 text-slate-300 cursor-pointer"
            >
              Reset Meter
            </button>
          </div>
        )}
      </div>

      {/* Right-Side Mechanics Sandbox Drawer */}
      {sandbox.open && (
        <div className="pointer-events-auto self-end my-auto w-60 max-h-[75vh] overflow-y-auto bg-[#0b0f17]/95 border border-slate-700 p-2.5 flex flex-col gap-2.5 text-[11px]">
          <div className="flex items-center justify-between border-b border-slate-800 pb-1">
            <span className="text-amber-300 font-bold">MECHANICS LAB</span>
            <button
              type="button"
              tabIndex={-1}
              onClick={sandbox.onToggleOpen}
              className="text-slate-400 hover:text-white cursor-pointer"
            >
              [x]
            </button>
          </div>

          <div>
            <div className="text-slate-400 mb-1">SPAWN</div>
            <div className="grid grid-cols-3 gap-1">
              {(['swarmer', 'kiter', 'charger', 'wild', 'boss'] as EnemyArchetype[]).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  tabIndex={-1}
                  onClick={() => sandbox.onSpawnEnemy(kind)}
                  className={btn}
                >
                  +{kind}
                </button>
              ))}
              <button type="button" tabIndex={-1} onClick={sandbox.onClearEnemies} className={btn}>
                Clear
              </button>
            </div>
          </div>

          <div>
            <div className="text-slate-400 mb-1">FLOOR ALCHEMY</div>
            <div className="grid grid-cols-3 gap-1">
              {(['water', 'oil', 'fire', 'shock', 'clear'] as const).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  tabIndex={-1}
                  onClick={() => sandbox.onPaintFloor(kind)}
                  className={btn}
                >
                  {kind}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-slate-400 mb-1">DUMMY CONTROLS</div>
            <div className="grid grid-cols-2 gap-1">
              <button
                type="button"
                tabIndex={-1}
                onClick={sandbox.onToggleDummyArmor}
                className={`px-2 py-1 border text-[11px] cursor-pointer ${
                  sandbox.dummyArmor ? 'border-slate-300 bg-slate-800 text-white' : 'border-slate-700 bg-[#0b0f17] text-slate-300'
                }`}
              >
                Armor: {sandbox.dummyArmor ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={sandbox.onToggleDummyShield}
                className={`px-2 py-1 border text-[11px] cursor-pointer ${
                  sandbox.dummyShield ? 'border-sky-400 bg-sky-950/60 text-sky-200' : 'border-slate-700 bg-[#0b0f17] text-slate-300'
                }`}
              >
                Shield: {sandbox.dummyShield ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={sandbox.onCycleDummyWeakness}
                className={`px-2 py-1 border text-[11px] cursor-pointer ${
                  sandbox.dummyWeakness !== 'NONE'
                    ? 'border-amber-400 bg-amber-950/40 text-amber-200'
                    : 'border-slate-700 bg-[#0b0f17] text-slate-300'
                }`}
              >
                Weak: {sandbox.dummyWeakness}
              </button>
              <button type="button" tabIndex={-1} onClick={sandbox.onSpawnDummySwarm} className={btn}>
                +Moving Swarm
              </button>
              <button type="button" tabIndex={-1} onClick={sandbox.onResetRange} className={`col-span-2 ${btn}`}>
                Reset Range Dummies &amp; Crates
              </button>
            </div>
          </div>

          <div>
            <div className="text-slate-400 mb-1">PLAYER &amp; LOOT</div>
            <div className="grid grid-cols-2 gap-1">
              <button
                type="button"
                tabIndex={-1}
                onClick={sandbox.onToggleGod}
                className={`px-2 py-1 border text-[11px] cursor-pointer ${
                  sandbox.godMode ? 'border-emerald-400 bg-emerald-950/70 text-emerald-300' : 'border-slate-700 bg-[#0b0f17] text-slate-300'
                }`}
              >
                God: {sandbox.godMode ? 'ON' : 'OFF'}
              </button>
              <button type="button" tabIndex={-1} onClick={sandbox.onHeal} className={btn}>
                Full Heal
              </button>
              <button type="button" tabIndex={-1} onClick={sandbox.onGrantResources} className={btn}>
                +50G +20S +3V
              </button>
              <button type="button" tabIndex={-1} onClick={sandbox.onGiveWeapon} className={btn}>
                +Weapon
              </button>
              <button type="button" tabIndex={-1} onClick={sandbox.onDropEgg} className={btn}>
                +Wild Egg
              </button>
              <button type="button" tabIndex={-1} onClick={sandbox.onTriggerDraft} className={btn}>
                Level Draft
              </button>
            </div>
          </div>

          <div>
            <div className="text-slate-400 mb-1">SIMULATION</div>
            <div className="grid grid-cols-4 gap-1">
              {[0.5, 1, 2].map((s) => (
                <button
                  key={s}
                  type="button"
                  tabIndex={-1}
                  onClick={() => sandbox.onSetTimeScale(s)}
                  className={`px-1.5 py-1 border text-[11px] cursor-pointer ${
                    sandbox.timeScale === s ? 'border-sky-400 text-sky-300 bg-sky-950/60' : 'border-slate-700 text-slate-300'
                  }`}
                >
                  {s}x
                </button>
              ))}
              <button
                type="button"
                tabIndex={-1}
                onClick={sandbox.onToggleSimPause}
                className={`px-1.5 py-1 border text-[11px] cursor-pointer ${
                  sandbox.simPaused ? 'border-red-400 text-red-300' : 'border-slate-700 text-slate-300'
                }`}
              >
                {sandbox.simPaused ? 'Play' : 'Freeze'}
              </button>
            </div>
            {sandbox.simPaused && (
              <button
                type="button"
                tabIndex={-1}
                onClick={sandbox.onStepFrame}
                className="mt-1 w-full px-2 py-1 border border-slate-700 bg-slate-900 text-slate-200 cursor-pointer"
              >
                Step +1 Frame (16ms)
              </button>
            )}
          </div>
        </div>
      )}

      {/* Bottom Bar: HP + Combat Weapons + Elemental Tools + Skills */}
      <div className="flex justify-center">
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 bg-[#0b0f17]/90 border border-slate-800 px-2.5 py-1.5">
          {/* HP Block */}
          <div className="flex flex-col gap-0.5 min-w-[105px] pr-1">
            <div className="flex items-center justify-between gap-2">
              <span className={hpPct <= 30 ? 'text-red-400 font-bold' : 'text-emerald-400 font-bold'}>
                HP {Math.round(hud.hp)}/{Math.round(hud.maxHp)}
              </span>
            </div>
            <div className="h-1.5 w-full bg-slate-900 border border-slate-800 overflow-hidden">
              <div
                className={`h-full ${hpPct <= 30 ? 'bg-red-500' : 'bg-emerald-500'}`}
                style={{ width: `${hpPct}%` }}
              />
            </div>
          </div>

          <span className="text-slate-700">|</span>

          {/* Manual Arm + Auto-Weapons count */}
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onCycleArm();
            }}
            className="px-2 py-1 border border-slate-600 text-slate-100 hover:border-slate-400 cursor-pointer"
          >
            [C]{' '}
            {hud.activeArm === 'warp_spear'
              ? hud.isHeistRacer
                ? 'Lance'
                : 'Spear'
              : hud.activeArm === 'aegis_shield'
              ? hud.isHeistRacer
                ? 'Ram'
                : 'Shield'
              : hud.activeArm === 'heavy_blade'
              ? 'Blade'
              : hud.isHeistRacer
              ? 'Plasma'
              : 'Bolts'}
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenHideout();
            }}
            title={hud.weaponLabels.join(', ')}
            className="px-2 py-1 border border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-500 cursor-pointer"
          >
            Gear:{hud.weaponsCount}/6 · Pets:{hud.petsCount}
          </button>

          <span className="text-slate-700">|</span>

          {/* Elemental Tools */}
          {TOOLS.map((t) => {
            const active = hud.activeTool === t.id;
            const cd = hud.toolCooldowns[t.id] || 0;
            return (
              <button
                key={t.id}
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSelectTool(t.id);
                }}
                className={`px-2 py-1 border text-[11px] cursor-pointer ${
                  active ? 'border-amber-400 text-amber-200 bg-slate-900' : 'border-slate-700 text-slate-300'
                }`}
              >
                [{t.key}] {t.label}
                {cd > 0.05 ? ` ${cd.toFixed(1)}` : ''}
              </button>
            );
          })}

          <span className="text-slate-700">|</span>

          {/* Combat Skills */}
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onTriggerSnare();
            }}
            className={btn}
          >
            [E] Snare{hud.snareCd > 0.05 ? ` ${Math.ceil(hud.snareCd)}s` : ''}
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onTriggerDash();
            }}
            className={btn}
          >
            [SPC] Dash{hud.dashMaxCharges > 1 ? ` ${hud.dashCharges}/${hud.dashMaxCharges}` : ''}
            {hud.dashCd > 0.05 && hud.dashCharges < hud.dashMaxCharges ? ` ${Math.ceil(hud.dashCd)}s` : ''}
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onDeployAnchor();
            }}
            className={btn}
          >
            [G] {hud.nextAnchorKind === 'conductive_spike' ? 'Rod' : 'Drum'}
            {hud.anchorCd > 0.05 ? ` ${hud.anchorCd.toFixed(1)}` : ''}
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onTriggerBurst();
            }}
            className={btn}
          >
            [F] Burst{hud.burstCd > 0.05 ? ` ${Math.ceil(hud.burstCd)}s` : ''}
          </button>
        </div>
      </div>
    </div>
  );
};
