import type { MagicAudio as BaseMagicAudio } from './audio';
import type {
  AddParticleCallback,
  AnimationPlayer,
  ParticleEffect,
} from './particles';
import {
  FROST_FREEZE_DURATION_MS,
  FROST_NOVA_RADIUS,
  THUNDER_CHAIN_RADIUS,
  THUNDER_MAX_TARGETS,
  TILESIZE,
} from './settings';
import type { DirectionName, PlayerStats, Rect, Vec2 } from './types';

export interface MagicAudio extends BaseMagicAudio {
  playFrost?(): void;
  playThunder?(): void;
}

export interface MagicCaster {
  readonly rect: Rect;
  readonly stats: PlayerStats;
  health: number;
  energy: number;
  getFacingDirection(): DirectionName;
}

export interface MagicCombatTarget {
  readonly rect: Rect;
  alive: boolean;
  health: number;
}

export interface FrostCastResult<T extends MagicCombatTarget> {
  readonly cast: boolean;
  readonly particles: ParticleEffect[];
  readonly hitTargets: T[];
  readonly radius: number;
  readonly freezeDurationMs: number;
}

export interface ThunderCastResult<T extends MagicCombatTarget> {
  readonly cast: boolean;
  readonly particles: ParticleEffect[];
  readonly hitTargets: T[];
  readonly chainPoints: Vec2[];
}

function directionToVector(direction: DirectionName): Vec2 {
  switch (direction) {
    case 'right':
      return { x: 1, y: 0 };
    case 'left':
      return { x: -1, y: 0 };
    case 'up':
      return { x: 0, y: -1 };
    case 'down':
      return { x: 0, y: 1 };
  }
}

function randomIntInclusive(
  min: number,
  max: number,
  rng: () => number,
): number {
  return Math.floor(rng() * (max - min + 1)) + min;
}

export class MagicPlayer {
  private readonly animationPlayer: AnimationPlayer;
  private readonly audio?: MagicAudio;

  constructor(animationPlayer: AnimationPlayer, audio?: MagicAudio) {
    this.animationPlayer = animationPlayer;
    this.audio = audio;
  }

  /**
   * Restores player health by `strength` (already includes MAGIC_DATA.heal.strength + stats.magic),
   * clamped at stats.health, deducting `cost` energy and spawning aura + heal particles.
   */
  public heal(
    player: MagicCaster,
    strength: number,
    cost: number,
    addVisible: AddParticleCallback,
    onHealShockwave?: (center: Vec2) => void,
  ): boolean {
    if (player.energy < cost) {
      return false;
    }

    this.audio?.playHeal();
    player.health = Math.min(player.stats.health, player.health + strength);
    player.energy -= cost;

    const hasCc0Heal =
      this.animationPlayer.hasFxSheet('aura_white') ||
      this.animationPlayer.hasFxSheet('magic_circle');

    if (hasCc0Heal) {
      // Luminous additive CC0 aura + radiant magic circle + rising emerald sparkles
      this.animationPlayer.createFxParticles(
        'aura_white',
        player.rect.center,
        addVisible,
        {
          scale: 3,
          additive: true,
          animationSpeed: 0.16,
          magicElement: 'heal',
        },
      );
      this.animationPlayer.createFxParticles(
        'magic_circle',
        { x: player.rect.centerX, y: player.rect.centerY + 12 },
        addVisible,
        {
          scale: 3,
          additive: true,
          animationSpeed: 0.18,
          magicElement: 'heal',
        },
      );
      this.animationPlayer.createParticles(
        'heal',
        { x: player.rect.centerX, y: player.rect.centerY - 60 },
        addVisible,
        'particle',
        'heal',
        { additive: true },
      );
    } else {
      this.animationPlayer.createParticles(
        'aura',
        player.rect.center,
        addVisible,
        'particle',
      );
      this.animationPlayer.createParticles(
        'heal',
        { x: player.rect.centerX, y: player.rect.centerY - 60 },
        addVisible,
        'particle',
      );
    }
    onHealShockwave?.(player.rect.center);
    return true;
  }

  /**
   * Spawns 5 flame ParticleEffects ('magic') along the player's facing direction at i=1..5 tiles
   * with ±floor(TILESIZE / 3) random jitter on both axes, deducting `cost` energy.
   */
  public flame(
    player: MagicCaster,
    cost: number,
    addVisibleAndAttack: AddParticleCallback,
    rng: () => number = Math.random,
  ): ParticleEffect[] {
    if (player.energy < cost) {
      return [];
    }

    player.energy -= cost;
    this.audio?.playFire();

    const direction = directionToVector(player.getFacingDirection());
    const jitterRadius = Math.floor(TILESIZE / 3);
    const spawned: ParticleEffect[] = [];

    for (let i = 1; i <= 5; i++) {
      let x: number;
      let y: number;

      if (direction.x !== 0) {
        const offsetX = direction.x * i * TILESIZE;
        x =
          player.rect.centerX +
          offsetX +
          randomIntInclusive(-jitterRadius, jitterRadius, rng);
        y =
          player.rect.centerY +
          randomIntInclusive(-jitterRadius, jitterRadius, rng);
      } else {
        const offsetY = direction.y * i * TILESIZE;
        x =
          player.rect.centerX +
          randomIntInclusive(-jitterRadius, jitterRadius, rng);
        y =
          player.rect.centerY +
          offsetY +
          randomIntInclusive(-jitterRadius, jitterRadius, rng);
      }

      const flameParticle = this.animationPlayer.createParticles(
        'flame',
        { x, y },
        addVisibleAndAttack,
        'magic',
        'flame',
      );
      spawned.push(flameParticle);
    }

    return spawned;
  }

  /**
   * Frost Nova: emits 12 radial ice crystal particles around the player and returns all
   * alive targets within FROST_NOVA_RADIUS (185px) to take frost damage + 2500ms Freeze.
   */
  public frost<T extends MagicCombatTarget>(
    player: MagicCaster,
    cost: number,
    targets: readonly T[],
    addVisible: AddParticleCallback,
    onFrostRing?: (center: Vec2, radius: number) => void,
  ): FrostCastResult<T> {
    if (player.energy < cost) {
      return {
        cast: false,
        particles: [],
        hitTargets: [],
        radius: FROST_NOVA_RADIUS,
        freezeDurationMs: FROST_FREEZE_DURATION_MS,
      };
    }

    player.energy -= cost;
    this.audio?.playFrost?.();

    const center = player.rect.center;
    const particles: ParticleEffect[] = [];
    const shardCount = 12;
    const shardSpeed = 4.6;

    for (let i = 0; i < shardCount; i++) {
      const angle = (i / shardCount) * Math.PI * 2;
      const startPos: Vec2 = {
        x: center.x + Math.cos(angle) * 20,
        y: center.y + Math.sin(angle) * 20,
      };
      const velocity: Vec2 = {
        x: Math.cos(angle) * shardSpeed,
        y: Math.sin(angle) * shardSpeed,
      };
      particles.push(
        this.animationPlayer.createFrostCrystal(startPos, velocity, addVisible),
      );
    }

    const hitTargets: T[] = [];
    for (const target of targets) {
      if (!target.alive || target.health <= 0) {
        continue;
      }
      const dist = Math.hypot(
        target.rect.centerX - center.x,
        target.rect.centerY - center.y,
      );
      if (dist <= FROST_NOVA_RADIUS) {
        hitTargets.push(target);
      }
    }

    // Authentic CC0 Pixel-Boy `ice_burst` (3x, additive) around player & every frozen foe
    if (this.animationPlayer.hasFxSheet('ice_burst')) {
      this.animationPlayer.createFxParticles('ice_burst', center, addVisible, {
        scale: 3,
        additive: true,
        animationSpeed: 0.28,
        magicElement: 'frost',
      });
      for (const target of hitTargets) {
        this.animationPlayer.createFxParticles(
          'ice_burst',
          target.rect.center,
          addVisible,
          {
            scale: 3,
            additive: true,
            animationSpeed: 0.26,
            magicElement: 'frost',
          },
        );
      }
    }

    onFrostRing?.(center, FROST_NOVA_RADIUS);

    return {
      cast: true,
      particles,
      hitTargets,
      radius: FROST_NOVA_RADIUS,
      freezeDurationMs: FROST_FREEZE_DURATION_MS,
    };
  }

  /**
   * Chain Lightning: auto-chains to up to THUNDER_MAX_TARGETS (4) nearest alive targets
   * within THUNDER_CHAIN_RADIUS (340px), spawning thunder particles at each strike.
   */
  public thunder<T extends MagicCombatTarget>(
    player: MagicCaster,
    cost: number,
    targets: readonly T[],
    addVisible: AddParticleCallback,
    onChainBolts?: (points: Vec2[]) => void,
  ): ThunderCastResult<T> {
    if (player.energy < cost) {
      return {
        cast: false,
        particles: [],
        hitTargets: [],
        chainPoints: [],
      };
    }

    player.energy -= cost;
    this.audio?.playThunder?.();

    const origin = player.rect.center;
    const candidates = targets
      .filter((t) => t.alive && t.health > 0)
      .map((target) => ({
        target,
        dist: Math.hypot(
          target.rect.centerX - origin.x,
          target.rect.centerY - origin.y,
        ),
      }))
      .filter((entry) => entry.dist <= THUNDER_CHAIN_RADIUS)
      .sort((a, b) => a.dist - b.dist)
      .slice(0, THUNDER_MAX_TARGETS);

    const hitTargets = candidates.map((entry) => entry.target);
    const particles: ParticleEffect[] = [];
    const chainPoints: Vec2[] = [origin];

    if (hitTargets.length === 0) {
      // Strike forward along facing direction so empty-field casts still look and feel awesome
      const dir = directionToVector(player.getFacingDirection());
      const strikePos: Vec2 = {
        x: origin.x + dir.x * TILESIZE * 2,
        y: origin.y + dir.y * TILESIZE * 2,
      };
      chainPoints.push(strikePos);
      particles.push(
        this.animationPlayer.createThunderStrike(strikePos, addVisible),
      );
    } else {
      for (const target of hitTargets) {
        const pos = target.rect.center;
        chainPoints.push(pos);
        particles.push(
          this.animationPlayer.createThunderStrike(pos, addVisible),
        );
      }
    }

    onChainBolts?.(chainPoints);

    return {
      cast: true,
      particles,
      hitTargets,
      chainPoints,
    };
  }
}
