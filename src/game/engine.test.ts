import assert from 'node:assert/strict';
import test from 'node:test';
import { alchOrChaosMap, generateAtlasMap, vaalCorruptMap } from './atlas';
import { CasinoArenaEngine } from './engine';
import { FloorGridSystem } from './floorGrid';
import {
  autoMergeForgeAll,
  collectAllDropsToForge,
  createForgeItem,
  createInitialForgeState,
  salvageLowTiersForge,
  vaalCorruptSlot,
} from './forge';
import {
  breedPets,
  compilePetCombatStats,
  createInitialKennel,
  createWildEgg,
  getUnlockedUnions,
  hatchEgg,
  vaalMutatePet,
} from './pets';
import { mulberry32 } from './rng';
import {
  banishShopSlot,
  buyShopSlot,
  commitShopRoll,
  createInitialShopState,
  settleShopRoll,
} from './shop';

test('mulberry32 produces identical sequences for identical seeds', () => {
  const a = mulberry32(1337);
  const b = mulberry32(1337);
  for (let i = 0; i < 20; i++) {
    assert.equal(a(), b());
  }
});

test('FloorGridSystem water -> transmute oil -> ignite chain -> shock conduction', () => {
  const grid = new FloorGridSystem(280, 280, 14);
  const painted = grid.paintCircle(140, 140, 42, 'water');
  assert.ok(painted > 0);
  assert.equal(grid.sampleAt(140, 140).material, 'water');

  const energized = grid.electrifyAt(140, 140);
  assert.ok(energized.length > 0);
  assert.ok(grid.sampleAt(140, 140).shockTimer > 0);

  const transmuted = grid.transmute(140, 140, 48, 'water', 'oil');
  assert.ok(transmuted > 0);
  assert.equal(grid.sampleAt(140, 140).material, 'oil');

  const ignited = grid.igniteAt(140, 140);
  assert.ok(ignited > 0);
  assert.equal(grid.sampleAt(140, 140).material, 'burning_oil');
});

test('Shop roll FSM commits, settles, buys, merges 3-of-a-kind, and banishes', () => {
  const rng = mulberry32(42);
  const shop = createInitialShopState(rng);
  shop.gold = 30;
  const startPoolLen = shop.pool.length;

  const commit = commitShopRoll(shop, false);
  assert.equal(commit.ok, true);
  assert.equal(shop.rollState, 'SUSPENSE');
  assert.equal(shop.gold, 30);

  settleShopRoll(shop, commit.newSlots);
  assert.equal(shop.rollState, 'IDLE');
  assert.equal(shop.pool.length, startPoolLen - 4);

  shop.shopSlots = ['ricochet_orb', 'ricochet_orb', 'pyro_bolt', 'arc_coil'];
  const b1 = buyShopSlot(shop, 0);
  assert.equal(b1.ok, true);
  const b2 = buyShopSlot(shop, 1);
  assert.equal(b2.ok, true);
  assert.equal(b2.merged.length, 1);
  assert.equal(b2.merged[0].newTier, 2);

  const ban = banishShopSlot(shop, 2);
  assert.equal(ban.ok, true);
  assert.equal(shop.pool.includes('pyro_bolt'), false);
});

test('PoE Forge merges, auto-merges, salvages, and Vaal Orb corrupts', () => {
  const rng = mulberry32(99);
  const forge = createInitialForgeState(rng);
  forge.altarDrops.push(
    createForgeItem(forge, 1),
    createForgeItem(forge, 1),
    createForgeItem(forge, 1),
    createForgeItem(forge, 1)
  );
  const collected = collectAllDropsToForge(forge);
  assert.equal(collected.storedCount, 4);

  const merged = autoMergeForgeAll(forge);
  assert.ok(merged.length >= 2);
  const topSlot = forge.mergeGrid.findIndex((x) => x !== null && x.tier >= 3);
  assert.ok(topSlot !== -1);

  const vaalOut = vaalCorruptSlot(forge, topSlot, true);
  assert.ok(vaalOut.result === 'IMPLICIT' || vaalOut.result === 'UPGRADE');

  forge.mergeGrid[7] = createForgeItem(forge, 1);
  const salv = salvageLowTiersForge(forge);
  assert.ok(salv.shardGain >= 5);
});

test('Pet Breeding, Hatching, Vaal Mutations, and Union Synergies work deterministically', () => {
  const rng = mulberry32(777);
  const kennel = createInitialKennel(rng);
  assert.equal(kennel.pets.length, 3);
  assert.ok(getUnlockedUnions(kennel).length >= 1);

  const wildEgg = createWildEgg(kennel, 'vaal_wyrm', rng, true);
  kennel.eggs.push(wildEgg);
  const hatched = hatchEgg(kennel, wildEgg.uid, rng);
  assert.ok(hatched !== null);
  assert.ok(hatched.mutations.length >= 1);

  const p0 = kennel.pets[0];
  const p1 = kennel.pets[1];
  const bred = breedPets(kennel, p0.uid, p1.uid, rng);
  assert.equal(bred.ok, true);
  assert.equal(bred.egg!.generation, 2);

  const gen2Pet = hatchEgg(kennel, bred.egg!.uid, rng)!;
  assert.equal(gen2Pet.generation, 2);
  assert.ok(compilePetCombatStats(gen2Pet).atk > p0.atk - 4);

  const mut = vaalMutatePet(kennel, gen2Pet.uid, rng, true);
  assert.equal(mut.ok, true);
  assert.equal(gen2Pet.corrupted, true);
});

test('Atlas Map Device crafts Rare & Corrupted 8-Mod maps', () => {
  const rng = mulberry32(555);
  const base = generateAtlasMap(3, rng, 'OBSIDIAN_VAULT');
  assert.equal(base.tier, 3);

  const rare = alchOrChaosMap(base, rng);
  assert.equal(rare.rarity, 'RARE');
  assert.ok(rare.iiqMult > base.iiqMult);

  const corrupted = vaalCorruptMap(rare, rng);
  assert.equal(corrupted.node.corrupted, true);
  assert.ok(corrupted.node.packSizeMult > rare.packSizeMult);
});

test('CasinoArenaEngine survives idle first 3s, snares weakened wild stray, and opens portal on boss kill', () => {
  const engine = new CasinoArenaEngine(202604);
  for (let i = 0; i < 180; i++) {
    engine.step(1 / 60, { x: 0, y: 0, aimX: 500, aimY: 280, firing: false });
  }
  assert.equal(engine.gameOver, false);
  assert.ok(engine.player.hp > 0);

  // Spawn & weaken a wild stray, then snare it with [E]
  engine.spawnEnemy('wild');
  const wild = engine.enemies.find((e) => e.archetype === 'wild')!;
  wild.x = engine.player.x + 80;
  wild.y = engine.player.y;
  wild.hp = Math.floor(wild.maxHp * 0.4);
  const snareRes = engine.triggerSnare();
  assert.equal(snareRes.ok, true);
  assert.ok(engine.kennel.eggs.length >= 1);

  // Defeat boss to open Extraction Portal and unlock Tier 2
  engine.spawnEnemy('boss');
  const boss = engine.enemies.find((e) => e.archetype === 'boss')!;
  engine.damageEnemy(boss, 99999, 'FIRE', 'CRIT!', '#fff', 0, 0, 0);
  assert.equal(engine.bossDefeated, true);
  assert.ok(engine.portalPos !== null);
  assert.ok(engine.highestTier >= 2);
});

test('Player character fires Hades-style manual primary projectiles and Dash-Strike bursts', () => {
  const engine = new CasinoArenaEngine(9001);
  engine.enemies = [];
  engine.projectiles = [];
  engine.activeElemTool = 'fire';

  // Holding fire steps manual projectile burst toward cursor
  engine.step(1 / 60, { x: 0, y: 0, aimX: engine.player.x + 200, aimY: engine.player.y, firing: true });
  assert.ok(engine.projectiles.length >= 1);
  const bolt = engine.projectiles[0];
  assert.equal(bolt.element, 'FIRE');
  assert.ok(bolt.vx > 300);

  // Triggering Dash enables 3-bolt Dash-Strike fan spread on next manual fire
  engine.projectiles = [];
  engine.player.fireCd = 0;
  engine.triggerDash(1, 0);
  const fired = engine.firePlayerPrimary(engine.player.x + 200, engine.player.y);
  assert.equal(fired, true);
  assert.equal(engine.projectiles.length, 3);
});

test('Phase Spear teleports player when charged and Aegis Shield rebounds between enemies and walls', () => {
  const engine = new CasinoArenaEngine(9002);
  engine.enemies = [];
  engine.projectiles = [];

  // 1. Cycle to Phase Spear (warp_spear)
  assert.equal(engine.cyclePlayerArm(), 'warp_spear');
  const startX = engine.player.x;
  const startY = engine.player.y;

  // Uncharged spear throws SPEAR projectile without teleporting
  engine.firePlayerPrimary(startX + 200, startY);
  const uncharged = engine.projectiles.find((p) => p.shape === 'SPEAR');
  assert.ok(uncharged);
  assert.equal(Boolean(uncharged.warpOnEnd), false);

  // Hold LMB past chargeMax (0.42s) and release to fire Charged Phase Spear & warp blink
  engine.projectiles = [];
  engine.player.fireCd = 0;
  const targetX = startX + 240;
  const targetY = startY;
  for (let i = 0; i < 30; i++) {
    engine.step(1 / 60, { x: 0, y: 0, aimX: targetX, aimY: targetY, firing: true });
  }
  assert.ok(engine.player.chargeTime >= engine.player.chargeMax);
  engine.step(1 / 60, { x: 0, y: 0, aimX: targetX, aimY: targetY, firing: false });
  const chargedSpear = engine.projectiles.find((p) => p.shape === 'SPEAR' && p.warpOnEnd);
  assert.ok(chargedSpear);

  // Step until spear ends flight -> teleports player near targetX
  for (let i = 0; i < 40; i++) {
    engine.step(1 / 60, { x: 0, y: 0, aimX: targetX, aimY: targetY, firing: false });
  }
  assert.ok(engine.player.x > startX + 120);

  // 2. Cycle to Aegis Shield (aegis_shield) and verify enemy pinball rebound
  assert.equal(engine.cyclePlayerArm(), 'aegis_shield');
  engine.enemies = [];
  engine.projectiles = [];
  engine.player.fireCd = 0;
  engine.spawnEnemy('charger');
  engine.spawnEnemy('charger');
  const e1 = engine.enemies[0];
  const e2 = engine.enemies[1];
  e1.x = engine.player.x + 80;
  e1.y = engine.player.y;
  e1.hp = 999;
  e1.maxHp = 999;
  e2.x = engine.player.x + 80;
  e2.y = engine.player.y + 110;
  e2.hp = 999;
  e2.maxHp = 999;

  engine.firePlayerPrimary(e1.x, e1.y);
  const shield = engine.projectiles.find((p) => p.shape === 'SHIELD');
  assert.ok(shield);
  assert.ok(shield.bouncesLeft >= 5);

  for (let i = 0; i < 45; i++) {
    engine.step(1 / 60, { x: 0, y: 0, aimX: e1.x, aimY: e1.y, firing: false });
  }
  assert.ok(e1.hp < 999);
  assert.ok(e2.hp < 999);
});

test('Phase Spear teleport chains lightning to nearest bunched enemies and ignores distant ones', () => {
  const engine = new CasinoArenaEngine(9003);
  engine.enemies = [];
  engine.lightningArcs = [];

  const destX = 420;
  const destY = 280;

  // Cluster: a inside arrival blast (20px), b outside blast (135px) within chain range of a (115px),
  // c chained from b (230px from dest, 95px from b), and d far away (650px from dest)
  engine.spawnEnemy('charger');
  engine.spawnEnemy('charger');
  engine.spawnEnemy('charger');
  engine.spawnEnemy('charger');
  const [a, b, c, d] = engine.enemies;
  a.x = destX + 20;
  a.y = destY;
  a.hp = a.maxHp = 999;

  b.x = destX + 135;
  b.y = destY;
  b.hp = b.maxHp = 999;

  c.x = destX + 230;
  c.y = destY;
  c.hp = c.maxHp = 999;

  d.x = destX + 650;
  d.y = destY;
  d.hp = d.maxHp = 999;

  engine.executeTeleport(destX, destY);

  assert.ok(a.hp < 999, 'arrival blast should hit enemy inside arrivalRadius');
  assert.ok(b.hp < 999, 'lightning should chain from blasted enemy to nearest bunched enemy');
  assert.ok(c.hp < 999, 'lightning should hop along the bunched chain');
  assert.equal(d.hp, 999, 'distant enemy outside chain range should remain unharmed');
  assert.ok(
    engine.lightningArcs.some((arc) => arc.segments.length >= 2),
    'chain lightning arc segments should be created'
  );

  // Also test arrival just outside arrivalRadius (120px) still arcs to nearest enemy and chains
  engine.enemies = [];
  engine.lightningArcs = [];
  engine.spawnEnemy('charger');
  engine.spawnEnemy('charger');
  const [eNear, eNext] = engine.enemies;
  eNear.x = destX + 120;
  eNear.y = destY;
  eNear.hp = eNear.maxHp = 999;
  eNext.x = destX + 210;
  eNext.y = destY;
  eNext.hp = eNext.maxHp = 999;

  engine.executeTeleport(destX, destY);
  assert.ok(eNear.hp < 999, 'near-miss warp should arc to nearest enemy within chain range');
  assert.ok(eNext.hp < 999, 'near-miss warp arc should continue chaining to bunched neighbor');
});

test('Infinite map allows negative & distant world coordinates with sparse floor alchemy', () => {
  const engine = new CasinoArenaEngine(9004);
  engine.enemies = [];

  // Move deeply into negative X and negative Y (beyond old 0..880 bounds)
  for (let i = 0; i < 240; i++) {
    engine.step(1 / 60, { x: -1, y: -1, aimX: engine.player.x - 100, aimY: engine.player.y - 100, firing: false });
  }
  assert.ok(engine.player.x < 0, `expected negative x, got ${engine.player.x}`);
  assert.ok(engine.player.y < 0, `expected negative y, got ${engine.player.y}`);

  // Floor reactions also work seamlessly at distant negative coordinates
  const wx = -2400;
  const wy = -1800;
  assert.ok(engine.floor.paintCircle(wx, wy, 48, 'water') > 0);
  assert.equal(engine.floor.sampleAt(wx, wy).material, 'water');
  assert.ok(engine.floor.transmute(wx, wy, 52, 'water', 'oil') > 0);
  assert.equal(engine.floor.sampleAt(wx, wy).material, 'oil');
  assert.ok(engine.floor.igniteAt(wx, wy) > 0);
  assert.equal(engine.floor.sampleAt(wx, wy).material, 'burning_oil');
});

test('Loot/XP collection streak upgrade multiplies damage and decays cleanly', () => {
  const engine = new CasinoArenaEngine(9005);
  engine.enemies = [];
  engine.pickups = [];

  // Pick streak_frenzy draft
  engine.pendingDraft = [{ id: 'streak_frenzy', title: 'Loot Fever', desc: '', tag: 'STREAK' }];
  engine.applyLevelDraft('streak_frenzy');
  assert.equal(engine.getStreakDamageMult(), 1.0);

  // Drop 4 pickups on the player and collect them
  for (let i = 0; i < 4; i++) {
    engine.pickups.push({
      id: 9000 + i,
      kind: 'CHIP',
      x: engine.player.x,
      y: engine.player.y,
      val: 1,
      color: '#10b981',
      magnetizing: false,
      life: 10,
    });
  }
  engine.step(1 / 60, { x: 0, y: 0, aimX: engine.player.x + 100, aimY: engine.player.y, firing: false });
  assert.equal(engine.collectionStreak, 4);
  assert.ok(engine.getStreakDamageMult() >= 1.39);

  // Decay streak timer past 4.2s -> resets cleanly to 0 / 1.0x
  for (let i = 0; i < 270; i++) {
    engine.step(1 / 60, { x: 0, y: 0, aimX: engine.player.x + 100, aimY: engine.player.y, firing: false });
  }
  assert.equal(engine.collectionStreak, 0);
  assert.equal(engine.getStreakDamageMult(), 1.0);
});

test('Projectile count upgrades fan Phase Spears cleanly: center spear warps, wing spears chain lightning', () => {
  const engine = new CasinoArenaEngine(9006);
  engine.enemies = [];
  engine.projectiles = [];
  engine.lightningArcs = [];

  // Apply twin_volley + prism_fan (+2 bonus projectiles)
  engine.pendingDraft = [{ id: 'twin_volley', title: 'Twin Volley', desc: '', tag: 'CHAIN' }];
  engine.applyLevelDraft('twin_volley');
  engine.pendingDraft = [{ id: 'prism_fan', title: 'Prismatic Fan', desc: '', tag: 'AOE' }];
  engine.applyLevelDraft('prism_fan');
  assert.ok(engine.getBonusProjectileCount() >= 2);

  engine.cyclePlayerArm(); // -> warp_spear
  assert.equal(engine.activeArm, 'warp_spear');

  const startX = engine.player.x;
  const startY = engine.player.y;
  const aimX = startX + 220;
  const aimY = startY;
  engine.firePlayerPrimary(aimX, aimY, { forceCharged: true });

  const spears = engine.projectiles.filter((p) => p.shape === 'SPEAR');
  assert.ok(spears.length >= 3, `expected >= 3 spears with multishot upgrades, got ${spears.length}`);

  const warpSpears = spears.filter((p) => p.warpOnEnd);
  const chainWingSpears = spears.filter((p) => p.chainOnEnd);
  assert.equal(warpSpears.length, 1, 'exactly 1 primary center spear should teleport the player');
  assert.equal(chainWingSpears.length, spears.length - 1, 'all extra wing spears should detonate lightning chains');

  // Place an enemy near the upper wing spear's endpoint (~220px * sin(0.16) ≈ +35px / -35px off axis)
  const wingEndX = startX + Math.cos(0.16) * 220;
  const wingEndY = startY + Math.sin(0.16) * 220;
  engine.spawnEnemy('charger');
  const wingTarget = engine.enemies[0];
  wingTarget.x = wingEndX;
  wingTarget.y = wingEndY + 45; // outside arrivalRadius (92px) if warp is at (startX+220, startY) -> wait, 45px is near wingEnd
  wingTarget.hp = wingTarget.maxHp = 999;

  for (let i = 0; i < 40; i++) {
    engine.step(1 / 60, { x: 0, y: 0, aimX, aimY, firing: false });
  }

  // Player warped horizontally along center spear to ~startX + 220
  assert.ok(Math.abs(engine.player.x - (startX + 220)) < 30);
  assert.ok(Math.abs(engine.player.y - startY) < 15);
  assert.ok(wingTarget.hp < 999, 'wing spear endpoint chain should hit target');
});


