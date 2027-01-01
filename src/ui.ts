import {
  type AssetManager,
  type CombatSpriteKey,
  drawPixelRotatedSprite,
} from './assets';
import {
  BOW_MAX_ARROWS,
  HEIGHT,
  MAGIC_DATA,
  MAGIC_ORDER,
  RELIC_DEFINITIONS,
  TOTAL_CHESTS,
  TOTAL_SHRINES,
  UI_CJK_FONT_FAMILY,
  UI_FONT_FAMILY,
  UI_FONT_SIZE,
  WEAPON_DATA,
  WEAPON_ORDER,
  WIDTH,
} from './settings';
import {
  type BestRecord,
  type BossHudState,
  type DrawableImage,
  type MagicName,
  type MinimapMarker,
  type PlayerStats,
  Rect,
  type RelicId,
  type RunRank,
  type RunStats,
  type WeaponName,
} from './types';
import {
  type CombatArtSketchKind,
  drawArrowPip,
  drawBeveledBar,
  drawBodyText,
  drawBossEndCap,
  drawBowIcon,
  drawChestMiniIcon,
  drawCombatArtSketch,
  drawCrownIcon,
  drawDashWingIcon,
  drawGemIcon,
  drawHeartIcon,
  drawKeycap,
  drawLeatherJournal,
  drawMagicPixelIcon,
  drawManaIcon,
  drawOrnatePanel,
  drawParchmentSurface,
  drawPixelLine,
  drawPixelRoundel,
  drawPixelText,
  drawRelicPixelIcon,
  drawShrineMiniIcon,
  drawSkullIcon,
  drawSoftWell,
  drawSpeakerIcon,
  drawTitleCrest,
  UI_PALETTE,
} from './uiTheme';

const UI_FONT = `${UI_FONT_SIZE}px "${UI_FONT_FAMILY}", monospace`;
const FONT_9 = `9px "${UI_FONT_FAMILY}", monospace`;
const FONT_10 = `10px "${UI_FONT_FAMILY}", monospace`;
const FONT_11 = `11px "${UI_FONT_FAMILY}", monospace`;
const BOSS_TITLE_FONT = `11px "${UI_FONT_FAMILY}", "${UI_CJK_FONT_FAMILY}", monospace`;
const BOSS_CJK_TITLE_FONT = `12px "${UI_FONT_FAMILY}", "${UI_CJK_FONT_FAMILY}", monospace`;
const BOSS_PHASE_FONT = `12px "${UI_FONT_FAMILY}", "${UI_CJK_FONT_FAMILY}", monospace`;
const VICTORY_SUB_FONT = `12px "${UI_FONT_FAMILY}", "${UI_CJK_FONT_FAMILY}", monospace`;
const FONT_12 = `12px "${UI_FONT_FAMILY}", monospace`;
const FONT_13 = `13px "${UI_FONT_FAMILY}", monospace`;
const FONT_14 = `14px "${UI_FONT_FAMILY}", monospace`;
const FONT_15 = `15px "${UI_FONT_FAMILY}", monospace`;
const FONT_16 = `16px "${UI_FONT_FAMILY}", monospace`;
const FONT_20 = `20px "${UI_FONT_FAMILY}", monospace`;
const FONT_30 = `30px "${UI_FONT_FAMILY}", monospace`;
const FONT_36 = `36px "${UI_FONT_FAMILY}", monospace`;
const FONT_56 = `56px "${UI_FONT_FAMILY}", monospace`;

const RADAR_W = 148;
const RADAR_H = 128;
const RADAR_X = WIDTH - RADAR_W - 18;
const RADAR_Y = 20;

export type UIAssetProvider = Pick<AssetManager, 'getWeaponIcon' | 'getMagicIcon'> & {
  getCombatSprite?: (key: CombatSpriteKey) => DrawableImage | null;
};

export interface UIPlayerState {
  readonly stats: Readonly<PlayerStats>;
  readonly health: number;
  readonly energy: number;
  readonly exp: number;
  readonly weaponIndex: number;
  readonly magicIndex: number;
  readonly canSwitchWeapon: boolean;
  readonly canSwitchMagic: boolean;
  readonly weapon?: WeaponName;
  readonly magic?: MagicName;
  readonly empoweredCrit?: boolean;
  readonly arrows?: number;
  readonly maxArrows?: number;
  readonly isDrawingBow?: boolean;
  getDashCooldownRatio?(nowMs: number): number;
  getChargeRatio?(): number;
  getActiveRelics?(): readonly RelicId[];
  isFrenzyActive?(): boolean;
}

export type GridSource =
  | ReadonlyArray<boolean | number>
  | Uint8Array
  | ReadonlyArray<ReadonlyArray<boolean | number>>;

export interface MinimapData {
  readonly cols: number;
  readonly rows: number;
  /** Explored flags (flat row-major or 2D [row][col]): truthy = explored. */
  readonly explored: GridSource;
  /** Optional terrain type (0=ground, 1=water/boundary, 2=grass, 3=object/wall). */
  readonly terrain?: GridSource;
  readonly markers: readonly MinimapMarker[];
}

export interface HudContext {
  readonly nowMs?: number;
  readonly dashReadyRatio?: number;
  readonly chargeRatio?: number;
  readonly relics?: readonly RelicId[];
  readonly frenzyActive?: boolean;
  readonly frenzyRatio?: number;
  readonly empoweredCrit?: boolean;
  readonly shrinesActivated?: number;
  readonly totalShrines?: number;
  readonly chestsOpened?: number;
  readonly totalChests?: number;
  readonly ngPlusLevel?: number;
  readonly bossHud?: BossHudState | null;
  readonly showMinimap?: boolean;
  readonly minimap?: MinimapData | null;
  readonly combo?: number;
  readonly comboTimerRatio?: number;
  readonly expMultiplier?: number;
  readonly critBonus?: number;
  readonly isMuted?: boolean;
  readonly interactPrompt?: string | null;
  readonly playerPortrait?: DrawableImage | null;
  readonly canAffordUpgrade?: boolean;
  readonly arrows?: number;
  readonly maxArrows?: number;
  readonly bowDrawRatio?: number;
  readonly bowPowerWindow?: boolean;
  readonly offscreenBossAngle?: number | null;
}

export interface GameOverSummary {
  readonly kills?: number;
  readonly maxCombo?: number;
  readonly ngPlusLevel?: number;
}

const FRENZY_EMBLEM_GRID: readonly string[] = [
  '....oo....',
  '...oRRo...',
  '..oROORo..',
  '.oROYYORo.',
  'oROYYWYORo',
  'oRYYWWYYRo',
  'oROYYYYORo',
  '.oROOOORo.',
  '..oRRRRo..',
  '...oooo...',
];

const FRENZY_EMBLEM_PALETTE: Readonly<Record<string, string>> = {
  o: UI_PALETTE.inkOutline,
  R: UI_PALETTE.hpFill,
  O: UI_PALETTE.amber,
  Y: UI_PALETTE.gold,
  W: '#fffdf4',
};

// Handcrafted 10x9 Milk Frog Boss Mini-Emblems (rendered at 2x = 20x18)
const MILK_FROG_P1_EMBLEM_GRID: readonly string[] = [
  '...oooo...',
  '..oYhYYo..',
  '.oYhYYYYo.',
  'oYYoYYoYYo',
  'oYoYYYYoYo',
  'oYYwwwwYYo',
  'oYsmppmsYo',
  '.oYssssYo.',
  '..oooooo..',
];

const MILK_FROG_P1_EMBLEM_PALETTE: Readonly<Record<string, string>> = {
  o: '#2b1b12',
  Y: '#f6cb42',
  h: '#fff199',
  s: '#d19522',
  w: '#fff9e6',
  m: '#4a1b1d',
  p: '#e87882',
};

const MILK_FROG_P2_EMBLEM_GRID: readonly string[] = [
  '...oooo...',
  '.ooYhYYoo.',
  'oGggYYggGo',
  'ogpgYYgpgo',
  'oYYYYYYYYo',
  'oYYmmmmYYo',
  'oYssssssYo',
  '.oYssssYo.',
  '..oooooo..',
];

const MILK_FROG_P2_EMBLEM_PALETTE: Readonly<Record<string, string>> = {
  o: '#2b1b12',
  Y: '#e8b93a',
  h: '#fae078',
  s: '#bd841c',
  g: '#8cb874',
  G: '#c8ebb0',
  p: '#2b1b12',
  m: '#4a321e',
};

const MILK_FROG_P3_EMBLEM_GRID: readonly string[] = [
  '...oooo.S.',
  '..oRhRRoSa',
  '.oRhRRRRo.',
  'oRoRRRRoRo',
  'oRwoRRowRo',
  'oRRwwwwRRo',
  'oRsmmmmsRo',
  '.oRssssRo.',
  '..oooooo..',
];

const MILK_FROG_P3_EMBLEM_PALETTE: Readonly<Record<string, string>> = {
  o: '#291520',
  R: '#de2e3f',
  h: '#ff7a6b',
  s: '#9e1e34',
  w: '#faf2e1',
  m: '#4a101c',
  S: '#faf2e1',
  a: '#ff9b71',
};

function drawMilkFrogMiniEmblem(
  ctx: CanvasRenderingContext2D,
  phase: 1 | 2 | 3,
  x: number,
  y: number,
  scale = 2,
): void {
  if (phase === 3) {
    drawTinyGrid(ctx, MILK_FROG_P3_EMBLEM_GRID, MILK_FROG_P3_EMBLEM_PALETTE, x, y, scale);
  } else if (phase === 2) {
    drawTinyGrid(ctx, MILK_FROG_P2_EMBLEM_GRID, MILK_FROG_P2_EMBLEM_PALETTE, x, y, scale);
  } else {
    drawTinyGrid(ctx, MILK_FROG_P1_EMBLEM_GRID, MILK_FROG_P1_EMBLEM_PALETTE, x, y, scale);
  }
}

const RANK_COLORS: Readonly<Record<RunRank, string>> = {
  S: UI_PALETTE.gold,
  A: UI_PALETTE.groveEmeraldHi,
  B: UI_PALETTE.mpHi,
  C: UI_PALETTE.muted,
};

function getDrawableSize(image: DrawableImage): { width: number; height: number } {
  if (typeof HTMLImageElement !== 'undefined' && image instanceof HTMLImageElement) {
    return {
      width: image.naturalWidth || image.width,
      height: image.naturalHeight || image.height,
    };
  }
  return {
    width: image.width,
    height: image.height,
  };
}

function readGridCell(
  grid: GridSource,
  cols: number,
  row: number,
  col: number,
): number {
  if (grid.length === 0) {
    return 0;
  }
  const first = grid[0];
  if (Array.isArray(first)) {
    const rowData = (grid as ReadonlyArray<ReadonlyArray<boolean | number>>)[row];
    if (!rowData) {
      return 0;
    }
    return Number(rowData[col] ?? 0);
  }
  const flat = grid as ReadonlyArray<boolean | number> | Uint8Array;
  return Number(flat[row * cols + col] ?? 0);
}

function formatDuration(elapsedMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(elapsedMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(1, value));
}

function measureTextWidth(
  ctx: CanvasRenderingContext2D,
  text: string,
  font: string,
  approxCharWidth: number,
): number {
  ctx.save();
  ctx.font = font;
  const measured = ctx.measureText ? ctx.measureText(text).width : 0;
  ctx.restore();
  return Math.max(Math.ceil(measured), Math.ceil(text.length * approxCharWidth));
}

function drawTinyGrid(
  ctx: CanvasRenderingContext2D,
  grid: readonly string[],
  palette: Readonly<Record<string, string>>,
  x: number,
  y: number,
  scale: number,
): void {
  const ox = Math.floor(x);
  const oy = Math.floor(y);
  for (let r = 0; r < grid.length; r++) {
    const rowStr = grid[r];
    for (let c = 0; c < rowStr.length; c++) {
      const col = palette[rowStr[c]];
      if (!col) {
        continue;
      }
      ctx.fillStyle = col;
      ctx.fillRect(ox + c * scale, oy + r * scale, scale, scale);
    }
  }
}

/**
 * Draws a delicate faded-sepia horizontal journal divider rule with a tiny center diamond.
 */
function drawJournalRule(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
): void {
  const px = Math.floor(x);
  const py = Math.floor(y);
  const pw = Math.floor(w);
  const midX = px + Math.floor(pw / 2);
  ctx.fillStyle = '#cbb588';
  ctx.fillRect(px, py, pw, 2);
  ctx.fillStyle = '#b49a68';
  ctx.fillRect(midX - 3, py - 1, 6, 4);
  ctx.fillStyle = '#f8ecd0';
  ctx.fillRect(midX - 1, py, 2, 2);
}

/**
 * Paints a soft dark radial ground-shadow halo behind floating HUD medallions so they
 * never disappear against dark tree outlines or busy sunlit grass.
 */
function drawGroundHalo(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  alpha = 0.44,
): void {
  if (typeof ctx.createRadialGradient !== 'function') {
    return;
  }
  ctx.save();
  const grad = ctx.createRadialGradient(cx, cy, Math.floor(radius * 0.25), cx, cy, radius);
  grad.addColorStop(0, `rgba(20, 14, 10, ${alpha.toFixed(2)})`);
  grad.addColorStop(0.68, `rgba(20, 14, 10, ${(alpha * 0.48).toFixed(2)})`);
  grad.addColorStop(1, 'rgba(20, 14, 10, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(Math.floor(cx - radius), Math.floor(cy - radius), radius * 2, radius * 2);
  ctx.restore();
}

export class UI {
  private readonly weaponGraphics: readonly (DrawableImage | null)[];
  private readonly magicGraphics: readonly (DrawableImage | null)[];
  private readonly bowSprite: DrawableImage | null;
  private readonly arrowSprite: DrawableImage | null;

  // Smooth trailing damage-drain states & EXP flash
  private displayHpRatio = -1;
  private displayBossHpRatio = -1;
  private lastBossArchetype: string | null = null;
  private lastExp = -1;
  private expFlashFrames = 0;

  constructor(assets: UIAssetProvider) {
    this.weaponGraphics = WEAPON_ORDER.map((weapon) =>
      WEAPON_DATA[weapon].graphicKey ? assets.getWeaponIcon(weapon) : null,
    );
    this.magicGraphics = MAGIC_ORDER.map((magic) =>
      MAGIC_DATA[magic].graphicKey ? assets.getMagicIcon(magic) : null,
    );
    this.bowSprite =
      assets.getCombatSprite?.('bow2') ?? assets.getCombatSprite?.('bow') ?? null;
    this.arrowSprite =
      assets.getCombatSprite?.('arrow_gold') ?? assets.getCombatSprite?.('arrow') ?? null;
  }

  private drawBowMedallionIcon(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    scale = 3,
  ): void {
    if (this.bowSprite) {
      // bow2.png native orientation is DOWN (+PI/2); rotate by -3*PI/4 so recurve aims upper-right (-45°)
      drawPixelRotatedSprite(ctx, this.bowSprite, cx, cy, (-3 * Math.PI) / 4, scale);
      if (this.arrowSprite) {
        // arrow_gold.png native orientation is RIGHT (0 rad); rotate by -PI/4 to nock along -45°
        drawPixelRotatedSprite(ctx, this.arrowSprite, cx, cy, -Math.PI / 4, scale);
      }
      return;
    }
    drawBowIcon(ctx, cx, cy, scale);
  }

  private drawCenteredIcon(
    ctx: CanvasRenderingContext2D,
    icon: DrawableImage,
    boxRect: Rect,
    maxExtent?: number,
  ): void {
    const { width, height } = getDrawableSize(icon);
    let drawW = width;
    let drawH = height;
    if (maxExtent && (width > maxExtent || height > maxExtent)) {
      const scale = Math.min(maxExtent / width, maxExtent / height);
      drawW = Math.max(1, Math.floor(width * scale));
      drawH = Math.max(1, Math.floor(height * scale));
    }
    const drawX = Math.floor(boxRect.centerX - drawW / 2);
    const drawY = Math.floor(boxRect.centerY - drawH / 2);
    ctx.drawImage(icon, drawX, drawY, drawW, drawH);
  }

  /**
   * Unboxed Top-Left Vitals: Smooth 2px Hero Portrait Roundel + frameless equal-width
   * HP (184x20) & MP (184x16) bars + Winged Dash bar (116x10).
   */
  private drawHeroVitalsCluster(
    ctx: CanvasRenderingContext2D,
    player: UIPlayerState,
    hud: HudContext | undefined,
    nowMs: number,
  ): void {
    const hpRatio =
      player.stats.health > 0 ? clamp01(player.health / player.stats.health) : 0;
    const mpRatio =
      player.stats.energy > 0 ? clamp01(player.energy / player.stats.energy) : 0;
    const lowHp = hpRatio > 0 && hpRatio < 0.3;
    const frenzyActive = hud?.frenzyActive ?? player.isFrenzyActive?.() ?? false;

    if (this.displayHpRatio < 0 || hpRatio >= this.displayHpRatio) {
      this.displayHpRatio = hpRatio;
    } else {
      this.displayHpRatio += (hpRatio - this.displayHpRatio) * 0.08;
      if (this.displayHpRatio - hpRatio < 0.004) {
        this.displayHpRatio = hpRatio;
      }
    }

    const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.01);

    // 1. Smooth 2px Hero Portrait Roundel at (40, 40), r = 26
    const portraitCx = 40;
    const portraitCy = 40;
    const portraitR = 26;
    const portrait = hud?.playerPortrait ?? null;
    drawGroundHalo(ctx, portraitCx, portraitCy, 38, 0.34);

    drawPixelRoundel(ctx, portraitCx, portraitCy, portraitR, {
      fill: portrait ? '#c2e2ff' : '#1b2e24',
      highlight: portrait ? '#e4f3ff' : '#2d4a3a',
      shadow: portrait ? '#9cc8f2' : '#111e18',
      borderColor: lowHp
        ? UI_PALETTE.hpFill
        : frenzyActive
          ? UI_PALETTE.goldBright
          : UI_PALETTE.gold,
      inkColor: UI_PALETTE.inkOutline,
      pixelSize: 2,
    });

    const wellBox = 38;
    const wellRadius = Math.floor(wellBox / 2);
    const wellX = portraitCx - wellRadius;
    const wellY = portraitCy - wellRadius;
    if (portrait) {
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      if (
        typeof ctx.beginPath === 'function' &&
        typeof ctx.clip === 'function'
      ) {
        ctx.beginPath();
        if (typeof ctx.arc === 'function') {
          ctx.arc(portraitCx, portraitCy, wellRadius, 0, Math.PI * 2);
        } else if (typeof ctx.rect === 'function') {
          ctx.rect(wellX, wellY, wellBox, wellBox);
        }
        ctx.clip();
      }
      ctx.drawImage(portrait, wellX, wellY, wellBox, wellBox);
      if (lowHp) {
        ctx.globalAlpha = 0.16 + 0.16 * pulse;
        ctx.fillStyle = UI_PALETTE.hpFill;
        ctx.fillRect(wellX, wellY, wellBox, wellBox);
      }
      ctx.restore();
    } else {
      drawGemIcon(ctx, portraitCx - 9, portraitCy - 9, 2, UI_PALETTE.expGem);
      if (lowHp) {
        ctx.save();
        ctx.globalAlpha = 0.16 + 0.16 * pulse;
        ctx.fillStyle = UI_PALETTE.hpFill;
        ctx.fillRect(wellX, wellY, wellBox, wellBox);
        ctx.restore();
      }
    }

    // 2. Frameless Coral-Ruby HP Bar (x=72, y=14, w=184, h=20) with subtle soft shadow
    const barX = 72;
    const barW = 184;
    const hpBarY = 14;
    const hpBarH = 20;

    ctx.fillStyle = 'rgba(28, 18, 13, 0.32)';
    ctx.fillRect(barX + 2, hpBarY + 3, barW, hpBarH);
    drawBeveledBar(ctx, barX, hpBarY, barW, hpBarH, hpRatio, {
      fillColor: UI_PALETTE.hpFill,
      highlightColor: UI_PALETTE.hpHi,
      shadowColor: UI_PALETTE.hpLo,
      trailRatio: this.displayHpRatio,
      trailColor: UI_PALETTE.hpTrail,
      frameColor: lowHp ? UI_PALETTE.hpHi : undefined,
      segments: 4,
      pulseAlpha: lowHp ? 0.1 + 0.14 * pulse : 0,
    });
    drawHeartIcon(ctx, barX - 8, hpBarY + 2, 2);

    const hpText = `${Math.max(0, Math.ceil(player.health))}/${Math.round(player.stats.health)}`;
    drawPixelText(ctx, hpText, barX + barW - 7, hpBarY + 11, {
      font: FONT_10,
      color: lowHp && pulse > 0.6 ? '#fff0f0' : UI_PALETTE.ivory,
      outlineColor: UI_PALETTE.inkOutline,
      outlineWidth: 1,
      shadowOffset: 1,
      align: 'right',
      baseline: 'middle',
    });

    // 3. Frameless Equal-Width Cerulean MP Bar (x=72, y=37, w=184, h=16)
    const mpBarY = 37;
    const mpBarH = 16;

    ctx.fillStyle = 'rgba(28, 18, 13, 0.30)';
    ctx.fillRect(barX + 2, mpBarY + 3, barW, mpBarH);
    drawBeveledBar(ctx, barX, mpBarY, barW, mpBarH, mpRatio, {
      fillColor: UI_PALETTE.mpFill,
      highlightColor: UI_PALETTE.mpHi,
      shadowColor: UI_PALETTE.mpLo,
    });
    drawManaIcon(ctx, barX - 6, mpBarY - 1, 2);

    const mpText = `${Math.max(0, Math.floor(player.energy))}/${Math.round(player.stats.energy)}`;
    drawPixelText(ctx, mpText, barX + barW - 7, mpBarY + 9, {
      font: FONT_9,
      color: UI_PALETTE.ivory,
      outlineColor: UI_PALETTE.inkOutline,
      outlineWidth: 1,
      shadowOffset: 1,
      align: 'right',
      baseline: 'middle',
    });

    // 4. Labeled Jade Dash Stamina Bar (x=72, y=57, w=116, h=10) with Winged Chevron Cap
    const dashRatio =
      hud?.dashReadyRatio ?? player.getDashCooldownRatio?.(nowMs) ?? 1;
    const chargeRatio = hud?.chargeRatio ?? player.getChargeRatio?.() ?? 0;
    const empoweredCrit = hud?.empoweredCrit ?? player.empoweredCrit ?? false;
    const dashReady = clamp01(dashRatio) >= 0.999;

    const dashY = 57;
    const dashW = 116;
    const dashH = 10;

    ctx.fillStyle = 'rgba(28, 18, 13, 0.28)';
    ctx.fillRect(barX + 2, dashY + 2, dashW, dashH);
    drawBeveledBar(ctx, barX, dashY, dashW, dashH, dashRatio, {
      fillColor: UI_PALETTE.dashFill,
      highlightColor: UI_PALETTE.dashHi,
      shadowColor: UI_PALETTE.dashLo,
      pulseAlpha: dashReady && Math.sin(nowMs * 0.014) > 0.6 ? 0.35 : 0,
    });
    drawDashWingIcon(ctx, barX - 11, dashY - 2, 2);

    const bowDrawRatio = hud?.bowDrawRatio ?? 0;
    const bowPowerWindow = Boolean(hud?.bowPowerWindow);
    const activeCharge = Math.max(chargeRatio, bowDrawRatio);

    if (activeCharge > 0.05) {
      const clampedCharge = clamp01(activeCharge);
      const isBowDraw = bowDrawRatio >= chargeRatio && bowDrawRatio > 0.05;
      const flashReady = isBowDraw ? bowPowerWindow : clampedCharge >= 0.999;
      drawBeveledBar(ctx, barX + dashW + 6, dashY, 62, dashH, clampedCharge, {
        fillColor: flashReady ? UI_PALETTE.goldBright : UI_PALETTE.gold,
        highlightColor: '#fffdf4',
        shadowColor: UI_PALETTE.goldDark,
        pulseAlpha: flashReady ? 0.25 + 0.2 * pulse : 0,
      });
      if (flashReady) {
        drawPixelText(ctx, isBowDraw ? 'POWER!' : 'SPIN!', barX + dashW + 74, dashY + 5, {
          font: FONT_9,
          color: UI_PALETTE.goldBright,
          outlineColor: UI_PALETTE.inkOutline,
          outlineWidth: 2,
          shadowOffset: 1,
          baseline: 'middle',
        });
      }
    } else if (empoweredCrit) {
      drawPixelText(ctx, 'CRIT!', barX + dashW + 8, dashY + 5, {
        font: FONT_9,
        color: UI_PALETTE.goldBright,
        outlineColor: UI_PALETTE.inkOutline,
        outlineWidth: 2,
        shadowOffset: 1,
        baseline: 'middle',
      });
    }
  }

  /**
   * Open, unboxed Exploration Status Line: enlarged luminous Shrine Crystals (3) + golden
   * Chest icon & count over a soft ambient shadow + smooth 2px Relic roundel medallions!
   */
  private drawQuestAndRelicsRow(
    ctx: CanvasRenderingContext2D,
    player: UIPlayerState,
    hud: HudContext | undefined,
    nowMs: number,
  ): void {
    const rowY = 76;
    let cursorX = 16;

    const hasObjectiveInfo =
      hud !== undefined &&
      (hud.shrinesActivated !== undefined ||
        hud.chestsOpened !== undefined ||
        hud.bossHud?.active === true ||
        hud.bossHud?.defeated === true ||
        (hud.ngPlusLevel ?? 0) > 0);

    if (hasObjectiveInfo && hud) {
      const shrines = hud.shrinesActivated ?? 0;
      const totalShrines = hud.totalShrines ?? TOTAL_SHRINES;
      const chests = hud.chestsOpened ?? 0;
      const totalChests = hud.totalChests ?? TOTAL_CHESTS;
      const ngPlus = hud.ngPlusLevel ?? 0;

      if (hud.bossHud?.active && !hud.bossHud.defeated) {
        const pulse = Math.sin(nowMs * 0.012) > 0;
        const isMilkFrog = hud.bossHud.archetype === 'milk_frog';
        const isOverheat = isMilkFrog && hud.bossHud.phase === 3;
        const label = isMilkFrog ? 'FINAL BOSS' : 'BOSS AWAKENED';
        const ribbonW = measureTextWidth(ctx, label, FONT_10, 10) + 42;
        drawOrnatePanel(ctx, 14, rowY, ribbonW, 28, {
          variant: isMilkFrog ? (isOverheat ? 'crimson' : 'gold') : 'crimson',
          cornerRivets: false,
          notchCorners: true,
          alpha: 0.94,
          glowColor: isOverheat
            ? pulse
              ? '#ff3b30'
              : UI_PALETTE.goldBright
            : isMilkFrog
              ? pulse
                ? UI_PALETTE.goldBright
                : UI_PALETTE.gold
              : pulse
                ? UI_PALETTE.gold
                : undefined,
        });
        drawCrownIcon(ctx, 22, rowY + 6, 2);
        drawPixelText(ctx, label, 48, rowY + 15, {
          font: FONT_10,
          color: pulse ? '#fffdf4' : UI_PALETTE.goldBright,
          shadowOffset: 1,
          baseline: 'middle',
        });
        cursorX = 14 + ribbonW + 10;
      } else if (hud.bossHud?.defeated) {
        const label = 'GROVE LIBERATED';
        const ribbonW = measureTextWidth(ctx, label, FONT_10, 10) + 38;
        drawOrnatePanel(ctx, 14, rowY, ribbonW, 28, {
          variant: 'gold',
          cornerRivets: false,
          notchCorners: true,
          alpha: 0.94,
        });
        drawGemIcon(ctx, 22, rowY + 5, 2, UI_PALETTE.expGem);
        drawPixelText(ctx, label, 44, rowY + 15, {
          font: FONT_10,
          color: UI_PALETTE.goldBright,
          shadowOffset: 1,
          baseline: 'middle',
        });
        cursorX = 14 + ribbonW + 10;
      } else {
        // Soft open shadow strip — NO cramped dark box container!
        const chestLabel = `${chests}/${totalChests}`;
        const chestTextW = measureTextWidth(ctx, chestLabel, FONT_11, 11);
        const ngLabel = ngPlus > 0 ? `NG+${ngPlus}` : '';
        const ngW = ngLabel ? measureTextWidth(ctx, ngLabel, FONT_10, 10) + 12 : 0;
        const spanW = totalShrines * 23 + 12 + 24 + chestTextW + ngW + 8;

        ctx.fillStyle = 'rgba(26, 18, 12, 0.34)';
        ctx.fillRect(cursorX - 4, rowY + 2, spanW, 24);

        for (let i = 0; i < totalShrines; i++) {
          const lit = i < shrines;
          if (lit) {
            drawGroundHalo(ctx, cursorX + 9, rowY + 12, 16, 0.45);
          }
          drawShrineMiniIcon(ctx, cursorX, rowY + 2, 2, lit);
          cursorX += 23;
        }

        // Subtle brass dot separator
        ctx.fillStyle = UI_PALETTE.gold;
        ctx.fillRect(cursorX + 1, rowY + 12, 3, 3);
        cursorX += 10;

        drawChestMiniIcon(ctx, cursorX, rowY + 6, 2, chests >= totalChests);
        cursorX += 24;
        drawPixelText(ctx, chestLabel, cursorX, rowY + 14, {
          font: FONT_11,
          color: chests >= totalChests ? UI_PALETTE.goldBright : UI_PALETTE.ivory,
          outlineColor: UI_PALETTE.inkOutline,
          outlineWidth: 2,
          shadowOffset: 1,
          baseline: 'middle',
        });
        cursorX += chestTextW + 12;

        if (ngLabel) {
          drawPixelText(ctx, ngLabel, cursorX, rowY + 14, {
            font: FONT_10,
            color: UI_PALETTE.goldBright,
            outlineColor: UI_PALETTE.inkOutline,
            outlineWidth: 2,
            shadowOffset: 1,
            baseline: 'middle',
          });
          cursorX += ngW;
        }
      }
    }

    // Smooth 2px circular Relic Medallions beside the status line
    const relics = hud?.relics ?? player.getActiveRelics?.() ?? [];
    const frenzyActive = hud?.frenzyActive ?? player.isFrenzyActive?.() ?? false;
    const frenzyRatio = hud?.frenzyRatio ?? 1;
    const relicRadius = 15;
    const relicStep = 33;
    const relicCy = rowY + 14;

    if (relics.length > 0 || frenzyActive) {
      cursorX += 12;
    }

    for (const relicId of relics) {
      const def = RELIC_DEFINITIONS[relicId];
      if (!def) {
        continue;
      }
      drawPixelRoundel(ctx, cursorX, relicCy, relicRadius, {
        fill: UI_PALETTE.parchmentLight,
        highlight: '#fffdf4',
        shadow: UI_PALETTE.parchmentMid,
        borderColor: UI_PALETTE.gold,
        inkColor: UI_PALETTE.inkOutline,
        pixelSize: 2,
      });
      drawRelicPixelIcon(ctx, relicId, cursorX, relicCy, 2);
      cursorX += relicStep;
    }

    if (frenzyActive) {
      const pulse = Math.sin(nowMs * 0.018) > 0;
      drawPixelRoundel(ctx, cursorX, relicCy, relicRadius, {
        fill: '#2d100f',
        highlight: '#591c18',
        shadow: UI_PALETTE.inkOutline,
        borderColor: pulse ? UI_PALETTE.goldBright : UI_PALETTE.hpFill,
        inkColor: UI_PALETTE.inkOutline,
        pixelSize: 2,
      });
      if (frenzyRatio > 0) {
        const fillH = Math.round(18 * clamp01(frenzyRatio));
        ctx.fillStyle = 'rgba(232, 179, 57, 0.35)';
        ctx.fillRect(cursorX - 9, relicCy + 9 - fillH, 18, fillH);
      }
      drawTinyGrid(ctx, FRENZY_EMBLEM_GRID, FRENZY_EMBLEM_PALETTE, cursorX - 10, relicCy - 10, 2);
    }
  }

  /**
   * Ceremonial Winged Boss Health Bar: unified oak-brass header + commanding 16px-thick
   * Coral-Ruby HP fill flanked by sculpted stone-and-grove-vine end-caps (`drawBossEndCap`).
   */
  private drawBossBar(
    ctx: CanvasRenderingContext2D,
    boss: BossHudState,
    nowMs: number,
  ): void {
    if (!boss.active || boss.defeated) {
      this.displayBossHpRatio = -1;
      this.lastBossArchetype = null;
      return;
    }

    const isMilkFrog = boss.archetype === 'milk_frog';
    const isThreePhase = boss.maxPhase === 3 || isMilkFrog;
    const archetypeKey = boss.archetype ?? 'guardian';
    const ratio = boss.maxHealth > 0 ? clamp01(boss.health / boss.maxHealth) : 0;
    if (
      this.lastBossArchetype !== archetypeKey ||
      this.displayBossHpRatio < 0 ||
      ratio >= this.displayBossHpRatio
    ) {
      this.displayBossHpRatio = ratio;
      this.lastBossArchetype = archetypeKey;
    } else {
      this.displayBossHpRatio += (ratio - this.displayBossHpRatio) * 0.06;
      if (this.displayBossHpRatio - ratio < 0.003) {
        this.displayBossHpRatio = ratio;
      }
    }

    const barW = isThreePhase ? 560 : 500;
    const headerH = 26;
    const barH = 24; // 16px inner jewel fill + 4px top/bottom frame!
    const barX = Math.floor((WIDTH - barW) / 2);
    const headerY = 10;
    const barY = headerY + headerH - 2;
    const isPhase2 = boss.phase === 2;
    const isPhase3 = boss.phase === 3;
    const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.014);

    // 1. Unified sculpted oak-and-brass header bar
    const headerVariant = isMilkFrog
      ? isPhase3
        ? 'crimson'
        : isPhase2
          ? 'wood'
          : 'gold'
      : isPhase2
        ? 'crimson'
        : 'gold';
    const headerGlow = isMilkFrog
      ? isPhase3
        ? pulse > 0.5
          ? '#ff3b30'
          : '#ff8e72'
        : isPhase2
          ? UI_PALETTE.gold
          : UI_PALETTE.goldBright
      : isPhase2
        ? UI_PALETTE.hpFill
        : undefined;

    drawOrnatePanel(ctx, barX, headerY, barW, headerH, {
      variant: headerVariant,
      cornerRivets: false,
      notchCorners: true,
      glowColor: headerGlow,
    });

    const bossTitle = (
      boss.name || (isMilkFrog ? 'THE GREAT MILK FROG' : 'ANCIENT GROVE GUARDIAN')
    ).toUpperCase();
    const fallbackPhaseTag = isThreePhase
      ? isPhase3
        ? '三阶段 · 红温!'
        : isPhase2
          ? '二阶段 · 一字嘴'
          : '一阶段 · 唐笑'
      : isPhase2
        ? 'PHASE II · ENRAGED'
        : 'PHASE I';
    const phaseTag =
      boss.phaseLabel && boss.phaseLabel.trim().length > 0
        ? boss.phaseLabel
        : fallbackPhaseTag;

    const titleColor = isMilkFrog
      ? isPhase3
        ? pulse > 0.5
          ? '#ffe066'
          : '#ff9b82'
        : isPhase2
          ? UI_PALETTE.ivory
          : UI_PALETTE.goldBright
      : isPhase2
        ? UI_PALETTE.goldBright
        : UI_PALETTE.ivory;

    const phaseColor = isMilkFrog
      ? isPhase3
        ? pulse > 0.5
          ? '#fffdf4'
          : '#ff9b82'
        : isPhase2
          ? '#ffd166'
          : '#fff29c'
      : isPhase2
        ? pulse > 0.55
          ? '#fffdf4'
          : UI_PALETTE.goldBright
        : UI_PALETTE.parchmentBg;

    if (isMilkFrog) {
      drawMilkFrogMiniEmblem(ctx, boss.phase, barX + 10, headerY + 4, 2);
    } else {
      drawCrownIcon(ctx, barX + 10, headerY + 5, 2);
    }
    drawPixelText(ctx, bossTitle, barX + 36, headerY + 14, {
      font: isThreePhase ? BOSS_CJK_TITLE_FONT : BOSS_TITLE_FONT,
      color: titleColor,
      outlineColor: UI_PALETTE.inkOutline,
      outlineWidth: 1,
      shadowOffset: 1,
      align: 'left',
      baseline: 'middle',
    });

    drawPixelText(ctx, phaseTag, barX + barW - 12, headerY + 14, {
      font: isThreePhase ? BOSS_PHASE_FONT : FONT_10,
      color: phaseColor,
      outlineColor: UI_PALETTE.inkOutline,
      outlineWidth: 1,
      shadowOffset: 1,
      align: 'right',
      baseline: 'middle',
    });

    // 2. Sculpted stone-and-grove-vine ceremonial end-caps flanking the Boss HP Bar
    drawBossEndCap(ctx, barX, barY, barH, 'left');
    drawBossEndCap(ctx, barX + barW, barY, barH, 'right');

    // 3. Commanding 16px-thick Boss HP fill (Honey-Gold -> Deep-Amber -> Overheated Crimson for Milk Frog)
    const fillColor = isMilkFrog
      ? isPhase3
        ? '#e61e2a'
        : isPhase2
          ? '#e67e22'
          : '#f2b705'
      : isPhase2
        ? '#e85234'
        : UI_PALETTE.hpFill;
    const highlightColor = isMilkFrog
      ? isPhase3
        ? '#ff8e72'
        : isPhase2
          ? '#ffd166'
          : '#fff29c'
      : isPhase2
        ? '#ffb370'
        : UI_PALETTE.hpHi;
    const shadowColor = isMilkFrog
      ? isPhase3
        ? '#780812'
        : isPhase2
          ? '#8a3b00'
          : '#a86a00'
      : isPhase2
        ? '#8f1b14'
        : UI_PALETTE.hpLo;
    const frameColor = isMilkFrog
      ? isPhase3
        ? pulse > 0.55
          ? '#ff8e72'
          : UI_PALETTE.goldBright
        : isPhase2
          ? UI_PALETTE.gold
          : UI_PALETTE.goldBright
      : UI_PALETTE.gold;
    const pulseAlpha = isMilkFrog
      ? isPhase3
        ? 0.14 + 0.14 * pulse
        : isPhase2
          ? 0.05 + 0.05 * pulse
          : 0.04 + 0.04 * pulse
      : isPhase2
        ? 0.08 + 0.08 * pulse
        : 0;

    drawBeveledBar(ctx, barX, barY, barW, barH, ratio, {
      fillColor,
      highlightColor,
      shadowColor,
      trailRatio: this.displayBossHpRatio,
      trailColor: UI_PALETTE.hpTrail,
      frameColor,
      pulseAlpha,
    });

    // 4. Phase Threshold Brass Diamond Gem(s): dual 33.3% & 66.7% markers for 3-phase Boss, single 50% for 2-phase
    const drawPhaseDiamond = (cx: number, cy: number, hot = false): void => {
      ctx.fillStyle = UI_PALETTE.inkOutline;
      ctx.fillRect(cx - 6, cy - 2, 13, 5);
      ctx.fillRect(cx - 4, cy - 4, 9, 9);
      ctx.fillRect(cx - 2, cy - 6, 5, 13);
      ctx.fillStyle = hot ? '#ff5a36' : UI_PALETTE.gold;
      ctx.fillRect(cx - 5, cy - 1, 11, 3);
      ctx.fillRect(cx - 3, cy - 3, 7, 7);
      ctx.fillRect(cx - 1, cy - 5, 3, 11);
      ctx.fillStyle = hot ? '#fffdf4' : UI_PALETTE.goldBright;
      ctx.fillRect(cx - 1, cy - 1, 3, 3);
    };

    const markerY = barY + Math.floor(barH / 2);
    if (isThreePhase) {
      drawPhaseDiamond(barX + Math.round(barW / 3), markerY, isPhase3);
      drawPhaseDiamond(barX + Math.round((barW * 2) / 3), markerY, false);
    } else {
      drawPhaseDiamond(barX + Math.floor(barW / 2), markerY, false);
    }
  }

  /**
   * Sleek pulsing 2px-grid pixel arrow badge inset 42px from viewport edges whenever an
   * active Boss moves offscreen, so players immediately know which direction to pursue.
   */
  private drawOffscreenBossPointer(
    ctx: CanvasRenderingContext2D,
    boss: BossHudState,
    angle: number,
    nowMs: number,
  ): void {
    const cx = WIDTH / 2;
    const cy = HEIGHT / 2;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const margin = 42;

    const tx =
      Math.abs(dx) > 1e-4
        ? dx > 0
          ? (WIDTH - margin - cx) / dx
          : (margin - cx) / dx
        : Number.POSITIVE_INFINITY;
    const ty =
      Math.abs(dy) > 1e-4
        ? dy > 0
          ? (HEIGHT - margin - cy) / dy
          : (margin - cy) / dy
        : Number.POSITIVE_INFINITY;
    const t = Math.min(tx, ty);
    if (!Number.isFinite(t)) {
      return;
    }

    const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.014);
    const wobble = Math.round(Math.sin(nowMs * 0.012) * 3);

    let bx = Math.round(cx + dx * t - dx * wobble);
    let by = Math.round(cy + dy * t - dy * wobble);
    bx = Math.max(margin, Math.min(WIDTH - margin, bx));
    by = Math.max(margin, Math.min(HEIGHT - margin, by));
    // Never overlap the top-center Boss HP Bar (which occupies y=10..58)
    if (bx >= 330 && bx <= 950 && by < 94) {
      by = 94;
    }

    const isMilkFrog = boss.archetype === 'milk_frog';
    const isOverheat = isMilkFrog && boss.phase === 3;
    const isPhase2 = boss.phase === 2;

    const wellFill = isMilkFrog
      ? isOverheat
        ? '#360d14'
        : isPhase2
          ? '#242218'
          : '#2b1e12'
      : '#2e1214';
    const wellHi = isMilkFrog
      ? isOverheat
        ? '#5c1824'
        : isPhase2
          ? '#3d3420'
          : '#47321d'
      : '#521e20';
    const rimColor = isMilkFrog
      ? isOverheat
        ? pulse > 0.5
          ? '#ff3b30'
          : '#ffe066'
        : isPhase2
          ? pulse > 0.5
            ? '#ffd166'
            : '#e67e22'
          : pulse > 0.5
            ? '#fff29c'
            : '#f2b705'
      : pulse > 0.5
        ? UI_PALETTE.goldBright
        : UI_PALETTE.hpFill;
    const arrowFill = isOverheat || !isMilkFrog ? '#e63946' : '#f2b705';
    const arrowHi = isOverheat || !isMilkFrog ? '#ffe066' : '#fff7c2';

    // 1. Soft radial shadow halo + crisp 2px roundel medallion
    drawGroundHalo(ctx, bx, by, 30, 0.42);
    drawPixelRoundel(ctx, bx, by, 17, {
      fill: wellFill,
      highlight: wellHi,
      shadow: UI_PALETTE.inkOutline,
      borderColor: rimColor,
      inkColor: UI_PALETTE.inkOutline,
      pixelSize: 2,
    });

    // 2. Boss emblem inside medallion
    if (isMilkFrog) {
      drawMilkFrogMiniEmblem(ctx, boss.phase, bx - 10, by - 9, 2);
    } else {
      drawCrownIcon(ctx, bx - 11, by - 8, 2);
    }

    // 3. Crisp 2px-grid rotated pixel chevron pointing outward toward offscreen Boss
    const arrowCx = Math.round((bx + dx * 23) / 2) * 2;
    const arrowCy = Math.round((by + dy * 23) / 2) * 2;
    const perpX = -dy;
    const perpY = dx;

    // Outline pass (#2b1b12)
    ctx.fillStyle = UI_PALETTE.inkOutline;
    for (let oy = -10; oy <= 10; oy += 2) {
      for (let ox = -10; ox <= 10; ox += 2) {
        const u = ox * dx + oy * dy;
        const v = Math.abs(ox * perpX + oy * perpY);
        if (u <= 9 && u >= -6 && v <= (9 - u) * 0.72 && u >= -6 + v * 0.28) {
          ctx.fillRect(arrowCx + ox, arrowCy + oy, 2, 2);
        }
      }
    }

    // Inner fill + bright tip glint pass
    for (let oy = -8; oy <= 8; oy += 2) {
      for (let ox = -8; ox <= 8; ox += 2) {
        const u = ox * dx + oy * dy;
        const v = Math.abs(ox * perpX + oy * perpY);
        if (u <= 6.5 && u >= -4 && v <= (6.5 - u) * 0.68 && u >= -4 + v * 0.28) {
          ctx.fillStyle = u >= 2.5 && v <= 2 ? arrowHi : arrowFill;
          ctx.fillRect(arrowCx + ox, arrowCy + oy, 2, 2);
        }
      }
    }
  }

  /**
   * Cartographer's Scroll Minimap with CLEAN OPAQUE warm vellum/dark-moss interior
   * (zero bright-green tree bleed-through!). Hidden automatically in Boss Focus Mode.
   */
  private drawMinimap(
    ctx: CanvasRenderingContext2D,
    minimap: MinimapData,
    nowMs: number,
  ): number {
    const mapX = RADAR_X;
    const mapY = RADAR_Y;
    const mapW = RADAR_W;
    const mapH = RADAR_H;

    // 1. Opaque warm dark-moss/aged-vellum map canvas (ZERO grass bleed-through!)
    ctx.fillStyle = '#2a261e';
    ctx.fillRect(mapX, mapY, mapW, mapH);

    // Subtle vintage cartographer coordinate grid lines on unexplored vellum
    ctx.fillStyle = 'rgba(203, 180, 132, 0.08)';
    for (let gx = 24; gx < mapW; gx += 24) {
      ctx.fillRect(mapX + gx, mapY, 1, mapH);
    }
    for (let gy = 24; gy < mapH; gy += 24) {
      ctx.fillRect(mapX, mapY + gy, mapW, 1);
    }

    // Carved oak & espresso vertical side borders framing the scroll
    ctx.fillStyle = UI_PALETTE.woodMid;
    ctx.fillRect(mapX - 2, mapY, 2, mapH);
    ctx.fillRect(mapX + mapW, mapY, 2, mapH);
    ctx.fillStyle = UI_PALETTE.inkOutline;
    ctx.fillRect(mapX - 4, mapY, 2, mapH);
    ctx.fillRect(mapX + mapW + 2, mapY, 2, mapH);

    // 2. Opaque muted botanical / parchment explored terrain
    const { cols, rows, explored, terrain } = minimap;
    for (let row = 0; row < rows; row++) {
      const y0 = mapY + Math.floor((row * mapH) / rows);
      const y1 = mapY + Math.floor(((row + 1) * mapH) / rows);
      const tileH = Math.max(1, y1 - y0);

      for (let col = 0; col < cols; col++) {
        if (!readGridCell(explored, cols, row, col)) {
          continue;
        }
        const x0 = mapX + Math.floor((col * mapW) / cols);
        const x1 = mapX + Math.floor(((col + 1) * mapW) / cols);
        const tileW = Math.max(1, x1 - x0);

        const terrainKind = terrain ? readGridCell(terrain, cols, row, col) : 0;
        if (terrainKind === 1) {
          ctx.fillStyle = '#3b7c9c'; // muted cartographer blue water
        } else if (terrainKind === 2) {
          ctx.fillStyle = '#5d8f58'; // botanical sage grass
        } else if (terrainKind === 3) {
          ctx.fillStyle = '#4a3728'; // sepia oak trees & stone
        } else {
          ctx.fillStyle = '#b8a47a'; // warm antique vellum ground
        }
        ctx.fillRect(x0, y0, tileW, tileH);
      }
    }

    // Soft parchment inner edge vignette along map borders
    ctx.fillStyle = 'rgba(20, 14, 10, 0.34)';
    ctx.fillRect(mapX, mapY, mapW, 3);
    ctx.fillRect(mapX, mapY + mapH - 3, mapW, 3);
    ctx.fillRect(mapX, mapY, 3, mapH);
    ctx.fillRect(mapX + mapW - 3, mapY, 3, mapH);

    // 3. Crisp world markers
    const pulse = Math.sin(nowMs * 0.012) > 0;
    const worldWidth = cols * 64;
    const worldHeight = rows * 64;

    for (const marker of minimap.markers) {
      const col = Math.max(
        0,
        Math.min(cols - 1, Math.floor((marker.x / worldWidth) * cols)),
      );
      const row = Math.max(
        0,
        Math.min(rows - 1, Math.floor((marker.y / worldHeight) * rows)),
      );
      const mx = mapX + Math.round((marker.x / worldWidth) * mapW);
      const my = mapY + Math.round((marker.y / worldHeight) * mapH);

      const isExplored = Boolean(readGridCell(explored, cols, row, col));
      const alwaysVisible =
        marker.kind === 'player' ||
        marker.kind === 'shrine' ||
        marker.kind === 'boss';
      if (!isExplored && !alwaysVisible) {
        continue;
      }

      switch (marker.kind) {
        case 'enemy':
          ctx.fillStyle = UI_PALETTE.hpFill;
          ctx.fillRect(mx - 1, my - 1, 3, 3);
          break;
        case 'elite':
          ctx.fillStyle = UI_PALETTE.inkOutline;
          ctx.fillRect(mx - 2, my - 2, 5, 5);
          ctx.fillStyle = UI_PALETTE.gold;
          ctx.fillRect(mx - 2, my - 2, 5, 1);
          ctx.fillStyle = UI_PALETTE.hpFill;
          ctx.fillRect(mx - 1, my - 1, 3, 3);
          break;
        case 'chest':
          ctx.fillStyle = UI_PALETTE.inkOutline;
          ctx.fillRect(mx - 3, my - 3, 6, 6);
          ctx.fillStyle = UI_PALETTE.gold;
          ctx.fillRect(mx - 2, my - 2, 4, 4);
          break;
        case 'fountain':
          ctx.fillStyle = UI_PALETTE.inkOutline;
          ctx.fillRect(mx - 3, my - 3, 6, 6);
          ctx.fillStyle = UI_PALETTE.dashHi;
          ctx.fillRect(mx - 2, my - 2, 4, 4);
          break;
        case 'shrine':
          ctx.fillStyle = UI_PALETTE.inkOutline;
          ctx.fillRect(mx - 3, my - 3, 7, 7);
          ctx.fillStyle = pulse ? '#fffdf4' : UI_PALETTE.mpHi;
          ctx.fillRect(mx - 2, my - 2, 5, 5);
          break;
        case 'boss':
          ctx.fillStyle = UI_PALETTE.inkOutline;
          ctx.fillRect(mx - 4, my - 4, 9, 9);
          ctx.fillStyle = pulse ? UI_PALETTE.gold : UI_PALETTE.hpFill;
          ctx.fillRect(mx - 3, my - 3, 7, 7);
          ctx.fillStyle = UI_PALETTE.goldBright;
          ctx.fillRect(mx - 1, my - 1, 3, 3);
          break;
        case 'player':
          if (pulse) {
            ctx.fillStyle = 'rgba(255, 233, 156, 0.72)';
            ctx.fillRect(mx - 4, my - 4, 9, 9);
          }
          ctx.fillStyle = UI_PALETTE.inkOutline;
          ctx.fillRect(mx - 3, my - 3, 7, 7);
          ctx.fillStyle = '#fffdf4';
          ctx.fillRect(mx - 2, my - 2, 5, 5);
          break;
      }
    }

    // 4. Carved wooden scroll rollers & brass knobs
    const drawHorizontalRod = (ry: number): void => {
      const rodLeft = mapX - 8;
      const rodW = mapW + 16;
      ctx.fillStyle = UI_PALETTE.inkOutline;
      ctx.fillRect(rodLeft, ry - 2, rodW, 10);
      ctx.fillStyle = UI_PALETTE.woodMid;
      ctx.fillRect(rodLeft + 2, ry, rodW - 4, 6);
      ctx.fillStyle = UI_PALETTE.woodLight;
      ctx.fillRect(rodLeft + 2, ry, rodW - 4, 2);
      ctx.fillStyle = UI_PALETTE.woodDark;
      ctx.fillRect(rodLeft + 2, ry + 4, rodW - 4, 2);
      ctx.fillStyle = UI_PALETTE.goldDark;
      ctx.fillRect(rodLeft + 2, ry, 6, 6);
      ctx.fillRect(rodLeft + rodW - 8, ry, 6, 6);
      ctx.fillStyle = UI_PALETTE.goldBright;
      ctx.fillRect(rodLeft + 3, ry + 1, 4, 2);
      ctx.fillRect(rodLeft + rodW - 7, ry + 1, 4, 2);
    };

    drawHorizontalRod(mapY - 6);
    drawHorizontalRod(mapY + mapH);

    // Brass 'N' Compass Pin perched at top-center
    const pinX = Math.floor(mapX + mapW / 2) - 9;
    const pinY = mapY - 12;
    ctx.fillStyle = UI_PALETTE.inkOutline;
    ctx.fillRect(pinX, pinY, 18, 16);
    ctx.fillStyle = UI_PALETTE.gold;
    ctx.fillRect(pinX + 2, pinY + 2, 14, 12);
    ctx.fillStyle = UI_PALETTE.goldBright;
    ctx.fillRect(pinX + 2, pinY + 2, 14, 2);
    drawPixelText(ctx, 'N', pinX + 9, pinY + 9, {
      font: FONT_9,
      color: UI_PALETTE.inkSepia,
      shadowOffset: 0,
      align: 'center',
      baseline: 'middle',
    });

    drawKeycap(ctx, 'TAB', mapX + mapW + 2, mapY + mapH - 12, {
      size: 'sm',
      align: 'right',
    });

    return mapY + mapH + 10;
  }

  private drawComboRibbon(
    ctx: CanvasRenderingContext2D,
    combo: number,
    timerRatio: number,
    expMultiplier: number,
    critBonus: number,
    topY: number,
  ): void {
    if (combo < 2) {
      return;
    }

    const highTier = combo >= 10;
    const midTier = combo >= 5;
    const variant = highTier ? 'crimson' : midTier ? 'gold' : 'wood';
    const accent = highTier
      ? UI_PALETTE.goldBright
      : midTier
        ? UI_PALETTE.gold
        : UI_PALETTE.goldBright;

    const panelW = 160;
    const panelH = 48;
    const panelX = WIDTH - 14 - panelW;

    drawOrnatePanel(ctx, panelX, topY, panelW, panelH, {
      variant,
      cornerRivets: false,
      notchCorners: true,
      alpha: 0.94,
      glowColor: midTier ? UI_PALETTE.gold : undefined,
    });

    drawPixelText(ctx, `x${combo} COMBO`, panelX + panelW - 10, topY + 14, {
      font: FONT_13,
      color: accent,
      outlineColor: UI_PALETTE.inkOutline,
      outlineWidth: 1,
      shadowOffset: 1,
      align: 'right',
      baseline: 'middle',
    });

    const critPct = Math.round(critBonus * 100);
    const perkText =
      critPct > 0
        ? `${expMultiplier.toFixed(1)}x EXP · +${critPct}%`
        : `${expMultiplier.toFixed(1)}x EXP`;
    drawPixelText(ctx, perkText, panelX + panelW - 10, topY + 28, {
      font: FONT_9,
      color: UI_PALETTE.parchmentBg,
      shadowOffset: 1,
      align: 'right',
      baseline: 'middle',
    });

    const clamped = clamp01(timerRatio);
    drawBeveledBar(ctx, panelX + 10, topY + panelH - 11, panelW - 20, 6, clamped, {
      fillColor: clamped < 0.3 ? UI_PALETTE.hpFill : UI_PALETTE.gold,
      highlightColor: clamped < 0.3 ? UI_PALETTE.hpHi : UI_PALETTE.goldBright,
      shadowColor: clamped < 0.3 ? UI_PALETTE.hpLo : UI_PALETTE.goldDark,
    });
  }

  /**
   * Bottom-Left Smooth 2px Roundel Medallions ([Q] Sword/Bow + 6-Arrow Quiver & [E] Magic)
   * grounded over a soft dark radial ground-shadow halo.
   */
  private drawQuickSlots(
    ctx: CanvasRenderingContext2D,
    player: UIPlayerState,
    hud: HudContext | undefined,
    nowMs: number,
  ): void {
    const cy = HEIGHT - 60; // 660 -> top 628, bottom 692
    const radius = 32;
    const weaponCx = 50;
    const magicCx = 126;

    // Soft radial ground-shadow halo beneath both roundels for effortless contrast over trees
    drawGroundHalo(ctx, weaponCx, cy + 2, 50, 0.42);
    drawGroundHalo(ctx, magicCx, cy + 2, 50, 0.44);

    // 1. Weapon Smooth 2px Roundel Medallion (Sword sprite or procedural Bow icon)
    const weaponName = player.weapon ?? WEAPON_ORDER[player.weaponIndex] ?? 'sword';
    const weaponSwitched = !player.canSwitchWeapon;
    const bowPowerWindow = Boolean(hud?.bowPowerWindow);
    drawPixelRoundel(ctx, weaponCx, cy, radius, {
      fill: UI_PALETTE.parchmentLight,
      highlight: '#fffdf4',
      shadow: UI_PALETTE.parchmentMid,
      borderColor:
        weaponSwitched || bowPowerWindow ? UI_PALETTE.goldBright : UI_PALETTE.gold,
      inkColor: UI_PALETTE.inkOutline,
      pixelSize: 2,
    });
    const weaponBox = Rect.fromCenter(weaponCx, cy, 42, 42);
    const weaponSurf = this.weaponGraphics[player.weaponIndex];
    if (weaponName === 'bow' || !weaponSurf) {
      this.drawBowMedallionIcon(ctx, weaponCx, cy, 3);
    } else {
      this.drawCenteredIcon(ctx, weaponSurf, weaponBox, 38);
    }
    drawKeycap(ctx, 'Q', weaponCx - 34, cy - 36, {
      size: 'sm',
      accentColor: weaponSwitched ? UI_PALETTE.gold : undefined,
    });

    // 6-Arrow Quiver Pill right below [Q] roundel (shown when Bow equipped or quiver < max)
    const maxArrows = Math.max(
      1,
      hud?.maxArrows ?? player.maxArrows ?? BOW_MAX_ARROWS,
    );
    const arrows = Math.max(
      0,
      Math.min(maxArrows, hud?.arrows ?? player.arrows ?? maxArrows),
    );
    if (weaponName === 'bow' || arrows < maxArrows) {
      const pipStep = 9;
      const pipsWidth = (maxArrows - 1) * pipStep + 7;
      const quiverW = pipsWidth + 12;
      const quiverH = 18;
      const quiverX = weaponCx - Math.floor(quiverW / 2);
      const quiverY = cy + radius - 2; // 690..708 -> aligned cleanly with Magic 25 MP pill!
      const isEmpty = arrows <= 0;
      const emptyPulse = isEmpty && Math.sin(nowMs * 0.016) > 0;

      ctx.fillStyle = bowPowerWindow
        ? UI_PALETTE.goldBright
        : emptyPulse
          ? UI_PALETTE.hpFill
          : UI_PALETTE.inkOutline;
      ctx.fillRect(quiverX, quiverY, quiverW, quiverH);
      ctx.fillStyle = isEmpty ? '#3a1416' : UI_PALETTE.woodDark;
      ctx.fillRect(quiverX + 2, quiverY + 2, quiverW - 4, quiverH - 4);

      const startPipX = quiverX + 6;
      const pipY = quiverY + 3;
      for (let i = 0; i < maxArrows; i++) {
        drawArrowPip(ctx, startPipX + i * pipStep, pipY, i < arrows, bowPowerWindow);
      }
    }

    // 2. Magic Smooth 2px Roundel Medallion
    const magicSwitched = !player.canSwitchMagic;
    drawPixelRoundel(ctx, magicCx, cy, radius, {
      fill: UI_PALETTE.woodWell,
      highlight: UI_PALETTE.woodMid,
      shadow: UI_PALETTE.inkOutline,
      borderColor: magicSwitched ? UI_PALETTE.goldBright : UI_PALETTE.gold,
      inkColor: UI_PALETTE.inkOutline,
      pixelSize: 2,
    });
    const magicBox = Rect.fromCenter(magicCx, cy, 42, 42);
    const magicSurf = this.magicGraphics[player.magicIndex];
    const magicName = player.magic ?? MAGIC_ORDER[player.magicIndex] ?? 'flame';
    if (magicSurf) {
      this.drawCenteredIcon(ctx, magicSurf, magicBox, 38);
    } else if (magicName === 'frost' || magicName === 'thunder') {
      drawMagicPixelIcon(ctx, magicName, magicCx, cy, 3);
    }
    drawKeycap(ctx, 'E', magicCx - 34, cy - 36, {
      size: 'sm',
      accentColor: magicSwitched ? UI_PALETTE.gold : undefined,
    });

    // Compact Mana Cost tag cleanly perched below Magic Roundel (13px breathing room above bottom!)
    const costLabel = `${MAGIC_DATA[magicName].cost} MP`;
    const pillW = 58;
    const pillH = 16;
    const pillX = magicCx - Math.floor(pillW / 2);
    const pillY = cy + radius - 1; // 691..707
    ctx.fillStyle = UI_PALETTE.inkOutline;
    ctx.fillRect(pillX, pillY, pillW, pillH);
    ctx.fillStyle = UI_PALETTE.woodDark;
    ctx.fillRect(pillX + 2, pillY + 2, pillW - 4, pillH - 4);
    drawPixelText(ctx, costLabel, magicCx, pillY + 9, {
      font: FONT_9,
      color: UI_PALETTE.mpHi,
      shadowOffset: 1,
      align: 'center',
      baseline: 'middle',
    });
  }

  /**
   * De-Boxed Bottom-Right Organic EXP Coin-Pouch Medallion (Exploration Mode only).
   * Permanent [H]/[N]/bulky UPGRADE web toolbar is GONE: shows an emerald-gold pouch roundel +
   * textured parchment coin ribbon, a compact pulsing [M] brass sparkle badge when upgradeable,
   * and a tiny muted speaker icon ONLY when audio is muted!
   */
  private drawExpCoinPouch(
    ctx: CanvasRenderingContext2D,
    exp: number,
    canAffordUpgrade: boolean,
    isMuted: boolean,
    ngPlusLevel: number,
    nowMs: number,
  ): void {
    const flooredExp = Math.floor(exp);
    if (this.lastExp >= 0 && flooredExp !== this.lastExp) {
      this.expFlashFrames = 18;
    }
    this.lastExp = flooredExp;
    const flashing = this.expFlashFrames > 0;
    if (this.expFlashFrames > 0) {
      this.expFlashFrames -= 1;
    }

    const expText = String(flooredExp);
    const textW = measureTextWidth(ctx, expText, UI_FONT, 18);
    const ribbonW = Math.max(88, textW + 28);
    const ribbonH = 34;
    const ribbonRight = WIDTH - 18;
    const ribbonX = ribbonRight - ribbonW;
    const ribbonY = HEIGHT - 18 - ribbonH; // 668..702
    const pouchCx = ribbonX - 4;
    const pouchCy = ribbonY + Math.floor(ribbonH / 2);

    // Subtle soft ground shadow under the organic coin-pouch medallion
    drawGroundHalo(ctx, pouchCx + ribbonW * 0.45, pouchCy + 2, 58, 0.34);

    // Textured warm parchment coin tag extending right from the pouch medallion
    ctx.fillStyle = UI_PALETTE.inkOutline;
    ctx.fillRect(ribbonX + 2, ribbonY, ribbonW - 4, ribbonH);
    ctx.fillRect(ribbonX, ribbonY + 2, ribbonW, ribbonH - 4);
    ctx.fillStyle = flashing ? UI_PALETTE.goldBright : UI_PALETTE.gold;
    ctx.fillRect(ribbonX + 2, ribbonY + 2, ribbonW - 4, ribbonH - 4);
    drawParchmentSurface(ctx, ribbonX + 5, ribbonY + 5, ribbonW - 10, ribbonH - 10, {
      seed: 9127,
    });

    // Emerald Coin-Pouch Roundel anchored on left end of ribbon
    drawPixelRoundel(ctx, pouchCx, pouchCy, 22, {
      fill: UI_PALETTE.parchmentLight,
      highlight: '#fffdf4',
      shadow: UI_PALETTE.parchmentMid,
      borderColor: flashing ? UI_PALETTE.goldBright : UI_PALETTE.gold,
      inkColor: UI_PALETTE.inkOutline,
      pixelSize: 2,
    });
    drawGemIcon(
      ctx,
      pouchCx - 9,
      pouchCy - 9,
      2,
      flashing ? UI_PALETTE.gold : UI_PALETTE.expGem,
    );

    // Bold shadowed EXP integer on parchment tag
    drawPixelText(ctx, expText, ribbonRight - 10, pouchCy + 1, {
      font: UI_FONT,
      color: UI_PALETTE.inkSepia,
      shadowColor: 'rgba(255, 253, 244, 0.6)',
      shadowOffset: 1,
      align: 'right',
      baseline: 'middle',
    });

    // Compact pulsing [M] brass sparkle badge tucked on upper-left of EXP medallion when upgradeable
    if (canAffordUpgrade) {
      const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.009);
      const badgeX = pouchCx - 22;
      const badgeY = pouchCy - 28;
      drawKeycap(ctx, 'M', badgeX, badgeY, {
        size: 'sm',
        accentColor: pulse > 0.5 ? UI_PALETTE.goldBright : UI_PALETTE.gold,
      });

      // Tiny twinkling brass sparkle star perched on upper-right of [M]
      const sx = badgeX + 20;
      const sy = badgeY - 1;
      ctx.fillStyle = pulse > 0.5 ? '#fffdf4' : UI_PALETTE.goldBright;
      ctx.fillRect(sx - 2, sy, 6, 2);
      ctx.fillRect(sx, sy - 2, 2, 6);
    } else if (ngPlusLevel > 0) {
      const ngLabel = `NG+${ngPlusLevel}`;
      drawPixelText(ctx, ngLabel, ribbonRight - 4, ribbonY - 10, {
        font: FONT_10,
        color: UI_PALETTE.goldBright,
        outlineColor: UI_PALETTE.inkOutline,
        outlineWidth: 2,
        shadowOffset: 1,
        align: 'right',
        baseline: 'middle',
      });
    }

    // Show tiny muted speaker indicator ONLY when audio is muted
    if (isMuted) {
      drawSpeakerIcon(ctx, pouchCx - 48, pouchCy - 9, 2, true);
    }
  }

  private drawInteractPrompt(
    ctx: CanvasRenderingContext2D,
    prompt: string,
    nowMs: number,
  ): void {
    const pulse = Math.sin(nowMs * 0.01) > 0;
    const textW = measureTextWidth(ctx, prompt, FONT_11, 11);
    const w = textW + 30;
    const h = 30;
    const x = Math.floor((WIDTH - w) / 2);
    const y = HEIGHT - 66;

    drawOrnatePanel(ctx, x, y, w, h, {
      variant: 'parchment',
      cornerRivets: false,
      notchCorners: true,
      glowColor: pulse ? UI_PALETTE.gold : undefined,
    });
    drawPixelText(ctx, prompt, Math.floor(WIDTH / 2), y + 16, {
      font: FONT_11,
      color: UI_PALETTE.inkSepia,
      shadowOffset: 0,
      align: 'center',
      baseline: 'middle',
    });
  }

  public display(
    ctx: CanvasRenderingContext2D,
    player: UIPlayerState,
    hud?: HudContext,
  ): void {
    ctx.save();
    try {
      ctx.imageSmoothingEnabled = false;
      ctx.globalAlpha = 1;

      const nowMs = hud?.nowMs ?? 0;
      const bossActive = Boolean(hud?.bossHud?.active && !hud.bossHud.defeated);

      // 1. Top-Left Unboxed Hero Roundel + Equal-Width Vitals + Open Status Line & Relics
      this.drawHeroVitalsCluster(ctx, player, hud, nowMs);
      this.drawQuestAndRelicsRow(ctx, player, hud, nowMs);

      // 2. Top-Center Ceremonial Boss Bar with Stone-Vine Finials (+ Offscreen Boss Pointer)
      if (hud?.bossHud) {
        this.drawBossBar(ctx, hud.bossHud, nowMs);
        if (
          bossActive &&
          hud.offscreenBossAngle !== null &&
          hud.offscreenBossAngle !== undefined &&
          Number.isFinite(hud.offscreenBossAngle)
        ) {
          this.drawOffscreenBossPointer(
            ctx,
            hud.bossHud,
            hud.offscreenBossAngle,
            nowMs,
          );
        }
      }

      // 3. Top-Right: Opaque Vellum Scroll Minimap (hidden in Boss Focus Mode!) + Combo
      let comboTopY = 16;
      if (!bossActive && hud?.showMinimap !== false && hud?.minimap) {
        const minimapBottom = this.drawMinimap(ctx, hud.minimap, nowMs);
        comboTopY = minimapBottom + 8;
      }

      if (hud?.combo && hud.combo >= 2) {
        const derivedCritBonus =
          hud.critBonus ?? Math.min(0.25, Math.floor(hud.combo / 3) * 0.05);
        this.drawComboRibbon(
          ctx,
          hud.combo,
          hud.comboTimerRatio ?? 1,
          hud.expMultiplier ?? 1,
          derivedCritBonus,
          comboTopY,
        );
      }

      // 4. Bottom-Left Smooth 2px Roundel Quick-Slots (Sword/Bow + Quiver & Magic)
      this.drawQuickSlots(ctx, player, hud, nowMs);

      // 5. Bottom-Right Organic EXP Coin-Pouch Medallion (hidden in Boss Focus Mode!)
      if (!bossActive) {
        this.drawExpCoinPouch(
          ctx,
          player.exp,
          Boolean(hud?.canAffordUpgrade),
          Boolean(hud?.isMuted),
          hud?.ngPlusLevel ?? 0,
          nowMs,
        );
      }

      // 6. Optional contextual prompt if explicitly supplied
      if (hud?.interactPrompt) {
        this.drawInteractPrompt(ctx, hud.interactPrompt, nowMs);
      }
    } finally {
      ctx.restore();
    }
  }

  /**
   * Warm Textured Parchment & Carved-Oak Title Screen over the live animated grove.
   */
  public displayTitle(
    ctx: CanvasRenderingContext2D,
    bestRecord: BestRecord | null,
    nowMs: number,
  ): void {
    ctx.save();
    try {
      ctx.imageSmoothingEnabled = false;
      ctx.globalAlpha = 1;

      ctx.fillStyle = 'rgba(22, 15, 10, 0.48)';
      ctx.fillRect(0, 0, WIDTH, HEIGHT);

      const topGrad = ctx.createLinearGradient(0, 0, 0, 140);
      topGrad.addColorStop(0, 'rgba(18, 12, 8, 0.68)');
      topGrad.addColorStop(1, 'rgba(18, 12, 8, 0)');
      ctx.fillStyle = topGrad;
      ctx.fillRect(0, 0, WIDTH, 140);

      const botGrad = ctx.createLinearGradient(0, HEIGHT - 120, 0, HEIGHT);
      botGrad.addColorStop(0, 'rgba(18, 12, 8, 0)');
      botGrad.addColorStop(1, 'rgba(18, 12, 8, 0.72)');
      ctx.fillStyle = botGrad;
      ctx.fillRect(0, HEIGHT - 120, WIDTH, 120);

      for (let i = 0; i < 16; i++) {
        const mx = Math.floor(
          (((i * 97 + nowMs * (0.014 + (i % 4) * 0.004)) % WIDTH) + WIDTH) % WIDTH,
        );
        const my = Math.floor(
          ((HEIGHT - ((i * 61 + nowMs * (0.01 + (i % 3) * 0.005)) % HEIGHT)) + HEIGHT) %
            HEIGHT,
        );
        const moteAlpha = 0.25 + 0.48 * Math.abs(Math.sin(nowMs * 0.003 + i * 1.7));
        ctx.save();
        ctx.globalAlpha = moteAlpha;
        ctx.fillStyle = i % 3 === 0 ? UI_PALETTE.expGemHi : UI_PALETTE.goldBright;
        ctx.fillRect(mx, my, 4, 4);
        ctx.restore();
      }

      const centerX = Math.floor(WIDTH / 2);

      // 1. Sacred Crossed-Blade Title Crest
      drawTitleCrest(ctx, centerX, 76, nowMs);

      // 2. Sculpted Carved-Oak & Antique-Brass Title Plaque
      const titleBoxW = 1000;
      const titleBoxX = Math.floor((WIDTH - titleBoxW) / 2);
      const titleBoxY = 128;
      const titleBoxH = 114;
      drawOrnatePanel(ctx, titleBoxX, titleBoxY, titleBoxW, titleBoxH, {
        variant: 'gold',
        cornerRivets: true,
        notchCorners: true,
        alpha: 0.94,
        glowColor: UI_PALETTE.gold,
      });

      ctx.fillStyle = UI_PALETTE.goldDark;
      ctx.fillRect(titleBoxX + 28, titleBoxY + 13, titleBoxW - 56, 2);
      ctx.fillRect(titleBoxX + 28, titleBoxY + titleBoxH - 15, titleBoxW - 56, 2);

      drawPixelText(ctx, 'ZELDA: ECHOES OF THE GROVE', centerX, titleBoxY + 48, {
        font: FONT_30,
        color: UI_PALETTE.gold,
        outlineColor: UI_PALETTE.inkOutline,
        outlineWidth: 3,
        shadowOffset: 4,
        align: 'center',
        baseline: 'middle',
      });
      drawPixelText(ctx, 'ZELDA: ECHOES OF THE GROVE', centerX, titleBoxY + 46, {
        font: FONT_30,
        color: UI_PALETTE.goldBright,
        shadowOffset: 0,
        align: 'center',
        baseline: 'middle',
      });

      drawBodyText(
        ctx,
        'Awaken 3 Ancient Shrines  ·  Gather 6 Hidden Relics  ·  Vanquish the Guardian',
        centerX,
        titleBoxY + 87,
        {
          size: 13,
          bold: true,
          color: UI_PALETTE.parchmentLight,
          align: 'center',
          baseline: 'middle',
        },
      );

      // 3. Pulsing Textured Parchment & Brass Start Button
      const startPrompt = 'PRESS ENTER OR SPACE TO START';
      const startW = Math.max(600, measureTextWidth(ctx, startPrompt, FONT_16, 16) + 96);
      const startH = 50;
      const startX = Math.floor(centerX - startW / 2);
      const startY = 262;
      const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.005);
      const chevronOffset = Math.round(Math.sin(nowMs * 0.008) * 4);

      drawOrnatePanel(ctx, startX, startY, startW, startH, {
        variant: 'selected',
        cornerRivets: true,
        notchCorners: true,
        glowColor: UI_PALETTE.gold,
      });

      drawPixelText(ctx, startPrompt, centerX, startY + 26, {
        font: FONT_16,
        color: pulse > 0.55 ? UI_PALETTE.groveEmeraldLo : UI_PALETTE.inkSepia,
        shadowOffset: 0,
        align: 'center',
        baseline: 'middle',
      });

      drawPixelText(ctx, '>>', startX + 28 + chevronOffset, startY + 26, {
        font: FONT_14,
        color: UI_PALETTE.goldDark,
        shadowOffset: 0,
        align: 'center',
        baseline: 'middle',
      });
      drawPixelText(ctx, '<<', startX + startW - 28 - chevronOffset, startY + 26, {
        font: FONT_14,
        color: UI_PALETTE.goldDark,
        shadowOffset: 0,
        align: 'center',
        baseline: 'middle',
      });

      // 4. Optional Best Record Oak Trophy Plaque
      let legendY = 338;
      if (bestRecord && bestRecord.bestScore > 0) {
        let bestText = `BEST ${bestRecord.bestScore} · RANK ${bestRecord.bestRank}`;
        if (bestRecord.fastestWinMs !== null) {
          bestText += ` · TIME ${formatDuration(bestRecord.fastestWinMs)}`;
        }
        if (bestRecord.highestNgPlus > 0) {
          bestText += ` · NG+${bestRecord.highestNgPlus}`;
        }
        const badgeW = Math.max(460, measureTextWidth(ctx, bestText, FONT_11, 11) + 56);
        const badgeX = Math.floor(centerX - badgeW / 2);
        const badgeY = 326;
        drawOrnatePanel(ctx, badgeX, badgeY, badgeW, 32, {
          variant: 'wood',
          cornerRivets: false,
          notchCorners: true,
          glowColor: UI_PALETTE.gold,
        });
        drawCrownIcon(ctx, badgeX + 12, badgeY + 8, 2);
        drawPixelText(ctx, bestText, badgeX + Math.floor(badgeW / 2) + 10, badgeY + 17, {
          font: FONT_11,
          color: UI_PALETTE.goldBright,
          shadowOffset: 1,
          align: 'center',
          baseline: 'middle',
        });
        legendY = 374;
      }

      // 5. Textured Aged-Parchment Controls Card with Mixed-Case Readable Descriptions
      const legendW = 940;
      const legendH = 224;
      const legendX = Math.floor((WIDTH - legendW) / 2);
      drawOrnatePanel(ctx, legendX, legendY, legendW, legendH, {
        variant: 'parchment',
        cornerRivets: true,
        notchCorners: true,
        alpha: 0.96,
      });

      drawPixelText(ctx, 'CONTROLS', centerX, legendY + 24, {
        font: FONT_12,
        color: UI_PALETTE.inkSepia,
        shadowOffset: 0,
        align: 'center',
        baseline: 'middle',
      });
      drawJournalRule(ctx, legendX + 34, legendY + 38, legendW - 68);

      const leftRows: ReadonlyArray<readonly [readonly string[], string]> = [
        [['WASD', 'ARROWS'], 'Move & Aim in 8 Directions'],
        [['SPACE', 'J'], 'Sword Combo / Hold: Draw Bow'],
        [['CTRL', 'K'], 'Cast Active Spell'],
        [['L', 'C'], 'Dash & Perfect Dodge'],
      ];

      const rightRows: ReadonlyArray<readonly [readonly string[], string]> = [
        [['Q', 'E'], 'Toggle Sword-Bow / Spell'],
        [['F'], 'Open Chest or Activate Shrine'],
        [['M'], 'Sanctuary of Power'],
        [['TAB', 'H', 'N'], 'Radar / Journal / Audio'],
      ];

      const leftStartX = legendX + 32;
      const leftDescX = legendX + 206;
      const rightStartX = legendX + 494;
      const rightDescX = legendX + 656;

      for (let i = 0; i < leftRows.length; i++) {
        const rowY = legendY + 54 + i * 40;

        let kx = leftStartX;
        const [lKeys, lDesc] = leftRows[i];
        for (const k of lKeys) {
          kx += drawKeycap(ctx, k, kx, rowY, { size: 'md' }) + 6;
        }
        drawBodyText(ctx, lDesc, leftDescX, rowY + 12, {
          size: 13,
          bold: true,
          color: UI_PALETTE.inkSepia,
          baseline: 'middle',
        });

        let rx = rightStartX;
        const [rKeys, rDesc] = rightRows[i];
        for (const k of rKeys) {
          rx += drawKeycap(ctx, k, rx, rowY, { size: 'md' }) + 6;
        }
        drawBodyText(ctx, rDesc, rightDescX, rowY + 12, {
          size: 13,
          bold: true,
          color: UI_PALETTE.inkSepia,
          baseline: 'middle',
        });
      }
    } finally {
      ctx.restore();
    }
  }

  /**
   * Warm Oak, Parchment & Brass Victory Screen with 4px stepped-pixel sunburst rays.
   */
  public displayVictory(
    ctx: CanvasRenderingContext2D,
    stats: RunStats,
    bestRecord?: BestRecord | null,
  ): void {
    ctx.save();
    try {
      ctx.imageSmoothingEnabled = false;
      ctx.globalAlpha = 1;

      ctx.fillStyle = 'rgba(22, 15, 10, 0.78)';
      ctx.fillRect(0, 0, WIDTH, HEIGHT);

      const centerX = Math.floor(WIDTH / 2);
      const centerY = Math.floor(HEIGHT / 2);
      ctx.save();
      ctx.globalAlpha = 0.12;
      for (let i = 0; i < 12; i++) {
        const angle = (i * Math.PI) / 6;
        drawPixelLine(
          ctx,
          centerX,
          centerY,
          centerX + Math.cos(angle) * 680,
          centerY + Math.sin(angle) * 680,
          UI_PALETTE.gold,
          4,
        );
      }
      ctx.restore();

      const panelW = 740;
      const panelH = 486;
      const panelX = Math.floor((WIDTH - panelW) / 2);
      const panelY = Math.floor((HEIGHT - panelH) / 2);

      drawOrnatePanel(ctx, panelX, panelY, panelW, panelH, {
        variant: 'parchment',
        cornerRivets: true,
        notchCorners: true,
        glowColor: UI_PALETTE.gold,
      });

      drawOrnatePanel(ctx, panelX + 24, panelY + 18, panelW - 48, 92, {
        variant: 'gold',
        cornerRivets: true,
        notchCorners: true,
      });

      drawCrownIcon(ctx, centerX - 11, panelY + 24, 2);
      drawPixelText(ctx, 'VICTORY!', centerX, panelY + 62, {
        font: FONT_36,
        color: UI_PALETTE.gold,
        outlineColor: UI_PALETTE.inkOutline,
        outlineWidth: 3,
        shadowOffset: 3,
        align: 'center',
        baseline: 'middle',
      });
      drawPixelText(ctx, 'VICTORY!', centerX, panelY + 60, {
        font: FONT_36,
        color: UI_PALETTE.goldBright,
        shadowOffset: 0,
        align: 'center',
        baseline: 'middle',
      });

      const subLabel =
        stats.ngPlusLevel > 0
          ? `NG+${stats.ngPlusLevel} · The Great Milk Frog Vanquished — 黄桃罐头已收容!`
          : 'The Great Milk Frog Vanquished — 黄桃罐头已收容!';
      drawPixelText(ctx, subLabel, centerX, panelY + 95, {
        font: VICTORY_SUB_FONT,
        color: UI_PALETTE.parchmentLight,
        outlineColor: UI_PALETTE.inkOutline,
        outlineWidth: 1,
        shadowOffset: 1,
        align: 'center',
        baseline: 'middle',
      });

      const tileW = 240;
      const tileH = 66;
      const tileGap = 14;
      const tilesX = panelX + 28;
      const tilesY = panelY + 130;

      const tileItems: ReadonlyArray<{ label: string; value: string; color: string }> = [
        { label: 'Clear Time', value: formatDuration(stats.elapsedMs), color: UI_PALETTE.inkSepia },
        { label: 'Foes Vanquished', value: String(stats.kills), color: UI_PALETTE.hpLo },
        { label: 'Max Combo', value: `x${stats.maxCombo}`, color: UI_PALETTE.goldDark },
        {
          label: 'Chests · Shrines',
          value: `${stats.chestsOpened}/${TOTAL_CHESTS} · ${stats.shrinesActivated}/${TOTAL_SHRINES}`,
          color: UI_PALETTE.groveEmeraldLo,
        },
      ];

      for (let i = 0; i < tileItems.length; i++) {
        const col = i % 2;
        const row = Math.floor(i / 2);
        const tx = tilesX + col * (tileW + tileGap);
        const ty = tilesY + row * (tileH + tileGap);
        drawSoftWell(ctx, tx, ty, tileW, tileH);

        drawBodyText(ctx, tileItems[i].label, tx + Math.floor(tileW / 2), ty + 18, {
          size: 11,
          bold: true,
          color: UI_PALETTE.inkMuted,
          align: 'center',
          baseline: 'middle',
        });
        drawPixelText(ctx, tileItems[i].value, tx + Math.floor(tileW / 2), ty + 44, {
          font: FONT_15,
          color: tileItems[i].color,
          shadowOffset: 0,
          align: 'center',
          baseline: 'middle',
        });
      }

      const scoreY = tilesY + tileH * 2 + tileGap * 2;
      const scoreW = tileW * 2 + tileGap;
      drawOrnatePanel(ctx, tilesX, scoreY, scoreW, 50, {
        variant: 'wood',
        cornerRivets: false,
        notchCorners: true,
      });
      drawGemIcon(ctx, tilesX + 14, scoreY + 16, 2, UI_PALETTE.gold);
      drawPixelText(ctx, 'FINAL SCORE', tilesX + 40, scoreY + 26, {
        font: FONT_12,
        color: UI_PALETTE.parchmentBg,
        shadowOffset: 1,
        baseline: 'middle',
      });
      drawPixelText(ctx, String(Math.floor(stats.score)), tilesX + scoreW - 16, scoreY + 26, {
        font: FONT_20,
        color: UI_PALETTE.goldBright,
        outlineColor: UI_PALETTE.inkOutline,
        outlineWidth: 1,
        shadowOffset: 2,
        align: 'right',
        baseline: 'middle',
      });

      const rankX = tilesX + scoreW + 18;
      const rankY = tilesY;
      const rankW = panelX + panelW - 28 - rankX;
      const rankH = 178;
      const rankColor = RANK_COLORS[stats.rank];

      drawOrnatePanel(ctx, rankX, rankY, rankW, rankH, {
        variant: 'gold',
        cornerRivets: true,
        notchCorners: true,
        glowColor: rankColor,
      });
      ctx.fillStyle = UI_PALETTE.woodWell;
      ctx.fillRect(rankX + 12, rankY + 36, rankW - 24, rankH - 48);

      drawPixelText(ctx, 'RANK', rankX + Math.floor(rankW / 2), rankY + 21, {
        font: FONT_11,
        color: UI_PALETTE.goldBright,
        shadowOffset: 1,
        align: 'center',
        baseline: 'middle',
      });
      drawPixelText(ctx, stats.rank, rankX + Math.floor(rankW / 2), rankY + 104, {
        font: FONT_56,
        color: rankColor,
        outlineColor: UI_PALETTE.inkOutline,
        outlineWidth: 3,
        shadowOffset: 3,
        align: 'center',
        baseline: 'middle',
      });

      if (bestRecord && bestRecord.bestScore > 0 && stats.score >= bestRecord.bestScore) {
        drawPixelText(
          ctx,
          '★ NEW BEST ★',
          rankX + Math.floor(rankW / 2),
          rankY + rankH + 18,
          {
            font: FONT_10,
            color: UI_PALETTE.groveEmeraldLo,
            shadowOffset: 0,
            align: 'center',
            baseline: 'middle',
          },
        );
      }

      const actionsY = panelY + panelH - 84;
      const ngBtnW = 334;
      const ngBtnX = panelX + 28;
      drawOrnatePanel(ctx, ngBtnX, actionsY, ngBtnW, 54, {
        variant: 'gold',
        cornerRivets: false,
        notchCorners: true,
        glowColor: UI_PALETTE.groveEmerald,
      });
      const enterW = drawKeycap(ctx, 'ENTER', ngBtnX + 16, actionsY + 15, {
        size: 'md',
        accentColor: UI_PALETTE.groveEmerald,
      });
      drawPixelText(ctx, 'NEW GAME+', ngBtnX + 28 + enterW, actionsY + 28, {
        font: FONT_14,
        color: UI_PALETTE.expGemHi,
        shadowOffset: 1,
        baseline: 'middle',
      });

      const resetBtnX = ngBtnX + ngBtnW + 16;
      const resetBtnW = panelX + panelW - 28 - resetBtnX;
      drawOrnatePanel(ctx, resetBtnX, actionsY, resetBtnW, 54, {
        variant: 'wood',
        cornerRivets: false,
        notchCorners: true,
      });
      const rW = drawKeycap(ctx, 'R', resetBtnX + 18, actionsY + 15, {
        size: 'md',
        accentColor: UI_PALETTE.gold,
      });
      drawPixelText(ctx, 'FRESH RUN', resetBtnX + 28 + rW, actionsY + 28, {
        font: FONT_14,
        color: UI_PALETTE.goldBright,
        shadowOffset: 1,
        baseline: 'middle',
      });
    } finally {
      ctx.restore();
    }
  }

  /**
   * True Open-Page Illustrated Leather & Parchment Field Journal (ARSENAL / GRIMOIRE / CONTROLS).
   * Silky 5-step smooth spine, balanced 3 emblem tabs, textured parchment grain, ZERO inner
   * bordered rectangle cards (delicate sepia ink dividers only!), and 2x larger 116x72 Combat Art sketches!
   */
  public displayHelp(ctx: CanvasRenderingContext2D, activeTab: number = 0): void {
    ctx.save();
    try {
      ctx.imageSmoothingEnabled = false;
      ctx.globalAlpha = 1;

      const tab = ((Math.floor(activeTab) % 3) + 3) % 3;

      ctx.fillStyle = 'rgba(20, 14, 10, 0.74)';
      ctx.fillRect(0, 0, WIDTH, HEIGHT);

      const journalW = 1004;
      const journalH = 548;
      const journalX = Math.floor((WIDTH - journalW) / 2);
      const journalY = 82;

      const layout = drawLeatherJournal(ctx, journalX, journalY, journalW, journalH, {
        bookmarkColor: UI_PALETTE.hpFill,
        tabs: [
          { label: 'ARSENAL', color: UI_PALETTE.hpFill, active: tab === 0 },
          { label: 'GRIMOIRE', color: UI_PALETTE.groveEmerald, active: tab === 1 },
          { label: 'CONTROLS', color: UI_PALETTE.goldDark, active: tab === 2 },
        ],
      });

      const { leftPage, rightPage } = layout;

      if (tab === 0) {
        this.drawJournalArsenalTab(ctx, leftPage, rightPage);
      } else if (tab === 1) {
        this.drawJournalGrimoireTab(ctx, leftPage, rightPage);
      } else {
        this.drawJournalControlsTab(ctx, leftPage, rightPage);
      }

      // Bottom carved-oak navigation footer
      const footerW = 760;
      const footerH = 42;
      const footerX = Math.floor((WIDTH - footerW) / 2);
      const footerY = 668;
      drawOrnatePanel(ctx, footerX, footerY, footerW, footerH, {
        variant: 'wood',
        cornerRivets: false,
        notchCorners: true,
        alpha: 0.96,
      });

      const fy = footerY + 21;
      let fx = footerX + 94;
      fx += drawKeycap(ctx, 'A / D', fx, fy - 10, { size: 'sm' }) + 8;
      drawBodyText(ctx, 'Flip Page', fx, fy, {
        size: 12,
        bold: true,
        color: UI_PALETTE.parchmentLight,
        baseline: 'middle',
      });
      fx += 108;

      fx += drawKeycap(ctx, '1 · 2 · 3', fx, fy - 10, { size: 'sm' }) + 8;
      drawBodyText(ctx, 'Jump Tab', fx, fy, {
        size: 12,
        bold: true,
        color: UI_PALETTE.parchmentLight,
        baseline: 'middle',
      });
      fx += 104;

      fx += drawKeycap(ctx, 'H / ESC', fx, fy - 10, {
        size: 'sm',
        accentColor: UI_PALETTE.gold,
      }) + 8;
      drawBodyText(ctx, 'Close Journal', fx, fy, {
        size: 12,
        bold: true,
        color: UI_PALETTE.goldBright,
        baseline: 'middle',
      });
    } finally {
      ctx.restore();
    }
  }

  private drawJournalPageHeader(
    ctx: CanvasRenderingContext2D,
    page: { x: number; y: number; w: number; h: number },
    title: string,
    subtitle: string,
  ): number {
    drawPixelText(ctx, title, page.x, page.y, {
      font: FONT_14,
      color: UI_PALETTE.inkSepia,
      shadowOffset: 0,
      baseline: 'top',
    });
    drawBodyText(ctx, subtitle, page.x, page.y + 21, {
      size: 12,
      bold: true,
      color: UI_PALETTE.groveEmeraldLo,
      baseline: 'top',
    });
    ctx.fillStyle = UI_PALETTE.groveEmerald;
    ctx.fillRect(page.x, page.y + 40, page.w, 3);
    ctx.fillStyle = UI_PALETTE.parchmentShadow;
    ctx.fillRect(page.x, page.y + 43, page.w, 1);
    return page.y + 52;
  }

  /**
   * Tab 0 (ARSENAL): Spacious 2-Weapon Orthogonal Showcase (Grove Longsword & Hunter's Longbow
   * + Sword <-> Bow Rhythm Loop) on left + bold 116x72 Combat Art sketches on right!
   */
  private drawJournalArsenalTab(
    ctx: CanvasRenderingContext2D,
    leftPage: { x: number; y: number; w: number; h: number },
    rightPage: { x: number; y: number; w: number; h: number },
  ): void {
    const startY = this.drawJournalPageHeader(
      ctx,
      leftPage,
      'Weapons of the Grove',
      'Instant toggle with Q — Sword & Bow',
    );

    // 1. Grove Longsword Showcase
    const swordY = startY + 8;
    const swordCx = leftPage.x + 36;
    const swordCy = swordY + 46;
    drawPixelRoundel(ctx, swordCx, swordCy, 30, {
      fill: UI_PALETTE.parchmentLight,
      highlight: '#fffdf4',
      shadow: UI_PALETTE.parchmentMid,
      borderColor: UI_PALETTE.gold,
      inkColor: UI_PALETTE.inkOutline,
      pixelSize: 2,
    });
    const swordSurf = this.weaponGraphics[0];
    if (swordSurf) {
      this.drawCenteredIcon(ctx, swordSurf, Rect.fromCenter(swordCx, swordCy, 44, 44), 42);
    }

    const tx = leftPage.x + 78;
    const descW = leftPage.w - 82;
    drawPixelText(ctx, 'Grove Longsword', tx, swordY + 6, {
      font: FONT_12,
      color: UI_PALETTE.inkSepia,
      shadowOffset: 0,
    });
    drawBodyText(ctx, 'Fluid 3-hit arc combo', tx, swordY + 24, {
      size: 11,
      bold: true,
      color: UI_PALETTE.groveEmeraldLo,
    });
    drawBodyText(
      ctx,
      'Fast 8-way sweeping slashes with lunge step-in, cancelable recovery, and a 360° whirlwind finisher. Strikes refill +2 arrows.',
      tx,
      swordY + 43,
      {
        size: 11,
        color: UI_PALETTE.inkMuted,
        lineHeight: 17,
        maxWidth: descW,
      },
    );

    drawJournalRule(ctx, leftPage.x + 4, startY + 126, leftPage.w - 8);

    // 2. Hunter's Longbow Showcase
    const bowY = startY + 140;
    const bowCx = leftPage.x + 36;
    const bowCy = bowY + 46;
    drawPixelRoundel(ctx, bowCx, bowCy, 30, {
      fill: UI_PALETTE.parchmentLight,
      highlight: '#fffdf4',
      shadow: UI_PALETTE.parchmentMid,
      borderColor: UI_PALETTE.gold,
      inkColor: UI_PALETTE.inkOutline,
      pixelSize: 2,
    });
    this.drawBowMedallionIcon(ctx, bowCx, bowCy, 3);

    drawPixelText(ctx, "Hunter's Longbow", tx, bowY + 6, {
      font: FONT_12,
      color: UI_PALETTE.inkSepia,
      shadowOffset: 0,
    });
    drawBodyText(ctx, '8-way draw & Power Shot', tx, bowY + 24, {
      size: 11,
      bold: true,
      color: UI_PALETTE.goldDark,
    });
    drawBodyText(
      ctx,
      'Hold Attack to aim while strafing slowly. Release during the golden flash for a piercing Power Shot. Holds 6 arrows.',
      tx,
      bowY + 43,
      {
        size: 11,
        color: UI_PALETTE.inkMuted,
        lineHeight: 17,
        maxWidth: descW,
      },
    );

    drawJournalRule(ctx, leftPage.x + 4, startY + 260, leftPage.w - 8);

    // 3. Sword <-> Bow Rhythm Loop Callout
    const loopY = startY + 276;
    const loopH = 122;
    drawSoftWell(ctx, leftPage.x + 2, loopY, leftPage.w - 4, loopH, {
      fill: '#e2ecd9',
      innerTopShade: '#b8ccb0',
      bottomBounce: '#f7fbf2',
    });

    drawPixelText(ctx, 'SWORD & BOW RHYTHM', leftPage.x + 16, loopY + 16, {
      font: FONT_11,
      color: UI_PALETTE.groveEmeraldLo,
      shadowOffset: 0,
    });
    // Mini 6-arrow visual motif along top-right of rhythm callout
    const motifStartX = leftPage.x + leftPage.w - 72;
    for (let i = 0; i < 6; i++) {
      drawArrowPip(ctx, motifStartX + i * 9, loopY + 13, true, i >= 4);
    }

    drawBodyText(
      ctx,
      'Slash foes to rapidly refill your quiver (+2 arrows per hit), then weave ranged Power Shots across the grove! Press Q anytime to switch mid-combo.',
      leftPage.x + 16,
      loopY + 40,
      {
        size: 11,
        color: UI_PALETTE.inkSepia,
        lineHeight: 18,
        maxWidth: leftPage.w - 32,
      },
    );

    // Right Page: 3 Large 116x72 Hand-Drawn Combat Art Illustrations directly on open parchment!
    const rStartY = this.drawJournalPageHeader(
      ctx,
      rightPage,
      'Combat Arts',
      'Field techniques forged in woodland duels',
    );

    const arts: ReadonlyArray<{
      kind: CombatArtSketchKind;
      title: string;
      keyLabel: string;
      desc: string;
    }> = [
      {
        kind: 'dodge',
        title: 'Perfect Dodge',
        keyLabel: 'L / C',
        desc: 'Dash cleanly through an enemy blow to recover mana and empower your next strike with a sure crit.',
      },
      {
        kind: 'spin',
        title: 'Spin Charge',
        keyLabel: 'HOLD SPACE',
        desc: 'Hold your strike until golden sparks gather, then release to carve a full whirlwind around you.',
      },
      {
        kind: 'parry',
        title: 'Blade Parry',
        keyLabel: 'SPACE / J',
        desc: 'Slash enemy ink or guardian orbs mid-flight to deflect them back for double damage and a stun.',
      },
    ];

    const artStride = 138;
    for (let i = 0; i < arts.length; i++) {
      const art = arts[i];
      const ay = rStartY + i * artStride;

      // Bold 2x larger 116x72 hand-drawn pixel illustration on left of open page!
      drawCombatArtSketch(ctx, art.kind, rightPage.x + 60, ay + 54);

      const tx = rightPage.x + 130;
      const textColW = rightPage.w - 132;
      drawPixelText(ctx, art.title, tx, ay + 12, {
        font: FONT_11,
        color: UI_PALETTE.inkSepia,
        shadowOffset: 0,
      });
      drawKeycap(ctx, art.keyLabel, rightPage.x + rightPage.w, ay + 6, {
        size: 'sm',
        align: 'right',
      });

      drawBodyText(ctx, art.desc, tx, ay + 36, {
        size: 11,
        color: UI_PALETTE.inkMuted,
        lineHeight: 17,
        maxWidth: textColW,
      });

      if (i < arts.length - 1) {
        drawJournalRule(ctx, rightPage.x + 4, ay + artStride - 10, rightPage.w - 8);
      }
    }
  }

  /**
   * Tab 1 (GRIMOIRE): Open parchment spell catalog & grove lore with delicate sepia ink rules.
   */
  private drawJournalGrimoireTab(
    ctx: CanvasRenderingContext2D,
    leftPage: { x: number; y: number; w: number; h: number },
    rightPage: { x: number; y: number; w: number; h: number },
  ): void {
    const startY = this.drawJournalPageHeader(
      ctx,
      leftPage,
      'Arcane Spells',
      'Cycle active spells anytime with E',
    );

    const spells: ReadonlyArray<{
      name: string;
      key: MagicName;
      index: number;
      desc: string;
    }> = [
      {
        name: 'Flame Pillars',
        key: 'flame',
        index: 0,
        desc: 'Summons five roaring jets of fire that clear brush and scorch foes over time.',
      },
      {
        name: 'Sacred Heal',
        key: 'heal',
        index: 1,
        desc: 'Mends your wounds in emerald light while pushing nearby attackers back.',
      },
      {
        name: 'Frost Nova',
        key: 'frost',
        index: 2,
        desc: 'Unleashes a ring of bitter winter frost that chills and slows nearby foes.',
      },
      {
        name: 'Chain Lightning',
        key: 'thunder',
        index: 3,
        desc: 'Calls leaping arcs of thunder that strike up to four nearby adversaries.',
      },
    ];

    const rowH = 102;
    for (let i = 0; i < spells.length; i++) {
      const sp = spells[i];
      const ry = startY + i * rowH;

      const iconCx = leftPage.x + 32;
      const iconCy = ry + 42;
      drawPixelRoundel(ctx, iconCx, iconCy, 26, {
        fill: UI_PALETTE.woodWell,
        highlight: UI_PALETTE.woodMid,
        shadow: UI_PALETTE.inkOutline,
        borderColor: UI_PALETTE.goldMuted,
        inkColor: UI_PALETTE.inkOutline,
        pixelSize: 2,
      });

      const surf = this.magicGraphics[sp.index];
      if (surf) {
        this.drawCenteredIcon(ctx, surf, Rect.fromCenter(iconCx, iconCy, 36, 36), 34);
      } else if (sp.key === 'frost' || sp.key === 'thunder') {
        drawMagicPixelIcon(ctx, sp.key, iconCx, iconCy, 3);
      }

      const tx = leftPage.x + 70;
      drawPixelText(ctx, sp.name, tx, ry + 12, {
        font: FONT_11,
        color: UI_PALETTE.inkSepia,
        shadowOffset: 0,
      });
      drawBodyText(ctx, `${MAGIC_DATA[sp.key].cost} Mana`, leftPage.x + leftPage.w - 4, ry + 12, {
        size: 11,
        bold: true,
        color: UI_PALETTE.mpLo,
        align: 'right',
      });
      drawBodyText(ctx, sp.desc, tx, ry + 34, {
        size: 11,
        color: UI_PALETTE.inkMuted,
        lineHeight: 17,
        maxWidth: leftPage.w - 74,
      });

      if (i < spells.length - 1) {
        drawJournalRule(ctx, leftPage.x + 6, ry + rowH - 8, leftPage.w - 12);
      }
    }

    const rStartY = this.drawJournalPageHeader(
      ctx,
      rightPage,
      'Grove Field Notes',
      'Relics, shrines, and the Guardian',
    );

    const loreCards: ReadonlyArray<{
      title: string;
      icon: 'shrine' | 'chest' | 'crown';
      desc: string;
    }> = [
      {
        title: 'Ancient Shrines',
        icon: 'shrine',
        desc: 'Three mossy shrines slumber across the valley. Awaken all three to bolster your vitality and summon the Ancient Grove Guardian.',
      },
      {
        title: 'Chests & Relics',
        icon: 'chest',
        desc: 'Six hidden wooden chests conceal rare passive relics—crimson fangs, flame rings, winged boots, and charms that transform combat.',
      },
      {
        title: 'The Grove Guardian',
        icon: 'crown',
        desc: 'Beware its enraged second phase below half health. Vanquishing the Guardian unlocks a fiercer New Game+ run keeping your upgrades.',
      },
    ];

    const stride = 138;
    for (let i = 0; i < loreCards.length; i++) {
      const card = loreCards[i];
      const cy = rStartY + i * stride;

      if (card.icon === 'shrine') {
        drawShrineMiniIcon(ctx, rightPage.x + 4, cy + 8, 2, true);
      } else if (card.icon === 'chest') {
        drawChestMiniIcon(ctx, rightPage.x + 4, cy + 12, 2, true);
      } else {
        drawCrownIcon(ctx, rightPage.x + 4, cy + 11, 2);
      }

      drawPixelText(ctx, card.title, rightPage.x + 36, cy + 14, {
        font: FONT_12,
        color: UI_PALETTE.inkSepia,
        shadowOffset: 0,
      });
      drawBodyText(ctx, card.desc, rightPage.x + 4, cy + 40, {
        size: 12,
        color: UI_PALETTE.inkMuted,
        lineHeight: 19,
        maxWidth: rightPage.w - 8,
      });

      if (i < loreCards.length - 1) {
        drawJournalRule(ctx, rightPage.x + 4, cy + stride - 10, rightPage.w - 8);
      }
    }
  }

  /**
   * Tab 2 (CONTROLS): Open parchment 2-page keycap guide with clean horizontal ink rules.
   */
  private drawJournalControlsTab(
    ctx: CanvasRenderingContext2D,
    leftPage: { x: number; y: number; w: number; h: number },
    rightPage: { x: number; y: number; w: number; h: number },
  ): void {
    const lStartY = this.drawJournalPageHeader(
      ctx,
      leftPage,
      'Movement & Combat',
      'Core hero actions in the grove',
    );

    const combatBindings: ReadonlyArray<{
      keys: readonly string[];
      title: string;
      desc: string;
    }> = [
      { keys: ['WASD', 'ARROWS'], title: 'Move Hero', desc: 'Explore smoothly in eight directions' },
      { keys: ['SPACE', 'J'], title: 'Weapon Strike', desc: 'Sword combo / Spin, or hold to draw Bow' },
      { keys: ['CTRL', 'K'], title: 'Cast Spell', desc: 'Unleash your active arcane spell' },
      { keys: ['L', 'C'], title: 'Quick Dash', desc: 'Evade blows for Perfect Dodge' },
      { keys: ['Q', 'E'], title: 'Switch Gear', desc: 'Toggle Sword/Bow (Q) or cycle spells (E)' },
    ];

    const rowH = 82;
    for (let i = 0; i < combatBindings.length; i++) {
      const bind = combatBindings[i];
      const ry = lStartY + i * rowH;

      let kx = leftPage.x + 4;
      for (const k of bind.keys) {
        kx += drawKeycap(ctx, k, kx, ry + 10, { size: 'md' }) + 6;
      }
      drawPixelText(ctx, bind.title, leftPage.x + 178, ry + 15, {
        font: FONT_11,
        color: UI_PALETTE.inkSepia,
        shadowOffset: 0,
      });
      drawBodyText(ctx, bind.desc, leftPage.x + 4, ry + 44, {
        size: 11,
        color: UI_PALETTE.inkMuted,
      });

      if (i < combatBindings.length - 1) {
        drawJournalRule(ctx, leftPage.x + 4, ry + rowH - 8, leftPage.w - 8);
      }
    }

    const rStartY = this.drawJournalPageHeader(
      ctx,
      rightPage,
      'Adventure & Menus',
      'Exploration, upgrades, and audio',
    );

    const menuBindings: ReadonlyArray<{
      keys: readonly string[];
      title: string;
      desc: string;
    }> = [
      { keys: ['F'], title: 'Interact', desc: 'Open chests and awaken shrines' },
      { keys: ['M'], title: 'Sanctuary', desc: 'Pause and empower hero attributes' },
      { keys: ['TAB'], title: 'World Radar', desc: 'Toggle cartographer field map' },
      { keys: ['H', 'ESC'], title: 'Field Journal', desc: 'Open or close this handbook' },
      { keys: ['N', 'R'], title: 'Audio / Reset', desc: 'Mute sound or restart after defeat' },
    ];

    for (let i = 0; i < menuBindings.length; i++) {
      const bind = menuBindings[i];
      const ry = rStartY + i * rowH;

      let kx = rightPage.x + 4;
      for (const k of bind.keys) {
        kx += drawKeycap(ctx, k, kx, ry + 10, { size: 'md' }) + 6;
      }
      drawPixelText(ctx, bind.title, rightPage.x + 140, ry + 15, {
        font: FONT_11,
        color: UI_PALETTE.inkSepia,
        shadowOffset: 0,
      });
      drawBodyText(ctx, bind.desc, rightPage.x + 4, ry + 44, {
        size: 11,
        color: UI_PALETTE.inkMuted,
      });

      if (i < menuBindings.length - 1) {
        drawJournalRule(ctx, rightPage.x + 4, ry + rowH - 8, rightPage.w - 8);
      }
    }
  }

  /**
   * Warm Dark-Crimson & Carved-Oak Game Over Memorial Plaque.
   */
  public displayGameOver(
    ctx: CanvasRenderingContext2D,
    exp: number,
    isMuted?: boolean,
    summary?: GameOverSummary,
  ): void {
    ctx.save();
    try {
      ctx.imageSmoothingEnabled = false;
      ctx.globalAlpha = 1;

      const vignette = ctx.createRadialGradient(
        WIDTH / 2,
        HEIGHT / 2,
        120,
        WIDTH / 2,
        HEIGHT / 2,
        740,
      );
      vignette.addColorStop(0, 'rgba(26, 12, 10, 0.72)');
      vignette.addColorStop(1, 'rgba(46, 8, 12, 0.90)');
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);

      const panelW = 580;
      const panelH = 334;
      const panelX = Math.floor((WIDTH - panelW) / 2);
      const panelY = Math.floor((HEIGHT - panelH) / 2);
      const centerX = Math.floor(WIDTH / 2);

      drawOrnatePanel(ctx, panelX, panelY, panelW, panelH, {
        variant: 'crimson',
        cornerRivets: true,
        notchCorners: true,
        glowColor: UI_PALETTE.crimson,
      });

      ctx.fillStyle = UI_PALETTE.goldDark;
      ctx.fillRect(panelX + 48, panelY + 34, 180, 3);
      ctx.fillRect(panelX + panelW - 228, panelY + 34, 180, 3);
      ctx.fillStyle = UI_PALETTE.gold;
      ctx.fillRect(panelX + 68, panelY + 32, 140, 2);
      ctx.fillRect(panelX + panelW - 208, panelY + 32, 140, 2);
      drawSkullIcon(ctx, centerX - 11, panelY + 22, 2);

      drawPixelText(ctx, 'GAME OVER', centerX, panelY + 78, {
        font: FONT_36,
        color: UI_PALETTE.hpFill,
        outlineColor: UI_PALETTE.inkOutline,
        outlineWidth: 3,
        shadowOffset: 3,
        align: 'center',
        baseline: 'middle',
      });
      drawPixelText(ctx, 'GAME OVER', centerX, panelY + 76, {
        font: FONT_36,
        color: UI_PALETTE.hpHi,
        shadowOffset: 0,
        align: 'center',
        baseline: 'middle',
      });

      const statCards: Array<{ label: string; value: string; color: string; isExp?: boolean }> = [
        {
          label: 'FINAL EXP',
          value: String(Math.floor(exp)),
          color: UI_PALETTE.expGemHi,
          isExp: true,
        },
      ];
      if (summary?.kills !== undefined) {
        statCards.push({
          label: 'KILLS',
          value: String(summary.kills),
          color: UI_PALETTE.ivory,
        });
      }
      if (summary?.maxCombo !== undefined) {
        statCards.push({
          label: 'MAX COMBO',
          value: `x${summary.maxCombo}`,
          color: UI_PALETTE.goldBright,
        });
      }

      const cardsGap = 12;
      const cardsTotalW = panelW - 64;
      const cardW = Math.floor(
        (cardsTotalW - cardsGap * (statCards.length - 1)) / statCards.length,
      );
      const cardsY = panelY + 116;
      const cardH = 76;

      for (let i = 0; i < statCards.length; i++) {
        const card = statCards[i];
        const cx = panelX + 32 + i * (cardW + cardsGap);
        drawOrnatePanel(ctx, cx, cardsY, cardW, cardH, {
          variant: 'wood',
          cornerRivets: false,
          notchCorners: true,
        });
        drawPixelText(ctx, card.label, cx + Math.floor(cardW / 2), cardsY + 22, {
          font: FONT_9,
          color: UI_PALETTE.muted,
          shadowOffset: 1,
          align: 'center',
          baseline: 'middle',
        });
        if (card.isExp) {
          const valW = measureTextWidth(ctx, card.value, FONT_16, 16);
          const groupLeft = cx + Math.floor((cardW - (valW + 24)) / 2);
          drawGemIcon(ctx, groupLeft, cardsY + 38, 2, UI_PALETTE.expGem);
          drawPixelText(ctx, card.value, groupLeft + 24, cardsY + 48, {
            font: FONT_16,
            color: card.color,
            shadowOffset: 2,
            baseline: 'middle',
          });
        } else {
          drawPixelText(ctx, card.value, cx + Math.floor(cardW / 2), cardsY + 48, {
            font: FONT_16,
            color: card.color,
            shadowOffset: 2,
            align: 'center',
            baseline: 'middle',
          });
        }
      }

      const restartW = 368;
      const restartH = 54;
      const restartX = Math.floor(centerX - restartW / 2);
      const restartY = panelY + 216;
      drawOrnatePanel(ctx, restartX, restartY, restartW, restartH, {
        variant: 'gold',
        cornerRivets: false,
        notchCorners: true,
        glowColor: UI_PALETTE.gold,
      });
      const rKeyW = drawKeycap(ctx, 'R', restartX + 20, restartY + 15, {
        size: 'md',
        accentColor: UI_PALETTE.gold,
      });
      drawPixelText(ctx, 'RESTART ADVENTURE', restartX + 32 + rKeyW, restartY + 28, {
        font: FONT_13,
        color: UI_PALETTE.goldBright,
        shadowOffset: 1,
        baseline: 'middle',
      });

      if (isMuted) {
        drawSpeakerIcon(ctx, centerX - 90, panelY + 288, 2, true);
        drawPixelText(ctx, 'AUDIO MUTED (N)', centerX - 62, panelY + 297, {
          font: FONT_10,
          color: UI_PALETTE.muted,
          shadowOffset: 1,
          baseline: 'middle',
        });
      }
    } finally {
      ctx.restore();
    }
  }
}
