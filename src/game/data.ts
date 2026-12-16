export type ElementType = 'WATER' | 'OIL' | 'FIRE' | 'LIGHTNING' | 'PHYSICAL' | 'BLOOD';
export type ElemTool = 'water' | 'oil' | 'fire' | 'shock';

export interface WeaponDef {
  id: string;
  name: string;
  cost: number;
  element: ElementType;
  role: string;
  baseDmg: number;
  cd: number;
  speed: number;
  bounces: number;
  pierce: number;
  knockback: number;
  color: string;
  shape: 'ORB' | 'MALLET' | 'BOLT' | 'ARROW' | 'RING' | 'SCYTHE' | 'SPEAR' | 'SHIELD' | 'BLADE';
}

export const CONFIG = {
  MAX_SLOTS: 6,
  MAX_PETS: 3,
  REROLL_COST: 2,
  WAVE_DURATION: 28,
  ARENA_WIDTH: 880,
  ARENA_HEIGHT: 560,
  FORGE_SLOTS: 8,
  MAX_WAVES: 10,
} as const;

export interface LevelDraftDef {
  id: string;
  title: string;
  tag: string;
  desc: string;
}

export const LEVEL_DRAFT_POOL: LevelDraftDef[] = [
  { id: 'pet_frenzy', title: 'Alpha Ferocity', tag: 'SQUAD', desc: '+25% Pet & Weapon fire rate for this map.' },
  { id: 'overload_amp', title: 'Arc Reactor', tag: 'LIGHTNING', desc: '+35% Elemental Overload & Shock damage.' },
  { id: 'vital_surge', title: 'Crimson Flask', tag: 'VITALITY', desc: 'Heal +35 Vitality and gain +15 Max HP.' },
  { id: 'snare_net', title: 'Poacher Net', tag: 'BREEDING', desc: 'Snare range +80px and instant +1 Mutant Egg.' },
  { id: 'vaal_greed', title: 'Cartographer Polish', tag: 'LOOT', desc: '+25% Magnet radius and +1 Vaal Orb.' },
  { id: 'ricochet_spin', title: 'Steel Trajectory', tag: 'VELOCITY', desc: '+15% Player Move Speed & +15% Damage.' },
  { id: 'streak_frenzy', title: 'Loot Fever', tag: 'STREAK', desc: 'Loot & XP collection streaks multiply all Damage (+10% per stack, up to +120%).' },
  { id: 'twin_volley', title: 'Split Barrage', tag: 'MULTISHOT', desc: '+1 Projectile Count on manual arms, auto-weapons & allies.' },
  { id: 'prism_fan', title: 'Prism Fan', tag: 'MULTISHOT', desc: '+1 Projectile Count & +1 Pierce on all projectiles.' },
];

export const WEAPON_DEFS: Record<string, WeaponDef> = {
  ricochet_orb: {
    id: 'ricochet_orb',
    name: 'Pit Ball',
    cost: 3,
    element: 'FIRE',
    role: 'Ricochet · Wall Bounce',
    baseDmg: 15,
    cd: 0.72,
    speed: 380,
    bounces: 3,
    pierce: 1,
    knockback: 75,
    color: '#fb923c',
    shape: 'ORB',
  },
  bonk_hammer: {
    id: 'bonk_hammer',
    name: 'Megabonk Mallet',
    cost: 4,
    element: 'PHYSICAL',
    role: 'Heavy Slam · Wet Bowling',
    baseDmg: 28,
    cd: 1.05,
    speed: 290,
    bounces: 0,
    pierce: 4,
    knockback: 260,
    color: '#eab308',
    shape: 'MALLET',
  },
  arc_coil: {
    id: 'arc_coil',
    name: 'Tesla Chip',
    cost: 4,
    element: 'LIGHTNING',
    role: 'Chain Arc · Electrifies Pools',
    baseDmg: 18,
    cd: 0.85,
    speed: 440,
    bounces: 0,
    pierce: 1,
    knockback: 45,
    color: '#facc15',
    shape: 'BOLT',
  },
  pyro_bolt: {
    id: 'pyro_bolt',
    name: 'Cinder Dart',
    cost: 3,
    element: 'FIRE',
    role: 'Rapid Shot · Ignites Oil',
    baseDmg: 13,
    cd: 0.48,
    speed: 490,
    bounces: 0,
    pierce: 0,
    knockback: 55,
    color: '#f97316',
    shape: 'ARROW',
  },
  frost_ring: {
    id: 'frost_ring',
    name: 'Rime Die',
    cost: 5,
    element: 'WATER',
    role: 'Splash Water · Chills Crowd',
    baseDmg: 16,
    cd: 0.92,
    speed: 340,
    bounces: 1,
    pierce: 2,
    knockback: 95,
    color: '#38bdf8',
    shape: 'RING',
  },
  blood_scythe: {
    id: 'blood_scythe',
    name: 'Vaal Reaver',
    cost: 6,
    element: 'BLOOD',
    role: 'High Pierce · Leech on Kill',
    baseDmg: 24,
    cd: 0.95,
    speed: 360,
    bounces: 2,
    pierce: 5,
    knockback: 110,
    color: '#ef4444',
    shape: 'SCYTHE',
  },
  warp_spear: {
    id: 'warp_spear',
    name: 'Phase Spear',
    cost: 5,
    element: 'LIGHTNING',
    role: 'Mid-Tier Pierce · Charged Warp',
    baseDmg: 26,
    cd: 0.9,
    speed: 540,
    bounces: 0,
    pierce: 3,
    knockback: 120,
    color: '#e879f9',
    shape: 'SPEAR',
  },
  aegis_shield: {
    id: 'aegis_shield',
    name: 'Ram Bumper',
    cost: 4,
    element: 'PHYSICAL',
    role: 'Parry & 5× Pinball Tail-Ram',
    baseDmg: 22,
    cd: 0.88,
    speed: 450,
    bounces: 5,
    pierce: 0,
    knockback: 165,
    color: '#38bdf8',
    shape: 'SHIELD',
  },
  heavy_blade: {
    id: 'heavy_blade',
    name: 'Heavy Blade Rig',
    cost: 5,
    element: 'PHYSICAL',
    role: 'Hold Cleave · Cyclone · Flicker',
    baseDmg: 32,
    cd: 0.78,
    speed: 420,
    bounces: 0,
    pierce: 6,
    knockback: 210,
    color: '#f59e0b',
    shape: 'BLADE',
  },
};

export interface RelicDef {
  id: string;
  name: string;
  inspiration: string;
  desc: string;
}

export const RELIC_POOL: RelicDef[] = [
  {
    id: 'loaded_dice',
    name: 'Loaded Dice',
    inspiration: 'Balatro',
    desc: 'Every 3rd shop reroll is free and guarantees a high-tier slot.',
  },
  {
    id: 'royal_edict',
    name: 'Nine Kings Edict',
    inspiration: '9 Kings',
    desc: '+22% weapon fire rate and +1 wall bounce on all projectiles.',
  },
  {
    id: 'mutant_splice',
    name: 'Mutant Gene',
    inspiration: 'Mewgenics',
    desc: '+35 Max HP immediately and +25% elemental pool splash radius.',
  },
  {
    id: 'overload_cap',
    name: 'Overload Capacitor',
    inspiration: 'Genshin',
    desc: 'Electrifying burning or oiled enemies triggers a massive Overload blast.',
  },
  {
    id: 'vaal_blessing',
    name: "Atziri's Favor",
    inspiration: 'Path of Exile',
    desc: 'Vaal Orbs never brick items; failed corruptions turn into bonus Shards.',
  },
  {
    id: 'quota_skimmer',
    name: 'Cart Skimmer',
    inspiration: 'R.E.P.O.',
    desc: '+45% pickup magnet range and +25% Gold & Quota Chip yield.',
  },
  {
    id: 'street_chemist',
    name: 'Street Chemist',
    inspiration: 'Schedule I',
    desc: 'Elemental tool cooldowns reduced by 30%; oil fires spread faster.',
  },
  {
    id: 'spire_bottled',
    name: 'Bottled Fury',
    inspiration: 'Slay the Spire',
    desc: '+18% global weapon damage and faster Squad Burst recharge.',
  },
  {
    id: 'hades_dash',
    name: 'Stygian Dash',
    inspiration: 'Hades',
    desc: 'Dashing splashes Water underneath you and chills nearby enemies.',
  },
  {
    id: 'greed_engine',
    name: 'Avarice Engine',
    inspiration: 'PoE / Vampire',
    desc: 'Loot/XP collection streaks multiply Damage (+10% per stack) and last longer.',
  },
  {
    id: 'hydra_lens',
    name: 'Hydra Lens',
    inspiration: 'Hades / PoE',
    desc: '+1 Projectile Count for all manual weapons, auto-weapons, and allies.',
  },
  {
    id: 'hydroplane_chip',
    name: 'Hydroplane Chip',
    inspiration: 'AcceleRacers',
    desc: 'WetSlip -> HydroplaneSpeed (+38% speed on Water) & water wake on dash.',
  },
  {
    id: 'oil_wake_chip',
    name: 'Oil Wake Chip',
    inspiration: 'AcceleRacers',
    desc: 'Dashing leaves slick Oil pools; igniting Oil grants +35% reaction damage.',
  },
  {
    id: 'phase_shortcut',
    name: 'Phase Shortcut',
    inspiration: 'AcceleRacers',
    desc: 'Self-Shock / Overload surges refund 50% Dash & Phase Lance cooldowns.',
  },
  {
    id: 'ram_thruster',
    name: 'Nitro Ram Thruster',
    inspiration: 'Zoids × PoE',
    desc: 'Disables auto Plasma Bolts for 3× Dash-Ram & Tail-Ram bowling damage.',
  },
];

export interface TierDef {
  tier: number;
  name: string;
  baseVal: number;
  color: string;
  tag: string;
}

export const TIERS: Record<number, TierDef> = {
  1: { tier: 1, name: 'Scrap Alloy', baseVal: 14, color: '#94a3b8', tag: 'T1' },
  2: { tier: 2, name: 'Organoid Core', baseVal: 32, color: '#10b981', tag: 'T2' },
  3: { tier: 3, name: 'Nitro Chassis', baseVal: 74, color: '#38bdf8', tag: 'T3' },
  4: { tier: 4, name: 'Zoid Frame', baseVal: 175, color: '#f59e0b', tag: 'T4' },
  5: { tier: 5, name: 'AcceleReactor', baseVal: 410, color: '#f97316', tag: 'T5' },
  6: { tier: 6, name: 'Blade Liger Plate', baseVal: 940, color: '#ef4444', tag: 'T6' },
  7: { tier: 7, name: 'Apex Sovereign Core', baseVal: 2250, color: '#fde047', tag: 'T7' },
};

export const AFFIXES = [
  'of Hydroplaning',
  'of Overload',
  'of Ricochet',
  'of Heist Greed',
  'of Nitro Velocity',
  'of Vaal Ram',
];

export interface ForgeItem {
  uid: number;
  tier: number;
  name: string;
  color: string;
  value: number;
  corrupted: boolean;
}

export interface IndieInspiration {
  title: string;
  category: string;
  mechanicInGame: string;
}

export const STUDIO_INSPIRATIONS: IndieInspiration[] = [
  {
    title: 'Ball x Pit & Megabonk',
    category: 'Core Requested',
    mechanicInGame: 'Wall-bouncing ricochet Pit Balls & high-knockback bowling into wet enemies.',
  },
  {
    title: 'Vampire Survivors & Hades',
    category: 'Core Requested',
    mechanicInGame: 'Auto-firing 6-slot arsenal, horde escalation, crisp invuln dash & hitstop.',
  },
  {
    title: 'Balatro & 9 Kings',
    category: 'Core Requested',
    mechanicInGame: 'Suspense shop roll FSM, 3-of-a-kind merges, banishes & multiplicative Relics.',
  },
  {
    title: 'Path of Exile & Genshin',
    category: 'Core Requested',
    mechanicInGame: 'T1-T7 Loot Beams, Vaal Orb corruption gamble & Water/Oil/Fire/Shock reactions.',
  },
  {
    title: 'R.E.P.O., Schedule I, Mewgenics & Slay the Spire',
    category: 'Core Requested',
    mechanicInGame: 'Wave chip quota extraction, chemical floor transmutation, mutant traits & relic drafting.',
  },
  {
    title: 'CloverPit & Buckshot Roulette',
    category: 'Recent Indie Banger',
    mechanicInGame: 'High-stakes debt-quota slot tension where every spin risks bankruptcy or jackpot.',
  },
  {
    title: "Nubby's Number Factory & Backpack Battles",
    category: 'Recent Indie Banger',
    mechanicInGame: 'Chain-reaction pegboard number scaling and spatial Forge tray management.',
  },
  {
    title: 'Inscryption, Hades II & Blue Prince',
    category: 'Recent Indie Banger',
    mechanicInGame: 'Tactile dark-table atmosphere, layered room-to-room risk, and reactive spell weaving.',
  },
];
