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
  corrupted: boolean;
  rarity: 'NORMAL' | 'RARE' | 'CORRUPTED_8MOD';
  bossMod: BossModId;
  affixes: string[];
}

const BIOME_NAMES: Record<AtlasBiome, string> = {
  VERDANT_FEN: 'Verdant Fen',
  ASHEN_CALDERA: 'Ashen Caldera',
  OBSIDIAN_VAULT: 'Obsidian Vault',
};

const MAP_PREFIXES = ['Seething', 'Gilded', 'Feral', 'Storm-Torn', 'Vaal-Touched', 'Cursed'];
const MAP_SUFFIXES = ['of Twin Kings', 'of Overgrowth', 'of Endless Greed', 'of Mutation', 'of Shattered Mirrors'];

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
    corrupted: false,
    rarity: 'NORMAL',
    bossMod: 'NONE',
    affixes: ['Base Atlas Sector'],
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
    bossMod: pickedMod,
    affixes: [
      `+${Math.round(packBonus * 100)}% Monster Pack Size`,
      `+${Math.round(iiqBonus * 100)}% Loot Beam & Egg Drop Rate`,
      pickedMod === 'VOLATILE_NOVA'
        ? 'Overlord pulses faster Elemental Novas'
        : pickedMod === 'ELITE_PACKS'
        ? 'Extra Armored Chargers in every wave'
        : 'Wild Strays spawn with Guaranteed Mutations',
    ],
  };
}

export function vaalCorruptMap(node: AtlasMapNode, rng: RngFn): { node: AtlasMapNode; outcome: string } {
  if (node.corrupted) {
    return { node, outcome: 'Map is already Vaal-Corrupted.' };
  }
  const roll = rng();
  if (roll < 0.45) {
    // 8-Mod Vaal Corruption! Massive IIQ & Twin Overlords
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
      bossMod: 'TWIN_OVERLORDS',
      affixes: [
        '8-MOD CORRUPTED ATLAS MAP',
        '+42% Pack Size · +65% Loot Quantity',
        'Twin Overlords guard the Extraction Portal',
        'Wild Strays guarantee Mutant Genes',
      ],
    };
    return { node: corrupted, outcome: '8-MOD VAAL MAP! +1 Tier & Twin Overlords unlocked!' };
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
    bossMod: node.bossMod === 'NONE' ? 'VOLATILE_NOVA' : node.bossMod,
    affixes: [
      'Vaal-Corrupted Map (+40% Loot Quantity)',
      '+25% Pack Size · +35% Mutant Wild Rate',
    ],
  };
  return { node: surged, outcome: 'VAAL CORRUPTED! +40% Loot & +25% Pack Size!' };
}
