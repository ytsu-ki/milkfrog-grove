import { TILESIZE } from './settings';
import type { Collidable, Vec2 } from './types';

export interface BossFlowField {
  cols: number;
  rows: number;
  tileSize: number;
  targetCol: number;
  targetRow: number;
  dirX: Float32Array;
  dirY: Float32Array;
  dist: Int16Array;
}

const INF_COST = 0x3fffffff;
const CARDINAL_COST = 10;
const DIAGONAL_COST = 14;
const TREE_COST_MULTIPLIER = 4;

const NEIGHBORS_8: readonly (readonly [number, number, number])[] = [
  [1, 0, CARDINAL_COST],
  [-1, 0, CARDINAL_COST],
  [0, 1, CARDINAL_COST],
  [0, -1, CARDINAL_COST],
  [1, 1, DIAGONAL_COST],
  [1, -1, DIAGONAL_COST],
  [-1, 1, DIAGONAL_COST],
  [-1, -1, DIAGONAL_COST],
];

const CONTEXT_SLOTS = 16;
const CONTEXT_DIRS: readonly Vec2[] = Array.from(
  { length: CONTEXT_SLOTS },
  (_, i) => {
    const angle = (i * Math.PI * 2) / CONTEXT_SLOTS;
    return { x: Math.cos(angle), y: Math.sin(angle) };
  },
);

const SUBCELL_OFFSETS: readonly number[] = [0.125, 0.375, 0.625, 0.875];
const FULL_SUBCELL_MASK = 0xffff;

/**
 * Checks whether a Collidable tile represents a destructible arena tree/stump.
 */
export function isDestructibleObstacle(obs: Collidable): boolean {
  return (
    obs.spriteType === 'object' &&
    'destructible' in obs &&
    (obs as { destructible?: boolean }).destructible === true
  );
}

/**
 * Builds a Minkowski-inflated Configuration Space (C-space) grid for Boss pathfinding:
 * - `0` = open free ground (traversal cost 1)
 * - `1` = blocked by union of Minkowski-inflated indestructible obstacles (impassable)
 * - `2` = destructible tree cell (passable at higher traversal cost 4 so Boss prefers open
 *         lanes when easy, or pushes straight through and smashes trees when needed!)
 *
 * Uses a 4x4 sub-cell bitmask per tile so adjacent indestructible obstacles properly seal
 * narrow (< 2 * inflateRadiusPx) chokes while preserving passable 2-tile (128px) corridors.
 */
export function buildBossCSpaceGrid(
  cols: number,
  rows: number,
  obstacles: readonly Collidable[],
  inflateRadiusPx = 36,
  includeDestructibleTrees = true,
  tileSize: number = TILESIZE,
): Uint8Array {
  const total = cols * rows;
  const grid = new Uint8Array(total);
  if (total <= 0 || tileSize <= 0) {
    return grid;
  }

  const solidMasks = new Uint16Array(total);
  const safeInflate = Math.max(0, inflateRadiusPx);
  const treeInflate = Math.min(safeInflate, Math.round(tileSize * 0.35));

  // Pass 1: Stamp all alive indestructible obstacles into the 4x4 Minkowski C-space bitmask
  for (const obs of obstacles) {
    if (obs.alive === false || obs.spriteType === 'grass') {
      continue;
    }
    if (isDestructibleObstacle(obs)) {
      continue;
    }

    const minX = obs.hitbox.left - safeInflate;
    const maxX = obs.hitbox.right + safeInflate;
    const minY = obs.hitbox.top - safeInflate;
    const maxY = obs.hitbox.bottom + safeInflate;

    const minCol = Math.max(0, Math.floor(minX / tileSize));
    const maxCol = Math.min(cols - 1, Math.floor((maxX - 0.001) / tileSize));
    const minRow = Math.max(0, Math.floor(minY / tileSize));
    const maxRow = Math.min(rows - 1, Math.floor((maxY - 0.001) / tileSize));

    for (let r = minRow; r <= maxRow; r++) {
      const cellTop = r * tileSize;
      for (let c = minCol; c <= maxCol; c++) {
        const idx = r * cols + c;
        if (solidMasks[idx] === FULL_SUBCELL_MASK) {
          continue;
        }
        const cellLeft = c * tileSize;
        let mask = solidMasks[idx];

        // If inflateRadius is 0 and obstacle covers tile center, mark cell fully solid
        if (safeInflate === 0) {
          const cx = cellLeft + tileSize * 0.5;
          const cy = cellTop + tileSize * 0.5;
          if (cx >= minX && cx <= maxX && cy >= minY && cy <= maxY) {
            solidMasks[idx] = FULL_SUBCELL_MASK;
            continue;
          }
        }

        let bit = 1;
        for (let sy = 0; sy < 4; sy++) {
          const py = cellTop + SUBCELL_OFFSETS[sy] * tileSize;
          if (py >= minY && py <= maxY) {
            for (let sx = 0; sx < 4; sx++) {
              const px = cellLeft + SUBCELL_OFFSETS[sx] * tileSize;
              if (px >= minX && px <= maxX) {
                mask |= bit;
              }
              bit <<= 1;
            }
          } else {
            bit <<= 4;
          }
        }
        solidMasks[idx] = mask;
      }
    }
  }

  for (let i = 0; i < total; i++) {
    if (solidMasks[i] === FULL_SUBCELL_MASK) {
      grid[i] = 1;
    }
  }

  // Pass 2: Mark destructible tree cells as cost-2 (never overwriting indestructible `1`)
  if (includeDestructibleTrees) {
    for (const obs of obstacles) {
      if (obs.alive === false || !isDestructibleObstacle(obs)) {
        continue;
      }

      const minX = obs.hitbox.left - treeInflate;
      const maxX = obs.hitbox.right + treeInflate;
      const minY = obs.hitbox.top - treeInflate;
      const maxY = obs.hitbox.bottom + treeInflate;

      const minCol = Math.max(0, Math.floor(minX / tileSize));
      const maxCol = Math.min(cols - 1, Math.floor((maxX - 0.001) / tileSize));
      const minRow = Math.max(0, Math.floor(minY / tileSize));
      const maxRow = Math.min(rows - 1, Math.floor((maxY - 0.001) / tileSize));

      for (let r = minRow; r <= maxRow; r++) {
        const cy = (r + 0.5) * tileSize;
        if (cy < minY || cy > maxY) {
          continue;
        }
        for (let c = minCol; c <= maxCol; c++) {
          const cx = (c + 0.5) * tileSize;
          if (cx < minX || cx > maxX) {
            continue;
          }
          const idx = r * cols + c;
          if (grid[idx] === 0) {
            grid[idx] = 2;
          }
        }
      }
    }
  }

  return grid;
}

/**
 * Finds the nearest passable (`!== 1`) cell to `(startCol, startRow)` so Flow Field
 * generation still succeeds even when the player hugs an indestructible cliff edge.
 */
function resolveSeedCell(
  cSpaceGrid: Uint8Array,
  cols: number,
  rows: number,
  startCol: number,
  startRow: number,
): number {
  const clampedCol = Math.max(0, Math.min(cols - 1, startCol));
  const clampedRow = Math.max(0, Math.min(rows - 1, startRow));
  const startIdx = clampedRow * cols + clampedCol;
  if (cSpaceGrid[startIdx] !== 1) {
    return startIdx;
  }

  for (let radius = 1; radius <= 6; radius++) {
    let bestIdx = -1;
    let bestDistSq = Infinity;
    const rMin = Math.max(0, clampedRow - radius);
    const rMax = Math.min(rows - 1, clampedRow + radius);
    const cMin = Math.max(0, clampedCol - radius);
    const cMax = Math.min(cols - 1, clampedCol + radius);

    for (let r = rMin; r <= rMax; r++) {
      for (let c = cMin; c <= cMax; c++) {
        if (
          Math.abs(r - clampedRow) !== radius &&
          Math.abs(c - clampedCol) !== radius
        ) {
          continue;
        }
        const idx = r * cols + c;
        if (cSpaceGrid[idx] !== 1) {
          const dSq =
            (c - clampedCol) * (c - clampedCol) +
            (r - clampedRow) * (r - clampedRow);
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestIdx = idx;
          }
        }
      }
    }
    if (bestIdx !== -1) {
      return bestIdx;
    }
  }

  return -1;
}

/**
 * Computes a globally optimal 8-neighbor weighted Flow Field backwards from
 * `(targetCol, targetRow)` using a fast typed-array Dijkstra min-heap.
 * Prevents diagonal corner-cutting across indestructible (`1`) tiles and smoothly routes
 * around arbitrary concave U-shaped obstacle pockets.
 */
export function computeFlowField(
  cSpaceGrid: Uint8Array,
  cols: number,
  rows: number,
  targetCol: number,
  targetRow: number,
  tileSize: number = TILESIZE,
): BossFlowField {
  const total = cols * rows;
  const dirX = new Float32Array(total);
  const dirY = new Float32Array(total);
  const dist = new Int16Array(total);
  dist.fill(-1);

  if (total <= 0) {
    return { cols, rows, tileSize, targetCol, targetRow, dirX, dirY, dist };
  }

  const seedIdx = resolveSeedCell(cSpaceGrid, cols, rows, targetCol, targetRow);
  const clampedTargetCol =
    seedIdx >= 0 ? seedIdx % cols : Math.max(0, Math.min(cols - 1, targetCol));
  const clampedTargetRow =
    seedIdx >= 0
      ? Math.floor(seedIdx / cols)
      : Math.max(0, Math.min(rows - 1, targetRow));

  if (seedIdx < 0) {
    return {
      cols,
      rows,
      tileSize,
      targetCol: clampedTargetCol,
      targetRow: clampedTargetRow,
      dirX,
      dirY,
      dist,
    };
  }

  const cost = new Int32Array(total);
  cost.fill(INF_COST);
  cost[seedIdx] = 0;

  // Compact typed-array binary min-heap (node index + priority cost)
  let heapCap = Math.max(64, total);
  let heapNode = new Int32Array(heapCap);
  let heapCost = new Int32Array(heapCap);
  let heapSize = 0;

  const push = (node: number, cVal: number): void => {
    if (heapSize >= heapCap) {
      heapCap *= 2;
      const nextNode = new Int32Array(heapCap);
      const nextCost = new Int32Array(heapCap);
      nextNode.set(heapNode);
      nextCost.set(heapCost);
      heapNode = nextNode;
      heapCost = nextCost;
    }
    let i = heapSize++;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (heapCost[parent] <= cVal) {
        break;
      }
      heapNode[i] = heapNode[parent];
      heapCost[i] = heapCost[parent];
      i = parent;
    }
    heapNode[i] = node;
    heapCost[i] = cVal;
  };

  push(seedIdx, 0);

  while (heapSize > 0) {
    const curIdx = heapNode[0];
    const curCost = heapCost[0];
    heapSize--;
    if (heapSize > 0) {
      const lastNode = heapNode[heapSize];
      const lastCost = heapCost[heapSize];
      let i = 0;
      const half = heapSize >> 1;
      while (i < half) {
        let child = (i << 1) + 1;
        const right = child + 1;
        if (right < heapSize && heapCost[right] < heapCost[child]) {
          child = right;
        }
        if (lastCost <= heapCost[child]) {
          break;
        }
        heapNode[i] = heapNode[child];
        heapCost[i] = heapCost[child];
        i = child;
      }
      heapNode[i] = lastNode;
      heapCost[i] = lastCost;
    }

    if (curCost > cost[curIdx]) {
      continue;
    }

    const col = curIdx % cols;
    const row = (curIdx - col) / cols;
    const curIsTree = cSpaceGrid[curIdx] === 2;

    for (let k = 0; k < NEIGHBORS_8.length; k++) {
      const [dc, dr, baseStep] = NEIGHBORS_8[k];
      const nc = col + dc;
      const nr = row + dr;
      if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) {
        continue;
      }
      const nIdx = nr * cols + nc;
      const nCell = cSpaceGrid[nIdx];
      if (nCell === 1) {
        continue;
      }

      // Strict anti-corner-cutting: disallow diagonal moves across any indestructible (`1`) corner!
      if (dc !== 0 && dr !== 0) {
        if (
          cSpaceGrid[row * cols + nc] === 1 ||
          cSpaceGrid[nr * cols + col] === 1
        ) {
          continue;
        }
      }

      const mult = curIsTree || nCell === 2 ? TREE_COST_MULTIPLIER : 1;
      const nextCost = curCost + baseStep * mult;
      if (nextCost < cost[nIdx]) {
        cost[nIdx] = nextCost;
        push(nIdx, nextCost);
      }
    }
  }

  // Convert Dijkstra integration field into smooth, collision-safe unit flow vectors
  for (let i = 0; i < total; i++) {
    const curCost = cost[i];
    if (curCost >= INF_COST) {
      continue;
    }
    dist[i] = Math.min(32767, Math.round(curCost / CARDINAL_COST));
    if (curCost === 0) {
      continue;
    }

    const col = i % cols;
    const row = (i - col) / cols;
    let bestCost = curCost;
    let bestDc = 0;
    let bestDr = 0;
    let secondCost = curCost;
    let secondDc = 0;
    let secondDr = 0;

    for (let k = 0; k < NEIGHBORS_8.length; k++) {
      const [dc, dr] = NEIGHBORS_8[k];
      const nc = col + dc;
      const nr = row + dr;
      if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) {
        continue;
      }
      const nIdx = nr * cols + nc;
      if (cSpaceGrid[nIdx] === 1) {
        continue;
      }
      if (dc !== 0 && dr !== 0) {
        if (
          cSpaceGrid[row * cols + nc] === 1 ||
          cSpaceGrid[nr * cols + col] === 1
        ) {
          continue;
        }
      }

      const nCost = cost[nIdx];
      if (nCost < bestCost) {
        secondCost = bestCost;
        secondDc = bestDc;
        secondDr = bestDr;
        bestCost = nCost;
        bestDc = dc;
        bestDr = dr;
      } else if (nCost < secondCost) {
        secondCost = nCost;
        secondDc = dc;
        secondDr = dr;
      }
    }

    if (bestDc !== 0 || bestDr !== 0) {
      const bestLen = Math.hypot(bestDc, bestDr);
      let vx = bestDc / bestLen;
      let vy = bestDr / bestLen;

      // Gently blend a nearly-tied second downhill neighbor for smoother flow curves
      if (
        (secondDc !== 0 || secondDr !== 0) &&
        secondCost - bestCost <= 6
      ) {
        const secLen = Math.hypot(secondDc, secondDr);
        vx = vx * 0.78 + (secondDc / secLen) * 0.22;
        vy = vy * 0.78 + (secondDr / secLen) * 0.22;
      }

      const len = Math.hypot(vx, vy) || 1;
      dirX[i] = vx / len;
      dirY[i] = vy / len;
    }
  }

  return {
    cols,
    rows,
    tileSize,
    targetCol: clampedTargetCol,
    targetRow: clampedTargetRow,
    dirX,
    dirY,
    dist,
  };
}

/**
 * Samples the cached unit flow vector at `worldPos`.
 * Returns `null` if `worldPos` is out of bounds or unreachable (`dist < 0`).
 */
export function sampleFlowField(
  field: BossFlowField,
  worldPos: Vec2,
): Vec2 | null {
  if (field.tileSize <= 0 || field.cols <= 0 || field.rows <= 0) {
    return null;
  }
  const col = Math.floor(worldPos.x / field.tileSize);
  const row = Math.floor(worldPos.y / field.tileSize);
  if (col < 0 || col >= field.cols || row < 0 || row >= field.rows) {
    return null;
  }
  const idx = row * field.cols + col;
  if (field.dist[idx] < 0) {
    return null;
  }
  return { x: field.dirX[idx], y: field.dirY[idx] };
}

/**
 * 16-direction Context Steering (Interest Map × Danger Map with neighbor-slot bleed
 * and local-lobe resolution) for silky, oscillation-free local obstacle avoidance.
 */
export function computeContextSteering(
  pos: Vec2,
  preferredDir: Vec2,
  obstacles: readonly Collidable[],
  probeRadius = 86,
  bodyRadius = 32,
  stickySign = 0,
): Vec2 {
  const prefLen = Math.hypot(preferredDir.x, preferredDir.y);
  if (prefLen < 1e-6) {
    return { x: 0, y: 0 };
  }
  const prefX = preferredDir.x / prefLen;
  const prefY = preferredDir.y / prefLen;

  const interest = new Float32Array(CONTEXT_SLOTS);
  const rawDanger = new Float32Array(CONTEXT_SLOTS);
  const danger = new Float32Array(CONTEXT_SLOTS);

  // 1. Build 16-slot Interest Map (forward dot product + subtle flank fallback + stickySign bias)
  for (let i = 0; i < CONTEXT_SLOTS; i++) {
    const slot = CONTEXT_DIRS[i];
    const dot = slot.x * prefX + slot.y * prefY;
    const forward = Math.max(0, dot);
    // Subtle lateral flank interest (~0.18 at ±90°) ensures dead-center boulders deflect cleanly
    const flank = Math.max(0, 1 - Math.abs(dot)) * 0.18;
    let score = forward + flank;

    if (stickySign !== 0) {
      const cross = prefX * slot.y - prefY * slot.x;
      if (cross * stickySign > 0.05) {
        score *= 1.14;
      }
    }
    interest[i] = score;
  }

  // 2. Build 16-slot Danger Map from nearby solid obstacles (closest-point + 2-depth swept probes)
  const reach = probeRadius + bodyRadius;
  const nearDepth = bodyRadius + 14;
  const farDepth = Math.max(nearDepth + 8, probeRadius * 0.78);
  const invSpan = 1 / Math.max(1, probeRadius - bodyRadius);

  for (let o = 0; o < obstacles.length; o++) {
    const obs = obstacles[o];
    if (obs.alive === false || obs.spriteType === 'grass') {
      continue;
    }

    const box = obs.hitbox;
    const nearX = Math.max(box.left, Math.min(pos.x, box.right));
    const nearY = Math.max(box.top, Math.min(pos.y, box.bottom));
    const toX = nearX - pos.x;
    const toY = nearY - pos.y;
    const dist = Math.hypot(toX, toY);
    if (dist > reach) {
      continue;
    }

    // Indestructible obstacles carry full 1.0 danger; destructible trees carry gentle 0.35 avoidance weight
    const obsWeight = isDestructibleObstacle(obs) ? 0.35 : 1.0;
    const prox = Math.max(0, Math.min(1, 1 - Math.max(0, dist - bodyRadius) * invSpan));
    const toDirX = dist > 1e-4 ? toX / dist : prefX;
    const toDirY = dist > 1e-4 ? toY / dist : prefY;

    const expLeft = box.left - bodyRadius;
    const expRight = box.right + bodyRadius;
    const expTop = box.top - bodyRadius;
    const expBottom = box.bottom + bodyRadius;

    for (let i = 0; i < CONTEXT_SLOTS; i++) {
      const slot = CONTEXT_DIRS[i];
      let slotDanger = 0;

      // Closest-point directional proximity danger
      const align = slot.x * toDirX + slot.y * toDirY;
      if (align > 0) {
        slotDanger = prox * align * align;
      }

      // Swept-circle probe checks along slot ray
      const p1x = pos.x + slot.x * nearDepth;
      const p1y = pos.y + slot.y * nearDepth;
      if (p1x >= expLeft && p1x <= expRight && p1y >= expTop && p1y <= expBottom) {
        slotDanger = Math.max(slotDanger, 1.0);
      } else {
        const p2x = pos.x + slot.x * farDepth;
        const p2y = pos.y + slot.y * farDepth;
        if (p2x >= expLeft && p2x <= expRight && p2y >= expTop && p2y <= expBottom) {
          slotDanger = Math.max(slotDanger, 0.72);
        }
      }

      const weighted = slotDanger * obsWeight;
      if (weighted > rawDanger[i]) {
        rawDanger[i] = weighted;
      }
    }
  }

  // 3. Neighbor-slot danger bleed (prevents razor-thin corner grazing)
  for (let i = 0; i < CONTEXT_SLOTS; i++) {
    const prev = rawDanger[(i + CONTEXT_SLOTS - 1) & 15];
    const next = rawDanger[(i + 1) & 15];
    danger[i] = Math.min(1, Math.max(rawDanger[i], prev * 0.45, next * 0.45));
  }

  // 4. Mask Interest × (1 - Danger) and resolve via winning local lobe (prevents ±90° cancellation!)
  const weights = new Float32Array(CONTEXT_SLOTS);
  let bestIdx = 0;
  let bestWeight = -1;
  let lowestDangerIdx = 0;
  let lowestDanger = Infinity;

  for (let i = 0; i < CONTEXT_SLOTS; i++) {
    const w = interest[i] * Math.max(0, 1 - danger[i]);
    weights[i] = w;
    if (w > bestWeight) {
      bestWeight = w;
      bestIdx = i;
    }
    if (danger[i] < lowestDanger) {
      lowestDanger = danger[i];
      lowestDangerIdx = i;
    }
  }

  if (bestWeight <= 0.001) {
    // Fully boxed-in fallback: pick the single safest escape slot
    const escape = CONTEXT_DIRS[lowestDangerIdx];
    return { x: escape.x, y: escape.y };
  }

  // Blend the winning slot with its immediate ±2 neighbors for smooth sub-slot angles
  let outX = 0;
  let outY = 0;
  const threshold = bestWeight * 0.45;
  for (let delta = -2; delta <= 2; delta++) {
    const idx = (bestIdx + delta + CONTEXT_SLOTS) & 15;
    const w = weights[idx];
    if (w >= threshold) {
      const slot = CONTEXT_DIRS[idx];
      outX += slot.x * w;
      outY += slot.y * w;
    }
  }

  const outLen = Math.hypot(outX, outY);
  if (outLen < 1e-6) {
    const fallback = CONTEXT_DIRS[bestIdx];
    return { x: fallback.x, y: fallback.y };
  }

  return { x: outX / outLen, y: outY / outLen };
}
