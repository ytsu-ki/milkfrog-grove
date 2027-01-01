import {
  BEST_RECORD_STORAGE_KEY,
  COMBO_TIMEOUT_MS,
  DAY_CYCLE_MS,
  HEIGHT,
  MAP_COLS,
  MAP_ROWS,
  TILESIZE,
  UI_CJK_FONT_FAMILY,
  UI_FONT_FAMILY,
  WIDTH,
} from './settings';
import type {
  BestRecord,
  DirectionName,
  DrawableImage,
  FloatingTextKind,
  LightSource,
  Rect,
  RunRank,
  RunStats,
  Vec2,
} from './types';
import {
  drawPixelArc,
  drawPixelCircle,
  drawPixelLine,
  drawPixelText,
  drawScrollBanner,
  UI_PALETTE,
} from './uiTheme';

interface FloatingTextItem {
  x: number;
  y: number;
  vx: number;
  vy: number;
  text: string;
  kind: FloatingTextKind;
  colorOverride?: string;
  ageMs: number;
  durationMs: number;
}

interface BannerToast {
  title: string;
  subtitle: string;
  color: string;
  ageMs: number;
  durationMs: number;
}

interface SlashArcEffect {
  x: number;
  y: number;
  direction: DirectionName | 'spin' | 'angled';
  color: string;
  radius: number;
  ageMs: number;
  durationMs: number;
  startAngle?: number;
  endAngle?: number;
  sweepDir?: 1 | -1;
}

interface AfterimageEffect {
  image: DrawableImage;
  x: number;
  y: number;
  width: number;
  height: number;
  tint: string;
  ageMs: number;
  durationMs: number;
}

interface ShockwaveEffect {
  x: number;
  y: number;
  maxRadius: number;
  color: string;
  lineWidth: number;
  ageMs: number;
  durationMs: number;
}

interface HitSparkEffect {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  ageMs: number;
  durationMs: number;
}

interface LightningChainEffect {
  points: Vec2[];
  color: string;
  ageMs: number;
  durationMs: number;
}

interface ImpactFlashEffect {
  x: number;
  y: number;
  color: string;
  maxRadius: number;
  ageMs: number;
  durationMs: number;
}

interface DustPuffEffect {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color?: string;
  ageMs: number;
  durationMs: number;
}

interface TreeDebrisEffect {
  x: number;
  y: number;
  groundY: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  color: string;
  shadeColor: string;
  bounced: boolean;
  ageMs: number;
  durationMs: number;
}

export interface AtmosphereMood {
  readonly lowHpRatio?: number;
  readonly bossOverheat?: boolean;
}

interface GrovePetalMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  w: number;
  h: number;
  color: string;
}

interface FireflyMote {
  x: number;
  y: number;
  baseY: number;
  speedX: number;
  phase: number;
  amplitude: number;
  size: number;
}

const RANK_ORDER: Readonly<Record<RunRank, number>> = {
  C: 1,
  B: 2,
  A: 3,
  S: 4,
};

const FLOATING_TEXT_COLORS: Readonly<Record<FloatingTextKind, string>> = {
  damage: '#fffaf0',
  crit: '#ffe066',
  heal: '#63e69e',
  exp: '#ffd269',
  status: '#ffd97d',
  banner: '#ffe066',
};

const PLAYER_HURT_COLOR = '#ff5c66';
const POPUP_OUTLINE_COLOR = '#24160e';
const PIXEL_FONT_STACK = `"${UI_FONT_FAMILY}", "${UI_CJK_FONT_FAMILY}", monospace`;

/**
 * Resolves a guaranteed high-contrast color for every floating combat popup:
 * - Negative player hurt ('-24'): vibrant coral-crimson (#ff5c66)
 * - Normal damage ('25'): bright ivory-white (#fffaf0)
 * - Crit ('26!'): radiant gold (#ffe066)
 * - Heal ('+24'): luminous grove emerald (#63e69e)
 * - Exp ('+120 EXP'): warm honey gold (#ffd269)
 * Never returns dark gray or low-contrast muddy tones.
 */
export function getFloatingTextColor(
  kind: FloatingTextKind,
  text: string,
): string {
  if (text.trim().startsWith('-')) {
    return PLAYER_HURT_COLOR;
  }
  return FLOATING_TEXT_COLORS[kind];
}

const WORLD_WIDTH = MAP_COLS * TILESIZE;
const WORLD_HEIGHT = MAP_ROWS * TILESIZE;

export function createEmptyBestRecord(): BestRecord {
  return {
    bestScore: 0,
    bestRank: 'C',
    fastestWinMs: null,
    highestNgPlus: 0,
    bestCombo: 0,
  };
}

export function computeRunRank(
  stats: Omit<RunStats, 'score' | 'rank'>,
): { score: number; rank: RunRank } {
  const killPoints = Math.max(0, stats.kills) * 100;
  const comboPoints = Math.max(0, stats.maxCombo) * 65;
  const chestPoints = Math.max(0, stats.chestsOpened) * 250;
  const shrinePoints = Math.max(0, stats.shrinesActivated) * 350;
  const bossPoints = stats.bossDefeated ? 2500 : 0;
  const ngPlusPoints = Math.max(0, stats.ngPlusLevel) * 1000;
  const speedBonus = stats.bossDefeated
    ? Math.max(0, Math.round((300000 - Math.max(0, stats.elapsedMs)) / 100))
    : 0;

  const score =
    killPoints +
    comboPoints +
    chestPoints +
    shrinePoints +
    bossPoints +
    ngPlusPoints +
    speedBonus;

  let rank: RunRank = 'C';
  if (score >= 7000 || (stats.bossDefeated && score >= 6000)) {
    rank = 'S';
  } else if (score >= 4500) {
    rank = 'A';
  } else if (score >= 2500) {
    rank = 'B';
  }

  return { score, rank };
}

export function loadBestRecord(): BestRecord {
  if (typeof window === 'undefined') {
    return createEmptyBestRecord();
  }
  try {
    const storage = window.localStorage;
    if (!storage) {
      return createEmptyBestRecord();
    }
    const raw = storage.getItem(BEST_RECORD_STORAGE_KEY);
    if (!raw) {
      return createEmptyBestRecord();
    }
    const parsed = JSON.parse(raw) as Partial<BestRecord>;
    const validRank: RunRank =
      parsed.bestRank === 'S' ||
      parsed.bestRank === 'A' ||
      parsed.bestRank === 'B' ||
      parsed.bestRank === 'C'
        ? parsed.bestRank
        : 'C';
    return {
      bestScore:
        typeof parsed.bestScore === 'number' && Number.isFinite(parsed.bestScore)
          ? Math.max(0, parsed.bestScore)
          : 0,
      bestRank: validRank,
      fastestWinMs:
        typeof parsed.fastestWinMs === 'number' &&
        Number.isFinite(parsed.fastestWinMs) &&
        parsed.fastestWinMs > 0
          ? parsed.fastestWinMs
          : null,
      highestNgPlus:
        typeof parsed.highestNgPlus === 'number' &&
        Number.isFinite(parsed.highestNgPlus)
          ? Math.max(0, parsed.highestNgPlus)
          : 0,
      bestCombo:
        typeof parsed.bestCombo === 'number' && Number.isFinite(parsed.bestCombo)
          ? Math.max(0, parsed.bestCombo)
          : 0,
    };
  } catch {
    return createEmptyBestRecord();
  }
}

export function saveBestRecord(stats: RunStats): BestRecord {
  const prev = loadBestRecord();
  const next: BestRecord = {
    bestScore: Math.max(prev.bestScore, stats.score),
    bestRank:
      RANK_ORDER[stats.rank] > RANK_ORDER[prev.bestRank]
        ? stats.rank
        : prev.bestRank,
    fastestWinMs: stats.bossDefeated
      ? prev.fastestWinMs === null
        ? stats.elapsedMs
        : Math.min(prev.fastestWinMs, stats.elapsedMs)
      : prev.fastestWinMs,
    highestNgPlus: Math.max(prev.highestNgPlus, stats.ngPlusLevel),
    bestCombo: Math.max(prev.bestCombo, stats.maxCombo),
  };

  if (typeof window !== 'undefined') {
    try {
      window.localStorage?.setItem(
        BEST_RECORD_STORAGE_KEY,
        JSON.stringify(next),
      );
    } catch {
      // Ignore storage quota / private-mode restrictions cleanly.
    }
  }

  return next;
}

function createInitialFireflies(count = 44): FireflyMote[] {
  const list: FireflyMote[] = [];
  for (let i = 0; i < count; i++) {
    // Deterministic golden-ratio spread across the map for crisp consistent ambiance
    const gx = ((i * 0.61803398875) % 1) * WORLD_WIDTH;
    const gy = (((i * 0.38196601125) + 0.17) % 1) * WORLD_HEIGHT;
    list.push({
      x: gx,
      y: gy,
      baseY: gy,
      speedX: (i % 2 === 0 ? 1 : -1) * (0.18 + (i % 5) * 0.06),
      phase: i * 1.13,
      amplitude: 12 + (i % 4) * 6,
      size: i % 3 === 0 ? 4 : 3,
    });
  }
  return list;
}

function createInitialGrovePetals(count = 22): GrovePetalMote[] {
  const palette = ['#e8d89b', '#c6df9b', '#f5ebd0', '#a9cf86'];
  const list: GrovePetalMote[] = [];
  for (let i = 0; i < count; i++) {
    list.push({
      x: ((i * 0.7548776662) % 1) * WIDTH,
      y: ((i * 0.5698402909) % 1) * HEIGHT,
      vx: 0.24 + (i % 4) * 0.08,
      vy: 0.14 + (i % 3) * 0.06,
      phase: i * 1.47,
      w: i % 2 === 0 ? 4 : 2,
      h: 2,
      color: palette[i % palette.length],
    });
  }
  return list;
}

function directionToCenterAngle(direction: DirectionName): number {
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

export class JuiceManager {
  // Hitstop
  private hitstopRemainingMs = 0;

  // Screen shake & directional punch kick
  private shakeIntensity = 0;
  private shakeDurationMs = 0;
  private shakeElapsedMs = 0;
  private shakeOffset: Vec2 = { x: 0, y: 0 };
  private kickDx = 0;
  private kickDy = 0;
  private kickDurationMs = 0;
  private kickElapsedMs = 0;

  // Combo tracker
  private comboCount = 0;
  private maxCombo = 0;
  private lastHitMs = -Infinity;

  // Active VFX collections
  private readonly floatingTexts: FloatingTextItem[] = [];
  private activeBanner: BannerToast | null = null;
  private readonly slashArcs: SlashArcEffect[] = [];
  private readonly afterimages: AfterimageEffect[] = [];
  private readonly shockwaves: ShockwaveEffect[] = [];
  private readonly hitSparks: HitSparkEffect[] = [];
  private readonly lightningChains: LightningChainEffect[] = [];
  private readonly impactFlashes: ImpactFlashEffect[] = [];
  private readonly dustPuffs: DustPuffEffect[] = [];
  private readonly treeDebris: TreeDebrisEffect[] = [];
  private readonly fireflies: FireflyMote[] = createInitialFireflies();
  private readonly grovePetals: GrovePetalMote[] = createInitialGrovePetals();
  private lastNowMs = 0;

  // --- Hitstop ---
  public triggerHitstop(ms: number): void {
    if (ms <= 0) {
      return;
    }
    this.hitstopRemainingMs = Math.max(this.hitstopRemainingMs, ms);
  }

  public isHitstopActive(): boolean {
    return this.hitstopRemainingMs > 0;
  }

  /**
   * Advances hitstop timer by dtMs. Returns true if world simulation should pause this tick.
   */
  public consumeTick(dtMs: number): boolean {
    if (this.hitstopRemainingMs <= 0) {
      return false;
    }
    this.hitstopRemainingMs = Math.max(0, this.hitstopRemainingMs - dtMs);
    return true;
  }

  // --- Screen Shake ---
  public addShake(intensity: number, durationMs: number): void {
    if (intensity <= 0 || durationMs <= 0) {
      return;
    }
    const remaining = Math.max(0, this.shakeDurationMs - this.shakeElapsedMs);
    if (intensity >= this.shakeIntensity || remaining <= 0) {
      this.shakeIntensity = intensity;
      this.shakeDurationMs = durationMs;
      this.shakeElapsedMs = 0;
    } else {
      this.shakeDurationMs = Math.max(remaining, durationMs);
      this.shakeElapsedMs = 0;
    }
  }

  public getShakeOffset(): Vec2 {
    let kx = 0;
    let ky = 0;
    if (this.kickDurationMs > 0 && this.kickElapsedMs < this.kickDurationMs) {
      const kRatio = Math.max(0, 1 - this.kickElapsedMs / this.kickDurationMs);
      kx = Math.round(this.kickDx * kRatio);
      ky = Math.round(this.kickDy * kRatio);
    }
    return { x: this.shakeOffset.x + kx, y: this.shakeOffset.y + ky };
  }

  /**
   * Applies a punchy directional screen kick that decays cleanly into getShakeOffset().
   */
  public addDirectionalKick(dx: number, dy: number, durationMs = 110): void {
    if ((dx === 0 && dy === 0) || durationMs <= 0) {
      return;
    }
    this.kickDx = dx;
    this.kickDy = dy;
    this.kickDurationMs = durationMs;
    this.kickElapsedMs = 0;
  }

  // --- Combo System ---
  public registerHit(nowMs: number): number {
    if (
      this.comboCount > 0 &&
      nowMs - this.lastHitMs > COMBO_TIMEOUT_MS
    ) {
      this.comboCount = 0;
    }
    this.comboCount += 1;
    if (this.comboCount > this.maxCombo) {
      this.maxCombo = this.comboCount;
    }
    this.lastHitMs = nowMs;
    return this.comboCount;
  }

  public resetCombo(): void {
    this.comboCount = 0;
    this.lastHitMs = -Infinity;
  }

  public getComboCount(nowMs?: number): number {
    if (
      nowMs !== undefined &&
      this.comboCount > 0 &&
      nowMs - this.lastHitMs > COMBO_TIMEOUT_MS
    ) {
      return 0;
    }
    return this.comboCount;
  }

  public getMaxCombo(): number {
    return this.maxCombo;
  }

  public getComboTimerRatio(nowMs: number): number {
    if (this.comboCount <= 0) {
      return 0;
    }
    const elapsed = nowMs - this.lastHitMs;
    if (elapsed >= COMBO_TIMEOUT_MS) {
      return 0;
    }
    return Math.max(0, Math.min(1, 1 - elapsed / COMBO_TIMEOUT_MS));
  }

  public getExpMultiplier(nowMs?: number): number {
    const combo = this.getComboCount(nowMs);
    return 1 + Math.min(1, Math.floor(combo / 3) * 0.2);
  }

  public getCritBonus(nowMs?: number): number {
    const combo = this.getComboCount(nowMs);
    return Math.min(0.25, Math.floor(combo / 2) * 0.025);
  }

  // --- Floating Text & Screen Banners ---
  private popupSpreadToggle = 1;

  private hasPopupCollision(cx: number, cy: number): boolean {
    for (const existing of this.floatingTexts) {
      if (
        Math.abs(existing.x - cx) < 48 &&
        Math.abs(existing.y - cy) < 26
      ) {
        return true;
      }
    }
    return false;
  }

  public spawnText(
    x: number,
    y: number,
    text: string,
    kind: FloatingTextKind = 'damage',
    colorOverride?: string,
  ): void {
    // Alternate left/right horizontal drift and apply deterministic repulsion offsets
    // whenever another popup is within (dx < 48, dy < 26) so rapid hits never merge.
    this.popupSpreadToggle *= -1;
    const baseX = x + this.popupSpreadToggle * 8;
    const baseY = y - 24;

    const repulsionSlots: ReadonlyArray<readonly [number, number]> = [
      [0, 0],
      [this.popupSpreadToggle * 52, 0],
      [-this.popupSpreadToggle * 52, 0],
      [this.popupSpreadToggle * 28, -28],
      [-this.popupSpreadToggle * 28, -28],
      [this.popupSpreadToggle * 78, -14],
      [-this.popupSpreadToggle * 78, -14],
      [0, -54],
      [this.popupSpreadToggle * 54, -54],
      [-this.popupSpreadToggle * 54, -54],
      [this.popupSpreadToggle * 102, -28],
      [-this.popupSpreadToggle * 102, -28],
    ];

    let spawnX = baseX;
    let spawnY = baseY;
    let placed = false;
    for (const [ox, oy] of repulsionSlots) {
      const candidateX = baseX + ox;
      const candidateY = baseY + oy;
      if (!this.hasPopupCollision(candidateX, candidateY)) {
        spawnX = candidateX;
        spawnY = candidateY;
        placed = true;
        break;
      }
    }
    if (!placed) {
      spawnY = baseY - (this.floatingTexts.length % 4 + 2) * 28;
    }

    const dirSign = spawnX >= x ? 1 : -1;
    const speedX = 78 + Math.random() * 68;
    const vx = dirSign * speedX;
    const isMajor = kind === 'crit' || kind === 'status' || kind === 'banner';
    this.floatingTexts.push({
      x: spawnX,
      y: spawnY,
      vx,
      vy: isMajor ? -102 : -84,
      text,
      kind,
      colorOverride,
      ageMs: 0,
      durationMs: isMajor ? 950 : 780,
    });
  }

  /**
   * Preserved as a silent no-op per user art direction ("不要台词" — pure visual Boss storytelling).
   */
  public spawnMemeText(
    _x: number,
    _y: number,
    _text: string,
    _color = '#e8b339',
  ): void {
    // Intentionally silent: zero floating dialogue or speech bubbles over Milk Frog.
  }

  public getFloatingTextCount(): number {
    return this.floatingTexts.length;
  }

  public getFloatingTexts(): ReadonlyArray<{
    x: number;
    y: number;
    text: string;
    kind: FloatingTextKind;
  }> {
    return this.floatingTexts.map(({ x, y, text, kind }) => ({
      x,
      y,
      text,
      kind,
    }));
  }

  public showBanner(
    title: string,
    subtitle: string,
    color = '#ffd166',
    durationMs = 2600,
  ): void {
    this.activeBanner = {
      title,
      subtitle,
      color,
      ageMs: 0,
      durationMs: Math.max(400, durationMs),
    };
  }

  // --- Visual VFX ---
  public spawnSlashArc(
    x: number,
    y: number,
    direction: DirectionName | 'spin',
    color: string,
    radius = 54,
    durationMs = 155,
  ): void {
    this.slashArcs.push({
      x,
      y,
      direction,
      color,
      radius,
      ageMs: 0,
      durationMs,
    });
  }

  /**
   * Spawns a tapered stepped-pixel crescent slash arc aligned pixel-exact to [startAngle, endAngle].
   */
  public spawnAngledSlashArc(
    x: number,
    y: number,
    startAngle: number,
    endAngle: number,
    color: string,
    radius = 64,
    durationMs = 135,
    sweepDir: 1 | -1 = 1,
  ): void {
    this.slashArcs.push({
      x,
      y,
      direction: 'angled',
      color,
      radius,
      ageMs: 0,
      durationMs,
      startAngle,
      endAngle,
      sweepDir,
    });
  }

  public getSlashArcCount(): number {
    return this.slashArcs.length;
  }

  public spawnAfterimage(
    image: DrawableImage,
    rect: Rect,
    tint = '#56cfe1',
    durationMs = 200,
  ): void {
    this.afterimages.push({
      image,
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
      tint,
      ageMs: 0,
      durationMs,
    });
  }

  public spawnShockwave(
    x: number,
    y: number,
    maxRadius: number,
    color: string,
    durationMs = 360,
    lineWidth = 4,
  ): void {
    this.shockwaves.push({
      x,
      y,
      maxRadius,
      color,
      lineWidth,
      ageMs: 0,
      durationMs,
    });
  }

  public spawnHitSparks(
    x: number,
    y: number,
    color: string,
    count = 8,
  ): void {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / Math.max(1, count) + (Math.random() - 0.5) * 0.6;
      const speed = 90 + Math.random() * 140;
      this.hitSparks.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: i % 2 === 0 ? 4 : 3,
        color,
        ageMs: 0,
        durationMs: 220 + Math.random() * 140,
      });
    }
  }

  public spawnLightningChain(
    points: readonly Vec2[],
    color = '#9ef0ff',
    durationMs = 260,
  ): void {
    if (points.length < 2) {
      return;
    }
    this.lightningChains.push({
      points: points.map((p) => ({ x: p.x, y: p.y })),
      color,
      ageMs: 0,
      durationMs,
    });
  }

  /**
   * Spawns a crisp 2-3 frame additive ('lighter') impact flash core & starburst ring.
   */
  public spawnImpactFlash(
    x: number,
    y: number,
    color: string,
    maxRadius = 28,
    durationMs = 95,
  ): void {
    this.impactFlashes.push({
      x,
      y,
      color,
      maxRadius: Math.max(8, maxRadius),
      ageMs: 0,
      durationMs: Math.max(32, durationMs),
    });
  }

  /**
   * Spawns an energetic directional pixel spark fan spraying along angleRad.
   */
  public spawnDirectionalSparks(
    x: number,
    y: number,
    angleRad: number,
    color: string,
    count = 8,
  ): void {
    for (let i = 0; i < count; i++) {
      const spread = (Math.random() - 0.5) * 1.1;
      const a = angleRad + spread;
      const speed = 135 + Math.random() * 155;
      this.hitSparks.push({
        x,
        y,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        size: i % 3 === 0 ? 4 : 3,
        color: i % 4 === 0 ? '#fffdf4' : color,
        ageMs: 0,
        durationMs: 180 + Math.random() * 130,
      });
    }
  }

  /**
   * Spawns grounded stepped-pixel dust clouds at hero takeoff/landing feet.
   */
  public spawnDustPuff(x: number, y: number, count = 5): void {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / Math.max(1, count) + (Math.random() - 0.5) * 0.6;
      const speed = 28 + Math.random() * 44;
      this.dustPuffs.push({
        x: x + (Math.random() - 0.5) * 12,
        y: y + (Math.random() - 0.5) * 6,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed * 0.5 - 14,
        size: i % 2 === 0 ? 8 : 6,
        ageMs: 0,
        durationMs: 240 + Math.random() * 120,
      });
    }
  }

  /**
   * Spawns a radial burst of chunky 4px earthy dust & pebble clouds on Boss Sky Leap landings.
   */
  public spawnLandingRing(
    x: number,
    y: number,
    radius: number,
    color = '#e8b339',
  ): void {
    const count = 12;
    const startR = Math.max(18, Math.min(44, radius * 0.2));
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (i % 2 === 0 ? 0.08 : -0.08);
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const speed = 95 + (i % 3) * 32;
      this.dustPuffs.push({
        x: x + cos * startR,
        y: y + sin * startR * 0.65,
        vx: cos * speed,
        vy: sin * speed * 0.65 - 18,
        size: i % 2 === 0 ? 12 : 8,
        color: i % 3 === 0 ? color : '#e6d6b3',
        ageMs: 0,
        durationMs: 360 + (i % 3) * 70,
      });

      // Crisp flying stone/ember pebble chips
      this.hitSparks.push({
        x: x + cos * (startR * 0.8),
        y: y + sin * (startR * 0.5),
        vx: cos * (speed * 1.45),
        vy: sin * (speed * 0.9) - 42,
        size: 4,
        color: i % 2 === 0 ? color : '#c2ab82',
        ageMs: 0,
        durationMs: 290 + (i % 3) * 60,
      });
    }
  }

  /**
   * Bursts 15 chunky 4px brown wood-bark splinters and green canopy leaf chunks
   * radially outward with gravity and crisp ground bounce when a Boss smashes a tree!
   */
  public spawnTreeSmash(x: number, y: number): void {
    const barkColors: ReadonlyArray<readonly [string, string]> = [
      ['#8f5c34', '#4d2e17'],
      ['#b68452', '#5e3a1f'],
      ['#6b4426', '#331d0e'],
      ['#a16e40', '#4d2e17'],
    ];
    const leafColors: ReadonlyArray<readonly [string, string]> = [
      ['#58a642', '#2b5924'],
      ['#7bc44c', '#3d7d34'],
      ['#3d7d34', '#22471d'],
    ];

    const totalChunks = 15;
    for (let i = 0; i < totalChunks; i++) {
      const isBark = i < 8;
      const angle =
        (Math.PI * 2 * i) / totalChunks + ((i % 3) - 1) * 0.16;
      const radialSpeed = isBark
        ? 95 + (i % 4) * 32
        : 78 + (i % 4) * 28;
      const [color, shadeColor] = isBark
        ? barkColors[i % barkColors.length]
        : leafColors[i % leafColors.length];
      const spawnY = isBark ? y - 6 - (i % 3) * 8 : y - 24 - (i % 4) * 8;
      const groundY = y + 10 + (i % 4) * 6;
      this.treeDebris.push({
        x: x + Math.cos(angle) * (isBark ? 8 : 14),
        y: spawnY,
        groundY,
        vx: Math.cos(angle) * radialSpeed,
        vy: isBark
          ? -185 - (i % 3) * 42 + Math.sin(angle) * 28
          : -140 - (i % 3) * 38 + Math.sin(angle) * 24,
        w: isBark ? (i % 2 === 0 ? 8 : 4) : 4,
        h: isBark ? 4 : (i % 2 === 0 ? 4 : 6),
        color,
        shadeColor,
        bounced: false,
        ageMs: 0,
        durationMs: isBark ? 560 + (i % 3) * 80 : 620 + (i % 3) * 90,
      });
    }

    // Grounded bark/soil dust burst at the broken stump base
    for (let i = 0; i < 5; i++) {
      const angle = (Math.PI * 2 * i) / 5 + 0.2;
      const speed = 52 + (i % 3) * 22;
      this.dustPuffs.push({
        x: x + Math.cos(angle) * 10,
        y: y + Math.sin(angle) * 6,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed * 0.5 - 16,
        size: i % 2 === 0 ? 10 : 8,
        color: i % 2 === 0 ? '#c2ab82' : '#d8c59e',
        ageMs: 0,
        durationMs: 320 + (i % 3) * 50,
      });
    }
  }

  // --- Day / Night ---
  /**
   * Returns [0, 1] darkness factor over DAY_CYCLE_MS (0 = bright morning, 1 = deepest twilight).
   */
  public getDayNightFactor(nowMs: number): number {
    const cyclePhase = ((nowMs % DAY_CYCLE_MS) + DAY_CYCLE_MS) % DAY_CYCLE_MS;
    const radians = (cyclePhase / DAY_CYCLE_MS) * Math.PI * 2;
    return 0.5 - 0.5 * Math.cos(radians);
  }

  // --- Tick Update ---
  public update(dtMs: number, nowMs: number): void {
    this.lastNowMs = nowMs;
    const dtSec = dtMs / 1000;

    // Combo decay
    if (this.comboCount > 0 && nowMs - this.lastHitMs > COMBO_TIMEOUT_MS) {
      this.comboCount = 0;
    }

    // Screen shake attenuation
    if (this.shakeDurationMs > 0 && this.shakeElapsedMs < this.shakeDurationMs) {
      this.shakeElapsedMs += dtMs;
      const ratio = Math.max(0, 1 - this.shakeElapsedMs / this.shakeDurationMs);
      const amp = this.shakeIntensity * ratio;
      if (amp <= 0.2) {
        this.shakeOffset.x = 0;
        this.shakeOffset.y = 0;
        this.shakeIntensity = 0;
        this.shakeDurationMs = 0;
      } else {
        const angle = nowMs * 0.67 + this.shakeElapsedMs * 0.31;
        this.shakeOffset.x = Math.round(Math.cos(angle) * amp);
        this.shakeOffset.y = Math.round(Math.sin(angle * 1.37) * amp);
      }
    } else {
      this.shakeOffset.x = 0;
      this.shakeOffset.y = 0;
      this.shakeIntensity = 0;
      this.shakeDurationMs = 0;
    }

    if (this.kickDurationMs > 0) {
      this.kickElapsedMs += dtMs;
      if (this.kickElapsedMs >= this.kickDurationMs) {
        this.kickDx = 0;
        this.kickDy = 0;
        this.kickDurationMs = 0;
        this.kickElapsedMs = 0;
      }
    }

    // Floating popups (parabolic arc so multi-hits fan cleanly away from enemy HP bars)
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const item = this.floatingTexts[i];
      item.ageMs += dtMs;
      if (item.ageMs >= item.durationMs) {
        this.floatingTexts.splice(i, 1);
        continue;
      }
      item.x += item.vx * dtSec;
      item.y += item.vy * dtSec;
      item.vy += 185 * dtSec;
      item.vx *= 0.96;
    }

    // Active banner toast
    if (this.activeBanner) {
      this.activeBanner.ageMs += dtMs;
      if (this.activeBanner.ageMs >= this.activeBanner.durationMs) {
        this.activeBanner = null;
      }
    }

    // Slash arcs
    for (let i = this.slashArcs.length - 1; i >= 0; i--) {
      this.slashArcs[i].ageMs += dtMs;
      if (this.slashArcs[i].ageMs >= this.slashArcs[i].durationMs) {
        this.slashArcs.splice(i, 1);
      }
    }

    // Dash afterimages
    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      this.afterimages[i].ageMs += dtMs;
      if (this.afterimages[i].ageMs >= this.afterimages[i].durationMs) {
        this.afterimages.splice(i, 1);
      }
    }

    // Shockwaves
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      this.shockwaves[i].ageMs += dtMs;
      if (this.shockwaves[i].ageMs >= this.shockwaves[i].durationMs) {
        this.shockwaves.splice(i, 1);
      }
    }

    // Hit sparks
    for (let i = this.hitSparks.length - 1; i >= 0; i--) {
      const spark = this.hitSparks[i];
      spark.ageMs += dtMs;
      if (spark.ageMs >= spark.durationMs) {
        this.hitSparks.splice(i, 1);
        continue;
      }
      spark.x += spark.vx * dtSec;
      spark.y += spark.vy * dtSec;
      spark.vx *= 0.88;
      spark.vy *= 0.88;
    }

    // Lightning chains
    for (let i = this.lightningChains.length - 1; i >= 0; i--) {
      this.lightningChains[i].ageMs += dtMs;
      if (this.lightningChains[i].ageMs >= this.lightningChains[i].durationMs) {
        this.lightningChains.splice(i, 1);
      }
    }

    // Additive impact flashes
    for (let i = this.impactFlashes.length - 1; i >= 0; i--) {
      this.impactFlashes[i].ageMs += dtMs;
      if (this.impactFlashes[i].ageMs >= this.impactFlashes[i].durationMs) {
        this.impactFlashes.splice(i, 1);
      }
    }

    // Ground dust puffs
    for (let i = this.dustPuffs.length - 1; i >= 0; i--) {
      const puff = this.dustPuffs[i];
      puff.ageMs += dtMs;
      if (puff.ageMs >= puff.durationMs) {
        this.dustPuffs.splice(i, 1);
        continue;
      }
      puff.x += puff.vx * dtSec;
      puff.y += puff.vy * dtSec;
      puff.vx *= 0.88;
      puff.vy *= 0.9;
    }

    // Tree smash wood-bark splinters & canopy leaf chunks (gravity + crisp bounce)
    for (let i = this.treeDebris.length - 1; i >= 0; i--) {
      const chunk = this.treeDebris[i];
      chunk.ageMs += dtMs;
      if (chunk.ageMs >= chunk.durationMs) {
        this.treeDebris.splice(i, 1);
        continue;
      }
      chunk.x += chunk.vx * dtSec;
      chunk.y += chunk.vy * dtSec;
      chunk.vy += 640 * dtSec;
      chunk.vx *= 0.975;
      if (chunk.y >= chunk.groundY && chunk.vy > 0) {
        chunk.y = chunk.groundY;
        if (!chunk.bounced) {
          chunk.bounced = true;
          chunk.vy = -Math.max(48, Math.abs(chunk.vy) * 0.42);
          chunk.vx *= 0.68;
        } else {
          chunk.vy = 0;
          chunk.vx *= 0.72;
        }
      }
    }

    // Ambient fireflies & sunlit grove breeze petals
    const tickRatio = dtMs / 16.667;
    for (const mote of this.fireflies) {
      mote.x += mote.speedX * tickRatio;
      if (mote.x < 0) mote.x += WORLD_WIDTH;
      if (mote.x > WORLD_WIDTH) mote.x -= WORLD_WIDTH;
      mote.y = mote.baseY + Math.sin(nowMs * 0.0018 + mote.phase) * mote.amplitude;
    }
    for (const petal of this.grovePetals) {
      petal.x += (petal.vx + Math.sin(nowMs * 0.0014 + petal.phase) * 0.14) * tickRatio;
      petal.y += (petal.vy + Math.cos(nowMs * 0.0019 + petal.phase) * 0.08) * tickRatio;
      if (petal.x > WIDTH + 8) petal.x = -8;
      if (petal.y > HEIGHT + 8) petal.y = -8;
    }
  }

  // --- Rendering Layers ---
  public drawWorldUnderlay(
    ctx: CanvasRenderingContext2D,
    offset: Vec2,
  ): void {
    ctx.save();
    ctx.imageSmoothingEnabled = false;

    // Expanding ground shockwaves (unified 4px chunky stepped-pixel circles — zero Mixels)
    for (const wave of this.shockwaves) {
      const progress = Math.min(1, wave.ageMs / wave.durationMs);
      const radius = Math.max(8, wave.maxRadius * progress);
      const alpha = Math.max(0, 1 - progress);
      const sx = Math.floor(wave.x - offset.x);
      const sy = Math.floor(wave.y - offset.y);

      if (radius > 12) {
        ctx.globalAlpha = alpha * 0.14;
        drawPixelCircle(ctx, sx, sy, radius - 4, wave.color, 4, true);
      }

      ctx.globalAlpha = alpha * 0.9;
      drawPixelCircle(ctx, sx, sy, radius, wave.color, 4, false);
      if (wave.lineWidth >= 4 && radius > 12) {
        ctx.globalAlpha = alpha * 0.55;
        drawPixelCircle(ctx, sx, sy, radius - 4, wave.color, 4, false);
      }
    }

    // Dash afterimages
    for (const ghost of this.afterimages) {
      const progress = Math.min(1, ghost.ageMs / ghost.durationMs);
      const alpha = Math.max(0, (1 - progress) * 0.55);
      const sx = Math.floor(ghost.x - offset.x);
      const sy = Math.floor(ghost.y - offset.y);

      ctx.globalAlpha = alpha * 0.35;
      ctx.fillStyle = ghost.tint;
      ctx.fillRect(
        sx + Math.floor(ghost.width * 0.2),
        sy + Math.floor(ghost.height * 0.2),
        Math.floor(ghost.width * 0.6),
        Math.floor(ghost.height * 0.65),
      );

      ctx.globalAlpha = alpha;
      ctx.drawImage(ghost.image, sx, sy, ghost.width, ghost.height);
    }

    // Grounded stepped-pixel dust puffs (Dash takeoff / Sword Lunge footwork)
    for (const puff of this.dustPuffs) {
      const progress = Math.min(1, puff.ageMs / puff.durationMs);
      const alpha = Math.max(0, (1 - progress) * 0.72);
      const size = Math.max(4, Math.round((puff.size * (1 - progress * 0.45)) / 2) * 2);
      const sx = Math.floor(puff.x - offset.x - size / 2);
      const sy = Math.floor(puff.y - offset.y - size / 2);

      ctx.globalAlpha = alpha * 0.55;
      ctx.fillStyle = '#7d684c';
      ctx.fillRect(sx - 2, sy + 2, size + 2, size);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = puff.color ?? '#e6d6b3';
      ctx.fillRect(sx, sy, size, size);
    }

    ctx.restore();
  }

  public drawWorldOverlay(
    ctx: CanvasRenderingContext2D,
    offset: Vec2,
  ): void {
    ctx.save();
    ctx.imageSmoothingEnabled = false;

    // Weapon slash arcs & 360° spin rings (unified 4px chunky stepped-pixel sweeps)
    for (const arc of this.slashArcs) {
      const progress = Math.min(1, arc.ageMs / arc.durationMs);
      const alpha = Math.max(0, 1 - progress);
      const sx = Math.floor(arc.x - offset.x);
      const sy = Math.floor(arc.y - offset.y);

      if (arc.direction === 'spin') {
        const spinOffset = progress * Math.PI * 2;
        ctx.globalAlpha = alpha * 0.88;
        drawPixelArc(
          ctx,
          sx,
          sy,
          arc.radius,
          spinOffset,
          spinOffset + Math.PI * 1.65,
          arc.color,
          4,
          2,
        );

        ctx.globalAlpha = alpha;
        drawPixelArc(
          ctx,
          sx,
          sy,
          arc.radius - 8,
          spinOffset + 0.2,
          spinOffset + Math.PI * 1.45,
          '#fffdf4',
          4,
          1,
        );
      } else if (
        arc.direction === 'angled' &&
        arc.startAngle !== undefined &&
        arc.endAngle !== undefined
      ) {
        const span = arc.endAngle - arc.startAngle;
        const headT = Math.min(1, progress * 1.35);
        const tailT = Math.max(0, progress * 0.9 - 0.12);
        const a0 = arc.startAngle + span * tailT;
        const a1 = arc.startAngle + span * headT;

        ctx.globalAlpha = alpha * 0.88;
        drawPixelArc(ctx, sx, sy, arc.radius, a0, a1, arc.color, 4, 2);

        ctx.globalAlpha = alpha;
        drawPixelArc(
          ctx,
          sx,
          sy,
          Math.max(8, arc.radius - 4),
          arc.startAngle + span * Math.min(headT, tailT + 0.12),
          a1,
          '#fffdf4',
          3,
          1,
        );
      } else {
        const centerAngle = directionToCenterAngle(
          arc.direction === 'angled' ? 'down' : arc.direction,
        );
        const halfSpread = 1.05;
        const startAngle = centerAngle - halfSpread + progress * 0.45;
        const endAngle = centerAngle + halfSpread * (0.35 + progress * 0.75);

        ctx.globalAlpha = alpha * 0.88;
        drawPixelArc(
          ctx,
          sx,
          sy,
          arc.radius,
          startAngle,
          endAngle,
          arc.color,
          4,
          2,
        );

        ctx.globalAlpha = alpha;
        drawPixelArc(
          ctx,
          sx,
          sy,
          arc.radius - 8,
          startAngle + 0.1,
          endAngle,
          '#fffdf4',
          4,
          1,
        );
      }
    }

    // Additive ('lighter') glow pass: Lightning chains & Impact Flashes
    if (this.lightningChains.length > 0 || this.impactFlashes.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // Lightning chains (chunky 4px stepped Bresenham pixel blocks + 4px sparks)
      for (const chain of this.lightningChains) {
        const progress = Math.min(1, chain.ageMs / chain.durationMs);
        const alpha = Math.max(0, 1 - progress);

        for (let seg = 0; seg < chain.points.length - 1; seg++) {
          const a = chain.points[seg];
          const b = chain.points[seg + 1];
          const ax = a.x - offset.x;
          const ay = a.y - offset.y;
          const bx = b.x - offset.x;
          const by = b.y - offset.y;

          const steps = 6;
          const jagged: Vec2[] = [{ x: ax, y: ay }];
          const dx = bx - ax;
          const dy = by - ay;
          const len = Math.hypot(dx, dy) || 1;
          const nx = -dy / len;
          const ny = dx / len;

          for (let s = 1; s < steps; s++) {
            const t = s / steps;
            const jitter =
              Math.sin(s * 5.7 + seg * 3.1 + Math.floor(chain.ageMs / 35) * 2.3) *
              16;
            jagged.push({
              x: ax + dx * t + nx * jitter,
              y: ay + dy * t + ny * jitter,
            });
          }
          jagged.push({ x: bx, y: by });

          for (let k = 0; k < jagged.length - 1; k++) {
            const p0 = jagged[k];
            const p1 = jagged[k + 1];
            ctx.globalAlpha = alpha * 0.7;
            drawPixelLine(ctx, p0.x, p0.y, p1.x, p1.y, chain.color, 8);
            ctx.globalAlpha = alpha;
            drawPixelLine(ctx, p0.x, p0.y, p1.x, p1.y, '#fffdf4', 4);
          }

          ctx.globalAlpha = alpha * 0.92;
          for (let k = 1; k < jagged.length - 1; k++) {
            const jx = Math.round(jagged[k].x / 4) * 4;
            const jy = Math.round(jagged[k].y / 4) * 4;
            ctx.fillStyle = k % 2 === 0 ? UI_PALETTE.goldBright : chain.color;
            ctx.fillRect(jx + (k % 2 === 0 ? 8 : -12), jy - 8, 4, 4);
          }
        }
      }

      // Additive 2-3 frame impact flash cores & pixel starburst rings
      for (const flash of this.impactFlashes) {
        const progress = Math.min(1, flash.ageMs / flash.durationMs);
        const alpha = Math.max(0, 1 - progress);
        const sx = Math.floor(flash.x - offset.x);
        const sy = Math.floor(flash.y - offset.y);
        const ringR = Math.max(8, flash.maxRadius * (0.35 + progress * 0.75));
        const coreR = Math.max(4, flash.maxRadius * 0.45 * (1 - progress * 0.6));

        ctx.globalAlpha = alpha * 0.78;
        drawPixelCircle(ctx, sx, sy, ringR, flash.color, 4, false);
        ctx.globalAlpha = alpha * 0.9;
        drawPixelCircle(ctx, sx, sy, coreR, '#fffdf4', 4, true);

        // Crisp additive 4-point cross flare
        const rayLen = Math.round(ringR * 1.15);
        ctx.fillStyle = flash.color;
        ctx.globalAlpha = alpha * 0.85;
        ctx.fillRect(sx - rayLen, sy - 2, rayLen * 2, 4);
        ctx.fillRect(sx - 2, sy - rayLen, 4, rayLen * 2);
      }

      ctx.restore();
    }

    // Crisp pixel hit sparks
    for (const spark of this.hitSparks) {
      const progress = Math.min(1, spark.ageMs / spark.durationMs);
      ctx.globalAlpha = Math.max(0, 1 - progress);
      ctx.fillStyle = spark.color;
      ctx.fillRect(
        Math.floor(spark.x - offset.x - spark.size / 2),
        Math.floor(spark.y - offset.y - spark.size / 2),
        spark.size,
        spark.size,
      );
    }

    // Chunky 4px tree-smash wood splinters & canopy leaves
    for (const chunk of this.treeDebris) {
      const progress = Math.min(1, chunk.ageMs / chunk.durationMs);
      const alpha = progress < 0.72 ? 1 : Math.max(0, (1 - progress) / 0.28);
      const sx = Math.round((chunk.x - offset.x - chunk.w / 2) / 2) * 2;
      const sy = Math.round((chunk.y - offset.y - chunk.h / 2) / 2) * 2;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = chunk.shadeColor;
      ctx.fillRect(sx, sy + 2, chunk.w, chunk.h);
      ctx.fillStyle = chunk.color;
      ctx.fillRect(sx, sy, chunk.w, chunk.h);
    }

    // Floating damage / crit / heal / exp / status popups with unified high-contrast colors & crisp 2px espresso outline
    for (const popup of this.floatingTexts) {
      const progress = Math.min(1, popup.ageMs / popup.durationMs);
      const alpha = progress < 0.82 ? 1 : Math.max(0, (1 - progress) / 0.18);
      const isCrit = popup.kind === 'crit';
      const fontSize = isCrit ? 17 : 14;
      const sx = Math.floor(popup.x - offset.x);
      const sy = Math.floor(popup.y - offset.y);

      const popRatio = Math.min(1, popup.ageMs / 120);
      const popScale =
        popRatio < 1
          ? (isCrit ? 1.28 : 1.12) - (isCrit ? 0.28 : 0.12) * popRatio
          : 1;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(sx, sy);
      ctx.scale(popScale, popScale);

      // Crisp 4-point pixel sparkles flanking crit popups
      if (isCrit && progress < 0.7) {
        const twinkle = 0.65 + 0.35 * Math.sin(popup.ageMs * 0.04);
        const span = Math.max(22, popup.text.length * 6 + 8);
        ctx.save();
        ctx.globalAlpha = alpha * twinkle;
        for (const side of [-1, 1] as const) {
          const starX = side * span;
          const starY = -2;
          ctx.fillStyle = '#ffe066';
          ctx.fillRect(starX - 3, starY, 6, 2);
          ctx.fillRect(starX - 1, starY - 2, 2, 6);
        }
        ctx.restore();
      }

      drawPixelText(ctx, popup.text, 0, 0, {
        font: `${fontSize}px ${PIXEL_FONT_STACK}`,
        color:
          popup.colorOverride ?? getFloatingTextColor(popup.kind, popup.text),
        outlineColor: POPUP_OUTLINE_COLOR,
        outlineWidth: 2,
        shadowColor: 'rgba(36, 22, 14, 0.92)',
        shadowOffset: 2,
        align: 'center',
        baseline: 'middle',
      });

      ctx.restore();
    }

    ctx.restore();
  }

  public drawAtmosphere(
    ctx: CanvasRenderingContext2D,
    lights: readonly LightSource[],
    offset: Vec2,
    nowMs: number = this.lastNowMs,
    mood?: AtmosphereMood,
  ): void {
    ctx.save();
    ctx.imageSmoothingEnabled = false;

    const darkness = this.getDayNightFactor(nowMs);

    // Subtle twilight tint (capped at 0.34 alpha so combat readability stays sharp)
    if (darkness > 0.03) {
      ctx.fillStyle = `rgba(14, 22, 54, ${(darkness * 0.34).toFixed(3)})`;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
    }

    // Warm additive glow pools around player, flames, shrines, fountains, and boss
    if (lights.length > 0 && darkness > 0.06 && typeof ctx.createRadialGradient === 'function') {
      ctx.globalCompositeOperation = 'lighter';
      for (const light of lights) {
        const sx = light.x - offset.x;
        const sy = light.y - offset.y;
        if (
          sx < -light.radius ||
          sx > WIDTH + light.radius ||
          sy < -light.radius ||
          sy > HEIGHT + light.radius
        ) {
          continue;
        }
        const strength = (light.intensity ?? 1) * darkness * 0.24;
        if (strength <= 0.01) {
          continue;
        }
        const grad = ctx.createRadialGradient(sx, sy, 4, sx, sy, light.radius);
        grad.addColorStop(0, light.color);
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.globalAlpha = Math.min(0.45, strength);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(sx, sy, light.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
    }

    // Drifting ambient fireflies (gentle golden motes by day, brighter glowing fireflies at dusk/night)
    const fireflyBaseAlpha = 0.22 + darkness * 0.68;
    for (const mote of this.fireflies) {
      const sx = Math.floor(mote.x - offset.x);
      const sy = Math.floor(mote.y - offset.y);
      if (sx < -16 || sx > WIDTH + 16 || sy < -16 || sy > HEIGHT + 16) {
        continue;
      }
      const pulse = 0.55 + 0.45 * Math.sin(nowMs * 0.0045 + mote.phase * 2.1);
      const alpha = fireflyBaseAlpha * pulse;

      // Soft outer pixel halo
      ctx.globalAlpha = alpha * 0.32;
      ctx.fillStyle = '#caff70';
      ctx.fillRect(sx - 2, sy - 2, mote.size + 4, mote.size + 4);

      // Bright core pixel
      ctx.globalAlpha = Math.min(1, alpha);
      ctx.fillStyle = '#fff3b0';
      ctx.fillRect(sx, sy, mote.size, mote.size);
    }

    // Gentle sunlit grove breeze petals / warm golden-sage floating motes
    const petalFade = Math.max(0.22, 0.52 - darkness * 0.22);
    for (const petal of this.grovePetals) {
      const px = Math.round(petal.x / 2) * 2;
      const py = Math.round(petal.y / 2) * 2;
      const shimmer = 0.65 + 0.35 * Math.sin(nowMs * 0.003 + petal.phase);
      ctx.globalAlpha = petalFade * shimmer;
      ctx.fillStyle = petal.color;
      ctx.fillRect(px, py, petal.w, petal.h);
    }

    // Subtle warm framing screen vignette (max 0.15 corner alpha, crystal clear center)
    if (typeof ctx.createRadialGradient === 'function') {
      ctx.globalAlpha = 1;
      const vignette = ctx.createRadialGradient(
        WIDTH / 2,
        HEIGHT / 2,
        HEIGHT * 0.44,
        WIDTH / 2,
        HEIGHT / 2,
        WIDTH * 0.62,
      );
      vignette.addColorStop(0, 'rgba(26, 18, 12, 0)');
      vignette.addColorStop(0.75, 'rgba(26, 18, 12, 0.04)');
      vignette.addColorStop(1, 'rgba(26, 18, 12, 0.15)');
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);

      // Low-HP pulsing crimson heartbeat edge vignette (<= 0.18 alpha at edges)
      const lowHpRatio = mood?.lowHpRatio;
      if (lowHpRatio !== undefined && lowHpRatio > 0 && lowHpRatio < 0.3) {
        const urgency = 1 - lowHpRatio / 0.3;
        const beat = 0.55 + 0.45 * Math.sin(nowMs * 0.009);
        const edgeAlpha = Math.min(0.18, (0.09 + urgency * 0.09) * beat);
        const hpVig = ctx.createRadialGradient(
          WIDTH / 2,
          HEIGHT / 2,
          HEIGHT * 0.42,
          WIDTH / 2,
          HEIGHT / 2,
          WIDTH * 0.6,
        );
        hpVig.addColorStop(0, 'rgba(180, 22, 34, 0)');
        hpVig.addColorStop(1, `rgba(180, 22, 34, ${edgeAlpha.toFixed(3)})`);
        ctx.fillStyle = hpVig;
        ctx.fillRect(0, 0, WIDTH, HEIGHT);
      }

      // Phase 3 Milk Frog Overheat (红温) warm volcanic amber-crimson edge haze + rising embers
      if (mood?.bossOverheat) {
        const boil = 0.65 + 0.35 * Math.sin(nowMs * 0.007);
        const heatAlpha = Math.min(0.12, 0.115 * boil);
        const heatVig = ctx.createRadialGradient(
          WIDTH / 2,
          HEIGHT / 2,
          HEIGHT * 0.45,
          WIDTH / 2,
          HEIGHT / 2,
          WIDTH * 0.62,
        );
        heatVig.addColorStop(0, 'rgba(217, 56, 36, 0)');
        heatVig.addColorStop(1, `rgba(217, 56, 36, ${heatAlpha.toFixed(3)})`);
        ctx.fillStyle = heatVig;
        ctx.fillRect(0, 0, WIDTH, HEIGHT);

        // Occasional rising 4px volcanic ember sparks along screen left/right margins
        for (let i = 0; i < 8; i++) {
          const cycle = ((nowMs * 0.055 + i * 97) % (HEIGHT + 40));
          const ey = Math.round((HEIGHT + 16 - cycle) / 4) * 4;
          const onRight = i % 2 === 1;
          const margin = 16 + ((i * 29) % 88);
          const drift = Math.round(Math.sin(nowMs * 0.004 + i * 1.9) * 10);
          const ex = Math.round(((onRight ? WIDTH - margin : margin) + drift) / 4) * 4;
          const fade = Math.max(0, Math.min(1, ey / 140) * Math.min(1, (HEIGHT - ey) / 100));
          ctx.globalAlpha = fade * 0.65;
          ctx.fillStyle = i % 3 === 0 ? '#ffe066' : '#ff6b4a';
          ctx.fillRect(ex, ey, 4, 4);
        }
      }
    }

    ctx.restore();
  }

  public drawScreenBanners(ctx: CanvasRenderingContext2D): void {
    const banner = this.activeBanner;
    if (!banner) {
      return;
    }

    const fadeInRatio = Math.min(1, banner.ageMs / 200);
    const fadeOutRatio = Math.min(
      1,
      Math.max(0, (banner.durationMs - banner.ageMs) / 360),
    );
    const alpha = Math.min(fadeInRatio, fadeOutRatio);
    if (alpha <= 0.01) {
      return;
    }

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = alpha;

    // Slim, airy Aged-Parchment Scroll Ribbon (shifted 8px clear below the Boss HP Bar brass rim!)
    const panelW = banner.subtitle.length > 18 ? 420 : 360;
    const panelH = 46;
    const slideOffset = Math.round((1 - fadeInRatio) * -10);
    const panelY = 76 + slideOffset;

    drawScrollBanner(ctx, WIDTH / 2, panelY, panelW, panelH, banner.color);

    drawPixelText(
      ctx,
      banner.title,
      WIDTH / 2,
      banner.subtitle ? panelY + 17 : panelY + panelH / 2,
      {
        font: `12px ${PIXEL_FONT_STACK}`,
        color: UI_PALETTE.inkSepia,
        shadowColor: 'rgba(255, 253, 244, 0.55)',
        shadowOffset: 1,
        align: 'center',
        baseline: 'middle',
      },
    );

    if (banner.subtitle) {
      drawPixelText(ctx, banner.subtitle, WIDTH / 2, panelY + 33, {
        font: `12px ${PIXEL_FONT_STACK}`,
        color: UI_PALETTE.inkMuted,
        shadowOffset: 0,
        align: 'center',
        baseline: 'middle',
      });
    }

    ctx.restore();
  }

  public clear(): void {
    this.hitstopRemainingMs = 0;
    this.shakeIntensity = 0;
    this.shakeDurationMs = 0;
    this.shakeElapsedMs = 0;
    this.shakeOffset = { x: 0, y: 0 };
    this.kickDx = 0;
    this.kickDy = 0;
    this.kickDurationMs = 0;
    this.kickElapsedMs = 0;
    this.comboCount = 0;
    this.maxCombo = 0;
    this.lastHitMs = -Infinity;
    this.floatingTexts.length = 0;
    this.activeBanner = null;
    this.slashArcs.length = 0;
    this.afterimages.length = 0;
    this.shockwaves.length = 0;
    this.hitSparks.length = 0;
    this.lightningChains.length = 0;
    this.impactFlashes.length = 0;
    this.dustPuffs.length = 0;
    this.treeDebris.length = 0;
  }
}
