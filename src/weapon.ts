import {
  type CombatSheetKey,
  drawPixelRotatedSprite,
} from './assets';
import {
  SPIN_ATTACK_RADIUS,
  SWORD_SWEEP_HALF_ANGLE_RAD,
  SWORD_SWEEP_RADIUS,
  WEAPON_TRAITS,
} from './settings';
import { getDrawableDimensions } from './tile';
import {
  type DirectionName,
  type DrawableImage,
  type GameSprite,
  Rect,
  type Vec2,
  type WeaponName,
  type WeaponTrait,
} from './types';
import { drawPixelArc, UI_PALETTE } from './uiTheme';

export interface WeaponOwner {
  readonly rect: Rect;
  readonly weapon: WeaponName;
  readonly aimAngle?: number;
  getFacingDirection(): DirectionName;
}

export interface WeaponAssetSource {
  getWeaponSprite(weapon: WeaponName, direction: DirectionName): DrawableImage;
  getCombatSheetFrames?(key: CombatSheetKey): readonly DrawableImage[];
}

export interface WeaponOptions {
  isSpinAttack?: boolean;
  damageMultiplier?: number;
  comboStep?: number;
  aimAngle?: number;
  sweepDir?: 1 | -1;
  sweepRadius?: number;
}

export interface Hitsphere {
  x: number;
  y: number;
  r: number;
}

/**
 * Single-source-of-truth weapon pivot relative to the player's rect.
 * Shared across Sword slash sheets, swept hitspheres, and Bow muzzle/sightline.
 */
export function getWeaponPivot(playerRect: Rect): Vec2 {
  return {
    x: playerRect.centerX,
    y: playerRect.centerY + 4,
  };
}

/**
 * Computes the swept sword start and end angles centered symmetrically around aimAngle.
 */
export function computeSwordSweepAngles(
  aimAngle: number,
  sweepDir: 1 | -1,
  halfAngleRad: number = SWORD_SWEEP_HALF_ANGLE_RAD,
): { startAngle: number; endAngle: number } {
  return {
    startAngle: aimAngle - sweepDir * halfAngleRad,
    endAngle: aimAngle + sweepDir * halfAngleRad,
  };
}

/**
 * Returns the exact blade angle along [startAngle, endAngle] for progress in [0, 1].
 */
export function getSweepBladeAngle(
  startAngle: number,
  endAngle: number,
  progress: number,
): number {
  const t = Math.max(0, Math.min(1, progress));
  return startAngle + (endAngle - startAngle) * t;
}

/**
 * Computes overlapping circular hitspheres covering the swept blade sector from startAngle
 * through the current leading bladeAngle so diagonal (45°/135°) targets never slip through.
 */
export function computeSweepHitspheres(
  pivot: Vec2,
  startAngle: number,
  endAngle: number,
  progress: number,
  radius: number = SWORD_SWEEP_RADIUS,
): Hitsphere[] {
  const bladeAngle = getSweepBladeAngle(startAngle, endAngle, progress);
  const spheres: Hitsphere[] = [];
  const angleSteps = 4;
  const radialFractions = [0.52, 0.84];
  const sphereRadius = Math.max(14, Math.round(radius * 0.23));

  for (let i = 0; i <= angleSteps; i++) {
    const frac = i / angleSteps;
    const angle = startAngle + (bladeAngle - startAngle) * frac;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    for (const rFrac of radialFractions) {
      spheres.push({
        x: pivot.x + cos * (radius * rFrac),
        y: pivot.y + sin * (radius * rFrac),
        r: sphereRadius,
      });
    }
  }

  return spheres;
}

/**
 * Exact circle-vs-AABB intersection check for swept hitspheres & 360° spin attacks.
 */
export function hitsphereIntersectsRect(
  cx: number,
  cy: number,
  r: number,
  rect: Rect,
): boolean {
  const closestX = Math.max(rect.left, Math.min(cx, rect.right));
  const closestY = Math.max(rect.top, Math.min(cy, rect.bottom));
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy <= r * r;
}

function directionToAngle(direction: DirectionName): number {
  switch (direction) {
    case 'right':
      return 0;
    case 'down':
      return Math.PI / 2;
    case 'left':
      return Math.PI;
    case 'up':
      return -Math.PI / 2;
  }
}

/**
 * Legacy cardinal weapon anchor helper kept exported for pure geometry reference.
 */
export function computeWeaponRect(
  playerRect: Rect,
  direction: DirectionName,
  width: number,
  height: number,
): Rect {
  switch (direction) {
    case 'right':
      return Rect.fromMidLeft(
        playerRect.right,
        playerRect.centerY + 16,
        width,
        height,
      );
    case 'left':
      return Rect.fromMidRight(
        playerRect.left,
        playerRect.centerY + 16,
        width,
        height,
      );
    case 'down':
      return Rect.fromMidTop(
        playerRect.centerX - 10,
        playerRect.bottom,
        width,
        height,
      );
    case 'up':
      return Rect.fromMidBottom(
        playerRect.centerX - 10,
        playerRect.top,
        width,
        height,
      );
  }
}

export class Weapon implements GameSprite {
  public readonly spriteType = 'weapon' as const;
  public readonly weaponName: WeaponName;
  public readonly direction: DirectionName;
  public readonly trait: WeaponTrait;
  public readonly isSpinAttack: boolean;
  public readonly damageMultiplier: number;
  public readonly comboStep: number;
  public readonly aimAngle: number;
  public readonly sweepDir: 1 | -1;
  public readonly startAngle: number;
  public readonly endAngle: number;
  public readonly sweepRadius: number;
  public readonly hitTargets = new Set<object>();

  public image: DrawableImage;
  public rect: Rect;
  public activeProgress = 0;
  public alive = true;

  private readonly owner: WeaponOwner;
  private readonly slashFrames: readonly DrawableImage[] | null;
  private readonly circularSlashFrames: readonly DrawableImage[] | null;

  constructor(
    player: WeaponOwner,
    assets: WeaponAssetSource,
    options?: WeaponOptions,
  ) {
    this.owner = player;
    this.weaponName = player.weapon;
    this.direction = player.getFacingDirection();
    this.trait = WEAPON_TRAITS[this.weaponName];
    this.isSpinAttack = options?.isSpinAttack ?? false;
    this.damageMultiplier = options?.damageMultiplier ?? 1;
    this.comboStep = options?.comboStep ?? 0;

    this.aimAngle =
      options?.aimAngle ??
      player.aimAngle ??
      directionToAngle(this.direction);
    this.sweepDir = options?.sweepDir ?? 1;
    this.sweepRadius =
      options?.sweepRadius ??
      (this.isSpinAttack ? SPIN_ATTACK_RADIUS : SWORD_SWEEP_RADIUS);

    const sweep = computeSwordSweepAngles(this.aimAngle, this.sweepDir);
    this.startAngle = sweep.startAngle;
    this.endAngle = sweep.endAngle;

    this.image = assets.getWeaponSprite('sword', 'up');
    const curved = assets.getCombatSheetFrames?.('slash_curved');
    const circular = assets.getCombatSheetFrames?.('circular_slash');
    this.slashFrames = curved && curved.length > 0 ? curved : null;
    this.circularSlashFrames =
      circular && circular.length > 0 ? circular : null;

    this.rect = this.computeBoundingRect();
  }

  public hasAuthenticSlashSheet(): boolean {
    return this.isSpinAttack
      ? this.circularSlashFrames !== null
      : this.slashFrames !== null;
  }

  public getPivot(): Vec2 {
    return getWeaponPivot(this.owner.rect);
  }

  public getCurrentBladeAngle(): number {
    if (this.isSpinAttack) {
      return this.aimAngle + this.activeProgress * Math.PI * 2;
    }
    return getSweepBladeAngle(
      this.startAngle,
      this.endAngle,
      this.activeProgress,
    );
  }

  public setProgress(progress: number): void {
    this.activeProgress = Math.max(0, Math.min(1, progress));
    this.rect = this.computeBoundingRect();
  }

  public getActiveHitspheres(): Hitsphere[] {
    const pivot = this.getPivot();
    if (this.isSpinAttack) {
      return [{ x: pivot.x, y: pivot.y, r: this.sweepRadius }];
    }
    return computeSweepHitspheres(
      pivot,
      this.startAngle,
      this.endAngle,
      this.activeProgress,
      this.sweepRadius,
    );
  }

  /**
   * Exact swept-arc hitsphere collision (or circular spin AoE) against any target Rect.
   */
  public intersectsRect(targetRect: Rect): boolean {
    const spheres = this.getActiveHitspheres();
    for (const s of spheres) {
      if (hitsphereIntersectsRect(s.x, s.y, s.r, targetRect)) {
        return true;
      }
    }
    return false;
  }

  private computeBoundingRect(): Rect {
    const pivot = this.getPivot();
    const pad = this.sweepRadius + 18;
    return Rect.fromCenter(pivot.x, pivot.y, pad * 2, pad * 2);
  }

  /**
   * Tight bounding rect covering the currently active sweep hitspheres (for AABB interop / Parry).
   */
  public getHitRect(): Rect {
    const spheres = this.getActiveHitspheres();
    if (spheres.length === 0) {
      return this.rect;
    }
    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    for (const s of spheres) {
      if (s.x - s.r < minX) minX = s.x - s.r;
      if (s.y - s.r < minY) minY = s.y - s.r;
      if (s.x + s.r > maxX) maxX = s.x + s.r;
      if (s.y + s.r > maxY) maxY = s.y + s.r;
    }
    return new Rect(minX, minY, maxX - minX, maxY - minY);
  }

  public update(): void {
    if (!this.alive) {
      return;
    }
    this.rect = this.computeBoundingRect();
  }

  /**
   * Renders hand-drawn CC0 Ninja Adventure pixel slash animations (`slash_curved` for Combo 1/2
   * with alternating flipY backhand, `circular_slash` for 360° Finisher/Charged Spin) aligned
   * pixel-exact to `aimAngle` and `sweepRadius`. Falls back cleanly to procedural arc in headless tests.
   */
  public draw(
    ctx: CanvasRenderingContext2D,
    screenX: number,
    screenY: number,
  ): void {
    const pivot = this.getPivot();
    const pivotScreenX = Math.round(screenX + (pivot.x - this.rect.x));
    const pivotScreenY = Math.round(screenY + (pivot.y - this.rect.y));

    ctx.save();
    ctx.imageSmoothingEnabled = false;

    if (this.isSpinAttack) {
      if (this.circularSlashFrames) {
        const frameIdx = Math.min(
          this.circularSlashFrames.length - 1,
          Math.floor(this.activeProgress * this.circularSlashFrames.length),
        );
        const spinRot = this.aimAngle + this.activeProgress * Math.PI * 0.5;

        // 32x32 @ 5x = 160x160 -> exact 80px SPIN_ATTACK_RADIUS centered on Hero pivot
        drawPixelRotatedSprite(
          ctx,
          this.circularSlashFrames[frameIdx],
          pivotScreenX,
          pivotScreenY,
          spinRot,
          5,
          false,
        );

        // Golden supercharge shimmer halo on Charged Spin (>= 1.7x)
        if (this.damageMultiplier >= 1.7) {
          drawPixelArc(
            ctx,
            pivotScreenX,
            pivotScreenY,
            this.sweepRadius - 4,
            spinRot,
            spinRot + Math.PI * 1.45,
            UI_PALETTE.goldBright,
            4,
            1,
          );
        }

        ctx.restore();
        return;
      }

      // Fallback procedural whirlwind when CC0 sheet is absent (headless unit tests)
      const bladeAngle = this.getCurrentBladeAngle();
      const outerColor =
        this.damageMultiplier >= 1.7 ? UI_PALETTE.gold : this.trait.arcColor;
      const trailStart = bladeAngle - Math.PI * 1.35;
      drawPixelArc(
        ctx,
        pivotScreenX,
        pivotScreenY,
        this.sweepRadius - 6,
        trailStart,
        bladeAngle,
        outerColor,
        3,
        2,
      );
      ctx.restore();
      return;
    }

    // Combo 1 & Combo 2: authentic CC0 Pixel-Boy `slash_curved` smear (native 0 rad = RIGHT +X)
    if (this.slashFrames) {
      const frameIdx = Math.min(
        this.slashFrames.length - 1,
        Math.floor(this.activeProgress * this.slashFrames.length),
      );
      // Anchor 12px forward along aimAngle so 32x32 @ 4x (radius ~58px) matches SWORD_SWEEP_RADIUS=72!
      const anchorX = pivotScreenX + Math.cos(this.aimAngle) * 12;
      const anchorY = pivotScreenY + Math.sin(this.aimAngle) * 12;
      const flipY = this.sweepDir < 0;

      drawPixelRotatedSprite(
        ctx,
        this.slashFrames[frameIdx],
        anchorX,
        anchorY,
        this.aimAngle,
        4,
        flipY,
      );

      ctx.restore();
      return;
    }

    // Fallback procedural swept crescent + rotated sword sprite when CC0 sheet is absent
    const bladeAngle = this.getCurrentBladeAngle();
    const sweptSpan = Math.abs(bladeAngle - this.startAngle);
    const trailSpan = Math.min(sweptSpan, (82 * Math.PI) / 180);
    const trailStart = bladeAngle - this.sweepDir * trailSpan;
    const arcStart = Math.min(trailStart, bladeAngle);
    const arcEnd = Math.max(trailStart, bladeAngle);
    if (arcEnd - arcStart > 0.04) {
      drawPixelArc(
        ctx,
        pivotScreenX,
        pivotScreenY,
        this.sweepRadius - 6,
        arcStart,
        arcEnd,
        '#fffaf0',
        3,
        2,
      );
    }
    const { width, height } = getDrawableDimensions(this.image, 20, 52);
    const hiltOffset = Math.max(12, this.sweepRadius - height);
    ctx.translate(pivotScreenX, pivotScreenY);
    ctx.rotate(bladeAngle + Math.PI / 2);
    ctx.drawImage(
      this.image,
      -Math.round(width / 2),
      -(hiltOffset + height),
      width,
      height,
    );
    ctx.restore();
  }
}
