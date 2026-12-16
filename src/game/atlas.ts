import { RngFn } from './rng';

export type AtlasBiome = 'VERDANT_FEN' | 'ASHEN_CALDERA' | 'OBSIDIAN_VAULT';

export type BossModId = 'NONE' | 'TWIN_OVERLORDS' | 'VOLATILE_NOVA' | 'ELITE_PACKS' | 'MIRROR_VEIL';

export interface AtlasMapNode {
  tier: number;
  name: string;
  biome: AtlasBiome;
  packSizeMult: number;
  iiqMult: number; // Item Quantity & Loot Beam tier boost
  wildMutationBonus: number;
  enemyHpMult: number;
  enemySpdMult: number;
  portalTimer: number;
  roadblockFreq: number;
  corrupted: boolean;
  rarity: 'NORMAL' | 'RARE' | 'CORRUPTED_8MOD';
  bossMod: BossModId;
  affixes: string[];
}

const BIOME_NAMES: Record<AtlasBiome, string> = {
  VERDANT_FEN: 'Coolant Pipeline',
  ASHEN_CALDERA: 'Oil Junkyard',
  OBSIDIAN_VAULT: 'Storm Realm',
};

const MAP_PREFIXES = ['Hyper', 'Gilded', 'Feral', 'Storm-Torn', 'Vaal-Touched', 'Nitro'];
const MAP_SUFFIXES = ['of Twin Guardians', 'of Overdrive', 'of Vault Greed', 'of Core Splice', 'of Shattered Mirrors'];

export function generateAtlasMap(tier: number, rng: RngFn, forcedBiome?: AtlasBiome): AtlasMapNode {
  const biomes: AtlasBiome[] = ['VERDANT_FEN', 'ASHEN_CALDERA', 'OBSIDIAN_VAULT'];
  const biome = forcedBiome ?? biomes[Math.floor(rng() * biomes.length)];
  const clampedTier = Math.max(1, Math.min(10, tier));

  return {
    tier: clampedTier,
    name: `T${clampedTier} ${BIOME_NAMES[biome]}`,
    biome,
    packSizeMult: Number((1 + (clampedTier - 1) * 0.1).toFixed(2)),
    iiqMult: Number((1 + (clampedTier - 1) * 0.14).toFixed(2)),
    wildMutationBonus: 0.15 + (clampedTier - 1) * 0.05,
    enemyHpMult: Number((1 + (clampedTier - 1) * 0.24).toFixed(2)),
    enemySpdMult: Number((1 + (clampedTier - 1) * 0.04).toFixed(2)),
    portalTimer: Math.max(14, 24 - Math.floor(clampedTier * 0.7)),
    roadblockFreq: Number((1 + (clampedTier - 1) * 0.08).toFixed(2)),
    corrupted: false,
    rarity: 'NORMAL',
    bossMod: 'NONE',
    affixes: ['Base AcceleRealm Track'],
  };
}

export function alchOrChaosMap(node: AtlasMapNode, rng: RngFn): AtlasMapNode {
  if (node.corrupted) return node;
  const prefix = MAP_PREFIXES[Math.floor(rng() * MAP_PREFIXES.length)];
  const suffix = MAP_SUFFIXES[Math.floor(rng() * MAP_SUFFIXES.length)];
  const bossMods: BossModId[] = ['VOLATILE_NOVA', 'ELITE_PACKS', 'MIRROR_VEIL'];
  const pickedMod = bossMods[Math.floor(rng() * bossMods.length)];

  const packBonus = 0.2 + rng() * 0.25;
  const iiqBonus = 0.35 + rng() * 0.3;

  return {
    ...node,
    name: `${prefix} ${BIOME_NAMES[node.biome]} ${suffix}`,
    rarity: 'RARE',
    packSizeMult: Number((1 + (node.tier - 1) * 0.1 + packBonus).toFixed(2)),
    iiqMult: Number((1 + (node.tier - 1) * 0.14 + iiqBonus).toFixed(2)),
    wildMutationBonus: Number((0.25 + node.tier * 0.06).toFixed(2)),
    enemyHpMult: Number((1 + (node.tier - 1) * 0.24 + 0.18).toFixed(2)),
    enemySpdMult: Number((1 + (node.tier - 1) * 0.04 + 0.06).toFixed(2)),
    portalTimer: Math.max(12, node.portalTimer - 2),
    roadblockFreq: Number((node.roadblockFreq + 0.2).toFixed(2)),
    bossMod: pickedMod,
    affixes: [
      `+${Math.round(packBonus * 100)}% Pursuer Pack Size`,
      `+${Math.round(iiqBonus * 100)}% Loot Beam & Zoid Core Rate`,
      pickedMod === 'VOLATILE_NOVA'
        ? 'Guardian leaks faster Elemental Novas'
        : pickedMod === 'ELITE_PACKS'
        ? 'Extra Enforcer Roadblocks on track'
        : 'Feral Zoids spawn with Guaranteed Mutations',
    ],
  };
}

export function vaalCorruptMap(node: AtlasMapNode, rng: RngFn): { node: AtlasMapNode; outcome: string } {
  if (node.corrupted) {
    return { node, outcome: 'Realm is already Vaal-Corrupted.' };
  }
  const roll = rng();
  if (roll < 0.45) {
    // 8-Mod Vaal Corruption! Massive IIQ & Twin Guardians
    const nextTier = Math.min(10, node.tier + 1);
    const corrupted: AtlasMapNode = {
      ...node,
      tier: nextTier,
      name: `Corrupted T${nextTier} ${BIOME_NAMES[node.biome]}`,
      corrupted: true,
      rarity: 'CORRUPTED_8MOD',
      packSizeMult: Number((node.packSizeMult + 0.42).toFixed(2)),
      iiqMult: Number((node.iiqMult + 0.65).toFixed(2)),
      wildMutationBonus: 1.0,
      enemyHpMult: Number((node.enemyHpMult * 1.22).toFixed(2)),
      enemySpdMult: Number((node.enemySpdMult * 1.08).toFixed(2)),
      portalTimer: Math.max(10, node.portalTimer - 4),
      roadblockFreq: Number((node.roadblockFreq + 0.35).toFixed(2)),
      bossMod: 'TWIN_OVERLORDS',
      affixes: [
        '8-MOD CORRUPTED REALM',
        '+42% Pack Size · +65% Loot Quantity',
        'Twin Realm Guardians guard the Extraction Portal',
        'Feral Zoids guarantee Mutant Cores',
      ],
    };
    return { node: corrupted, outcome: '8-MOD VAAL REALM! +1 Tier & Twin Guardians unlocked!' };
  }

  // Vaal Surge: Huge quantity & speed without twin boss
  const surged: AtlasMapNode = {
    ...node,
    name: `Vaal ${BIOME_NAMES[node.biome]}`,
    corrupted: true,
    rarity: 'RARE',
    packSizeMult: Number((node.packSizeMult + 0.25).toFixed(2)),
    iiqMult: Number((node.iiqMult + 0.4).toFixed(2)),
    wildMutationBonus: Number(Math.min(1, node.wildMutationBonus + 0.35).toFixed(2)),
    enemyHpMult: Number((node.enemyHpMult * 1.12).toFixed(2)),
    portalTimer: Math.max(11, node.portalTimer - 2),
    roadblockFreq: Number((node.roadblockFreq + 0.2).toFixed(2)),
    bossMod: node.bossMod === 'NONE' ? 'VOLATILE_NOVA' : node.bossMod,
    affixes: [
      'Vaal-Corrupted Realm (+40% Loot Quantity)',
      '+25% Pack Size · +35% Mutant Zoid Rate',
    ],
  };
  return { node: surged, outcome: 'VAAL CORRUPTED! +40% Loot & +25% Pack Size!' };
}
