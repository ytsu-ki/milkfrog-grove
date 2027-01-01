import { describe, expect, it, vi } from 'vitest';

import {
  AudioManager,
  type EnemyAudio,
  type MagicAudio,
} from '../src/audio';
import { getHeroOccludingBodyRect, YSortCamera } from '../src/camera';
import { Enemy, type EnemyAssetProvider } from '../src/enemy';
import type { InputManager } from '../src/input';
import { Level } from '../src/level';
import { MagicPlayer } from '../src/magic';
import {
  type AnimationAssetProvider,
  AnimationPlayer,
  type MirroredDrawableMarker,
  ParticleEffect,
  reflectImages,
} from '../src/particles';
import {
  angleToCardinal,
  type ArrowFireRequest,
  calculateMagicDamage,
  calculateWeaponDamage,
  classifyBowShotTier,
  Player,
  type PlayerAssetSource,
  recoverEnergy,
  type WeaponAttackRequest,
} from '../src/player';
import { createPlayerArrow } from '../src/projectiles';
import {
  BOW_DRAW_MOVE_SPEED_MULT,
  BOW_MAX_ARROWS,
  BOW_MUZZLE_OFFSET,
  BOW_POWER_DAMAGE_MULT,
  BOW_POWER_SPEED,
  BOW_QUICK_DAMAGE_MULT,
  BOW_SWORD_HIT_REFILL,
  CHARGE_DAMAGE_MULT,
  CHARGE_THRESHOLD_MS,
  DASH_COOLDOWN_MS,
  DASH_ENERGY_COST,
  DIAGONAL_RELEASE_GRACE_MS,
  ENEMY_INVULNERABILITY_MS,
  FIXED_DT,
  FROST_FREEZE_DURATION_MS,
  FROST_NOVA_RADIUS,
  MAGIC_DATA,
  MAGIC_ORDER,
  MONSTER_DATA,
  PERFECT_DODGE_ENERGY_REFUND,
  PLAYER_INITIAL_STATS,
  PLAYER_INVULNERABILITY_MS,
  SPIN_ATTACK_RADIUS,
  SWORD_SWEEP_RADIUS,
  THUNDER_MAX_TARGETS,
  TILESIZE,
  WEAPON_DATA,
  WEAPON_ORDER,
} from '../src/settings';
import { DESTRUCTIBLE_TREE_OBJECT_IDS, Tile } from '../src/tile';
import {
  type AssetManifest,
  type MonsterAttackType,
  type MonsterName,
  Rect,
} from '../src/types';
import {
  computeSwordSweepAngles,
  computeSweepHitspheres,
  computeWeaponRect,
  getSweepBladeAngle,
  getWeaponPivot,
  hitsphereIntersectsRect,
  Weapon,
} from '../src/weapon';

function createMockDrawable(width = 64, height = 64): HTMLImageElement {
  return {
    width,
    height,
    naturalWidth: width,
    naturalHeight: height,
  } as unknown as HTMLImageElement;
}

function createMockPlayerAssets(): PlayerAssetSource {
  const frame = createMockDrawable(64, 64);
  return {
    getFrames: () => [frame, frame, frame, frame],
  };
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

interface MutableMockInput {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  attackHeld: boolean;
  attackJustPressed: boolean;
  attackReleased: boolean;
  magic: boolean;
  switchWeapon: boolean;
  switchWeaponJustPressed: boolean;
  switchMagic: boolean;
  dashHeld: boolean;
  dashJustPressed: boolean;
  asInputManager: () => InputManager;
  endTick: () => void;
}

function createMutableInput(): MutableMockInput {
  const state: MutableMockInput = {
    up: false,
    down: false,
    left: false,
    right: false,
    attackHeld: false,
    attackJustPressed: false,
    attackReleased: false,
    magic: false,
    switchWeapon: false,
    switchWeaponJustPressed: false,
    switchMagic: false,
    dashHeld: false,
    dashJustPressed: false,
    endTick: () => {
      state.attackJustPressed = false;
      state.attackReleased = false;
      state.switchWeaponJustPressed = false;
      state.dashJustPressed = false;
    },
    asInputManager: () =>
      ({
        isUp: () => state.up,
        isDownDir: () => state.down,
        isLeft: () => state.left,
        isRight: () => state.right,
        isAttack: () => state.attackHeld,
        isAttackHeld: () => state.attackHeld,
        wasAttackJustPressed: () => state.attackJustPressed,
        wasAttackReleased: () => state.attackReleased,
        isMagic: () => state.magic,
        isSwitchWeapon: () => state.switchWeapon,
        isSwitchMagic: () => state.switchMagic,
        isDashPressed: () => state.dashHeld,
        wasDashJustPressed: () => state.dashJustPressed,
        wasJustPressed: (code: string) =>
          code === 'KeyQ' ? state.switchWeaponJustPressed : false,
      }) as unknown as InputManager,
  };
  return state;
}

function createIdleInput(): InputManager {
  return createMutableInput().asInputManager();
}

function createTestPlayer(x = 0, y = 0): Player {
  return new Player(
    x,
    y,
    createMockPlayerAssets(),
    createIdleInput(),
    [],
    {
      createAttack: () => {},
      destroyAttack: () => {},
    },
  );
}

describe('Gate 2 combat logic', () => {
  it('computes exact weapon damage (stats.attack + weapon.damage) across orthogonal weapons (sword & bow)', () => {
    const player = createTestPlayer();
    const expected: Record<(typeof WEAPON_ORDER)[number], number> = {
      sword: 26,
      bow: 24,
    };

    expect(WEAPON_ORDER).toEqual(['sword', 'bow']);
    for (const weapon of WEAPON_ORDER) {
      player.weapon = weapon;
      expect(calculateWeaponDamage(PLAYER_INITIAL_STATS.attack, weapon)).toBe(
        expected[weapon],
      );
      expect(player.getFullWeaponDamage()).toBe(
        PLAYER_INITIAL_STATS.attack + WEAPON_DATA[weapon].damage,
      );
    }

    player.stats.attack = 16;
    player.weapon = 'sword';
    expect(player.getFullWeaponDamage()).toBe(32);
  });

  it('computes exact magic damage (stats.magic + magic.strength) across all 4 spells', () => {
    const player = createTestPlayer();
    const expected: Record<(typeof MAGIC_ORDER)[number], number> = {
      flame: 9,
      heal: 24,
      frost: 16,
      thunder: 26,
    };

    for (const magic of MAGIC_ORDER) {
      player.magic = magic;
      expect(calculateMagicDamage(PLAYER_INITIAL_STATS.magic, magic)).toBe(
        expected[magic],
      );
      expect(player.getFullMagicDamage()).toBe(
        PLAYER_INITIAL_STATS.magic + MAGIC_DATA[magic].strength,
      );
    }

    player.stats.magic = 8;
    player.magic = 'flame';
    expect(player.getFullMagicDamage()).toBe(13);
  });

  it('enforces enemy 300ms invulnerability window against repeated hits', () => {
    const player = createTestPlayer(100, 0);
    player.weapon = 'sword'; // 10 + 16 = 26 damage

    const enemy = new Enemy(
      'squid',
      { x: 0, y: 0 },
      createMockEnemyAssets(64, 64),
      [],
      () => {},
      () => {},
    );

    expect(enemy.health).toBe(MONSTER_DATA.squid.health); // 100

    enemy.getDamage(player, 'weapon', 1000);
    expect(enemy.health).toBe(74);
    expect(enemy.vulnerable).toBe(false);

    // Hit at 299ms (< 300ms): deals 0 damage
    enemy.cooldowns(1000 + ENEMY_INVULNERABILITY_MS - 1);
    expect(enemy.vulnerable).toBe(false);
    enemy.getDamage(player, 'weapon', 1000 + ENEMY_INVULNERABILITY_MS - 1);
    expect(enemy.health).toBe(74);

    // At 300ms (>= 300ms): becomes vulnerable again and takes magic damage (4 + 5 = 9)
    enemy.cooldowns(1000 + ENEMY_INVULNERABILITY_MS);
    expect(enemy.vulnerable).toBe(true);
    enemy.getDamage(player, 'magic', 1000 + ENEMY_INVULNERABILITY_MS);
    expect(enemy.health).toBe(65);
  });

  it('enforces player 500ms invulnerability window and clamps health at 0', () => {
    const player = createTestPlayer(0, 0);
    expect(player.health).toBe(50);

    expect(player.takeDamage(20, 1000)).toBe(true);
    expect(player.health).toBe(30);
    expect(player.vulnerable).toBe(false);

    // Second hit at 499ms (< 500ms): deals 0 damage
    player.cooldowns(1000 + PLAYER_INVULNERABILITY_MS - 1);
    expect(player.vulnerable).toBe(false);
    expect(player.takeDamage(20, 1000 + PLAYER_INVULNERABILITY_MS - 1)).toBe(
      false,
    );
    expect(player.health).toBe(30);

    // At 500ms (>= 500ms): vulnerable again, hit deals damage and clamps >= 0
    player.cooldowns(1000 + PLAYER_INVULNERABILITY_MS);
    expect(player.vulnerable).toBe(true);
    expect(player.takeDamage(40, 1000 + PLAYER_INVULNERABILITY_MS)).toBe(true);
    expect(player.health).toBe(0);
  });

  it('knocks enemy back in the -resistance direction away from player while invulnerable without compounding', () => {
    const player = createTestPlayer(200, 0);
    const enemy = new Enemy(
      'bamboo',
      { x: 100, y: 0 },
      createMockEnemyAssets(64, 64),
      [],
      () => {},
      () => {},
    );

    const startX = enemy.rect.x;
    enemy.getDamage(player, 'weapon', 1000);
    enemy.hitReaction();
    expect(enemy.direction.x).toBeCloseTo(-MONSTER_DATA.bamboo.resistance, 5);
    expect(enemy.direction.y).toBeCloseTo(0, 5);

    let prevX = startX;
    for (let tick = 1; tick <= 5; tick++) {
      const nowMs = 1000 + tick * (1000 / 60);
      enemy.update(nowMs);
      enemy.enemyUpdate(player, nowMs);
      expect(enemy.rect.x).toBeLessThan(prevX);
      expect(prevX - enemy.rect.x).toBeCloseTo(MONSTER_DATA.bamboo.speed, 5);
      prevX = enemy.rect.x;
    }
  });

  it('marks enemy dead and awards monster exp exactly once when health <= 0', () => {
    const player = createTestPlayer(40, 0);
    player.stats.attack = 24; // 24 + 16 = 40 sword damage
    const addExp = vi.fn<(amount: number) => void>();
    const onDeathParticles =
      vi.fn<(pos: { x: number; y: number }, name: MonsterName) => void>();

    const enemy = new Enemy(
      'bamboo', // 70 HP, 120 EXP
      { x: 0, y: 0 },
      createMockEnemyAssets(64, 64),
      [],
      () => {},
      addExp,
      onDeathParticles,
    );

    enemy.getDamage(player, 'weapon', 1000); // 70 -> 30
    enemy.update(1016);
    expect(enemy.alive).toBe(true);
    expect(addExp).not.toHaveBeenCalled();

    enemy.cooldowns(1300);
    enemy.getDamage(player, 'weapon', 1300); // 30 -> -10
    enemy.update(1316);
    expect(enemy.alive).toBe(false);
    expect(addExp).toHaveBeenCalledTimes(1);
    expect(addExp).toHaveBeenCalledWith(MONSTER_DATA.bamboo.exp);
    expect(onDeathParticles).toHaveBeenCalledTimes(1);
    expect(onDeathParticles).toHaveBeenCalledWith(enemy.rect.center, 'bamboo');

    enemy.update(1332);
    enemy.checkDeath();
    expect(addExp).toHaveBeenCalledTimes(1);
  });

  it('triggers enemy AI transitions (idle -> move -> attack) and 400ms attack cooldown', () => {
    const damagePlayer =
      vi.fn<(amount: number, type: MonsterAttackType, nowMs: number) => void>();
    const enemy = new Enemy(
      'raccoon',
      { x: 0, y: 0 },
      createMockEnemyAssets(240, 240),
      [],
      damagePlayer,
      () => {},
    );

    expect(enemy.rect.width).toBe(240);
    expect(enemy.rect.height).toBe(240);
    expect(enemy.hitbox.width).toBe(240);
    expect(enemy.hitbox.height).toBe(230);

    const farPlayer = createTestPlayer(1000, 0);
    enemy.enemyUpdate(farPlayer, 100);
    expect(enemy.status).toBe('idle');

    const midPlayer = createTestPlayer(350, 88);
    enemy.enemyUpdate(midPlayer, 200);
    expect(enemy.status).toBe('move');
    expect(enemy.direction.x).toBeGreaterThan(0);

    const closePlayer = createTestPlayer(120, 88);
    enemy.enemyUpdate(closePlayer, 300);
    expect(enemy.status).toBe('attack');
    expect(damagePlayer).toHaveBeenCalledTimes(1);
    expect(damagePlayer).toHaveBeenCalledWith(40, 'claw', 300);

    enemy.enemyUpdate(closePlayer, 316);
    expect(damagePlayer).toHaveBeenCalledTimes(1);
  });

  it('anchors weapons cleanly and hits overlapping grass with swept hitspheres while ignoring distant grass', () => {
    const player = createTestPlayer(100, 100);
    player.setAimAngle(0); // East

    const weaponSprite = createMockDrawable(20, 52);
    const weapon = new Weapon(
      player,
      { getWeaponSprite: () => weaponSprite },
      { aimAngle: 0, sweepDir: 1 },
    );
    weapon.setProgress(0.5); // Mid-sweep straight East

    // Cardinal reference anchor helper remains exact
    const upRect = computeWeaponRect(player.rect, 'up', 24, 48);
    expect(upRect.bottom).toBe(player.rect.top);
    expect(upRect.centerX).toBe(player.rect.centerX - 10);

    const downRect = computeWeaponRect(player.rect, 'down', 24, 48);
    expect(downRect.top).toBe(player.rect.bottom);
    expect(downRect.centerX).toBe(player.rect.centerX - 10);

    const leftRect = computeWeaponRect(player.rect, 'left', 48, 24);
    expect(leftRect.right).toBe(player.rect.left);
    expect(leftRect.centerY).toBe(player.rect.centerY + 16);

    const nearGrass = new Tile(164, 100, 'grass', createMockDrawable(64, 64));
    const farGrass = new Tile(500, 500, 'grass', createMockDrawable(64, 64));

    expect(weapon.intersectsRect(nearGrass.rect)).toBe(true);
    expect(weapon.intersectsRect(farGrass.rect)).toBe(false);
  });

  it('regenerates energy by 0.01 * stats.magic per tick and clamps at stats.energy', () => {
    const player = createTestPlayer();
    expect(player.energy).toBe(48);
    expect(player.stats.energy).toBe(60);
    expect(player.stats.magic).toBe(4);

    expect(recoverEnergy(48, 60, 4)).toBeCloseTo(48.04, 10);
    expect(recoverEnergy(59.99, 60, 4)).toBe(60);

    player.energyRecovery();
    expect(player.energy).toBeCloseTo(48.04, 10);

    for (let i = 0; i < 350; i++) {
      player.energyRecovery();
    }
    expect(player.energy).toBe(60);
    expect(new Rect(0, 0, 10, 10).intersects(new Rect(5, 5, 10, 10))).toBe(true);
  });
});

function createMockParticleAssets(): {
  provider: AnimationAssetProvider;
  requestedKeys: string[];
} {
  const requestedKeys: string[] = [];
  const provider: AnimationAssetProvider = {
    getFrames: (groupKey: string) => {
      requestedKeys.push(groupKey);
      return [
        createMockDrawable(64, 64),
        createMockDrawable(64, 64),
        createMockDrawable(64, 64),
      ];
    },
  };
  return { provider, requestedKeys };
}

describe('Gate 3 particles, magic, and audio logic', () => {
  it('loads all particle groups and builds 12 leaf sequences (6 original + 6 mirrored)', () => {
    const { provider, requestedKeys } = createMockParticleAssets();
    const animPlayer = new AnimationPlayer(provider);

    expect(animPlayer.leafFrames).toHaveLength(12);
    expect(requestedKeys).toContain('particles/flame/frames');
    expect(requestedKeys).toContain('particles/aura');
    expect(requestedKeys).toContain('particles/heal/frames');
    expect(requestedKeys).toContain('particles/smoke');
    expect(requestedKeys).toContain('particles/smoke_orange');
    expect(requestedKeys).toContain('particles/nova');
    expect(requestedKeys).toContain('particles/claw');
    expect(requestedKeys).toContain('particles/leaf1');
    expect(requestedKeys).toContain('particles/leaf6');
    // Universal death/hit FX only — never legacy bamboo stump, giant raccoon ghost, or green leaf hit
    expect(requestedKeys).not.toContain('particles/bamboo');
    expect(requestedKeys).not.toContain('particles/raccoon');
    expect(requestedKeys).not.toContain('particles/leaf_attack');

    for (let i = 0; i < 6; i++) {
      const original = animPlayer.leafFrames[i];
      const mirrored = animPlayer.leafFrames[i + 6];
      expect(mirrored).toHaveLength(original.length);
      expect(mirrored[0]).not.toBe(original[0]);
      expect((mirrored[0] as unknown as MirroredDrawableMarker).__mirrored).toBe(
        true,
      );
    }

    const reflected = reflectImages([createMockDrawable(48, 32)]);
    expect(reflected).toHaveLength(1);
    expect(reflected[0].width).toBe(48);
    expect(reflected[0].height).toBe(32);

    const spawned: ParticleEffect[] = [];
    const leaf = animPlayer.createGrassParticles(
      { x: 100, y: 100 },
      (p) => spawned.push(p),
      () => 0.99,
    );
    expect(spawned).toHaveLength(1);
    expect(leaf.alive).toBe(true);
    expect(leaf.rect.centerX).toBe(100);
    expect(leaf.rect.centerY).toBe(100);

    let ticks = 0;
    while (leaf.alive && ticks < 30) {
      leaf.update();
      ticks += 1;
    }
    expect(leaf.alive).toBe(false);
    expect(ticks).toBeGreaterThanOrEqual(20);
    expect(ticks).toBeLessThanOrEqual(21);
  });

  it('casts heal magic, caps health at stats.health, deducts cost, and spawns aura + heal particles', () => {
    const { provider } = createMockParticleAssets();
    const animPlayer = new AnimationPlayer(provider);
    const audio: MagicAudio = {
      playFire: vi.fn(),
      playHeal: vi.fn(),
    };
    const magicPlayer = new MagicPlayer(animPlayer, audio);

    const player = createTestPlayer(100, 100);
    player.health = 50;
    player.energy = 48;

    const spawned: ParticleEffect[] = [];
    const strength = MAGIC_DATA.heal.strength + player.stats.magic;
    const cost = MAGIC_DATA.heal.cost;

    const ok = magicPlayer.heal(player, strength, cost, (p) => spawned.push(p));
    expect(ok).toBe(true);
    expect(player.health).toBe(74);
    expect(player.energy).toBe(38);
    expect(audio.playHeal).toHaveBeenCalledTimes(1);
    expect(spawned).toHaveLength(2);
    expect(spawned[0].rect.center).toEqual(player.rect.center);
    expect(spawned[1].rect.center).toEqual({
      x: player.rect.centerX,
      y: player.rect.centerY - 60,
    });

    player.health = 95;
    expect(magicPlayer.heal(player, strength, cost, (p) => spawned.push(p))).toBe(
      true,
    );
    expect(player.health).toBe(player.stats.health);
    expect(player.energy).toBe(28);

    player.health = 40;
    player.energy = 9;
    const prevCount = spawned.length;
    expect(magicPlayer.heal(player, strength, cost, (p) => spawned.push(p))).toBe(
      false,
    );
    expect(player.health).toBe(40);
    expect(player.energy).toBe(9);
    expect(spawned).toHaveLength(prevCount);
    expect(audio.playHeal).toHaveBeenCalledTimes(2);
  });

  it('casts flame magic as 5 directional magic particles with ±TILESIZE/3 jitter and guards low energy', () => {
    const { provider } = createMockParticleAssets();
    const animPlayer = new AnimationPlayer(provider);
    const audio: MagicAudio = {
      playFire: vi.fn(),
      playHeal: vi.fn(),
    };
    const magicPlayer = new MagicPlayer(animPlayer, audio);

    const player = createTestPlayer(200, 300);
    player.status = 'right_attack';
    player.magic = 'flame';
    player.energy = 48;

    const spawned: ParticleEffect[] = [];
    const cost = MAGIC_DATA.flame.cost;
    const jitterRadius = Math.floor(TILESIZE / 3);

    const flames = magicPlayer.flame(
      player,
      cost,
      (p) => spawned.push(p),
      () => 0.5,
    );
    expect(flames).toHaveLength(5);
    expect(spawned).toHaveLength(5);
    expect(player.energy).toBe(28);
    expect(audio.playFire).toHaveBeenCalledTimes(1);

    for (let i = 0; i < 5; i++) {
      expect(flames[i].spriteType).toBe('magic');
      expect(flames[i].rect.centerX).toBe(
        player.rect.centerX + (i + 1) * TILESIZE,
      );
      expect(flames[i].rect.centerY).toBe(player.rect.centerY);
    }

    player.status = 'up_attack';
    const upFlames = magicPlayer.flame(
      player,
      cost,
      (p) => spawned.push(p),
      () => 0.999,
    );
    expect(upFlames).toHaveLength(5);
    expect(player.energy).toBe(8);
    for (let i = 0; i < 5; i++) {
      const expectedY = player.rect.centerY - (i + 1) * TILESIZE;
      expect(
        Math.abs(upFlames[i].rect.centerX - player.rect.centerX),
      ).toBeLessThanOrEqual(jitterRadius);
      expect(Math.abs(upFlames[i].rect.centerY - expectedY)).toBeLessThanOrEqual(
        jitterRadius,
      );
    }

    const lowEnergyFlames = magicPlayer.flame(player, cost, (p) =>
      spawned.push(p),
    );
    expect(lowEnergyFlames).toHaveLength(0);
    expect(player.energy).toBe(8);
    expect(audio.playFire).toHaveBeenCalledTimes(2);

    const grass = new Tile(
      flames[0].rect.x,
      flames[0].rect.y,
      'grass',
      createMockDrawable(64, 64),
    );
    expect(flames[0].rect.intersects(grass.rect)).toBe(true);

    const enemy = new Enemy(
      'bamboo',
      { x: flames[0].rect.x, y: flames[0].rect.y },
      createMockEnemyAssets(64, 64),
      [],
      () => {},
      () => {},
    );
    expect(flames[0].rect.intersects(enemy.rect)).toBe(true);
    enemy.getDamage(player, 'magic', 2000);
    expect(enemy.health).toBe(
      MONSTER_DATA.bamboo.health -
        (player.stats.magic + MAGIC_DATA.flame.strength),
    );
  });

  it('invokes enemy audio hooks (attack, hit, death) and safely toggles AudioManager mute in Node', () => {
    const enemyAudio: EnemyAudio = {
      playHit: vi.fn(),
      playDeath: vi.fn(),
      playEnemyAttack: vi.fn(),
    };
    const player = createTestPlayer(20, 0);
    player.stats.attack = 24; // 40 sword dmg

    const enemy = new Enemy(
      'bamboo',
      { x: 0, y: 0 },
      createMockEnemyAssets(64, 64),
      [],
      () => {},
      () => {},
      undefined,
      enemyAudio,
    );

    enemy.enemyUpdate(player, 100);
    expect(enemyAudio.playEnemyAttack).toHaveBeenCalledTimes(1);
    expect(enemyAudio.playEnemyAttack).toHaveBeenCalledWith('attack/slash.wav');

    enemy.getDamage(player, 'weapon', 200);
    expect(enemyAudio.playHit).toHaveBeenCalledTimes(1);
    expect(enemyAudio.playDeath).not.toHaveBeenCalled();

    enemy.cooldowns(500);
    enemy.getDamage(player, 'weapon', 500);
    enemy.checkDeath();
    expect(enemyAudio.playHit).toHaveBeenCalledTimes(2);
    expect(enemyAudio.playDeath).toHaveBeenCalledTimes(1);

    const mockManifest: AssetManifest = {
      graphics: {},
      audio: {
        'main.mp3': '/assets/audio/main.mp3',
        'Fire.wav': '/assets/audio/Fire.wav',
      },
      map: {},
      font: '/assets/graphics/font/PressStart2P-Regular.ttf',
    };
    const audioManager = new AudioManager({
      manifest: mockManifest,
      getAudioUrl: (k) => mockManifest.audio[k],
    });
    expect(audioManager.isMuted()).toBe(false);
    expect(audioManager.toggleMute()).toBe(true);
    expect(audioManager.isMuted()).toBe(true);
    expect(audioManager.toggleMute()).toBe(false);
    expect(audioManager.isMuted()).toBe(false);
  });
});

describe('Pure-keyboard 8-way Sword & Bow combat overhaul', () => {
  it('enforces Startup/Active/Recovery frame timing, 166ms move cancel, and instant Dash cancel', () => {
    const mock = createMutableInput();
    const created: WeaponAttackRequest[] = [];
    const destroyed = vi.fn();

    const player = new Player(
      200,
      200,
      createMockPlayerAssets(),
      mock.asInputManager(),
      [],
      {
        createAttack: (req) => {
          if (req) created.push(req);
        },
        destroyAttack: destroyed,
      },
    );

    let nowMs = 1000;
    // Trigger Sword Combo 1
    mock.attackHeld = true;
    mock.attackJustPressed = true;
    player.update(nowMs);
    mock.endTick();
    mock.attackHeld = false;

    expect(player.attackPhase).toBe('startup');
    expect(created).toHaveLength(0);

    // Advance 2 ticks (~33ms) -> enters Active phase and spawns Weapon
    for (let i = 0; i < 2; i++) {
      nowMs += FIXED_DT;
      player.update(nowMs);
    }
    expect(player.attackPhase).toBe('active');
    expect(created).toHaveLength(1);
    expect(created[0].sweepDir).toBe(1);

    // Advance 6 ticks (~100ms) -> exits Active into Recovery and destroys Weapon
    for (let i = 0; i < 6; i++) {
      nowMs += FIXED_DT;
      player.update(nowMs);
    }
    expect(player.attackPhase).toBe('recovery');
    expect(destroyed).toHaveBeenCalledTimes(1);

    // At 33ms into Recovery (total ~166ms), holding movement IMMEDIATELY cancels recovery!
    for (let i = 0; i < 2; i++) {
      nowMs += FIXED_DT;
      player.update(nowMs);
    }
    const xBeforeMoveCancel = player.rect.x;
    mock.right = true;
    nowMs += FIXED_DT;
    player.update(nowMs);
    expect(player.attackPhase).toBe('none');
    expect(player.attacking).toBe(false);
    expect(player.rect.x).toBeGreaterThan(xBeforeMoveCancel);
    mock.right = false;

    // Dash cancels Active phase immediately at 0ms wait
    mock.attackHeld = true;
    mock.attackJustPressed = true;
    nowMs += FIXED_DT;
    player.update(nowMs);
    mock.endTick();
    mock.attackHeld = false;
    for (let i = 0; i < 2; i++) {
      nowMs += FIXED_DT;
      player.update(nowMs);
    }
    expect(player.attackPhase).toBe('active');
    expect(player.startDash(nowMs, { x: 1, y: 0 })).toBe(true);
    expect(player.isDashing).toBe(true);
    expect(player.attackPhase).toBe('none');
    expect(destroyed).toHaveBeenCalledTimes(2);
  });

  it('queues Combo 2 via 120ms Input Buffer during Active and fires on exact first cancel tick', () => {
    const mock = createMutableInput();
    const created: WeaponAttackRequest[] = [];

    const player = new Player(
      200,
      200,
      createMockPlayerAssets(),
      mock.asInputManager(),
      [],
      {
        createAttack: (req) => {
          if (req) created.push(req);
        },
        destroyAttack: () => {},
      },
    );

    let nowMs = 1000;
    // Start Combo 1
    mock.attackHeld = true;
    mock.attackJustPressed = true;
    player.update(nowMs);
    mock.endTick();
    mock.attackHeld = false;

    // Step into Active (4 ticks total)
    for (let i = 0; i < 4; i++) {
      nowMs += FIXED_DT;
      player.update(nowMs);
    }
    expect(player.attackPhase).toBe('active');
    expect(created).toHaveLength(1);
    expect(created[0].comboStep).toBe(0);

    // Press Attack mid-Active -> buffers Combo 2 cleanly!
    mock.attackHeld = true;
    mock.attackJustPressed = true;
    nowMs += FIXED_DT;
    player.update(nowMs);
    mock.endTick();
    mock.attackHeld = false;
    expect(player.getBufferedAction()).toBe('attack');

    // Step through remainder of Active -> buffer immediately fires Combo 2 (sweepDir = -1)!
    for (let i = 0; i < 6; i++) {
      nowMs += FIXED_DT;
      player.update(nowMs);
    }
    expect(created).toHaveLength(2);
    expect(created[1].comboStep).toBe(1);
    expect(created[1].sweepDir).toBe(-1);
  });

  it('applies decaying Attack Lunge along diagonal aimAngle without penetrating solid walls', () => {
    const mock = createMutableInput();
    const wall = new Tile(264, 136, 'invisible'); // right wall blocking X >= 264

    const player = new Player(
      180,
      200,
      createMockPlayerAssets(),
      mock.asInputManager(),
      [wall],
      {
        createAttack: () => {},
        destroyAttack: () => {},
      },
    );

    const startX = player.rect.x;
    const startY = player.rect.y;
    let nowMs = 1000;

    // Aim Northeast (-45°: W + D) and strike
    mock.up = true;
    mock.right = true;
    mock.attackHeld = true;
    mock.attackJustPressed = true;
    player.update(nowMs);
    mock.endTick();
    mock.up = false;
    mock.right = false;
    mock.attackHeld = false;

    expect(player.aimAngle).toBeCloseTo(-Math.PI / 4, 4);

    for (let i = 0; i < 6; i++) {
      nowMs += FIXED_DT;
      player.update(nowMs);
      expect(player.hitbox.intersects(wall.hitbox)).toBe(false);
    }

    // Hero lunged forward along Northeast (+X, -Y) without penetrating wall
    expect(player.rect.x).toBeGreaterThan(startX + 4);
    expect(player.rect.y).toBeLessThan(startY - 4);
  });

  it('decouples 8-way aimAngle from 4-way status, preserves 55ms diagonal release grace, and applies ±12° Sticky Aim', () => {
    const mock = createMutableInput();
    const created: WeaponAttackRequest[] = [];
    const targetOffsetAngle = (6 * Math.PI) / 180; // 6° off pure East (within ±12° cone)
    let enemyTarget: { x: number; y: number } | null = null;

    const player = new Player(
      200,
      200,
      createMockPlayerAssets(),
      mock.asInputManager(),
      [],
      {
        createAttack: (req) => {
          if (req) created.push(req);
        },
        destroyAttack: () => {},
        findStickyAimTarget: () => enemyTarget,
      },
    );

    let nowMs = 1000;
    // Hold W+D (NE -45°)
    mock.up = true;
    mock.right = true;
    player.update(nowMs);
    expect(player.aimAngle).toBeCloseTo(-Math.PI / 4, 5);
    expect(angleToCardinal(player.aimAngle)).toBe('right');

    // Release W while D stays held within 55ms grace -> aimAngle stays exact NE (-45°)!
    mock.up = false;
    nowMs += DIAGONAL_RELEASE_GRACE_MS - 10;
    player.update(nowMs);
    expect(player.aimAngle).toBeCloseTo(-Math.PI / 4, 5);

    // Past 55ms grace -> snaps cleanly to East (0 rad)
    nowMs += 30;
    player.update(nowMs);
    expect(player.aimAngle).toBeCloseTo(0, 5);

    // Place enemy target 6° off East relative to player's live weapon pivot
    const livePivot = getWeaponPivot(player.rect);
    enemyTarget = {
      x: livePivot.x + Math.cos(targetOffsetAngle) * 120,
      y: livePivot.y + Math.sin(targetOffsetAngle) * 120,
    };

    // Attack with Sticky Aim target 6° off East -> aim nudges cleanly onto target angle!
    mock.right = false;
    mock.attackHeld = true;
    mock.attackJustPressed = true;
    nowMs += FIXED_DT;
    player.update(nowMs);
    mock.endTick();
    mock.attackHeld = false;
    for (let i = 0; i < 2; i++) {
      nowMs += FIXED_DT;
      player.update(nowMs);
    }
    expect(created).toHaveLength(1);
    expect(created[0].aimAngle).toBeCloseTo(targetOffsetAngle, 4);

    // Target 30° off aim (outside ±12° cone) must NOT pull aim
    for (let i = 0; i < 16; i++) {
      nowMs += FIXED_DT;
      player.update(nowMs);
    }
    player.setAimAngle(0);
    const pivot2 = getWeaponPivot(player.rect);
    const outOfConeAngle = (30 * Math.PI) / 180;
    enemyTarget = {
      x: pivot2.x + Math.cos(outOfConeAngle) * 120,
      y: pivot2.y + Math.sin(outOfConeAngle) * 120,
    };
    mock.attackHeld = true;
    mock.attackJustPressed = true;
    nowMs += FIXED_DT;
    player.update(nowMs);
    mock.endTick();
    mock.attackHeld = false;
    for (let i = 0; i < 2; i++) {
      nowMs += FIXED_DT;
      player.update(nowMs);
    }
    expect(created).toHaveLength(2);
    expect(created[1].aimAngle).toBeCloseTo(0, 4);
  });

  it('aligns Swept Arc hitspheres and blade angle on exact 45° NE and 135° SW diagonals', () => {
    const player = createTestPlayer(200, 200);
    const pivot = getWeaponPivot(player.rect);

    // Northeast (-45°) target at distance 56px
    const neAngle = -Math.PI / 4;
    const neSweep = computeSwordSweepAngles(neAngle, 1);
    expect(getSweepBladeAngle(neSweep.startAngle, neSweep.endAngle, 0.5)).toBeCloseTo(
      neAngle,
      5,
    );

    const neTarget = Rect.fromCenter(
      pivot.x + Math.cos(neAngle) * 56,
      pivot.y + Math.sin(neAngle) * 56,
      36,
      36,
    );
    const neSpheres = computeSweepHitspheres(
      pivot,
      neSweep.startAngle,
      neSweep.endAngle,
      0.5,
      SWORD_SWEEP_RADIUS,
    );
    expect(
      neSpheres.some((s) => hitsphereIntersectsRect(s.x, s.y, s.r, neTarget)),
    ).toBe(true);

    // Southwest (+135°) target at distance 56px
    const swAngle = (3 * Math.PI) / 4;
    const swWeapon = new Weapon(
      player,
      { getWeaponSprite: () => createMockDrawable(20, 52) },
      { aimAngle: swAngle, sweepDir: -1 },
    );
    swWeapon.setProgress(0.5);
    expect(swWeapon.getCurrentBladeAngle()).toBeCloseTo(swAngle, 5);

    const swTarget = Rect.fromCenter(
      pivot.x + Math.cos(swAngle) * 56,
      pivot.y + Math.sin(swAngle) * 56,
      36,
      36,
    );
    expect(swWeapon.intersectsRect(swTarget)).toBe(true);
    // Opposite NE target is NOT hit by a SW swing
    expect(swWeapon.intersectsRect(neTarget)).toBe(false);
  });

  it('supports Bow Draw-Release (58% strafe, Quick/Charged/Power Shot tiers, exact muzzle origin, 6-arrow quiver & +2 Sword refill)', () => {
    const mock = createMutableInput();
    const fired: ArrowFireRequest[] = [];
    const onPowerFlash = vi.fn();

    const player = new Player(
      200,
      200,
      createMockPlayerAssets(),
      mock.asInputManager(),
      [],
      {
        createAttack: () => {},
        destroyAttack: () => {},
        fireArrow: (req) => fired.push(req),
        onBowPowerFlash: onPowerFlash,
      },
    );

    // Switch to Bow via Q
    let nowMs = 1000;
    mock.switchWeapon = true;
    mock.switchWeaponJustPressed = true;
    player.update(nowMs);
    mock.endTick();
    mock.switchWeapon = false;
    expect(player.weapon).toBe('bow');
    expect(player.arrows).toBe(BOW_MAX_ARROWS);

    // Hold SE (+45°: S + D) and draw Bow into Power Shot window (420..620ms)
    mock.down = true;
    mock.right = true;
    mock.attackHeld = true;
    mock.attackJustPressed = true;
    nowMs += FIXED_DT;
    player.update(nowMs);
    mock.endTick();

    expect(player.isDrawingBow).toBe(true);
    // Strafe speed is 58% of base speed while drawing
    expect(player.getEffectiveMoveSpeed()).toBeCloseTo(
      player.stats.speed * BOW_DRAW_MOVE_SPEED_MULT,
      5,
    );

    // Hold 28 ticks (~466ms -> right inside 420-620ms Power Shot flash window!)
    for (let i = 0; i < 28; i++) {
      nowMs += FIXED_DT;
      player.update(nowMs);
    }
    expect(player.isInBowPowerWindow()).toBe(true);
    expect(onPowerFlash).toHaveBeenCalledTimes(1);

    const pivotBeforeShot = getWeaponPivot(player.rect);
    const seAngle = Math.PI / 4;

    // Release -> fires Power Shot collinear along +45° SE from exact BOW_MUZZLE_OFFSET!
    mock.attackHeld = false;
    mock.attackReleased = true;
    nowMs += FIXED_DT;
    player.update(nowMs);
    mock.endTick();

    expect(fired).toHaveLength(1);
    expect(fired[0].tier).toBe('power');
    expect(fired[0].speed).toBe(BOW_POWER_SPEED);
    expect(fired[0].damage).toBe(
      Math.round(player.getFullWeaponDamage() * BOW_POWER_DAMAGE_MULT),
    );
    expect(fired[0].angle).toBeCloseTo(seAngle, 4);
    expect(fired[0].origin.x).toBeCloseTo(
      pivotBeforeShot.x + Math.cos(seAngle) * BOW_MUZZLE_OFFSET,
      1,
    );
    expect(fired[0].origin.y).toBeCloseTo(
      pivotBeforeShot.y + Math.sin(seAngle) * BOW_MUZZLE_OFFSET,
      1,
    );
    expect(player.arrows).toBe(BOW_MAX_ARROWS - 1);

    // Tier classifier sanity check
    expect(classifyBowShotTier(100)).toMatchObject({
      tier: 'quick',
      damageMult: BOW_QUICK_DAMAGE_MULT,
    });
    expect(classifyBowShotTier(300).tier).toBe('charged');
    expect(classifyBowShotTier(500).tier).toBe('power');
    expect(classifyBowShotTier(800).tier).toBe('full');

    // Sword-hit quiver refill (+2 arrows capped at BOW_MAX_ARROWS)
    player.arrows = 2;
    expect(player.refillArrows(BOW_SWORD_HIT_REFILL)).toBe(2);
    expect(player.arrows).toBe(4);
    expect(player.refillArrows(10)).toBe(2);
    expect(player.arrows).toBe(BOW_MAX_ARROWS);
  });

  it('performs Dash burst with i-frames, energy cost, cooldown, and Perfect Dodge empowerment', () => {
    const onPerfectDodge = vi.fn();
    const onDashAfterimage = vi.fn();
    const player = new Player(
      100,
      100,
      createMockPlayerAssets(),
      createIdleInput(),
      [],
      {
        createAttack: () => {},
        destroyAttack: () => {},
        onPerfectDodge,
        onDashAfterimage,
      },
    );

    const startEnergy = player.energy;
    const startX = player.rect.x;
    expect(player.startDash(1000, { x: 1, y: 0 })).toBe(true);
    expect(player.isDashing).toBe(true);
    expect(player.energy).toBe(startEnergy - DASH_ENERGY_COST);
    expect(onDashAfterimage).toHaveBeenCalledTimes(1);

    expect(player.startDash(1050, { x: 1, y: 0 })).toBe(false);
    expect(player.getDashCooldownRatio(1000)).toBeCloseTo(0, 5);
    expect(player.getDashCooldownRatio(1000 + DASH_COOLDOWN_MS)).toBeCloseTo(1, 5);

    player.update(1016);
    player.update(1033);
    player.update(1050);
    expect(player.rect.x).toBeGreaterThan(startX + 30);

    const energyBeforeDodge = player.energy;
    const healthBeforeDodge = player.health;
    expect(player.takeDamage(30, 1080)).toBe(false);
    expect(player.health).toBe(healthBeforeDodge);
    expect(player.energy).toBeCloseTo(
      Math.min(player.stats.energy, energyBeforeDodge + PERFECT_DODGE_ENERGY_REFUND),
      5,
    );
    expect(player.empoweredCrit).toBe(true);
    expect(onPerfectDodge).toHaveBeenCalledTimes(1);

    player.addRelic('wind_boots');
    player.addRelic('arcane_pendant');
    expect(player.getEffectiveDashCooldown()).toBe(
      Math.round(DASH_COOLDOWN_MS * 0.65),
    );
    expect(player.getEffectiveDashCost()).toBe(DASH_ENERGY_COST * 0.75);
  });

  it('triggers Hold-to-Charge 360° Spin Attack on Sword after >=450ms hold and release', () => {
    const mock = createMutableInput();
    const requests: WeaponAttackRequest[] = [];
    const onChargeReady = vi.fn();
    const onSpinRelease = vi.fn();

    const player = new Player(
      200,
      200,
      createMockPlayerAssets(),
      mock.asInputManager(),
      [],
      {
        createAttack: (req) => {
          if (req) requests.push(req);
        },
        destroyAttack: () => {},
        onChargeReady,
        onSpinRelease,
      },
    );

    mock.attackHeld = true;
    mock.attackJustPressed = true;
    let nowMs = 1000;
    player.update(nowMs);
    mock.endTick();

    for (let i = 1; i <= 30; i++) {
      nowMs += FIXED_DT;
      player.update(nowMs);
    }

    expect(player.chargeMs).toBeGreaterThanOrEqual(CHARGE_THRESHOLD_MS);
    expect(onChargeReady).toHaveBeenCalledTimes(1);

    // Release -> starts Charged Spin startup, then enters Active after 3 ticks
    mock.attackHeld = false;
    mock.attackReleased = true;
    nowMs += FIXED_DT;
    player.update(nowMs);
    mock.endTick();

    for (let i = 0; i < 4; i++) {
      nowMs += FIXED_DT;
      player.update(nowMs);
    }

    expect(onSpinRelease).toHaveBeenCalledTimes(1);
    const lastReq = requests[requests.length - 1];
    expect(lastReq.isSpinAttack).toBe(true);
    expect(lastReq.damageMultiplier).toBeCloseTo(CHARGE_DAMAGE_MULT, 5);

    // Verify Spin Weapon creates circular AoE centered on weapon pivot
    const spinWeapon = new Weapon(
      player,
      { getWeaponSprite: () => createMockDrawable(20, 52) },
      { isSpinAttack: true, damageMultiplier: CHARGE_DAMAGE_MULT },
    );
    expect(spinWeapon.isSpinAttack).toBe(true);
    expect(spinWeapon.sweepRadius).toBe(SPIN_ATTACK_RADIUS);
    const spinTarget = Rect.fromCenter(
      player.rect.centerX - 65,
      player.rect.centerY + 4,
      20,
      20,
    );
    expect(spinWeapon.intersectsRect(spinTarget)).toBe(true);

    // Vampire Fang heals +10 HP on kill
    player.addRelic('vampire_fang');
    player.health = 60;
    expect(player.onEnemyKilled()).toBe(10);
    expect(player.health).toBe(70);
  });

  it('casts Frost Nova (12 ice shards, 185px AoE freeze) and Chain Lightning (up to 4 nearest targets)', () => {
    const { provider } = createMockParticleAssets();
    const animPlayer = new AnimationPlayer(provider);
    const audio = {
      playFire: vi.fn(),
      playHeal: vi.fn(),
      playFrost: vi.fn(),
      playThunder: vi.fn(),
    };
    const magicPlayer = new MagicPlayer(animPlayer, audio);

    const player = createTestPlayer(200, 200);
    player.energy = 60;

    const makeTarget = (cx: number, cy: number) => ({
      rect: Rect.fromCenter(cx, cy, 64, 64),
      alive: true,
      health: 100,
    });

    const t1 = makeTarget(player.rect.centerX + 80, player.rect.centerY);
    const t2 = makeTarget(player.rect.centerX - 150, player.rect.centerY);
    const t3 = makeTarget(player.rect.centerX + 250, player.rect.centerY);
    const t4 = makeTarget(player.rect.centerX, player.rect.centerY + 300);
    const t5 = makeTarget(player.rect.centerX, player.rect.centerY - 320);
    const tFar = makeTarget(player.rect.centerX + 600, player.rect.centerY);
    const allTargets = [t1, t2, t3, t4, t5, tFar];

    const frostSpawned: ParticleEffect[] = [];
    const frostRes = magicPlayer.frost(
      player,
      MAGIC_DATA.frost.cost,
      allTargets,
      (p) => frostSpawned.push(p),
    );
    expect(frostRes.cast).toBe(true);
    expect(frostRes.particles).toHaveLength(12);
    expect(frostSpawned).toHaveLength(12);
    expect(frostRes.radius).toBe(FROST_NOVA_RADIUS);
    expect(frostRes.freezeDurationMs).toBe(FROST_FREEZE_DURATION_MS);
    expect(frostRes.hitTargets).toEqual([t1, t2]);
    expect(player.energy).toBe(42);
    expect(audio.playFrost).toHaveBeenCalledTimes(1);

    const thunderSpawned: ParticleEffect[] = [];
    const thunderRes = magicPlayer.thunder(
      player,
      MAGIC_DATA.thunder.cost,
      allTargets,
      (p) => thunderSpawned.push(p),
    );
    expect(thunderRes.cast).toBe(true);
    expect(thunderRes.hitTargets).toHaveLength(THUNDER_MAX_TARGETS);
    expect(thunderRes.hitTargets).toEqual([t1, t2, t3, t4]);
    expect(thunderRes.chainPoints).toHaveLength(THUNDER_MAX_TARGETS + 1);
    expect(thunderSpawned).toHaveLength(THUNDER_MAX_TARGETS);
    expect(player.energy).toBe(17);
    expect(audio.playThunder).toHaveBeenCalledTimes(1);

    expect(
      magicPlayer.frost(player, MAGIC_DATA.frost.cost, allTargets, () => {}).cast,
    ).toBe(false);
    expect(
      magicPlayer.thunder(player, MAGIC_DATA.thunder.cost, allTargets, () => {})
        .cast,
    ).toBe(false);
    expect(player.energy).toBe(17);
  });

  it('ignores transparent tree PNG edge grazing and only flags true Hero body occlusion behind trees or Boss', () => {
    const tree = new Tile(200, 264, 'object', null, { width: 128, height: 128 }); // rect (200, 200, 128, 128)
    // Hero standing in the open barely grazing 12px of the tree's left transparent padding
    const grazingHero = new Rect(148, 210, 64, 64); // right = 212 overlaps tree.left=200 by 12px (< 14px inset)
    expect(tree.rect.intersects(grazingHero)).toBe(true);
    expect(getHeroOccludingBodyRect(tree, grazingHero)).toBeNull();

    // Hero stopped directly behind the tree's collision top edge (feet at tree.top+20 -> rect.bottom = tree.top+33)
    const canopyBlockedHero = new Rect(232, 169, 64, 64);
    const canopyClip = getHeroOccludingBodyRect(tree, canopyBlockedHero);
    expect(canopyClip).not.toBeNull();
    expect(canopyClip!.left).toBe(tree.rect.left + 14);
    expect(canopyClip!.top).toBe(tree.rect.top + 6);

    // Hero standing deep behind the tree canopy -> returns inset clip rect cleanly
    const hiddenHero = new Rect(232, 224, 64, 64);
    const clipRect = getHeroOccludingBodyRect(tree, hiddenHero);
    expect(clipRect).not.toBeNull();
    expect(clipRect!.left).toBe(tree.rect.left + 14);
    expect(clipRect!.top).toBe(tree.rect.top + 6);
  });

  it('uses authentic CC0 Ninja Adventure slash sheets and arrow sprites when provided by AssetManager', () => {
    const player = createTestPlayer(200, 200);
    const sheetFrame = createMockDrawable(32, 32);
    const arrowSprite = createMockDrawable(13, 5);

    const drawImage = vi.fn();
    const mockCtx = {
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn(),
      rotate: vi.fn(),
      scale: vi.fn(),
      drawImage,
      fillRect: vi.fn(),
      fillStyle: '',
      globalAlpha: 1,
      imageSmoothingEnabled: true,
    } as unknown as CanvasRenderingContext2D;

    const cc0Assets = {
      getWeaponSprite: () => createMockDrawable(20, 52),
      getCombatSheetFrames: () => [sheetFrame, sheetFrame, sheetFrame, sheetFrame],
    };

    const slashWeapon = new Weapon(player, cc0Assets, {
      aimAngle: -Math.PI / 4,
      sweepDir: -1,
    });
    expect(slashWeapon.hasAuthenticSlashSheet()).toBe(true);
    slashWeapon.setProgress(0.5);
    slashWeapon.draw(mockCtx, 100, 100);
    expect(drawImage).toHaveBeenCalledTimes(1);
    expect(mockCtx.scale).toHaveBeenCalledWith(1, -1);

    const spinWeapon = new Weapon(player, cc0Assets, {
      isSpinAttack: true,
      damageMultiplier: 1.8,
    });
    expect(spinWeapon.hasAuthenticSlashSheet()).toBe(true);
    spinWeapon.setProgress(0.4);
    spinWeapon.draw(mockCtx, 100, 100);
    expect(drawImage).toHaveBeenCalledTimes(2);

    const fallbackWeapon = new Weapon(player, {
      getWeaponSprite: () => createMockDrawable(20, 52),
    });
    expect(fallbackWeapon.hasAuthenticSlashSheet()).toBe(false);

    const arrow = createPlayerArrow(
      { x: 200, y: 200 },
      Math.PI / 4,
      14,
      36,
      'power',
      arrowSprite,
      0,
    );
    expect(arrow.sprite).toBe(arrowSprite);
    expect(arrow.nativeAngleOffset).toBe(0);
    arrow.draw(mockCtx, 200, 200);
    expect(drawImage).toHaveBeenCalledTimes(3);
  });

  it('renders occluded Hero behind tree canopies as true full-color semi-transparent sprite (clipped, globalAlpha < 1, zero opaque blob)', () => {
    const floor = createMockDrawable(1280, 720);
    const camera = new YSortCamera(floor);
    const heroImage = createMockDrawable(64, 64);
    const treeImage = createMockDrawable(128, 128);

    const observedHeroAlphas: number[] = [];
    const clipCalls = vi.fn();
    const rectCalls = vi.fn();
    const alphaStack: number[] = [];
    let currentAlpha = 1;

    const mockCtx = {
      save: vi.fn(() => {
        alphaStack.push(currentAlpha);
      }),
      restore: vi.fn(() => {
        currentAlpha = alphaStack.pop() ?? 1;
      }),
      beginPath: vi.fn(),
      rect: rectCalls,
      clip: clipCalls,
      fillRect: vi.fn(),
      drawImage: vi.fn(),
      fillStyle: '',
      imageSmoothingEnabled: true,
      get globalAlpha() {
        return currentAlpha;
      },
      set globalAlpha(value: number) {
        currentAlpha = value;
      },
    } as unknown as CanvasRenderingContext2D;

    const hero = {
      spriteType: 'player' as const,
      image: heroImage,
      rect: new Rect(232, 224, 64, 64),
      alive: true,
      draw: vi.fn((ctx: CanvasRenderingContext2D) => {
        observedHeroAlphas.push(ctx.globalAlpha);
      }),
    };
    // Tree placed slightly below Hero centerY so Y-Sort draws it AFTER Hero, occluding Hero!
    const tree = new Tile(200, 264, 'object', treeImage, {
      width: 128,
      height: 128,
    });

    // Draw several frames so smooth occlusion blend ramps cleanly up to 1.0
    for (let f = 0; f < 8; f++) {
      camera.draw(mockCtx, hero, [hero, tree]);
    }

    expect(camera.getHeroOcclusionBlend()).toBeCloseTo(1, 5);
    expect(clipCalls).toHaveBeenCalled();
    expect(rectCalls).toHaveBeenCalled();
    // First hero draw each frame is opaque (1); second clipped pass is semi-transparent (~0.50)
    const translucentAlphas = observedHeroAlphas.filter((a) => a < 1);
    expect(translucentAlphas.length).toBe(8);
    expect(translucentAlphas[translucentAlphas.length - 1]).toBeCloseTo(0.50, 2);

    // ParticleEffect supports crisp integer scale + additive 'lighter' blending
    const compositeOps: string[] = [];
    const fxCtx = {
      save: vi.fn(),
      restore: vi.fn(),
      drawImage: vi.fn(),
      imageSmoothingEnabled: true,
      set globalCompositeOperation(op: string) {
        compositeOps.push(op);
      },
    } as unknown as CanvasRenderingContext2D;

    const fx = new ParticleEffect(
      { x: 100, y: 100 },
      [createMockDrawable(32, 32)],
      'particle',
      { x: 0, y: 0 },
      'frost',
      { additive: true, scale: 3 },
    );
    expect(fx.additive).toBe(true);
    expect(fx.scale).toBe(3);
    expect(fx.rect.width).toBe(96);
    expect(fx.rect.height).toBe(96);
    fx.draw(fxCtx, 52, 52);
    expect(compositeOps).toContain('lighter');
    expect(fxCtx.drawImage).toHaveBeenCalledWith(fx.image, 52, 52, 96, 96);

    // MagicPlayer upgrades Frost / Thunder / Heal with additive CC0 FX sheets when provided
    const fxAssetProvider: AnimationAssetProvider = {
      getFrames: () => [createMockDrawable(64, 64), createMockDrawable(64, 64)],
      getFxSheetFrames: (key) =>
        key === 'thunder_strike'
          ? [createMockDrawable(20, 28), createMockDrawable(20, 28)]
          : [createMockDrawable(32, 32), createMockDrawable(32, 32)],
    };
    const cc0Anim = new AnimationPlayer(fxAssetProvider);
    const cc0Magic = new MagicPlayer(cc0Anim);
    const caster = createTestPlayer(200, 200);
    caster.energy = 60;

    const healFx: ParticleEffect[] = [];
    expect(cc0Magic.heal(caster, 20, 10, (p) => healFx.push(p))).toBe(true);
    expect(healFx.length).toBe(3);
    expect(healFx[0].additive).toBe(true);
    expect(healFx[0].scale).toBe(3);

    const foe = { rect: Rect.fromCenter(280, 200, 64, 64), alive: true, health: 100 };
    const frostFx: ParticleEffect[] = [];
    const frostRes = cc0Magic.frost(caster, 18, [foe], (p) => frostFx.push(p));
    expect(frostRes.cast).toBe(true);
    // 12 ice_flake shards (2x) + player ice_burst (3x) + frozen foe ice_burst (3x)
    expect(frostFx.length).toBe(14);
    expect(frostFx.every((p) => p.additive)).toBe(true);

    const thunderFx: ParticleEffect[] = [];
    const thunderRes = cc0Magic.thunder(caster, 25, [foe], (p) => thunderFx.push(p));
    expect(thunderRes.cast).toBe(true);
    expect(thunderFx.length).toBe(1);
    expect(thunderFx[0].additive).toBe(true);
    expect(thunderFx[0].scale).toBe(3);
    expect(thunderFx[0].rect.width).toBe(60);
    expect(thunderFx[0].rect.height).toBe(84);
  });

  it('prefers Doubao getHeroFrames(status) when provided and falls back cleanly to legacy player/* frames', () => {
    const doubaoDown = createMockDrawable(64, 64);
    const legacyFrame = createMockDrawable(64, 64);
    const getFrames = vi.fn(() => [legacyFrame]);
    const getHeroFrames = vi.fn(() => [doubaoDown, doubaoDown, doubaoDown, doubaoDown]);

    const doubaoPlayer = new Player(
      100,
      100,
      { getFrames, getHeroFrames },
      createIdleInput(),
      [],
      { createAttack: () => {}, destroyAttack: () => {} },
    );
    expect(getHeroFrames).toHaveBeenCalledWith('down');
    expect(getHeroFrames).toHaveBeenCalledWith('down_idle');
    expect(getFrames).not.toHaveBeenCalled();
    expect(doubaoPlayer.image).toBe(doubaoDown);

    const legacyGetFrames = vi.fn(() => [legacyFrame]);
    const fallbackPlayer = new Player(
      100,
      100,
      { getFrames: legacyGetFrames },
      createIdleInput(),
      [],
      { createAttack: () => {}, destroyAttack: () => {} },
    );
    expect(legacyGetFrames).toHaveBeenCalledWith('player/down');
    expect(fallbackPlayer.image).toBe(legacyFrame);
  });

  it('orchestrates 2-Boss Climax: Guardian defeat triggers Hero Rally + Milk Frog Final Boss, and Milk Frog defeat triggers Victory', () => {
    const emptyRow = Array(10).fill('-1').join(',');
    const entityRows = Array.from({ length: 10 }, (_, r) => {
      const cols = Array(10).fill('-1');
      if (r === 5) cols[5] = '394';
      return cols.join(',');
    }).join('\n');
    const emptyMap = Array(10).fill(emptyRow).join('\n');

    const img64 = createMockDrawable(64, 64);
    const img200 = createMockDrawable(200, 200);
    const mockAssets = {
      getImageInGroup: () => createMockDrawable(1280, 720),
      getFrames: (key: string) =>
        key.includes('raccoon') ? [img200, img200] : [img64, img64, img64, img64],
      getHeroFrames: () => [img64, img64, img64, img64],
      getHeroPortrait: () => img64,
      getCombatSheetFrames: () => [createMockDrawable(32, 32)],
      getCombatSprite: () => createMockDrawable(13, 5),
      getWeaponIcon: () => img64,
      getMagicIcon: () => img64,
      getWeaponSprite: () => createMockDrawable(20, 52),
      getBossSheetFrames: () => [img200, img200],
      getMilkFrogBossFrames: () => [img200, img200, img200, img200],
      getMilkFrogProjectileSprite: () => createMockDrawable(16, 16),
      getFxSheetFrames: () => [createMockDrawable(32, 32)],
      getProjectileFrames: () => [createMockDrawable(16, 16)],
      getProjectileSprite: () => createMockDrawable(16, 16),
      getMonsterDirectionalFrames: () => ({
        down: [img64],
        up: [img64],
        left: [img64],
        right: [img64],
      }),
      getMapRaw: (name: string) => (name === 'entities' ? entityRows : emptyMap),
    } as unknown as ConstructorParameters<typeof Level>[0];

    const playFrogRoar = vi.fn();
    const playBossRoar = vi.fn();
    const playVictory = vi.fn();
    const mockAudio = {
      playFrogRoar,
      playBossRoar,
      playVictory,
      playUpgrade: vi.fn(),
      playSword: vi.fn(),
      playFire: vi.fn(),
      playHeal: vi.fn(),
      playHit: vi.fn(),
      playDeath: vi.fn(),
      playEnemyAttack: vi.fn(),
      isMuted: () => false,
    } as unknown as ConstructorParameters<typeof Level>[2];

    const level = new Level(mockAssets, createIdleInput(), mockAudio);
    level.startNewGame(0);
    expect(level.mode).toBe('playing');
    expect(level.guardianDefeated).toBe(false);
    expect(level.finalBossAwakened).toBe(false);

    // Stage 1: Awaken Ancient Grove Guardian
    level.awakenBoss(1000);
    expect(level.boss).not.toBeNull();
    expect(level.boss!.archetype).toBe('guardian');
    expect(playBossRoar).toHaveBeenCalledTimes(1);

    // Drain player HP, MP, and arrows before Guardian defeat so Hero Rally is measurable
    level.player.health = 20;
    level.player.energy = 10;
    level.player.arrows = 1;

    // Defeat Guardian -> must NOT trigger victory yet; triggers Hero Rally + Milk Frog Final Boss!
    const guardian = level.boss!;
    guardian.takeDirectDamage(99999, level.player.rect.center, 1500, {
      ignoreInvulnerability: true,
    });
    guardian.checkDeath();

    expect(level.guardianDefeated).toBe(true);
    expect(level.finalBossAwakened).toBe(true);
    expect(level.bossDefeated).toBe(false);
    expect(level.mode).toBe('playing');
    expect(playVictory).not.toHaveBeenCalled();
    expect(playFrogRoar).toHaveBeenCalledTimes(1);

    // Hero Rally restored +45% max HP, +50% max MP, and refilled arrows to maxArrows
    expect(level.player.health).toBe(
      20 + Math.round(level.player.stats.health * 0.45),
    );
    expect(level.player.energy).toBe(
      10 + Math.round(level.player.stats.energy * 0.5),
    );
    expect(level.player.arrows).toBe(level.player.maxArrows);

    // Active boss is now Stage 2 True Final Boss: The Great Milk Frog (Phase 1 唐笑)!
    expect(level.boss).not.toBeNull();
    expect(level.boss).not.toBe(guardian);
    expect(level.boss!.archetype).toBe('milk_frog');
    expect(level.boss!.name).toBe('THE GREAT MILK FROG');
    expect(level.boss!.phase).toBe(1);

    // Step Milk Frog cleanly through Phase 2 (一字嘴, <=66.7%) and Phase 3 (红温, <=33.3%)
    const milkFrog = level.boss!;
    milkFrog.takeDirectDamage(
      Math.ceil(milkFrog.maxHealth * 0.36),
      level.player.rect.center,
      2000,
      { ignoreInvulnerability: true },
    );
    expect(milkFrog.phase).toBe(2);
    expect(playFrogRoar).toHaveBeenCalledTimes(2);

    milkFrog.takeDirectDamage(
      Math.ceil(milkFrog.maxHealth * 0.36),
      level.player.rect.center,
      2300,
      { ignoreInvulnerability: true },
    );
    expect(milkFrog.phase).toBe(3);
    expect(playFrogRoar).toHaveBeenCalledTimes(3);

    // Stage 2: Defeat Milk Frog -> triggers true Victory!
    milkFrog.takeDirectDamage(99999, level.player.rect.center, 2500, {
      ignoreInvulnerability: true,
    });
    milkFrog.checkDeath();

    expect(level.bossDefeated).toBe(true);
    expect(level.mode).toBe('victory');
    expect(playVictory).toHaveBeenCalledTimes(1);
    expect(level.lastRunStats?.bossDefeated).toBe(true);
  });

  it('supports Hades-grade Dash-Cancel out of Sword recovery and gentle 3200ms passive Bow quiver regen (paused during draw)', () => {
    const mock = createMutableInput();
    const player = new Player(
      200,
      200,
      createMockPlayerAssets(),
      mock.asInputManager(),
      [],
      {
        createAttack: () => {},
        destroyAttack: () => {},
      },
    );

    let nowMs = 1000;
    // Start Sword Combo 1 and step into Recovery phase
    mock.attackHeld = true;
    mock.attackJustPressed = true;
    player.update(nowMs);
    mock.endTick();
    mock.attackHeld = false;

    for (let i = 0; i < 8; i++) {
      nowMs += FIXED_DT;
      player.update(nowMs);
    }
    expect(player.attackPhase).toBe('recovery');

    // Pressing Shift (Dash) immediately cancels Sword recovery and launches Dash!
    mock.dashJustPressed = true;
    mock.dashHeld = true;
    mock.right = true;
    nowMs += FIXED_DT;
    player.update(nowMs);
    mock.endTick();
    mock.dashHeld = false;
    mock.right = false;

    expect(player.isDashing).toBe(true);
    expect(player.attackPhase).toBe('none');
    expect(player.attacking).toBe(false);

    // Let dash finish cleanly
    for (let i = 0; i < 16; i++) {
      nowMs += FIXED_DT;
      player.update(nowMs);
    }
    expect(player.isDashing).toBe(false);

    // Gentle 3200ms passive quiver regen: pauses while actively drawing Bow, regens +1 when idle
    player.weapon = 'bow';
    player.arrows = 3;
    player.isDrawingBow = true;
    for (let i = 0; i < 200; i++) {
      nowMs += FIXED_DT;
      player.cooldowns(nowMs);
    }
    expect(player.arrows).toBe(3);

    player.isDrawingBow = false;
    // 190 ticks (~3167ms < 3200ms): still 3 arrows
    for (let i = 0; i < 190; i++) {
      nowMs += FIXED_DT;
      player.cooldowns(nowMs);
    }
    expect(player.arrows).toBe(3);

    // 3 more ticks (~3217ms >= 3200ms): regens +1 arrow cleanly!
    for (let i = 0; i < 3; i++) {
      nowMs += FIXED_DT;
      player.cooldowns(nowMs);
    }
    expect(player.arrows).toBe(4);

    // Silky spring-damped camera: snaps immediately on first frame & >220px teleport, smoothly lerps short steps
    const cam = new YSortCamera(createMockDrawable(1280, 720));
    const camCtx = {
      imageSmoothingEnabled: true,
      fillStyle: '',
      drawImage: vi.fn(),
      fillRect: vi.fn(),
    } as unknown as CanvasRenderingContext2D;
    const camTarget = {
      spriteType: 'player' as const,
      image: createMockDrawable(64, 64),
      rect: Rect.fromCenter(1000, 1000, 64, 64),
      alive: true,
    };
    cam.draw(camCtx, camTarget, [camTarget]);
    const initialX = cam.getOffset().x;
    expect(initialX).toBe(1000 - 640);

    // Short 40px step -> smooth partial follow (between 0 and 40, integer-snapped)
    camTarget.rect = Rect.fromCenter(1040, 1000, 64, 64);
    cam.draw(camCtx, camTarget, [camTarget]);
    expect(cam.getOffset().x).toBeGreaterThan(initialX);
    expect(cam.getOffset().x).toBeLessThan(1040 - 640);
    expect(Number.isInteger(cam.getOffset().x)).toBe(true);

    // Large >220px teleport -> snaps cleanly without drift!
    camTarget.rect = Rect.fromCenter(1600, 1000, 64, 64);
    cam.draw(camCtx, camTarget, [camTarget]);
    expect(cam.getOffset().x).toBe(1600 - 640);
  });

  it('smashes destructible arena trees (objectId 0..7) via destroyTreesInRadius while preserving stone pillars/boulders (8..20)', () => {
    expect(DESTRUCTIBLE_TREE_OBJECT_IDS.has(2)).toBe(true);
    expect(DESTRUCTIBLE_TREE_OBJECT_IDS.has(7)).toBe(true);
    expect(DESTRUCTIBLE_TREE_OBJECT_IDS.has(8)).toBe(false);
    expect(DESTRUCTIBLE_TREE_OBJECT_IDS.has(15)).toBe(false);

    // Build a small 10x10 CSV with player at (5,5), destructible trees (2,3,4) & indestructible stones (8,12,14,15,20) nearby
    const emptyRow = Array(10).fill('-1').join(',');
    const emptyMap = Array(10).fill(emptyRow).join('\n');
    const entityRows = Array.from({ length: 10 }, (_, r) => {
      const cols = Array(10).fill('-1');
      if (r === 5) cols[5] = '394';
      return cols.join(',');
    }).join('\n');
    const objectRows = Array.from({ length: 10 }, (_, r) => {
      const cols = Array(10).fill('-1');
      if (r === 4) {
        cols[4] = '2'; // destructible tree
        cols[5] = '3'; // destructible tree
        cols[6] = '8'; // indestructible stone/boulder
      }
      if (r === 5) {
        cols[4] = '4'; // destructible tree
        cols[6] = '12'; // indestructible stone
      }
      if (r === 6) {
        cols[4] = '14'; // indestructible pillar
        cols[5] = '15'; // indestructible statue
        cols[6] = '20'; // indestructible landmark
      }
      return cols.join(',');
    }).join('\n');

    const img64 = createMockDrawable(64, 64);
    const img128 = createMockDrawable(128, 128);
    const img200 = createMockDrawable(200, 200);
    const objectImgs = Array.from({ length: 21 }, () => img128);

    const mockAssets = {
      getImageInGroup: () => createMockDrawable(1280, 720),
      getFrames: (key: string) =>
        key === 'objects'
          ? objectImgs
          : key.includes('raccoon')
            ? [img200, img200]
            : [img64, img64, img64, img64],
      getHeroFrames: () => [img64, img64, img64, img64],
      getHeroPortrait: () => img64,
      getCombatSheetFrames: () => [createMockDrawable(32, 32)],
      getCombatSprite: () => createMockDrawable(13, 5),
      getWeaponIcon: () => img64,
      getMagicIcon: () => img64,
      getWeaponSprite: () => createMockDrawable(20, 52),
      getBossSheetFrames: () => [img200, img200],
      getMilkFrogBossFrames: () => [img200, img200, img200, img200],
      getMilkFrogProjectileSprite: () => createMockDrawable(16, 16),
      getFxSheetFrames: () => [createMockDrawable(32, 32)],
      getProjectileFrames: () => [createMockDrawable(16, 16)],
      getProjectileSprite: () => createMockDrawable(16, 16),
      getMonsterDirectionalFrames: () => ({
        down: [img64],
        up: [img64],
        left: [img64],
        right: [img64],
      }),
      getMapRaw: (name: string) => {
        if (name === 'entities') return entityRows;
        if (name === 'object') return objectRows;
        return emptyMap;
      },
    } as unknown as ConstructorParameters<typeof Level>[0];

    const level = new Level(mockAssets, createIdleInput());
    level.startNewGame(0);

    const objectTiles = level.obstacleSprites.filter(
      (s): s is Tile => s instanceof Tile && s.spriteType === 'object',
    );
    const trees = objectTiles.filter((t) => t.destructible);
    const stones = objectTiles.filter((t) => !t.destructible);
    expect(trees.map((t) => t.objectId)).toEqual([2, 3, 4]);
    expect(stones.map((t) => t.objectId)).toEqual([8, 12, 14, 15, 20]);

    const visibleBefore = level.visibleSprites.length;
    const smashed = level.destroyTreesInRadius({ x: 352, y: 320 }, 240);
    expect(smashed).toBe(3);

    // All 3 trees marked dead & immediately pruned from obstacleSprites
    for (const tree of trees) {
      expect(tree.alive).toBe(false);
      expect(level.obstacleSprites).not.toContain(tree);
    }
    // All 5 stone pillars/boulders/statues remain 100% intact & solid!
    for (const stone of stones) {
      expect(stone.alive).toBe(true);
      expect(level.obstacleSprites).toContain(stone);
    }
    // Leaf particles spawned into visibleSprites
    expect(level.visibleSprites.length).toBeGreaterThan(visibleBefore);
    // Repeated smash on cleared clearing returns 0
    expect(level.destroyTreesInRadius({ x: 352, y: 320 }, 240)).toBe(0);
  });
});
