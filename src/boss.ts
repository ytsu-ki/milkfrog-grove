import type {
  BossSheetState,
  MilkFrogPhase,
  MilkFrogProjectileKey,
  MilkFrogSheetState,
} from './assets';
import type { EnemyAudio } from './audio';
import type {
  AddExpCallback,
  CombatTarget,
  DamagePlayerCallback,
  DirectDamageOptions,
  EnemyAssetProvider,
  EnemyPlayerTarget,
  TriggerDeathParticlesCallback,
} from './enemy';
import { CC0_PROJECTILE_NATIVE_ANGLE, resolveProjectileFrames } from './enemy';
import {
  Entity,
  moveAndCollideX,
  moveAndCollideY,
  normalizeDirection,
} from './entity';
import { computeContextSteering } from './navigation';
import { Projectile, type ProjectileSpinMode } from './projectiles';
import { ANIMATION_SPEED, ENEMY_INVULNERABILITY_MS, FIXED_DT } from './settings';
import { getDrawableDimensions } from './tile';
import {
  type BossArchetype,
  type BossHudState,
  type BossPhase,
  type Collidable,
  type DrawableImage,
  type EnemyStatus,
  Rect,
  type Vec2,
} from './types';
import {
  drawCrownIcon,
  drawPixelCircle,
  drawPixelDashedCircle,
  drawPixelLine,
  UI_PALETTE,
} from './uiTheme';

export interface BossHitEvent {
  boss: Boss;
  damage: number;
  isCrit: boolean;
  pos: Vec2;
  source: 'weapon' | 'magic' | 'burn' | 'poison' | 'parry' | 'direct';
}

export interface BossOptions {
  archetype?: BossArchetype;
  ngPlusLevel?: number;
  startActive?: boolean;
  onSpawnProjectile?: (projectile: Projectile) => void;
  /**
   * Visual/audio shockwave hook (Boss checks radius & applies player damage internally).
   */
  onShockwave?: (
    pos: Vec2,
    radius: number,
    damage: number,
    color: string,
    nowMs: number,
  ) => void;
  onLeapLand?: (pos: Vec2, radius: number, color: string) => void;
  sampleFlowDirection?: (pos: Vec2) => Vec2 | null;
  onDestroyTreesInRadius?: (center: Vec2, radius: number) => number;
  onSummonMinion?: (pos: Vec2) => void;
  getActiveMinionCount?: () => number;
  onPhaseChange?: (phase: BossPhase, boss: Boss) => void;
  onHitJuice?: (event: BossHitEvent) => void;
  onDefeated?: (boss: Boss) => void;
}

type BossPattern =
  | 'stalk'
  | 'recover'
  | 'fan_windup'
  | 'charge_windup'
  | 'charge_active'
  | 'slam_windup'
  | 'spiral_windup'
  | 'spiral_second'
  | 'summon_windup'
  | 'double_slam_1'
  | 'double_slam_gap'
  | 'double_slam_2'
  | 'leap_windup'
  | 'leap_airborne'
  | 'double_leap_1'
  | 'double_leap_1_air'
  | 'double_leap_gap'
  | 'double_leap_2'
  | 'double_leap_2_air';

type BossAnimations = Record<EnemyStatus, readonly DrawableImage[]>;

interface MilkFrogPhaseSheets {
  readonly idle: readonly DrawableImage[];
  readonly walk: readonly DrawableImage[];
  readonly jump: readonly DrawableImage[];
  readonly hit: readonly DrawableImage[];
}

/** Asset provider for the Boss: optional CC0 Demon Cyclops & 3-phase Milk Frog sheets (absent in headless mocks). */
export interface BossAssetProvider extends EnemyAssetProvider {
  getBossSheetFrames?(state: BossSheetState): readonly DrawableImage[];
  getMilkFrogBossFrames?(
    state: MilkFrogSheetState,
    phase?: MilkFrogPhase,
  ): readonly DrawableImage[];
  getMilkFrogProjectileSprite?(key: MilkFrogProjectileKey): DrawableImage | null;
}

const BOSS_HURT_ANIM_MS = 210;
const MILK_FROG_HURT_ANIM_MS = 480;
const BOSS_FOOT_WIDTH = 72;
const BOSS_FOOT_HEIGHT = 56;
const BOSS_STALK_STUCK_WINDOW_MS = 500;
const BOSS_STALK_STUCK_MIN_DIST = 14;
const BOSS_CHARGE_STUCK_ABORT_MS = 120;

const BOSS_DISPLAY_NAME = 'ANCIENT GROVE GUARDIAN';
const MILK_FROG_DISPLAY_NAME = 'THE GREAT MILK FROG';
const BOSS_SPRITE_SCALE = 1.0;
const BOSS_BASE_HEALTH = 1200;
const BOSS_BASE_EXP = 1500;
const MILK_FROG_BASE_HEALTH = 1600;
const MILK_FROG_BASE_EXP = 2500;
const BOSS_MAX_MINIONS = 2;

const MILK_FROG_LEAP_WINDUP_MS = 440;
const MILK_FROG_LEAP_AIRBORNE_MS = 640;
const MILK_FROG_LEAP_PEAK_Z = 145;
const MILK_FROG_P1_LEAP_RADIUS = 210;
const MILK_FROG_P2_LEAP_RADIUS = 230;
const MILK_FROG_P3_LEAP1_RADIUS = 210;
const MILK_FROG_P3_LEAP2_RADIUS = 250;
const MILK_FROG_LEAP_SLAM_DAMAGE = 40;
const MILK_FROG_FACING_DEADZONE_PX = 20;
const MILK_FROG_PARRY_DAMAGE_MULT = 1.8;
const MILK_FROG_PARRY_MIN_DAMAGE = 85;
const MILK_FROG_PARRY_STUN_MS = 320;

const HIT_FLASH_MS = 90;
const MILK_FROG_HIT_FLASH_MS = 48;
const BURN_TICK_MS = 450;
const POISON_TICK_MS = 500;

let bossScratchCanvas: HTMLCanvasElement | null = null;
let bossScratchCtx: CanvasRenderingContext2D | null = null;

function getBossScratchContext(
  width: number,
  height: number,
): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') {
    return null;
  }
  if (!bossScratchCanvas) {
    bossScratchCanvas = document.createElement('canvas');
    bossScratchCtx = bossScratchCanvas.getContext('2d');
  }
  if (!bossScratchCanvas || !bossScratchCtx) {
    return null;
  }
  if (bossScratchCanvas.width < width) {
    bossScratchCanvas.width = width;
  }
  if (bossScratchCanvas.height < height) {
    bossScratchCanvas.height = height;
  }
  return bossScratchCtx;
}

export class Boss extends Entity implements CombatTarget {
  public readonly spriteType = 'boss' as const;
  public readonly archetype: BossArchetype;
  public readonly name: string;
  public readonly ngPlusLevel: number;
  public readonly maxHealth: number;
  public readonly exp: number;

  public health: number;
  public phase: BossPhase = 1;
  public readonly maxPhase: 2 | 3;
  public active: boolean;
  public defeated = false;
  public status: EnemyStatus = 'idle';
  public zHeight = 0;
  public facingLeft = true;

  public vulnerable = true;
  public hitTime = 0;
  public invincibilityDuration: number = Math.round(
    ENEMY_INVULNERABILITY_MS * 0.75,
  );

  // Juice & status effects
  public hitFlashMs = 0;
  public burnTimerMs = 0;
  public poisonTimerMs = 0;
  public freezeTimerMs = 0;
  public stunTimerMs = 0;

  private burnTickAccumMs = 0;
  private burnDamagePerTick = 8;
  private poisonTickAccumMs = 0;
  private poisonDamagePerTick = 7;

  // Multi-phase attack state
  public pattern: BossPattern = 'stalk';
  private patternTimerMs = 900;
  private patternTotalMs = 900;
  private patternStepIndex = 0;
  private chargeDir: Vec2 = { x: 0, y: 1 };
  private chargeHitDealt = false;
  private spiralBaseAngle = 0;
  private animClockMs = 0;
  private summonedTotal = 0;
  private knockbackDir: Vec2 = { x: 0, y: 0 };
  private leapTarget: Vec2 = { x: 0, y: 0 };
  private steerSign: -1 | 0 | 1 = 0;
  private steerHoldMs = 0;
  private stuckTimerMs = 0;
  private stuckAnchor: Vec2 = { x: 0, y: 0 };
  private chargeStuckMs = 0;

  private animations: BossAnimations;
  public readonly usesCc0Sheet: boolean;
  private hitFrames: readonly DrawableImage[];
  private jumpFrames: readonly DrawableImage[];
  private readonly milkFrogPhaseSheets: Record<
    MilkFrogPhase,
    MilkFrogPhaseSheets
  > | null;
  private readonly peachSprite: DrawableImage | null;
  private readonly heartSprite: DrawableImage | null;
  private readonly slipperSprite: DrawableImage | null;
  private readonly fireballFrames: readonly DrawableImage[];
  public hurtAnimMs = 0;
  private readonly damagePlayer: DamagePlayerCallback;
  private readonly addExp: AddExpCallback;
  private readonly triggerDeathParticles?: TriggerDeathParticlesCallback;
  private readonly audio?: EnemyAudio;
  private readonly options?: BossOptions;

  constructor(
    pos: Vec2,
    assets: BossAssetProvider,
    obstacleSprites: readonly Collidable[],
    damagePlayer: DamagePlayerCallback,
    addExp: AddExpCallback,
    triggerDeathParticles?: TriggerDeathParticlesCallback,
    audio?: EnemyAudio,
    options?: BossOptions,
  ) {
    const archetype: BossArchetype = options?.archetype ?? 'guardian';
    const isMilkFrog = archetype === 'milk_frog';

    // Load archetype sprite sheets (3-phase Milk Frog 200x200 / Demon Cyclops 200x200); fall back cleanly to raccoon.
    let milkFrogPhaseSheets: Record<MilkFrogPhase, MilkFrogPhaseSheets> | null =
      null;
    let sheetIdle: readonly DrawableImage[] = [];
    let sheetWalk: readonly DrawableImage[] = [];
    let sheetHit: readonly DrawableImage[] = [];
    let sheetJump: readonly DrawableImage[] = [];

    if (isMilkFrog) {
      const p1Idle = assets.getMilkFrogBossFrames?.('idle', 1) ?? [];
      const p1Walk = assets.getMilkFrogBossFrames?.('walk', 1) ?? [];
      const p1Jump = assets.getMilkFrogBossFrames?.('jump', 1) ?? [];
      const p1Hit = assets.getMilkFrogBossFrames?.('hit', 1) ?? [];

      if (p1Idle.length > 0) {
        const loadPhase = (p: MilkFrogPhase): MilkFrogPhaseSheets => {
          const idle = assets.getMilkFrogBossFrames?.('idle', p) ?? [];
          const walk = assets.getMilkFrogBossFrames?.('walk', p) ?? [];
          const jump = assets.getMilkFrogBossFrames?.('jump', p) ?? [];
          const hit = assets.getMilkFrogBossFrames?.('hit', p) ?? [];
          const resolvedIdle = idle.length > 0 ? idle : p1Idle;
          return {
            idle: resolvedIdle,
            walk: walk.length > 0 ? walk : p1Walk.length > 0 ? p1Walk : resolvedIdle,
            jump: jump.length > 0 ? jump : p1Jump,
            hit: hit.length > 0 ? hit : p1Hit,
          };
        };
        milkFrogPhaseSheets = {
          1: {
            idle: p1Idle,
            walk: p1Walk.length > 0 ? p1Walk : p1Idle,
            jump: p1Jump,
            hit: p1Hit,
          },
          2: loadPhase(2),
          3: loadPhase(3),
        };
        sheetIdle = milkFrogPhaseSheets[1].idle;
        sheetWalk = milkFrogPhaseSheets[1].walk;
        sheetJump = milkFrogPhaseSheets[1].jump;
        sheetHit = milkFrogPhaseSheets[1].hit;
      }
    } else {
      sheetIdle = assets.getBossSheetFrames?.('idle') ?? [];
      sheetWalk = assets.getBossSheetFrames?.('walk') ?? [];
      sheetHit = assets.getBossSheetFrames?.('hit') ?? [];
    }

    const usesCc0Sheet = sheetIdle.length > 0;

    const animations: BossAnimations = usesCc0Sheet
      ? {
          idle: sheetIdle,
          move: sheetWalk.length > 0 ? sheetWalk : sheetIdle,
          attack: sheetIdle,
        }
      : {
          idle: assets.getFrames('monsters/raccoon/idle'),
          move: assets.getFrames('monsters/raccoon/move'),
          attack: assets.getFrames('monsters/raccoon/attack'),
        };
    const initialImage = animations.idle[0];
    if (!initialImage) {
      throw new Error('Missing boss frames for Ancient Grove Guardian boss');
    }

    const rawDims = getDrawableDimensions(initialImage, 240, 240);
    const scale = usesCc0Sheet ? 1 : BOSS_SPRITE_SCALE;
    const width = Math.round(rawDims.width * scale);
    const height = Math.round(rawDims.height * scale);
    const rect = Rect.fromCenter(pos.x, pos.y, width, height);
    const hitbox = Rect.fromCenter(
      pos.x,
      pos.y + Math.round(height * 0.1),
      Math.round(width * 0.56),
      Math.round(height * 0.46),
    );

    super(rect, hitbox, obstacleSprites);

    this.archetype = archetype;
    this.maxPhase = isMilkFrog ? 3 : 2;
    this.name = isMilkFrog ? MILK_FROG_DISPLAY_NAME : BOSS_DISPLAY_NAME;
    this.animations = animations;
    this.usesCc0Sheet = usesCc0Sheet;
    this.milkFrogPhaseSheets = milkFrogPhaseSheets;
    this.peachSprite = isMilkFrog
      ? (assets.getMilkFrogProjectileSprite?.('peach') ?? null)
      : null;
    this.heartSprite = isMilkFrog
      ? (assets.getMilkFrogProjectileSprite?.('heart') ?? null)
      : null;
    this.slipperSprite = isMilkFrog
      ? (assets.getMilkFrogProjectileSprite?.('slipper') ?? null)
      : null;
    this.hitFrames = usesCc0Sheet ? sheetHit : [];
    this.jumpFrames = usesCc0Sheet ? sheetJump : [];
    this.fireballFrames = isMilkFrog
      ? []
      : resolveProjectileFrames(assets, 'fireball');
    this.image = initialImage;
    this.animationSpeed = ANIMATION_SPEED;
    this.damagePlayer = damagePlayer;
    this.addExp = addExp;
    this.triggerDeathParticles = triggerDeathParticles;
    this.audio = audio;
    this.options = options;

    this.ngPlusLevel = Math.max(0, options?.ngPlusLevel ?? 0);
    const baseHealth = isMilkFrog ? MILK_FROG_BASE_HEALTH : BOSS_BASE_HEALTH;
    const baseExp = isMilkFrog ? MILK_FROG_BASE_EXP : BOSS_BASE_EXP;
    this.maxHealth = Math.round(baseHealth * (1 + this.ngPlusLevel * 0.5));
    this.health = this.maxHealth;
    this.exp = Math.round(baseExp * (1 + this.ngPlusLevel * 0.35));
    this.active = options?.startActive ?? true;
    this.leapTarget = { x: pos.x, y: pos.y };
    this.stuckAnchor = { x: pos.x, y: pos.y };
  }

  /**
   * Proportional ground pushbox (72x56) centered at the Boss's feet so Bosses
   * navigate realistic corridors & arenas while keeping `this.hitbox` (112x92)
   * intact for generous combat hit detection.
   */
  public getFootCollider(): Rect {
    return Rect.fromCenter(
      this.hitbox.centerX,
      this.hitbox.bottom - BOSS_FOOT_HEIGHT / 2,
      BOSS_FOOT_WIDTH,
      BOSS_FOOT_HEIGHT,
    );
  }

  private syncFromFootCollider(foot: Rect): void {
    this.hitbox.centerX = foot.centerX;
    this.hitbox.bottom = foot.bottom;
    this.rect.centerX = this.hitbox.centerX;
    this.rect.centerY =
      this.hitbox.centerY - Math.round(this.rect.height * 0.1);
  }

  private getNavigationObstacles(allowTreeVault: boolean): readonly Collidable[] {
    const filtered: Collidable[] = [];
    for (const obs of this.obstacleSprites) {
      if (obs.alive === false) {
        continue;
      }
      // Destructible grass never blocks a towering Boss.
      if (obs.spriteType === 'grass') {
        continue;
      }
      // Airborne Sky Leap vaults cleanly OVER ground objects, colliding only with arena boundaries ('invisible').
      if (allowTreeVault && obs.spriteType !== 'invisible') {
        continue;
      }
      filtered.push(obs);
    }
    return filtered;
  }

  private tryStepFoot(
    startFoot: Rect,
    dir: Vec2,
    speed: number,
    obstacles: readonly Collidable[],
  ): { foot: Rect; movedDist: number; normalized: Vec2 } {
    const candidate = startFoot.clone();
    const normalized = normalizeDirection(dir);
    moveAndCollideX(candidate, normalized.x * speed, obstacles);
    moveAndCollideY(candidate, normalized.y * speed, obstacles);
    const movedDist = Math.hypot(
      candidate.centerX - startFoot.centerX,
      candidate.centerY - startFoot.centerY,
    );
    return { foot: candidate, movedDist, normalized };
  }

  /**
   * Global Flow Field + 16-direction Context Steering movement on the Boss's
   * proportional 72x56 ground pushbox. Smashes obstructing destructible trees if
   * pushed directly against them while routing smoothly around indestructible rocks/cliffs.
   */
  public moveBoss(
    speed: number,
    allowTreeVault = false,
    _targetPos?: Vec2,
    allowSteering = true,
  ): number {
    if (speed <= 0 || (this.direction.x === 0 && this.direction.y === 0)) {
      return 0;
    }

    const obstacles = this.getNavigationObstacles(allowTreeVault);
    const startFoot = this.getFootCollider();

    if (allowTreeVault || !allowSteering) {
      const direct = this.tryStepFoot(
        startFoot,
        this.direction,
        speed,
        obstacles,
      );
      this.syncFromFootCollider(direct.foot);
      this.direction.x = direct.normalized.x;
      this.direction.y = direct.normalized.y;
      return direct.movedDist;
    }

    // 1. Query global Flow Field for concave-safe macro direction (fallback to local direction)
    const flowDir =
      this.options?.sampleFlowDirection?.(startFoot.center) ?? null;
    const preferredDir =
      flowDir && (flowDir.x !== 0 || flowDir.y !== 0)
        ? flowDir
        : this.direction;

    // 2. Refine via 16-direction Interest × Danger Context Steering
    const steered = computeContextSteering(
      startFoot.center,
      preferredDir,
      obstacles,
      86,
      32,
      this.steerSign,
    );
    const moveDir =
      steered.x !== 0 || steered.y !== 0 ? steered : preferredDir;

    const prefNorm = normalizeDirection(preferredDir);
    const steerCross = prefNorm.x * moveDir.y - prefNorm.y * moveDir.x;
    if (Math.abs(steerCross) > 0.22) {
      this.steerSign = steerCross > 0 ? 1 : -1;
      this.steerHoldMs = 420;
    } else if (this.steerHoldMs > 0) {
      this.steerHoldMs = Math.max(0, this.steerHoldMs - FIXED_DT);
      if (this.steerHoldMs === 0) {
        this.steerSign = 0;
      }
    }

    let step = this.tryStepFoot(startFoot, moveDir, speed, obstacles);

    // 3. If still blocked while pushing against a destructible tree, smash it out of the lane!
    if (
      step.movedDist < speed * 0.35 &&
      this.options?.onDestroyTreesInRadius
    ) {
      const smashCenter: Vec2 = {
        x: startFoot.centerX + step.normalized.x * 24,
        y: startFoot.centerY + step.normalized.y * 24,
      };
      const smashed = this.options.onDestroyTreesInRadius(smashCenter, 74);
      if (smashed > 0) {
        const refreshed = this.getNavigationObstacles(false);
        step = this.tryStepFoot(startFoot, moveDir, speed, refreshed);
      }
    }

    this.syncFromFootCollider(step.foot);
    this.direction.x = step.normalized.x;
    this.direction.y = step.normalized.y;
    return step.movedDist;
  }

  /**
   * Ensures the Boss's 72x56 ground pushbox never lands embedded inside an indestructible
   * boulder, pillar, or arena boundary after an airborne Sky Leap Slam.
   */
  public nudgeOutOfObstacles(): boolean {
    const obstacles = this.getNavigationObstacles(false);
    const foot = this.getFootCollider();
    const overlapsAny = (box: Rect): boolean => {
      for (const obs of obstacles) {
        if (box.intersects(obs.hitbox)) {
          return true;
        }
      }
      return false;
    };

    if (!overlapsAny(foot)) {
      return false;
    }

    const radii = [8, 16, 24, 32, 40, 48, 56, 64, 72, 80, 88, 96, 112, 128];
    const angleSteps = 16;
    for (const radius of radii) {
      for (let i = 0; i < angleSteps; i++) {
        const angle = (i * Math.PI * 2) / angleSteps;
        const cand = new Rect(
          foot.x + Math.round(Math.cos(angle) * radius),
          foot.y + Math.round(Math.sin(angle) * radius),
          foot.width,
          foot.height,
        );
        if (!overlapsAny(cand)) {
          this.syncFromFootCollider(cand);
          return true;
        }
      }
    }

    return false;
  }

  public awaken(): void {
    if (!this.defeated && this.alive) {
      this.active = true;
    }
  }

  public getPhaseLabel(): string {
    if (this.archetype === 'milk_frog') {
      if (this.phase === 1) return 'PHASE I · 唐笑';
      if (this.phase === 2) return 'PHASE II · 一字嘴';
      return 'PHASE III · 红温!';
    }
    return this.phase >= 2 ? 'PHASE II · ENRAGED' : 'PHASE I';
  }

  public getBossHudState(): BossHudState {
    return {
      active: this.active && this.alive && !this.defeated,
      defeated: this.defeated,
      name: this.name,
      health: Math.max(0, Math.round(this.health)),
      maxHealth: this.maxHealth,
      phase: this.phase,
      maxPhase: this.maxPhase,
      phaseLabel: this.getPhaseLabel(),
      archetype: this.archetype,
    };
  }

  private applyMilkFrogPhaseSheets(phase: MilkFrogPhase): void {
    if (!this.milkFrogPhaseSheets) {
      return;
    }
    const bundle = this.milkFrogPhaseSheets[phase];
    this.animations = {
      idle: bundle.idle,
      move: bundle.walk,
      attack: bundle.idle,
    };
    this.jumpFrames = bundle.jump;
    this.hitFrames = bundle.hit;
    this.frameIndex = 0;
    const activeList = this.animations[this.status];
    if (activeList.length > 0) {
      this.image = activeList[0];
    }
  }

  private isCurrentMilkFrogSpriteSymmetricFront(): boolean {
    if (
      this.archetype !== 'milk_frog' ||
      !this.milkFrogPhaseSheets ||
      !this.image
    ) {
      return false;
    }
    // Phase 1 hit (奶蛙的呐喊) and Phase 2 idle (双手抱胸严肃盯人) are symmetric FRONT-facing memes;
    // all other 10 Milk Frog sheets natively face LEFT (ZERO native RIGHT sheets).
    return (
      this.milkFrogPhaseSheets[1].hit.includes(this.image) ||
      this.milkFrogPhaseSheets[2].idle.includes(this.image)
    );
  }

  public applyBurn(durationMs = 2600, damagePerTick = 8): void {
    if (!this.alive) return;
    this.burnTimerMs = Math.max(this.burnTimerMs, durationMs);
    this.burnDamagePerTick = Math.max(this.burnDamagePerTick, damagePerTick);
  }

  public applyPoison(durationMs = 3000, damagePerTick = 7): void {
    if (!this.alive) return;
    this.poisonTimerMs = Math.max(this.poisonTimerMs, durationMs);
    this.poisonDamagePerTick = Math.max(
      this.poisonDamagePerTick,
      damagePerTick,
    );
  }

  public applyFreeze(durationMs = 2500): void {
    if (!this.alive) return;
    this.freezeTimerMs = Math.max(this.freezeTimerMs, durationMs);
  }

  public applyStun(durationMs = 450): void {
    if (!this.alive) return;
    this.stunTimerMs = Math.max(this.stunTimerMs, durationMs);
    if (
      this.pattern === 'fan_windup' ||
      this.pattern === 'charge_windup' ||
      this.pattern === 'slam_windup' ||
      this.pattern === 'spiral_windup' ||
      this.pattern === 'leap_windup'
    ) {
      this.zHeight = 0;
      this.enterPattern('stalk', this.phase === 2 ? 550 : 850);
    }
  }

  public getDamage(
    player: EnemyPlayerTarget,
    attackType: 'weapon' | 'magic',
    nowMs: number,
  ): void {
    const damage =
      attackType === 'weapon'
        ? player.getFullWeaponDamage()
        : player.getFullMagicDamage();
    this.takeDirectDamage(damage, player.rect.center, nowMs, {
      source: attackType,
      knockbackScale: 0.45,
    });
  }

  public takeDirectDamage(
    amount: number,
    sourcePos: Vec2,
    nowMs: number,
    options?: DirectDamageOptions,
  ): boolean {
    if (!this.alive || !this.active) {
      return false;
    }
    if (this.zHeight > 45 && !options?.ignoreInvulnerability) {
      return false;
    }
    if (!options?.ignoreInvulnerability && !this.vulnerable) {
      return false;
    }

    this.audio?.playHit();
    const dx = this.rect.centerX - sourcePos.x;
    const dy = this.rect.centerY - sourcePos.y;
    const dist = Math.hypot(dx, dy) || 1;
    this.knockbackDir = { x: dx / dist, y: dy / dist };

    const isMilkFrogParry =
      this.archetype === 'milk_frog' && options?.source === 'parry';
    const rawDamage = isMilkFrogParry
      ? Math.max(
          MILK_FROG_PARRY_MIN_DAMAGE,
          Math.round(amount * MILK_FROG_PARRY_DAMAGE_MULT),
        )
      : amount;
    const finalDamage = Math.max(1, Math.round(rawDamage));
    this.health -= finalDamage;
    this.hitTime = nowMs;
    this.vulnerable = false;
    this.hitFlashMs =
      this.archetype === 'milk_frog' ? MILK_FROG_HIT_FLASH_MS : HIT_FLASH_MS;
    this.hurtAnimMs =
      this.archetype === 'milk_frog'
        ? MILK_FROG_HURT_ANIM_MS
        : BOSS_HURT_ANIM_MS;
    this.alpha = 1;

    if (options?.burnMs) {
      this.applyBurn(options.burnMs, options.burnDamage ?? 8);
    }
    if (options?.poisonMs) {
      this.applyPoison(options.poisonMs, options.poisonDamage ?? 7);
    }
    if (options?.freezeMs) {
      this.applyFreeze(options.freezeMs);
    }
    if (options?.stunMs || isMilkFrogParry) {
      this.applyStun(
        Math.max(
          options?.stunMs ?? 0,
          isMilkFrogParry ? MILK_FROG_PARRY_STUN_MS : 0,
        ),
      );
    }

    this.options?.onHitJuice?.({
      boss: this,
      damage: finalDamage,
      isCrit: Boolean(options?.isCrit || isMilkFrogParry),
      pos: this.rect.center,
      source: options?.source ?? 'direct',
    });

    this.checkPhaseTransition(nowMs);
    this.checkDeath();
    return true;
  }

  private checkPhaseTransition(nowMs: number): void {
    if (!this.alive || this.health <= 0) {
      return;
    }

    if (this.archetype === 'milk_frog') {
      const targetPhase: BossPhase =
        this.health <= this.maxHealth * (1 / 3)
          ? 3
          : this.health <= this.maxHealth * (2 / 3)
            ? 2
            : 1;

      if (targetPhase > this.phase) {
        this.phase = targetPhase;
        // Phase 3 opens immediately with spiral_windup (sequence[0]), so advance step index to 1 (double_leap_1) to avoid back-to-back identical storms.
        this.patternStepIndex = targetPhase === 3 ? 1 : 0;
        this.zHeight = 0;
        this.applyMilkFrogPhaseSheets(targetPhase);
        this.audio?.playFrogRoar?.();

        if (targetPhase === 2) {
          // Phase 2: 一字嘴 — muted sage-gold shockwave & spiral storm
          this.enterPattern('spiral_windup', 340);
          this.options?.onShockwave?.(
            this.rect.center,
            240,
            0,
            '#d99b26',
            nowMs,
          );
        } else {
          // Phase 3: 红温 — DemonCyclop-harmonized crimson meltdown!
          this.enterPattern('spiral_windup', 300);
          this.options?.onShockwave?.(
            this.rect.center,
            270,
            0,
            '#d92b3a',
            nowMs,
          );
        }

        this.options?.onPhaseChange?.(targetPhase, this);
      }
      return;
    }

    // Guardian remains a classic 2-phase Boss (50% threshold)
    if (this.phase === 1 && this.health <= this.maxHealth * 0.5) {
      this.phase = 2;
      this.patternStepIndex = 0;
      this.zHeight = 0;
      this.enterPattern('spiral_windup', 380);
      this.options?.onShockwave?.(
        this.rect.center,
        240,
        0,
        '#ffd166',
        nowMs,
      );
      this.options?.onPhaseChange?.(2, this);
    }
  }

  private enterPattern(pattern: BossPattern, durationMs: number): void {
    this.pattern = pattern;
    this.patternTimerMs = durationMs;
    this.patternTotalMs = Math.max(1, durationMs);
    this.stuckTimerMs = 0;
    this.stuckAnchor = { x: this.rect.centerX, y: this.rect.centerY };
    this.chargeStuckMs = 0;
  }

  private isAirbornePattern(): boolean {
    return (
      this.pattern === 'leap_airborne' ||
      this.pattern === 'double_leap_1_air' ||
      this.pattern === 'double_leap_2_air'
    );
  }

  private chooseNextPattern(player?: EnemyPlayerTarget): void {
    if (this.archetype === 'milk_frog') {
      if (this.phase === 1) {
        // Phase 1 (唐笑): 7-Shot Milk Bubbles -> Belly-Bounce Charge -> Sky Leap Slam
        const sequence: readonly BossPattern[] = [
          'fan_windup',
          'leap_windup',
          'charge_windup',
        ];
        const next = sequence[this.patternStepIndex % sequence.length];
        this.patternStepIndex++;
        if (next === 'fan_windup') {
          this.enterPattern('fan_windup', 360);
        } else if (next === 'leap_windup') {
          if (player) {
            this.leapTarget = { x: player.rect.centerX, y: player.rect.centerY };
          }
          this.enterPattern('leap_windup', MILK_FROG_LEAP_WINDUP_MS);
          this.audio?.playFrogLeap?.();
        } else {
          this.enterPattern('charge_windup', 480);
        }
        return;
      }

      if (this.phase === 2) {
        // Phase 2 (一字嘴): 9-Shot Milk Bubbles -> 12-Way Swirling Ring -> Faster Charge -> Sky Leap Slam
        const sequence: readonly BossPattern[] = [
          'fan_windup',
          'spiral_windup',
          'charge_windup',
          'leap_windup',
        ];
        const next = sequence[this.patternStepIndex % sequence.length];
        this.patternStepIndex++;
        if (next === 'fan_windup') {
          this.enterPattern('fan_windup', 330);
        } else if (next === 'spiral_windup') {
          this.enterPattern('spiral_windup', 340);
        } else if (next === 'charge_windup') {
          this.enterPattern('charge_windup', 410);
        } else {
          if (player) {
            this.leapTarget = { x: player.rect.centerX, y: player.rect.centerY };
          }
          this.enterPattern('leap_windup', 400);
          this.audio?.playFrogLeap?.();
        }
        return;
      }

      // Phase 3 (红温): Double 12-way Scorching Bubble Storm -> Double Sky Leap Slam -> Blazing Charge -> Capped Summon
      const sequence: readonly BossPattern[] = [
        'spiral_windup',
        'double_leap_1',
        'charge_windup',
        'summon_windup',
      ];
      let next = sequence[this.patternStepIndex % sequence.length];
      this.patternStepIndex++;

      if (next === 'summon_windup') {
        const activeMinions = this.options?.getActiveMinionCount?.() ?? 0;
        if (activeMinions >= BOSS_MAX_MINIONS || !this.options?.onSummonMinion) {
          next = 'double_leap_1';
        }
      }

      if (next === 'spiral_windup') {
        this.enterPattern('spiral_windup', 300);
      } else if (next === 'double_leap_1') {
        if (player) {
          this.leapTarget = { x: player.rect.centerX, y: player.rect.centerY };
        }
        this.enterPattern('double_leap_1', 380);
        this.audio?.playFrogLeap?.();
      } else if (next === 'summon_windup') {
        this.enterPattern('summon_windup', 340);
      } else {
        this.enterPattern('charge_windup', 350);
      }
      return;
    }

    if (this.phase === 1) {
      const sequence: readonly BossPattern[] = [
        'fan_windup',
        'charge_windup',
        'slam_windup',
      ];
      const next = sequence[this.patternStepIndex % sequence.length];
      this.patternStepIndex++;
      if (next === 'fan_windup') {
        this.enterPattern('fan_windup', 360);
      } else if (next === 'charge_windup') {
        this.enterPattern('charge_windup', 500);
      } else {
        this.enterPattern('slam_windup', 540);
      }
      return;
    }

    // Phase 2 Enraged sequence: 12-way spiral -> summon helpers (capped) -> double slam
    const sequence: readonly BossPattern[] = [
      'spiral_windup',
      'summon_windup',
      'double_slam_1',
    ];
    let next = sequence[this.patternStepIndex % sequence.length];
    this.patternStepIndex++;

    if (next === 'summon_windup') {
      const activeMinions = this.options?.getActiveMinionCount?.() ?? 0;
      if (activeMinions >= BOSS_MAX_MINIONS || !this.options?.onSummonMinion) {
        next = 'charge_windup';
      }
    }

    if (next === 'spiral_windup') {
      this.enterPattern('spiral_windup', 320);
    } else if (next === 'summon_windup') {
      this.enterPattern('summon_windup', 360);
    } else if (next === 'charge_windup') {
      this.enterPattern('charge_windup', 380);
    } else {
      this.enterPattern('double_slam_1', 420);
    }
  }

  private getMilkFrogProjectileSpec(): {
    sprite: DrawableImage | null;
    color: string;
    spriteScale: number;
    spinMode: ProjectileSpinMode;
  } {
    if (this.phase === 3) {
      return {
        sprite: this.slipperSprite,
        color: '#d92b3a',
        spriteScale: 2,
        spinMode: 'tumble',
      };
    }
    if (this.phase === 2) {
      return {
        sprite: this.heartSprite,
        color: '#d99b26',
        spriteScale: 2,
        spinMode: 'upright',
      };
    }
    return {
      sprite: this.peachSprite,
      color: '#e8b339',
      spriteScale: 2,
      spinMode: 'tumble',
    };
  }

  private fireMilkBubbleRing(
    count: number,
    angleOffset: number,
    speed = 4.2,
    damage = 22,
  ): void {
    if (!this.options?.onSpawnProjectile) return;
    const center = this.rect.center;
    const scaledDamage = Math.round(damage * (1 + this.ngPlusLevel * 0.25));
    const spec = this.getMilkFrogProjectileSpec();

    for (let i = 0; i < count; i++) {
      const angle = angleOffset + (i * Math.PI * 2) / count;
      this.options.onSpawnProjectile(
        new Projectile({
          x: center.x + Math.cos(angle) * 30,
          y: center.y + Math.sin(angle) * 30,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          damage: scaledDamage,
          owner: 'enemy',
          kind: 'orb',
          color: spec.color,
          radius: 10,
          ttlMs: 3000,
          sprite: spec.sprite,
          spriteFrames: [],
          spriteScale: spec.spriteScale,
          nativeAngleOffset: 0,
          spinMode: spec.spinMode,
        }),
      );
    }
  }

  private fireFanProjectiles(player: EnemyPlayerTarget): void {
    if (!this.options?.onSpawnProjectile) return;
    const center = this.rect.center;
    const baseAngle = Math.atan2(
      player.rect.centerY - center.y,
      player.rect.centerX - center.x,
    );

    if (this.archetype === 'milk_frog') {
      // Phase 1 (唐笑): 7x 黄桃罐头; Phase 2 (一字嘴): 9x 死鱼眼比心爱心; Phase 3 (红温): 9x 给你一拖鞋
      const isPhase2Or3 = this.phase >= 2;
      const spec = this.getMilkFrogProjectileSpec();
      const damage = Math.round((isPhase2Or3 ? 24 : 22) * (1 + this.ngPlusLevel * 0.25));
      const speed = isPhase2Or3 ? 4.9 : 4.6;
      const offsets = isPhase2Or3
        ? [-0.76, -0.57, -0.38, -0.19, 0, 0.19, 0.38, 0.57, 0.76]
        : [-0.66, -0.44, -0.22, 0, 0.22, 0.44, 0.66];
      for (let i = 0; i < offsets.length; i++) {
        const angle = baseAngle + offsets[i];
        this.options.onSpawnProjectile(
          new Projectile({
            x: center.x + Math.cos(angle) * 28,
            y: center.y + Math.sin(angle) * 28,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            damage,
            owner: 'enemy',
            kind: 'orb',
            color: spec.color,
            radius: 10,
            ttlMs: 2800,
            sprite: spec.sprite,
            spriteFrames: [],
            spriteScale: spec.spriteScale,
            nativeAngleOffset: 0,
            spinMode: spec.spinMode,
          }),
        );
      }
      this.audio?.playEnemyAttack('attack/fireball.wav');
      return;
    }

    const damage = Math.round(22 * (1 + this.ngPlusLevel * 0.25));
    const speed = 4.6;
    const offsets = [-0.52, -0.26, 0, 0.26, 0.52];

    for (const offset of offsets) {
      const angle = baseAngle + offset;
      this.options.onSpawnProjectile(
        new Projectile({
          x: center.x + Math.cos(angle) * 28,
          y: center.y + Math.sin(angle) * 28,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          damage,
          owner: 'enemy',
          kind: 'boss_wave',
          color: '#ff4d2e',
          ttlMs: 2800,
          spriteFrames: this.fireballFrames,
          nativeAngleOffset: CC0_PROJECTILE_NATIVE_ANGLE,
          spriteScale: 3,
        }),
      );
    }
    this.audio?.playEnemyAttack('attack/fireball.wav');
  }

  private fireSpiralRing(angleOffset: number): void {
    if (!this.options?.onSpawnProjectile) return;
    if (this.archetype === 'milk_frog') {
      // Phase 2 (一字嘴): slow readable 10-way upright Ruby Heart ring;
      // Phase 3 (红温): staggered 10-way tumbling Slipper storm with clean dodge/parry lanes!
      const isPhase3 = this.phase === 3;
      this.fireMilkBubbleRing(
        10,
        angleOffset,
        isPhase3 ? 4.35 : 3.5,
        isPhase3 ? 25 : 22,
      );
      this.audio?.playEnemyAttack('attack/fireball.wav');
      return;
    }

    const center = this.rect.center;
    const damage = Math.round(24 * (1 + this.ngPlusLevel * 0.25));
    const speed = 4.2;
    const count = 12;

    for (let i = 0; i < count; i++) {
      const angle = angleOffset + (i * Math.PI * 2) / count;
      this.options.onSpawnProjectile(
        new Projectile({
          x: center.x + Math.cos(angle) * 32,
          y: center.y + Math.sin(angle) * 32,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          damage,
          owner: 'enemy',
          kind: 'boss_wave',
          color: '#ff595e',
          ttlMs: 3000,
          spriteFrames: this.fireballFrames,
          nativeAngleOffset: CC0_PROJECTILE_NATIVE_ANGLE,
          spriteScale: 3,
        }),
      );
    }
    this.audio?.playEnemyAttack('attack/fireball.wav');
  }

  private getActiveLeapRadius(): number {
    if (this.pattern === 'double_leap_2' || this.pattern === 'double_leap_2_air') {
      return MILK_FROG_P3_LEAP2_RADIUS;
    }
    if (this.pattern === 'double_leap_1' || this.pattern === 'double_leap_1_air') {
      return MILK_FROG_P3_LEAP1_RADIUS;
    }
    return this.phase >= 2 ? MILK_FROG_P2_LEAP_RADIUS : MILK_FROG_P1_LEAP_RADIUS;
  }

  private triggerLeapLanding(
    player: EnemyPlayerTarget,
    nowMs: number,
    ringOffset = 0,
    customRadius?: number,
  ): void {
    this.zHeight = 0;
    // Smash any destructible trees in the landing shockwave, then nudge safely out of indestructible rocks/pillars!
    this.options?.onDestroyTreesInRadius?.(this.rect.center, 190);
    this.nudgeOutOfObstacles();
    const center = this.rect.center;
    const isPhase3 = this.phase === 3;
    const radius = customRadius ?? this.getActiveLeapRadius();
    const baseDamage = isPhase3
      ? 44
      : this.phase === 2
        ? 42
        : MILK_FROG_LEAP_SLAM_DAMAGE;
    const scaledDamage = Math.round(baseDamage * (1 + this.ngPlusLevel * 0.25));
    const shockwaveColor = isPhase3
      ? radius >= MILK_FROG_P3_LEAP2_RADIUS
        ? '#d92b3a'
        : '#ff8c42'
      : this.phase === 2
        ? '#d99b26'
        : '#e8b339';

    this.options?.onShockwave?.(
      center,
      radius,
      scaledDamage,
      shockwaveColor,
      nowMs,
    );
    this.options?.onLeapLand?.(center, radius, shockwaveColor);
    this.audio?.playEnemyAttack('attack/claw.wav');

    const dist = Math.hypot(
      player.rect.centerX - center.x,
      player.rect.centerY - center.y,
    );
    if (dist <= radius) {
      this.damagePlayer(scaledDamage, 'claw', nowMs);
    }

    // Phase 1: 6x tumbling 黄桃罐头; Phase 2: 8x upright 红宝石比心; Phase 3 (红温): 8x tumbling 飞拖鞋!
    this.fireMilkBubbleRing(
      this.phase === 1 ? 6 : 8,
      ringOffset,
      isPhase3 ? 4.3 : this.phase === 2 ? 3.8 : 4.0,
      isPhase3 ? 23 : 20,
    );
  }

  private triggerSlam(
    player: EnemyPlayerTarget,
    radius: number,
    damage: number,
    nowMs: number,
  ): void {
    const center = this.rect.center;
    const scaledDamage = Math.round(damage * (1 + this.ngPlusLevel * 0.25));
    this.options?.onDestroyTreesInRadius?.(center, Math.min(200, radius));
    this.options?.onShockwave?.(
      center,
      radius,
      scaledDamage,
      this.phase === 2 ? '#ff2a4b' : '#ff6b35',
      nowMs,
    );
    this.audio?.playEnemyAttack('attack/claw.wav');

    const dist = Math.hypot(
      player.rect.centerX - center.x,
      player.rect.centerY - center.y,
    );
    if (dist <= radius) {
      this.damagePlayer(scaledDamage, 'claw', nowMs);
    }
  }

  private summonHelpers(): void {
    if (!this.options?.onSummonMinion) return;
    const activeMinions = this.options.getActiveMinionCount?.() ?? 0;
    const toSpawn = Math.max(0, BOSS_MAX_MINIONS - activeMinions);
    const center = this.rect.center;
    for (let i = 0; i < toSpawn; i++) {
      const angle = this.summonedTotal * 1.9 + i * Math.PI;
      const spawnPos: Vec2 = {
        x: center.x + Math.cos(angle) * 120,
        y: center.y + Math.sin(angle) * 120,
      };
      this.options.onSummonMinion(spawnPos);
      this.summonedTotal++;
    }
    this.audio?.playEnemyAttack('attack/slash.wav');
  }

  private tickStatusEffects(dtMs: number, nowMs: number): void {
    if (this.hitFlashMs > 0) {
      this.hitFlashMs = Math.max(0, this.hitFlashMs - dtMs);
    }
    if (this.freezeTimerMs > 0) {
      this.freezeTimerMs = Math.max(0, this.freezeTimerMs - dtMs);
    }
    if (this.stunTimerMs > 0) {
      this.stunTimerMs = Math.max(0, this.stunTimerMs - dtMs);
    }

    if (this.burnTimerMs > 0 && this.alive) {
      const activeBurnDt = Math.min(dtMs, this.burnTimerMs);
      this.burnTimerMs = Math.max(0, this.burnTimerMs - activeBurnDt);
      this.burnTickAccumMs += activeBurnDt;
      while (this.burnTickAccumMs >= BURN_TICK_MS && this.alive) {
        this.burnTickAccumMs -= BURN_TICK_MS;
        this.health -= this.burnDamagePerTick;
        this.options?.onHitJuice?.({
          boss: this,
          damage: this.burnDamagePerTick,
          isCrit: false,
          pos: this.rect.center,
          source: 'burn',
        });
        this.checkPhaseTransition(nowMs);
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
      while (this.poisonTickAccumMs >= POISON_TICK_MS && this.alive) {
        this.poisonTickAccumMs -= POISON_TICK_MS;
        this.health -= this.poisonDamagePerTick;
        this.options?.onHitJuice?.({
          boss: this,
          damage: this.poisonDamagePerTick,
          isCrit: false,
          pos: this.rect.center,
          source: 'poison',
        });
        this.checkPhaseTransition(nowMs);
        this.checkDeath();
      }
      if (this.poisonTimerMs === 0) {
        this.poisonTickAccumMs = 0;
      }
    }
  }

  public checkDeath(): void {
    if (this.health <= 0 && this.alive) {
      this.alive = false;
      this.defeated = true;
      this.active = false;
      this.triggerDeathParticles?.(this.rect.center, 'raccoon');
      this.addExp(this.exp);
      this.audio?.playDeath();
      this.options?.onDefeated?.(this);
    }
  }

  public update(nowMs: number): void {
    if (!this.alive || !this.active) {
      return;
    }

    this.animClockMs += FIXED_DT;
    this.tickStatusEffects(FIXED_DT, nowMs);
    if (!this.alive) {
      return;
    }

    if (
      !this.vulnerable &&
      nowMs - this.hitTime >= this.invincibilityDuration
    ) {
      this.vulnerable = true;
    }

    // Subtle knockback impulse right on hit (never while mid-charge or airborne)
    if (
      !this.vulnerable &&
      this.pattern !== 'charge_active' &&
      !this.isAirbornePattern()
    ) {
      this.direction.x = this.knockbackDir.x;
      this.direction.y = this.knockbackDir.y;
      this.moveBoss(1.6, false, undefined, false);
    }

    // Animate sprite frames (Milk Frog jump frames during Sky Leap, CC0 'hit' recoil on damage)
    if (this.hurtAnimMs > 0) {
      this.hurtAnimMs = Math.max(0, this.hurtAnimMs - FIXED_DT);
    }
    const frames = this.animations[this.status];
    if (frames.length > 0) {
      const animRate =
        this.phase === 3
          ? this.animationSpeed * 1.45
          : this.phase === 2
            ? this.animationSpeed * 1.25
            : this.animationSpeed;
      this.frameIndex += this.stunTimerMs > 0 ? 0 : animRate;
      if (this.frameIndex >= frames.length) {
        this.frameIndex = 0;
      }
      this.image = frames[Math.floor(this.frameIndex)];
    }

    if (this.jumpFrames.length > 0) {
      if (
        this.pattern === 'leap_windup' ||
        this.pattern === 'double_leap_1' ||
        this.pattern === 'double_leap_2'
      ) {
        this.image = this.jumpFrames[0];
      } else if (this.isAirbornePattern()) {
        const progress = 1 - this.patternTimerMs / this.patternTotalMs;
        if (progress > 0.72 && this.jumpFrames[3]) {
          this.image = this.jumpFrames[3];
        } else {
          const soarIdx = progress < 0.36 ? 1 : 2;
          this.image = this.jumpFrames[soarIdx] ?? this.jumpFrames[0];
        }
      }
    }

    if (this.hurtAnimMs > 0 && this.hitFrames.length > 0) {
      const hurtDuration =
        this.archetype === 'milk_frog'
          ? MILK_FROG_HURT_ANIM_MS
          : BOSS_HURT_ANIM_MS;
      const progress = 1 - this.hurtAnimMs / hurtDuration;
      const idx = Math.min(
        this.hitFrames.length - 1,
        Math.floor(progress * this.hitFrames.length),
      );
      this.image = this.hitFrames[idx];
    }

    this.rect.centerX = this.hitbox.centerX;
    this.rect.centerY = this.hitbox.centerY - Math.round(this.rect.height * 0.1);
    // Clean Impact Staging: keep Milk Frog 100% opaque (alpha === 1) across the entire recoil expression!
    this.alpha =
      this.hitFlashMs > 0 ||
      (this.archetype === 'milk_frog' && this.hurtAnimMs > 0)
        ? 1
        : !this.vulnerable
          ? this.waveValue(nowMs) > 0
            ? 1
            : 0.78
          : 1;
    this.checkDeath();
  }

  public bossUpdate(player: EnemyPlayerTarget, nowMs: number): void {
    if (!this.alive || !this.active) {
      return;
    }

    this.checkPhaseTransition(nowMs);
    if (this.stunTimerMs > 0) {
      this.status = 'idle';
      this.direction.x = 0;
      this.direction.y = 0;
      return;
    }

    const freezeMult = this.freezeTimerMs > 0 ? 0.55 : 1;
    const dx = player.rect.centerX - this.rect.centerX;
    const dy = player.rect.centerY - this.rect.centerY;
    const dist = Math.hypot(dx, dy) || 1;
    const toPlayer: Vec2 = { x: dx / dist, y: dy / dist };

    if (this.archetype === 'milk_frog') {
      if (this.pattern === 'charge_active') {
        if (Math.abs(this.chargeDir.x) > 0.15) {
          this.facingLeft = this.chargeDir.x < 0;
        }
      } else if (Math.abs(dx) > MILK_FROG_FACING_DEADZONE_PX) {
        this.facingLeft = dx < 0;
      }
    }

    this.patternTimerMs = Math.max(0, this.patternTimerMs - FIXED_DT);

    switch (this.pattern) {
      case 'stalk': {
        this.status = 'move';
        const baseStalkSpeed =
          this.archetype === 'milk_frog'
            ? this.phase === 3
              ? 3.45
              : this.phase === 2
                ? 2.85
                : 2.35
            : this.phase === 2
              ? 3.1
              : 2.35;
        this.direction.x = toPlayer.x;
        this.direction.y = toPlayer.y;
        this.moveBoss(baseStalkSpeed * freezeMult, false, player.rect.center);

        // Stuck-escape safeguard: if net displacement over 500ms is < 14px, break deadlock cleanly!
        this.stuckTimerMs += FIXED_DT;
        if (this.stuckTimerMs >= BOSS_STALK_STUCK_WINDOW_MS) {
          const netMoved = Math.hypot(
            this.rect.centerX - this.stuckAnchor.x,
            this.rect.centerY - this.stuckAnchor.y,
          );
          if (netMoved < BOSS_STALK_STUCK_MIN_DIST && dist > 90) {
            if (this.archetype === 'milk_frog') {
              this.leapTarget = {
                x: player.rect.centerX,
                y: player.rect.centerY,
              };
              this.enterPattern(
                'leap_windup',
                this.phase >= 2 ? 380 : MILK_FROG_LEAP_WINDUP_MS,
              );
              this.audio?.playFrogLeap?.();
              break;
            }
            this.steerSign =
              this.steerSign === 0 ? 1 : ((-this.steerSign) as -1 | 1);
            this.steerHoldMs = 500;
            this.enterPattern('slam_windup', 480);
            break;
          }
          this.stuckTimerMs = 0;
          this.stuckAnchor = { x: this.rect.centerX, y: this.rect.centerY };
        }

        if (this.patternTimerMs === 0) {
          this.chooseNextPattern(player);
        }
        break;
      }

      case 'recover': {
        // Clear, readable punish window (P1 laugh-recovery, P2 deadpan pause, P3 overheat catch-breath)
        this.status = 'idle';
        this.direction.x = 0;
        this.direction.y = 0;
        if (this.patternTimerMs === 0) {
          this.enterPattern(
            'stalk',
            this.phase === 3 ? 520 : this.phase === 2 ? 620 : 700,
          );
        }
        break;
      }

      case 'fan_windup': {
        this.status = 'attack';
        this.direction.x = 0;
        this.direction.y = 0;
        if (this.patternTimerMs === 0) {
          this.fireFanProjectiles(player);
          this.enterPattern(
            'stalk',
            this.phase === 3 ? 720 : this.phase === 2 ? 900 : 1050,
          );
        }
        break;
      }

      case 'charge_windup': {
        this.status = 'attack';
        this.direction.x = 0;
        this.direction.y = 0;
        this.chargeDir = toPlayer;
        if (this.patternTimerMs === 0) {
          this.chargeHitDealt = false;
          this.enterPattern(
            'charge_active',
            this.phase === 3 ? 460 : this.phase === 2 ? 420 : 400,
          );
          this.audio?.playEnemyAttack('attack/claw.wav');
        }
        break;
      }

      case 'charge_active': {
        this.status = 'move';
        const baseChargeSpeed =
          this.archetype === 'milk_frog'
            ? this.phase === 3
              ? 10.2
              : this.phase === 2
                ? 9.4
                : 8.2
            : this.phase === 2
              ? 9.0
              : 8.2;
        const stepSpeed = baseChargeSpeed * freezeMult;
        this.direction.x = this.chargeDir.x;
        this.direction.y = this.chargeDir.y;
        // Smash obstructing destructible trees straight out of the Boss's charge lane!
        this.options?.onDestroyTreesInRadius?.(this.getFootCollider().center, 68);
        const moved = this.moveBoss(stepSpeed, false, undefined, false);

        if (moved < stepSpeed * 0.25) {
          this.chargeStuckMs += FIXED_DT;
        } else {
          this.chargeStuckMs = 0;
        }

        if (!this.chargeHitDealt && this.hitbox.intersects(player.rect)) {
          this.chargeHitDealt = true;
          const dmg = Math.round(
            (this.phase === 3 ? 38 : 34) * (1 + this.ngPlusLevel * 0.25),
          );
          this.damagePlayer(dmg, 'claw', nowMs);
        }

        if (
          this.patternTimerMs === 0 ||
          this.chargeStuckMs > BOSS_CHARGE_STUCK_ABORT_MS
        ) {
          if (this.archetype === 'milk_frog' && this.phase === 2) {
            // Phase 2 deadpan pause after brisk all-fours charge rush
            this.enterPattern('recover', 650);
          } else {
            this.enterPattern(
              'stalk',
              this.phase === 3 ? 680 : this.phase === 2 ? 850 : 1100,
            );
          }
        }
        break;
      }

      case 'slam_windup': {
        this.status = 'attack';
        this.direction.x = 0;
        this.direction.y = 0;
        if (this.patternTimerMs === 0) {
          this.triggerSlam(player, 220, 38, nowMs);
          this.enterPattern('stalk', 1200);
        }
        break;
      }

      case 'spiral_windup': {
        this.status = 'attack';
        this.direction.x = 0;
        this.direction.y = 0;
        if (this.patternTimerMs === 0) {
          this.spiralBaseAngle = Math.atan2(dy, dx);
          this.fireSpiralRing(this.spiralBaseAngle);
          // Milk Frog Phase 2 fires a crisp single 12-way swirling ring; Phase 3 & Guardian Phase 2 fire a double ring!
          if (this.archetype === 'milk_frog' && this.phase === 2) {
            this.enterPattern('stalk', 860);
          } else {
            this.enterPattern('spiral_second', this.phase === 3 ? 280 : 320);
          }
        }
        break;
      }

      case 'spiral_second': {
        this.status = 'attack';
        this.direction.x = 0;
        this.direction.y = 0;
        if (this.patternTimerMs === 0) {
          const staggerOffset =
            this.archetype === 'milk_frog' ? Math.PI / 10 : Math.PI / 12;
          this.fireSpiralRing(this.spiralBaseAngle + staggerOffset);
          this.enterPattern('stalk', this.phase === 3 ? 680 : 780);
        }
        break;
      }

      case 'summon_windup': {
        this.status = 'attack';
        this.direction.x = 0;
        this.direction.y = 0;
        if (this.patternTimerMs === 0) {
          this.summonHelpers();
          this.enterPattern('stalk', 750);
        }
        break;
      }

      case 'double_slam_1': {
        this.status = 'attack';
        this.direction.x = 0;
        this.direction.y = 0;
        if (this.patternTimerMs === 0) {
          this.triggerSlam(player, 200, 34, nowMs);
          this.enterPattern('double_slam_gap', 220);
        }
        break;
      }

      case 'double_slam_gap': {
        this.status = 'move';
        this.direction.x = toPlayer.x;
        this.direction.y = toPlayer.y;
        this.moveBoss(3.6 * freezeMult, false, player.rect.center);
        if (this.patternTimerMs === 0) {
          this.enterPattern('double_slam_2', 420);
        }
        break;
      }

      case 'double_slam_2': {
        this.status = 'attack';
        this.direction.x = 0;
        this.direction.y = 0;
        if (this.patternTimerMs === 0) {
          this.triggerSlam(player, 260, 44, nowMs);
          this.enterPattern('stalk', 820);
        }
        break;
      }

      case 'leap_windup': {
        this.status = 'attack';
        this.zHeight = 0;
        this.direction.x = 0;
        this.direction.y = 0;
        this.leapTarget = { x: player.rect.centerX, y: player.rect.centerY };
        if (this.patternTimerMs === 0) {
          this.enterPattern('leap_airborne', MILK_FROG_LEAP_AIRBORNE_MS);
        }
        break;
      }

      case 'leap_airborne': {
        this.status = 'attack';
        const progress = 1 - this.patternTimerMs / this.patternTotalMs;
        this.zHeight = Math.sin(progress * Math.PI) * MILK_FROG_LEAP_PEAK_Z;
        this.stepAirborneTowardTarget(freezeMult);
        if (this.patternTimerMs === 0) {
          this.triggerLeapLanding(player, nowMs, 0);
          if (this.phase === 1) {
            // Phase 1 laugh-recovery punish window
            this.enterPattern('recover', 750);
          } else {
            this.enterPattern('stalk', 900);
          }
        }
        break;
      }

      case 'double_leap_1': {
        this.status = 'attack';
        this.zHeight = 0;
        this.direction.x = 0;
        this.direction.y = 0;
        this.leapTarget = { x: player.rect.centerX, y: player.rect.centerY };
        if (this.patternTimerMs === 0) {
          this.enterPattern('double_leap_1_air', MILK_FROG_LEAP_AIRBORNE_MS);
        }
        break;
      }

      case 'double_leap_1_air': {
        this.status = 'attack';
        const progress = 1 - this.patternTimerMs / this.patternTotalMs;
        this.zHeight = Math.sin(progress * Math.PI) * MILK_FROG_LEAP_PEAK_Z;
        this.stepAirborneTowardTarget(freezeMult);
        if (this.patternTimerMs === 0) {
          this.triggerLeapLanding(player, nowMs, 0, MILK_FROG_P3_LEAP1_RADIUS);
          this.enterPattern('double_leap_gap', 200);
        }
        break;
      }

      case 'double_leap_gap': {
        this.status = 'move';
        this.zHeight = 0;
        this.direction.x = toPlayer.x;
        this.direction.y = toPlayer.y;
        this.moveBoss(3.6 * freezeMult, false, player.rect.center);
        if (this.patternTimerMs === 0) {
          this.leapTarget = { x: player.rect.centerX, y: player.rect.centerY };
          this.enterPattern('double_leap_2', 300);
          this.audio?.playFrogLeap?.();
        }
        break;
      }

      case 'double_leap_2': {
        this.status = 'attack';
        this.zHeight = 0;
        this.direction.x = 0;
        this.direction.y = 0;
        this.leapTarget = { x: player.rect.centerX, y: player.rect.centerY };
        if (this.patternTimerMs === 0) {
          this.enterPattern('double_leap_2_air', MILK_FROG_LEAP_AIRBORNE_MS);
        }
        break;
      }

      case 'double_leap_2_air': {
        this.status = 'attack';
        const progress = 1 - this.patternTimerMs / this.patternTotalMs;
        this.zHeight = Math.sin(progress * Math.PI) * MILK_FROG_LEAP_PEAK_Z;
        this.stepAirborneTowardTarget(freezeMult);
        if (this.patternTimerMs === 0) {
          this.triggerLeapLanding(
            player,
            nowMs,
            Math.PI / 8,
            MILK_FROG_P3_LEAP2_RADIUS,
          );
          // Clear 900ms overheat catch-breath punish window after Double Crimson Leap Slam
          this.enterPattern('recover', 900);
        }
        break;
      }
    }

    // Contact damage if player walks directly into Boss core (disabled while soaring airborne!)
    if (
      this.pattern !== 'charge_active' &&
      this.zHeight <= 30 &&
      this.hitbox.intersects(player.rect)
    ) {
      const contactDmg = Math.round(24 * (1 + this.ngPlusLevel * 0.25));
      this.damagePlayer(contactDmg, 'claw', nowMs);
    }
  }

  /**
   * Moves the airborne Milk Frog's ground anchor smoothly toward `leapTarget`.
   * While soaring (`zHeight > 18`), vaults cleanly OVER ground trees ('object') while
   * still respecting arena boundary walls ('invisible'), then nudges safely out of any
   * tree trunk on touchdown via `nudgeOutOfObstacles()`.
   */
  private stepAirborneTowardTarget(freezeMult: number): void {
    const tdx = this.leapTarget.x - this.rect.centerX;
    const tdy = this.leapTarget.y - this.rect.centerY;
    const remainingDist = Math.hypot(tdx, tdy);
    if (remainingDist <= 2) {
      this.direction.x = 0;
      this.direction.y = 0;
      return;
    }
    const remainingTicks = Math.max(1, this.patternTimerMs / FIXED_DT);
    const stepSpeed = Math.min(11.5 * freezeMult, remainingDist / remainingTicks);
    this.direction.x = tdx / remainingDist;
    this.direction.y = tdy / remainingDist;
    this.moveBoss(stepSpeed, this.zHeight > 18, undefined, false);
  }

  public drawUnderlay(ctx: CanvasRenderingContext2D, offset: Vec2): void {
    if (!this.alive || !this.active) {
      return;
    }

    const cx = Math.round(this.rect.centerX - offset.x);
    const cy = Math.round(this.rect.centerY - offset.y);
    const progress = 1 - this.patternTimerMs / this.patternTotalMs;

    ctx.save();

    // Sky Leap Slam 4px dashed landing target ring (golden-amber in P1/P2, fiery-crimson in P3 红温!)
    if (
      this.pattern === 'leap_windup' ||
      this.pattern === 'leap_airborne' ||
      this.pattern === 'double_leap_1' ||
      this.pattern === 'double_leap_1_air' ||
      this.pattern === 'double_leap_2' ||
      this.pattern === 'double_leap_2_air'
    ) {
      const tx = Math.round(this.leapTarget.x - offset.x);
      const ty = Math.round(this.leapTarget.y - offset.y);
      const rot = this.animClockMs * 0.003;
      const airborne = this.isAirbornePattern();
      const fillProgress = airborne ? progress : progress * 0.35;
      const targetRadius = this.getActiveLeapRadius();
      const innerR = Math.max(16, Math.round(targetRadius * fillProgress));
      const isOverheated = this.phase === 3;
      const isPhase2 = this.phase === 2;

      drawPixelCircle(
        ctx,
        tx,
        ty,
        innerR,
        isOverheated
          ? `rgba(217, 43, 58, ${(0.14 + fillProgress * 0.22).toFixed(2)})`
          : isPhase2
            ? `rgba(217, 155, 38, ${(0.13 + fillProgress * 0.2).toFixed(2)})`
            : `rgba(232, 179, 57, ${(0.13 + fillProgress * 0.2).toFixed(2)})`,
        4,
        true,
      );
      drawPixelDashedCircle(
        ctx,
        tx,
        ty,
        targetRadius + 4,
        'rgba(43, 27, 18, 0.72)',
        4,
        18,
        rot,
      );
      drawPixelDashedCircle(
        ctx,
        tx,
        ty,
        targetRadius,
        isOverheated
          ? airborne
            ? '#d92b3a'
            : '#ff8c42'
          : isPhase2
            ? airborne
              ? '#d99b26'
              : '#8ab878'
            : airborne
              ? '#d99b26'
              : '#e8b339',
        4,
        18,
        rot,
      );
      drawPixelDashedCircle(
        ctx,
        tx,
        ty,
        innerR,
        isOverheated ? '#ff8c42' : '#ffe066',
        4,
        12,
        -rot * 1.4,
      );
    }

    // Ground-slam expanding 4px dashed pixel rune telegraph (unified 4px world art grid)
    if (
      this.pattern === 'slam_windup' ||
      this.pattern === 'double_slam_1' ||
      this.pattern === 'double_slam_2'
    ) {
      const targetRadius =
        this.pattern === 'double_slam_2'
          ? 260
          : this.pattern === 'double_slam_1'
            ? 200
            : 220;
      const currentRadius = Math.round(targetRadius * progress);
      const rot = this.animClockMs * 0.0025;

      // Soft dithered-feel translucent crimson pixel interior fill
      drawPixelCircle(
        ctx,
        cx,
        cy,
        currentRadius,
        `rgba(201, 51, 61, ${(0.14 + progress * 0.2).toFixed(2)})`,
        4,
        true,
      );
      // Bold 4px pulsing crimson-gold dashed rune perimeter
      drawPixelDashedCircle(
        ctx,
        cx,
        cy,
        targetRadius + 4,
        'rgba(43, 27, 18, 0.72)',
        4,
        18,
        rot,
      );
      drawPixelDashedCircle(
        ctx,
        cx,
        cy,
        targetRadius,
        UI_PALETTE.hpFill,
        4,
        18,
        rot,
      );
      drawPixelDashedCircle(
        ctx,
        cx,
        cy,
        currentRadius,
        UI_PALETTE.gold,
        4,
        14,
        -rot * 1.4,
      );
    }

    // Bold 4px double-banded crimson-gold stepped pixel chevron charge telegraph
    if (this.pattern === 'charge_windup') {
      const laneLen = 320;
      const startOffset = 24;
      const sx = Math.round(cx + this.chargeDir.x * startOffset);
      const sy = Math.round(cy + this.chargeDir.y * startOffset);
      const endX = Math.round(cx + this.chargeDir.x * laneLen);
      const endY = Math.round(cy + this.chargeDir.y * laneLen);
      const perpX = -this.chargeDir.y;
      const perpY = this.chargeDir.x;
      const halfW = 28;
      const fillColor = `rgba(201, 51, 61, ${(0.22 + progress * 0.24).toFixed(2)})`;

      // 1. Warm translucent stepped-pixel danger corridor fill
      for (let off = -halfW + 4; off <= halfW - 4; off += 4) {
        drawPixelLine(
          ctx,
          sx + perpX * off,
          sy + perpY * off,
          endX + perpX * off,
          endY + perpY * off,
          fillColor,
          4,
        );
      }

      // 2. Double-banded 4px outer rails (espresso outline + bold crimson + inner antique gold)
      for (const side of [-1, 1] as const) {
        drawPixelLine(
          ctx,
          sx + perpX * side * (halfW + 4),
          sy + perpY * side * (halfW + 4),
          endX + perpX * side * (halfW + 4),
          endY + perpY * side * (halfW + 4),
          UI_PALETTE.inkOutline,
          4,
        );
        drawPixelLine(
          ctx,
          sx + perpX * side * halfW,
          sy + perpY * side * halfW,
          endX + perpX * side * halfW,
          endY + perpY * side * halfW,
          UI_PALETTE.hpFill,
          4,
        );
        drawPixelLine(
          ctx,
          sx + perpX * side * (halfW - 4),
          sy + perpY * side * (halfW - 4),
          endX + perpX * side * (halfW - 4),
          endY + perpY * side * (halfW - 4),
          UI_PALETTE.gold,
          4,
        );
      }

      // 3. Marching 4px stepped pixel directional chevrons along the corridor
      const chevronCount = 4;
      const usableLen = laneLen - startOffset - 24;
      const phaseOffset = (this.animClockMs * 0.0028) % 1;
      for (let i = 0; i < chevronCount; i++) {
        const t = (i + phaseOffset) / chevronCount;
        const dist = startOffset + 24 + t * usableLen;
        const tipX = cx + this.chargeDir.x * dist;
        const tipY = cy + this.chargeDir.y * dist;
        const backX = tipX - this.chargeDir.x * 16;
        const backY = tipY - this.chargeDir.y * 16;
        const chevronColor =
          i === chevronCount - 1 ? UI_PALETTE.goldBright : UI_PALETTE.gold;

        // Crisp espresso shadow chevron + bright gold chevron
        drawPixelLine(
          ctx,
          tipX - this.chargeDir.x * 4,
          tipY - this.chargeDir.y * 4,
          backX - this.chargeDir.x * 4 + perpX * 16,
          backY - this.chargeDir.y * 4 + perpY * 16,
          UI_PALETTE.inkOutline,
          4,
        );
        drawPixelLine(
          ctx,
          tipX - this.chargeDir.x * 4,
          tipY - this.chargeDir.y * 4,
          backX - this.chargeDir.x * 4 - perpX * 16,
          backY - this.chargeDir.y * 4 - perpY * 16,
          UI_PALETTE.inkOutline,
          4,
        );
        drawPixelLine(
          ctx,
          tipX,
          tipY,
          backX + perpX * 16,
          backY + perpY * 16,
          chevronColor,
          4,
        );
        drawPixelLine(
          ctx,
          tipX,
          tipY,
          backX - perpX * 16,
          backY - perpY * 16,
          chevronColor,
          4,
        );
      }

      // 4. Bold double-thick 4px arrowhead tip at lane end
      const tipBackX = endX - this.chargeDir.x * 24;
      const tipBackY = endY - this.chargeDir.y * 24;
      drawPixelLine(
        ctx,
        endX + this.chargeDir.x * 4,
        endY + this.chargeDir.y * 4,
        tipBackX + perpX * 22,
        tipBackY + perpY * 22,
        UI_PALETTE.inkOutline,
        4,
      );
      drawPixelLine(
        ctx,
        endX + this.chargeDir.x * 4,
        endY + this.chargeDir.y * 4,
        tipBackX - perpX * 22,
        tipBackY - perpY * 22,
        UI_PALETTE.inkOutline,
        4,
      );
      drawPixelLine(
        ctx,
        endX,
        endY,
        tipBackX + perpX * 20,
        tipBackY + perpY * 20,
        UI_PALETTE.goldBright,
        4,
      );
      drawPixelLine(
        ctx,
        endX,
        endY,
        tipBackX - perpX * 20,
        tipBackY - perpY * 20,
        UI_PALETTE.goldBright,
        4,
      );
    }

    ctx.restore();
  }

  public draw(
    ctx: CanvasRenderingContext2D,
    screenX: number,
    screenY: number,
  ): void {
    if (!this.alive || !this.active || !this.image) {
      return;
    }

    const w = this.rect.width;
    const h = this.rect.height;
    const cx = Math.round(screenX + w / 2);
    const auraCy = Math.round(screenY + h * 0.62);
    const isMilkFrog = this.archetype === 'milk_frog';
    // Phase 2 一字嘴 maintains eerie deadpan stillness; P1 chuckles gently; P3 trembles in boiling rage!
    const pulse =
      isMilkFrog && this.phase === 2
        ? 0
        : Math.round(Math.sin(this.animClockMs * 0.01) * 4);
    const zOffset = Math.round(this.zHeight);
    const laughBounceY =
      isMilkFrog && this.phase === 1 && zOffset === 0
        ? Math.round(Math.sin(this.animClockMs * 0.024) * 2)
        : 0;
    const rageTremorX =
      isMilkFrog && this.phase === 3
        ? Math.round(Math.sin(this.animClockMs * 0.09) * 2)
        : 0;
    // Crisp damped directional recoil offset (±6px along knockbackDir decaying cleanly to 0)
    const recoilRatio =
      isMilkFrog && this.hurtAnimMs > 0
        ? this.hurtAnimMs / MILK_FROG_HURT_ANIM_MS
        : 0;
    const recoilAmp = recoilRatio * recoilRatio * 6;
    const recoilOffsetX = Math.round(this.knockbackDir.x * recoilAmp);
    const recoilOffsetY = Math.round(this.knockbackDir.y * recoilAmp);
    const spriteCx = cx + recoilOffsetX;
    const spriteX = screenX + rageTremorX + recoilOffsetX;
    const spriteY = screenY - zOffset + laughBounceY + recoilOffsetY;

    ctx.save();
    ctx.imageSmoothingEnabled = false;

    // Grounded contact shadow at ground center (shrinks naturally with airborne zHeight!)
    {
      const shadowScale = Math.max(0.45, 1 - this.zHeight / 260);
      const shadowCy = Math.round(screenY + h - (this.usesCc0Sheet ? 14 : 24));
      const rx = Math.round(w * 0.36 * shadowScale);
      const ry = Math.max(4, Math.round(w * 0.09 * shadowScale));
      const p = 4;
      const gry = Math.max(1, Math.round(ry / p));
      ctx.fillStyle = `rgba(20, 14, 10, ${(0.34 * shadowScale).toFixed(2)})`;
      for (let dy = -gry; dy <= gry; dy++) {
        const norm = dy / gry;
        const half = Math.round((rx * Math.sqrt(Math.max(0, 1 - norm * norm))) / p) * p;
        if (half > 0) {
          ctx.fillRect(cx - half, shadowCy + dy * p, half * 2, p);
        }
      }
    }

    // Boss majestic 4px rotating dashed rune aura ring
    // Milk Frog: P1 唐笑 (Honey-Gold) -> P2 一字嘴 (Muted Sage-Gold) -> P3 红温 (DemonCyclop Crimson-Amber)
    const auraR = Math.round(w * 0.4 + pulse);
    const isEnraged = isMilkFrog ? this.phase === 3 : this.phase === 2;
    const auraRot =
      this.animClockMs *
      (isEnraged ? 0.0024 : this.phase === 2 ? 0.0017 : 0.0012);
    const outerAuraColor = isMilkFrog
      ? this.phase === 3
        ? '#d92b3a'
        : this.phase === 2
          ? '#8ab878'
          : '#e8b339'
      : this.phase >= 2
        ? UI_PALETTE.crimson
        : UI_PALETTE.groveEmeraldHi;
    const innerAuraColor = isMilkFrog
      ? this.phase === 3
        ? '#ff8c42'
        : this.phase === 2
          ? '#d99b26'
          : '#ffe066'
      : UI_PALETTE.gold;

    // Subtle warm DemonCyclop crimson heat glow beneath Phase 3 红温 Milk Frog
    if (isMilkFrog && this.phase === 3) {
      const boilAlpha = (0.12 + Math.sin(this.animClockMs * 0.014) * 0.04).toFixed(2);
      drawPixelCircle(ctx, cx, auraCy, auraR - 4, `rgba(217, 43, 58, ${boilAlpha})`, 4, true);
    }

    drawPixelDashedCircle(
      ctx,
      cx,
      auraCy,
      auraR + 4,
      'rgba(43, 27, 18, 0.55)',
      4,
      14,
      auraRot,
    );
    drawPixelDashedCircle(
      ctx,
      cx,
      auraCy,
      auraR,
      outerAuraColor,
      4,
      14,
      auraRot,
    );
    drawPixelDashedCircle(
      ctx,
      cx,
      auraCy,
      Math.max(24, auraR - 8),
      innerAuraColor,
      4,
      10,
      -auraRot * 1.25,
    );

    // 4px orbiting rune gems along the outer seal perimeter
    const runeCount = isEnraged ? 6 : this.phase === 2 ? 5 : 4;
    const runeOrbitSpeed = isEnraged ? 0.0038 : this.phase === 2 ? 0.0026 : 0.0018;
    for (let i = 0; i < runeCount; i++) {
      const a = this.animClockMs * runeOrbitSpeed + (i * Math.PI * 2) / runeCount;
      const ox = Math.round((cx + Math.cos(a) * (auraR + 4)) / 4) * 4;
      const oy = Math.round((auraCy + Math.sin(a) * (auraR + 4)) / 4) * 4;
      ctx.fillStyle = UI_PALETTE.inkOutline;
      ctx.fillRect(ox - 4, oy - 4, 12, 12);
      ctx.fillStyle = isMilkFrog
        ? this.phase === 3
          ? i % 2 === 0
            ? '#ff8c42'
            : '#d92b3a'
          : this.phase === 2
            ? i % 2 === 0
              ? '#8ab878'
              : '#d99b26'
            : i % 2 === 0
              ? '#e8b339'
              : '#ffe066'
        : this.phase >= 2
          ? i % 2 === 0
            ? UI_PALETTE.gold
            : UI_PALETTE.hpFill
          : i % 2 === 0
            ? UI_PALETTE.gold
            : UI_PALETTE.expGem;
      ctx.fillRect(ox, oy, 4, 4);
      ctx.fillStyle = UI_PALETTE.goldBright;
      ctx.fillRect(ox - 4, oy, 4, 4);
    }

    // Clean Impact Staging:
    // - First 48ms (`hitFlashMs > 0`): crisp bright white flash (0.72 alpha for Milk Frog)
    // - Remainder of 380ms recoil (`hurtAnimMs > 0 && hitFlashMs === 0`): FORCE untinted opaque full-body recoil!
    const isCleanRecoil =
      isMilkFrog && this.hurtAnimMs > 0 && this.hitFlashMs === 0;
    let tintColor: string | null = null;
    let tintAlpha = 0;
    if (this.hitFlashMs > 0) {
      tintColor = '#ffffff';
      tintAlpha =
        this.hitFrames.length > 0 ? (isMilkFrog ? 0.72 : 0.45) : 0.9;
    } else if (isCleanRecoil) {
      tintColor = null;
      tintAlpha = 0;
    } else if (!this.vulnerable && this.alpha < 1) {
      tintColor = UI_PALETTE.goldBright;
      tintAlpha = 0.25;
    } else if (
      this.pattern === 'fan_windup' ||
      this.pattern === 'spiral_windup' ||
      this.pattern === 'charge_windup' ||
      this.pattern === 'leap_windup' ||
      this.pattern === 'double_leap_1' ||
      this.pattern === 'double_leap_2'
    ) {
      tintColor = isMilkFrog && this.phase === 3 ? '#ff8c42' : UI_PALETTE.gold;
      tintAlpha = 0.24;
    } else if (this.freezeTimerMs > 0) {
      tintColor = UI_PALETTE.cyan;
      tintAlpha = 0.42;
    } else if (!isMilkFrog && this.phase >= 2) {
      tintColor = UI_PALETTE.crimson;
      tintAlpha = 0.22;
    } else if (this.burnTimerMs > 0) {
      tintColor = UI_PALETTE.amber;
      tintAlpha = 0.3;
    } else if (this.poisonTimerMs > 0) {
      tintColor = UI_PALETTE.expGem;
      tintAlpha = 0.3;
    }

    const effectiveAlpha =
      this.hitFlashMs > 0 || isCleanRecoil ? 1 : this.alpha;
    const flipSpriteX =
      isMilkFrog &&
      !this.isCurrentMilkFrogSpriteSymmetricFront() &&
      !this.facingLeft;
    if (effectiveAlpha > 0) {
      ctx.save();
      if (flipSpriteX) {
        ctx.translate(spriteCx, 0);
        ctx.scale(-1, 1);
        ctx.translate(-spriteCx, 0);
      }
      if (tintColor) {
        const scratch = getBossScratchContext(w, h);
        if (scratch && bossScratchCanvas) {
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
          ctx.drawImage(bossScratchCanvas, 0, 0, w, h, spriteX, spriteY, w, h);
        } else {
          ctx.globalAlpha = effectiveAlpha;
          ctx.drawImage(this.image, spriteX, spriteY, w, h);
        }
      } else {
        ctx.globalAlpha = effectiveAlpha;
        ctx.drawImage(this.image, spriteX, spriteY, w, h);
      }
      ctx.restore();
    }

    // Enraged 4px orbiting fiery embers (Guardian Phase 2 & Milk Frog Phase 3 红温)
    if (isEnraged) {
      ctx.globalAlpha = 1;
      for (let i = 0; i < 6; i++) {
        const orbit = this.animClockMs * 0.0045 + (i * Math.PI * 2) / 6;
        const ex = Math.round((cx + Math.cos(orbit) * (w * 0.38)) / 4) * 4;
        const ey =
          Math.round(
            (spriteY + h * 0.52 + Math.sin(orbit * 1.5) * (h * 0.24)) / 4,
          ) * 4;
        ctx.fillStyle = UI_PALETTE.inkOutline;
        ctx.fillRect(ex - 4, ey - 4, 12, 12);
        ctx.fillStyle = i % 2 === 0 ? '#ff8c42' : '#d92b3a';
        ctx.fillRect(ex, ey, 4, 4);
        ctx.fillStyle = UI_PALETTE.goldBright;
        ctx.fillRect(ex, ey - 4, 4, 4);
      }
    }

    // Milk Frog Phase 3 (红温): sleek rising 4px cream-white steam puffs with warm #e87a5d edge
    if (isMilkFrog && this.phase === 3) {
      for (const side of [-1, 1] as const) {
        for (let pIdx = 0; pIdx < 2; pIdx++) {
          const cycle =
            (this.animClockMs * 0.0012 + pIdx * 0.5 + (side > 0 ? 0.25 : 0)) % 1;
          const driftX =
            side * (40 + cycle * 12) + Math.sin(cycle * Math.PI * 2) * 4;
          const puffX = Math.round((cx + rageTremorX + driftX) / 4) * 4;
          const puffY = Math.round((spriteY + 28 - cycle * 40) / 4) * 4;
          const puffAlpha = Math.max(0, Math.min(0.85, (1 - cycle) * 1.1));
          ctx.globalAlpha = puffAlpha;
          if (cycle < 0.65) {
            ctx.fillStyle = '#e87a5d';
            ctx.fillRect(puffX - 4, puffY + 4, 12, 4);
            ctx.fillRect(puffX + (side > 0 ? 8 : -4), puffY, 4, 4);
            ctx.fillStyle = '#faf0d7';
            ctx.fillRect(puffX - 4, puffY, 12, 4);
            ctx.fillRect(puffX, puffY - 4, 8, 4);
          } else {
            ctx.fillStyle = '#e87a5d';
            ctx.fillRect(puffX, puffY + 4, 8, 4);
            ctx.fillStyle = '#faf0d7';
            ctx.fillRect(puffX, puffY, 8, 4);
          }
        }
      }
      ctx.globalAlpha = 1;
    }

    // Crisp 4px-grid Golden Crown ONLY on Ancient Grove Guardian (Milk Frog's bald pear head IS the punchline!)
    if (!isMilkFrog) {
      ctx.globalAlpha = 1;
      const crownBob = Math.round((Math.sin(this.animClockMs * 0.008) * 4) / 4) * 4;
      const crownX = Math.round((cx - 22) / 4) * 4;
      const crownTop = this.usesCc0Sheet ? 12 : 4;
      const crownY = Math.round((spriteY + crownTop + crownBob) / 4) * 4;
      drawCrownIcon(ctx, crownX, crownY, 4);

      const rubyPulse = Math.floor(this.animClockMs / 150) % 2 === 0;
      ctx.fillStyle = isEnraged
        ? rubyPulse
          ? '#ff2424'
          : '#ff8593'
        : UI_PALETTE.expGem;
      ctx.fillRect(crownX + 20, crownY + 12, 4, 4);
      const glintCol = (Math.floor(this.animClockMs / 110) % 7) + 2;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(crownX + glintCol * 4, crownY + 16, 4, 4);
    }

    ctx.restore();
  }
}
