import type {
  DirectionalFrames,
  MonsterVisualSpecies,
  ProjectileSpriteKey,
} from './assets';
import type { EnemyAudio } from './audio';
import { Entity } from './entity';
import { createAimedProjectile, type Projectile } from './projectiles';
import {
  ANIMATION_SPEED,
  ENEMY_ATTACK_COOLDOWN_MS,
  ENEMY_INVULNERABILITY_MS,
  FIXED_DT,
  HITBOX_OFFSET,
  MONSTER_DATA,
} from './settings';
import { getDrawableDimensions } from './tile';
import {
  type Collidable,
  type DirectionName,
  type DrawableImage,
  type EnemyStatus,
  type MonsterAttackType,
  type MonsterName,
  Rect,
  type Vec2,
} from './types';
import {
  drawBeveledBar,
  drawCrownIcon,
  drawPixelCircle,
  drawPixelDashedCircle,
  UI_PALETTE,
} from './uiTheme';

export interface EnemyAssetProvider {
  getFrames(groupKey: string): readonly DrawableImage[];
  /** Optional CC0 4-direction monster sheets (absent in headless unit-test mocks). */
  getMonsterDirectionalFrames?(key: MonsterVisualSpecies): DirectionalFrames | null;
  /** Optional CC0 animated elemental projectile frames. */
  getProjectileFrames?(key: ProjectileSpriteKey): readonly DrawableImage[];
  getProjectileSprite?(key: ProjectileSpriteKey): DrawableImage | null;
}

/** Default iconic CC0 species per gameplay archetype (Level may override via EnemyOptions). */
export const DEFAULT_VISUAL_SPECIES: Readonly<Record<MonsterName, MonsterVisualSpecies>> = {
  bamboo: 'cyclops',
  squid: 'eye',
  spirit: 'flame_mob',
  raccoon: 'beast',
};

/** CC0 projectile sprite used by each ranged species (null = procedural pixel bolt). */
export function getSpeciesProjectileKey(
  species: MonsterVisualSpecies,
): ProjectileSpriteKey | null {
  switch (species) {
    case 'eye':
      return 'energy';
    case 'dragon':
    case 'flame_mob':
      return 'fireball';
    default:
      return null;
  }
}

/** Native CC0 projectile orientation: head leading up (-Y). */
export const CC0_PROJECTILE_NATIVE_ANGLE = -Math.PI / 2;

export function resolveProjectileFrames(
  assets: EnemyAssetProvider,
  key: ProjectileSpriteKey | null,
): readonly DrawableImage[] {
  if (!key) {
    return [];
  }
  const frames = assets.getProjectileFrames?.(key) ?? [];
  if (frames.length > 0) {
    return frames;
  }
  const single = assets.getProjectileSprite?.(key) ?? null;
  return single ? [single] : [];
}

export interface EnemyPlayerTarget {
  readonly rect: Rect;
  getFullWeaponDamage(): number;
  getFullMagicDamage(): number;
}

export type DamagePlayerCallback = (
  amount: number,
  attackType: MonsterAttackType,
  nowMs: number,
) => void;

export type AddExpCallback = (amount: number) => void;

export type TriggerDeathParticlesCallback = (
  pos: Vec2,
  monsterName: MonsterName,
) => void;

export interface EnemyDistanceDirection {
  distance: number;
  direction: Vec2;
}

export interface EnemyHitEvent {
  enemy: Enemy;
  damage: number;
  isCrit: boolean;
  pos: Vec2;
  source: 'weapon' | 'magic' | 'burn' | 'poison' | 'parry' | 'direct';
}

export interface DirectDamageOptions {
  ignoreInvulnerability?: boolean;
  knockbackScale?: number;
  isCrit?: boolean;
  stunMs?: number;
  burnMs?: number;
  burnDamage?: number;
  poisonMs?: number;
  poisonDamage?: number;
  freezeMs?: number;
  source?: EnemyHitEvent['source'];
}

export interface EnemyOptions {
  isElite?: boolean;
  ngPlusLevel?: number;
  onSpawnProjectile?: (projectile: Projectile) => void;
  /**
   * Visual/audio shockwave notification (Enemy already applies player damage if inside radius).
   */
  onShockwave?: (
    pos: Vec2,
    radius: number,
    damage: number,
    color: string,
    nowMs: number,
  ) => void;
  onHitJuice?: (event: EnemyHitEvent) => void;
  onBlinkAfterimage?: (fromPos: Vec2, toPos: Vec2, rect: Rect) => void;
  onDeath?: (enemy: Enemy) => void;
  /** Iconic CC0 4-direction species (defaults via DEFAULT_VISUAL_SPECIES). */
  visualSpecies?: MonsterVisualSpecies;
}

export interface CombatTarget {
  readonly rect: Rect;
  readonly hitbox: Rect;
  alive: boolean;
  health: number;
  readonly maxHealth: number;
  vulnerable: boolean;
  getDamage(
    player: EnemyPlayerTarget,
    attackType: 'weapon' | 'magic',
    nowMs: number,
  ): void;
  takeDirectDamage(
    amount: number,
    sourcePos: Vec2,
    nowMs: number,
    options?: DirectDamageOptions,
  ): boolean;
  applyBurn(durationMs?: number, damagePerTick?: number): void;
  applyPoison(durationMs?: number, damagePerTick?: number): void;
  applyFreeze(durationMs?: number): void;
  applyStun(durationMs?: number): void;
}

type EnemyAnimations = Record<EnemyStatus, readonly DrawableImage[]>;

const HIT_FLASH_DURATION_MS = 90;
const BURN_TICK_INTERVAL_MS = 450;
const POISON_TICK_INTERVAL_MS = 500;
const FREEZE_SPEED_MULT = 0.35;

const BAMBOO_LUNGE_TELEGRAPH_MS = 220;
const BAMBOO_LUNGE_DURATION_MS = 210;
const BAMBOO_LUNGE_COOLDOWN_MS = 1800;
const BAMBOO_LUNGE_SPEED_MULT = 1.75;

const SQUID_RANGED_TELEGRAPH_MS = 240;
const SQUID_RANGED_COOLDOWN_MS = 2100;
const SQUID_PROJECTILE_SPEED = 4.4;

const SPIRIT_BLINK_TELEGRAPH_MS = 260;
const SPIRIT_BLINK_COOLDOWN_MS = 2600;
const SPIRIT_ORB_SPEED = 4.8;

const RACCOON_SLAM_WINDUP_MS = 450;
const RACCOON_SLAM_COOLDOWN_MS = 2900;
const RACCOON_SLAM_RADIUS = 180;

const MINI_HP_BAR_WIDTH = 46;
const MINI_HP_BAR_HEIGHT = 8;
const ELITE_HP_BAR_WIDTH = 52;
const ELITE_HP_BAR_HEIGHT = 9;
const HP_TRAIL_DECAY_PER_TICK = 0.018;

let tintScratchCanvas: HTMLCanvasElement | null = null;
let tintScratchCtx: CanvasRenderingContext2D | null = null;

function getTintScratchContext(
  width: number,
  height: number,
): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') {
    return null;
  }
  if (!tintScratchCanvas) {
    tintScratchCanvas = document.createElement('canvas');
    tintScratchCtx = tintScratchCanvas.getContext('2d');
  }
  if (!tintScratchCanvas || !tintScratchCtx) {
    return null;
  }
  if (tintScratchCanvas.width < width) {
    tintScratchCanvas.width = width;
  }
  if (tintScratchCanvas.height < height) {
    tintScratchCanvas.height = height;
  }
  return tintScratchCtx;
}

/**
 * Deterministic ~20% Elite variant selector across spawned map enemies.
 */
export function shouldEnemyBeElite(
  spawnIndex: number,
  _monsterName?: MonsterName,
): boolean {
  return spawnIndex >= 0 && spawnIndex % 5 === 2;
}

export class Enemy extends Entity implements CombatTarget {
  public readonly spriteType = 'enemy' as const;
  public readonly monsterName: MonsterName;
  public readonly isElite: boolean;
  public readonly ngPlusLevel: number;

  public status: EnemyStatus = 'idle';
  public readonly maxHealth: number;
  public health: number;
  public readonly exp: number;
  public speed: number;
  public readonly attackDamage: number;
  public readonly resistance: number;
  public readonly attackRadius: number;
  public readonly noticeRadius: number;
  public readonly attackType: MonsterAttackType;
  public readonly attackSoundKey: string;

  public canAttack = true;
  public attackTime = 0;
  public attackCooldown: number = ENEMY_ATTACK_COOLDOWN_MS;

  public vulnerable = true;
  public hitTime = 0;
  public invincibilityDuration: number = ENEMY_INVULNERABILITY_MS;

  // Juice & status effects
  public hitFlashMs = 0;
  public burnTimerMs = 0;
  public poisonTimerMs = 0;
  public freezeTimerMs = 0;
  public stunTimerMs = 0;
  public displayHpRatio = 1;

  private burnTickAccumMs = 0;
  private burnDamagePerTick = 6;
  private poisonTickAccumMs = 0;
  private poisonDamagePerTick = 5;

  // Distinct monster AI state
  private animClockMs = 0;
  private lungeTelegraphMs = 0;
  private lungeTimerMs = 0;
  private lungeCooldownMs = 0;
  private lungeDirection: Vec2 = { x: 0, y: 0 };

  private rangedTelegraphMs = 0;
  private rangedCooldownMs = 320;

  private blinkTelegraphMs = 0;
  private blinkCooldownMs = 1000;
  private blinkFlashMs = 0;

  private slamWindupMs = 0;
  private slamCooldownMs = 1200;

  public readonly visualSpecies: MonsterVisualSpecies;
  public facing: DirectionName = 'down';

  private readonly animations: EnemyAnimations;
  private readonly directionalFrames: DirectionalFrames | null;
  private readonly projectileFrames: readonly DrawableImage[];
  private readonly damagePlayer: DamagePlayerCallback;
  private readonly addExp: AddExpCallback;
  private readonly triggerDeathParticles?: TriggerDeathParticlesCallback;
  private readonly audio?: EnemyAudio;
  private readonly options?: EnemyOptions;

  private hasDealtAttackDamage = false;
  private knockbackSourceDirection: Vec2 = { x: 0, y: 0 };
  private knockbackScale = 1;

  constructor(
    monsterName: MonsterName,
    pos: Vec2,
    assets: EnemyAssetProvider,
    obstacleSprites: readonly Collidable[],
    damagePlayer: DamagePlayerCallback,
    addExp: AddExpCallback,
    triggerDeathParticles?: TriggerDeathParticlesCallback,
    audio?: EnemyAudio,
    options?: EnemyOptions,
  ) {
    const animations: EnemyAnimations = {
      idle: assets.getFrames(`monsters/${monsterName}/idle`),
      move: assets.getFrames(`monsters/${monsterName}/move`),
      attack: assets.getFrames(`monsters/${monsterName}/attack`),
    };

    const visualSpecies =
      options?.visualSpecies ?? DEFAULT_VISUAL_SPECIES[monsterName];
    const rawDirectional = assets.getMonsterDirectionalFrames?.(visualSpecies) ?? null;
    const directionalFrames =
      rawDirectional &&
      rawDirectional.down.length > 0 &&
      rawDirectional.up.length > 0 &&
      rawDirectional.left.length > 0 &&
      rawDirectional.right.length > 0
        ? rawDirectional
        : null;

    const initialImage = directionalFrames
      ? directionalFrames.down[0]
      : animations.idle[0];
    if (!initialImage) {
      throw new Error(
        `Missing idle animation frames for monster "${monsterName}"`,
      );
    }

    const { width, height } = getDrawableDimensions(initialImage);
    const rect = new Rect(pos.x, pos.y, width, height);
    const offset = HITBOX_OFFSET.enemy;
    const hitbox = rect.inflate(offset.dx, offset.dy);

    super(rect, hitbox, obstacleSprites);

    this.monsterName = monsterName;
    this.visualSpecies = visualSpecies;
    this.animations = animations;
    this.directionalFrames = directionalFrames;
    this.projectileFrames = resolveProjectileFrames(
      assets,
      getSpeciesProjectileKey(visualSpecies),
    );
    this.image = initialImage;
    this.animationSpeed = ANIMATION_SPEED;
    this.options = options;

    this.isElite = Boolean(options?.isElite);
    this.ngPlusLevel = Math.max(0, options?.ngPlusLevel ?? 0);

    const info = MONSTER_DATA[monsterName];
    const ngHpMult = 1 + this.ngPlusLevel * 0.35;
    const ngStatMult = 1 + this.ngPlusLevel * 0.25;

    this.maxHealth = Math.round(
      info.health * (this.isElite ? 1.8 : 1) * ngHpMult,
    );
    this.health = this.maxHealth;
    this.exp = Math.round(info.exp * (this.isElite ? 2.5 : 1) * ngStatMult);
    this.speed = info.speed;
    this.attackDamage = Math.round(
      info.damage * (this.isElite ? 1.25 : 1) * ngStatMult,
    );
    this.resistance = info.resistance;
    this.attackRadius = info.attackRadius;
    this.noticeRadius = info.noticeRadius;
    this.attackType = info.attackType;
    this.attackSoundKey = info.attackSoundKey;

    this.damagePlayer = damagePlayer;
    this.addExp = addExp;
    this.triggerDeathParticles = triggerDeathParticles;
    this.audio = audio;
  }

  public getEffectiveSpeed(): number {
    if (!this.vulnerable) {
      return this.speed;
    }
    if (this.stunTimerMs > 0) {
      return 0;
    }
    let mult = 1;
    if (this.freezeTimerMs > 0) {
      mult *= FREEZE_SPEED_MULT;
    }
    if (this.lungeTimerMs > 0) {
      mult *= BAMBOO_LUNGE_SPEED_MULT;
    }
    if (this.rangedTelegraphMs > 0) {
      mult *= 0.15;
    } else if (
      this.monsterName === 'squid' &&
      this.options?.onSpawnProjectile &&
      this.status === 'move'
    ) {
      mult *= 0.7;
    }
    if (this.isElite) {
      mult *= 1.08;
    }
    return this.speed * mult;
  }

  public getSlamWindupProgress(): number {
    if (this.slamWindupMs <= 0) {
      return 0;
    }
    return 1 - this.slamWindupMs / RACCOON_SLAM_WINDUP_MS;
  }

  public applyBurn(durationMs = 2400, damagePerTick = 6): void {
    if (!this.alive) {
      return;
    }
    this.burnTimerMs = Math.max(this.burnTimerMs, durationMs);
    this.burnDamagePerTick = Math.max(this.burnDamagePerTick, damagePerTick);
  }

  public applyPoison(durationMs = 3000, damagePerTick = 6): void {
    if (!this.alive) {
      return;
    }
    this.poisonTimerMs = Math.max(this.poisonTimerMs, durationMs);
    this.poisonDamagePerTick = Math.max(
      this.poisonDamagePerTick,
      damagePerTick,
    );
  }

  public applyFreeze(durationMs = 2500): void {
    if (!this.alive) {
      return;
    }
    this.freezeTimerMs = Math.max(this.freezeTimerMs, durationMs);
  }

  public applyStun(durationMs = 550): void {
    if (!this.alive) {
      return;
    }
    this.stunTimerMs = Math.max(this.stunTimerMs, durationMs);
    // Interrupt telegraphs on stagger
    this.slamWindupMs = 0;
    this.lungeTelegraphMs = 0;
    this.lungeTimerMs = 0;
    this.rangedTelegraphMs = 0;
    this.blinkTelegraphMs = 0;
  }

  public tickStatusEffects(dtMs: number = FIXED_DT): void {
    if (!this.alive || dtMs <= 0) {
      return;
    }

    if (this.hitFlashMs > 0) {
      this.hitFlashMs = Math.max(0, this.hitFlashMs - dtMs);
    }
    if (this.blinkFlashMs > 0) {
      this.blinkFlashMs = Math.max(0, this.blinkFlashMs - dtMs);
    }
    if (this.freezeTimerMs > 0) {
      this.freezeTimerMs = Math.max(0, this.freezeTimerMs - dtMs);
    }
    if (this.stunTimerMs > 0) {
      this.stunTimerMs = Math.max(0, this.stunTimerMs - dtMs);
    }

    if (this.burnTimerMs > 0) {
      const activeBurnDt = Math.min(dtMs, this.burnTimerMs);
      this.burnTimerMs = Math.max(0, this.burnTimerMs - activeBurnDt);
      this.burnTickAccumMs += activeBurnDt;
      while (this.burnTickAccumMs >= BURN_TICK_INTERVAL_MS && this.alive) {
        this.burnTickAccumMs -= BURN_TICK_INTERVAL_MS;
        this.health -= this.burnDamagePerTick;
        this.hitFlashMs = Math.max(this.hitFlashMs, 45);
        this.options?.onHitJuice?.({
          enemy: this,
          damage: this.burnDamagePerTick,
          isCrit: false,
          pos: this.rect.center,
          source: 'burn',
        });
        this.checkDeath();
      }
      if (this.burnTimerMs === 0) {
        this.burnTickAccumMs = 0;
      }
    }

    if (this.poisonTimerMs > 0 && this.alive) {
      const activePoisonDt = Math.min(dtMs, this.poisonTimerMs);
      this.poisonTimerMs = Math.max(0, this.poisonTimerMs - activePoisonDt);
      this.poisonTickAccumMs += activePoisonDt;
      while (this.poisonTickAccumMs >= POISON_TICK_INTERVAL_MS && this.alive) {
        this.poisonTickAccumMs -= POISON_TICK_INTERVAL_MS;
        this.health -= this.poisonDamagePerTick;
        this.options?.onHitJuice?.({
          enemy: this,
          damage: this.poisonDamagePerTick,
          isCrit: false,
          pos: this.rect.center,
          source: 'poison',
        });
        this.checkDeath();
      }
      if (this.poisonTimerMs === 0) {
        this.poisonTickAccumMs = 0;
      }
    }
  }

  public getPlayerDistanceDirection(
    player: Pick<EnemyPlayerTarget, 'rect'>,
  ): EnemyDistanceDirection {
    const dx = player.rect.centerX - this.rect.centerX;
    const dy = player.rect.centerY - this.rect.centerY;
    const distance = Math.hypot(dx, dy);

    if (distance > 0) {
      return {
        distance,
        direction: {
          x: dx / distance,
          y: dy / distance,
        },
      };
    }

    return {
      distance: 0,
      direction: { x: 0, y: 0 },
    };
  }

  public getStatus(player: Pick<EnemyPlayerTarget, 'rect'>): void {
    const { distance } = this.getPlayerDistanceDirection(player);

    if (distance <= this.attackRadius && this.canAttack) {
      if (this.status !== 'attack') {
        this.frameIndex = 0;
        this.hasDealtAttackDamage = false;
      }
      this.status = 'attack';
    } else {
      if (this.status === 'attack' && this.hasDealtAttackDamage) {
        this.canAttack = false;
      }
      if (distance <= this.noticeRadius) {
        this.status = 'move';
      } else {
        this.status = 'idle';
      }
    }
  }

  public actions(player: EnemyPlayerTarget, nowMs: number): void {
    if (this.status === 'attack') {
      this.attackTime = nowMs;
      this.direction.x = 0;
      this.direction.y = 0;
      if (!this.hasDealtAttackDamage) {
        this.hasDealtAttackDamage = true;
        this.damagePlayer(this.attackDamage, this.attackType, nowMs);
        this.audio?.playEnemyAttack(this.attackSoundKey);
      }
    } else if (this.status === 'move') {
      const { direction } = this.getPlayerDistanceDirection(player);
      this.direction.x = direction.x;
      this.direction.y = direction.y;
    } else {
      this.direction.x = 0;
      this.direction.y = 0;
    }

    if (this.status !== 'idle') {
      this.updateFacing(this.getPlayerDistanceDirection(player).direction);
    }
  }

  /** Returns true while this enemy has a CC0 4-direction sheet loaded. */
  public hasDirectionalSprites(): boolean {
    return this.directionalFrames !== null;
  }

  /** True during any readable pre-attack windup (lunge, ranged, blink, slam). */
  public isTelegraphing(): boolean {
    return (
      this.lungeTelegraphMs > 0 ||
      this.rangedTelegraphMs > 0 ||
      this.blinkTelegraphMs > 0 ||
      this.slamWindupMs > 0
    );
  }

  /**
   * Updates 4-way facing from a direction vector with slight hysteresis so diagonal
   * chasing never flickers between two facings.
   */
  public updateFacing(dir: Vec2): void {
    const ax = Math.abs(dir.x);
    const ay = Math.abs(dir.y);
    if (ax < 0.001 && ay < 0.001) {
      return;
    }
    const currentHorizontal = this.facing === 'left' || this.facing === 'right';
    const wantHorizontal = currentHorizontal ? ax * 1.2 >= ay : ax > ay * 1.2;
    if (wantHorizontal) {
      this.facing = dir.x > 0 ? 'right' : 'left';
    } else {
      this.facing = dir.y > 0 ? 'down' : 'up';
    }
  }

  private getAnimationFrames(): readonly DrawableImage[] {
    if (this.directionalFrames) {
      return this.directionalFrames[this.facing];
    }
    return this.animations[this.status];
  }

  private createSpeciesProjectile(
    target: Vec2,
    speed: number,
    damage: number,
    kind: 'ink' | 'orb',
    color: string,
  ): Projectile {
    return createAimedProjectile(
      this.rect.center,
      target,
      speed,
      damage,
      kind,
      color,
      undefined,
      this.projectileFrames.length > 0
        ? {
            frames: this.projectileFrames,
            nativeAngleOffset: CC0_PROJECTILE_NATIVE_ANGLE,
            scale: 3,
          }
        : undefined,
    );
  }

  private runMonsterSpecialAi(
    player: EnemyPlayerTarget,
    nowMs: number,
  ): void {
    if (!this.vulnerable || this.stunTimerMs > 0) {
      return;
    }

    const { distance, direction } = this.getPlayerDistanceDirection(player);

    if (this.monsterName === 'bamboo') {
      if (this.lungeTelegraphMs > 0) {
        this.lungeTelegraphMs = Math.max(0, this.lungeTelegraphMs - FIXED_DT);
        this.direction.x = 0;
        this.direction.y = 0;
        if (this.lungeTelegraphMs === 0) {
          this.lungeTimerMs = BAMBOO_LUNGE_DURATION_MS;
          this.lungeCooldownMs = this.isElite
            ? BAMBOO_LUNGE_COOLDOWN_MS * 0.75
            : BAMBOO_LUNGE_COOLDOWN_MS;
          this.lungeDirection = { x: direction.x, y: direction.y };
          this.updateFacing(this.lungeDirection);
        }
        return;
      }

      if (this.lungeTimerMs > 0) {
        this.lungeTimerMs = Math.max(0, this.lungeTimerMs - FIXED_DT);
        this.direction.x = this.lungeDirection.x;
        this.direction.y = this.lungeDirection.y;
        return;
      }

      if (
        this.status === 'move' &&
        this.lungeCooldownMs <= 0 &&
        distance > this.attackRadius &&
        distance <= 155
      ) {
        this.lungeTelegraphMs = BAMBOO_LUNGE_TELEGRAPH_MS;
        this.direction.x = 0;
        this.direction.y = 0;
      }
      return;
    }

    if (this.monsterName === 'squid' && this.options?.onSpawnProjectile) {
      if (this.rangedTelegraphMs > 0) {
        this.rangedTelegraphMs = Math.max(0, this.rangedTelegraphMs - FIXED_DT);
        this.direction.x *= 0.2;
        this.direction.y *= 0.2;
        if (this.rangedTelegraphMs === 0) {
          const projectile = this.createSpeciesProjectile(
            player.rect.center,
            SQUID_PROJECTILE_SPEED,
            Math.max(10, Math.round(this.attackDamage * 0.85)),
            'ink',
            this.visualSpecies === 'dragon' ? '#ff7b00' : '#9d4edd',
          );
          this.options.onSpawnProjectile(projectile);
          this.audio?.playEnemyAttack(this.attackSoundKey);
          this.rangedCooldownMs = this.isElite
            ? SQUID_RANGED_COOLDOWN_MS * 0.75
            : SQUID_RANGED_COOLDOWN_MS;
        }
        return;
      }

      if (
        this.status === 'move' &&
        this.rangedCooldownMs <= 0 &&
        distance > this.attackRadius &&
        distance <= this.noticeRadius
      ) {
        this.rangedTelegraphMs = SQUID_RANGED_TELEGRAPH_MS;
        this.direction.x = 0;
        this.direction.y = 0;
      }
      return;
    }

    if (
      this.monsterName === 'spirit' &&
      (this.options?.onBlinkAfterimage || this.options?.onSpawnProjectile)
    ) {
      if (this.blinkTelegraphMs > 0) {
        this.blinkTelegraphMs = Math.max(0, this.blinkTelegraphMs - FIXED_DT);
        this.direction.x = 0;
        this.direction.y = 0;
        if (this.blinkTelegraphMs === 0) {
          this.performSpiritBlink(player);
          this.blinkCooldownMs = this.isElite
            ? SPIRIT_BLINK_COOLDOWN_MS * 0.78
            : SPIRIT_BLINK_COOLDOWN_MS;
        }
        return;
      }

      if (
        this.status === 'move' &&
        this.blinkCooldownMs <= 0 &&
        distance > this.attackRadius + 25 &&
        distance <= this.noticeRadius
      ) {
        this.blinkTelegraphMs = SPIRIT_BLINK_TELEGRAPH_MS;
        this.direction.x = 0;
        this.direction.y = 0;
      }
      return;
    }

    if (this.monsterName === 'raccoon' && this.options?.onShockwave) {
      if (this.slamWindupMs > 0) {
        this.slamWindupMs = Math.max(0, this.slamWindupMs - FIXED_DT);
        this.direction.x = 0;
        this.direction.y = 0;
        if (this.slamWindupMs === 0) {
          const slamDamage = Math.round(this.attackDamage * 1.1);
          this.options.onShockwave(
            this.rect.center,
            RACCOON_SLAM_RADIUS,
            slamDamage,
            '#ff4d2e',
            nowMs,
          );
          this.audio?.playEnemyAttack(this.attackSoundKey);
          if (distance <= RACCOON_SLAM_RADIUS) {
            this.damagePlayer(slamDamage, 'claw', nowMs);
          }
          this.slamCooldownMs = this.isElite
            ? RACCOON_SLAM_COOLDOWN_MS * 0.78
            : RACCOON_SLAM_COOLDOWN_MS;
        }
        return;
      }

      if (
        this.status === 'move' &&
        this.slamCooldownMs <= 0 &&
        distance > this.attackRadius &&
        distance <= 225
      ) {
        this.slamWindupMs = RACCOON_SLAM_WINDUP_MS;
        this.direction.x = 0;
        this.direction.y = 0;
      }
    }
  }

  private performSpiritBlink(player: EnemyPlayerTarget): void {
    const fromPos = this.rect.center;
    const fromRect = this.rect.clone();
    const { direction } = this.getPlayerDistanceDirection(player);

    // Try lateral flank or closer hop around player without clipping into solid obstacles
    const candidates: Vec2[] = [
      {
        x: player.rect.centerX - direction.y * 105,
        y: player.rect.centerY + direction.x * 105,
      },
      {
        x: player.rect.centerX + direction.y * 105,
        y: player.rect.centerY - direction.x * 105,
      },
      {
        x: this.rect.centerX + direction.x * 96,
        y: this.rect.centerY + direction.y * 96,
      },
    ];

    for (const candidate of candidates) {
      const testHitbox = Rect.fromCenter(
        candidate.x,
        candidate.y,
        this.hitbox.width,
        this.hitbox.height,
      );
      let blocked = false;
      for (const obstacle of this.obstacleSprites) {
        if (obstacle.alive === false) {
          continue;
        }
        if (testHitbox.intersects(obstacle.hitbox)) {
          blocked = true;
          break;
        }
      }
      if (!blocked) {
        this.hitbox.center = candidate;
        this.rect.center = this.hitbox.center;
        this.blinkFlashMs = 220;
        this.options?.onBlinkAfterimage?.(fromPos, candidate, fromRect);
        break;
      }
    }

    if (this.options?.onSpawnProjectile) {
      const orb = this.createSpeciesProjectile(
        player.rect.center,
        SPIRIT_ORB_SPEED,
        Math.max(8, this.attackDamage),
        'orb',
        this.visualSpecies === 'flame_mob' ? '#ff9f1c' : '#56cfe1',
      );
      this.options.onSpawnProjectile(orb);
      this.audio?.playEnemyAttack(this.attackSoundKey);
    }
  }

  public animate(nowMs: number): void {
    const animation = this.getAnimationFrames();
    if (animation.length === 0) {
      return;
    }

    // Directional CC0 walk cycles breathe slowly while idle and stomp faster on attack
    const statusMult = this.directionalFrames
      ? this.status === 'idle'
        ? 0.45
        : this.status === 'attack'
          ? 1.35
          : 1
      : 1;
    const animStep =
      this.freezeTimerMs > 0
        ? this.animationSpeed * 0.45 * statusMult
        : this.stunTimerMs > 0
          ? 0
          : this.animationSpeed * statusMult;
    this.frameIndex += animStep;
    if (this.frameIndex >= animation.length) {
      if (this.status === 'attack') {
        this.canAttack = false;
        this.attackTime = nowMs;
      }
      this.frameIndex = 0;
    }

    this.image = animation[Math.floor(this.frameIndex)];
    const { width, height } = getDrawableDimensions(
      this.image,
      this.rect.width,
      this.rect.height,
    );
    this.rect = Rect.fromCenter(
      this.hitbox.centerX,
      this.hitbox.centerY,
      width,
      height,
    );

    this.alpha =
      this.hitFlashMs > 0 ? 1 : !this.vulnerable ? this.waveValue(nowMs) : 1;
  }

  public cooldowns(nowMs: number): void {
    if (!this.canAttack && nowMs - this.attackTime >= this.attackCooldown) {
      this.canAttack = true;
    }

    if (
      !this.vulnerable &&
      nowMs - this.hitTime >= this.invincibilityDuration
    ) {
      this.vulnerable = true;
      this.knockbackScale = 1;
    }
  }

  public getDamage(
    player: EnemyPlayerTarget,
    attackType: 'weapon' | 'magic',
    nowMs: number,
  ): void {
    if (!this.vulnerable || !this.alive) {
      return;
    }

    this.audio?.playHit();
    const { direction } = this.getPlayerDistanceDirection(player);
    this.direction.x = direction.x;
    this.direction.y = direction.y;
    this.knockbackSourceDirection.x = direction.x;
    this.knockbackSourceDirection.y = direction.y;
    this.knockbackScale = 1;

    const damage =
      attackType === 'weapon'
        ? player.getFullWeaponDamage()
        : player.getFullMagicDamage();
    this.health -= damage;

    this.hitTime = nowMs;
    this.vulnerable = false;
    this.hitFlashMs = HIT_FLASH_DURATION_MS;
    this.alpha = 1;
    this.options?.onHitJuice?.({
      enemy: this,
      damage,
      isCrit: false,
      pos: this.rect.center,
      source: attackType,
    });
  }

  public takeDirectDamage(
    amount: number,
    sourcePos: Vec2,
    nowMs: number,
    options?: DirectDamageOptions,
  ): boolean {
    if (!this.alive) {
      return false;
    }
    if (!options?.ignoreInvulnerability && !this.vulnerable) {
      return false;
    }

    this.audio?.playHit();
    const dx = sourcePos.x - this.rect.centerX;
    const dy = sourcePos.y - this.rect.centerY;
    const dist = Math.hypot(dx, dy);
    if (dist > 0) {
      this.knockbackSourceDirection.x = dx / dist;
      this.knockbackSourceDirection.y = dy / dist;
      this.direction.x = this.knockbackSourceDirection.x;
      this.direction.y = this.knockbackSourceDirection.y;
    }
    this.knockbackScale = options?.knockbackScale ?? 1;

    const finalDamage = Math.max(1, Math.round(amount));
    this.health -= finalDamage;
    this.hitTime = nowMs;
    this.vulnerable = false;
    this.hitFlashMs = HIT_FLASH_DURATION_MS;
    this.alpha = 1;

    if (options?.burnMs) {
      this.applyBurn(options.burnMs, options.burnDamage ?? 6);
    }
    if (options?.poisonMs) {
      this.applyPoison(options.poisonMs, options.poisonDamage ?? 6);
    }
    if (options?.freezeMs) {
      this.applyFreeze(options.freezeMs);
    }
    if (options?.stunMs) {
      this.applyStun(options.stunMs);
    }

    this.options?.onHitJuice?.({
      enemy: this,
      damage: finalDamage,
      isCrit: Boolean(options?.isCrit),
      pos: this.rect.center,
      source: options?.source ?? 'direct',
    });

    this.checkDeath();
    return true;
  }

  public hitReaction(): void {
    if (!this.vulnerable) {
      const kb = -this.resistance * this.knockbackScale;
      this.direction.x = this.knockbackSourceDirection.x * kb;
      this.direction.y = this.knockbackSourceDirection.y * kb;
    }
  }

  public checkDeath(): void {
    if (this.health <= 0 && this.alive) {
      this.alive = false;
      this.triggerDeathParticles?.(this.rect.center, this.monsterName);
      this.addExp(this.exp);
      this.audio?.playDeath();
      this.options?.onDeath?.(this);
    }
  }

  public update(nowMs: number): void {
    if (!this.alive) {
      return;
    }

    this.animClockMs += FIXED_DT;
    if (this.lungeCooldownMs > 0) {
      this.lungeCooldownMs = Math.max(0, this.lungeCooldownMs - FIXED_DT);
    }
    if (this.rangedCooldownMs > 0) {
      this.rangedCooldownMs = Math.max(0, this.rangedCooldownMs - FIXED_DT);
    }
    if (this.blinkCooldownMs > 0) {
      this.blinkCooldownMs = Math.max(0, this.blinkCooldownMs - FIXED_DT);
    }
    if (this.slamCooldownMs > 0) {
      this.slamCooldownMs = Math.max(0, this.slamCooldownMs - FIXED_DT);
    }

    this.tickStatusEffects(FIXED_DT);
    if (!this.alive) {
      return;
    }

    const targetRatio = Math.max(0, Math.min(1, this.health / this.maxHealth));
    if (this.displayHpRatio > targetRatio) {
      this.displayHpRatio = Math.max(
        targetRatio,
        this.displayHpRatio - HP_TRAIL_DECAY_PER_TICK,
      );
    } else {
      this.displayHpRatio = targetRatio;
    }

    this.hitReaction();
    const moveSpeed = this.getEffectiveSpeed();
    if (moveSpeed > 0) {
      this.move(moveSpeed);
    }
    this.animate(nowMs);
    this.cooldowns(nowMs);
    this.checkDeath();
  }

  public enemyUpdate(player: EnemyPlayerTarget, nowMs: number): void {
    if (!this.alive || this.health <= 0) {
      return;
    }
    if (this.stunTimerMs > 0) {
      this.direction.x = 0;
      this.direction.y = 0;
      return;
    }
    this.getStatus(player);
    this.actions(player, nowMs);
    this.runMonsterSpecialAi(player, nowMs);
  }

  /**
   * Draws ground-level telegraphs (raccoon AoE slam ring) beneath sprites.
   */
  public drawUnderlay(ctx: CanvasRenderingContext2D, offset: Vec2): void {
    if (!this.alive) {
      return;
    }

    const cx = Math.round(this.rect.centerX - offset.x);
    const cy = Math.round(this.rect.centerY - offset.y);

    // Expanding coral-ruby 4px dashed pixel telegraph circle for raccoon heavy slam
    if (this.slamWindupMs > 0) {
      const progress = this.getSlamWindupProgress();
      const fillRadius = Math.round(RACCOON_SLAM_RADIUS * progress);
      const rot = this.animClockMs * 0.0024;
      ctx.save();
      drawPixelCircle(
        ctx,
        cx,
        cy,
        fillRadius,
        `rgba(223, 69, 78, ${(0.14 + progress * 0.2).toFixed(2)})`,
        4,
        true,
      );
      drawPixelDashedCircle(
        ctx,
        cx,
        cy,
        RACCOON_SLAM_RADIUS,
        UI_PALETTE.hpFill,
        4,
        16,
        rot,
      );
      drawPixelDashedCircle(
        ctx,
        cx,
        cy,
        fillRadius,
        UI_PALETTE.gold,
        4,
        12,
        -rot * 1.4,
      );
      ctx.restore();
    }
  }

  /**
   * Custom Y-sorted Canvas 2D draw: renders Elite aura ring beneath feet,
   * crisp pixel sprite with silhouette white hit-flash / status / telegraph tint.
   */
  public draw(
    ctx: CanvasRenderingContext2D,
    screenX: number,
    screenY: number,
  ): void {
    if (!this.alive || !this.image) {
      return;
    }

    const w = this.rect.width;
    const h = this.rect.height;
    const cx = Math.round(screenX + w / 2);
    const footY = Math.round(screenY + h - 8);

    ctx.save();
    ctx.imageSmoothingEnabled = false;

    // Grounded contact shadow for instant figure-ground separation off the meadow
    drawContactShadow(
      ctx,
      cx,
      Math.round(screenY + h - 5),
      Math.max(12, Math.round(w * 0.34)),
      Math.max(4, Math.round(w * 0.1)),
      'rgba(20, 14, 10, 0.30)',
    );

    // Anticipation hop during windups + short strike lunge toward facing during attack
    const telegraphing = this.isTelegraphing();
    const hopY = telegraphing
      ? Math.floor(this.animClockMs / 90) % 2 === 0
        ? -3
        : -1
      : 0;
    let strikeX = 0;
    let strikeY = 0;
    if (this.directionalFrames && this.status === 'attack' && this.frameIndex < 2) {
      const push = 4;
      if (this.facing === 'left') strikeX = -push;
      else if (this.facing === 'right') strikeX = push;
      else if (this.facing === 'up') strikeY = -push;
      else strikeY = push;
    }
    const spriteX = screenX + strikeX;
    const spriteY = screenY + hopY + strikeY;

    // Pulsing 4px dashed brass & violet pixel aura ring beneath Elite feet
    if (this.isElite) {
      const pulse = Math.round(Math.sin(this.animClockMs * 0.01) * 2);
      const auraR = Math.round(Math.max(22, w * 0.36) + pulse);
      const rot = this.animClockMs * 0.002;
      drawPixelDashedCircle(
        ctx,
        cx,
        footY - 8,
        auraR + 4,
        UI_PALETTE.violet,
        4,
        10,
        rot,
      );
      drawPixelDashedCircle(
        ctx,
        cx,
        footY - 8,
        auraR,
        UI_PALETTE.gold,
        4,
        8,
        -rot * 1.3,
      );
    }

    // Determine silhouette tint (priority: hit flash > attack telegraph > status)
    let tintColor: string | null = null;
    let tintAlpha = 0;

    if (this.hitFlashMs > 0) {
      tintColor = '#ffffff';
      tintAlpha = 0.92;
    } else if (this.lungeTelegraphMs > 0 || this.slamWindupMs > 0) {
      tintColor = '#ff2d46';
      tintAlpha = 0.55;
    } else if (this.rangedTelegraphMs > 0) {
      tintColor = '#ff7b00';
      tintAlpha = 0.5;
    } else if (this.blinkTelegraphMs > 0 || this.blinkFlashMs > 0) {
      tintColor = '#56cfe1';
      tintAlpha = 0.6;
    } else if (this.freezeTimerMs > 0) {
      tintColor = '#4dd8ff';
      tintAlpha = 0.48;
    } else if (this.burnTimerMs > 0) {
      tintColor = '#ff6b35';
      tintAlpha = 0.38;
    } else if (this.poisonTimerMs > 0) {
      tintColor = '#52e65d';
      tintAlpha = 0.38;
    }

    const effectiveAlpha = this.hitFlashMs > 0 ? 1 : this.alpha;
    if (effectiveAlpha <= 0) {
      ctx.restore();
      return;
    }

    if (tintColor) {
      const scratch = getTintScratchContext(w, h);
      if (scratch && tintScratchCanvas) {
        scratch.imageSmoothingEnabled = false;
        scratch.clearRect(0, 0, w, h);
        scratch.globalCompositeOperation = 'source-over';
        scratch.globalAlpha = 1;
        scratch.drawImage(this.image, 0, 0, w, h);
        scratch.globalCompositeOperation = 'source-atop';
        scratch.globalAlpha = tintAlpha;
        scratch.fillStyle = tintColor;
        scratch.fillRect(0, 0, w, h);
        scratch.globalCompositeOperation = 'source-over';
        scratch.globalAlpha = 1;

        ctx.globalAlpha = effectiveAlpha;
        ctx.drawImage(tintScratchCanvas, 0, 0, w, h, spriteX, spriteY, w, h);
      } else {
        ctx.globalAlpha = effectiveAlpha;
        ctx.drawImage(this.image, spriteX, spriteY, w, h);
      }
    } else {
      ctx.globalAlpha = effectiveAlpha;
      ctx.drawImage(this.image, spriteX, spriteY, w, h);
    }

    // Unmistakable telegraph glow "!" right before striking / firing
    if (telegraphing) {
      ctx.globalAlpha = 1;
      drawTelegraphAlert(
        ctx,
        Math.round(cx + Math.max(22, w * 0.36)),
        Math.round(spriteY + 2),
        this.slamWindupMs > 0 || this.lungeTelegraphMs > 0
          ? UI_PALETTE.hpFill
          : this.blinkTelegraphMs > 0
            ? UI_PALETTE.cyan
            : UI_PALETTE.amber,
        this.animClockMs,
      );
    }

    ctx.restore();
  }

  /**
   * Draws sculpted mini pixel HP bar (only when damaged or Elite) with smooth trailing
   * damage-drain fill, antique-gold Elite frame + crown emblem, and crisp status micro-icons.
   * Skips rendering when overlapping an active Boss rect (expanded by 16px) so minion bars
   * never plaster over the Ancient Grove Guardian's torso.
   */
  public drawOverlay(
    ctx: CanvasRenderingContext2D,
    offset: Vec2,
    bossRect?: Rect | null,
  ): void {
    if (!this.alive) {
      return;
    }

    const showBar = this.health < this.maxHealth || this.isElite;
    const screenX = Math.round(this.rect.centerX - offset.x);
    const barW = this.isElite ? ELITE_HP_BAR_WIDTH : MINI_HP_BAR_WIDTH;
    const barH = this.isElite ? ELITE_HP_BAR_HEIGHT : MINI_HP_BAR_HEIGHT;
    const barOffsetY = this.isElite ? 14 : 12;
    const barTop = Math.round(this.rect.top - offset.y - barOffsetY);

    if (bossRect) {
      const worldBarRect = new Rect(
        this.rect.centerX - barW / 2 - (this.isElite ? 16 : 2),
        this.rect.top - barOffsetY - 2,
        barW + (this.isElite ? 18 : 4),
        barH + 4,
      );
      if (worldBarRect.intersects(bossRect.inflate(32, 32))) {
        return;
      }
    }

    ctx.save();
    ctx.imageSmoothingEnabled = false;

    if (showBar) {
      const x = Math.round(screenX - barW / 2);
      const ratio = Math.max(0, Math.min(1, this.health / this.maxHealth));
      const trailRatio = Math.max(ratio, this.displayHpRatio);

      if (this.isElite) {
        // Chunky 2px espresso silhouette + antique-brass framed Elite HP bar
        ctx.fillStyle = UI_PALETTE.inkOutline;
        ctx.fillRect(x - 2, barTop - 2, barW + 4, barH + 4);
        drawBeveledBar(ctx, x, barTop, barW, barH, ratio, {
          fillColor: UI_PALETTE.hpFill,
          highlightColor: UI_PALETTE.hpHi,
          shadowColor: UI_PALETTE.hpLo,
          trailRatio,
          trailColor: UI_PALETTE.hpTrail,
          bgColor: UI_PALETTE.woodWell,
          borderColor: UI_PALETTE.gold,
          frameColor: UI_PALETTE.goldDark,
        });
        // Brass specular corner rivets
        ctx.fillStyle = UI_PALETTE.goldBright;
        ctx.fillRect(x, barTop, 2, 1);
        ctx.fillRect(x + barW - 2, barTop, 2, 1);

        // Mini pixel crown emblem to the left of Elite HP bar
        drawCrownIcon(ctx, x - 14, barTop, 1);
      } else {
        // Chunky 2px warm espresso outer border + coral-ruby fill + cream trailing drain
        ctx.fillStyle = UI_PALETTE.inkOutline;
        ctx.fillRect(x - 2, barTop - 2, barW + 4, barH + 4);
        drawBeveledBar(ctx, x, barTop, barW, barH, ratio, {
          fillColor: UI_PALETTE.hpFill,
          highlightColor: UI_PALETTE.hpHi,
          shadowColor: UI_PALETTE.hpLo,
          trailRatio,
          trailColor: UI_PALETTE.hpTrail,
          bgColor: UI_PALETTE.woodWell,
          borderColor: UI_PALETTE.inkOutline,
        });
      }
    }

    // Crisp pixel status effect micro-icons above HP bar
    const activeStatuses: Array<'burn' | 'poison' | 'freeze' | 'stun'> = [];
    if (this.burnTimerMs > 0) activeStatuses.push('burn');
    if (this.poisonTimerMs > 0) activeStatuses.push('poison');
    if (this.freezeTimerMs > 0) activeStatuses.push('freeze');
    if (this.stunTimerMs > 0) activeStatuses.push('stun');

    if (activeStatuses.length > 0) {
      const iconStep = 11;
      const totalW = activeStatuses.length * iconStep - 2;
      const startX = Math.round(screenX - totalW / 2);
      const iconY = barTop - 12;

      for (let i = 0; i < activeStatuses.length; i++) {
        const ix = startX + i * iconStep;
        const kind = activeStatuses[i];
        drawStatusMicroIcon(ctx, ix, iconY, kind, this.animClockMs);
      }
    }

    ctx.restore();
  }
}

function drawContactShadow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  color: string,
): void {
  const p = 2;
  const gry = Math.max(1, Math.round(ry / p));
  ctx.fillStyle = color;
  for (let dy = -gry; dy <= gry; dy++) {
    const norm = dy / gry;
    const half = Math.round(rx * Math.sqrt(Math.max(0, 1 - norm * norm)) / p) * p;
    if (half <= 0) {
      continue;
    }
    ctx.fillRect(Math.round(cx - half), Math.round(cy + dy * p), half * 2, p);
  }
}

function drawTelegraphAlert(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  accent: string,
  animClockMs: number,
): void {
  const bright = Math.floor(animClockMs / 80) % 2 === 0;

  // Soft additive glow behind the alert glyph
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = bright ? 0.42 : 0.26;
  ctx.fillStyle = accent;
  ctx.fillRect(x - 6, y - 4, 14, 24);
  ctx.fillRect(x - 8, y, 18, 16);
  ctx.restore();

  // Crisp outlined pixel "!" (4px wide)
  ctx.fillStyle = UI_PALETTE.inkOutline;
  ctx.fillRect(x - 2, y - 2, 8, 14);
  ctx.fillRect(x - 2, y + 13, 8, 8);
  ctx.fillStyle = bright ? UI_PALETTE.goldBright : accent;
  ctx.fillRect(x, y, 4, 10);
  ctx.fillRect(x, y + 15, 4, 4);
}

function drawStatusMicroIcon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  kind: 'burn' | 'poison' | 'freeze' | 'stun',
  animClockMs: number,
): void {
  const px = Math.floor(x);
  const py = Math.floor(y);

  switch (kind) {
    case 'burn': {
      const flick = Math.floor(animClockMs / 140) % 2;
      // Dark outline + flickering orange flame + bright yellow-white core
      ctx.fillStyle = UI_PALETTE.panelOutline;
      ctx.fillRect(px + 2, py, 5, 9);
      ctx.fillRect(px + 1, py + 3, 7, 5);
      ctx.fillStyle = '#ff6b35';
      ctx.fillRect(px + 3 - flick, py + 1, 3, 2);
      ctx.fillRect(px + 2, py + 3, 5, 5);
      ctx.fillStyle = UI_PALETTE.gold;
      ctx.fillRect(px + 3, py + 4, 3, 3);
      ctx.fillStyle = UI_PALETTE.goldBright;
      ctx.fillRect(px + 4, py + 5, 1, 2);
      break;
    }
    case 'poison': {
      // Toxic green droplet with dark outline & bright specular
      ctx.fillStyle = UI_PALETTE.panelOutline;
      ctx.fillRect(px + 3, py, 3, 3);
      ctx.fillRect(px + 1, py + 3, 7, 5);
      ctx.fillRect(px + 2, py + 7, 5, 2);
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(px + 4, py + 1, 1, 2);
      ctx.fillRect(px + 2, py + 3, 5, 4);
      ctx.fillRect(px + 3, py + 7, 3, 1);
      ctx.fillStyle = '#86efac';
      ctx.fillRect(px + 3, py + 4, 1, 2);
      ctx.fillStyle = '#14532d';
      ctx.fillRect(px + 5, py + 5, 1, 1);
      break;
    }
    case 'freeze': {
      // Crystalline cyan ice diamond
      ctx.fillStyle = UI_PALETTE.panelOutline;
      ctx.fillRect(px + 3, py, 3, 9);
      ctx.fillRect(px + 1, py + 2, 7, 5);
      ctx.fillRect(px, py + 3, 9, 3);
      ctx.fillStyle = UI_PALETTE.cyan;
      ctx.fillRect(px + 4, py + 1, 1, 7);
      ctx.fillRect(px + 2, py + 3, 5, 3);
      ctx.fillRect(px + 1, py + 4, 7, 1);
      ctx.fillStyle = '#e0f7ff';
      ctx.fillRect(px + 3, py + 3, 2, 2);
      break;
    }
    case 'stun': {
      // 4-point pulsing gold star
      const alt = Math.floor(animClockMs / 160) % 2;
      ctx.fillStyle = UI_PALETTE.panelOutline;
      ctx.fillRect(px + 3, py, 3, 9);
      ctx.fillRect(px, py + 3, 9, 3);
      ctx.fillRect(px + 2, py + 2, 5, 5);
      ctx.fillStyle = alt === 0 ? UI_PALETTE.gold : UI_PALETTE.goldBright;
      ctx.fillRect(px + 4, py + 1, 1, 7);
      ctx.fillRect(px + 1, py + 4, 7, 1);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(px + 3, py + 3, 3, 3);
      break;
    }
  }
}
