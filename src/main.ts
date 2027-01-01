import './style.css';

import { AssetManager } from './assets';
import { AudioManager } from './audio';
import { InputManager } from './input';
import { Level } from './level';
import { TouchControlsOverlay } from './touchControls';
import {
  FIXED_DT,
  HEIGHT,
  MAX_FRAME_DELTA_MS,
  UI_FONT_FAMILY,
  UI_FONT_SIZE,
  WATER_COLOR,
  WIDTH,
} from './settings';
import type { LoadProgress } from './types';
import {
  drawBeveledBar,
  drawOrnatePanel,
  drawPixelText,
  drawTitleCrest,
  UI_PALETTE,
} from './uiTheme';

function drawLoadingBackdrop(ctx: CanvasRenderingContext2D): void {
  const grad = ctx.createRadialGradient(
    WIDTH / 2,
    HEIGHT * 0.45,
    40,
    WIDTH / 2,
    HEIGHT * 0.5,
    WIDTH * 0.68,
  );
  grad.addColorStop(0, '#2a2016');
  grad.addColorStop(0.55, '#19120c');
  grad.addColorStop(1, '#0d0a07');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
}

function renderLoadingScreen(
  ctx: CanvasRenderingContext2D,
  progress: LoadProgress,
): void {
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  drawLoadingBackdrop(ctx);

  const panelW = 540;
  const panelH = 268;
  const panelX = Math.floor((WIDTH - panelW) / 2);
  const panelY = Math.floor((HEIGHT - panelH) / 2);
  const ratio =
    progress.total > 0 ? Math.min(1, progress.loaded / progress.total) : 0;
  const percent = Math.round(ratio * 100);

  drawOrnatePanel(ctx, panelX, panelY, panelW, panelH, {
    variant: 'parchment',
    cornerRivets: true,
    notchCorners: true,
    glowColor: UI_PALETTE.gold,
  });

  drawTitleCrest(ctx, WIDTH / 2, panelY + 62, performance.now());

  drawPixelText(ctx, 'ECHOES OF THE GROVE', WIDTH / 2, panelY + 126, {
    font: `20px "${UI_FONT_FAMILY}", monospace`,
    color: UI_PALETTE.inkSepia,
    shadowColor: 'rgba(255, 253, 244, 0.55)',
    shadowOffset: 2,
    align: 'center',
    baseline: 'middle',
  });

  const barW = 436;
  const barH = 24;
  const barX = Math.floor((WIDTH - barW) / 2);
  const barY = panelY + 166;
  drawBeveledBar(ctx, barX, barY, barW, barH, ratio, {
    fillColor: UI_PALETTE.groveEmerald,
    highlightColor: UI_PALETTE.groveEmeraldHi,
    shadowColor: UI_PALETTE.groveEmeraldLo,
    frameColor: UI_PALETTE.woodMid,
    segments: 10,
  });

  drawPixelText(ctx, `LOADING REALM  ${percent}%`, WIDTH / 2, panelY + 218, {
    font: `13px "${UI_FONT_FAMILY}", monospace`,
    color: UI_PALETTE.inkMuted,
    shadowOffset: 0,
    align: 'center',
    baseline: 'middle',
  });

  ctx.restore();
}

function renderErrorScreen(ctx: CanvasRenderingContext2D, message: string): void {
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  drawLoadingBackdrop(ctx);

  const panelW = 640;
  const panelH = 180;
  const panelX = Math.floor((WIDTH - panelW) / 2);
  const panelY = Math.floor((HEIGHT - panelH) / 2);

  drawOrnatePanel(ctx, panelX, panelY, panelW, panelH, {
    variant: 'crimson',
    cornerRivets: true,
    notchCorners: true,
    glowColor: UI_PALETTE.crimson,
  });

  drawPixelText(ctx, 'FAILED TO LOAD ASSETS', WIDTH / 2, panelY + 64, {
    font: `${UI_FONT_SIZE}px "${UI_FONT_FAMILY}", monospace`,
    color: UI_PALETTE.hpHi,
    outlineColor: UI_PALETTE.panelOutline,
    outlineWidth: 2,
    align: 'center',
    baseline: 'middle',
  });

  drawPixelText(ctx, message, WIDTH / 2, panelY + 116, {
    font: '13px monospace',
    color: UI_PALETTE.ivory,
    align: 'center',
    baseline: 'middle',
  });

  ctx.restore();
}

async function bootstrap(): Promise<void> {
  const canvas = document.getElementById('game-canvas');
  if (!(canvas instanceof HTMLCanvasElement)) {
    throw new Error('Missing #game-canvas element');
  }

  canvas.width = WIDTH;
  canvas.height = HEIGHT;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to acquire 2D rendering context');
  }
  ctx.imageSmoothingEnabled = false;

  renderLoadingScreen(ctx, { loaded: 0, total: 1, label: 'Starting...' });

  let assets: AssetManager;
  try {
    assets = await AssetManager.load((progress) => {
      renderLoadingScreen(ctx, progress);
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error('Asset loading failed:', error);
    renderErrorScreen(ctx, message);
    return;
  }

  const input = new InputManager(window);
  input.attachCanvasClick(canvas);
  const audio = new AudioManager(assets);
  audio.attachUnlockListeners(window);
  const level = new Level(assets, input, audio);
  const touchRoot = document.getElementById('touch-controls-root');
  const touchControls = touchRoot
    ? new TouchControlsOverlay(touchRoot, level, input, audio)
    : null;
  const isDev = Boolean(
    (import.meta as ImportMeta & { env?: { DEV?: boolean } }).env?.DEV,
  );
  if (isDev) {
    (window as unknown as { __zeldaLevel?: Level }).__zeldaLevel = level;
  }

  let lastTimestamp = performance.now();
  let accumulator = 0;
  let elapsedMs = 0;

  const frame = (timestamp: number): void => {
    const rawDelta = timestamp - lastTimestamp;
    lastTimestamp = timestamp;
    const clampedDelta = Math.min(Math.max(rawDelta, 0), MAX_FRAME_DELTA_MS);
    accumulator += clampedDelta;

    while (accumulator >= FIXED_DT) {
      elapsedMs += FIXED_DT;
      level.update(elapsedMs);
      input.endTick();
      accumulator -= FIXED_DT;
    }

    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = WATER_COLOR;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    level.draw(ctx);
    touchControls?.sync();

    requestAnimationFrame(frame);
  };

  requestAnimationFrame(frame);
}

void bootstrap();
