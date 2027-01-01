import type { CsvGrid } from './mapLoader';
import {
  BOUNDARY_TILE_ID,
  EMPTY_TILE_ID,
  FIXED_DT,
  FRENZY_DURATION_MS,
  MAP_COLS,
  MAP_ROWS,
  RELIC_ORDER,
  TILESIZE,
  UI_FONT_FAMILY,
} from './settings';
import {
  type DrawableImage,
  type GameSprite,
  type LightSource,
  type PickupKind,
  Rect,
  type RelicId,
  type Vec2,
} from './types';
import {
  drawKeycap,
  drawOrnatePanel,
  drawPixelCircle,
  drawPixelDashedCircle,
  drawPixelText,
  UI_PALETTE,
} from './uiTheme';

export interface TilePlacement {
  col: number;
  row: number;
  x: number;
  y: number;
}

export function tileKey(col: number, row: number): string {
  return `${col},${row}`;
}

/**
 * Builds a set of blocked tile keys ("col,row") from the real CSV boundary & object grids.
 * Tall Tiled objects occupy (col, row) and visually extend into (col, row - 1), so both
 * cells are treated as blocked to keep chests/shrines/fountains crisp and unobstructed.
 */
export function buildBlockedTileSet(
  boundaryGrid: CsvGrid,
  objectGrid: CsvGrid,
  grassGrid?: CsvGrid,
  includeGrass = false,
): Set<string> {
  const blocked = new Set<string>();

  for (let row = 0; row < boundaryGrid.length; row++) {
    const line = boundaryGrid[row];
    for (let col = 0; col < line.length; col++) {
      if (line[col] === BOUNDARY_TILE_ID) {
        blocked.add(tileKey(col, row));
      }
    }
  }

  for (let row = 0; row < objectGrid.length; row++) {
    const line = objectGrid[row];
    for (let col = 0; col < line.length; col++) {
      if (line[col] !== EMPTY_TILE_ID) {
        blocked.add(tileKey(col, row));
        if (row > 0) {
          blocked.add(tileKey(col, row - 1));
        }
      }
    }
  }

  if (includeGrass && grassGrid) {
    for (let row = 0; row < grassGrid.length; row++) {
      const line = grassGrid[row];
      for (let col = 0; col < line.length; col++) {
        if (line[col] !== EMPTY_TILE_ID) {
          blocked.add(tileKey(col, row));
        }
      }
    }
  }

  return blocked;
}

/**
 * Flood-fills from the player's spawn tile so interactive objects are guaranteed
 * to be placed inside the walkable island (never across outer water/void).
 */
export function computeReachableTiles(
  startCol: number,
  startRow: number,
  blockedSet: ReadonlySet<string>,
  cols: number = MAP_COLS,
  rows: number = MAP_ROWS,
): Set<string> {
  const reachable = new Set<string>();
  const startKey = tileKey(startCol, startRow);
  if (
    startCol < 0 ||
    startCol >= cols ||
    startRow < 0 ||
    startRow >= rows ||
    blockedSet.has(startKey)
  ) {
    return reachable;
  }

  reachable.add(startKey);
  const queue: Array<{ col: number; row: number }> = [
    { col: startCol, row: startRow },
  ];
  let head = 0;

  while (head < queue.length) {
    const current = queue[head++];
    const neighbors = [
      { col: current.col + 1, row: current.row },
      { col: current.col - 1, row: current.row },
      { col: current.col, row: current.row + 1 },
      { col: current.col, row: current.row - 1 },
    ];
    for (const next of neighbors) {
      if (next.col < 0 || next.col >= cols || next.row < 0 || next.row >= rows) {
        continue;
      }
      const key = tileKey(next.col, next.row);
      if (blockedSet.has(key) || reachable.has(key)) {
        continue;
      }
      reachable.add(key);
      queue.push(next);
    }
  }

  return reachable;
}

/**
 * Finds the nearest walkable tile to (col, row) guaranteed not to be in blockedSet
 * (or reservedSet) and inside reachableSet when provided.
 */
export function findNearestWalkableTile(
  col: number,
  row: number,
  blockedSet: ReadonlySet<string>,
  cols: number = MAP_COLS,
  rows: number = MAP_ROWS,
  reservedSet?: ReadonlySet<string>,
  reachableSet?: ReadonlySet<string>,
): TilePlacement {
  const startCol = Math.max(0, Math.min(cols - 1, Math.round(col)));
  const startRow = Math.max(0, Math.min(rows - 1, Math.round(row)));

  const isValid = (c: number, r: number): boolean => {
    if (c < 0 || c >= cols || r < 0 || r >= rows) {
      return false;
    }
    const key = tileKey(c, r);
    if (blockedSet.has(key)) {
      return false;
    }
    if (reservedSet?.has(key)) {
      return false;
    }
    if (reachableSet && reachableSet.size > 0 && !reachableSet.has(key)) {
      return false;
    }
    return true;
  };

  if (isValid(startCol, startRow)) {
    return {
      col: startCol,
      row: startRow,
      x: startCol * TILESIZE,
      y: startRow * TILESIZE,
    };
  }

  const maxRadius = Math.max(cols, rows);
  for (let radius = 1; radius <= maxRadius; radius++) {
    let best: { col: number; row: number; distSq: number } | null = null;
    const minC = Math.max(0, startCol - radius);
    const maxC = Math.min(cols - 1, startCol + radius);
    const minR = Math.max(0, startRow - radius);
    const maxR = Math.min(rows - 1, startRow + radius);

    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        if (
          Math.abs(c - startCol) !== radius &&
          Math.abs(r - startRow) !== radius
        ) {
          continue;
        }
        if (!isValid(c, r)) {
          continue;
        }
        const dc = c - startCol;
        const dr = r - startRow;
        const distSq = dc * dc + dr * dr;
        if (!best || distSq < best.distSq) {
          best = { col: c, row: r, distSq };
        }
      }
    }

    if (best) {
      return {
        col: best.col,
        row: best.row,
        x: best.col * TILESIZE,
        y: best.row * TILESIZE,
      };
    }
  }

  return {
    col: startCol,
    row: startRow,
    x: startCol * TILESIZE,
    y: startRow * TILESIZE,
  };
}

// ============================================================================
// Loot Pickups
// ============================================================================

const DEFAULT_PICKUP_VALUE: Readonly<Record<PickupKind, number>> = {
  heart: 25,
  mana: 20,
  gem: 60,
  frenzy: FRENZY_DURATION_MS,
  relic: 1,
};

export interface LootPickupConfig {
  x: number;
  y: number;
  kind: PickupKind;
  value?: number;
  relicId?: RelicId;
  vx?: number;
  vy?: number;
}

export class LootPickup implements GameSprite {
  public readonly spriteType = 'pickup' as const;
  public readonly kind: PickupKind;
  public readonly value: number;
  public readonly relicId?: RelicId;

  public image: DrawableImage | null = null;
  public pos: Vec2;
  public vel: Vec2;
  public rect: Rect;
  public alive = true;
  public ageMs = 0;
  public ttlMs: number;
  public readonly magnetRadius = 120;
  public readonly collectRadius = 32;

  private bounceZ = 0;
  private bounceVz = 3.2;

  constructor(config: LootPickupConfig) {
    this.kind = config.kind;
    this.value = config.value ?? DEFAULT_PICKUP_VALUE[config.kind];
    this.relicId = config.relicId;
    this.pos = { x: config.x, y: config.y };
    this.vel = { x: config.vx ?? 0, y: config.vy ?? 0 };
    this.rect = Rect.fromCenter(this.pos.x, this.pos.y, 24, 24);
    this.ttlMs = config.kind === 'relic' ? Number.POSITIVE_INFINITY : 30000;
  }

  /**
   * Steps bounce physics and magnetic attraction toward the player.
   * Returns true on the tick the player collects this pickup.
   */
  public updatePickup(playerCenter: Vec2, dtMs: number = FIXED_DT): boolean {
    if (!this.alive) {
      return false;
    }

    const safeDt = dtMs > 0 ? dtMs : FIXED_DT;
    const scale = safeDt / FIXED_DT;
    this.ageMs += safeDt;

    if (Number.isFinite(this.ttlMs)) {
      this.ttlMs -= safeDt;
      if (this.ttlMs <= 0) {
        this.alive = false;
        return false;
      }
    }

    // Pop bounce arc on spawn
    if (this.bounceZ > 0 || this.bounceVz > 0) {
      this.bounceZ += this.bounceVz * scale;
      this.bounceVz -= 0.32 * scale;
      if (this.bounceZ <= 0) {
        this.bounceZ = 0;
        this.bounceVz = Math.abs(this.bounceVz) > 1.2 ? -this.bounceVz * 0.35 : 0;
      }
    }

    // Horizontal drift damping
    this.pos.x += this.vel.x * scale;
    this.pos.y += this.vel.y * scale;
    const damping = Math.pow(0.86, scale);
    this.vel.x *= damping;
    this.vel.y *= damping;

    // Magnetic attraction after short spawn pop
    const dx = playerCenter.x - this.pos.x;
    const dy = playerCenter.y - this.pos.y;
    const dist = Math.hypot(dx, dy);

    if (this.ageMs >= 160 && dist <= this.magnetRadius && dist > 0.001) {
      const pull = (1 - dist / this.magnetRadius) * 6.5 + 2.2;
      this.pos.x += (dx / dist) * pull * scale;
      this.pos.y += (dy / dist) * pull * scale;
    }

    this.rect.centerX = this.pos.x;
    this.rect.centerY = this.pos.y;

    const finalDist = Math.hypot(
      playerCenter.x - this.pos.x,
      playerCenter.y - this.pos.y,
    );
    if (this.ageMs >= 120 && finalDist <= this.collectRadius) {
      this.alive = false;
      return true;
    }

    return false;
  }

  public getLightSource(): LightSource | null {
    if (this.kind === 'relic') {
      return {
        x: this.pos.x,
        y: this.pos.y,
        radius: 90,
        color: '#ffd166',
        intensity: 0.6,
      };
    }
    if (this.kind === 'frenzy') {
      return {
        x: this.pos.x,
        y: this.pos.y,
        radius: 70,
        color: '#ff6b35',
        intensity: 0.45,
      };
    }
    return null;
  }

  public draw(
    ctx: CanvasRenderingContext2D,
    screenX: number,
    screenY: number,
  ): void {
    if (!this.alive) {
      return;
    }

    // Blink gently during last 3 seconds before despawn
    if (this.ttlMs < 3000 && Math.floor(this.ageMs / 120) % 2 === 0) {
      return;
    }

    const cx = Math.round(screenX + this.rect.width / 2);
    const groundY = Math.round(screenY + this.rect.height - 2);
    const bob =
      Math.round(Math.sin(this.ageMs * 0.007) * 3) - Math.round(this.bounceZ);
    const cy = Math.round(screenY + this.rect.height / 2 + bob);

    ctx.save();
    ctx.imageSmoothingEnabled = false;

    // Ground shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fillRect(cx - 7, groundY - 2, 14, 4);

    switch (this.kind) {
      case 'heart': {
        // Dark border + crisp pixel heart
        ctx.fillStyle = '#1b0b12';
        ctx.fillRect(cx - 8, cy - 6, 7, 7);
        ctx.fillRect(cx + 1, cy - 6, 7, 7);
        ctx.fillRect(cx - 8, cy - 2, 16, 6);
        ctx.fillRect(cx - 6, cy + 3, 12, 4);
        ctx.fillRect(cx - 3, cy + 6, 6, 3);

        ctx.fillStyle = '#e63946';
        ctx.fillRect(cx - 6, cy - 4, 5, 5);
        ctx.fillRect(cx + 1, cy - 4, 5, 5);
        ctx.fillRect(cx - 6, cy - 1, 12, 4);
        ctx.fillRect(cx - 4, cy + 3, 8, 3);
        ctx.fillRect(cx - 2, cy + 5, 4, 2);

        ctx.fillStyle = '#ff99ac';
        ctx.fillRect(cx - 5, cy - 3, 2, 2);
        break;
      }

      case 'mana': {
        ctx.fillStyle = '#0c1829';
        ctx.fillRect(cx - 3, cy - 9, 6, 4);
        ctx.fillRect(cx - 6, cy - 5, 12, 8);
        ctx.fillRect(cx - 5, cy + 3, 10, 5);
        ctx.fillRect(cx - 3, cy + 7, 6, 2);

        ctx.fillStyle = '#3a86ff';
        ctx.fillRect(cx - 2, cy - 7, 4, 3);
        ctx.fillRect(cx - 4, cy - 4, 8, 7);
        ctx.fillRect(cx - 3, cy + 3, 6, 3);

        ctx.fillStyle = '#90e0ef';
        ctx.fillRect(cx - 2, cy - 3, 2, 4);
        ctx.fillRect(cx, cy - 5, 2, 2);
        break;
      }

      case 'gem': {
        ctx.fillStyle = '#0b1d1c';
        ctx.fillRect(cx - 4, cy - 9, 8, 18);
        ctx.fillRect(cx - 7, cy - 5, 14, 10);

        ctx.fillStyle = '#2ec4b6';
        ctx.fillRect(cx - 2, cy - 7, 4, 14);
        ctx.fillRect(cx - 5, cy - 4, 10, 8);

        ctx.fillStyle = '#cbf3f0';
        ctx.fillRect(cx - 3, cy - 4, 2, 5);
        ctx.fillRect(cx - 1, cy - 6, 2, 2);
        break;
      }

      case 'frenzy': {
        ctx.fillStyle = '#240b08';
        ctx.fillRect(cx - 7, cy - 8, 14, 16);
        ctx.fillStyle = '#ff6b35';
        ctx.fillRect(cx - 5, cy - 5, 10, 11);
        ctx.fillRect(cx - 3, cy - 8, 6, 4);
        ctx.fillStyle = '#ffd166';
        ctx.fillRect(cx - 3, cy - 2, 6, 6);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(cx - 1, cy, 2, 3);
        break;
      }

      case 'relic': {
        // Radiant golden amulet with orbiting sparkles
        ctx.fillStyle = '#1b1124';
        ctx.fillRect(cx - 9, cy - 9, 18, 18);
        ctx.fillStyle = '#ffd166';
        ctx.fillRect(cx - 7, cy - 7, 14, 14);
        ctx.fillStyle = '#9d4edd';
        ctx.fillRect(cx - 4, cy - 4, 8, 8);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(cx - 2, cy - 2, 4, 4);

        const orbit = this.ageMs * 0.006;
        for (let i = 0; i < 3; i++) {
          const a = orbit + (i * Math.PI * 2) / 3;
          const sx = Math.round(cx + Math.cos(a) * 12);
          const sy = Math.round(cy + Math.sin(a) * 12);
          ctx.fillStyle = '#fff3b0';
          ctx.fillRect(sx - 1, sy - 1, 3, 3);
        }
        break;
      }
    }

    ctx.restore();
  }
}

export function rollEnemyLootDrops(
  pos: Vec2,
  isElite: boolean,
  unownedRelics: readonly RelicId[] = [],
  rng: () => number = Math.random,
): LootPickup[] {
  const drops: LootPickup[] = [];
  const spawnWithPop = (kind: PickupKind, relicId?: RelicId): void => {
    const angle = rng() * Math.PI * 2;
    const speed = 1.6 + rng() * 2.2;
    drops.push(
      new LootPickup({
        x: pos.x,
        y: pos.y,
        kind,
        relicId,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
      }),
    );
  };

  if (isElite) {
    // Guaranteed rich loot for Elites
    spawnWithPop('gem');
    spawnWithPop('gem');
    spawnWithPop(rng() < 0.55 ? 'heart' : 'mana');
    if (unownedRelics.length > 0 && rng() < 0.35) {
      const picked =
        unownedRelics[Math.floor(rng() * unownedRelics.length) % unownedRelics.length];
      spawnWithPop('relic', picked);
    } else if (rng() < 0.45) {
      spawnWithPop('frenzy');
    }
    return drops;
  }

  // Standard enemy drops
  if (rng() < 0.65) {
    spawnWithPop('gem');
  }
  if (rng() < 0.45) {
    spawnWithPop(rng() < 0.55 ? 'heart' : 'mana');
  }
  if (rng() < 0.12) {
    spawnWithPop('frenzy');
  }

  return drops;
}

export function rollGrassLootDrop(
  pos: Vec2,
  rng: () => number = Math.random,
): LootPickup | null {
  const roll = rng();
  if (roll > 0.2) {
    return null;
  }
  const kind: PickupKind = roll < 0.08 ? 'heart' : roll < 0.14 ? 'mana' : 'gem';
  const angle = rng() * Math.PI * 2;
  return new LootPickup({
    x: pos.x,
    y: pos.y,
    kind,
    vx: Math.cos(angle) * 1.4,
    vy: Math.sin(angle) * 1.4,
  });
}

// ============================================================================
// Treasure Chests (6 unique Relics + EXP)
// ============================================================================

export interface ChestOpenResult {
  exp: number;
  relicId: RelicId;
}

export class TreasureChest implements GameSprite {
  public readonly spriteType = 'chest' as const;
  public readonly id: number;
  public readonly col: number;
  public readonly row: number;
  public readonly relicId: RelicId;
  public readonly expReward: number;

  public image: DrawableImage | null = null;
  public rect: Rect;
  public hitbox: Rect;
  public alive = true;
  public opened = false;
  public playerNearby = false;
  public suppressPrompt = false;

  private animMs = 0;

  constructor(
    id: number,
    col: number,
    row: number,
    relicId: RelicId,
    expReward = 180,
  ) {
    this.id = id;
    this.col = col;
    this.row = row;
    this.relicId = relicId;
    this.expReward = expReward;

    const worldX = col * TILESIZE + 8;
    const worldY = row * TILESIZE + 10;
    this.rect = new Rect(worldX, worldY, 48, 44);
    this.hitbox = this.rect.inflate(-6, -12);
  }

  public canInteract(playerRect: Rect): boolean {
    if (this.opened) {
      return false;
    }
    const dist = Math.hypot(
      playerRect.centerX - this.rect.centerX,
      playerRect.centerY - this.rect.centerY,
    );
    return dist <= 82 || playerRect.inflate(24, 24).intersects(this.rect);
  }

  public open(): ChestOpenResult | null {
    if (this.opened) {
      return null;
    }
    this.opened = true;
    this.playerNearby = false;
    return {
      exp: this.expReward,
      relicId: this.relicId,
    };
  }

  public update(_nowMs: number): void {
    this.animMs += FIXED_DT;
  }

  public getLightSource(): LightSource | null {
    if (this.opened) {
      return null;
    }
    return {
      x: this.rect.centerX,
      y: this.rect.centerY,
      radius: 95,
      color: '#ffd166',
      intensity: 0.42,
    };
  }

  public draw(
    ctx: CanvasRenderingContext2D,
    screenX: number,
    screenY: number,
  ): void {
    const x = Math.round(screenX);
    const y = Math.round(screenY);
    const w = this.rect.width;
    const h = this.rect.height;

    ctx.save();
    ctx.imageSmoothingEnabled = false;

    // Ground shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
    ctx.fillRect(x + 2, y + h - 4, w - 4, 8);

    // Outer dark pixel frame
    ctx.fillStyle = UI_PALETTE.panelOutline;
    ctx.fillRect(x, y + 6, w, h - 8);

    if (!this.opened) {
      // Closed beveled wooden lid & body
      ctx.fillStyle = '#753910';
      ctx.fillRect(x + 3, y + 9, w - 6, h - 14);
      // Curved lid upper half with highlight & plank seam
      ctx.fillStyle = '#a85a22';
      ctx.fillRect(x + 3, y + 9, w - 6, 13);
      ctx.fillStyle = '#cc7a38';
      ctx.fillRect(x + 4, y + 10, w - 8, 3);
      ctx.fillStyle = '#57280a';
      ctx.fillRect(x + 3, y + 29, w - 6, 2);
      ctx.fillRect(x + 3, y + h - 8, w - 6, 3);

      // Antique gold straps, rivets & beveled trim
      ctx.fillStyle = UI_PALETTE.goldDark;
      ctx.fillRect(x + 3, y + 22, w - 6, 3);
      ctx.fillStyle = UI_PALETTE.gold;
      ctx.fillRect(x + 3, y + 9, w - 6, 3);
      ctx.fillRect(x + 3, y + 20, w - 6, 3);
      ctx.fillRect(x + 8, y + 9, 4, h - 14);
      ctx.fillRect(x + w - 12, y + 9, 4, h - 14);

      // Specular highlight pixels on gold trim & rivets
      ctx.fillStyle = UI_PALETTE.goldBright;
      ctx.fillRect(x + 4, y + 9, w - 8, 1);
      ctx.fillRect(x + 9, y + 13, 2, 2);
      ctx.fillRect(x + w - 11, y + 13, 2, 2);
      ctx.fillRect(x + 9, y + 32, 2, 2);
      ctx.fillRect(x + w - 11, y + 32, 2, 2);

      // Sculpted center lock clasp + periodic gleam
      ctx.fillStyle = UI_PALETTE.panelOutline;
      ctx.fillRect(x + w / 2 - 6, y + 17, 12, 13);
      ctx.fillStyle = UI_PALETTE.goldDark;
      ctx.fillRect(x + w / 2 - 4, y + 19, 8, 9);
      ctx.fillStyle = UI_PALETTE.gold;
      ctx.fillRect(x + w / 2 - 4, y + 19, 8, 7);
      const claspGlint = Math.floor(this.animMs / 320) % 5 === 0;
      ctx.fillStyle = claspGlint ? '#ffffff' : UI_PALETTE.goldBright;
      ctx.fillRect(x + w / 2 - 3, y + 19, 6, 2);
      ctx.fillStyle = UI_PALETTE.panelOutline;
      ctx.fillRect(x + w / 2 - 1, y + 22, 2, 4);

      // Twinkling golden shimmer sparkles above closed chest
      const twinkle = Math.floor(this.animMs / 220) % 4;
      const sx = x + 10 + twinkle * 8;
      const sy = y + 2 - (twinkle % 2) * 4;
      ctx.fillStyle = UI_PALETTE.goldBright;
      ctx.fillRect(sx, sy, 4, 4);
      ctx.fillRect(sx + 1, sy - 2, 2, 8);
      ctx.fillRect(sx - 2, sy + 1, 8, 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(sx + 1, sy + 1, 2, 2);

      // Bobbing warm carved-oak & ivory keycap prompt when player is nearby & not in active combat
      if (this.playerNearby && !this.suppressPrompt) {
        drawInteractPrompt(
          ctx,
          x + Math.floor(w / 2),
          y - 32,
          'F',
          'OPEN',
          UI_PALETTE.gold,
          this.animMs,
        );
      }
    } else {
      // Opened chest lid flipped back with bevel highlight
      ctx.fillStyle = UI_PALETTE.panelOutline;
      ctx.fillRect(x, y, w, 16);
      ctx.fillStyle = '#6b3410';
      ctx.fillRect(x + 3, y + 3, w - 6, 10);
      ctx.fillStyle = UI_PALETTE.gold;
      ctx.fillRect(x + 3, y + 3, w - 6, 3);
      ctx.fillStyle = UI_PALETTE.goldBright;
      ctx.fillRect(x + 4, y + 3, w - 8, 1);

      // Warm glowing interior + beveled base
      ctx.fillStyle = '#2d1c12';
      ctx.fillRect(x + 3, y + 16, w - 6, 10);
      ctx.fillStyle = 'rgba(245, 197, 66, 0.35)';
      ctx.fillRect(x + 7, y + 17, w - 14, 7);
      ctx.fillStyle = '#8b4513';
      ctx.fillRect(x + 3, y + 24, w - 6, h - 29);
      ctx.fillStyle = UI_PALETTE.gold;
      ctx.fillRect(x + 3, y + 24, w - 6, 3);
      ctx.fillRect(x + 8, y + 24, 4, h - 29);
      ctx.fillRect(x + w - 12, y + 24, 4, h - 29);
    }

    ctx.restore();
  }
}

// ============================================================================
// Ancient Relic Shrines (3 total -> Awaken Boss!)
// ============================================================================

export class RelicShrine implements GameSprite {
  public readonly spriteType = 'shrine' as const;
  public readonly id: number;
  public readonly name: string;
  public readonly col: number;
  public readonly row: number;

  public image: DrawableImage | null = null;
  public rect: Rect;
  public hitbox: Rect;
  public alive = true;
  public activated = false;
  public playerNearby = false;
  public suppressPrompt = false;

  private animMs = 0;

  constructor(id: number, name: string, col: number, row: number) {
    this.id = id;
    this.name = name;
    this.col = col;
    this.row = row;

    const worldX = col * TILESIZE + 4;
    const worldY = row * TILESIZE - 8;
    this.rect = new Rect(worldX, worldY, 56, 72);
    this.hitbox = new Rect(col * TILESIZE + 10, row * TILESIZE + 20, 44, 36);
  }

  public canInteract(playerRect: Rect): boolean {
    if (this.activated) {
      return false;
    }
    const dist = Math.hypot(
      playerRect.centerX - this.rect.centerX,
      playerRect.centerY - this.rect.centerY,
    );
    return dist <= 88 || playerRect.inflate(26, 26).intersects(this.rect);
  }

  public activate(): boolean {
    if (this.activated) {
      return false;
    }
    this.activated = true;
    this.playerNearby = false;
    return true;
  }

  public update(_nowMs: number): void {
    this.animMs += FIXED_DT;
  }

  public getLightSource(): LightSource {
    return {
      x: this.rect.centerX,
      y: this.rect.centerY,
      radius: this.activated ? 165 : 115,
      color: this.activated ? '#ffd166' : '#56cfe1',
      intensity: this.activated ? 0.65 : 0.45,
    };
  }

  public drawUnderlay(ctx: CanvasRenderingContext2D, offset: Vec2): void {
    const cx = Math.round(this.rect.centerX - offset.x);
    const cy = Math.round(this.rect.bottom - offset.y - 16);
    const pulse = Math.round(Math.sin(this.animMs * 0.006) * 3);
    const radius = 34 + pulse;
    const rot = this.animMs * 0.0014;

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    drawPixelCircle(
      ctx,
      cx,
      cy,
      Math.max(12, radius - 4),
      this.activated
        ? 'rgba(232, 179, 57, 0.18)'
        : 'rgba(46, 184, 153, 0.14)',
      4,
      true,
    );
    drawPixelDashedCircle(
      ctx,
      cx,
      cy,
      radius,
      this.activated ? UI_PALETTE.gold : UI_PALETTE.dashFill,
      4,
      10,
      rot,
    );
    ctx.restore();
  }

  public draw(
    ctx: CanvasRenderingContext2D,
    screenX: number,
    screenY: number,
  ): void {
    const x = Math.round(screenX);
    const y = Math.round(screenY);
    const cx = x + Math.floor(this.rect.width / 2);
    const bob = Math.round(Math.sin(this.animMs * 0.005) * 4);

    ctx.save();
    ctx.imageSmoothingEnabled = false;

    // Activated golden sky-beam behind crystal
    if (this.activated) {
      ctx.fillStyle = 'rgba(245, 197, 66, 0.2)';
      ctx.fillRect(cx - 13, y - 58, 26, 94);
      ctx.fillStyle = 'rgba(255, 241, 168, 0.36)';
      ctx.fillRect(cx - 5, y - 58, 10, 94);
    }

    // Carved multi-tiered pixel stone pedestal with top-left bevels & moss
    ctx.fillStyle = UI_PALETTE.panelOutline;
    ctx.fillRect(x + 4, y + 58, 48, 13);
    ctx.fillRect(x + 7, y + 36, 42, 26);

    // Lower base tier
    ctx.fillStyle = '#33415c';
    ctx.fillRect(x + 6, y + 60, 44, 9);
    ctx.fillStyle = '#5c677d';
    ctx.fillRect(x + 6, y + 60, 44, 3);
    // Ancient forest moss pixels at corners
    ctx.fillStyle = '#2d6a4f';
    ctx.fillRect(x + 6, y + 65, 6, 4);
    ctx.fillRect(x + 44, y + 64, 5, 5);
    ctx.fillStyle = '#52b788';
    ctx.fillRect(x + 7, y + 65, 3, 2);

    // Upper carved pillar body
    ctx.fillStyle = '#5c677d';
    ctx.fillRect(x + 10, y + 39, 36, 22);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(x + 10, y + 39, 36, 4);
    ctx.fillRect(x + 10, y + 39, 3, 20);
    ctx.fillStyle = '#33415c';
    ctx.fillRect(x + 43, y + 41, 3, 20);
    ctx.fillRect(x + 10, y + 58, 36, 3);

    // Etched glowing rune recess on pedestal front
    ctx.fillStyle = '#1b2232';
    ctx.fillRect(cx - 8, y + 45, 16, 12);
    const runeColor = this.activated ? UI_PALETTE.gold : UI_PALETTE.cyan;
    const runeHi = this.activated ? UI_PALETTE.goldBright : '#caf0f8';
    ctx.fillStyle = runeColor;
    ctx.fillRect(cx - 2, y + 46, 4, 10);
    ctx.fillRect(cx - 6, y + 49, 12, 3);
    ctx.fillRect(cx - 4, y + 54, 8, 2);
    ctx.fillStyle = runeHi;
    ctx.fillRect(cx - 1, y + 47, 2, 4);

    // Floating multi-faceted rune crystal above pedestal
    const cryY = y + 18 + bob;
    ctx.fillStyle = UI_PALETTE.panelOutline;
    ctx.fillRect(cx - 8, cryY - 12, 16, 24);
    ctx.fillRect(cx - 5, cryY - 16, 10, 32);

    ctx.fillStyle = this.activated ? UI_PALETTE.goldDark : '#0284c7';
    ctx.fillRect(cx - 6, cryY - 10, 12, 20);
    ctx.fillRect(cx - 3, cryY - 14, 6, 28);

    ctx.fillStyle = this.activated ? UI_PALETTE.gold : UI_PALETTE.cyan;
    ctx.fillRect(cx - 6, cryY - 10, 9, 18);
    ctx.fillRect(cx - 3, cryY - 14, 4, 24);

    ctx.fillStyle = runeHi;
    ctx.fillRect(cx - 4, cryY - 8, 3, 11);
    ctx.fillRect(cx - 2, cryY - 12, 2, 5);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(cx - 3, cryY - 8, 1, 4);

    // Pulsing orbiting rune sparkles around the crystal
    for (let i = 0; i < 3; i++) {
      const a = this.animMs * 0.004 + (i * Math.PI * 2) / 3;
      const sx = Math.round(cx + Math.cos(a) * 16);
      const sy = Math.round(cryY + Math.sin(a) * 9);
      ctx.fillStyle = runeHi;
      ctx.fillRect(sx - 1, sy - 1, 3, 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(sx, sy, 1, 1);
    }

    if (!this.activated && this.playerNearby && !this.suppressPrompt) {
      drawInteractPrompt(
        ctx,
        cx,
        y - 36,
        'F',
        'ACTIVATE',
        UI_PALETTE.dashFill,
        this.animMs,
      );
    }

    ctx.restore();
  }
}

export function areAllShrinesActivated(
  shrines: readonly RelicShrine[],
): boolean {
  return shrines.length > 0 && shrines.every((s) => s.activated);
}

// ============================================================================
// Healing Fountains (2 glowing springs)
// ============================================================================

export interface FountainHealResult {
  healedHp: number;
  restoredMp: number;
}

export class HealingFountain implements GameSprite {
  public readonly spriteType = 'fountain' as const;
  public readonly id: number;
  public readonly col: number;
  public readonly row: number;
  public readonly healRadius = 86;

  public image: DrawableImage | null = null;
  public rect: Rect;
  public alive = true;

  private animMs = 0;

  constructor(id: number, col: number, row: number) {
    this.id = id;
    this.col = col;
    this.row = row;
    this.rect = new Rect(col * TILESIZE, row * TILESIZE, TILESIZE, TILESIZE);
  }

  public isPlayerInRange(playerCenter: Vec2): boolean {
    const dist = Math.hypot(
      playerCenter.x - this.rect.centerX,
      playerCenter.y - this.rect.centerY,
    );
    return dist <= this.healRadius;
  }

  public applyHealing(
    player: {
      health: number;
      energy: number;
      stats: { health: number; energy: number };
    },
    dtMs: number = FIXED_DT,
  ): FountainHealResult {
    const seconds = Math.max(0, dtMs) / 1000;
    const prevHp = player.health;
    const prevMp = player.energy;

    player.health = Math.min(player.stats.health, player.health + 22 * seconds);
    player.energy = Math.min(player.stats.energy, player.energy + 18 * seconds);

    return {
      healedHp: player.health - prevHp,
      restoredMp: player.energy - prevMp,
    };
  }

  public update(_nowMs: number): void {
    this.animMs += FIXED_DT;
  }

  public getLightSource(): LightSource {
    return {
      x: this.rect.centerX,
      y: this.rect.centerY,
      radius: 140,
      color: '#48f5c7',
      intensity: 0.55,
    };
  }

  public drawUnderlay(ctx: CanvasRenderingContext2D, offset: Vec2): void {
    const cx = Math.round(this.rect.centerX - offset.x);
    const cy = Math.round(this.rect.centerY - offset.y);
    const pulse = Math.round(Math.sin(this.animMs * 0.005) * 4);
    const rot = this.animMs * 0.001;

    ctx.save();
    drawPixelDashedCircle(
      ctx,
      cx,
      cy,
      this.healRadius - 8 + pulse,
      'rgba(46, 184, 153, 0.55)',
      4,
      16,
      rot,
    );
    ctx.restore();
  }

  public draw(
    ctx: CanvasRenderingContext2D,
    screenX: number,
    screenY: number,
  ): void {
    const x = Math.round(screenX);
    const y = Math.round(screenY);
    const cx = x + 32;
    const cy = y + 32;

    ctx.save();
    ctx.imageSmoothingEnabled = false;

    // Sculpted beveled stone basin rim with mossy corners
    ctx.fillStyle = UI_PALETTE.panelOutline;
    ctx.fillRect(x + 4, y + 10, 56, 46);
    ctx.fillStyle = '#415a77';
    ctx.fillRect(x + 6, y + 12, 52, 42);
    ctx.fillStyle = '#8fa3be';
    ctx.fillRect(x + 6, y + 12, 52, 4);
    ctx.fillRect(x + 6, y + 12, 4, 40);
    ctx.fillStyle = '#273852';
    ctx.fillRect(x + 10, y + 16, 44, 34);

    // Mossy stone accents on rim corners
    ctx.fillStyle = '#2d6a4f';
    ctx.fillRect(x + 6, y + 48, 7, 5);
    ctx.fillRect(x + 51, y + 12, 6, 5);
    ctx.fillStyle = '#52b788';
    ctx.fillRect(x + 7, y + 49, 4, 2);
    ctx.fillRect(x + 52, y + 13, 3, 2);

    // Deep layered emerald-cyan spring water
    ctx.fillStyle = '#049a76';
    ctx.fillRect(x + 12, y + 18, 40, 30);
    ctx.fillStyle = '#06d6a0';
    ctx.fillRect(x + 14, y + 20, 36, 26);
    ctx.fillStyle = '#48f5c7';
    ctx.fillRect(x + 18, y + 23, 28, 20);

    // Concentric expanding 4px stepped-pixel ripple rings (unified 4px world art grid)
    const rPhase1 = (this.animMs * 0.012) % 14;
    const rPhase2 = (this.animMs * 0.012 + 7) % 14;
    for (const r of [rPhase1, rPhase2]) {
      const rx = Math.max(4, Math.round(r * 1.15));
      const ry = Math.max(4, Math.round(r * 0.72));
      ctx.globalAlpha = Math.max(0.22, 1 - r / 14);
      drawWorldPixelEllipse(ctx, cx, cy + 1, rx, ry, '#d8fff5', 4, false);
    }
    ctx.globalAlpha = 1;

    // Bright water centerpiece glint
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(cx - 2, cy - 1, 4, 3);

    // Rising emerald healing motes & tiny pixel '+' sparkles
    for (let i = 0; i < 5; i++) {
      const cycle = ((this.animMs * 0.028 + i * 9) % 34) / 34;
      const mx = Math.round(
        cx - 14 + i * 7 + Math.sin(cycle * 6 + i) * 2.5,
      );
      const my = Math.round(cy + 6 - cycle * 38);
      ctx.globalAlpha = Math.max(0, 1 - cycle);
      if (i % 2 === 0) {
        // Tiny pixel healing cross '+'
        ctx.fillStyle = '#b7ffd8';
        ctx.fillRect(mx - 2, my, 5, 1);
        ctx.fillRect(mx, my - 2, 1, 5);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(mx, my, 1, 1);
      } else {
        ctx.fillStyle = '#80ffdb';
        ctx.fillRect(mx - 1, my - 1, 3, 3);
      }
    }

    ctx.restore();
  }
}

// ============================================================================
// Shared UI Helper + Scenic World Spawners
// ============================================================================

function drawWorldPixelEllipse(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  color: string,
  pixelSize = 3,
  filled = false,
): void {
  const p = Math.max(1, Math.round(pixelSize));
  if (rx <= 0 || ry <= 0) {
    return;
  }

  ctx.fillStyle = color;
  if (filled) {
    const grx = Math.max(1, Math.round(rx / p));
    const gry = Math.max(1, Math.round(ry / p));
    const gcx = Math.round(cx / p);
    const gcy = Math.round(cy / p);
    for (let dy = -gry; dy <= gry; dy++) {
      const normY = dy / gry;
      const span = Math.floor(grx * Math.sqrt(Math.max(0, 1 - normY * normY)));
      ctx.fillRect((gcx - span) * p, (gcy + dy) * p, (span * 2 + 1) * p, p);
    }
    return;
  }

  const steps = Math.max(24, Math.ceil(((rx + ry) * Math.PI) / p) * 2);
  let lastGx = Number.NaN;
  let lastGy = Number.NaN;
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const gx = Math.round((cx + Math.cos(a) * rx) / p);
    const gy = Math.round((cy + Math.sin(a) * ry) / p);
    if (gx === lastGx && gy === lastGy) {
      continue;
    }
    lastGx = gx;
    lastGy = gy;
    ctx.fillRect(gx * p, gy * p, p, p);
  }
}

function drawInteractPrompt(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  topY: number,
  keyLabel: string,
  actionText: string,
  accentColor: string,
  animMs: number,
): void {
  const bob = Math.round(Math.sin(animMs * 0.0065) * 3);
  const py = Math.floor(topY + bob);
  const labelFont = `10px "${UI_FONT_FAMILY}", monospace`;
  const keyFont = `9px "${UI_FONT_FAMILY}", monospace`;

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  ctx.font = keyFont;
  const measuredKey = ctx.measureText ? ctx.measureText(keyLabel).width : 0;
  const keyW = Math.max(
    22,
    Math.ceil(Math.max(measuredKey, keyLabel.length * 7.65)) + 12,
  );

  ctx.font = labelFont;
  const measuredText = ctx.measureText ? ctx.measureText(actionText).width : 0;
  const textW = Math.max(measuredText, actionText.length * 9);
  const padX = 8;
  const gap = 6;
  const pillW = Math.ceil(padX * 2 + keyW + gap + textW);
  const pillH = 28;
  const left = Math.floor(centerX - pillW / 2);

  // Sleek warm carved-oak & antique-brass pill (zero cold navy)
  drawOrnatePanel(ctx, left, py, pillW, pillH, {
    variant: 'wood',
    cornerRivets: false,
    notchCorners: true,
    alpha: 0.96,
  });

  // Chunky pixel downward pointer chevron below pill
  const cx = Math.floor(centerX);
  ctx.fillStyle = UI_PALETTE.inkOutline;
  ctx.fillRect(cx - 4, py + pillH - 1, 9, 3);
  ctx.fillRect(cx - 2, py + pillH + 2, 5, 2);
  ctx.fillStyle = accentColor;
  ctx.fillRect(cx - 2, py + pillH - 1, 5, 2);
  ctx.fillRect(cx - 1, py + pillH + 1, 3, 2);

  // Carved-ivory 3D keycap + crisp shadowed parchment label
  const drawnKeyW = drawKeycap(ctx, keyLabel, left + padX, py + 4, {
    size: 'sm',
    accentColor,
    align: 'left',
  });
  drawPixelText(ctx, actionText, left + padX + drawnKeyW + gap, py + 14, {
    font: labelFont,
    color: UI_PALETTE.parchmentLight,
    outlineColor: UI_PALETTE.inkOutline,
    outlineWidth: 2,
    shadowOffset: 1,
    align: 'left',
    baseline: 'middle',
  });

  ctx.restore();
}

const CHEST_CANDIDATE_SPOTS: ReadonlyArray<{
  col: number;
  row: number;
  relicId: RelicId;
}> = [
  // Chest 1: right beside player spawn (33, 21) so player discovers it immediately!
  { col: 30, row: 20, relicId: RELIC_ORDER[3] }, // flame_ring
  // Chest 2: northern sanctuary courtyard
  { col: 24, row: 8, relicId: RELIC_ORDER[0] }, // vampire_fang
  // Chest 3: northwest grove
  { col: 13, row: 6, relicId: RELIC_ORDER[2] }, // wind_boots
  // Chest 4: western forest clearing
  { col: 10, row: 22, relicId: RELIC_ORDER[1] }, // thunder_charm
  // Chest 5: southwest ruin clearing
  { col: 24, row: 39, relicId: RELIC_ORDER[4] }, // arcane_pendant
  // Chest 6: southeast island temple
  { col: 45, row: 41, relicId: RELIC_ORDER[5] }, // crit_emblem
];

const SHRINE_CANDIDATE_SPOTS: ReadonlyArray<{
  col: number;
  row: number;
  name: string;
}> = [
  { col: 32, row: 16, name: 'EMERALD GROVE SHRINE' },
  { col: 20, row: 22, name: 'SUNLIT MEADOW SHRINE' },
  { col: 35, row: 31, name: 'ANCIENT OVERLOOK SHRINE' },
];

const FOUNTAIN_CANDIDATE_SPOTS: ReadonlyArray<{
  col: number;
  row: number;
}> = [
  // Fountain 1: close to spawn!
  { col: 36, row: 23 },
  // Fountain 2: southeast island past southern bridge
  { col: 39, row: 39 },
];

export interface WorldInteractablesBundle {
  chests: TreasureChest[];
  shrines: RelicShrine[];
  fountains: HealingFountain[];
  blockedSet: Set<string>;
  reachableSet: Set<string>;
}

/**
 * Generates all 6 Treasure Chests, 3 Ancient Relic Shrines, and 2 Healing Fountains
 * using real CSV grids and flood-fill walkability guarantees.
 */
export function createWorldInteractables(
  boundaryGrid: CsvGrid,
  objectGrid: CsvGrid,
  grassGrid: CsvGrid | undefined,
  playerSpawnTile: { col: number; row: number },
): WorldInteractablesBundle {
  const rows = boundaryGrid.length || MAP_ROWS;
  const cols = boundaryGrid[0]?.length || MAP_COLS;

  const blockedSet = buildBlockedTileSet(boundaryGrid, objectGrid, grassGrid, false);
  const reachableSet = computeReachableTiles(
    playerSpawnTile.col,
    playerSpawnTile.row,
    blockedSet,
    cols,
    rows,
  );

  // Reserve player spawn tile so nothing spawns right on top of the player
  const reserved = new Set<string>([
    tileKey(playerSpawnTile.col, playerSpawnTile.row),
  ]);

  const chests: TreasureChest[] = CHEST_CANDIDATE_SPOTS.map((spot, idx) => {
    const placed = findNearestWalkableTile(
      spot.col,
      spot.row,
      blockedSet,
      cols,
      rows,
      reserved,
      reachableSet,
    );
    reserved.add(tileKey(placed.col, placed.row));
    return new TreasureChest(idx + 1, placed.col, placed.row, spot.relicId);
  });

  const shrines: RelicShrine[] = SHRINE_CANDIDATE_SPOTS.map((spot, idx) => {
    const placed = findNearestWalkableTile(
      spot.col,
      spot.row,
      blockedSet,
      cols,
      rows,
      reserved,
      reachableSet,
    );
    reserved.add(tileKey(placed.col, placed.row));
    return new RelicShrine(idx + 1, spot.name, placed.col, placed.row);
  });

  const fountains: HealingFountain[] = FOUNTAIN_CANDIDATE_SPOTS.map(
    (spot, idx) => {
      const placed = findNearestWalkableTile(
        spot.col,
        spot.row,
        blockedSet,
        cols,
        rows,
        reserved,
        reachableSet,
      );
      reserved.add(tileKey(placed.col, placed.row));
      return new HealingFountain(idx + 1, placed.col, placed.row);
    },
  );

  return {
    chests,
    shrines,
    fountains,
    blockedSet,
    reachableSet,
  };
}

function hasClearBossFootprint(
  col: number,
  row: number,
  blockedSet: ReadonlySet<string>,
  cols: number,
  rows: number,
  reachableSet?: ReadonlySet<string>,
): boolean {
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      const c = col + dc;
      const r = row + dr;
      if (c < 0 || c >= cols || r < 0 || r >= rows) {
        return false;
      }
      const key = tileKey(c, r);
      if (blockedSet.has(key)) {
        return false;
      }
      if (reachableSet && reachableSet.size > 0 && !reachableSet.has(key)) {
        return false;
      }
    }
  }
  return true;
}

/**
 * Resolves a guaranteed 3x3 obstacle-free clearing spawn position for the Boss
 * (accommodating its 134x110 hitbox without Frame-0 wall ejection), safely spaced
 * away from the player so awakening is dramatic and fair.
 */
export function resolveBossSpawnPosition(
  blockedSet: ReadonlySet<string>,
  reachableSet: ReadonlySet<string> | undefined,
  playerCenter: Vec2,
  cols: number = MAP_COLS,
  rows: number = MAP_ROWS,
): Vec2 {
  // Verified spacious obstacle-free clearings on the real island map (>= 158x134 clearance)
  const candidateSpots: ReadonlyArray<{ col: number; row: number }> = [
    { col: 32, row: 21 },
    { col: 33, row: 15 },
    { col: 19, row: 25 },
    { col: 38, row: 29 },
  ];

  // 1. Prefer a verified 3x3 obstacle-free clearing at least ~220px from the player
  for (const spot of candidateSpots) {
    if (
      !hasClearBossFootprint(
        spot.col,
        spot.row,
        blockedSet,
        cols,
        rows,
        reachableSet,
      )
    ) {
      continue;
    }
    const centerX = spot.col * TILESIZE + TILESIZE / 2;
    const centerY = spot.row * TILESIZE + TILESIZE / 2;
    if (
      Math.hypot(centerX - playerCenter.x, centerY - playerCenter.y) >= 220
    ) {
      return { x: centerX, y: centerY };
    }
  }

  // 2. Fallback: first verified 3x3 obstacle-free clearing
  for (const spot of candidateSpots) {
    if (
      hasClearBossFootprint(
        spot.col,
        spot.row,
        blockedSet,
        cols,
        rows,
        reachableSet,
      )
    ) {
      return {
        x: spot.col * TILESIZE + TILESIZE / 2,
        y: spot.row * TILESIZE + TILESIZE / 2,
      };
    }
  }

  // 3. Generic custom-map fallback
  const fallback = findNearestWalkableTile(
    32,
    21,
    blockedSet,
    cols,
    rows,
    undefined,
    reachableSet,
  );
  return {
    x: fallback.x + TILESIZE / 2,
    y: fallback.y + TILESIZE / 2,
  };
}
