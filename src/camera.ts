import { HEIGHT, WIDTH } from './settings';
import { type DrawableImage, Rect, type Renderable, type Vec2 } from './types';

export interface CameraRenderHooks {
  shakeOffset?: Readonly<Vec2>;
  drawWorldUnderlay?: (
    ctx: CanvasRenderingContext2D,
    offset: Readonly<Vec2>,
  ) => void;
  drawWorldOverlay?: (
    ctx: CanvasRenderingContext2D,
    offset: Readonly<Vec2>,
  ) => void;
  drawAtmosphere?: (
    ctx: CanvasRenderingContext2D,
    offset: Readonly<Vec2>,
  ) => void;
}

/**
 * Returns a new array of renderable sprites sorted by rect.centerY ascending
 * (stable sort preserves insertion order for equal centerY values).
 */
export function sortSpritesByCenterY<T extends Renderable>(
  sprites: readonly T[],
): T[] {
  return [...sprites].sort((a, b) => a.rect.centerY - b.rect.centerY);
}

const CULL_MARGIN = 96;
const GROUND_BALANCE_VEIL = 'rgba(34, 28, 16, 0.10)';
const MIN_OCCLUSION_OVERLAP_RATIO = 0.22;
const OCCLUDED_HERO_ALPHA = 0.50;
const OCCLUSION_BLEND_DURATION_MS = 100;
const CAMERA_FOLLOW_LERP = 0.18;
const CAMERA_LEAD_LERP = 0.12;
const CAMERA_MAX_LEAD_PX = 24;
const CAMERA_SNAP_DISTANCE_PX = 220;

function isTallOccluder(sprite: Renderable): boolean {
  if (sprite.spriteType === 'boss' || sprite.spriteType === 'object') {
    return true;
  }
  return sprite.spriteType === 'enemy' && sprite.rect.height >= 120;
}

/**
 * Returns the opaque inner body rect of a tall occluder, stripping transparent PNG
 * side/top/bottom padding so walking beside a tree never triggers a false Hero silhouette.
 */
export function getOccluderBodyRect(sprite: Renderable): Rect {
  const r = sprite.rect;
  const isBossLike = sprite.spriteType === 'boss' || sprite.spriteType === 'enemy';
  const insetX = Math.min(isBossLike ? 28 : 14, Math.floor(r.width * 0.3));
  const insetTop = Math.min(isBossLike ? 24 : 6, Math.floor(r.height * 0.25));
  const insetBottom = Math.min(isBossLike ? 12 : 8, Math.floor(r.height * 0.15));
  return new Rect(
    r.x + insetX,
    r.y + insetTop,
    Math.max(4, r.width - insetX * 2),
    Math.max(4, r.height - insetTop - insetBottom),
  );
}

/**
 * Returns the inset body rect if the tall occluder genuinely covers the Hero
 * (Hero center inside inset body OR >= 35% of Hero's rect area covered), else null.
 */
export function getHeroOccludingBodyRect(
  occluder: Renderable,
  heroRect: Rect,
): Rect | null {
  if (!isTallOccluder(occluder)) {
    return null;
  }
  const body = getOccluderBodyRect(occluder);
  if (!body.intersects(heroRect)) {
    return null;
  }

  const centerCovered =
    heroRect.centerX >= body.left &&
    heroRect.centerX <= body.right &&
    heroRect.centerY >= body.top &&
    heroRect.centerY <= body.bottom;
  if (centerCovered) {
    return body;
  }

  const overlapW = Math.min(heroRect.right, body.right) - Math.max(heroRect.left, body.left);
  const overlapH = Math.min(heroRect.bottom, body.bottom) - Math.max(heroRect.top, body.top);
  const heroArea = Math.max(1, heroRect.width * heroRect.height);
  if ((overlapW * overlapH) / heroArea >= MIN_OCCLUSION_OVERLAP_RATIO) {
    return body;
  }

  return null;
}

export class YSortCamera {
  private readonly halfWidth: number = WIDTH / 2;
  private readonly halfHeight: number = HEIGHT / 2;
  private readonly floorImage: DrawableImage;
  private readonly offset: Vec2 = { x: 0, y: 0 };
  private camCenterX = 0;
  private camCenterY = 0;
  private lastTargetX = 0;
  private lastTargetY = 0;
  private leadX = 0;
  private leadY = 0;
  private initialized = false;
  private heroOcclusionBlend = 0;
  private lastOcclusionTickMs: number | null = null;

  constructor(floorImage: DrawableImage) {
    this.floorImage = floorImage;
  }

  public reset(): void {
    this.initialized = false;
    this.leadX = 0;
    this.leadY = 0;
    this.heroOcclusionBlend = 0;
    this.lastOcclusionTickMs = null;
  }

  public getOffset(): Readonly<Vec2> {
    return this.offset;
  }

  public getHeroOcclusionBlend(): number {
    return this.heroOcclusionBlend;
  }

  private advanceOcclusionBlend(isOccluded: boolean): number {
    const nowMs =
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : 0;
    const rawDt =
      this.lastOcclusionTickMs === null ? 16.67 : nowMs - this.lastOcclusionTickMs;
    this.lastOcclusionTickMs = nowMs;
    // Clamp step so both 60Hz browsers and deterministic Node unit tests lerp smoothly over ~100ms
    const dtMs = rawDt > 0 ? Math.min(50, rawDt) : 16.67;
    const step = Math.max(0.16, Math.min(1, dtMs / OCCLUSION_BLEND_DURATION_MS));

    if (isOccluded) {
      this.heroOcclusionBlend = Math.min(1, this.heroOcclusionBlend + step);
    } else {
      this.heroOcclusionBlend = Math.max(0, this.heroOcclusionBlend - step);
    }
    return this.heroOcclusionBlend;
  }

  /**
   * Renders the real full-color Hero semi-transparently directly over occluding canopies/bosses,
   * clipped strictly to the occluder's inset body rect(s) so unoccluded pixels stay 100% opaque.
   */
  private drawOccludedHeroTranslucent(
    ctx: CanvasRenderingContext2D,
    target: Renderable,
    drawX: number,
    drawY: number,
    clipBodyRects: readonly Rect[],
    offsetX: number,
    offsetY: number,
    blend: number,
  ): void {
    if ((!target.draw && !target.image) || clipBodyRects.length === 0 || blend <= 0) {
      return;
    }
    const alpha = target.alpha ?? 1;
    if (alpha <= 0) {
      return;
    }

    ctx.save();
    ctx.imageSmoothingEnabled = false;

    // Clip strictly to the occluding sprite body rect(s) so Hero outside the canopy is untouched
    ctx.beginPath();
    for (const body of clipBodyRects) {
      ctx.rect(
        Math.round(body.x) - offsetX,
        Math.round(body.y) - offsetY,
        Math.round(body.width),
        Math.round(body.height),
      );
    }
    ctx.clip();

    // Real full-color Hero at smooth semi-transparent alpha (~46% when fully blended behind leaves)
    ctx.globalAlpha = OCCLUDED_HERO_ALPHA * blend * alpha;
    if (target.draw) {
      target.draw(ctx, drawX, drawY);
    } else if (target.image) {
      ctx.drawImage(target.image, drawX, drawY);
    }
    ctx.restore();
  }

  public draw(
    ctx: CanvasRenderingContext2D,
    target: Renderable,
    sprites: readonly Renderable[],
    hooks?: CameraRenderHooks,
  ): void {
    ctx.imageSmoothingEnabled = false;

    const shakeX = hooks?.shakeOffset ? Math.round(hooks.shakeOffset.x) : 0;
    const shakeY = hooks?.shakeOffset ? Math.round(hooks.shakeOffset.y) : 0;

    // Silky spring-damped camera follow with subtle clamped velocity lead (snaps on init / >220px jump)
    const targetX = target.rect.centerX;
    const targetY = target.rect.centerY;
    if (
      !this.initialized ||
      Math.hypot(targetX - this.camCenterX, targetY - this.camCenterY) >
        CAMERA_SNAP_DISTANCE_PX
    ) {
      this.camCenterX = targetX;
      this.camCenterY = targetY;
      this.leadX = 0;
      this.leadY = 0;
      this.initialized = true;
    } else {
      const vx = targetX - this.lastTargetX;
      const vy = targetY - this.lastTargetY;
      const speed = Math.hypot(vx, vy);
      let desiredLeadX = 0;
      let desiredLeadY = 0;
      if (speed > 0.25) {
        const rawLeadX = vx * 4.5;
        const rawLeadY = vy * 4.5;
        const rawLen = Math.hypot(rawLeadX, rawLeadY);
        const clampedLen = Math.min(CAMERA_MAX_LEAD_PX, rawLen);
        desiredLeadX = (rawLeadX / rawLen) * clampedLen;
        desiredLeadY = (rawLeadY / rawLen) * clampedLen;
      }
      this.leadX += (desiredLeadX - this.leadX) * CAMERA_LEAD_LERP;
      this.leadY += (desiredLeadY - this.leadY) * CAMERA_LEAD_LERP;

      const goalX = targetX + this.leadX;
      const goalY = targetY + this.leadY;
      this.camCenterX += (goalX - this.camCenterX) * CAMERA_FOLLOW_LERP;
      this.camCenterY += (goalY - this.camCenterY) * CAMERA_FOLLOW_LERP;
    }
    this.lastTargetX = targetX;
    this.lastTargetY = targetY;

    // Snap final camera offset to integer pixels so ground shadows and static tiles stay locked 1:1.
    const offsetX = Math.round(this.camCenterX - this.halfWidth) - shakeX;
    const offsetY = Math.round(this.camCenterY - this.halfHeight) - shakeY;
    this.offset.x = offsetX;
    this.offset.y = offsetY;

    // 1. Draw baked ground map first.
    ctx.drawImage(this.floorImage, -offsetX, -offsetY);

    // 1b. Subtle warm earthy ground balance veil (ground layer only so hero, enemies, and VFX pop!)
    ctx.fillStyle = GROUND_BALANCE_VEIL;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // 2. World underlay (fountains, telegraphs, shockwaves, dash afterimages).
    hooks?.drawWorldUnderlay?.(ctx, this.offset);

    // 3. Draw all alive visible sprites sorted ascending by rect.centerY.
    const sorted = sortSpritesByCenterY(sprites);
    let seenTarget = false;
    const occludingBodyRects: Rect[] = [];
    let targetDrawX = Math.round(target.rect.x) - offsetX;
    let targetDrawY = Math.round(target.rect.y) - offsetY;

    for (const sprite of sorted) {
      if (sprite.alive === false) {
        continue;
      }
      if (!sprite.image && !sprite.draw) {
        continue;
      }

      const alpha = sprite.alpha ?? 1;
      if (alpha <= 0) {
        continue;
      }

      const drawX = Math.round(sprite.rect.x) - offsetX;
      const drawY = Math.round(sprite.rect.y) - offsetY;

      if (sprite === target) {
        seenTarget = true;
        targetDrawX = drawX;
        targetDrawY = drawY;
      } else if (seenTarget) {
        const occludingBody = getHeroOccludingBodyRect(sprite, target.rect);
        if (occludingBody) {
          occludingBodyRects.push(occludingBody);
        }
      }

      // Skip sprites completely outside the 1280x720 viewport (+ generous effect margin).
      if (
        drawX + sprite.rect.width < -CULL_MARGIN ||
        drawX > WIDTH + CULL_MARGIN ||
        drawY + sprite.rect.height < -CULL_MARGIN ||
        drawY > HEIGHT + CULL_MARGIN
      ) {
        continue;
      }

      if (alpha < 1) {
        ctx.save();
        ctx.globalAlpha = alpha;
        if (sprite.draw) {
          sprite.draw(ctx, drawX, drawY);
        } else if (sprite.image) {
          ctx.drawImage(sprite.image, drawX, drawY);
        }
        ctx.restore();
      } else if (sprite.draw) {
        sprite.draw(ctx, drawX, drawY);
      } else if (sprite.image) {
        ctx.drawImage(sprite.image, drawX, drawY);
      }
    }

    // 3b. True full-color semi-transparent Hero pass ONLY where truly covered by Boss or tree canopies
    const isOccluded = occludingBodyRects.length > 0 && target.alive !== false;
    const blend = this.advanceOcclusionBlend(isOccluded);
    if (isOccluded && blend > 0) {
      this.drawOccludedHeroTranslucent(
        ctx,
        target,
        targetDrawX,
        targetDrawY,
        occludingBodyRects,
        offsetX,
        offsetY,
        blend,
      );
    }

    // 4. World overlay (slash arcs, projectiles, lightning chains, floating damage popups, mini HP bars).
    hooks?.drawWorldOverlay?.(ctx, this.offset);

    // 5. Atmosphere (day/night lighting tint, glowing fireflies, warm light pools).
    hooks?.drawAtmosphere?.(ctx, this.offset);
  }
}
