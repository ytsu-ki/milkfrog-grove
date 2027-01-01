import { HEIGHT, WIDTH } from './settings';
import type { Vec2 } from './types';

const PREVENT_DEFAULT_CODES = new Set<string>([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
  'Tab',
]);

export interface Joystick8WayState {
  readonly up: boolean;
  readonly down: boolean;
  readonly left: boolean;
  readonly right: boolean;
}

/**
 * Maps an analog virtual-joystick offset `(dx, dy)` in `[-1, 1]` to balanced
 * 8-way cardinal/diagonal directions using 22.5° half-sectors.
 */
export function classifyJoystick8Way(
  dx: number,
  dy: number,
  deadzone = 0.22,
): Joystick8WayState {
  const mag = Math.hypot(dx, dy);
  if (!Number.isFinite(mag) || mag < deadzone) {
    return { up: false, down: false, left: false, right: false };
  }

  // Divide 360° into 8 equal 45° sectors centered on E, SE, S, SW, W, NW, N, NE.
  const angle = Math.atan2(dy, dx);
  const octant = Math.round(angle / (Math.PI / 4));
  const normalized = ((octant % 8) + 8) % 8;

  return {
    right: normalized === 0 || normalized === 1 || normalized === 7,
    down: normalized === 1 || normalized === 2 || normalized === 3,
    left: normalized === 3 || normalized === 4 || normalized === 5,
    up: normalized === 5 || normalized === 6 || normalized === 7,
  };
}

/**
 * Projects a client pointer coordinate into logical 1280×720 canvas coordinates.
 */
export function mapClientToCanvas(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
  logicalWidth = WIDTH,
  logicalHeight = HEIGHT,
): Vec2 | null {
  if (rect.width <= 0 || rect.height <= 0) {
    return null;
  }
  const x = ((clientX - rect.left) / rect.width) * logicalWidth;
  const y = ((clientY - rect.top) / rect.height) * logicalHeight;
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    return null;
  }
  return {
    x: Math.max(0, Math.min(logicalWidth, x)),
    y: Math.max(0, Math.min(logicalHeight, y)),
  };
}

export class InputManager {
  private readonly pressed = new Set<string>();
  private readonly virtualPressed = new Set<string>();
  private readonly virtualPulse = new Set<string>();
  private readonly justPressed = new Set<string>();
  private readonly justReleased = new Set<string>();
  private readonly target: Window;
  private clickElement: HTMLElement | null = null;
  private canvasClicked = false;
  private canvasTapPos: Vec2 | null = null;

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (PREVENT_DEFAULT_CODES.has(event.code)) {
      event.preventDefault();
    }
    const wasDown = this.isDown(event.code);
    this.pressed.add(event.code);
    if (!wasDown) {
      this.justPressed.add(event.code);
    }
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    const wasDown = this.isDown(event.code);
    this.pressed.delete(event.code);
    if (wasDown && !this.isDown(event.code)) {
      this.justReleased.add(event.code);
    }
  };

  private readonly onPointerDown = (event: PointerEvent): void => {
    this.canvasClicked = true;
    if (this.clickElement) {
      const rect = this.clickElement.getBoundingClientRect();
      this.canvasTapPos = mapClientToCanvas(event.clientX, event.clientY, rect);
    }
  };

  private readonly onBlur = (): void => {
    this.reset();
  };

  private readonly onVisibilityChange = (): void => {
    if (document.hidden) {
      this.reset();
    }
  };

  constructor(target: Window = window) {
    this.target = target;
    this.target.addEventListener('keydown', this.onKeyDown, { passive: false });
    this.target.addEventListener('keyup', this.onKeyUp);
    this.target.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  public attachCanvasClick(element: HTMLElement): void {
    this.detachCanvasClick();
    this.clickElement = element;
    element.addEventListener('pointerdown', this.onPointerDown);
  }

  public detachCanvasClick(): void {
    if (!this.clickElement) {
      return;
    }
    this.clickElement.removeEventListener('pointerdown', this.onPointerDown);
    this.clickElement = null;
  }

  public triggerCanvasClick(pos?: Vec2): void {
    this.canvasClicked = true;
    if (pos) {
      this.canvasTapPos = { x: pos.x, y: pos.y };
    }
  }

  public wasCanvasClicked(): boolean {
    return this.canvasClicked;
  }

  public getCanvasTap(): Vec2 | null {
    return this.canvasTapPos;
  }

  /**
   * Holds or releases a virtual touch button independently from physical keyboard state.
   */
  public setVirtualKey(code: string, down: boolean): void {
    const wasDown = this.isDown(code);
    if (down) {
      this.virtualPressed.add(code);
      if (!wasDown) {
        this.justPressed.add(code);
      }
    } else {
      this.virtualPressed.delete(code);
      if (wasDown && !this.isDown(code)) {
        this.justReleased.add(code);
      }
    }
  }

  /**
   * Triggers a clean single-tick virtual button press (works for both edge-triggered
   * and level-triggered checks such as weapon/magic swaps, menus, and interact).
   */
  public pulseVirtualKey(code: string): void {
    if (!this.isDown(code)) {
      this.justPressed.add(code);
    }
    this.virtualPulse.add(code);
  }

  /**
   * Updates directional virtual keys from a normalized analog joystick vector `[-1, 1]`.
   */
  public setJoystickVector(dx: number, dy: number, deadzone = 0.22): void {
    const dir = classifyJoystick8Way(dx, dy, deadzone);
    this.setVirtualKey('ArrowUp', dir.up);
    this.setVirtualKey('ArrowDown', dir.down);
    this.setVirtualKey('ArrowLeft', dir.left);
    this.setVirtualKey('ArrowRight', dir.right);
  }

  public clearVirtualKeys(): void {
    for (const code of [...this.virtualPressed]) {
      this.setVirtualKey(code, false);
    }
    this.virtualPulse.clear();
  }

  public isDown(code: string): boolean {
    return (
      this.pressed.has(code) ||
      this.virtualPressed.has(code) ||
      this.virtualPulse.has(code)
    );
  }

  public isAnyDown(codes: readonly string[]): boolean {
    return codes.some((code) => this.pressed.has(code));
  }

  public wasJustPressed(code: string): boolean {
    return this.justPressed.has(code);
  }

  public wasAnyJustPressed(codes: readonly string[]): boolean {
    return codes.some((code) => this.justPressed.has(code));
  }

  public wasJustReleased(code: string): boolean {
    return this.justReleased.has(code);
  }

  public wasAnyJustReleased(codes: readonly string[]): boolean {
    return codes.some((code) => this.justReleased.has(code));
  }

  // Movement (Arrow keys + WASD)
  public isUp(): boolean {
    return this.isDown('ArrowUp') || this.isDown('KeyW');
  }

  public isDownDir(): boolean {
    return this.isDown('ArrowDown') || this.isDown('KeyS');
  }

  public isLeft(): boolean {
    return this.isDown('ArrowLeft') || this.isDown('KeyA');
  }

  public isRight(): boolean {
    return this.isDown('ArrowRight') || this.isDown('KeyD');
  }

  // Combat & item switching
  public isAttack(): boolean {
    return this.isDown('Space') || this.isDown('KeyJ');
  }

  public isAttackHeld(): boolean {
    return this.isAttack();
  }

  public wasAttackJustPressed(): boolean {
    return this.wasJustPressed('Space') || this.wasJustPressed('KeyJ');
  }

  public wasAttackReleased(): boolean {
    return (
      (this.wasJustReleased('Space') || this.wasJustReleased('KeyJ')) &&
      !this.isAttackHeld()
    );
  }

  public isMagic(): boolean {
    return (
      this.isDown('ControlLeft') ||
      this.isDown('KeyK') ||
      this.isDown('ShiftLeft')
    );
  }

  public isDashPressed(): boolean {
    return (
      this.isDown('KeyL') ||
      this.isDown('KeyC') ||
      this.isDown('ShiftRight')
    );
  }

  public wasDashJustPressed(): boolean {
    return (
      this.wasJustPressed('KeyL') ||
      this.wasJustPressed('KeyC') ||
      this.wasJustPressed('ShiftRight')
    );
  }

  public isSwitchWeapon(): boolean {
    return this.isDown('KeyQ');
  }

  public isSwitchMagic(): boolean {
    return this.isDown('KeyE');
  }

  // World interaction, map, help, menu, audio, and restart controls
  public wasInteractPressed(): boolean {
    return this.wasJustPressed('KeyF');
  }

  public wasMinimapTogglePressed(): boolean {
    return this.wasJustPressed('Tab');
  }

  public wasHelpTogglePressed(): boolean {
    return this.wasJustPressed('KeyH');
  }

  public wasEscapePressed(): boolean {
    return this.wasJustPressed('Escape');
  }

  public getJustPressedDigit(): 1 | 2 | 3 | null {
    if (this.wasJustPressed('Digit1')) return 1;
    if (this.wasJustPressed('Digit2')) return 2;
    if (this.wasJustPressed('Digit3')) return 3;
    return null;
  }

  public wasToggleMenuPressed(): boolean {
    return this.wasJustPressed('KeyM');
  }

  public wasConfirmPressed(): boolean {
    return (
      this.wasJustPressed('Space') ||
      this.wasJustPressed('KeyJ') ||
      this.wasJustPressed('Enter')
    );
  }

  public isConfirmDown(): boolean {
    return (
      this.isDown('Space') ||
      this.isDown('KeyJ') ||
      this.isDown('Enter')
    );
  }

  public wasEnterPressed(): boolean {
    return this.wasJustPressed('Enter');
  }

  public wasStartPressed(): boolean {
    return (
      this.wasJustPressed('Enter') ||
      this.wasJustPressed('Space') ||
      this.canvasClicked
    );
  }

  public wasLeftJustPressed(): boolean {
    return this.wasJustPressed('ArrowLeft') || this.wasJustPressed('KeyA');
  }

  public wasRightJustPressed(): boolean {
    return this.wasJustPressed('ArrowRight') || this.wasJustPressed('KeyD');
  }

  public wasMutePressed(): boolean {
    return this.wasJustPressed('KeyN');
  }

  public wasRestartPressed(): boolean {
    return this.wasJustPressed('KeyR');
  }

  /**
   * Clears edge-triggered key & click states at the end of a fixed 60Hz logic tick.
   */
  public endTick(): void {
    this.justPressed.clear();
    this.justReleased.clear();
    this.virtualPulse.clear();
    this.canvasClicked = false;
    this.canvasTapPos = null;
  }

  public reset(): void {
    this.pressed.clear();
    this.virtualPressed.clear();
    this.virtualPulse.clear();
    this.justPressed.clear();
    this.justReleased.clear();
    this.canvasClicked = false;
    this.canvasTapPos = null;
  }

  public destroy(): void {
    this.detachCanvasClick();
    this.target.removeEventListener('keydown', this.onKeyDown);
    this.target.removeEventListener('keyup', this.onKeyUp);
    this.target.removeEventListener('blur', this.onBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
  }
}
