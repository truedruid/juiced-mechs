import { CONFIG, ElementType } from './data';

export type FloorMaterial = 'none' | 'water' | 'oil' | 'burning_oil';

export interface FloorSample {
  material: FloorMaterial;
  wetness: number;
  shockTimer: number;
  burnTimer: number;
  gx: number;
  gy: number;
}

export interface FloorCell {
  gx: number;
  gy: number;
  material: FloorMaterial;
  wetness: number;
  shockTimer: number;
  burnTimer: number;
  chainDelay: number;
  scorch: number;
}

export interface EnergizedCell {
  i: number;
  gx: number;
  gy: number;
  x: number;
  y: number;
}

export interface ReactionEvent {
  type: 'steam' | 'transmute_oil' | 'ignite_pool' | 'shock_pool' | 'overload' | 'splash_water';
  x: number;
  y: number;
  count?: number;
  radius?: number;
  cells?: EnergizedCell[];
}

const KEY_OFFSET = 0x100000; // supports gx, gy in [-1,048,576 .. +1,048,575] (~14.6M px)
const KEY_STRIDE = 0x200000;

export class FloorGridSystem {
  readonly width: number;
  readonly height: number;
  readonly cellSize: number;
  readonly cells = new Map<number, FloorCell>();
  private spreadAccum = 0;

  constructor(width: number = CONFIG.ARENA_WIDTH, height: number = CONFIG.ARENA_HEIGHT, cellSize = 14) {
    this.width = width;
    this.height = height;
    this.cellSize = cellSize;
  }

  idx(gx: number, gy: number): number {
    return (gx + KEY_OFFSET) * KEY_STRIDE + (gy + KEY_OFFSET);
  }

  inBounds(_gx: number, _gy: number): boolean {
    return true;
  }

  worldToGrid(x: number, y: number): { gx: number; gy: number } {
    return {
      gx: Math.floor(x / this.cellSize),
      gy: Math.floor(y / this.cellSize),
    };
  }

  private getOrCreateCell(gx: number, gy: number): FloorCell {
    const k = this.idx(gx, gy);
    let cell = this.cells.get(k);
    if (!cell) {
      cell = {
        gx,
        gy,
        material: 'none',
        wetness: 0,
        shockTimer: 0,
        burnTimer: 0,
        chainDelay: 0,
        scorch: 0,
      };
      this.cells.set(k, cell);
    }
    return cell;
  }

  sampleAt(x: number, y: number): FloorSample {
    const { gx, gy } = this.worldToGrid(x, y);
    const cell = this.cells.get(this.idx(gx, gy));
    if (!cell) {
      return { material: 'none', wetness: 0, shockTimer: 0, burnTimer: 0, gx, gy };
    }
    return {
      material: cell.material,
      wetness: cell.wetness,
      shockTimer: cell.shockTimer,
      burnTimer: cell.burnTimer,
      gx,
      gy,
    };
  }

  paintCircle(
    x: number,
    y: number,
    radius: number,
    mat: 'water' | 'oil',
    onReaction?: (ev: ReactionEvent) => void
  ): number {
    const { gx: cx, gy: cy } = this.worldToGrid(x, y);
    const rCells = Math.ceil(radius / this.cellSize);
    const r2 = radius * radius;
    let painted = 0;

    for (let dy = -rCells; dy <= rCells; dy++) {
      for (let dx = -rCells; dx <= rCells; dx++) {
        const gx = cx + dx;
        const gy = cy + dy;
        const wx = (gx + 0.5) * this.cellSize - x;
        const wy = (gy + 0.5) * this.cellSize - y;
        if (wx * wx + wy * wy <= r2 * (0.8 + 0.22 * Math.sin(gx * 1.7 + gy * 2.3))) {
          const cell = this.getOrCreateCell(gx, gy);
          if (mat === 'water') {
            if (cell.material === 'burning_oil') {
              cell.material = 'none';
              cell.burnTimer = 0;
              cell.scorch = 0.5;
              if (onReaction && (gx + gy) % 3 === 0) {
                onReaction({ type: 'steam', x: x + wx, y: y + wy });
              }
            } else {
              cell.material = 'water';
              cell.wetness = 1.0;
              cell.shockTimer = 0;
              painted++;
            }
          } else {
            cell.material = 'oil';
            cell.wetness = 0;
            cell.shockTimer = 0;
            painted++;
          }
        }
      }
    }
    return painted;
  }

  transmute(
    x: number,
    y: number,
    radius: number,
    fromMat: FloorMaterial = 'water',
    toMat: FloorMaterial = 'oil',
    onReaction?: (ev: ReactionEvent) => void
  ): number {
    const { gx: cx, gy: cy } = this.worldToGrid(x, y);
    const rCells = Math.ceil(radius / this.cellSize);
    const queue: FloorCell[] = [];
    const visited = new Set<number>();

    for (let dy = -rCells; dy <= rCells; dy++) {
      for (let dx = -rCells; dx <= rCells; dx++) {
        const gx = cx + dx;
        const gy = cy + dy;
        const k = this.idx(gx, gy);
        const cell = this.cells.get(k);
        if (cell && cell.material === fromMat) {
          queue.push(cell);
          visited.add(k);
        }
      }
    }

    let converted = 0;
    const offsets: Array<[number, number]> = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    while (queue.length > 0 && converted < 650) {
      const cell = queue.shift()!;
      cell.material = toMat;
      cell.wetness = 0;
      cell.shockTimer = 0;
      converted++;
      for (const [ox, oy] of offsets) {
        const nk = this.idx(cell.gx + ox, cell.gy + oy);
        if (!visited.has(nk)) {
          const nc = this.cells.get(nk);
          if (nc && nc.material === fromMat) {
            visited.add(nk);
            queue.push(nc);
          }
        }
      }
    }
    if (converted > 0 && onReaction) {
      onReaction({ type: 'transmute_oil', x, y, count: converted });
    }
    return converted;
  }

  igniteAt(
    x: number,
    y: number,
    opts: { hopDelay?: number; burnDuration?: number } = {},
    onReaction?: (ev: ReactionEvent) => void
  ): number {
    const { gx: cx, gy: cy } = this.worldToGrid(x, y);
    const hopDelay = opts.hopDelay ?? 0.038;
    const burnDuration = opts.burnDuration ?? 3.8;
    const queue: Array<{ cell: FloorCell; hop: number }> = [];
    const visited = new Set<number>();
    let hitWater = false;

    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const k = this.idx(cx + dx, cy + dy);
        const cell = this.cells.get(k);
        if (!cell) continue;
        if (cell.material === 'oil') {
          queue.push({ cell, hop: 0 });
          visited.add(k);
        } else if (cell.material === 'water') {
          hitWater = true;
        }
      }
    }

    if (queue.length === 0) {
      if (hitWater && onReaction) onReaction({ type: 'steam', x, y });
      return 0;
    }

    const offsets: Array<[number, number]> = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    let ignitedCount = 0;
    while (queue.length > 0) {
      const { cell, hop } = queue.shift()!;
      if (hop === 0) {
        cell.material = 'burning_oil';
        cell.burnTimer = burnDuration;
        cell.chainDelay = 0;
      } else {
        cell.chainDelay = hop * hopDelay;
        cell.burnTimer = burnDuration;
      }
      ignitedCount++;
      for (const [ox, oy] of offsets) {
        const nk = this.idx(cell.gx + ox, cell.gy + oy);
        if (!visited.has(nk)) {
          const nc = this.cells.get(nk);
          if (nc && nc.material === 'oil' && nc.chainDelay <= 0) {
            visited.add(nk);
            queue.push({ cell: nc, hop: hop + 1 });
          }
        }
      }
    }
    if (onReaction) onReaction({ type: 'ignite_pool', x, y, count: ignitedCount });
    return ignitedCount;
  }

  electrifyAt(
    x: number,
    y: number,
    opts: { pulseDuration?: number } = {},
    onReaction?: (ev: ReactionEvent) => void
  ): EnergizedCell[] {
    const { gx: cx, gy: cy } = this.worldToGrid(x, y);
    const pulseDuration = opts.pulseDuration ?? 0.48;
    const queue: FloorCell[] = [];
    const visited = new Set<number>();

    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const k = this.idx(cx + dx, cy + dy);
        const cell = this.cells.get(k);
        if (cell && cell.material === 'water') {
          queue.push(cell);
          visited.add(k);
        }
      }
    }

    const energized: EnergizedCell[] = [];
    const offsets: Array<[number, number]> = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    while (queue.length > 0 && energized.length < 900) {
      const cell = queue.shift()!;
      cell.shockTimer = pulseDuration;
      const k = this.idx(cell.gx, cell.gy);
      energized.push({
        i: k,
        gx: cell.gx,
        gy: cell.gy,
        x: (cell.gx + 0.5) * this.cellSize,
        y: (cell.gy + 0.5) * this.cellSize,
      });
      for (const [ox, oy] of offsets) {
        const nk = this.idx(cell.gx + ox, cell.gy + oy);
        if (!visited.has(nk)) {
          const nc = this.cells.get(nk);
          if (nc && nc.material === 'water') {
            visited.add(nk);
            queue.push(nc);
          }
        }
      }
    }
    if (energized.length > 0 && onReaction) {
      onReaction({ type: 'shock_pool', x, y, cells: energized });
    }
    return energized;
  }

  step(dt: number, onReaction?: (ev: ReactionEvent) => void, rand: () => number = Math.random): void {
    const offsets: Array<[number, number]> = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];

    const toDelete: number[] = [];
    for (const [k, cell] of this.cells.entries()) {
      if (cell.scorch > 0) cell.scorch = Math.max(0, cell.scorch - dt * 0.08);
      if (cell.shockTimer > 0) cell.shockTimer = Math.max(0, cell.shockTimer - dt);

      if (cell.material === 'oil' && cell.chainDelay > 0) {
        cell.chainDelay -= dt;
        if (cell.chainDelay <= 0) {
          cell.chainDelay = 0;
          cell.material = 'burning_oil';
        }
      }

      if (cell.material === 'burning_oil') {
        cell.burnTimer -= dt;
        let ext = false;
        for (const [ox, oy] of offsets) {
          const nc = this.cells.get(this.idx(cell.gx + ox, cell.gy + oy));
          if (nc && nc.material === 'water' && rand() < dt * 3.5) {
            cell.material = 'none';
            cell.burnTimer = 0;
            cell.scorch = 0.6;
            ext = true;
            if (onReaction && rand() < 0.25) {
              onReaction({
                type: 'steam',
                x: (cell.gx + 0.5) * this.cellSize,
                y: (cell.gy + 0.5) * this.cellSize,
              });
            }
            break;
          }
        }
        if (!ext && cell.burnTimer <= 0) {
          cell.material = 'none';
          cell.burnTimer = 0;
          cell.scorch = 0.85;
        }
      }

      if (
        cell.material === 'none' &&
        cell.scorch <= 0.01 &&
        cell.shockTimer <= 0 &&
        cell.chainDelay <= 0
      ) {
        toDelete.push(k);
      }
    }
    for (const k of toDelete) {
      this.cells.delete(k);
    }

    this.spreadAccum += dt;
    if (this.spreadAccum >= 0.09) {
      this.spreadAccum = 0;
      const nw: Array<{ gx: number; gy: number; w: number }> = [];
      const no: Array<{ gx: number; gy: number }> = [];
      for (const cell of this.cells.values()) {
        if (cell.material === 'water' && cell.wetness > 0.35 && rand() < 0.14) {
          const [ox, oy] = offsets[(rand() * 4) | 0];
          const ngx = cell.gx + ox;
          const ngy = cell.gy + oy;
          const nc = this.cells.get(this.idx(ngx, ngy));
          if (!nc || nc.material === 'none') {
            nw.push({ gx: ngx, gy: ngy, w: cell.wetness * 0.76 });
          }
        } else if (cell.material === 'oil' && cell.chainDelay === 0 && rand() < 0.04) {
          const [ox, oy] = offsets[(rand() * 4) | 0];
          const ngx = cell.gx + ox;
          const ngy = cell.gy + oy;
          const nc = this.cells.get(this.idx(ngx, ngy));
          if (!nc || nc.material === 'none') {
            no.push({ gx: ngx, gy: ngy });
          }
        }
      }
      for (const item of nw) {
        const nc = this.getOrCreateCell(item.gx, item.gy);
        nc.material = 'water';
        nc.wetness = item.w;
      }
      for (const item of no) {
        const nc = this.getOrCreateCell(item.gx, item.gy);
        nc.material = 'oil';
      }
    }
  }
}

export interface ReactableEntity {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  wetTimer: number;
  oiledTimer: number;
  burnTimer: number;
  stunTimer: number;
  shockCooldown: number;
  isSlipping: boolean;
}

export interface DamageCall {
  target: ReactableEntity;
  amount: number;
  element: ElementType;
  label?: string;
  isChain?: boolean;
}

export const REACTION_CONSTANTS = {
  normalFriction: 0.80,
  wetSlipFriction: 0.985,
  wetDuration: 1.8,
  oiledDuration: 3.2,
  baseShockDamage: 24,
  baseShockStun: 0.7,
  baseArcRange: 155,
} as const;

export function applyEntityFloorPhysics(
  entity: ReactableEntity,
  floorGrid: FloorGridSystem,
  fireMult: number,
  onDamage: (dmg: DamageCall) => void,
  onTriggerShock: (ent: ReactableEntity) => void
): number {
  const cell = floorGrid.sampleAt(entity.x, entity.y);
  if (cell.material === 'water') {
    entity.wetTimer = REACTION_CONSTANTS.wetDuration;
    if (cell.shockTimer > 0 && entity.shockCooldown <= 0) {
      onTriggerShock(entity);
    }
  } else if (cell.material === 'oil') {
    entity.oiledTimer = REACTION_CONSTANTS.oiledDuration;
  } else if (cell.material === 'burning_oil') {
    entity.burnTimer = Math.max(entity.burnTimer, 1.8);
    if (entity.oiledTimer > 0) {
      entity.oiledTimer = 0;
      onDamage({
        target: entity,
        amount: Math.round(14 * fireMult),
        element: 'FIRE',
        label: 'IGNITE!',
        isChain: true,
      });
    }
  }
  const isSlipping = cell.material === 'water' || entity.wetTimer > 0.65;
  entity.isSlipping = isSlipping;
  return isSlipping ? REACTION_CONSTANTS.wetSlipFriction : REACTION_CONSTANTS.normalFriction;
}
