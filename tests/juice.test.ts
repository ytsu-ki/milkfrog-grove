import { describe, expect, it } from 'vitest';

import {
  computeRunRank,
  createEmptyBestRecord,
  JuiceManager,
  loadBestRecord,
  saveBestRecord,
} from '../src/juice';
import {
  COMBO_TIMEOUT_MS,
  DAY_CYCLE_MS,
  MAGIC_DATA,
  MAGIC_ORDER,
  RELIC_DEFINITIONS,
  RELIC_ORDER,
  WEAPON_ORDER,
  WEAPON_TRAITS,
} from '../src/settings';
import type { RunStats } from '../src/types';

describe('JuiceManager & progression helpers', () => {
  it('tracks combo accumulation, multipliers, crit bonus, and decay cleanly', () => {
    const juice = new JuiceManager();

    expect(juice.getComboCount()).toBe(0);
    expect(juice.getExpMultiplier()).toBe(1);
    expect(juice.getCritBonus()).toBe(0);
    expect(juice.getComboTimerRatio(1000)).toBe(0);

    // Register 6 hits within combo window
    for (let i = 0; i < 6; i++) {
      expect(juice.registerHit(1000 + i * 200)).toBe(i + 1);
    }
    expect(juice.getComboCount(2000)).toBe(6);
    expect(juice.getMaxCombo()).toBe(6);
    // 6 / 3 = 2 tiers -> 1 + 0.4 = 1.4x EXP
    expect(juice.getExpMultiplier(2000)).toBeCloseTo(1.4, 5);
    // 6 / 2 = 3 tiers -> 0.075 crit bonus
    expect(juice.getCritBonus(2000)).toBeCloseTo(0.075, 5);
    expect(juice.getComboTimerRatio(2000)).toBeCloseTo(1, 5);

    // Caps at 2.0x EXP and +0.25 crit at high combo (24 hits)
    for (let i = 6; i < 24; i++) {
      juice.registerHit(2000 + i * 50);
    }
    expect(juice.getExpMultiplier()).toBeCloseTo(2.0, 5);
    expect(juice.getCritBonus()).toBeCloseTo(0.25, 5);

    // After COMBO_TIMEOUT_MS without hits, combo resets cleanly while maxCombo persists
    const expiredAt = 2000 + 23 * 50 + COMBO_TIMEOUT_MS + 1;
    juice.update(16.667, expiredAt);
    expect(juice.getComboCount(expiredAt)).toBe(0);
    expect(juice.getComboTimerRatio(expiredAt)).toBe(0);
    expect(juice.getExpMultiplier(expiredAt)).toBe(1);
    expect(juice.getMaxCombo()).toBe(24);
  });

  it('pauses world ticks during hitstop and resumes immediately when finished', () => {
    const juice = new JuiceManager();
    expect(juice.consumeTick(16.667)).toBe(false);

    juice.triggerHitstop(50);
    expect(juice.isHitstopActive()).toBe(true);
    expect(juice.consumeTick(20)).toBe(true);
    expect(juice.consumeTick(20)).toBe(true);
    expect(juice.consumeTick(20)).toBe(true);
    // Remaining hitstop is now 0 -> next tick resumes simulation
    expect(juice.isHitstopActive()).toBe(false);
    expect(juice.consumeTick(16.667)).toBe(false);
  });

  it('attenuates screen shake smoothly down to zero', () => {
    const juice = new JuiceManager();
    juice.addShake(10, 120);

    juice.update(20, 100);
    const early = juice.getShakeOffset();
    expect(Math.hypot(early.x, early.y)).toBeGreaterThan(0);

    juice.update(200, 300);
    expect(juice.getShakeOffset()).toEqual({ x: 0, y: 0 });
  });

  it('expires floating text popups cleanly after lifetime', () => {
    const juice = new JuiceManager();
    juice.spawnText(100, 100, '42', 'damage');
    juice.spawnText(120, 100, 'CRIT 99!', 'crit');
    expect(juice.getFloatingTextCount()).toBe(2);

    juice.update(850, 850);
    // damage (800ms) expired; crit (1000ms) still alive
    expect(juice.getFloatingTextCount()).toBe(1);

    juice.update(250, 1100);
    expect(juice.getFloatingTextCount()).toBe(0);
  });

  it('computes S/A/B/C run ranks accurately and guards localStorage in Node', () => {
    const rankC = computeRunRank({
      elapsedMs: 120000,
      kills: 5,
      maxCombo: 3,
      chestsOpened: 1,
      shrinesActivated: 0,
      bossDefeated: false,
      ngPlusLevel: 0,
    });
    expect(rankC.rank).toBe('C');
    expect(rankC.score).toBeLessThan(2500);

    const rankB = computeRunRank({
      elapsedMs: 120000,
      kills: 15,
      maxCombo: 8,
      chestsOpened: 2,
      shrinesActivated: 1,
      bossDefeated: false,
      ngPlusLevel: 0,
    });
    expect(rankB.rank).toBe('B');

    const rankA = computeRunRank({
      elapsedMs: 280000,
      kills: 10,
      maxCombo: 6,
      chestsOpened: 2,
      shrinesActivated: 1,
      bossDefeated: true,
      ngPlusLevel: 0,
    });
    expect(rankA.rank).toBe('A');

    const rankS = computeRunRank({
      elapsedMs: 90000,
      kills: 30,
      maxCombo: 18,
      chestsOpened: 6,
      shrinesActivated: 3,
      bossDefeated: true,
      ngPlusLevel: 0,
    });
    expect(rankS.rank).toBe('S');
    expect(rankS.score).toBeGreaterThanOrEqual(7000);

    // Safe non-DOM localStorage fallback
    expect(loadBestRecord()).toEqual(createEmptyBestRecord());
    const runStats: RunStats = {
      elapsedMs: 90000,
      kills: 30,
      maxCombo: 18,
      chestsOpened: 6,
      shrinesActivated: 3,
      bossDefeated: true,
      ngPlusLevel: 1,
      score: rankS.score,
      rank: rankS.rank,
    };
    const saved = saveBestRecord(runStats);
    expect(saved.bestScore).toBe(rankS.score);
    expect(saved.bestRank).toBe('S');
    expect(saved.fastestWinMs).toBe(90000);
    expect(saved.highestNgPlus).toBe(1);
    expect(saved.bestCombo).toBe(18);
  });

  it('keeps WEAPON_TRAITS, MAGIC_DATA, RELIC_DEFINITIONS, angled slash arcs, and day/night cycle consistent', () => {
    expect(WEAPON_ORDER).toEqual(['sword', 'bow']);
    for (const weapon of WEAPON_ORDER) {
      const trait = WEAPON_TRAITS[weapon];
      expect(trait.critChance).toBeGreaterThan(0);
      expect(trait.rangeScale).toBeGreaterThan(0);
      expect(trait.knockbackScale).toBeGreaterThan(0);
      expect(trait.label.length).toBeGreaterThan(0);
    }
    expect(WEAPON_TRAITS.sword.comboFinisher).toBe(true);
    expect(WEAPON_TRAITS.sword.isRanged).toBe(false);
    expect(WEAPON_TRAITS.bow.isRanged).toBe(true);
    expect(WEAPON_TRAITS.bow.comboFinisher).toBe(false);

    expect(MAGIC_ORDER).toEqual(['flame', 'heal', 'frost', 'thunder']);
    expect(MAGIC_DATA.frost).toMatchObject({ strength: 12, cost: 18 });
    expect(MAGIC_DATA.thunder).toMatchObject({ strength: 22, cost: 25 });

    expect(RELIC_ORDER).toHaveLength(6);
    for (const id of RELIC_ORDER) {
      expect(RELIC_DEFINITIONS[id].id).toBe(id);
      expect(RELIC_DEFINITIONS[id].name.length).toBeGreaterThan(0);
    }

    const juice = new JuiceManager();
    juice.spawnAngledSlashArc(100, 100, -Math.PI / 2, 0, '#f8fafc', 72, 135, 1);
    expect(juice.getSlashArcCount()).toBe(1);
    juice.update(200, 200);
    expect(juice.getSlashArcCount()).toBe(0);

    expect(juice.getDayNightFactor(0)).toBeCloseTo(0, 5);
    expect(juice.getDayNightFactor(DAY_CYCLE_MS / 2)).toBeCloseTo(1, 5);
    expect(juice.getDayNightFactor(DAY_CYCLE_MS)).toBeCloseTo(0, 5);
  });
});
