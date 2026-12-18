import { AtlasMapNode, generateAtlasMap } from './atlas';
import { CONFIG, ElemTool, ElementType, ForgeItem, LEVEL_DRAFT_POOL, LevelDraftDef, WEAPON_DEFS } from './data';
import {
  FloorGridSystem,
  REACTION_CONSTANTS,
  ReactableEntity,
  applyEntityFloorPhysics,
} from './floorGrid';
import { ForgeState, createForgeItem, createInitialForgeState } from './forge';
import {
  EggInstance,
  KennelState,
  PetInstance,
  SPECIES_POOL,
  SPELL_GEMS,
  compilePetCombatStats,
  createInitialKennel,
  createWildEgg,
  getActiveSquadPets,
  getSquadHpBonus,
  getUnlockedUnions,
  loadKennelProgress,
  saveKennelProgress,
} from './pets';
import {
  MetaUpgrades,
  loadMetaUpgrades,
  saveMetaUpgrades,
} from './meta';
import { RngFn, mulberry32 } from './rng';
import { OwnedWeapon, ShopState, createInitialShopState, hasRelic } from './shop';
import type { MechanicConfig } from './launcher';

export type EnemyArchetype = 'swarmer' | 'kiter' | 'charger' | 'wild' | 'boss' | 'pylon' | 'dummy';

export interface Enemy extends ReactableEntity {
  archetype: EnemyArchetype;
  maxHp: number;
  speed: number;
  dmg: number;
  facing: number;
  flashTimer: number;
  chillTimer: number;
  burnTick: number;
  bowlingCd: number;
  koTimer: number;
  dying: boolean;
  aiState: 'seek' | 'orbit' | 'windup' | 'charge' | 'recover';
  aiTimer: number;
  chargeDirX: number;
  chargeDirY: number;
  phase2: boolean;
  bossRefId?: number;
  orbitAng?: number;
  wildSpeciesId?: string;
  trampleCd?: number;
  dummyAnchorX?: number;
  dummyAnchorY?: number;
  dummyPatrolAmp?: number;
  dummyPatrolSpeed?: number;
  dummyLabel?: string;
  dummyRegenTimer?: number;
  dummyShield?: number;
  dummyMaxShield?: number;
  bossLeakMask?: number;
  breakerMat?: 'water' | 'oil';
  zHeight: number;
  vz: number;
}

export interface ArenaObstacle {
  id: number;
  kind: 'bouncy_wall' | 'crate';
  x: number;
  y: number;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
  respawnTimer: number;
  flashTimer: number;
}

export interface MapShrine {
  id: number;
  kind: 'FRENZY' | 'TEMPEST' | 'MIDAS' | 'BREEDER' | 'VAULT';
  name: string;
  color: string;
  x: number;
  y: number;
  radius: number;
  progress: number;
}

export type PlayerArmId = 'bolts' | 'warp_spear' | 'aegis_shield' | 'heavy_blade';

export type ComboAnchorKind = 'conductive_spike' | 'oil_drum';

export interface ComboAnchor {
  id: number;
  kind: ComboAnchorKind;
  x: number;
  y: number;
  radius: number;
  hp: number;
  maxHp: number;
  life: number;
  pulseCd: number;
  flashTimer: number;
}

export interface SteamCloud {
  x: number;
  y: number;
  r: number;
  life: number;
}

export interface Projectile {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  dmg: number;
  element: ElementType;
  color: string;
  shape: 'ORB' | 'MALLET' | 'BOLT' | 'ARROW' | 'RING' | 'SCYTHE' | 'SPEAR' | 'SHIELD' | 'BLADE' | 'ENEMY_LASER';
  bouncesLeft: number;
  pierceLeft: number;
  knockback: number;
  life: number;
  fromEnemy: boolean;
  isFireArrow: boolean;
  infusedFire?: boolean;
  warpOnEnd?: boolean;
  chainOnEnd?: boolean;
  zHeight?: number;
  vz?: number;
  hitIds: Set<number>;
}

export interface Pickup {
  id: number;
  kind: 'CHIP' | 'GOLD' | 'LOOT_BEAM' | 'CACHE' | 'EGG';
  x: number;
  y: number;
  val: number;
  tier?: number;
  speciesId?: string;
  color: string;
  magnetizing: boolean;
  life: number;
}

export interface PooledParticle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface FloatingText {
  x: number;
  y: number;
  zHeight?: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface ShockRing {
  x: number;
  y: number;
  r: number;
  maxR: number;
  color: string;
  life: number;
  maxLife: number;
}

export interface LightningArc {
  segments: Array<{ x1: number; y1: number; z1?: number; x2: number; y2: number; z2?: number }>;
  life: number;
  maxLife: number;
  color?: string;
}

export interface EngineCallbacks {
  onWaveClear?: () => void;
  onGameOver?: (victory: boolean) => void;
  onLevelDraft?: (choices: LevelDraftDef[]) => void;
  onLootDrop?: (item: ForgeItem, tier: number) => void;
  onReaction?: (type: string) => void;
  onSound?: (kind: 'shot' | 'hit' | 'heavy' | 'dash' | 'coin' | 'beam' | 'snare', arg?: number) => void;
}

export class CasinoArenaEngine {
  readonly width = CONFIG.ARENA_WIDTH;
  readonly height = CONFIG.ARENA_HEIGHT;
  rng: RngFn;
  floor: FloorGridSystem;
  shop: ShopState;
  forge: ForgeState;
  kennel: KennelState;
  currentMap: AtlasMapNode;
  highestTier = 1;
  callbacks: EngineCallbacks;

  wave = 1;
  waveTimer: number = CONFIG.WAVE_DURATION;
  quota = 0;
  quotaTarget = 40;
  xp = 0;
  level = 1;
  nextLevelXp = 18;
  pendingDraft: LevelDraftDef[] | null = null;
  kills = 0;
  totalGoldEarned = 0;
  damageTaken = 0;
  bestCombo = 0;
  eggsCaptured = 0;
  endlessCount = 0;

  waveCleared = false;
  gameOver = false;
  victory = false;
  bossSpawnedForWave = false;
  bossDefeated = false;
  portalPos: { x: number; y: number } | null = null;

  // Run-level draft modifiers
  runFireRateMult = 1;
  runDmgMult = 1;
  runOverloadMult = 1;
  runSpeedMult = 1;
  runSnareRangeBonus = 0;
  runMagnetBonus = 0;
  runProjBonus = 0;
  runPierceBonus = 0;
  runStreakDmgRank = 0;
  collectionStreak = 0;
  collectionStreakTimer = 0;
  frenzyBuffTimer = 0;
  godMode = false;
  disableAutoWaves = false;
  heistMode = false;
  heistPhase: 'RACE' | 'VAULT' | 'HEIST_LOUD' | 'EXTRACT' = 'RACE';
  heatLevel = 1;
  portalCountdown = 0;
  trackHalfHeight = 235;
  overdriveCharge = 0;
  aiPrimerCd = 0;
  nextBreakerAt = 3.5;
  nextVaultAt = 5.5;
  enableFloorAlchemy = true;
  enableVerticality = true;
  enableComboAnchors = true;
  enablePets = true;
  enableObstacles = true;
  private procDepth = 0;
  metaUpgrades: MetaUpgrades;
  dummyConfig: { armor: boolean; shield: boolean; weakness: 'NONE' | ElementType } = {
    armor: false,
    shield: false,
    weakness: 'NONE',
  };
  damageLog: Array<{ t: number; dmg: number }> = [];
  peakHit = 0;
  reactionCounts = {
    steam: 0,
    transmute_oil: 0,
    ignite_pool: 0,
    shock_pool: 0,
    overload: 0,
    total: 0,
  };
  private visitedSectors = new Set<string>();

  // Hitstop & Camera Juice
  hitstopTimer = 0;
  shakeTrauma = 0;
  flashAlpha = 0;
  flashColor = '#ffffff';
  elapsed = 0;

  // Player state
  player = {
    x: CONFIG.ARENA_WIDTH / 2,
    y: CONFIG.ARENA_HEIGHT / 2,
    vx: 0,
    vy: 0,
    facing: 1,
    radius: 16,
    hp: 100,
    maxHp: 100,
    ghostHp: 100,
    baseSpeed: 215,
    invulnTimer: 0,
    dashCd: 0,
    dashMaxCd: 1.8,
    dashCharges: 1,
    dashMaxCharges: 1,
    dashTimer: 0,
    dashStrikeTimer: 0,
    dashVecX: 1,
    dashVecY: 0,
    burstCd: 0,
    burstMaxCd: 9.0,
    snareCd: 0,
    snareMaxCd: 3.0,
    squashX: 1,
    squashY: 1,
    walkDist: 0,
    fireCd: 0,
    chargeTime: 0,
    chargeMax: 0.42,
    wasFiring: false,
    chargeAimX: CONFIG.ARENA_WIDTH / 2 + 120,
    chargeAimY: CONFIG.ARENA_HEIGHT / 2,
    zHeight: 0,
    vz: 0,
    jumpCd: 0,
    jumpMaxCd: 1.35,
    isPlunging: false,
  };

  activeArm: PlayerArmId = 'bolts';
  activeElemTool: ElemTool = 'water';
  elemCooldowns: Record<ElemTool, number> = { water: 0, oil: 0, fire: 0, shock: 0 };
  readonly elemMaxCooldowns: Record<ElemTool, number> = { water: 0.45, oil: 0.65, fire: 0.5, shock: 0.72 };

  // Active Pet Orbiting & Timers
  allyPositions = new Map<number, { x: number; y: number }>();
  allyTimers = new Map<number, number>();
  allySpellTimers = new Map<number, number>();
  unionTimers = { SOLAR_BLOOM: 2.0, PLASMA_TEMPEST: 1.5, VAAL_CATACLYSM: 2.5 };

  enemies: Enemy[] = [];
  obstacles: ArenaObstacle[] = [];
  comboAnchors: ComboAnchor[] = [];
  steamClouds: SteamCloud[] = [];
  anchorCd = 0;
  nextAnchorKind: ComboAnchorKind = 'conductive_spike';
  shrines: MapShrine[] = [];
  projectiles: Projectile[] = [];
  pickups: Pickup[] = [];
  particles: PooledParticle[] = [];
  private particleCursor = 0;
  floatingTexts: FloatingText[] = [];
  combatLog: Array<{ id: number; t: number; text: string; color: string }> = [];
  private nextLogId = 1;
  shockRings: ShockRing[] = [];
  lightningArcs: LightningArc[] = [];

  private nextEntityId = 1;
  private spawnTimer = 0.6;
  private nextWildAt = 8;
  private nextShrineAt = 10;
  private nextEndlessBossAt = 9999;
  private attackTokenUsed = 0;
  private readonly maxAttackTokens = 4;

  constructor(seed = 202604, callbacks: EngineCallbacks = {}, savedKennel?: KennelState, savedHighestTier = 1) {
    this.rng = mulberry32(seed);
    this.floor = new FloorGridSystem(this.width, this.height, 14);
    this.shop = createInitialShopState(this.rng);
    this.forge = createInitialForgeState(this.rng);

    const loaded = savedKennel ? null : loadKennelProgress();
    this.kennel = savedKennel ?? loaded?.kennel ?? createInitialKennel(this.rng);
    this.highestTier = Math.max(1, savedHighestTier, loaded?.highestTier ?? 1);
    this.metaUpgrades = loadMetaUpgrades();
    if (this.metaUpgrades.bankedShards > 0) {
      this.forge.shards = this.metaUpgrades.bankedShards;
    }
    if (this.shop.weapons[0] && this.metaUpgrades.startingWeaponTier > 1) {
      this.shop.weapons[0].tier = this.metaUpgrades.startingWeaponTier;
    }
    this.currentMap = generateAtlasMap(1, this.rng, 'VERDANT_FEN');
    this.callbacks = callbacks;

    for (let i = 0; i < 200; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 3,
        life: 0,
        maxLife: 1,
        color: '#fff',
      });
    }

    this.applyMetaUpgrades();
    this.setupWave(1, this.currentMap);
  }

  getHasteMult(): number {
    return Math.max(0.55, 1 - this.metaUpgrades.cooldownHasteRank * 0.12);
  }

  applyMetaUpgrades(): void {
    this.player.dashMaxCharges = 1 + this.metaUpgrades.extraDashCharges;
    this.player.dashCharges = Math.min(this.player.dashMaxCharges, Math.max(1, this.player.dashCharges));
    if (this.shop.weapons[0] && this.shop.weapons[0].tier < this.metaUpgrades.startingWeaponTier) {
      this.shop.weapons[0].tier = this.metaUpgrades.startingWeaponTier;
    }
  }

  setupWave(waveNum: number, customMap?: AtlasMapNode): void {
    this.wave = waveNum;
    if (customMap) {
      this.currentMap = customMap;
    } else {
      this.currentMap = generateAtlasMap(Math.min(10, waveNum), this.rng);
    }

    this.waveTimer = CONFIG.WAVE_DURATION;
    this.quota = 0;
    this.quotaTarget = 34 + (this.currentMap.tier - 1) * 18;
    this.waveCleared = false;
    this.bossSpawnedForWave = false;
    this.bossDefeated = false;
    this.portalPos = null;
    this.disableAutoWaves = false;
    this.heistPhase = 'RACE';
    this.heatLevel = 1;
    this.portalCountdown = 0;
    this.overdriveCharge = 0;
    this.nextBreakerAt = 3.5;
    this.nextVaultAt = 5.5;
    this.nextWildAt = 6.5;
    this.nextShrineAt = 9.5;
    this.nextEndlessBossAt = 9999;
    this.endlessCount = 0;

    this.enemies = [];
    this.obstacles = [];
    this.comboAnchors = [];
    this.steamClouds = [];
    this.anchorCd = 0;
    this.shrines = [];
    this.projectiles = [];
    this.pickups = [];
    this.lightningArcs = [];
    this.shockRings = [];
    this.visitedSectors.clear();
    this.floor = new FloorGridSystem(this.width, this.height, 14);

    // Recalculate Max HP from Relics + Pet Mutations
    const relicHp = hasRelic(this.shop, 'mutant_splice') ? 35 : 0;
    const petHp = getSquadHpBonus(this.kennel);
    this.player.maxHp = Math.max(60, 100 + relicHp + petHp);
    this.player.hp = Math.min(this.player.maxHp, this.player.hp + 28);
    this.player.ghostHp = this.player.hp;

    // Reset player at center
    this.player.x = this.width / 2;
    this.player.y = this.height / 2;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.zHeight = 0;
    this.player.vz = 0;
    this.player.jumpCd = 0;
    this.player.isPlunging = false;
    this.player.invulnTimer = 0.7;
    this.player.chargeTime = 0;
    this.player.wasFiring = false;
    this.player.burstCd = hasRelic(this.shop, 'spire_bottled') ? 0 : Math.min(this.player.burstCd, 2);

    // Initialize Pet positions around player
    const { allies } = getActiveSquadPets(this.kennel);
    this.allyPositions.clear();
    allies.forEach((pet, idx) => {
      const a = (idx * Math.PI * 2) / Math.max(1, allies.length);
      this.allyPositions.set(pet.uid, {
        x: this.player.x + Math.cos(a) * 48,
        y: this.player.y + Math.sin(a) * 48,
      });
    });

    const sx0 = Math.floor(this.player.x / 440);
    const sy0 = Math.floor(this.player.y / 440);
    this.visitedSectors.add(`${sx0},${sy0}`);
    this.visitedSectors.add(`${sx0 + 1},${sy0}`);

    // Biome floor pools around starting coordinates
    if (this.currentMap.biome === 'VERDANT_FEN') {
      this.floor.paintCircle(210, 175, 54, 'water');
      this.floor.paintCircle(670, 385, 54, 'water');
      this.floor.paintCircle(660, 165, 44, 'water');
    } else if (this.currentMap.biome === 'ASHEN_CALDERA') {
      this.floor.paintCircle(210, 175, 52, 'oil');
      this.floor.paintCircle(670, 385, 52, 'oil');
      this.floor.paintCircle(220, 395, 44, 'oil');
    } else {
      this.floor.paintCircle(210, 175, 52, 'water');
      this.floor.paintCircle(670, 385, 52, 'oil');
      this.floor.paintCircle(660, 165, 44, 'water');
      this.floor.paintCircle(220, 395, 44, 'oil');
    }

    this.spawnTimer = 0.5;
  }

  getStreakDamageMult(): number {
    const rank = this.runStreakDmgRank + (hasRelic(this.shop, 'greed_engine') ? 1 : 0);
    if (rank <= 0 || this.collectionStreak <= 0) return 1.0;
    return 1 + Math.min(12, this.collectionStreak) * 0.1 * rank;
  }

  getEffectiveDmgMult(): number {
    let base = this.runDmgMult * this.getStreakDamageMult();
    if (this.heistMode) {
      const spd = Math.hypot(this.player.vx, this.player.vy);
      const speedMomentum = 1 + Math.min(0.45, spd / 560);
      const vaalImplicit =
        this.currentMap.rarity === 'CORRUPTED_8MOD' ? 1.5 : this.currentMap.corrupted ? 1.25 : 1.0;
      base *= speedMomentum * vaalImplicit;
    }
    return base;
  }

  getBonusProjectileCount(): number {
    return this.runProjBonus + (hasRelic(this.shop, 'hydra_lens') ? 1 : 0);
  }

  private ensureSectorPuddles(wx: number, wy: number): void {
    const sectorSize = 440;
    const sx = Math.floor(wx / sectorSize);
    const sy = Math.floor(wy / sectorSize);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const cx = sx + dx;
        const cy = sy + dy;
        const key = `${cx},${cy}`;
        if (this.visitedSectors.has(key)) continue;
        this.visitedSectors.add(key);
        // Deterministic spatial hash so revisiting/roaming stays fair across seeds
        let h = ((cx * 374761393) ^ (cy * 668265263)) >>> 0;
        h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
        const rx = cx * sectorSize + 85 + (h % 270);
        const ry = cy * sectorSize + 85 + ((h >>> 8) % 270);
        const r = 38 + ((h >>> 16) % 20);
        const mat =
          this.currentMap.biome === 'VERDANT_FEN'
            ? (h & 7) === 0
              ? 'oil'
              : 'water'
            : this.currentMap.biome === 'ASHEN_CALDERA'
            ? (h & 7) === 0
              ? 'water'
              : 'oil'
            : (h & 1) === 0
            ? 'water'
            : 'oil';
        this.floor.paintCircle(rx, ry, r, mat);
      }
    }
  }

  persistMeta(): void {
    saveKennelProgress(this.kennel, this.highestTier);
    this.metaUpgrades.bankedShards = Math.max(0, Math.round(this.forge.shards));
    saveMetaUpgrades(this.metaUpgrades);
  }

  spawnParticle(x: number, y: number, vx: number, vy: number, color: string, life = 0.28, size = 3.5): void {
    const p = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % this.particles.length;
    p.active = true;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.color = color;
    p.life = life;
    p.maxLife = life;
    p.size = size;
  }

  addFloatingText(x: number, y: number, text: string, color = '#fff', life = 0.55, zHeight = 0): void {
    if (this.floatingTexts.length > 16) this.floatingTexts.shift();
    this.floatingTexts.push({ x, y, zHeight, vy: -34, text, color, life, maxLife: life });
    if (this.combatLog.length >= 40) this.combatLog.shift();
    this.combatLog.push({ id: this.nextLogId++, t: this.elapsed, text, color });
  }

  clearCombatLog(): void {
    this.combatLog = [];
  }

  triggerJump(): boolean {
    if (!this.enableVerticality) return false;
    const p = this.player;
    if (p.jumpCd > 0 || p.zHeight > 8) return false;
    p.vz = 365;
    p.zHeight = Math.max(p.zHeight, 2);
    p.isPlunging = false;
    p.jumpCd = p.jumpMaxCd * this.getHasteMult();
    p.invulnTimer = Math.max(p.invulnTimer, 0.25);
    p.squashX = 0.82;
    p.squashY = 1.28;
    this.shockRings.push({ x: p.x, y: p.y, r: 8, maxR: 54, color: '#38bdf8', life: 0.22, maxLife: 0.22 });
    this.callbacks.onSound?.('dash');

    const floorCell = this.floor.sampleAt(p.x, p.y);
    if (floorCell.material === 'water' || floorCell.material === 'oil') {
      for (const e of this.enemies) {
        if (!e.dying && e.archetype !== 'boss' && e.archetype !== 'pylon' && Math.hypot(e.x - p.x, e.y - p.y) <= 95) {
          e.vz = Math.max(e.vz, 175);
        }
      }
    }
    this.addFloatingText(p.x, p.y - 18, 'BOOST JUMP!', '#38bdf8', 0.55, 24);
    return true;
  }

  triggerDash(inputX: number, inputY: number): boolean {
    if (this.player.dashCharges <= 0 || this.player.dashTimer > 0) return false;
    let dx = inputX;
    let dy = inputY;
    if (dx === 0 && dy === 0) dx = this.player.facing || 1;
    const m = Math.hypot(dx, dy) || 1;
    this.player.dashVecX = dx / m;
    this.player.dashVecY = dy / m;
    this.player.dashTimer = 0.17;
    this.player.dashStrikeTimer = 0.45;
    this.player.dashCharges = Math.max(0, this.player.dashCharges - 1);
    if (this.player.dashCd <= 0) {
      this.player.dashCd = this.player.dashMaxCd * this.getHasteMult();
    }
    this.player.invulnTimer = Math.max(this.player.invulnTimer, 0.28);
    if (this.player.zHeight > 14) {
      this.player.vz = Math.max(this.player.vz, 115);
    }
    this.player.squashX = 1.28;
    this.player.squashY = 0.74;
    this.shockRings.push({ x: this.player.x, y: this.player.y, r: 10, maxR: 48, color: '#38bdf8', life: 0.2, maxLife: 0.2 });
    this.callbacks.onSound?.('dash');

    const unions = getUnlockedUnions(this.kennel);
    const hasGlacial =
      hasRelic(this.shop, 'hades_dash') ||
      hasRelic(this.shop, 'hydroplane_chip') ||
      unions.some((u) => u.id === 'GLACIAL_OVERDRIVE');
    if (hasGlacial) {
      this.floor.paintCircle(this.player.x, this.player.y, 48, 'water');
      for (const e of this.enemies) {
        if (!e.dying && Math.hypot(e.x - this.player.x, e.y - this.player.y) <= 105) {
          e.chillTimer = 2.6;
          e.wetTimer = 2.2;
        }
      }
    }
    if (hasRelic(this.shop, 'oil_wake_chip')) {
      this.floor.paintCircle(this.player.x, this.player.y, 44, 'oil');
    }
    this.triggerTaggedProc('On-Dash', this.player.x, this.player.y);
    return true;
  }

  triggerSquadBurst(): boolean {
    if (this.player.burstCd > 0) return false;
    const cdr = (hasRelic(this.shop, 'spire_bottled') ? 0.72 : 1) * this.getHasteMult();
    this.player.burstCd = this.player.burstMaxCd * cdr;
    this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.44);
    this.hitstopTimer = Math.max(this.hitstopTimer, 0.045);
    this.shockRings.push({ x: this.player.x, y: this.player.y, r: 14, maxR: 135, color: '#f59e0b', life: 0.3, maxLife: 0.3 });
    this.callbacks.onSound?.('heavy');

    for (const w of this.shop.weapons) {
      const def = WEAPON_DEFS[w.id];
      const count = 4 + w.tier * 2;
      for (let i = 0; i < count; i++) {
        const a = ((Math.PI * 2) / count) * i + this.elapsed * 0.5;
        this.spawnWeaponProjectile(w, a, 1.25);
      }
      if (def.element === 'WATER') this.floor.paintCircle(this.player.x, this.player.y, 60, 'water');
    }

    // Also unleash all active Pet Spell Gems!
    const { mount, allies } = getActiveSquadPets(this.kennel);
    let spellCount = 0;
    for (const pet of [mount, ...allies].filter((x): x is PetInstance => Boolean(x))) {
      this.castPetSpellGem(pet, 1.3);
      spellCount++;
    }

    this.addFloatingText(this.player.x, this.player.y - 28, `SQUAD OVERDRIVE (${spellCount} GEMS)!`, '#f59e0b', 0.9);
    return true;
  }

  triggerSnare(): { ok: boolean; egg?: EggInstance } {
    if (this.player.snareCd > 0) return { ok: false };
    const range = 265 + this.runSnareRangeBonus;
    const prey = this.enemies
      .filter(
        (e) =>
          !e.dying &&
          e.archetype === 'wild' &&
          e.hp / e.maxHp <= 0.65 &&
          Math.hypot(e.x - this.player.x, e.y - this.player.y) <= range
      )
      .sort(
        (a, b) =>
          Math.hypot(a.x - this.player.x, a.y - this.player.y) -
          Math.hypot(b.x - this.player.x, b.y - this.player.y)
      )[0];

    if (!prey) {
      this.addFloatingText(this.player.x, this.player.y - 24, 'WEAKEN CYAN STRAY <65% HP!', '#38bdf8', 0.85);
      return { ok: false };
    }

    this.player.snareCd = this.player.snareMaxCd * this.getHasteMult();
    prey.dying = true;
    prey.koTimer = 0.25;
    this.kills++;
    this.eggsCaptured++;
    this.shockRings.push({ x: prey.x, y: prey.y, r: 8, maxR: 48, color: '#38bdf8', life: 0.28, maxLife: 0.28 });
    this.lightningArcs.push({
      segments: [{ x1: this.player.x, y1: this.player.y, x2: prey.x, y2: prey.y }],
      life: 0.22,
      maxLife: 0.22,
    });

    const mutantRoll = this.rng() < Math.min(1, 0.6 + this.currentMap.wildMutationBonus);
    const egg = createWildEgg(this.kennel, prey.wildSpeciesId || 'mire_wisp', this.rng, mutantRoll);
    this.kennel.eggs.push(egg);
    this.persistMeta();

    this.addFloatingText(prey.x, prey.y - 18, `SNARED! +${egg.name}`, '#38bdf8', 1.0);
    this.callbacks.onSound?.('snare');
    return { ok: true, egg };
  }

  extractNow(): void {
    if (!this.bossDefeated || this.waveCleared || this.gameOver) return;
    const iiq = this.currentMap.iiqMult;
    const bonusGold = Math.round((6 + this.currentMap.tier * 2) * iiq);
    this.shop.gold += bonusGold;
    this.totalGoldEarned += bonusGold;
    this.shop.pendingCaches++;
    this.persistMeta();
    this.waveCleared = true;
    this.callbacks.onSound?.('beam', 5);
    this.callbacks.onWaveClear?.();
  }

  triggerTestLevelDraft(): void {
    if (!this.pendingDraft) {
      this.rollLevelDraft();
    }
  }

  giveRandomWeapon(): string {
    const keys = Object.keys(WEAPON_DEFS);
    const id = keys[Math.floor(this.rng() * keys.length)];
    if (this.shop.weapons.length < CONFIG.MAX_SLOTS) {
      this.shop.weapons.push({
        uid: this.nextEntityId++,
        id,
        tier: 1,
        cdTimer: 0,
      });
    } else {
      const idx = Math.floor(this.rng() * this.shop.weapons.length);
      this.shop.weapons[idx] = {
        uid: this.nextEntityId++,
        id,
        tier: Math.min(3, this.shop.weapons[idx].tier + 1),
        cdTimer: 0,
      };
    }
    return WEAPON_DEFS[id].name;
  }

  dropTestEgg(): void {
    const speciesKeys = Object.keys(SPECIES_POOL);
    const speciesId = speciesKeys[Math.floor(this.rng() * speciesKeys.length)];
    this.pickups.push({
      id: this.nextEntityId++,
      kind: 'EGG',
      x: this.player.x + (this.rng() - 0.5) * 90,
      y: this.player.y + (this.rng() - 0.5) * 90,
      val: 1,
      speciesId,
      color: '#38bdf8',
      magnetizing: false,
      life: 25,
    });
  }

  clearEnemies(): void {
    this.enemies = [];
    this.projectiles = this.projectiles.filter((pr) => !pr.fromEnemy);
  }

  spawnTrainingDummy(
    x: number,
    y: number,
    opts: { hp?: number; radius?: number; patrolAmp?: number; patrolSpeed?: number; label?: string } = {}
  ): void {
    const maxHp = opts.hp ?? 250;
    this.enemies.push({
      id: this.nextEntityId++,
      archetype: 'dummy',
      x,
      y,
      vx: 0,
      vy: 0,
      radius: opts.radius ?? 16,
      hp: maxHp,
      maxHp,
      speed: 0,
      dmg: 0,
      facing: -1,
      flashTimer: 0,
      chillTimer: 0,
      burnTick: 0,
      bowlingCd: 0,
      koTimer: 0,
      dying: false,
      wetTimer: 0,
      oiledTimer: 0,
      burnTimer: 0,
      stunTimer: 0,
      shockCooldown: 0,
      isSlipping: false,
      aiState: 'seek',
      aiTimer: 0,
      chargeDirX: 0,
      chargeDirY: 0,
      phase2: false,
      dummyAnchorX: x,
      dummyAnchorY: y,
      dummyPatrolAmp: opts.patrolAmp ?? 0,
      dummyPatrolSpeed: opts.patrolSpeed ?? 0,
      dummyLabel: opts.label,
      dummyRegenTimer: 0,
      dummyShield: this.dummyConfig.shield ? 100 : 0,
      dummyMaxShield: 100,
      zHeight: 0,
      vz: 0,
    });
  }

  spawnMovingDummySwarm(): void {
    const cx = this.player.x;
    const cy = this.player.y;
    for (let i = 0; i < 5; i++) {
      const ang = (Math.PI * 2 * i) / 5;
      const dist = 140 + (i % 2) * 65;
      this.spawnTrainingDummy(cx + Math.cos(ang) * dist, cy + Math.sin(ang) * dist, {
        hp: 180,
        radius: 13,
        patrolAmp: 65 + (i % 3) * 25,
        patrolSpeed: 1.8 + i * 0.45,
        label: `SWARM ${i + 1}`,
      });
    }
  }

  syncDummyShields(): void {
    for (const e of this.enemies) {
      if (e.archetype === 'dummy') {
        e.dummyMaxShield = 100;
        e.dummyShield = this.dummyConfig.shield ? 100 : 0;
      }
    }
  }

  getRollingDps(windowSec = 5): number {
    const cutoff = this.elapsed - windowSec;
    this.damageLog = this.damageLog.filter((entry) => entry.t >= cutoff);
    if (this.damageLog.length === 0) return 0;
    let sum = 0;
    for (const entry of this.damageLog) sum += entry.dmg;
    return sum / windowSec;
  }

  resetCombatMetrics(): void {
    this.damageLog = [];
    this.peakHit = 0;
    this.reactionCounts = {
      steam: 0,
      transmute_oil: 0,
      ignite_pool: 0,
      shock_pool: 0,
      overload: 0,
      total: 0,
    };
  }

  setupBlankStage(): void {
    this.heistMode = false;
    this.disableAutoWaves = true;
    this.enemies = [];
    this.obstacles = [];
    this.comboAnchors = [];
    this.steamClouds = [];
    this.anchorCd = 0;
    this.shrines = [];
    this.projectiles = [];
    this.pickups = [];
    this.lightningArcs = [];
    this.shockRings = [];
    this.floor.cells.clear();
    this.resetCombatMetrics();
    this.waveTimer = 999;
    this.bossSpawnedForWave = false;
    this.bossDefeated = false;
    this.portalPos = null;

    const cx = this.width / 2;
    const cy = this.height / 2;
    this.player.x = cx;
    this.player.y = cy;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.zHeight = 0;
    this.player.vz = 0;
    this.player.isPlunging = false;
  }

  spawnPursuitBreaker(x: number, y: number): void {
    const breakerMat: 'water' | 'oil' = this.rng() < 0.5 ? 'water' : 'oil';
    this.enemies.push({
      id: this.nextEntityId++,
      archetype: 'pylon',
      x,
      y,
      vx: 0,
      vy: 0,
      radius: 17,
      hp: 45,
      maxHp: 45,
      speed: 0,
      dmg: 0,
      facing: 1,
      flashTimer: 0,
      chillTimer: 0,
      burnTick: 0,
      bowlingCd: 0,
      koTimer: 0,
      dying: false,
      wetTimer: 0,
      oiledTimer: 0,
      burnTimer: 0,
      stunTimer: 0,
      shockCooldown: 0,
      isSlipping: false,
      aiState: 'orbit',
      aiTimer: 0,
      chargeDirX: 0,
      chargeDirY: 0,
      phase2: false,
      breakerMat,
      zHeight: 0,
      vz: 0,
    });
  }

  spawnVaultConvoy(x: number, y: number): void {
    this.shrines.push({
      id: this.nextEntityId++,
      kind: 'VAULT',
      name: 'Vault Convoy',
      color: '#f59e0b',
      x,
      y,
      radius: 36,
      progress: 0,
    });
  }

  triggerTaggedProc(
    tag: 'On-Dash' | 'On-Blink' | 'On-Wet-Kill' | 'On-Oil-Ignite' | 'On-Parry',
    x: number,
    y: number
  ): void {
    if (this.procDepth >= 3) return;
    this.procDepth++;
    try {
      if (tag === 'On-Dash') {
        if (this.heistMode) {
          this.overdriveCharge = Math.min(100, this.overdriveCharge + 8);
        }
      } else if (tag === 'On-Blink') {
        this.floor.electrifyAt(x, y, { pulseDuration: 0.4 }, (ev) => this.handleReactionEvent(ev));
        if (this.heistMode) {
          this.overdriveCharge = Math.min(100, this.overdriveCharge + 14);
        }
      } else if (tag === 'On-Wet-Kill') {
        if (hasRelic(this.shop, 'phase_shortcut')) {
          this.player.dashCd = Math.max(0, this.player.dashCd * 0.5);
        }
      } else if (tag === 'On-Oil-Ignite') {
        if (hasRelic(this.shop, 'oil_wake_chip')) {
          this.frenzyBuffTimer = Math.max(this.frenzyBuffTimer, 2.5);
        }
      } else if (tag === 'On-Parry') {
        this.player.dashCharges = this.player.dashMaxCharges;
        this.player.dashCd = 0;
        this.player.fireCd = 0;
        this.overdriveCharge = Math.min(100, this.overdriveCharge + 25);
      }
    } finally {
      this.procDepth--;
    }
  }

  deployComboAnchor(x: number, y: number, kind?: ComboAnchorKind): ComboAnchor | null {
    if (!this.enableComboAnchors && !kind) return null;
    if (this.anchorCd > 0 && !kind) return null;
    const chosen: ComboAnchorKind = kind ?? this.nextAnchorKind;
    if (!kind) {
      this.nextAnchorKind = chosen === 'conductive_spike' ? 'oil_drum' : 'conductive_spike';
      this.anchorCd = 1.15 * this.getHasteMult();
    }
    if (this.comboAnchors.length >= 6) {
      this.comboAnchors.shift();
    }
    const anchor: ComboAnchor = {
      id: this.nextEntityId++,
      kind: chosen,
      x,
      y,
      radius: chosen === 'conductive_spike' ? 14 : 16,
      hp: 60,
      maxHp: 60,
      life: 16,
      pulseCd: 0,
      flashTimer: 0,
    };
    this.comboAnchors.push(anchor);
    this.shockRings.push({
      x,
      y,
      r: 6,
      maxR: 34,
      color: chosen === 'conductive_spike' ? '#38bdf8' : '#c084fc',
      life: 0.22,
      maxLife: 0.22,
    });
    this.addFloatingText(
      x,
      y - 20,
      chosen === 'conductive_spike' ? 'ROD PLANTED!' : 'OIL DRUM!',
      chosen === 'conductive_spike' ? '#38bdf8' : '#c084fc',
      0.65
    );
    this.callbacks.onSound?.('coin', 1);
    return anchor;
  }

  private detonateAnchor(
    anchor: ComboAnchor,
    sourceElement: ElementType,
    knockback: number,
    proj?: Projectile
  ): void {
    anchor.flashTimer = 0.14;
    if (anchor.kind === 'conductive_spike') {
      if (anchor.pulseCd > 0) return;
      anchor.pulseCd = 0.22;
      const rodDmg = Math.round((22 + (this.level - 1) * 3) * this.getEffectiveDmgMult());
      this.shockRings.push({ x: anchor.x, y: anchor.y, r: 8, maxR: 84, color: '#fde047', life: 0.24, maxLife: 0.24 });
      this.floor.electrifyAt(anchor.x, anchor.y, { pulseDuration: 0.42 }, (ev) => this.handleReactionEvent(ev));
      this.triggerWarpLightningChain(anchor.x, anchor.y, rodDmg, '#38bdf8', undefined, 5);
      this.addFloatingText(anchor.x, anchor.y - 22, 'ROD ARC!', '#fde047', 0.55);
      this.callbacks.onSound?.('shot', 2);

      // Bounce projectiles off the Conductive Spike toward the nearest enemy (or next spike)
      if (proj && (proj.bouncesLeft > 0 || proj.shape === 'SHIELD' || proj.shape === 'BOLT')) {
        if (proj.bouncesLeft <= 0) proj.bouncesLeft = 1;
        else proj.bouncesLeft--;
        proj.element = 'LIGHTNING';
        proj.color = '#fde047';
        const nextEnemy = this.enemies
          .filter((o) => !o.dying && Math.hypot(o.x - anchor.x, o.y - anchor.y) <= 390)
          .sort((a, b) => Math.hypot(a.x - anchor.x, a.y - anchor.y) - Math.hypot(b.x - anchor.x, b.y - anchor.y))[0];
        if (nextEnemy) {
          const spd = Math.hypot(proj.vx, proj.vy);
          const ang = Math.atan2(nextEnemy.y - anchor.y, nextEnemy.x - anchor.x);
          proj.vx = Math.cos(ang) * spd;
          proj.vy = Math.sin(ang) * spd;
        } else {
          proj.vx *= -1;
        }
      }
    } else if (anchor.kind === 'oil_drum') {
      const shouldDetonate =
        sourceElement === 'FIRE' ||
        sourceElement === 'LIGHTNING' ||
        knockback >= 130 ||
        (proj && (proj.shape === 'SHIELD' || proj.shape === 'SPEAR' || proj.shape === 'BLADE'));
      if (!shouldDetonate) return;
      anchor.life = 0;
      const blastDmg = Math.round((44 + (this.level - 1) * 5) * this.getEffectiveDmgMult());
      this.floor.paintCircle(anchor.x, anchor.y, 76, 'oil', (ev) => this.handleReactionEvent(ev));
      if (sourceElement === 'FIRE' || sourceElement === 'LIGHTNING') {
        this.floor.igniteAt(anchor.x, anchor.y, { hopDelay: 0.025 }, (ev) => this.handleReactionEvent(ev));
      }
      this.shockRings.push({ x: anchor.x, y: anchor.y, r: 12, maxR: 124, color: '#fb923c', life: 0.34, maxLife: 0.34 });
      this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.34);
      for (const e of this.enemies) {
        if (!e.dying && Math.hypot(e.x - anchor.x, e.y - anchor.y) <= 130 + e.radius) {
          this.damageEnemy(
            e,
            blastDmg,
            sourceElement === 'LIGHTNING' ? 'LIGHTNING' : 'FIRE',
            'DRUM BLAST!',
            '#fb923c',
            280,
            e.x - anchor.x,
            e.y - anchor.y
          );
        }
      }
      this.callbacks.onSound?.('heavy');
    }
  }

  setupHeistRacer(): void {
    this.setupWave(this.currentMap.tier, this.currentMap);
    this.heistMode = true;
    this.heistPhase = 'RACE';
    this.heatLevel = 1;
    this.portalCountdown = 0;
    this.overdriveCharge = 30;
    this.shop.gold += 15;
    this.nextBreakerAt = 3.2;
    this.nextVaultAt = 5.0;

    const cx = this.player.x;
    const cy = this.player.y;
    this.floor.paintCircle(cx + 120, cy - 65, 55, 'water');
    this.floor.paintCircle(cx + 185, cy + 75, 55, 'oil');
    this.spawnPursuitBreaker(cx + 210, cy - 95);
    this.spawnPursuitBreaker(cx + 280, cy + 95);
    this.deployComboAnchor(cx + 145, cy - 40, 'conductive_spike');
    this.deployComboAnchor(cx + 195, cy + 48, 'oil_drum');
    this.spawnVaultConvoy(cx + 310, cy);
    this.addFloatingText(cx, cy - 34, 'HEIST-RACER: CRACK VAULT -> EXTRACT!', '#f59e0b', 1.4);
  }

  setupTrainingRange(): void {
    this.setupBlankStage();

    const cx = this.width / 2;
    const cy = this.height / 2;

    // Static training dummies on left side (1 solo, 1 heavy, 2 clustered for AoE/chain)
    this.spawnTrainingDummy(cx - 170, cy - 65, { hp: 200, radius: 15, label: 'DUMMY' });
    this.spawnTrainingDummy(cx - 170, cy + 40, { hp: 1000, radius: 22, label: 'HEAVY' });
    this.spawnTrainingDummy(cx - 255, cy - 30, { hp: 200, radius: 14, label: 'PACK' });
    this.spawnTrainingDummy(cx - 255, cy + 16, { hp: 200, radius: 14, label: 'PACK' });

    // Small shooting range of moving dummies on right side
    this.spawnTrainingDummy(cx + 210, cy - 115, {
      hp: 150,
      radius: 14,
      patrolAmp: 75,
      patrolSpeed: 1.5,
      label: 'SLOW',
    });
    this.spawnTrainingDummy(cx + 210, cy - 45, {
      hp: 150,
      radius: 13,
      patrolAmp: 95,
      patrolSpeed: 2.4,
      label: 'MED',
    });
    this.spawnTrainingDummy(cx + 210, cy + 25, {
      hp: 150,
      radius: 12,
      patrolAmp: 110,
      patrolSpeed: 3.4,
      label: 'FAST',
    });

    // Obstacle / Wall & Ricochet Playground (bottom & side bumpers + destructible crates)
    const addObs = (kind: ArenaObstacle['kind'], x: number, y: number, w: number, h: number, hp = 90) => {
      this.obstacles.push({
        id: this.nextEntityId++,
        kind,
        x,
        y,
        w,
        h,
        hp,
        maxHp: hp,
        respawnTimer: 0,
        flashTimer: 0,
      });
    };

    // Bouncy walls for testing Aegis Shield & Pit Ball rebounds
    addObs('bouncy_wall', cx - 105, cy + 155, 110, 16, 99999);
    addObs('bouncy_wall', cx + 105, cy + 155, 110, 16, 99999);
    addObs('bouncy_wall', cx, cy + 215, 170, 16, 99999);
    addObs('bouncy_wall', cx - 340, cy - 10, 16, 130, 99999);
    addObs('bouncy_wall', cx + 355, cy - 25, 16, 130, 99999);

    // Destructible crates tucked near bumpers
    addObs('crate', cx - 50, cy + 110, 28, 28, 90);
    addObs('crate', cx + 50, cy + 110, 28, 28, 90);
    addObs('crate', cx - 155, cy + 110, 28, 28, 90);
    addObs('crate', cx + 155, cy + 110, 28, 28, 90);
  }

  spawnObstaclePlayground(): void {
    const cx = this.player.x;
    const cy = this.player.y;
    const addObs = (kind: ArenaObstacle['kind'], x: number, y: number, w: number, h: number, hp = 90) => {
      this.obstacles.push({
        id: this.nextEntityId++,
        kind,
        x,
        y,
        w,
        h,
        hp,
        maxHp: hp,
        respawnTimer: 0,
        flashTimer: 0,
      });
    };
    addObs('bouncy_wall', cx - 105, cy + 155, 110, 16, 99999);
    addObs('bouncy_wall', cx + 105, cy + 155, 110, 16, 99999);
    addObs('crate', cx - 50, cy + 110, 28, 28, 90);
    addObs('crate', cx + 50, cy + 110, 28, 28, 90);
  }

  applyMechanicConfig(cfg: MechanicConfig): void {
    this.enableFloorAlchemy = cfg.floorAlchemy;
    this.enableVerticality = cfg.verticality3d;
    this.enableComboAnchors = cfg.comboAnchors;
    this.enablePets = cfg.petSwarm;
    this.enableObstacles = cfg.obstaclesPlayground;

    if (cfg.baseStage === 'training_range') {
      this.setupTrainingRange();
    } else if (cfg.baseStage === 'blank') {
      this.setupBlankStage();
    } else if (cfg.baseStage === 'heist_racer') {
      this.setupHeistRacer();
    } else if (cfg.baseStage === 'boss_rush') {
      this.shop.gold += 16;
      this.giveRandomWeapon();
      this.spawnEnemy('boss', -60);
      this.bossSpawnedForWave = true;
    } else if (cfg.baseStage === 'elemental_chaos') {
      this.shop.gold += 11;
      this.shop.freeRerolls += 3;
      this.floor.paintCircle(this.player.x - 90, this.player.y, 75, 'water');
      this.floor.paintCircle(this.player.x + 90, this.player.y, 75, 'oil');
    } else if (cfg.baseStage === 'pet_swarm') {
      this.shop.gold += 6;
      this.forge.vaalOrbs += 3;
      this.dropTestEgg();
      this.dropTestEgg();
      this.dropTestEgg();
    }

    if (cfg.heistTrack && !this.heistMode) {
      this.heistMode = true;
      this.heistPhase = 'RACE';
      this.heatLevel = 1;
      this.overdriveCharge = 25;
      this.spawnPursuitBreaker(this.player.x + 210, this.player.y - 95);
      this.spawnVaultConvoy(this.player.x + 310, this.player.y);
    } else if (!cfg.heistTrack) {
      this.heistMode = false;
    }

    if (cfg.obstaclesPlayground && this.obstacles.length === 0) {
      this.spawnObstaclePlayground();
    } else if (!cfg.obstaclesPlayground) {
      this.obstacles = [];
    }

    if (cfg.startingGold > 0) {
      this.shop.gold = Math.max(this.shop.gold, cfg.startingGold);
    }
    while (this.shop.weapons.length < Math.min(6, Math.max(1, cfg.startingWeapons))) {
      this.giveRandomWeapon();
    }
  }

  applyLevelDraft(choiceId: string): void {
    if (!this.pendingDraft) return;
    if (choiceId === 'pet_frenzy') this.runFireRateMult *= 1.25;
    else if (choiceId === 'overload_amp') this.runOverloadMult *= 1.35;
    else if (choiceId === 'vital_surge') {
      this.player.maxHp += 15;
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + 35);
    } else if (choiceId === 'snare_net') {
      this.runSnareRangeBonus += 80;
      const speciesKeys = Object.keys(SPECIES_POOL);
      const sp = speciesKeys[Math.floor(this.rng() * speciesKeys.length)];
      this.kennel.eggs.push(createWildEgg(this.kennel, sp, this.rng, true));
      this.persistMeta();
    } else if (choiceId === 'vaal_greed') {
      this.runMagnetBonus += 45;
      this.forge.vaalOrbs += 1;
    } else if (choiceId === 'ricochet_spin') {
      this.runSpeedMult *= 1.15;
      this.runDmgMult *= 1.15;
    } else if (choiceId === 'streak_frenzy') {
      this.runStreakDmgRank += 1;
    } else if (choiceId === 'twin_volley') {
      this.runProjBonus += 1;
    } else if (choiceId === 'prism_fan') {
      this.runProjBonus += 1;
      this.runPierceBonus += 1;
    }
    this.pendingDraft = null;
  }

  private castPetSpellGem(pet: PetInstance, powerMult = 1): void {
    const gem = SPELL_GEMS[pet.spellId];
    const origin = this.allyPositions.get(pet.uid) ?? { x: this.player.x, y: this.player.y };
    const stats = compilePetCombatStats(pet);

    if (gem.id === 'METEOR_VOLLEY') {
      const count = 4 + this.getBonusProjectileCount();
      for (let i = 0; i < count; i++) {
        const a = (Math.PI * 2 * i) / count + this.rng() * 0.5;
        this.projectiles.push({
          id: this.nextEntityId++,
          x: origin.x,
          y: origin.y,
          vx: Math.cos(a) * 380,
          vy: Math.sin(a) * 380,
          dmg: Math.round(stats.atk * 1.45 * powerMult * this.getEffectiveDmgMult()),
          element: 'FIRE',
          color: '#fb923c',
          shape: 'ARROW',
          bouncesLeft: 1,
          pierceLeft: 1 + this.runPierceBonus,
          knockback: 85,
          life: 1.25,
          fromEnemy: false,
          isFireArrow: true,
          hitIds: new Set(),
        });
      }
    } else if (gem.id === 'CHAIN_TEMPEST') {
      this.resolveElectricCast(origin.x, origin.y);
    } else if (gem.id === 'FROST_NOVA') {
      this.floor.paintCircle(origin.x, origin.y, 48, 'water');
      this.shockRings.push({ x: origin.x, y: origin.y, r: 8, maxR: 78, color: '#38bdf8', life: 0.28, maxLife: 0.28 });
      for (const e of this.enemies) {
        if (!e.dying && Math.hypot(e.x - origin.x, e.y - origin.y) <= 88) {
          e.chillTimer = 2.6;
          e.wetTimer = 2.4;
          this.damageEnemy(e, Math.round(stats.atk * 1.1 * powerMult * this.getEffectiveDmgMult()), 'WATER', null, '#38bdf8', 70, e.x - origin.x, e.y - origin.y);
        }
      }
    } else if (gem.id === 'BLOOD_SIPHON') {
      const count = 3 + this.getBonusProjectileCount();
      for (let i = 0; i < count; i++) {
        const a = this.elapsed + (Math.PI * 2 * i) / count;
        this.projectiles.push({
          id: this.nextEntityId++,
          x: origin.x,
          y: origin.y,
          vx: Math.cos(a) * 340,
          vy: Math.sin(a) * 340,
          dmg: Math.round(stats.atk * 1.3 * powerMult * this.getEffectiveDmgMult()),
          element: 'BLOOD',
          color: '#ef4444',
          shape: 'SCYTHE',
          bouncesLeft: 2,
          pierceLeft: 4 + this.runPierceBonus,
          knockback: 95,
          life: 1.3,
          fromEnemy: false,
          isFireArrow: false,
          zHeight: this.player.zHeight + 12,
          hitIds: new Set(),
        });
      }
    } else if (gem.id === 'ACID_FLASK') {
      const conv = this.floor.transmute(origin.x, origin.y, 56, 'water', 'oil');
      if (conv === 0) this.floor.paintCircle(origin.x, origin.y, 42, 'oil');
      this.shockRings.push({ x: origin.x, y: origin.y, r: 6, maxR: 56, color: '#c084fc', life: 0.26, maxLife: 0.26 });
    }
  }

  cyclePlayerArm(): PlayerArmId {
    const order: PlayerArmId[] = ['bolts', 'warp_spear', 'aegis_shield', 'heavy_blade'];
    const nextIdx = (order.indexOf(this.activeArm) + 1) % order.length;
    this.activeArm = order[nextIdx];
    this.player.chargeTime = 0;
    this.player.wasFiring = false;
    const labelMap: Record<PlayerArmId, { label: string; color: string }> = {
      bolts: { label: 'ARM: PLASMA BOLTS', color: '#fde047' },
      warp_spear: { label: 'ARM: PHASE LANCE (HOLD TO BLINK)', color: '#e879f9' },
      aegis_shield: { label: 'ARM: RAM BUMPER (PARRY & REBOUND)', color: '#38bdf8' },
      heavy_blade: { label: 'ARM: HEAVY BLADE RIG (CLEAVE/CYCLONE/FLICKER)', color: '#f59e0b' },
    };
    const info = labelMap[this.activeArm];
    this.addFloatingText(this.player.x, this.player.y - 26, info.label, info.color, 0.85);
    this.callbacks.onSound?.('coin', 1);
    return this.activeArm;
  }

  triggerWarpLightningChain(
    originX: number,
    originY: number,
    arrivalDmg: number,
    color = '#fde047',
    initialStruck?: Set<Enemy>,
    maxChains = 6
  ): void {
    const struck = initialStruck ? new Set<Enemy>(initialStruck) : new Set<Enemy>();
    const chainRange: number = REACTION_CONSTANTS.baseArcRange;
    const chainDmg = Math.max(1, Math.round(arrivalDmg * 0.72));
    const chainSegs: Array<{ x1: number; y1: number; z1?: number; x2: number; y2: number; z2?: number }> = [];
    let chainedCount = 0;

    let frontier: Enemy[] = [...struck];
    if (frontier.length === 0) {
      let nearest: Enemy | null = null;
      let bestDist: number = chainRange;
      for (const cand of this.enemies) {
        if (cand.dying) continue;
        const edgeDist = Math.max(0, Math.hypot(cand.x - originX, cand.y - originY) - cand.radius);
        if (edgeDist <= bestDist) {
          bestDist = edgeDist;
          nearest = cand;
        }
      }
      if (nearest) {
        struck.add(nearest);
        frontier = [nearest];
        chainedCount++;
        chainSegs.push({ x1: originX, y1: originY, z1: 12, x2: nearest.x, y2: nearest.y, z2: nearest.zHeight + 12 });
        this.damageEnemy(nearest, chainDmg, 'LIGHTNING', 'ARC!', '#fde047', 85, nearest.x - originX, nearest.y - originY);
        for (let k = 0; k < 4; k++) {
          this.spawnParticle(nearest.x, nearest.y, (this.rng() - 0.5) * 140, (this.rng() - 0.5) * 140, color, 0.18, 2.5);
        }
      }
    }

    for (let hop = 0; hop < 3 && frontier.length > 0 && chainedCount < maxChains; hop++) {
      const nextFrontier: Enemy[] = [];
      for (const src of frontier) {
        if (chainedCount >= maxChains) break;
        let best: Enemy | null = null;
        let bestDist: number = chainRange;
        for (const cand of this.enemies) {
          if (cand.dying || struck.has(cand)) continue;
          const edgeDist = Math.max(0, Math.hypot(cand.x - src.x, cand.y - src.y) - cand.radius);
          if (edgeDist <= bestDist) {
            bestDist = edgeDist;
            best = cand;
          }
        }
        if (best) {
          struck.add(best);
          nextFrontier.push(best);
          chainedCount++;
          chainSegs.push({ x1: src.x, y1: src.y, z1: src.zHeight + 12, x2: best.x, y2: best.y, z2: best.zHeight + 12 });
          this.damageEnemy(best, chainDmg, 'LIGHTNING', 'ARC!', '#fde047', 85, best.x - src.x, best.y - src.y);
          for (let k = 0; k < 4; k++) {
            this.spawnParticle(best.x, best.y, (this.rng() - 0.5) * 140, (this.rng() - 0.5) * 140, '#fde047', 0.18, 2.5);
          }
        }
      }
      frontier = nextFrontier;
    }

    if (chainSegs.length > 0) {
      this.lightningArcs.push({ segments: chainSegs, life: 0.26, maxLife: 0.26, color: '#fde047' });
    }
  }

  executeTeleport(destX: number, destY: number, color = '#ef4444'): void {
    const p = this.player;
    const prevX = p.x;
    const prevY = p.y;
    const nx = destX;
    const ny = destY;

    this.shockRings.push({ x: prevX, y: prevY, r: 8, maxR: 46, color, life: 0.22, maxLife: 0.22 });
    this.lightningArcs.push({
      segments: [{ x1: prevX, y1: prevY, x2: nx, y2: ny }],
      life: 0.24,
      maxLife: 0.24,
      color,
    });
    for (let i = 0; i < 10; i++) {
      this.spawnParticle(prevX, prevY, (this.rng() - 0.5) * 160, (this.rng() - 0.5) * 160, color, 0.24, 3.5);
    }

    p.x = nx;
    p.y = ny;
    p.vx = 0;
    p.vy = 0;
    p.invulnTimer = Math.max(p.invulnTimer, 0.35);
    p.squashX = 0.78;
    p.squashY = 1.26;

    const arrivalRadius = 92;
    const arrivalDmg = Math.round((24 + (this.level - 1) * 4) * this.getEffectiveDmgMult());
    this.shockRings.push({ x: nx, y: ny, r: 12, maxR: arrivalRadius, color: '#fde047', life: 0.28, maxLife: 0.28 });
    this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.28);
    for (let i = 0; i < 12; i++) {
      this.spawnParticle(nx, ny, (this.rng() - 0.5) * 200, (this.rng() - 0.5) * 200, '#fde047', 0.28, 3.5);
    }

    const struck = new Set<Enemy>();
    for (const e of this.enemies) {
      if (!e.dying && Math.hypot(e.x - nx, e.y - ny) <= arrivalRadius + e.radius) {
        struck.add(e);
        this.damageEnemy(e, arrivalDmg, 'LIGHTNING', 'WARP!', color, 155, e.x - nx, e.y - ny);
      }
    }

    this.triggerWarpLightningChain(nx, ny, arrivalDmg, '#fde047', struck, 6);
    this.floor.electrifyAt(prevX, prevY, { pulseDuration: 0.35 }, (ev) => this.handleReactionEvent(ev));

    // Mid-Air Cross-Pollination: blinking through Steam detonates a wide Shock-Cloud
    const pathDx = nx - prevX;
    const pathDy = ny - prevY;
    const pathLenSq = Math.max(1, pathDx * pathDx + pathDy * pathDy);
    let hitSteam = false;
    for (const sc of this.steamClouds) {
      const t = Math.max(0, Math.min(1, ((sc.x - prevX) * pathDx + (sc.y - prevY) * pathDy) / pathLenSq));
      const cxPt = prevX + t * pathDx;
      const cyPt = prevY + t * pathDy;
      if (Math.hypot(sc.x - cxPt, sc.y - cyPt) <= sc.r + 36) {
        hitSteam = true;
        sc.life = 0;
      }
    }
    if (hitSteam) {
      const cloudRadius = 240;
      const cloudDmg = Math.round(arrivalDmg * 1.45);
      this.shockRings.push({ x: nx, y: ny, r: 24, maxR: cloudRadius, color: '#e2e8f0', life: 0.4, maxLife: 0.4 });
      for (const e of this.enemies) {
        if (!e.dying && Math.hypot(e.x - nx, e.y - ny) <= cloudRadius + e.radius) {
          this.damageEnemy(e, cloudDmg, 'LIGHTNING', 'SHOCK-CLOUD!', '#e2e8f0', 145, e.x - nx, e.y - ny);
          e.stunTimer = Math.max(e.stunTimer, 0.9);
        }
      }
      this.addFloatingText(nx, ny - 38, 'STEAM SHOCK-CLOUD!', '#e2e8f0', 0.95);
      this.callbacks.onSound?.('heavy');
    }

    // Trigger any Combo Anchors along arrival zone (Rod amplifies chain / Drum detonates)
    for (const anchor of this.comboAnchors) {
      if (anchor.life > 0 && Math.hypot(anchor.x - nx, anchor.y - ny) <= arrivalRadius + anchor.radius) {
        this.detonateAnchor(anchor, 'LIGHTNING', 180);
      }
    }

    this.triggerTaggedProc('On-Blink', nx, ny);
    this.ensureSectorPuddles(nx, ny);

    this.addFloatingText(nx, ny - 26, 'WARP BLINK!', color, 0.7);
    this.callbacks.onSound?.('dash');
  }

  handlePrimaryPress(aimX: number, aimY: number): void {
    if (this.gameOver || this.waveCleared || this.pendingDraft) return;
    this.player.chargeAimX = aimX;
    this.player.chargeAimY = aimY;
    this.player.wasFiring = true;
    if (this.activeArm === 'warp_spear' || this.activeArm === 'heavy_blade') {
      if (this.player.fireCd <= 0) {
        this.player.chargeTime = Math.max(this.player.chargeTime, 0.001);
      }
    } else {
      this.firePlayerPrimary(aimX, aimY);
    }
  }

  handlePrimaryRelease(aimX: number, aimY: number): void {
    this.player.chargeAimX = aimX;
    this.player.chargeAimY = aimY;
    if ((this.activeArm === 'warp_spear' || this.activeArm === 'heavy_blade') && this.player.chargeTime > 0) {
      const ratio = this.player.chargeTime / this.player.chargeMax;
      this.player.chargeTime = 0;
      this.player.wasFiring = false;
      this.firePlayerPrimary(aimX, aimY, { chargeRatio: ratio });
      return;
    }
    this.player.chargeTime = 0;
    this.player.wasFiring = false;
  }

  firePlayerPrimary(
    aimX: number,
    aimY: number,
    options?: { forceCharged?: boolean; chargeRatio?: number }
  ): boolean {
    if (this.gameOver || this.waveCleared || this.pendingDraft) return false;
    const p = this.player;
    if (p.fireCd > 0) return false;

    const { mount } = getActiveSquadPets(this.kennel);
    const mountStats = mount
      ? compilePetCombatStats(mount)
      : { atk: 12, atkSpeedMult: 1, multishot: 0, pierce: 0, bounces: 0, spdBonus: 0 };
    const totalRateMult =
      (hasRelic(this.shop, 'royal_edict') ? 1.22 : 1.0) *
      this.runFireRateMult *
      (this.frenzyBuffTimer > 0 ? 1.45 : 1.0) *
      Math.max(1, mountStats.atkSpeedMult * 0.9);

    const isDashStrike = p.dashTimer > 0 || p.dashStrikeTimer > 0;
    if (isDashStrike) {
      p.dashStrikeTimer = 0;
    }

    const baseAng = Math.atan2(aimY - p.y, aimX - p.x);
    p.facing = Math.cos(baseAng) >= 0 ? 1 : -1;
    p.squashX = 1.16;
    p.squashY = 0.86;

    const extraProj = this.getBonusProjectileCount();
    const extraPierce = this.runPierceBonus;
    const dmgMult = this.getEffectiveDmgMult();

    if (this.activeArm === 'warp_spear') {
      const isCharged = Boolean(options?.forceCharged || (options?.chargeRatio ?? 0) >= 1);
      p.fireCd = (isCharged ? 0.28 : 0.34) / Math.max(0.6, totalRateMult);
      const aimDist = Math.hypot(aimX - p.x, aimY - p.y);
      const speed = isCharged ? 690 : 550;
      const targetDist = Math.max(130, Math.min(340, aimDist));
      const life = isCharged ? targetDist / speed : 1.05;
      const baseDmg = 26 + (this.level - 1) * 4 + Math.round(mountStats.atk * 0.55);
      const dmg = Math.round(baseDmg * (isCharged ? 1.75 : 1.0) * (isDashStrike ? 1.25 : 1.0) * dmgMult);
      const spearColor = isCharged ? '#ef4444' : '#c084fc';
      const shots = 1 + extraProj + Math.min(2, mountStats.multishot);

      for (let s = 0; s < shots; s++) {
        // Primary spear (s === 0) follows exact red-arrow destination and teleports; extra spears fan & chain lightning
        const pair = s === 0 ? 0 : Math.ceil(s / 2);
        const sign = s % 2 === 1 ? 1 : -1;
        const ang = baseAng + (s === 0 ? 0 : sign * pair * 0.16);
        const isPrimaryWarp = isCharged && s === 0;
        const isChainWing = isCharged && s > 0;

        this.projectiles.push({
          id: this.nextEntityId++,
          x: p.x + Math.cos(ang) * 16,
          y: p.y + Math.sin(ang) * 16,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed,
          dmg,
          element: isCharged ? 'LIGHTNING' : 'PHYSICAL',
          color: spearColor,
          shape: 'SPEAR',
          bouncesLeft: 0,
          pierceLeft: (isCharged ? 5 : 3) + mountStats.pierce + extraPierce,
          knockback: isCharged ? 160 : 115,
          life,
          fromEnemy: false,
          isFireArrow: false,
          warpOnEnd: isPrimaryWarp,
          chainOnEnd: isChainWing,
          zHeight: p.zHeight + 12,
          hitIds: new Set(),
        });
      }

      for (let i = 0; i < (isCharged ? 8 : 4); i++) {
        const jAng = baseAng + (this.rng() - 0.5) * 0.5;
        const spd = 110 + this.rng() * 120;
        this.spawnParticle(
          p.x + Math.cos(baseAng) * 14,
          p.y + Math.sin(baseAng) * 14,
          Math.cos(jAng) * spd,
          Math.sin(jAng) * spd,
          spearColor,
          0.2,
          3.5
        );
      }

      if (isCharged) {
        this.shockRings.push({ x: p.x, y: p.y, r: 8, maxR: 42, color: '#ef4444', life: 0.18, maxLife: 0.18 });
        this.callbacks.onSound?.('heavy');
      } else {
        this.callbacks.onSound?.('shot', 1);
      }
      return true;
    }

    if (this.activeArm === 'heavy_blade') {
      return this.fireHeavyMelee(aimX, aimY, {
        chargeRatio: options?.chargeRatio ?? 0,
        forceCharged: Boolean(options?.forceCharged),
        isDashStrike,
        totalRateMult,
        dmgMult,
      });
    }

    if (this.activeArm === 'aegis_shield') {
      p.fireCd = (isDashStrike ? 0.28 : 0.36) / Math.max(0.6, totalRateMult);
      // Timed Parry check: reflect nearby enemy projectiles & stun close attackers, refilling Dash charges
      let parried = 0;
      for (const ep of this.projectiles) {
        if (ep.fromEnemy && Math.hypot(ep.x - p.x, ep.y - p.y) <= 82) {
          ep.fromEnemy = false;
          ep.vx *= -1.6;
          ep.vy *= -1.6;
          ep.dmg = Math.round(ep.dmg * 2.5 * dmgMult);
          ep.color = '#38bdf8';
          ep.hitIds.clear();
          parried++;
        }
      }
      for (const foe of this.enemies) {
        if (!foe.dying && foe.aiState === 'charge' && Math.hypot(foe.x - p.x, foe.y - p.y) <= 82 + foe.radius) {
          foe.stunTimer = Math.max(foe.stunTimer, 1.4);
          foe.aiState = 'recover';
          this.damageEnemy(foe, Math.round(28 * dmgMult), 'PHYSICAL', 'PARRY!', '#38bdf8', 220, foe.x - p.x, foe.y - p.y);
          parried++;
        }
      }
      if (parried > 0) {
        this.triggerTaggedProc('On-Parry', p.x, p.y);
        this.shockRings.push({ x: p.x, y: p.y, r: 10, maxR: 88, color: '#38bdf8', life: 0.26, maxLife: 0.26 });
        this.addFloatingText(p.x, p.y - 30, 'TIMED PARRY! CHARGES FULL', '#38bdf8', 0.85);
        this.callbacks.onSound?.('heavy');
      }

      const baseDmg = 22 + (this.level - 1) * 3 + Math.round(mountStats.atk * 0.45);
      const tailRamBonus = hasRelic(this.shop, 'ram_thruster') ? 2.2 : 1.0;
      const dmg = Math.round(baseDmg * (isDashStrike ? 1.3 : 1.0) * dmgMult * tailRamBonus);
      const shots = (isDashStrike ? 2 : 1) + extraProj;
      const speed = 460;
      const bouncesLeft = 5 + (hasRelic(this.shop, 'royal_edict') ? 1 : 0) + mountStats.bounces;

      for (let s = 0; s < shots; s++) {
        const a = baseAng + (shots === 1 ? 0 : (s - (shots - 1) / 2) * 0.2);
        this.projectiles.push({
          id: this.nextEntityId++,
          x: p.x + Math.cos(a) * 15,
          y: p.y + Math.sin(a) * 15,
          vx: Math.cos(a) * speed,
          vy: Math.sin(a) * speed,
          dmg,
          element: 'PHYSICAL',
          color: isDashStrike ? '#fde047' : '#38bdf8',
          shape: 'SHIELD',
          bouncesLeft,
          pierceLeft: extraPierce,
          knockback: 210,
          life: 2.1,
          fromEnemy: false,
          isFireArrow: false,
          hitIds: new Set(),
        });
      }

      for (let i = 0; i < 4; i++) {
        const jAng = baseAng + (this.rng() - 0.5) * 0.7;
        this.spawnParticle(
          p.x + Math.cos(baseAng) * 12,
          p.y + Math.sin(baseAng) * 12,
          Math.cos(jAng) * 120,
          Math.sin(jAng) * 120,
          '#38bdf8',
          0.18,
          3
        );
      }
      if (isDashStrike) {
        this.addFloatingText(p.x, p.y - 24, 'TAIL-RAM!', '#38bdf8', 0.55);
      }
      this.callbacks.onSound?.('shot', -1);
      return true;
    }

    if (hasRelic(this.shop, 'ram_thruster')) {
      this.addFloatingText(p.x, p.y - 24, 'BOLTS DISABLED (3× DASH RAM)', '#f59e0b', 0.55);
      return false;
    }

    p.fireCd = (isDashStrike ? 0.18 : 0.21) / Math.max(0.6, totalRateMult);

    const tool = this.activeElemTool;
    const elemMap: Record<ElemTool, { element: ElementType; color: string; shape: Projectile['shape'] }> = {
      water: { element: 'WATER', color: '#38bdf8', shape: 'ARROW' },
      oil: { element: 'OIL', color: '#c084fc', shape: 'ORB' },
      fire: { element: 'FIRE', color: '#fb923c', shape: 'ARROW' },
      shock: { element: 'LIGHTNING', color: '#facc15', shape: 'BOLT' },
    };
    const style = elemMap[tool];

    const baseDmg = 18 + (this.level - 1) * 3 + Math.round(mountStats.atk * 0.45);
    const dmg = Math.round(baseDmg * (isDashStrike ? 1.4 : 1.0) * dmgMult);
    const shots = (isDashStrike ? 3 : 1) + Math.min(2, mountStats.multishot) + extraProj;
    const spreadStep = isDashStrike ? 0.15 : 0.12;
    const speed = isDashStrike ? 620 : 570;

    for (let s = 0; s < shots; s++) {
      const a = baseAng + (shots === 1 ? 0 : (s - (shots - 1) / 2) * spreadStep);
      this.projectiles.push({
        id: this.nextEntityId++,
        x: p.x + Math.cos(a) * 14,
        y: p.y + Math.sin(a) * 14,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        dmg,
        element: style.element,
        color: isDashStrike ? '#fde047' : style.color,
        shape: style.shape,
        bouncesLeft: hasRelic(this.shop, 'royal_edict') ? 1 : 0,
        pierceLeft: (isDashStrike ? 2 : 1) + mountStats.pierce + extraPierce,
        knockback: isDashStrike ? 135 : 80,
        life: 1.15,
        fromEnemy: false,
        isFireArrow: false,
        zHeight: p.zHeight + 12,
        hitIds: new Set(),
      });
    }

    for (let i = 0; i < (isDashStrike ? 7 : 3); i++) {
      const jAng = baseAng + (this.rng() - 0.5) * 0.6;
      const spd = 90 + this.rng() * 110;
      this.spawnParticle(
        p.x + Math.cos(baseAng) * 12,
        p.y + Math.sin(baseAng) * 12,
        Math.cos(jAng) * spd,
        Math.sin(jAng) * spd,
        isDashStrike ? '#fde047' : style.color,
        0.16,
        3
      );
    }

    if (isDashStrike) {
      this.shockRings.push({ x: p.x, y: p.y, r: 10, maxR: 44, color: '#fde047', life: 0.18, maxLife: 0.18 });
      this.addFloatingText(p.x, p.y - 24, 'DASH-STRIKE!', '#fde047', 0.55);
    }

    this.callbacks.onSound?.('shot', isDashStrike ? 2 : 0);
    return true;
  }

  fireHeavyMelee(
    aimX: number,
    aimY: number,
    ctx: { chargeRatio: number; forceCharged: boolean; isDashStrike: boolean; totalRateMult: number; dmgMult: number }
  ): boolean {
    const p = this.player;
    const baseAng = Math.atan2(aimY - p.y, aimX - p.x);
    const isCharged = ctx.forceCharged || ctx.chargeRatio >= 1;
    p.fireCd = (isCharged ? 0.26 : 0.34) / Math.max(0.6, ctx.totalRateMult);
    const baseDmg = Math.round((34 + (this.level - 1) * 5) * ctx.dmgMult * (isCharged ? 1.55 : 1.0));

    // Aerial Plunge Slam trigger when airborne!
    if (p.zHeight > 18 && !p.isPlunging) {
      p.isPlunging = true;
      p.vz = -680;
      p.vx = Math.cos(baseAng) * 240;
      p.vy = Math.sin(baseAng) * 240;
      p.invulnTimer = Math.max(p.invulnTimer, 0.35);
      this.addFloatingText(p.x, p.y - 20, 'PLUNGE DIVE!', '#f59e0b', 0.65, p.zHeight);
      this.callbacks.onSound?.('dash');
      return true;
    }

    // Condition_Dash: Cyclone Tornado spin + 2.1x bowling + pulls oil / burning_oil
    if (ctx.isDashStrike) {
      const spinRadius = 118;
      this.shockRings.push({ x: p.x, y: p.y, r: 14, maxR: spinRadius, color: '#fb923c', life: 0.32, maxLife: 0.32 });
      const cs = this.floor.cellSize;
      const pulledCells: Array<{ tx: number; ty: number; burning: boolean }> = [];
      for (const cell of this.floor.cells.values()) {
        if (cell.material !== 'oil' && cell.material !== 'burning_oil') continue;
        const cellX = (cell.gx + 0.5) * cs;
        const cellY = (cell.gy + 0.5) * cs;
        if (Math.hypot(cellX - p.x, cellY - p.y) <= 150) {
          pulledCells.push({
            tx: p.x + (cellX - p.x) * 0.45,
            ty: p.y + (cellY - p.y) * 0.45,
            burning: cell.material === 'burning_oil',
          });
        }
      }
      for (const pc of pulledCells) {
        this.floor.paintCircle(pc.tx, pc.ty, 22, 'oil');
        if (pc.burning) {
          this.floor.igniteAt(pc.tx, pc.ty, { hopDelay: 0.03 }, (ev) => this.handleReactionEvent(ev));
        }
      }
      for (const e of this.enemies) {
        if (!e.dying && Math.hypot(e.x - p.x, e.y - p.y) <= spinRadius + e.radius) {
          this.damageEnemy(e, Math.round(baseDmg * 1.25), 'PHYSICAL', 'CYCLONE!', '#fb923c', 260, e.x - p.x, e.y - p.y);
        }
      }
      for (const anchor of this.comboAnchors) {
        if (anchor.life > 0 && Math.hypot(anchor.x - p.x, anchor.y - p.y) <= spinRadius + anchor.radius) {
          this.detonateAnchor(anchor, 'FIRE', 260);
        }
      }
      this.overdriveCharge = Math.min(100, this.overdriveCharge + 16);
      this.addFloatingText(p.x, p.y - 28, 'CYCLONE TORNADO!', '#fb923c', 0.75);
      this.callbacks.onSound?.('heavy');
      return true;
    }

    // Condition_Wet_Or_Charge: Flicker-Strike multi-teleport across Wet/electrified targets
    const pCell = this.floor.sampleAt(p.x, p.y);
    const flickerCandidates = this.enemies
      .filter((e) => !e.dying && Math.hypot(e.x - p.x, e.y - p.y) <= 320)
      .sort((a, b) => {
        const aWet = a.wetTimer > 0 ? 0 : 1;
        const bWet = b.wetTimer > 0 ? 0 : 1;
        return aWet - bWet || Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y);
      });
    if ((isCharged || pCell.material === 'water' || this.overdriveCharge >= 50) && flickerCandidates.length > 0 && flickerCandidates.some((e) => e.wetTimer > 0 || isCharged)) {
      const hops = flickerCandidates.slice(0, 4);
      const segs: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
      let curX = p.x;
      let curY = p.y;
      for (const t of hops) {
        segs.push({ x1: curX, y1: curY, x2: t.x, y2: t.y });
        curX = t.x;
        curY = t.y;
        this.damageEnemy(t, Math.round(baseDmg * 1.15), 'LIGHTNING', 'FLICKER!', '#fde047', 120, t.x - p.x, t.y - p.y);
        this.floor.electrifyAt(t.x, t.y, { pulseDuration: 0.32 }, (ev) => this.handleReactionEvent(ev));
      }
      p.x = curX;
      p.y = curY;
      p.invulnTimer = Math.max(p.invulnTimer, 0.35);
      this.overdriveCharge = Math.max(0, this.overdriveCharge - 35);
      this.lightningArcs.push({ segments: segs, life: 0.28, maxLife: 0.28, color: '#fde047' });
      this.addFloatingText(p.x, p.y - 28, `FLICKER-STRIKE ×${hops.length}!`, '#fde047', 0.8);
      this.callbacks.onSound?.('dash');
      return true;
    }

    // BaseHold: Heavy cleave + builds OverdriveCharge
    const reach = 108;
    const cleaveX = p.x + Math.cos(baseAng) * 44;
    const cleaveY = p.y + Math.sin(baseAng) * 44;
    this.shockRings.push({ x: cleaveX, y: cleaveY, r: 10, maxR: 72, color: '#f59e0b', life: 0.22, maxLife: 0.22 });
    this.projectiles.push({
      id: this.nextEntityId++,
      x: cleaveX,
      y: cleaveY,
      vx: Math.cos(baseAng) * 340,
      vy: Math.sin(baseAng) * 340,
      dmg: baseDmg,
      element: 'PHYSICAL',
      color: '#f59e0b',
      shape: 'BLADE',
      bouncesLeft: 0,
      pierceLeft: 6,
      knockback: 210,
      life: 0.24,
      fromEnemy: false,
      isFireArrow: false,
      hitIds: new Set(),
    });
    for (const e of this.enemies) {
      if (!e.dying && Math.hypot(e.x - cleaveX, e.y - cleaveY) <= reach * 0.72 + e.radius) {
        this.damageEnemy(e, baseDmg, 'PHYSICAL', isCharged ? 'CLEAVE!' : null, '#f59e0b', 210, e.x - p.x, e.y - p.y);
      }
    }
    for (const anchor of this.comboAnchors) {
      if (anchor.life > 0 && Math.hypot(anchor.x - cleaveX, anchor.y - cleaveY) <= reach * 0.72 + anchor.radius) {
        this.detonateAnchor(anchor, 'PHYSICAL', 210);
      }
    }
    this.overdriveCharge = Math.min(100, this.overdriveCharge + 18);
    this.callbacks.onSound?.('heavy');
    return true;
  }

  castElementalTool(tx: number, ty: number): boolean {
    if (!this.enableFloorAlchemy) return false;
    const tool = this.activeElemTool;
    if (this.elemCooldowns[tool] > 0) return false;
    const cdr = (hasRelic(this.shop, 'street_chemist') ? 0.7 : 1.0) * this.getHasteMult();
    this.elemCooldowns[tool] = this.elemMaxCooldowns[tool] * cdr;

    const rMult = hasRelic(this.shop, 'mutant_splice') ? 1.25 : 1.0;
    const targetX = tx;
    const targetY = ty;

    if (tool === 'water') {
      this.floor.paintCircle(targetX, targetY, 56 * rMult, 'water', (ev) => this.handleReactionEvent(ev));
      this.shockRings.push({ x: targetX, y: targetY, r: 8, maxR: 54 * rMult, color: '#38bdf8', life: 0.22, maxLife: 0.22 });
      for (let i = 0; i < 10; i++) {
        this.spawnParticle(targetX, targetY, (this.rng() - 0.5) * 130, (this.rng() - 0.5) * 130, '#38bdf8', 0.25);
      }
      this.callbacks.onSound?.('shot', -1);
    } else if (tool === 'oil') {
      const converted = this.floor.transmute(targetX, targetY, 60 * rMult, 'water', 'oil', (ev) => this.handleReactionEvent(ev));
      if (converted === 0) {
        this.floor.paintCircle(targetX, targetY, 44 * rMult, 'oil');
      } else {
        this.addFloatingText(targetX, targetY - 14, 'TRANSMUTE OIL!', '#c084fc', 0.65);
      }
      this.shockRings.push({ x: targetX, y: targetY, r: 8, maxR: 58 * rMult, color: '#a855f7', life: 0.26, maxLife: 0.26 });
      this.callbacks.onSound?.('shot', -2);
    } else if (tool === 'fire') {
      const baseAng = Math.atan2(targetY - this.player.y, targetX - this.player.x);
      this.player.facing = Math.cos(baseAng) >= 0 ? 1 : -1;
      const shots = 1 + this.getBonusProjectileCount();
      for (let s = 0; s < shots; s++) {
        const a = baseAng + (shots === 1 ? 0 : (s - (shots - 1) / 2) * 0.14);
        this.projectiles.push({
          id: this.nextEntityId++,
          x: this.player.x,
          y: this.player.y,
          vx: Math.cos(a) * 540,
          vy: Math.sin(a) * 540,
          dmg: Math.round(24 * this.getEffectiveDmgMult()),
          element: 'FIRE',
          color: '#f97316',
          shape: 'ARROW',
          bouncesLeft: 0,
          pierceLeft: 2 + this.runPierceBonus,
          knockback: 90,
          life: 1.2,
          fromEnemy: false,
          isFireArrow: true,
          hitIds: new Set(),
        });
      }
      this.callbacks.onSound?.('shot', 1);
    } else if (tool === 'shock') {
      this.resolveElectricCast(targetX, targetY);
      this.callbacks.onSound?.('heavy');
    }
    return true;
  }

  private handleReactionEvent(ev: { type: string; x: number; y: number }): void {
    this.callbacks.onReaction?.(ev.type);
    if (ev.type === 'steam') {
      this.reactionCounts.steam++;
      this.steamClouds.push({ x: ev.x, y: ev.y, r: 78, life: 5.5 });
      if (this.steamClouds.length > 16) this.steamClouds.shift();
    } else if (ev.type === 'transmute_oil') this.reactionCounts.transmute_oil++;
    else if (ev.type === 'ignite_pool') {
      this.reactionCounts.ignite_pool++;
      this.triggerTaggedProc('On-Oil-Ignite', ev.x, ev.y);
    } else if (ev.type === 'shock_pool') this.reactionCounts.shock_pool++;
    this.reactionCounts.total++;
    if (ev.type === 'steam') {
      for (let i = 0; i < 6; i++) {
        this.spawnParticle(ev.x, ev.y, (this.rng() - 0.5) * 65, -25 - this.rng() * 55, '#e2e8f0', 0.35);
      }
    }
  }

  private triggerShockOnEnemy(e: Enemy): void {
    const isWet = e.wetTimer > 0;
    const dmg = Math.round(REACTION_CONSTANTS.baseShockDamage * (isWet ? 1.45 : 1.0) * this.runOverloadMult);
    e.stunTimer = Math.max(e.stunTimer, REACTION_CONSTANTS.baseShockStun);
    e.shockCooldown = 0.42;
    this.damageEnemy(e, dmg, 'LIGHTNING', isWet ? 'CONDUCT!' : 'ZAP!', '#facc15', 45, 0, 0);

    if (e.burnTimer > 0 || e.oiledTimer > 0) {
      e.burnTimer = 0;
      e.oiledTimer = 0;
      this.reactionCounts.overload++;
      this.reactionCounts.total++;
      const mult = hasRelic(this.shop, 'overload_cap') ? 2.2 : 1.45;
      const radius = hasRelic(this.shop, 'overload_cap') ? 105 : 76;
      const blastDmg = Math.round(dmg * mult * this.runOverloadMult);
      this.shockRings.push({ x: e.x, y: e.y, r: 10, maxR: radius, color: '#f472b6', life: 0.32, maxLife: 0.32 });
      this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.38);
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.04);
      for (let i = 0; i < 16; i++) {
        this.spawnParticle(e.x, e.y, (this.rng() - 0.5) * 230, (this.rng() - 0.5) * 230, '#facc15', 0.35);
      }
      for (const other of this.enemies) {
        if (!other.dying && Math.hypot(other.x - e.x, other.y - e.y) <= radius + other.radius) {
          this.damageEnemy(other, blastDmg, 'FIRE', 'OVERLOAD!', '#f472b6', 140, other.x - e.x, other.y - e.y);
        }
      }
    }
  }

  resolveElectricCast(x: number, y: number): void {
    const energized = this.floor.electrifyAt(x, y, { pulseDuration: 0.48 }, (ev) => this.handleReactionEvent(ev));
    const struck = new Set<Enemy>();
    const segs: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];

    for (const e of this.enemies) {
      if (e.dying) continue;
      const cell = energized.length > 0 ? this.floor.sampleAt(e.x, e.y) : null;
      if ((cell && cell.material === 'water' && cell.shockTimer > 0) || Math.hypot(e.x - x, e.y - y) <= 62 + e.radius) {
        struck.add(e);
        this.triggerShockOnEnemy(e);
        segs.push({ x1: x, y1: y, x2: e.x, y2: e.y });
      }
    }

    let frontier = [...struck];
    for (let j = 0; j < 3 && frontier.length > 0; j++) {
      const next: Enemy[] = [];
      for (const src of frontier) {
        let best: Enemy | null = null;
        let bd: number = REACTION_CONSTANTS.baseArcRange;
        for (const cand of this.enemies) {
          if (cand.dying || struck.has(cand)) continue;
          const d = Math.hypot(cand.x - src.x, cand.y - src.y);
          if (d < bd && (cand.wetTimer > 0 || j === 0)) {
            bd = d;
            best = cand;
          }
        }
        if (best) {
          struck.add(best);
          next.push(best);
          this.triggerShockOnEnemy(best);
          segs.push({ x1: src.x, y1: src.y, x2: best.x, y2: best.y });
        }
      }
      frontier = next;
    }

    if (energized.length > 4) {
      for (let s = 0; s < Math.min(10, Math.floor(energized.length / 8)); s++) {
        const a = energized[Math.floor(this.rng() * energized.length)];
        const b = energized[Math.floor(this.rng() * energized.length)];
        if (Math.hypot(a.x - b.x, a.y - b.y) < 120) {
          segs.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y });
        }
      }
    }

    if (hasRelic(this.shop, 'phase_shortcut') && Math.hypot(this.player.x - x, this.player.y - y) <= 150) {
      this.player.dashCd = Math.max(0, this.player.dashCd * 0.5);
      this.player.fireCd = 0;
    }

    if (segs.length === 0) {
      segs.push({ x1: x - 18, y1: y - 14, x2: x + 16, y2: y + 12 });
      segs.push({ x1: x + 16, y1: y - 14, x2: x - 14, y2: y + 14 });
    }
    this.lightningArcs.push({ segments: segs, life: 0.25, maxLife: 0.25 });
  }

  private spawnWeaponProjectile(w: OwnedWeapon, angle: number, dmgScale = 1): void {
    const def = WEAPON_DEFS[w.id];
    const tierMult = Math.pow(1.75, w.tier - 1);
    const relicDmg = hasRelic(this.shop, 'spire_bottled') ? 1.18 : 1.0;
    const extraBounce = hasRelic(this.shop, 'royal_edict') ? 1 : 0;

    this.projectiles.push({
      id: this.nextEntityId++,
      x: this.player.x,
      y: this.player.y,
      vx: Math.cos(angle) * def.speed,
      vy: Math.sin(angle) * def.speed,
      dmg: Math.round(def.baseDmg * tierMult * relicDmg * dmgScale * this.getEffectiveDmgMult()),
      element: def.element,
      color: def.color,
      shape: def.shape,
      bouncesLeft: def.bounces + extraBounce,
      pierceLeft: def.pierce + (w.tier - 1) + this.runPierceBonus,
      knockback: def.knockback,
      life: 1.85,
      fromEnemy: false,
      isFireArrow: def.id === 'pyro_bolt',
      hitIds: new Set(),
    });
  }

  spawnEnemy(archetype: EnemyArchetype, offsetX = 0): void {
    const p = this.player;
    const halfW = this.width / 2;
    const halfH = this.height / 2;
    let sx = 0;
    let sy = 0;
    const side = Math.floor(this.rng() * 4);
    if (side === 0) {
      sx = p.x - halfW - 36;
      sy = p.y + (this.rng() - 0.5) * this.height;
    } else if (side === 1) {
      sx = p.x + halfW + 36;
      sy = p.y + (this.rng() - 0.5) * this.height;
    } else if (side === 2) {
      sx = p.x + (this.rng() - 0.5) * this.width;
      sy = p.y - halfH - 36;
    } else {
      sx = p.x + (this.rng() - 0.5) * this.width;
      sy = p.y + halfH + 36;
    }

    const tierMult = this.currentMap.enemyHpMult * (1 + this.endlessCount * 0.42);
    const spdMult = this.currentMap.enemySpdMult;
    let maxHp = Math.round(24 * tierMult);
    let speed = (72 + this.currentMap.tier * 4) * spdMult;
    let radius = 12;
    let dmg = 9 + this.currentMap.tier * 2;
    let aiState: Enemy['aiState'] = 'seek';
    let wildSpeciesId: string | undefined;

    if (archetype === 'kiter') {
      maxHp = Math.round(30 * tierMult);
      speed = (64 + this.currentMap.tier * 3) * spdMult;
      radius = 13;
      dmg = 11 + this.currentMap.tier * 2;
      aiState = 'orbit';
    } else if (archetype === 'charger') {
      maxHp = Math.round(56 * tierMult);
      speed = (54 + this.currentMap.tier * 3) * spdMult;
      radius = 16;
      dmg = 15 + this.currentMap.tier * 2;
      aiState = 'seek';
    } else if (archetype === 'wild') {
      const speciesKeys = Object.keys(SPECIES_POOL);
      wildSpeciesId = speciesKeys[Math.floor(this.rng() * speciesKeys.length)];
      maxHp = Math.round(48 * tierMult);
      speed = 62 * spdMult;
      radius = 14;
      dmg = 4;
      aiState = 'orbit';
    } else if (archetype === 'boss') {
      sx = p.x + offsetX;
      sy = p.y - (halfH - 60);
      maxHp = Math.round((310 + this.endlessCount * 160) * tierMult);
      speed = 56 * spdMult;
      radius = 26;
      dmg = 18 + this.currentMap.tier;
      aiState = 'seek';
    }

    this.enemies.push({
      id: this.nextEntityId++,
      archetype,
      x: sx,
      y: sy,
      vx: 0,
      vy: 0,
      radius,
      hp: maxHp,
      maxHp,
      speed,
      dmg,
      facing: sx < this.player.x ? 1 : -1,
      flashTimer: 0,
      chillTimer: 0,
      burnTick: 0,
      bowlingCd: 0,
      koTimer: 0,
      dying: false,
      wetTimer: 0,
      oiledTimer: 0,
      burnTimer: 0,
      stunTimer: 0,
      shockCooldown: 0,
      isSlipping: false,
      aiState,
      aiTimer: 1.5 + this.rng() * 1.4,
      chargeDirX: 0,
      chargeDirY: 0,
      phase2: false,
      wildSpeciesId,
      zHeight: 0,
      vz: 0,
    });
  }

  damageEnemy(
    e: Enemy,
    amount: number,
    element: ElementType,
    label: string | null,
    colorOverride: string | null,
    knockback: number,
    kx: number,
    ky: number
  ): void {
    if (e.dying) return;
    if (e.archetype === 'boss' && this.enemies.some((p) => !p.dying && p.archetype === 'pylon' && p.bossRefId === e.id)) {
      amount = Math.max(1, Math.floor(amount * 0.5));
    }

    if (e.archetype === 'dummy') {
      if (this.dummyConfig.armor) {
        amount = Math.max(1, Math.round(amount * 0.5));
      }
      if (this.dummyConfig.weakness !== 'NONE' && element === this.dummyConfig.weakness) {
        amount = Math.round(amount * 2);
        label = label || 'WEAK!';
      }
    }

    if (e.zHeight > 14 && (element === 'LIGHTNING' || element === 'FIRE' || label === 'ARC!')) {
      amount = Math.round(amount * 1.35);
      label = label && label !== 'ANTI-AIR!' ? `${label} ANTI-AIR!` : 'ANTI-AIR!';
    }

    this.damageLog.push({ t: this.elapsed, dmg: amount });
    if (amount > this.peakHit) this.peakHit = amount;

    if (e.archetype === 'dummy' && this.dummyConfig.shield && (e.dummyShield ?? 0) > 0) {
      const absorbed = Math.min(e.dummyShield ?? 0, amount);
      e.dummyShield = (e.dummyShield ?? 0) - absorbed;
      amount -= absorbed;
      if (absorbed > 0) {
        this.addFloatingText(e.x, e.y - 24, `SHIELD -${absorbed}`, '#38bdf8', 0.45, e.zHeight);
      }
    }

    e.hp -= amount;
    e.flashTimer = 0.065;

    const kForce = knockback * (e.isSlipping ? 2.1 : 1.0);
    const km = Math.hypot(kx, ky) || 1;
    if (kForce > 0) {
      e.vx += (kx / km) * kForce;
      e.vy += (ky / km) * kForce;
      if (
        kForce >= 175 &&
        e.archetype !== 'boss' &&
        e.archetype !== 'pylon' &&
        e.archetype !== 'dummy'
      ) {
        e.vz = Math.max(e.vz, Math.min(340, 175 + kForce * 0.42));
      }
    }

    const col =
      colorOverride ||
      (element === 'FIRE'
        ? '#fb923c'
        : element === 'LIGHTNING'
        ? '#facc15'
        : element === 'WATER'
        ? '#38bdf8'
        : element === 'BLOOD'
        ? '#f87171'
        : '#f8fafc');

    if (amount > 0) {
      this.addFloatingText(e.x, e.y - 12, label ? `${label} ${amount}` : `${amount}`, col, label ? 0.65 : 0.38, e.zHeight);
    }
    for (let i = 0; i < 4; i++) {
      this.spawnParticle(e.x, e.y, (this.rng() - 0.5) * 110, (this.rng() - 0.5) * 110, col, 0.22);
    }

    if (e.archetype === 'boss' && !e.phase2 && e.hp > 0 && e.hp <= e.maxHp * 0.5) {
      e.phase2 = true;
      e.speed *= 1.25;
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.055);
      this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.5);
      for (let k = 0; k < 2; k++) {
        this.enemies.push({
          id: this.nextEntityId++,
          archetype: 'pylon',
          x: e.x + (k === 0 ? -56 : 56),
          y: e.y,
          vx: 0,
          vy: 0,
          radius: 12,
          hp: Math.round(e.maxHp * 0.16),
          maxHp: Math.round(e.maxHp * 0.16),
          speed: 0,
          dmg: 8,
          facing: 1,
          flashTimer: 0,
          chillTimer: 0,
          burnTick: 0,
          bowlingCd: 0,
          koTimer: 0,
          dying: false,
          wetTimer: 0,
          oiledTimer: 0,
          burnTimer: 0,
          stunTimer: 0,
          shockCooldown: 0,
          isSlipping: false,
          aiState: 'orbit',
          aiTimer: 0,
          chargeDirX: 0,
          chargeDirY: 0,
          phase2: false,
          bossRefId: e.id,
          orbitAng: k * Math.PI,
          zHeight: 16,
          vz: 0,
        });
      }
      this.addFloatingText(e.x, e.y - 28, 'SHIELD PYLONS!', '#e879f9', 0.9);
    }

    // Realm Guardian HP Breaks spill Water / Oil onto the track!
    if (e.archetype === 'boss' && this.heistMode && e.hp > 0) {
      const mask = e.bossLeakMask ?? 0;
      if ((mask & 1) === 0 && e.hp <= e.maxHp * 0.66) {
        e.bossLeakMask = mask | 1;
        this.floor.paintCircle(e.x, e.y, 72, 'water');
        this.addFloatingText(e.x, e.y - 30, 'COOLANT LEAK!', '#38bdf8', 0.9);
      } else if ((mask & 2) === 0 && e.hp <= e.maxHp * 0.33) {
        e.bossLeakMask = mask | 2;
        this.floor.paintCircle(e.x, e.y, 72, 'oil');
        this.addFloatingText(e.x, e.y - 30, 'OIL RUPTURE!', '#c084fc', 0.9);
      }
    }

    if (e.archetype === 'dummy') {
      e.dummyRegenTimer = 2.0;
    }

    if (e.hp <= 0) {
      if (e.archetype === 'dummy') {
        e.hp = e.maxHp;
        if (this.dummyConfig.shield) e.dummyShield = e.dummyMaxShield ?? 100;
        e.burnTimer = 0;
        e.chillTimer = 0;
        e.stunTimer = 0;
        e.flashTimer = 0.14;
        this.addFloatingText(e.x, e.y - 22, 'RESET', '#fde047', 0.55);
        return;
      }
      e.dying = true;
      e.koTimer = 0.26;
      e.vx += (kx / km) * 150;
      e.vy += (ky / km) * 150;
      this.kills++;
      if (e.wetTimer > 0) {
        this.triggerTaggedProc('On-Wet-Kill', e.x, e.y);
      }

      // Pursuit Breaker explosion: splash water/oil + electrify/ignite + 2.1x bowling
      if (e.archetype === 'pylon' && e.bossRefId === undefined) {
        const mat = e.breakerMat ?? 'water';
        this.floor.paintCircle(e.x, e.y, 78, mat, (ev) => this.handleReactionEvent(ev));
        if (mat === 'water') {
          this.floor.electrifyAt(e.x, e.y, { pulseDuration: 0.45 }, (ev) => this.handleReactionEvent(ev));
        } else {
          this.floor.igniteAt(e.x, e.y, { hopDelay: 0.028 }, (ev) => this.handleReactionEvent(ev));
        }
        this.shockRings.push({
          x: e.x,
          y: e.y,
          r: 12,
          maxR: 130,
          color: mat === 'water' ? '#38bdf8' : '#fb923c',
          life: 0.34,
          maxLife: 0.34,
        });
        for (const chaser of this.enemies) {
          if (chaser !== e && !chaser.dying && Math.hypot(chaser.x - e.x, chaser.y - e.y) <= 135) {
            this.damageEnemy(
              chaser,
              Math.round(32 * this.getEffectiveDmgMult()),
              mat === 'water' ? 'LIGHTNING' : 'FIRE',
              'BREAKER!',
              mat === 'water' ? '#38bdf8' : '#fb923c',
              290,
              chaser.x - e.x,
              chaser.y - e.y
            );
          }
        }
      }

      this.hitstopTimer = Math.max(this.hitstopTimer, e.archetype === 'boss' ? 0.08 : 0.025);
      if (e.archetype === 'boss') {
        this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.65);
        this.flashColor = '#fde047';
        this.flashAlpha = 0.35;
      }

      if (element === 'BLOOD') {
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + 2);
      }

      for (let i = 0; i < 8; i++) {
        this.spawnParticle(
          e.x,
          e.y,
          (this.rng() - 0.5) * 170,
          (this.rng() - 0.5) * 170,
          e.archetype === 'boss' ? '#fde047' : '#ef4444',
          0.32
        );
      }

      const chipVal = e.archetype === 'boss' ? 14 : e.archetype === 'charger' ? 5 : 3;
      this.pickups.push({
        id: this.nextEntityId++,
        kind: 'CHIP',
        x: e.x - 5,
        y: e.y,
        val: chipVal,
        color: '#10b981',
        magnetizing: false,
        life: 28,
      });

      if (this.rng() < (e.archetype === 'boss' ? 1.0 : 0.45)) {
        this.pickups.push({
          id: this.nextEntityId++,
          kind: 'GOLD',
          x: e.x + 6,
          y: e.y + 4,
          val: e.archetype === 'boss' ? 8 : 1,
          color: '#f59e0b',
          magnetizing: false,
          life: 28,
        });
      }

      if (e.archetype === 'wild' && this.rng() < 0.65) {
        this.pickups.push({
          id: this.nextEntityId++,
          kind: 'EGG',
          x: e.x,
          y: e.y - 4,
          val: 1,
          speciesId: e.wildSpeciesId || 'mire_wisp',
          color: '#38bdf8',
          magnetizing: false,
          life: 28,
        });
      }

      // Boss defeat opens Extraction Portal + unlocks next Atlas Tier + schedules Endless Boss
      if (e.archetype === 'boss') {
        this.bossDefeated = true;
        this.nextEndlessBossAt = this.elapsed + 24;
        if (this.heistMode) {
          this.heistPhase = 'EXTRACT';
          this.portalCountdown = this.currentMap.portalTimer;
        }
        if (!this.portalPos) {
          this.portalPos = {
            x: e.x,
            y: e.y,
          };
        }
        if (this.currentMap.tier >= this.highestTier) {
          this.highestTier = Math.min(10, this.currentMap.tier + 1);
          this.persistMeta();
        }
        this.addFloatingText(this.portalPos.x, this.portalPos.y - 26, 'PORTAL OPEN · TOUCH TO EXTRACT!', '#10b981', 1.5);
      }

      // PoE Loot Beams scaled by Atlas IIQ
      const beamRoll = this.rng();
      const dropChance =
        e.archetype === 'boss'
          ? 1.0
          : Math.min(0.85, (e.archetype === 'charger' ? 0.42 : 0.14) * this.currentMap.iiqMult);
      if (beamRoll < dropChance) {
        const tierBoost = this.currentMap.iiqMult >= 1.6 ? 1 : 0;
        const tier = Math.min(
          7,
          (e.archetype === 'boss'
            ? 4 + (this.rng() < 0.4 ? 1 : 0)
            : e.archetype === 'charger'
            ? 2 + (this.rng() < 0.35 ? 1 : 0)
            : 1 + (this.rng() < 0.25 ? 1 : 0)) + tierBoost
        );
        const item = createForgeItem(this.forge, tier);
        this.forge.altarDrops.push(item);
        this.pickups.push({
          id: this.nextEntityId++,
          kind: 'LOOT_BEAM',
          x: e.x,
          y: e.y - 6,
          val: 1,
          tier: item.tier,
          color: item.color,
          magnetizing: false,
          life: 28,
        });
        this.callbacks.onLootDrop?.(item, item.tier);
        this.callbacks.onSound?.('beam', item.tier);
      }
      this.callbacks.onSound?.(e.archetype === 'boss' ? 'heavy' : 'hit');
    }
  }

  private rollLevelDraft(): void {
    const pool = [...LEVEL_DRAFT_POOL];
    const choices: LevelDraftDef[] = [];
    for (let i = 0; i < 3 && pool.length > 0; i++) {
      const idx = Math.floor(this.rng() * pool.length);
      choices.push(pool.splice(idx, 1)[0]);
    }
    this.pendingDraft = choices;
    this.callbacks.onLevelDraft?.(choices);
  }

  step(rawDt: number, input: { x: number; y: number; aimX: number; aimY: number; firing: boolean }): void {
    if (this.gameOver || this.waveCleared || this.pendingDraft) return;

    const dt = Math.min(rawDt, 0.05);
    this.elapsed += dt;

    this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 1.9);
    this.flashAlpha = Math.max(0, this.flashAlpha - dt * 2.4);
    this.player.ghostHp += (this.player.hp - this.player.ghostHp) * Math.min(1, dt * 4.5);

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      return;
    }

    this.waveTimer = Math.max(0, this.waveTimer - dt);
    if (this.player.invulnTimer > 0) this.player.invulnTimer -= dt;
    if (this.player.dashCharges < this.player.dashMaxCharges) {
      this.player.dashCd -= dt;
      if (this.player.dashCd <= 0) {
        this.player.dashCharges++;
        this.player.dashCd =
          this.player.dashCharges < this.player.dashMaxCharges
            ? this.player.dashMaxCd * this.getHasteMult()
            : 0;
      }
    } else if (this.player.dashCd > 0) {
      this.player.dashCd = Math.max(0, this.player.dashCd - dt);
    }
    if (this.player.dashStrikeTimer > 0) this.player.dashStrikeTimer = Math.max(0, this.player.dashStrikeTimer - dt);
    if (this.player.jumpCd > 0) this.player.jumpCd = Math.max(0, this.player.jumpCd - dt);
    if (this.player.burstCd > 0) this.player.burstCd = Math.max(0, this.player.burstCd - dt);
    if (this.player.snareCd > 0) this.player.snareCd = Math.max(0, this.player.snareCd - dt);
    if (this.player.fireCd > 0) this.player.fireCd -= dt;
    if (this.frenzyBuffTimer > 0) this.frenzyBuffTimer = Math.max(0, this.frenzyBuffTimer - dt);
    if (this.collectionStreakTimer > 0) {
      this.collectionStreakTimer = Math.max(0, this.collectionStreakTimer - dt);
      if (this.collectionStreakTimer === 0) {
        this.collectionStreak = 0;
      }
    }
    for (const k of Object.keys(this.elemCooldowns) as ElemTool[]) {
      if (this.elemCooldowns[k] > 0) this.elemCooldowns[k] = Math.max(0, this.elemCooldowns[k] - dt);
    }

    if (this.aiPrimerCd > 0) this.aiPrimerCd = Math.max(0, this.aiPrimerCd - dt);
    if (this.anchorCd > 0) this.anchorCd = Math.max(0, this.anchorCd - dt);
    for (const anchor of this.comboAnchors) {
      anchor.life -= dt;
      if (anchor.pulseCd > 0) anchor.pulseCd = Math.max(0, anchor.pulseCd - dt);
      if (anchor.flashTimer > 0) anchor.flashTimer = Math.max(0, anchor.flashTimer - dt);
    }
    this.comboAnchors = this.comboAnchors.filter((a) => a.life > 0);
    for (const sc of this.steamClouds) {
      sc.life -= dt;
    }
    this.steamClouds = this.steamClouds.filter((sc) => sc.life > 0);

    if (this.heistMode && this.portalCountdown > 0) {
      this.portalCountdown = Math.max(0, this.portalCountdown - dt);
      if (this.portalCountdown <= 0) {
        this.addFloatingText(this.player.x, this.player.y - 28, 'PORTAL COLLAPSED!', '#ef4444', 1.4);
        this.gameOver = true;
        this.callbacks.onGameOver?.(false);
        return;
      }
    }

    this.player.squashX += (1 - this.player.squashX) * Math.min(1, dt * 14);
    this.player.squashY += (1 - this.player.squashY) * Math.min(1, dt * 14);

    this.floor.step(dt, (ev) => this.handleReactionEvent(ev), this.rng);

    const p = this.player;
    const { mount, allies } = getActiveSquadPets(this.kennel);
    const mountSpdBonus = mount ? compilePetCombatStats(mount).spdBonus * 6 : 0;
    const pFloor = this.floor.sampleAt(p.x, p.y);
    const hydroMult =
      pFloor.material === 'water'
        ? hasRelic(this.shop, 'hydroplane_chip')
          ? 1.38
          : this.heistMode
          ? 1.18
          : 1.0
        : 1.0;
    const moveSpd = (p.baseSpeed + mountSpdBonus) * this.runSpeedMult * hydroMult;

    if (p.dashTimer > 0) {
      p.dashTimer -= dt;
      p.x += p.dashVecX * moveSpd * 2.75 * dt;
      p.y += p.dashVecY * moveSpd * 2.75 * dt;
      this.spawnParticle(p.x, p.y + 8, 0, 0, '#38bdf8', 0.16, 4);
      if (hasRelic(this.shop, 'ram_thruster')) {
        for (const e of this.enemies) {
          if (!e.dying && (e.trampleCd ?? 0) <= 0 && Math.hypot(e.x - p.x, e.y - p.y) <= p.radius + e.radius + 14) {
            e.trampleCd = 0.25;
            this.damageEnemy(e, Math.round(68 * this.getEffectiveDmgMult()), 'PHYSICAL', '3× RAM!', '#f59e0b', 310, e.x - p.x, e.y - p.y);
          }
        }
      }
    } else {
      const mag = Math.hypot(input.x, input.y);
      const nx = mag > 0 ? input.x / mag : 0;
      const ny = mag > 0 ? input.y / mag : 0;
      if (nx !== 0) p.facing = nx > 0 ? 1 : -1;

      const cell = this.floor.sampleAt(p.x, p.y);
      const tract = cell.material === 'water' ? 0.88 : 0.76;
      const accel = moveSpd * (1 - tract) * 5.4;
      p.vx = p.vx * Math.pow(tract, dt * 60) + nx * accel * dt * 9.5;
      p.vy = p.vy * Math.pow(tract, dt * 60) + ny * accel * dt * 9.5;

      const prevX = p.x;
      const prevY = p.y;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.walkDist += Math.hypot(p.x - prevX, p.y - prevY);
    }

    if (this.heistMode) {
      const topBound = this.height / 2 - this.trackHalfHeight + p.radius;
      const botBound = this.height / 2 + this.trackHalfHeight - p.radius;
      if (p.y < topBound) {
        p.y = topBound;
        p.vy = Math.abs(p.vy) * 0.4;
      } else if (p.y > botBound) {
        p.y = botBound;
        p.vy = -Math.abs(p.vy) * 0.4;
      }
    }

    // 3D Verticality: Steam Updrafts, Gravity & Aerial Plunge Slam Landing
    if (!p.isPlunging && p.zHeight < 85 && p.vz < 120) {
      for (const sc of this.steamClouds) {
        if (Math.hypot(sc.x - p.x, sc.y - p.y) <= sc.r + 18) {
          p.vz = 375;
          p.zHeight = Math.max(p.zHeight, 4);
          this.addFloatingText(p.x, p.y - 24, 'STEAM UPDRAFT!', '#e2e8f0', 0.65, p.zHeight);
          for (const e of this.enemies) {
            if (!e.dying && e.archetype !== 'boss' && e.archetype !== 'pylon' && e.archetype !== 'dummy' && Math.hypot(e.x - sc.x, e.y - sc.y) <= sc.r + 28) {
              e.vz = Math.max(e.vz, 300);
            }
          }
          break;
        }
      }
    }

    const prevZ = p.zHeight;
    if (p.zHeight > 0 || p.vz > 0) {
      p.vz -= 940 * dt;
      p.zHeight += p.vz * dt;
      if (p.zHeight <= 0) {
        const impactVz = p.vz;
        const wasPlunging = p.isPlunging;
        p.zHeight = 0;
        p.vz = 0;
        p.isPlunging = false;
        if (wasPlunging || (prevZ > 6 && impactVz < -290)) {
          const plungeR = wasPlunging ? 142 : 98;
          const plungeDmg = Math.round((wasPlunging ? 46 : 24) * this.getEffectiveDmgMult());
          this.shockRings.push({ x: p.x, y: p.y, r: 12, maxR: plungeR, color: '#f59e0b', life: 0.34, maxLife: 0.34 });
          this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.38);
          for (const e of this.enemies) {
            if (!e.dying && Math.hypot(e.x - p.x, e.y - p.y) <= plungeR + e.radius) {
              this.damageEnemy(e, plungeDmg, 'PHYSICAL', wasPlunging ? 'PLUNGE SLAM!' : 'DROP SLAM!', '#f59e0b', 270, e.x - p.x, e.y - p.y);
            }
          }
          for (const anchor of this.comboAnchors) {
            if (anchor.life > 0 && Math.hypot(anchor.x - p.x, anchor.y - p.y) <= plungeR + anchor.radius) {
              this.detonateAnchor(anchor, 'LIGHTNING', 260);
            }
          }
          const landCell = this.floor.sampleAt(p.x, p.y);
          if (landCell.material === 'water') {
            this.floor.electrifyAt(p.x, p.y, { pulseDuration: 0.35 }, (ev) => this.handleReactionEvent(ev));
          } else if (landCell.material === 'oil') {
            this.floor.igniteAt(p.x, p.y, { hopDelay: 0.03 }, (ev) => this.handleReactionEvent(ev));
          }
          this.addFloatingText(p.x, p.y - 26, wasPlunging ? 'PLUNGE SLAM!' : 'SHOCK LANDING!', '#f59e0b', 0.85);
          this.callbacks.onSound?.('heavy');
        }
      }
    }

    if (!this.disableAutoWaves) {
      this.ensureSectorPuddles(p.x, p.y);
    }

    // Obstacle collision pushout & crate respawn
    for (const ob of this.obstacles) {
      if (ob.flashTimer > 0) ob.flashTimer = Math.max(0, ob.flashTimer - dt);
      if (ob.hp <= 0) {
        ob.respawnTimer -= dt;
        if (ob.respawnTimer <= 0) {
          ob.hp = ob.maxHp;
        }
        continue;
      }
      const hw = ob.w / 2 + p.radius;
      const hh = ob.h / 2 + p.radius;
      const dx = p.x - ob.x;
      const dy = p.y - ob.y;
      if (Math.abs(dx) < hw && Math.abs(dy) < hh) {
        const ox = hw - Math.abs(dx);
        const oy = hh - Math.abs(dy);
        if (ox < oy) {
          p.x += dx >= 0 ? ox : -ox;
        } else {
          p.y += dy >= 0 ? oy : -oy;
        }
      }
    }

    // Mount Trample aura!
    if (mount) {
      const mStats = compilePetCombatStats(mount);
      for (const e of this.enemies) {
        if (!e.dying && Math.hypot(e.x - p.x, e.y - p.y) <= p.radius + e.radius + 9 && (e.trampleCd ?? 0) <= 0) {
          e.trampleCd = 0.4;
          this.damageEnemy(e, Math.max(6, Math.round(mStats.atk * 0.75)), mount.element, null, mount.color, 90, e.x - p.x, e.y - p.y);
        }
        if (e.trampleCd && e.trampleCd > 0) e.trampleCd -= dt;
      }
    }

    // Union Synergies!
    const unions = getUnlockedUnions(this.kennel);
    if (unions.some((u) => u.id === 'SOLAR_BLOOM')) {
      this.unionTimers.SOLAR_BLOOM -= dt;
      if (this.unionTimers.SOLAR_BLOOM <= 0) {
        this.unionTimers.SOLAR_BLOOM = 3.5;
        p.hp = Math.min(p.maxHp, p.hp + 6);
        this.shockRings.push({ x: p.x, y: p.y, r: 10, maxR: 110, color: '#fb923c', life: 0.3, maxLife: 0.3 });
        for (const e of this.enemies) {
          if (!e.dying && Math.hypot(e.x - p.x, e.y - p.y) <= 110) {
            e.burnTimer = Math.max(e.burnTimer, 2.2);
            this.damageEnemy(e, 16, 'FIRE', 'SOLAR!', '#fb923c', 70, e.x - p.x, e.y - p.y);
          }
        }
      }
    }
    if (unions.some((u) => u.id === 'PLASMA_TEMPEST')) {
      this.unionTimers.PLASMA_TEMPEST -= dt;
      if (this.unionTimers.PLASMA_TEMPEST <= 0) {
        this.unionTimers.PLASMA_TEMPEST = 2.8;
        for (let k = 0; k < 6; k++) {
          const a = ((Math.PI * 2) / 6) * k + this.elapsed;
          this.projectiles.push({
            id: this.nextEntityId++,
            x: p.x,
            y: p.y,
            vx: Math.cos(a) * 390,
            vy: Math.sin(a) * 390,
            dmg: Math.round(16 * this.runDmgMult),
            element: 'LIGHTNING',
            color: '#facc15',
            shape: 'BOLT',
            bouncesLeft: 1,
            pierceLeft: 2,
            knockback: 45,
            life: 1.15,
            fromEnemy: false,
            isFireArrow: false,
            hitIds: new Set(),
          });
        }
      }
    }
    if (unions.some((u) => u.id === 'VAAL_CATACLYSM')) {
      this.unionTimers.VAAL_CATACLYSM -= dt;
      if (this.unionTimers.VAAL_CATACLYSM <= 0) {
        this.unionTimers.VAAL_CATACLYSM = 4.0;
        this.shockRings.push({ x: p.x, y: p.y, r: 10, maxR: 120, color: '#e879f9', life: 0.32, maxLife: 0.32 });
        for (const e of this.enemies) {
          if (!e.dying && Math.hypot(e.x - p.x, e.y - p.y) <= 120) {
            this.damageEnemy(e, 20, 'BLOOD', 'VAAL!', '#e879f9', 80, e.x - p.x, e.y - p.y);
          }
        }
      }
    }

    // Hades-style manual primary attack & Phase Lance / Heavy Blade hold-to-charge
    if (this.activeArm === 'warp_spear' || this.activeArm === 'heavy_blade') {
      if (input.firing) {
        p.chargeAimX = input.aimX;
        p.chargeAimY = input.aimY;
        if (p.fireCd <= 0) {
          p.chargeTime = Math.min(p.chargeMax * 1.5, p.chargeTime + dt);
          // Companion AI Primer: paints water/oil near nearest target cluster while charging
          if (this.aiPrimerCd <= 0 && p.chargeTime > 0.08) {
            const cluster = this.enemies
              .filter((e) => !e.dying && e.archetype !== 'pylon')
              .sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
            if (cluster && Math.hypot(cluster.x - p.x, cluster.y - p.y) <= 340) {
              this.aiPrimerCd = 2.4;
              const primeMat = this.rng() < 0.55 ? 'water' : 'oil';
              this.floor.paintCircle(cluster.x, cluster.y, 44, primeMat);
              this.addFloatingText(cluster.x, cluster.y - 18, `ZOID PRIME: ${primeMat.toUpperCase()}`, '#38bdf8', 0.55);
            }
          }
        }
        p.wasFiring = true;
      } else if (p.wasFiring && p.chargeTime > 0) {
        const ratio = p.chargeTime / p.chargeMax;
        p.chargeTime = 0;
        p.wasFiring = false;
        this.firePlayerPrimary(p.chargeAimX, p.chargeAimY, { chargeRatio: ratio });
      } else {
        p.wasFiring = false;
      }
    } else {
      p.chargeTime = 0;
      p.wasFiring = input.firing;
      if (input.firing && p.fireCd <= 0) {
        this.firePlayerPrimary(input.aimX, input.aimY);
      }
    }

    const totalRateMult =
      (hasRelic(this.shop, 'royal_edict') ? 1.22 : 1.0) *
      this.runFireRateMult *
      (this.frenzyBuffTimer > 0 ? 1.45 : 1.0);

    // Auto-fire equipped Balatro weapons (suppressed if Nitro Ram Thruster disables bolts)
    const bonusProj = this.getBonusProjectileCount();
    const disableBolts = hasRelic(this.shop, 'ram_thruster');
    for (const w of this.shop.weapons) {
      if (disableBolts) continue;
      w.cdTimer -= dt * totalRateMult;
      if (w.cdTimer <= 0) {
        const def = WEAPON_DEFS[w.id];
        const target = this.enemies
          .filter((e) => !e.dying)
          .sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
        if (target && Math.hypot(target.x - p.x, target.y - p.y) < 420) {
          const baseAng = Math.atan2(target.y - p.y, target.x - p.x);
          const shots = (w.tier >= 3 ? 3 : w.tier === 2 ? 2 : 1) + bonusProj;
          for (let s = 0; s < shots; s++) {
            const spread = shots === 1 ? 0 : (s - (shots - 1) / 2) * 0.16;
            this.spawnWeaponProjectile(w, baseAng + spread, 1.0);
          }
          w.cdTimer = def.cd;
          this.callbacks.onSound?.('shot', (this.rng() - 0.5) * 2);
        } else {
          w.cdTimer = 0.18;
        }
      }
    }

    // Orbiting Pet Squad auto-fire & Spell Gems
    allies.forEach((pet, idx) => {
      const ang = this.elapsed * 1.9 + (idx * Math.PI * 2) / Math.max(1, allies.length);
      const tx = p.x + Math.cos(ang) * 48;
      const ty = p.y + Math.sin(ang) * 48;
      const prev = this.allyPositions.get(pet.uid) ?? { x: tx, y: ty };
      const nx = prev.x + (tx - prev.x) * Math.min(1, dt * 9);
      const ny = prev.y + (ty - prev.y) * Math.min(1, dt * 9);
      this.allyPositions.set(pet.uid, { x: nx, y: ny });

      const stats = compilePetCombatStats(pet);

      // Pet Spell Gem cooldown
      const spellT = (this.allySpellTimers.get(pet.uid) ?? 1.8) - dt * totalRateMult;
      if (spellT <= 0) {
        this.castPetSpellGem(pet, 1.0);
        this.allySpellTimers.set(pet.uid, SPELL_GEMS[pet.spellId].cd);
      } else {
        this.allySpellTimers.set(pet.uid, spellT);
      }

      // Pet Basic Attack
      const cdT = (this.allyTimers.get(pet.uid) ?? 0.3) - dt * totalRateMult * stats.atkSpeedMult;
      if (cdT <= 0) {
        const target = this.enemies
          .filter((e) => !e.dying)
          .sort((a, b) => Math.hypot(a.x - nx, a.y - ny) - Math.hypot(b.x - nx, b.y - ny))[0];
        if (target && Math.hypot(target.x - nx, target.y - ny) < 350) {
          const baseAng = Math.atan2(target.y - ny, target.x - nx);
          const shots = 1 + stats.multishot + bonusProj;
          for (let s = 0; s < shots; s++) {
            const spread = shots === 1 ? 0 : (s - (shots - 1) / 2) * 0.16;
            this.projectiles.push({
              id: this.nextEntityId++,
              x: nx,
              y: ny,
              vx: Math.cos(baseAng + spread) * 370,
              vy: Math.sin(baseAng + spread) * 370,
              dmg: Math.round(stats.atk * this.getEffectiveDmgMult()),
              element: pet.element,
              color: pet.color,
              shape: pet.element === 'LIGHTNING' ? 'BOLT' : pet.element === 'BLOOD' ? 'SCYTHE' : 'ORB',
              bouncesLeft: stats.bounces,
              pierceLeft: stats.pierce + this.runPierceBonus,
              knockback: 55,
              life: 1.35,
              fromEnemy: false,
              isFireArrow: false,
              hitIds: new Set(),
            });
          }
          this.allyTimers.set(pet.uid, 0.78);
        } else {
          this.allyTimers.set(pet.uid, 0.18);
        }
      } else {
        this.allyTimers.set(pet.uid, cdT);
      }
    });

    // Map Shrines & Wave Spawns (disabled in Training Range / empty stage)
    if (!this.disableAutoWaves) {
      this.shrines = this.shrines.filter((sh) => Math.hypot(sh.x - p.x, sh.y - p.y) <= 1050);
      if (this.elapsed >= this.nextShrineAt && this.shrines.length < 2) {
        this.nextShrineAt += 16;
        const shrineDefs: Array<Pick<MapShrine, 'kind' | 'name' | 'color'>> = [
          { kind: 'FRENZY', name: 'Frenzy Shrine', color: '#f97316' },
          { kind: 'TEMPEST', name: 'Tempest Shrine', color: '#facc15' },
          { kind: 'MIDAS', name: 'Midas Shrine', color: '#f59e0b' },
          { kind: 'BREEDER', name: 'Hatchery Shrine', color: '#38bdf8' },
        ];
        const pick = shrineDefs[Math.floor(this.rng() * shrineDefs.length)];
        const sAng = this.rng() * Math.PI * 2;
        const sDist = 170 + this.rng() * 120;
        this.shrines.push({
          id: this.nextEntityId++,
          ...pick,
          x: p.x + Math.cos(sAng) * sDist,
          y: p.y + Math.sin(sAng) * sDist,
          radius: 34,
          progress: 0,
        });
      }

      if (this.heistMode) {
        if (this.elapsed >= this.nextBreakerAt && this.enemies.filter((e) => e.archetype === 'pylon' && e.bossRefId === undefined).length < 4) {
          this.nextBreakerAt += Math.max(3.5, 7.5 / Math.max(1, this.currentMap.roadblockFreq));
          const aheadX = p.x + (p.facing >= 0 ? 280 : -280);
          const laneY = this.height / 2 + (this.rng() - 0.5) * (this.trackHalfHeight * 1.4);
          this.spawnPursuitBreaker(aheadX, laneY);
        }
        if (this.elapsed >= this.nextVaultAt && !this.shrines.some((s) => s.kind === 'VAULT')) {
          this.nextVaultAt += 16;
          this.spawnVaultConvoy(p.x + (p.facing >= 0 ? 310 : -310), this.height / 2 + (this.rng() - 0.5) * 150);
        }
      }

      for (let i = this.shrines.length - 1; i >= 0; i--) {
        const sh = this.shrines[i];
        if (Math.hypot(p.x - sh.x, p.y - sh.y) <= sh.radius + p.radius * 0.5) {
          sh.progress += dt;
          if (sh.progress >= 2.0) {
            this.shrines.splice(i, 1);
            this.shockRings.push({ x: sh.x, y: sh.y, r: 10, maxR: 85, color: sh.color, life: 0.35, maxLife: 0.35 });
            this.callbacks.onSound?.('beam', 3);
            if (sh.kind === 'VAULT') {
              this.heistPhase = 'HEIST_LOUD';
              this.heatLevel = Math.min(5, this.heatLevel + 1);
              this.shop.gold += 8;
              this.totalGoldEarned += 8;
              this.quota += 12;
              const dropItem = createForgeItem(this.forge, Math.min(7, 2 + Math.floor(this.heatLevel / 2)));
              this.forge.altarDrops.push(dropItem);
              this.pickups.push({
                id: this.nextEntityId++,
                kind: 'LOOT_BEAM',
                x: sh.x,
                y: sh.y,
                val: 1,
                tier: dropItem.tier,
                color: dropItem.color,
                magnetizing: false,
                life: 28,
              });
              for (let k = 0; k < this.heatLevel; k++) this.spawnEnemy('charger');
              this.addFloatingText(sh.x, sh.y - 18, `VAULT CRACKED! HEIST LOUD · HEAT ${this.heatLevel}/5`, '#ef4444', 1.3);
            } else if (sh.kind === 'FRENZY') {
              this.frenzyBuffTimer = 9.0;
              this.addFloatingText(sh.x, sh.y - 16, 'FRENZY! +45% FIRE RATE', sh.color, 1.0);
            } else if (sh.kind === 'TEMPEST') {
              this.resolveElectricCast(sh.x, sh.y);
              this.addFloatingText(sh.x, sh.y - 16, 'TEMPEST SURGE!', sh.color, 1.0);
            } else if (sh.kind === 'MIDAS') {
              this.shop.gold += 6;
              this.totalGoldEarned += 6;
              for (const pk of this.pickups) pk.magnetizing = true;
              this.addFloatingText(sh.x, sh.y - 16, 'MIDAS! +6 GOLD & MAGNET', sh.color, 1.0);
            } else {
              const speciesKeys = Object.keys(SPECIES_POOL);
              const sp = speciesKeys[Math.floor(this.rng() * speciesKeys.length)];
              const egg = createWildEgg(this.kennel, sp, this.rng, true);
              this.kennel.eggs.push(egg);
              this.persistMeta();
              this.addFloatingText(sh.x, sh.y - 16, `+1 MUTANT ${egg.name.toUpperCase()}!`, sh.color, 1.1);
            }
          }
        } else {
          sh.progress = Math.max(0, sh.progress - dt * 0.5);
        }
      }

      // Spawning waves scaled by Atlas Pack Size
      const activeEnemies = this.enemies.filter((e) => !e.dying);
      const maxEnemies = Math.min(44, Math.round(30 * this.currentMap.packSizeMult));
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0 && activeEnemies.length < maxEnemies) {
        const baseCd = Math.max(0.32, (1.1 - Math.min(0.55, this.elapsed * 0.008)) / this.currentMap.packSizeMult);
        this.spawnTimer = baseCd;

        const roll = this.rng();
        const chargerThreshold = this.currentMap.bossMod === 'ELITE_PACKS' ? 0.34 : 0.2;
        if (this.elapsed > 4 && roll < chargerThreshold) {
          this.spawnEnemy('charger');
        } else if (this.elapsed > 6 && roll < 0.5) {
          this.spawnEnemy('kiter');
        } else {
          this.spawnEnemy('swarmer');
        }
      }

      // Wild Stray Beast spawns (snareable for breeding eggs!)
      if (this.elapsed >= this.nextWildAt && activeEnemies.length < maxEnemies) {
        this.nextWildAt += 13;
        this.spawnEnemy('wild');
      }

      // Map Boss spawns once Quota met OR waveTimer <= 10s
      if (!this.bossSpawnedForWave && (this.quota >= this.quotaTarget || this.waveTimer <= 10)) {
        this.bossSpawnedForWave = true;
        if (this.currentMap.bossMod === 'TWIN_OVERLORDS') {
          this.spawnEnemy('boss', -95);
          this.spawnEnemy('boss', 95);
          this.addFloatingText(p.x, p.y - 180, 'TWIN OVERLORDS DESCEND!', '#ef4444', 1.3);
        } else {
          this.spawnEnemy('boss');
          this.addFloatingText(p.x, p.y - 180, 'ATLAS OVERLORD DESCENDS!', '#f59e0b', 1.3);
        }
      } else if (this.bossDefeated && this.elapsed >= this.nextEndlessBossAt) {
        this.endlessCount++;
        this.nextEndlessBossAt = this.elapsed + 24;
        this.spawnEnemy('boss');
        this.addFloatingText(p.x, p.y - 180, `ABYSSAL OVERLORD #${this.endlessCount}!`, '#e879f9', 1.2);
      }
    }

    // Update projectiles & enemy ricochets across infinite world
    for (const pr of this.projectiles) {
      pr.life -= dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      if (pr.zHeight !== undefined && pr.zHeight > 12) {
        pr.zHeight = Math.max(12, pr.zHeight - 60 * dt);
      }

      if (this.heistMode && !pr.fromEnemy && pr.bouncesLeft > 0) {
        const topRail = this.height / 2 - this.trackHalfHeight;
        const botRail = this.height / 2 + this.trackHalfHeight;
        if (pr.y <= topRail || pr.y >= botRail) {
          pr.vy *= -1;
          pr.y = pr.y <= topRail ? topRail + 2 : botRail - 2;
          pr.bouncesLeft--;
          pr.hitIds.clear();
        }
      }

      if (pr.fromEnemy) {
        if (Math.hypot(pr.x - p.x, pr.y - p.y) <= p.radius + 6 && Math.abs(p.zHeight - (pr.zHeight ?? 0)) < 32) {
          pr.life = 0;
          if (p.invulnTimer <= 0) {
            if (!this.godMode) {
              p.hp = Math.max(0, p.hp - pr.dmg);
              this.damageTaken += pr.dmg;
            }
            p.invulnTimer = 0.5;
            this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.35);
            this.flashColor = '#ef4444';
            this.flashAlpha = 0.25;
            this.callbacks.onSound?.('heavy');
          }
        }
        continue;
      }

      const fCell = this.floor.sampleAt(pr.x, pr.y);
      const hopDelay = hasRelic(this.shop, 'street_chemist') ? 0.022 : 0.038;
      if (!pr.infusedFire && pr.element !== 'FIRE' && fCell.material === 'burning_oil') {
        // Mid-Air Cross-Pollination: projectiles passing over burning_oil ignite into fire-rounds
        pr.infusedFire = true;
        pr.element = 'FIRE';
        pr.color = '#fb923c';
        pr.dmg = Math.round(pr.dmg * 1.35);
        this.spawnParticle(pr.x, pr.y, (this.rng() - 0.5) * 80, -40, '#fb923c', 0.22, 3.5);
      }
      if (pr.element === 'FIRE' && fCell.material === 'oil') {
        this.floor.igniteAt(pr.x, pr.y, { hopDelay }, (ev) => this.handleReactionEvent(ev));
        if (pr.isFireArrow) {
          pr.life = 0;
          continue;
        }
      } else if (pr.isFireArrow && fCell.material === 'water') {
        this.handleReactionEvent({ type: 'steam', x: pr.x, y: pr.y });
        pr.life = 0;
        continue;
      }

      // Deployable Combo Anchor cross-object hits (Conductive Spikes & Oil Drums)
      for (const anchor of this.comboAnchors) {
        if (anchor.life <= 0 || pr.hitIds.has(anchor.id)) continue;
        if (Math.hypot(anchor.x - pr.x, anchor.y - pr.y) <= anchor.radius + 9) {
          pr.hitIds.add(anchor.id);
          this.detonateAnchor(anchor, pr.element, pr.knockback, pr);
          break;
        }
      }

      // Obstacle / Bouncy Wall & Crate collision
      let destroyedByObstacle = false;
      for (const ob of this.obstacles) {
        if (ob.hp <= 0) continue;
        const hw = ob.w / 2 + 6;
        const hh = ob.h / 2 + 6;
        const dx = pr.x - ob.x;
        const dy = pr.y - ob.y;
        if (Math.abs(dx) < hw && Math.abs(dy) < hh) {
          if (ob.kind === 'crate') {
            ob.hp -= pr.dmg;
            ob.flashTimer = 0.08;
            this.addFloatingText(ob.x, ob.y - 16, `${pr.dmg}`, '#fbbf24', 0.35);
            if (ob.hp <= 0) {
              ob.respawnTimer = 4.0;
              for (let i = 0; i < 10; i++) {
                this.spawnParticle(ob.x, ob.y, (this.rng() - 0.5) * 180, (this.rng() - 0.5) * 180, '#f59e0b', 0.3);
              }
              this.callbacks.onSound?.('heavy');
            }
          }

          if (ob.kind === 'bouncy_wall' || pr.bouncesLeft > 0) {
            const ox = hw - Math.abs(dx);
            const oy = hh - Math.abs(dy);
            if (ox < oy) {
              pr.vx *= -1;
              pr.x += dx >= 0 ? ox : -ox;
            } else {
              pr.vy *= -1;
              pr.y += dy >= 0 ? oy : -oy;
            }
            if (ob.kind !== 'bouncy_wall' && pr.bouncesLeft > 0) {
              pr.bouncesLeft--;
            } else if (ob.kind === 'bouncy_wall') {
              pr.hitIds.clear();
              for (let i = 0; i < 4; i++) {
                this.spawnParticle(pr.x, pr.y, (this.rng() - 0.5) * 120, (this.rng() - 0.5) * 120, '#38bdf8', 0.18, 2.5);
              }
              this.callbacks.onSound?.('coin', 1);
            }
          } else {
            pr.life = 0;
            destroyedByObstacle = true;
          }
          break;
        }
      }
      if (destroyedByObstacle) continue;

      for (const e of this.enemies) {
        if (e.dying || pr.hitIds.has(e.id)) continue;
        if (Math.hypot(e.x - pr.x, e.y - pr.y) <= e.radius + 8) {
          pr.hitIds.add(e.id);
          this.damageEnemy(e, pr.dmg, pr.element, null, null, pr.knockback, pr.vx, pr.vy);

          if (pr.element === 'FIRE') {
            e.burnTimer = Math.max(e.burnTimer, 2.5);
            this.floor.igniteAt(e.x, e.y, { hopDelay }, (ev) => this.handleReactionEvent(ev));
          } else if (pr.element === 'LIGHTNING') {
            const eCell = this.floor.sampleAt(e.x, e.y);
            if (eCell.material === 'water' || e.wetTimer > 0) {
              this.floor.electrifyAt(e.x, e.y, { pulseDuration: 0.35 }, (ev) => this.handleReactionEvent(ev));
              if (e.shockCooldown <= 0) this.triggerShockOnEnemy(e);
            }
          } else if (pr.element === 'WATER') {
            e.wetTimer = Math.max(e.wetTimer, 1.8);
            e.chillTimer = Math.max(e.chillTimer, 1.5);
            this.floor.paintCircle(e.x, e.y, 20, 'water');
          } else if (pr.element === 'OIL') {
            e.oiledTimer = Math.max(e.oiledTimer, 3.0);
            this.floor.paintCircle(e.x, e.y, 16, 'oil');
          }

          if (pr.bouncesLeft > 0) {
            pr.bouncesLeft--;
            if (pr.shape === 'SHIELD') {
              // Pinball shield rebound: allow bouncing back onto prior targets after striking another
              pr.hitIds.clear();
              pr.hitIds.add(e.id);
              for (let i = 0; i < 4; i++) {
                this.spawnParticle(pr.x, pr.y, (this.rng() - 0.5) * 140, (this.rng() - 0.5) * 140, '#fde047', 0.16, 2.5);
              }
              this.callbacks.onSound?.('coin', 2);
            }
            const next = this.enemies
              .filter((o) => !o.dying && !pr.hitIds.has(o.id))
              .sort((a, b) => Math.hypot(a.x - pr.x, a.y - pr.y) - Math.hypot(b.x - pr.x, b.y - pr.y))[0];
            if (next && Math.hypot(next.x - pr.x, next.y - pr.y) <= 380) {
              const spd = Math.hypot(pr.vx, pr.vy) * (pr.shape === 'SHIELD' ? 1.03 : 1);
              const ang = Math.atan2(next.y - pr.y, next.x - pr.x);
              pr.vx = Math.cos(ang) * spd;
              pr.vy = Math.sin(ang) * spd;
            } else {
              const nx = pr.x - e.x;
              const ny = pr.y - e.y;
              const nm = Math.hypot(nx, ny);
              if (pr.shape === 'SHIELD' && nm > 0.1) {
                const spd = Math.hypot(pr.vx, pr.vy);
                pr.vx = (nx / nm) * spd;
                pr.vy = (ny / nm) * spd;
              } else {
                pr.vx *= -1;
              }
            }
          } else if (pr.pierceLeft > 0) {
            pr.pierceLeft--;
          } else {
            pr.life = 0;
            break;
          }
        }
      }
    }
    const chainArrivalDmg = Math.round((24 + (this.level - 1) * 4) * this.getEffectiveDmgMult());
    for (const pr of this.projectiles) {
      if (pr.life <= 0) {
        if (pr.warpOnEnd) {
          pr.warpOnEnd = false;
          this.executeTeleport(pr.x, pr.y, pr.color);
        } else if (pr.chainOnEnd) {
          pr.chainOnEnd = false;
          this.shockRings.push({ x: pr.x, y: pr.y, r: 8, maxR: 62, color: '#fde047', life: 0.24, maxLife: 0.24 });
          this.triggerWarpLightningChain(pr.x, pr.y, chainArrivalDmg, pr.color, undefined, 5);
        }
      }
    }
    this.projectiles = this.projectiles.filter((pr) => pr.life > 0);

    // Update enemies with Attack Token Pool & Archetype AI
    this.attackTokenUsed = this.enemies.filter((e) => !e.dying && e.aiState === 'windup').length;

    for (const e of this.enemies) {
      if (e.dying) {
        e.koTimer -= dt;
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        e.vx *= 0.88;
        e.vy *= 0.88;
        continue;
      }

      if (e.flashTimer > 0) e.flashTimer -= dt;
      if (e.chillTimer > 0) e.chillTimer -= dt;
      if (e.wetTimer > 0) e.wetTimer = Math.max(0, e.wetTimer - dt);
      if (e.oiledTimer > 0) e.oiledTimer = Math.max(0, e.oiledTimer - dt);
      if (e.stunTimer > 0) e.stunTimer = Math.max(0, e.stunTimer - dt);
      if (e.shockCooldown > 0) e.shockCooldown = Math.max(0, e.shockCooldown - dt);
      if (e.bowlingCd > 0) e.bowlingCd = Math.max(0, e.bowlingCd - dt);

      if (e.burnTimer > 0) {
        e.burnTimer -= dt;
        e.burnTick += dt;
        if (e.burnTick >= 0.45) {
          e.burnTick = 0;
          this.damageEnemy(e, 5, 'FIRE', null, '#fb923c', 0, 0, 0);
          if (e.dying) continue;
        }
      }

      if (e.archetype === 'pylon') {
        if (e.bossRefId === undefined) {
          // Stationary Pursuit Breaker hazard on track; sits until destroyed
          continue;
        }
        const boss = this.enemies.find((b) => b.id === e.bossRefId && !b.dying);
        if (!boss) {
          e.dying = true;
          e.koTimer = 0.2;
          continue;
        }
        e.orbitAng = (e.orbitAng ?? 0) + 2.2 * dt;
        e.x = boss.x + Math.cos(e.orbitAng) * 56;
        e.y = boss.y + Math.sin(e.orbitAng) * 56;
        continue;
      }

      const friction = applyEntityFloorPhysics(
        e,
        this.floor,
        1.0,
        (dmgCall) => this.damageEnemy(e, dmgCall.amount, dmgCall.element, dmgCall.label ?? null, '#fb923c', 0, 0, 0),
        (ent) => this.triggerShockOnEnemy(ent as Enemy)
      );

      const dx = p.x - e.x;
      const dy = p.y - e.y;
      const dist = Math.hypot(dx, dy) || 1;
      e.facing = dx >= 0 ? 1 : -1;
      const spd = e.speed * (e.chillTimer > 0 ? 0.52 : 1.0);

      if (e.archetype === 'dummy') {
        if (e.dummyRegenTimer && e.dummyRegenTimer > 0) {
          e.dummyRegenTimer -= dt;
          if (e.dummyRegenTimer <= 0) {
            e.hp = e.maxHp;
            if (this.dummyConfig.shield) e.dummyShield = e.dummyMaxShield ?? 100;
          }
        }
        const ax = e.dummyAnchorX ?? e.x;
        const ay = e.dummyAnchorY ?? e.y;
        const amp = e.dummyPatrolAmp ?? 0;
        const pSpd = e.dummyPatrolSpeed ?? 0;
        if (amp > 0 && pSpd > 0) {
          const targetX = ax + Math.sin(this.elapsed * pSpd) * amp;
          e.x += (targetX - e.x) * Math.min(1, dt * 12) + e.vx * dt;
          e.y += (ay - e.y) * Math.min(1, dt * 10) + e.vy * dt;
        } else {
          e.x += (ax - e.x) * Math.min(1, dt * 6) + e.vx * dt;
          e.y += (ay - e.y) * Math.min(1, dt * 6) + e.vy * dt;
        }
        const ff = Math.pow(friction, dt * 60);
        e.vx *= ff;
        e.vy *= ff;
        continue;
      }

      if (e.stunTimer <= 0) {
        if (e.archetype === 'swarmer' || e.archetype === 'boss') {
          const accel = spd * 14 * (e.isSlipping ? 0.24 : 1.0);
          e.vx += (dx / dist) * accel * dt;
          e.vy += (dy / dist) * accel * dt;
        } else if (e.archetype === 'wild') {
          // Wild Strays playfully orbit / dodge slightly at mid range
          const desired = 165;
          const radial = dist < desired - 25 ? -1 : dist > desired + 35 ? 1 : 0;
          const tx = -dy / dist;
          const ty = dx / dist;
          const accel = spd * 11 * (e.isSlipping ? 0.24 : 1.0);
          e.vx += ((dx / dist) * radial * 0.75 + tx * 0.65) * accel * dt;
          e.vy += ((dy / dist) * radial * 0.75 + ty * 0.65) * accel * dt;
        } else if (e.archetype === 'kiter') {
          if (e.aiState === 'orbit') {
            const desiredDist = 230;
            const radialPush = dist < desiredDist - 25 ? -1 : dist > desiredDist + 30 ? 1 : 0;
            const tx = -dy / dist;
            const ty = dx / dist;
            const moveX = (dx / dist) * radialPush * 0.7 + tx * 0.7;
            const moveY = (dy / dist) * radialPush * 0.7 + ty * 0.7;
            const accel = spd * 12 * (e.isSlipping ? 0.24 : 1.0);
            e.vx += moveX * accel * dt;
            e.vy += moveY * accel * dt;
            e.aiTimer -= dt;
            if (e.aiTimer <= 0 && dist < 340 && this.attackTokenUsed < this.maxAttackTokens) {
              e.aiState = 'windup';
              e.aiTimer = 0.55;
              e.chargeDirX = dx / dist;
              e.chargeDirY = dy / dist;
              this.attackTokenUsed++;
            }
          } else if (e.aiState === 'windup') {
            e.vx *= 0.82;
            e.vy *= 0.82;
            e.aiTimer -= dt;
            if (e.aiTimer <= 0) {
              const ang = Math.atan2(p.y - e.y, p.x - e.x);
              this.projectiles.push({
                id: this.nextEntityId++,
                x: e.x,
                y: e.y,
                vx: Math.cos(ang) * 245,
                vy: Math.sin(ang) * 245,
                dmg: e.dmg,
                element: 'FIRE',
                color: '#f43f5e',
                shape: 'ENEMY_LASER',
                bouncesLeft: 0,
                pierceLeft: 0,
                knockback: 0,
                life: 2.0,
                fromEnemy: true,
                isFireArrow: false,
                hitIds: new Set(),
              });
              e.aiState = 'orbit';
              e.aiTimer = 2.1 + this.rng() * 1.1;
            }
          }
        } else if (e.archetype === 'charger') {
          if (e.aiState === 'seek') {
            const accel = spd * 13 * (e.isSlipping ? 0.24 : 1.0);
            e.vx += (dx / dist) * accel * dt;
            e.vy += (dy / dist) * accel * dt;
            e.aiTimer -= dt;
            if (e.aiTimer <= 0 && dist < 260 && this.attackTokenUsed < this.maxAttackTokens) {
              e.aiState = 'windup';
              e.aiTimer = 0.6;
              e.chargeDirX = dx / dist;
              e.chargeDirY = dy / dist;
              this.attackTokenUsed++;
            }
          } else if (e.aiState === 'windup') {
            e.vx *= 0.76;
            e.vy *= 0.76;
            e.aiTimer -= dt;
            if (e.aiTimer <= 0) {
              e.aiState = 'charge';
              e.aiTimer = 0.36;
              e.vx = e.chargeDirX * 360;
              e.vy = e.chargeDirY * 360;
            }
          } else if (e.aiState === 'charge') {
            e.aiTimer -= dt;
            if (e.aiTimer <= 0) {
              e.aiState = 'recover';
              e.aiTimer = 0.55;
            }
          } else if (e.aiState === 'recover') {
            e.vx *= 0.85;
            e.vy *= 0.85;
            e.aiTimer -= dt;
            if (e.aiTimer <= 0) {
              e.aiState = 'seek';
              e.aiTimer = 1.6 + this.rng();
            }
          }
        }
      }

      if (e.aiState !== 'charge') {
        const ff = Math.pow(friction, dt * 60);
        e.vx *= ff;
        e.vy *= ff;
      }
      e.x += e.vx * dt;
      e.y += e.vy * dt;

      // 3D Enemy Verticality: Air-Juggle gravity & Ground-Slam Shockwave!
      if (e.zHeight > 0 || e.vz > 0) {
        e.vz -= 880 * dt;
        e.zHeight += e.vz * dt;
        if (e.zHeight <= 0) {
          const impactVz = e.vz;
          e.zHeight = 0;
          e.vz = 0;
          if (impactVz < -200) {
            this.shockRings.push({ x: e.x, y: e.y, r: 8, maxR: 78, color: '#fde047', life: 0.28, maxLife: 0.28 });
            const slamDmg = Math.round(18 * this.getEffectiveDmgMult());
            for (const other of this.enemies) {
              if (other !== e && !other.dying && Math.hypot(other.x - e.x, other.y - e.y) <= 80 + other.radius) {
                this.damageEnemy(other, slamDmg, 'PHYSICAL', 'AIR-SLAM!', '#fde047', 145, other.x - e.x, other.y - e.y);
              }
            }
            if (e.wetTimer > 0) {
              this.floor.paintCircle(e.x, e.y, 34, 'water', (ev) => this.handleReactionEvent(ev));
            } else if (e.burnTimer > 0) {
              this.floor.igniteAt(e.x, e.y, { hopDelay: 0.03 }, (ev) => this.handleReactionEvent(ev));
            }
            this.addFloatingText(e.x, e.y - 18, 'AIR-SLAM!', '#fde047', 0.65);
          }
        }
      }

      // Keep distant non-boss chasers leashed to the active viewport perimeter on infinite maps
      if (e.archetype !== 'boss' && Math.hypot(e.x - p.x, e.y - p.y) > 980) {
        const ang = this.rng() * Math.PI * 2;
        e.x = p.x + Math.cos(ang) * (this.width * 0.56);
        e.y = p.y + Math.sin(ang) * (this.height * 0.58);
      }

      const bodySpd = Math.hypot(e.vx, e.vy);
      if ((e.isSlipping || e.stunTimer > 0 || bodySpd > 165) && bodySpd > 130 && e.bowlingCd <= 0) {
        for (const anchor of this.comboAnchors) {
          if (anchor.life > 0 && Math.hypot(anchor.x - e.x, anchor.y - e.y) <= e.radius + anchor.radius + 4) {
            e.bowlingCd = 0.3;
            this.detonateAnchor(anchor, e.burnTimer > 0 ? 'FIRE' : 'PHYSICAL', 220);
            break;
          }
        }
        for (const other of this.enemies) {
          if (other !== e && !other.dying && Math.hypot(other.x - e.x, other.y - e.y) < e.radius + other.radius) {
            e.bowlingCd = 0.35;
            const crashDmg = Math.round(22 * this.getEffectiveDmgMult());
            const isBreaker = other.archetype === 'pylon' && other.bossRefId === undefined;
            this.damageEnemy(
              other,
              isBreaker ? other.maxHp + 10 : crashDmg,
              'PHYSICAL',
              isBreaker ? 'BREAKER CRASH!' : '2.1× BOWL!',
              '#38bdf8',
              210,
              e.vx,
              e.vy
            );
            break;
          }
        }
      }

      if (dist < p.radius + e.radius && p.invulnTimer <= 0 && Math.abs(p.zHeight - e.zHeight) < 32) {
        if (!this.godMode) {
          p.hp = Math.max(0, p.hp - e.dmg);
          this.damageTaken += e.dmg;
        }
        p.invulnTimer = 0.55;
        this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.36);
        this.flashColor = '#ef4444';
        this.flashAlpha = 0.25;
        this.callbacks.onSound?.('heavy');
      }
    }

    this.enemies = this.enemies.filter((e) => !e.dying || e.koTimer > 0);

    // Pickups & magnet
    const magRadius = (hasRelic(this.shop, 'quota_skimmer') ? 165 : 110) + this.runMagnetBonus;
    const goldMult = hasRelic(this.shop, 'quota_skimmer') ? 1.25 : 1.0;

    for (const pk of this.pickups) {
      pk.life -= dt;
      const dx = p.x - pk.x;
      const dy = p.y - pk.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d <= magRadius) pk.magnetizing = true;
      if (pk.magnetizing) {
        pk.x += (dx / d) * 460 * dt;
        pk.y += (dy / d) * 460 * dt;
      }
      if (d <= p.radius + 12) {
        pk.life = 0;
        this.collectionStreak = Math.min(20, this.collectionStreak + 1);
        this.collectionStreakTimer = hasRelic(this.shop, 'greed_engine') ? 4.8 : 3.6;
        const streakMult = this.getStreakDamageMult();
        if (streakMult > 1.01 && this.collectionStreak % 4 === 0) {
          this.addFloatingText(p.x, p.y - 26, `STREAK ×${streakMult.toFixed(1)}!`, '#fde047', 0.65);
        }
        if (pk.kind === 'CHIP') {
          const gain = Math.round(pk.val * goldMult);
          this.quota += gain;
          this.xp += gain;
          if (this.xp >= this.nextLevelXp) {
            this.xp -= this.nextLevelXp;
            this.level++;
            this.nextLevelXp = Math.round(this.nextLevelXp * 1.45);
            this.rollLevelDraft();
          }
          this.callbacks.onSound?.('coin');
        } else if (pk.kind === 'GOLD') {
          const gain = Math.max(1, Math.round(pk.val * goldMult));
          this.shop.gold += gain;
          this.totalGoldEarned += gain;
          this.callbacks.onSound?.('coin');
        } else if (pk.kind === 'EGG') {
          const egg = createWildEgg(this.kennel, pk.speciesId || 'mire_wisp', this.rng, this.rng() < this.currentMap.wildMutationBonus);
          this.kennel.eggs.push(egg);
          this.persistMeta();
          this.addFloatingText(pk.x, pk.y - 14, `+${egg.name}`, '#38bdf8', 0.9);
          this.callbacks.onSound?.('snare');
        } else if (pk.kind === 'LOOT_BEAM') {
          this.addFloatingText(pk.x, pk.y - 12, `LOOT T${pk.tier} BANKED`, pk.color, 0.7);
          this.callbacks.onSound?.('coin');
        } else if (pk.kind === 'CACHE') {
          this.shop.pendingCaches++;
          this.addFloatingText(pk.x, pk.y - 14, '+1 CACHE BEACON', '#38bdf8', 0.8);
          this.callbacks.onSound?.('beam', 3);
        }
      }
    }
    this.pickups = this.pickups.filter((pk) => pk.life > 0);

    // Update pooled particles & FX
    for (let i = 0; i < this.particles.length; i++) {
      const pt = this.particles[i];
      if (!pt.active) continue;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.life -= dt;
      if (pt.life <= 0) pt.active = false;
    }

    for (const ft of this.floatingTexts) {
      ft.y += ft.vy * dt;
      ft.life -= dt;
    }
    this.floatingTexts = this.floatingTexts.filter((ft) => ft.life > 0);

    for (const sr of this.shockRings) {
      sr.life -= dt;
      sr.r += (sr.maxR - sr.r) * Math.min(1, dt * 11);
    }
    this.shockRings = this.shockRings.filter((sr) => sr.life > 0);

    this.lightningArcs = this.lightningArcs.filter((a) => (a.life -= dt) > 0);

    // Extraction Portal Touch (PoE endgame extract!)
    if (this.portalPos && Math.hypot(p.x - this.portalPos.x, p.y - this.portalPos.y) <= p.radius + 22) {
      this.extractNow();
      return;
    }

    // Check loss
    if (p.hp <= 0) {
      this.gameOver = true;
      this.victory = false;
      this.callbacks.onGameOver?.(false);
    }
  }
}
