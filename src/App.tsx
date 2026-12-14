import { useCallback, useEffect, useRef, useState } from 'react';
import { LevelDraftModal } from './components/LevelDraftModal';
import { GameOverModal, PauseModal, RunSummarySnapshot, StudioGuideModal } from './components/Modals';
import { HudSnapshot, PlayingHud } from './components/PlayingHud';
import { ShopForgeOverlay } from './components/ShopForgeOverlay';
import { TitleScreen } from './components/TitleScreen';
import { AtlasMapNode, alchOrChaosMap, generateAtlasMap, vaalCorruptMap } from './game/atlas';
import { AudioFX } from './game/audio';
import { CONFIG, ElemTool, LevelDraftDef, WEAPON_DEFS } from './game/data';
import { CasinoArenaEngine } from './game/engine';
import {
  autoMergeForgeAll,
  collectAllDropsToForge,
  performForgeMerge,
  salvageLowTiersForge,
  sellForgeSlot,
  vaalCorruptSlot,
} from './game/forge';
import {
  breedPets,
  getActiveSquadPets,
  getUnlockedUnions,
  hatchEgg,
  vaalMutatePet,
} from './game/pets';
import { renderArenaFrame } from './game/renderer';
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

type AppGameState = 'title' | 'playing' | 'shop' | 'paused' | 'gameover';

function readAutostartParam(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('autostart') === '1';
}

function makeHudSnapshot(engine: CasinoArenaEngine): HudSnapshot {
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
    burstCd: engine.player.burstCd,
    snareCd: engine.player.snareCd,
    weaponsCount: engine.shop.weapons.length,
    relicsCount: engine.shop.relics.length,
    petsCount: (squad.mount ? 1 : 0) + squad.allies.length,
    unionsCount: getUnlockedUnions(engine.kennel).length,
    bossSpawned: engine.bossSpawnedForWave,
    bossDefeated: engine.bossDefeated,
    streak: engine.collectionStreak,
    streakMult: Number(engine.getStreakDamageMult().toFixed(2)),
  };
}

export default function App() {
  const initialAutostart = readAutostartParam();
  const [gameState, setGameState] = useState<AppGameState>(initialAutostart ? 'playing' : 'title');
  const [showGuide, setShowGuide] = useState(false);
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [rollState, setRollState] = useState<RollState>('IDLE');
  const [shopTicker, setShopTicker] = useState(
    'Breed pets, splice mutations, craft your next Atlas Map, or gamble a Vaal Orb.'
  );
  const [, setShopTick] = useState(0);
  const [summary, setSummary] = useState<RunSummarySnapshot | null>(null);
  const [levelChoices, setLevelChoices] = useState<LevelDraftDef[] | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const gameStateRef = useRef<AppGameState>(initialAutostart ? 'playing' : 'title');
  const showGuideRef = useRef(false);
  const keysPressedRef = useRef<Set<string>>(new Set());
  const mouseDownRef = useRef(false);
  const aimCanvasRef = useRef<{ x: number; y: number }>({
    x: CONFIG.ARENA_WIDTH / 2 + 90,
    y: CONFIG.ARENA_HEIGHT / 2,
  });
  const suspenseTimerRef = useRef<number | null>(null);

  const engineRef = useRef<CasinoArenaEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new CasinoArenaEngine(Date.now() & 0xffffff, {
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
  }

  const [draftMap, setDraftMap] = useState<AtlasMapNode>(() =>
    generateAtlasMap(Math.min(10, engineRef.current!.highestTier), engineRef.current!.rng)
  );
  const [hud, setHud] = useState<HudSnapshot>(() => makeHudSnapshot(engineRef.current!));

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
    showGuideRef.current = showGuide;
  }, [showGuide]);

  const enterHideout = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    keysPressedRef.current.clear();
    mouseDownRef.current = false;
    setLevelChoices(null);

    offerWaveRelics(engine.shop);
    const roll = commitShopRoll(engine.shop, true);
    if (roll.ok) {
      settleShopRoll(engine.shop, roll.newSlots);
    }
    const nextTier = Math.min(10, engine.highestTier);
    setDraftMap(generateAtlasMap(nextTier, engine.rng));
    setRollState('IDLE');
    setShopTicker(
      `Extracted from ${engine.currentMap.name}! Craft Atlas Tier ${nextTier}, hatch/breed pets, or Vaal your loot.`
    );
    setShopTick((t) => t + 1);
    syncBodyState('shop');
    AudioFX.playMerge(3, 1);
  }, [syncBodyState]);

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
    engine.callbacks.onWaveClear = enterHideout;
    engine.callbacks.onGameOver = handleGameOver;
    engine.callbacks.onLevelDraft = handleLevelDraft;
  }, [enterHideout, handleGameOver, handleLevelDraft]);

  const startNewRun = useCallback(() => {
    if (suspenseTimerRef.current) {
      window.clearTimeout(suspenseTimerRef.current);
      suspenseTimerRef.current = null;
    }
    AudioFX.init();
    const prevKennel = engineRef.current?.kennel;
    const prevTier = engineRef.current?.highestTier ?? 1;
    const fresh = new CasinoArenaEngine(
      (Date.now() ^ 0x9e3779b9) >>> 0,
      {
        onWaveClear: enterHideout,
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
    engineRef.current = fresh;
    keysPressedRef.current.clear();
    mouseDownRef.current = false;
    setLevelChoices(null);
    setSummary(null);
    setRollState('IDLE');
    setShowGuide(false);
    setDraftMap(generateAtlasMap(1, fresh.rng));
    setHud(makeHudSnapshot(fresh));
    syncBodyState('playing');
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    canvasRef.current?.focus();
  }, [enterHideout, handleGameOver, handleLevelDraft, syncBodyState]);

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
    if (gameStateRef.current === 'paused') {
      keysPressedRef.current.clear();
      mouseDownRef.current = false;
      syncBodyState('playing');
      canvasRef.current?.focus();
    }
  }, [syncBodyState]);

  const screenToCanvas = useCallback((clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: CONFIG.ARENA_WIDTH / 2, y: CONFIG.ARENA_HEIGHT / 2 };
    const rect = canvas.getBoundingClientRect();
    const sx = CONFIG.ARENA_WIDTH / Math.max(1, rect.width);
    const sy = CONFIG.ARENA_HEIGHT / Math.max(1, rect.height);
    return {
      x: (clientX - rect.left) * sx,
      y: (clientY - rect.top) * sy,
    };
  }, []);

  const getAimWorld = useCallback(() => {
    const engine = engineRef.current;
    const c = aimCanvasRef.current;
    if (!engine) return { x: c.x, y: c.y };
    return {
      x: c.x + (engine.player.x - engine.width / 2),
      y: c.y + (engine.player.y - engine.height / 2),
    };
  }, []);

  useEffect(() => {
    const clearInputs = () => {
      keysPressedRef.current.clear();
      mouseDownRef.current = false;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const code = e.code;
      const state = gameStateRef.current;

      if (showGuideRef.current) {
        if (code === 'Escape') setShowGuide(false);
        return;
      }

      if (state === 'title') {
        if (code === 'Enter' || code === 'Space') {
          e.preventDefault();
          startNewRun();
        }
        return;
      }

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
        if (code === 'Digit1' && !e.repeat) {
          const aim = getAimWorld();
          engineRef.current!.activeElemTool = 'water';
          engineRef.current!.castElementalTool(aim.x, aim.y);
          setHud(makeHudSnapshot(engineRef.current!));
        } else if (code === 'Digit2' && !e.repeat) {
          const aim = getAimWorld();
          engineRef.current!.activeElemTool = 'oil';
          engineRef.current!.castElementalTool(aim.x, aim.y);
          setHud(makeHudSnapshot(engineRef.current!));
        } else if (code === 'Digit3' && !e.repeat) {
          const aim = getAimWorld();
          engineRef.current!.activeElemTool = 'fire';
          engineRef.current!.castElementalTool(aim.x, aim.y);
          setHud(makeHudSnapshot(engineRef.current!));
        } else if (code === 'Digit4' && !e.repeat) {
          const aim = getAimWorld();
          engineRef.current!.activeElemTool = 'shock';
          engineRef.current!.castElementalTool(aim.x, aim.y);
          setHud(makeHudSnapshot(engineRef.current!));
        } else if (code === 'KeyQ' && !e.repeat) {
          const aim = getAimWorld();
          engineRef.current?.castElementalTool(aim.x, aim.y);
          if (engineRef.current) setHud(makeHudSnapshot(engineRef.current));
        } else if ((code === 'KeyC' || code === 'Tab') && !e.repeat) {
          e.preventDefault();
          engineRef.current?.cyclePlayerArm();
          if (engineRef.current) setHud(makeHudSnapshot(engineRef.current));
        } else if (code === 'KeyJ') {
          const aim = getAimWorld();
          engineRef.current?.firePlayerPrimary(aim.x, aim.y, { forceCharged: e.shiftKey });
        } else if (code === 'Space' && !e.repeat) {
          e.preventDefault();
          const keys = keysPressedRef.current;
          const ix = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
          const iy = (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0);
          engineRef.current?.triggerDash(ix, iy);
        } else if (code === 'KeyF' && !e.repeat) {
          engineRef.current?.triggerSquadBurst();
        } else if (code === 'KeyE' && !e.repeat) {
          engineRef.current?.triggerSnare();
          if (engineRef.current) setHud(makeHudSnapshot(engineRef.current));
        }
        keysPressedRef.current.add(code);
      } else if (state === 'paused') {
        if ((code === 'Escape' || code === 'KeyP') && !e.repeat) {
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
  }, [getAimWorld, pauseGame, resumeGame, startNewRun, toggleAudio]);

  useEffect(() => {
    if (gameState !== 'playing' && gameState !== 'title') {
      const engine = engineRef.current;
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (engine && ctx) {
        renderArenaFrame(ctx, engine, null, false);
      }
      return;
    }

    let rafId = 0;
    let lastTime = performance.now();
    let hudSyncAccum = 0;
    let lastSig = '';

    const frame = (now: number) => {
      const rawDt = Math.max(0.001, (now - lastTime) / 1000);
      lastTime = now;

      const engine = engineRef.current;
      const canvas = canvasRef.current;
      const state = gameStateRef.current;

      if (engine && canvas) {
        const ctx = canvas.getContext('2d');
        if (state === 'playing') {
          const keys = keysPressedRef.current;
          const ix = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
          const iy = (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0);
          const aim = getAimWorld();
          engine.step(rawDt, {
            x: ix,
            y: iy,
            aimX: aim.x,
            aimY: aim.y,
            firing: mouseDownRef.current,
          });

          hudSyncAccum += rawDt;
          if (hudSyncAccum >= 0.25) {
            hudSyncAccum = 0;
            const sig = `${Math.round(engine.player.hp)}|${engine.quota}|${engine.xp}|${engine.shop.gold}|${engine.forge.shards}|${engine.kennel.eggs.length}|${Math.ceil(engine.waveTimer)}|${engine.activeArm}|${engine.activeElemTool}|${Math.ceil(engine.player.dashCd)}|${Math.ceil(engine.player.burstCd)}|${Math.ceil(engine.player.snareCd)}|${engine.bossSpawnedForWave}|${engine.bossDefeated}|${Math.round(engine.getStreakDamageMult() * 10)}`;
            if (sig !== lastSig) {
              lastSig = sig;
              setHud(makeHudSnapshot(engine));
            }
          }
        } else if (state === 'title') {
          engine.elapsed += Math.min(rawDt, 0.05);
        }

        if (ctx) {
          renderArenaFrame(ctx, engine, state === 'playing' ? getAimWorld() : null, state === 'title');
        }
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [gameState, getAimWorld]);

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
      setShopTicker(`Hatched ${pet.name}! ${pet.mutations.length > 0 ? 'With Mutant Gene!' : ''}`);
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
    setShopTicker('Updated Active Mount.');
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
      setShopTicker('Ally Squad full (max 3 Allies + 1 Mount). Undeploy one first.');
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
      setShopTicker(`Spliced ${res.egg.name}! Hatch it in the Egg Hatchery.`);
      setShopTick((t) => t + 1);
    } else {
      setShopTicker(res.reason || 'Breeding failed.');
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
    setShopTicker('Released pet to wild (+4 Shards).');
    setShopTick((t) => t + 1);
  };

  // Atlas Map Device Handlers
  const handleSelectTier = (tier: number) => {
    const engine = engineRef.current;
    if (!engine || tier > engine.highestTier) return;
    setDraftMap(generateAtlasMap(tier, engine.rng));
    AudioFX.playCoin(0);
    setShopTicker(`Slotted Tier ${tier} Atlas Sector.`);
  };

  const handleAlchMap = () => {
    const engine = engineRef.current;
    if (!engine || engine.forge.shards < 6 || draftMap.corrupted) return;
    engine.forge.shards -= 6;
    const rolled = alchOrChaosMap(draftMap, engine.rng);
    setDraftMap(rolled);
    AudioFX.playMerge(3, 1);
    setShopTicker(`Crafted ${rolled.name} (+${Math.round((rolled.iiqMult - 1) * 100)}% IIQ)!`);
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
    AudioFX.tone(280, 0.08, 'sine', 0.07);
    suspenseTimerRef.current = window.setTimeout(() => {
      settleShopRoll(engine.shop, res.newSlots);
      setRollState('IDLE');
      AudioFX.tone(420, 0.1, 'triangle', 0.08);
      setShopTicker(res.loadedDiceFree ? 'Loaded Dice proc! Free high-tier roll!' : 'Shop refreshed.');
      setShopTick((t) => t + 1);
    }, 240);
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
      setShopTicker(`MERGE! Upgraded ${WEAPON_DEFS[m.id].name} to ${m.newTier}★!`);
    } else {
      AudioFX.playCoin(1);
      setShopTicker(`Equipped ${WEAPON_DEFS[res.boughtId!].name}.`);
    }
    setShopTick((t) => t + 1);
  };

  const handleBanishSlot = (idx: number) => {
    const engine = engineRef.current;
    if (!engine) return;
    const res = banishShopSlot(engine.shop, idx);
    if (res.ok) {
      AudioFX.tone(180, 0.14, 'sawtooth', 0.07);
      setShopTicker(`Banished ${res.banishedName} from the shop pool.`);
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
    setShopTicker(`Sold weapon for +${res.refund}g.`);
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
      setShopTicker(`Relic Bound: ${chosen.name} (${chosen.inspiration})`);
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
    setShopTicker(`Collected ${res.storedCount} items to Forge Tray.`);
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
        setShopTicker(`Merged into T${res.newTier} ${res.mergedItem.name}!`);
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
      setShopTicker(`Auto-merged ${res.length} pair(s) up to T${top.newTier} ${top.item.name}!`);
    } else {
      setShopTicker('No matching pairs in Forge Tray to merge.');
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
      setShopTicker(`Vaal Orb bricked ${out.itemName} -> +${out.shardRescue} Shards salvaged.`);
    } else if (out.result === 'UPGRADE') {
      AudioFX.playLootBeam(out.item.tier);
      setShopTicker(`VAAL ASCENSION! +1 Tier -> T${out.item.tier} ${out.item.name}!`);
    } else {
      AudioFX.playVaal(false);
      setShopTicker(`VAAL IMPLICIT! ${out.item.name} value surged!`);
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
      setShopTicker(`Cashed in ${res.itemName} for +${res.goldGain} Gold!`);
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
      setShopTicker(`Salvaged T1–T2 items for +${res.shardGain} Shards & +${res.goldGain}g.`);
    } else {
      setShopTicker('No T1–T2 items in Forge Tray.');
    }
    setShopTick((t) => t + 1);
  };

  const handleBuyVaalOrb = () => {
    const engine = engineRef.current;
    if (!engine || engine.forge.shards < 12) return;
    engine.forge.shards -= 12;
    engine.forge.vaalOrbs += 1;
    AudioFX.playCoin(1);
    setShopTicker('Crafted +1 Vaal Orb from 12 Shards.');
    setShopTick((t) => t + 1);
  };

  const handleNextWave = () => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setupWave(draftMap.tier, draftMap);
    setHud(makeHudSnapshot(engine));
    syncBodyState('playing');
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    canvasRef.current?.focus();
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#0B0F17] flex items-center justify-center">
      <div className="relative w-full h-full flex items-center justify-center p-2 md:p-4">
        <canvas
          ref={canvasRef}
          data-testid="arena-canvas"
          tabIndex={0}
          width={CONFIG.ARENA_WIDTH}
          height={CONFIG.ARENA_HEIGHT}
          onContextMenu={(e) => e.preventDefault()}
          onMouseMove={(e) => {
            aimCanvasRef.current = screenToCanvas(e.clientX, e.clientY);
          }}
          onMouseDown={(e) => {
            if (gameStateRef.current !== 'playing' || levelChoices) return;
            AudioFX.init();
            aimCanvasRef.current = screenToCanvas(e.clientX, e.clientY);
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
              aimCanvasRef.current = screenToCanvas(e.clientX, e.clientY);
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
          className="w-full h-full max-w-[1320px] max-h-[840px] object-contain rounded-xl border border-slate-800/90 shadow-2xl outline-none cursor-crosshair"
        />
      </div>

      {gameState === 'title' && (
        <TitleScreen
          onStart={startNewRun}
          onOpenGuide={() => setShowGuide(true)}
          audioEnabled={audioEnabled}
          onToggleAudio={toggleAudio}
        />
      )}

      {gameState === 'playing' && (
        <PlayingHud
          hud={hud}
          audioEnabled={audioEnabled}
          onSelectTool={(tool: ElemTool) => {
            if (engineRef.current) {
              const aim = getAimWorld();
              engineRef.current.activeElemTool = tool;
              engineRef.current.castElementalTool(aim.x, aim.y);
              setHud(makeHudSnapshot(engineRef.current));
            }
          }}
          onCycleArm={() => {
            if (engineRef.current) {
              engineRef.current.cyclePlayerArm();
              setHud(makeHudSnapshot(engineRef.current));
              canvasRef.current?.focus();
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
            if (engineRef.current) setHud(makeHudSnapshot(engineRef.current));
          }}
          onExtractPortal={() => engineRef.current?.extractNow()}
          onToggleMute={toggleAudio}
          onPause={pauseGame}
          onRestart={startNewRun}
        />
      )}

      {gameState === 'playing' && levelChoices && engineRef.current && (
        <LevelDraftModal
          level={engineRef.current.level}
          choices={levelChoices}
          onPick={(id) => {
            engineRef.current?.applyLevelDraft(id);
            setLevelChoices(null);
            if (engineRef.current) setHud(makeHudSnapshot(engineRef.current));
            AudioFX.playCoin(2);
            canvasRef.current?.focus();
          }}
        />
      )}

      {gameState === 'shop' && engineRef.current && (
        <ShopForgeOverlay
          engine={engineRef.current}
          draftMap={draftMap}
          rollState={rollState}
          ticker={shopTicker}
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
          onNextWave={handleNextWave}
        />
      )}

      {gameState === 'paused' && (
        <PauseModal
          onResume={resumeGame}
          onRestart={startNewRun}
          onTitle={() => syncBodyState('title')}
        />
      )}

      {gameState === 'gameover' && summary && (
        <GameOverModal
          summary={summary}
          onPlayAgain={startNewRun}
          onTitle={() => syncBodyState('title')}
        />
      )}

      {showGuide && <StudioGuideModal onClose={() => setShowGuide(false)} />}
    </div>
  );
}
