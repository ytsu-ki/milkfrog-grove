import { drawPixelRotatedSprite } from './assets';
import { FIXED_DT } from './settings';
import { drawPixelCircle } from './uiTheme';
import {
  type BowShotTier,
  type Collidable,
  type DrawableImage,
  type GameSprite,
  type LightSource,
  type ProjectileKind,
  type ProjectileOwner,
  Rect,
  type Vec2,
} from './types';

let nextProjectileId = 1;

export type ProjectileSpinMode = 'aim' | 'tumble' | 'upright';

export interface ProjectileConfig {
  x: number;
  y: number;
  vx: number;
  vy: number;
  damage: number;
  owner?: ProjectileOwner;
  radius?: number;
  color?: string;
  kind?: ProjectileKind;
  ttlMs?: number;
  piercing?: boolean;
  isCrit?: boolean;
  knockbackScale?: number;
  cutsGrass?: boolean;
  tier?: BowShotTier;
  sprite?: DrawableImage | null;
  nativeAngleOffset?: number;
  /** Optional animated CC0 frames for enemy bolts (ink / orb / boss_wave). */
  spriteFrames?: readonly DrawableImage[];
  /** Integer nearest-neighbor scale for sprite bolts (default 3). */
  spriteScale?: number;
  /** Rotation mode for sprite bolts: 'aim' (flight dir), 'tumble' (end-over-end), 'upright' (no flip + gentle bob). */
  spinMode?: ProjectileSpinMode;
}

export interface ProjectileVisual {
  frames?: readonly DrawableImage[];
  sprite?: DrawableImage | null;
  nativeAngleOffset?: number;
  scale?: number;
  spinMode?: ProjectileSpinMode;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) {
    return `rgba(255, 224, 102, ${alpha})`;
  }
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export interface ProjectileDamageTarget {
  readonly rect: Rect;
  alive: boolean;
  takeDirectDamage(
    amount: number,
    sourcePos: Vec2,
    nowMs: number,
    options?: {
      ignoreInvulnerability?: boolean;
      knockbackScale?: number;
      isCrit?: boolean;
      stunMs?: number;
      source?: 'weapon' | 'magic' | 'burn' | 'poison' | 'parry' | 'direct';
    },
  ): boolean;
}

const DEFAULT_RADIUS_BY_KIND: Readonly<Record<ProjectileKind, number>> = {
  ink: 9,
  orb: 8,
  boss_wave: 11,
  parried: 12,
  arrow: 7,
  power_arrow: 9,
};

const DEFAULT_COLOR_BY_KIND: Readonly<Record<ProjectileKind, string>> = {
  ink: '#9d4edd',
  orb: '#56cfe1',
  boss_wave: '#ff4d2e',
  parried: '#ffe066',
  arrow: '#faf0d7',
  power_arrow: '#ffe066',
};

const MAX_TRAIL_POINTS = 6;
const PARRY_SPEED_MULT = 2.0;
const PARRY_MIN_DAMAGE = 40;
const PARRY_STUN_MS = 600;

export class Projectile implements GameSprite {
  public readonly spriteType = 'projectile' as const;
  public readonly id: number;

  public image: DrawableImage | null = null;
  public owner: ProjectileOwner;
  public pos: Vec2;
  public rect: Rect;
  public vel: Vec2;
  public damage: number;
  public radius: number;
  public color: string;
  public kind: ProjectileKind;
  public parried = false;
  public alive = true;
  public ttlMs: number;
  public ageMs = 0;

  public readonly piercing: boolean;
  public readonly isCrit: boolean;
  public readonly knockbackScale: number;
  public readonly cutsGrass: boolean;
  public readonly tier?: BowShotTier;
  public readonly sprite: DrawableImage | null;
  public readonly nativeAngleOffset: number;
  public readonly spriteFrames: readonly DrawableImage[];
  public readonly spriteScale: number;
  public readonly spinMode: ProjectileSpinMode;
  public readonly hitTargets = new Set<object>();

  private readonly trail: Vec2[] = [];

  constructor(config: ProjectileConfig) {
    this.id = nextProjectileId++;
    this.owner = config.owner ?? 'enemy';
    this.kind = config.kind ?? 'ink';
    this.radius = config.radius ?? DEFAULT_RADIUS_BY_KIND[this.kind];
    this.color = config.color ?? DEFAULT_COLOR_BY_KIND[this.kind];
    this.damage = config.damage;
    this.ttlMs = config.ttlMs ?? 2400;
    this.pos = { x: config.x, y: config.y };
    this.vel = { x: config.vx, y: config.vy };
    this.piercing = config.piercing ?? this.kind === 'power_arrow';
    this.isCrit =
      config.isCrit ?? (this.kind === 'power_arrow' || this.kind === 'parried');
    this.knockbackScale =
      config.knockbackScale ??
      (this.kind === 'parried'
        ? 1.75
        : this.kind === 'power_arrow'
          ? 1.3
          : 0.9);
    this.cutsGrass =
      config.cutsGrass ?? (this.kind === 'arrow' || this.kind === 'power_arrow');
    this.tier = config.tier;
    this.sprite = config.sprite ?? null;
    this.nativeAngleOffset = config.nativeAngleOffset ?? 0;
    this.spriteFrames = config.spriteFrames ?? [];
    this.spriteScale = Math.max(1, Math.round(config.spriteScale ?? 3));
    this.spinMode = config.spinMode ?? 'aim';
    this.rect = Rect.fromCenter(
      this.pos.x,
      this.pos.y,
      this.radius * 2,
      this.radius * 2,
    );
  }

  public getTrail(): readonly Vec2[] {
    return this.trail;
  }

  public update(
    dtMs: number = FIXED_DT,
    obstacles?: readonly Collidable[],
  ): void {
    if (!this.alive) {
      return;
    }

    const safeDt = dtMs > 0 ? dtMs : FIXED_DT;
    const tickScale = safeDt / FIXED_DT;

    this.trail.push({ x: this.pos.x, y: this.pos.y });
    if (this.trail.length > MAX_TRAIL_POINTS) {
      this.trail.shift();
    }

    this.pos.x += this.vel.x * tickScale;
    this.pos.y += this.vel.y * tickScale;
    this.rect.centerX = this.pos.x;
    this.rect.centerY = this.pos.y;

    this.ageMs += safeDt;
    this.ttlMs -= safeDt;
    if (this.ttlMs <= 0) {
      this.alive = false;
      return;
    }

    if (obstacles) {
      for (const obstacle of obstacles) {
        if (obstacle.alive === false) {
          continue;
        }
        // Grass can be shot over (and optionally cut by arrows in Level); only solid walls & objects stop projectiles.
        if (
          obstacle.spriteType !== 'invisible' &&
          obstacle.spriteType !== 'object'
        ) {
          continue;
        }
        if (this.rect.intersects(obstacle.hitbox)) {
          this.alive = false;
          return;
        }
      }
    }
  }

  /**
   * Attempts to deflect an incoming enemy projectile with a player weapon hitbox
   * (accepts either a Rect or a custom overlap predicate such as swept-arc hitspheres).
   * Flips ownership to 'player', reverses and doubles velocity, turns bright gold,
   * and empowers damage to at least 40 (or 2x base).
   */
  public tryParry(
    attackHit: Rect | ((targetRect: Rect) => boolean),
    playerCenter: Vec2,
  ): boolean {
    if (!this.alive || this.owner !== 'enemy' || this.parried) {
      return false;
    }

    // Generous parry window around projectile for responsive feel
    const parryBox = this.rect.inflate(10, 10);
    const overlaps =
      typeof attackHit === 'function'
        ? attackHit(parryBox)
        : attackHit.intersects(parryBox);
    if (!overlaps) {
      return false;
    }

    this.owner = 'player';
    this.parried = true;
    this.kind = 'parried';
    this.color = DEFAULT_COLOR_BY_KIND.parried;
    this.radius = Math.max(this.radius, DEFAULT_RADIUS_BY_KIND.parried);
    this.damage = Math.max(PARRY_MIN_DAMAGE, Math.round(this.damage * 2));
    this.ttlMs = Math.max(this.ttlMs, 1800);

    const speed = Math.hypot(this.vel.x, this.vel.y);
    if (speed > 0.001) {
      this.vel.x = -this.vel.x * PARRY_SPEED_MULT;
      this.vel.y = -this.vel.y * PARRY_SPEED_MULT;
    } else {
      const dx = this.pos.x - playerCenter.x;
      const dy = this.pos.y - playerCenter.y;
      const dist = Math.hypot(dx, dy) || 1;
      this.vel.x = (dx / dist) * 8;
      this.vel.y = (dy / dist) * 8;
    }

    this.rect = Rect.fromCenter(
      this.pos.x,
      this.pos.y,
      this.radius * 2,
      this.radius * 2,
    );
    this.trail.length = 0;
    this.hitTargets.clear();
    return true;
  }

  /**
   * Resolves a player-owned projectile (parried bolt, standard arrow, or piercing power arrow)
   * colliding with an enemy or boss. Tracks `hitTargets` so piercing arrows hit each target
   * exactly once while continuing cleanly through lined-up foes.
   */
  public applyHitToTarget(
    target: ProjectileDamageTarget,
    nowMs: number,
  ): boolean {
    if (!this.alive || this.owner !== 'player' || !target.alive) {
      return false;
    }
    if (this.hitTargets.has(target)) {
      return false;
    }
    if (!this.rect.intersects(target.rect)) {
      return false;
    }

    // Push target in direction of projectile flight
    const sourcePos: Vec2 = {
      x: this.pos.x - this.vel.x * 4,
      y: this.pos.y - this.vel.y * 4,
    };

    if (this.kind === 'parried') {
      const applied = target.takeDirectDamage(this.damage, sourcePos, nowMs, {
        ignoreInvulnerability: true,
        knockbackScale: 1.75,
        isCrit: true,
        stunMs: PARRY_STUN_MS,
        source: 'parry',
      });
      if (applied) {
        this.hitTargets.add(target);
        this.alive = false;
      }
      return applied;
    }

    if (this.kind === 'power_arrow' || this.piercing) {
      const applied = target.takeDirectDamage(this.damage, sourcePos, nowMs, {
        ignoreInvulnerability: true,
        knockbackScale: this.knockbackScale,
        isCrit: true,
      });
      if (applied) {
        this.hitTargets.add(target);
        // Piercing power arrow stays alive to slice through lined-up enemies!
      }
      return applied;
    }

    const applied = target.takeDirectDamage(this.damage, sourcePos, nowMs, {
      ignoreInvulnerability: true,
      knockbackScale: this.knockbackScale,
      isCrit: this.isCrit,
    });
    if (applied) {
      this.hitTargets.add(target);
      this.alive = false;
    }
    return applied;
  }

  public getLightSource(): LightSource {
    if (this.kind === 'power_arrow') {
      return {
        x: this.pos.x,
        y: this.pos.y,
        radius: 82,
        color: '#ffe066',
        intensity: 0.55,
      };
    }
    if (this.kind === 'arrow') {
      return {
        x: this.pos.x,
        y: this.pos.y,
        radius: 40,
        color: '#faf0d7',
        intensity: 0.22,
      };
    }
    return {
      x: this.pos.x,
      y: this.pos.y,
      radius: this.parried ? 85 : 55,
      color: this.parried ? '#ffe066' : this.color,
      intensity: this.parried ? 0.55 : 0.35,
    };
  }

  public drawWithOffset(ctx: CanvasRenderingContext2D, offset: Vec2): void {
    if (!this.alive) {
      return;
    }
    const screenX = Math.round(this.rect.x - offset.x);
    const screenY = Math.round(this.rect.y - offset.y);
    this.draw(ctx, screenX, screenY);
  }

  private drawArrow(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    offsetX: number,
    offsetY: number,
  ): void {
    const isPower = this.kind === 'power_arrow';
    const angle = Math.atan2(this.vel.y, this.vel.x);

    // 1. Stepped-pixel wind / golden comet trail strictly behind arrow along trajectory
    for (let i = 0; i < this.trail.length; i++) {
      const point = this.trail[i];
      const ratio = (i + 1) / (this.trail.length + 1);
      const size = isPower
        ? Math.max(3, Math.round(6 * ratio))
        : Math.max(2, Math.round(4 * ratio));
      const tx = Math.round(point.x - offsetX - size / 2);
      const ty = Math.round(point.y - offsetY - size / 2);
      ctx.globalAlpha = ratio * (isPower ? 0.85 : 0.48);
      ctx.fillStyle = isPower
        ? i % 2 === 0
          ? '#fff3b0'
          : '#e8b339'
        : i % 2 === 0
          ? '#faf0d7'
          : '#9bf2c6';
      ctx.fillRect(tx, ty, size, size);
    }

    // 2. Authentic CC0 Pixel-Boy arrow sprite at crisp 4x native world scale (52x20) when provided!
    if (this.sprite) {
      ctx.globalAlpha = 1;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);

      // Sleek dynamic pixel wind-streak tail behind arrow fletching along -angle
      for (let s = 1; s <= (isPower ? 4 : 3); s++) {
        const backDist = 20 + s * 10;
        const sx = Math.round(cx - cos * backDist);
        const sy = Math.round(cy - sin * backDist);
        const streakSize = isPower ? Math.max(2, 5 - s) : Math.max(2, 4 - s);
        ctx.globalAlpha = Math.max(0.2, 0.85 - s * 0.18);
        ctx.fillStyle = isPower
          ? s % 2 === 0
            ? '#ffe066'
            : '#fffaf0'
          : s % 2 === 0
            ? '#e0f7fa'
            : '#fffaf0';
        ctx.fillRect(
          sx - Math.floor(streakSize / 2),
          sy - Math.floor(streakSize / 2),
          streakSize,
          streakSize,
        );
      }

      ctx.globalAlpha = 1;
      drawPixelRotatedSprite(
        ctx,
        this.sprite,
        cx,
        cy,
        angle - this.nativeAngleOffset,
        4,
        false,
      );

      // Subtle golden tip sparkle on piercing Power Shot
      if (isPower) {
        const pulse = Math.sin(this.ageMs * 0.03) > 0 ? 1 : 0;
        const tx = Math.round(cx + cos * 24);
        const ty = Math.round(cy + sin * 24);
        ctx.fillStyle = '#fff9db';
        ctx.fillRect(tx - 4 - pulse, ty - 1, 8 + pulse * 2, 2);
        ctx.fillRect(tx - 1, ty - 4 - pulse, 2, 8 + pulse * 2);
      }
      return;
    }

    // 3. Fallback procedural arrow when sprite is absent (headless unit tests)
    ctx.globalAlpha = 1;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.imageSmoothingEnabled = false;

    // Power-arrow radiant aura & trailing gold flare along shaft
    if (isPower) {
      const pulse = Math.sin(this.ageMs * 0.03) > 0 ? 1 : 0;
      ctx.fillStyle = 'rgba(255, 224, 102, 0.38)';
      ctx.fillRect(-15, -6, 32, 12);
      ctx.fillStyle = '#fff9db';
      ctx.fillRect(10, -4 - pulse, 2, 8 + pulse * 2);
      ctx.fillRect(6, -1, 12 + pulse * 2, 2);
    }

    // Dark espresso pixel outline
    ctx.fillStyle = '#2b1b12';
    ctx.fillRect(-15, -5, 7, 10); // fletching outline
    ctx.fillRect(-12, -3, 20, 6); // shaft outline
    ctx.fillRect(6, -5, 5, 10); // broadhead base outline
    ctx.fillRect(10, -3, 5, 6); // broadhead tip outline
    ctx.fillRect(14, -1, 3, 2); // needle tip outline

    // Fletching feathers at tail (white/emerald for standard, bright gold for Power Shot)
    ctx.fillStyle = isPower ? '#e8b339' : '#37bf85';
    ctx.fillRect(-14, -4, 5, 2);
    ctx.fillRect(-14, 2, 5, 2);
    ctx.fillStyle = isPower ? '#fff3b0' : '#faf0d7';
    ctx.fillRect(-13, -3, 4, 1);
    ctx.fillRect(-13, 2, 4, 1);

    // Warm carved-oak wooden shaft (20px long along exact centerline)
    ctx.fillStyle = '#8b4e24';
    ctx.fillRect(-12, -1, 20, 2);
    ctx.fillStyle = isPower ? '#ffe066' : '#d69755';
    ctx.fillRect(-12, -1, 20, 1);

    // Diamond broadhead arrowhead at tip
    if (isPower) {
      ctx.fillStyle = '#e8b339';
      ctx.fillRect(7, -4, 3, 8);
      ctx.fillStyle = '#ffe066';
      ctx.fillRect(8, -3, 4, 6);
      ctx.fillRect(11, -2, 3, 4);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(9, -1, 6, 2);
    } else {
      ctx.fillStyle = '#64748b';
      ctx.fillRect(7, 0, 4, 4);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(7, -4, 3, 4);
      ctx.fillRect(9, -2, 4, 4);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(8, -2, 6, 2);
    }

    ctx.restore();
  }

  /** Returns the current animated CC0 frame (or static sprite) for enemy bolts. */
  public getCurrentSpriteFrame(): DrawableImage | null {
    if (this.spriteFrames.length > 0) {
      const idx = Math.floor(this.ageMs / 90) % this.spriteFrames.length;
      return this.spriteFrames[idx];
    }
    return this.sprite;
  }

  /**
   * Renders an authentic CC0 Pixel-Boy elemental bolt (fireball / energy) at crisp integer
   * scale rotated to its flight angle, layered with additive ('lighter') core glow + trail,
   * and a radiant golden-white flare halo once parried.
   */
  private drawSpriteBolt(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    offsetX: number,
    offsetY: number,
  ): void {
    const frame = this.getCurrentSpriteFrame();
    if (!frame) {
      return;
    }
    const angle = Math.atan2(this.vel.y, this.vel.x);
    const glowColor = this.parried ? '#ffe066' : this.color;
    const r = Math.max(6, Math.round(this.radius));

    // Subtle grounded 2px-grid contact shadow beneath airborne sprite bolts
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(20, 14, 10, 0.24)';
    ctx.fillRect(cx - 8, cy + 10, 16, 4);
    ctx.fillRect(cx - 6, cy + 9, 12, 6);

    // 1. Additive luminous trail behind the bolt
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < this.trail.length; i++) {
      const point = this.trail[i];
      const ratio = (i + 1) / (this.trail.length + 1);
      const size = Math.max(2, Math.round((r + 2) * ratio));
      ctx.globalAlpha = ratio * 0.42;
      ctx.fillStyle = i % 2 === 0 ? glowColor : '#fff3d6';
      ctx.fillRect(
        Math.round(point.x - offsetX - size / 2),
        Math.round(point.y - offsetY - size / 2),
        size,
        size,
      );
    }

    // 2. Restrained additive stepped-pixel halo (keeps pixel-art items crisp & readable!)
    ctx.globalAlpha = 1;
    drawPixelCircle(ctx, cx, cy, r + 7, hexToRgba(glowColor, 0.14), 2, true);
    drawPixelCircle(ctx, cx, cy, r + 2, hexToRgba(glowColor, 0.24), 2, true);
    ctx.restore();

    // 3. Authentic sprite rendered per spinMode ('aim' | 'tumble' | 'upright')
    let drawAngle = angle - this.nativeAngleOffset;
    let drawY = cy;
    if (this.spinMode === 'upright') {
      drawAngle = 0;
      drawY = cy + Math.round(Math.sin(this.ageMs * 0.01) * 2);
    } else if (this.spinMode === 'tumble') {
      const dirSign = this.vel.x >= 0 ? 1 : -1;
      drawAngle = this.ageMs * 0.012 * dirSign;
    }

    ctx.globalAlpha = 1;
    drawPixelRotatedSprite(
      ctx,
      frame,
      cx,
      drawY,
      drawAngle,
      this.spriteScale,
      false,
    );

    // 4. Radiant golden-white parry flare halo
    if (this.parried) {
      const pulse = Math.sin(this.ageMs * 0.03) > 0 ? 2 : 0;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      drawPixelCircle(ctx, cx, cy, r + 12 + pulse, 'rgba(255, 224, 102, 0.75)', 2, false);
      drawPixelCircle(ctx, cx, cy, r + 6, 'rgba(255, 250, 240, 0.35)', 2, true);
      const flare = r + 14 + pulse;
      ctx.fillStyle = 'rgba(255, 249, 219, 0.9)';
      ctx.fillRect(cx - flare, cy - 1, flare * 2, 2);
      ctx.fillRect(cx - 1, cy - flare, 2, flare * 2);
      ctx.restore();
    }
  }

  public draw(
    ctx: CanvasRenderingContext2D,
    screenX: number,
    screenY: number,
  ): void {
    if (!this.alive) {
      return;
    }

    const cx = Math.round(screenX + this.rect.width / 2);
    const cy = Math.round(screenY + this.rect.height / 2);
    const offsetX = this.pos.x - cx;
    const offsetY = this.pos.y - cy;

    ctx.save();
    ctx.imageSmoothingEnabled = false;

    if (this.kind === 'arrow' || this.kind === 'power_arrow') {
      this.drawArrow(ctx, cx, cy, offsetX, offsetY);
      ctx.restore();
      return;
    }

    if (this.spriteFrames.length > 0 || this.sprite) {
      this.drawSpriteBolt(ctx, cx, cy, offsetX, offsetY);
      ctx.restore();
      return;
    }

    // 1. Crisp pixel trail dots
    for (let i = 0; i < this.trail.length; i++) {
      const point = this.trail[i];
      const ratio = (i + 1) / (this.trail.length + 1);
      const size = Math.max(2, Math.round(this.radius * 0.9 * ratio));
      const tx = Math.round(point.x - offsetX - size / 2);
      const ty = Math.round(point.y - offsetY - size / 2);
      ctx.globalAlpha = ratio * (this.parried ? 0.85 : 0.6);
      ctx.fillStyle = this.parried
        ? i % 2 === 0
          ? '#fff3b0'
          : '#ffbe0b'
        : this.color;
      ctx.fillRect(tx, ty, size, size);
    }

    ctx.globalAlpha = 1;
    const pulse = Math.sin(this.ageMs * 0.025) > 0 ? 1 : 0;
    const r = Math.max(4, Math.round(this.radius));

    // 2. Dark pixel outline octagon
    ctx.fillStyle = '#140f1a';
    ctx.fillRect(cx - r, cy - r + 2, r * 2, r * 2 - 4);
    ctx.fillRect(cx - r + 2, cy - r, r * 2 - 4, r * 2);

    // 3. Outer colored ring
    const outerColor =
      this.kind === 'ink'
        ? '#7b2cbf'
        : this.kind === 'boss_wave'
          ? '#d90429'
          : this.parried
            ? '#ffbe0b'
            : this.color;
    ctx.fillStyle = outerColor;
    ctx.fillRect(cx - r + 2, cy - r + 2, r * 2 - 4, r * 2 - 4);

    // 4. Mid accent ring
    const midR = Math.max(2, r - 3);
    ctx.fillStyle =
      this.kind === 'ink'
        ? '#ff7b00'
        : this.kind === 'boss_wave'
          ? '#ff9f1c'
          : this.parried
            ? '#ffe066'
            : '#a8f9ff';
    ctx.fillRect(cx - midR, cy - midR, midR * 2, midR * 2);

    // 5. Glowing pixel core
    const core = Math.max(2, Math.floor(r * 0.45) + pulse);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(
      cx - Math.floor(core / 2),
      cy - Math.floor(core / 2),
      core,
      core,
    );

    // 6. Bright cross flare for parried shots or boss waves
    if (this.parried) {
      const flare = r + 4 + pulse * 2;
      ctx.fillStyle = '#fff9db';
      ctx.fillRect(cx - flare, cy - 1, flare * 2, 2);
      ctx.fillRect(cx - 1, cy - flare, 2, flare * 2);
    } else if (this.kind === 'boss_wave') {
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(cx - r - 2, cy - 1, 2, 2);
      ctx.fillRect(cx + r, cy - 1, 2, 2);
      ctx.fillRect(cx - 1, cy - r - 2, 2, 2);
      ctx.fillRect(cx - 1, cy + r, 2, 2);
    }

    ctx.restore();
  }
}

export function createAimedProjectile(
  from: Vec2,
  to: Vec2,
  speed: number,
  damage: number,
  kind: ProjectileKind = 'ink',
  color?: string,
  ttlMs?: number,
  visual?: ProjectileVisual,
): Projectile {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy) || 1;
  return new Projectile({
    x: from.x,
    y: from.y,
    vx: (dx / dist) * speed,
    vy: (dy / dist) * speed,
    damage,
    owner: 'enemy',
    kind,
    color,
    ttlMs,
    sprite: visual?.sprite ?? null,
    spriteFrames: visual?.frames,
    nativeAngleOffset: visual?.nativeAngleOffset,
    spriteScale: visual?.scale,
    spinMode: visual?.spinMode,
  });
}

/**
 * Spawns a player-owned arrow aligned pixel-exact with the bow muzzle and aim angle.
 * Power Shot tier launches a golden piercing `power_arrow`; all other tiers launch a crisp `arrow`.
 */
export function createPlayerArrow(
  from: Vec2,
  angle: number,
  speed: number,
  damage: number,
  tier: BowShotTier,
  sprite: DrawableImage | null = null,
  nativeAngleOffset = 0,
): Projectile {
  const isPower = tier === 'power';
  const kind: ProjectileKind = isPower ? 'power_arrow' : 'arrow';
  return new Projectile({
    x: from.x,
    y: from.y,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    damage: Math.max(1, Math.round(damage)),
    owner: 'player',
    kind,
    piercing: isPower,
    isCrit: isPower,
    knockbackScale: isPower ? 1.3 : tier === 'quick' ? 0.75 : 1.0,
    cutsGrass: true,
    ttlMs: isPower ? 2100 : 1600,
    tier,
    sprite,
    nativeAngleOffset,
  });
}
