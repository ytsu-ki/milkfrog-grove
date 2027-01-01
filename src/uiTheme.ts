import { UI_FONT_FAMILY } from './settings';
import type { RelicId, StatName } from './types';

/**
 * Diegetic 16-bit Woodland Oak, Chestnut Leather, Aged Parchment, Grove Emerald,
 * and Antique Brass palette with softened warm sepia-bark ink outlines (#2b1b12)
 * and strict 3-accent semantic hierarchy:
 *  1) Coral-Ruby (HP & Boss Threat)
 *  2) Cerulean / Grove Jade (MP, Dash & Field Journal)
 *  3) Antique Brass / Gold (EXP, Combo & Active Focus)
 */
export const UI_PALETTE = {
  // Carved Oak & Chestnut Leather (softened warm sepia-bark ink)
  inkOutline: '#2b1b12',
  woodDark: '#362318',
  woodMid: '#4f3424',
  woodLight: '#785239',
  woodWell: '#241710',
  leatherDark: '#47271a',
  leatherMid: '#633725',
  leatherTrim: '#7a4731',

  // Aged Cream Parchment
  parchmentLight: '#fbf2dc',
  parchmentBg: '#efe0bb',
  parchmentMid: '#e2cea2',
  parchmentWell: '#e5d4ab',
  parchmentShadow: '#c2a775',
  parchmentLine: '#cbb484',
  inkSepia: '#3b2718',
  inkMuted: '#6f553c',

  // Semantic Panel Aliases (warm oak/parchment — zero cold navy slate)
  panelBg: '#362318',
  panelBgTop: '#4f3424',
  panelBgBottom: '#362318',
  panelBgWell: '#241710',
  panelInnerHighlight: '#785239',
  panelInnerShadow: '#241710',
  panelOutline: '#2b1b12',
  panelSelectedTop: '#fdf5e1',
  panelSelectedBottom: '#efdfb6',
  panelParchmentTop: '#f7ebcd',
  panelParchmentBottom: '#e3cfa5',

  // Accent 1: Coral-Ruby (HP & Boss Threat)
  hpFill: '#df454e',
  hpHi: '#ff8a8f',
  hpLo: '#94212a',
  hpTrail: '#f7e3b5',
  crimson: '#c9333d',
  crimsonDark: '#6b1820',

  // Accent 2: Cerulean & Grove Jade (MP, Dash, Emerald Journal)
  mpFill: '#2f82e6',
  mpHi: '#7cd0ff',
  mpLo: '#19478a',
  dashFill: '#2eb899',
  dashHi: '#8ef0d6',
  dashLo: '#186e5c',
  groveEmerald: '#2b8f6b',
  groveEmeraldHi: '#48b88c',
  groveEmeraldLo: '#1a5c44',
  expGem: '#37bf85',
  expGemHi: '#9bf2c6',
  expGemLo: '#196949',

  // Accent 3: Antique Brass / Gold (EXP, Combo, Active Focus)
  gold: '#e8b339',
  goldBright: '#ffe99c',
  goldDark: '#946618',
  goldMuted: '#b88b3a',

  // Harmonized Supporting Tones
  cyan: '#4cb8d4',
  violet: '#9c78c8',
  amber: '#e68c3a',
  emerald: '#2b8f6b',
  ivory: '#fbf2dc',
  muted: '#c2ad8d',
  inkDark: '#3b2718',
} as const;

/**
 * Dual-tier typography:
 * - `title` (Press Start 2P) for uppercase retro headings, numeric badges, and short tags
 * - `body` / `bodySmall` / `bodyBold` for crisp mixed-case readable prose with true lowercase glyphs
 */
export const UI_FONTS = {
  title: `"${UI_FONT_FAMILY}", monospace`,
  body: '600 13px "Menlo", "Monaco", "Consolas", monospace',
  bodySmall: '600 11px "Menlo", "Monaco", "Consolas", monospace',
  bodyBold: '700 14px "Menlo", "Monaco", "Consolas", monospace',
} as const;

export interface PixelTextOptions {
  font?: string;
  color?: string;
  shadowColor?: string;
  outlineColor?: string;
  outlineWidth?: number;
  align?: CanvasTextAlign;
  baseline?: CanvasTextBaseline;
  shadowOffset?: number;
}

export interface BodyTextOptions {
  size?: number;
  bold?: boolean;
  color?: string;
  align?: CanvasTextAlign;
  baseline?: CanvasTextBaseline;
  lineHeight?: number;
  maxWidth?: number;
}

export type OrnatePanelVariant =
  | 'dark'
  | 'wood'
  | 'gold'
  | 'crimson'
  | 'selected'
  | 'parchment';

export interface OrnatePanelOptions {
  variant?: OrnatePanelVariant;
  cornerRivets?: boolean;
  notchCorners?: boolean;
  alpha?: number;
  glowColor?: string;
}

export interface ParchmentSurfaceOptions {
  seed?: number;
  curlCorner?: boolean;
  borderColor?: string;
  insetShadow?: boolean;
}

export interface LeatherJournalTab {
  readonly label: string;
  readonly color: string;
  readonly active: boolean;
}

export interface LeatherJournalOptions {
  tabs?: readonly LeatherJournalTab[];
  bookmarkColor?: string;
}

export interface LeatherJournalLayout {
  leftPage: { x: number; y: number; w: number; h: number };
  rightPage: { x: number; y: number; w: number; h: number };
  spineX: number;
}

export interface PixelRoundelOptions {
  fill?: string;
  highlight?: string;
  shadow?: string;
  borderColor?: string;
  inkColor?: string;
  pixelSize?: number;
}

export interface SoftWellOptions {
  fill?: string;
  innerTopShade?: string;
  bottomBounce?: string;
  radius?: number;
}

export interface HorizontalJewelBarOptions {
  fillColor: string;
  hiColor: string;
  loColor: string;
  segments?: number;
  bgColor?: string;
  frameColor?: string;
}

export interface BeveledBarOptions {
  fillColor: string;
  highlightColor: string;
  shadowColor: string;
  trailRatio?: number;
  trailColor?: string;
  bgColor?: string;
  borderColor?: string;
  frameColor?: string;
  segments?: number;
  pulseAlpha?: number;
}

export interface KeycapOptions {
  accentColor?: string;
  textColor?: string;
  size?: 'sm' | 'md';
  align?: 'left' | 'center' | 'right';
}

export type CombatArtSketchKind = 'dodge' | 'spin' | 'parry';

type PixelPalette = Readonly<Record<string, string>>;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(1, value));
}

function drawPixelMatrix(
  ctx: CanvasRenderingContext2D,
  grid: readonly string[],
  palette: PixelPalette,
  x: number,
  y: number,
  scale: number,
): void {
  const s = Math.max(1, Math.round(scale));
  const originX = Math.floor(x);
  const originY = Math.floor(y);

  for (let row = 0; row < grid.length; row++) {
    const line = grid[row];
    for (let col = 0; col < line.length; col++) {
      const ch = line[col];
      if (ch === '.' || ch === ' ') {
        continue;
      }
      const color = palette[ch];
      if (!color) {
        continue;
      }
      ctx.fillStyle = color;
      ctx.fillRect(originX + col * s, originY + row * s, s, s);
    }
  }
}

function drawPixelMatrixCentered(
  ctx: CanvasRenderingContext2D,
  grid: readonly string[],
  palette: PixelPalette,
  cx: number,
  cy: number,
  scale: number,
): void {
  const s = Math.max(1, Math.round(scale));
  const rows = grid.length;
  const cols = rows > 0 ? grid[0].length : 0;
  const x = Math.floor(cx - (cols * s) / 2);
  const y = Math.floor(cy - (rows * s) / 2);
  drawPixelMatrix(ctx, grid, palette, x, y, s);
}

// ============================================================================
// Stepped-Pixel Raster VFX Primitives (Zero Anti-Aliased Vector Mixels)
// ============================================================================

/**
 * Draws a Bresenham integer-stepped pixel line using crisp pixelSize x pixelSize blocks.
 * Defaults to pixelSize = 4 to match the world art density.
 */
export function drawPixelLine(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  color: string,
  pixelSize = 4,
): void {
  const p = Math.max(1, Math.round(pixelSize));
  let gx0 = Math.round(x0 / p);
  let gy0 = Math.round(y0 / p);
  const gx1 = Math.round(x1 / p);
  const gy1 = Math.round(y1 / p);

  const dx = Math.abs(gx1 - gx0);
  const dy = Math.abs(gy1 - gy0);
  const sx = gx0 < gx1 ? 1 : -1;
  const sy = gy0 < gy1 ? 1 : -1;
  let err = dx - dy;

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = color;

  let guard = dx + dy + 4;
  while (guard-- > 0) {
    ctx.fillRect(gx0 * p, gy0 * p, p, p);
    if (gx0 === gx1 && gy0 === gy1) {
      break;
    }
    const e2 = err * 2;
    if (e2 > -dy) {
      err -= dy;
      gx0 += sx;
    }
    if (e2 < dx) {
      err += dx;
      gy0 += sy;
    }
  }

  ctx.restore();
}

/**
 * Draws an integer Midpoint-Circle stepped pixel outline or filled pixel disc.
 * Defaults to pixelSize = 4 for world VFX (pass pixelSize = 2 for refined UI roundels).
 */
export function drawPixelCircle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  color: string,
  pixelSize = 4,
  filled = false,
): void {
  const p = Math.max(1, Math.round(pixelSize));
  const gr = Math.round(radius / p);
  if (gr <= 0) {
    return;
  }

  const gcx = Math.round(cx / p);
  const gcy = Math.round(cy / p);

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = color;

  if (filled) {
    const rSq = gr * gr;
    for (let dy = -gr; dy <= gr; dy++) {
      const span = Math.floor(Math.sqrt(Math.max(0, rSq - dy * dy)));
      ctx.fillRect((gcx - span) * p, (gcy + dy) * p, (span * 2 + 1) * p, p);
    }
    ctx.restore();
    return;
  }

  let x = gr;
  let y = 0;
  let decision = 1 - x;

  const plot8 = (ox: number, oy: number): void => {
    ctx.fillRect((gcx + ox) * p, (gcy + oy) * p, p, p);
    ctx.fillRect((gcx - ox) * p, (gcy + oy) * p, p, p);
    ctx.fillRect((gcx + ox) * p, (gcy - oy) * p, p, p);
    ctx.fillRect((gcx - ox) * p, (gcy - oy) * p, p, p);
    ctx.fillRect((gcx + oy) * p, (gcy + ox) * p, p, p);
    ctx.fillRect((gcx - oy) * p, (gcy + ox) * p, p, p);
    ctx.fillRect((gcx + oy) * p, (gcy - ox) * p, p, p);
    ctx.fillRect((gcx - oy) * p, (gcy - ox) * p, p, p);
  };

  while (y <= x) {
    plot8(x, y);
    y += 1;
    if (decision <= 0) {
      decision += 2 * y + 1;
    } else {
      x -= 1;
      decision += 2 * (y - x) + 1;
    }
  }

  ctx.restore();
}

/**
 * Draws a chunky 4px stepped-pixel dashed rune ring (for Boss telegraphs and ground auras).
 */
export function drawPixelDashedCircle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  color: string,
  pixelSize = 4,
  dashCount = 16,
  phaseRad = 0,
): void {
  const p = Math.max(1, Math.round(pixelSize));
  const dashes = Math.max(4, Math.round(dashCount));
  if (radius < p) {
    return;
  }

  const sectorAngle = (Math.PI * 2) / dashes;
  const dashSweep = sectorAngle * 0.56;

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = color;

  for (let d = 0; d < dashes; d++) {
    const startAngle = phaseRad + d * sectorAngle;
    const endAngle = startAngle + dashSweep;
    const arcLen = dashSweep * radius;
    const steps = Math.max(3, Math.ceil((arcLen / p) * 1.5));
    let lastGx = Number.NaN;
    let lastGy = Number.NaN;

    for (let i = 0; i <= steps; i++) {
      const a = startAngle + (endAngle - startAngle) * (i / steps);
      const gx = Math.round((cx + Math.cos(a) * radius) / p);
      const gy = Math.round((cy + Math.sin(a) * radius) / p);
      if (gx === lastGx && gy === lastGy) {
        continue;
      }
      lastGx = gx;
      lastGy = gy;
      ctx.fillRect(gx * p, gy * p, p, p);
    }
  }

  ctx.restore();
}

/**
 * Draws a stepped pixel arc with zero smooth vector blur.
 */
export function drawPixelArc(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  startAngle: number,
  endAngle: number,
  color: string,
  pixelSize = 4,
  thickness = 1,
): void {
  const p = Math.max(1, Math.round(pixelSize));
  const layers = Math.max(1, Math.round(thickness));
  const sweep = endAngle - startAngle;
  if (radius <= 0 || Math.abs(sweep) < 0.01) {
    return;
  }

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = color;

  for (let layer = 0; layer < layers; layer++) {
    const r = Math.max(p, radius - layer * p);
    const arcLen = Math.abs(sweep) * r;
    const steps = Math.max(8, Math.ceil((arcLen / p) * 1.6));
    let lastGx = Number.NaN;
    let lastGy = Number.NaN;

    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const angle = startAngle + sweep * t;
      const gx = Math.round((cx + Math.cos(angle) * r) / p);
      const gy = Math.round((cy + Math.sin(angle) * r) / p);
      if (gx === lastGx && gy === lastGy) {
        continue;
      }
      lastGx = gx;
      lastGy = gy;
      ctx.fillRect(gx * p, gy * p, p, p);
    }
  }

  ctx.restore();
}

// ============================================================================
// Dual-Tier Typography (Retro Title + Crisp Mixed-Case Body Copy)
// ============================================================================

/**
 * Renders crisp pixel-aligned title/badge text with drop shadow or 4-way warm ink outline.
 */
export function drawPixelText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  options: PixelTextOptions = {},
): void {
  const px = Math.floor(x);
  const py = Math.floor(y);
  const font = options.font ?? `14px ${UI_FONTS.title}`;
  const color = options.color ?? UI_PALETTE.ivory;
  const align = options.align ?? 'left';
  const baseline = options.baseline ?? 'top';
  const shadowOffset = options.shadowOffset ?? 2;

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.font = font;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;

  const baseAlpha = ctx.globalAlpha;

  if (options.outlineColor) {
    const ow = Math.max(1, Math.round(options.outlineWidth ?? 2));
    // Prevent 8 overlapping dark outline passes from compounding into opaque muddy gray when fading out.
    if (baseAlpha < 0.99) {
      ctx.globalAlpha = baseAlpha * baseAlpha * 0.22;
    }
    ctx.fillStyle = options.outlineColor;
    ctx.fillText(text, px - ow, py);
    ctx.fillText(text, px + ow, py);
    ctx.fillText(text, px, py - ow);
    ctx.fillText(text, px, py + ow);
    ctx.fillText(text, px - ow, py - ow);
    ctx.fillText(text, px + ow, py - ow);
    ctx.fillText(text, px - ow, py + ow);
    ctx.fillText(text, px + ow, py + ow);
    ctx.globalAlpha = baseAlpha;
  }

  if (shadowOffset > 0) {
    if (baseAlpha < 0.99) {
      ctx.globalAlpha = baseAlpha * baseAlpha * 0.55;
    }
    ctx.fillStyle = options.shadowColor ?? 'rgba(43, 27, 18, 0.88)';
    ctx.fillText(text, px + shadowOffset, py + shadowOffset);
    ctx.globalAlpha = baseAlpha;
  }

  ctx.fillStyle = color;
  ctx.fillText(text, px, py);
  ctx.restore();
}

function wrapBodyLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number | undefined,
  fontSize: number,
): string[] {
  const paragraphs = text.split('\n');
  if (!maxWidth || maxWidth <= 0) {
    return paragraphs;
  }

  const measure = (segment: string): number => {
    const m = ctx.measureText ? ctx.measureText(segment).width : 0;
    return m > 0 ? m : segment.length * fontSize * 0.62;
  };

  const lines: string[] = [];
  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (trimmed.length === 0) {
      lines.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = words[0];
    for (let i = 1; i < words.length; i++) {
      const candidate = `${current} ${words[i]}`;
      if (measure(candidate) <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);
  }
  return lines;
}

/**
 * Renders crisp, warm mixed-case body copy with genuine lowercase ascenders/descenders,
 * optional word-wrapping (`maxWidth`), and generous line height. Returns total rendered height.
 */
export function drawBodyText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  options: BodyTextOptions = {},
): number {
  const size = options.size ?? 13;
  const weight = options.bold ? 700 : 600;
  const color = options.color ?? UI_PALETTE.inkSepia;
  const align = options.align ?? 'left';
  const baseline = options.baseline ?? 'top';
  const lineHeight = options.lineHeight ?? Math.round(size * 1.45);
  const px = Math.floor(x);
  const py = Math.floor(y);

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.font = `${weight} ${size}px "Menlo", "Monaco", "Consolas", monospace`;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.fillStyle = color;

  const lines = wrapBodyLines(ctx, text, options.maxWidth, size);
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], px, py + i * lineHeight);
  }

  ctx.restore();
  return lines.length * lineHeight;
}

// ============================================================================
// Hand-Crafted Textured Parchment, Smooth 2px Roundels & Ceremonial Pieces
// ============================================================================

/**
 * Fills a warm aged cream parchment surface with 3-band sunlit gradient, deterministic 2x2
 * warm sepia/ochre paper-fiber grain specks, soft edge vignette, and optional bottom-right page curl.
 */
export function drawParchmentSurface(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  options: ParchmentSurfaceOptions = {},
): void {
  const px = Math.floor(x);
  const py = Math.floor(y);
  const pw = Math.max(12, Math.floor(w));
  const ph = Math.max(12, Math.floor(h));
  const seed = options.seed ?? 1337;

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  // 3-band sunlit warm cream parchment base
  const grad = ctx.createLinearGradient(px, py, px, py + ph);
  grad.addColorStop(0, '#fdf5e1');
  grad.addColorStop(0.55, '#f2e3c0');
  grad.addColorStop(1, '#e4d0a4');
  ctx.fillStyle = grad;
  ctx.fillRect(px, py, pw, ph);

  // Subtle top highlight & bottom warm edge shade
  ctx.fillStyle = 'rgba(255, 253, 245, 0.72)';
  ctx.fillRect(px, py, pw, 2);
  ctx.fillStyle = 'rgba(154, 122, 76, 0.22)';
  ctx.fillRect(px, py + ph - 3, pw, 3);
  ctx.fillRect(px, py, 2, ph);
  ctx.fillRect(px + pw - 2, py, 2, ph);

  // Subtle warm corner aging vignette
  if (pw >= 48 && ph >= 48) {
    ctx.fillStyle = 'rgba(168, 134, 84, 0.14)';
    ctx.fillRect(px, py, 14, 10);
    ctx.fillRect(px + pw - 14, py, 14, 10);
    ctx.fillRect(px, py + ph - 12, 16, 12);
    ctx.fillRect(px + pw - 16, py + ph - 12, 16, 12);
  }

  // Deterministic 2x2 warm paper-fiber grain specks (hand-crafted texture, zero flat fills)
  const area = pw * ph;
  const speckCount = Math.max(8, Math.min(180, Math.floor(area / 620)));
  let state = (seed ^ (pw * 73856093) ^ (ph * 19349663)) >>> 0;
  const nextRand = (): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };

  for (let i = 0; i < speckCount; i++) {
    const gx = px + 4 + Math.floor(nextRand() * Math.max(1, pw - 10));
    const gy = py + 4 + Math.floor(nextRand() * Math.max(1, ph - 10));
    const tone = nextRand();
    if (tone < 0.45) {
      ctx.fillStyle = 'rgba(168, 132, 82, 0.22)';
    } else if (tone < 0.78) {
      ctx.fillStyle = 'rgba(128, 94, 52, 0.16)';
    } else {
      ctx.fillStyle = 'rgba(255, 253, 245, 0.48)';
    }
    const sx = Math.floor(gx / 2) * 2;
    const sy = Math.floor(gy / 2) * 2;
    ctx.fillRect(sx, sy, 2, 2);
    // Occasional tiny horizontal paper fiber thread
    if (tone < 0.18 && sx + 4 < px + pw - 4) {
      ctx.fillRect(sx + 2, sy, 2, 2);
    }
  }

  if (options.insetShadow) {
    ctx.fillStyle = 'rgba(111, 85, 60, 0.2)';
    ctx.fillRect(px, py, pw, 2);
    ctx.fillRect(px, py, 2, ph);
  }

  if (options.borderColor) {
    ctx.fillStyle = options.borderColor;
    ctx.fillRect(px, py, pw, 2);
    ctx.fillRect(px, py + ph - 2, pw, 2);
    ctx.fillRect(px, py, 2, ph);
    ctx.fillRect(px + pw - 2, py, 2, ph);
  }

  // Optional delicate bottom-right curled page dog-ear
  if (options.curlCorner && pw >= 36 && ph >= 36) {
    const curl = 14;
    const cx = px + pw - curl;
    const cy = py + ph - curl;
    // Soft cast shadow tucked under the curled flap
    ctx.fillStyle = 'rgba(71, 39, 26, 0.24)';
    for (let row = 0; row < curl; row += 2) {
      ctx.fillRect(cx - 2, cy + row, curl - row + 2, 2);
    }
    // Exposed darker underside leaf in bottom-right corner
    ctx.fillStyle = UI_PALETTE.parchmentShadow;
    for (let row = 0; row < curl; row += 2) {
      ctx.fillRect(cx + curl - row - 2, cy + row, row + 2, 2);
    }
    // Bright folded cream flap triangle
    ctx.fillStyle = '#fff9ea';
    for (let row = 0; row < curl - 2; row += 2) {
      ctx.fillRect(cx, cy + row, curl - 2 - row, 2);
    }
    // Crisp sepia crease line along the diagonal fold
    ctx.fillStyle = UI_PALETTE.inkMuted;
    ctx.fillRect(cx, cy, curl - 2, 2);
    ctx.fillRect(cx, cy, 2, curl - 2);
  }

  ctx.restore();
}

function getPanelColors(variant: OrnatePanelVariant): {
  top: string;
  bottom: string;
  border: string;
  hi: string;
  lo: string;
  rivet: string;
  rivetHi: string;
  isLight: boolean;
} {
  switch (variant) {
    case 'gold':
      return {
        top: UI_PALETTE.woodMid,
        bottom: UI_PALETTE.woodDark,
        border: UI_PALETTE.gold,
        hi: UI_PALETTE.goldBright,
        lo: UI_PALETTE.goldDark,
        rivet: UI_PALETTE.gold,
        rivetHi: UI_PALETTE.goldBright,
        isLight: false,
      };
    case 'crimson':
      return {
        top: '#4a1c1e',
        bottom: '#2b1012',
        border: UI_PALETTE.crimson,
        hi: UI_PALETTE.hpHi,
        lo: UI_PALETTE.crimsonDark,
        rivet: UI_PALETTE.gold,
        rivetHi: UI_PALETTE.goldBright,
        isLight: false,
      };
    case 'selected':
      return {
        top: UI_PALETTE.panelSelectedTop,
        bottom: UI_PALETTE.panelSelectedBottom,
        border: UI_PALETTE.gold,
        hi: '#fffdf4',
        lo: UI_PALETTE.goldDark,
        rivet: UI_PALETTE.goldDark,
        rivetHi: UI_PALETTE.goldBright,
        isLight: true,
      };
    case 'parchment':
      return {
        top: UI_PALETTE.parchmentLight,
        bottom: UI_PALETTE.parchmentMid,
        border: UI_PALETTE.woodMid,
        hi: UI_PALETTE.woodLight,
        lo: UI_PALETTE.woodDark,
        rivet: UI_PALETTE.goldMuted,
        rivetHi: UI_PALETTE.goldBright,
        isLight: true,
      };
    case 'wood':
    case 'dark':
    default:
      return {
        top: UI_PALETTE.woodMid,
        bottom: UI_PALETTE.woodDark,
        border: UI_PALETTE.woodLight,
        hi: '#8f6346',
        lo: UI_PALETTE.woodWell,
        rivet: UI_PALETTE.gold,
        rivetHi: UI_PALETTE.goldBright,
        isLight: false,
      };
  }
}

/**
 * Draws a chunky 16-bit carved-oak / textured aged-parchment panel with warm sepia-bark outline,
 * stepped pixel corner notches, beveled trim, and brass corner studs (zero 1px wireframes).
 */
export function drawOrnatePanel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  options: OrnatePanelOptions = {},
): void {
  const px = Math.floor(x);
  const py = Math.floor(y);
  const pw = Math.max(12, Math.floor(w));
  const ph = Math.max(12, Math.floor(h));
  const variant = options.variant ?? 'dark';
  const cornerRivets = options.cornerRivets ?? true;
  const notch = (options.notchCorners ?? true) && pw >= 20 && ph >= 20 ? 3 : 0;
  const alpha = options.alpha ?? 1;
  const colors = getPanelColors(variant);

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha *= alpha;

  if (options.glowColor) {
    ctx.save();
    ctx.globalAlpha *= 0.24;
    ctx.fillStyle = options.glowColor;
    ctx.fillRect(px - 3, py, pw + 6, ph);
    ctx.fillRect(px, py - 3, pw, ph + 6);
    ctx.restore();
  }

  ctx.fillStyle = UI_PALETTE.inkOutline;
  if (notch > 0) {
    ctx.fillRect(px + notch, py, pw - notch * 2, ph);
    ctx.fillRect(px, py + notch, pw, ph - notch * 2);
  } else {
    ctx.fillRect(px, py, pw, ph);
  }

  const outlineW = pw >= 28 && ph >= 24 ? 3 : 2;
  const fx = px + outlineW;
  const fy = py + outlineW;
  const fw = pw - outlineW * 2;
  const fh = ph - outlineW * 2;
  if (fw > 0 && fh > 0) {
    ctx.fillStyle = colors.border;
    ctx.fillRect(fx, fy, fw, fh);

    const bevel = fw >= 16 && fh >= 16 ? 2 : 1;
    ctx.fillStyle = colors.hi;
    ctx.fillRect(fx, fy, fw, bevel);
    ctx.fillRect(fx, fy, bevel, fh);

    ctx.fillStyle = colors.lo;
    ctx.fillRect(fx, fy + fh - bevel, fw, bevel);
    ctx.fillRect(fx + fw - bevel, fy, bevel, fh);
  }

  const rimW = fw >= 18 && fh >= 18 ? 3 : 2;
  const bx = fx + rimW;
  const by = fy + rimW;
  const bw = fw - rimW * 2;
  const bh = fh - rimW * 2;
  if (bw > 0 && bh > 0) {
    if (colors.isLight) {
      drawParchmentSurface(ctx, bx, by, bw, bh, {
        seed: (px * 31 + py * 17 + bw) >>> 0,
      });
      if (variant === 'selected') {
        ctx.fillStyle = 'rgba(255, 250, 232, 0.34)';
        ctx.fillRect(bx, by, bw, bh);
      }
    } else {
      const grad = ctx.createLinearGradient(bx, by, bx, by + bh);
      grad.addColorStop(0, colors.top);
      grad.addColorStop(1, colors.bottom);
      ctx.fillStyle = grad;
      ctx.fillRect(bx, by, bw, bh);

      if (bh >= 12 && bw >= 12) {
        ctx.fillStyle = 'rgba(255, 233, 156, 0.08)';
        ctx.fillRect(bx, by, bw, 2);
        ctx.fillStyle = 'rgba(43, 27, 18, 0.42)';
        ctx.fillRect(bx, by + bh - 2, bw, 2);
      }
    }
  }

  if (cornerRivets && pw >= 36 && ph >= 30) {
    const inset = outlineW + rimW + 2;
    const rivetPositions: ReadonlyArray<readonly [number, number]> = [
      [px + inset, py + inset],
      [px + pw - inset - 4, py + inset],
      [px + inset, py + ph - inset - 4],
      [px + pw - inset - 4, py + ph - inset - 4],
    ];
    for (const [rx, ry] of rivetPositions) {
      ctx.fillStyle = UI_PALETTE.inkOutline;
      ctx.fillRect(rx, ry, 4, 4);
      ctx.fillStyle = colors.rivet;
      ctx.fillRect(rx, ry, 3, 3);
      ctx.fillStyle = colors.rivetHi;
      ctx.fillRect(rx, ry, 2, 1);
    }
  }

  ctx.restore();
}

/**
 * Renders a refined 2px stepped-pixel circular medallion (smooth 16-bit silhouette, zero
 * jagged 4px staircase teeth) with soft drop shadow, antique-brass bevel, and recessed interior.
 */
export function drawPixelRoundel(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  options: PixelRoundelOptions = {},
): void {
  const p = Math.max(1, Math.round(options.pixelSize ?? 2));
  const r = Math.max(p * 4, Math.floor(radius));
  const fill = options.fill ?? UI_PALETTE.parchmentLight;
  const highlight = options.highlight ?? '#fffdf4';
  const shadow = options.shadow ?? UI_PALETTE.parchmentMid;
  const borderColor = options.borderColor ?? UI_PALETTE.gold;
  const inkColor = options.inkColor ?? UI_PALETTE.inkOutline;

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  // Soft 2px warm drop shadow beneath medallion
  ctx.save();
  ctx.globalAlpha *= 0.34;
  drawPixelCircle(ctx, cx + 2, cy + 3, r, UI_PALETTE.inkOutline, p, true);
  ctx.restore();

  // Outer warm sepia-bark pixel ring
  drawPixelCircle(ctx, cx, cy, r, inkColor, p, true);
  // Sculpted antique-brass / carved oak bezel
  const rimR = r - p;
  drawPixelCircle(ctx, cx, cy, rimR, borderColor, p, true);
  // Bezel top specular highlight & bottom shade
  drawPixelArc(ctx, cx, cy, rimR, -Math.PI + 0.35, -0.35, UI_PALETTE.goldBright, p, 1);
  drawPixelArc(ctx, cx, cy, rimR, 0.25, Math.PI - 0.25, UI_PALETTE.goldDark, p, 1);

  // Inner ink groove separating rim from interior well
  const grooveR = Math.max(p * 2, r - p * 3);
  drawPixelCircle(ctx, cx, cy, grooveR, inkColor, p, true);

  // Interior parchment/oak well
  const innerR = Math.max(p, r - p * 4);
  drawPixelCircle(ctx, cx, cy, innerR, fill, p, true);
  if (innerR >= p * 3) {
    drawPixelArc(ctx, cx, cy, innerR, 0.3, Math.PI - 0.3, shadow, p, 1);
    drawPixelArc(ctx, cx, cy, innerR, -Math.PI + 0.45, -0.45, highlight, p, 1);
  }

  ctx.restore();
}

/**
 * Renders a soft tone-on-tone recessed parchment alcove (Moonlighter style — zero harsh black lines).
 */
export function drawSoftWell(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  options: SoftWellOptions = {},
): void {
  const px = Math.floor(x);
  const py = Math.floor(y);
  const pw = Math.max(12, Math.floor(w));
  const ph = Math.max(12, Math.floor(h));
  const r = Math.max(0, Math.min(4, Math.floor(options.radius ?? 3)));
  const fill = options.fill ?? UI_PALETTE.parchmentWell;
  const innerTopShade = options.innerTopShade ?? UI_PALETTE.parchmentShadow;
  const bottomBounce = options.bottomBounce ?? '#fff9e8';

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  ctx.fillStyle = fill;
  if (r > 0) {
    ctx.fillRect(px + r, py, pw - r * 2, ph);
    ctx.fillRect(px, py + r, pw, ph - r * 2);
  } else {
    ctx.fillRect(px, py, pw, ph);
  }

  ctx.fillStyle = innerTopShade;
  ctx.fillRect(px + r, py, pw - r * 2, 2);
  ctx.fillRect(px, py + r, 2, ph - r * 2);

  ctx.fillStyle = bottomBounce;
  ctx.fillRect(px + r, py + ph - 2, pw - r * 2, 2);
  ctx.fillRect(px + pw - 2, py + r, 2, ph - r * 2);

  ctx.restore();
}

/**
 * Draws a chunky horizontal segmented jewel progress bar (default 8 segments) with sculpted
 * crystal facets, warm sepia-bark frame, and zero sub-pixel bleed.
 */
export function drawHorizontalJewelBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  current: number,
  max: number,
  options: HorizontalJewelBarOptions,
): void {
  const px = Math.floor(x);
  const py = Math.floor(y);
  const pw = Math.max(32, Math.floor(w));
  const ph = Math.max(12, Math.floor(h));
  const segments = Math.max(2, Math.round(options.segments ?? 8));
  const ratio = max > 0 ? clamp01(current / max) : 0;
  const bgColor = options.bgColor ?? UI_PALETTE.woodWell;
  const frameColor = options.frameColor ?? UI_PALETTE.woodMid;

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  ctx.fillStyle = UI_PALETTE.inkOutline;
  ctx.fillRect(px + 2, py, pw - 4, ph);
  ctx.fillRect(px, py + 2, pw, ph - 4);

  ctx.fillStyle = frameColor;
  ctx.fillRect(px + 2, py + 2, pw - 4, ph - 4);

  const ix = px + 4;
  const iy = py + 4;
  const iw = Math.max(8, pw - 8);
  const ih = Math.max(4, ph - 8);

  ctx.fillStyle = bgColor;
  ctx.fillRect(ix, iy, iw, ih);

  const gap = 2;
  const totalGaps = (segments - 1) * gap;
  const segBaseW = Math.floor((iw - totalGaps) / segments);
  const extraPx = iw - totalGaps - segBaseW * segments;
  const filledFloat = ratio * segments;

  let curX = ix;
  for (let s = 0; s < segments; s++) {
    const segW = segBaseW + (s < extraPx ? 1 : 0);
    ctx.fillStyle = 'rgba(255, 240, 210, 0.06)';
    ctx.fillRect(curX, iy + ih - 2, segW, 2);

    const segFill = clamp01(filledFloat - s);
    if (segFill > 0.02) {
      const drawW = Math.max(2, Math.round(segW * segFill));
      ctx.fillStyle = options.fillColor;
      ctx.fillRect(curX, iy, drawW, ih);

      const hiH = ih >= 10 ? 3 : 2;
      ctx.fillStyle = options.hiColor;
      ctx.fillRect(curX, iy, drawW, hiH);
      if (drawW >= 4 && ih >= 8) {
        ctx.fillStyle = 'rgba(255, 253, 244, 0.65)';
        ctx.fillRect(curX + 1, iy + 1, Math.max(1, drawW - 3), 1);
      }

      const loH = ih >= 10 ? 3 : 2;
      ctx.fillStyle = options.loColor;
      ctx.fillRect(curX, iy + ih - loH, drawW, loH);
    }

    if (s < segments - 1) {
      ctx.fillStyle = UI_PALETTE.inkOutline;
      ctx.fillRect(curX + segW, iy, gap, ih);
    }

    curX += segW + gap;
  }

  ctx.restore();
}

/**
 * Draws a sculpted pixel stone-and-grove-vine ceremonial end-cap finial flanking the
 * left or right end of the Boss Health Bar.
 */
export function drawBossEndCap(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  height: number,
  side: 'left' | 'right',
): void {
  const px = Math.floor(x);
  const py = Math.floor(y);
  const ph = Math.max(16, Math.floor(height));
  const capW = 20;
  const dir = side === 'left' ? -1 : 1;
  // Anchor x is the bar edge; cap extends outward along `dir`
  const baseX = side === 'left' ? px - capW : px;
  const midY = Math.floor(py + ph / 2);

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  // Pointed antique-brass spear finial extending outward at center height
  const tipX = side === 'left' ? baseX - 8 : baseX + capW;
  ctx.fillStyle = UI_PALETTE.inkOutline;
  ctx.fillRect(tipX, midY - 5, 8, 10);
  ctx.fillRect(tipX + (dir < 0 ? -4 : 8), midY - 3, 4, 6);
  ctx.fillStyle = UI_PALETTE.goldDark;
  ctx.fillRect(tipX + (dir < 0 ? 2 : 0), midY - 3, 6, 6);
  ctx.fillStyle = UI_PALETTE.gold;
  ctx.fillRect(tipX + (dir < 0 ? 0 : 2), midY - 2, 6, 4);
  ctx.fillStyle = UI_PALETTE.goldBright;
  ctx.fillRect(tipX + (dir < 0 ? 2 : 2), midY - 2, 4, 2);

  // Carved-stone octagonal shield block framing the bar end
  const shieldTop = py - 5;
  const shieldH = ph + 10;
  ctx.fillStyle = UI_PALETTE.inkOutline;
  ctx.fillRect(baseX + 2, shieldTop, capW - 4, shieldH);
  ctx.fillRect(baseX, shieldTop + 2, capW, shieldH - 4);

  // Beveled stone body
  ctx.fillStyle = '#6b6257';
  ctx.fillRect(baseX + 2, shieldTop + 2, capW - 4, shieldH - 4);
  ctx.fillStyle = '#998e7e';
  ctx.fillRect(baseX + 2, shieldTop + 2, capW - 4, 3);
  ctx.fillRect(side === 'left' ? baseX + 2 : baseX + capW - 5, shieldTop + 2, 3, shieldH - 4);
  ctx.fillStyle = '#474038';
  ctx.fillRect(baseX + 2, shieldTop + shieldH - 5, capW - 4, 3);

  // Antique-brass vertical binding band where the cap meets the bar
  const bandX = side === 'left' ? baseX + capW - 6 : baseX + 2;
  ctx.fillStyle = UI_PALETTE.goldDark;
  ctx.fillRect(bandX, shieldTop + 2, 4, shieldH - 4);
  ctx.fillStyle = UI_PALETTE.gold;
  ctx.fillRect(bandX + 1, shieldTop + 4, 2, shieldH - 8);

  // Grove emerald vine leaves curling around the carved stone
  const vineX = side === 'left' ? baseX + 4 : baseX + 8;
  ctx.fillStyle = UI_PALETTE.groveEmeraldLo;
  ctx.fillRect(vineX, shieldTop + 4, 8, 4);
  ctx.fillRect(vineX + 2, shieldTop + shieldH - 8, 6, 4);
  ctx.fillStyle = UI_PALETTE.groveEmeraldHi;
  ctx.fillRect(vineX + 2, shieldTop + 4, 4, 2);
  ctx.fillRect(vineX + 2, shieldTop + shieldH - 8, 4, 2);

  // Center golden rivet gem
  ctx.fillStyle = UI_PALETTE.inkOutline;
  ctx.fillRect(baseX + 6, midY - 3, 6, 6);
  ctx.fillStyle = UI_PALETTE.gold;
  ctx.fillRect(baseX + 7, midY - 2, 4, 4);
  ctx.fillStyle = UI_PALETTE.goldBright;
  ctx.fillRect(baseX + 7, midY - 2, 2, 2);

  ctx.restore();
}

/**
 * Draws a carved-stone Sanctuary Shrine Pedestal with a gently flickering emerald-and-gold
 * sacred pixel flame for the Sanctuary of Power Hero Focus Altar.
 */
export function drawSanctuaryBrazier(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  nowMs: number,
): void {
  const x = Math.floor(cx);
  const y = Math.floor(cy);
  const flicker = Math.sin(nowMs * 0.009);
  const flicker2 = Math.cos(nowMs * 0.013);
  const sway = Math.round(flicker * 2);

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  // Soft golden-emerald halo behind the sacred flame
  ctx.save();
  ctx.globalAlpha = 0.22 + 0.08 * flicker;
  drawPixelCircle(ctx, x, y - 16, 22, UI_PALETTE.goldBright, 2, true);
  ctx.globalAlpha = 0.16;
  drawPixelCircle(ctx, x, y - 16, 15, UI_PALETTE.groveEmeraldHi, 2, true);
  ctx.restore();

  // Carved stone & brass brazier pedestal
  // Base plinth
  ctx.fillStyle = UI_PALETTE.inkOutline;
  ctx.fillRect(x - 16, y + 18, 32, 10);
  ctx.fillStyle = '#6b6257';
  ctx.fillRect(x - 14, y + 20, 28, 6);
  ctx.fillStyle = '#998e7e';
  ctx.fillRect(x - 14, y + 20, 28, 2);

  // Fluted stone pillar
  ctx.fillStyle = UI_PALETTE.inkOutline;
  ctx.fillRect(x - 10, y + 4, 20, 16);
  ctx.fillStyle = '#7c7266';
  ctx.fillRect(x - 8, y + 6, 16, 12);
  ctx.fillStyle = '#a39787';
  ctx.fillRect(x - 6, y + 6, 4, 12);
  ctx.fillStyle = '#524a40';
  ctx.fillRect(x + 4, y + 6, 4, 12);

  // Brass flame bowl
  ctx.fillStyle = UI_PALETTE.inkOutline;
  ctx.fillRect(x - 18, y - 6, 36, 12);
  ctx.fillRect(x - 14, y + 4, 28, 4);
  ctx.fillStyle = UI_PALETTE.goldDark;
  ctx.fillRect(x - 16, y - 4, 32, 8);
  ctx.fillStyle = UI_PALETTE.gold;
  ctx.fillRect(x - 14, y - 4, 28, 4);
  ctx.fillStyle = UI_PALETTE.goldBright;
  ctx.fillRect(x - 12, y - 4, 12, 2);

  // Glowing ember bed inside bowl
  ctx.fillStyle = UI_PALETTE.groveEmerald;
  ctx.fillRect(x - 12, y - 6, 24, 4);

  // Multi-layered animated sacred emerald-gold pixel flame tongues
  const hBoost = Math.round((flicker2 + 1) * 2);
  // Outer grove-emerald aura flame
  ctx.fillStyle = UI_PALETTE.groveEmerald;
  ctx.fillRect(x - 10, y - 14, 20, 8);
  ctx.fillRect(x - 8 + sway, y - 22 - hBoost, 16, 10 + hBoost);
  ctx.fillRect(x - 4 + sway, y - 28 - hBoost, 8, 8);
  // Mid antique-gold flame
  ctx.fillStyle = UI_PALETTE.gold;
  ctx.fillRect(x - 8, y - 14, 16, 8);
  ctx.fillRect(x - 6 + sway, y - 20 - hBoost, 12, 8 + hBoost);
  ctx.fillRect(x - 2 + sway, y - 24 - hBoost, 4, 6);
  // Bright cream-gold inner core
  ctx.fillStyle = '#fffdf0';
  ctx.fillRect(x - 4, y - 12, 8, 6);
  ctx.fillRect(x - 2 + Math.round(sway * 0.5), y - 16, 4, 6);

  // 3 gently rising animated pixel ember motes
  for (let i = 0; i < 3; i++) {
    const cycle = ((nowMs * 0.0011 + i * 0.33) % 1);
    const ey = Math.floor(y - 16 - cycle * 24);
    const ex = Math.floor(x + Math.sin(cycle * 6.28 + i * 2.1) * 9);
    ctx.globalAlpha = Math.max(0, 1 - cycle);
    ctx.fillStyle = i % 2 === 0 ? UI_PALETTE.goldBright : UI_PALETTE.groveEmeraldHi;
    ctx.fillRect(ex, ey, 2, 2);
  }

  ctx.restore();
}

// Tiny crisp 7x7 pixel emblems embedded inside Field Journal top bookmark tabs
const TAB_ICON_SWORD = [
  '.....oo',
  '....oWo',
  '...oWSo',
  '.ooWSo.',
  '.oGGo..',
  'oGo....',
  'oo.....',
] as const;

const TAB_ICON_FLAME = [
  '...o...',
  '..oYo..',
  '.oOYOo.',
  'oOWWYOo',
  'oOYYYOo',
  '.oOOOo.',
  '..ooo..',
] as const;

const TAB_ICON_COMPASS = [
  '..ooo..',
  '.oGGGo.',
  'oGWWGGo',
  'oGWRGGo',
  'oGGRGGo',
  '.oGGGo.',
  '..ooo..',
] as const;

const TAB_ICON_PALETTE: PixelPalette = {
  o: UI_PALETTE.inkOutline,
  W: '#fffdf4',
  S: '#c7ced6',
  G: UI_PALETTE.gold,
  Y: UI_PALETTE.goldBright,
  O: UI_PALETTE.amber,
  R: UI_PALETTE.hpFill,
};

/**
 * Draws an organic hand-crafted open Leather-Bound Field Journal with:
 * - Warm chestnut leather cover + brass corner mounts + crimson dovetail ribbon
 * - Clean smooth 3-layer paper bottom & side thickness + bottom-right page curl
 * - Textured aged parchment spreads (`drawParchmentSurface` fiber grain)
 * - Silky 5-step warm tone-gradient spine fold + spaced linen stitches (ZERO noisy checkerboard!)
 * - 3 balanced emblem bookmark tabs distributed cleanly across BOTH left & right pages!
 */
export function drawLeatherJournal(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  options: LeatherJournalOptions = {},
): LeatherJournalLayout {
  const px = Math.floor(x);
  const py = Math.floor(y);
  const pw = Math.max(260, Math.floor(w));
  const ph = Math.max(200, Math.floor(h));
  const bookmarkColor = options.bookmarkColor ?? UI_PALETTE.hpFill;
  const spineX = Math.floor(px + pw / 2);

  const spreadLeft = px + 20;
  const spreadRight = px + pw - 20;
  const spreadW = spreadRight - spreadLeft;
  const halfPageW = Math.floor(spreadW / 2);
  const baseTop = py + 14;
  const baseBottom = py + ph - 20;
  const archAmp = 7;

  const pageArchOffset = (colX: number): number => {
    const distFromSpine = Math.abs(colX - spineX);
    const norm = Math.min(1, distFromSpine / Math.max(1, halfPageW));
    const arch = Math.sin(norm * Math.PI * 0.88);
    return Math.round(arch * archAmp);
  };

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  // 1. Balanced 3 top bookmark tabs spread across BOTH left & right pages, with crisp tiny icons!
  const tabs = options.tabs ?? [];
  if (tabs.length > 0) {
    const tabW = 166;
    const tabBaseY = py + 8;
    const tabIcons = [TAB_ICON_SWORD, TAB_ICON_FLAME, TAB_ICON_COMPASS];

    const getTabX = (index: number): number => {
      if (tabs.length === 3) {
        if (index === 0) return px + 96;
        if (index === 1) return Math.floor(spineX - tabW / 2);
        return px + pw - 96 - tabW;
      }
      return px + 48 + index * (tabW + 14);
    };

    for (let i = 0; i < tabs.length; i++) {
      const tab = tabs[i];
      const tx = getTabX(i);
      const tabH = tab.active ? 42 : 33;
      const ty = tabBaseY - tabH;

      // Stepped outer outline
      ctx.fillStyle = UI_PALETTE.inkOutline;
      ctx.fillRect(tx + 3, ty, tabW - 6, tabH);
      ctx.fillRect(tx, ty + 3, tabW, tabH - 3);

      // Tab body
      ctx.fillStyle = tab.active ? UI_PALETTE.parchmentLight : tab.color;
      ctx.fillRect(tx + 3, ty + 3, tabW - 6, tabH - 3);

      if (tab.active) {
        ctx.fillStyle = tab.color;
        ctx.fillRect(tx + 3, ty + 3, tabW - 6, 5);
        ctx.fillStyle = '#fffdf4';
        ctx.fillRect(tx + 3, ty + 8, tabW - 6, 2);
      } else {
        ctx.fillStyle = 'rgba(255, 253, 244, 0.24)';
        ctx.fillRect(tx + 3, ty + 3, tabW - 6, 3);
        ctx.fillStyle = 'rgba(43, 27, 18, 0.22)';
        ctx.fillRect(tx + 3, py - 2, tabW - 6, 4);
      }

      // Tiny crisp pixel emblem tucked on the left side of the tab label
      const iconGrid = tabIcons[i % tabIcons.length];
      const iconY = ty + (tab.active ? 15 : 9);
      drawPixelMatrix(ctx, iconGrid, TAB_ICON_PALETTE, tx + 14, iconY, 2);

      drawPixelText(
        ctx,
        tab.label,
        tx + Math.floor(tabW / 2) + 8,
        ty + (tab.active ? 22 : 16),
        {
          font: `11px ${UI_FONTS.title}`,
          color: tab.active ? UI_PALETTE.inkSepia : UI_PALETTE.parchmentLight,
          shadowColor: tab.active
            ? 'rgba(255, 253, 244, 0.5)'
            : 'rgba(43, 27, 18, 0.85)',
          shadowOffset: tab.active ? 0 : 1,
          align: 'center',
          baseline: 'middle',
        },
      );
    }
  }

  // 2. Crimson silk dovetail bookmark ribbon hanging gracefully from spine bottom
  const ribX = spineX - 11;
  const ribY = py + ph - 6;
  const ribW = 22;
  const ribH = 34;
  ctx.fillStyle = UI_PALETTE.inkOutline;
  ctx.fillRect(ribX - 3, ribY, ribW + 6, ribH - 5);
  ctx.fillRect(ribX - 3, ribY + ribH - 5, 10, 8);
  ctx.fillRect(ribX + ribW - 7, ribY + ribH - 5, 10, 8);

  ctx.fillStyle = bookmarkColor;
  ctx.fillRect(ribX, ribY, ribW, ribH - 7);
  ctx.fillRect(ribX, ribY + ribH - 7, 7, 7);
  ctx.fillRect(ribX + ribW - 7, ribY + ribH - 7, 7, 7);
  ctx.fillStyle = UI_PALETTE.gold;
  ctx.fillRect(ribX + 3, ribY, 2, ribH - 9);
  ctx.fillRect(ribX + ribW - 5, ribY, 2, ribH - 9);

  // 3. Warm Chestnut Leather Outer Cover (6px thick with stepped rounded corners)
  ctx.fillStyle = UI_PALETTE.inkOutline;
  ctx.fillRect(px + 6, py, pw - 12, ph);
  ctx.fillRect(px + 3, py + 3, pw - 6, ph - 6);
  ctx.fillRect(px, py + 6, pw, ph - 12);

  ctx.fillStyle = UI_PALETTE.leatherDark;
  ctx.fillRect(px + 6, py + 4, pw - 12, ph - 8);
  ctx.fillRect(px + 4, py + 6, pw - 8, ph - 12);

  ctx.fillStyle = UI_PALETTE.leatherTrim;
  ctx.fillRect(px + 6, py + 4, pw - 12, 4);
  ctx.fillRect(px + 4, py + 6, 4, ph - 12);
  ctx.fillStyle = UI_PALETTE.woodWell;
  ctx.fillRect(px + 6, py + ph - 8, pw - 12, 4);
  ctx.fillRect(px + pw - 8, py + 6, 4, ph - 12);

  // Center leather spine bulge at bottom & top
  ctx.fillStyle = UI_PALETTE.leatherMid;
  ctx.fillRect(spineX - 18, py + 2, 36, 10);
  ctx.fillRect(spineX - 18, py + ph - 12, 36, 10);
  ctx.fillStyle = UI_PALETTE.goldDark;
  ctx.fillRect(spineX - 14, py + 4, 28, 3);
  ctx.fillRect(spineX - 14, py + ph - 7, 28, 3);

  // Antique-brass corner mounts
  const mount = 18;
  const corners: ReadonlyArray<readonly [number, number]> = [
    [px + 5, py + 5],
    [px + pw - 5 - mount, py + 5],
    [px + 5, py + ph - 5 - mount],
    [px + pw - 5 - mount, py + ph - 5 - mount],
  ];
  for (const [cx, cy] of corners) {
    ctx.fillStyle = UI_PALETTE.inkOutline;
    ctx.fillRect(cx - 1, cy - 1, mount + 2, mount + 2);
    ctx.fillStyle = UI_PALETTE.goldDark;
    ctx.fillRect(cx, cy, mount, mount);
    ctx.fillStyle = UI_PALETTE.gold;
    ctx.fillRect(cx + 2, cy + 2, mount - 4, mount - 4);
    ctx.fillStyle = UI_PALETTE.goldBright;
    ctx.fillRect(cx + 3, cy + 3, 5, 2);
    ctx.fillRect(cx + 3, cy + 3, 2, 5);
  }

  // 4. Clean Smooth 3-Layer Paper Page Thickness (left, right, bottom edges)
  const leafLayers: ReadonlyArray<{ insetX: number; dropY: number; color: string }> = [
    { insetX: 9, dropY: 11, color: '#b59a68' },
    { insetX: 13, dropY: 7, color: '#d4be90' },
    { insetX: 17, dropY: 3, color: '#e8d7b0' },
  ];

  for (const layer of leafLayers) {
    const lx = px + layer.insetX;
    const lw = pw - layer.insetX * 2;
    const ly = baseTop + Math.floor(layer.dropY * 0.35);
    const lh = baseBottom - baseTop + layer.dropY - Math.floor(layer.dropY * 0.35);
    ctx.fillStyle = UI_PALETTE.inkOutline;
    ctx.fillRect(lx - 2, ly - 2, lw + 4, lh + 4);
    ctx.fillStyle = layer.color;
    ctx.fillRect(lx, ly, lw, lh);
  }

  // 5. Gently Curved Arched Cream Parchment Spread with Textured Paper Fiber Grain
  const stripStep = 4;
  for (let sx = spreadLeft; sx < spreadRight; sx += stripStep) {
    const sw = Math.min(stripStep, spreadRight - sx);
    const arch = pageArchOffset(sx + sw / 2);
    const topY = baseTop - arch;
    const botY = baseBottom - arch;
    const colH = botY - topY;

    ctx.fillStyle = UI_PALETTE.inkOutline;
    ctx.fillRect(sx, topY - 2, sw, 2);
    ctx.fillRect(sx, botY, sw, 2);

    ctx.fillStyle = '#fdf5e1';
    ctx.fillRect(sx, topY, sw, Math.floor(colH * 0.55));
    ctx.fillStyle = '#f0e0bc';
    ctx.fillRect(sx, topY + Math.floor(colH * 0.55), sw, colH - Math.floor(colH * 0.55));

    ctx.fillStyle = '#fffdf4';
    ctx.fillRect(sx, topY, sw, 2);
    ctx.fillStyle = UI_PALETTE.parchmentLine;
    ctx.fillRect(sx, botY - 2, sw, 2);
  }

  // Textured warm parchment paper-fiber grain & delicate bottom-right page curl across both spreads
  drawParchmentSurface(
    ctx,
    spreadLeft + 4,
    baseTop + 2,
    halfPageW - 22,
    baseBottom - baseTop - 8,
    { seed: 4109 },
  );
  drawParchmentSurface(
    ctx,
    spineX + 18,
    baseTop + 2,
    halfPageW - 22,
    baseBottom - baseTop - 8,
    { seed: 8231, curlCorner: true },
  );

  // 6. Silky 5-Step Warm Tone-Gradient Spine Fold (ZERO high-frequency checkerboard noise!)
  const spineBands: ReadonlyArray<{ halfW: number; color: string }> = [
    { halfW: 26, color: 'rgba(206, 181, 134, 0.34)' },
    { halfW: 19, color: 'rgba(186, 157, 108, 0.42)' },
    { halfW: 12, color: 'rgba(156, 126, 82, 0.52)' },
    { halfW: 6, color: 'rgba(116, 89, 54, 0.65)' },
    { halfW: 2, color: '#5c452d' },
  ];

  const spineTop = baseTop + 1;
  const spineBot = baseBottom - 1;
  const spineH = spineBot - spineTop;

  for (const band of spineBands) {
    ctx.fillStyle = band.color;
    ctx.fillRect(spineX - band.halfW, spineTop, band.halfW * 2, spineH);
  }

  // Crisp center spine crease + clean spaced linen binding stitches
  ctx.fillStyle = UI_PALETTE.inkSepia;
  ctx.fillRect(spineX - 1, spineTop, 2, spineH);
  for (let sy = spineTop + 56; sy < spineBot - 44; sy += 88) {
    ctx.fillStyle = UI_PALETTE.inkOutline;
    ctx.fillRect(spineX - 8, sy, 16, 4);
    ctx.fillStyle = '#d4be90';
    ctx.fillRect(spineX - 6, sy + 1, 12, 2);
  }

  ctx.restore();

  const innerPadX = 24;
  const innerPadY = 20;
  return {
    leftPage: {
      x: spreadLeft + innerPadX,
      y: baseTop + innerPadY,
      w: halfPageW - innerPadX - 26,
      h: baseBottom - baseTop - innerPadY * 2 - 4,
    },
    rightPage: {
      x: spineX + 26,
      y: baseTop + innerPadY,
      w: halfPageW - innerPadX - 26,
      h: baseBottom - baseTop - innerPadY * 2 - 4,
    },
    spineX,
  };
}

/**
 * Draws a sculpted jewel-toned progress bar with chunky warm sepia-bark border,
 * recessed wood well, cream trailing drain fill, glossy highlight, and stepped ticks.
 */
export function drawBeveledBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  ratio: number,
  options: BeveledBarOptions,
): void {
  const px = Math.floor(x);
  const py = Math.floor(y);
  const pw = Math.max(10, Math.floor(w));
  const ph = Math.max(6, Math.floor(h));
  const clamped = clamp01(ratio);
  const borderColor = options.borderColor ?? UI_PALETTE.inkOutline;
  const bgColor = options.bgColor ?? UI_PALETTE.woodWell;

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  const borderW = ph >= 14 ? 3 : 2;
  ctx.fillStyle = borderColor;
  if (ph >= 14 && pw >= 20) {
    ctx.fillRect(px + 2, py, pw - 4, ph);
    ctx.fillRect(px, py + 2, pw, ph - 4);
  } else {
    ctx.fillRect(px, py, pw, ph);
  }

  const hasFrame = Boolean(options.frameColor) && ph >= 14 && pw >= 20;
  if (hasFrame && options.frameColor) {
    ctx.fillStyle = options.frameColor;
    ctx.fillRect(px + 2, py + 2, pw - 4, ph - 4);
  }

  const inset = hasFrame ? borderW + 1 : borderW;
  const ix = px + inset;
  const iy = py + inset;
  const iw = Math.max(2, pw - inset * 2);
  const ih = Math.max(2, ph - inset * 2);

  ctx.fillStyle = bgColor;
  ctx.fillRect(ix, iy, iw, ih);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.fillRect(ix, iy, iw, Math.min(2, ih));

  if (options.trailRatio !== undefined) {
    const clampedTrail = clamp01(options.trailRatio);
    if (clampedTrail > clamped) {
      const trailW = Math.round(iw * clampedTrail);
      if (trailW > 0) {
        ctx.fillStyle = options.trailColor ?? UI_PALETTE.hpTrail;
        ctx.fillRect(ix, iy, trailW, ih);
        ctx.fillStyle = '#fffdf4';
        ctx.fillRect(ix, iy, trailW, Math.max(1, Math.min(2, ih)));
      }
    }
  }

  const fillW = Math.round(iw * clamped);
  if (fillW > 0) {
    ctx.fillStyle = options.fillColor;
    ctx.fillRect(ix, iy, fillW, ih);

    const hiH = ih >= 12 ? 3 : ih >= 6 ? 2 : 1;
    ctx.fillStyle = options.highlightColor;
    ctx.fillRect(ix, iy, fillW, hiH);

    if (ih >= 10 && fillW >= 8) {
      ctx.fillStyle = 'rgba(255, 253, 244, 0.6)';
      ctx.fillRect(ix + 2, iy + 1, Math.max(2, fillW - 4), 1);
    }

    const loH = ih >= 12 ? 3 : ih >= 6 ? 2 : 1;
    ctx.fillStyle = options.shadowColor;
    ctx.fillRect(ix, iy + ih - loH, fillW, loH);

    if (clamped < 0.995 && fillW >= 3) {
      ctx.fillStyle = 'rgba(255, 253, 244, 0.72)';
      ctx.fillRect(ix + fillW - 2, iy, 2, ih);
    }
  }

  if (options.segments && options.segments > 1 && iw >= options.segments * 8) {
    ctx.fillStyle = 'rgba(43, 27, 18, 0.55)';
    for (let s = 1; s < options.segments; s++) {
      const sx = ix + Math.floor((iw * s) / options.segments);
      ctx.fillRect(sx, iy, 2, ih);
    }
  }

  if (options.pulseAlpha && options.pulseAlpha > 0.01) {
    ctx.save();
    ctx.globalAlpha *= clamp01(options.pulseAlpha);
    ctx.fillStyle = '#fffdf4';
    ctx.fillRect(ix, iy, iw, ih);
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Draws a chunky 16-bit carved-ivory keyboard keycap with 3px bottom skirt and dark sepia ink.
 */
export function drawKeycap(
  ctx: CanvasRenderingContext2D,
  label: string,
  x: number,
  y: number,
  options: KeycapOptions = {},
): number {
  const size = options.size ?? 'sm';
  const align = options.align ?? 'left';
  const textColor = options.textColor ?? UI_PALETTE.inkSepia;
  const fontSize = size === 'md' ? 11 : 9;
  const padX = size === 'md' ? 8 : 6;
  const h = size === 'md' ? 24 : 20;
  const font = `${fontSize}px ${UI_FONTS.title}`;

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.font = font;
  const measured = ctx.measureText ? ctx.measureText(label).width : 0;
  const fallbackTextW = label.length * (fontSize * 0.85);
  const textW = Math.max(measured, fallbackTextW);
  const w = Math.max(h + 2, Math.ceil(textW) + padX * 2);

  let px = Math.floor(x);
  if (align === 'center') {
    px = Math.floor(x - w / 2);
  } else if (align === 'right') {
    px = Math.floor(x - w);
  }
  const py = Math.floor(y);

  ctx.fillStyle = UI_PALETTE.inkOutline;
  ctx.fillRect(px + 2, py, w - 4, h);
  ctx.fillRect(px, py + 2, w, h - 4);

  ctx.fillStyle = UI_PALETTE.parchmentShadow;
  ctx.fillRect(px + 2, py + h - 5, w - 4, 3);
  if (options.accentColor) {
    ctx.fillStyle = options.accentColor;
    ctx.fillRect(px + 3, py + h - 4, w - 6, 2);
  }

  const faceH = h - 5;
  ctx.fillStyle = UI_PALETTE.parchmentBg;
  ctx.fillRect(px + 2, py + 2, w - 4, faceH);

  ctx.fillStyle = '#fffdf4';
  ctx.fillRect(px + 2, py + 2, w - 4, 2);
  ctx.fillRect(px + 2, py + 2, 2, faceH);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const labelY = Math.floor(py + 2 + faceH / 2 + 1);
  ctx.fillStyle = textColor;
  ctx.fillText(label, px + Math.floor(w / 2), labelY);

  ctx.restore();
  return w;
}

/**
 * Draws a slim, airy Aged-Parchment Scroll Ribbon centered at (cx, y) with carved oak rollers.
 */
export function drawScrollBanner(
  ctx: CanvasRenderingContext2D,
  cx: number,
  y: number,
  w: number,
  h: number,
  accentColor: string = UI_PALETTE.groveEmerald,
): void {
  const pw = Math.max(120, Math.floor(w));
  const ph = Math.max(32, Math.floor(h));
  const left = Math.floor(cx - pw / 2);
  const top = Math.floor(y);

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  ctx.fillStyle = UI_PALETTE.inkOutline;
  ctx.fillRect(left, top, pw, ph);

  drawParchmentSurface(ctx, left + 3, top + 3, pw - 6, ph - 6, {
    seed: pw * 13 + ph * 7,
  });

  ctx.fillStyle = accentColor;
  ctx.fillRect(left + 12, top + 6, pw - 24, 2);
  ctx.fillRect(left + 12, top + ph - 8, pw - 24, 2);

  const drawRoller = (rx: number): void => {
    const rollerW = 12;
    const knobH = 5;
    ctx.fillStyle = UI_PALETTE.inkOutline;
    ctx.fillRect(rx + 2, top - knobH, rollerW - 4, ph + knobH * 2);
    ctx.fillStyle = UI_PALETTE.goldDark;
    ctx.fillRect(rx + 4, top - knobH + 2, rollerW - 8, ph + knobH * 2 - 4);
    ctx.fillStyle = UI_PALETTE.goldBright;
    ctx.fillRect(rx + 4, top - knobH + 2, 2, 2);

    ctx.fillStyle = UI_PALETTE.inkOutline;
    ctx.fillRect(rx, top - 2, rollerW, ph + 4);
    ctx.fillStyle = UI_PALETTE.woodMid;
    ctx.fillRect(rx + 2, top, rollerW - 4, ph);
    ctx.fillStyle = UI_PALETTE.woodLight;
    ctx.fillRect(rx + 2, top, 3, ph);
    ctx.fillStyle = UI_PALETTE.woodDark;
    ctx.fillRect(rx + rollerW - 4, top, 2, ph);

    ctx.fillStyle = UI_PALETTE.gold;
    ctx.fillRect(rx + 2, top + 4, rollerW - 4, 3);
    ctx.fillRect(rx + 2, top + ph - 7, rollerW - 4, 3);
  };

  drawRoller(left - 8);
  drawRoller(left + pw - 4);

  ctx.fillStyle = 'rgba(111, 85, 60, 0.24)';
  ctx.fillRect(left + 4, top + 3, 5, ph - 6);
  ctx.fillRect(left + pw - 9, top + 3, 5, ph - 6);

  ctx.restore();
}

// ============================================================================
// Handcrafted Multi-Tone Pixel Art Icons & 116x72 Field-Sketch Illustrations
// ============================================================================

const HEART_GRID = [
  '.oo...oo.',
  'oHHo.oRRo',
  'oHWWRRRRo',
  'oHRRRRRDo',
  '.oRRRRDo.',
  '..oRRDo..',
  '...oDo...',
  '....o....',
] as const;

const HEART_PALETTE: PixelPalette = {
  o: UI_PALETTE.inkOutline,
  W: '#fffdf4',
  H: UI_PALETTE.hpHi,
  R: UI_PALETTE.hpFill,
  D: UI_PALETTE.hpLo,
};

export function drawHeartIcon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale = 2,
): void {
  drawPixelMatrix(ctx, HEART_GRID, HEART_PALETTE, x, y, scale);
}

const MANA_GRID = [
  '...oo...',
  '..oWWo..',
  '.oHBBBo.',
  'oHWBBBDo',
  'oHBBBBDo',
  'oBBBBDD.',
  '.oBBDo..',
  '..oDo...',
  '...o....',
] as const;

const MANA_PALETTE: PixelPalette = {
  o: UI_PALETTE.inkOutline,
  W: '#e8f7ff',
  H: UI_PALETTE.mpHi,
  B: UI_PALETTE.mpFill,
  D: UI_PALETTE.mpLo,
};

export function drawManaIcon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale = 2,
): void {
  drawPixelMatrix(ctx, MANA_GRID, MANA_PALETTE, x, y, scale);
}

const DASH_WING_GRID = [
  'oo........',
  'oWWoo.....',
  '.oWWCCoo..',
  'o.oWWCCCo.',
  '.o..oCCCTo',
  '..o..oTTTo',
  '......ooo.',
  '..........',
] as const;

const DASH_WING_PALETTE: PixelPalette = {
  o: UI_PALETTE.inkOutline,
  W: '#fffdf4',
  C: UI_PALETTE.dashHi,
  T: UI_PALETTE.dashFill,
};

export function drawDashWingIcon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale = 2,
): void {
  drawPixelMatrix(ctx, DASH_WING_GRID, DASH_WING_PALETTE, x, y, scale);
}

const GEM_GRID = [
  '...ooo...',
  '..oHHHo..',
  '.oHWGGGo.',
  'oHGGGGDDo',
  'oGGGGDDDo',
  'oGGGDDDDo',
  '.oGDDDDo.',
  '..oDDDo..',
  '...ooo...',
] as const;

export function drawGemIcon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale = 2,
  color: string = UI_PALETTE.expGem,
): void {
  const palette: PixelPalette = {
    o: UI_PALETTE.inkOutline,
    W: '#fffdf4',
    H: color === UI_PALETTE.expGem ? UI_PALETTE.expGemHi : UI_PALETTE.goldBright,
    G: color,
    D: color === UI_PALETTE.expGem ? UI_PALETTE.expGemLo : UI_PALETTE.goldDark,
  };
  drawPixelMatrix(ctx, GEM_GRID, palette, x, y, scale);
}

const CROWN_GRID = [
  '.o...o...o.',
  'oYo.oWo.oYo',
  'oYYoYYYoYYo',
  'oYBYYRYYBYo',
  'oYYYYYYYYYo',
  'oDDDDDDDDDo',
  '.oYYYYYYYo.',
  '.ooooooooo.',
] as const;

const CROWN_PALETTE: PixelPalette = {
  o: UI_PALETTE.inkOutline,
  W: UI_PALETTE.goldBright,
  Y: UI_PALETTE.gold,
  D: UI_PALETTE.goldDark,
  R: UI_PALETTE.hpFill,
  B: UI_PALETTE.groveEmeraldHi,
};

export function drawCrownIcon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale = 2,
): void {
  drawPixelMatrix(ctx, CROWN_GRID, CROWN_PALETTE, x, y, scale);
}

const SKULL_GRID = [
  '..ooooooo..',
  '.oWWWWWSSo.',
  'oWWWWWWWSSo',
  'oWWooWooSSo',
  'oWWooWooSSo',
  'oWWWWWWWSSo',
  '.oWWWoWSSo.',
  '.oWSSSSSSo.',
  '..oWoWoWo..',
  '..oWoWoWo..',
  '..ooooooo..',
] as const;

const SKULL_PALETTE: PixelPalette = {
  o: UI_PALETTE.inkOutline,
  W: UI_PALETTE.parchmentLight,
  S: UI_PALETTE.parchmentShadow,
};

export function drawSkullIcon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale = 2,
): void {
  drawPixelMatrix(ctx, SKULL_GRID, SKULL_PALETTE, x, y, scale);
}

const CHEST_CLOSED_GRID = [
  '.oooooooo.',
  'oGHHHHHHGo',
  'oGBBBBBBG.',
  'oGGGYGGGG.',
  'oGBGYGBBGo',
  'oGBDDDDBGo',
  'oGDDDDDDGo',
  '.oooooooo.',
] as const;

const CHEST_OPEN_GRID = [
  '.oooooooo.',
  'oGYWWWWYGo',
  'oGYYYYYYGo',
  'oGGGGGGGGo',
  'oGBBBBBGGo',
  'oGBDDDDBGo',
  'oGDDDDDDGo',
  '.oooooooo.',
] as const;

const CHEST_PALETTE: PixelPalette = {
  o: UI_PALETTE.inkOutline,
  H: '#c98a4b',
  B: '#915426',
  D: '#5c3114',
  G: UI_PALETTE.goldMuted,
  Y: UI_PALETTE.gold,
  W: UI_PALETTE.goldBright,
};

export function drawChestMiniIcon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale = 2,
  opened = false,
): void {
  drawPixelMatrix(
    ctx,
    opened ? CHEST_OPEN_GRID : CHEST_CLOSED_GRID,
    CHEST_PALETTE,
    x,
    y,
    scale,
  );
}

const SHRINE_GRID = [
  '...ooo...',
  '..oCWCo..',
  '.oCCWCCo.',
  '..oCCCo..',
  '...ooo...',
  '..oSSSo..',
  '.oSHHHSo.',
  '.oSSCCSo.',
  '.oSSSSSo.',
  'oDDDDDDDo',
  'ooooooooo',
] as const;

export function drawShrineMiniIcon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale = 2,
  active = false,
): void {
  const palette: PixelPalette = {
    o: UI_PALETTE.inkOutline,
    W: active ? '#fffdf4' : '#e6f6ff',
    C: active ? UI_PALETTE.gold : '#80bed6',
    H: '#e6d8be',
    S: '#a18f76',
    D: '#635342',
  };
  drawPixelMatrix(ctx, SHRINE_GRID, palette, x, y, scale);
}

const SPEAKER_ON_GRID = [
  '....oo..w..',
  '...oSSo..w.',
  'oooSSSo.w.w',
  'oSSSSSo.w.w',
  'oSSSSSo.w.w',
  'oSSSSSo.w.w',
  'oooSSSo.w.w',
  '...oSSo..w.',
  '....oo..w..',
] as const;

const SPEAKER_MUTE_GRID = [
  '....oo.r..r',
  '...oSSo.rr.',
  'oooSSSo.rr.',
  'oSSSSSor..r',
  'oSSSSSo.rr.',
  'oSSSSSor..r',
  'oooSSSo....',
  '...oSSo....',
  '....oo.....',
] as const;

const SPEAKER_PALETTE: PixelPalette = {
  o: UI_PALETTE.inkOutline,
  S: UI_PALETTE.parchmentLight,
  w: UI_PALETTE.groveEmeraldHi,
  r: UI_PALETTE.hpFill,
};

export function drawSpeakerIcon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale = 2,
  muted = false,
): void {
  drawPixelMatrix(
    ctx,
    muted ? SPEAKER_MUTE_GRID : SPEAKER_ON_GRID,
    SPEAKER_PALETTE,
    x,
    y,
    scale,
  );
}

/**
 * Handcrafted 13x13 pixel-art Hunter's Recurve Bow (carved golden-oak bow limbs,
 * taut ivory string, and nocked emerald-fletched steel arrow pointing upper-right).
 */
const BOW_ICON_GRID = [
  '..ooo.....ooo',
  '.oGYooo..oWWo',
  '.oI.oHLooWSWo',
  '..oI..oHLWLo.',
  '...oI..oGLDo.',
  '....oI.oLLDo.',
  '....oLoI.oLDo',
  '...oLo..oIoDo',
  '.ooLo....oIGo',
  'oEELo....oGYo',
  'oWEo......ooo',
  '.oo..........',
  '.............',
] as const;

const BOW_ICON_PALETTE: PixelPalette = {
  o: UI_PALETTE.inkOutline,
  G: UI_PALETTE.gold,
  Y: UI_PALETTE.goldBright,
  H: '#c9884c',
  L: '#96572b',
  D: '#5e3116',
  I: '#f5ebd1',
  W: '#fffdf4',
  S: '#b5bec9',
  E: UI_PALETTE.groveEmeraldHi,
};

export function drawBowIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale = 3,
): void {
  drawPixelMatrixCentered(ctx, BOW_ICON_GRID, BOW_ICON_PALETTE, cx, cy, scale);
}

/**
 * Draws a compact crisp 7x12 pixel arrow pip for the 6-arrow quiver HUD display.
 */
export function drawArrowPip(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  filled: boolean,
  highlight = false,
): void {
  const px = Math.floor(x);
  const py = Math.floor(y);

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  if (!filled) {
    // Empty quiver slot silhouette (subtle recessed notch — crisp at a glance)
    ctx.fillStyle = 'rgba(43, 27, 18, 0.72)';
    ctx.fillRect(px + 2, py, 3, 2);
    ctx.fillRect(px + 1, py + 2, 5, 2);
    ctx.fillRect(px + 2, py + 4, 3, 6);
    ctx.fillRect(px, py + 9, 7, 3);
    ctx.fillStyle = 'rgba(130, 108, 82, 0.45)';
    ctx.fillRect(px + 3, py + 2, 1, 7);
    ctx.fillRect(px + 1, py + 10, 5, 1);
    ctx.restore();
    return;
  }

  // Dark sepia-bark pixel outline
  ctx.fillStyle = UI_PALETTE.inkOutline;
  ctx.fillRect(px + 2, py - 1, 3, 3);
  ctx.fillRect(px, py + 1, 7, 4);
  ctx.fillRect(px + 1, py + 4, 5, 6);
  ctx.fillRect(px, py + 8, 7, 4);

  // Arrowhead tip (blazing gold during Power Shot flash, bright steel normally)
  ctx.fillStyle = highlight ? UI_PALETTE.goldBright : '#fffdf4';
  ctx.fillRect(px + 3, py, 1, 2);
  ctx.fillStyle = highlight ? UI_PALETTE.gold : '#cbd5e1';
  ctx.fillRect(px + 1, py + 2, 5, 2);

  // Warm oak shaft
  ctx.fillStyle = highlight ? UI_PALETTE.goldBright : '#c9884c';
  ctx.fillRect(px + 2, py + 4, 2, 6);
  ctx.fillStyle = highlight ? UI_PALETTE.gold : '#7a4520';
  ctx.fillRect(px + 4, py + 4, 1, 6);

  // Forked emerald-jade fletching wings (gold when highlighted)
  ctx.fillStyle = highlight ? UI_PALETTE.goldBright : UI_PALETTE.groveEmeraldHi;
  ctx.fillRect(px + 1, py + 9, 2, 2);
  ctx.fillRect(px + 4, py + 9, 2, 2);

  ctx.restore();
}

const SWORD_EMBLEM_GRID = [
  '........ooo',
  '.......oWWo',
  '......oWSWo',
  '.....oWSSo.',
  '....oWSSo..',
  '..ooWSSo...',
  '.oGGSSo....',
  '..oGGo.....',
  '.oBGoG.....',
  'oGBo.......',
  'ooo........',
] as const;

const SWORD_EMBLEM_PALETTE: PixelPalette = {
  o: UI_PALETTE.inkOutline,
  W: '#fffdf4',
  S: '#b5bec9',
  G: UI_PALETTE.gold,
  B: UI_PALETTE.goldDark,
};

const MAGIC_STAFF_GRID = [
  '.......o.Y..',
  '......oWo...',
  '.....oCWCoo.',
  '....oCCWBCo.',
  '....oCBGGBo.',
  '....ooGGGo..',
  '....oLGGo...',
  '...oLDo.....',
  '..oLDo......',
  '.oLDo.......',
  'oGDo........',
  'ooo.........',
] as const;

const MAGIC_STAFF_PALETTE: PixelPalette = {
  o: UI_PALETTE.inkOutline,
  W: '#fffdf4',
  Y: UI_PALETTE.goldBright,
  C: UI_PALETTE.mpHi,
  B: UI_PALETTE.mpFill,
  G: UI_PALETTE.gold,
  L: '#9a6035',
  D: '#593318',
};

const BOOT_EMBLEM_GRID = [
  'oo..........',
  'oWWoo.oooo..',
  '.oWWCooHHLo.',
  'c.oWSWoLLDo.',
  '..cooWoLGBo.',
  '.....oLLLDo.',
  '....oLLLDDo.',
  '....oLLLLDDo',
  '...oLLLLLLDo',
  '...oDDDDDDDo',
  '...ooooooooo',
  '............',
] as const;

const BOOT_EMBLEM_PALETTE: PixelPalette = {
  o: UI_PALETTE.inkOutline,
  W: '#ffffff',
  S: '#d6eaf2',
  C: UI_PALETTE.mpHi,
  c: UI_PALETTE.dashFill,
  H: '#d48d4e',
  L: '#9c5627',
  D: '#5c2d12',
  G: UI_PALETTE.gold,
  B: UI_PALETTE.goldDark,
};

export function drawStatEmblem(
  ctx: CanvasRenderingContext2D,
  stat: StatName,
  cx: number,
  cy: number,
  scale = 3,
): void {
  switch (stat) {
    case 'health':
      drawPixelMatrixCentered(ctx, HEART_GRID, HEART_PALETTE, cx, cy, scale);
      break;
    case 'energy':
      drawPixelMatrixCentered(ctx, MANA_GRID, MANA_PALETTE, cx, cy, scale);
      break;
    case 'attack':
      drawPixelMatrixCentered(
        ctx,
        SWORD_EMBLEM_GRID,
        SWORD_EMBLEM_PALETTE,
        cx,
        cy,
        scale,
      );
      break;
    case 'magic':
      drawPixelMatrixCentered(
        ctx,
        MAGIC_STAFF_GRID,
        MAGIC_STAFF_PALETTE,
        cx,
        cy,
        scale,
      );
      break;
    case 'speed':
      drawPixelMatrixCentered(
        ctx,
        BOOT_EMBLEM_GRID,
        BOOT_EMBLEM_PALETTE,
        cx,
        cy,
        scale,
      );
      break;
  }
}

const FROST_ICON_GRID = [
  '......o......',
  '....o.W.o....',
  '..o.C.W.C.o..',
  '...oCCWCCo...',
  '.oC..CWC..Co.',
  '..oCCWWWCCo..',
  'oWWWWWWWWWWWo',
  '..oCCWWWCCo..',
  '.oC..CWC..Co.',
  '...oCCWCCo...',
  '..o.C.W.C.o..',
  '....o.W.o....',
  '......o......',
] as const;

const FROST_ICON_PALETTE: PixelPalette = {
  o: '#164566',
  C: UI_PALETTE.mpHi,
  W: '#f0fbff',
};

const THUNDER_ICON_GRID = [
  '......oooo...',
  '.....oYYWo...',
  '....oYYWWo...',
  '...oYYWWo....',
  '..oYYWWoooo..',
  '.oYYWWWWYYYo.',
  'oYYYYYYYYYo..',
  '..ooooYYYo...',
  '.....oYWo....',
  '....oYWo..c..',
  '...oYWo......',
  '..oYo........',
  '..oo.........',
] as const;

const THUNDER_ICON_PALETTE: PixelPalette = {
  o: UI_PALETTE.inkOutline,
  Y: UI_PALETTE.gold,
  W: '#fffdf0',
  c: UI_PALETTE.mpHi,
};

export function drawMagicPixelIcon(
  ctx: CanvasRenderingContext2D,
  magic: 'frost' | 'thunder',
  cx: number,
  cy: number,
  scale = 3,
): void {
  if (magic === 'frost') {
    drawPixelMatrixCentered(
      ctx,
      FROST_ICON_GRID,
      FROST_ICON_PALETTE,
      cx,
      cy,
      scale,
    );
  } else {
    drawPixelMatrixCentered(
      ctx,
      THUNDER_ICON_GRID,
      THUNDER_ICON_PALETTE,
      cx,
      cy,
      scale,
    );
  }
}

const RELIC_GRIDS: Readonly<
  Record<RelicId, { grid: readonly string[]; palette: PixelPalette }>
> = {
  vampire_fang: {
    grid: [
      '..oooo......',
      '.oWWWWo.....',
      '.oWWWSSo....',
      '..oWWWSSo...',
      '...oWWSSo...',
      '...oWWRRSo..',
      '....oWRRRo..',
      '.....oRRRo..',
      '......oRDo..',
      '.......oDo..',
      '........o...',
      '............',
    ],
    palette: {
      o: UI_PALETTE.inkOutline,
      W: '#fffdf4',
      S: '#d6cbb8',
      R: UI_PALETTE.hpFill,
      D: UI_PALETTE.hpLo,
    },
  },
  thunder_charm: {
    grid: [
      '....oooo....',
      '..ooYYYYoo..',
      '.oYDBBBBDYo.',
      '.oYBWWBBBYo.',
      'oYBBWWBBBBYo',
      'oYBBWWWWBBYo',
      'oYBBBBWWBBYo',
      'oYBBBWWBBBYo',
      '.oYBWWBBBYo.',
      '.oYDBBBBDYo.',
      '..ooYYYYoo..',
      '....oooo....',
    ],
    palette: {
      o: UI_PALETTE.inkOutline,
      Y: UI_PALETTE.gold,
      D: UI_PALETTE.goldDark,
      B: '#1d4a75',
      W: '#fff8c9',
    },
  },
  wind_boots: {
    grid: BOOT_EMBLEM_GRID,
    palette: {
      o: UI_PALETTE.inkOutline,
      W: '#fffdf4',
      S: UI_PALETTE.dashHi,
      C: UI_PALETTE.dashHi,
      c: UI_PALETTE.dashFill,
      H: UI_PALETTE.groveEmeraldHi,
      L: UI_PALETTE.groveEmerald,
      D: UI_PALETTE.groveEmeraldLo,
      G: UI_PALETTE.gold,
      B: UI_PALETTE.goldDark,
    },
  },
  flame_ring: {
    grid: [
      '.....oo.....',
      '....oORo....',
      '...oOYYOo...',
      '...oYWWYo...',
      '..ooOYYOoo..',
      '.oGGooooGGo.',
      'oGYYo..oYYGo',
      'oGYo....oYGo',
      'oGDo....oDGo',
      '.oGDo..oDGo.',
      '..ooGGGGo...',
      '....oooo....',
    ],
    palette: {
      o: UI_PALETTE.inkOutline,
      R: UI_PALETTE.hpFill,
      O: UI_PALETTE.amber,
      Y: UI_PALETTE.gold,
      W: '#fffdf0',
      G: UI_PALETTE.goldMuted,
      D: UI_PALETTE.goldDark,
    },
  },
  arcane_pendant: {
    grid: [
      '...oo..oo...',
      '..oGooooGo..',
      '...oGGGGoo..',
      '....oYYo....',
      '...oVWWVo...',
      '..oVWWVVVo..',
      '..oVVVVVDo..',
      '..oVVVVDDo..',
      '...oVVDDDo..',
      '....oDDDo...',
      '.....oDo....',
      '......o.....',
    ],
    palette: {
      o: UI_PALETTE.inkOutline,
      G: UI_PALETTE.goldMuted,
      Y: UI_PALETTE.gold,
      W: '#e8f7ff',
      V: UI_PALETTE.mpFill,
      D: UI_PALETTE.mpLo,
    },
  },
  crit_emblem: {
    grid: [
      '.....oo.....',
      '....oWWo....',
      '....oYYo....',
      '..ooYYYYoo..',
      '.oYYRRRRYYo.',
      'oWWYRRRRRWWo',
      'oWWYRRRRRWWo',
      '.oYYRRRRYYo.',
      '..ooYYYYoo..',
      '....oYYo....',
      '....oDDo....',
      '.....oo.....',
    ],
    palette: {
      o: UI_PALETTE.inkOutline,
      W: UI_PALETTE.goldBright,
      Y: UI_PALETTE.gold,
      D: UI_PALETTE.goldDark,
      R: UI_PALETTE.hpFill,
    },
  },
};

export function drawRelicPixelIcon(
  ctx: CanvasRenderingContext2D,
  relic: RelicId,
  cx: number,
  cy: number,
  scale = 2,
): void {
  const entry = RELIC_GRIDS[relic];
  drawPixelMatrixCentered(ctx, entry.grid, entry.palette, cx, cy, scale);
}

// Detailed 10x12 pixel adventurer sprite used inside 116x72 Field Journal Combat Art sketches
const SKETCH_HERO_GRID = [
  '...oooo...',
  '..oGGGGoo.',
  '.oGGFFGGo.',
  '.oGFFoFFo.',
  '..oGGGGoo.',
  '.oGGBBGGo.',
  'oGGGGGGGGo',
  'oGGBYYBGGo',
  '.oGGGGGGoo',
  '..oLLoLLo.',
  '..oDDoDDo.',
  '..ooo.ooo.',
] as const;

const SKETCH_HERO_PALETTE: PixelPalette = {
  o: UI_PALETTE.inkOutline,
  G: UI_PALETTE.groveEmerald,
  F: '#f4c89b',
  B: UI_PALETTE.woodMid,
  Y: UI_PALETTE.gold,
  L: '#8a522a',
  D: UI_PALETTE.woodDark,
};

/**
 * Renders bold, richly detailed 116x72 hand-drawn 16-bit pixel field-sketch illustrations
 * on a 2px pixel grid for the Field Journal right page (`dodge`, `spin`, `parry`).
 */
export function drawCombatArtSketch(
  ctx: CanvasRenderingContext2D,
  kind: CombatArtSketchKind,
  cx: number,
  cy: number,
): void {
  const w = 116;
  const h = 72;
  const left = Math.floor(cx - w / 2);
  const top = Math.floor(cy - h / 2);
  const midY = Math.floor(top + h / 2);

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  // Soft warm parchment field-sketch vignette with subtle sepia corner ink brackets (zero harsh box!)
  drawParchmentSurface(ctx, left, top, w, h, {
    seed: kind === 'dodge' ? 101 : kind === 'spin' ? 202 : 303,
    insetShadow: true,
  });

  // Delicate ink field-sketch corner brackets
  ctx.fillStyle = UI_PALETTE.parchmentShadow;
  ctx.fillRect(left, top, 10, 2);
  ctx.fillRect(left, top, 2, 10);
  ctx.fillRect(left + w - 10, top, 10, 2);
  ctx.fillRect(left + w - 2, top, 2, 10);
  ctx.fillRect(left, top + h - 2, 10, 2);
  ctx.fillRect(left, top + h - 10, 2, 10);
  ctx.fillRect(left + w - 10, top + h - 2, 10, 2);
  ctx.fillRect(left + w - 2, top + h - 10, 2, 10);

  // Faint ground horizon sketch line
  ctx.fillStyle = 'rgba(111, 85, 60, 0.22)';
  ctx.fillRect(left + 10, top + h - 14, w - 20, 2);

  const drawGhostHero = (gx: number, gy: number, tint: string, alpha: number): void => {
    const ghostPalette: PixelPalette = {
      o: tint,
      G: tint,
      F: tint,
      B: tint,
      Y: tint,
      L: tint,
      D: tint,
    };
    ctx.save();
    ctx.globalAlpha = alpha;
    drawPixelMatrixCentered(ctx, SKETCH_HERO_GRID, ghostPalette, gx, gy, 2);
    ctx.restore();
  };

  if (kind === 'dodge') {
    // Sweeping coral-crimson enemy threat crescent on left
    drawPixelArc(ctx, left + 22, midY + 2, 24, -1.05, 1.05, UI_PALETTE.hpFill, 2, 3);
    drawPixelArc(ctx, left + 22, midY + 2, 18, -0.85, 0.85, UI_PALETTE.hpHi, 2, 1);

    // 3 stepped cerulean-jade dash afterimages lunging right through the slash
    drawGhostHero(left + 38, midY + 4, UI_PALETTE.dashLo, 0.28);
    drawGhostHero(left + 54, midY + 4, UI_PALETTE.dashFill, 0.5);
    drawGhostHero(left + 70, midY + 4, UI_PALETTE.dashHi, 0.72);

    // Crisp horizontal wind speed-streaks
    drawPixelLine(ctx, left + 26, top + 20, left + 74, top + 20, UI_PALETTE.dashHi, 2);
    drawPixelLine(ctx, left + 34, top + 50, left + 78, top + 50, UI_PALETTE.dashFill, 2);
    drawPixelLine(ctx, left + 42, top + 34, left + 66, top + 34, '#fffdf4', 2);

    // Solid detailed Hero emerging clear on the right + sword tucked ready
    drawPixelMatrixCentered(ctx, SKETCH_HERO_GRID, SKETCH_HERO_PALETTE, left + 90, midY + 2, 2);

    // Radiant golden "!" Perfect Dodge glint above Hero
    const sx = left + 96;
    const sy = top + 10;
    ctx.fillStyle = UI_PALETTE.inkOutline;
    ctx.fillRect(sx - 2, sy - 2, 8, 12);
    ctx.fillRect(sx - 2, sy + 11, 8, 6);
    ctx.fillStyle = UI_PALETTE.goldBright;
    ctx.fillRect(sx, sy, 4, 8);
    ctx.fillRect(sx, sy + 13, 4, 2);
  } else if (kind === 'spin') {
    // Blazing 360° golden whirlwind blade ring around centered Hero
    drawPixelArc(ctx, cx, midY + 2, 28, 0.15, Math.PI * 1.92, UI_PALETTE.goldDark, 2, 2);
    drawPixelArc(ctx, cx, midY + 2, 26, 0.2, Math.PI * 1.85, UI_PALETTE.gold, 2, 3);
    drawPixelArc(ctx, cx, midY + 2, 20, 0.55, Math.PI * 1.7, '#fffdf4', 2, 2);
    drawPixelArc(ctx, cx, midY + 2, 16, -0.4, Math.PI * 0.9, UI_PALETTE.goldBright, 2, 1);

    // Centered Hero spinning dynamically with extended gleaming blade
    drawPixelMatrixCentered(ctx, SKETCH_HERO_GRID, SKETCH_HERO_PALETTE, cx, midY + 2, 2);
    drawPixelLine(ctx, cx + 10, midY, cx + 28, midY - 6, UI_PALETTE.inkOutline, 4);
    drawPixelLine(ctx, cx + 10, midY, cx + 28, midY - 6, '#fffdf4', 2);

    // Flying pixel sparks & diamond slash motes around perimeter
    const sparks: ReadonlyArray<readonly [number, number, string]> = [
      [left + 16, top + 14, UI_PALETTE.goldBright],
      [left + 98, top + 12, UI_PALETTE.gold],
      [left + 14, top + 54, UI_PALETTE.amber],
      [left + 96, top + 52, UI_PALETTE.goldBright],
      [left + 28, top + 10, UI_PALETTE.groveEmeraldHi],
      [left + 86, top + 58, UI_PALETTE.amber],
    ];
    for (const [sx, sy, color] of sparks) {
      ctx.fillStyle = color;
      ctx.fillRect(sx - 2, sy, 6, 2);
      ctx.fillRect(sx, sy - 2, 2, 6);
    }
  } else {
    // Blade Parry: incoming dark-violet ink orb from left blasted back as a golden comet!
    // Incoming dark trail & violet orb edge
    drawPixelLine(ctx, left + 8, midY + 8, left + 40, midY + 4, UI_PALETTE.violet, 2);
    drawPixelLine(ctx, left + 12, midY + 12, left + 36, midY + 8, UI_PALETTE.inkMuted, 2);
    drawPixelCircle(ctx, left + 44, midY + 2, 8, UI_PALETTE.inkOutline, 2, true);
    drawPixelCircle(ctx, left + 44, midY + 2, 6, UI_PALETTE.gold, 2, true);
    drawPixelCircle(ctx, left + 44, midY + 2, 3, '#fffdf4', 2, true);

    // Reversed golden counter-comet blasting back upper-left with golden spark trail!
    drawPixelLine(ctx, left + 44, midY, left + 14, top + 14, UI_PALETTE.gold, 4);
    drawPixelLine(ctx, left + 44, midY, left + 14, top + 14, '#fffdf4', 2);
    ctx.fillStyle = UI_PALETTE.goldBright;
    ctx.fillRect(left + 10, top + 10, 6, 6);
    ctx.fillRect(left + 24, top + 24, 4, 4);

    // Hero on right holding angled gleaming steel-and-gold deflecting broadsword
    drawPixelMatrixCentered(ctx, SKETCH_HERO_GRID, SKETCH_HERO_PALETTE, left + 88, midY + 4, 2);
    drawPixelLine(ctx, left + 68, top + 12, left + 56, top + 54, UI_PALETTE.inkOutline, 6);
    drawPixelLine(ctx, left + 68, top + 12, left + 56, top + 54, '#fffdf4', 2);
    ctx.fillStyle = UI_PALETTE.gold;
    ctx.fillRect(left + 52, top + 46, 12, 4);

    // Bright 8-point antique-gold & white parry impact star burst!
    const ix = left + 54;
    const iy = midY;
    drawPixelCircle(ctx, ix, iy, 12, UI_PALETTE.gold, 2, false);
    drawPixelLine(ctx, ix - 14, iy, ix + 14, iy, UI_PALETTE.goldBright, 2);
    drawPixelLine(ctx, ix, iy - 14, ix, iy + 14, UI_PALETTE.goldBright, 2);
    drawPixelLine(ctx, ix - 10, iy - 10, ix + 10, iy + 10, '#fffdf4', 2);
    drawPixelLine(ctx, ix - 10, iy + 10, ix + 10, iy - 10, '#fffdf4', 2);
  }

  ctx.restore();
}

/**
 * Draws an ornate crossed-blades & shimmering golden sacred-diamond pixel crest
 * using 100% stepped pixel geometry (zero smooth vector circles).
 */
export function drawTitleCrest(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  nowMs: number,
): void {
  const x = Math.floor(cx);
  const y = Math.floor(cy);
  const pulse = 0.65 + 0.35 * Math.sin(nowMs * 0.004);

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  ctx.save();
  ctx.globalAlpha = 0.16 * pulse;
  drawPixelCircle(ctx, x, y, 42, UI_PALETTE.gold, 4, true);
  ctx.globalAlpha = 0.3 * pulse;
  drawPixelDashedCircle(ctx, x, y, 48, UI_PALETTE.goldBright, 4, 16, nowMs * 0.0005);
  ctx.restore();

  for (let i = -24; i <= 24; i += 2) {
    ctx.fillStyle = UI_PALETTE.inkOutline;
    ctx.fillRect(x + i - 2, y + i - 2, 6, 6);
    ctx.fillStyle = Math.abs(i) > 15 ? UI_PALETTE.goldDark : '#c7ced6';
    ctx.fillRect(x + i - 1, y + i - 1, 4, 4);
    ctx.fillStyle = Math.abs(i) > 15 ? UI_PALETTE.gold : '#fffdf4';
    ctx.fillRect(x + i - 1, y + i - 1, 2, 2);

    ctx.fillStyle = UI_PALETTE.inkOutline;
    ctx.fillRect(x - i - 2, y + i - 2, 6, 6);
    ctx.fillStyle = Math.abs(i) > 15 ? UI_PALETTE.goldDark : '#c7ced6';
    ctx.fillRect(x - i - 1, y + i - 1, 4, 4);
    ctx.fillStyle = Math.abs(i) > 15 ? UI_PALETTE.gold : '#fffdf4';
    ctx.fillRect(x - i - 1, y + i - 1, 2, 2);
  }

  const guards: ReadonlyArray<readonly [number, number]> = [
    [x - 16, y + 14],
    [x + 12, y + 14],
  ];
  for (const [gx, gy] of guards) {
    ctx.fillStyle = UI_PALETTE.inkOutline;
    ctx.fillRect(gx - 2, gy - 2, 9, 7);
    ctx.fillStyle = UI_PALETTE.gold;
    ctx.fillRect(gx - 1, gy - 1, 7, 5);
    ctx.fillStyle = UI_PALETTE.goldBright;
    ctx.fillRect(gx, gy - 1, 5, 2);
  }

  const drawPixelTri = (tx: number, ty: number, halfBase: number, height: number): void => {
    for (let row = 0; row < height; row += 2) {
      const span = Math.max(2, Math.round(((row + 2) / height) * halfBase));
      ctx.fillStyle = UI_PALETTE.inkOutline;
      ctx.fillRect(tx - span - 2, ty + row - 1, span * 2 + 4, 4);
    }
    for (let row = 0; row < height; row += 2) {
      const span = Math.max(2, Math.round(((row + 2) / height) * halfBase));
      ctx.fillStyle =
        row < height * 0.4
          ? UI_PALETTE.goldBright
          : row > height * 0.78
            ? UI_PALETTE.goldDark
            : UI_PALETTE.gold;
      ctx.fillRect(tx - span, ty + row, span * 2, 2);
    }
  };

  drawPixelTri(x, y - 24, 14, 18);
  drawPixelTri(x - 14, y - 4, 14, 18);
  drawPixelTri(x + 14, y - 4, 14, 18);

  drawGemIcon(ctx, x - 9, y - 5, 2, UI_PALETTE.expGem);

  const sparkAngles = [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3];
  for (let i = 0; i < sparkAngles.length; i++) {
    const a = sparkAngles[i] + nowMs * 0.0016;
    const sx = Math.floor(x + Math.cos(a) * 38);
    const sy = Math.floor(y + Math.sin(a) * 20);
    const bright = 0.5 + 0.5 * Math.sin(nowMs * 0.008 + i * 2);
    ctx.globalAlpha = bright;
    ctx.fillStyle = UI_PALETTE.goldBright;
    ctx.fillRect(sx - 3, sy, 7, 2);
    ctx.fillRect(sx, sy - 3, 2, 7);
    ctx.fillStyle = '#fffdf4';
    ctx.fillRect(sx, sy, 2, 2);
  }

  ctx.restore();
}
