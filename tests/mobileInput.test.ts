import { describe, expect, it } from 'vitest';

import {
  classifyJoystick8Way,
  InputManager,
  mapClientToCanvas,
} from '../src/input';
import {
  PLAYER_INITIAL_STATS,
  PLAYER_INITIAL_UPGRADE_COST,
  PLAYER_MAX_STATS,
} from '../src/settings';
import { Upgrade } from '../src/upgrade';

function createMockWindow(): {
  win: Window;
  dispatchKey: (type: 'keydown' | 'keyup', code: string) => void;
} {
  const listeners = new Map<string, Set<(e: unknown) => void>>();
  const win = {
    addEventListener(type: string, fn: (e: unknown) => void) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)?.add(fn);
    },
    removeEventListener(type: string, fn: (e: unknown) => void) {
      listeners.get(type)?.delete(fn);
    },
  } as unknown as Window;

  if (typeof globalThis.document === 'undefined') {
    (globalThis as unknown as { document: unknown }).document = {
      hidden: false,
      addEventListener() {},
      removeEventListener() {},
    };
  }

  return {
    win,
    dispatchKey(type, code) {
      const event = { code, preventDefault() {} };
      for (const fn of listeners.get(type) ?? []) {
        fn(event);
      }
    },
  };
}

describe('Mobile touch & virtual input logic', () => {
  it('classifies 8-way analog joystick vectors accurately with deadzone', () => {
    // Inside deadzone -> neutral
    expect(classifyJoystick8Way(0, 0)).toEqual({
      up: false,
      down: false,
      left: false,
      right: false,
    });
    expect(classifyJoystick8Way(0.12, -0.12)).toEqual({
      up: false,
      down: false,
      left: false,
      right: false,
    });

    // 4 Cardinals
    expect(classifyJoystick8Way(1, 0)).toEqual({
      up: false,
      down: false,
      left: false,
      right: true,
    });
    expect(classifyJoystick8Way(-1, 0)).toEqual({
      up: false,
      down: false,
      left: true,
      right: false,
    });
    expect(classifyJoystick8Way(0, -1)).toEqual({
      up: true,
      down: false,
      left: false,
      right: false,
    });
    expect(classifyJoystick8Way(0, 1)).toEqual({
      up: false,
      down: true,
      left: false,
      right: false,
    });

    // 4 Diagonals
    expect(classifyJoystick8Way(0.7, -0.7)).toEqual({
      up: true,
      down: false,
      left: false,
      right: true,
    });
    expect(classifyJoystick8Way(-0.7, -0.7)).toEqual({
      up: true,
      down: false,
      left: true,
      right: false,
    });
    expect(classifyJoystick8Way(0.7, 0.7)).toEqual({
      up: false,
      down: true,
      left: false,
      right: true,
    });
    expect(classifyJoystick8Way(-0.7, 0.7)).toEqual({
      up: false,
      down: true,
      left: true,
      right: false,
    });
  });

  it('maps scaled mobile viewport client coordinates to logical 1280x720 canvas space', () => {
    const rect = { left: 20, top: 40, width: 640, height: 360 };
    expect(mapClientToCanvas(340, 220, rect)).toEqual({ x: 640, y: 360 });
    expect(mapClientToCanvas(20, 40, rect)).toEqual({ x: 0, y: 0 });
    expect(mapClientToCanvas(660, 400, rect)).toEqual({ x: 1280, y: 720 });
    expect(mapClientToCanvas(0, 0, { left: 0, top: 0, width: 0, height: 0 })).toBeNull();
  });

  it('handles virtual holds, release edges (bow release), pulses, and keyboard coexistence', () => {
    const { win, dispatchKey } = createMockWindow();
    const input = new InputManager(win);

    // Virtual hold emits justPressed on press and justReleased on release
    input.setVirtualKey('Space', true);
    expect(input.isAttackHeld()).toBe(true);
    expect(input.wasAttackJustPressed()).toBe(true);
    expect(input.wasAttackReleased()).toBe(false);

    input.endTick();
    expect(input.isAttackHeld()).toBe(true);
    expect(input.wasAttackJustPressed()).toBe(false);

    // Release emits attack released edge (critical for Bow Power Shot!)
    input.setVirtualKey('Space', false);
    expect(input.isAttackHeld()).toBe(false);
    expect(input.wasAttackReleased()).toBe(true);
    input.endTick();

    // Coexistence: holding keyboard Space + releasing virtual Space keeps attack held
    dispatchKey('keydown', 'Space');
    input.setVirtualKey('Space', true);
    input.endTick();
    input.setVirtualKey('Space', false);
    expect(input.isAttackHeld()).toBe(true);
    expect(input.wasAttackReleased()).toBe(false);
    dispatchKey('keyup', 'Space');
    expect(input.isAttackHeld()).toBe(false);
    expect(input.wasAttackReleased()).toBe(true);
    input.endTick();

    // One-tick virtual pulse clears cleanly on endTick()
    input.pulseVirtualKey('KeyQ');
    expect(input.isSwitchWeapon()).toBe(true);
    expect(input.wasJustPressed('KeyQ')).toBe(true);
    input.endTick();
    expect(input.isSwitchWeapon()).toBe(false);
    expect(input.wasJustPressed('KeyQ')).toBe(false);

    // Joystick vector drives diagonal Arrow keys and resets cleanly
    input.setJoystickVector(0.8, -0.8);
    expect(input.isRight()).toBe(true);
    expect(input.isUp()).toBe(true);
    expect(input.isLeft()).toBe(false);
    expect(input.isDownDir()).toBe(false);
    input.setJoystickVector(0, 0);
    expect(input.isRight()).toBe(false);
    expect(input.isUp()).toBe(false);

    input.destroy();
  });

  it('supports direct touchscreen tap selection, empowering, and closing in Upgrade menu', () => {
    const { win } = createMockWindow();
    const input = new InputManager(win);
    const player = {
      stats: { ...PLAYER_INITIAL_STATS },
      maxStats: { ...PLAYER_MAX_STATS },
      upgradeCost: { ...PLAYER_INITIAL_UPGRADE_COST },
      exp: 500,
    };
    const upgraded: string[] = [];
    const upgrade = new Upgrade(player, input, (stat) => upgraded.push(stat));

    // Tap top area of 3rd stat card (attack, index 2) -> selects it without spending EXP
    const attackCard = upgrade.items[2].rect;
    expect(
      upgrade.handleTap(attackCard.centerX, attackCard.y + 40, 1000),
    ).toBe('select');
    expect(upgrade.selectionIndex).toBe(2);
    expect(player.exp).toBe(500);

    // Tap already-selected attack card -> upgrades attack!
    expect(
      upgrade.handleTap(attackCard.centerX, attackCard.centerY, 1100),
    ).toBe('upgrade');
    expect(upgraded).toEqual(['attack']);
    expect(player.exp).toBe(400);

    // Tap footer bar -> signals close
    expect(upgrade.handleTap(640, 675, 1200)).toBe('close');

    input.destroy();
  });
});
