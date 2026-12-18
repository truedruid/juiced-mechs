import React, { useMemo, useState } from 'react';
import {
  BaseStageId,
  GameStatus,
  LauncherDestination,
  LauncherGameEntry,
  LibraryFilter,
  MechanicConfig,
  SkinPresetId,
  filterLauncherGames,
} from '../game/launcher';
import { EnemyArchetype } from '../game/engine';

export interface DeveloperPerfSnapshot {
  frameMs: number;
  fps: number;
  isSoftwareGl: boolean;
  drawCalls: number;
  triangles: number;
  enemies: number;
  projectiles: number;
  pickups: number;
  floorCells: number;
  anchors: number;
  steamClouds: number;
  rollingDps: number;
  peakHit: number;
  reactionsTotal: number;
  highestTier: number;
  bankedShards: number;
  petsCount: number;
  eggsCount: number;
  combatLog: Array<{ id: number; t: number; text: string; color: string }>;
}

interface LauncherShellProps {
  destination: LauncherDestination;
  hasActiveSession: boolean;
  activeGameTitle: string;
  games: LauncherGameEntry[];
  libraryFilter: LibraryFilter;
  workshopDraft: LauncherGameEntry;
  perf: DeveloperPerfSnapshot;
  neonVfx: boolean;
  showDamageText: boolean;
  audioEnabled: boolean;
  godMode: boolean;
  simPaused: boolean;
  timeScale: number;
  cameraPreset: 'iso' | 'chase' | 'top';
  onChangeDestination: (dest: LauncherDestination) => void;
  onChangeLibraryFilter: (filter: LibraryFilter) => void;
  onResumeSession: () => void;
  onLaunchGame: (entry: LauncherGameEntry) => void;
  onToggleFavorite: (id: string) => void;
  onToggleArchive: (id: string) => void;
  onDeleteGame: (id: string) => void;
  onOpenInWorkshop: (entry: LauncherGameEntry) => void;
  onCreateNewInWorkshop: () => void;
  onUpdateWorkshopDraft: (next: LauncherGameEntry) => void;
  onSaveWorkshopGame: (asNew: boolean) => void;
  onLaunchWorkshopPlaytest: () => void;
  onToggleNeonVfx: () => void;
  onToggleDamageText: () => void;
  onToggleAudio: () => void;
  onCycleCamera: () => void;
  onToggleGod: () => void;
  onToggleSimPause: () => void;
  onSetTimeScale: (scale: number) => void;
  onStepFrame: () => void;
  onSpawnEnemy: (kind: EnemyArchetype) => void;
  onSpawnDummySwarm: () => void;
  onPaintFloor: (kind: 'water' | 'oil' | 'fire' | 'shock' | 'clear') => void;
  onClearEnemies: () => void;
  onGiveWeapon: () => void;
  onDropEgg: () => void;
  onTriggerDraft: () => void;
  onOpenHideout: () => void;
  onUnlockAllTiers: () => void;
  onResetMeta: () => void;
  onResetLibrary: () => void;
  onClearCombatLog: () => void;
  onResetMetrics: () => void;
}

const LIBRARY_FILTERS: Array<{ id: LibraryFilter; label: string }> = [
  { id: 'all', label: 'All Games' },
  { id: 'experiments', label: 'Experiments' },
  { id: 'favorites', label: 'Favorites' },
  { id: 'recently_played', label: 'Recently Played' },
  { id: 'in_development', label: 'In Development' },
  { id: 'archived', label: 'Archived' },
];

const BASE_STAGES: Array<{ id: BaseStageId; label: string }> = [
  { id: 'blank', label: 'Blank Stage' },
  { id: 'training_range', label: 'Training Range' },
  { id: 'standard', label: 'Standard Arena' },
  { id: 'heist_racer', label: 'Heist-Racer Track' },
  { id: 'boss_rush', label: 'Boss Rush' },
  { id: 'elemental_chaos', label: 'Elemental Chaos' },
  { id: 'pet_swarm', label: 'Pet Swarm' },
];

const SKIN_PRESETS: Array<{ id: SkinPresetId; label: string }> = [
  { id: 'chassis_amber', label: 'Amber Striker' },
  { id: 'cyber_cyan', label: 'Cyber Cyan' },
  { id: 'crimson_heavy', label: 'Crimson Heavy' },
  { id: 'stealth_slate', label: 'Stealth Slate' },
];

const STATUS_LABELS: Record<GameStatus, string> = {
  released: 'Released',
  experiment: 'Experiment',
  in_development: 'In Development',
  archived: 'Archived',
};

function formatLastPlayed(ts: number | null): string {
  if (!ts) return 'Never played';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Played just now';
  if (diffSec < 3600) return `Played ${Math.floor(diffSec / 60)}m ago`;
  return `Played ${Math.floor(diffSec / 3600)}h ago`;
}

export const LauncherShell: React.FC<LauncherShellProps> = ({
  destination,
  hasActiveSession,
  activeGameTitle,
  games,
  libraryFilter,
  workshopDraft,
  perf,
  neonVfx,
  showDamageText,
  audioEnabled,
  godMode,
  simPaused,
  timeScale,
  cameraPreset,
  onChangeDestination,
  onChangeLibraryFilter,
  onResumeSession,
  onLaunchGame,
  onToggleFavorite,
  onToggleArchive,
  onDeleteGame,
  onOpenInWorkshop,
  onCreateNewInWorkshop,
  onUpdateWorkshopDraft,
  onSaveWorkshopGame,
  onLaunchWorkshopPlaytest,
  onToggleNeonVfx,
  onToggleDamageText,
  onToggleAudio,
  onCycleCamera,
  onToggleGod,
  onToggleSimPause,
  onSetTimeScale,
  onStepFrame,
  onSpawnEnemy,
  onSpawnDummySwarm,
  onPaintFloor,
  onClearEnemies,
  onGiveWeapon,
  onDropEgg,
  onTriggerDraft,
  onOpenHideout,
  onUnlockAllTiers,
  onResetMeta,
  onResetLibrary,
  onClearCombatLog,
  onResetMetrics,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedJson, setCopiedJson] = useState(false);

  const filterCounts = useMemo(() => {
    const counts: Record<LibraryFilter, number> = {
      all: 0,
      experiments: 0,
      favorites: 0,
      recently_played: 0,
      in_development: 0,
      archived: 0,
    };
    for (const f of LIBRARY_FILTERS) {
      counts[f.id] = filterLauncherGames(games, f.id, '').length;
    }
    return counts;
  }, [games]);

  const filteredGames = useMemo(
    () => filterLauncherGames(games, libraryFilter, searchQuery),
    [games, libraryFilter, searchQuery]
  );

  const updateConfig = <K extends keyof MechanicConfig>(key: K, value: MechanicConfig[K]) => {
    onUpdateWorkshopDraft({
      ...workshopDraft,
      config: {
        ...workshopDraft.config,
        [key]: value,
      },
    });
  };

  const handleCopyConfig = () => {
    try {
      navigator.clipboard?.writeText(JSON.stringify(workshopDraft, null, 2));
      setCopiedJson(true);
      window.setTimeout(() => setCopiedJson(false), 1200);
    } catch {
      // Ignore clipboard failures
    }
  };

  const btn =
    'px-3 py-2 border border-slate-700 bg-slate-900 hover:border-slate-400 text-slate-200 text-xs cursor-pointer transition-colors whitespace-nowrap';

  return (
    <div className="fixed inset-0 z-40 bg-[#0B0F17] text-slate-100 flex flex-col">
      {/* Top Primary Navigation Bar */}
      <header className="border-b border-slate-800 px-6 flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-6">
          <span className="text-sm font-semibold tracking-tight text-white py-3.5">
            Game Launcher
          </span>
          <nav className="flex items-center gap-1" aria-label="Primary Destinations">
            {(
              [
                { id: 'library', label: 'LIBRARY' },
                { id: 'workshop', label: 'WORKSHOP' },
                { id: 'developer', label: 'DEVELOPER' },
              ] as const
            ).map((tab) => {
              const active = destination === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onChangeDestination(tab.id)}
                  className={`px-4 py-3.5 text-xs font-semibold tracking-wider border-b-2 cursor-pointer transition-colors ${
                    active
                      ? 'border-amber-400 text-white'
                      : 'border-transparent text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-3 py-2">
          {hasActiveSession && (
            <button
              type="button"
              onClick={onResumeSession}
              className="px-4 py-2 border border-emerald-500 bg-emerald-950/60 hover:bg-emerald-900/60 text-emerald-200 text-xs font-semibold cursor-pointer"
            >
              Resume: {activeGameTitle}
            </button>
          )}
        </div>
      </header>

      {/* Main Destination Content */}
      <main className="flex-1 overflow-y-auto px-6 py-6">
        <div className="max-w-[1200px] mx-auto">
          {/* 1. LIBRARY */}
          {destination === 'library' && (
            <div className="grid grid-cols-1 md:grid-cols-[220px_1fr] gap-8">
              {/* Front Library Menu */}
              <aside className="flex flex-col gap-4">
                <div className="flex flex-col gap-1">
                  {LIBRARY_FILTERS.map((f) => {
                    const active = libraryFilter === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => onChangeLibraryFilter(f.id)}
                        className={`w-full px-3 py-2.5 text-left text-xs flex items-center justify-between cursor-pointer transition-colors ${
                          active
                            ? 'bg-slate-800/80 text-white font-semibold'
                            : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60'
                        }`}
                      >
                        <span>{f.label}</span>
                        <span className="text-slate-500 font-mono-num">{filterCounts[f.id]}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="border-t border-slate-800 pt-4">
                  <button
                    type="button"
                    onClick={onCreateNewInWorkshop}
                    className="w-full px-4 py-2.5 border border-amber-500/70 bg-amber-950/30 hover:bg-amber-900/40 text-amber-200 text-xs font-semibold cursor-pointer text-center"
                  >
                    New Game in Workshop
                  </button>
                </div>
              </aside>

              {/* Games List */}
              <section className="flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
                  <div>
                    <h1 className="text-lg font-semibold text-white">
                      {LIBRARY_FILTERS.find((f) => f.id === libraryFilter)?.label}
                    </h1>
                    <p className="text-xs text-slate-400">
                      Browse, launch, and organize games in the shared engine.
                    </p>
                  </div>
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter games..."
                    className="px-3 py-2 bg-slate-900 border border-slate-700 focus:border-amber-400 outline-none text-xs text-slate-100 w-56"
                  />
                </div>

                {filteredGames.length === 0 ? (
                  <div className="py-12 text-xs text-slate-400 border border-dashed border-slate-800 text-center">
                    No games match this view.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-800/80 border-t border-b border-slate-800">
                    {filteredGames.map((g) => {
                      const activeMods: string[] = [];
                      if (g.config.heistTrack) activeMods.push('Heist Track');
                      if (g.config.floorAlchemy) activeMods.push('Floor Alchemy');
                      if (g.config.verticality3d) activeMods.push('3D Jump');
                      if (g.config.comboAnchors) activeMods.push('Anchors');
                      if (g.config.petSwarm) activeMods.push('Pets');
                      if (g.config.obstaclesPlayground) activeMods.push('Obstacles');

                      return (
                        <div
                          key={g.id}
                          className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline gap-2">
                              <h2 className="text-sm font-semibold text-white truncate">
                                {g.title}
                              </h2>
                              {g.favorite && (
                                <span className="text-xs text-amber-400">Favorite</span>
                              )}
                            </div>
                            <p className="text-xs text-slate-300 mt-0.5">{g.subtitle}</p>
                            <div className="text-[11px] text-slate-500 mt-1 flex flex-wrap items-center gap-1.5">
                              <span>{STATUS_LABELS[g.status]}</span>
                              <span aria-hidden="true">·</span>
                              <span>{formatLastPlayed(g.lastPlayedAt)}</span>
                              {activeMods.length > 0 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{activeMods.join(', ')}</span>
                                </>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => onLaunchGame(g)}
                              className="px-4 py-2 border border-emerald-500 bg-emerald-950/60 hover:bg-emerald-900/60 text-emerald-200 text-xs font-semibold cursor-pointer"
                            >
                              Launch
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenInWorkshop(g)}
                              className={btn}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => onToggleFavorite(g.id)}
                              className={btn}
                            >
                              {g.favorite ? 'Unfavorite' : 'Favorite'}
                            </button>
                            <button
                              type="button"
                              onClick={() => onToggleArchive(g.id)}
                              className={btn}
                            >
                              {g.status === 'archived' ? 'Restore' : 'Archive'}
                            </button>
                            {!g.builtIn && (
                              <button
                                type="button"
                                onClick={() => onDeleteGame(g.id)}
                                className="px-3 py-2 border border-red-900/70 bg-red-950/30 hover:border-red-500 text-red-300 text-xs cursor-pointer"
                              >
                                Delete
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* 2. WORKSHOP */}
          {destination === 'workshop' && (
            <div className="flex flex-col gap-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
                <div>
                  <h1 className="text-lg font-semibold text-white">Workshop</h1>
                  <p className="text-xs text-slate-400">
                    Combine shared mechanics, swap chassis skins, configure rules, and launch or save new games.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={onLaunchWorkshopPlaytest}
                    className="px-4 py-2 border border-emerald-500 bg-emerald-950/60 hover:bg-emerald-900/60 text-emerald-200 text-xs font-semibold cursor-pointer"
                  >
                    Launch Playtest
                  </button>
                  <button
                    type="button"
                    onClick={() => onSaveWorkshopGame(false)}
                    className={btn}
                  >
                    Save Changes
                  </button>
                  <button
                    type="button"
                    onClick={() => onSaveWorkshopGame(true)}
                    className="px-4 py-2 border border-amber-500/70 bg-amber-950/30 hover:bg-amber-900/40 text-amber-200 text-xs font-semibold cursor-pointer"
                  >
                    Save as New Game
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                {/* Identity, Stage & Skin Layer */}
                <div className="flex flex-col gap-4">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Game Setup &amp; Sprite / Skin Layer
                  </h2>

                  <label className="flex flex-col gap-1 text-xs">
                    <span className="text-slate-300">Title</span>
                    <input
                      type="text"
                      value={workshopDraft.title}
                      onChange={(e) =>
                        onUpdateWorkshopDraft({ ...workshopDraft, title: e.target.value })
                      }
                      className="px-3 py-2 bg-slate-900 border border-slate-700 focus:border-amber-400 outline-none text-white"
                    />
                  </label>

                  <label className="flex flex-col gap-1 text-xs">
                    <span className="text-slate-300">Subtitle</span>
                    <input
                      type="text"
                      value={workshopDraft.subtitle}
                      onChange={(e) =>
                        onUpdateWorkshopDraft({ ...workshopDraft, subtitle: e.target.value })
                      }
                      className="px-3 py-2 bg-slate-900 border border-slate-700 focus:border-amber-400 outline-none text-white"
                    />
                  </label>

                  <div className="grid grid-cols-2 gap-3">
                    <label className="flex flex-col gap-1 text-xs">
                      <span className="text-slate-300">Library Category</span>
                      <select
                        value={workshopDraft.status}
                        onChange={(e) =>
                          onUpdateWorkshopDraft({
                            ...workshopDraft,
                            status: e.target.value as GameStatus,
                          })
                        }
                        className="px-3 py-2 bg-slate-900 border border-slate-700 text-white"
                      >
                        <option value="experiment">Experiment</option>
                        <option value="in_development">In Development</option>
                        <option value="released">Released</option>
                        <option value="archived">Archived</option>
                      </select>
                    </label>

                    <label className="flex flex-col gap-1 text-xs">
                      <span className="text-slate-300">Base Stage</span>
                      <select
                        value={workshopDraft.config.baseStage}
                        onChange={(e) =>
                          updateConfig('baseStage', e.target.value as BaseStageId)
                        }
                        className="px-3 py-2 bg-slate-900 border border-slate-700 text-white"
                      >
                        {BASE_STAGES.map((st) => (
                          <option key={st.id} value={st.id}>
                            {st.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <label className="flex flex-col gap-1 text-xs">
                      <span className="text-slate-300">Mech Skin Layer</span>
                      <select
                        value={workshopDraft.config.skinPreset}
                        onChange={(e) =>
                          updateConfig('skinPreset', e.target.value as SkinPresetId)
                        }
                        className="px-3 py-2 bg-slate-900 border border-slate-700 text-white"
                      >
                        {SKIN_PRESETS.map((sk) => (
                          <option key={sk.id} value={sk.id}>
                            {sk.label}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="flex flex-col gap-1 text-xs">
                      <span className="text-slate-300">Camera Angle</span>
                      <select
                        value={workshopDraft.config.cameraPreset}
                        onChange={(e) =>
                          updateConfig('cameraPreset', e.target.value as 'iso' | 'chase' | 'top')
                        }
                        className="px-3 py-2 bg-slate-900 border border-slate-700 text-white"
                      >
                        <option value="iso">Isometric</option>
                        <option value="chase">Chase</option>
                        <option value="top">Top-Down</option>
                      </select>
                    </label>
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <label className="flex flex-col gap-1 text-xs">
                      <span className="text-slate-300">Start Gold</span>
                      <input
                        type="number"
                        min={0}
                        max={500}
                        value={workshopDraft.config.startingGold}
                        onChange={(e) =>
                          updateConfig('startingGold', Math.max(0, Number(e.target.value) || 0))
                        }
                        className="px-3 py-2 bg-slate-900 border border-slate-700 text-white font-mono-num"
                      />
                    </label>

                    <label className="flex flex-col gap-1 text-xs">
                      <span className="text-slate-300">Start Weapons</span>
                      <input
                        type="number"
                        min={1}
                        max={6}
                        value={workshopDraft.config.startingWeapons}
                        onChange={(e) =>
                          updateConfig(
                            'startingWeapons',
                            Math.min(6, Math.max(1, Number(e.target.value) || 1))
                          )
                        }
                        className="px-3 py-2 bg-slate-900 border border-slate-700 text-white font-mono-num"
                      />
                    </label>

                    <label className="flex flex-col gap-1 text-xs">
                      <span className="text-slate-300">Game Speed</span>
                      <select
                        value={workshopDraft.config.timeScale}
                        onChange={(e) => updateConfig('timeScale', Number(e.target.value) || 1)}
                        className="px-3 py-2 bg-slate-900 border border-slate-700 text-white font-mono-num"
                      >
                        <option value={0.5}>0.5x</option>
                        <option value={1}>1x</option>
                        <option value={1.5}>1.5x</option>
                        <option value={2}>2x</option>
                      </select>
                    </label>
                  </div>
                </div>

                {/* Combine Shared Mechanics */}
                <div className="flex flex-col gap-3">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Combine Shared Mechanics
                  </h2>

                  {(
                    [
                      {
                        key: 'floorAlchemy',
                        label: 'Floor Chemistry',
                        desc: 'Water, oil transmutation, burning oil, steam clouds, and shock conduction',
                      },
                      {
                        key: 'verticality3d',
                        label: '3D Verticality',
                        desc: 'Boost Jump [V], Aerial Plunge Slam, steam updrafts, and air-juggle slams',
                      },
                      {
                        key: 'comboAnchors',
                        label: 'Deployable Anchors',
                        desc: 'Plantable Conductive Spikes & Oil Drums [G] that bounce shots and chain lightning',
                      },
                      {
                        key: 'heistTrack',
                        label: 'Heist-Racer Corridor',
                        desc: 'Track lane rails, Pursuit Breakers, Vault Convoy, Heat 1–5, and Overdrive',
                      },
                      {
                        key: 'petSwarm',
                        label: 'Pet Swarm & Capture',
                        desc: 'Allied squad pets, elemental spell gems, and wild egg snaring',
                      },
                      {
                        key: 'obstaclesPlayground',
                        label: 'Obstacle Playground',
                        desc: 'Bouncy ricochet walls and destructible crates',
                      },
                    ] as const
                  ).map((item) => {
                    const enabled = workshopDraft.config[item.key];
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => updateConfig(item.key, !enabled)}
                        className={`w-full px-4 py-3 border text-left flex items-center justify-between gap-4 cursor-pointer transition-colors ${
                          enabled
                            ? 'border-emerald-500/70 bg-emerald-950/20 text-white'
                            : 'border-slate-800 bg-slate-900/50 text-slate-400'
                        }`}
                      >
                        <div>
                          <div className="text-xs font-semibold">{item.label}</div>
                          <div className="text-[11px] text-slate-400 mt-0.5">{item.desc}</div>
                        </div>
                        <span
                          className={`text-xs font-mono-num font-semibold shrink-0 ${
                            enabled ? 'text-emerald-300' : 'text-slate-500'
                          }`}
                        >
                          {enabled ? 'ON' : 'OFF'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* 3. DEVELOPER */}
          {destination === 'developer' && (
            <div className="flex flex-col gap-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
                <div>
                  <h1 className="text-lg font-semibold text-white">Developer</h1>
                  <p className="text-xs text-slate-400">
                    Manage shared systems, trigger mechanics tests, inspect live performance, and debug combat logs.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={handleCopyConfig} className={btn}>
                    {copiedJson ? 'Copied JSON' : 'Copy Active Config JSON'}
                  </button>
                  <button
                    type="button"
                    onClick={onResetLibrary}
                    className="px-3 py-2 border border-red-900/70 bg-red-950/25 hover:border-red-500 text-red-300 text-xs cursor-pointer"
                  >
                    Reset Library Defaults
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                {/* Shared Systems & Meta State */}
                <div className="flex flex-col gap-4">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Shared Systems
                  </h2>
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" onClick={onToggleNeonVfx} className={btn}>
                      Neon Bloom &amp; VFX: {neonVfx ? 'ON' : 'OFF'}
                    </button>
                    <button type="button" onClick={onToggleDamageText} className={btn}>
                      Damage Text: {showDamageText ? 'ON' : 'OFF'}
                    </button>
                    <button type="button" onClick={onToggleAudio} className={btn}>
                      Audio SFX: {audioEnabled ? 'ON' : 'OFF'}
                    </button>
                    <button type="button" onClick={onCycleCamera} className={btn}>
                      Camera: {cameraPreset.toUpperCase()}
                    </button>
                    <button type="button" onClick={onOpenHideout} className={btn}>
                      Open Hideout (Shop / Forge)
                    </button>
                    <button type="button" onClick={onUnlockAllTiers} className={btn}>
                      Unlock Atlas T1–T10
                    </button>
                  </div>

                  <div className="border-t border-slate-800 pt-4 flex flex-col gap-2">
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Test Mechanics (Live Engine)
                    </h2>
                    <div className="grid grid-cols-3 gap-2">
                      {(['swarmer', 'charger', 'kiter', 'wild', 'boss'] as EnemyArchetype[]).map(
                        (kind) => (
                          <button
                            key={kind}
                            type="button"
                            onClick={() => onSpawnEnemy(kind)}
                            className={btn}
                          >
                            +{kind}
                          </button>
                        )
                      )}
                      <button type="button" onClick={onSpawnDummySwarm} className={btn}>
                        +Dummy Swarm
                      </button>
                      {(['water', 'oil', 'fire', 'shock', 'clear'] as const).map((mat) => (
                        <button
                          key={mat}
                          type="button"
                          onClick={() => onPaintFloor(mat)}
                          className={btn}
                        >
                          Floor: {mat}
                        </button>
                      ))}
                      <button type="button" onClick={onClearEnemies} className={btn}>
                        Clear Enemies
                      </button>
                      <button type="button" onClick={onGiveWeapon} className={btn}>
                        +Weapon
                      </button>
                      <button type="button" onClick={onDropEgg} className={btn}>
                        +Wild Egg
                      </button>
                      <button type="button" onClick={onTriggerDraft} className={btn}>
                        Level Draft
                      </button>
                    </div>
                  </div>

                  <div className="border-t border-slate-800 pt-4 flex flex-col gap-2">
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Simulation Stepping &amp; Saves
                    </h2>
                    <div className="flex flex-wrap items-center gap-2">
                      <button type="button" onClick={onToggleGod} className={btn}>
                        God Mode: {godMode ? 'ON' : 'OFF'}
                      </button>
                      <button type="button" onClick={onToggleSimPause} className={btn}>
                        {simPaused ? 'Resume Sim' : 'Freeze Sim'}
                      </button>
                      <button type="button" onClick={onStepFrame} className={btn}>
                        Step +16ms
                      </button>
                      {[0.5, 1, 2].map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => onSetTimeScale(s)}
                          className={`px-3 py-2 border text-xs cursor-pointer font-mono-num ${
                            timeScale === s
                              ? 'border-sky-400 bg-sky-950/50 text-sky-200'
                              : 'border-slate-700 bg-slate-900 text-slate-300'
                          }`}
                        >
                          {s}x
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={onResetMeta}
                        className="px-3 py-2 border border-red-900/70 bg-red-950/25 hover:border-red-500 text-red-300 text-xs cursor-pointer"
                      >
                        Reset Meta Save
                      </button>
                    </div>
                  </div>
                </div>

                {/* Performance Inspection & Debug Console */}
                <div className="flex flex-col gap-4">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Inspect Performance
                  </h2>
                  <div className="border border-slate-800 bg-slate-950/80 p-4 font-mono-num text-xs space-y-2">
                    <div className="grid grid-cols-2 gap-y-1.5">
                      <span className="text-slate-400">Renderer Backend</span>
                      <span className="text-slate-100">
                        {perf.isSoftwareGl ? 'Software WebGL' : 'WebGL2 Hardware'}
                      </span>
                      <span className="text-slate-400">Frame Time / FPS</span>
                      <span className="text-emerald-300">
                        {perf.frameMs} ms · {perf.fps} fps
                      </span>
                      <span className="text-slate-400">Draw Calls / Tris</span>
                      <span className="text-slate-100">
                        {perf.drawCalls} calls · {perf.triangles} tris
                      </span>
                      <span className="text-slate-400">Active Entities</span>
                      <span className="text-slate-100">
                        E:{perf.enemies} · P:{perf.projectiles} · Pk:{perf.pickups} · Cells:{perf.floorCells}
                      </span>
                      <span className="text-slate-400">Combat 2.0 Objects</span>
                      <span className="text-slate-100">
                        Anchors:{perf.anchors} · Steam:{perf.steamClouds}
                      </span>
                      <span className="text-slate-400">DPS (5s) / Peak / Rx</span>
                      <span className="text-amber-300">
                        {Math.round(perf.rollingDps)} · Peak {Math.round(perf.peakHit)} · Rx {perf.reactionsTotal}
                      </span>
                      <span className="text-slate-400">Meta Progress</span>
                      <span className="text-sky-300">
                        Tier {perf.highestTier}/10 · {Math.round(perf.bankedShards)} Shards · {perf.petsCount} Pets · {perf.eggsCount} Eggs
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Debug Combat Log
                    </h2>
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={onResetMetrics} className={btn}>
                        Reset Metrics
                      </button>
                      <button type="button" onClick={onClearCombatLog} className={btn}>
                        Clear Log
                      </button>
                    </div>
                  </div>

                  <div className="h-56 overflow-y-auto border border-slate-800 bg-slate-950/80 p-3 font-mono-num text-[11px] flex flex-col gap-1">
                    {perf.combatLog.length === 0 ? (
                      <div className="text-slate-500">No events logged in current session.</div>
                    ) : (
                      [...perf.combatLog].reverse().map((entry) => (
                        <div key={entry.id} className="flex items-baseline gap-2">
                          <span className="text-slate-500 shrink-0">{entry.t.toFixed(1)}s</span>
                          <span style={{ color: entry.color }}>{entry.text}</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
