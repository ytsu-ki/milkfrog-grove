export interface Vec2 {
  x: number;
  y: number;
}

export type DirectionName = 'up' | 'down' | 'left' | 'right';

export type PlayerStatus =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'up_idle'
  | 'down_idle'
  | 'left_idle'
  | 'right_idle'
  | 'up_attack'
  | 'down_attack'
  | 'left_attack'
  | 'right_attack';

export type TileSpriteType = 'invisible' | 'grass' | 'object';

export type HitboxCategory = TileSpriteType | 'player' | 'enemy';

export type ParticleSpriteType = 'particle' | 'magic';

export type ParticleAnimationType =
  | 'flame'
  | 'aura'
  | 'heal'
  | 'claw'
  | 'slash'
  | 'sparkle'
  | 'leaf_attack'
  | 'thunder'
  | 'squid'
  | 'raccoon'
  | 'spirit'
  | 'bamboo';

export type SpriteType =
  | TileSpriteType
  | 'player'
  | 'enemy'
  | 'boss'
  | 'weapon'
  | 'magic'
  | 'particle'
  | 'chest'
  | 'shrine'
  | 'fountain'
  | 'pickup'
  | 'projectile';

export type WeaponName = 'sword' | 'bow';

export type AttackPhase = 'none' | 'startup' | 'active' | 'recovery';

export type BufferedActionType = 'attack' | 'dash' | 'switch_weapon';

export type BowShotTier = 'quick' | 'charged' | 'power' | 'full';

export type MagicName = 'flame' | 'heal' | 'frost' | 'thunder';

export type MonsterName = 'squid' | 'raccoon' | 'spirit' | 'bamboo';

export type MonsterAttackType = 'slash' | 'claw' | 'thunder' | 'leaf_attack';

export type EnemyStatus = 'idle' | 'move' | 'attack';

export type StatName = 'health' | 'energy' | 'attack' | 'magic' | 'speed';

export type PlayerStats = Record<StatName, number>;

export type FunctionalMapName = 'boundary' | 'grass' | 'object' | 'entities';

export type GameMode = 'title' | 'playing' | 'paused' | 'gameover' | 'victory';

export type RelicId =
  | 'vampire_fang'
  | 'thunder_charm'
  | 'wind_boots'
  | 'flame_ring'
  | 'arcane_pendant'
  | 'crit_emblem';

export interface RelicDefinition {
  readonly id: RelicId;
  readonly name: string;
  readonly shortDesc: string;
  readonly color: string;
}

export interface WeaponTrait {
  readonly critChance: number;
  readonly rangeScale: number;
  readonly knockbackScale: number;
  readonly cleaveRadius: number;
  readonly poisonDamage: number;
  readonly manaOnCrit: number;
  readonly comboFinisher: boolean;
  readonly speedBonus: number;
  readonly arcColor: string;
  readonly label: string;
  readonly isRanged?: boolean;
}

export type PickupKind = 'heart' | 'mana' | 'gem' | 'frenzy' | 'relic';

export type BossArchetype = 'guardian' | 'milk_frog';

export type BossPhase = 1 | 2 | 3;

export interface BossHudState {
  active: boolean;
  defeated: boolean;
  name: string;
  health: number;
  maxHealth: number;
  phase: BossPhase;
  maxPhase?: 2 | 3;
  phaseLabel?: string;
  archetype?: BossArchetype;
}

export type MinimapMarkerKind =
  | 'player'
  | 'enemy'
  | 'elite'
  | 'boss'
  | 'chest'
  | 'shrine'
  | 'fountain';

export interface MinimapMarker {
  x: number;
  y: number;
  kind: MinimapMarkerKind;
}

export type RunRank = 'S' | 'A' | 'B' | 'C';

export interface RunStats {
  elapsedMs: number;
  kills: number;
  maxCombo: number;
  chestsOpened: number;
  shrinesActivated: number;
  bossDefeated: boolean;
  ngPlusLevel: number;
  score: number;
  rank: RunRank;
}

export interface BestRecord {
  bestScore: number;
  bestRank: RunRank;
  fastestWinMs: number | null;
  highestNgPlus: number;
  bestCombo: number;
}

export type FloatingTextKind =
  | 'damage'
  | 'crit'
  | 'heal'
  | 'exp'
  | 'status'
  | 'banner';

export interface LightSource {
  x: number;
  y: number;
  radius: number;
  color: string;
  intensity?: number;
}

export type ProjectileOwner = 'enemy' | 'player';

export type ProjectileKind =
  | 'ink'
  | 'orb'
  | 'boss_wave'
  | 'parried'
  | 'arrow'
  | 'power_arrow';

export interface HitboxOffset {
  readonly dx: number;
  readonly dy: number;
}

export interface WeaponConfig {
  readonly cooldown: number;
  readonly damage: number;
  readonly graphicKey: string;
}

export interface MagicConfig {
  readonly strength: number;
  readonly cost: number;
  readonly graphicKey: string;
}

export interface MonsterConfig {
  readonly health: number;
  readonly exp: number;
  readonly damage: number;
  readonly attackType: MonsterAttackType;
  readonly attackSoundKey: string;
  readonly speed: number;
  readonly resistance: number;
  readonly attackRadius: number;
  readonly noticeRadius: number;
}

export interface AssetManifest {
  graphics: Record<string, string[]>;
  audio: Record<string, string>;
  map: Record<string, string>;
  font: string;
}

export interface LoadProgress {
  loaded: number;
  total: number;
  label: string;
}

export type DrawableImage = HTMLImageElement | HTMLCanvasElement;

export class Rect {
  public x: number;
  public y: number;
  public width: number;
  public height: number;

  constructor(x: number, y: number, width: number, height: number) {
    this.x = x;
    this.y = y;
    this.width = width;
    this.height = height;
  }

  public get left(): number {
    return this.x;
  }

  public set left(value: number) {
    this.x = value;
  }

  public get right(): number {
    return this.x + this.width;
  }

  public set right(value: number) {
    this.x = value - this.width;
  }

  public get top(): number {
    return this.y;
  }

  public set top(value: number) {
    this.y = value;
  }

  public get bottom(): number {
    return this.y + this.height;
  }

  public set bottom(value: number) {
    this.y = value - this.height;
  }

  public get centerX(): number {
    return this.x + this.width / 2;
  }

  public set centerX(value: number) {
    this.x = value - this.width / 2;
  }

  public get centerY(): number {
    return this.y + this.height / 2;
  }

  public set centerY(value: number) {
    this.y = value - this.height / 2;
  }

  public get center(): Vec2 {
    return { x: this.centerX, y: this.centerY };
  }

  public set center(point: Vec2) {
    this.centerX = point.x;
    this.centerY = point.y;
  }

  public get topLeft(): Vec2 {
    return { x: this.left, y: this.top };
  }

  public get bottomRight(): Vec2 {
    return { x: this.right, y: this.bottom };
  }

  public get midLeft(): Vec2 {
    return { x: this.left, y: this.centerY };
  }

  public get midRight(): Vec2 {
    return { x: this.right, y: this.centerY };
  }

  public get midTop(): Vec2 {
    return { x: this.centerX, y: this.top };
  }

  public get midBottom(): Vec2 {
    return { x: this.centerX, y: this.bottom };
  }

  public clone(): Rect {
    return new Rect(this.x, this.y, this.width, this.height);
  }

  /**
   * Returns a new Rect resized by (dx, dy) while keeping the same center,
   * matching pygame.Rect.inflate(dx, dy).
   */
  public inflate(dx: number, dy: number): Rect {
    return new Rect(
      this.x - dx / 2,
      this.y - dy / 2,
      this.width + dx,
      this.height + dy,
    );
  }

  /**
   * Strict AABB overlap check matching pygame.Rect.colliderect.
   */
  public intersects(other: Rect): boolean {
    return (
      this.left < other.right &&
      this.right > other.left &&
      this.top < other.bottom &&
      this.bottom > other.top
    );
  }

  public static fromCenter(
    centerX: number,
    centerY: number,
    width: number,
    height: number,
  ): Rect {
    return new Rect(centerX - width / 2, centerY - height / 2, width, height);
  }

  public static fromMidLeft(
    x: number,
    centerY: number,
    width: number,
    height: number,
  ): Rect {
    return new Rect(x, centerY - height / 2, width, height);
  }

  public static fromMidRight(
    right: number,
    centerY: number,
    width: number,
    height: number,
  ): Rect {
    return new Rect(right - width, centerY - height / 2, width, height);
  }

  public static fromMidTop(
    centerX: number,
    y: number,
    width: number,
    height: number,
  ): Rect {
    return new Rect(centerX - width / 2, y, width, height);
  }

  public static fromMidBottom(
    centerX: number,
    bottom: number,
    width: number,
    height: number,
  ): Rect {
    return new Rect(centerX - width / 2, bottom - height, width, height);
  }

  public static fromBottomRight(
    right: number,
    bottom: number,
    width: number,
    height: number,
  ): Rect {
    return new Rect(right - width, bottom - height, width, height);
  }
}

export interface Renderable {
  readonly spriteType: SpriteType;
  image: DrawableImage | null;
  rect: Rect;
  /** Optional opacity in [0, 1] used for invincibility blink; defaults to 1. */
  alpha?: number;
  alive?: boolean;
  /** Optional custom Y-sorted Canvas 2D renderer for procedural pixel art or tinted/flashed sprites. */
  draw?: (ctx: CanvasRenderingContext2D, screenX: number, screenY: number) => void;
}

export interface Collidable {
  readonly spriteType: SpriteType;
  rect: Rect;
  hitbox: Rect;
  alive?: boolean;
}

export interface GameSprite extends Renderable {
  hitbox?: Rect;
  alive: boolean;
  update?(nowMs: number): void;
}

export interface LevelLike {
  update(nowMs: number): void;
  draw(ctx: CanvasRenderingContext2D): void;
}
