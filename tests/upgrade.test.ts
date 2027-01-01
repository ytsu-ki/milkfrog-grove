import { describe, expect, it, vi } from 'vitest';

import {
  MAP_COLS,
  MAP_ROWS,
  PLAYER_INITIAL_EXP,
  PLAYER_INITIAL_STATS,
  PLAYER_INITIAL_UPGRADE_COST,
  PLAYER_MAX_STATS,
  RELIC_ORDER,
  STAT_ORDER,
  UPGRADE_COST_MULTIPLIER,
  UPGRADE_SELECTION_COOLDOWN_MS,
  UPGRADE_STAT_MULTIPLIER,
} from '../src/settings';
import type { BestRecord, MagicName, RunStats, StatName, WeaponName } from '../src/types';
import { type HudContext, UI, type UIAssetProvider, type UIPlayerState } from '../src/ui';
import {
  applyStatUpgrade,
  formatStatValue,
  SANCTUARY_CARD_HEIGHT,
  SANCTUARY_CARD_TOP,
  SANCTUARY_CARD_WIDTH,
  Upgrade,
  type UpgradeInput,
  type UpgradePlayerState,
} from '../src/upgrade';

function createPlayerState(
  overrides: Partial<UpgradePlayerState> = {},
): UpgradePlayerState {
  return {
    stats: { ...PLAYER_INITIAL_STATS, ...(overrides.stats ?? {}) },
    maxStats: { ...PLAYER_MAX_STATS, ...(overrides.maxStats ?? {}) },
    upgradeCost: { ...PLAYER_INITIAL_UPGRADE_COST, ...(overrides.upgradeCost ?? {}) },
    exp: overrides.exp ?? PLAYER_INITIAL_EXP,
  };
}

interface MockInputFlags {
  left: boolean;
  right: boolean;
  confirm: boolean;
  leftJust: boolean;
  rightJust: boolean;
  confirmJust: boolean;
}

function createControllableInput(): {
  input: UpgradeInput;
  flags: MockInputFlags;
  releaseAll: () => void;
} {
  const flags: MockInputFlags = {
    left: false,
    right: false,
    confirm: false,
    leftJust: false,
    rightJust: false,
    confirmJust: false,
  };

  return {
    flags,
    input: {
      isLeft: () => flags.left,
      isRight: () => flags.right,
      isConfirmDown: () => flags.confirm,
      wasLeftJustPressed: () => flags.leftJust,
      wasRightJustPressed: () => flags.rightJust,
      wasConfirmPressed: () => flags.confirmJust,
    },
    releaseAll: () => {
      flags.left = false;
      flags.right = false;
      flags.confirm = false;
      flags.leftJust = false;
      flags.rightJust = false;
      flags.confirmJust = false;
    },
  };
}

function createMockCanvasContext(): {
  ctx: CanvasRenderingContext2D;
  saveCount: () => number;
  restoreCount: () => number;
  texts: string[];
} {
  let saves = 0;
  let restores = 0;
  const texts: string[] = [];

  const mockGradient = {
    addColorStop: () => {},
  };

  const ctx = {
    imageSmoothingEnabled: true,
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    save: () => {
      saves += 1;
    },
    restore: () => {
      restores += 1;
    },
    fillRect: () => {},
    strokeRect: () => {},
    drawImage: () => {},
    beginPath: () => {},
    rect: () => {},
    clip: () => {},
    arc: () => {},
    fill: () => {},
    moveTo: () => {},
    lineTo: () => {},
    stroke: () => {},
    createLinearGradient: () => mockGradient,
    createRadialGradient: () => mockGradient,
    fillText: (text: string) => {
      texts.push(text);
    },
    measureText: (text: string) => ({
      width: text.length * 10,
      fontBoundingBoxAscent: 14,
      fontBoundingBoxDescent: 4,
      actualBoundingBoxAscent: 13,
      actualBoundingBoxDescent: 1,
    }),
  } as unknown as CanvasRenderingContext2D;

  return {
    ctx,
    saveCount: () => saves,
    restoreCount: () => restores,
    texts,
  };
}

function createMockUIAssets(): {
  assets: UIAssetProvider;
  requestedWeapons: WeaponName[];
  requestedMagics: MagicName[];
} {
  const requestedWeapons: WeaponName[] = [];
  const requestedMagics: MagicName[] = [];
  const icon = { width: 48, height: 48 } as unknown as HTMLImageElement;

  return {
    requestedWeapons,
    requestedMagics,
    assets: {
      getWeaponIcon: (weapon: WeaponName) => {
        requestedWeapons.push(weapon);
        return icon;
      },
      getMagicIcon: (magic: MagicName) => {
        requestedMagics.push(magic);
        return icon;
      },
    },
  };
}

describe('Gate 3 upgrade logic', () => {
  it('applies stat *= 1.2, cost *= 1.4, and exp -= cost across multiple upgrades', () => {
    const player = createPlayerState({ exp: 1000 });

    // 1st health upgrade: 100 -> 120, cost 100 -> 140, exp 1000 -> 900
    expect(applyStatUpgrade(player, 'health')).toBe(true);
    expect(player.stats.health).toBeCloseTo(100 * UPGRADE_STAT_MULTIPLIER, 10);
    expect(player.upgradeCost.health).toBeCloseTo(100 * UPGRADE_COST_MULTIPLIER, 10);
    expect(player.exp).toBeCloseTo(900, 10);

    // 2nd health upgrade: 120 -> 144, cost 140 -> 196, exp 900 -> 760
    expect(applyStatUpgrade(player, 'health')).toBe(true);
    expect(player.stats.health).toBeCloseTo(144, 10);
    expect(player.upgradeCost.health).toBeCloseTo(196, 10);
    expect(player.exp).toBeCloseTo(760, 10);

    // 3rd health upgrade: 144 -> 172.8, cost 196 -> 274.4, exp 760 -> 564
    expect(applyStatUpgrade(player, 'health')).toBe(true);
    expect(player.stats.health).toBeCloseTo(172.8, 10);
    expect(player.upgradeCost.health).toBeCloseTo(274.4, 10);
    expect(player.exp).toBeCloseTo(564, 10);

    // Other stats and costs remain untouched
    expect(player.stats.speed).toBe(PLAYER_INITIAL_STATS.speed);
    expect(player.upgradeCost.speed).toBe(PLAYER_INITIAL_UPGRADE_COST.speed);
  });

  it('clamps stat at maxStats and refuses further upgrades without deducting exp or changing cost', () => {
    const player = createPlayerState({ exp: 5000 });

    // speed: 5 -> 6 -> 7.2 -> 8.64 -> 10 (clamped from 10.368)
    expect(applyStatUpgrade(player, 'speed')).toBe(true);
    expect(player.stats.speed).toBeCloseTo(6, 10);

    expect(applyStatUpgrade(player, 'speed')).toBe(true);
    expect(player.stats.speed).toBeCloseTo(7.2, 10);

    expect(applyStatUpgrade(player, 'speed')).toBe(true);
    expect(player.stats.speed).toBeCloseTo(8.64, 10);

    expect(applyStatUpgrade(player, 'speed')).toBe(true);
    expect(player.stats.speed).toBe(PLAYER_MAX_STATS.speed); // 10

    const expAtMax = player.exp;
    const costAtMax = player.upgradeCost.speed;

    // Further attempts at cap must fail cleanly with zero side effects
    expect(applyStatUpgrade(player, 'speed')).toBe(false);
    expect(applyStatUpgrade(player, 'speed')).toBe(false);
    expect(player.stats.speed).toBe(PLAYER_MAX_STATS.speed);
    expect(player.exp).toBe(expAtMax);
    expect(player.upgradeCost.speed).toBe(costAtMax);
  });

  it('rejects upgrade when exp is insufficient and succeeds on exact exp match', () => {
    const player = createPlayerState({ exp: 99 });

    expect(applyStatUpgrade(player, 'attack')).toBe(false);
    expect(player.exp).toBe(99);
    expect(player.stats.attack).toBe(PLAYER_INITIAL_STATS.attack);
    expect(player.upgradeCost.attack).toBe(PLAYER_INITIAL_UPGRADE_COST.attack);

    // Exact exp match (100 === 100) succeeds and leaves exp === 0
    player.exp = 100;
    expect(applyStatUpgrade(player, 'attack')).toBe(true);
    expect(player.exp).toBe(0);
    expect(player.stats.attack).toBeCloseTo(12, 10);
    expect(player.upgradeCost.attack).toBeCloseTo(140, 10);

    // Now at 0 exp (< 140), next attempt fails cleanly
    expect(applyStatUpgrade(player, 'attack')).toBe(false);
    expect(player.exp).toBe(0);
    expect(player.stats.attack).toBeCloseTo(12, 10);
    expect(player.upgradeCost.attack).toBeCloseTo(140, 10);
  });

  it('builds 5 stat cards in STAT_ORDER with exact Two-Zone Sanctuary upper tablet geometry', () => {
    const player = createPlayerState();
    const { input } = createControllableInput();
    const upgrade = new Upgrade(player, input);

    expect(upgrade.items).toHaveLength(5);
    expect(upgrade.items.map((item) => item.stat)).toEqual(STAT_ORDER);

    const expectedLefts = [21, 277, 533, 789, 1045];
    for (let i = 0; i < upgrade.items.length; i++) {
      const item = upgrade.items[i];
      expect(item.rect.x).toBe(expectedLefts[i]);
      expect(item.rect.y).toBe(SANCTUARY_CARD_TOP);
      expect(item.rect.width).toBe(SANCTUARY_CARD_WIDTH);
      expect(item.rect.height).toBe(SANCTUARY_CARD_HEIGHT);
    }
  });

  it('clamps cursor within 0..4 and enforces 300ms selection cooldown for move and confirm', () => {
    const player = createPlayerState({ exp: 5000 });
    const { input, flags, releaseAll } = createControllableInput();
    const onUpgrade = vi.fn<(stat: StatName) => void>();
    const upgrade = new Upgrade(player, input, onUpgrade);

    expect(upgrade.selectionIndex).toBe(0);

    // Pressing left at index 0 stays clamped at 0 and does not lock cooldown
    flags.left = true;
    upgrade.update(1000);
    expect(upgrade.selectionIndex).toBe(0);
    expect(upgrade.canMove).toBe(true);

    // Pressing right immediately succeeds: 0 -> 1, starts 300ms cooldown
    releaseAll();
    flags.right = true;
    upgrade.update(1000);
    expect(upgrade.selectionIndex).toBe(1);
    expect(upgrade.canMove).toBe(false);

    // At 299ms (< 300ms), held right is ignored
    upgrade.update(1000 + UPGRADE_SELECTION_COOLDOWN_MS - 1);
    expect(upgrade.selectionIndex).toBe(1);
    expect(upgrade.canMove).toBe(false);

    // At 300ms (>= 300ms), cooldown expires and cursor moves 1 -> 2
    upgrade.update(1000 + UPGRADE_SELECTION_COOLDOWN_MS);
    expect(upgrade.selectionIndex).toBe(2);
    expect(upgrade.canMove).toBe(false);

    // Advance across remaining columns to 4, then confirm clamping at 4
    upgrade.update(1600); // 2 -> 3
    expect(upgrade.selectionIndex).toBe(3);
    upgrade.update(1900); // 3 -> 4
    expect(upgrade.selectionIndex).toBe(4);
    upgrade.update(2200); // already at 4, stays 4 without locking cooldown
    expect(upgrade.selectionIndex).toBe(4);
    expect(upgrade.canMove).toBe(true);

    // Confirm on column 4 (speed) upgrades once and enforces 300ms cooldown
    releaseAll();
    flags.confirm = true;
    upgrade.update(2200);
    expect(player.stats.speed).toBeCloseTo(6, 10);
    expect(player.exp).toBe(4900);
    expect(upgrade.canMove).toBe(false);
    expect(onUpgrade).toHaveBeenCalledTimes(1);
    expect(onUpgrade).toHaveBeenCalledWith('speed');

    // Held confirm at +299ms must NOT double-upgrade
    upgrade.update(2200 + UPGRADE_SELECTION_COOLDOWN_MS - 1);
    expect(player.stats.speed).toBeCloseTo(6, 10);
    expect(player.exp).toBe(4900);
    expect(onUpgrade).toHaveBeenCalledTimes(1);

    // Held confirm at +300ms triggers second upgrade (6 -> 7.2, cost 140)
    upgrade.update(2200 + UPGRADE_SELECTION_COOLDOWN_MS);
    expect(player.stats.speed).toBeCloseTo(7.2, 10);
    expect(player.exp).toBe(4760);
    expect(onUpgrade).toHaveBeenCalledTimes(2);

    // Moving left back from 4 -> 3 after cooldown works via edge-triggered tap too
    releaseAll();
    flags.leftJust = true;
    upgrade.update(2800);
    expect(upgrade.selectionIndex).toBe(3);
  });

  it('renders current/max stat values and lower Focus Altar in Upgrade.draw with balanced ctx save/restore', () => {
    const player = createPlayerState();
    const { input } = createControllableInput();
    const upgrade = new Upgrade(player, input);
    const mock = createMockCanvasContext();
    const mockPortrait = { width: 64, height: 64 } as unknown as HTMLImageElement;

    upgrade.draw(mock.ctx, mockPortrait, 1200);

    expect(mock.saveCount()).toBe(mock.restoreCount());
    expect(mock.texts).toContain('SANCTUARY OF POWER');
    expect(mock.texts).toContain('100/300');
    expect(mock.texts).toContain('5/10');
    expect(mock.texts).toContain('EMPOWER · 100');
    expect(mock.texts.some((t) => t.includes('Vitality & Endurance'))).toBe(true);
  });

  it('formats all displayed upgrade stat values strictly as clean integers (zero decimal leaks)', () => {
    expect(formatStatValue(172.8)).toBe('173');
    expect(formatStatValue(4.8)).toBe('5');
    expect(formatStatValue(7.2)).toBe('7');
    expect(formatStatValue(144)).toBe('144');

    const player = createPlayerState({
      stats: { ...PLAYER_INITIAL_STATS, health: 172.8, magic: 4.8, speed: 7.2 },
      exp: 5000,
    });
    const { input } = createControllableInput();
    const upgrade = new Upgrade(player, input);
    const mock = createMockCanvasContext();

    upgrade.draw(mock.ctx);

    expect(mock.texts).toContain('173/300');
    expect(mock.texts).toContain('5/10');
    expect(mock.texts).toContain('7/10');
    for (const rendered of mock.texts) {
      expect(rendered).not.toMatch(/\d+\.\d+/);
    }
  });
});

describe('UI overhaul overlays & procedural icons', () => {
  it('loads only manifest weapons/magics (sword, flame, heal) and renders bow/frost/thunder procedurally without errors', () => {
    const { assets, requestedWeapons, requestedMagics } = createMockUIAssets();
    const ui = new UI(assets);

    expect(requestedWeapons).toEqual(['sword']);
    expect(requestedMagics).toEqual(['flame', 'heal']);

    const mock = createMockCanvasContext();
    const explored = new Uint8Array(MAP_COLS * MAP_ROWS);
    explored.fill(1);
    const terrain = new Uint8Array(MAP_COLS * MAP_ROWS);

    const hud: HudContext = {
      nowMs: 1200,
      dashReadyRatio: 1,
      chargeRatio: 1,
      relics: RELIC_ORDER,
      frenzyActive: true,
      frenzyRatio: 0.75,
      shrinesActivated: 3,
      chestsOpened: 4,
      bossHud: {
        active: true,
        defeated: false,
        name: 'Ancient Grove Guardian',
        health: 480,
        maxHealth: 1200,
        phase: 2,
      },
      showMinimap: true,
      minimap: {
        cols: MAP_COLS,
        rows: MAP_ROWS,
        explored,
        terrain,
        markers: [
          { x: 2112, y: 1344, kind: 'player' },
          { x: 1800, y: 1200, kind: 'boss' },
          { x: 1900, y: 1300, kind: 'shrine' },
          { x: 2050, y: 1350, kind: 'chest' },
          { x: 2200, y: 1400, kind: 'fountain' },
          { x: 2150, y: 1500, kind: 'elite' },
          { x: 2250, y: 1550, kind: 'enemy' },
        ],
      },
      combo: 7,
      comboTimerRatio: 0.6,
      expMultiplier: 1.4,
      isMuted: false,
      interactPrompt: '[F] OPEN CHEST',
      playerPortrait: { width: 64, height: 64 } as unknown as HTMLImageElement,
      canAffordUpgrade: true,
      arrows: 4,
      maxArrows: 6,
      bowDrawRatio: 0.85,
      bowPowerWindow: true,
    };

    for (let magicIndex = 0; magicIndex < 4; magicIndex++) {
      const weaponIndex = magicIndex % 2;
      const player: UIPlayerState = {
        stats: { ...PLAYER_INITIAL_STATS },
        health: 75,
        energy: 48,
        exp: 5000,
        weaponIndex,
        magicIndex,
        canSwitchWeapon: magicIndex % 2 === 0,
        canSwitchMagic: magicIndex % 2 === 1,
      };
      // Exploration mode (renders minimap, EXP pouch, quiver pips, and [M] badge)
      ui.display(mock.ctx, player, {
        ...hud,
        bossHud: null,
        arrows: magicIndex === 3 ? 0 : 4,
      });
      // Boss Focus Mode (renders Boss bar while hiding minimap & EXP/utility dock)
      ui.display(mock.ctx, player, hud);
    }

    const best: BestRecord = {
      bestScore: 14500,
      bestRank: 'S',
      fastestWinMs: 185000,
      highestNgPlus: 1,
      bestCombo: 18,
    };
    const stats: RunStats = {
      elapsedMs: 185000,
      kills: 35,
      maxCombo: 18,
      chestsOpened: 6,
      shrinesActivated: 3,
      bossDefeated: true,
      ngPlusLevel: 0,
      score: 14500,
      rank: 'S',
    };

    ui.displayTitle(mock.ctx, best, 2400);
    ui.displayVictory(mock.ctx, stats, best);
    ui.displayHelp(mock.ctx, 0);
    ui.displayHelp(mock.ctx, 1);
    ui.displayHelp(mock.ctx, 2);
    ui.displayGameOver(mock.ctx, 5000, true, { kills: 12, maxCombo: 6 });

    expect(mock.saveCount()).toBe(mock.restoreCount());
    expect(mock.texts).toContain('ANCIENT GROVE GUARDIAN');
    expect(mock.texts).toContain('PHASE II · ENRAGED');
    expect(mock.texts).toContain('x7 COMBO');
    expect(mock.texts).toContain('M');
    expect(mock.texts).toContain('ZELDA: ECHOES OF THE GROVE');
    expect(mock.texts).toContain('VICTORY!');
    expect(mock.texts).toContain('GAME OVER');
    expect(mock.texts).toContain('Weapons of the Grove');
    expect(mock.texts).toContain('Grove Longsword');
    expect(mock.texts).toContain("Hunter's Longbow");
    expect(mock.texts).toContain('Arcane Spells');
    expect(mock.texts).toContain('Movement & Combat');

    // Verify Boss Focus Mode cleanly hides EXP/M/TAB clutter during active Boss fight
    const bossOnlyMock = createMockCanvasContext();
    ui.display(
      bossOnlyMock.ctx,
      {
        stats: { ...PLAYER_INITIAL_STATS },
        health: 75,
        energy: 48,
        exp: 5000,
        weaponIndex: 0,
        magicIndex: 0,
        canSwitchWeapon: true,
        canSwitchMagic: true,
      },
      hud,
    );
    expect(bossOnlyMock.texts).toContain('ANCIENT GROVE GUARDIAN');
    expect(bossOnlyMock.texts).not.toContain('TAB');
    expect(bossOnlyMock.texts).not.toContain('M');
    expect(bossOnlyMock.texts).not.toContain('5000');

    // Verify mixed-case body copy is rendered in Field Journal (not all-caps wall)
    expect(mock.texts.some((t) => /[a-z]{4,}/.test(t))).toBe(true);

    // Ensure zero developer jargon or lazy abbreviations leak into the Field Journal
    for (const text of mock.texts) {
      expect(text).not.toMatch(/\b96PX\b/i);
      expect(text).not.toMatch(/\bAOE\b/i);
      expect(text).not.toMatch(/\bUPG\b/i);
      expect(text).not.toMatch(/\b2\.5S\b/i);
    }
  });
});
