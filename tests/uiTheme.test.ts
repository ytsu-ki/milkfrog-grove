import { describe, expect, it, vi } from 'vitest';

import { getFloatingTextColor, JuiceManager } from '../src/juice';
import { RELIC_ORDER, STAT_ORDER } from '../src/settings';
import {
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
  drawHorizontalJewelBar,
  drawKeycap,
  drawLeatherJournal,
  drawMagicPixelIcon,
  drawManaIcon,
  drawOrnatePanel,
  drawParchmentSurface,
  drawPixelArc,
  drawPixelCircle,
  drawPixelDashedCircle,
  drawPixelLine,
  drawPixelRoundel,
  drawPixelText,
  drawRelicPixelIcon,
  drawSanctuaryBrazier,
  drawScrollBanner,
  drawShrineMiniIcon,
  drawSkullIcon,
  drawSoftWell,
  drawSpeakerIcon,
  drawStatEmblem,
  drawTitleCrest,
  type OrnatePanelVariant,
  UI_FONTS,
  UI_PALETTE,
} from '../src/uiTheme';

interface MockCanvasState {
  ctx: CanvasRenderingContext2D;
  saveCount: number;
  restoreCount: number;
  fillRectCalls: number;
  fillTextCalls: number;
  renderedTexts: string[];
  arcCalls: number;
  strokeCalls: number;
}

function createMockCanvasContext(): MockCanvasState {
  const state: MockCanvasState = {
    ctx: null as unknown as CanvasRenderingContext2D,
    saveCount: 0,
    restoreCount: 0,
    fillRectCalls: 0,
    fillTextCalls: 0,
    renderedTexts: [],
    arcCalls: 0,
    strokeCalls: 0,
  };

  const mockGradient = {
    addColorStop: vi.fn(),
  };

  const ctx = {
    imageSmoothingEnabled: true,
    globalAlpha: 1,
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    font: '14px monospace',
    textAlign: 'left',
    textBaseline: 'top',
    save: vi.fn(() => {
      state.saveCount += 1;
    }),
    restore: vi.fn(() => {
      state.restoreCount += 1;
    }),
    fillRect: vi.fn(() => {
      state.fillRectCalls += 1;
    }),
    strokeRect: vi.fn(),
    fillText: vi.fn((text: string) => {
      state.fillTextCalls += 1;
      state.renderedTexts.push(text);
    }),
    measureText: vi.fn((text: string) => ({ width: text.length * 8 })),
    createLinearGradient: vi.fn(() => mockGradient),
    createRadialGradient: vi.fn(() => mockGradient),
    beginPath: vi.fn(),
    arc: vi.fn(() => {
      state.arcCalls += 1;
    }),
    fill: vi.fn(),
    stroke: vi.fn(() => {
      state.strokeCalls += 1;
    }),
  } as unknown as CanvasRenderingContext2D;

  state.ctx = ctx;
  return state;
}

function hexLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

describe('uiTheme V4 flagship diegetic oak & parchment pixel-art UI system', () => {
  it('renders drawPixelText and mixed-case drawBodyText with wrapping cleanly', () => {
    const mock = createMockCanvasContext();
    drawPixelText(mock.ctx, 'CRIT 99!', 100, 200, {
      color: UI_PALETTE.gold,
      outlineColor: UI_PALETTE.inkOutline,
      outlineWidth: 2,
      align: 'center',
      baseline: 'middle',
    });
    expect(mock.fillTextCalls).toBe(10);

    const renderedHeight = drawBodyText(
      mock.ctx,
      'Dash through an incoming strike to restore mana and guarantee a critical counter.',
      20,
      40,
      { size: 13, maxWidth: 220, color: UI_PALETTE.inkSepia },
    );
    expect(renderedHeight).toBeGreaterThanOrEqual(38);
    expect(UI_FONTS.body).toContain('monospace');
    expect(mock.renderedTexts.some((t) => /[a-z]/.test(t))).toBe(true);
    expect(mock.saveCount).toBe(mock.restoreCount);
  });

  it('renders all OrnatePanel variants cleanly with rivets, notches, and zero strokeRect wireframes', () => {
    const variants: readonly OrnatePanelVariant[] = [
      'dark',
      'wood',
      'gold',
      'crimson',
      'selected',
      'parchment',
    ];
    const mock = createMockCanvasContext();

    for (const variant of variants) {
      drawOrnatePanel(mock.ctx, 10, 20, 220, 120, {
        variant,
        cornerRivets: true,
        notchCorners: true,
        glowColor: UI_PALETTE.gold,
      });
    }

    expect(mock.fillRectCalls).toBeGreaterThan(60);
    expect(mock.strokeCalls).toBe(0);
    expect(mock.saveCount).toBe(mock.restoreCount);
  });

  it('renders silky-spine drawLeatherJournal with balanced 3-emblem tabs, textured parchment, and layout boxes', () => {
    const mock = createMockCanvasContext();
    const layout = drawLeatherJournal(mock.ctx, 120, 90, 980, 544, {
      tabs: [
        { label: 'ARSENAL', color: UI_PALETTE.hpFill, active: true },
        { label: 'GRIMOIRE', color: UI_PALETTE.groveEmerald, active: false },
        { label: 'CONTROLS', color: UI_PALETTE.goldDark, active: false },
      ],
      bookmarkColor: UI_PALETTE.hpFill,
    });

    expect(layout.spineX).toBe(610);
    expect(layout.leftPage.w).toBeGreaterThan(380);
    expect(layout.rightPage.w).toBeGreaterThan(380);
    expect(layout.rightPage.x).toBeGreaterThan(layout.spineX);
    expect(mock.fillRectCalls).toBeGreaterThan(400);
    expect(mock.arcCalls).toBe(0);
    expect(mock.strokeCalls).toBe(0);
    expect(mock.saveCount).toBe(mock.restoreCount);
  });

  it('renders unified 4px raster VFX primitives and dashed circles using fillRect only (zero smooth Mixels)', () => {
    const mock = createMockCanvasContext();

    drawPixelLine(mock.ctx, 10, 20, 140, 95, UI_PALETTE.gold, 4);
    drawPixelCircle(mock.ctx, 200, 200, 48, UI_PALETTE.hpFill, 4, false);
    drawPixelCircle(mock.ctx, 320, 200, 30, UI_PALETTE.groveEmerald, 4, true);
    drawPixelDashedCircle(mock.ctx, 420, 200, 64, UI_PALETTE.gold, 4, 16, 0.3);
    drawPixelArc(
      mock.ctx,
      540,
      200,
      54,
      -Math.PI / 2,
      Math.PI / 2,
      UI_PALETTE.goldBright,
      4,
      2,
    );

    expect(mock.fillRectCalls).toBeGreaterThan(140);
    expect(mock.arcCalls).toBe(0);
    expect(mock.strokeCalls).toBe(0);
    expect(mock.saveCount).toBe(mock.restoreCount);
  });

  it('renders V4 flagship primitives (ParchmentSurface, 2px PixelRoundel, BossEndCap, SanctuaryBrazier, 116x72 CombatArtSketch)', () => {
    const mock = createMockCanvasContext();

    drawParchmentSurface(mock.ctx, 20, 20, 320, 180, {
      seed: 42,
      curlCorner: true,
      borderColor: UI_PALETTE.woodMid,
      insetShadow: true,
    });
    drawPixelRoundel(mock.ctx, 100, 260, 30, {
      fill: UI_PALETTE.parchmentLight,
      borderColor: UI_PALETTE.gold,
    });
    drawSoftWell(mock.ctx, 20, 310, 240, 96);
    drawHorizontalJewelBar(mock.ctx, 20, 420, 168, 22, 144, 300, {
      fillColor: UI_PALETTE.hpFill,
      hiColor: UI_PALETTE.hpHi,
      loColor: UI_PALETTE.hpLo,
      segments: 8,
    });
    drawBossEndCap(mock.ctx, 390, 36, 16, 'left');
    drawBossEndCap(mock.ctx, 890, 36, 16, 'right');
    drawSanctuaryBrazier(mock.ctx, 180, 500, 1234);

    const beforeSketches = mock.fillRectCalls;
    drawCombatArtSketch(mock.ctx, 'dodge', 420, 100);
    drawCombatArtSketch(mock.ctx, 'spin', 420, 190);
    drawCombatArtSketch(mock.ctx, 'parry', 420, 280);
    expect(mock.fillRectCalls - beforeSketches).toBeGreaterThan(400);

    expect(mock.arcCalls).toBe(0);
    expect(mock.strokeCalls).toBe(0);
    expect(mock.saveCount).toBe(mock.restoreCount);
  });

  it('renders BeveledBar and 3D carved-ivory Keycaps cleanly across edge cases', () => {
    const mock = createMockCanvasContext();

    drawBeveledBar(mock.ctx, 10, 10, 210, 22, 0.5, {
      fillColor: UI_PALETTE.hpFill,
      highlightColor: UI_PALETTE.hpHi,
      shadowColor: UI_PALETTE.hpLo,
      trailRatio: 0.78,
      trailColor: UI_PALETTE.hpTrail,
      frameColor: UI_PALETTE.goldMuted,
      segments: 5,
      pulseAlpha: 0.25,
    });
    drawBeveledBar(mock.ctx, 10, 40, 160, 16, Number.NaN, {
      fillColor: UI_PALETTE.gold,
      highlightColor: UI_PALETTE.goldBright,
      shadowColor: UI_PALETTE.goldDark,
    });

    const wQ = drawKeycap(mock.ctx, 'Q', 10, 80, { size: 'sm', align: 'left' });
    const wSpace = drawKeycap(mock.ctx, 'SPACE', 200, 80, {
      size: 'md',
      align: 'center',
      accentColor: UI_PALETTE.groveEmerald,
    });
    const wTab = drawKeycap(mock.ctx, 'TAB', 400, 80, {
      size: 'sm',
      align: 'right',
    });

    expect(wQ).toBeGreaterThanOrEqual(20);
    expect(wSpace).toBeGreaterThan(wQ);
    expect(wTab).toBeGreaterThanOrEqual(24);
    expect(mock.saveCount).toBe(mock.restoreCount);
  });

  it('renders ScrollBanner, TitleCrest, DashWing, Arcane Staff, Winged Boot, and all pixel icons cleanly', () => {
    const mock = createMockCanvasContext();

    drawScrollBanner(mock.ctx, 640, 80, 360, 44, UI_PALETTE.groveEmerald);
    drawTitleCrest(mock.ctx, 640, 140, 12345);

    drawHeartIcon(mock.ctx, 10, 10, 2);
    drawManaIcon(mock.ctx, 40, 10, 2);
    drawDashWingIcon(mock.ctx, 70, 10, 2);
    drawGemIcon(mock.ctx, 100, 10, 2);
    drawGemIcon(mock.ctx, 130, 10, 2, UI_PALETTE.gold);
    drawCrownIcon(mock.ctx, 160, 10, 2);
    drawSkullIcon(mock.ctx, 190, 10, 2);
    drawChestMiniIcon(mock.ctx, 220, 10, 2, false);
    drawChestMiniIcon(mock.ctx, 250, 10, 2, true);
    drawShrineMiniIcon(mock.ctx, 280, 10, 2, false);
    drawShrineMiniIcon(mock.ctx, 310, 10, 2, true);
    drawSpeakerIcon(mock.ctx, 340, 10, 2, false);
    drawSpeakerIcon(mock.ctx, 370, 10, 2, true);
    drawBowIcon(mock.ctx, 410, 30, 3);
    drawArrowPip(mock.ctx, 440, 10, true, false);
    drawArrowPip(mock.ctx, 450, 10, true, true);
    drawArrowPip(mock.ctx, 460, 10, false, false);

    for (const stat of STAT_ORDER) {
      drawStatEmblem(mock.ctx, stat, 100, 100, 3);
    }

    drawMagicPixelIcon(mock.ctx, 'frost', 200, 200, 3);
    drawMagicPixelIcon(mock.ctx, 'thunder', 260, 200, 3);

    for (const relic of RELIC_ORDER) {
      drawRelicPixelIcon(mock.ctx, relic, 300, 300, 2);
    }

    expect(mock.arcCalls).toBe(0);
    expect(mock.fillRectCalls).toBeGreaterThan(650);
    expect(mock.saveCount).toBe(mock.restoreCount);
  });

  it('repels simultaneous damage popups and enforces high-contrast bright ivory/gold/crimson colors (never dark gray)', () => {
    const juice = new JuiceManager();
    juice.spawnText(300, 200, '26!', 'crit');
    juice.spawnText(300, 200, '24', 'damage');
    juice.spawnText(300, 200, '-24', 'status');

    const popups = juice.getFloatingTexts();
    expect(popups).toHaveLength(3);

    for (let i = 0; i < popups.length; i++) {
      for (let j = i + 1; j < popups.length; j++) {
        const dx = Math.abs(popups[i].x - popups[j].x);
        const dy = Math.abs(popups[i].y - popups[j].y);
        expect(dx >= 48 || dy >= 26).toBe(true);
      }
    }

    // Verify normal damage is bright ivory (high luminance, never dark gray!), crit is radiant gold, player hurt is coral-crimson
    const normalDamageColor = getFloatingTextColor('damage', '25');
    const critColor = getFloatingTextColor('crit', '26!');
    const hurtFromStatus = getFloatingTextColor('status', '-24');
    const hurtFromDamage = getFloatingTextColor('damage', '-24');
    const healColor = getFloatingTextColor('heal', '+24');
    const expColor = getFloatingTextColor('exp', '+120 EXP');

    expect(normalDamageColor).toBe('#fffaf0');
    expect(hexLuminance(normalDamageColor)).toBeGreaterThan(0.92);
    expect(critColor).toBe('#ffe066');
    expect(hexLuminance(critColor)).toBeGreaterThan(0.78);
    expect(hurtFromStatus).toBe('#ff5c66');
    expect(hurtFromDamage).toBe('#ff5c66');
    expect(healColor).toBe('#63e69e');
    expect(expColor).toBe('#ffd269');

    // Regression: fading outlined drawPixelText attenuates outline passes so 8 dark stamps never compound into opaque muddy gray
    const recordedAlphas: number[] = [];
    const mock = createMockCanvasContext();
    mock.ctx.globalAlpha = 0.35;
    mock.ctx.fillText = vi.fn(() => {
      recordedAlphas.push(mock.ctx.globalAlpha);
    });
    drawPixelText(mock.ctx, '25', 100, 100, {
      color: '#fffaf0',
      outlineColor: '#24160e',
      outlineWidth: 2,
      shadowOffset: 2,
    });
    expect(recordedAlphas).toHaveLength(10);
    // First 8 outline passes are strongly attenuated (< 0.05 each), final foreground pass restores full 0.35 alpha
    for (let i = 0; i < 8; i++) {
      expect(recordedAlphas[i]).toBeLessThan(0.05);
    }
    expect(recordedAlphas[9]).toBeCloseTo(0.35, 5);
  });
});
