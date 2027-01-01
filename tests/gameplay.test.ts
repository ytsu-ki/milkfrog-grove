import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

import { Boss } from '../src/boss';
import {
  Enemy,
  type EnemyAssetProvider,
  type EnemyPlayerTarget,
  shouldEnemyBeElite,
} from '../src/enemy';
import { parseCsv } from '../src/mapLoader';
import {
  buildBossCSpaceGrid,
  computeContextSteering,
  computeFlowField,
  sampleFlowField,
} from '../src/navigation';
import {
  createAimedProjectile,
  createPlayerArrow,
  Projectile,
} from '../src/projectiles';
import {
  ENTITY_IDS,
  FIXED_DT,
  MONSTER_DATA,
  RELIC_ORDER,
  TILESIZE,
  TOTAL_CHESTS,
  TOTAL_FOUNTAINS,
  TOTAL_SHRINES,
} from '../src/settings';
import { Tile } from '../src/tile';
import { type Collidable, Rect, type Vec2 } from '../src/types';
import {
  areAllShrinesActivated,
  buildBlockedTileSet,
  computeReachableTiles,
  createWorldInteractables,
  findNearestWalkableTile,
  HealingFountain,
  LootPickup,
  RelicShrine,
  resolveBossSpawnPosition,
  rollEnemyLootDrops,
  tileKey,
  TreasureChest,
} from '../src/worldObjects';

function createMockDrawable(width = 64, height = 64): HTMLImageElement {
  return {
    width,
    height,
    naturalWidth: width,
    naturalHeight: height,
  } as unknown as HTMLImageElement;
}

function createMockEnemyAssets(width = 64, height = 64): EnemyAssetProvider {
  const frame = createMockDrawable(width, height);
  return {
    getFrames: (groupKey: string) => {
      if (groupKey.endsWith('/attack')) {
        return [frame, frame];
      }
      return [frame, frame, frame, frame];
    },
  };
}

function createMockPlayer(x: number, y: number): EnemyPlayerTarget {
  return {
    rect: new Rect(x, y, 64, 64),
    getFullWeaponDamage: () => 25,
    getFullMagicDamage: () => 16,
  };
}

describe('Projectiles and Parry mechanic', () => {
  it('reverses and doubles velocity, switches owner to player, turns gold, and stuns/damages enemy on parry', () => {
    const projectile = new Projectile({
      x: 200,
      y: 100,
      vx: -4,
      vy: 1,
      damage: 18,
      owner: 'enemy',
      kind: 'ink',
    });

    const attackRect = Rect.fromCenter(200, 100, 48, 48);
    const parried = projectile.tryParry(attackRect, { x: 160, y: 100 });

    expect(parried).toBe(true);
    expect(projectile.owner).toBe('player');
    expect(projectile.parried).toBe(true);
    expect(projectile.kind).toBe('parried');
    expect(projectile.color).toBe('#ffe066');
    expect(projectile.vel.x).toBeCloseTo(8, 5);
    expect(projectile.vel.y).toBeCloseTo(-2, 5);
    expect(projectile.damage).toBe(40); // Math.max(40, 18 * 2)

    // Cannot parry twice
    expect(projectile.tryParry(attackRect, { x: 160, y: 100 })).toBe(false);

    // Flying parried bolt hits an enemy, deals boosted damage, stuns it, and consumes projectile
    const enemy = new Enemy(
      'squid',
      { x: 208, y: 68 },
      createMockEnemyAssets(64, 64),
      [],
      () => {},
      () => {},
    );
    const initialHp = enemy.health;

    projectile.update(FIXED_DT);
    const hit = projectile.applyHitToTarget(enemy, 1000);
    expect(hit).toBe(true);
    expect(enemy.health).toBe(initialHp - 40);
    expect(enemy.stunTimerMs).toBeGreaterThan(0);
    expect(projectile.alive).toBe(false);
  });

  it('destroys projectiles against solid wall/object tiles while passing over grass', () => {
    const grass = new Tile(128, 64, 'grass', createMockDrawable(64, 64));
    const wall = new Tile(192, 64, 'invisible');

    const proj = createAimedProjectile(
      { x: 96, y: 96 },
      { x: 300, y: 96 },
      16,
      15,
      'ink',
    );

    // Step across grass tile -> stays alive
    proj.update(FIXED_DT, [grass, wall]);
    proj.update(FIXED_DT, [grass, wall]);
    expect(proj.alive).toBe(true);

    // Continue into boundary wall -> dies cleanly
    for (let i = 0; i < 8 && proj.alive; i++) {
      proj.update(FIXED_DT, [grass, wall]);
    }
    expect(proj.alive).toBe(false);
  });

  it('launches createPlayerArrow at exact 45-degree diagonal, flies over grass, and stops on solid walls', () => {
    const diagAngle = Math.PI / 4; // +45° Southeast
    const arrow = createPlayerArrow({ x: 100, y: 100 }, diagAngle, 14, 24, 'charged');

    expect(arrow.owner).toBe('player');
    expect(arrow.kind).toBe('arrow');
    expect(arrow.piercing).toBe(false);
    expect(arrow.cutsGrass).toBe(true);
    expect(arrow.vel.x).toBeCloseTo(arrow.vel.y, 5);
    expect(Math.hypot(arrow.vel.x, arrow.vel.y)).toBeCloseTo(14, 5);

    const grass = new Tile(112, 112, 'grass', createMockDrawable(64, 64));
    const wall = new Tile(192, 192, 'invisible');

    // Flies smoothly over grass along exact 45° diagonal (dx === dy)
    arrow.update(FIXED_DT, [grass, wall]);
    arrow.update(FIXED_DT, [grass, wall]);
    expect(arrow.alive).toBe(true);
    expect(arrow.pos.x - 100).toBeCloseTo(arrow.pos.y - 100, 5);
    expect(arrow.pos.x).toBeCloseTo(100 + Math.cos(diagAngle) * 28, 4);

    // Stops cleanly when hitting solid wall
    for (let i = 0; i < 16 && arrow.alive; i++) {
      arrow.update(FIXED_DT, [grass, wall]);
    }
    expect(arrow.alive).toBe(false);
  });

  it('pierces through lined-up enemies once each for power_arrow while consuming standard arrow on first hit', () => {
    const enemy1 = new Enemy(
      'squid',
      { x: 120, y: 68 },
      createMockEnemyAssets(64, 64),
      [],
      () => {},
      () => {},
    );
    const enemy2 = new Enemy(
      'squid',
      { x: 220, y: 68 },
      createMockEnemyAssets(64, 64),
      [],
      () => {},
      () => {},
    );

    const hp1 = enemy1.health;
    const hp2 = enemy2.health;

    // Piercing Power Shot flies east (+X) through both enemies
    const powerArrow = createPlayerArrow({ x: 96, y: 100 }, 0, 18.5, 44, 'power');
    expect(powerArrow.kind).toBe('power_arrow');
    expect(powerArrow.piercing).toBe(true);
    expect(powerArrow.isCrit).toBe(true);

    let hits1 = 0;
    let hits2 = 0;
    for (let tick = 0; tick < 15; tick++) {
      const nowMs = 1000 + tick * FIXED_DT;
      powerArrow.update(FIXED_DT);
      if (powerArrow.applyHitToTarget(enemy1, nowMs)) hits1++;
      if (powerArrow.applyHitToTarget(enemy2, nowMs)) hits2++;
    }

    expect(hits1).toBe(1);
    expect(hits2).toBe(1);
    expect(enemy1.health).toBe(hp1 - 44);
    expect(enemy2.health).toBe(hp2 - 44);
    expect(powerArrow.alive).toBe(true); // survived both hits!

    // Standard arrow consumes itself on first enemy hit and never reaches enemy2
    const enemy3 = new Enemy(
      'squid',
      { x: 120, y: 68 },
      createMockEnemyAssets(64, 64),
      [],
      () => {},
      () => {},
    );
    const enemy4 = new Enemy(
      'squid',
      { x: 220, y: 68 },
      createMockEnemyAssets(64, 64),
      [],
      () => {},
      () => {},
    );
    const stdArrow = createPlayerArrow({ x: 96, y: 100 }, 0, 14, 22, 'charged');
    let hits3 = 0;
    let hits4 = 0;
    for (let tick = 0; tick < 15; tick++) {
      const nowMs = 2000 + tick * FIXED_DT;
      stdArrow.update(FIXED_DT);
      if (stdArrow.applyHitToTarget(enemy3, nowMs)) hits3++;
      if (stdArrow.applyHitToTarget(enemy4, nowMs)) hits4++;
    }

    expect(hits3).toBe(1);
    expect(hits4).toBe(0);
    expect(stdArrow.alive).toBe(false);
    expect(enemy3.health).toBe(hp1 - 22);
    expect(enemy4.health).toBe(hp2);
  });
});

describe('Smart Enemy status effects, Elites, and distinct monster AI', () => {
  it('applies burn DOT, poison DOT, freeze speed reduction, stun, and white hit flash', () => {
    const enemy = new Enemy(
      'raccoon',
      { x: 0, y: 0 },
      createMockEnemyAssets(240, 240),
      [],
      () => {},
      () => {},
    );

    // White hit flash on direct damage
    const startHp = enemy.health;
    expect(
      enemy.takeDirectDamage(20, { x: 200, y: 0 }, 1000, { isCrit: true }),
    ).toBe(true);
    expect(enemy.health).toBe(startHp - 20);
    expect(enemy.hitFlashMs).toBe(90);

    // Freeze slows movement to 0.35x once invulnerability wears off
    enemy.cooldowns(1500);
    expect(enemy.vulnerable).toBe(true);
    const normalSpeed = enemy.getEffectiveSpeed();
    enemy.applyFreeze(2500);
    expect(enemy.getEffectiveSpeed()).toBeCloseTo(normalSpeed * 0.35, 5);

    // Burn DOT deals periodic damage
    const hpBeforeBurn = enemy.health;
    enemy.applyBurn(1000, 8);
    enemy.tickStatusEffects(900); // 2 ticks at 450ms interval = 16 damage
    expect(enemy.health).toBe(hpBeforeBurn - 16);

    // Poison DOT deals periodic damage
    const hpBeforePoison = enemy.health;
    enemy.applyPoison(1100, 7);
    enemy.tickStatusEffects(1000); // 2 ticks at 500ms interval = 14 damage
    expect(enemy.health).toBe(hpBeforePoison - 14);

    // Stun freezes movement to 0
    enemy.applyStun(500);
    expect(enemy.getEffectiveSpeed()).toBe(0);
    enemy.tickStatusEffects(500);
    expect(enemy.stunTimerMs).toBe(0);
  });

  it('scales Elite variants (1.8x HP, 2.5x EXP, 1.25x damage) and selects ~20% deterministically', () => {
    const eliteSquid = new Enemy(
      'squid',
      { x: 0, y: 0 },
      createMockEnemyAssets(64, 64),
      [],
      () => {},
      () => {},
      undefined,
      undefined,
      { isElite: true },
    );

    expect(eliteSquid.isElite).toBe(true);
    expect(eliteSquid.maxHealth).toBe(Math.round(MONSTER_DATA.squid.health * 1.8));
    expect(eliteSquid.health).toBe(eliteSquid.maxHealth);
    expect(eliteSquid.exp).toBe(Math.round(MONSTER_DATA.squid.exp * 2.5));
    expect(eliteSquid.attackDamage).toBe(
      Math.round(MONSTER_DATA.squid.damage * 1.25),
    );

    let eliteCount = 0;
    for (let i = 0; i < 35; i++) {
      if (shouldEnemyBeElite(i, 'bamboo')) {
        eliteCount++;
      }
    }
    expect(eliteCount).toBe(7); // exactly 20% of 35 map enemies
  });

  it('fires parryable ink projectiles from squid and triggers raccoon telegraphed AoE slam', () => {
    const spawnedProjectiles: Projectile[] = [];
    const squid = new Enemy(
      'squid',
      { x: 0, y: 0 },
      createMockEnemyAssets(64, 64),
      [],
      () => {},
      () => {},
      undefined,
      undefined,
      {
        onSpawnProjectile: (p) => spawnedProjectiles.push(p),
      },
    );
    const player = createMockPlayer(220, 0);

    for (let tick = 0; tick < 80; tick++) {
      const nowMs = tick * FIXED_DT;
      squid.update(nowMs);
      squid.enemyUpdate(player, nowMs);
    }
    expect(spawnedProjectiles.length).toBeGreaterThanOrEqual(1);
    expect(spawnedProjectiles[0].kind).toBe('ink');
    expect(spawnedProjectiles[0].owner).toBe('enemy');

    // Raccoon telegraphed ground-slam shockwave
    const shockwaves: Array<{ radius: number; damage: number }> = [];
    const damagePlayer = vi.fn();
    const raccoon = new Enemy(
      'raccoon',
      { x: 0, y: 0 },
      createMockEnemyAssets(240, 240),
      [],
      damagePlayer,
      () => {},
      undefined,
      undefined,
      {
        onShockwave: (_pos, radius, damage) =>
          shockwaves.push({ radius, damage }),
      },
    );
    // Keep player inside slam range (> 120px melee attackRadius, <= 225px slam range)
    const slamPlayer = createMockPlayer(280, 88);
    let sawTelegraph = false;
    for (let tick = 0; tick < 130; tick++) {
      const nowMs = tick * FIXED_DT;
      // Keep distance in 175px band so raccoon triggers slam rather than melee
      slamPlayer.rect.centerX = raccoon.rect.centerX + 170;
      slamPlayer.rect.centerY = raccoon.rect.centerY;
      raccoon.update(nowMs);
      raccoon.enemyUpdate(slamPlayer, nowMs);
      if (raccoon.getSlamWindupProgress() > 0) {
        sawTelegraph = true;
      }
      if (shockwaves.length > 0) {
        break;
      }
    }

    expect(sawTelegraph).toBe(true);
    expect(shockwaves.length).toBe(1);
    expect(shockwaves[0].radius).toBe(180);
    expect(damagePlayer).toHaveBeenCalled();
  });
});

function createMockCc0Assets(): EnemyAssetProvider & {
  getBossSheetFrames: (state: 'idle' | 'walk' | 'hit') => readonly HTMLImageElement[];
  dirs: Record<'down' | 'up' | 'left' | 'right', HTMLImageElement[]>;
  bossHit: HTMLImageElement[];
} {
  const mk = (size: number): HTMLImageElement => createMockDrawable(size, size);
  const makeDirs = (size: number) => ({
    down: [mk(size), mk(size), mk(size), mk(size)],
    up: [mk(size), mk(size), mk(size), mk(size)],
    left: [mk(size), mk(size), mk(size), mk(size)],
    right: [mk(size), mk(size), mk(size), mk(size)],
  });
  const dirs = makeDirs(64);
  const beastDirs = makeDirs(80);
  const fireball = [mk(16), mk(16), mk(16), mk(16)];
  const energy = [mk(16), mk(16), mk(16), mk(16)];
  const bossIdle = [mk(200), mk(200), mk(200), mk(200), mk(200)];
  const bossWalk = [mk(200), mk(200), mk(200), mk(200), mk(200), mk(200)];
  const bossHit = [mk(200), mk(200), mk(200)];
  const base = createMockEnemyAssets(64, 64);
  return {
    getFrames: base.getFrames,
    getMonsterDirectionalFrames: (key) => (key === 'beast' ? beastDirs : dirs),
    getProjectileFrames: (key) => (key === 'fireball' ? fireball : energy),
    getBossSheetFrames: (state) =>
      state === 'idle' ? bossIdle : state === 'walk' ? bossWalk : bossHit,
    dirs,
    bossHit,
  };
}

describe('CC0 iconic 4-direction monsters, Demon Cyclops Boss, and elemental bolts', () => {
  it('animates enemies from the facing-specific CC0 sheet and keeps rect at native 64x64 (80x80 beast)', () => {
    const assets = createMockCc0Assets();
    const bamboo = new Enemy(
      'bamboo',
      { x: 0, y: 0 },
      assets,
      [],
      () => {},
      () => {},
    );
    expect(bamboo.visualSpecies).toBe('cyclops');
    expect(bamboo.hasDirectionalSprites()).toBe(true);
    expect(bamboo.rect.width).toBe(64);
    expect(bamboo.rect.height).toBe(64);

    // Player to the right -> faces right and draws from the right-facing frames
    const rightPlayer = createMockPlayer(220, 0);
    bamboo.enemyUpdate(rightPlayer, 16);
    bamboo.update(16);
    expect(bamboo.facing).toBe('right');
    expect(assets.dirs.right).toContain(bamboo.image);

    // Player straight above -> faces up
    const upPlayer = createMockPlayer(0, -240);
    bamboo.enemyUpdate(upPlayer, 32);
    bamboo.update(32);
    expect(bamboo.facing).toBe('up');
    expect(assets.dirs.up).toContain(bamboo.image);

    const beast = new Enemy(
      'raccoon',
      { x: 0, y: 0 },
      assets,
      [],
      () => {},
      () => {},
    );
    expect(beast.visualSpecies).toBe('beast');
    expect(beast.rect.width).toBe(80);
    expect(beast.rect.height).toBe(80);
  });

  it('fires CC0 animated energy / fireball bolts with correct native orientation and telegraphs first', () => {
    const assets = createMockCc0Assets();
    const spawned: Projectile[] = [];
    const dragon = new Enemy(
      'squid',
      { x: 0, y: 0 },
      assets,
      [],
      () => {},
      () => {},
      undefined,
      undefined,
      { visualSpecies: 'dragon', onSpawnProjectile: (p) => spawned.push(p) },
    );
    const player = createMockPlayer(220, 0);

    let sawTelegraph = false;
    for (let tick = 0; tick < 80 && spawned.length === 0; tick++) {
      const nowMs = tick * FIXED_DT;
      dragon.update(nowMs);
      dragon.enemyUpdate(player, nowMs);
      if (dragon.isTelegraphing()) {
        sawTelegraph = true;
      }
    }

    expect(sawTelegraph).toBe(true);
    expect(spawned.length).toBe(1);
    expect(spawned[0].owner).toBe('enemy');
    expect(spawned[0].spriteFrames).toHaveLength(4);
    expect(spawned[0].nativeAngleOffset).toBeCloseTo(-Math.PI / 2, 6);
    expect(spawned[0].color).toBe('#ff7b00');
    expect(spawned[0].getCurrentSpriteFrame()).toBe(spawned[0].spriteFrames[0]);

    // Sprite bolts stay fully parryable
    const bolt = spawned[0];
    expect(bolt.tryParry(bolt.rect.inflate(20, 20), { x: 0, y: 0 })).toBe(true);
    expect(bolt.owner).toBe('player');
    expect(bolt.spriteFrames).toHaveLength(4);
  });

  it('renders the Demon Cyclops Boss at native 200x200 with hit-recoil frames and CC0 fireball waves', () => {
    const assets = createMockCc0Assets();
    const projectiles: Projectile[] = [];
    const boss = new Boss(
      { x: 600, y: 600 },
      assets,
      [],
      () => {},
      () => {},
      undefined,
      undefined,
      { onSpawnProjectile: (p) => projectiles.push(p) },
    );

    expect(boss.usesCc0Sheet).toBe(true);
    expect(boss.rect.width).toBe(200);
    expect(boss.rect.height).toBe(200);
    expect(boss.hitbox.width).toBe(112);

    boss.takeDirectDamage(30, { x: 700, y: 600 }, 1000);
    boss.update(1016);
    expect(assets.bossHit).toContain(boss.image);

    const player = createMockPlayer(850, 600);
    for (let tick = 0; tick < 160 && projectiles.length === 0; tick++) {
      const nowMs = 2000 + tick * FIXED_DT;
      boss.update(nowMs);
      boss.bossUpdate(player, nowMs);
    }
    expect(projectiles.length).toBe(5);
    expect(projectiles[0].kind).toBe('boss_wave');
    expect(projectiles[0].spriteFrames).toHaveLength(4);
    expect(projectiles[0].nativeAngleOffset).toBeCloseTo(-Math.PI / 2, 6);
  });

  it('runs The Great Milk Frog 3-Phase Final Boss (唐笑 -> 一字嘴 -> 红温): phase-specific sheets, Sky Leap Slam, scorching P3 patterns, and defeat', () => {
    const mk = (size: number): HTMLImageElement => createMockDrawable(size, size);
    const makePhaseSheets = () => ({
      idle: [mk(200), mk(200), mk(200), mk(200)],
      walk: [mk(200), mk(200), mk(200), mk(200), mk(200), mk(200)],
      jump: [mk(200), mk(200), mk(200), mk(200)],
      hit: [mk(200), mk(200), mk(200)],
    });
    const p1Sheets = makePhaseSheets();
    const p2Sheets = makePhaseSheets();
    const p3Sheets = makePhaseSheets();
    const sheetsByPhase = { 1: p1Sheets, 2: p2Sheets, 3: p3Sheets } as const;
    const peachSprite = mk(16);
    const heartSprite = mk(16);
    const slipperSprite = mk(16);
    const base = createMockEnemyAssets(64, 64);

    const frogAssets = {
      getFrames: base.getFrames,
      getMilkFrogBossFrames: (
        state: 'idle' | 'walk' | 'jump' | 'hit',
        phase: 1 | 2 | 3 = 1,
      ) => sheetsByPhase[phase][state],
      getMilkFrogProjectileSprite: (key: 'peach' | 'heart' | 'slipper') =>
        key === 'peach' ? peachSprite : key === 'heart' ? heartSprite : slipperSprite,
    };

    const projectiles: Projectile[] = [];
    const shockwaves: Array<{ radius: number; damage: number; color: string }> = [];
    const leapLands: Array<{ pos: { x: number; y: number }; radius: number; color: string }> = [];
    const damagePlayer = vi.fn();
    const onPhaseChange = vi.fn();
    const onDefeated = vi.fn();
    const addExp = vi.fn();
    const audio = {
      playHit: vi.fn(),
      playDeath: vi.fn(),
      playEnemyAttack: vi.fn(),
      playFrogRoar: vi.fn(),
      playFrogLeap: vi.fn(),
    };
    let nowMs = 1000;

    const frog = new Boss(
      { x: 600, y: 600 },
      frogAssets,
      [],
      damagePlayer,
      addExp,
      undefined,
      audio,
      {
        archetype: 'milk_frog',
        ngPlusLevel: 1, // 1600 * 1.5 = 2400 HP, 2500 * 1.35 = 3375 EXP
        onSpawnProjectile: (p) => projectiles.push(p),
        onShockwave: (_pos, radius, damage, color) =>
          shockwaves.push({ radius, damage, color }),
        onLeapLand: (pos, radius, color) => leapLands.push({ pos, radius, color }),
        onPhaseChange,
        onDefeated,
      },
    );

    expect(frog.archetype).toBe('milk_frog');
    expect(frog.name).toBe('THE GREAT MILK FROG');
    expect(frog.maxPhase).toBe(3);
    expect(frog.usesCc0Sheet).toBe(true);
    expect(frog.rect.width).toBe(200);
    expect(frog.rect.height).toBe(200);
    expect(frog.maxHealth).toBe(2400);
    expect(frog.exp).toBe(3375);
    expect(frog.zHeight).toBe(0);
    expect(frog.facingLeft).toBe(true);
    expect(p1Sheets.idle).toContain(frog.image);
    expect(frog.getBossHudState()).toMatchObject({
      active: true,
      defeated: false,
      name: 'THE GREAT MILK FROG',
      health: 2400,
      maxHealth: 2400,
      phase: 1,
      maxPhase: 3,
      phaseLabel: 'PHASE I · 唐笑',
      archetype: 'milk_frog',
    });

    // 0. Living Gaze facingLeft flip with 20px deadzone hysteresis (zero vertical-alignment jitter!)
    const nearRightPlayer = createMockPlayer(frog.rect.centerX + 12 - 32, frog.rect.centerY - 32);
    frog.bossUpdate(nearRightPlayer, nowMs);
    expect(frog.facingLeft).toBe(true); // +12px stays inside 20px deadzone
    const farRightPlayer = createMockPlayer(frog.rect.centerX + 80 - 32, frog.rect.centerY - 32);
    frog.bossUpdate(farRightPlayer, nowMs);
    expect(frog.facingLeft).toBe(false); // +80px flips to face right!
    const nearLeftPlayer = createMockPlayer(frog.rect.centerX - 15 - 32, frog.rect.centerY - 32);
    frog.bossUpdate(nearLeftPlayer, nowMs);
    expect(frog.facingLeft).toBe(false); // -15px stays inside deadzone
    const farLeftPlayer = createMockPlayer(frog.rect.centerX - 80 - 32, frog.rect.centerY - 32);
    frog.bossUpdate(farLeftPlayer, nowMs);
    expect(frog.facingLeft).toBe(true); // -80px flips cleanly back to face left

    // Verify draw() applies horizontal mirror around cx when facing away from native sprite side
    const scaleCalls: Array<[number, number]> = [];
    const mockCtx = {
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn(),
      scale: vi.fn((sx: number, sy: number) => scaleCalls.push([sx, sy])),
      fillRect: vi.fn(),
      drawImage: vi.fn(),
      fillStyle: '',
      globalAlpha: 1,
      imageSmoothingEnabled: false,
    } as unknown as CanvasRenderingContext2D;
    frog.facingLeft = false; // P1 native left -> needs mirror (-1, 1)
    frog.draw(mockCtx, 100, 100);
    expect(scaleCalls).toContainEqual([-1, 1]);
    scaleCalls.length = 0;
    frog.facingLeft = true; // P1 native left -> no mirror
    frog.draw(mockCtx, 100, 100);
    expect(scaleCalls).toHaveLength(0);

    const player = createMockPlayer(840, 600);

    // 1. Phase 1 (唐笑): silent visual telegraph -> 7-shot tumbling 黄桃罐头 (peachSprite) spread
    for (let tick = 0; tick < 120 && projectiles.length === 0; tick++) {
      nowMs += FIXED_DT;
      frog.update(nowMs);
      frog.bossUpdate(player, nowMs);
    }
    expect(frog.facingLeft).toBe(false); // player is to the right of Milk Frog
    expect(projectiles).toHaveLength(7);
    expect(projectiles[0].kind).toBe('orb');
    expect(projectiles[0].sprite).toBe(peachSprite);
    expect(projectiles[0].spriteScale).toBe(2);
    expect(projectiles[0].color).toBe('#e8b339');
    expect(projectiles[0].spinMode).toBe('tumble');
    expect(
      projectiles[0].tryParry(projectiles[0].rect.inflate(20, 20), player.rect.center),
    ).toBe(true);

    // 2. Phase 1 Sky Leap Slam: windup crouch -> airborne peak zHeight -> landing shockwave (r=210) + onLeapLand + 6-way tumbling 黄桃罐头 + 750ms recover punish window
    projectiles.length = 0;
    shockwaves.length = 0;
    leapLands.length = 0;
    let peakZ = 0;
    let blockedAirborneHit = false;
    let sawCrouchFrame = false;
    let sawSoarFrame = false;
    let sawCrashFrame = false;
    let contactDuringHighAir = false;

    for (let tick = 0; tick < 200 && shockwaves.length === 0; tick++) {
      nowMs += FIXED_DT;
      frog.update(nowMs);
      frog.bossUpdate(player, nowMs);

      if (frog.pattern === 'leap_windup' && frog.image === p1Sheets.jump[0]) {
        sawCrouchFrame = true;
      }
      if (frog.pattern === 'leap_airborne') {
        if (frog.zHeight > peakZ) peakZ = frog.zHeight;
        if (frog.image === p1Sheets.jump[1] || frog.image === p1Sheets.jump[2]) {
          sawSoarFrame = true;
        }
        if (frog.image === p1Sheets.jump[3]) {
          sawCrashFrame = true;
        }
        if (frog.zHeight > 50 && !blockedAirborneHit) {
          const hit = frog.takeDirectDamage(50, player.rect.center, nowMs);
          expect(hit).toBe(false);
          blockedAirborneHit = true;

          const prevCalls = damagePlayer.mock.calls.length;
          const overlapPlayer = createMockPlayer(frog.rect.centerX - 32, frog.rect.centerY - 32);
          frog.bossUpdate(overlapPlayer, nowMs);
          if (damagePlayer.mock.calls.length > prevCalls) {
            contactDuringHighAir = true;
          }
        }
      }
    }

    expect(audio.playFrogLeap).toHaveBeenCalled();
    expect(sawCrouchFrame).toBe(true);
    expect(sawSoarFrame).toBe(true);
    expect(sawCrashFrame).toBe(true);
    expect(peakZ).toBeGreaterThan(120);
    expect(blockedAirborneHit).toBe(true);
    expect(contactDuringHighAir).toBe(false);
    expect(frog.zHeight).toBe(0);
    expect(frog.pattern).toBe('recover');
    expect(shockwaves).toHaveLength(1);
    expect(shockwaves[0].radius).toBe(210);
    expect(shockwaves[0].color).toBe('#e8b339');
    expect(leapLands).toHaveLength(1);
    expect(leapLands[0]).toMatchObject({ radius: 210, color: '#e8b339' });
    expect(projectiles).toHaveLength(6);
    expect(projectiles[0].sprite).toBe(peachSprite);
    expect(projectiles[0].color).toBe('#e8b339');
    expect(projectiles[0].spinMode).toBe('tumble');

    // 3. High-Reward Parry Counter: source === 'parry' amplifies damage by 1.8x (min 85) + clean >= 320ms stagger!
    nowMs += 1000;
    const hpBeforeParryMin = frog.health;
    frog.takeDirectDamage(40, player.rect.center, nowMs, {
      ignoreInvulnerability: true,
      source: 'parry',
    });
    expect(hpBeforeParryMin - frog.health).toBe(85); // max(85, round(40 * 1.8 = 72)) = 85
    expect(frog.stunTimerMs).toBe(320);

    // End-to-end parried Peach Jar hitting Milk Frog via applyHitToTarget passes source: 'parry' & triggers 1.8x bonus!
    const parriedJar = new Projectile({
      x: frog.rect.centerX,
      y: frog.rect.centerY,
      vx: -4,
      vy: 0,
      damage: 30,
      owner: 'enemy',
      kind: 'orb',
      sprite: peachSprite,
      spinMode: 'tumble',
    });
    expect(parriedJar.tryParry(parriedJar.rect.inflate(16, 16), player.rect.center)).toBe(true);
    expect(parriedJar.damage).toBe(60);
    const hpBeforeParriedHit = frog.health;
    expect(parriedJar.applyHitToTarget(frog, nowMs + 50)).toBe(true);
    expect(hpBeforeParriedHit - frog.health).toBe(108); // round(60 * 1.8) = 108
    expect(frog.stunTimerMs).toBeGreaterThanOrEqual(320);
    frog.stunTimerMs = 0;

    // 4. Phase 2 (一字嘴) triggers at <= 66.7% HP -> switches live to P2 sheets & fires 10-way upright 红宝石比心 (heartSprite)
    nowMs += 1000;
    shockwaves.length = 0;
    projectiles.length = 0;
    frog.takeDirectDamage(900, player.rect.center, nowMs, {
      ignoreInvulnerability: true,
    });
    expect(frog.phase).toBe(2);
    expect(audio.playFrogRoar).toHaveBeenCalledTimes(1);
    expect(onPhaseChange).toHaveBeenCalledWith(2, frog);
    expect(shockwaves[0]).toMatchObject({ radius: 240, color: '#d99b26' });
    expect(frog.getBossHudState()).toMatchObject({
      phase: 2,
      maxPhase: 3,
      phaseLabel: 'PHASE II · 一字嘴',
    });

    // Advance past brief hurt anim -> animates from P2 sheets & fires 10-way upright 比心爱心 ring cleanly
    for (let tick = 0; tick < 30; tick++) {
      nowMs += FIXED_DT;
      frog.update(nowMs);
      frog.bossUpdate(player, nowMs);
    }
    expect(
      p2Sheets.idle.includes(frog.image as HTMLImageElement) ||
        p2Sheets.walk.includes(frog.image as HTMLImageElement),
    ).toBe(true);
    expect(projectiles).toHaveLength(10);
    expect(projectiles[0].sprite).toBe(heartSprite);
    expect(projectiles[0].color).toBe('#d99b26');
    expect(projectiles[0].spinMode).toBe('upright');

    // Verify symmetric FRONT sheets (p1 hit / p2_idle) NEVER mirror, while directional native-LEFT sheets (p2_jump, p2_hit, p2_walk) mirror ONLY when facingLeft === false!
    frog.image = p2Sheets.idle[0];
    scaleCalls.length = 0;
    frog.facingLeft = true;
    frog.draw(mockCtx, 100, 100);
    frog.facingLeft = false;
    frog.draw(mockCtx, 100, 100);
    expect(scaleCalls).toHaveLength(0);

    frog.image = p1Sheets.hit[1];
    scaleCalls.length = 0;
    frog.facingLeft = false;
    frog.draw(mockCtx, 100, 100);
    expect(scaleCalls).toHaveLength(0);

    frog.image = p2Sheets.hit[1];
    scaleCalls.length = 0;
    frog.facingLeft = true;
    frog.draw(mockCtx, 100, 100);
    expect(scaleCalls).toHaveLength(0);
    frog.facingLeft = false;
    frog.draw(mockCtx, 100, 100);
    expect(scaleCalls).toContainEqual([-1, 1]);

    frog.image = p2Sheets.jump[0];
    scaleCalls.length = 0;
    frog.facingLeft = false;
    frog.draw(mockCtx, 100, 100);
    expect(scaleCalls).toContainEqual([-1, 1]);

    // 5. Phase 3 (红温) triggers at <= 33.3% HP -> switches live to P3 sheets & fires tumbling 给你一拖鞋 (slipperSprite)
    nowMs += 1000;
    shockwaves.length = 0;
    leapLands.length = 0;
    projectiles.length = 0;
    frog.takeDirectDamage(800, player.rect.center, nowMs, {
      ignoreInvulnerability: true,
    });
    expect(frog.phase).toBe(3);
    expect(audio.playFrogRoar).toHaveBeenCalledTimes(2);
    expect(onPhaseChange).toHaveBeenCalledWith(3, frog);
    expect(shockwaves[0]).toMatchObject({ radius: 270, color: '#d92b3a' });
    expect(frog.getBossHudState()).toMatchObject({
      phase: 3,
      maxPhase: 3,
      phaseLabel: 'PHASE III · 红温!',
    });

    // Advance through Phase 3 Staggered Double 10-way 飞拖鞋 Storm + Double Crimson Leap Slam (r=210, r=250) + 900ms overheat recovery
    let sawP3Visual = false;
    let sawDoubleLeap = false;
    let sawOverheatRecover = false;
    for (let tick = 0; tick < 280; tick++) {
      nowMs += FIXED_DT;
      frog.update(nowMs);
      frog.bossUpdate(player, nowMs);
      if (
        p3Sheets.idle.includes(frog.image as HTMLImageElement) ||
        p3Sheets.walk.includes(frog.image as HTMLImageElement) ||
        p3Sheets.jump.includes(frog.image as HTMLImageElement)
      ) {
        sawP3Visual = true;
      }
      if (
        frog.pattern === 'double_leap_1_air' ||
        frog.pattern === 'double_leap_2_air'
      ) {
        sawDoubleLeap = true;
      }
      if (frog.pattern === 'recover') {
        sawOverheatRecover = true;
      }
    }
    expect(sawP3Visual).toBe(true);
    expect(sawDoubleLeap).toBe(true);
    expect(sawOverheatRecover).toBe(true);
    expect(leapLands.map((l) => l.radius)).toEqual([210, 250]);
    expect(leapLands.map((l) => l.color)).toEqual(['#ff8c42', '#d92b3a']);
    expect(projectiles.length).toBeGreaterThanOrEqual(36); // 10+10 storm + 8+8 double leap
    expect(projectiles[0].sprite).toBe(slipperSprite);
    expect(projectiles[0].color).toBe('#d92b3a');
    expect(projectiles[0].spinMode).toBe('tumble');

    // 5. Also verify single huge hit from Phase 1 straight to <= 33.3% jumps cleanly to Phase 3!
    const jumpFrog = new Boss(
      { x: 600, y: 600 },
      frogAssets,
      [],
      () => {},
      () => {},
      undefined,
      audio,
      { archetype: 'milk_frog', onPhaseChange },
    );
    jumpFrog.takeDirectDamage(1200, player.rect.center, nowMs + 500, {
      ignoreInvulnerability: true,
    }); // 1600 -> 400 (25% HP)
    expect(jumpFrog.phase).toBe(3);
    expect(p3Sheets.idle).toContain(jumpFrog.image);

    // 6. Defeat awards EXP and triggers defeat callback cleanly
    nowMs += 1000;
    frog.takeDirectDamage(9999, player.rect.center, nowMs, {
      ignoreInvulnerability: true,
    });
    expect(frog.alive).toBe(false);
    expect(frog.defeated).toBe(true);
    expect(onDefeated).toHaveBeenCalledTimes(1);
    expect(addExp).toHaveBeenCalledTimes(1);
    expect(addExp).toHaveBeenCalledWith(3375);
    expect(frog.getBossHudState()).toMatchObject({
      active: false,
      defeated: true,
      health: 0,
      maxPhase: 3,
      archetype: 'milk_frog',
    });
  });
});

describe('Ancient Grove Guardian Boss multi-phase encounter', () => {
  it('scales HP by NG+ level, transitions Phase 1 -> Phase 2 at <=50% HP, fires patterns, caps summons, and triggers defeat', () => {
    const projectiles: Projectile[] = [];
    const shockwaves: number[] = [];
    const summonedPositions: Vec2[] = [];
    let activeMinions = 0;
    const onPhaseChange = vi.fn();
    const onDefeated = vi.fn();
    const addExp = vi.fn();

    const boss = new Boss(
      { x: 600, y: 600 },
      createMockEnemyAssets(240, 240),
      [],
      () => {},
      addExp,
      undefined,
      undefined,
      {
        ngPlusLevel: 1, // 1200 * 1.5 = 1800 HP
        onSpawnProjectile: (p) => projectiles.push(p),
        onShockwave: (_pos, radius) => shockwaves.push(radius),
        onSummonMinion: (pos) => {
          summonedPositions.push(pos);
          activeMinions++;
        },
        getActiveMinionCount: () => activeMinions,
        onPhaseChange,
        onDefeated,
      },
    );

    expect(boss.maxHealth).toBe(1800);
    // Native 1:1 240x240 pixel scale (zero fractional Mixels!)
    expect(boss.rect.width).toBe(240);
    expect(boss.rect.height).toBe(240);
    expect(boss.getBossHudState()).toMatchObject({
      active: true,
      defeated: false,
      phase: 1,
      health: 1800,
      maxHealth: 1800,
    });

    const player = createMockPlayer(850, 600);

    // Run Phase 1 until first fan volley fires (5 projectiles)
    for (let tick = 0; tick < 120 && projectiles.length === 0; tick++) {
      const nowMs = tick * FIXED_DT;
      boss.update(nowMs);
      boss.bossUpdate(player, nowMs);
    }
    expect(projectiles.length).toBe(5);
    expect(projectiles[0].kind).toBe('boss_wave');

    // Damage Boss down to exactly 50% HP (900) -> triggers Phase 2!
    boss.takeDirectDamage(900, player.rect.center, 5000, {
      ignoreInvulnerability: true,
    });
    expect(boss.phase).toBe(2);
    expect(onPhaseChange).toHaveBeenCalledTimes(1);
    expect(onPhaseChange).toHaveBeenCalledWith(2, boss);
    expect(boss.getBossHudState().phase).toBe(2);

    // Run Phase 2 long enough for spiral ring (12 projectiles x 2) and capped minion summon (<= 2)
    projectiles.length = 0;
    for (let tick = 0; tick < 420; tick++) {
      const nowMs = 5000 + tick * FIXED_DT;
      boss.update(nowMs);
      boss.bossUpdate(player, nowMs);
    }
    expect(projectiles.length).toBeGreaterThanOrEqual(24);
    expect(summonedPositions.length).toBeLessThanOrEqual(2);
    expect(shockwaves.length).toBeGreaterThanOrEqual(1);

    // Defeat Boss -> triggers defeat callback & awards EXP exactly once
    boss.takeDirectDamage(9999, player.rect.center, 20000, {
      ignoreInvulnerability: true,
    });
    expect(boss.alive).toBe(false);
    expect(boss.defeated).toBe(true);
    expect(onDefeated).toHaveBeenCalledTimes(1);
    expect(addExp).toHaveBeenCalledTimes(1);
    expect(addExp).toHaveBeenCalledWith(boss.exp);
    expect(boss.getBossHudState()).toMatchObject({
      active: false,
      defeated: true,
      health: 0,
    });

    // Subsequent updates never double-award EXP
    boss.checkDeath();
    expect(addExp).toHaveBeenCalledTimes(1);
  });

  it('keeps Enemy and Boss alpha solid (1.0) during hitFlashMs and keeps Boss solid (>=0.72) during i-frames even when sin(nowMs) < 0', () => {
    // Pick a timestamp where Math.sin(nowMs) < 0 (waveValue === 0)
    const negativeWaveMs = 4.5;
    expect(Math.sin(negativeWaveMs)).toBeLessThan(0);

    const enemy = new Enemy(
      'squid',
      { x: 0, y: 0 },
      createMockEnemyAssets(64, 64),
      [],
      () => {},
      () => {},
    );
    enemy.takeDirectDamage(15, { x: 100, y: 0 }, negativeWaveMs);
    expect(enemy.hitFlashMs).toBe(90);
    enemy.animate(negativeWaveMs);
    expect(enemy.alpha).toBe(1);

    const boss = new Boss(
      { x: 300, y: 300 },
      createMockEnemyAssets(240, 240),
      [],
      () => {},
      () => {},
    );
    boss.takeDirectDamage(40, { x: 400, y: 300 }, negativeWaveMs);
    expect(boss.hitFlashMs).toBe(90);
    boss.update(negativeWaveMs);
    expect(boss.alpha).toBe(1);

    // After hitFlashMs expires (still inside Boss i-frames), Boss stays solid (>= 0.72) with warm flash
    boss.hitFlashMs = 0;
    boss.update(negativeWaveMs);
    expect(boss.vulnerable).toBe(false);
    expect(boss.alpha).toBeGreaterThanOrEqual(0.72);
  });

  it('suppresses minion overhead mini-HP bar when overlapping active Boss rect', () => {
    const fillRect = vi.fn();
    const mockCtx = {
      save: vi.fn(),
      restore: vi.fn(),
      fillRect,
      fillStyle: '',
      globalAlpha: 1,
      imageSmoothingEnabled: false,
    } as unknown as CanvasRenderingContext2D;

    const eliteNearBoss = new Enemy(
      'bamboo',
      { x: 300, y: 300 },
      createMockEnemyAssets(64, 64),
      [],
      () => {},
      () => {},
      undefined,
      undefined,
      { isElite: true },
    );

    const bossRect = Rect.fromCenter(332, 332, 240, 240);
    // Overlapping boss torso -> suppressed (0 draw calls)
    eliteNearBoss.drawOverlay(mockCtx, { x: 0, y: 0 }, bossRect);
    expect(fillRect).not.toHaveBeenCalled();

    // Far away boss -> renders normally
    const farBossRect = Rect.fromCenter(1200, 1200, 240, 240);
    eliteNearBoss.drawOverlay(mockCtx, { x: 0, y: 0 }, farBossRect);
    expect(fillRect).toHaveBeenCalled();
  });
});

describe('World objects: chests, shrines, fountains, loot, and walkable placement', () => {
  it('opens TreasureChest once to grant unique Relic + EXP and activates all 3 Shrines to awaken Boss', () => {
    const chest = new TreasureChest(1, 30, 20, 'flame_ring', 180);
    const nearbyPlayer = new Rect(30 * TILESIZE, 20 * TILESIZE, 64, 64);
    expect(chest.suppressPrompt).toBe(false);
    chest.suppressPrompt = true;
    expect(chest.canInteract(nearbyPlayer)).toBe(true);
    chest.suppressPrompt = false;
    expect(chest.canInteract(nearbyPlayer)).toBe(true);

    const reward = chest.open();
    expect(reward).toEqual({ exp: 180, relicId: 'flame_ring' });
    expect(chest.opened).toBe(true);
    expect(chest.open()).toBeNull();
    expect(chest.canInteract(nearbyPlayer)).toBe(false);

    const shrines = [
      new RelicShrine(1, 'SHRINE 1', 32, 16),
      new RelicShrine(2, 'SHRINE 2', 20, 22),
      new RelicShrine(3, 'SHRINE 3', 35, 31),
    ];
    expect(areAllShrinesActivated(shrines)).toBe(false);

    expect(shrines[0].activate()).toBe(true);
    expect(shrines[0].activate()).toBe(false); // cannot activate twice
    expect(areAllShrinesActivated(shrines)).toBe(false);

    expect(shrines[1].activate()).toBe(true);
    expect(areAllShrinesActivated(shrines)).toBe(false);

    expect(shrines[2].activate()).toBe(true);
    expect(areAllShrinesActivated(shrines)).toBe(true);
  });

  it('restores player HP & MP smoothly at HealingFountain and magnetically pulls LootPickups', () => {
    const fountain = new HealingFountain(1, 36, 23);
    const player = {
      health: 40,
      energy: 10,
      stats: { health: 100, energy: 60 },
    };
    expect(fountain.isPlayerInRange(fountain.rect.center)).toBe(true);

    const res = fountain.applyHealing(player, 1000);
    expect(res.healedHp).toBeGreaterThan(15);
    expect(res.restoredMp).toBeGreaterThan(12);
    expect(player.health).toBeLessThanOrEqual(player.stats.health);

    // Magnetic pickup pulls toward player within 120px and collects
    const gem = new LootPickup({ x: 100, y: 100, kind: 'gem' });
    const playerCenter = { x: 190, y: 100 }; // 90px away (< 120px)
    let collected = false;
    for (let tick = 0; tick < 80; tick++) {
      if (gem.updatePickup(playerCenter, FIXED_DT)) {
        collected = true;
        break;
      }
    }
    expect(collected).toBe(true);
    expect(gem.alive).toBe(false);

    // Elite loot drop guarantee
    const eliteDrops = rollEnemyLootDrops(
      { x: 0, y: 0 },
      true,
      ['vampire_fang'],
      () => 0.1,
    );
    expect(eliteDrops.length).toBeGreaterThanOrEqual(3);
    expect(eliteDrops.some((d) => d.kind === 'relic')).toBe(true);
  });

  it('findNearestWalkableTile and createWorldInteractables never place objects on blocked CSV tiles', () => {
    const mapDir = path.resolve(process.cwd(), 'public/assets/map');
    const boundaryGrid = parseCsv(
      fs.readFileSync(path.join(mapDir, 'map_FloorBlocks.csv'), 'utf8'),
    );
    const objectGrid = parseCsv(
      fs.readFileSync(path.join(mapDir, 'map_Objects.csv'), 'utf8'),
    );
    const grassGrid = parseCsv(
      fs.readFileSync(path.join(mapDir, 'map_Grass.csv'), 'utf8'),
    );
    const entitiesGrid = parseCsv(
      fs.readFileSync(path.join(mapDir, 'map_Entities.csv'), 'utf8'),
    );

    let spawn = { col: 33, row: 21 };
    for (let r = 0; r < entitiesGrid.length; r++) {
      for (let c = 0; c < entitiesGrid[r].length; c++) {
        if (entitiesGrid[r][c] === ENTITY_IDS.player) {
          spawn = { col: c, row: r };
        }
      }
    }

    const blocked = buildBlockedTileSet(boundaryGrid, objectGrid);
    const reachable = computeReachableTiles(
      spawn.col,
      spawn.row,
      blocked,
      boundaryGrid[0].length,
      boundaryGrid.length,
    );
    expect(reachable.size).toBeGreaterThan(500);

    // Deliberately ask for a blocked wall tile (0, 0 is outer water, 23, 0 is boundary wall)
    const resolvedFromWall = findNearestWalkableTile(
      23,
      0,
      blocked,
      boundaryGrid[0].length,
      boundaryGrid.length,
      undefined,
      reachable,
    );
    expect(blocked.has(tileKey(resolvedFromWall.col, resolvedFromWall.row))).toBe(
      false,
    );
    expect(
      reachable.has(tileKey(resolvedFromWall.col, resolvedFromWall.row)),
    ).toBe(true);

    // Full interactables generation covers all 6 unique relics, 3 shrines, 2 fountains on valid walkable tiles
    const bundle = createWorldInteractables(
      boundaryGrid,
      objectGrid,
      grassGrid,
      spawn,
    );
    expect(bundle.chests).toHaveLength(TOTAL_CHESTS);
    expect(bundle.shrines).toHaveLength(TOTAL_SHRINES);
    expect(bundle.fountains).toHaveLength(TOTAL_FOUNTAINS);

    const chestRelics = new Set(bundle.chests.map((c) => c.relicId));
    expect(chestRelics.size).toBe(RELIC_ORDER.length);
    for (const relicId of RELIC_ORDER) {
      expect(chestRelics.has(relicId)).toBe(true);
    }

    const usedCoords = new Set<string>();
    const allPlaced = [
      ...bundle.chests,
      ...bundle.shrines,
      ...bundle.fountains,
    ];
    for (const item of allPlaced) {
      const key = tileKey(item.col, item.row);
      expect(bundle.blockedSet.has(key)).toBe(false);
      expect(bundle.reachableSet.has(key)).toBe(true);
      expect(usedCoords.has(key)).toBe(false);
      usedCoords.add(key);
    }

    // Chest #1 and Fountain #1 are close to player spawn for immediate discovery
    const firstChestDist = Math.hypot(
      bundle.chests[0].col - spawn.col,
      bundle.chests[0].row - spawn.row,
    );
    const firstFountainDist = Math.hypot(
      bundle.fountains[0].col - spawn.col,
      bundle.fountains[0].row - spawn.row,
    );
    expect(firstChestDist).toBeLessThanOrEqual(6);
    expect(firstFountainDist).toBeLessThanOrEqual(6);

    // Boss spawn position resolves cleanly into an obstacle-free clearing with ZERO Frame-0 hitbox overlap
    // across all shrine activation positions and player spawn!
    const solidObstacles: Tile[] = [];
    for (let r = 0; r < boundaryGrid.length; r++) {
      for (let c = 0; c < boundaryGrid[r].length; c++) {
        if (boundaryGrid[r][c] === '395') {
          solidObstacles.push(new Tile(c * TILESIZE, r * TILESIZE, 'invisible'));
        }
        if (objectGrid[r][c] !== '-1') {
          solidObstacles.push(
            new Tile(c * TILESIZE, r * TILESIZE, 'object', null, {
              width: 128,
              height: 128,
            }),
          );
        }
      }
    }

    const testPlayerCenters: Vec2[] = [
      { x: spawn.col * TILESIZE + 32, y: spawn.row * TILESIZE + 32 },
      ...bundle.shrines.map((s) => s.rect.center),
    ];
    for (const playerPos of testPlayerCenters) {
      const bossPos = resolveBossSpawnPosition(
        bundle.blockedSet,
        bundle.reachableSet,
        playerPos,
        boundaryGrid[0].length,
        boundaryGrid.length,
      );
      const bossCol = Math.floor(bossPos.x / TILESIZE);
      const bossRow = Math.floor(bossPos.y / TILESIZE);
      expect(bundle.blockedSet.has(tileKey(bossCol, bossRow))).toBe(false);
      expect(bundle.reachableSet.has(tileKey(bossCol, bossRow))).toBe(true);

      const spawnedBoss = new Boss(
        bossPos,
        createMockEnemyAssets(240, 240),
        solidObstacles,
        () => {},
        () => {},
      );
      for (const obstacle of solidObstacles) {
        expect(spawnedBoss.hitbox.intersects(obstacle.hitbox)).toBe(false);
      }
    }
  });
});

describe('Boss tree navigation, vaulting, and Milk Frog hit expressions', () => {
  function createMockMilkFrogAssets() {
    const mk = (size: number): HTMLImageElement => createMockDrawable(size, size);
    const makePhaseSheets = () => ({
      idle: [mk(200), mk(200), mk(200), mk(200)],
      walk: [mk(200), mk(200), mk(200), mk(200), mk(200), mk(200)],
      jump: [mk(200), mk(200), mk(200), mk(200)],
      hit: [mk(200), mk(200), mk(200)],
    });
    const sheetsByPhase = {
      1: makePhaseSheets(),
      2: makePhaseSheets(),
      3: makePhaseSheets(),
    } as const;
    const base = createMockEnemyAssets(64, 64);
    return {
      sheetsByPhase,
      assets: {
        getFrames: base.getFrames,
        getMilkFrogBossFrames: (
          state: 'idle' | 'walk' | 'jump' | 'hit',
          phase: 1 | 2 | 3 = 1,
        ) => sheetsByPhase[phase][state],
        getMilkFrogProjectileSprite: () => mk(16),
      },
    };
  }

  it('navigates smoothly AROUND a tree placed directly between Boss and Player instead of getting wedged', () => {
    const { assets } = createMockMilkFrogAssets();
    // Place a 128x128 tree trunk directly on the line between Boss (400, 600) and Player (860, 600)
    const tree = new Tile(560, 640, 'object', null, { width: 128, height: 128 });
    // Also put a destructible grass patch in front of Boss — must NEVER block a Boss!
    const grass = new Tile(440, 620, 'grass');

    const boss = new Boss(
      { x: 400, y: 600 },
      assets,
      [tree, grass],
      () => {},
      () => {},
      undefined,
      undefined,
      { archetype: 'milk_frog' },
    );

    const player = createMockPlayer(860 - 32, 600 - 32);
    let nowMs = 1000;
    for (let tick = 0; tick < 220; tick++) {
      nowMs += FIXED_DT;
      boss.update(nowMs);
      boss.bossUpdate(player, nowMs);
    }

    // Boss must have steered smoothly past the tree's right edge (tree.hitbox.right = 688) toward Player!
    expect(boss.rect.centerX).toBeGreaterThan(tree.hitbox.right);
    expect(boss.getFootCollider().intersects(tree.hitbox)).toBe(false);
  });

  function makeObstacle(
    x: number,
    y: number,
    w: number,
    h: number,
    spriteType: 'object' | 'invisible' | 'grass' = 'object',
    destructible = false,
  ): Collidable & { destructible: boolean } {
    const box = new Rect(x, y, w, h);
    return { spriteType, rect: box, hitbox: box, alive: true, destructible };
  }

  it('passes cleanly through a 128px (2-tile) gap between two stones using its proportional 72x56 pushbox while preserving 112px combat hitbox', () => {
    const { assets } = createMockMilkFrogAssets();
    // Two indestructible stones vertically framing an exact 128px (2-tile) corridor at y in [576, 704]
    // Top stone hitbox bottom = 576; Bottom stone hitbox top = 704 (gap = 128px)
    const topStone = makeObstacle(560, 480, 128, 96, 'object', false);
    const bottomStone = makeObstacle(560, 704, 128, 96, 'object', false);

    const boss = new Boss(
      { x: 420, y: 602 }, // 72x56 pushbox centerY = 602 + 20 + 46 - 28 = 640 (exact center of [576, 704]!)
      assets,
      [topStone, bottomStone],
      () => {},
      () => {},
      undefined,
      undefined,
      { archetype: 'milk_frog' },
    );

    // Combat hurtbox remains full 112x92 while ground navigation pushbox is proportional 72x56
    expect(boss.hitbox.width).toBe(112);
    expect(boss.hitbox.height).toBe(92);
    expect(boss.getFootCollider().width).toBe(72);
    expect(boss.getFootCollider().height).toBe(56);

    // Drive straight rightward through the 128px corridor
    boss.direction = { x: 1, y: 0 };
    for (let tick = 0; tick < 130; tick++) {
      boss.direction = { x: 1, y: 0 };
      boss.moveBoss(2.8, false, { x: 860, y: 640 });
    }

    expect(boss.rect.centerX).toBeGreaterThan(topStone.hitbox.right + 20);
    expect(boss.getFootCollider().intersects(topStone.hitbox)).toBe(false);
    expect(boss.getFootCollider().intersects(bottomStone.hitbox)).toBe(false);
  });

  it('vaults freely OVER a solid row of obstacles during leap_airborne and nudges safely outside any indestructible obstacle on landing', () => {
    const { assets } = createMockMilkFrogAssets();
    // Solid unbroken vertical wall of 5 objects at x = [540..668] blocking ground walking completely
    const treeWall: Collidable[] = [0, 1, 2, 3, 4].map((i) =>
      makeObstacle(540, 360 + i * 96, 128, 96, 'object', false),
    );
    // Indestructible rock sitting directly under the player's target coordinates to verify nudgeOutOfObstacles()
    const landingRock = makeObstacle(740, 560, 96, 80, 'object', false);
    const allObstacles: Collidable[] = [...treeWall, landingRock];

    const frog = new Boss(
      { x: 420, y: 560 },
      assets,
      allObstacles,
      () => {},
      () => {},
      undefined,
      undefined,
      { archetype: 'milk_frog' },
    );

    // Player sits behind the wall directly on top of landingRock
    const player = createMockPlayer(788 - 32, 600 - 32);
    let nowMs = 1000;
    let sawAirborne = false;
    let landedAfterAirborne = false;

    for (let tick = 0; tick < 240; tick++) {
      nowMs += FIXED_DT;
      frog.update(nowMs);
      frog.bossUpdate(player, nowMs);
      if (frog.pattern === 'leap_airborne' && frog.zHeight > 40) {
        sawAirborne = true;
      }
      if (sawAirborne && frog.zHeight === 0) {
        landedAfterAirborne = true;
        break;
      }
    }

    expect(sawAirborne).toBe(true);
    expect(landedAfterAirborne).toBe(true);
    // Must have vaulted cleanly OVER the x=[540..668] wall!
    expect(frog.rect.centerX).toBeGreaterThan(668);
    // On touchdown, 72x56 pushbox must be nudged completely clear of every obstacle hitbox!
    const foot = frog.getFootCollider();
    for (const obs of allObstacles) {
      expect(foot.intersects(obs.hitbox)).toBe(false);
    }
  });

  it('smashes destructible trees during stalk, charge_active, and Sky Leap landing via onDestroyTreesInRadius', () => {
    const { assets } = createMockMilkFrogAssets();
    const blockingTrees = [
      makeObstacle(470, 570, 64, 64, 'object', true),
      makeObstacle(534, 570, 64, 64, 'object', true),
      makeObstacle(620, 570, 64, 64, 'object', true),
    ];
    const smashCalls: Array<{ radius: number; destroyed: number }> = [];
    const onDestroyTreesInRadius = (center: Vec2, radius: number): number => {
      let count = 0;
      for (const tree of blockingTrees) {
        if (!tree.alive) continue;
        const nearX = Math.max(tree.hitbox.left, Math.min(center.x, tree.hitbox.right));
        const nearY = Math.max(tree.hitbox.top, Math.min(center.y, tree.hitbox.bottom));
        if (Math.hypot(nearX - center.x, nearY - center.y) <= radius) {
          tree.alive = false;
          count++;
        }
      }
      smashCalls.push({ radius, destroyed: count });
      return count;
    };

    const frog = new Boss(
      { x: 400, y: 560 },
      assets,
      blockingTrees,
      () => {},
      () => {},
      undefined,
      undefined,
      {
        archetype: 'milk_frog',
        onDestroyTreesInRadius,
        sampleFlowDirection: () => ({ x: 1, y: 0 }),
      },
    );

    // 1. Direct stalk push into destructible tree smashes it (radius 74) and advances right through!
    frog.direction = { x: 1, y: 0 };
    for (let i = 0; i < 15; i++) {
      frog.direction = { x: 1, y: 0 };
      frog.moveBoss(4, false);
    }
    expect(blockingTrees[0].alive).toBe(false);
    expect(smashCalls.some((c) => c.radius === 74 && c.destroyed > 0)).toBe(true);

    // 2. Leap landing & Charge Rush also invoke onDestroyTreesInRadius (190 on leap land, 68 on charge)!
    const player = createMockPlayer(760 - 32, 560 - 32);
    let nowMs = 1000;
    for (let tick = 0; tick < 360; tick++) {
      nowMs += FIXED_DT;
      frog.update(nowMs);
      frog.bossUpdate(player, nowMs);
    }
    expect(smashCalls.some((c) => c.radius === 190)).toBe(true);
    expect(smashCalls.some((c) => c.radius === 68)).toBe(true);
    expect(blockingTrees.every((t) => !t.alive)).toBe(true);
  });

  it('decouples Clean Impact Staging: 48ms bright flash -> 480ms opaque untinted F0/F1/F2 recoil with damped kick', () => {
    const { sheetsByPhase, assets } = createMockMilkFrogAssets();
    const frog = new Boss(
      { x: 600, y: 600 },
      assets,
      [],
      () => {},
      () => {},
      undefined,
      undefined,
      { archetype: 'milk_frog' },
    );

    // Pick a timestamp where sin(nowMs) < 0 so i-frame blink WOULD dip alpha if not suppressed!
    let nowMs = 4.71238898; // sin(3*PI/2) = -1
    frog.takeDirectDamage(35, { x: 700, y: 600 }, nowMs);
    expect(frog.hitFlashMs).toBe(48);
    expect(frog.hurtAnimMs).toBe(480);

    const seenHitFrames = new Set<number>();
    let ticksInHitAnim = 0;
    let checkedCleanUntintedDraw = false;

    const drawnImages: Array<{ img: unknown; x: number; alpha: number }> = [];
    const mockCtx = {
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn(),
      scale: vi.fn(),
      fillRect: vi.fn(),
      drawImage: vi.fn((img: unknown, x: number) => {
        drawnImages.push({ img, x, alpha: mockCtx.globalAlpha });
      }),
      fillStyle: '',
      globalAlpha: 1,
      imageSmoothingEnabled: false,
    } as unknown as CanvasRenderingContext2D;

    // Step across 480ms (~29 ticks at 60Hz) and verify Clean Impact Staging (~432ms untinted opaque hold)!
    for (let tick = 0; tick < 34; tick++) {
      nowMs += FIXED_DT;
      frog.update(nowMs);
      const hitIdx = sheetsByPhase[1].hit.indexOf(frog.image as HTMLImageElement);
      if (hitIdx !== -1) {
        seenHitFrames.add(hitIdx);
        ticksInHitAnim++;
        // Once the 48ms flash finishes while hurtAnimMs > 0, Milk Frog MUST stay alpha === 1 and untinted!
        if (frog.hitFlashMs === 0) {
          expect(frog.alpha).toBe(1);
          if (!checkedCleanUntintedDraw) {
            drawnImages.length = 0;
            frog.facingLeft = true;
            frog.draw(mockCtx, 200, 200);
            expect(drawnImages).toHaveLength(1);
            expect(drawnImages[0].img).toBe(frog.image);
            expect(drawnImages[0].alpha).toBe(1);
            // Knockback from x=700 pushes Boss left (-X), so damped recoil offset shifts spriteX < 200
            expect(drawnImages[0].x).toBeLessThan(200);
            checkedCleanUntintedDraw = true;
          }
        }
      }
    }

    expect(checkedCleanUntintedDraw).toBe(true);
    expect(seenHitFrames.has(0)).toBe(true);
    expect(seenHitFrames.has(1)).toBe(true);
    expect(seenHitFrames.has(2)).toBe(true);
    expect(ticksInHitAnim).toBeGreaterThanOrEqual(28);
    expect(ticksInHitAnim).toBeLessThanOrEqual(30);
    expect(frog.hurtAnimMs).toBe(0);
    expect(sheetsByPhase[1].hit).not.toContain(frog.image);
  });
});

describe('Boss Navigation (Minkowski C-Space, Concave Flow Field, 16-Dir Context Steering)', () => {
  function makeNavObstacle(
    x: number,
    y: number,
    w: number,
    h: number,
    spriteType: 'object' | 'invisible' | 'grass' = 'object',
    destructible = false,
  ): Collidable & { destructible: boolean } {
    const box = new Rect(x, y, w, h);
    return { spriteType, rect: box, hitbox: box, alive: true, destructible };
  }

  it('builds Minkowski C-space grid: blocks narrow 1-tile stone chokes, preserves 2-tile corridors, and marks destructible trees as cost-2', () => {
    const cols = 10;
    const rows = 6;
    const T = TILESIZE; // 64

    // Narrow 1-tile (64px) stone choke at col=2 (stones at col=1 and col=3, row=2)
    const chokeLeft = makeNavObstacle(1 * T, 2 * T, T, T, 'object', false);
    const chokeRight = makeNavObstacle(3 * T, 2 * T, T, T, 'object', false);

    // Wide 2-tile (128px) corridor at cols=6,7 (stones at col=5 and col=8, row=2)
    const wideLeft = makeNavObstacle(5 * T, 2 * T, T, T, 'object', false);
    const wideRight = makeNavObstacle(8 * T, 2 * T, T, T, 'object', false);

    // Destructible tree at col=4, row=4 (cost-2) + grass at col=0, row=0 (ignored -> 0)
    const tree = makeNavObstacle(4 * T, 4 * T, T, T, 'object', true);
    const grass = makeNavObstacle(0, 0, T, T, 'grass', false);

    const grid = buildBossCSpaceGrid(
      cols,
      rows,
      [chokeLeft, chokeRight, wideLeft, wideRight, tree, grass],
      36,
      true,
    );

    // Narrow 1-tile choke at (2, 2) MUST be sealed (1) by Minkowski inflation (36 + 36 = 72 > 64)
    expect(grid[2 * cols + 2]).toBe(1);
    // Wide 2-tile corridor at (6, 2) and (7, 2) MUST remain open (0)
    expect(grid[2 * cols + 6]).toBe(0);
    expect(grid[2 * cols + 7]).toBe(0);
    // Destructible tree cell marked as cost-2 (2); grass ignored (0)
    expect(grid[4 * cols + 4]).toBe(2);
    expect(grid[0]).toBe(0);
  });

  it('solves a concave U-shaped stone pocket via Flow Field (routes BACKWARDS out the mouth where greedy steering deadlocks!)', () => {
    const cols = 12;
    const rows = 9;
    const T = TILESIZE;

    // Build a left-opening concave U-shaped wall of indestructible stones:
    // Top arm: row=2, cols 3..6
    // Right back-wall: col=6, rows 2..6
    // Bottom arm: row=6, cols 3..6
    // Boss starts DEEP INSIDE pocket at (col=5, row=4); Player stands OUTSIDE to the right at (col=9, row=4)!
    const uWalls: Collidable[] = [];
    for (let c = 3; c <= 6; c++) {
      uWalls.push(makeNavObstacle(c * T, 2 * T, T, T, 'invisible', false));
      uWalls.push(makeNavObstacle(c * T, 6 * T, T, T, 'invisible', false));
    }
    for (let r = 3; r <= 5; r++) {
      uWalls.push(makeNavObstacle(6 * T, r * T, T, T, 'invisible', false));
    }

    const cSpace = buildBossCSpaceGrid(cols, rows, uWalls, 36, true);
    const field = computeFlowField(cSpace, cols, rows, 9, 4, T);

    // Inside the U-pocket at (col=5, row=4), the flow vector MUST point LEFT (backwards, dir.x < -0.5)
    // to exit the concave pocket instead of greedily slamming right into col=6!
    const startPos: Vec2 = { x: 5.5 * T, y: 4.5 * T };
    const startDir = sampleFlowField(field, startPos);
    expect(startDir).not.toBeNull();
    expect(startDir!.x).toBeLessThan(-0.5);

    // Follow the Flow Field step-by-step from inside the U-pocket -> MUST reach Player at (9.5*T, 4.5*T)!
    const pos: Vec2 = { ...startPos };
    const targetPos: Vec2 = { x: 9.5 * T, y: 4.5 * T };
    let reachedTarget = false;
    for (let step = 0; step < 300; step++) {
      const distToTarget = Math.hypot(targetPos.x - pos.x, targetPos.y - pos.y);
      if (distToTarget < T * 0.75) {
        reachedTarget = true;
        break;
      }
      const dir = sampleFlowField(field, pos);
      expect(dir).not.toBeNull();
      pos.x += dir!.x * 16;
      pos.y += dir!.y * 16;
      // Never step into an indestructible U-wall tile
      const c = Math.floor(pos.x / T);
      const r = Math.floor(pos.y / T);
      expect(cSpace[r * cols + c]).not.toBe(1);
    }
    expect(reachedTarget).toBe(true);
  });

  it('deflects smoothly around a boulder dead-ahead using 16-direction Context Steering without deadlocking', () => {
    const pos: Vec2 = { x: 300, y: 300 };
    const preferredDir: Vec2 = { x: 1, y: 0 };
    // Indestructible boulder sitting dead-center ahead along +X
    const boulder = makeNavObstacle(355, 260, 80, 80, 'object', false);

    const steeredDefault = computeContextSteering(
      pos,
      preferredDir,
      [boulder],
      86,
      32,
      0,
    );
    expect(Math.hypot(steeredDefault.x, steeredDefault.y)).toBeCloseTo(1, 3);
    // Must deflect strongly laterally away from the dead-ahead boulder (zero deadlock!)
    expect(Math.abs(steeredDefault.y)).toBeGreaterThan(0.35);

    // Respects stickySign (+1 deflects downward +Y, -1 deflects upward -Y) with zero oscillation!
    const steeredDown = computeContextSteering(
      pos,
      preferredDir,
      [boulder],
      86,
      32,
      1,
    );
    const steeredUp = computeContextSteering(
      pos,
      preferredDir,
      [boulder],
      86,
      32,
      -1,
    );
    expect(steeredDown.y).toBeGreaterThan(0.35);
    expect(steeredUp.y).toBeLessThan(-0.35);
  });
});
