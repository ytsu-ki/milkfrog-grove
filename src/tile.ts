import { HITBOX_OFFSET, TILESIZE } from './settings';
import {
  type Collidable,
  type DrawableImage,
  type GameSprite,
  Rect,
  type TileSpriteType,
} from './types';

export interface SpriteDimensions {
  width: number;
  height: number;
}

/**
 * Object IDs in `map_Objects.csv` that represent destructible trees & stumps (0..7).
 * Stones, boulders, pillars, and statues (8..20) remain indestructible arena landmarks.
 */
export const DESTRUCTIBLE_TREE_OBJECT_IDS: ReadonlySet<number> = new Set([
  0, 1, 2, 3, 4, 5, 6, 7,
]);

export function getDrawableDimensions(
  image: DrawableImage | null,
  fallbackWidth: number = TILESIZE,
  fallbackHeight: number = TILESIZE,
): SpriteDimensions {
  if (!image) {
    return { width: fallbackWidth, height: fallbackHeight };
  }
  if (typeof HTMLImageElement !== 'undefined' && image instanceof HTMLImageElement) {
    return {
      width: image.naturalWidth || image.width || fallbackWidth,
      height: image.naturalHeight || image.height || fallbackHeight,
    };
  }
  return {
    width: image.width || fallbackWidth,
    height: image.height || fallbackHeight,
  };
}

export class Tile implements GameSprite, Collidable {
  public readonly spriteType: TileSpriteType;
  public readonly objectId?: number;
  public readonly destructible: boolean;
  public image: DrawableImage | null;
  public rect: Rect;
  public hitbox: Rect;
  public alive = true;

  constructor(
    x: number,
    y: number,
    spriteType: TileSpriteType,
    image: DrawableImage | null = null,
    dimensions?: SpriteDimensions,
    objectId?: number,
  ) {
    this.spriteType = spriteType;
    this.objectId = objectId;
    this.destructible =
      spriteType === 'object' &&
      objectId !== undefined &&
      DESTRUCTIBLE_TREE_OBJECT_IDS.has(objectId);
    this.image = image;

    const { width, height } = dimensions ?? getDrawableDimensions(image);
    // Tiled anchors 128px-tall objects by their bottom tile, so object rects shift up by TILESIZE (64px).
    const rectY = spriteType === 'object' ? y - TILESIZE : y;
    this.rect = new Rect(x, rectY, width, height);

    const offset = HITBOX_OFFSET[spriteType];
    this.hitbox = this.rect.inflate(offset.dx, offset.dy);
  }
}
