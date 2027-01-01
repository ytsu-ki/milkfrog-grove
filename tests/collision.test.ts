import { describe, expect, it } from 'vitest';

import { sortSpritesByCenterY } from '../src/camera';
import {
  moveAndCollideX,
  moveAndCollideY,
  normalizeDirection,
  resolveAxisSeparatedMove,
} from '../src/entity';
import { HITBOX_OFFSET, PLAYER_INITIAL_STATS, TILESIZE } from '../src/settings';
import { Tile } from '../src/tile';
import { Rect, type Renderable } from '../src/types';

describe('Direction normalization', () => {
  it('returns zero vector for (0, 0) without NaN', () => {
    expect(normalizeDirection({ x: 0, y: 0 })).toEqual({ x: 0, y: 0 });
  });

  it('normalizes diagonal vectors to unit length so diagonal speed equals cardinal speed', () => {
    const speed = PLAYER_INITIAL_STATS.speed;
    const diagonals = [
      { x: 1, y: 1 },
      { x: 1, y: -1 },
      { x: -1, y: 1 },
      { x: -1, y: -1 },
    ];

    for (const dir of diagonals) {
      const normalized = normalizeDirection(dir);
      expect(Math.hypot(normalized.x, normalized.y)).toBeCloseTo(1, 10);

      const stepDistance = Math.hypot(normalized.x * speed, normalized.y * speed);
      expect(stepDistance).toBeCloseTo(speed, 10);
    }
  });

  it('preserves cardinal directions with exact speed', () => {
    const rect = new Rect(100, 100, 64, 64);
    const hitbox = rect.inflate(HITBOX_OFFSET.player.dx, HITBOX_OFFSET.player.dy);
    const startX = hitbox.x;
    const startY = hitbox.y;

    resolveAxisSeparatedMove(hitbox, rect, { x: 1, y: 0 }, 5, []);
    expect(hitbox.x - startX).toBeCloseTo(5, 10);
    expect(hitbox.y - startY).toBeCloseTo(0, 10);
    expect(rect.centerX).toBeCloseTo(hitbox.centerX, 10);
    expect(rect.centerY).toBeCloseTo(hitbox.centerY, 10);
  });
});

describe('Axis-separated X-then-Y collision and wall sliding', () => {
  it('slides smoothly along a vertical wall when moving diagonally into it without sticking or tunneling', () => {
    const wall = new Rect(160, 0, 64, 400);
    const rect = new Rect(100, 100, 64, 64);
    const hitbox = rect.inflate(HITBOX_OFFSET.player.dx, HITBOX_OFFSET.player.dy); // x=103, w=58 => right=161 -> move left first
    hitbox.right = wall.left - 2; // 2px away from wall
    rect.center = hitbox.center;

    const initialY = hitbox.y;
    const speed = 5;
    const expectedSlidePerTick = speed / Math.SQRT2;

    for (let tick = 1; tick <= 5; tick++) {
      resolveAxisSeparatedMove(hitbox, rect, { x: 1, y: 1 }, speed, [wall]);

      // Clamped flush against left face of vertical wall, never tunneling inside
      expect(hitbox.right).toBeCloseTo(wall.left, 10);
      expect(hitbox.intersects(wall)).toBe(false);

      // Slides cleanly downward along Y every tick
      expect(hitbox.y).toBeCloseTo(initialY + expectedSlidePerTick * tick, 10);

      // Render rect stays centered on hitbox
      expect(rect.centerX).toBeCloseTo(hitbox.centerX, 10);
      expect(rect.centerY).toBeCloseTo(hitbox.centerY, 10);
    }
  });

  it('slides smoothly along a horizontal wall when moving diagonally into it', () => {
    const ceiling = new Rect(0, 64, 400, 64); // bottom = 128
    const rect = new Rect(100, 120, 64, 64);
    const hitbox = rect.inflate(HITBOX_OFFSET.player.dx, HITBOX_OFFSET.player.dy);
    hitbox.top = ceiling.bottom + 1; // 1px below ceiling
    rect.center = hitbox.center;

    const initialX = hitbox.x;
    const speed = 5;
    const expectedSlidePerTick = speed / Math.SQRT2;

    for (let tick = 1; tick <= 5; tick++) {
      resolveAxisSeparatedMove(hitbox, rect, { x: -1, y: -1 }, speed, [ceiling]);

      // Clamped flush against bottom face of ceiling
      expect(hitbox.top).toBeCloseTo(ceiling.bottom, 10);
      expect(hitbox.intersects(ceiling)).toBe(false);

      // Slides cleanly leftward along X every tick
      expect(hitbox.x).toBeCloseTo(initialX - expectedSlidePerTick * tick, 10);
      expect(rect.centerX).toBeCloseTo(hitbox.centerX, 10);
      expect(rect.centerY).toBeCloseTo(hitbox.centerY, 10);
    }
  });

  it('stops cleanly inside an L-corner without overlapping either wall', () => {
    const rightWall = new Rect(200, 0, 64, 300);
    const bottomWall = new Rect(0, 200, 300, 64);
    const rect = new Rect(130, 130, 64, 64);
    const hitbox = rect.inflate(HITBOX_OFFSET.player.dx, HITBOX_OFFSET.player.dy);
    hitbox.right = rightWall.left - 1;
    hitbox.bottom = bottomWall.top - 1;
    rect.center = hitbox.center;

    resolveAxisSeparatedMove(hitbox, rect, { x: 1, y: 1 }, 5, [rightWall, bottomWall]);

    expect(hitbox.right).toBeCloseTo(rightWall.left, 10);
    expect(hitbox.bottom).toBeCloseTo(bottomWall.top, 10);
    expect(hitbox.intersects(rightWall)).toBe(false);
    expect(hitbox.intersects(bottomWall)).toBe(false);
  });

  it('resolves individual X and Y axis passes and ignores inactive obstacles', () => {
    const hitbox = new Rect(100, 100, 58, 38);
    const aliveObstacle = new Tile(160, 100, 'invisible');
    const deadObstacle = new Tile(120, 100, 'grass');
    deadObstacle.alive = false;

    moveAndCollideX(hitbox, 10, [deadObstacle, aliveObstacle]);
    expect(hitbox.right).toBe(aliveObstacle.hitbox.left);

    const floorObstacle = new Tile(100, 140, 'invisible');
    moveAndCollideY(hitbox, 10, [floorObstacle]);
    expect(hitbox.bottom).toBe(floorObstacle.hitbox.top);
  });
});

describe('Hitbox inflation and Tile anchors', () => {
  it('computes exact hitbox inflation for player, object, grass, and invisible', () => {
    const playerRect = new Rect(2112, 1344, 64, 64);
    const playerHitbox = playerRect.inflate(
      HITBOX_OFFSET.player.dx,
      HITBOX_OFFSET.player.dy,
    );
    expect(playerHitbox).toMatchObject({
      x: 2115,
      y: 1357,
      width: 58,
      height: 38,
    });
    expect(playerHitbox.center).toEqual(playerRect.center);

    const grassTile = new Tile(128, 256, 'grass', null, { width: 64, height: 64 });
    expect(grassTile.rect).toMatchObject({ x: 128, y: 256, width: 64, height: 64 });
    expect(grassTile.hitbox).toMatchObject({ x: 128, y: 261, width: 64, height: 54 });
    expect(grassTile.hitbox.center).toEqual(grassTile.rect.center);

    const invisibleTile = new Tile(64, 192, 'invisible');
    expect(invisibleTile.rect).toMatchObject({ x: 64, y: 192, width: 64, height: 64 });
    expect(invisibleTile.hitbox).toMatchObject({ x: 64, y: 192, width: 64, height: 64 });
  });

  it('anchors object tiles at (x, y - 64) and centers the inflated hitbox properly', () => {
    const x = 640;
    const y = 320;

    // 128x128 tree / statue object
    const treeTile = new Tile(x, y, 'object', null, { width: 128, height: 128 });
    expect(treeTile.rect).toMatchObject({
      x,
      y: y - TILESIZE,
      width: 128,
      height: 128,
    });
    expect(treeTile.hitbox).toMatchObject({
      x,
      y: y - TILESIZE + 20,
      width: 128,
      height: 88,
    });
    expect(treeTile.hitbox.centerX).toBe(treeTile.rect.centerX);
    expect(treeTile.hitbox.centerY).toBe(treeTile.rect.centerY);

    // 64x128 pillar object
    const pillarTile = new Tile(x, y, 'object', null, { width: 64, height: 128 });
    expect(pillarTile.rect).toMatchObject({
      x,
      y: y - TILESIZE,
      width: 64,
      height: 128,
    });
    expect(pillarTile.hitbox).toMatchObject({
      x,
      y: y - TILESIZE + 20,
      width: 64,
      height: 88,
    });
    expect(pillarTile.hitbox.center).toEqual(pillarTile.rect.center);
  });
});

describe('YSortCamera depth ordering', () => {
  it('draws player behind a tree when player centerY is smaller, and in front when larger', () => {
    const tree = new Tile(500, 500, 'object', null, { width: 128, height: 128 }); // rect.y = 436, centerY = 500
    const playerBehind: Renderable = {
      spriteType: 'player',
      image: null,
      rect: new Rect(532, 420, 64, 64), // centerY = 452 < 500
    };
    const playerInFront: Renderable = {
      spriteType: 'player',
      image: null,
      rect: new Rect(532, 510, 64, 64), // centerY = 542 > 500
    };

    const behindOrder = sortSpritesByCenterY([tree, playerBehind]);
    expect(behindOrder[0]).toBe(playerBehind);
    expect(behindOrder[1]).toBe(tree);

    const frontOrder = sortSpritesByCenterY([playerInFront, tree]);
    expect(frontOrder[0]).toBe(tree);
    expect(frontOrder[1]).toBe(playerInFront);
  });
});
