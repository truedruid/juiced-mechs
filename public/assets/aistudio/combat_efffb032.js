// src/combat.js — Headless FloorGridSystem, ReactionRules, SurvivorsCombatEngine

import {
  DRAFT_UPGRADES,
  ENEMY_TRAITS,
  EVENTS,
  SHRINE_TYPES,
  SPELL_GEMS,
  TRAITS,
  UNION_EVOLUTIONS,
  WILD_POOL,
  compileCombatStats,
  createEgg,
  createRng,
  generateGearItem,
  generateSocketedRelic,
  getCreatureAllTraits,
  getUnitElement
} from "./data.js";

const KEY_OFFSET = 0x100000;
const KEY_STRIDE = 0x200000;

export const EXTRA_DRAFT_UPGRADES = [
  {
    id: "loot_streak_amp",
    name: "Collector's Frenzy",
    desc: "+10% Damage per XP/Loot Streak stack (up to 12 stacks).",
    reqTag: "UTILITY"
  },
  {
    id: "extra_projectiles",
    name: "Twin Volley",
    desc: "+1 Projectile to manual arms, arrows, and pet volleys.",
    reqTag: "CHAIN"
  },
  {
    id: "prism_fan",
    name: "Prismatic Fan",
    desc: "+1 Projectile and +1 Pierce across all arms & spells.",
    reqTag: "AOE"
  }
];

export class FloorGridSystem {
  constructor(width = 720, height = 500, cellSize = 8) {
    this.width = width;
    this.height = height;
    this.cellSize = cellSize;
    this.cells = new Map();
    this.spreadAccum = 0;
  }

  cellKey(gx, gy) {
    return (gx + KEY_OFFSET) * KEY_STRIDE + (gy + KEY_OFFSET);
  }

  inBounds(gx, gy) {
    return gx >= -KEY_OFFSET && gx < KEY_OFFSET && gy >= -KEY_OFFSET && gy < KEY_OFFSET;
  }

  worldToGrid(x, y) {
    return { gx: Math.floor(x / this.cellSize), gy: Math.floor(y / this.cellSize) };
  }

  getCell(gx, gy) {
    return this.cells.get(this.cellKey(gx, gy));
  }

  getOrCreateCell(gx, gy) {
    const key = this.cellKey(gx, gy);
    let cell = this.cells.get(key);
    if (!cell) {
      cell = { gx, gy, material: "none", wetness: 0, shockTimer: 0, burnTimer: 0, chainDelay: 0, scorch: 0 };
      this.cells.set(key, cell);
    }
    return cell;
  }

  sampleAt(x, y) {
    const { gx, gy } = this.worldToGrid(x, y);
    if (!this.inBounds(gx, gy)) {
      return { material: "none", wetness: 0, shockTimer: 0, burnTimer: 0, gx: -1, gy: -1 };
    }
    const cell = this.getCell(gx, gy);
    if (!cell) {
      return { material: "none", wetness: 0, shockTimer: 0, burnTimer: 0, gx, gy };
    }
    return {
      material: cell.material,
      wetness: cell.wetness,
      shockTimer: cell.shockTimer,
      burnTimer: cell.burnTimer,
      gx,
      gy
    };
  }

  paintCircle(x, y, radius, mat, bus = null) {
    const { gx: cx, gy: cy } = this.worldToGrid(x, y);
    const rCells = Math.ceil(radius / this.cellSize);
    const r2 = radius * radius;
    let painted = 0;

    for (let dy = -rCells; dy <= rCells; dy++) {
      for (let dx = -rCells; dx <= rCells; dx++) {
        const gx = cx + dx;
        const gy = cy + dy;
        if (!this.inBounds(gx, gy)) continue;
        const wx = (gx + 0.5) * this.cellSize - x;
        const wy = (gy + 0.5) * this.cellSize - y;
        if (wx * wx + wy * wy <= r2 * (0.78 + 0.28 * Math.sin(gx * 1.7 + gy * 2.3))) {
          const cell = this.getOrCreateCell(gx, gy);
          if (mat === "water") {
            if (cell.material === "burning_oil") {
              cell.material = "none";
              cell.burnTimer = 0;
              cell.scorch = 0.5;
              if (bus && Math.random() < 0.14) bus.emit("ELEM_REACTION", { type: "steam", x: x + wx, y: y + wy });
            } else {
              cell.material = "water";
              cell.wetness = 1.0;
              cell.shockTimer = 0;
              painted++;
            }
          } else if (mat === "oil") {
            cell.material = "oil";
            cell.wetness = 0;
            cell.shockTimer = 0;
            painted++;
          }
        }
      }
    }
    return painted;
  }

  transmute(x, y, radius, fromMat = "water", toMat = "oil", bus = null) {
    const { gx: cx, gy: cy } = this.worldToGrid(x, y);
    const rCells = Math.ceil(radius / this.cellSize);
    const queue = [];
    const visited = new Set();

    for (let dy = -rCells; dy <= rCells; dy++) {
      for (let dx = -rCells; dx <= rCells; dx++) {
        const gx = cx + dx;
        const gy = cy + dy;
        if (!this.inBounds(gx, gy)) continue;
        const key = this.cellKey(gx, gy);
        const cell = this.cells.get(key);
        if (cell && cell.material === fromMat) {
          queue.push(cell);
          visited.add(key);
        }
      }
    }

    let converted = 0;
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    while (queue.length > 0 && converted < 650) {
      const cell = queue.shift();
      cell.material = toMat;
      cell.wetness = 0;
      cell.shockTimer = 0;
      converted++;
      for (const [dx, dy] of dirs) {
        const nx = cell.gx + dx;
        const ny = cell.gy + dy;
        if (!this.inBounds(nx, ny)) continue;
        const nkey = this.cellKey(nx, ny);
        if (visited.has(nkey)) continue;
        const ncell = this.cells.get(nkey);
        if (ncell && ncell.material === fromMat) {
          visited.add(nkey);
          queue.push(ncell);
        }
      }
    }
    if (converted > 0 && bus) bus.emit("ELEM_REACTION", { type: "transmute_oil", x, y, count: converted });
    return converted;
  }

  igniteAt(x, y, opts = {}, bus = null) {
    const { gx: cx, gy: cy } = this.worldToGrid(x, y);
    const hopDelay = opts.hopDelay ?? 0.042;
    const burnDuration = opts.burnDuration ?? 3.6;
    const queue = [];
    const visited = new Set();
    let hitWater = false;

    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const gx = cx + dx;
        const gy = cy + dy;
        if (!this.inBounds(gx, gy)) continue;
        const key = this.cellKey(gx, gy);
        const cell = this.cells.get(key);
        if (!cell) continue;
        if (cell.material === "oil") {
          queue.push({ cell, hop: 0 });
          visited.add(key);
        } else if (cell.material === "water") {
          hitWater = true;
        }
      }
    }

    if (queue.length === 0) {
      if (hitWater && bus) bus.emit("ELEM_REACTION", { type: "steam", x, y });
      return 0;
    }

    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    let ignitedCount = 0;
    while (queue.length > 0) {
      const { cell, hop } = queue.shift();
      if (hop === 0) {
        cell.material = "burning_oil";
        cell.burnTimer = burnDuration;
        cell.chainDelay = 0;
      } else {
        cell.chainDelay = hop * hopDelay;
        cell.burnTimer = burnDuration;
      }
      ignitedCount++;
      for (const [dx, dy] of dirs) {
        const nx = cell.gx + dx;
        const ny = cell.gy + dy;
        if (!this.inBounds(nx, ny)) continue;
        const nkey = this.cellKey(nx, ny);
        if (visited.has(nkey)) continue;
        const ncell = this.cells.get(nkey);
        if (ncell && ncell.material === "oil" && ncell.chainDelay <= 0) {
          visited.add(nkey);
          queue.push({ cell: ncell, hop: hop + 1 });
        }
      }
    }
    if (bus) bus.emit("ELEM_REACTION", { type: "ignite_pool", x, y, count: ignitedCount });
    return ignitedCount;
  }

  electrifyAt(x, y, opts = {}, bus = null) {
    const { gx: cx, gy: cy } = this.worldToGrid(x, y);
    const pulseDuration = opts.pulseDuration ?? 0.42;
    const queue = [];
    const visited = new Set();

    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const gx = cx + dx;
        const gy = cy + dy;
        if (!this.inBounds(gx, gy)) continue;
        const key = this.cellKey(gx, gy);
        const cell = this.cells.get(key);
        if (cell && cell.material === "water") {
          queue.push(cell);
          visited.add(key);
        }
      }
    }

    const energized = [];
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    while (queue.length > 0 && energized.length < 900) {
      const cell = queue.shift();
      cell.shockTimer = pulseDuration;
      energized.push({
        i: this.cellKey(cell.gx, cell.gy),
        gx: cell.gx,
        gy: cell.gy,
        x: (cell.gx + 0.5) * this.cellSize,
        y: (cell.gy + 0.5) * this.cellSize
      });
      for (const [dx, dy] of dirs) {
        const nx = cell.gx + dx;
        const ny = cell.gy + dy;
        if (!this.inBounds(nx, ny)) continue;
        const nkey = this.cellKey(nx, ny);
        if (visited.has(nkey)) continue;
        const ncell = this.cells.get(nkey);
        if (ncell && ncell.material === "water") {
          visited.add(nkey);
          queue.push(ncell);
        }
      }
    }
    if (energized.length > 0 && bus) bus.emit("ELEM_REACTION", { type: "shock_pool", x, y, cells: energized });
    return energized;
  }

  step(dt, bus = null) {
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    const deleteKeys = [];

    for (const [key, cell] of this.cells) {
      if (cell.scorch > 0) cell.scorch = Math.max(0, cell.scorch - dt * 0.08);
      if (cell.shockTimer > 0) cell.shockTimer = Math.max(0, cell.shockTimer - dt);
      if (cell.material === "oil" && cell.chainDelay > 0) {
        cell.chainDelay -= dt;
        if (cell.chainDelay <= 0) {
          cell.chainDelay = 0;
          cell.material = "burning_oil";
        }
      }
      if (cell.material === "burning_oil") {
        cell.burnTimer -= dt;
        let ext = false;
        for (const [dx, dy] of dirs) {
          const ncell = this.getCell(cell.gx + dx, cell.gy + dy);
          if (ncell && ncell.material === "water" && Math.random() < dt * 3.5) {
            cell.material = "none";
            cell.burnTimer = 0;
            cell.scorch = 0.6;
            ext = true;
            if (bus && Math.random() < 0.22) {
              bus.emit("ELEM_REACTION", {
                type: "steam",
                x: (cell.gx + 0.5) * this.cellSize,
                y: (cell.gy + 0.5) * this.cellSize
              });
            }
            break;
          }
        }
        if (!ext && cell.burnTimer <= 0) {
          cell.material = "none";
          cell.burnTimer = 0;
          cell.scorch = 0.85;
        }
      }
      if (cell.material === "none" && cell.scorch <= 0.01 && cell.shockTimer <= 0 && cell.burnTimer <= 0 && cell.chainDelay <= 0) {
        deleteKeys.push(key);
      }
    }
    for (const key of deleteKeys) this.cells.delete(key);

    this.spreadAccum += dt;
    if (this.spreadAccum >= 0.09) {
      this.spreadAccum = 0;
      const nw = [];
      const no = [];
      for (const cell of this.cells.values()) {
        if (cell.material === "water" && cell.wetness > 0.35 && Math.random() < 0.14) {
          const [dx, dy] = dirs[(Math.random() * 4) | 0];
          const nx = cell.gx + dx;
          const ny = cell.gy + dy;
          if (!this.inBounds(nx, ny)) continue;
          const ncell = this.getCell(nx, ny);
          if (!ncell || ncell.material === "none") nw.push({ gx: nx, gy: ny, w: cell.wetness * 0.76 });
        } else if (cell.material === "oil" && cell.chainDelay === 0 && Math.random() < 0.04) {
          const [dx, dy] = dirs[(Math.random() * 4) | 0];
          const nx = cell.gx + dx;
          const ny = cell.gy + dy;
          if (!this.inBounds(nx, ny)) continue;
          const ncell = this.getCell(nx, ny);
          if (!ncell || ncell.material === "none") no.push({ gx: nx, gy: ny });
        }
      }
      for (const item of nw) {
        const nc = this.getOrCreateCell(item.gx, item.gy);
        nc.material = "water";
        nc.wetness = item.w;
      }
      for (const item of no) {
        const nc = this.getOrCreateCell(item.gx, item.gy);
        nc.material = "oil";
      }
    }
  }
}

export class ReactionRules {
  constructor() {
    this.constants = {
      normalFriction: 0.80,
      wetSlipFriction: 0.985,
      wetDuration: 1.6,
      oiledDuration: 3.0,
      baseShockDamage: 24,
      baseShockStun: 0.65,
      baseArcRange: 145
    };
  }

  applyEntityFloorPhysics(entity, floorGrid, run, dt, bus, engine = null) {
    const cell = floorGrid.sampleAt(entity.pos.x, entity.pos.y);
    if (cell.material === "water") {
      entity.wetTimer = this.constants.wetDuration;
      if (cell.shockTimer > 0 && (entity.shockCooldown || 0) <= 0) {
        this.triggerShockOnEntity(entity, run, bus, engine);
      }
    } else if (cell.material === "oil") {
      entity.oiledTimer = this.constants.oiledDuration;
    } else if (cell.material === "burning_oil") {
      entity.burnTimer = Math.max(entity.burnTimer || 0, 1.5);
      if ((entity.oiledTimer || 0) > 0) {
        entity.oiledTimer = 0;
        bus.emit("APPLY_DAMAGE", {
          source: run.player.mount || run.player.allies[0],
          target: entity,
          amount: Math.round(14 * (run.tagBonusMult.FIRE || 1)),
          element: "FIRE",
          label: "IGNITE!",
          isChain: true
        });
      }
    }
    const isSlipping = cell.material === "water" || (entity.wetTimer || 0) > 0.65;
    entity.isSlipping = isSlipping;
    return isSlipping ? this.constants.wetSlipFriction : this.constants.normalFriction;
  }

  triggerShockOnEntity(entity, run, bus, engine) {
    const isWet = (entity.wetTimer || 0) > 0;
    const wetMult = isWet ? (1.35 + (run.wetShockBonus || 0)) : 1.0;
    const dmg = Math.round(this.constants.baseShockDamage * (run.tagBonusMult.LIGHTNING || 1) * wetMult);
    entity.stunTimer = Math.max(entity.stunTimer || 0, this.constants.baseShockStun);
    entity.shockCooldown = 0.42;

    bus.emit("APPLY_DAMAGE", {
      source: run.player.mount || run.player.allies[0],
      target: entity,
      amount: dmg,
      element: "LIGHTNING",
      label: isWet ? "CONDUCT!" : "ZAP!",
      isChain: true
    });

    if ((run.overloadRank || 0) > 0 && ((entity.burnTimer || 0) > 0 || (entity.oiledTimer || 0) > 0) && engine) {
      entity.burnTimer = 0;
      entity.oiledTimer = 0;
      const radius = 62 + run.overloadRank * 18;
      const blastDmg = Math.round(dmg * (0.7 + run.overloadRank * 0.35));
      bus.emit("ELEM_REACTION", { type: "overload", x: entity.pos.x, y: entity.pos.y, radius });
      engine.shockRings.push({ x: entity.pos.x, y: entity.pos.y, r: 10, maxR: radius, color: "#f0abfc", life: 0.32, maxLife: 0.32 });
      for (let i = 0; i < 14; i++) {
        engine.particles.push({
          x: entity.pos.x,
          y: entity.pos.y,
          vx: (Math.random() - 0.5) * 210,
          vy: (Math.random() - 0.5) * 210,
          life: 0.35,
          color: "#facc15"
        });
      }
      engine.hooks.onShake?.(0.22, 6);
      for (const e of engine.enemies) {
        if (e.hp > 0 && Math.hypot(e.pos.x - entity.pos.x, e.pos.y - entity.pos.y) <= radius + e.radius) {
          bus.emit("APPLY_DAMAGE", {
            source: run.player.mount || run.player.allies[0],
            target: e,
            amount: blastDmg,
            element: "FIRE",
            label: "OVERLOAD!",
            isChain: true
          });
        }
      }
    }
  }

  resolveElectricCast(x, y, floorGrid, enemies, run, bus, engine) {
    const energized = floorGrid.electrifyAt(x, y, { pulseDuration: 0.42 }, bus);
    const struck = new Set();
    const segs = [];

    for (const e of enemies) {
      if (e.hp <= 0) continue;
      const cell = energized.length > 0 ? floorGrid.sampleAt(e.pos.x, e.pos.y) : null;
      if ((cell && cell.material === "water" && cell.shockTimer > 0) || Math.hypot(e.pos.x - x, e.pos.y - y) <= 56 + e.radius) {
        struck.add(e);
        this.triggerShockOnEntity(e, run, bus, engine);
        segs.push({ x1: x, y1: y, x2: e.pos.x, y2: e.pos.y });
      }
    }

    const maxJumps = 2 + (run.shockChainJumps || 0);
    const range = this.constants.baseArcRange * (1 + (run.shockChainJumps || 0) * 0.16);
    let frontier = [...struck];

    for (let j = 0; j < maxJumps && frontier.length > 0; j++) {
      const next = [];
      for (const src of frontier) {
        let best = null;
        let bd = range;
        for (const cand of enemies) {
          if (cand.hp <= 0 || struck.has(cand) || ((cand.wetTimer || 0) <= 0 && (run.shockChainJumps || 0) < 2)) continue;
          const d = Math.hypot(cand.pos.x - src.pos.x, cand.pos.y - src.pos.y);
          if (d < bd) {
            bd = d;
            best = cand;
          }
        }
        if (best) {
          struck.add(best);
          next.push(best);
          this.triggerShockOnEntity(best, run, bus, engine);
          segs.push({ x1: src.pos.x, y1: src.pos.y, x2: best.pos.x, y2: best.pos.y });
        }
      }
      frontier = next;
    }

    if (energized.length > 4) {
      for (let s = 0; s < Math.min(12, Math.floor(energized.length / 8)); s++) {
        const a = energized[(Math.random() * energized.length) | 0];
        const b = energized[(Math.random() * energized.length) | 0];
        if (Math.hypot(a.x - b.x, a.y - b.y) < 115) segs.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y });
      }
    }

    if (segs.length > 0) {
      engine.lightningArcs.push({ segments: segs, life: 0.28, maxLife: 0.28 });
    } else {
      bus.emit("ELEM_REACTION", { type: "shock_pool", x, y, cells: [] });
      engine.lightningArcs.push({
        segments: [
          { x1: x - 18, y1: y - 14, x2: x + 16, y2: y + 12 },
          { x1: x + 15, y1: y - 16, x2: x - 14, y2: y + 15 }
        ],
        life: 0.2,
        maxLife: 0.2
      });
    }
  }
}

export class SurvivorsCombatEngine {
  constructor(bus, mount, allies, modifiers, embarkNode, hooks = {}) {
    this.bus = bus;
    this.node = embarkNode;
    this.hooks = hooks;
    this.width = hooks.width || 720;
    this.height = hooks.height || 500;
    this.floor = new FloorGridSystem(this.width, this.height, 8);
    this.reactions = new ReactionRules();
    this.activeArm = "bolts";
    this.activeElemTool = "water";
    this.elemCooldowns = { water: 0, oil: 0, fire: 0, shock: 0 };
    this.elemMaxCooldowns = { water: 0.45, oil: 0.65, fire: 0.55, shock: 0.75 };

    const activeTags = new Set();
    for (const c of [mount, ...allies].filter(Boolean)) {
      for (const tId of getCreatureAllTraits(c)) TRAITS[tId]?.tags.forEach(t => activeTags.add(t));
    }

    const maxHpBonus = modifiers.filter(m => m.type === "MAX_HP_FLAT").reduce((s, m) => s + m.val, 0);
    const codexMult = hooks.codexMult ?? 1;
    const codexHp = Math.round((codexMult - 1) * 100);
    const icdMult = modifiers.filter(m => m.type === "ICD_MULT").reduce((s, m) => s * m.val, 1);

    this.run = {
      elapsed: 0,
      kills: 0,
      xp: 0,
      level: 1,
      nextLevelXp: 15,
      magnetRadius: 95,
      splashBonus: 0,
      procChanceBonus: 0,
      allyFireRateMult: 1,
      icdMult,
      overloadRank: 1,
      shockChainJumps: 0,
      wetShockBonus: 0,
      igniteSpeedMult: 0,
      elemCdrMult: 1,
      floorRadiusMult: 1,
      dmgMult: 1,
      bonusProjectiles: 0,
      bonusPierce: 0,
      streakDmgRank: 0,
      collectionStreak: 0,
      collectionStreakTimer: 0,
      activeTags,
      modifiers: [...modifiers],
      unions: [],
      unionTimers: { SOLAR_BLOOM: 2.0, PLASMA_TEMPEST: 1.5 },
      tagBonusMult: {
        FIRE: codexMult,
        AOE: codexMult,
        DOT: codexMult,
        NATURE: codexMult,
        HEAL: 1,
        BUFF: 1,
        MOBILITY: codexMult,
        UTILITY: 1,
        LIGHTNING: codexMult,
        CHAIN: codexMult,
        ICE: codexMult,
        WATER: codexMult,
        BLOOD: codexMult
      },
      bankedLoot: { ember_berry: 0, verdant_herb: 0, monster_compost: 0 },
      bankedGear: [],
      bankedEggs: [],
      pendingDraft: null,
      bossDefeated: false,
      portalPos: null,
      extractedViaPortal: false,
      shrinesClaimed: 0,
      endlessCount: 0,
      player: {
        pos: { x: this.width / 2, y: this.height / 2 },
        vx: 0,
        vy: 0,
        facing: 1,
        radius: 15,
        hp: 100 + maxHpBonus + codexHp,
        maxHp: 100 + maxHpBonus + codexHp,
        baseSpeed: 165,
        invulnTimer: 0,
        dashCd: 0,
        dashTimer: 0,
        dashStrikeTimer: 0,
        dashVec: { x: 1, y: 0 },
        burstCd: 0,
        snareCd: 0,
        fireCd: 0,
        chargeTime: 0,
        chargeMax: 0.42,
        wasFiring: false,
        chargeAim: { x: this.width / 2 + 120, y: this.height / 2 },
        mount,
        allies
      }
    };

    for (const m of modifiers) {
      if (m.type === "TAG_MULT") this.run.tagBonusMult[m.tag] += m.val;
    }

    this.enemies = [];
    this.projectiles = [];
    this.pickups = [];
    this.fx = [];
    this.particles = [];
    this.shrines = [];
    this.lightningArcs = [];
    this.shockRings = [];
    this.visitedSectors = new Set();
    this.spawnTimer = 0.4;
    this.nextEliteAt = 22;
    this.nextWildAt = 14;
    this.nextShrineAt = 15;
    this.bossSpawned = false;
    this.nextEndlessBossAt = 99999;
    this.allyTimers = new Map();

    for (const a of allies) a.pos = { x: this.width / 2, y: this.height / 2 };

    const sx0 = Math.floor(this.run.player.pos.x / 400);
    const sy0 = Math.floor(this.run.player.pos.y / 400);
    this.visitedSectors.add(`${sx0},${sy0}`);

    if (embarkNode.biome === "VERDANT_FEN") {
      this.floor.paintCircle(210, 170, 52, "water");
      this.floor.paintCircle(510, 330, 52, "water");
      this.floor.paintCircle(480, 145, 40, "water");
    } else if (embarkNode.biome === "ASHEN_CALDERA") {
      this.floor.paintCircle(220, 160, 48, "oil");
      this.floor.paintCircle(500, 340, 48, "oil");
      this.floor.paintCircle(200, 350, 38, "oil");
    } else {
      this.floor.paintCircle(220, 180, 46, "water");
      this.floor.paintCircle(500, 320, 46, "oil");
      this.floor.paintCircle(480, 150, 40, "water");
    }
  }

  getCameraOffset() {
    const p = this.run.player;
    return { x: p.pos.x - this.width / 2, y: p.pos.y - this.height / 2 };
  }

  getStreakDamageMult() {
    if (this.run.streakDmgRank <= 0 || this.run.collectionStreak <= 0) return 1.0;
    return 1 + Math.min(12, this.run.collectionStreak) * 0.1 * this.run.streakDmgRank;
  }

  getEffectiveDmgMult() {
    return (this.run.dmgMult || 1) * this.getStreakDamageMult();
  }

  getBonusProjectileCount() {
    return this.run.bonusProjectiles || 0;
  }

  getRedArrowChargeState(aimPos) {
    const p = this.run.player;
    if (this.activeArm !== "warp_spear" || p.chargeTime <= 0 || !aimPos) {
      return { active: false, ratio: 0, isMaxed: false };
    }
    const ratio = Math.min(1, p.chargeTime / Math.max(0.01, p.chargeMax));
    const ang = Math.atan2(aimPos.y - p.pos.y, aimPos.x - p.pos.x);
    const maxDist = Math.max(130, Math.min(340, Math.hypot(aimPos.x - p.pos.x, aimPos.y - p.pos.y)));
    const startDist = 18;
    const tipDist = startDist + (maxDist - startDist) * ratio;
    return {
      active: true,
      ratio,
      isMaxed: ratio >= 1,
      angle: ang,
      startX: p.pos.x + Math.cos(ang) * startDist,
      startY: p.pos.y + Math.sin(ang) * startDist,
      tipX: p.pos.x + Math.cos(ang) * tipDist,
      tipY: p.pos.y + Math.sin(ang) * tipDist,
      destX: p.pos.x + Math.cos(ang) * maxDist,
      destY: p.pos.y + Math.sin(ang) * maxDist,
      color: ratio >= 1 ? "#ef4444" : "#dc2626"
    };
  }

  ensureSectorPuddles(wx, wy) {
    const sectorSize = 400;
    const sx = Math.floor(wx / sectorSize);
    const sy = Math.floor(wy / sectorSize);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const cx = sx + dx;
        const cy = sy + dy;
        const key = `${cx},${cy}`;
        if (this.visitedSectors.has(key)) continue;
        this.visitedSectors.add(key);
        let h = ((cx * 374761393) ^ (cy * 668265263)) >>> 0;
        h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
        const rx = cx * sectorSize + 80 + (h % 240);
        const ry = cy * sectorSize + 80 + ((h >>> 8) % 240);
        const r = 36 + ((h >>> 16) % 18);
        const mat =
          this.node.biome === "VERDANT_FEN"
            ? (h & 7) === 0 ? "oil" : "water"
            : this.node.biome === "ASHEN_CALDERA"
            ? (h & 7) === 0 ? "water" : "oil"
            : (h & 1) === 0 ? "water" : "oil";
        this.floor.paintCircle(rx, ry, r, mat);
      }
    }
  }

  spawnProjectile(opts) {
    this.projectiles.push({
      hitIds: new Set(),
      shape: "ORB",
      element: "PHYSICAL",
      bouncesLeft: 0,
      pierceLeft: 0,
      knockback: 65,
      isFireArrow: false,
      warpOnEnd: false,
      chainOnEnd: false,
      ...opts
    });
  }

  setPlayerArm(arm) {
    if (arm === "bolts" || arm === "warp_spear" || arm === "aegis_shield") {
      this.activeArm = arm;
      this.run.player.chargeTime = 0;
      this.run.player.wasFiring = false;
      this.hooks.onArmChange?.(arm);
    }
    return this.activeArm;
  }

  cyclePlayerArm() {
    const order = ["bolts", "warp_spear", "aegis_shield"];
    const nextArm = order[(order.indexOf(this.activeArm) + 1) % order.length];
    this.setPlayerArm(nextArm);
    const labelMap = {
      bolts: { label: "ARM: ELEMENTAL BOLTS", color: "#fde047" },
      warp_spear: { label: "ARM: PHASE SPEAR (HOLD TO WARP)", color: "#e879f9" },
      aegis_shield: { label: "ARM: AEGIS SHIELD (5× REBOUND)", color: "#38bdf8" }
    };
    const info = labelMap[nextArm];
    const p = this.run.player;
    this.fx.push({ kind: "TEXT", x: p.pos.x, y: p.pos.y - 24, text: info.label, life: 0.85, color: info.color });
    this.bus.log("log-trait", `[ARM] Switched manual weapon to ${info.label}`);
    this.hooks.onTone?.(540, 0.08, "triangle", 0.03);
    return nextArm;
  }

  triggerWarpLightningChain(originX, originY, arrivalDmg, color = "#fde047", initialStruck = null, maxChains = 6) {
    const p = this.run.player;
    const leader = p.mount || p.allies[0];
    const chainRange = this.reactions.constants.baseArcRange || 145;
    const chainDmg = Math.max(1, Math.round(arrivalDmg * 0.72));
    const chainSegs = [];
    const struck = initialStruck ? new Set(initialStruck) : new Set();
    let chainedCount = 0;

    let frontier = [...struck];
    if (frontier.length === 0) {
      let nearest = null;
      let bestDist = chainRange;
      for (const cand of this.enemies) {
        if (cand.hp <= 0) continue;
        const edgeDist = Math.max(0, Math.hypot(cand.pos.x - originX, cand.pos.y - originY) - cand.radius);
        if (edgeDist <= bestDist) {
          bestDist = edgeDist;
          nearest = cand;
        }
      }
      if (nearest) {
        struck.add(nearest);
        frontier = [nearest];
        chainedCount++;
        chainSegs.push({ x1: originX, y1: originY, x2: nearest.pos.x, y2: nearest.pos.y });
        this.bus.emit("APPLY_DAMAGE", {
          source: leader,
          target: nearest,
          amount: chainDmg,
          element: "LIGHTNING",
          isChain: true,
          label: "ARC!"
        });
      }
    }

    for (let hop = 0; hop < 3 && frontier.length > 0 && chainedCount < maxChains; hop++) {
      const nextFrontier = [];
      for (const src of frontier) {
        if (chainedCount >= maxChains) break;
        let best = null;
        let bestDist = chainRange;
        for (const cand of this.enemies) {
          if (cand.hp <= 0 || struck.has(cand)) continue;
          const edgeDist = Math.max(0, Math.hypot(cand.pos.x - src.pos.x, cand.pos.y - src.pos.y) - cand.radius);
          if (edgeDist <= bestDist) {
            bestDist = edgeDist;
            best = cand;
          }
        }
        if (best) {
          struck.add(best);
          nextFrontier.push(best);
          chainedCount++;
          chainSegs.push({ x1: src.pos.x, y1: src.pos.y, x2: best.pos.x, y2: best.pos.y });
          this.bus.emit("APPLY_DAMAGE", {
            source: leader,
            target: best,
            amount: chainDmg,
            element: "LIGHTNING",
            isChain: true,
            label: "ARC!"
          });
        }
      }
      frontier = nextFrontier;
    }

    if (chainSegs.length > 0) {
      this.lightningArcs.push({ segments: chainSegs, life: 0.26, maxLife: 0.26, color });
      this.hooks.onTone?.(680, 0.06, "sawtooth", 0.025);
    }
  }

  executeTeleport(destX, destY, color = "#ef4444") {
    const p = this.run.player;
    const prevX = p.pos.x;
    const prevY = p.pos.y;
    const nx = destX;
    const ny = destY;

    this.shockRings.push({ x: prevX, y: prevY, r: 8, maxR: 46, color, life: 0.22, maxLife: 0.22 });
    this.lightningArcs.push({
      segments: [{ x1: prevX, y1: prevY, x2: nx, y2: ny }],
      life: 0.24,
      maxLife: 0.24
    });
    for (let i = 0; i < 10; i++) {
      this.particles.push({
        x: prevX,
        y: prevY,
        vx: (Math.random() - 0.5) * 160,
        vy: (Math.random() - 0.5) * 160,
        life: 0.24,
        color
      });
    }

    p.pos.x = nx;
    p.pos.y = ny;
    p.vx = 0;
    p.vy = 0;
    p.invulnTimer = Math.max(p.invulnTimer, 0.35);

    const arrivalRadius = 92;
    const arrivalDmg = Math.round((24 + (this.run.level - 1) * 4) * (this.run.tagBonusMult.LIGHTNING || 1) * this.getEffectiveDmgMult());
    const leader = p.mount || p.allies[0];
    this.shockRings.push({ x: nx, y: ny, r: 12, maxR: arrivalRadius, color: "#fde047", life: 0.28, maxLife: 0.28 });
    this.hooks.onShake?.(0.28, 7);
    this.hooks.onTone?.(480, 0.08, "sawtooth", 0.03);
    for (let i = 0; i < 12; i++) {
      this.particles.push({
        x: nx,
        y: ny,
        vx: (Math.random() - 0.5) * 200,
        vy: (Math.random() - 0.5) * 200,
        life: 0.28,
        color: "#fde047"
      });
    }
    const struck = new Set();
    for (const e of this.enemies) {
      if (e.hp > 0 && Math.hypot(e.pos.x - nx, e.pos.y - ny) <= arrivalRadius + e.radius) {
        struck.add(e);
        const km = Math.hypot(e.pos.x - nx, e.pos.y - ny) || 1;
        e.vx = (e.vx || 0) + ((e.pos.x - nx) / km) * 155;
        e.vy = (e.vy || 0) + ((e.pos.y - ny) / km) * 155;
        this.bus.emit("APPLY_DAMAGE", {
          source: leader,
          target: e,
          amount: arrivalDmg,
          element: "LIGHTNING",
          label: "WARP!"
        });
      }
    }

    this.triggerWarpLightningChain(nx, ny, arrivalDmg, "#fde047", struck, 6);
    this.ensureSectorPuddles(nx, ny);

    this.fx.push({ kind: "TEXT", x: nx, y: ny - 26, text: "WARP BLINK!", life: 0.7, color });
  }

  handlePrimaryPress(aimPos) {
    if (this.run.pendingDraft || !aimPos) return;
    const p = this.run.player;
    p.chargeAim = { x: aimPos.x, y: aimPos.y };
    p.wasFiring = true;
    if (this.activeArm === "warp_spear") {
      if (p.fireCd <= 0) {
        p.chargeTime = Math.max(p.chargeTime, 0.001);
      }
    } else {
      this.firePlayerPrimary(aimPos);
    }
  }

  handlePrimaryRelease(aimPos) {
    const p = this.run.player;
    const target = aimPos || p.chargeAim;
    p.chargeAim = { x: target.x, y: target.y };
    if (this.activeArm === "warp_spear" && p.chargeTime > 0) {
      const ratio = p.chargeTime / p.chargeMax;
      p.chargeTime = 0;
      p.wasFiring = false;
      this.firePlayerPrimary(target, { chargeRatio: ratio });
      return;
    }
    p.chargeTime = 0;
    p.wasFiring = false;
  }

  firePlayerPrimary(aimPos, opts = {}) {
    if (this.run.pendingDraft || !aimPos) return false;
    const p = this.run.player;
    if (p.fireCd > 0) return false;

    const leader = p.mount || p.allies[0];
    const cs = leader
      ? compileCombatStats(leader)
      : { atk: 14, atkSpeedMult: 1, multishot: 0, pierce: 0, bounces: 0, fireBonus: 0 };
    const totalRateMult = Math.max(0.6, cs.atkSpeedMult * this.run.allyFireRateMult);
    const isDashStrike = p.dashTimer > 0 || (p.dashStrikeTimer || 0) > 0;
    if (isDashStrike) p.dashStrikeTimer = 0;

    const baseAng = Math.atan2(aimPos.y - p.pos.y, aimPos.x - p.pos.x);
    p.facing = Math.cos(baseAng) >= 0 ? 1 : -1;
    const extraProj = this.getBonusProjectileCount();
    const extraPierce = this.run.bonusPierce || 0;
    const dmgMult = this.getEffectiveDmgMult();

    if (this.activeArm === "warp_spear") {
      const isCharged = Boolean(opts.forceCharged || (opts.chargeRatio ?? 0) >= 1);
      p.fireCd = (isCharged ? 0.28 : 0.34) / totalRateMult;
      const aimDist = Math.hypot(aimPos.x - p.pos.x, aimPos.y - p.pos.y);
      const speed = isCharged ? 690 : 550;
      const targetDist = Math.max(130, Math.min(340, aimDist));
      const life = isCharged ? targetDist / speed : 1.05;
      const baseDmg = 26 + (this.run.level - 1) * 4 + Math.round(cs.atk * 0.55);
      const dmg = Math.round(baseDmg * (isCharged ? 1.75 : 1.0) * (isDashStrike ? 1.25 : 1.0) * dmgMult);
      const spearColor = isCharged ? "#ef4444" : "#c084fc";
      const shots = 1 + extraProj + Math.min(2, cs.multishot || 0);

      for (let s = 0; s < shots; s++) {
        // Primary center spear (s === 0) teleports to the maxed red arrow destination; extra wing spears chain lightning on end
        const pair = s === 0 ? 0 : Math.ceil(s / 2);
        const sign = s % 2 === 1 ? 1 : -1;
        const ang = baseAng + (s === 0 ? 0 : sign * pair * 0.16);
        this.spawnProjectile({
          source: leader,
          pos: { x: p.pos.x + Math.cos(ang) * 16, y: p.pos.y + Math.sin(ang) * 16 },
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed,
          dmg,
          fireBonus: cs.fireBonus,
          bouncesLeft: 0,
          pierceLeft: (isCharged ? 5 : 3) + cs.pierce + extraPierce,
          knockback: isCharged ? 160 : 115,
          life,
          color: spearColor,
          shape: "SPEAR",
          element: isCharged ? "LIGHTNING" : "PHYSICAL",
          warpOnEnd: isCharged && s === 0,
          chainOnEnd: isCharged && s > 0
        });
      }
      if (isCharged) {
        this.shockRings.push({ x: p.pos.x, y: p.pos.y, r: 8, maxR: 42, color: "#ef4444", life: 0.18, maxLife: 0.18 });
        this.hooks.onTone?.(320, 0.12, "sawtooth", 0.04);
      } else {
        this.hooks.onTone?.(520, 0.08, "triangle", 0.03);
      }
      return true;
    }

    if (this.activeArm === "aegis_shield") {
      p.fireCd = (isDashStrike ? 0.28 : 0.36) / totalRateMult;
      const baseDmg = 22 + (this.run.level - 1) * 3 + Math.round(cs.atk * 0.45);
      const dmg = Math.round(baseDmg * (isDashStrike ? 1.3 : 1.0) * dmgMult);
      const shots = (isDashStrike ? 2 : 1) + extraProj;
      const speed = 460;
      const bouncesLeft = 5 + (cs.bounces || 0);

      for (let s = 0; s < shots; s++) {
        const a = baseAng + (shots === 1 ? 0 : (s - (shots - 1) / 2) * 0.2);
        this.spawnProjectile({
          source: leader,
          pos: { x: p.pos.x + Math.cos(a) * 15, y: p.pos.y + Math.sin(a) * 15 },
          vx: Math.cos(a) * speed,
          vy: Math.sin(a) * speed,
          dmg,
          fireBonus: cs.fireBonus,
          bouncesLeft,
          pierceLeft: extraPierce,
          knockback: 165,
          life: 2.1,
          color: isDashStrike ? "#fde047" : "#38bdf8",
          shape: "SHIELD",
          element: "PHYSICAL"
        });
      }
      if (isDashStrike) {
        this.fx.push({ kind: "TEXT", x: p.pos.x, y: p.pos.y - 24, text: "SHIELD RUSH!", life: 0.55, color: "#38bdf8" });
      }
      this.hooks.onTone?.(420, 0.08, "triangle", 0.03);
      return true;
    }

    p.fireCd = (isDashStrike ? 0.18 : 0.21) / totalRateMult;
    const elemMap = {
      water: { element: "WATER", color: "#38bdf8", shape: "ARROW" },
      oil: { element: "OIL", color: "#c084fc", shape: "ORB" },
      fire: { element: "FIRE", color: "#fb923c", shape: "ARROW" },
      shock: { element: "LIGHTNING", color: "#facc15", shape: "BOLT" }
    };
    const style = elemMap[this.activeElemTool] || {
      element: leader ? getUnitElement(leader) : "FIRE",
      color: leader?.color || "#fb923c",
      shape: "FIREBALL"
    };

    const baseDmg = 18 + (this.run.level - 1) * 3 + Math.round(cs.atk * 0.45);
    const dmg = Math.round(baseDmg * (isDashStrike ? 1.4 : 1.0) * dmgMult);
    const shots = (isDashStrike ? 3 : 1) + Math.min(2, cs.multishot || 0) + extraProj;
    const spreadStep = isDashStrike ? 0.15 : 0.12;
    const speed = isDashStrike ? 620 : 570;

    for (let s = 0; s < shots; s++) {
      const a = baseAng + (shots === 1 ? 0 : (s - (shots - 1) / 2) * spreadStep);
      this.spawnProjectile({
        source: leader,
        pos: { x: p.pos.x + Math.cos(a) * 14, y: p.pos.y + Math.sin(a) * 14 },
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        dmg,
        fireBonus: cs.fireBonus,
        bouncesLeft: 0,
        pierceLeft: (isDashStrike ? 2 : 1) + (cs.pierce || 0) + extraPierce,
        knockback: isDashStrike ? 135 : 80,
        life: 1.15,
        color: isDashStrike ? "#fde047" : style.color,
        shape: style.shape,
        element: style.element
      });
    }
    if (isDashStrike) {
      this.shockRings.push({ x: p.pos.x, y: p.pos.y, r: 10, maxR: 44, color: "#fde047", life: 0.18, maxLife: 0.18 });
      this.fx.push({ kind: "TEXT", x: p.pos.x, y: p.pos.y - 24, text: "DASH-STRIKE!", life: 0.55, color: "#fde047" });
    }
    this.hooks.onTone?.(560, 0.06, "triangle", 0.025);
    return true;
  }

  setElemTool(tool) {
    if (this.elemCooldowns[tool] !== undefined) {
      this.activeElemTool = tool;
      this.hooks.onElemToolChange?.(tool);
    }
  }

  castElementalTool(tx, ty) {
    if (this.run.pendingDraft) return;
    const p = this.run.player;
    const targetX = tx ?? (p.pos.x + (p.facing || 1) * 90);
    const targetY = ty ?? p.pos.y;
    const tool = this.activeElemTool;
    if ((this.elemCooldowns[tool] || 0) > 0) return;
    this.elemCooldowns[tool] = this.elemMaxCooldowns[tool] * this.run.elemCdrMult;
    const rMult = this.run.floorRadiusMult;

    if (tool === "water") {
      this.floor.paintCircle(targetX, targetY, 54 * rMult, "water", this.bus);
      this.bus.emit("ELEM_REACTION", { type: "splash_water", x: targetX, y: targetY });
      for (let i = 0; i < 10; i++) {
        this.particles.push({ x: targetX, y: targetY, vx: (Math.random() - 0.5) * 120, vy: (Math.random() - 0.5) * 120, life: 0.25, color: "#38bdf8" });
      }
    } else if (tool === "oil") {
      if (this.floor.transmute(targetX, targetY, 58 * rMult, "water", "oil", this.bus) === 0) {
        this.floor.paintCircle(targetX, targetY, 42 * rMult, "oil", this.bus);
        this.bus.emit("ELEM_REACTION", { type: "transmute_oil", x: targetX, y: targetY, count: 10 });
      }
      this.shockRings.push({ x: targetX, y: targetY, r: 8, maxR: 58 * rMult, color: "#a855f7", life: 0.3, maxLife: 0.3 });
    } else if (tool === "fire") {
      const leader = p.mount || p.allies[0];
      const cs = leader ? compileCombatStats(leader) : { atk: 14, multishot: 0, pierce: 0, fireBonus: 0 };
      const shots = 1 + cs.multishot + this.getBonusProjectileCount();
      const baseAng = Math.atan2(targetY - p.pos.y, targetX - p.pos.x);
      p.facing = Math.cos(baseAng) >= 0 ? 1 : -1;
      for (let s = 0; s < shots; s++) {
        const a = baseAng + (shots === 1 ? 0 : (s - (shots - 1) / 2) * 0.12);
        this.spawnProjectile({
          source: leader,
          pos: { ...p.pos },
          vx: Math.cos(a) * 520,
          vy: Math.sin(a) * 520,
          dmg: Math.round(cs.atk * 1.45 * this.getEffectiveDmgMult()),
          fireBonus: cs.fireBonus,
          pierceLeft: cs.pierce + 1 + (this.run.bonusPierce || 0),
          life: 1.25,
          color: "#f97316",
          shape: "ARROW_FIRE",
          element: "FIRE",
          isFireArrow: true
        });
      }
      this.hooks.onTone?.(240, 0.14, "sawtooth", 0.035, 90);
    } else if (tool === "shock") {
      this.reactions.resolveElectricCast(targetX, targetY, this.floor, this.enemies, this.run, this.bus, this);
    }
  }

  triggerDash(input) {
    const p = this.run.player;
    if (p.dashCd > 0 || p.dashTimer > 0) return;
    let dx = input.x;
    const dy = input.y;
    if (dx === 0 && dy === 0) dx = p.facing || 1;
    const m = Math.hypot(dx, dy) || 1;
    p.dashVec = { x: dx / m, y: dy / m };
    p.dashTimer = 0.18;
    p.dashStrikeTimer = 0.45;
    p.dashCd = 2.2;
    p.invulnTimer = Math.max(p.invulnTimer, 0.24);
    this.hooks.onTone?.(480, 0.08, "sawtooth", 0.03);
    this.fx.push({ kind: "RING", x: p.pos.x, y: p.pos.y, r: 42, life: 0.2, color: "#38bdf8" });
    if (this.run.unions.includes("GLACIAL_OVERDRIVE")) {
      this.floor.paintCircle(p.pos.x, p.pos.y, 44, "water", this.bus);
      this.bus.emit("CHILL_AREA", { origin: { ...p.pos }, radius: 90, duration: 3.0 });
    }
  }

  triggerSquadBurst() {
    const p = this.run.player;
    if (p.burstCd > 0) return;
    p.burstCd = 10.0;
    this.hooks.onTone?.(680, 0.15, "sawtooth", 0.04);
    this.hooks.onShake?.(0.16, 5);
    this.fx.push({ kind: "RING", x: p.pos.x, y: p.pos.y, r: 105, life: 0.28, color: "#ffd33d" });
    const leader = p.mount || p.allies[0];
    for (const e of this.enemies) {
      if (e.hp > 0 && Math.hypot(e.pos.x - p.pos.x, e.pos.y - p.pos.y) <= 105) {
        this.bus.emit("APPLY_DAMAGE", { source: leader, target: e, amount: 22, element: "FIRE" });
      }
    }
    let castCount = 0;
    for (const unit of [p.mount, ...p.allies].filter(Boolean)) {
      if (unit.spellId && SPELL_GEMS[unit.spellId]?.cast(unit, this, 1.25)) {
        castCount++;
        this.bus.emit(EVENTS.ON_ALLY_CAST, { actor: unit, spellId: unit.spellId, isEcho: false });
      }
    }
    this.bus.log("log-trait", `[BURST] Squad Synergy Unleashed! (${castCount} Spell Gems fired)`);
  }

  triggerSnare() {
    const p = this.run.player;
    if (p.snareCd > 0) return;
    const prey = this.enemies
      .filter(e => e.isWild && e.hp > 0 && (e.hp / e.maxHp) <= 0.65 && Math.hypot(e.pos.x - p.pos.x, e.pos.y - p.pos.y) <= 270)
      .sort((a, b) => Math.hypot(a.pos.x - p.pos.x, a.pos.y - p.pos.y) - Math.hypot(b.pos.x - p.pos.x, b.pos.y - p.pos.y))[0];

    if (!prey) {
      this.bus.log("log-cap", "[SNARE] Weaken a cyan Wild Stray below 65% HP within 270px first!");
      return;
    }
    p.snareCd = 4.0;
    prey.hp = 0;
    prey.captured = true;
    this.fx.push({ kind: "LINE", x1: p.pos.x, y1: p.pos.y, x2: prey.pos.x, y2: prey.pos.y, life: 0.22, color: "#38bdf8" });
    this.fx.push({ kind: "RING", x: prey.pos.x, y: prey.pos.y, r: 34, life: 0.28, color: "#38bdf8" });
    this.fx.push({ kind: "TEXT", x: prey.pos.x, y: prey.pos.y - 16, text: "SNARED! +MUT EGG", life: 0.9, color: "#38bdf8" });
    this.hooks.onTone?.(860, 0.14, "sine", 0.04);
    const tpl = prey.wildTpl || WILD_POOL[Math.floor(Math.random() * WILD_POOL.length)];
    this.run.bankedEggs.push(createEgg(tpl, null, true));
    this.run.xp += 12;
    this.bus.log("log-cook", `[SNARE] Captured ${tpl.name} alive! Mutated Egg (2 Traits) banked!`);
    this.enemies = this.enemies.filter(e => e.hp > 0);
  }

  spawnBoss(isEndless = false) {
    const p = this.run.player;
    const mult = isEndless ? (1 + this.run.endlessCount * 0.45) : 1;
    const hp = Math.round(480 * this.node.enemyHpMult * mult);
    this.enemies.push({
      pos: { x: p.pos.x, y: p.pos.y - 220 },
      vx: 0,
      vy: 0,
      hp,
      maxHp: hp,
      speed: 44 * this.node.enemySpdMult,
      radius: 24,
      dmg: 18,
      isBoss: true,
      isElite: true,
      isEndless,
      phase2: false,
      novaCd: 4.0,
      novaCharge: 0,
      burnTimer: 0,
      burnTick: 0,
      chillTimer: 0,
      wetTimer: 0,
      oiledTimer: 0,
      stunTimer: 0,
      shockCooldown: 0,
      flashTimer: 0,
      facing: 1,
      enemyTraits: []
    });
    this.bus.log("log-cap", isEndless ? `[ENDLESS] Nether Overlord #${this.run.endlessCount} descended!` : `[BOSS] Realm Overlord descended!`);
    this.hooks.onShake?.(0.25, 5);
  }

  bindEvents() {
    this.bus.on("APPLY_DAMAGE", (p) => {
      if (!p.target || p.target.hp <= 0) return;
      const dmg = Math.max(1, Math.round(p.amount * (p.element ? (this.run.tagBonusMult[p.element] || 1) : 1)));
      const col = p.label === "OVERLOAD!" ? "#e879f9" : p.element === "LIGHTNING" ? "#38bdf8" : p.element === "FIRE" ? "#fb923c" : null;
      this.damageEnemy(p.target, dmg, p.source, p.isChain, p.label, col);
      if (p.applyBurn) p.target.burnTimer = 2.5;
      if (p.splashRadius) {
        this.fx.push({ kind: "RING", x: p.target.pos.x, y: p.target.pos.y, r: p.splashRadius, life: 0.22, color: "#f97316" });
        for (const e of this.enemies) {
          if (e !== p.target && e.hp > 0 && Math.hypot(e.pos.x - p.target.pos.x, e.pos.y - p.target.pos.y) <= p.splashRadius) {
            this.damageEnemy(e, Math.max(1, Math.floor(dmg * 0.6)), p.source, true);
            if (p.applyBurn) e.burnTimer = 2.0;
          }
        }
      }
    });

    this.bus.on("CHAIN_LIGHTNING", (p) => {
      if (!p.originTarget) return;
      const next = this.enemies
        .filter(e => e !== p.originTarget && e.hp > 0 && Math.hypot(e.pos.x - p.originTarget.pos.x, e.pos.y - p.originTarget.pos.y) <= 145)
        .sort((a, b) => Math.hypot(a.pos.x - p.originTarget.pos.x, a.pos.y - p.originTarget.pos.y) - Math.hypot(b.pos.x - p.originTarget.pos.x, b.pos.y - p.originTarget.pos.y))[0];
      if (next) {
        this.lightningArcs.push({
          segments: [{ x1: p.originTarget.pos.x, y1: p.originTarget.pos.y, x2: next.pos.x, y2: next.pos.y }],
          life: 0.16,
          maxLife: 0.16
        });
        this.bus.emit("APPLY_DAMAGE", { source: p.source, target: next, amount: p.amount, element: "LIGHTNING", isChain: true });
      }
    });

    this.bus.on("CHILL_AREA", (p) => {
      this.fx.push({ kind: "RING", x: p.origin.x, y: p.origin.y, r: p.radius, life: 0.24, color: "#7dd3fc" });
      for (const e of this.enemies) {
        if (e.hp > 0 && Math.hypot(e.pos.x - p.origin.x, e.pos.y - p.origin.y) <= p.radius) {
          e.chillTimer = p.duration;
          e.wetTimer = Math.max(e.wetTimer || 0, 1.2);
        }
      }
    });

    this.bus.on("HEAL_UNIT", p => {
      this.run.player.hp = Math.min(this.run.player.maxHp, this.run.player.hp + Math.round(p.amount * (this.run.tagBonusMult.HEAL || 1)));
    });

    this.bus.on("BUFF_TEMP", p => p.target.tempBuffs.push({ stat: p.stat, mult: p.mult, timer: p.duration }));

    this.bus.on("PULSE_MAGNET", p => {
      for (const i of this.pickups) {
        if (Math.hypot(i.pos.x - p.origin.x, i.pos.y - p.origin.y) <= p.radius) i.magnetizing = true;
      }
    });

    this.bus.on("ELEM_REACTION", (data) => {
      if (data.type === "steam") {
        for (let i = 0; i < 6; i++) {
          this.particles.push({ x: data.x, y: data.y, vx: (Math.random() - 0.5) * 65, vy: -20 - Math.random() * 55, life: 0.35, color: "#e2e8f0" });
        }
      }
    });
  }

  damageEnemy(enemy, dmg, source, isChain, label = null, colorOverride = null) {
    if (enemy.isBoss && this.enemies.some(x => x.isPylon && x.bossRef === enemy && x.hp > 0)) {
      dmg = Math.max(1, Math.floor(dmg * 0.5));
    }
    enemy.hp -= dmg;
    enemy.flashTimer = 0.08;
    for (let i = 0; i < (isChain ? 2 : 3); i++) {
      this.particles.push({
        x: enemy.pos.x,
        y: enemy.pos.y,
        vx: (Math.random() - 0.5) * 90,
        vy: (Math.random() - 0.5) * 90,
        life: 0.22,
        color: colorOverride || (isChain ? "#fb923c" : "#fff")
      });
    }
    this.fx.push({
      kind: "TEXT",
      x: enemy.pos.x,
      y: enemy.pos.y - 12,
      text: label ? `${label} ${dmg}` : `${dmg}`,
      life: label ? 0.58 : 0.34,
      color: colorOverride || (isChain ? "#f97316" : "#fff")
    });

    if (enemy.isBoss && !enemy.phase2 && enemy.hp > 0 && enemy.hp <= enemy.maxHp * 0.5) {
      enemy.phase2 = true;
      enemy.speed *= 1.25;
      this.hooks.onShake?.(0.24, 6);
      this.fx.push({ kind: "RING", x: enemy.pos.x, y: enemy.pos.y, r: 95, life: 0.35, color: "#d2a8ff" });
      for (let k = 0; k < 2; k++) {
        this.enemies.push({
          pos: { x: enemy.pos.x + (k === 0 ? -58 : 58), y: enemy.pos.y },
          vx: 0,
          vy: 0,
          hp: Math.round(enemy.maxHp * 0.16),
          maxHp: Math.round(enemy.maxHp * 0.16),
          speed: 0,
          radius: 13,
          dmg: 6,
          isPylon: true,
          bossRef: enemy,
          orbitAng: k * Math.PI,
          burnTimer: 0,
          burnTick: 0,
          chillTimer: 0,
          wetTimer: 0,
          oiledTimer: 0,
          stunTimer: 0,
          shockCooldown: 0,
          flashTimer: 0,
          facing: 1
        });
      }
      this.bus.log("log-cap", "[BOSS PHASE 2] Nether Rage! Destroy orbiting Shield Pylons!");
    }

    if (enemy.isElite && enemy.enemyTraits && !isChain) {
      for (const t of enemy.enemyTraits) t.onHitUnit?.(enemy, this.run, this.bus);
    }
    if (source) this.bus.emit(EVENTS.ON_HIT, { actor: source, target: enemy, isChain });

    if (enemy.hp <= 0) {
      this.run.kills++;
      for (let i = 0; i < 6; i++) {
        this.particles.push({
          x: enemy.pos.x,
          y: enemy.pos.y,
          vx: (Math.random() - 0.5) * 140,
          vy: (Math.random() - 0.5) * 140,
          life: 0.3,
          color: enemy.isBoss ? "#ffd33d" : "#f85149"
        });
      }
      if (enemy.enemyTraits) for (const t of enemy.enemyTraits) t.onDeath?.(enemy, this);
      if (source) this.bus.emit(EVENTS.ON_KILL, { actor: source, target: enemy });
      this.pickups.push({ kind: "XP", val: enemy.isBoss ? 30 : enemy.isElite ? 16 : 5, pos: { ...enemy.pos } });

      if (enemy.isBoss) {
        this.run.bossDefeated = true;
        this.nextEndlessBossAt = this.run.elapsed + 45;
        this.run.portalPos = {
          x: enemy.pos.x,
          y: enemy.pos.y
        };
        this.pickups.push({ kind: "GEAR", item: generateSocketedRelic(), pos: { x: enemy.pos.x + 12, y: enemy.pos.y } });
        const curTier = this.hooks.getUnlockedTier?.() ?? 1;
        if (this.node.tier >= curTier) {
          const nextTier = Math.min(10, this.node.tier + 1);
          this.hooks.onUnlockTier?.(nextTier);
          this.bus.log("log-cook", `[UNLOCK] Overlord slain! Portal Open (+25% bonus) · Tier ${nextTier} unlocked!`);
        }
      } else if (enemy.isElite) {
        this.pickups.push({ kind: "GEAR", item: generateGearItem("RELIC", true), pos: { x: enemy.pos.x + 6, y: enemy.pos.y } });
      } else if (enemy.isWild) {
        this.pickups.push({
          kind: "EGG",
          egg: createEgg(enemy.wildTpl || WILD_POOL[Math.floor(Math.random() * WILD_POOL.length)]),
          pos: { ...enemy.pos }
        });
      } else if (Math.random() < 0.34) {
        this.pickups.push({
          kind: "CROP",
          itemId: Math.random() < 0.55 ? this.node.biasDrop : "monster_compost",
          val: 1,
          pos: { x: enemy.pos.x + 6, y: enemy.pos.y }
        });
      }
    }
  }

  rollDraft() {
    const availUnions = this.run.level >= 2
      ? UNION_EVOLUTIONS.filter(u => !this.run.unions.includes(u.id.replace("UNION_", "")) && u.reqTags.every(t => this.run.activeTags.has(t)))
      : [];
    const combinedDrafts = [...DRAFT_UPGRADES, ...EXTRA_DRAFT_UPGRADES];
    const pool = combinedDrafts.map(u => ({ u, weight: u.reqTag && this.run.activeTags.has(u.reqTag) ? 3 : 1 }));
    const picked = [];
    if (availUnions.length && Math.random() < 0.75) picked.push({ ...availUnions[0], isUnion: true });
    while (picked.length < 3 && pool.length) {
      let r = Math.random() * pool.reduce((s, p) => s + p.weight, 0);
      const idx = pool.findIndex(p => (r -= p.weight) <= 0);
      picked.push(pool.splice(Math.max(0, idx), 1)[0].u);
    }
    this.run.pendingDraft = picked;
  }

  applyDraftUpgrade(choiceId) {
    if (choiceId === "loot_streak_amp") {
      this.run.streakDmgRank = (this.run.streakDmgRank || 0) + 1;
    } else if (choiceId === "extra_projectiles") {
      this.run.bonusProjectiles = (this.run.bonusProjectiles || 0) + 1;
    } else if (choiceId === "prism_fan") {
      this.run.bonusProjectiles = (this.run.bonusProjectiles || 0) + 1;
      this.run.bonusPierce = (this.run.bonusPierce || 0) + 1;
    } else if (choiceId === "CHAIN_LIGHTNING" || choiceId === "SHOCK_CHAINS") {
      this.run.shockChainJumps += 1;
    } else if (choiceId === "MAGNET_GREED") {
      this.run.magnetRadius += 40;
    }
    this.run.pendingDraft = null;
  }

  update(dt, input, aimPos, manualFire) {
    if (this.run.pendingDraft) return;
    this.run.elapsed += dt;
    if (this.run.collectionStreakTimer > 0) {
      this.run.collectionStreakTimer = Math.max(0, this.run.collectionStreakTimer - dt);
      if (this.run.collectionStreakTimer <= 0) this.run.collectionStreak = 0;
    }
    this.floor.step(dt, this.bus);
    for (const k of Object.keys(this.elemCooldowns)) {
      if (this.elemCooldowns[k] > 0) this.elemCooldowns[k] = Math.max(0, this.elemCooldowns[k] - dt);
    }

    const p = this.run.player;
    if (p.invulnTimer > 0) p.invulnTimer -= dt;
    if (p.dashCd > 0) p.dashCd -= dt;
    if (p.dashStrikeTimer > 0) p.dashStrikeTimer = Math.max(0, p.dashStrikeTimer - dt);
    if (p.burstCd > 0) p.burstCd -= dt;
    if (p.snareCd > 0) p.snareCd -= dt;
    if (p.fireCd > 0) p.fireCd -= dt;

    if (this.run.unions.includes("SOLAR_BLOOM") && (this.run.unionTimers.SOLAR_BLOOM -= dt) <= 0) {
      this.run.unionTimers.SOLAR_BLOOM = 3.5;
      this.bus.emit("HEAL_UNIT", { target: p.mount || p.allies[0], amount: 10 });
      this.bus.emit("PULSE_MAGNET", { origin: p.pos, radius: 220 });
      this.floor.igniteAt(p.pos.x, p.pos.y, {}, this.bus);
      this.fx.push({ kind: "RING", x: p.pos.x, y: p.pos.y, r: 115, life: 0.3, color: "#ffd33d" });
      for (const e of this.enemies) {
        if (e.hp > 0 && Math.hypot(e.pos.x - p.pos.x, e.pos.y - p.pos.y) <= 115) {
          this.bus.emit("APPLY_DAMAGE", { source: p.mount || p.allies[0], target: e, amount: 22, element: "FIRE", applyBurn: true, isChain: true });
        }
      }
    }

    if (this.run.unions.includes("PLASMA_TEMPEST") && (this.run.unionTimers.PLASMA_TEMPEST -= dt) <= 0) {
      this.run.unionTimers.PLASMA_TEMPEST = 2.8;
      const src = p.allies[0] || p.mount;
      for (let k = 0; k < 6; k++) {
        const a = (Math.PI * 2 / 6) * k + this.run.elapsed;
        this.spawnProjectile({
          source: src,
          pos: { ...p.pos },
          vx: Math.cos(a) * 380,
          vy: Math.sin(a) * 380,
          dmg: 18,
          fireBonus: 0.25,
          pierceLeft: 3,
          life: 1.2,
          color: "#fde047",
          shape: "BOLT",
          element: "LIGHTNING"
        });
      }
    }

    if (this.run.elapsed >= this.nextShrineAt && this.shrines.length < 2) {
      this.nextShrineAt += 24;
      const tpl = SHRINE_TYPES[Math.floor(Math.random() * SHRINE_TYPES.length)];
      const ang = Math.random() * Math.PI * 2;
      const dist = 160 + Math.random() * 140;
      this.shrines.push({
        ...tpl,
        pos: { x: p.pos.x + Math.cos(ang) * dist, y: p.pos.y + Math.sin(ang) * dist },
        radius: 34,
        progress: 0
      });
      this.bus.log("log-trait", `[SHRINE] ${tpl.name} appeared! Stand inside ring for 2.5s.`);
    }

    for (let i = this.shrines.length - 1; i >= 0; i--) {
      const sh = this.shrines[i];
      if (Math.hypot(p.pos.x - sh.pos.x, p.pos.y - sh.pos.y) <= sh.radius + p.radius * 0.5) {
        sh.progress += dt;
        if (sh.progress >= 2.5) {
          this.shrines.splice(i, 1);
          this.run.shrinesClaimed++;
          sh.onClaim(this);
          this.hooks.onTone?.(780, 0.14, "sine", 0.04);
          this.fx.push({ kind: "RING", x: sh.pos.x, y: sh.pos.y, r: 70, life: 0.3, color: sh.color });
        }
      } else {
        sh.progress = Math.max(0, sh.progress - dt * 0.5);
      }
    }

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.enemies.length < 48) {
      this.spawnTimer = Math.max(0.24, 0.85 - this.run.elapsed * 0.01);
      const a = Math.random() * Math.PI * 2;
      const hp = Math.round((20 + this.run.elapsed * 0.6) * this.node.enemyHpMult);
      this.enemies.push({
        pos: { x: p.pos.x + Math.cos(a) * 330, y: p.pos.y + Math.sin(a) * 250 },
        vx: 0,
        vy: 0,
        hp,
        maxHp: hp,
        speed: (56 + Math.min(40, this.run.elapsed * 0.4)) * this.node.enemySpdMult,
        radius: 11,
        dmg: 8,
        burnTimer: 0,
        burnTick: 0,
        chillTimer: 0,
        wetTimer: 0,
        oiledTimer: 0,
        stunTimer: 0,
        shockCooldown: 0,
        flashTimer: 0,
        facing: 1
      });
    }

    if (this.run.elapsed >= this.nextEliteAt) {
      this.nextEliteAt += 24;
      const a = Math.random() * Math.PI * 2;
      const hp = Math.round((115 + this.run.elapsed * 3.0) * this.node.enemyHpMult);
      const elite = {
        pos: { x: p.pos.x + Math.cos(a) * 310, y: p.pos.y + Math.sin(a) * 230 },
        vx: 0,
        vy: 0,
        hp,
        maxHp: hp,
        speed: 50 * this.node.enemySpdMult,
        radius: 17,
        dmg: 14,
        isElite: true,
        burnTimer: 0,
        burnTick: 0,
        chillTimer: 0,
        wetTimer: 0,
        oiledTimer: 0,
        stunTimer: 0,
        shockCooldown: 0,
        flashTimer: 0,
        facing: 1,
        enemyTraits: []
      };
      const rng = createRng(`${this.node.seed}_${Math.round(this.run.elapsed)}`);
      elite.enemyTraits.push(ENEMY_TRAITS[Math.floor(rng() * ENEMY_TRAITS.length)]);
      elite.enemyTraits.forEach(t => t.onSpawn?.(elite));
      this.enemies.push(elite);
      this.bus.log("log-cap", `[ELITE] Warden (${elite.enemyTraits.map(t => t.label).join(",")}) spawned!`);
    }

    if (this.run.elapsed >= this.nextWildAt) {
      this.nextWildAt += 16;
      const a = Math.random() * Math.PI * 2;
      const hp = Math.round(54 * this.node.enemyHpMult);
      const tpl = WILD_POOL[Math.floor(Math.random() * WILD_POOL.length)];
      this.enemies.push({
        pos: { x: p.pos.x + Math.cos(a) * 270, y: p.pos.y + Math.sin(a) * 190 },
        vx: 0,
        vy: 0,
        hp,
        maxHp: hp,
        speed: 64,
        radius: 13,
        dmg: 4,
        isWild: true,
        wildTpl: tpl,
        burnTimer: 0,
        burnTick: 0,
        chillTimer: 0,
        wetTimer: 0,
        oiledTimer: 0,
        stunTimer: 0,
        shockCooldown: 0,
        flashTimer: 0,
        facing: 1
      });
    }

    if (!this.bossSpawned && this.run.elapsed >= 60) {
      this.bossSpawned = true;
      this.spawnBoss(false);
    } else if (this.run.bossDefeated && this.run.elapsed >= this.nextEndlessBossAt) {
      this.run.endlessCount++;
      this.nextEndlessBossAt = this.run.elapsed + 45;
      this.spawnBoss(true);
    }

    const mount = p.mount;
    let buffSpd = 1;
    if (mount) {
      mount.tempBuffs = mount.tempBuffs.filter(b => (b.timer -= dt) > 0);
      buffSpd = mount.tempBuffs.reduce((m, b) => (b.stat === "spd" ? m * b.mult : m), 1) * (mount.treatTimer > 0 ? 1.25 : 1);
    }
    const modSpd = this.run.modifiers.filter(m => m.type === "MOVE_SPEED_MULT").reduce((m, x) => m * x.val, 1);
    const speed = (p.baseSpeed + (mount ? mount.stats.spd * 7 : 0)) * modSpd * buffSpd;

    if (p.dashTimer > 0) {
      p.dashTimer -= dt;
      p.pos.x += p.dashVec.x * speed * 2.6 * dt;
      p.pos.y += p.dashVec.y * speed * 2.6 * dt;
      this.particles.push({ x: p.pos.x, y: p.pos.y + 8, vx: 0, vy: 0, life: 0.18, color: "#7dd3fc" });
    } else {
      const mag = Math.hypot(input.x, input.y);
      const pCell = this.floor.sampleAt(p.pos.x, p.pos.y);
      const pTract = pCell.material === "water" ? 0.90 : 0.78;
      const nx = mag > 0 ? input.x / mag : 0;
      const ny = mag > 0 ? input.y / mag : 0;
      if (nx !== 0) p.facing = nx > 0 ? 1 : -1;
      const accel = speed * (1 - pTract) * 5.2;
      p.vx = p.vx * Math.pow(pTract, dt * 60) + nx * accel * dt * 9.5;
      p.vy = p.vy * Math.pow(pTract, dt * 60) + ny * accel * dt * 9.5;
      p.pos.x += p.vx * dt;
      p.pos.y += p.vy * dt;
    }
    this.ensureSectorPuddles(p.pos.x, p.pos.y);

    const isManualAim = this.hooks.isManualAim?.() ?? false;
    const isFiring = Boolean(manualFire || (isManualAim && this.activeArm !== "warp_spear"));
    if (aimPos) {
      if (this.activeArm === "warp_spear") {
        if (manualFire) {
          p.chargeAim = { x: aimPos.x, y: aimPos.y };
          if (p.fireCd <= 0) {
            p.chargeTime = Math.min(p.chargeMax * 1.5, p.chargeTime + dt);
          }
          p.wasFiring = true;
        } else if (p.wasFiring && p.chargeTime > 0) {
          const ratio = p.chargeTime / p.chargeMax;
          p.chargeTime = 0;
          p.wasFiring = false;
          this.firePlayerPrimary(p.chargeAim, { chargeRatio: ratio });
        } else {
          p.wasFiring = false;
        }
      } else {
        p.chargeTime = 0;
        p.wasFiring = isFiring;
        if (isFiring && p.fireCd <= 0) {
          this.firePlayerPrimary(aimPos);
        }
      }
    }

    if (mount) {
      mount.pos = { ...p.pos };
      mount.facing = p.facing;
      const mcs = compileCombatStats(mount);
      for (const e of this.enemies) {
        if (e.hp > 0 && Math.hypot(e.pos.x - p.pos.x, e.pos.y - p.pos.y) < p.radius + e.radius + 7 && (e.trampleCd || 0) <= 0) {
          e.trampleCd = 0.35;
          this.bus.emit("APPLY_DAMAGE", { source: mount, target: e, amount: Math.max(4, Math.floor(mcs.atk * 0.65)), element: "MOBILITY" });
        }
        if (e.trampleCd > 0) e.trampleCd -= dt;
      }
    }

    for (const unit of [mount, ...p.allies].filter(Boolean)) {
      if (!unit.spellId) continue;
      unit.spellTimer = (unit.spellTimer ?? 1.5) - dt;
      if (unit.spellTimer <= 0) {
        const gem = SPELL_GEMS[unit.spellId];
        if (gem && gem.cast(unit, this, 1.0)) {
          unit.spellTimer = gem.cd;
          this.bus.emit(EVENTS.ON_ALLY_CAST, { actor: unit, spellId: gem.id, isEcho: false });
        } else {
          unit.spellTimer = 0.4;
        }
      }
    }

    p.allies.forEach((ally, idx) => {
      ally.tempBuffs = ally.tempBuffs.filter(b => (b.timer -= dt) > 0);
      const buffAtkSpd = ally.tempBuffs.reduce((m, b) => (b.stat === "atkSpd" ? m * b.mult : m), 1) * (ally.treatTimer > 0 ? 1.25 : 1);
      const ang = this.run.elapsed * 1.8 + idx * ((Math.PI * 2) / Math.max(1, p.allies.length));
      const tx = p.pos.x + Math.cos(ang) * 48;
      const ty = p.pos.y + Math.sin(ang) * 48;
      ally.facing = tx >= ally.pos.x ? 1 : -1;
      ally.pos.x += (tx - ally.pos.x) * Math.min(1, dt * 8);
      ally.pos.y += (ty - ally.pos.y) * Math.min(1, dt * 8);

      const t = (this.allyTimers.get(ally.id) || 0) - dt;
      if (t <= 0) {
        const target = this.enemies
          .filter(e => e.hp > 0)
          .sort((a, b) => Math.hypot(a.pos.x - ally.pos.x, a.pos.y - ally.pos.y) - Math.hypot(b.pos.x - ally.pos.x, b.pos.y - ally.pos.y))[0];
        if (target && Math.hypot(target.pos.x - ally.pos.x, target.pos.y - ally.pos.y) < 310) {
          ally.facing = target.pos.x >= ally.pos.x ? 1 : -1;
          const cs = compileCombatStats(ally);
          const shots = 1 + cs.multishot + this.getBonusProjectileCount();
          const baseAng = Math.atan2(target.pos.y - ally.pos.y, target.pos.x - ally.pos.x);
          const elem = getUnitElement(ally);
          for (let s = 0; s < shots; s++) {
            const a = baseAng + (shots === 1 ? 0 : (s - (shots - 1) / 2) * 0.16);
            this.spawnProjectile({
              source: ally,
              pos: { ...ally.pos },
              vx: Math.cos(a) * 350,
              vy: Math.sin(a) * 350,
              dmg: Math.round(cs.atk * this.getEffectiveDmgMult()),
              fireBonus: cs.fireBonus,
              pierceLeft: cs.pierce + (this.run.bonusPierce || 0),
              life: 1.4,
              color: ally.color,
              shape: elem === "LIGHTNING" ? "BOLT" : "FIREBALL",
              element: elem
            });
          }
          this.allyTimers.set(ally.id, (0.72 / this.run.allyFireRateMult) / (cs.atkSpeedMult * buffAtkSpd));
        } else {
          this.allyTimers.set(ally.id, 0.15);
        }
      } else {
        this.allyTimers.set(ally.id, t);
      }
    });

    for (const pr of this.projectiles) {
      pr.life -= dt;
      pr.pos.x += pr.vx * dt;
      pr.pos.y += pr.vy * dt;

      if (Math.random() < 0.45) this.particles.push({ x: pr.pos.x, y: pr.pos.y, vx: 0, vy: 0, life: 0.12, color: pr.color });

      const fCell = this.floor.sampleAt(pr.pos.x, pr.pos.y);
      const hopDelay = Math.max(0.02, 0.042 / (1 + this.run.igniteSpeedMult));
      if (pr.isFireArrow) {
        if (fCell.material === "oil") {
          this.floor.igniteAt(pr.pos.x, pr.pos.y, { hopDelay }, this.bus);
          pr.life = 0;
          continue;
        }
        if (fCell.material === "water") {
          this.bus.emit("ELEM_REACTION", { type: "steam", x: pr.pos.x, y: pr.pos.y });
          pr.life = 0;
          continue;
        }
      } else if (pr.element === "FIRE" && fCell.material === "oil" && !pr.ignitedFloor) {
        this.floor.igniteAt(pr.pos.x, pr.pos.y, { hopDelay }, this.bus);
        pr.ignitedFloor = true;
      }

      for (const e of this.enemies) {
        if (e.hp <= 0 || pr.hitIds.has(e)) continue;
        if (Math.hypot(e.pos.x - pr.pos.x, e.pos.y - pr.pos.y) < e.radius + 8) {
          pr.hitIds.add(e);
          this.bus.emit("APPLY_DAMAGE", {
            source: pr.source,
            target: e,
            amount: Math.round(pr.dmg * (1 + (pr.fireBonus || 0))),
            element: pr.element === "PHYSICAL" ? "FIRE" : pr.element
          });
          const kForce = (pr.knockback ?? 65) * (e.isSlipping ? 2.1 : 1.0);
          const pSpd = Math.hypot(pr.vx, pr.vy) || 1;
          e.vx = (e.vx || 0) + (pr.vx / pSpd) * kForce;
          e.vy = (e.vy || 0) + (pr.vy / pSpd) * kForce;

          if (pr.element === "FIRE" || pr.isFireArrow) {
            e.burnTimer = Math.max(e.burnTimer || 0, 2.3);
            this.floor.igniteAt(e.pos.x, e.pos.y, { hopDelay }, this.bus);
          } else if (pr.element === "LIGHTNING") {
            const eCell = this.floor.sampleAt(e.pos.x, e.pos.y);
            if (eCell.material === "water" || (e.wetTimer || 0) > 0) {
              this.floor.electrifyAt(e.pos.x, e.pos.y, { pulseDuration: 0.35 }, this.bus);
              if ((e.shockCooldown || 0) <= 0) this.reactions.triggerShockOnEntity(e, this.run, this.bus, this);
            }
          } else if (pr.element === "WATER") {
            e.wetTimer = Math.max(e.wetTimer || 0, 1.6);
            if (Math.random() < 0.35) this.floor.paintCircle(e.pos.x, e.pos.y, 18, "water", this.bus);
          } else if (pr.element === "OIL") {
            e.oiledTimer = Math.max(e.oiledTimer || 0, 3.0);
            this.floor.paintCircle(e.pos.x, e.pos.y, 16, "oil", this.bus);
          }

          if ((pr.bouncesLeft || 0) > 0) {
            pr.bouncesLeft--;
            if (pr.shape === "SHIELD") {
              pr.hitIds.clear();
              pr.hitIds.add(e);
              for (let i = 0; i < 4; i++) {
                this.particles.push({
                  x: pr.pos.x,
                  y: pr.pos.y,
                  vx: (Math.random() - 0.5) * 140,
                  vy: (Math.random() - 0.5) * 140,
                  life: 0.16,
                  color: "#fde047"
                });
              }
              this.hooks.onTone?.(740, 0.05, "triangle", 0.025);
            }
            const next = this.enemies
              .filter(o => o.hp > 0 && !pr.hitIds.has(o))
              .sort((a, b) => Math.hypot(a.pos.x - pr.pos.x, a.pos.y - pr.pos.y) - Math.hypot(b.pos.x - pr.pos.x, b.pos.y - pr.pos.y))[0];
            if (next && Math.hypot(next.pos.x - pr.pos.x, next.pos.y - pr.pos.y) <= 380) {
              const spd = Math.hypot(pr.vx, pr.vy) * (pr.shape === "SHIELD" ? 1.03 : 1);
              const ang = Math.atan2(next.pos.y - pr.pos.y, next.pos.x - pr.pos.x);
              pr.vx = Math.cos(ang) * spd;
              pr.vy = Math.sin(ang) * spd;
            } else {
              const nx = pr.pos.x - e.pos.x;
              const ny = pr.pos.y - e.pos.y;
              const nm = Math.hypot(nx, ny);
              if (pr.shape === "SHIELD" && nm > 0.1) {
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
    for (const pr of this.projectiles) {
      if (pr.life <= 0) {
        if (pr.warpOnEnd) {
          pr.warpOnEnd = false;
          this.executeTeleport(pr.pos.x, pr.pos.y, pr.color);
        } else if (pr.chainOnEnd) {
          pr.chainOnEnd = false;
          this.triggerWarpLightningChain(pr.pos.x, pr.pos.y, pr.dmg, pr.color, pr.hitIds, 4);
        }
      }
    }
    this.projectiles = this.projectiles.filter(pr => pr.life > 0);

    for (const e of this.enemies) {
      if (e.hp <= 0) continue;
      if (e.flashTimer > 0) e.flashTimer -= dt;
      if (e.thornsCd > 0) e.thornsCd -= dt;
      if (e.chillTimer > 0) e.chillTimer -= dt;
      if (e.wetTimer > 0) e.wetTimer = Math.max(0, e.wetTimer - dt);
      if (e.oiledTimer > 0) e.oiledTimer = Math.max(0, e.oiledTimer - dt);
      if (e.stunTimer > 0) e.stunTimer = Math.max(0, e.stunTimer - dt);
      if (e.shockCooldown > 0) e.shockCooldown = Math.max(0, e.shockCooldown - dt);

      if (e.burnTimer > 0) {
        e.burnTimer -= dt;
        e.burnTick += dt;
        if (e.burnTick >= 0.45) {
          e.burnTick = 0;
          this.damageEnemy(e, Math.max(2, Math.round(4 * this.run.tagBonusMult.DOT)), null, true, null, "#fb923c");
        }
      }

      if (e.isPylon) {
        if (!e.bossRef || e.bossRef.hp <= 0) {
          e.hp = 0;
          continue;
        }
        e.orbitAng += 2.1 * dt;
        e.pos.x = e.bossRef.pos.x + Math.cos(e.orbitAng) * 58;
        e.pos.y = e.bossRef.pos.y + Math.sin(e.orbitAng) * 58;
        continue;
      }

      if (e.isBoss) {
        if (e.novaCharge > 0) {
          e.novaCharge -= dt;
          if (e.novaCharge <= 0) {
            this.fx.push({ kind: "RING", x: e.pos.x, y: e.pos.y, r: 105, life: 0.25, color: "#f85149" });
            if (Math.hypot(p.pos.x - e.pos.x, p.pos.y - e.pos.y) <= 105) {
              p.hp -= 20;
              this.hooks.onShake?.(0.18, 6);
            }
            e.novaCd = 5.0;
          }
        } else if ((e.novaCd -= dt) <= 0 && Math.hypot(p.pos.x - e.pos.x, p.pos.y - e.pos.y) < 160) {
          e.novaCharge = 1.35;
        }
      }

      const friction = this.reactions.applyEntityFloorPhysics(e, this.floor, this.run, dt, this.bus, this);
      const spd = e.speed * (e.chillTimer > 0 ? 0.5 : 1);
      const dx = p.pos.x - e.pos.x;
      const dy = p.pos.y - e.pos.y;
      const d = Math.hypot(dx, dy) || 1;
      e.facing = dx >= 0 ? 1 : -1;

      if ((e.stunTimer || 0) <= 0) {
        const accel = spd * 15 * (e.isSlipping ? 0.24 : 1.0);
        e.vx = (e.vx || 0) + (dx / d) * accel * dt;
        e.vy = (e.vy || 0) + (dy / d) * accel * dt;
      }
      const ff = Math.pow(friction, dt * 60);
      e.vx = (e.vx || 0) * ff;
      e.vy = (e.vy || 0) * ff;
      e.pos.x += e.vx * dt;
      e.pos.y += e.vy * dt;

      if (!e.isBoss && d > 980) {
        const ra = Math.atan2(e.pos.y - p.pos.y, e.pos.x - p.pos.x);
        e.pos.x = p.pos.x + Math.cos(ra) * 440;
        e.pos.y = p.pos.y + Math.sin(ra) * 320;
      }

      if (e.bowlingCd > 0) e.bowlingCd -= dt;
      if (e.isSlipping && Math.hypot(e.vx, e.vy) > 130 && (e.bowlingCd || 0) <= 0) {
        for (const other of this.enemies) {
          if (other !== e && other.hp > 0 && Math.hypot(other.pos.x - e.pos.x, other.pos.y - e.pos.y) < e.radius + other.radius) {
            e.bowlingCd = 0.35;
            other.vx = (other.vx || 0) + e.vx * 0.55;
            other.vy = (other.vy || 0) + e.vy * 0.55;
            this.damageEnemy(other, 14, null, true, "BOWLED!", "#38bdf8");
            break;
          }
        }
      }

      if (d < p.radius + e.radius && p.invulnTimer <= 0) {
        p.hp -= e.dmg;
        p.invulnTimer = 0.55;
        this.hooks.onShake?.(0.1, 4);
      }
    }
    this.enemies = this.enemies.filter(e => e.hp > 0);

    for (const item of this.pickups) {
      const dx = p.pos.x - item.pos.x;
      const dy = p.pos.y - item.pos.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d <= this.run.magnetRadius) item.magnetizing = true;
      if (item.magnetizing) {
        item.pos.x += (dx / d) * 440 * dt;
        item.pos.y += (dy / d) * 440 * dt;
      }
      if (d <= p.radius + 10) {
        item.collected = true;
        this.run.collectionStreak = (this.run.collectionStreak || 0) + 1;
        this.run.collectionStreakTimer = 4.0;
        if (item.kind === "XP") {
          this.run.xp += item.val;
          if (this.run.xp >= this.run.nextLevelXp) {
            this.run.xp -= this.run.nextLevelXp;
            this.run.level++;
            this.run.nextLevelXp = Math.round(this.run.nextLevelXp * 1.4);
            this.rollDraft();
          }
        } else if (item.kind === "GEAR") {
          this.run.bankedGear.push(item.item);
          this.bus.log("log-cook", `[LOOT] Collected ${item.item.rarity} Relic!`);
        } else if (item.kind === "EGG") {
          this.run.bankedEggs.push(item.egg);
          this.bus.log("log-cook", `[CAPTURE] Found ${item.egg.name} Egg!`);
        } else {
          this.run.bankedLoot[item.itemId] = (this.run.bankedLoot[item.itemId] || 0) + item.val;
        }
      }
    }

    this.pickups = this.pickups.filter(i => !i.collected);
    this.fx = this.fx.filter(f => (f.life -= dt) > 0);
    this.lightningArcs = this.lightningArcs.filter(a => (a.life -= dt) > 0);
    for (const sr of this.shockRings) {
      sr.life -= dt;
      sr.r += (sr.maxR - sr.r) * 10 * dt;
    }
    this.shockRings = this.shockRings.filter(sr => sr.life > 0);
    for (const pt of this.particles) {
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.life -= dt;
    }
    this.particles = this.particles.filter(pt => pt.life > 0);

    if (this.run.portalPos && Math.hypot(p.pos.x - this.run.portalPos.x, p.pos.y - this.run.portalPos.y) <= p.radius + 22) {
      this.run.extractedViaPortal = true;
    }
  }
}