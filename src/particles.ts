import type { FxSheetKey } from './assets';
import { ANIMATION_SPEED } from './settings';
import { getDrawableDimensions } from './tile';
import {
  type DrawableImage,
  type GameSprite,
  type MagicName,
  type ParticleAnimationType,
  type ParticleSpriteType,
  Rect,
  type Vec2,
} from './types';
import { UI_PALETTE } from './uiTheme';

export interface AnimationAssetProvider {
  getFrames(groupKey: string): readonly DrawableImage[];
  getFxSheetFrames?(key: FxSheetKey): readonly DrawableImage[];
}

export type AddParticleCallback = (sprite: ParticleEffect) => void;

export interface MirroredDrawableMarker {
  readonly __mirrored?: boolean;
}

/**
 * Horizontally flips a list of animation frames using an offscreen 2D canvas.
 * Falls back safely to distinct dimension-preserving clones in non-DOM (Vitest Node) environments.
 */
export function reflectImages(
  frames: readonly DrawableImage[],
): DrawableImage[] {
  return frames.map((frame) => {
    const { width, height } = getDrawableDimensions(frame);

    if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.imageSmoothingEnabled = false;
        ctx.translate(width, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(frame, 0, 0);
        (canvas as HTMLCanvasElement & { __mirrored?: boolean }).__mirrored = true;
        return canvas;
      }
    }

    return {
      width,
      height,
      naturalWidth: width,
      naturalHeight: height,
      __mirrored: true,
    } as unknown as HTMLCanvasElement;
  });
}

/**
 * Procedurally creates crisp 4px-stepped pixel-art ice crystal animation frames on offscreen canvases
 * (with safe Node/Vitest fallback) matching the unified 4px chunky world art density.
 */
export function createIceCrystalFrames(): DrawableImage[] {
  // 6x6 pixel grids rendered at 4px per pixel -> crisp 24x24 16-bit sprites
  const grids: readonly (readonly string[])[] = [
    [
      '..oo..',
      '.oCCo.',
      'oCWWCo',
      'oCWWCo',
      '.oCHo.',
      '..oo..',
    ],
    [
      '.o..o.',
      'oCHHCo',
      '.oWWo.',
      '.oWWo.',
      'oCHHCo',
      '.o..o.',
    ],
    [
      '..oo..',
      '.oHCo.',
      '.oWWo.',
      '.oCHo.',
      '..oo..',
      '......',
    ],
    [
      '......',
      '..oo..',
      '.oWWo.',
      '.oCCo.',
      '..oo..',
      '......',
    ],
    [
      '......',
      '......',
      '..oo..',
      '.oHWo.',
      '..oo..',
      '......',
    ],
  ];

  const colorMap: Readonly<Record<string, string>> = {
    o: UI_PALETTE.inkOutline,
    C: UI_PALETTE.mpFill,
    H: UI_PALETTE.mpHi,
    W: '#ffffff',
  };

  const pixelSize = 4;
  const dim = 6 * pixelSize; // 24x24

  return grids.map((grid) => {
    if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas');
      canvas.width = dim;
      canvas.height = dim;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.imageSmoothingEnabled = false;
        for (let row = 0; row < grid.length; row++) {
          const line = grid[row];
          for (let col = 0; col < line.length; col++) {
            const ch = line[col];
            const color = colorMap[ch];
            if (color) {
              ctx.fillStyle = color;
              ctx.fillRect(col * pixelSize, row * pixelSize, pixelSize, pixelSize);
            }
          }
        }
        return canvas;
      }
    }
    return {
      width: dim,
      height: dim,
      naturalWidth: dim,
      naturalHeight: dim,
    } as unknown as HTMLCanvasElement;
  });
}

export interface ParticleEffectOptions {
  additive?: boolean;
  scale?: number;
  animationSpeed?: number;
}

export class ParticleEffect implements GameSprite {
  public readonly spriteType: ParticleSpriteType;
  public readonly magicElement?: MagicName;
  public readonly additive: boolean;
  public readonly scale: number;
  public image: DrawableImage;
  public rect: Rect;
  public alive = true;
  public frameIndex = 0;
  public animationSpeed: number = ANIMATION_SPEED;

  private readonly frames: readonly DrawableImage[];
  private readonly velocity: Vec2;

  constructor(
    pos: Vec2,
    frames: readonly DrawableImage[],
    spriteType: ParticleSpriteType = 'particle',
    velocity: Vec2 = { x: 0, y: 0 },
    magicElement?: MagicName,
    options?: ParticleEffectOptions,
  ) {
    if (frames.length === 0) {
      throw new Error('ParticleEffect requires at least one animation frame');
    }

    this.spriteType = spriteType;
    this.magicElement = magicElement;
    this.additive = options?.additive ?? false;
    this.scale = Math.max(1, Math.round(options?.scale ?? 1));
    if (options?.animationSpeed !== undefined) {
      this.animationSpeed = options.animationSpeed;
    }
    this.frames = frames;
    this.velocity = { x: velocity.x, y: velocity.y };
    this.image = frames[0];

    const { width, height } = getDrawableDimensions(this.image);
    this.rect = Rect.fromCenter(
      pos.x,
      pos.y,
      width * this.scale,
      height * this.scale,
    );
  }

  public animate(): void {
    if (!this.alive) {
      return;
    }

    if (this.velocity.x !== 0 || this.velocity.y !== 0) {
      this.rect.x += this.velocity.x;
      this.rect.y += this.velocity.y;
    }

    this.frameIndex += this.animationSpeed;
    if (this.frameIndex >= this.frames.length) {
      this.alive = false;
      return;
    }

    this.image = this.frames[Math.floor(this.frameIndex)];
    const { width, height } = getDrawableDimensions(
      this.image,
      Math.max(1, Math.round(this.rect.width / this.scale)),
      Math.max(1, Math.round(this.rect.height / this.scale)),
    );
    this.rect = Rect.fromCenter(
      this.rect.centerX,
      this.rect.centerY,
      width * this.scale,
      height * this.scale,
    );
  }

  public update(_nowMs?: number): void {
    this.animate();
  }

  public draw(
    ctx: CanvasRenderingContext2D,
    screenX: number,
    screenY: number,
  ): void {
    if (!this.alive || !this.image) {
      return;
    }
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    if (this.additive) {
      ctx.globalCompositeOperation = 'lighter';
    }
    ctx.drawImage(
      this.image,
      Math.round(screenX),
      Math.round(screenY),
      Math.round(this.rect.width),
      Math.round(this.rect.height),
    );
    ctx.restore();
  }
}

export class AnimationPlayer {
  public readonly frames: Readonly<
    Record<ParticleAnimationType, readonly DrawableImage[]>
  >;
  public readonly leafFrames: readonly (readonly DrawableImage[])[];
  public readonly iceCrystalFrames: readonly DrawableImage[];
  public readonly fxFrames: Readonly<
    Partial<Record<FxSheetKey, readonly DrawableImage[]>>
  >;

  constructor(assets: AnimationAssetProvider) {
    const leaf1 = assets.getFrames('particles/leaf1');
    const leaf2 = assets.getFrames('particles/leaf2');
    const leaf3 = assets.getFrames('particles/leaf3');
    const leaf4 = assets.getFrames('particles/leaf4');
    const leaf5 = assets.getFrames('particles/leaf5');
    const leaf6 = assets.getFrames('particles/leaf6');

    this.frames = {
      // magic
      flame: assets.getFrames('particles/flame/frames'),
      aura: assets.getFrames('particles/aura'),
      heal: assets.getFrames('particles/heal/frames'),

      // attacks
      claw: assets.getFrames('particles/claw'),
      slash: assets.getFrames('particles/slash'),
      sparkle: assets.getFrames('particles/sparkle'),
      leaf_attack: assets.getFrames('particles/claw'),
      thunder: assets.getFrames('particles/thunder'),

      // monster deaths (universal Pixel-Boy smoke/nova clouds — never legacy bamboo/raccoon silhouettes)
      squid: assets.getFrames('particles/smoke_orange'),
      raccoon: assets.getFrames('particles/smoke_orange'),
      spirit: assets.getFrames('particles/nova'),
      bamboo: assets.getFrames('particles/smoke'),
    };

    // 6 original leaf sequences + 6 horizontally mirrored copies = 12 sequences
    this.leafFrames = [
      leaf1,
      leaf2,
      leaf3,
      leaf4,
      leaf5,
      leaf6,
      reflectImages(leaf1),
      reflectImages(leaf2),
      reflectImages(leaf3),
      reflectImages(leaf4),
      reflectImages(leaf5),
      reflectImages(leaf6),
    ];

    this.iceCrystalFrames = createIceCrystalFrames();

    const fxRecord: Partial<Record<FxSheetKey, readonly DrawableImage[]>> = {};
    if (assets.getFxSheetFrames) {
      const keys: readonly FxSheetKey[] = [
        'ice_burst',
        'ice_flake',
        'thunder_strike',
        'magic_circle',
        'aura_white',
      ];
      for (const key of keys) {
        const sheet = assets.getFxSheetFrames(key);
        if (sheet && sheet.length > 0) {
          fxRecord[key] = sheet;
        }
      }
    }
    this.fxFrames = fxRecord;
  }

  public hasFxSheet(key: FxSheetKey): boolean {
    const sheet = this.fxFrames[key];
    return Boolean(sheet && sheet.length > 0);
  }

  public createFxParticles(
    key: FxSheetKey,
    pos: Vec2,
    addVisible: AddParticleCallback,
    options?: {
      velocity?: Vec2;
      scale?: number;
      additive?: boolean;
      animationSpeed?: number;
      magicElement?: MagicName;
    },
  ): ParticleEffect | null {
    const sheet = this.fxFrames[key];
    if (!sheet || sheet.length === 0) {
      return null;
    }
    const particle = new ParticleEffect(
      pos,
      sheet,
      'particle',
      options?.velocity ?? { x: 0, y: 0 },
      options?.magicElement,
      {
        scale: options?.scale ?? 3,
        additive: options?.additive ?? true,
        animationSpeed: options?.animationSpeed ?? 0.25,
      },
    );
    addVisible(particle);
    return particle;
  }

  public createGrassParticles(
    pos: Vec2,
    addVisible: AddParticleCallback,
    rng: () => number = Math.random,
  ): ParticleEffect {
    const index = Math.min(
      this.leafFrames.length - 1,
      Math.floor(rng() * this.leafFrames.length),
    );
    const animationFrames = this.leafFrames[index];
    const particle = new ParticleEffect(pos, animationFrames, 'particle');
    addVisible(particle);
    return particle;
  }

  public createParticles(
    animationType: ParticleAnimationType,
    pos: Vec2,
    addSprite: AddParticleCallback,
    spriteType: ParticleSpriteType = 'particle',
    magicElement?: MagicName,
    options?: ParticleEffectOptions,
  ): ParticleEffect {
    const animationFrames = this.frames[animationType];
    const particle = new ParticleEffect(
      pos,
      animationFrames,
      spriteType,
      { x: 0, y: 0 },
      magicElement,
      options,
    );
    addSprite(particle);
    return particle;
  }

  public createFrostCrystal(
    pos: Vec2,
    velocity: Vec2,
    addVisible: AddParticleCallback,
  ): ParticleEffect {
    const flakeFrames = this.fxFrames.ice_flake;
    if (flakeFrames && flakeFrames.length > 0) {
      const particle = new ParticleEffect(
        pos,
        flakeFrames,
        'particle',
        velocity,
        'frost',
        {
          scale: 2,
          additive: true,
          animationSpeed: 0.26,
        },
      );
      addVisible(particle);
      return particle;
    }

    const particle = new ParticleEffect(
      pos,
      this.iceCrystalFrames,
      'particle',
      velocity,
      'frost',
    );
    particle.animationSpeed = 0.14;
    addVisible(particle);
    return particle;
  }

  public createThunderStrike(
    pos: Vec2,
    addVisible: AddParticleCallback,
  ): ParticleEffect {
    const strike = this.createFxParticles(
      'thunder_strike',
      { x: pos.x, y: pos.y - 18 },
      addVisible,
      {
        scale: 3,
        additive: true,
        animationSpeed: 0.28,
        magicElement: 'thunder',
      },
    );
    if (strike) {
      return strike;
    }
    return this.createParticles(
      'thunder',
      pos,
      addVisible,
      'particle',
      'thunder',
    );
  }
}
