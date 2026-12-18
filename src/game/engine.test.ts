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
import { cloneDefaultGames, filterLauncherGames } from './launcher';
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

test('Heist-Racer simulation is deterministic with identical mulberry32 seeds', () => {
  const runSim = (seed: number) => {
    const eng = new CasinoArenaEngine(seed);
    eng.setupHeistRacer();
    for (let i = 0; i < 90; i++) {
      if (i === 15) eng.triggerDash(1, 0);
      if (i === 40) eng.firePlayerPrimary(eng.player.x + 120, eng.player.y, { forceCharged: true });
      eng.step(1 / 60, { x: 1, y: i % 30 < 15 ? -0.4 : 0.4, aimX: eng.player.x + 150, aimY: eng.player.y, firing: true });
    }
    return {
      x: eng.player.x,
      y: eng.player.y,
      od: eng.overdriveCharge,
      heat: eng.heatLevel,
      enemies: eng.enemies.length,
      cells: eng.floor.cells.size,
      gold: eng.shop.gold,
    };
  };

  const a = runSim(771122);
  const b = runSim(771122);
  assert.deepEqual(a, b);
});

test('Heavy Blade Rig performs Cleave, Dash Cyclone oil-pull, and Wet Flicker-Strike', () => {
  const engine = new CasinoArenaEngine(9101);
  engine.setupHeistRacer();
  engine.enemies = [];
  engine.projectiles = [];
  engine.overdriveCharge = 0;

  // Cycle to heavy_blade: bolts -> warp_spear -> aegis_shield -> heavy_blade
  engine.cyclePlayerArm();
  engine.cyclePlayerArm();
  engine.cyclePlayerArm();
  assert.equal(engine.activeArm, 'heavy_blade');

  // 1) Base Hold Cleave builds OverdriveCharge and spawns BLADE arc
  engine.spawnEnemy('charger');
  const dummy = engine.enemies[0];
  dummy.x = engine.player.x + 50;
  dummy.y = engine.player.y;
  dummy.hp = dummy.maxHp = 999;

  engine.firePlayerPrimary(dummy.x, dummy.y);
  assert.ok(dummy.hp < 999, 'heavy cleave should damage enemy in front');
  assert.ok(engine.overdriveCharge > 0, 'heavy cleave should build OverdriveCharge');
  assert.ok(engine.projectiles.some((p) => p.shape === 'BLADE'), 'cleave should emit BLADE projectile');

  // 2) Dash Strike triggers Cyclone Tornado & pulls nearby oil toward player
  engine.floor.paintCircle(engine.player.x + 115, engine.player.y, 26, 'oil');
  engine.player.dashStrikeTimer = 0.35;
  engine.player.fireCd = 0;
  engine.firePlayerPrimary(dummy.x, dummy.y);
  const pulledSample = engine.floor.sampleAt(engine.player.x + 52, engine.player.y);
  assert.equal(pulledSample.material, 'oil', 'Cyclone Tornado should pull nearby oil closer');

  // 3) Wet enemies trigger Flicker-Strike multi-hop & electrify
  engine.player.dashStrikeTimer = 0;
  engine.player.fireCd = 0;
  engine.overdriveCharge = 60;
  engine.spawnEnemy('charger');
  const wetTarget = engine.enemies[1];
  wetTarget.x = engine.player.x + 190;
  wetTarget.y = engine.player.y;
  wetTarget.wetTimer = 4;
  wetTarget.hp = wetTarget.maxHp = 999;

  engine.firePlayerPrimary(wetTarget.x, wetTarget.y, { forceCharged: true });
  assert.ok(wetTarget.hp < 999, 'Flicker-Strike should hop to wet target and deal lightning damage');
  assert.ok(Math.hypot(engine.player.x - wetTarget.x, engine.player.y - wetTarget.y) < 160);
});

test('Ram Bumper Timed Parry reflects enemy lasers and refills Dash charges', () => {
  const engine = new CasinoArenaEngine(9102);
  engine.setupHeistRacer();
  engine.enemies = [];
  engine.projectiles = [];

  // Cycle to aegis_shield
  engine.cyclePlayerArm();
  engine.cyclePlayerArm();
  assert.equal(engine.activeArm, 'aegis_shield');

  engine.player.dashCharges = 0;
  engine.player.dashCd = 1.5;
  engine.projectiles.push({
    id: 99001,
    x: engine.player.x + 40,
    y: engine.player.y,
    vx: -200,
    vy: 0,
    dmg: 14,
    element: 'FIRE',
    color: '#fb7185',
    shape: 'ENEMY_LASER',
    bouncesLeft: 0,
    pierceLeft: 0,
    knockback: 0,
    life: 2,
    fromEnemy: true,
    isFireArrow: false,
    hitIds: new Set(),
  });

  engine.firePlayerPrimary(engine.player.x + 80, engine.player.y);
  const reflected = engine.projectiles.find((p) => p.id === 99001);
  assert.ok(reflected && !reflected.fromEnemy && reflected.vx > 0, 'enemy projectile should be reflected');
  assert.equal(engine.player.dashCharges, engine.player.dashMaxCharges, 'Timed Parry should refill dash charges');
});

test('Heist-Racer Pursuit Breakers, Vault Convoy, Boss Leaks, and Portal Countdown work end-to-end', () => {
  const engine = new CasinoArenaEngine(9103);
  engine.setupHeistRacer();
  engine.godMode = true;

  // 1) Pursuit Breaker pylon pops floor pool + electrifies/ignites on death
  const breaker = engine.enemies.find((e) => e.archetype === 'pylon' && !e.bossRefId);
  assert.ok(breaker, 'setupHeistRacer should spawn Pursuit Breaker pylons');
  const bx = breaker!.x;
  const by = breaker!.y;
  const expectedMat = breaker!.breakerMat === 'oil' ? 'burning_oil' : 'water';
  engine.damageEnemy(breaker!, 999, 'PHYSICAL', 'BREAK', '#fde047', 0, 1, 0);
  engine.step(1 / 60, { x: 0, y: 0, aimX: bx, aimY: by, firing: false });
  assert.equal(engine.floor.sampleAt(bx, by).material, expectedMat, 'Pursuit Breaker should splash water/oil and detonate on break');

  // 2) Crack Vault Convoy -> HEIST_LOUD + Heat escalation + Guardian boss
  const vault = engine.shrines.find((s) => s.kind === 'VAULT');
  assert.ok(vault, 'setupHeistRacer should spawn initial Vault Convoy');
  engine.player.x = vault!.x;
  engine.player.y = vault!.y;
  for (let i = 0; i < 150; i++) {
    engine.step(1 / 60, { x: 0, y: 0, aimX: engine.player.x + 100, aimY: engine.player.y, firing: false });
    if (engine.heistPhase === 'HEIST_LOUD') break;
  }
  assert.equal(engine.heistPhase, 'HEIST_LOUD', 'cracking Vault Convoy should trigger HEIST_LOUD');
  assert.ok(engine.heatLevel >= 2, 'cracking Vault Convoy should escalate Heat level');

  // 3) Quota/Heat escalation spawns Realm Guardian boss -> HP breaks spill puddles -> Boss kill opens Extract Portal
  engine.quota = engine.quotaTarget;
  engine.step(1 / 60, { x: 0, y: 0, aimX: engine.player.x + 100, aimY: engine.player.y, firing: false });
  const boss = engine.enemies.find((e) => e.archetype === 'boss');
  assert.ok(boss, 'Heist escalation should spawn Realm Guardian boss');
  boss!.hp = Math.round(boss!.maxHp * 0.6);
  engine.damageEnemy(boss!, 5, 'PHYSICAL', '', '#fff', 0, 1, 0);
  assert.ok((boss!.bossLeakMask ?? 0) >= 1, 'Boss below 66% HP should record water/oil leak threshold');

  engine.damageEnemy(boss!, boss!.maxHp + 500, 'PHYSICAL', 'KO', '#fde047', 0, 1, 0);
  engine.step(1 / 60, { x: 0, y: 0, aimX: boss!.x, aimY: boss!.y, firing: false });
  assert.equal(engine.heistPhase, 'EXTRACT');
  assert.ok(engine.portalPos !== null);
  assert.ok(engine.portalCountdown > 0);
});

test('Deployable Combo Anchors bounce/chain shots off Conductive Spikes and detonate Oil Drums', () => {
  const engine = new CasinoArenaEngine(9201);
  engine.setupBlankStage();
  engine.enemies = [];
  engine.projectiles = [];

  const rod = engine.deployComboAnchor(engine.player.x + 80, engine.player.y, 'conductive_spike');
  assert.ok(rod);
  engine.spawnEnemy('charger');
  const enemy = engine.enemies[0];
  enemy.x = engine.player.x + 80;
  enemy.y = engine.player.y + 95;
  enemy.hp = enemy.maxHp = 999;

  engine.firePlayerPrimary(rod!.x, rod!.y);
  for (let i = 0; i < 12; i++) {
    engine.step(1 / 60, { x: 0, y: 0, aimX: rod!.x, aimY: rod!.y, firing: false });
  }
  assert.ok(enemy.hp < 999, 'bolt striking Conductive Spike should chain lightning onto nearby enemy');
  assert.ok(engine.lightningArcs.length > 0, 'Conductive Spike should emit visible lightning arc');

  // Oil Drum detonates into burning_oil on high-impact shield/fire hit
  const drum = engine.deployComboAnchor(engine.player.x + 140, engine.player.y, 'oil_drum');
  assert.ok(drum);
  engine.player.fireCd = 0;
  engine.activeElemTool = 'fire';
  assert.equal(engine.firePlayerPrimary(drum!.x, drum!.y), true);
  for (let i = 0; i < 25; i++) {
    engine.step(1 / 60, { x: 0, y: 0, aimX: drum!.x, aimY: drum!.y, firing: false });
  }
  assert.equal(engine.floor.sampleAt(drum!.x, drum!.y).material, 'burning_oil', 'Fire shot into Oil Drum should detonate burning oil');
});

test('Mid-Air Cross-Pollination ignites bolts over burning_oil and triggers Steam Shock-Cloud on Warp blink', () => {
  const engine = new CasinoArenaEngine(9202);
  engine.setupBlankStage();
  engine.enemies = [];
  engine.projectiles = [];

  // 1) Bolts passing over burning_oil ignite into fire-infused rounds
  const burnX = engine.player.x + 90;
  const burnY = engine.player.y;
  engine.floor.paintCircle(burnX, burnY, 36, 'oil');
  engine.floor.igniteAt(burnX, burnY);
  engine.activeElemTool = 'water';
  engine.firePlayerPrimary(burnX + 120, burnY);
  for (let i = 0; i < 15; i++) {
    engine.step(1 / 60, { x: 0, y: 0, aimX: burnX + 120, aimY: burnY, firing: false });
  }
  const infused = engine.projectiles.find((p) => p.infusedFire);
  assert.ok(infused && infused.element === 'FIRE', 'projectile crossing burning_oil should infuse into FIRE');

  // 2) Blinking through an active steam cloud triggers wide Steam Shock-Cloud
  engine.steamClouds.push({ x: engine.player.x + 120, y: engine.player.y, r: 78, life: 5 });
  engine.spawnEnemy('charger');
  const foe = engine.enemies[0];
  foe.x = engine.player.x + 310;
  foe.y = engine.player.y + 80;
  foe.hp = foe.maxHp = 999;

  engine.executeTeleport(engine.player.x + 240, engine.player.y);
  assert.ok(foe.hp < 999, 'blinking through Steam should detonate Shock-Cloud hitting distant targets');
  assert.ok(foe.stunTimer > 0, 'Steam Shock-Cloud should stun enemies in blast radius');
});

test('Bodies as Projectiles slam knocked enemies into Pursuit Breakers and crowds', () => {
  const engine = new CasinoArenaEngine(9203);
  engine.setupBlankStage();
  engine.enemies = [];

  engine.spawnEnemy('charger');
  const missile = engine.enemies[0];
  missile.x = engine.player.x + 80;
  missile.y = engine.player.y;
  missile.vx = 280;
  missile.vy = 0;
  missile.stunTimer = 1.0;

  engine.spawnPursuitBreaker(engine.player.x + 108, engine.player.y);
  const breaker = engine.enemies.find((e) => e.archetype === 'pylon');
  assert.ok(breaker);

  for (let i = 0; i < 12; i++) {
    engine.step(1 / 60, { x: 0, y: 0, aimX: engine.player.x + 120, aimY: engine.player.y, firing: false });
  }
  assert.ok(breaker!.dying || breaker!.hp <= 0, 'fast knocked enemy slamming into Pursuit Breaker should smash it');
});

test('3D Boost Jump & Aerial Plunge Slam detonate shockwave and electrify water on landing', () => {
  const engine = new CasinoArenaEngine(9301);
  engine.setupBlankStage();
  engine.enemies = [];

  engine.floor.paintCircle(engine.player.x, engine.player.y, 48, 'water');
  engine.spawnEnemy('charger');
  const target = engine.enemies[0];
  target.x = engine.player.x + 55;
  target.y = engine.player.y;
  target.hp = target.maxHp = 999;

  assert.equal(engine.triggerJump(), true);
  for (let i = 0; i < 8; i++) {
    engine.step(1 / 60, { x: 0, y: 0, aimX: target.x, aimY: target.y, firing: false });
  }
  assert.ok(engine.player.zHeight > 18, 'triggerJump should lift player into 3D air');

  // Switch to Heavy Blade & trigger Plunge Slam
  engine.activeArm = 'heavy_blade';
  engine.player.fireCd = 0;
  engine.firePlayerPrimary(target.x, target.y);
  assert.equal(engine.player.isPlunging, true);

  for (let i = 0; i < 30; i++) {
    engine.step(1 / 60, { x: 0, y: 0, aimX: target.x, aimY: target.y, firing: false });
    if (engine.player.zHeight === 0) break;
  }
  assert.equal(engine.player.zHeight, 0);
  assert.ok(target.hp < 999, 'Plunge Slam landing should damage enemies in shockwave radius');
  assert.ok(target.zHeight > 0 || target.vz > 0, 'Plunge Slam should pop enemies airborne');
  assert.ok(engine.floor.sampleAt(engine.player.x, engine.player.y).shockTimer > 0, 'Plunge Slam on water should electrify pool');
});

test('Thermal Steam Updraft lifts player and nearby enemies into 3D air', () => {
  const engine = new CasinoArenaEngine(9302);
  engine.setupBlankStage();
  engine.enemies = [];

  engine.steamClouds.push({ x: engine.player.x, y: engine.player.y, r: 65, life: 5 });
  engine.spawnEnemy('swarmer');
  const foe = engine.enemies[0];
  foe.x = engine.player.x + 28;
  foe.y = engine.player.y;

  engine.step(1 / 60, { x: 0, y: 0, aimX: foe.x, aimY: foe.y, firing: false });
  assert.ok(engine.player.zHeight > 0 && engine.player.vz > 200, 'Steam cloud should trigger vertical thermal updraft');
  assert.ok(foe.vz > 200, 'Steam updraft should also launch close enemies airborne');
});

test('Air-Juggle Ground-Slam triggers AIR-SLAM shockwave and Anti-Air crit hits airborne targets', () => {
  const engine = new CasinoArenaEngine(9303);
  engine.setupBlankStage();
  engine.enemies = [];

  engine.spawnEnemy('swarmer');
  engine.spawnEnemy('charger');
  const airborne = engine.enemies[0];
  const bystander = engine.enemies[1];
  airborne.x = engine.player.x + 90;
  airborne.y = engine.player.y;
  airborne.zHeight = 36;
  airborne.hp = airborne.maxHp = 999;

  bystander.x = airborne.x + 28;
  bystander.y = airborne.y;
  bystander.hp = bystander.maxHp = 999;

  // Anti-Air bonus check
  engine.damageEnemy(airborne, 100, 'LIGHTNING', null, null, 0, 1, 0);
  assert.equal(999 - airborne.hp, 135, 'Airborne enemy hit by lightning should take 1.35x Anti-Air damage');

  // Air-Juggle ground slam check
  airborne.vz = -260;
  for (let i = 0; i < 15; i++) {
    engine.step(1 / 60, { x: 0, y: 0, aimX: airborne.x, aimY: airborne.y, firing: false });
    if (airborne.zHeight === 0) break;
  }
  assert.equal(airborne.zHeight, 0);
  assert.ok(bystander.hp < 999, 'Airborne enemy slamming into ground should trigger AIR-SLAM AoE damage on neighbors');
});

test('Launcher filters organize all 6 views and applyMechanicConfig gates active subsystems', () => {
  const games = cloneDefaultGames();
  games[0].lastPlayedAt = 200;
  games[1].lastPlayedAt = 500;

  assert.equal(filterLauncherGames(games, 'all').some((g) => g.status === 'archived'), false);
  assert.ok(filterLauncherGames(games, 'experiments').every((g) => g.status === 'experiment'));
  assert.ok(filterLauncherGames(games, 'favorites').every((g) => g.favorite && g.status !== 'archived'));
  const recent = filterLauncherGames(games, 'recently_played');
  assert.equal(recent.length, 2);
  assert.equal(recent[0].id, games[1].id);
  assert.ok(filterLauncherGames(games, 'in_development').every((g) => g.status === 'in_development'));
  assert.ok(filterLauncherGames(games, 'archived').every((g) => g.status === 'archived'));

  const engine = new CasinoArenaEngine(9401);
  engine.applyMechanicConfig({
    baseStage: 'blank',
    heistTrack: false,
    floorAlchemy: false,
    comboAnchors: false,
    verticality3d: false,
    petSwarm: false,
    obstaclesPlayground: true,
    startingGold: 33,
    startingWeapons: 2,
    timeScale: 1,
    skinPreset: 'stealth_slate',
    cameraPreset: 'iso',
  });

  assert.equal(engine.shop.gold, 33);
  assert.equal(engine.shop.weapons.length, 2);
  assert.ok(engine.obstacles.length > 0, 'obstaclesPlayground should spawn interactive obstacles');
  assert.equal(engine.triggerJump(), false, 'disabled verticality3d should gate jump');
  assert.equal(engine.deployComboAnchor(engine.player.x + 60, engine.player.y), null, 'disabled comboAnchors should gate anchor deployment');
  assert.equal(engine.castElementalTool(engine.player.x + 60, engine.player.y), false, 'disabled floorAlchemy should gate floor casting');
});

