import { ANIMATION_SPEED } from './settings';
import {
  type Collidable,
  type DrawableImage,
  type GameSprite,
  Rect,
  type SpriteType,
  type Vec2,
} from './types';

export type ObstacleBox = Rect | Collidable;

function extractObstacleHitbox(obstacle: ObstacleBox): Rect | null {
  if (obstacle instanceof Rect) {
    return obstacle;
  }
  if (obstacle.alive === false) {
    return null;
  }
  return obstacle.hitbox;
}

/**
 * Normalizes a 2D direction vector to unit length so diagonal movement
 * has the exact same speed as cardinal movement.
 */
export function normalizeDirection(direction: Vec2): Vec2 {
  const length = Math.hypot(direction.x, direction.y);
  if (length === 0) {
    return { x: 0, y: 0 };
  }
  return {
    x: direction.x / length,
    y: direction.y / length,
  };
}

/**
 * Moves a hitbox along the X axis and resolves collisions against obstacle hitboxes.
 */
export function moveAndCollideX(
  hitbox: Rect,
  deltaX: number,
  obstacles: readonly ObstacleBox[],
): void {
  if (deltaX === 0) {
    return;
  }
  hitbox.x += deltaX;
  for (const obstacle of obstacles) {
    const obstacleHitbox = extractObstacleHitbox(obstacle);
    if (!obstacleHitbox || obstacleHitbox === hitbox) {
      continue;
    }
    if (hitbox.intersects(obstacleHitbox)) {
      if (deltaX > 0) {
        hitbox.right = obstacleHitbox.left;
      } else if (deltaX < 0) {
        hitbox.left = obstacleHitbox.right;
      }
    }
  }
}

/**
 * Moves a hitbox along the Y axis and resolves collisions against obstacle hitboxes.
 */
export function moveAndCollideY(
  hitbox: Rect,
  deltaY: number,
  obstacles: readonly ObstacleBox[],
): void {
  if (deltaY === 0) {
    return;
  }
  hitbox.y += deltaY;
  for (const obstacle of obstacles) {
    const obstacleHitbox = extractObstacleHitbox(obstacle);
    if (!obstacleHitbox || obstacleHitbox === hitbox) {
      continue;
    }
    if (hitbox.intersects(obstacleHitbox)) {
      if (deltaY > 0) {
        hitbox.bottom = obstacleHitbox.top;
      } else if (deltaY < 0) {
        hitbox.top = obstacleHitbox.bottom;
      }
    }
  }
}

/**
 * Performs normalized X-then-Y axis-separated movement and collision,
 * then synchronizes the render rect center to the hitbox center.
 */
export function resolveAxisSeparatedMove(
  hitbox: Rect,
  rect: Rect,
  direction: Vec2,
  speed: number,
  obstacles: readonly ObstacleBox[],
): Vec2 {
  const normalized = normalizeDirection(direction);
  const deltaX = normalized.x * speed;
  const deltaY = normalized.y * speed;

  moveAndCollideX(hitbox, deltaX, obstacles);
  moveAndCollideY(hitbox, deltaY, obstacles);
  rect.center = hitbox.center;

  return normalized;
}

export abstract class Entity implements GameSprite, Collidable {
  public abstract readonly spriteType: SpriteType;
  public image: DrawableImage | null = null;
  public rect: Rect;
  public hitbox: Rect;
  public alpha = 1;
  public alive = true;

  public frameIndex = 0;
  public animationSpeed: number = ANIMATION_SPEED;
  public direction: Vec2 = { x: 0, y: 0 };

  protected obstacleSprites: readonly Collidable[];

  constructor(
    rect: Rect,
    hitbox: Rect,
    obstacleSprites: readonly Collidable[],
  ) {
    this.rect = rect;
    this.hitbox = hitbox;
    this.obstacleSprites = obstacleSprites;
  }

  public move(speed: number): void {
    const normalized = resolveAxisSeparatedMove(
      this.hitbox,
      this.rect,
      this.direction,
      speed,
      this.obstacleSprites,
    );
    this.direction.x = normalized.x;
    this.direction.y = normalized.y;
  }

  /**
   * Returns 1 or 0 from sin(nowMs) for invulnerability blink (equivalent to Pygame's 255 / 0 wave_value).
   */
  public waveValue(nowMs: number): number {
    return Math.sin(nowMs) >= 0 ? 1 : 0;
  }
}
