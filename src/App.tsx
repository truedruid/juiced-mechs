import { useCallback, useEffect, useRef, useState } from 'react';
import { DeveloperPerfSnapshot, LauncherShell } from './components/LauncherShell';
import { LevelDraftModal } from './components/LevelDraftModal';
import { GameOverModal, GameModeId, MenuModal, RunSummarySnapshot } from './components/Modals';
import { HudSnapshot, PlayingHud } from './components/PlayingHud';
import { ShopForgeOverlay } from './components/ShopForgeOverlay';
import { AtlasMapNode, alchOrChaosMap, generateAtlasMap, vaalCorruptMap } from './game/atlas';
import { AudioFX } from './game/audio';
import { CONFIG, ElemTool, ElementType, LevelDraftDef, WEAPON_DEFS } from './game/data';
import { CasinoArenaEngine, EnemyArchetype } from './game/engine';
import {
  autoMergeForgeAll,
  collectAllDropsToForge,
  performForgeMerge,
  salvageLowTiersForge,
  sellForgeSlot,
  vaalCorruptSlot,
} from './game/forge';
import {
  LauncherDestination,
  LauncherGameEntry,
  LibraryFilter,
  cloneDefaultGames,
  loadLauncherGames,
  saveLauncherGames,
} from './game/launcher';
import {
  clearMetaUpgrades,
  getDashChargeUpgradeCost,
  getHasteUpgradeCost,
  getStartTierUpgradeCost,
} from './game/meta';
import {
  breedPets,
  clearKennelProgress,
  createInitialKennel,
  getActiveSquadPets,
  getUnlockedUnions,
  hatchEgg,
  vaalMutatePet,
} from './game/pets';
import { ArenaRenderer3D, CameraPreset } from './game/renderer3d';
import {
  RollState,
  banishShopSlot,
  buyShopSlot,
  commitShopRoll,
  offerWaveRelics,
  openCacheImmediate,
  selectOfferedRelic,
  sellOwnedWeapon,
  settleShopRoll,
} from './game/shop';

type AppGameState = 'launcher' | 'playing' | 'shop' | 'paused' | 'gameover';

const MODE_LABELS: Record<GameModeId, string> = {
  training_range: 'Range',
  standard: 'Standard',
  boss_rush: 'BossRush',
  elemental_chaos: 'ElemChaos',
  pet_swarm: 'PetSwarm',
  new_game: 'NewGame',
  heist_racer: 'HeistRacer',
};

function makeHudSnapshot(engine: CasinoArenaEngine, mode: GameModeId, cameraPreset: CameraPreset = 'iso'): HudSnapshot {
  const squad = getActiveSquadPets(engine.kennel);
  return {
    hp: engine.player.hp,
    maxHp: engine.player.maxHp,
    ghostHp: engine.player.ghostHp,
    wave: engine.wave,
    mapName: engine.currentMap.name,
    mapTier: engine.currentMap.tier,
    mapCorrupted: engine.currentMap.corrupted,
    quota: engine.quota,
    quotaTarget: engine.quotaTarget,
    xp: engine.xp,
    nextLevelXp: engine.nextLevelXp,
    level: engine.level,
    gold: engine.shop.gold,
    shards: engine.forge.shards,
    vaalOrbs: engine.forge.vaalOrbs,
    eggsCount: engine.kennel.eggs.length,
    waveTimer: engine.waveTimer,
    kills: engine.kills,
    activeArm: engine.activeArm,
    activeTool: engine.activeElemTool,
    toolCooldowns: { ...engine.elemCooldowns },
    dashCd: engine.player.dashCd,
    dashCharges: engine.player.dashCharges,
    dashMaxCharges: engine.player.dashMaxCharges,
    burstCd: engine.player.burstCd,
    snareCd: engine.player.snareCd,
    weaponsCount: engine.shop.weapons.length,
    weaponLabels: engine.shop.weapons.map((w) => `${WEAPON_DEFS[w.id]?.name ?? w.id} ${w.tier}*`),
    relicsCount: engine.shop.relics.length,
    petsCount: (squad.mount ? 1 : 0) + squad.allies.length,
    unionsCount: getUnlockedUnions(engine.kennel).length,
    bossSpawned: engine.bossSpawnedForWave,
    bossDefeated: engine.bossDefeated,
    streak: engine.collectionStreak,
    streakMult: Number(engine.getStreakDamageMult().toFixed(2)),
    enemiesCount: engine.enemies.length,
    modeName: MODE_LABELS[mode],
    isTrainingRange: mode === 'training_range',
    rollingDps: engine.getRollingDps(5),
    peakHit: engine.peakHit,
    reactionsTotal: engine.reactionCounts.total,
    reactionBreakdown: { ...engine.reactionCounts },
    isHeistRacer: mode === 'heist_racer' || engine.heistMode,
    heistPhase: engine.heistPhase,
    heatLevel: engine.heatLevel,
    portalCountdown: engine.portalCountdown,
    trackSpeedKmh: Math.round(Math.hypot(engine.player.vx, engine.player.vy) * 0.45),
    overdriveCharge: engine.overdriveCharge,
    anchorCd: engine.anchorCd,
    nextAnchorKind: engine.nextAnchorKind,
    jumpCd: engine.player.jumpCd,
    zHeight: engine.player.zHeight,
    cameraPreset,
  };
}

export default function App() {
  const [gameState, setGameState] = useState<AppGameState>('launcher');
  const [launcherDest, setLauncherDest] = useState<LauncherDestination>('library');
  const [libraryFilter, setLibraryFilter] = useState<LibraryFilter>('all');
  const [launcherGames, setLauncherGames] = useState<LauncherGameEntry[]>(() => loadLauncherGames());
  const [hasActiveSession, setHasActiveSession] = useState(false);
  const [activeGameTitle, setActiveGameTitle] = useState('Training Range');
  const [workshopDraft, setWorkshopDraft] = useState<LauncherGameEntry>(() => ({
    ...loadLauncherGames()[1],
    config: { ...loadLauncherGames()[1].config },
  }));
  const [gameMode, setGameMode] = useState<GameModeId>('training_range');
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [rollState, setRollState] = useState<RollState>('IDLE');
  const [shopTicker, setShopTicker] = useState('Hideout ready.');
  const [, setShopTick] = useState(0);
  const [summary, setSummary] = useState<RunSummarySnapshot | null>(null);
  const [levelChoices, setLevelChoices] = useState<LevelDraftDef[] | null>(null);
  const [openedHideoutFromArena, setOpenedHideoutFromArena] = useState(false);

  // Mechanics Lab & Display/VFX state (bloom/effects & damage text default OFF)
  const [labOpen, setLabOpen] = useState(false);
  const [godMode, setGodMode] = useState(false);
  const [timeScale, setTimeScale] = useState(1);
  const [simPaused, setSimPaused] = useState(false);
  const [neonVfx, setNeonVfx] = useState(false);
  const [showDamageText, setShowDamageText] = useState(false);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<ArenaRenderer3D | null>(null);
  const cameraPresetRef = useRef<CameraPreset>('iso');
  const gameStateRef = useRef<AppGameState>('launcher');
  const timeScaleRef = useRef(1);
  const simPausedRef = useRef(false);
  const keysPressedRef = useRef<Set<string>>(new Set());
  const mouseDownRef = useRef(false);
  const lastMouseClientRef = useRef<{ x: number; y: number } | null>(null);
  const suspenseTimerRef = useRef<number | null>(null);

  const engineRef = useRef<CasinoArenaEngine | null>(null);
  if (!engineRef.current) {
    const initial = new CasinoArenaEngine(Date.now() & 0xffffff, {
      onSound: (kind, arg) => {
        if (kind === 'shot') AudioFX.playShot(arg ?? 0);
        else if (kind === 'hit') AudioFX.playHit(false);
        else if (kind === 'heavy') AudioFX.playHit(true);
        else if (kind === 'dash') AudioFX.playDash();
        else if (kind === 'snare') AudioFX.playSnare();
        else if (kind === 'coin') AudioFX.playCoin();
        else if (kind === 'beam') AudioFX.playLootBeam(arg ?? 1);
      },
    });
    initial.setupTrainingRange();
    engineRef.current = initial;
  }

  const gameModeRef = useRef<GameModeId>('training_range');

  const [draftMap, setDraftMap] = useState<AtlasMapNode>(() =>
    generateAtlasMap(Math.min(10, engineRef.current!.highestTier), engineRef.current!.rng)
  );
  const [hud, setHud] = useState<HudSnapshot>(() => makeHudSnapshot(engineRef.current!, 'training_range'));

  const syncBodyState = useCallback((next: AppGameState) => {
    gameStateRef.current = next;
    setGameState(next);
    if (typeof document !== 'undefined') {
      document.body.dataset.state = next;
    }
  }, []);

  useEffect(() => {
    document.body.dataset.state = gameStateRef.current;
  }, []);

  useEffect(() => {
    timeScaleRef.current = timeScale;
  }, [timeScale]);

  useEffect(() => {
    simPausedRef.current = simPaused;
  }, [simPaused]);

  useEffect(() => {
    rendererRef.current?.setNeonVfx(neonVfx);
  }, [neonVfx]);

  useEffect(() => {
    rendererRef.current?.setShowDamageText(showDamageText);
  }, [showDamageText]);

  useEffect(() => {
    saveLauncherGames(launcherGames);
  }, [launcherGames]);

  useEffect(() => {
    if (gameState !== 'launcher' || launcherDest !== 'developer') return;
    const id = window.setInterval(() => setShopTick((t) => t + 1), 300);
    return () => window.clearInterval(id);
  }, [gameState, launcherDest]);

  const enterHideout = useCallback(
    (fromArena = false) => {
      const engine = engineRef.current;
      if (!engine) return;
      keysPressedRef.current.clear();
      mouseDownRef.current = false;
      setLevelChoices(null);
      setOpenedHideoutFromArena(fromArena);

      if (!fromArena) {
        offerWaveRelics(engine.shop);
      }
      const roll = commitShopRoll(engine.shop, true);
      if (roll.ok) {
        settleShopRoll(engine.shop, roll.newSlots);
      }
      const nextTier = Math.min(10, engine.highestTier);
      setDraftMap(generateAtlasMap(nextTier, engine.rng));
      setRollState('IDLE');
      setShopTicker(fromArena ? 'Sandbox Hideout' : `Extracted ${engine.currentMap.name}`);
      setShopTick((t) => t + 1);
      syncBodyState('shop');
      AudioFX.playMerge(3, 1);
    },
    [syncBodyState]
  );

  const handleGameOver = useCallback(
    (victory: boolean) => {
      const engine = engineRef.current;
      if (!engine) return;
      keysPressedRef.current.clear();
      mouseDownRef.current = false;
      setLevelChoices(null);
      engine.persistMeta();
      setSummary({
        victory,
        wave: engine.currentMap.tier,
        kills: engine.kills,
        eggsCaptured: engine.eggsCaptured,
        totalGoldEarned: engine.totalGoldEarned,
        mergesCount: engine.shop.mergesCount,
        damageTaken: Math.round(engine.damageTaken),
      });
      if (victory) AudioFX.playVictory();
      else AudioFX.playDefeat();
      syncBodyState('gameover');
    },
    [syncBodyState]
  );

  const handleLevelDraft = useCallback((choices: LevelDraftDef[]) => {
    keysPressedRef.current.clear();
    mouseDownRef.current = false;
    setLevelChoices(choices);
  }, []);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.callbacks.onWaveClear = () => enterHideout(false);
    engine.callbacks.onGameOver = handleGameOver;
    engine.callbacks.onLevelDraft = handleLevelDraft;
  }, [enterHideout, handleGameOver, handleLevelDraft]);

  const startNewRun = useCallback((overrideMode?: GameModeId) => {
    if (suspenseTimerRef.current) {
      window.clearTimeout(suspenseTimerRef.current);
      suspenseTimerRef.current = null;
    }
    AudioFX.init();
    const activeMode = overrideMode ?? gameModeRef.current;
    gameModeRef.current = activeMode;
    setGameMode(activeMode);

    engineRef.current?.persistMeta();
    const prevKennel = engineRef.current?.kennel;
    const prevTier = engineRef.current?.highestTier ?? 1;
    const fresh = new CasinoArenaEngine(
      (Date.now() ^ 0x9e3779b9) >>> 0,
      {
        onWaveClear: () => enterHideout(false),
        onGameOver: handleGameOver,
        onLevelDraft: handleLevelDraft,
        onSound: (kind, arg) => {
          if (kind === 'shot') AudioFX.playShot(arg ?? 0);
          else if (kind === 'hit') AudioFX.playHit(false);
          else if (kind === 'heavy') AudioFX.playHit(true);
          else if (kind === 'dash') AudioFX.playDash();
          else if (kind === 'snare') AudioFX.playSnare();
          else if (kind === 'coin') AudioFX.playCoin();
          else if (kind === 'beam') AudioFX.playLootBeam(arg ?? 1);
        },
      },
      prevKennel,
      prevTier
    );
    fresh.godMode = godMode;

    if (activeMode === 'training_range') {
      fresh.setupTrainingRange();
    } else if (activeMode === 'new_game') {
      fresh.setupBlankStage();
    } else if (activeMode === 'heist_racer') {
      fresh.setupHeistRacer();
    } else if (activeMode === 'boss_rush') {
      fresh.shop.gold += 30;
      fresh.giveRandomWeapon();
      fresh.giveRandomWeapon();
      fresh.spawnEnemy('boss', -60);
      fresh.bossSpawnedForWave = true;
    } else if (activeMode === 'elemental_chaos') {
      fresh.shop.gold += 25;
      fresh.shop.freeRerolls += 3;
      fresh.floor.paintCircle(fresh.player.x - 90, fresh.player.y, 75, 'water');
      fresh.floor.paintCircle(fresh.player.x + 90, fresh.player.y, 75, 'oil');
    } else if (activeMode === 'pet_swarm') {
      fresh.shop.gold += 20;
      fresh.forge.vaalOrbs += 3;
      fresh.dropTestEgg();
      fresh.dropTestEgg();
      fresh.dropTestEgg();
    }

    engineRef.current = fresh;
    keysPressedRef.current.clear();
    mouseDownRef.current = false;
    setLevelChoices(null);
    setSummary(null);
    setRollState('IDLE');
    setOpenedHideoutFromArena(false);
    setHasActiveSession(true);
    setActiveGameTitle(MODE_LABELS[activeMode] ?? activeMode);
    setDraftMap(generateAtlasMap(1, fresh.rng));
    setHud(makeHudSnapshot(fresh, activeMode, cameraPresetRef.current));
    syncBodyState('playing');
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    rendererRef.current?.getDomElement().focus();
  }, [enterHideout, godMode, handleGameOver, handleLevelDraft, syncBodyState]);

  const launchEntry = useCallback(
    (entry: LauncherGameEntry) => {
      if (suspenseTimerRef.current) {
        window.clearTimeout(suspenseTimerRef.current);
        suspenseTimerRef.current = null;
      }
      AudioFX.init();
      const mappedMode: GameModeId =
        entry.config.baseStage === 'blank'
          ? 'new_game'
          : (entry.config.baseStage as GameModeId);
      gameModeRef.current = mappedMode;
      setGameMode(mappedMode);

      engineRef.current?.persistMeta();
      const prevKennel = engineRef.current?.kennel;
      const prevTier = engineRef.current?.highestTier ?? 1;
      const fresh = new CasinoArenaEngine(
        (Date.now() ^ 0x9e3779b9) >>> 0,
        {
          onWaveClear: () => enterHideout(false),
          onGameOver: handleGameOver,
          onLevelDraft: handleLevelDraft,
          onSound: (kind, arg) => {
            if (kind === 'shot') AudioFX.playShot(arg ?? 0);
            else if (kind === 'hit') AudioFX.playHit(false);
            else if (kind === 'heavy') AudioFX.playHit(true);
            else if (kind === 'dash') AudioFX.playDash();
            else if (kind === 'snare') AudioFX.playSnare();
            else if (kind === 'coin') AudioFX.playCoin();
            else if (kind === 'beam') AudioFX.playLootBeam(arg ?? 1);
          },
        },
        prevKennel,
        prevTier
      );
      fresh.godMode = godMode;
      fresh.applyMechanicConfig(entry.config);

      engineRef.current = fresh;
      setTimeScale(entry.config.timeScale);
      cameraPresetRef.current = entry.config.cameraPreset;
      rendererRef.current?.setCameraPreset(entry.config.cameraPreset);
      rendererRef.current?.setSkinPreset(entry.config.skinPreset);

      setLauncherGames((prev) =>
        prev.map((g) => (g.id === entry.id ? { ...g, lastPlayedAt: Date.now() } : g))
      );
      keysPressedRef.current.clear();
      mouseDownRef.current = false;
      setLevelChoices(null);
      setSummary(null);
      setRollState('IDLE');
      setOpenedHideoutFromArena(false);
      setHasActiveSession(true);
      setActiveGameTitle(entry.title);
      setDraftMap(generateAtlasMap(1, fresh.rng));
      setHud(makeHudSnapshot(fresh, mappedMode, entry.config.cameraPreset));
      syncBodyState('playing');
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      rendererRef.current?.getDomElement().focus();
    },
    [enterHideout, godMode, handleGameOver, handleLevelDraft, syncBodyState]
  );

  const openLauncher = useCallback(
    (dest: LauncherDestination = 'library') => {
      keysPressedRef.current.clear();
      mouseDownRef.current = false;
      setLauncherDest(dest);
      syncBodyState('launcher');
    },
    [syncBodyState]
  );

  const toggleAudio = useCallback(() => {
    const next = AudioFX.toggle();
    setAudioEnabled(next);
  }, []);

  const pauseGame = useCallback(() => {
    if (gameStateRef.current === 'playing') {
      keysPressedRef.current.clear();
      mouseDownRef.current = false;
      syncBodyState('paused');
    }
  }, [syncBodyState]);

  const resumeGame = useCallback(() => {
    if (
      gameStateRef.current === 'paused' ||
      gameStateRef.current === 'shop' ||
      gameStateRef.current === 'launcher'
    ) {
      keysPressedRef.current.clear();
      mouseDownRef.current = false;
      setOpenedHideoutFromArena(false);
      syncBodyState('playing');
      rendererRef.current?.getDomElement().focus();
    }
  }, [syncBodyState]);

  const getAimWorld = useCallback(() => {
    const engine = engineRef.current;
    const r3d = rendererRef.current;
    const mc = lastMouseClientRef.current;
    if (r3d && mc) {
      return r3d.screenToWorld(mc.x, mc.y);
    }
    if (!engine) return { x: CONFIG.ARENA_WIDTH / 2 + 90, y: CONFIG.ARENA_HEIGHT / 2 };
    return {
      x: engine.player.x + (engine.player.facing || 1) * 110,
      y: engine.player.y,
    };
  }, []);

  const handleCycleCamera = useCallback(() => {
    const r3d = rendererRef.current;
    if (!r3d) return;
    const next = r3d.cycleCameraPreset();
    cameraPresetRef.current = next;
    if (engineRef.current) {
      setHud(makeHudSnapshot(engineRef.current, gameModeRef.current, next));
    }
  }, []);

  useEffect(() => {
    const clearInputs = () => {
      keysPressedRef.current.clear();
      mouseDownRef.current = false;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const code = e.code;
      const state = gameStateRef.current;

      if (code === 'KeyM' && !e.repeat) {
        toggleAudio();
        return;
      }

      if (state === 'playing') {
        if ((code === 'Escape' || code === 'KeyP') && !e.repeat) {
          e.preventDefault();
          pauseGame();
          return;
        }
        if (code === 'KeyR' && !e.repeat) {
          e.preventDefault();
          startNewRun();
          return;
        }
        if (code === 'KeyL' && !e.repeat) {
          e.preventDefault();
          setLabOpen((v) => !v);
          return;
        }
        if (code === 'KeyH' && !e.repeat) {
          e.preventDefault();
          enterHideout(true);
          return;
        }
        if (code === 'Digit1' && !e.repeat) {
          const aim = getAimWorld();
          engineRef.current!.activeElemTool = 'water';
          engineRef.current!.castElementalTool(aim.x, aim.y);
          setHud(makeHudSnapshot(engineRef.current!, gameModeRef.current, cameraPresetRef.current));
        } else if (code === 'Digit2' && !e.repeat) {
          const aim = getAimWorld();
          engineRef.current!.activeElemTool = 'oil';
          engineRef.current!.castElementalTool(aim.x, aim.y);
          setHud(makeHudSnapshot(engineRef.current!, gameModeRef.current, cameraPresetRef.current));
        } else if (code === 'Digit3' && !e.repeat) {
          const aim = getAimWorld();
          engineRef.current!.activeElemTool = 'fire';
          engineRef.current!.castElementalTool(aim.x, aim.y);
          setHud(makeHudSnapshot(engineRef.current!, gameModeRef.current, cameraPresetRef.current));
        } else if (code === 'Digit4' && !e.repeat) {
          const aim = getAimWorld();
          engineRef.current!.activeElemTool = 'shock';
          engineRef.current!.castElementalTool(aim.x, aim.y);
          setHud(makeHudSnapshot(engineRef.current!, gameModeRef.current, cameraPresetRef.current));
        } else if (code === 'KeyQ' && !e.repeat) {
          const aim = getAimWorld();
          engineRef.current?.castElementalTool(aim.x, aim.y);
          if (engineRef.current) setHud(makeHudSnapshot(engineRef.current, gameModeRef.current, cameraPresetRef.current));
        } else if ((code === 'KeyC' || code === 'Tab') && !e.repeat) {
          e.preventDefault();
          engineRef.current?.cyclePlayerArm();
          if (engineRef.current) setHud(makeHudSnapshot(engineRef.current, gameModeRef.current, cameraPresetRef.current));
        } else if (code === 'KeyJ') {
          const aim = getAimWorld();
          engineRef.current?.firePlayerPrimary(aim.x, aim.y, { forceCharged: e.shiftKey });
        } else if (code === 'Space' && !e.repeat) {
          e.preventDefault();
          const keys = keysPressedRef.current;
          const ix = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
          const iy = (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0);
          engineRef.current?.triggerDash(ix, iy);
        } else if (code === 'KeyV' && !e.repeat) {
          engineRef.current?.triggerJump();
          if (engineRef.current) setHud(makeHudSnapshot(engineRef.current, gameModeRef.current, cameraPresetRef.current));
        } else if (code === 'KeyB' && !e.repeat) {
          handleCycleCamera();
        } else if (code === 'KeyF' && !e.repeat) {
          engineRef.current?.triggerSquadBurst();
        } else if (code === 'KeyE' && !e.repeat) {
          engineRef.current?.triggerSnare();
          if (engineRef.current) setHud(makeHudSnapshot(engineRef.current, gameModeRef.current, cameraPresetRef.current));
        } else if (code === 'KeyG' && !e.repeat) {
          const aim = getAimWorld();
          engineRef.current?.deployComboAnchor(aim.x, aim.y);
          if (engineRef.current) setHud(makeHudSnapshot(engineRef.current, gameModeRef.current, cameraPresetRef.current));
        }
        keysPressedRef.current.add(code);
      } else if (state === 'paused') {
        if ((code === 'Escape' || code === 'KeyP') && !e.repeat) {
          e.preventDefault();
          resumeGame();
        }
      } else if (state === 'shop' && openedHideoutFromArena) {
        if ((code === 'Escape' || code === 'KeyH') && !e.repeat) {
          e.preventDefault();
          resumeGame();
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysPressedRef.current.delete(e.code);
    };

    const onVisibility = () => {
      if (document.hidden) clearInputs();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearInputs);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearInputs);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [enterHideout, getAimWorld, handleCycleCamera, openedHideoutFromArena, pauseGame, resumeGame, startNewRun, toggleAudio]);

  useEffect(() => {
    const container = viewportRef.current;
    if (!container) return;

    const r3d = new ArenaRenderer3D(container);
    r3d.setNeonVfx(neonVfx);
    r3d.setShowDamageText(showDamageText);
    rendererRef.current = r3d;
    const ro = new ResizeObserver(() => r3d.resize());
    ro.observe(container);

    let hudSyncAccum = 0;
    let lastSig = '';

    r3d.startLoop((rawDt) => {
      const engine = engineRef.current;
      const state = gameStateRef.current;
      if (!engine) return;

      const aim = getAimWorld();
      if (state === 'playing' && !simPausedRef.current) {
        const keys = keysPressedRef.current;
        const ix = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
        const iy = (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0);
        const scaledDt = Math.min(rawDt, 0.05) * timeScaleRef.current;
        engine.step(scaledDt, {
          x: ix,
          y: iy,
          aimX: aim.x,
          aimY: aim.y,
          firing: mouseDownRef.current,
        });

        hudSyncAccum += rawDt;
        if (hudSyncAccum >= 0.12) {
          hudSyncAccum = 0;
          const dps = Math.round(engine.getRollingDps(5));
          const spdKmh = Math.round(Math.hypot(engine.player.vx, engine.player.vy) * 0.45);
          const sig = `${Math.round(engine.player.hp)}|${engine.quota}|${engine.xp}|${engine.shop.gold}|${engine.forge.shards}|${engine.kennel.eggs.length}|${Math.ceil(engine.waveTimer)}|${engine.activeArm}|${engine.activeElemTool}|${Math.ceil(engine.player.dashCd)}|${engine.player.dashCharges}|${Math.ceil(engine.player.burstCd)}|${Math.ceil(engine.player.snareCd)}|${engine.bossSpawnedForWave}|${engine.bossDefeated}|${engine.enemies.length}|${dps}|${Math.round(engine.peakHit)}|${engine.reactionCounts.total}|${engine.heistPhase}|${engine.heatLevel}|${Math.ceil(engine.portalCountdown)}|${Math.round(engine.overdriveCharge)}|${spdKmh}|${Math.ceil(engine.anchorCd * 10)}|${engine.nextAnchorKind}|${Math.ceil(engine.player.jumpCd * 10)}|${Math.round(engine.player.zHeight)}|${cameraPresetRef.current}`;
          if (sig !== lastSig) {
            lastSig = sig;
            setHud(makeHudSnapshot(engine, gameModeRef.current, cameraPresetRef.current));
          }
        }
      }

      r3d.syncAndRender(engine, aim, rawDt);
    });

    return () => {
      ro.disconnect();
      r3d.dispose();
      rendererRef.current = null;
    };
  }, [getAimWorld]);

  // Sandbox Lab Handlers
  const handleToggleGod = () => {
    const next = !godMode;
    setGodMode(next);
    if (engineRef.current) engineRef.current.godMode = next;
  };

  const handleStepFrame = () => {
    const engine = engineRef.current;
    if (!engine) return;
    const keys = keysPressedRef.current;
    const ix = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    const iy = (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0);
    const aim = getAimWorld();
    engine.step(0.016, { x: ix, y: iy, aimX: aim.x, aimY: aim.y, firing: mouseDownRef.current });
    setHud(makeHudSnapshot(engine, gameModeRef.current, cameraPresetRef.current));
    rendererRef.current?.syncAndRender(engine, aim, 0.016);
  };

  const handleSpawnEnemy = (kind: EnemyArchetype) => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.spawnEnemy(kind);
    setHud(makeHudSnapshot(engine, gameModeRef.current));
  };

  const handleClearEnemies = () => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.clearEnemies();
    setHud(makeHudSnapshot(engine, gameModeRef.current));
  };

  const handlePaintFloor = (kind: 'water' | 'oil' | 'fire' | 'shock' | 'clear') => {
    const engine = engineRef.current;
    if (!engine) return;
    const { x, y } = engine.player;
    if (kind === 'clear') {
      engine.floor.cells.clear();
    } else if (kind === 'water' || kind === 'oil') {
      engine.floor.paintCircle(x, y, 80, kind);
    } else if (kind === 'fire') {
      engine.floor.igniteAt(x, y);
    } else if (kind === 'shock') {
      engine.resolveElectricCast(x, y);
    }
    setHud(makeHudSnapshot(engine, gameModeRef.current));
  };

  const handleHeal = () => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.player.hp = engine.player.maxHp;
    engine.player.ghostHp = engine.player.maxHp;
    setHud(makeHudSnapshot(engine, gameModeRef.current));
  };

  const handleGrantResources = () => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.shop.gold += 50;
    engine.forge.shards += 20;
    engine.forge.vaalOrbs += 3;
    setHud(makeHudSnapshot(engine, gameModeRef.current));
  };

  const handleGiveWeapon = () => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.giveRandomWeapon();
    setHud(makeHudSnapshot(engine, gameModeRef.current));
  };

  const handleDropEgg = () => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.dropTestEgg();
    setHud(makeHudSnapshot(engine, gameModeRef.current));
  };

  const handleTriggerDraft = () => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.triggerTestLevelDraft();
  };

  const handleToggleDummyArmor = () => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.dummyConfig.armor = !engine.dummyConfig.armor;
    setShopTick((t) => t + 1);
  };

  const handleToggleDummyShield = () => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.dummyConfig.shield = !engine.dummyConfig.shield;
    engine.syncDummyShields();
    setShopTick((t) => t + 1);
  };

  const handleCycleDummyWeakness = () => {
    const engine = engineRef.current;
    if (!engine) return;
    const order: Array<'NONE' | ElementType> = ['NONE', 'FIRE', 'LIGHTNING', 'WATER', 'BLOOD'];
    const idx = order.indexOf(engine.dummyConfig.weakness);
    engine.dummyConfig.weakness = order[(idx + 1) % order.length];
    setShopTick((t) => t + 1);
  };

  const handleSpawnDummySwarm = () => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.spawnMovingDummySwarm();
    setHud(makeHudSnapshot(engine, gameModeRef.current));
  };

  const handleResetRange = () => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setupTrainingRange();
    setHud(makeHudSnapshot(engine, gameModeRef.current));
  };

  const handleResetMetrics = () => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.resetCombatMetrics();
    setHud(makeHudSnapshot(engine, gameModeRef.current));
  };

  const handleUpgradeDash = () => {
    const engine = engineRef.current;
    if (!engine) return;
    const cost = getDashChargeUpgradeCost(engine.metaUpgrades.extraDashCharges);
    if (cost === 0 || engine.forge.shards < cost) return;
    engine.forge.shards -= cost;
    engine.metaUpgrades.extraDashCharges += 1;
    engine.applyMetaUpgrades();
    engine.persistMeta();
    AudioFX.playMerge(3, 1);
    setHud(makeHudSnapshot(engine, gameModeRef.current));
    setShopTick((t) => t + 1);
  };

  const handleUpgradeStartTier = () => {
    const engine = engineRef.current;
    if (!engine) return;
    const cost = getStartTierUpgradeCost(engine.metaUpgrades.startingWeaponTier);
    if (cost === 0 || engine.forge.shards < cost) return;
    engine.forge.shards -= cost;
    engine.metaUpgrades.startingWeaponTier += 1;
    engine.applyMetaUpgrades();
    engine.persistMeta();
    AudioFX.playMerge(3, 1);
    setHud(makeHudSnapshot(engine, gameModeRef.current));
    setShopTick((t) => t + 1);
  };

  const handleUpgradeHaste = () => {
    const engine = engineRef.current;
    if (!engine) return;
    const cost = getHasteUpgradeCost(engine.metaUpgrades.cooldownHasteRank);
    if (cost === 0 || engine.forge.shards < cost) return;
    engine.forge.shards -= cost;
    engine.metaUpgrades.cooldownHasteRank += 1;
    engine.applyMetaUpgrades();
    engine.persistMeta();
    AudioFX.playMerge(3, 1);
    setHud(makeHudSnapshot(engine, gameModeRef.current));
    setShopTick((t) => t + 1);
  };

  // Kennel & Breeding Handlers
  const handleHatchEgg = (eggUid: number) => {
    const engine = engineRef.current;
    if (!engine) return;
    const pet = hatchEgg(engine.kennel, eggUid, engine.rng);
    if (pet) {
      if (engine.kennel.allyUids.length < CONFIG.MAX_PETS && engine.kennel.mountUid !== pet.uid) {
        engine.kennel.allyUids.push(pet.uid);
      }
      engine.persistMeta();
      AudioFX.playMerge(4, 1);
      setShopTicker(`Hatched ${pet.name}`);
      setShopTick((t) => t + 1);
    }
  };

  const handleSetMount = (petUid: number) => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.kennel.mountUid = petUid;
    engine.kennel.allyUids = engine.kennel.allyUids.filter((id) => id !== petUid);
    engine.persistMeta();
    AudioFX.playCoin(1);
    setShopTick((t) => t + 1);
  };

  const handleToggleAlly = (petUid: number) => {
    const engine = engineRef.current;
    if (!engine || engine.kennel.mountUid === petUid) return;
    const exists = engine.kennel.allyUids.includes(petUid);
    if (exists) {
      engine.kennel.allyUids = engine.kennel.allyUids.filter((id) => id !== petUid);
    } else if (engine.kennel.allyUids.length < CONFIG.MAX_PETS) {
      engine.kennel.allyUids.push(petUid);
    } else {
      setShopTicker('Ally squad full (3 max)');
      return;
    }
    engine.persistMeta();
    AudioFX.playCoin(0);
    setShopTick((t) => t + 1);
  };

  const handleBreedPets = (parentAUid: number, parentBUid: number) => {
    const engine = engineRef.current;
    if (!engine || engine.shop.gold < 4) return;
    const res = breedPets(engine.kennel, parentAUid, parentBUid, engine.rng);
    if (res.ok && res.egg) {
      engine.shop.gold -= 4;
      engine.persistMeta();
      AudioFX.playSnare();
      setShopTicker(`Bred ${res.egg.name}`);
      setShopTick((t) => t + 1);
    } else {
      setShopTicker(res.reason || 'Breeding failed');
    }
  };

  const handleVaalMutatePet = (petUid: number) => {
    const engine = engineRef.current;
    if (!engine || engine.forge.vaalOrbs <= 0) return;
    const noBrick = engine.shop.relics.some((r) => r.id === 'vaal_blessing');
    const res = vaalMutatePet(engine.kennel, petUid, engine.rng, noBrick);
    if (res.ok) {
      engine.forge.vaalOrbs -= 1;
      engine.persistMeta();
      if (res.outcome === 'FERAL') AudioFX.playVaal(true);
      else AudioFX.playLootBeam(res.outcome === 'PRISMATIC' ? 6 : 4);
      setShopTicker(res.desc);
      setShopTick((t) => t + 1);
    }
  };

  const handleReleasePet = (petUid: number) => {
    const engine = engineRef.current;
    if (!engine || engine.kennel.pets.length <= 2) return;
    engine.kennel.pets = engine.kennel.pets.filter((p) => p.uid !== petUid);
    engine.kennel.allyUids = engine.kennel.allyUids.filter((id) => id !== petUid);
    engine.forge.shards += 4;
    engine.persistMeta();
    AudioFX.playCoin(1);
    setShopTicker('Released (+4S)');
    setShopTick((t) => t + 1);
  };

  // Atlas Map Device Handlers
  const handleSelectTier = (tier: number) => {
    const engine = engineRef.current;
    if (!engine || tier > engine.highestTier) return;
    setDraftMap(generateAtlasMap(tier, engine.rng));
    AudioFX.playCoin(0);
  };

  const handleAlchMap = () => {
    const engine = engineRef.current;
    if (!engine || engine.forge.shards < 6 || draftMap.corrupted) return;
    engine.forge.shards -= 6;
    const rolled = alchOrChaosMap(draftMap, engine.rng);
    setDraftMap(rolled);
    AudioFX.playMerge(3, 1);
    setShopTicker(`Crafted ${rolled.name}`);
    setShopTick((t) => t + 1);
  };

  const handleCorruptMap = () => {
    const engine = engineRef.current;
    if (!engine || engine.forge.vaalOrbs <= 0 || draftMap.corrupted) return;
    engine.forge.vaalOrbs -= 1;
    const { node, outcome } = vaalCorruptMap(draftMap, engine.rng);
    setDraftMap(node);
    AudioFX.playLootBeam(5);
    setShopTicker(outcome);
    setShopTick((t) => t + 1);
  };

  // Shop & Forge Handlers
  const handleReroll = () => {
    const engine = engineRef.current;
    if (!engine) return;
    AudioFX.init();
    const res = commitShopRoll(engine.shop, false);
    if (!res.ok) {
      setShopTicker(res.reason || 'Cannot reroll');
      return;
    }
    setRollState('SUSPENSE');
    suspenseTimerRef.current = window.setTimeout(() => {
      settleShopRoll(engine.shop, res.newSlots);
      setRollState('IDLE');
      setShopTicker('Refreshed.');
      setShopTick((t) => t + 1);
    }, 120);
  };

  const handleBuySlot = (idx: number) => {
    const engine = engineRef.current;
    if (!engine) return;
    const res = buyShopSlot(engine.shop, idx);
    if (!res.ok) {
      setShopTicker(res.reason || 'Purchase failed');
      return;
    }
    if (res.merged.length > 0) {
      const m = res.merged[res.merged.length - 1];
      AudioFX.playMerge(m.newTier, engine.shop.mergesCount);
      setShopTicker(`Merged ${WEAPON_DEFS[m.id].name} -> ${m.newTier}*`);
    } else {
      AudioFX.playCoin(1);
      setShopTicker(`Bought ${WEAPON_DEFS[res.boughtId!].name}`);
    }
    setShopTick((t) => t + 1);
  };

  const handleBanishSlot = (idx: number) => {
    const engine = engineRef.current;
    if (!engine) return;
    const res = banishShopSlot(engine.shop, idx);
    if (res.ok) {
      setShopTicker(`Banished ${res.banishedName}`);
      setShopTick((t) => t + 1);
    }
  };

  const handleSellWeapon = (uid: number) => {
    const engine = engineRef.current;
    if (!engine) return;
    const res = sellOwnedWeapon(engine.shop, uid);
    if (!res.ok) {
      setShopTicker(res.reason || 'Cannot sell');
      return;
    }
    AudioFX.playCoin(0);
    setShopTicker(`Sold +${res.refund}g`);
    setShopTick((t) => t + 1);
  };

  const handleOpenCache = () => {
    const engine = engineRef.current;
    if (!engine) return;
    const res = openCacheImmediate(engine.shop, engine.wave);
    if (res.ok) {
      AudioFX.playLootBeam(4);
      setShopTicker(res.rewardText);
      setShopTick((t) => t + 1);
    }
  };

  const handleSelectRelic = (relicId: string) => {
    const engine = engineRef.current;
    if (!engine) return;
    const chosen = selectOfferedRelic(engine.shop, relicId);
    if (chosen) {
      AudioFX.playLootBeam(4);
      setShopTicker(`Relic: ${chosen.name}`);
      setShopTick((t) => t + 1);
    }
  };

  const handleCollectAllDrops = () => {
    const engine = engineRef.current;
    if (!engine) return;
    const res = collectAllDropsToForge(engine.forge);
    if (res.goldGain > 0) {
      const g = Math.max(1, Math.round(res.goldGain / 10));
      engine.shop.gold += g;
      engine.totalGoldEarned += g;
    }
    AudioFX.playCoin(3);
    setShopTicker(`Collected ${res.storedCount}`);
    setShopTick((t) => t + 1);
  };

  const handleClickMergeSlot = (idx: number) => {
    const engine = engineRef.current;
    if (!engine) return;
    const fg = engine.forge;
    const clicked = fg.mergeGrid[idx];

    if (fg.selectedSlot === null) {
      if (!clicked) return;
      fg.selectedSlot = idx;
      setShopTick((t) => t + 1);
      return;
    }
    if (fg.selectedSlot === idx) {
      fg.selectedSlot = null;
      setShopTick((t) => t + 1);
      return;
    }
    const prev = fg.mergeGrid[fg.selectedSlot];
    if (!clicked && prev) {
      fg.mergeGrid[idx] = prev;
      fg.mergeGrid[fg.selectedSlot] = null;
      fg.selectedSlot = idx;
      AudioFX.playCoin(0);
      setShopTick((t) => t + 1);
      return;
    }
    if (prev && clicked && prev.tier === clicked.tier && prev.tier < 7) {
      const res = performForgeMerge(fg, fg.selectedSlot, idx);
      fg.selectedSlot = null;
      if (res.ok && res.mergedItem) {
        AudioFX.playMerge(res.newTier, fg.mergeCombo);
        setShopTicker(`Merged T${res.newTier} ${res.mergedItem.name}`);
      }
      setShopTick((t) => t + 1);
    } else {
      fg.selectedSlot = clicked ? idx : null;
      setShopTick((t) => t + 1);
    }
  };

  const handleAutoMerge = () => {
    const engine = engineRef.current;
    if (!engine) return;
    const res = autoMergeForgeAll(engine.forge);
    if (res.length > 0) {
      const top = res[res.length - 1];
      AudioFX.playMerge(top.newTier, res.length);
      setShopTicker(`Merged ${res.length}x -> T${top.newTier}`);
    } else {
      setShopTicker('No pairs');
    }
    setShopTick((t) => t + 1);
  };

  const handleVaalCorrupt = () => {
    const engine = engineRef.current;
    if (!engine || engine.forge.selectedSlot === null) return;
    const noBrick = engine.shop.relics.some((r) => r.id === 'vaal_blessing');
    const out = vaalCorruptSlot(engine.forge, engine.forge.selectedSlot, noBrick);
    if (out.result === 'NONE') {
      setShopTicker(out.reason);
    } else if (out.result === 'BRICK') {
      AudioFX.playVaal(true);
      setShopTicker(`Bricked -> +${out.shardRescue}S`);
    } else if (out.result === 'UPGRADE') {
      AudioFX.playLootBeam(out.item.tier);
      setShopTicker(`Vaal +1 -> T${out.item.tier}`);
    } else {
      AudioFX.playVaal(false);
      setShopTicker(`Vaal Implicit: ${out.item.name}`);
    }
    setShopTick((t) => t + 1);
  };

  const handleSellForgeSlot = () => {
    const engine = engineRef.current;
    if (!engine || engine.forge.selectedSlot === null) return;
    const res = sellForgeSlot(engine.forge, engine.forge.selectedSlot);
    if (res.ok) {
      engine.shop.gold += res.goldGain;
      engine.totalGoldEarned += res.goldGain;
      AudioFX.playCoin(2);
      setShopTicker(`Sold +${res.goldGain}g`);
      setShopTick((t) => t + 1);
    }
  };

  const handleSalvageLowTiers = () => {
    const engine = engineRef.current;
    if (!engine) return;
    const res = salvageLowTiersForge(engine.forge);
    if (res.shardGain > 0) {
      engine.shop.gold += res.goldGain;
      AudioFX.playCoin(3);
      setShopTicker(`Salvaged +${res.shardGain}S +${res.goldGain}g`);
    } else {
      setShopTicker('No T1-T2');
    }
    setShopTick((t) => t + 1);
  };

  const handleBuyVaalOrb = () => {
    const engine = engineRef.current;
    if (!engine || engine.forge.shards < 12) return;
    engine.forge.shards -= 12;
    engine.forge.vaalOrbs += 1;
    AudioFX.playCoin(1);
    setShopTicker('+1 Vaal Orb');
    setShopTick((t) => t + 1);
  };

  const handleNextWave = () => {
    const engine = engineRef.current;
    if (!engine) return;
    setOpenedHideoutFromArena(false);
    engine.setupWave(draftMap.tier, draftMap);
    setHud(makeHudSnapshot(engine, gameModeRef.current));
    syncBodyState('playing');
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    rendererRef.current?.getDomElement().focus();
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#0B0F17] flex items-center justify-center">
      <div
        ref={viewportRef}
        onContextMenu={(e) => e.preventDefault()}
        onMouseMove={(e) => {
          lastMouseClientRef.current = { x: e.clientX, y: e.clientY };
        }}
        onMouseDown={(e) => {
          if (gameStateRef.current !== 'playing' || levelChoices) return;
          AudioFX.init();
          lastMouseClientRef.current = { x: e.clientX, y: e.clientY };
          const aim = getAimWorld();
          if (e.button === 2) {
            engineRef.current?.castElementalTool(aim.x, aim.y);
          } else if (e.button === 0) {
            mouseDownRef.current = true;
            engineRef.current?.handlePrimaryPress(aim.x, aim.y);
          }
        }}
        onMouseUp={(e) => {
          if (e.button === 0) {
            mouseDownRef.current = false;
            lastMouseClientRef.current = { x: e.clientX, y: e.clientY };
            const aim = getAimWorld();
            engineRef.current?.handlePrimaryRelease(aim.x, aim.y);
          }
        }}
        onMouseLeave={() => {
          if (mouseDownRef.current) {
            mouseDownRef.current = false;
            const aim = getAimWorld();
            engineRef.current?.handlePrimaryRelease(aim.x, aim.y);
          }
        }}
        className="relative w-full h-full max-w-[1320px] max-h-[840px] border border-slate-800 outline-none cursor-crosshair overflow-hidden"
      />

      {gameState === 'playing' && (
        <PlayingHud
          hud={hud}
          audioEnabled={audioEnabled}
          sandbox={{
            open: labOpen,
            godMode,
            timeScale,
            simPaused,
            dummyArmor: engineRef.current?.dummyConfig.armor ?? false,
            dummyShield: engineRef.current?.dummyConfig.shield ?? false,
            dummyWeakness: engineRef.current?.dummyConfig.weakness ?? 'NONE',
            onToggleOpen: () => setLabOpen((v) => !v),
            onToggleGod: handleToggleGod,
            onSetTimeScale: setTimeScale,
            onToggleSimPause: () => setSimPaused((v) => !v),
            onStepFrame: handleStepFrame,
            onSpawnEnemy: handleSpawnEnemy,
            onClearEnemies: handleClearEnemies,
            onPaintFloor: handlePaintFloor,
            onHeal: handleHeal,
            onGrantResources: handleGrantResources,
            onGiveWeapon: handleGiveWeapon,
            onDropEgg: handleDropEgg,
            onTriggerDraft: handleTriggerDraft,
            onToggleDummyArmor: handleToggleDummyArmor,
            onToggleDummyShield: handleToggleDummyShield,
            onCycleDummyWeakness: handleCycleDummyWeakness,
            onSpawnDummySwarm: handleSpawnDummySwarm,
            onResetRange: handleResetRange,
            onResetMetrics: handleResetMetrics,
          }}
          onSelectTool={(tool: ElemTool) => {
            if (engineRef.current) {
              const aim = getAimWorld();
              engineRef.current.activeElemTool = tool;
              engineRef.current.castElementalTool(aim.x, aim.y);
              setHud(makeHudSnapshot(engineRef.current, gameModeRef.current, cameraPresetRef.current));
            }
          }}
          onCycleArm={() => {
            if (engineRef.current) {
              engineRef.current.cyclePlayerArm();
              setHud(makeHudSnapshot(engineRef.current, gameModeRef.current, cameraPresetRef.current));
              rendererRef.current?.getDomElement().focus();
            }
          }}
          onTriggerDash={() => {
            const keys = keysPressedRef.current;
            const ix = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
            const iy = (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0);
            engineRef.current?.triggerDash(ix, iy);
          }}
          onTriggerBurst={() => engineRef.current?.triggerSquadBurst()}
          onTriggerSnare={() => {
            engineRef.current?.triggerSnare();
            if (engineRef.current) setHud(makeHudSnapshot(engineRef.current, gameModeRef.current, cameraPresetRef.current));
          }}
          onTriggerJump={() => {
            engineRef.current?.triggerJump();
            if (engineRef.current) setHud(makeHudSnapshot(engineRef.current, gameModeRef.current, cameraPresetRef.current));
            rendererRef.current?.getDomElement().focus();
          }}
          onDeployAnchor={() => {
            if (engineRef.current) {
              const aim = getAimWorld();
              engineRef.current.deployComboAnchor(aim.x, aim.y);
              setHud(makeHudSnapshot(engineRef.current, gameModeRef.current, cameraPresetRef.current));
              rendererRef.current?.getDomElement().focus();
            }
          }}
          onCycleCamera={handleCycleCamera}
          onExtractPortal={() => engineRef.current?.extractNow()}
          onOpenLauncher={() => openLauncher('library')}
          onOpenMenu={pauseGame}
          onOpenHideout={() => enterHideout(true)}
          onToggleMute={toggleAudio}
          onRestart={() => startNewRun()}
        />
      )}

      {gameState === 'playing' && levelChoices && engineRef.current && (
        <LevelDraftModal
          level={engineRef.current.level}
          choices={levelChoices}
          onPick={(id) => {
            engineRef.current?.applyLevelDraft(id);
            setLevelChoices(null);
            if (engineRef.current) setHud(makeHudSnapshot(engineRef.current, gameModeRef.current, cameraPresetRef.current));
            AudioFX.playCoin(2);
            rendererRef.current?.getDomElement().focus();
          }}
        />
      )}

      {gameState === 'shop' && engineRef.current && (
        <ShopForgeOverlay
          engine={engineRef.current}
          draftMap={draftMap}
          rollState={rollState}
          ticker={shopTicker}
          canResumeArena={openedHideoutFromArena}
          onResumeArena={resumeGame}
          onSelectTier={handleSelectTier}
          onAlchMap={handleAlchMap}
          onCorruptMap={handleCorruptMap}
          onHatchEgg={handleHatchEgg}
          onSetMount={handleSetMount}
          onToggleAlly={handleToggleAlly}
          onBreedPets={handleBreedPets}
          onVaalMutatePet={handleVaalMutatePet}
          onReleasePet={handleReleasePet}
          onReroll={handleReroll}
          onBuySlot={handleBuySlot}
          onBanishSlot={handleBanishSlot}
          onSellWeapon={handleSellWeapon}
          onOpenCache={handleOpenCache}
          onSelectRelic={handleSelectRelic}
          onCollectAllDrops={handleCollectAllDrops}
          onClickMergeSlot={handleClickMergeSlot}
          onAutoMerge={handleAutoMerge}
          onVaalCorrupt={handleVaalCorrupt}
          onSellForgeSlot={handleSellForgeSlot}
          onSalvageLowTiers={handleSalvageLowTiers}
          onBuyVaalOrb={handleBuyVaalOrb}
          onNextWave={() => {
            const engine = engineRef.current;
            if (!engine) return;
            setOpenedHideoutFromArena(false);
            engine.setupWave(draftMap.tier, draftMap);
            setHud(makeHudSnapshot(engine, gameModeRef.current, cameraPresetRef.current));
            syncBodyState('playing');
            if (document.activeElement instanceof HTMLElement) {
              document.activeElement.blur();
            }
            rendererRef.current?.getDomElement().focus();
          }}
        />
      )}

      {gameState === 'paused' && engineRef.current && (
        <MenuModal
          currentMode={gameMode}
          highestTier={engineRef.current.highestTier}
          savedPetsCount={engineRef.current.kennel.pets.length}
          savedEggsCount={engineRef.current.kennel.eggs.length}
          audioEnabled={audioEnabled}
          labOpen={labOpen}
          neonVfx={neonVfx}
          showDamageText={showDamageText}
          combatLog={engineRef.current.combatLog}
          rollingDps={engineRef.current.getRollingDps(5)}
          peakHit={engineRef.current.peakHit}
          reactionsTotal={engineRef.current.reactionCounts.total}
          reactionBreakdown={engineRef.current.reactionCounts}
          metaUpgrades={engineRef.current.metaUpgrades}
          bankedShards={engineRef.current.forge.shards}
          onUpgradeDash={handleUpgradeDash}
          onUpgradeStartTier={handleUpgradeStartTier}
          onUpgradeHaste={handleUpgradeHaste}
          onResume={resumeGame}
          onOpenLauncher={() => openLauncher('library')}
          onSelectMode={(mode) => startNewRun(mode)}
          onOpenHideout={() => enterHideout(true)}
          onUnlockAllTiers={() => {
            if (!engineRef.current) return;
            engineRef.current.highestTier = 10;
            engineRef.current.persistMeta();
            setShopTick((t) => t + 1);
          }}
          onResetMeta={() => {
            clearKennelProgress();
            const freshMeta = clearMetaUpgrades();
            if (engineRef.current) {
              engineRef.current.kennel = createInitialKennel(engineRef.current.rng);
              engineRef.current.highestTier = 1;
              engineRef.current.metaUpgrades = freshMeta;
              engineRef.current.forge.shards = 0;
              engineRef.current.applyMetaUpgrades();
            }
            startNewRun(gameModeRef.current);
          }}
          onToggleLab={() => {
            setLabOpen((v) => !v);
            resumeGame();
          }}
          onToggleAudio={toggleAudio}
          onToggleNeonVfx={() => setNeonVfx((v) => !v)}
          onToggleDamageText={() => setShowDamageText((v) => !v)}
          onResetMetrics={handleResetMetrics}
          onClearCombatLog={() => {
            engineRef.current?.clearCombatLog();
            setShopTick((t) => t + 1);
          }}
          onRestart={() => startNewRun()}
        />
      )}

      {gameState === 'launcher' && engineRef.current && (
        <LauncherShell
          destination={launcherDest}
          hasActiveSession={hasActiveSession}
          activeGameTitle={activeGameTitle}
          games={launcherGames}
          libraryFilter={libraryFilter}
          workshopDraft={workshopDraft}
          perf={(() => {
            const eng = engineRef.current!;
            const rStats = rendererRef.current?.getPerfStats() ?? {
              frameMs: 16.7,
              fps: 60,
              isSoftwareGl: false,
              drawCalls: 0,
              triangles: 0,
            };
            const snap: DeveloperPerfSnapshot = {
              ...rStats,
              enemies: eng.enemies.length,
              projectiles: eng.projectiles.length,
              pickups: eng.pickups.length,
              floorCells: eng.floor.cells.size,
              anchors: eng.comboAnchors.length,
              steamClouds: eng.steamClouds.length,
              rollingDps: eng.getRollingDps(5),
              peakHit: eng.peakHit,
              reactionsTotal: eng.reactionCounts.total,
              highestTier: eng.highestTier,
              bankedShards: eng.forge.shards,
              petsCount: eng.kennel.pets.length,
              eggsCount: eng.kennel.eggs.length,
              combatLog: eng.combatLog,
            };
            return snap;
          })()}
          neonVfx={neonVfx}
          showDamageText={showDamageText}
          audioEnabled={audioEnabled}
          godMode={godMode}
          simPaused={simPaused}
          timeScale={timeScale}
          cameraPreset={cameraPresetRef.current}
          onChangeDestination={setLauncherDest}
          onChangeLibraryFilter={setLibraryFilter}
          onResumeSession={resumeGame}
          onLaunchGame={launchEntry}
          onToggleFavorite={(id) =>
            setLauncherGames((prev) =>
              prev.map((g) => (g.id === id ? { ...g, favorite: !g.favorite } : g))
            )
          }
          onToggleArchive={(id) =>
            setLauncherGames((prev) =>
              prev.map((g) =>
                g.id === id
                  ? { ...g, status: g.status === 'archived' ? 'experiment' : 'archived' }
                  : g
              )
            )
          }
          onDeleteGame={(id) =>
            setLauncherGames((prev) => prev.filter((g) => g.id !== id))
          }
          onOpenInWorkshop={(entry) => {
            setWorkshopDraft({ ...entry, config: { ...entry.config } });
            setLauncherDest('workshop');
          }}
          onCreateNewInWorkshop={() => {
            setWorkshopDraft({
              id: `custom_${Date.now()}`,
              title: 'Untitled Mech Game',
              subtitle: 'Custom mechanic mix',
              status: 'in_development',
              favorite: false,
              lastPlayedAt: null,
              builtIn: false,
              config: {
                baseStage: 'blank',
                heistTrack: false,
                floorAlchemy: true,
                comboAnchors: true,
                verticality3d: true,
                petSwarm: true,
                obstaclesPlayground: false,
                startingGold: 15,
                startingWeapons: 1,
                timeScale: 1,
                skinPreset: 'chassis_amber',
                cameraPreset: 'iso',
              },
            });
            setLauncherDest('workshop');
          }}
          onUpdateWorkshopDraft={setWorkshopDraft}
          onSaveWorkshopGame={(asNew) => {
            const alreadyExists = launcherGames.some((g) => g.id === workshopDraft.id);
            if (!asNew && alreadyExists) {
              setLauncherGames((prev) =>
                prev.map((g) =>
                  g.id === workshopDraft.id
                    ? { ...workshopDraft, config: { ...workshopDraft.config } }
                    : g
                )
              );
            } else {
              const newEntry: LauncherGameEntry = {
                ...workshopDraft,
                id: `custom_${Date.now()}`,
                title:
                  asNew && alreadyExists
                    ? `${workshopDraft.title} Copy`
                    : workshopDraft.title || 'Untitled Game',
                builtIn: false,
                lastPlayedAt: null,
                config: { ...workshopDraft.config },
              };
              setWorkshopDraft(newEntry);
              setLauncherGames((prev) => [newEntry, ...prev]);
            }
            setLauncherDest('library');
          }}
          onLaunchWorkshopPlaytest={() => launchEntry(workshopDraft)}
          onToggleNeonVfx={() => setNeonVfx((v) => !v)}
          onToggleDamageText={() => setShowDamageText((v) => !v)}
          onToggleAudio={toggleAudio}
          onCycleCamera={() => {
            handleCycleCamera();
            setShopTick((t) => t + 1);
          }}
          onToggleGod={handleToggleGod}
          onToggleSimPause={() => setSimPaused((v) => !v)}
          onSetTimeScale={setTimeScale}
          onStepFrame={handleStepFrame}
          onSpawnEnemy={handleSpawnEnemy}
          onSpawnDummySwarm={handleSpawnDummySwarm}
          onPaintFloor={handlePaintFloor}
          onClearEnemies={handleClearEnemies}
          onGiveWeapon={handleGiveWeapon}
          onDropEgg={handleDropEgg}
          onTriggerDraft={() => {
            handleTriggerDraft();
            resumeGame();
          }}
          onOpenHideout={() => enterHideout(true)}
          onUnlockAllTiers={() => {
            if (!engineRef.current) return;
            engineRef.current.highestTier = 10;
            engineRef.current.persistMeta();
            setShopTick((t) => t + 1);
          }}
          onResetMeta={() => {
            clearKennelProgress();
            const freshMeta = clearMetaUpgrades();
            if (engineRef.current) {
              engineRef.current.kennel = createInitialKennel(engineRef.current.rng);
              engineRef.current.highestTier = 1;
              engineRef.current.metaUpgrades = freshMeta;
              engineRef.current.forge.shards = 0;
              engineRef.current.applyMetaUpgrades();
            }
            setShopTick((t) => t + 1);
          }}
          onResetLibrary={() => setLauncherGames(cloneDefaultGames())}
          onClearCombatLog={() => {
            engineRef.current?.clearCombatLog();
            setShopTick((t) => t + 1);
          }}
          onResetMetrics={handleResetMetrics}
        />
      )}

      {gameState === 'gameover' && summary && (
        <GameOverModal summary={summary} onPlayAgain={() => startNewRun()} />
      )}
    </div>
  );
}
