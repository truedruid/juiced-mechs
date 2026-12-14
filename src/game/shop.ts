import { CONFIG, RELIC_POOL, RelicDef, WEAPON_DEFS } from './data';
import { RngFn } from './rng';

export type RollState = 'IDLE' | 'VALIDATE' | 'COMMIT' | 'SUSPENSE' | 'REVEAL' | 'SETTLE';

export interface OwnedWeapon {
  uid: number;
  id: string;
  tier: number;
  cdTimer: number;
}

export interface ShopState {
  rollState: RollState;
  gold: number;
  freeRerolls: number;
  rerollCount: number;
  banishes: number;
  pendingCaches: number;
  nextUid: number;
  pool: string[];
  shopSlots: (string | null)[];
  banishedIds: Set<string>;
  weapons: OwnedWeapon[];
  relics: RelicDef[];
  offeredRelics: RelicDef[];
  mergesCount: number;
  rng: RngFn;
}

export function createInitialShopState(rng: RngFn): ShopState {
  const pool: string[] = [];
  for (const id of Object.keys(WEAPON_DEFS)) {
    for (let i = 0; i < 9; i++) pool.push(id);
  }
  const state: ShopState = {
    rollState: 'IDLE',
    gold: 10,
    freeRerolls: 1,
    rerollCount: 0,
    banishes: 2,
    pendingCaches: 1,
    nextUid: 100,
    pool,
    shopSlots: [null, null, null, null],
    banishedIds: new Set<string>(),
    weapons: [{ uid: 1, id: 'ricochet_orb', tier: 1, cdTimer: 0 }],
    relics: [],
    offeredRelics: [],
    mergesCount: 0,
    rng,
  };
  return state;
}

export function hasRelic(shop: ShopState, id: string): boolean {
  return shop.relics.some((r) => r.id === id);
}

export function drawFromPool(shop: ShopState, minCost = 0): string | null {
  const candidates = shop.pool.filter((id) => WEAPON_DEFS[id].cost >= minCost);
  const source = candidates.length > 0 ? candidates : shop.pool;
  if (source.length === 0) return null;
  const pick = source[Math.floor(shop.rng() * source.length)];
  const idx = shop.pool.indexOf(pick);
  if (idx !== -1) shop.pool.splice(idx, 1);
  return pick;
}

export function returnShopToPool(shop: ShopState): void {
  for (let i = 0; i < shop.shopSlots.length; i++) {
    const id = shop.shopSlots[i];
    if (id && !shop.banishedIds.has(id)) {
      shop.pool.push(id);
    }
    shop.shopSlots[i] = null;
  }
}

export interface RollCommitResult {
  ok: boolean;
  reason?: string;
  newSlots: (string | null)[];
  costPaid: number;
  loadedDiceFree: boolean;
}

export function commitShopRoll(shop: ShopState, isFreeInitial = false): RollCommitResult {
  if (shop.rollState !== 'IDLE') {
    return { ok: false, reason: 'Roll in progress', newSlots: shop.shopSlots, costPaid: 0, loadedDiceFree: false };
  }

  shop.rollState = 'VALIDATE';
  const loadedFree = !isFreeInitial && hasRelic(shop, 'loaded_dice') && (shop.rerollCount + 1) % 3 === 0;
  const usedFree = !isFreeInitial && (shop.freeRerolls > 0 || loadedFree);
  const cost = isFreeInitial || usedFree ? 0 : CONFIG.REROLL_COST;
  const minGuarantee = loadedFree ? 4 : 0;

  if (shop.gold < cost) {
    shop.rollState = 'IDLE';
    return { ok: false, reason: 'Not enough Gold!', newSlots: shop.shopSlots, costPaid: 0, loadedDiceFree: false };
  }

  shop.rollState = 'COMMIT';
  shop.gold -= cost;
  if (usedFree && !loadedFree) {
    shop.freeRerolls = Math.max(0, shop.freeRerolls - 1);
  }
  if (!isFreeInitial) shop.rerollCount++;

  returnShopToPool(shop);
  const newSlots: (string | null)[] = [null, null, null, null];
  for (let i = 0; i < 4; i++) {
    const needMin = i === 0 ? minGuarantee : 0;
    newSlots[i] = drawFromPool(shop, needMin);
  }
  shop.rollState = 'SUSPENSE';
  return { ok: true, newSlots, costPaid: cost, loadedDiceFree: loadedFree };
}

export function settleShopRoll(shop: ShopState, newSlots: (string | null)[]): void {
  shop.rollState = 'REVEAL';
  shop.shopSlots = newSlots;
  shop.rollState = 'SETTLE';
  shop.rollState = 'IDLE';
}

export function canAddOrMerge(shop: ShopState, weaponId: string): boolean {
  if (shop.weapons.length < CONFIG.MAX_SLOTS) return true;
  const t1 = shop.weapons.filter((w) => w.id === weaponId && w.tier === 1).length;
  return t1 >= 2;
}

export function checkMerges(shop: ShopState): Array<{ id: string; newTier: number }> {
  const merged: Array<{ id: string; newTier: number }> = [];
  let keepChecking = true;

  while (keepChecking) {
    keepChecking = false;
    for (const id of Object.keys(WEAPON_DEFS)) {
      for (const tier of [1, 2]) {
        const matches = shop.weapons.filter((w) => w.id === id && w.tier === tier);
        if (matches.length >= 3) {
          let removed = 0;
          shop.weapons = shop.weapons.filter((w) => {
            if (removed < 3 && w.id === id && w.tier === tier) {
              removed++;
              return false;
            }
            return true;
          });
          const newTier = tier + 1;
          shop.weapons.push({
            uid: shop.nextUid++,
            id,
            tier: newTier,
            cdTimer: 0,
          });
          shop.mergesCount++;
          merged.push({ id, newTier });
          keepChecking = true;
          break;
        }
      }
      if (keepChecking) break;
    }
  }
  return merged;
}

export function buyShopSlot(
  shop: ShopState,
  slotIdx: number
): { ok: boolean; reason?: string; merged: Array<{ id: string; newTier: number }>; boughtId?: string } {
  if (shop.rollState !== 'IDLE') return { ok: false, reason: 'Shop busy', merged: [] };
  const id = shop.shopSlots[slotIdx];
  if (!id) return { ok: false, reason: 'Empty slot', merged: [] };
  const def = WEAPON_DEFS[id];
  if (shop.gold < def.cost) return { ok: false, reason: 'Not enough Gold!', merged: [] };
  if (!canAddOrMerge(shop, id)) {
    return { ok: false, reason: 'Loadout Full (6/6)! Sell a weapon or match 2 copies.', merged: [] };
  }
  shop.gold -= def.cost;
  shop.shopSlots[slotIdx] = null;
  shop.weapons.push({ uid: shop.nextUid++, id, tier: 1, cdTimer: 0 });
  const merged = checkMerges(shop);
  return { ok: true, merged, boughtId: id };
}

export function banishShopSlot(shop: ShopState, slotIdx: number): { ok: boolean; banishedName?: string } {
  if (shop.rollState !== 'IDLE' || shop.banishes <= 0) return { ok: false };
  const id = shop.shopSlots[slotIdx];
  if (!id) return { ok: false };
  shop.banishes--;
  shop.banishedIds.add(id);
  shop.pool = shop.pool.filter((p) => p !== id);
  for (let i = 0; i < 4; i++) {
    if (shop.shopSlots[i] === id) shop.shopSlots[i] = null;
  }
  return { ok: true, banishedName: WEAPON_DEFS[id].name };
}

export function sellOwnedWeapon(shop: ShopState, uid: number): { ok: boolean; refund: number; reason?: string } {
  if (shop.rollState !== 'IDLE') return { ok: false, refund: 0, reason: 'Shop busy' };
  if (shop.weapons.length <= 1) return { ok: false, refund: 0, reason: 'Must keep at least 1 weapon!' };
  const idx = shop.weapons.findIndex((w) => w.uid === uid);
  if (idx === -1) return { ok: false, refund: 0 };
  const w = shop.weapons[idx];
  const refund = Math.max(1, Math.floor(WEAPON_DEFS[w.id].cost * Math.pow(2.5, w.tier - 1) * 0.6));
  shop.gold += refund;
  shop.weapons.splice(idx, 1);
  if (!shop.banishedIds.has(w.id)) {
    const copies = Math.pow(3, w.tier - 1);
    for (let i = 0; i < copies; i++) shop.pool.push(w.id);
  }
  return { ok: true, refund };
}

export function openCacheImmediate(
  shop: ShopState,
  wave: number
): { ok: boolean; rewardText: string; goldDelta: number; freeRerollDelta: number } {
  if (shop.rollState !== 'IDLE' || shop.pendingCaches <= 0) {
    return { ok: false, rewardText: '', goldDelta: 0, freeRerollDelta: 0 };
  }
  shop.pendingCaches--;
  const roll = shop.rng();
  if (roll < 0.45) {
    const bonus = 5 + wave * 2;
    shop.gold += bonus;
    return { ok: true, rewardText: `JACKPOT CACHE! +${bonus} Gold!`, goldDelta: bonus, freeRerollDelta: 0 };
  } else if (roll < 0.78) {
    shop.freeRerolls += 2;
    return { ok: true, rewardText: 'CACHE SURGE! +2 Free Rerolls!', goldDelta: 0, freeRerollDelta: 2 };
  } else {
    const copy = drawFromPool(shop, 0);
    if (copy && canAddOrMerge(shop, copy)) {
      shop.weapons.push({ uid: shop.nextUid++, id: copy, tier: 1, cdTimer: 0 });
      checkMerges(shop);
      return { ok: true, rewardText: `VAULT ARTIFACT! Free ${WEAPON_DEFS[copy].name}!`, goldDelta: 0, freeRerollDelta: 0 };
    }
    shop.gold += 7;
    return { ok: true, rewardText: 'SALVAGE JACKPOT! +7 Gold!', goldDelta: 7, freeRerollDelta: 0 };
  }
}

export function offerWaveRelics(shop: ShopState): RelicDef[] {
  const avail = RELIC_POOL.filter((r) => !hasRelic(shop, r.id));
  shop.offeredRelics = [];
  const copy = [...avail];
  for (let i = 0; i < 3 && copy.length > 0; i++) {
    const idx = Math.floor(shop.rng() * copy.length);
    shop.offeredRelics.push(copy.splice(idx, 1)[0]);
  }
  return shop.offeredRelics;
}

export function selectOfferedRelic(shop: ShopState, relicId: string): RelicDef | null {
  const relic = shop.offeredRelics.find((r) => r.id === relicId);
  if (!relic) return null;
  shop.relics.push(relic);
  shop.offeredRelics = [];
  return relic;
}
