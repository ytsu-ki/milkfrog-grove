import type { InputManager } from './input';
import {
  HEIGHT,
  STAT_ORDER,
  UI_FONT_FAMILY,
  UI_FONT_SIZE,
  UPGRADE_COST_MULTIPLIER,
  UPGRADE_SELECTION_COOLDOWN_MS,
  UPGRADE_STAT_MULTIPLIER,
  WIDTH,
} from './settings';
import { type DrawableImage, type PlayerStats, Rect, type StatName } from './types';
import {
  drawBodyText,
  drawCrownIcon,
  drawGemIcon,
  drawHorizontalJewelBar,
  drawKeycap,
  drawOrnatePanel,
  drawPixelRoundel,
  drawPixelText,
  drawSanctuaryBrazier,
  drawSoftWell,
  drawStatEmblem,
  UI_PALETTE,
} from './uiTheme';

export const SANCTUARY_CARD_WIDTH = Math.floor(WIDTH / 6); // 213
export const SANCTUARY_CARD_HEIGHT = 310;
export const SANCTUARY_CARD_TOP = 88;

const FONT_10 = `10px "${UI_FONT_FAMILY}", monospace`;
const FONT_11 = `11px "${UI_FONT_FAMILY}", monospace`;
const FONT_12 = `12px "${UI_FONT_FAMILY}", monospace`;
const FONT_13 = `13px "${UI_FONT_FAMILY}", monospace`;
const FONT_14 = `14px "${UI_FONT_FAMILY}", monospace`;
const FONT_15 = `15px "${UI_FONT_FAMILY}", monospace`;
const UPGRADE_FONT = `${UI_FONT_SIZE}px "${UI_FONT_FAMILY}", monospace`;

const STAT_BAR_COLORS: Readonly<
  Record<StatName, { fill: string; hi: string; lo: string }>
> = {
  health: { fill: UI_PALETTE.hpFill, hi: UI_PALETTE.hpHi, lo: UI_PALETTE.hpLo },
  energy: { fill: UI_PALETTE.mpFill, hi: UI_PALETTE.mpHi, lo: UI_PALETTE.mpLo },
  attack: { fill: UI_PALETTE.amber, hi: '#ffd29d', lo: '#9c4b14' },
  magic: { fill: UI_PALETTE.violet, hi: '#e3ccff', lo: '#5f3b91' },
  speed: {
    fill: UI_PALETTE.groveEmerald,
    hi: UI_PALETTE.groveEmeraldHi,
    lo: UI_PALETTE.groveEmeraldLo,
  },
};

const STAT_ALTAR_LORE: Readonly<
  Record<
    StatName,
    {
      subtitle: string;
      shortTag: string;
      prose: string;
      benefits: readonly [string, string, string];
    }
  >
> = {
  health: {
    subtitle: 'Vitality & Endurance',
    shortTag: 'Vitality & Healing',
    prose:
      'Fortifies your heart and lifeblood, raising maximum vitality so you withstand fierce Guardian slams while boosting healing from sacred fountains and relics.',
    benefits: ['Higher Max Health', 'Stronger Fountain Heals', 'Longer Boss Survival'],
  },
  energy: {
    subtitle: 'Arcane Mana Reserve',
    shortTag: 'Mana & Dash Pool',
    prose:
      'Deepens your inner mana well, letting you chain Frost Novas, Chain Lightning, and rapid evade dashes through relentless enemy barrages without running dry.',
    benefits: ['Larger Spell Pool', 'More Frequent Dashes', 'Sustained Combo Flow'],
  },
  attack: {
    subtitle: 'Blade & Bow Mastery',
    shortTag: 'Blade & Bow Power',
    prose:
      "Tempers both your longsword and hunter's bow, magnifying arc combos, spin finishers, and piercing Power Shots.",
    benefits: ['Harder Arc Combos', 'Stronger Spin Finishers', 'Piercing Power Shots'],
  },
  magic: {
    subtitle: 'Elemental Resonance',
    shortTag: 'Spell Power & Regen',
    prose:
      'Sharpens arcane focus across all four spells, amplifying Flame Pillars, Frost Nova, Chain Lightning, Sacred Heal restoration, and passive mana recovery.',
    benefits: ['Higher Spell Damage', 'Stronger Sacred Heal', 'Faster Mana Recovery'],
  },
  speed: {
    subtitle: 'Grove Wind Agility',
    shortTag: 'Pace & Agility',
    prose:
      'Lightens your boots with woodland wind, accelerating footwork across the meadow so kiting elites, weaving through ink volleys, and flanking the Guardian feel effortless.',
    benefits: ['Quicker Footwork', 'Tighter Dodge Angles', 'Faster Exploration'],
  },
};

export interface UpgradePlayerState {
  stats: PlayerStats;
  readonly maxStats: Readonly<PlayerStats>;
  upgradeCost: PlayerStats;
  exp: number;
}

export type UpgradeInput = Pick<
  InputManager,
  | 'isLeft'
  | 'isRight'
  | 'isConfirmDown'
  | 'wasLeftJustPressed'
  | 'wasRightJustPressed'
  | 'wasConfirmPressed'
>;

/**
 * Formats stat readouts strictly as clean integers (zero decimal leaks like 172.8 or 4.8).
 */
export function formatStatValue(val: number): string {
  return String(Math.round(val));
}

/**
 * Pure stat upgrade transition matching _reference/python-original/upgrade.py:
 * upgrades only when exp >= upgradeCost[stat] and stats[stat] < maxStats[stat].
 */
export function applyStatUpgrade(
  player: UpgradePlayerState,
  stat: StatName,
): boolean {
  const currentValue = player.stats[stat];
  const maxValue = player.maxStats[stat];
  const cost = player.upgradeCost[stat];

  if (player.exp < cost || currentValue >= maxValue) {
    return false;
  }

  player.exp -= cost;
  player.stats[stat] = Math.min(maxValue, currentValue * UPGRADE_STAT_MULTIPLIER);
  player.upgradeCost[stat] = cost * UPGRADE_COST_MULTIPLIER;
  return true;
}

export class UpgradeItem {
  public readonly rect: Rect;
  public readonly index: number;
  public readonly stat: StatName;

  constructor(
    left: number,
    top: number,
    width: number,
    height: number,
    index: number,
    stat: StatName,
  ) {
    this.rect = new Rect(left, top, width, height);
    this.index = index;
    this.stat = stat;
  }

  public trigger(player: UpgradePlayerState): boolean {
    return applyStatUpgrade(player, this.stat);
  }

  /**
   * Fixed Focus Hierarchy CTA Button:
   * - Selected & Affordable: RADIANT SOLID ANTIQUE-GOLD CTA (`EMPOWER · 100`) — #1 focal point!
   * - Unselected Affordable: calm warm carved-oak button (`100` + gem)
   * - Maxed: LOW-SATURATION MATTE STONE-OLIVE WAX STAMP (`MAXED`) — NEVER steals focus!
   */
  private drawActionButton(
    ctx: CanvasRenderingContext2D,
    cardBottom: number,
    value: number,
    maxValue: number,
    cost: number,
    playerExp: number,
    selected: boolean,
  ): void {
    const centerX = Math.round(this.rect.centerX);
    const btnW = this.rect.width - 28;
    const btnH = 48;
    const btnX = this.rect.x + 14;
    const btnY = cardBottom - 62;
    const isMax = value >= maxValue;

    if (isMax) {
      // Low-saturation matte stone-olive wax stamp (calm, zero focus hijack!)
      ctx.fillStyle = '#3d3a30';
      ctx.fillRect(btnX + 2, btnY, btnW - 4, btnH);
      ctx.fillRect(btnX, btnY + 2, btnW, btnH - 4);

      ctx.fillStyle = '#7d856f';
      ctx.fillRect(btnX + 3, btnY + 3, btnW - 6, btnH - 6);
      ctx.fillStyle = '#969e87';
      ctx.fillRect(btnX + 3, btnY + 3, btnW - 6, 3);
      ctx.fillStyle = '#555c4a';
      ctx.fillRect(btnX + 3, btnY + btnH - 6, btnW - 6, 3);

      drawPixelText(ctx, 'MAXED', centerX, btnY + Math.floor(btnH / 2) + 1, {
        font: FONT_12,
        color: '#ece8da',
        shadowColor: 'rgba(52, 56, 44, 0.85)',
        shadowOffset: 1,
        align: 'center',
        baseline: 'middle',
      });
      return;
    }

    const canAfford = playerExp >= cost;
    const costStr = String(Math.floor(cost));

    if (selected && canAfford) {
      // RADIANT SOLID ANTIQUE-GOLD CTA BUTTON — unmistakably the brightest CTA on screen!
      ctx.save();
      ctx.globalAlpha = 0.28;
      ctx.fillStyle = UI_PALETTE.goldBright;
      ctx.fillRect(btnX - 3, btnY - 2, btnW + 6, btnH + 4);
      ctx.restore();

      ctx.fillStyle = UI_PALETTE.inkOutline;
      ctx.fillRect(btnX + 3, btnY, btnW - 6, btnH);
      ctx.fillRect(btnX, btnY + 3, btnW, btnH - 6);

      ctx.fillStyle = '#f0bc42';
      ctx.fillRect(btnX + 3, btnY + 3, btnW - 6, btnH - 6);
      // Glossy top antique-gold sheen & rich bottom bevel
      ctx.fillStyle = '#fff2b2';
      ctx.fillRect(btnX + 3, btnY + 3, btnW - 6, 4);
      ctx.fillStyle = '#b8841c';
      ctx.fillRect(btnX + 3, btnY + btnH - 7, btnW - 6, 4);

      const ctaLabel = `EMPOWER · ${costStr}`;
      ctx.save();
      ctx.font = FONT_10;
      const measured = ctx.measureText ? ctx.measureText(ctaLabel).width : 0;
      ctx.restore();
      const textW = Math.max(Math.ceil(measured), ctaLabel.length * 10);
      const groupW = 22 + textW;
      const startX = Math.floor(centerX - groupW / 2);

      drawGemIcon(ctx, startX, btnY + Math.floor((btnH - 18) / 2), 2, UI_PALETTE.expGem);
      drawPixelText(ctx, ctaLabel, startX + 22, btnY + Math.floor(btnH / 2) + 1, {
        font: FONT_10,
        color: UI_PALETTE.inkOutline,
        shadowColor: 'rgba(255, 246, 198, 0.55)',
        shadowOffset: 1,
        align: 'left',
        baseline: 'middle',
      });
      return;
    }

    // Calm carved-oak button for unselected or unaffordable cards
    drawOrnatePanel(ctx, btnX, btnY, btnW, btnH, {
      variant: 'wood',
      cornerRivets: false,
      notchCorners: true,
    });

    ctx.save();
    ctx.font = FONT_14;
    const measured = ctx.measureText ? ctx.measureText(costStr).width : 0;
    ctx.restore();
    const textW = Math.max(Math.ceil(measured), costStr.length * 12);
    const groupW = 24 + textW;
    const startX = Math.floor(centerX - groupW / 2);

    drawGemIcon(
      ctx,
      startX,
      btnY + Math.floor((btnH - 18) / 2),
      2,
      canAfford ? UI_PALETTE.expGem : UI_PALETTE.muted,
    );
    drawPixelText(ctx, costStr, startX + 24, btnY + Math.floor(btnH / 2) + 1, {
      font: FONT_14,
      color: canAfford ? UI_PALETTE.ivory : UI_PALETTE.hpHi,
      outlineColor: UI_PALETTE.inkOutline,
      outlineWidth: 1,
      shadowOffset: 1,
      align: 'left',
      baseline: 'middle',
    });
  }

  public draw(
    ctx: CanvasRenderingContext2D,
    selectionIndex: number,
    value: number,
    maxValue: number,
    cost: number,
    playerExp: number = Number.POSITIVE_INFINITY,
  ): void {
    const selected = this.index === selectionIndex;
    const centerX = Math.round(this.rect.centerX);
    const isMax = value >= maxValue;

    // -8px elevation lift ONLY on the selected card
    const drawY = selected ? this.rect.top - 8 : this.rect.top;
    const drawBottom = drawY + this.rect.height;

    // Textured aged-parchment tablet (illuminated bright cream-gold ONLY when selected)
    drawOrnatePanel(ctx, this.rect.x, drawY, this.rect.width, this.rect.height, {
      variant: selected ? 'selected' : 'parchment',
      cornerRivets: true,
      notchCorners: true,
      glowColor: selected ? UI_PALETTE.gold : undefined,
    });

    // 1. Boundary-Breaking Smooth 2px Circular Parchment Stat Medallion (r=28, breaks top edge!)
    const medRadius = 28;
    const medCy = drawY + 6;
    drawPixelRoundel(ctx, centerX, medCy, medRadius, {
      fill: UI_PALETTE.parchmentLight,
      highlight: '#fffdf4',
      shadow: UI_PALETTE.parchmentMid,
      borderColor: selected ? UI_PALETTE.gold : UI_PALETTE.woodLight,
      inkColor: UI_PALETTE.inkOutline,
      pixelSize: 2,
    });
    drawStatEmblem(ctx, this.stat, centerX, medCy, 3);

    // 2. Crisp Stat Title
    drawPixelText(ctx, this.stat.toUpperCase(), centerX, drawY + 54, {
      font: FONT_14,
      color: UI_PALETTE.inkSepia,
      shadowOffset: 0,
      align: 'center',
      baseline: 'middle',
    });

    // 3. Integer Current / Max Pill (zero decimal leaks!)
    const currStr = formatStatValue(value);
    const maxStr = formatStatValue(maxValue);
    const valueLabel = `${currStr}/${maxStr}`;
    const pillW = this.rect.width - 48;
    const pillX = centerX - Math.floor(pillW / 2);
    const pillY = drawY + 72;
    drawSoftWell(ctx, pillX, pillY, pillW, 24, {
      fill: selected ? '#f5e8c8' : UI_PALETTE.parchmentWell,
    });
    drawPixelText(ctx, valueLabel, centerX, pillY + 13, {
      font: FONT_12,
      color: UI_PALETTE.inkSepia,
      shadowOffset: 0,
      align: 'center',
      baseline: 'middle',
    });

    // 4. Clean Integer Delta Preview (e.g. `10 -> 12` / `+20%`, or calm `Maximum`)
    const nextValue = Math.min(maxValue, value * UPGRADE_STAT_MULTIPLIER);
    if (isMax) {
      drawBodyText(ctx, 'Maximum Mastery', centerX, drawY + 116, {
        size: 12,
        bold: true,
        color: '#555c4a',
        align: 'center',
        baseline: 'middle',
      });
    } else {
      drawPixelText(
        ctx,
        `${currStr} -> ${formatStatValue(nextValue)}`,
        centerX,
        drawY + 111,
        {
          font: FONT_13,
          color: UI_PALETTE.groveEmeraldLo,
          shadowOffset: 0,
          align: 'center',
          baseline: 'middle',
        },
      );
      drawBodyText(ctx, '+20% next rank', centerX, drawY + 129, {
        size: 11,
        bold: true,
        color: UI_PALETTE.groveEmerald,
        align: 'center',
        baseline: 'middle',
      });
    }

    // 5. Wide Chunky Horizontal 8-Segment Jewel Progress Bar (168x20)
    const barW = 168;
    const barH = 20;
    const barX = centerX - Math.floor(barW / 2);
    const barY = drawY + 150;
    const palette = STAT_BAR_COLORS[this.stat];

    drawHorizontalJewelBar(ctx, barX, barY, barW, barH, value, maxValue, {
      fillColor: palette.fill,
      hiColor: palette.hi,
      loColor: palette.lo,
      segments: 8,
      frameColor: selected ? UI_PALETTE.goldDark : UI_PALETTE.woodMid,
    });

    // 6. Clean Single-Line Role Tag (detailed breakdown lives in Lower Focus Altar!)
    drawBodyText(ctx, STAT_ALTAR_LORE[this.stat].shortTag, centerX, drawY + 194, {
      size: 12,
      bold: true,
      color: UI_PALETTE.inkMuted,
      align: 'center',
      baseline: 'middle',
    });

    // Subtle hairline separator above CTA
    ctx.fillStyle = UI_PALETTE.parchmentLine;
    ctx.fillRect(this.rect.x + 24, drawY + 218, this.rect.width - 48, 2);

    // 7. Focus-Aware CTA Button / Calm Matte Stone-Olive MAXED Stamp
    this.drawActionButton(ctx, drawBottom, value, maxValue, cost, playerExp, selected);
  }
}

export class Upgrade {
  public readonly items: readonly UpgradeItem[];
  public selectionIndex = 0;
  public canMove = true;

  private readonly player: UpgradePlayerState;
  private readonly input: UpgradeInput;
  private readonly onUpgrade?: (stat: StatName) => void;
  private readonly attributeCount: number;
  private selectionTime = 0;
  private lastTickMs = 0;

  constructor(
    player: UpgradePlayerState,
    input: UpgradeInput,
    onUpgrade?: (stat: StatName) => void,
  ) {
    this.player = player;
    this.input = input;
    this.onUpgrade = onUpgrade;
    this.attributeCount = STAT_ORDER.length;
    this.items = this.createItems();
  }

  private createItems(): UpgradeItem[] {
    const width = SANCTUARY_CARD_WIDTH;
    const height = SANCTUARY_CARD_HEIGHT;
    const top = SANCTUARY_CARD_TOP;
    const increment = Math.floor(WIDTH / this.attributeCount);
    const horizontalPadding = Math.floor((increment - width) / 2);

    return STAT_ORDER.map((stat, index) => {
      const left = index * increment + horizontalPadding;
      return new UpgradeItem(left, top, width, height, index, stat);
    });
  }

  private selectionCooldown(nowMs: number): void {
    if (!this.canMove) {
      if (nowMs - this.selectionTime >= UPGRADE_SELECTION_COOLDOWN_MS) {
        this.canMove = true;
      }
    }
  }

  private handleInput(nowMs: number): void {
    if (!this.canMove) {
      return;
    }

    const moveRight = this.input.isRight() || this.input.wasRightJustPressed();
    const moveLeft = this.input.isLeft() || this.input.wasLeftJustPressed();
    const confirm = this.input.isConfirmDown() || this.input.wasConfirmPressed();

    if (moveRight && this.selectionIndex < this.attributeCount - 1) {
      this.selectionIndex += 1;
      this.canMove = false;
      this.selectionTime = nowMs;
    } else if (moveLeft && this.selectionIndex >= 1) {
      this.selectionIndex -= 1;
      this.canMove = false;
      this.selectionTime = nowMs;
    } else if (confirm) {
      this.canMove = false;
      this.selectionTime = nowMs;
      const item = this.items[this.selectionIndex];
      if (item.trigger(this.player)) {
        this.onUpgrade?.(item.stat);
      }
    }
  }

  /**
   * Processes upgrade menu cursor movement, confirm trigger, and 300ms cooldown.
   * Call during the fixed 60Hz logic tick while the game is paused.
   */
  public update(nowMs: number): void {
    this.lastTickMs = nowMs;
    this.selectionCooldown(nowMs);
    this.handleInput(nowMs);
  }

  /**
   * Direct touch/click handler in logical 1280×720 canvas coordinates:
   * - Tap an unselected stat tablet to select it (or tap its CTA button to empower directly).
   * - Tap the currently selected stat tablet to empower it.
   * - Tap the bottom footer bar to close & resume.
   */
  public handleTap(
    canvasX: number,
    canvasY: number,
    nowMs: number,
  ): 'select' | 'upgrade' | 'close' | 'none' {
    if (canvasY >= 648) {
      return 'close';
    }

    for (const item of this.items) {
      const r = item.rect;
      if (
        canvasX >= r.x &&
        canvasX <= r.x + r.width &&
        canvasY >= r.y &&
        canvasY <= r.y + r.height
      ) {
        const tappedCta = canvasY >= r.y + r.height - 70;
        const alreadySelected = this.selectionIndex === item.index;
        this.selectionIndex = item.index;
        this.selectionTime = nowMs;

        if (alreadySelected || tappedCta) {
          if (item.trigger(this.player)) {
            this.onUpgrade?.(item.stat);
            return 'upgrade';
          }
        }
        return 'select';
      }
    }

    return 'none';
  }

  private drawHeader(ctx: CanvasRenderingContext2D): void {
    const headerX = 21;
    const headerY = 10;
    const headerW = WIDTH - 42;
    const headerH = 42;

    drawOrnatePanel(ctx, headerX, headerY, headerW, headerH, {
      variant: 'gold',
      cornerRivets: false,
      notchCorners: true,
    });

    drawCrownIcon(ctx, headerX + 14, headerY + 13, 2);
    drawPixelText(ctx, 'SANCTUARY OF POWER', headerX + 44, headerY + 22, {
      font: FONT_15,
      color: UI_PALETTE.goldBright,
      outlineColor: UI_PALETTE.inkOutline,
      outlineWidth: 1,
      shadowOffset: 2,
      baseline: 'middle',
    });

    const expStr = String(Math.floor(this.player.exp));
    const rightEdge = headerX + headerW - 16;
    drawPixelText(ctx, expStr, rightEdge, headerY + 22, {
      font: UPGRADE_FONT,
      color: UI_PALETTE.expGemHi,
      outlineColor: UI_PALETTE.inkOutline,
      outlineWidth: 1,
      shadowOffset: 2,
      align: 'right',
      baseline: 'middle',
    });

    ctx.save();
    ctx.font = UPGRADE_FONT;
    const measured = ctx.measureText ? ctx.measureText(expStr).width : 0;
    ctx.restore();
    const expW = Math.max(Math.ceil(measured), expStr.length * 16);
    drawGemIcon(ctx, rightEdge - expW - 26, headerY + 12, 2, UI_PALETTE.expGem);
    drawPixelText(ctx, 'EXP', rightEdge - expW - 34, headerY + 22, {
      font: FONT_11,
      color: UI_PALETTE.parchmentBg,
      shadowOffset: 1,
      align: 'right',
      baseline: 'middle',
    });
  }

  /**
   * Lower Zone — Unified Sanctuary Focus Altar (`x=66, y=418, w=1148, h=216`):
   * Left wing: Hero 3x sprite beside the flickering Sacred Shrine Brazier + live stat summary.
   * Right wing: Rich narrative & concrete perk breakdown ONLY for the currently selected stat!
   */
  private drawFocusAltar(
    ctx: CanvasRenderingContext2D,
    playerPortrait: DrawableImage | null | undefined,
    nowMs: number,
  ): void {
    const altarX = 66;
    const altarY = 418;
    const altarW = 1148;
    const altarH = 216;

    drawOrnatePanel(ctx, altarX, altarY, altarW, altarH, {
      variant: 'parchment',
      cornerRivets: true,
      notchCorners: true,
    });

    // --- Left Wing: Hero Altar & Live Build Summary (w = 290) ---
    const leftX = altarX + 18;
    const leftY = altarY + 16;
    const leftW = 292;
    const leftH = altarH - 32;

    drawSoftWell(ctx, leftX, leftY, leftW, leftH, {
      fill: '#e6d5ac',
      innerTopShade: UI_PALETTE.parchmentShadow,
    });

    // Flickering sacred shrine flame beside the Hero
    drawSanctuaryBrazier(ctx, leftX + 54, leftY + 74, nowMs);

    // Hero 3x sprite standing on a warm mossy stone dais
    const heroCx = leftX + 146;
    const heroCy = leftY + 62;
    ctx.fillStyle = 'rgba(79, 52, 36, 0.22)';
    ctx.fillRect(heroCx - 26, heroCy + 30, 52, 8);
    if (playerPortrait) {
      const spriteSize = 84;
      ctx.drawImage(
        playerPortrait,
        Math.floor(heroCx - spriteSize / 2),
        Math.floor(heroCy - spriteSize / 2),
        spriteSize,
        spriteSize,
      );
    } else {
      drawPixelRoundel(ctx, heroCx, heroCy, 28, {
        fill: '#1b2e24',
        borderColor: UI_PALETTE.gold,
        pixelSize: 2,
      });
      drawGemIcon(ctx, heroCx - 9, heroCy - 9, 2, UI_PALETTE.expGem);
    }

    // Small sacred caption beside hero
    drawPixelText(ctx, 'DOUBAO', leftX + 200, leftY + 34, {
      font: FONT_11,
      color: UI_PALETTE.inkSepia,
      shadowOffset: 0,
    });
    drawBodyText(ctx, 'Sanctuary\nAttunement', leftX + 200, leftY + 52, {
      size: 11,
      bold: true,
      color: UI_PALETTE.groveEmeraldLo,
      lineHeight: 15,
    });

    // Live 2-row integer hero stat summary across bottom of Left Wing
    ctx.fillStyle = UI_PALETTE.parchmentLine;
    ctx.fillRect(leftX + 12, leftY + 120, leftW - 24, 2);

    const s = this.player.stats;
    const row1 = `HP ${formatStatValue(s.health)} · MP ${formatStatValue(s.energy)} · ATK ${formatStatValue(s.attack)}`;
    const row2 = `MAG ${formatStatValue(s.magic)} · SPD ${formatStatValue(s.speed)}`;
    drawPixelText(ctx, row1, leftX + Math.floor(leftW / 2), leftY + 140, {
      font: FONT_10,
      color: UI_PALETTE.inkSepia,
      shadowOffset: 0,
      align: 'center',
      baseline: 'middle',
    });
    drawPixelText(ctx, row2, leftX + Math.floor(leftW / 2), leftY + 162, {
      font: FONT_10,
      color: UI_PALETTE.inkMuted,
      shadowOffset: 0,
      align: 'center',
      baseline: 'middle',
    });

    // --- Vertical Carved Brass Divider ---
    const divX = leftX + leftW + 18;
    ctx.fillStyle = UI_PALETTE.parchmentShadow;
    ctx.fillRect(divX, altarY + 22, 2, altarH - 44);
    ctx.fillStyle = UI_PALETTE.gold;
    ctx.fillRect(divX - 2, altarY + Math.floor(altarH / 2) - 3, 6, 6);

    // --- Right Wing: Focused Breakdown ONLY for the Currently Selected Stat ---
    const selectedItem = this.items[this.selectionIndex] ?? this.items[0];
    const stat = selectedItem.stat;
    const value = this.player.stats[stat];
    const maxValue = this.player.maxStats[stat];
    const isMax = value >= maxValue;
    const nextValue = Math.min(maxValue, value * UPGRADE_STAT_MULTIPLIER);
    const lore = STAT_ALTAR_LORE[stat];

    const rightX = divX + 24;
    const rightW = altarX + altarW - 26 - rightX;

    // Header row: Stat Roundel + Title/Subtitle + Right-Aligned Rank Delta Badge
    drawPixelRoundel(ctx, rightX + 22, altarY + 42, 20, {
      fill: UI_PALETTE.parchmentLight,
      borderColor: UI_PALETTE.gold,
      pixelSize: 2,
    });
    drawStatEmblem(ctx, stat, rightX + 22, altarY + 42, 2);

    drawPixelText(ctx, stat.toUpperCase(), rightX + 52, altarY + 33, {
      font: FONT_15,
      color: UI_PALETTE.inkSepia,
      shadowOffset: 0,
      baseline: 'middle',
    });
    drawBodyText(ctx, `—  ${lore.subtitle}`, rightX + 158, altarY + 33, {
      size: 13,
      bold: true,
      color: UI_PALETTE.groveEmeraldLo,
      baseline: 'middle',
    });

    const rankText = isMax
      ? 'Fully Mastered'
      : `Next Rank: ${formatStatValue(value)} -> ${formatStatValue(nextValue)} (+20%)`;
    drawBodyText(ctx, rankText, rightX + rightW, altarY + 33, {
      size: 13,
      bold: true,
      color: isMax ? '#555c4a' : UI_PALETTE.groveEmeraldLo,
      align: 'right',
      baseline: 'middle',
    });

    // Subtle sepia ink divider beneath header
    ctx.fillStyle = UI_PALETTE.parchmentLine;
    ctx.fillRect(rightX + 52, altarY + 56, rightW - 52, 2);

    // Rich mixed-case RPG description ONLY for the active stat
    drawBodyText(ctx, lore.prose, rightX + 4, altarY + 74, {
      size: 13,
      color: UI_PALETTE.inkSepia,
      lineHeight: 22,
      maxWidth: rightW - 8,
    });

    // 3 Concrete Mechanical Benefit Pills across the bottom of the Right Wing
    const pillGap = 12;
    const pillW = Math.floor((rightW - pillGap * 2) / 3);
    const pillY = altarY + altarH - 56;
    const pillH = 34;

    for (let i = 0; i < lore.benefits.length; i++) {
      const px = rightX + i * (pillW + pillGap);
      drawSoftWell(ctx, px, pillY, pillW, pillH, {
        fill: '#e2ecd9',
        innerTopShade: '#b8ccb0',
        bottomBounce: '#f7fbf2',
      });
      drawBodyText(ctx, `• ${lore.benefits[i]}`, px + Math.floor(pillW / 2), pillY + 17, {
        size: 12,
        bold: true,
        color: UI_PALETTE.groveEmeraldLo,
        align: 'center',
        baseline: 'middle',
      });
    }
  }

  private drawFooter(ctx: CanvasRenderingContext2D): void {
    const footerX = 21;
    const footerY = 656;
    const footerW = WIDTH - 42;
    const footerH = 44;

    drawOrnatePanel(ctx, footerX, footerY, footerW, footerH, {
      variant: 'wood',
      cornerRivets: false,
      notchCorners: true,
      alpha: 0.96,
    });

    const centerY = footerY + 22;
    let cursorX = Math.floor(WIDTH / 2) - 270;

    cursorX += drawKeycap(ctx, 'A / D', cursorX, centerY - 12, { size: 'md' }) + 8;
    drawBodyText(ctx, 'Select Attribute', cursorX, centerY, {
      size: 13,
      bold: true,
      color: UI_PALETTE.ivory,
      baseline: 'middle',
    });
    cursorX += 156;

    cursorX +=
      drawKeycap(ctx, 'SPACE', cursorX, centerY - 12, {
        size: 'md',
        accentColor: UI_PALETTE.groveEmerald,
      }) + 8;
    drawBodyText(ctx, 'Empower', cursorX, centerY, {
      size: 13,
      bold: true,
      color: UI_PALETTE.expGemHi,
      baseline: 'middle',
    });
    cursorX += 102;

    cursorX +=
      drawKeycap(ctx, 'M / ESC', cursorX, centerY - 12, {
        size: 'md',
        accentColor: UI_PALETTE.gold,
      }) + 8;
    drawBodyText(ctx, 'Resume', cursorX, centerY, {
      size: 13,
      bold: true,
      color: UI_PALETTE.goldBright,
      baseline: 'middle',
    });
  }

  /**
   * Renders the Two-Zone Parchment & Oak Sanctuary of Power (5 compact upper Stat Tablets
   * + Unified Lower Focus Altar with Hero sprite, flickering brazier, and focused breakdown).
   */
  public draw(
    ctx: CanvasRenderingContext2D,
    playerPortrait?: DrawableImage | null,
    nowMs: number = this.lastTickMs,
  ): void {
    ctx.save();
    try {
      ctx.imageSmoothingEnabled = false;
      ctx.globalAlpha = 1;

      ctx.fillStyle = 'rgba(22, 15, 10, 0.76)';
      ctx.fillRect(0, 0, WIDTH, HEIGHT);

      this.drawHeader(ctx);

      for (const item of this.items) {
        const value = this.player.stats[item.stat];
        const maxValue = this.player.maxStats[item.stat];
        const cost = this.player.upgradeCost[item.stat];
        item.draw(ctx, this.selectionIndex, value, maxValue, cost, this.player.exp);
      }

      this.drawFocusAltar(ctx, playerPortrait, nowMs);
      this.drawFooter(ctx);
    } finally {
      ctx.restore();
    }
  }

  /**
   * Convenience combined tick + draw helper mirroring original Upgrade.display().
   * Prefer calling update(nowMs) in Level.update() and draw(ctx, portrait, nowMs) in Level.draw().
   */
  public display(
    ctx: CanvasRenderingContext2D,
    nowMs: number,
    playerPortrait?: DrawableImage | null,
  ): void {
    this.update(nowMs);
    this.draw(ctx, playerPortrait, nowMs);
  }
}
