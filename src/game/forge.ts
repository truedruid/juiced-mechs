import { AFFIXES, CONFIG, ForgeItem, TIERS } from './data';
import { RngFn, pickRandom } from './rng';

export interface ForgeState {
  altarDrops: ForgeItem[];
  mergeGrid: (ForgeItem | null)[];
  selectedSlot: number | null;
  shards: number;
  vaalOrbs: number;
  uidCounter: number;
  mergeCombo: number;
  rng: RngFn;
}

export function createInitialForgeState(rng: RngFn): ForgeState {
  return {
    altarDrops: [],
    mergeGrid: new Array<ForgeItem | null>(CONFIG.FORGE_SLOTS).fill(null),
    selectedSlot: null,
    shards: 10,
    vaalOrbs: 2,
    uidCounter: 1000,
    mergeCombo: 0,
    rng,
  };
}

export function createForgeItem(forge: ForgeState, tier: number, corrupted = false): ForgeItem {
  const base = TIERS[Math.max(1, Math.min(7, tier))];
  const affix = tier >= 4 ? ` ${pickRandom(forge.rng, AFFIXES)}` : '';
  return {
    uid: forge.uidCounter++,
    tier: base.tier,
    name: `${base.name}${affix}`,
    color: base.color,
    value: Math.round(base.baseVal * (corrupted ? 2.2 : 1.0)),
    corrupted,
  };
}

export function collectDropToForge(
  forge: ForgeState,
  uid: number
): { stored: boolean; item: ForgeItem | null; goldDelta: number; shardDelta: number } {
  const idx = forge.altarDrops.findIndex((d) => d.uid === uid);
  if (idx === -1) return { stored: false, item: null, goldDelta: 0, shardDelta: 0 };
  const [item] = forge.altarDrops.splice(idx, 1);
  const emptyIdx = forge.mergeGrid.findIndex((s) => s === null);
  if (emptyIdx === -1) {
    const shardDelta = item.tier * 2;
    forge.shards += shardDelta;
    return { stored: false, item, goldDelta: item.value, shardDelta };
  }
  forge.mergeGrid[emptyIdx] = item;
  return { stored: true, item, goldDelta: 0, shardDelta: 0 };
}

export function collectAllDropsToForge(forge: ForgeState): {
  storedCount: number;
  goldGain: number;
  shardGain: number;
} {
  let storedCount = 0;
  let goldGain = 0;
  let shardGain = 0;
  while (forge.altarDrops.length > 0) {
    const item = forge.altarDrops.shift()!;
    const emptyIdx = forge.mergeGrid.findIndex((s) => s === null);
    if (emptyIdx === -1) {
      goldGain += item.value;
      shardGain += item.tier * 2;
    } else {
      forge.mergeGrid[emptyIdx] = item;
      storedCount++;
    }
  }
  forge.shards += shardGain;
  return { storedCount, goldGain, shardGain };
}

export function performForgeMerge(
  forge: ForgeState,
  idxA: number,
  idxB: number
): { ok: boolean; newTier: number; mergedItem?: ForgeItem } {
  if (idxA === idxB) return { ok: false, newTier: 0 };
  const a = forge.mergeGrid[idxA];
  const b = forge.mergeGrid[idxB];
  if (!a || !b || a.tier !== b.tier || a.tier >= 7) return { ok: false, newTier: 0 };

  const nextTier = a.tier + 1;
  const inheritedCorrupt = a.corrupted || b.corrupted;
  const merged = createForgeItem(forge, nextTier, inheritedCorrupt);
  forge.mergeGrid[idxA] = null;
  forge.mergeGrid[idxB] = merged;
  forge.mergeCombo++;
  return { ok: true, newTier: nextTier, mergedItem: merged };
}

export function autoMergeForgeAll(forge: ForgeState): Array<{ slotIdx: number; newTier: number; item: ForgeItem }> {
  const results: Array<{ slotIdx: number; newTier: number; item: ForgeItem }> = [];
  let changed = true;
  while (changed) {
    changed = false;
    for (let t = 1; t < 7; t++) {
      const indices: number[] = [];
      forge.mergeGrid.forEach((it, idx) => {
        if (it && it.tier === t) indices.push(idx);
      });
      if (indices.length >= 2) {
        const res = performForgeMerge(forge, indices[0], indices[1]);
        if (res.ok && res.mergedItem) {
          results.push({ slotIdx: indices[1], newTier: res.newTier, item: res.mergedItem });
          changed = true;
          break;
        }
      }
    }
  }
  forge.selectedSlot = null;
  return results;
}

export type VaalOutcome =
  | { result: 'NONE'; reason: string }
  | { result: 'BRICK'; shardRescue: number; itemName: string }
  | { result: 'IMPLICIT'; bonusShards: number; item: ForgeItem }
  | { result: 'UPGRADE'; bonusShards: number; item: ForgeItem }
  | { result: 'IMPLICIT_T7'; bonusShards: number; item: ForgeItem };

export function vaalCorruptSlot(
  forge: ForgeState,
  slotIdx: number,
  noBrick: boolean
): VaalOutcome {
  const item = forge.mergeGrid[slotIdx];
  if (!item) return { result: 'NONE', reason: 'Select an item first' };
  if (item.corrupted) return { result: 'NONE', reason: 'Already corrupted' };
  if (forge.vaalOrbs <= 0) return { result: 'NONE', reason: 'No Vaal Orbs left' };

  forge.vaalOrbs--;
  const r = forge.rng();

  if (r < 0.25 && !noBrick) {
    const shardRescue = item.tier * 5;
    forge.shards += shardRescue;
    forge.mergeGrid[slotIdx] = null;
    forge.selectedSlot = null;
    return { result: 'BRICK', shardRescue, itemName: item.name };
  }

  let bonusShards = 0;
  if (r < 0.25 && noBrick) {
    bonusShards = item.tier * 4;
    forge.shards += bonusShards;
  }

  if (r < 0.55) {
    item.corrupted = true;
    item.value = Math.round(item.value * 2.5);
    return { result: 'IMPLICIT', bonusShards, item };
  }

  if (item.tier < 7) {
    const nt = TIERS[item.tier + 1];
    item.tier = nt.tier;
    item.name = `${nt.name} (Vaal)`;
    item.color = nt.color;
    item.value = Math.round(nt.baseVal * 1.45);
    item.corrupted = true;
    return { result: 'UPGRADE', bonusShards, item };
  }

  item.corrupted = true;
  item.value = Math.round(item.value * 2);
  return { result: 'IMPLICIT_T7', bonusShards, item };
}

export function sellForgeSlot(forge: ForgeState, slotIdx: number): { ok: boolean; goldGain: number; itemName?: string } {
  const item = forge.mergeGrid[slotIdx];
  if (!item) return { ok: false, goldGain: 0 };
  const goldGain = Math.max(1, Math.round(item.value / 10));
  forge.mergeGrid[slotIdx] = null;
  forge.selectedSlot = null;
  return { ok: true, goldGain, itemName: item.name };
}

export function salvageLowTiersForge(forge: ForgeState): { shardGain: number; goldGain: number } {
  let shardGain = 0;
  let goldGain = 0;
  forge.mergeGrid.forEach((it, idx) => {
    if (it && it.tier <= 2) {
      shardGain += it.tier * 5;
      goldGain += Math.max(1, Math.round(it.value / 15));
      forge.mergeGrid[idx] = null;
    }
  });
  forge.shards += shardGain;
  forge.selectedSlot = null;
  return { shardGain, goldGain };
}
