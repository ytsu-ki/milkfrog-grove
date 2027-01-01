import type { AudioManager } from './audio';
import type { InputManager } from './input';
import { classifyJoystick8Way } from './input';
import type { Level } from './level';
import type { GameMode, MagicName, WeaponName } from './types';

const MAGIC_SHORT_LABEL: Readonly<Record<MagicName, string>> = {
  flame: 'FLAME',
  heal: 'HEAL',
  frost: 'FROST',
  thunder: 'BOLT',
};

const MAGIC_ICON: Readonly<Record<MagicName, string>> = {
  flame: '🔥',
  heal: '✚',
  frost: '❄',
  thunder: '⚡',
};

function detectTouchCapable(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  const params = new URLSearchParams(window.location.search);
  if (params.get('mobile') === '1' || params.get('touch') === '1') {
    return true;
  }
  if (params.get('mobile') === '0' || params.get('touch') === '0') {
    return false;
  }
  const coarse =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  const maxTouch =
    typeof navigator !== 'undefined' ? navigator.maxTouchPoints > 0 : false;
  return coarse || maxTouch || 'ontouchstart' in window;
}

/**
 * Pure TypeScript multi-touch controller overlay tailored to Echoes of the Grove.
 * - Inactive & hidden on mouse-only desktop (zero visual footprint).
 * - Landscape: edge-to-edge 16:9 canvas with translucent warm-oak floating controls.
 * - Portrait: crisp 16:9 upper stage + dedicated lower handheld controller deck (0 overlap).
 */
export class TouchControlsOverlay {
  private readonly root: HTMLElement;
  private readonly level: Level;
  private readonly input: InputManager;
  private readonly audio: AudioManager;

  private active = false;
  private stickPointerId: number | null = null;
  private stickOriginX = 0;
  private stickOriginY = 0;
  private readonly stickMaxRadius = 42;

  // Cached DOM references
  private topBar!: HTMLElement;
  private upgradePill!: HTMLButtonElement;
  private mutePill!: HTMLButtonElement;
  private fullscreenPill: HTMLButtonElement | null = null;

  private playLayer!: HTMLElement;
  private stickZone!: HTMLElement;
  private stickBase!: HTMLElement;
  private stickKnob!: HTMLElement;
  private dirMarkers!: Record<'up' | 'down' | 'left' | 'right', HTMLElement>;

  private attackBtn!: HTMLButtonElement;
  private attackIcon!: HTMLElement;
  private attackLabel!: HTMLElement;
  private dashBtn!: HTMLButtonElement;
  private magicBtn!: HTMLButtonElement;
  private magicIcon!: HTMLElement;
  private magicLabel!: HTMLElement;
  private swapWeaponBtn!: HTMLButtonElement;
  private swapMagicBtn!: HTMLButtonElement;
  private interactBtn!: HTMLButtonElement;
  private interactLabel!: HTMLElement;

  private modalBar!: HTMLElement;

  // State diff caches to avoid DOM churn at 60 FPS
  private lastModeKey = '';
  private lastWeapon: WeaponName | null = null;
  private lastArrows = -1;
  private lastMagic: MagicName | null = null;
  private lastBowPower = false;
  private lastDashCooldown = false;
  private lastUpgradeReady = false;
  private lastMuted = false;
  private lastInteractLabel: string | null = null;

  private readonly onResize = (): void => {
    this.updateOrientationClass();
  };

  private readonly onFirstTouch = (): void => {
    this.enableTouchMode();
    window.removeEventListener('touchstart', this.onFirstTouch);
  };

  private readonly onBlur = (): void => {
    this.releaseAllPointers();
  };

  private readonly onVisibilityChange = (): void => {
    if (document.hidden) {
      this.releaseAllPointers();
    }
  };

  constructor(
    root: HTMLElement,
    level: Level,
    input: InputManager,
    audio: AudioManager,
  ) {
    this.root = root;
    this.level = level;
    this.input = input;
    this.audio = audio;

    this.buildDom();
    this.bindEvents();

    window.addEventListener('resize', this.onResize);
    window.addEventListener('orientationchange', this.onResize);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);

    if (detectTouchCapable()) {
      this.enableTouchMode();
    } else {
      window.addEventListener('touchstart', this.onFirstTouch, {
        passive: true,
      });
    }
  }

  public isEnabled(): boolean {
    return this.active;
  }

  public enableTouchMode(): void {
    if (this.active) {
      return;
    }
    this.active = true;
    document.body.classList.add('touch-mode');
    this.root.setAttribute('aria-hidden', 'false');
    this.updateOrientationClass();
    this.sync();
  }

  private updateOrientationClass(): void {
    if (!this.active) {
      return;
    }
    const isPortrait = window.innerHeight > window.innerWidth * 1.05;
    document.body.classList.toggle('mobile-portrait', isPortrait);
    document.body.classList.toggle('mobile-landscape', !isPortrait);
  }

  private buildDom(): void {
    this.root.innerHTML = '';

    // 1. Top Utility Bar
    this.topBar = document.createElement('div');
    this.topBar.className = 'tc-top-bar';

    const leftGroup = document.createElement('div');
    leftGroup.className = 'tc-top-group';
    const rotateTip = document.createElement('span');
    rotateTip.className = 'tc-rotate-tip';
    rotateTip.textContent = '↻ 横屏视野更大';
    leftGroup.appendChild(rotateTip);

    const rightGroup = document.createElement('div');
    rightGroup.className = 'tc-top-group';

    this.upgradePill = this.makePill('★ 升级', () => {
      this.audio.unlock();
      this.input.pulseVirtualKey('KeyM');
    });
    const mapPill = this.makePill('地图', () => {
      this.audio.unlock();
      this.input.pulseVirtualKey('Tab');
    });
    const helpPill = this.makePill('?', () => {
      this.audio.unlock();
      this.input.pulseVirtualKey('KeyH');
    });
    this.mutePill = this.makePill('🔊', () => {
      this.audio.unlock();
      this.input.pulseVirtualKey('KeyN');
    });

    rightGroup.append(this.upgradePill, mapPill, helpPill, this.mutePill);

    const canFullscreen = Boolean(document.documentElement.requestFullscreen);
    if (canFullscreen) {
      this.fullscreenPill = this.makePill('⛶', () => {
        this.toggleFullscreen();
      });
      rightGroup.appendChild(this.fullscreenPill);
    }

    this.topBar.append(leftGroup, rightGroup);
    this.root.appendChild(this.topBar);

    // 2. Active Combat Play Layer
    this.playLayer = document.createElement('div');
    this.playLayer.className = 'tc-play-layer';

    // Portrait Handheld Crest & Quick Controls Guide (hidden in landscape)
    const portraitEmblem = document.createElement('div');
    portraitEmblem.className = 'tc-portrait-emblem';
    const portraitTitle = document.createElement('div');
    portraitTitle.className = 'tc-portrait-title';
    portraitTitle.textContent = '✦ ECHOES OF THE GROVE ✦';
    const portraitTips = document.createElement('div');
    portraitTips.className = 'tc-portrait-tips';
    portraitTips.textContent =
      '长按攻击蓄力旋风斩 / 弓箭蓄力射 · 冲刺可取消普攻后摇 · 旋转横屏享全屏视野';
    portraitEmblem.append(portraitTitle, portraitTips);
    this.playLayer.appendChild(portraitEmblem);

    // 2a. Left Floating-Origin Virtual Joystick
    this.stickZone = document.createElement('div');
    this.stickZone.className = 'tc-stick-zone';

    this.stickBase = document.createElement('div');
    this.stickBase.className = 'tc-stick-base';

    this.dirMarkers = {
      up: this.makeStickDir('up'),
      down: this.makeStickDir('down'),
      left: this.makeStickDir('left'),
      right: this.makeStickDir('right'),
    };
    this.stickBase.append(
      this.dirMarkers.up,
      this.dirMarkers.down,
      this.dirMarkers.left,
      this.dirMarkers.right,
    );

    this.stickKnob = document.createElement('div');
    this.stickKnob.className = 'tc-stick-knob';
    this.stickBase.appendChild(this.stickKnob);
    this.stickZone.appendChild(this.stickBase);

    // 2b. Right Ergonomic Thumb-Arc Combat Cluster
    const cluster = document.createElement('div');
    cluster.className = 'tc-action-cluster';

    const attack = this.makeActionButton('tc-btn tc-btn--attack', '⚔', 'SWORD');
    this.attackBtn = attack.button;
    this.attackIcon = attack.icon;
    this.attackLabel = attack.label;

    const dash = this.makeActionButton('tc-btn tc-btn--dash', '»', 'DASH');
    this.dashBtn = dash.button;

    const magic = this.makeActionButton('tc-btn tc-btn--magic', '🔥', 'FLAME');
    this.magicBtn = magic.button;
    this.magicIcon = magic.icon;
    this.magicLabel = magic.label;

    const swapW = this.makeActionButton(
      'tc-btn tc-btn--swap-weapon',
      '🏹',
      'SWAP',
    );
    this.swapWeaponBtn = swapW.button;

    const swapM = this.makeActionButton(
      'tc-btn tc-btn--swap-magic',
      '✦',
      'SPELL',
    );
    this.swapMagicBtn = swapM.button;

    const interact = this.makeActionButton(
      'tc-btn tc-btn--interact is-hidden',
      '✦',
      'OPEN',
    );
    this.interactBtn = interact.button;
    this.interactLabel = interact.label;

    cluster.append(
      this.interactBtn,
      this.swapWeaponBtn,
      this.swapMagicBtn,
      this.magicBtn,
      this.dashBtn,
      this.attackBtn,
    );

    this.playLayer.append(this.stickZone, cluster);
    this.root.appendChild(this.playLayer);

    // 3. Modal Context Action Bar (Upgrade / Help / Game Over / Victory)
    this.modalBar = document.createElement('div');
    this.modalBar.className = 'tc-modal-bar is-hidden';
    this.root.appendChild(this.modalBar);
  }

  private makePill(
    label: string,
    onTap: () => void,
  ): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tc-pill';
    btn.textContent = label;
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      btn.classList.add('is-pressed');
      onTap();
    });
    const clear = (): void => btn.classList.remove('is-pressed');
    btn.addEventListener('pointerup', clear);
    btn.addEventListener('pointercancel', clear);
    btn.addEventListener('pointerleave', clear);
    return btn;
  }

  private makeStickDir(dir: 'up' | 'down' | 'left' | 'right'): HTMLElement {
    const el = document.createElement('span');
    el.className = 'tc-stick-dir';
    el.dataset.dir = dir;
    return el;
  }

  private makeActionButton(
    className: string,
    iconText: string,
    labelText: string,
  ): {
    button: HTMLButtonElement;
    icon: HTMLElement;
    label: HTMLElement;
  } {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;

    const icon = document.createElement('span');
    icon.className = 'tc-btn-icon';
    icon.textContent = iconText;

    const label = document.createElement('span');
    label.className = 'tc-btn-label';
    label.textContent = labelText;

    button.append(icon, label);
    return { button, icon, label };
  }

  private bindEvents(): void {
    // Hold-capable combat buttons (preserve full Bow Draw-Release & Sword Spin Charge!)
    this.bindHoldButton(this.attackBtn, 'Space');
    this.bindHoldButton(this.dashBtn, 'KeyL');
    this.bindHoldButton(this.magicBtn, 'KeyK');

    // Pulse utility combat buttons
    this.bindPulseButton(this.swapWeaponBtn, 'KeyQ');
    this.bindPulseButton(this.swapMagicBtn, 'KeyE');
    this.bindPulseButton(this.interactBtn, 'KeyF');

    // Floating-Origin Virtual Joystick
    this.stickZone.addEventListener('pointerdown', (e) => {
      if (this.stickPointerId !== null) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      this.audio.unlock();
      this.stickPointerId = e.pointerId;
      try {
        this.stickZone.setPointerCapture(e.pointerId);
      } catch {
        // Safe fallback when pointer capture is unavailable in synthetic tests
      }

      const zoneRect = this.stickZone.getBoundingClientRect();
      const localX = e.clientX - zoneRect.left;
      const localY = e.clientY - zoneRect.top;
      const pad = 48;
      const clampedX = Math.max(pad, Math.min(zoneRect.width - pad, localX));
      const clampedY = Math.max(pad, Math.min(zoneRect.height - pad, localY));

      this.stickOriginX = zoneRect.left + clampedX;
      this.stickOriginY = zoneRect.top + clampedY;
      this.stickBase.style.left = `${clampedX}px`;
      this.stickBase.style.top = `${clampedY}px`;
      this.stickZone.classList.add('is-active');
      this.updateJoystickFromPointer(e.clientX, e.clientY);
    });

    this.stickZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.stickPointerId) {
        return;
      }
      e.preventDefault();
      this.updateJoystickFromPointer(e.clientX, e.clientY);
    });

    const endStick = (e: PointerEvent): void => {
      if (e.pointerId !== this.stickPointerId) {
        return;
      }
      e.preventDefault();
      this.resetJoystick();
    };
    this.stickZone.addEventListener('pointerup', endStick);
    this.stickZone.addEventListener('pointercancel', endStick);
    this.stickZone.addEventListener('lostpointercapture', () => {
      this.resetJoystick();
    });
  }

  private bindHoldButton(button: HTMLButtonElement, keyCode: string): void {
    let activePointerId: number | null = null;

    button.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.audio.unlock();
      if (activePointerId !== null) {
        return;
      }
      activePointerId = e.pointerId;
      try {
        button.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture errors in synthetic environments
      }
      button.classList.add('is-pressed');
      this.input.setVirtualKey(keyCode, true);
    });

    const release = (e: PointerEvent): void => {
      if (e.pointerId !== activePointerId) {
        return;
      }
      e.preventDefault();
      activePointerId = null;
      button.classList.remove('is-pressed');
      this.input.setVirtualKey(keyCode, false);
    };

    button.addEventListener('pointerup', release);
    button.addEventListener('pointercancel', release);
    button.addEventListener('lostpointercapture', () => {
      if (activePointerId !== null) {
        activePointerId = null;
        button.classList.remove('is-pressed');
        this.input.setVirtualKey(keyCode, false);
      }
    });
  }

  private bindPulseButton(button: HTMLButtonElement, keyCode: string): void {
    button.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.audio.unlock();
      button.classList.add('is-pressed');
      this.input.pulseVirtualKey(keyCode);
    });

    const clear = (): void => {
      button.classList.remove('is-pressed');
    };
    button.addEventListener('pointerup', clear);
    button.addEventListener('pointercancel', clear);
    button.addEventListener('pointerleave', clear);
  }

  private updateJoystickFromPointer(clientX: number, clientY: number): void {
    const rawDx = clientX - this.stickOriginX;
    const rawDy = clientY - this.stickOriginY;
    const dist = Math.hypot(rawDx, rawDy);
    const clampedDist = Math.min(dist, this.stickMaxRadius);
    const nx = dist > 0.001 ? rawDx / dist : 0;
    const ny = dist > 0.001 ? rawDy / dist : 0;

    const knobX = nx * clampedDist;
    const knobY = ny * clampedDist;
    this.stickKnob.style.transform = `translate3d(${knobX.toFixed(1)}px, ${knobY.toFixed(1)}px, 0)`;

    const normX = knobX / this.stickMaxRadius;
    const normY = knobY / this.stickMaxRadius;
    this.input.setJoystickVector(normX, normY);

    const dir = classifyJoystick8Way(normX, normY);
    this.dirMarkers.up.classList.toggle('is-lit', dir.up);
    this.dirMarkers.down.classList.toggle('is-lit', dir.down);
    this.dirMarkers.left.classList.toggle('is-lit', dir.left);
    this.dirMarkers.right.classList.toggle('is-lit', dir.right);
  }

  private resetJoystick(): void {
    this.stickPointerId = null;
    this.stickZone.classList.remove('is-active');
    this.stickBase.style.left = '50%';
    this.stickBase.style.top = '50%';
    this.stickKnob.style.transform = 'translate3d(0px, 0px, 0)';
    this.dirMarkers.up.classList.remove('is-lit');
    this.dirMarkers.down.classList.remove('is-lit');
    this.dirMarkers.left.classList.remove('is-lit');
    this.dirMarkers.right.classList.remove('is-lit');
    this.input.setJoystickVector(0, 0);
  }

  private releaseAllPointers(): void {
    this.resetJoystick();
    this.attackBtn.classList.remove('is-pressed');
    this.dashBtn.classList.remove('is-pressed');
    this.magicBtn.classList.remove('is-pressed');
    this.input.clearVirtualKeys();
  }

  private toggleFullscreen(): void {
    try {
      if (document.fullscreenElement) {
        void document.exitFullscreen?.().catch(() => {});
      } else {
        void document.documentElement.requestFullscreen?.().catch(() => {});
      }
    } catch {
      // Ignore fullscreen denial on unsupported browsers
    }
  }

  private renderModalBar(mode: GameMode, showHelp: boolean): void {
    this.modalBar.innerHTML = '';

    if (mode === 'paused') {
      this.modalBar.append(
        this.makeModalBtn('◀ 上一项', false, () =>
          this.input.pulseVirtualKey('ArrowLeft'),
        ),
        this.makeModalBtn('★ 强化', true, () =>
          this.input.pulseVirtualKey('Space'),
        ),
        this.makeModalBtn('下一项 ▶', false, () =>
          this.input.pulseVirtualKey('ArrowRight'),
        ),
        this.makeModalBtn('返回游戏', false, () =>
          this.input.pulseVirtualKey('KeyM'),
        ),
      );
      this.modalBar.classList.remove('is-hidden');
      return;
    }

    if (showHelp) {
      this.modalBar.append(
        this.makeModalBtn('◀ 上一页', false, () =>
          this.input.pulseVirtualKey('ArrowLeft'),
        ),
        this.makeModalBtn('下一页 ▶', false, () =>
          this.input.pulseVirtualKey('ArrowRight'),
        ),
        this.makeModalBtn('关闭手册', true, () =>
          this.input.pulseVirtualKey('KeyH'),
        ),
      );
      this.modalBar.classList.remove('is-hidden');
      return;
    }

    if (mode === 'gameover') {
      this.modalBar.append(
        this.makeModalBtn('↻ 重新开始', true, () =>
          this.input.pulseVirtualKey('KeyR'),
        ),
      );
      this.modalBar.classList.remove('is-hidden');
      return;
    }

    if (mode === 'victory') {
      this.modalBar.append(
        this.makeModalBtn('⚔ 开启二周目 NG+', true, () =>
          this.input.pulseVirtualKey('Enter'),
        ),
        this.makeModalBtn('↻ 全新重开', false, () =>
          this.input.pulseVirtualKey('KeyR'),
        ),
      );
      this.modalBar.classList.remove('is-hidden');
      return;
    }

    this.modalBar.classList.add('is-hidden');
  }

  private makeModalBtn(
    label: string,
    primary: boolean,
    onTap: () => void,
  ): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = primary
      ? 'tc-modal-btn tc-modal-btn--primary'
      : 'tc-modal-btn';
    btn.textContent = label;
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.audio.unlock();
      btn.classList.add('is-pressed');
      onTap();
    });
    const clear = (): void => btn.classList.remove('is-pressed');
    btn.addEventListener('pointerup', clear);
    btn.addEventListener('pointercancel', clear);
    btn.addEventListener('pointerleave', clear);
    return btn;
  }

  /**
   * Lightweight frame sync (only touches DOM attributes when values actually change).
   */
  public sync(): void {
    if (!this.active) {
      return;
    }

    const hud = this.level.getMobileHudState();
    const modeKey = `${hud.mode}:${hud.showHelp ? 1 : 0}`;
    if (modeKey !== this.lastModeKey) {
      this.lastModeKey = modeKey;
      const inActivePlay = hud.mode === 'playing' && !hud.showHelp;
      this.playLayer.classList.toggle('is-hidden', !inActivePlay);
      // Show top utility pills ONLY during active play so Sanctuary EXP / Journal headers stay 100% clear!
      this.topBar.classList.toggle('is-hidden', !inActivePlay);
      if (!inActivePlay) {
        this.releaseAllPointers();
      }
      this.renderModalBar(hud.mode, hud.showHelp);
    }

    if (hud.weapon !== this.lastWeapon || hud.arrows !== this.lastArrows) {
      this.lastWeapon = hud.weapon;
      this.lastArrows = hud.arrows;
      if (hud.weapon === 'bow') {
        this.attackIcon.textContent = '🏹';
        this.attackLabel.textContent = `BOW ${hud.arrows}/${hud.maxArrows}`;
        const swapIcon = this.swapWeaponBtn.querySelector('.tc-btn-icon');
        if (swapIcon) swapIcon.textContent = '⚔';
      } else {
        this.attackIcon.textContent = '⚔';
        this.attackLabel.textContent = 'SWORD';
        const swapIcon = this.swapWeaponBtn.querySelector('.tc-btn-icon');
        if (swapIcon) swapIcon.textContent = '🏹';
      }
    }

    if (hud.bowPowerWindow !== this.lastBowPower) {
      this.lastBowPower = hud.bowPowerWindow;
      this.attackBtn.classList.toggle('is-bow-power', hud.bowPowerWindow);
    }

    if (hud.magic !== this.lastMagic) {
      this.lastMagic = hud.magic;
      this.magicIcon.textContent = MAGIC_ICON[hud.magic];
      this.magicLabel.textContent = MAGIC_SHORT_LABEL[hud.magic];
    }

    const dashCooldown = hud.dashReadyRatio < 0.99;
    if (dashCooldown !== this.lastDashCooldown) {
      this.lastDashCooldown = dashCooldown;
      this.dashBtn.classList.toggle('is-cooldown', dashCooldown);
    }

    if (hud.canAffordUpgrade !== this.lastUpgradeReady) {
      this.lastUpgradeReady = hud.canAffordUpgrade;
      this.upgradePill.classList.toggle(
        'tc-pill--upgrade-ready',
        hud.canAffordUpgrade,
      );
    }

    if (hud.isMuted !== this.lastMuted) {
      this.lastMuted = hud.isMuted;
      this.mutePill.textContent = hud.isMuted ? '🔇' : '🔊';
      this.mutePill.classList.toggle('tc-pill--muted', hud.isMuted);
    }

    if (hud.interactLabel !== this.lastInteractLabel) {
      this.lastInteractLabel = hud.interactLabel;
      if (hud.interactLabel) {
        this.interactLabel.textContent = hud.interactLabel;
        this.interactBtn.classList.remove('is-hidden');
      } else {
        this.interactBtn.classList.add('is-hidden');
      }
    }
  }

  public destroy(): void {
    this.releaseAllPointers();
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('orientationchange', this.onResize);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('touchstart', this.onFirstTouch);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
  }
}
