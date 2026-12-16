import { ElementType } from './data';
import { RngFn } from './rng';

export type SpellGemId = 'METEOR_VOLLEY' | 'CHAIN_TEMPEST' | 'FROST_NOVA' | 'BLOOD_SIPHON' | 'ACID_FLASK';

export interface TraitDef {
  id: string;
  name: string;
  tags: string[];
  atkFlat?: number;
  spdFlat?: number;
  multishot?: number;
  pierce?: number;
  bounce?: number;
  fireRateMult?: number;
  desc: string;
}

export interface MutationDef {
  id: string;
  name: string;
  tier: 'minor' | 'rare' | 'prismatic';
  tags: string[];
  atkMult: number;
  fireRateMult: number;
  multishot?: number;
  pierce?: number;
  hpBonus?: number;
  drawback?: string;
  color: string;
  desc: string;
}

export interface SpeciesDef {
  id: string;
  name: string;
  element: ElementType;
  baseAtk: number;
  baseSpd: number;
  color: string;
  shape: 'HOUND' | 'IMP' | 'WISP' | 'WYRM' | 'GOLEM';
  defaultSpell: SpellGemId;
  innateTrait: string;
}

export interface PetInstance {
  uid: number;
  speciesId: string;
  name: string;
  element: ElementType;
  generation: number;
  level: number;
  atk: number;
  spd: number;
  color: string;
  shape: SpeciesDef['shape'];
  spellId: SpellGemId;
  traits: string[];
  mutations: string[];
  corrupted: boolean;
  shiny: boolean;
}

export interface EggInstance {
  uid: number;
  speciesId: string;
  name: string;
  element: ElementType;
  generation: number;
  inheritedTraits: string[];
  guaranteedMutation: boolean;
  shinyChance: number;
  color: string;
}

export interface UnionSynergyDef {
  id: string;
  name: string;
  reqTags: [string, string];
  color: string;
  desc: string;
}

export interface CompiledPetStats {
  atk: number;
  atkSpeedMult: number;
  multishot: number;
  pierce: number;
  bounces: number;
  spdBonus: number;
}

export const SPELL_GEMS: Record<SpellGemId, { id: SpellGemId; name: string; cd: number; element: ElementType; desc: string }> = {
  METEOR_VOLLEY: {
    id: 'METEOR_VOLLEY',
    name: 'Meteor Volley',
    cd: 3.4,
    element: 'FIRE',
    desc: 'Launches exploding fireballs that ignite Oil puddles.',
  },
  CHAIN_TEMPEST: {
    id: 'CHAIN_TEMPEST',
    name: 'Chain Tempest',
    cd: 3.1,
    element: 'LIGHTNING',
    desc: 'Electrifies nearby water and triggers Overload.',
  },
  FROST_NOVA: {
    id: 'FROST_NOVA',
    name: 'Tidal Frost',
    cd: 3.6,
    element: 'WATER',
    desc: 'Splashes Water puddles and chills nearby enemies.',
  },
  BLOOD_SIPHON: {
    id: 'BLOOD_SIPHON',
    name: 'Vaal Siphon',
    cd: 3.8,
    element: 'BLOOD',
    desc: 'Fires piercing blood scythes that leech Vitality.',
  },
  ACID_FLASK: {
    id: 'ACID_FLASK',
    name: 'Chemist Flask',
    cd: 4.0,
    element: 'OIL',
    desc: 'Transmutes Water into flammable Oil pools.',
  },
};

export const TRAIT_POOL: Record<string, TraitDef> = {
  pyromaniac: {
    id: 'pyromaniac',
    name: 'Pyromaniac',
    tags: ['FIRE', 'DOT'],
    atkFlat: 4,
    desc: '+4 ATK · Ignites targets on hit.',
  },
  conductive: {
    id: 'conductive',
    name: 'Conductive',
    tags: ['LIGHTNING', 'CHAIN'],
    fireRateMult: 1.16,
    desc: '+16% Attack Speed · Electrifies wet foes.',
  },
  hydro_jet: {
    id: 'hydro_jet',
    name: 'Hydro Jet',
    tags: ['WATER', 'MOBILITY'],
    spdFlat: 2,
    pierce: 1,
    desc: '+2 Speed · +1 Pierce.',
  },
  split_barrel: {
    id: 'split_barrel',
    name: 'Twin Barrel',
    tags: ['CHAIN', 'AOE'],
    multishot: 1,
    desc: '+1 Extra Projectile per volley.',
  },
  ricochet_gland: {
    id: 'ricochet_gland',
    name: 'Pit Gland',
    tags: ['PHYSICAL', 'CHAIN'],
    bounce: 2,
    desc: '+2 Wall/Enemy Ricochets.',
  },
  leech_fang: {
    id: 'leech_fang',
    name: 'Vaal Fang',
    tags: ['BLOOD', 'HEAL'],
    atkFlat: 3,
    pierce: 1,
    desc: '+3 ATK · +1 Pierce · Blood synergy.',
  },
  slick_gland: {
    id: 'slick_gland',
    name: 'Slick Gland',
    tags: ['OIL', 'FIRE'],
    atkFlat: 2,
    fireRateMult: 1.1,
    desc: '+2 ATK · +10% Attack Speed · Oil synergy.',
  },
};

export const MUTATION_POOL: Record<string, MutationDef> = {
  poly_tail: {
    id: 'poly_tail',
    name: 'Poly-Tail',
    tier: 'rare',
    tags: ['CHAIN', 'MULTISHOT'],
    atkMult: 1.12,
    fireRateMult: 1.1,
    multishot: 1,
    color: '#38bdf8',
    desc: '+1 Projectile · +12% ATK · +10% Fire Rate.',
  },
  volatile_core: {
    id: 'volatile_core',
    name: 'Volatile Core',
    tier: 'rare',
    tags: ['FIRE', 'AOE'],
    atkMult: 1.38,
    fireRateMult: 1.0,
    hpBonus: -10,
    drawback: '-10 Max HP',
    color: '#f97316',
    desc: '+38% ATK · Unstable heart (-10 Player Max HP).',
  },
  apex_carapace: {
    id: 'apex_carapace',
    name: 'Apex Carapace',
    tier: 'minor',
    tags: ['MOBILITY', 'HEAL'],
    atkMult: 1.15,
    fireRateMult: 1.08,
    hpBonus: 20,
    color: '#10b981',
    desc: '+20 Player Max HP · +15% ATK.',
  },
  storm_retina: {
    id: 'storm_retina',
    name: 'Storm Retina',
    tier: 'minor',
    tags: ['LIGHTNING', 'CHAIN'],
    atkMult: 1.1,
    fireRateMult: 1.25,
    pierce: 1,
    color: '#facc15',
    desc: '+25% Attack Speed · +1 Pierce.',
  },
  prism_helix: {
    id: 'prism_helix',
    name: 'Prismatic Helix',
    tier: 'prismatic',
    tags: ['FIRE', 'LIGHTNING', 'WATER'],
    atkMult: 1.45,
    fireRateMult: 1.25,
    multishot: 1,
    pierce: 1,
    hpBonus: 15,
    color: '#e879f9',
    desc: '+45% ATK · +25% Speed · +1 Proj · All Elemental Tags!',
  },
  feral_rage: {
    id: 'feral_rage',
    name: 'Feral Glass',
    tier: 'minor',
    tags: ['BLOOD', 'PHYSICAL'],
    atkMult: 1.5,
    fireRateMult: 1.18,
    hpBonus: -15,
    drawback: '-15 Max HP',
    color: '#ef4444',
    desc: '+50% ATK · +18% Speed (-15 Player Max HP).',
  },
};

export const UNION_SYNERGIES: UnionSynergyDef[] = [
  {
    id: 'SOLAR_BLOOM',
    name: 'Solar Bloom',
    reqTags: ['FIRE', 'HEAL'],
    color: '#fb923c',
    desc: 'Every 3.5s pulses a Solar Ring that heals +6 HP and ignites enemies.',
  },
  {
    id: 'PLASMA_TEMPEST',
    name: 'Plasma Tempest',
    reqTags: ['LIGHTNING', 'CHAIN'],
    color: '#facc15',
    desc: 'Every 2.8s unleashes 6 piercing arc bolts in a radial storm.',
  },
  {
    id: 'GLACIAL_OVERDRIVE',
    name: 'Glacial Overdrive',
    reqTags: ['WATER', 'MOBILITY'],
    color: '#38bdf8',
    desc: 'Dashing splashes Water and freezes/chills all nearby enemies.',
  },
  {
    id: 'VAAL_CATACLYSM',
    name: 'Vaal Cataclysm',
    reqTags: ['BLOOD', 'AOE'],
    color: '#e879f9',
    desc: 'Every 4.2s drains nearby enemies for Blood Nova burst damage.',
  },
];

export const SPECIES_POOL: Record<string, SpeciesDef> = {
  cinder_pup: {
    id: 'cinder_pup',
    name: 'Liger Core',
    element: 'FIRE',
    baseAtk: 13,
    baseSpd: 4,
    color: '#fb923c',
    shape: 'HOUND',
    defaultSpell: 'METEOR_VOLLEY',
    innateTrait: 'pyromaniac',
  },
  spark_imp: {
    id: 'spark_imp',
    name: 'Storm Raptor',
    element: 'LIGHTNING',
    baseAtk: 12,
    baseSpd: 5,
    color: '#facc15',
    shape: 'IMP',
    defaultSpell: 'CHAIN_TEMPEST',
    innateTrait: 'conductive',
  },
  mire_wisp: {
    id: 'mire_wisp',
    name: 'Shadow Fox',
    element: 'WATER',
    baseAtk: 11,
    baseSpd: 5,
    color: '#38bdf8',
    shape: 'WISP',
    defaultSpell: 'FROST_NOVA',
    innateTrait: 'hydro_jet',
  },
  oil_golem: {
    id: 'oil_golem',
    name: 'Slick Beetle',
    element: 'OIL',
    baseAtk: 15,
    baseSpd: 3,
    color: '#c084fc',
    shape: 'GOLEM',
    defaultSpell: 'ACID_FLASK',
    innateTrait: 'slick_gland',
  },
  vaal_wyrm: {
    id: 'vaal_wyrm',
    name: 'Geno Vaal',
    element: 'BLOOD',
    baseAtk: 16,
    baseSpd: 4,
    color: '#ef4444',
    shape: 'WYRM',
    defaultSpell: 'BLOOD_SIPHON',
    innateTrait: 'leech_fang',
  },
};

export interface KennelState {
  nextUid: number;
  pets: PetInstance[];
  eggs: EggInstance[];
  mountUid: number | null;
  allyUids: number[];
}

export function createPetFromSpecies(
  nextUid: number,
  speciesId: string,
  rng: RngFn,
  opts: {
    generation?: number;
    traits?: string[];
    mutations?: string[];
    shiny?: boolean;
    customName?: string;
  } = {}
): PetInstance {
  const sp = SPECIES_POOL[speciesId] || SPECIES_POOL.cinder_pup;
  const gen = opts.generation ?? 1;
  const traits = opts.traits ? [...new Set(opts.traits)] : [sp.innateTrait];
  const mutations = opts.mutations ? [...new Set(opts.mutations)] : [];
  const shiny = opts.shiny ?? rng() < 0.06;

  return {
    uid: nextUid,
    speciesId: sp.id,
    name: opts.customName || (shiny ? `Shiny ${sp.name}` : sp.name),
    element: sp.element,
    generation: gen,
    level: 1,
    atk: sp.baseAtk + (gen - 1) * 3 + (shiny ? 3 : 0),
    spd: sp.baseSpd + Math.floor((gen - 1) / 2),
    color: shiny ? '#fde047' : sp.color,
    shape: sp.shape,
    spellId: sp.defaultSpell,
    traits,
    mutations,
    corrupted: false,
    shiny,
  };
}

export function createInitialKennel(rng: RngFn): KennelState {
  const starterMount = createPetFromSpecies(1, 'cinder_pup', rng, {
    traits: ['pyromaniac', 'ricochet_gland'],
    mutations: [],
    shiny: false,
  });
  const starterAlly = createPetFromSpecies(2, 'spark_imp', rng, {
    traits: ['conductive', 'split_barrel'],
    mutations: [],
    shiny: false,
  });
  const starterWisp = createPetFromSpecies(3, 'mire_wisp', rng, {
    traits: ['hydro_jet'],
    mutations: [],
    shiny: false,
  });

  return {
    nextUid: 4,
    pets: [starterMount, starterAlly, starterWisp],
    eggs: [],
    mountUid: starterMount.uid,
    allyUids: [starterAlly.uid, starterWisp.uid],
  };
}

export function createWildEgg(
  kennel: KennelState,
  speciesId: string,
  rng: RngFn,
  guaranteedMutation = true
): EggInstance {
  const sp = SPECIES_POOL[speciesId] || SPECIES_POOL.mire_wisp;
  const traitKeys = Object.keys(TRAIT_POOL);
  const extraTrait = traitKeys[Math.floor(rng() * traitKeys.length)];

  return {
    uid: kennel.nextUid++,
    speciesId: sp.id,
    name: `${sp.name} Egg`,
    element: sp.element,
    generation: 1,
    inheritedTraits: [...new Set([sp.innateTrait, extraTrait])],
    guaranteedMutation,
    shinyChance: 0.14,
    color: sp.color,
  };
}

export function hatchEgg(kennel: KennelState, eggUid: number, rng: RngFn): PetInstance | null {
  const idx = kennel.eggs.findIndex((e) => e.uid === eggUid);
  if (idx === -1) return null;
  const [egg] = kennel.eggs.splice(idx, 1);

  const mutKeys = Object.keys(MUTATION_POOL).filter((k) => MUTATION_POOL[k].tier !== 'prismatic');
  const mutations: string[] = [];
  if (egg.guaranteedMutation || rng() < 0.45) {
    mutations.push(mutKeys[Math.floor(rng() * mutKeys.length)]);
  }

  const pet = createPetFromSpecies(kennel.nextUid++, egg.speciesId, rng, {
    generation: egg.generation,
    traits: egg.inheritedTraits,
    mutations,
    shiny: rng() < egg.shinyChance,
  });
  kennel.pets.push(pet);
  return pet;
}

export function breedPets(
  kennel: KennelState,
  parentAUid: number,
  parentBUid: number,
  rng: RngFn
): { ok: boolean; egg?: EggInstance; reason?: string } {
  if (parentAUid === parentBUid) return { ok: false, reason: 'Select 2 different pets to breed.' };
  const pA = kennel.pets.find((p) => p.uid === parentAUid);
  const pB = kennel.pets.find((p) => p.uid === parentBUid);
  if (!pA || !pB) return { ok: false, reason: 'Both parents must exist in the Kennel.' };

  const speciesId = rng() < 0.5 ? pA.speciesId : pB.speciesId;
  const sp = SPECIES_POOL[speciesId] || SPECIES_POOL.cinder_pup;
  const combinedTraits = [...new Set([...pA.traits, ...pB.traits])];
  const inheritedTraits: string[] = [];
  for (const t of combinedTraits) {
    if (inheritedTraits.length < 3 && (inheritedTraits.length < 2 || rng() < 0.65)) {
      inheritedTraits.push(t);
    }
  }
  if (inheritedTraits.length === 0) inheritedTraits.push(sp.innateTrait);

  const nextGen = Math.min(8, Math.max(pA.generation, pB.generation) + 1);
  const egg: EggInstance = {
    uid: kennel.nextUid++,
    speciesId,
    name: `Gen ${nextGen} ${sp.name} Egg`,
    element: sp.element,
    generation: nextGen,
    inheritedTraits,
    guaranteedMutation: true,
    shinyChance: pA.shiny || pB.shiny ? 0.35 : 0.16,
    color: sp.color,
  };
  kennel.eggs.push(egg);
  return { ok: true, egg };
}

export function vaalMutatePet(
  kennel: KennelState,
  petUid: number,
  rng: RngFn,
  noBrick = false
): { ok: boolean; outcome: 'AWAKENED' | 'PRISMATIC' | 'FERAL' | 'NONE'; desc: string } {
  const pet = kennel.pets.find((p) => p.uid === petUid);
  if (!pet) return { ok: false, outcome: 'NONE', desc: 'Pet not found.' };
  if (pet.corrupted) return { ok: false, outcome: 'NONE', desc: 'Pet is already Vaal-Corrupted.' };

  pet.corrupted = true;
  const roll = rng();
  if (roll < 0.22 && !noBrick) {
    // Mewgenics-style feral trade-off: gains Feral Glass (+50% ATK, -15 Max HP)
    if (!pet.mutations.includes('feral_rage')) pet.mutations.push('feral_rage');
    pet.atk += 4;
    return { ok: true, outcome: 'FERAL', desc: `${pet.name} went Feral! (+50% ATK / -15 HP)` };
  }
  if (roll < 0.68) {
    const rarePool = ['poly_tail', 'storm_retina', 'apex_carapace', 'volatile_core'];
    const pick = rarePool[Math.floor(rng() * rarePool.length)];
    if (!pet.mutations.includes(pick)) pet.mutations.push(pick);
    pet.atk += 5;
    return {
      ok: true,
      outcome: 'AWAKENED',
      desc: `Awakened Gene! ${pet.name} mutated ${MUTATION_POOL[pick].name}!`,
    };
  }
  if (!pet.mutations.includes('prism_helix')) pet.mutations.push('prism_helix');
  pet.atk += 7;
  pet.shiny = true;
  pet.color = '#e879f9';
  return {
    ok: true,
    outcome: 'PRISMATIC',
    desc: `PRISMATIC ASCENSION! ${pet.name} gained Prismatic Helix!`,
  };
}

export function compilePetCombatStats(pet: PetInstance): CompiledPetStats {
  let atk = pet.atk;
  let atkSpeedMult = 1 + (pet.level - 1) * 0.08;
  let multishot = 0;
  let pierce = 0;
  let bounces = 0;
  let spdBonus = pet.spd;

  for (const tid of pet.traits) {
    const t = TRAIT_POOL[tid];
    if (!t) continue;
    if (t.atkFlat) atk += t.atkFlat;
    if (t.spdFlat) spdBonus += t.spdFlat;
    if (t.multishot) multishot += t.multishot;
    if (t.pierce) pierce += t.pierce;
    if (t.bounce) bounces += t.bounce;
    if (t.fireRateMult) atkSpeedMult *= t.fireRateMult;
  }

  let atkMult = 1;
  for (const mid of pet.mutations) {
    const m = MUTATION_POOL[mid];
    if (!m) continue;
    atkMult *= m.atkMult;
    atkSpeedMult *= m.fireRateMult;
    if (m.multishot) multishot += m.multishot;
    if (m.pierce) pierce += m.pierce;
  }

  return {
    atk: Math.round(atk * atkMult),
    atkSpeedMult,
    multishot,
    pierce,
    bounces,
    spdBonus,
  };
}

export function getActiveSquadPets(kennel: KennelState): { mount: PetInstance | null; allies: PetInstance[] } {
  const mount = kennel.pets.find((p) => p.uid === kennel.mountUid) ?? kennel.pets[0] ?? null;
  const allies = kennel.allyUids
    .map((id) => kennel.pets.find((p) => p.uid === id))
    .filter((p): p is PetInstance => Boolean(p) && p?.uid !== mount?.uid)
    .slice(0, 3);
  return { mount, allies };
}

export function getSquadTags(kennel: KennelState): Set<string> {
  const { mount, allies } = getActiveSquadPets(kennel);
  const tags = new Set<string>();
  for (const p of [mount, ...allies].filter((x): x is PetInstance => Boolean(x))) {
    tags.add(p.element);
    for (const tid of p.traits) {
      TRAIT_POOL[tid]?.tags.forEach((t) => tags.add(t));
    }
    for (const mid of p.mutations) {
      MUTATION_POOL[mid]?.tags.forEach((t) => tags.add(t));
    }
  }
  return tags;
}

export function getUnlockedUnions(kennel: KennelState): UnionSynergyDef[] {
  const tags = getSquadTags(kennel);
  return UNION_SYNERGIES.filter((u) => u.reqTags.every((t) => tags.has(t)));
}

export function getSquadHpBonus(kennel: KennelState): number {
  const { mount, allies } = getActiveSquadPets(kennel);
  let bonus = 0;
  for (const p of [mount, ...allies].filter((x): x is PetInstance => Boolean(x))) {
    for (const mid of p.mutations) {
      bonus += MUTATION_POOL[mid]?.hpBonus ?? 0;
    }
  }
  return bonus;
}

const KENNEL_STORAGE_KEY = 'cloverpit_overdrive_kennel_v2';

export function saveKennelProgress(kennel: KennelState, highestTier: number): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(
      KENNEL_STORAGE_KEY,
      JSON.stringify({ kennel, highestTier })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function loadKennelProgress(): { kennel: KennelState; highestTier: number } | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(KENNEL_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.kennel?.pets?.length > 0) {
      return {
        kennel: parsed.kennel as KennelState,
        highestTier: Math.max(1, Number(parsed.highestTier) || 1),
      };
    }
  } catch {
    return null;
  }
  return null;
}

export function clearKennelProgress(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(KENNEL_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

