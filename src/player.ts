import {
  type CombatSheetKey,
  type CombatSpriteKey,
  drawPixelRotatedSprite,
} from './assets';
import type { PlayerAudio as BasePlayerAudio } from './audio';
import { Entity, normalizeDirection } from './entity';
import type { InputManager } from './input';
import {
  BOW_CHARGED_DAMAGE_MULT,
  BOW_CHARGED_SPEED,
  BOW_DRAW_MOVE_SPEED_MULT,
  BOW_FULL_DAMAGE_MULT,
  BOW_FULL_SPEED,
  BOW_MAX_ARROWS,
  BOW_MUZZLE_OFFSET,
  BOW_POWER_DAMAGE_MULT,
  BOW_POWER_SPEED,
  BOW_POWER_WINDOW_END_MS,
  BOW_POWER_WINDOW_START_MS,
  BOW_QUICK_DAMAGE_MULT,
  BOW_QUICK_SPEED,
  BOW_QUICK_THRESHOLD_MS,
  BOW_RELEASE_RECOVERY_MS,
  CHARGE_DAMAGE_MULT,
  CHARGE_THRESHOLD_MS,
  DASH_COOLDOWN_MS,
  DASH_DURATION_MS,
  DASH_ENERGY_COST,
  DASH_SPEED_MULT,
  DIAGONAL_RELEASE_GRACE_MS,
  ENERGY_RECOVERY_RATE,
  FIXED_DT,
  FRENZY_COOLDOWN_MULT,
  FRENZY_DAMAGE_MULT,
  FRENZY_DURATION_MS,
  HITBOX_OFFSET,
  INPUT_BUFFER_WINDOW_MS,
  MAGIC_DATA,
  MAGIC_ORDER,
  PERFECT_DODGE_ENERGY_REFUND,
  PERFECT_DODGE_WINDOW_MS,
  PLAYER_ATTACK_COOLDOWN_MS,
  PLAYER_INITIAL_ENERGY_RATIO,
  PLAYER_INITIAL_EXP,
  PLAYER_INITIAL_HEALTH_RATIO,
  PLAYER_INITIAL_STATS,
  PLAYER_INITIAL_UPGRADE_COST,
  PLAYER_INVULNERABILITY_MS,
  PLAYER_MAX_STATS,
  RELIC_ORDER,
  STAT_ORDER,
  STICKY_AIM_MAX_RAD,
  SWITCH_DURATION_COOLDOWN_MS,
  SWORD_ACTIVE_MS,
  SWORD_COMBO_WINDOW_MS,
  SWORD_FINISHER_ACTIVE_MS,
  SWORD_FINISHER_MOVE_CANCEL_OFFSET_MS,
  SWORD_FINISHER_MULT,
  SWORD_FINISHER_RECOVERY_MS,
  SWORD_FINISHER_STARTUP_MS,
  SWORD_LUNGE_DURATION_MS,
  SWORD_LUNGE_SPEED,
  SWORD_MOVE_CANCEL_OFFSET_MS,
  SWORD_RECOVERY_MS,
  SWORD_STARTUP_MS,
  WEAPON_DATA,
  WEAPON_ORDER,
  WEAPON_TRAITS,
} from './settings';
import { getDrawableDimensions } from './tile';
import {
  type AttackPhase,
  type BowShotTier,
  type BufferedActionType,
  type Collidable,
  type DirectionName,
  type DrawableImage,
  type MagicName,
  type PlayerStats,
  type PlayerStatus,
  Rect,
  type RelicId,
  type Vec2,
  type WeaponName,
} from './types';
import {
  drawPixelArc,
  drawPixelCircle,
  drawPixelLine,
  UI_PALETTE,
} from './uiTheme';
import { getWeaponPivot } from './weapon';

export interface PlayerAssetSource {
  getFrames(groupKey: string): readonly DrawableImage[];
  getHeroFrames?(status: PlayerStatus): readonly DrawableImage[];
  getCombatSprite?(key: CombatSpriteKey): DrawableImage | null;
  getCombatSheetFrames?(key: CombatSheetKey): readonly DrawableImage[];
}

export interface PlayerAudio extends BasePlayerAudio {
  playDash?(): void;
  playDodge?(): void;
  playChargeReady?(): void;
  playSpinSlash?(): void;
  playBowDraw?(): void;
  playBowRelease?(): void;
  playPowerShot?(): void;
  playArrowEmpty?(): void;
}

export interface WeaponAttackRequest {
  readonly isSpinAttack: boolean;
  readonly damageMultiplier: number;
  readonly comboStep: number;
  readonly aimAngle: number;
  readonly sweepDir: 1 | -1;
}

export interface ArrowFireRequest {
  readonly origin: Vec2;
  readonly angle: number;
  readonly tier: BowShotTier;
  readonly damage: number;
  readonly speed: number;
}

export interface PlayerCallbacks {
  createAttack: (request?: WeaponAttackRequest) => void;
  destroyAttack: () => void;
  createMagic?: (style: MagicName, strength: number, cost: number) => void;
  fireArrow?: (request: ArrowFireRequest) => void;
  findStickyAimTarget?: (
    origin: Vec2,
    aimAngle: number,
    maxRange: number,
    maxConeRad: number,
  ) => Vec2 | null;
  onWeaponProgress?: (progress: number) => void;
  onDashStart?: (direction: Vec2) => void;
  onDashAfterimage?: (image: DrawableImage, rect: Rect) => void;
  onPerfectDodge?: (pos: Vec2) => void;
  onChargeReady?: (pos: Vec2) => void;
  onSpinRelease?: (pos: Vec2, damageMultiplier: number) => void;
  onBowPowerFlash?: (muzzlePos: Vec2) => void;
  onArrowEmpty?: (pos: Vec2) => void;
}

interface BufferedAction {
  action: BufferedActionType;
  expiresAt: number;
}

const PLAYER_ANIMATION_KEYS: readonly PlayerStatus[] = [
  'up',
  'down',
  'left',
  'right',
  'up_idle',
  'down_idle',
  'left_idle',
  'right_idle',
  'up_attack',
  'down_attack',
  'left_attack',
  'right_attack',
];

const VAMPIRE_FANG_KILL_HEAL = 10;
const DASH_AFTERIMAGE_INTERVAL_MS = 32;
const MAGIC_CAST_LOCK_MS = 240;
const BOW_RELEASE_MOVE_CANCEL_MS = 50;
const SWORD_STICKY_RANGE = 220;
const BOW_STICKY_RANGE = 480;
const PASSIVE_QUIVER_REGEN_MS = 3200;

export function angleToCardinal(angle: number): DirectionName {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  // Horizontal tie-break keeps 45° diagonals mapped consistently to left/right.
  if (Math.abs(cos) >= Math.abs(sin)) {
    return cos >= 0 ? 'right' : 'left';
  }
  return sin >= 0 ? 'down' : 'up';
}

export function normalizeAngleDiff(targetAngle: number, baseAngle: number): number {
  let diff = targetAngle - baseAngle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

export function classifyBowShotTier(drawMs: number): {
  tier: BowShotTier;
  damageMult: number;
  speed: number;
} {
  if (drawMs < BOW_QUICK_THRESHOLD_MS) {
    return {
      tier: 'quick',
      damageMult: BOW_QUICK_DAMAGE_MULT,
      speed: BOW_QUICK_SPEED,
    };
  }
  if (drawMs < BOW_POWER_WINDOW_START_MS) {
    return {
      tier: 'charged',
      damageMult: BOW_CHARGED_DAMAGE_MULT,
      speed: BOW_CHARGED_SPEED,
    };
  }
  if (drawMs <= BOW_POWER_WINDOW_END_MS) {
    return {
      tier: 'power',
      damageMult: BOW_POWER_DAMAGE_MULT,
      speed: BOW_POWER_SPEED,
    };
  }
  return {
    tier: 'full',
    damageMult: BOW_FULL_DAMAGE_MULT,
    speed: BOW_FULL_SPEED,
  };
}

export function calculateWeaponDamage(
  baseAttack: number,
  weapon: WeaponName,
): number {
  return baseAttack + WEAPON_DATA[weapon].damage;
}

export function calculateMagicDamage(
  baseMagic: number,
  magic: MagicName,
): number {
  return baseMagic + MAGIC_DATA[magic].strength;
}

export function recoverEnergy(
  currentEnergy: number,
  maxEnergy: number,
  magicStat: number,
  multiplier = 1,
): number {
  if (currentEnergy < maxEnergy) {
    return Math.min(
      maxEnergy,
      currentEnergy + ENERGY_RECOVERY_RATE * magicStat * multiplier,
    );
  }
  return maxEnergy;
}

export class Player extends Entity {
  public readonly spriteType = 'player' as const;

  // Animation state (visual 4-way cardinal derived from 8-way aimAngle)
  public status: PlayerStatus = 'down';
  private readonly animations: Record<PlayerStatus, readonly DrawableImage[]>;

  // 8-way pure-keyboard decoupled aim state + 55ms diagonal release grace
  public aimAngle: number = Math.PI / 2;
  public aimVector: Vec2 = { x: 0, y: 1 };
  private lastDiagonalTime = -DIAGONAL_RELEASE_GRACE_MS - 1;
  private lastDiagonalAngle: number = Math.PI / 2;

  // Frame-phased Sword / Magic / Bow recovery state machine
  public attacking = false;
  public attackPhase: AttackPhase = 'none';
  public attackPhaseElapsedMs = 0;
  public readonly attackCooldown: number = PLAYER_ATTACK_COOLDOWN_MS;
  private currentStartupMs: number = SWORD_STARTUP_MS;
  private currentActiveMs: number = SWORD_ACTIVE_MS;
  private currentRecoveryMs: number = SWORD_RECOVERY_MS;
  private currentMoveCancelMs: number = SWORD_MOVE_CANCEL_OFFSET_MS;
  private isCurrentAttackFinisher = false;
  private activeAttackAngle: number = Math.PI / 2;
  private activeSweepDir: 1 | -1 = 1;
  private activeDamageMultiplier = 1;
  private activeComboStep = 0;
  private activeAttackKind: 'none' | 'sword' | 'magic' | 'bow_release' = 'none';

  // Decaying Attack Lunge impulse
  private lungeTimerMs = 0;
  private lungeDir: Vec2 = { x: 0, y: 1 };

  // 120ms Single-Slot Input Buffer
  private bufferedAction: BufferedAction | null = null;

  // Weapon selection & Sword 3-hit combo
  public weaponIndex = 0;
  public weapon: WeaponName = WEAPON_ORDER[0];
  public canSwitchWeapon = true;
  private weaponSwitchTime = 0;
  public readonly switchDurationCooldown: number = SWITCH_DURATION_COOLDOWN_MS;
  public swordComboStep = 0;
  private lastSwordSwingTime = -SWORD_COMBO_WINDOW_MS;

  // Sword Hold-to-Charge Spin Attack
  public chargeMs = 0;
  private chargeReadyNotified = false;
  private holdingSwordCharge = false;

  // Bow Timed Draw-Release + 6-Arrow Quiver
  public arrows: number = BOW_MAX_ARROWS;
  public readonly maxArrows: number = BOW_MAX_ARROWS;
  public isDrawingBow = false;
  public bowDrawMs = 0;
  private bowPowerFlashNotified = false;
  private arrowRegenAccumMs = 0;
  private bowReleaseVisualMs = 0;

  // Dash & Perfect Dodge
  public isDashing = false;
  private dashStartTime = -DASH_COOLDOWN_MS;
  private lastDashTime = -DASH_COOLDOWN_MS;
  private dashInvulnEndTime = -1;
  private dashDirection: Vec2 = { x: 0, y: 1 };
  private perfectDodgeTriggeredThisDash = false;
  private dashAfterimageAccumMs = 0;
  public empoweredCrit = false;

  // Magic selection
  public magicIndex = 0;
  public magic: MagicName = MAGIC_ORDER[0];
  public canSwitchMagic = true;
  private magicSwitchTime = 0;

  // Relics & buffs
  public readonly relics = new Set<RelicId>();
  public frenzyTimerMs = 0;

  // Player stats & progression
  public stats: PlayerStats = { ...PLAYER_INITIAL_STATS };
  public readonly maxStats: PlayerStats = { ...PLAYER_MAX_STATS };
  public upgradeCost: PlayerStats = { ...PLAYER_INITIAL_UPGRADE_COST };
  public health: number = this.stats.health * PLAYER_INITIAL_HEALTH_RATIO;
  public energy: number = this.stats.energy * PLAYER_INITIAL_ENERGY_RATIO;
  public exp: number = PLAYER_INITIAL_EXP;

  // Invulnerability state
  public vulnerable = true;
  public hurtTime = 0;
  public readonly invulnerabilityDuration: number = PLAYER_INVULNERABILITY_MS;

  private readonly input: InputManager;
  private readonly callbacks: PlayerCallbacks;
  private readonly audio?: PlayerAudio;
  private readonly bowSprite: DrawableImage | null;
  private readonly arrowSprite: DrawableImage | null;
  private readonly arrowGoldSprite: DrawableImage | null;
  private readonly sparkFrames: readonly DrawableImage[] | null;
  private visualTick = 0;

  constructor(
    x: number,
    y: number,
    assets: PlayerAssetSource,
    input: InputManager,
    obstacleSprites: readonly Collidable[],
    callbacks: PlayerCallbacks,
    audio?: PlayerAudio,
  ) {
    const animations = {} as Record<PlayerStatus, readonly DrawableImage[]>;
    for (const key of PLAYER_ANIMATION_KEYS) {
      const heroFrames = assets.getHeroFrames?.(key);
      animations[key] =
        heroFrames && heroFrames.length > 0
          ? heroFrames
          : assets.getFrames(`player/${key}`);
    }

    const initialImage = animations.down[0];
    const { width, height } = getDrawableDimensions(initialImage);
    const rect = new Rect(x, y, width, height);
    const offset = HITBOX_OFFSET.player;
    const hitbox = rect.inflate(offset.dx, offset.dy);

    super(rect, hitbox, obstacleSprites);
    this.animations = animations;
    this.image = initialImage;
    this.input = input;
    this.callbacks = callbacks;
    this.audio = audio;

    this.bowSprite =
      assets.getCombatSprite?.('bow2') ??
      assets.getCombatSprite?.('bow') ??
      null;
    this.arrowSprite = assets.getCombatSprite?.('arrow') ?? null;
    this.arrowGoldSprite = assets.getCombatSprite?.('arrow_gold') ?? null;
    const spark = assets.getCombatSheetFrames?.('spark');
    this.sparkFrames = spark && spark.length > 0 ? spark : null;
  }

  public get speed(): number {
    return this.stats.speed;
  }

  public getFacingDirection(): DirectionName {
    return this.status.split('_')[0] as DirectionName;
  }

  public setAimAngle(angle: number): void {
    this.aimAngle = angle;
    this.aimVector = { x: Math.cos(angle), y: Math.sin(angle) };
    const cardinal = angleToCardinal(angle);
    if (this.status.includes('_attack')) {
      this.status = `${cardinal}_attack` as PlayerStatus;
    } else if (this.status.includes('_idle')) {
      this.status = `${cardinal}_idle` as PlayerStatus;
    } else {
      this.status = cardinal;
    }
  }

  public getBowMuzzlePosition(angle: number = this.aimAngle): Vec2 {
    const pivot = getWeaponPivot(this.rect);
    return {
      x: pivot.x + Math.cos(angle) * BOW_MUZZLE_OFFSET,
      y: pivot.y + Math.sin(angle) * BOW_MUZZLE_OFFSET,
    };
  }

  public isInBowPowerWindow(): boolean {
    return (
      this.isDrawingBow &&
      this.bowDrawMs >= BOW_POWER_WINDOW_START_MS &&
      this.bowDrawMs <= BOW_POWER_WINDOW_END_MS
    );
  }

  public getBowDrawRatio(): number {
    if (!this.isDrawingBow) {
      return 0;
    }
    return Math.max(0, Math.min(1, this.bowDrawMs / BOW_POWER_WINDOW_END_MS));
  }

  public refillArrows(amount: number): number {
    const add = Math.max(0, Math.floor(amount));
    if (add <= 0 || this.arrows >= this.maxArrows) {
      return 0;
    }
    const prev = this.arrows;
    this.arrows = Math.min(this.maxArrows, this.arrows + add);
    if (this.arrows >= this.maxArrows) {
      this.arrowRegenAccumMs = 0;
    }
    return this.arrows - prev;
  }

  public addRelic(id: RelicId): boolean {
    if (this.relics.has(id)) {
      return false;
    }
    this.relics.add(id);
    return true;
  }

  public hasRelic(id: RelicId): boolean {
    return this.relics.has(id);
  }

  public getActiveRelics(): RelicId[] {
    return RELIC_ORDER.filter((id) => this.relics.has(id));
  }

  public activateFrenzy(durationMs: number = FRENZY_DURATION_MS): void {
    this.frenzyTimerMs = Math.max(this.frenzyTimerMs, durationMs);
  }

  public isFrenzyActive(): boolean {
    return this.frenzyTimerMs > 0;
  }

  public getFrenzyRatio(): number {
    return Math.max(0, Math.min(1, this.frenzyTimerMs / FRENZY_DURATION_MS));
  }

  public getEffectiveMoveSpeed(): number {
    const weaponBonus = WEAPON_TRAITS[this.weapon].speedBonus;
    const relicBonus = this.hasRelic('wind_boots') ? 0.1 : 0;
    const bowStrafeFactor = this.isDrawingBow ? BOW_DRAW_MOVE_SPEED_MULT : 1;
    const chargeFactor =
      !this.attacking &&
      !this.isDrawingBow &&
      this.holdingSwordCharge &&
      this.chargeMs > 120
        ? 0.68
        : 1;
    return (
      this.stats.speed *
      (1 + weaponBonus + relicBonus) *
      bowStrafeFactor *
      chargeFactor
    );
  }

  public getEffectiveDashCooldown(): number {
    return this.hasRelic('wind_boots')
      ? Math.round(DASH_COOLDOWN_MS * 0.65)
      : DASH_COOLDOWN_MS;
  }

  public getEffectiveDashCost(): number {
    return this.hasRelic('arcane_pendant')
      ? DASH_ENERGY_COST * 0.75
      : DASH_ENERGY_COST;
  }

  public getEffectiveMagicCost(magic: MagicName): number {
    const base = MAGIC_DATA[magic].cost;
    return this.hasRelic('arcane_pendant') ? Math.round(base * 0.75) : base;
  }

  public getDashCooldownRatio(nowMs: number): number {
    const cd = this.getEffectiveDashCooldown();
    if (cd <= 0) {
      return 1;
    }
    return Math.max(0, Math.min(1, (nowMs - this.lastDashTime) / cd));
  }

  public getChargeRatio(): number {
    if (this.weapon === 'bow' && this.isDrawingBow) {
      return this.getBowDrawRatio();
    }
    return Math.max(0, Math.min(1, this.chargeMs / CHARGE_THRESHOLD_MS));
  }

  public isDashInvulnerable(nowMs: number): boolean {
    return this.isDashing || nowMs < this.dashInvulnEndTime;
  }

  public bufferAction(action: BufferedActionType, nowMs: number): void {
    this.bufferedAction = {
      action,
      expiresAt: nowMs + INPUT_BUFFER_WINDOW_MS,
    };
  }

  public getBufferedAction(): BufferedActionType | null {
    return this.bufferedAction?.action ?? null;
  }

  private cancelAttackState(): void {
    if (this.attackPhase === 'active') {
      this.callbacks.destroyAttack();
    }
    this.attacking = false;
    this.attackPhase = 'none';
    this.attackPhaseElapsedMs = 0;
    this.activeAttackKind = 'none';
    this.lungeTimerMs = 0;
    this.holdingSwordCharge = false;
    this.chargeMs = 0;
    this.chargeReadyNotified = false;
    this.isDrawingBow = false;
    this.bowDrawMs = 0;
    this.bowPowerFlashNotified = false;
  }

  private resolveStickyAim(
    origin: Vec2,
    baseAngle: number,
    maxRange: number,
  ): number {
    const target = this.callbacks.findStickyAimTarget?.(
      origin,
      baseAngle,
      maxRange,
      STICKY_AIM_MAX_RAD,
    );
    if (!target) {
      return baseAngle;
    }
    const toTargetAngle = Math.atan2(target.y - origin.y, target.x - origin.x);
    if (Math.abs(normalizeAngleDiff(toTargetAngle, baseAngle)) <= STICKY_AIM_MAX_RAD) {
      return toTargetAngle;
    }
    return baseAngle;
  }

  /**
   * Attempts to trigger a Dash burst in the current 8-way input (or aim) direction.
   * Allowed ANYTIME (cancels startup, active, recovery, or bow draw!).
   */
  public startDash(nowMs: number, explicitDir?: Vec2): boolean {
    if (this.isDashing) {
      return false;
    }
    if (nowMs - this.lastDashTime < this.getEffectiveDashCooldown()) {
      return false;
    }
    const cost = this.getEffectiveDashCost();
    if (this.energy < cost) {
      return false;
    }

    // Dash cancels any active attack phase (including Sword recovery) or bow draw immediately.
    if (this.attacking || this.attackPhase !== 'none' || this.isDrawingBow) {
      this.cancelAttackState();
    }

    this.energy -= cost;
    this.isDashing = true;
    this.dashStartTime = nowMs;
    this.lastDashTime = nowMs;
    this.dashInvulnEndTime = nowMs + PERFECT_DODGE_WINDOW_MS;
    this.perfectDodgeTriggeredThisDash = false;
    this.dashAfterimageAccumMs = 0;

    const inputVec: Vec2 = explicitDir ?? {
      x: (this.input.isRight() ? 1 : 0) - (this.input.isLeft() ? 1 : 0),
      y: (this.input.isDownDir() ? 1 : 0) - (this.input.isUp() ? 1 : 0),
    };
    const rawDir =
      inputVec.x !== 0 || inputVec.y !== 0 ? inputVec : this.aimVector;
    this.dashDirection = normalizeDirection(rawDir);
    this.setAimAngle(Math.atan2(this.dashDirection.y, this.dashDirection.x));

    this.audio?.playDash?.();
    this.callbacks.onDashStart?.({ ...this.dashDirection });
    if (this.image) {
      this.callbacks.onDashAfterimage?.(this.image, this.rect.clone());
    }
    return true;
  }

  /**
   * Triggers Perfect Dodge if an enemy hit or projectile overlaps player during Dash i-frames.
   */
  public tryPerfectDodge(nowMs: number): boolean {
    if (!this.isDashInvulnerable(nowMs)) {
      return false;
    }
    if (!this.perfectDodgeTriggeredThisDash) {
      this.perfectDodgeTriggeredThisDash = true;
      this.energy = Math.min(
        this.stats.energy,
        this.energy + PERFECT_DODGE_ENERGY_REFUND,
      );
      this.empoweredCrit = true;
      this.vulnerable = false;
      this.hurtTime = nowMs;
      this.audio?.playDodge?.();
      this.callbacks.onPerfectDodge?.(this.rect.center);
    }
    return true;
  }

  /**
   * Called when player kills an enemy (applies Vampire Fang heal passive).
   */
  public onEnemyKilled(): number {
    if (!this.hasRelic('vampire_fang')) {
      return 0;
    }
    const prev = this.health;
    this.health = Math.min(
      this.stats.health,
      this.health + VAMPIRE_FANG_KILL_HEAL,
    );
    return Math.max(0, this.health - prev);
  }

  private getMovementInputVec(): Vec2 {
    return {
      x: (this.input.isRight() ? 1 : 0) - (this.input.isLeft() ? 1 : 0),
      y: (this.input.isDownDir() ? 1 : 0) - (this.input.isUp() ? 1 : 0),
    };
  }

  private updateAimFromInput(inputVec: Vec2, nowMs: number): void {
    const { x, y } = inputVec;
    if (x !== 0 && y !== 0) {
      const diagAngle = Math.atan2(y, x);
      this.lastDiagonalTime = nowMs;
      this.lastDiagonalAngle = diagAngle;
      this.setAimAngle(diagAngle);
      return;
    }

    if (x !== 0 || y !== 0) {
      // Diagonal Release Grace (55ms): if player releases one axis of a diagonal just before
      // attacking or stopping, keep the exact diagonal aim unless they reversed axis.
      const withinGrace =
        nowMs - this.lastDiagonalTime <= DIAGONAL_RELEASE_GRACE_MS;
      const sameComponent =
        (x !== 0 && Math.sign(Math.cos(this.lastDiagonalAngle)) === x) ||
        (y !== 0 && Math.sign(Math.sin(this.lastDiagonalAngle)) === y);
      if (withinGrace && sameComponent) {
        this.setAimAngle(this.lastDiagonalAngle);
      } else {
        this.setAimAngle(Math.atan2(y, x));
      }
    }
  }

  private startSwordAttack(nowMs: number, isChargeSpin: boolean): void {
    if (this.attackPhase === 'active') {
      this.callbacks.destroyAttack();
    }

    // Read fresh 8-way direction right on swing start so instant directional attacks feel razor sharp.
    const moveVec = this.getMovementInputVec();
    this.updateAimFromInput(moveVec, nowMs);

    const pivot = getWeaponPivot(this.rect);
    const strikeAngle = this.resolveStickyAim(
      pivot,
      this.aimAngle,
      SWORD_STICKY_RANGE,
    );
    this.setAimAngle(strikeAngle);

    let isFinisher = false;
    let damageMultiplier = 1;
    let sweepDir: 1 | -1 = 1;
    let comboStep = 0;

    if (isChargeSpin) {
      isFinisher = true;
      damageMultiplier = CHARGE_DAMAGE_MULT;
      comboStep = 3;
      sweepDir = 1;
      this.swordComboStep = 0;
    } else {
      if (nowMs - this.lastSwordSwingTime <= SWORD_COMBO_WINDOW_MS) {
        this.swordComboStep = (this.swordComboStep + 1) % 3;
      } else {
        this.swordComboStep = 0;
      }
      this.lastSwordSwingTime = nowMs;
      comboStep = this.swordComboStep;

      if (comboStep === 2) {
        isFinisher = true;
        damageMultiplier = SWORD_FINISHER_MULT;
        sweepDir = 1;
      } else {
        isFinisher = false;
        damageMultiplier = 1;
        sweepDir = comboStep === 0 ? 1 : -1;
      }
    }

    const frenzyScale = this.isFrenzyActive() ? FRENZY_COOLDOWN_MULT : 1;
    this.currentStartupMs = Math.max(
      16,
      Math.round(
        (isFinisher ? SWORD_FINISHER_STARTUP_MS : SWORD_STARTUP_MS) *
          frenzyScale,
      ),
    );
    this.currentActiveMs = Math.max(
      50,
      Math.round(
        (isFinisher ? SWORD_FINISHER_ACTIVE_MS : SWORD_ACTIVE_MS) * frenzyScale,
      ),
    );
    this.currentRecoveryMs = Math.max(
      50,
      Math.round(
        (isFinisher ? SWORD_FINISHER_RECOVERY_MS : SWORD_RECOVERY_MS) *
          frenzyScale,
      ),
    );
    this.currentMoveCancelMs = Math.max(
      16,
      Math.round(
        (isFinisher
          ? SWORD_FINISHER_MOVE_CANCEL_OFFSET_MS
          : SWORD_MOVE_CANCEL_OFFSET_MS) * frenzyScale,
      ),
    );

    this.attacking = true;
    this.attackPhase = 'startup';
    this.attackPhaseElapsedMs = 0;
    this.activeAttackKind = 'sword';
    this.isCurrentAttackFinisher = isFinisher;
    this.activeAttackAngle = strikeAngle;
    this.activeSweepDir = sweepDir;
    this.activeDamageMultiplier = damageMultiplier;
    this.activeComboStep = comboStep;

    // Decaying forward Attack Lunge impulse along exact 8-way strikeAngle
    this.lungeTimerMs = SWORD_LUNGE_DURATION_MS;
    this.lungeDir = {
      x: Math.cos(strikeAngle),
      y: Math.sin(strikeAngle),
    };
  }

  private startBowDraw(): boolean {
    if (this.arrows <= 0) {
      this.audio?.playArrowEmpty?.();
      this.callbacks.onArrowEmpty?.(this.rect.center);
      return false;
    }
    this.isDrawingBow = true;
    this.bowDrawMs = 0;
    this.bowPowerFlashNotified = false;
    this.audio?.playBowDraw?.();
    return true;
  }

  private releaseBowShot(nowMs: number): void {
    const drawMs = this.bowDrawMs;
    this.isDrawingBow = false;
    this.bowDrawMs = 0;
    this.bowPowerFlashNotified = false;

    if (this.arrows <= 0) {
      return;
    }

    // Refresh aim from current input (preserving 55ms diagonal grace)
    const moveVec = this.getMovementInputVec();
    this.updateAimFromInput(moveVec, nowMs);

    const { tier, damageMult, speed } = classifyBowShotTier(drawMs);
    const pivot = getWeaponPivot(this.rect);
    const shotAngle = this.resolveStickyAim(pivot, this.aimAngle, BOW_STICKY_RANGE);
    this.setAimAngle(shotAngle);

    const origin = this.getBowMuzzlePosition(shotAngle);
    const damage = this.getEffectiveWeaponDamage(damageMult);
    this.arrows = Math.max(0, this.arrows - 1);

    this.bowReleaseVisualMs = BOW_RELEASE_RECOVERY_MS;
    this.attacking = true;
    this.attackPhase = 'recovery';
    this.attackPhaseElapsedMs = 0;
    this.activeAttackKind = 'bow_release';
    this.currentRecoveryMs = BOW_RELEASE_RECOVERY_MS;
    this.currentMoveCancelMs = BOW_RELEASE_MOVE_CANCEL_MS;

    this.callbacks.fireArrow?.({
      origin,
      angle: shotAngle,
      tier,
      damage,
      speed,
    });
  }

  private performWeaponSwitch(nowMs: number): void {
    this.canSwitchWeapon = false;
    this.weaponSwitchTime = nowMs;
    this.weaponIndex = (this.weaponIndex + 1) % WEAPON_ORDER.length;
    this.weapon = WEAPON_ORDER[this.weaponIndex];
    this.swordComboStep = 0;
    this.chargeMs = 0;
    this.chargeReadyNotified = false;
    this.holdingSwordCharge = false;
    if (this.isDrawingBow) {
      this.isDrawingBow = false;
      this.bowDrawMs = 0;
      this.bowPowerFlashNotified = false;
    }
  }

  private canCancelForAttackOrSwitch(): boolean {
    if (this.isDashing || this.isDrawingBow) {
      return false;
    }
    if (this.attackPhase === 'none') {
      return true;
    }
    if (this.attackPhase === 'recovery') {
      return (
        this.activeAttackKind === 'sword' ||
        (this.activeAttackKind === 'bow_release' &&
          this.attackPhaseElapsedMs >= BOW_RELEASE_MOVE_CANCEL_MS)
      );
    }
    return false;
  }

  private canCancelForMovement(): boolean {
    if (this.attackPhase === 'none') {
      return true;
    }
    return (
      this.attackPhase === 'recovery' &&
      this.attackPhaseElapsedMs >= this.currentMoveCancelMs
    );
  }

  private advanceAttackPhase(): void {
    if (this.attackPhase === 'none') {
      return;
    }

    this.attackPhaseElapsedMs += FIXED_DT;

    if (this.attackPhase === 'startup') {
      if (this.attackPhaseElapsedMs >= this.currentStartupMs) {
        this.attackPhase = 'active';
        this.attackPhaseElapsedMs = 0;

        this.callbacks.createAttack({
          isSpinAttack: this.isCurrentAttackFinisher,
          damageMultiplier: this.activeDamageMultiplier,
          comboStep: this.activeComboStep,
          aimAngle: this.activeAttackAngle,
          sweepDir: this.activeSweepDir,
        });
        this.callbacks.onWeaponProgress?.(0);

        if (this.isCurrentAttackFinisher) {
          this.audio?.playSpinSlash?.();
          this.callbacks.onSpinRelease?.(
            this.rect.center,
            this.activeDamageMultiplier,
          );
        } else {
          this.audio?.playSword();
        }
      }
      return;
    }

    if (this.attackPhase === 'active') {
      const progress = Math.min(
        1,
        this.attackPhaseElapsedMs / Math.max(1, this.currentActiveMs),
      );
      this.callbacks.onWeaponProgress?.(progress);

      if (this.attackPhaseElapsedMs >= this.currentActiveMs) {
        this.attackPhase = 'recovery';
        this.attackPhaseElapsedMs = 0;
        this.callbacks.destroyAttack();
      }
      return;
    }

    if (this.attackPhase === 'recovery') {
      if (this.attackPhaseElapsedMs >= this.currentRecoveryMs) {
        this.attackPhase = 'none';
        this.attackPhaseElapsedMs = 0;
        this.attacking = false;
        this.activeAttackKind = 'none';
      }
    }
  }

  private consumeBufferedAction(nowMs: number): boolean {
    if (!this.bufferedAction) {
      return false;
    }
    if (nowMs > this.bufferedAction.expiresAt) {
      this.bufferedAction = null;
      return false;
    }

    const { action } = this.bufferedAction;

    if (action === 'dash') {
      if (this.startDash(nowMs)) {
        this.bufferedAction = null;
        return true;
      }
      return false;
    }

    if (action === 'switch_weapon') {
      if (this.canSwitchWeapon && this.canCancelForAttackOrSwitch()) {
        if (this.attackPhase !== 'none') {
          this.cancelAttackState();
        }
        this.performWeaponSwitch(nowMs);
        this.bufferedAction = null;
        return true;
      }
      return false;
    }

    if (action === 'attack') {
      if (this.canCancelForAttackOrSwitch()) {
        if (this.attackPhase !== 'none') {
          this.cancelAttackState();
        }
        this.bufferedAction = null;
        if (this.weapon === 'bow') {
          return this.startBowDraw();
        }
        this.holdingSwordCharge = true;
        this.chargeMs = 0;
        this.chargeReadyNotified = false;
        this.startSwordAttack(nowMs, false);
        return true;
      }
    }

    return false;
  }

  private updateSwordChargeState(nowMs: number): void {
    if (this.weapon !== 'sword') {
      this.chargeMs = 0;
      this.chargeReadyNotified = false;
      this.holdingSwordCharge = false;
      return;
    }

    const attackHeld = this.input.isAttackHeld?.() ?? this.input.isAttack();
    const attackReleased = this.input.wasAttackReleased?.() ?? false;

    if (attackHeld) {
      if (this.holdingSwordCharge) {
        this.chargeMs = Math.min(
          CHARGE_THRESHOLD_MS + 200,
          this.chargeMs + FIXED_DT,
        );
        if (this.chargeMs >= CHARGE_THRESHOLD_MS && !this.chargeReadyNotified) {
          this.chargeReadyNotified = true;
          this.audio?.playChargeReady?.();
          this.callbacks.onChargeReady?.(this.rect.center);
        }
      }
    } else if (attackReleased && this.holdingSwordCharge) {
      const shouldSpin = this.chargeMs >= CHARGE_THRESHOLD_MS;
      this.chargeMs = 0;
      this.chargeReadyNotified = false;
      this.holdingSwordCharge = false;

      if (shouldSpin && !this.isDashing) {
        this.cancelAttackState();
        this.startSwordAttack(nowMs, true);
      }
    } else if (!attackHeld) {
      this.chargeMs = 0;
      this.chargeReadyNotified = false;
      this.holdingSwordCharge = false;
    }
  }

  private updateBowDrawState(nowMs: number): void {
    if (!this.isDrawingBow) {
      return;
    }
    if (this.weapon !== 'bow') {
      this.isDrawingBow = false;
      this.bowDrawMs = 0;
      this.bowPowerFlashNotified = false;
      return;
    }

    const attackHeld = this.input.isAttackHeld?.() ?? this.input.isAttack();
    const attackReleased = this.input.wasAttackReleased?.() ?? false;

    if (attackReleased || !attackHeld) {
      this.releaseBowShot(nowMs);
      return;
    }

    this.bowDrawMs += FIXED_DT;
    if (
      this.bowDrawMs >= BOW_POWER_WINDOW_START_MS &&
      !this.bowPowerFlashNotified
    ) {
      this.bowPowerFlashNotified = true;
      this.audio?.playChargeReady?.();
      this.callbacks.onBowPowerFlash?.(this.getBowMuzzlePosition(this.aimAngle));
    }
  }

  private readInput(nowMs: number): void {
    // 1. Dash (cancels anything immediately; buffers if briefly on cooldown)
    const dashJustPressed = this.input.wasDashJustPressed?.() ?? false;
    const dashHeld = this.input.isDashPressed?.() ?? false;
    if ((dashJustPressed || dashHeld) && !this.isDashing) {
      if (this.startDash(nowMs)) {
        return;
      }
      if (dashJustPressed) {
        this.bufferAction('dash', nowMs);
      }
    }

    if (this.isDashing) {
      return;
    }

    // 2. Capture freshly pressed Attack / Weapon Switch into the 120ms buffer when locked
    const attackJustPressed = this.input.wasAttackJustPressed?.() ?? false;
    const switchWeaponPressed = this.input.isSwitchWeapon();
    const switchWeaponJustPressed =
      this.input.wasJustPressed?.('KeyQ') ?? switchWeaponPressed;

    if (attackJustPressed) {
      if (this.canCancelForAttackOrSwitch()) {
        if (this.attackPhase !== 'none') {
          this.cancelAttackState();
        }
        if (this.weapon === 'bow') {
          this.startBowDraw();
        } else {
          this.holdingSwordCharge = true;
          this.chargeMs = 0;
          this.chargeReadyNotified = false;
          this.startSwordAttack(nowMs, false);
        }
      } else if (!this.isDrawingBow) {
        this.bufferAction('attack', nowMs);
      }
    } else if (
      this.input.isAttack() &&
      !this.holdingSwordCharge &&
      !this.isDrawingBow &&
      this.attackPhase === 'none'
    ) {
      // Compatibility fallback for mocks that only toggle isAttack() without wasAttackJustPressed()
      if (this.weapon === 'bow') {
        this.startBowDraw();
      } else {
        this.holdingSwordCharge = true;
        this.chargeMs = 0;
        this.chargeReadyNotified = false;
        this.startSwordAttack(nowMs, false);
      }
    }

    // Weapon switch (Q) — instant toggle between Sword <-> Bow (buffers if mid-Active)
    if ((switchWeaponJustPressed || switchWeaponPressed) && this.canSwitchWeapon) {
      if (this.canCancelForAttackOrSwitch()) {
        if (this.attackPhase !== 'none') {
          this.cancelAttackState();
        }
        this.performWeaponSwitch(nowMs);
      } else if (switchWeaponJustPressed) {
        this.bufferAction('switch_weapon', nowMs);
      }
    }

    // 3. Movement + 8-Way Aim (allowed anytime free, during Bow Draw strafe, or past Move Cancel window!)
    const moveVec = this.getMovementInputVec();
    const hasMoveInput = moveVec.x !== 0 || moveVec.y !== 0;

    if (this.isDrawingBow || this.attackPhase === 'none') {
      this.direction.x = moveVec.x;
      this.direction.y = moveVec.y;
      if (hasMoveInput) {
        this.updateAimFromInput(moveVec, nowMs);
      }
    } else if (hasMoveInput && this.canCancelForMovement()) {
      // Post-hit movement cancel! Exits recovery smoothly and begins moving on this exact tick.
      this.cancelAttackState();
      this.direction.x = moveVec.x;
      this.direction.y = moveVec.y;
      this.updateAimFromInput(moveVec, nowMs);
    } else {
      this.direction.x = 0;
      this.direction.y = 0;
    }

    // 4. Magic cast & Magic switch (when not locked or drawing)
    if (this.attackPhase === 'none' && !this.isDrawingBow) {
      if (this.input.isMagic()) {
        const style = MAGIC_ORDER[this.magicIndex];
        const strength = MAGIC_DATA[style].strength + this.stats.magic;
        const cost = this.getEffectiveMagicCost(style);
        this.attacking = true;
        this.attackPhase = 'recovery';
        this.attackPhaseElapsedMs = 0;
        this.activeAttackKind = 'magic';
        this.currentRecoveryMs = MAGIC_CAST_LOCK_MS;
        this.currentMoveCancelMs = Math.round(MAGIC_CAST_LOCK_MS * 0.65);
        this.callbacks.createMagic?.(style, strength, cost);
      }

      if (this.input.isSwitchMagic() && this.canSwitchMagic) {
        this.canSwitchMagic = false;
        this.magicSwitchTime = nowMs;
        this.magicIndex = (this.magicIndex + 1) % MAGIC_ORDER.length;
        this.magic = MAGIC_ORDER[this.magicIndex];
      }
    }
  }

  public getStatus(): void {
    const cardinal = angleToCardinal(this.aimAngle);

    if (this.attacking && this.attackPhase !== 'none') {
      this.direction.x = 0;
      this.direction.y = 0;
      this.status = `${cardinal}_attack` as PlayerStatus;
      return;
    }

    if (this.direction.x === 0 && this.direction.y === 0) {
      this.status = `${cardinal}_idle` as PlayerStatus;
    } else {
      this.status = cardinal;
    }
  }

  public cooldowns(nowMs: number): void {
    if (this.isDashing) {
      if (nowMs - this.dashStartTime >= DASH_DURATION_MS) {
        this.isDashing = false;
      }
    }

    if (!this.canSwitchWeapon) {
      if (nowMs - this.weaponSwitchTime >= this.switchDurationCooldown) {
        this.canSwitchWeapon = true;
      }
    }

    if (!this.canSwitchMagic) {
      if (nowMs - this.magicSwitchTime >= this.switchDurationCooldown) {
        this.canSwitchMagic = true;
      }
    }

    if (!this.vulnerable) {
      if (nowMs - this.hurtTime >= this.invulnerabilityDuration) {
        this.vulnerable = true;
      }
    }

    if (this.frenzyTimerMs > 0) {
      this.frenzyTimerMs = Math.max(0, this.frenzyTimerMs - FIXED_DT);
    }

    if (this.bowReleaseVisualMs > 0) {
      this.bowReleaseVisualMs = Math.max(0, this.bowReleaseVisualMs - FIXED_DT);
    }

    // Gentle passive quiver regen (+1 arrow every 3200ms while < maxArrows & NOT actively drawing bow)
    if (this.arrows < this.maxArrows && !this.isDrawingBow) {
      this.arrowRegenAccumMs += FIXED_DT;
      if (this.arrowRegenAccumMs >= PASSIVE_QUIVER_REGEN_MS) {
        this.arrowRegenAccumMs -= PASSIVE_QUIVER_REGEN_MS;
        this.arrows = Math.min(this.maxArrows, this.arrows + 1);
      }
    } else if (this.arrows >= this.maxArrows) {
      this.arrowRegenAccumMs = 0;
    }
  }

  public animate(nowMs: number): void {
    const animation = this.animations[this.status];
    this.frameIndex += this.animationSpeed;
    if (this.frameIndex >= animation.length) {
      this.frameIndex = 0;
    }

    const frame = animation[Math.floor(this.frameIndex)];
    this.image = frame;
    const { width, height } = getDrawableDimensions(frame);
    this.rect = Rect.fromCenter(
      this.hitbox.centerX,
      this.hitbox.centerY,
      width,
      height,
    );

    if (this.isDashing) {
      this.alpha = 0.85;
    } else if (!this.vulnerable) {
      this.alpha = this.waveValue(nowMs);
    } else {
      this.alpha = 1;
    }
  }

  public takeDamage(amount: number, nowMs: number): boolean {
    if (this.tryPerfectDodge(nowMs)) {
      return false;
    }
    if (!this.vulnerable) {
      return false;
    }
    this.health = Math.max(0, this.health - amount);
    this.vulnerable = false;
    this.hurtTime = nowMs;
    return true;
  }

  public getFullWeaponDamage(): number {
    return calculateWeaponDamage(this.stats.attack, this.weapon);
  }

  public getEffectiveWeaponDamage(multiplier = 1): number {
    const base = this.getFullWeaponDamage();
    const frenzyMult = this.isFrenzyActive() ? FRENZY_DAMAGE_MULT : 1;
    return Math.round(base * multiplier * frenzyMult);
  }

  public getFullMagicDamage(magicName: MagicName = this.magic): number {
    return calculateMagicDamage(this.stats.magic, magicName);
  }

  public getValueByIndex(index: number): number {
    return this.stats[STAT_ORDER[index]];
  }

  public getCostByIndex(index: number): number {
    return this.upgradeCost[STAT_ORDER[index]];
  }

  public energyRecovery(): void {
    const multiplier = this.hasRelic('arcane_pendant') ? 1.5 : 1;
    this.energy = recoverEnergy(
      this.energy,
      this.stats.energy,
      this.stats.magic,
      multiplier,
    );
  }

  public update(nowMs: number): void {
    this.visualTick += 1;

    // 1. Advance frame-phased attack timers & cooldowns first so exact cancel frames open immediately
    this.cooldowns(nowMs);
    this.advanceAttackPhase();
    this.consumeBufferedAction(nowMs);

    // 2. Update Sword hold-charge & Bow timed draw-release state
    this.updateSwordChargeState(nowMs);
    this.updateBowDrawState(nowMs);

    // 3. Process live keyboard input (with cancel windows & input buffering)
    this.readInput(nowMs);

    // 4. Dash burst movement
    if (this.isDashing) {
      this.direction.x = this.dashDirection.x;
      this.direction.y = this.dashDirection.y;
      this.animate(nowMs);
      this.move(this.getEffectiveMoveSpeed() * DASH_SPEED_MULT);
      this.dashAfterimageAccumMs += FIXED_DT;
      if (
        this.dashAfterimageAccumMs >= DASH_AFTERIMAGE_INTERVAL_MS &&
        this.image
      ) {
        this.dashAfterimageAccumMs = 0;
        this.callbacks.onDashAfterimage?.(this.image, this.rect.clone());
      }
      this.energyRecovery();
      return;
    }

    // 5. Status, animation, and obstacle-safe movement (including decaying Sword lunge impulse)
    this.getStatus();
    this.animate(nowMs);

    if (this.lungeTimerMs > 0) {
      const ratio = this.lungeTimerMs / SWORD_LUNGE_DURATION_MS;
      const lungeSpeed = SWORD_LUNGE_SPEED * ratio;
      this.direction.x = this.lungeDir.x;
      this.direction.y = this.lungeDir.y;
      this.move(lungeSpeed);
      this.direction.x = 0;
      this.direction.y = 0;
      this.lungeTimerMs = Math.max(0, this.lungeTimerMs - FIXED_DT);
    } else {
      this.move(this.getEffectiveMoveSpeed());
    }

    this.energyRecovery();
  }

  private drawBowAndSightline(
    ctx: CanvasRenderingContext2D,
    screenX: number,
    screenY: number,
  ): void {
    if (
      this.weapon !== 'bow' ||
      (!this.isDrawingBow && this.bowReleaseVisualMs <= 0)
    ) {
      return;
    }

    // Exact same weapon pivot shared with Bow muzzle & spawned arrows
    const pivotX = Math.round(screenX + this.rect.width / 2);
    const pivotY = Math.round(screenY + this.rect.height / 2 + 4);
    const angle = this.aimAngle;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const perpX = -sin;
    const perpY = cos;
    const inPowerWindow = this.isInBowPowerWindow();
    const drawRatio = this.isDrawingBow
      ? Math.min(1, this.bowDrawMs / BOW_POWER_WINDOW_START_MS)
      : 0;
    const pullBack = this.isDrawingBow ? Math.round(drawRatio * 10) : 0;

    ctx.save();
    ctx.imageSmoothingEnabled = false;

    if (this.bowSprite) {
      // Anchor 4x bow cleanly out at the hero's extended hand (26px ahead of pivot, clear of face!)
      const bowCenterDist = 26;
      const bowCenterX = pivotX + cos * bowCenterDist;
      const bowCenterY = pivotY + sin * bowCenterDist;

      // 1. Dynamic taut bowstring pulled back from 4x bow limb tips to nocked arrow tail
      if (this.isDrawingBow) {
        const stringBack = 9;
        const tipHalfSpan = 24;
        const tip1X = bowCenterX - cos * stringBack + perpX * tipHalfSpan;
        const tip1Y = bowCenterY - sin * stringBack + perpY * tipHalfSpan;
        const tip2X = bowCenterX - cos * stringBack - perpX * tipHalfSpan;
        const tip2Y = bowCenterY - sin * stringBack - perpY * tipHalfSpan;
        const nockX = pivotX + cos * (6 - pullBack);
        const nockY = pivotY + sin * (6 - pullBack);
        const stringColor = inPowerWindow ? UI_PALETTE.goldBright : '#f4ebd0';
        drawPixelLine(ctx, tip1X, tip1Y, nockX, nockY, stringColor, 2);
        drawPixelLine(ctx, tip2X, tip2Y, nockX, nockY, stringColor, 2);
      }

      // 2. Real CC0 Pixel-Boy `bow2` (15x7 @ 4x = 60x28, native orientation = +PI/2 DOWN -> rotate by angle - PI/2!)
      drawPixelRotatedSprite(
        ctx,
        this.bowSprite,
        bowCenterX,
        bowCenterY,
        angle - Math.PI / 2,
        4,
        false,
      );

      // 3. Pulled CC0 nocked arrow (`arrow` / `arrow_gold`, 13x5 @ 4x = 52x20, native 0 rad RIGHT -> rotate by angle!)
      if (this.isDrawingBow) {
        const activeArrow = inPowerWindow
          ? (this.arrowGoldSprite ?? this.arrowSprite)
          : this.arrowSprite;
        const arrowCenterDist = 26 - pullBack;
        const arrowCenterX = pivotX + cos * arrowCenterDist;
        const arrowCenterY = pivotY + sin * arrowCenterDist;

        if (activeArrow) {
          drawPixelRotatedSprite(
            ctx,
            activeArrow,
            arrowCenterX,
            arrowCenterY,
            angle,
            4,
            false,
          );
        }

        // Exact arrowhead tip position along aimAngle
        const tipDist = arrowCenterDist + 24;
        const tipX = pivotX + cos * tipDist;
        const tipY = pivotY + sin * tipDist;

        // 4. Clean subtle 3-pip directional wind/aim chevron ahead of arrowhead (never a debug laser!)
        const pulseShift = Math.sin(this.visualTick * 0.25) * 2;
        for (let i = 0; i < 3; i++) {
          const d = 14 + i * 14 + pulseShift;
          const px = Math.round(tipX + cos * d);
          const py = Math.round(tipY + sin * d);
          const size = i === 0 ? 4 : i === 1 ? 3 : 2;
          const half = Math.floor(size / 2);

          ctx.globalAlpha = (inPowerWindow ? 0.96 : 0.78) - i * 0.18;
          ctx.fillStyle = UI_PALETTE.inkOutline;
          ctx.fillRect(px - half - 1, py - half - 1, size + 2, size + 2);
          ctx.fillStyle = inPowerWindow ? UI_PALETTE.goldBright : '#fffaf0';
          ctx.fillRect(px - half, py - half, size, size);
        }
        ctx.globalAlpha = 1;

        // 5. Authentic CC0 `spark` sprite sheet bursting right on the arrowhead tip during Power Shot window!
        if (inPowerWindow) {
          if (this.sparkFrames) {
            const sparkIdx =
              Math.floor(
                Math.max(0, this.bowDrawMs - BOW_POWER_WINDOW_START_MS) / 40,
              ) % this.sparkFrames.length;
            drawPixelRotatedSprite(
              ctx,
              this.sparkFrames[sparkIdx],
              tipX,
              tipY,
              0,
              2,
              false,
            );
          } else {
            drawPixelCircle(
              ctx,
              Math.round(tipX),
              Math.round(tipY),
              10,
              UI_PALETTE.goldBright,
              2,
              false,
            );
          }
        }
      }

      ctx.restore();
      return;
    }

    // Fallback procedural bow when CC0 combat sprites are absent (headless unit tests)
    const bowCenterX = Math.round(pivotX + cos * 18);
    const bowCenterY = Math.round(pivotY + sin * 18);
    ctx.translate(bowCenterX, bowCenterY);
    ctx.rotate(angle);
    const nockX = -pullBack - 3;
    drawPixelLine(ctx, -1, -13, nockX, 0, '#f4ebd0', 2);
    drawPixelLine(ctx, -1, 13, nockX, 0, '#f4ebd0', 2);
    ctx.fillStyle = '#9c6634';
    ctx.fillRect(2, -12, 4, 24);
    ctx.restore();
  }

  public draw(
    ctx: CanvasRenderingContext2D,
    screenX: number,
    screenY: number,
  ): void {
    const cx = Math.round(screenX + this.rect.width / 2);
    const cy = Math.round(screenY + this.rect.height / 2);

    // Crisp grounded 4px-stepped oval contact shadow beneath Doubao's shoes (shrinks while dashing)
    ctx.save();
    ctx.fillStyle = this.isDashing
      ? 'rgba(20, 14, 10, 0.22)'
      : 'rgba(20, 14, 10, 0.32)';
    const footY = Math.round(screenY + this.rect.height - 12);
    if (this.isDashing) {
      ctx.fillRect(cx - 12, footY + 4, 24, 4);
      ctx.fillRect(cx - 8, footY + 8, 16, 4);
    } else {
      ctx.fillRect(cx - 12, footY, 24, 4);
      ctx.fillRect(cx - 18, footY + 4, 36, 4);
      ctx.fillRect(cx - 12, footY + 8, 24, 4);
    }

    // Frenzy crimson-gold stepped-pixel aura beneath player
    if (this.isFrenzyActive()) {
      const pulse = 24 + Math.round(Math.sin(this.visualTick * 0.3) * 3);
      drawPixelCircle(ctx, cx, cy + 12, pulse, UI_PALETTE.amber, 3, false);
    }

    // Perfect dodge empowered crit chunky brass corner brackets
    if (this.empoweredCrit) {
      const bx = screenX + 6;
      const by = screenY + 4;
      const bw = this.rect.width - 12;
      const bh = this.rect.height - 8;
      ctx.fillStyle = UI_PALETTE.gold;
      ctx.fillRect(bx, by, 10, 3);
      ctx.fillRect(bx, by, 3, 10);
      ctx.fillRect(bx + bw - 10, by, 10, 3);
      ctx.fillRect(bx + bw - 3, by, 3, 10);
      ctx.fillRect(bx, by + bh - 3, 10, 3);
      ctx.fillRect(bx, by + bh - 10, 3, 10);
      ctx.fillRect(bx + bw - 10, by + bh - 3, 10, 3);
      ctx.fillRect(bx + bw - 3, by + bh - 10, 3, 10);
    }

    // Hold-to-charge stepped-pixel spin aura ring (Sword only)
    if (this.weapon === 'sword') {
      const chargeRatio = this.getChargeRatio();
      if (chargeRatio > 0.15) {
        const ready = chargeRatio >= 1;
        const radius = ready
          ? 30 + Math.round(Math.sin(this.visualTick * 0.45) * 3)
          : Math.round(14 + chargeRatio * 16);
        const startA = -Math.PI / 2;
        const endA = startA + Math.PI * 2 * chargeRatio;
        drawPixelArc(
          ctx,
          cx,
          cy + 4,
          radius,
          startA,
          endA,
          ready ? UI_PALETTE.goldBright : UI_PALETTE.gold,
          3,
          ready ? 2 : 1,
        );
      }
    }

    ctx.restore();

    if (this.image) {
      ctx.drawImage(this.image, screenX, screenY);
    }

    // Draw rotated pixel-art recurve bow + pulling string + nocked arrow + collinear dotted sightline
    this.drawBowAndSightline(ctx, screenX, screenY);
  }
}
