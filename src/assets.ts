import { type CsvGrid, parseCsv } from './mapLoader';
import {
  FUNCTIONAL_MAP_KEYS,
  MAGIC_DATA,
  MANIFEST_URL,
  UI_CJK_FONT_FAMILY,
  UI_FONT_FAMILY,
  WEAPON_DATA,
} from './settings';
import type {
  AssetManifest,
  DirectionName,
  DrawableImage,
  FunctionalMapName,
  LoadProgress,
  MagicName,
  PlayerStatus,
  WeaponName,
} from './types';

export type CombatSheetKey =
  | 'slash_curved'
  | 'slash_double_curved'
  | 'circular_slash'
  | 'cut'
  | 'spark';

export type CombatSpriteKey = 'bow' | 'bow2' | 'arrow' | 'arrow_gold';

export type MonsterVisualSpecies =
  | 'cyclops'
  | 'skull'
  | 'eye'
  | 'dragon'
  | 'flame_mob'
  | 'beast';

export type BossSheetState = 'idle' | 'walk' | 'hit';

export type MilkFrogPhase = 1 | 2 | 3;

export type MilkFrogSheetState = 'idle' | 'walk' | 'jump' | 'hit';

export type MilkFrogProjectileKey = 'peach' | 'heart' | 'slipper';

export type FxSheetKey =
  | 'ice_burst'
  | 'ice_flake'
  | 'thunder_strike'
  | 'magic_circle'
  | 'aura_white';

export type ProjectileSpriteKey = 'fireball' | 'energy';

export type DirectionalFrames = Readonly<
  Record<DirectionName, readonly DrawableImage[]>
>;

const CC0_COMBAT_SHEET_SPECS: Readonly<
  Record<CombatSheetKey, { readonly path: string; readonly frameW: number; readonly frameH: number }>
> = {
  slash_curved: { path: '/assets/cc0-combat/slash_curved.png', frameW: 32, frameH: 32 },
  slash_double_curved: {
    path: '/assets/cc0-combat/slash_double_curved.png',
    frameW: 32,
    frameH: 32,
  },
  circular_slash: { path: '/assets/cc0-combat/circular_slash.png', frameW: 32, frameH: 32 },
  cut: { path: '/assets/cc0-combat/cut.png', frameW: 32, frameH: 32 },
  spark: { path: '/assets/cc0-combat/spark.png', frameW: 32, frameH: 32 },
};

const CC0_COMBAT_SPRITE_PATHS: Readonly<Record<CombatSpriteKey, string>> = {
  bow: '/assets/cc0-combat/bow.png',
  bow2: '/assets/cc0-combat/bow2.png',
  arrow: '/assets/cc0-combat/arrow.png',
  arrow_gold: '/assets/cc0-combat/arrow_gold.png',
};

const CC0_MONSTER_SPECS: Readonly<
  Record<MonsterVisualSpecies, { readonly path: string; readonly scale: number }>
> = {
  cyclops: { path: '/assets/cc0-monsters/cyclops.png', scale: 4 },
  skull: { path: '/assets/cc0-monsters/skull.png', scale: 4 },
  eye: { path: '/assets/cc0-monsters/eye.png', scale: 4 },
  dragon: { path: '/assets/cc0-monsters/dragon.png', scale: 4 },
  flame_mob: { path: '/assets/cc0-monsters/flame_mob.png', scale: 4 },
  beast: { path: '/assets/cc0-monsters/beast.png', scale: 5 },
};

const CC0_BOSS_SPECS: Readonly<
  Record<BossSheetState, { readonly path: string; readonly frameW: number; readonly frameH: number; readonly scale: number }>
> = {
  idle: { path: '/assets/cc0-monsters/boss_idle.png', frameW: 50, frameH: 50, scale: 4 },
  walk: { path: '/assets/cc0-monsters/boss_walk.png', frameW: 50, frameH: 50, scale: 4 },
  hit: { path: '/assets/cc0-monsters/boss_hit.png', frameW: 50, frameH: 50, scale: 4 },
};

const MILK_FROG_PHASES: readonly MilkFrogPhase[] = [1, 2, 3];
const MILK_FROG_STATES: readonly MilkFrogSheetState[] = ['idle', 'walk', 'jump', 'hit'];

const MILK_FROG_BOSS_SPECS: Readonly<
  Record<
    MilkFrogPhase,
    Readonly<
      Record<
        MilkFrogSheetState,
        { readonly path: string; readonly frameW: number; readonly frameH: number; readonly scale: number }
      >
    >
  >
> = {
  1: {
    idle: { path: '/assets/boss-naiwa/idle.png', frameW: 50, frameH: 50, scale: 4 },
    walk: { path: '/assets/boss-naiwa/walk.png', frameW: 50, frameH: 50, scale: 4 },
    jump: { path: '/assets/boss-naiwa/jump.png', frameW: 50, frameH: 50, scale: 4 },
    hit: { path: '/assets/boss-naiwa/hit.png', frameW: 50, frameH: 50, scale: 4 },
  },
  2: {
    idle: { path: '/assets/boss-naiwa/p2_idle.png', frameW: 50, frameH: 50, scale: 4 },
    walk: { path: '/assets/boss-naiwa/p2_walk.png', frameW: 50, frameH: 50, scale: 4 },
    jump: { path: '/assets/boss-naiwa/p2_jump.png', frameW: 50, frameH: 50, scale: 4 },
    hit: { path: '/assets/boss-naiwa/p2_hit.png', frameW: 50, frameH: 50, scale: 4 },
  },
  3: {
    idle: { path: '/assets/boss-naiwa/p3_idle.png', frameW: 50, frameH: 50, scale: 4 },
    walk: { path: '/assets/boss-naiwa/p3_walk.png', frameW: 50, frameH: 50, scale: 4 },
    jump: { path: '/assets/boss-naiwa/p3_jump.png', frameW: 50, frameH: 50, scale: 4 },
    hit: { path: '/assets/boss-naiwa/p3_hit.png', frameW: 50, frameH: 50, scale: 4 },
  },
};

const MILK_FROG_PROJECTILE_PATHS: Readonly<Record<MilkFrogProjectileKey, string>> = {
  peach: '/assets/boss-naiwa/proj_peach.png',
  heart: '/assets/boss-naiwa/proj_heart.png',
  slipper: '/assets/boss-naiwa/proj_slipper.png',
};

const CC0_FX_SHEET_SPECS: Readonly<
  Record<FxSheetKey, { readonly path: string; readonly frameW: number; readonly frameH: number }>
> = {
  ice_burst: { path: '/assets/cc0-fx/ice_burst.png', frameW: 32, frameH: 32 },
  ice_flake: { path: '/assets/cc0-fx/ice_flake.png', frameW: 32, frameH: 32 },
  thunder_strike: { path: '/assets/cc0-fx/thunder_strike.png', frameW: 20, frameH: 28 },
  magic_circle: { path: '/assets/cc0-fx/magic_circle.png', frameW: 32, frameH: 32 },
  aura_white: { path: '/assets/cc0-fx/aura_white.png', frameW: 32, frameH: 32 },
};

const CC0_PROJECTILE_SPECS: Readonly<
  Record<ProjectileSpriteKey, { readonly path: string; readonly frameW: number; readonly frameH: number }>
> = {
  fireball: { path: '/assets/cc0-fx/proj_fireball.png', frameW: 16, frameH: 16 },
  energy: { path: '/assets/cc0-fx/proj_energy.png', frameW: 16, frameH: 16 },
};

const HERO_SHEET_PATH = '/assets/hero-doubao/sheet.png';
const HERO_PORTRAIT_PATH = '/assets/hero-doubao/portrait.png';
const HERO_SHEET_SCALE = 4;
const PIXEL_CJK_FONT_PATH = '/assets/boss-naiwa/pixel-cjk.woff2';

const MONSTER_COLUMN_ORDER: readonly DirectionName[] = ['down', 'up', 'left', 'right'];

const ASSET_LOAD_CONCURRENCY = 12;
const ASSET_MAX_RETRIES = 3;
const ASSET_PACK_URL = '/assets/game-pack.bin';

interface PackedEntryMeta {
  readonly offset: number;
  readonly length: number;
  readonly mime: string;
}

type PackedAssetMap = Map<string, Blob>;

async function tryLoadAssetPack(
  onDownloadProgress?: (ratio: number) => void,
): Promise<PackedAssetMap | null> {
  if (typeof fetch !== 'function' || typeof Blob === 'undefined') {
    return null;
  }
  try {
    const response = await fetch(ASSET_PACK_URL);
    if (!response.ok) {
      return null;
    }
    const contentType = response.headers.get('content-type') ?? '';
    if (contentType.includes('text/html')) {
      return null;
    }

    let buffer: ArrayBuffer;
    const totalBytes = Number(response.headers.get('content-length') ?? 0);
    if (response.body && totalBytes > 0 && onDownloadProgress) {
      const reader = response.body.getReader();
      const parts: Uint8Array[] = [];
      let received = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          parts.push(value);
          received += value.byteLength;
          onDownloadProgress(Math.min(1, received / totalBytes));
        }
      }
      const merged = new Uint8Array(received);
      let cursor = 0;
      for (const part of parts) {
        merged.set(part, cursor);
        cursor += part.byteLength;
      }
      buffer = merged.buffer;
    } else {
      buffer = await response.arrayBuffer();
      onDownloadProgress?.(1);
    }

    if (buffer.byteLength < 8) {
      return null;
    }
    const view = new DataView(buffer);
    const headerLen = view.getUint32(0, true);
    if (headerLen === 0 || 4 + headerLen > buffer.byteLength) {
      return null;
    }
    const headerText = new TextDecoder().decode(
      new Uint8Array(buffer, 4, headerLen),
    );
    const parsed = JSON.parse(headerText) as {
      entries?: Record<string, PackedEntryMeta>;
    };
    if (!parsed.entries) {
      return null;
    }

    const dataStart = 4 + headerLen;
    const blobs: PackedAssetMap = new Map();
    for (const [key, meta] of Object.entries(parsed.entries)) {
      const slice = buffer.slice(
        dataStart + meta.offset,
        dataStart + meta.offset + meta.length,
      );
      blobs.set(key, new Blob([slice], { type: meta.mime }));
    }
    return blobs;
  } catch {
    return null;
  }
}

function delayMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runWithConcurrency(
  tasks: readonly (() => Promise<void>)[],
  concurrency: number = ASSET_LOAD_CONCURRENCY,
): Promise<void> {
  let nextIndex = 0;
  const workerCount = Math.max(1, Math.min(concurrency, tasks.length));
  const workers = Array.from({ length: workerCount }, async () => {
    while (nextIndex < tasks.length) {
      const idx = nextIndex++;
      await tasks[idx]();
    }
  });
  await Promise.all(workers);
}

function loadImageOnce(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image: ${url}`));
    img.src = url;
  });
}

async function loadImage(
  rawPath: string,
  pack?: PackedAssetMap | null,
): Promise<HTMLImageElement> {
  const packedBlob = pack?.get(rawPath);
  if (packedBlob && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    const blobUrl = URL.createObjectURL(packedBlob);
    try {
      return await loadImageOnce(blobUrl);
    } finally {
      URL.revokeObjectURL(blobUrl);
    }
  }

  const encodedUrl = encodeURI(rawPath);
  let lastError: unknown;
  for (let attempt = 0; attempt <= ASSET_MAX_RETRIES; attempt++) {
    const attemptUrl =
      attempt === 0 ? encodedUrl : `${encodedUrl}?r=${attempt}`;
    try {
      return await loadImageOnce(attemptUrl);
    } catch (err) {
      lastError = err;
      if (attempt < ASSET_MAX_RETRIES) {
        await delayMs(250 * (attempt + 1));
      }
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error(`Failed to load image: ${rawPath} (${encodedUrl})`);
}

async function fetchText(
  rawPath: string,
  pack?: PackedAssetMap | null,
): Promise<string> {
  const packedBlob = pack?.get(rawPath);
  if (packedBlob) {
    return packedBlob.text();
  }

  const encodedUrl = encodeURI(rawPath);
  let lastError: unknown;
  for (let attempt = 0; attempt <= ASSET_MAX_RETRIES; attempt++) {
    const attemptUrl =
      attempt === 0 ? encodedUrl : `${encodedUrl}?r=${attempt}`;
    try {
      const response = await fetch(attemptUrl);
      if (!response.ok) {
        throw new Error(
          `Failed to fetch ${rawPath} (${encodedUrl}): HTTP ${response.status}`,
        );
      }
      return await response.text();
    } catch (err) {
      lastError = err;
      if (attempt < ASSET_MAX_RETRIES) {
        await delayMs(250 * (attempt + 1));
      }
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error(`Failed to fetch ${rawPath} (${encodedUrl})`);
}

async function loadGameFont(
  rawFontPath: string,
  pack?: PackedAssetMap | null,
): Promise<void> {
  if (typeof FontFace === 'undefined' || typeof document === 'undefined' || !document.fonts) {
    return;
  }
  // Match the 0.828em character cells used by the fixed-size HUD panels.
  const metrics = { style: 'normal', sizeAdjust: '82.8%' };
  const packedBlob = pack?.get(rawFontPath);
  if (packedBlob) {
    try {
      const buf = await packedBlob.arrayBuffer();
      const fontFace = new FontFace(UI_FONT_FAMILY, buf, metrics);
      const loadedFace = await fontFace.load();
      document.fonts.add(loadedFace);
      return;
    } catch {
      // Fall through to URL fetch fallback
    }
  }
  const encodedUrl = encodeURI(rawFontPath);
  for (let attempt = 0; attempt <= 2; attempt++) {
    try {
      const fontFace = new FontFace(UI_FONT_FAMILY, `url("${encodedUrl}")`, metrics);
      const loadedFace = await fontFace.load();
      document.fonts.add(loadedFace);
      return;
    } catch {
      if (attempt < 2) {
        await delayMs(300 * (attempt + 1));
      }
    }
  }
}

async function loadPixelCjkFont(rawFontPath: string): Promise<void> {
  if (typeof FontFace === 'undefined' || typeof document === 'undefined' || !document.fonts) {
    return;
  }
  const encodedUrl = encodeURI(rawFontPath);
  for (let attempt = 0; attempt <= 2; attempt++) {
    try {
      const fontFace = new FontFace(UI_CJK_FONT_FAMILY, `url("${encodedUrl}") format("woff2")`);
      const loadedFace = await fontFace.load();
      document.fonts.add(loadedFace);
      return;
    } catch {
      if (attempt < 2) {
        await delayMs(400 * (attempt + 1));
      }
    }
  }
}

function getSourceDimensions(img: DrawableImage): { width: number; height: number } {
  if (typeof HTMLImageElement !== 'undefined' && img instanceof HTMLImageElement) {
    return {
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
    };
  }
  return {
    width: img.width,
    height: img.height,
  };
}

/**
 * Slices a horizontal pixel-art sprite sheet into crisp individual offscreen canvases
 * with nearest-neighbor sampling and optional integer pre-upscaling.
 */
export function sliceSpriteSheet(
  img: HTMLImageElement,
  frameW: number,
  frameH: number,
  scale = 1,
): DrawableImage[] {
  const { width, height } = getSourceDimensions(img);
  const count = Math.max(1, Math.floor(width / frameW));
  const intScale = Math.max(1, Math.round(scale));
  const outW = frameW * intScale;
  const outH = frameH * intScale;

  if (typeof document === 'undefined') {
    return [img];
  }

  const frames: DrawableImage[] = [];
  for (let i = 0; i < count; i++) {
    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(
        img,
        i * frameW,
        0,
        frameW,
        Math.min(frameH, height),
        0,
        0,
        outW,
        outH,
      );
    }
    frames.push(canvas);
  }
  return frames;
}

/**
 * Slices a standard Ninja Adventure 64x64 monster sheet (4 columns = [down, up, left, right],
 * 4 rows = walk animation frames, each 16x16) and pre-upscales cleanly at integer scale.
 */
export function sliceDirectionalMonsterSheet(
  img: HTMLImageElement,
  scale = 4,
): DirectionalFrames {
  const { width, height } = getSourceDimensions(img);
  const cols = 4;
  const rows = 4;
  const cellW = Math.max(1, Math.floor(width / cols));
  const cellH = Math.max(1, Math.floor(height / rows));
  const intScale = Math.max(1, Math.round(scale));
  const outW = cellW * intScale;
  const outH = cellH * intScale;

  const result: Record<DirectionName, DrawableImage[]> = {
    down: [],
    up: [],
    left: [],
    right: [],
  };

  if (typeof document === 'undefined') {
    for (const dir of MONSTER_COLUMN_ORDER) {
      result[dir] = [img];
    }
    return result;
  }

  for (let col = 0; col < cols; col++) {
    const dir = MONSTER_COLUMN_ORDER[col];
    const dirFrames: DrawableImage[] = [];
    for (let row = 0; row < rows; row++) {
      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(
          img,
          col * cellW,
          row * cellH,
          cellW,
          cellH,
          0,
          0,
          outW,
          outH,
        );
      }
      dirFrames.push(canvas);
    }
    result[dir] = dirFrames;
  }

  return result;
}

/**
 * Slices a 4-column x 6-row (64x96 raw, 16x16 per cell) hero sprite sheet:
 * - Columns: [down, up, left, right]
 * - Rows:    0..3 = walk animation frames, 4 = idle, 5 = attack
 * Pre-upscales every cell cleanly at integer nearest-neighbor scale (default 4x -> 64x64).
 */
export function sliceHeroSpriteSheet(
  img: HTMLImageElement,
  scale = HERO_SHEET_SCALE,
): Record<PlayerStatus, readonly DrawableImage[]> {
  const { width, height } = getSourceDimensions(img);
  const cols = 4;
  const rows = 6;
  const cellW = Math.max(1, Math.floor(width / cols));
  const cellH = Math.max(1, Math.floor(height / rows));
  const intScale = Math.max(1, Math.round(scale));
  const outW = cellW * intScale;
  const outH = cellH * intScale;

  const result = {} as Record<PlayerStatus, readonly DrawableImage[]>;

  if (typeof document === 'undefined') {
    for (const dir of MONSTER_COLUMN_ORDER) {
      result[dir] = [img];
      result[`${dir}_idle` as PlayerStatus] = [img];
      result[`${dir}_attack` as PlayerStatus] = [img];
    }
    return result;
  }

  const sliceCell = (col: number, row: number): DrawableImage => {
    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(
        img,
        col * cellW,
        row * cellH,
        cellW,
        cellH,
        0,
        0,
        outW,
        outH,
      );
    }
    return canvas;
  };

  for (let col = 0; col < cols; col++) {
    const dir = MONSTER_COLUMN_ORDER[col];
    result[dir] = [
      sliceCell(col, 0),
      sliceCell(col, 1),
      sliceCell(col, 2),
      sliceCell(col, 3),
    ];
    result[`${dir}_idle` as PlayerStatus] = [sliceCell(col, 4)];
    result[`${dir}_attack` as PlayerStatus] = [sliceCell(col, 5)];
  }

  return result;
}

/**
 * Draws a pixel-art sprite rotated cleanly around its center (cx, cy) at crisp integer
 * nearest-neighbor scale with optional vertical mirroring across the swing axis.
 */
export function drawPixelRotatedSprite(
  ctx: CanvasRenderingContext2D,
  img: DrawableImage,
  cx: number,
  cy: number,
  angleRad: number,
  scale: number,
  flipY = false,
): void {
  const { width, height } = getSourceDimensions(img);
  if (width <= 0 || height <= 0) {
    return;
  }
  const intScale = Math.max(1, Math.round(scale));
  const dw = width * intScale;
  const dh = height * intScale;

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(Math.round(cx), Math.round(cy));
  ctx.rotate(angleRad);
  if (flipY) {
    ctx.scale(1, -1);
  }
  ctx.drawImage(img, -Math.floor(dw / 2), -Math.floor(dh / 2), dw, dh);
  ctx.restore();
}

export class AssetManager {
  public readonly manifest: AssetManifest;
  private readonly imagesByPath: Map<string, HTMLImageElement>;
  private readonly graphicGroups: Map<string, HTMLImageElement[]>;
  private readonly rawMaps: Record<FunctionalMapName, string>;
  private readonly parsedMaps: Record<FunctionalMapName, CsvGrid>;
  private readonly combatSheets: Record<CombatSheetKey, readonly DrawableImage[]>;
  private readonly combatSprites: Record<CombatSpriteKey, DrawableImage>;
  private readonly monsterDirectionalSheets: Record<MonsterVisualSpecies, DirectionalFrames>;
  private readonly bossSheets: Record<BossSheetState, readonly DrawableImage[]>;
  private readonly milkFrogBossSheets: Record<
    MilkFrogPhase,
    Record<MilkFrogSheetState, readonly DrawableImage[]>
  >;
  private readonly milkFrogProjectiles: Record<MilkFrogProjectileKey, DrawableImage>;
  private readonly fxSheets: Record<FxSheetKey, readonly DrawableImage[]>;
  private readonly projectileSheets: Record<ProjectileSpriteKey, readonly DrawableImage[]>;
  private readonly heroFrames: Partial<Record<PlayerStatus, readonly DrawableImage[]>>;
  private readonly heroPortrait: DrawableImage | null;

  private constructor(
    manifest: AssetManifest,
    imagesByPath: Map<string, HTMLImageElement>,
    graphicGroups: Map<string, HTMLImageElement[]>,
    rawMaps: Record<FunctionalMapName, string>,
    parsedMaps: Record<FunctionalMapName, CsvGrid>,
    combatSheets: Record<CombatSheetKey, readonly DrawableImage[]>,
    combatSprites: Record<CombatSpriteKey, DrawableImage>,
    monsterDirectionalSheets: Record<MonsterVisualSpecies, DirectionalFrames>,
    bossSheets: Record<BossSheetState, readonly DrawableImage[]>,
    milkFrogBossSheets: Record<
      MilkFrogPhase,
      Record<MilkFrogSheetState, readonly DrawableImage[]>
    >,
    milkFrogProjectiles: Record<MilkFrogProjectileKey, DrawableImage>,
    fxSheets: Record<FxSheetKey, readonly DrawableImage[]>,
    projectileSheets: Record<ProjectileSpriteKey, readonly DrawableImage[]>,
    heroFrames: Partial<Record<PlayerStatus, readonly DrawableImage[]>>,
    heroPortrait: DrawableImage | null,
  ) {
    this.manifest = manifest;
    this.imagesByPath = imagesByPath;
    this.graphicGroups = graphicGroups;
    this.rawMaps = rawMaps;
    this.parsedMaps = parsedMaps;
    this.combatSheets = combatSheets;
    this.combatSprites = combatSprites;
    this.monsterDirectionalSheets = monsterDirectionalSheets;
    this.bossSheets = bossSheets;
    this.milkFrogBossSheets = milkFrogBossSheets;
    this.milkFrogProjectiles = milkFrogProjectiles;
    this.fxSheets = fxSheets;
    this.projectileSheets = projectileSheets;
    this.heroFrames = heroFrames;
    this.heroPortrait = heroPortrait;
  }

  public static async load(
    onProgress?: (progress: LoadProgress) => void,
    manifestUrl: string = MANIFEST_URL,
  ): Promise<AssetManager> {
    // Try single-file binary asset pack first (production builds: 1 HTTP request for all 330+ assets!)
    const pack =
      manifestUrl === MANIFEST_URL
        ? await tryLoadAssetPack((ratio) => {
            onProgress?.({
              loaded: Math.round(ratio * 60),
              total: 100,
              label: 'game-pack.bin',
            });
          })
        : null;

    let manifest: AssetManifest;
    const packedManifest = pack?.get(manifestUrl);
    if (packedManifest) {
      manifest = JSON.parse(await packedManifest.text()) as AssetManifest;
    } else {
      const manifestResponse = await fetch(encodeURI(manifestUrl));
      if (!manifestResponse.ok) {
        throw new Error(
          `Failed to load asset manifest from ${manifestUrl}: HTTP ${manifestResponse.status}`,
        );
      }
      manifest = (await manifestResponse.json()) as AssetManifest;
    }

    const uniqueImagePaths = new Set<string>();
    for (const paths of Object.values(manifest.graphics)) {
      for (const path of paths) {
        uniqueImagePaths.add(path);
      }
    }

    const combatSheetKeys = Object.keys(CC0_COMBAT_SHEET_SPECS) as CombatSheetKey[];
    const combatSpriteKeys = Object.keys(CC0_COMBAT_SPRITE_PATHS) as CombatSpriteKey[];
    const monsterKeys = Object.keys(CC0_MONSTER_SPECS) as MonsterVisualSpecies[];
    const bossKeys = Object.keys(CC0_BOSS_SPECS) as BossSheetState[];
    const milkFrogSheetCount = MILK_FROG_PHASES.length * MILK_FROG_STATES.length;
    const milkFrogProjKeys = Object.keys(
      MILK_FROG_PROJECTILE_PATHS,
    ) as MilkFrogProjectileKey[];
    const fxKeys = Object.keys(CC0_FX_SHEET_SPECS) as FxSheetKey[];
    const projKeys = Object.keys(CC0_PROJECTILE_SPECS) as ProjectileSpriteKey[];
    const mapNames = Object.keys(FUNCTIONAL_MAP_KEYS) as FunctionalMapName[];

    const total =
      uniqueImagePaths.size +
      combatSheetKeys.length +
      combatSpriteKeys.length +
      monsterKeys.length +
      bossKeys.length +
      milkFrogSheetCount +
      milkFrogProjKeys.length +
      fxKeys.length +
      projKeys.length +
      mapNames.length +
      3;
    let loaded = 0;

    const report = (label: string): void => {
      loaded += 1;
      if (pack) {
        onProgress?.({
          loaded: 60 + Math.round((loaded / total) * 40),
          total: 100,
          label,
        });
      } else {
        onProgress?.({ loaded, total, label });
      }
    };

    if (!pack) {
      onProgress?.({ loaded: 0, total, label: 'manifest.json' });
    }

    // Load 679KB PixelCJK font asynchronously in the background so slow mobile links boot immediately.
    void loadPixelCjkFont(PIXEL_CJK_FONT_PATH);

    const tasks: Array<() => Promise<void>> = [];

    const imagesByPath = new Map<string, HTMLImageElement>();
    for (const path of uniqueImagePaths) {
      tasks.push(async () => {
        const img = await loadImage(path, pack);
        imagesByPath.set(path, img);
        report(path);
      });
    }

    const combatSheets = {} as Record<CombatSheetKey, readonly DrawableImage[]>;
    for (const key of combatSheetKeys) {
      const spec = CC0_COMBAT_SHEET_SPECS[key];
      tasks.push(async () => {
        const img = await loadImage(spec.path, pack);
        combatSheets[key] = sliceSpriteSheet(img, spec.frameW, spec.frameH);
        report(spec.path);
      });
    }

    const combatSprites = {} as Record<CombatSpriteKey, DrawableImage>;
    for (const key of combatSpriteKeys) {
      const path = CC0_COMBAT_SPRITE_PATHS[key];
      tasks.push(async () => {
        const img = await loadImage(path, pack);
        combatSprites[key] = img;
        report(path);
      });
    }

    const monsterDirectionalSheets = {} as Record<MonsterVisualSpecies, DirectionalFrames>;
    for (const key of monsterKeys) {
      const spec = CC0_MONSTER_SPECS[key];
      tasks.push(async () => {
        const img = await loadImage(spec.path, pack);
        monsterDirectionalSheets[key] = sliceDirectionalMonsterSheet(img, spec.scale);
        report(spec.path);
      });
    }

    const bossSheets = {} as Record<BossSheetState, readonly DrawableImage[]>;
    for (const key of bossKeys) {
      const spec = CC0_BOSS_SPECS[key];
      tasks.push(async () => {
        const img = await loadImage(spec.path, pack);
        bossSheets[key] = sliceSpriteSheet(img, spec.frameW, spec.frameH, spec.scale);
        report(spec.path);
      });
    }

    const milkFrogBossSheets = {
      1: {} as Record<MilkFrogSheetState, readonly DrawableImage[]>,
      2: {} as Record<MilkFrogSheetState, readonly DrawableImage[]>,
      3: {} as Record<MilkFrogSheetState, readonly DrawableImage[]>,
    };
    for (const phase of MILK_FROG_PHASES) {
      for (const state of MILK_FROG_STATES) {
        const spec = MILK_FROG_BOSS_SPECS[phase][state];
        tasks.push(async () => {
          const img = await loadImage(spec.path, pack);
          milkFrogBossSheets[phase][state] = sliceSpriteSheet(
            img,
            spec.frameW,
            spec.frameH,
            spec.scale,
          );
          report(spec.path);
        });
      }
    }

    const milkFrogProjectiles = {} as Record<MilkFrogProjectileKey, DrawableImage>;
    for (const key of milkFrogProjKeys) {
      const path = MILK_FROG_PROJECTILE_PATHS[key];
      tasks.push(async () => {
        const img = await loadImage(path, pack);
        milkFrogProjectiles[key] = img;
        report(path);
      });
    }

    const fxSheets = {} as Record<FxSheetKey, readonly DrawableImage[]>;
    for (const key of fxKeys) {
      const spec = CC0_FX_SHEET_SPECS[key];
      tasks.push(async () => {
        const img = await loadImage(spec.path, pack);
        fxSheets[key] = sliceSpriteSheet(img, spec.frameW, spec.frameH);
        report(spec.path);
      });
    }

    const projectileSheets = {} as Record<ProjectileSpriteKey, readonly DrawableImage[]>;
    for (const key of projKeys) {
      const spec = CC0_PROJECTILE_SPECS[key];
      tasks.push(async () => {
        const img = await loadImage(spec.path, pack);
        projectileSheets[key] = sliceSpriteSheet(img, spec.frameW, spec.frameH);
        report(spec.path);
      });
    }

    let heroFrames: Partial<Record<PlayerStatus, readonly DrawableImage[]>> = {};
    tasks.push(async () => {
      const img = await loadImage(HERO_SHEET_PATH, pack);
      heroFrames = sliceHeroSpriteSheet(img, HERO_SHEET_SCALE);
      report(HERO_SHEET_PATH);
    });

    let heroPortrait: DrawableImage | null = null;
    tasks.push(async () => {
      const img = await loadImage(HERO_PORTRAIT_PATH, pack);
      heroPortrait = img;
      report(HERO_PORTRAIT_PATH);
    });

    tasks.push(async () => {
      await loadGameFont(manifest.font, pack);
      report(manifest.font);
    });

    const rawMaps = {} as Record<FunctionalMapName, string>;
    const parsedMaps = {} as Record<FunctionalMapName, CsvGrid>;

    for (const mapName of mapNames) {
      const manifestKey = FUNCTIONAL_MAP_KEYS[mapName];
      const mapPath = manifest.map[manifestKey];
      if (!mapPath) {
        throw new Error(`Manifest missing required map key: ${manifestKey}`);
      }
      tasks.push(async () => {
        const csvText = await fetchText(mapPath, pack);
        rawMaps[mapName] = csvText;
        parsedMaps[mapName] = parseCsv(csvText);
        report(mapPath);
      });
    }

    await runWithConcurrency(tasks, pack ? 32 : ASSET_LOAD_CONCURRENCY);

    const graphicGroups = new Map<string, HTMLImageElement[]>();
    for (const [groupKey, paths] of Object.entries(manifest.graphics)) {
      const frames = paths.map((path) => {
        const img = imagesByPath.get(path);
        if (!img) {
          throw new Error(`Preloaded image missing for manifest path: ${path}`);
        }
        return img;
      });
      graphicGroups.set(groupKey, frames);
    }

    return new AssetManager(
      manifest,
      imagesByPath,
      graphicGroups,
      rawMaps,
      parsedMaps,
      combatSheets,
      combatSprites,
      monsterDirectionalSheets,
      bossSheets,
      milkFrogBossSheets,
      milkFrogProjectiles,
      fxSheets,
      projectileSheets,
      heroFrames,
      heroPortrait,
    );
  }

  public getFrames(groupKey: string): HTMLImageElement[] {
    const frames = this.graphicGroups.get(groupKey);
    if (!frames || frames.length === 0) {
      throw new Error(`Unknown or empty graphic group in manifest: ${groupKey}`);
    }
    return frames;
  }

  public getImageByPath(manifestPath: string): HTMLImageElement {
    const img = this.imagesByPath.get(manifestPath);
    if (!img) {
      throw new Error(`Unknown graphic path in manifest: ${manifestPath}`);
    }
    return img;
  }

  public getImageInGroup(groupKey: string, fileName: string): HTMLImageElement {
    const paths = this.manifest.graphics[groupKey];
    if (!paths) {
      throw new Error(`Unknown graphic group in manifest: ${groupKey}`);
    }
    const matchedPath = paths.find((path) => path.split('/').pop() === fileName);
    if (!matchedPath) {
      throw new Error(`Image "${fileName}" not found in manifest group "${groupKey}"`);
    }
    return this.getImageByPath(matchedPath);
  }

  public getWeaponIcon(weapon: WeaponName): HTMLImageElement {
    return this.getImageInGroup(WEAPON_DATA[weapon].graphicKey, 'full.png');
  }

  public getWeaponSprite(weapon: WeaponName, direction: DirectionName): HTMLImageElement {
    return this.getImageInGroup(WEAPON_DATA[weapon].graphicKey, `${direction}.png`);
  }

  public getMagicIcon(magic: MagicName): HTMLImageElement {
    return this.getFrames(MAGIC_DATA[magic].graphicKey)[0];
  }

  public getCombatSheetFrames(key: CombatSheetKey): readonly DrawableImage[] {
    return this.combatSheets[key] ?? [];
  }

  public getCombatSprite(key: CombatSpriteKey): DrawableImage | null {
    return this.combatSprites[key] ?? null;
  }

  public getMonsterDirectionalFrames(
    key: MonsterVisualSpecies,
  ): DirectionalFrames | null {
    return this.monsterDirectionalSheets[key] ?? null;
  }

  public getBossSheetFrames(state: BossSheetState): readonly DrawableImage[] {
    return this.bossSheets[state] ?? [];
  }

  public getMilkFrogBossFrames(
    state: MilkFrogSheetState,
    phase: MilkFrogPhase = 1,
  ): readonly DrawableImage[] {
    return (
      this.milkFrogBossSheets[phase]?.[state] ??
      this.milkFrogBossSheets[1]?.[state] ??
      []
    );
  }

  public getMilkFrogProjectileSprite(
    key: MilkFrogProjectileKey,
  ): DrawableImage | null {
    return this.milkFrogProjectiles[key] ?? null;
  }

  public getFxSheetFrames(key: FxSheetKey): readonly DrawableImage[] {
    return this.fxSheets[key] ?? [];
  }

  public getProjectileSprite(key: ProjectileSpriteKey): DrawableImage | null {
    const frames = this.projectileSheets[key];
    return frames && frames.length > 0 ? frames[0] : null;
  }

  public getProjectileFrames(key: ProjectileSpriteKey): readonly DrawableImage[] {
    return this.projectileSheets[key] ?? [];
  }

  public getHeroFrames(status: PlayerStatus): readonly DrawableImage[] {
    const frames = this.heroFrames[status];
    if (frames && frames.length > 0) {
      return frames;
    }
    return this.getFrames(`player/${status}`);
  }

  public getHeroPortrait(): DrawableImage | null {
    return this.heroPortrait;
  }

  public getMapRaw(mapName: FunctionalMapName): string {
    return this.rawMaps[mapName];
  }

  public getMapGrid(mapName: FunctionalMapName): CsvGrid {
    return this.parsedMaps[mapName];
  }

  public getAudioUrl(audioKey: string): string {
    const rawPath = this.manifest.audio[audioKey];
    if (!rawPath) {
      throw new Error(`Unknown audio key in manifest: ${audioKey}`);
    }
    return encodeURI(rawPath);
  }
}
