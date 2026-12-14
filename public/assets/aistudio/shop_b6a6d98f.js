import { CONFIG, WEAPON_DEFS, RELIC_POOL } from './data.js';
import { playTone, playMergeFanfare } from './audio.js';

export function hasRelic(game, id) {
  return game.relics.some(r => r.id === id);
}

function setRollState(game, next, callbacks) {
  game.rollState = next;
  callbacks?.onStateChange?.(next);
}

export function drawFromPool(game, minCost = 0) {
  const candidates = game.pool.filter(id => WEAPON_DEFS[id].cost >= minCost);
  const source = candidates.length > 0 ? candidates : game.pool;
  if (source.length === 0) return null;
  const pick = source[Math.floor(game.rng() * source.length)];
  const idx = game.pool.indexOf(pick);
  if (idx !== -1) game.pool.splice(idx, 1);
  return pick;
}

export function returnShopToPool(game) {
  for (let i = 0; i < game.shopSlots.length; i++) {
    const id = game.shopSlots[i];
    if (id && !game.banishedIds.has(id)) {
      game.pool.push(id);
    }
    game.shopSlots[i] = null;
  }
}

export function executeShopRoll(game, isFreeInitial = false, callbacks = {}) {
  if (game.rollState !== 'IDLE') return;

  // 1. VALIDATE
  setRollState(game, 'VALIDATE', callbacks);
  const hookCtx = {
    state: game,
    cost: isFreeInitial ? 0 : (game.freeRerolls > 0 ? 0 : CONFIG.REROLL_COST),
    guaranteeCost: 0,
    usedFree: !isFreeInitial && game.freeRerolls > 0
  };

  if (!isFreeInitial) {
    game.relics.forEach(r => r.beforeRoll && r.beforeRoll(hookCtx));
  }

  if (game.gold < hookCtx.cost) {
    setRollState(game, 'IDLE', callbacks);
    callbacks?.onBanner?.('Not enough Gold!');
    return;
  }

  // 2. COMMIT (Atomic deductions + math BEFORE suspense)
  setRollState(game, 'COMMIT', callbacks);
  game.gold -= hookCtx.cost;
  if (hookCtx.usedFree && hookCtx.cost === 0 && !isFreeInitial) {
    const loadedFree = hasRelic(game, 'loaded_dice') && ((game.rerollCount + 1) % 3 === 0);
    if (!loadedFree) game.freeRerolls = Math.max(0, game.freeRerolls - 1);
  }
  if (!isFreeInitial) game.rerollCount++;

  returnShopToPool(game);
  const newSlots = [null, null, null, null];
  for (let i = 0; i < 4; i++) {
    const needMin = (i === 0 && hookCtx.guaranteeCost > 0) ? hookCtx.guaranteeCost : 0;
    newSlots[i] = drawFromPool(game, needMin);
  }

  // 3. SUSPENSE
  setRollState(game, 'SUSPENSE', callbacks);
  callbacks?.onRenderShop?.(true);
  playTone(260, 0, 'sine', 0.08, 0.08);

  const suspenseMs = isFreeInitial ? 80 : 280;
  setTimeout(() => {
    // 4. REVEAL
    setRollState(game, 'REVEAL', callbacks);
    game.shopSlots = newSlots;
    playTone(390, 2, 'triangle', 0.1, 0.1);

    // 5. SETTLE -> IDLE
    setRollState(game, 'SETTLE', callbacks);
    callbacks?.onRenderShop?.(false);
    callbacks?.onHudUpdate?.();
    setRollState(game, 'IDLE', callbacks);
  }, suspenseMs);
}

export function openPendingCache(game, callbacks = {}) {
  if (game.rollState !== 'IDLE' || game.pendingCaches <= 0) return;

  // VALIDATE -> COMMIT
  setRollState(game, 'VALIDATE', callbacks);
  setRollState(game, 'COMMIT', callbacks);
  game.pendingCaches--;

  const roll = game.rng();
  let rewardText = '';
  if (roll < 0.45) {
    const bonus = 4 + game.wave;
    game.gold += bonus;
    rewardText = `JACKPOT! +${bonus} Gold!`;
  } else if (roll < 0.78) {
    game.freeRerolls += 2;
    rewardText = 'CACHE SURGE! +2 Free Rerolls!';
  } else {
    const copy = drawFromPool(game, 0);
    if (copy && canAddOrMerge(game, copy)) {
      addWeapon(game, copy, callbacks);
      rewardText = `BEACON ARTIFACT! Free ${WEAPON_DEFS[copy].name}!`;
    } else {
      game.gold += 6;
      rewardText = 'SALVAGE JACKPOT! +6 Gold!';
    }
  }

  // SUSPENSE
  setRollState(game, 'SUSPENSE', callbacks);
  callbacks?.onCacheButtonDisabled?.(true);
  callbacks?.onCacheText?.('Decoding beacon signal...');
  playTone(440, 0, 'sine', 0.12, 0.12);

  setTimeout(() => {
    // REVEAL -> SETTLE -> IDLE
    setRollState(game, 'REVEAL', callbacks);
    playTone(660, 4, 'triangle', 0.22, 0.16);
    callbacks?.onCacheText?.(rewardText);
    setRollState(game, 'SETTLE', callbacks);
    setRollState(game, 'IDLE', callbacks);
    callbacks?.onRenderShop?.(false);
    callbacks?.onHudUpdate?.();
  }, 340);
}

export function canAddOrMerge(game, weaponId) {
  if (game.player.weapons.length < CONFIG.MAX_SLOTS) return true;
  const t1 = game.player.weapons.filter(w => w.id === weaponId && w.tier === 1).length;
  return t1 >= 2;
}

export function addWeapon(game, weaponId, callbacks = {}) {
  game.player.weapons.push({
    uid: game.nextUid++,
    id: weaponId,
    tier: 1,
    cdTimer: 0
  });
  checkMerges(game, callbacks);
}

export function checkMerges(game, callbacks = {}) {
  let mergedAny = false;
  let keepChecking = true;

  while (keepChecking) {
    keepChecking = false;
    for (const id of Object.keys(WEAPON_DEFS)) {
      for (const tier of [1, 2]) {
        const matches = game.player.weapons.filter(w => w.id === id && w.tier === tier);
        if (matches.length >= 3) {
          let removed = 0;
          game.player.weapons = game.player.weapons.filter(w => {
            if (removed < 3 && w.id === id && w.tier === tier) {
              removed++;
              return false;
            }
            return true;
          });
          const newTier = tier + 1;
          game.player.weapons.push({
            uid: game.nextUid++,
            id,
            tier: newTier,
            cdTimer: 0
          });
          game.stats.merges++;
          mergedAny = true;
          keepChecking = true;

          game.relics.forEach(r => r.onMerge && r.onMerge(game));
          playMergeFanfare(newTier);
          callbacks?.onBanner?.(`MERGE! ${newTier}★ ${WEAPON_DEFS[id].name.toUpperCase()}!`);
          break;
        }
      }
      if (keepChecking) break;
    }
  }
  return mergedAny;
}

export function buySlot(game, slotIdx, callbacks = {}) {
  if (game.rollState !== 'IDLE') return;
  const id = game.shopSlots[slotIdx];
  if (!id) return;
  const def = WEAPON_DEFS[id];
  if (game.gold < def.cost) {
    callbacks?.onBanner?.('Not enough Gold!');
    return;
  }
  if (!canAddOrMerge(game, id)) {
    callbacks?.onBanner?.('Loadout Full (6/6)! Sell a weapon or match 2 copies.');
    return;
  }
  game.gold -= def.cost;
  game.shopSlots[slotIdx] = null;
  playTone(340, 2, 'triangle', 0.1, 0.12);
  addWeapon(game, id, callbacks);
  callbacks?.onRenderShop?.(false);
  callbacks?.onHudUpdate?.();
}

export function banishSlot(game, slotIdx, callbacks = {}) {
  if (game.rollState !== 'IDLE' || game.banishes <= 0) return;
  const id = game.shopSlots[slotIdx];
  if (!id) return;
  game.banishes--;
  game.banishedIds.add(id);
  game.pool = game.pool.filter(p => p !== id);
  for (let i = 0; i < 4; i++) {
    if (game.shopSlots[i] === id) game.shopSlots[i] = null;
  }
  playTone(180, -4, 'sawtooth', 0.15, 0.1);
  callbacks?.onBanner?.(`BANISHED ${WEAPON_DEFS[id].name} from Pool!`);
  callbacks?.onRenderShop?.(false);
  callbacks?.onHudUpdate?.();
}

export function sellWeapon(game, uid, callbacks = {}) {
  if (game.rollState !== 'IDLE' || game.player.weapons.length <= 1) {
    if (game.player.weapons.length <= 1) callbacks?.onBanner?.('Must keep at least 1 weapon!');
    return;
  }
  const idx = game.player.weapons.findIndex(w => w.uid === uid);
  if (idx === -1) return;
  const w = game.player.weapons[idx];
  const refund = Math.max(1, Math.floor((WEAPON_DEFS[w.id].cost * Math.pow(2.5, w.tier - 1)) * 0.6));
  game.gold += refund;
  game.player.weapons.splice(idx, 1);
  if (!game.banishedIds.has(w.id)) {
    const copies = Math.pow(3, w.tier - 1);
    for (let i = 0; i < copies; i++) game.pool.push(w.id);
  }
  playTone(420, 0, 'sine', 0.08, 0.1);
  callbacks?.onRenderShop?.(false);
  callbacks?.onHudUpdate?.();
}

export function offerWaveRelics(game) {
  const availRelics = RELIC_POOL.filter(r => !hasRelic(game, r.id));
  game.offeredRelics = [];
  const copyPool = [...availRelics];
  for (let i = 0; i < 3 && copyPool.length > 0; i++) {
    const pickIdx = Math.floor(game.rng() * copyPool.length);
    game.offeredRelics.push(copyPool.splice(pickIdx, 1)[0]);
  }
}

export function selectRelic(game, relic, callbacks = {}) {
  game.relics.push(relic);
  if (relic.onAcquire) relic.onAcquire(game);
  game.offeredRelics = [];
  playTone(523.25, 4, 'triangle', 0.16, 0.14);
  callbacks?.onRenderShop?.(false);
  callbacks?.onHudUpdate?.();
}
