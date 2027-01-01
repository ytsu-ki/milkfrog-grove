import type { AssetManager, MonsterVisualSpecies } from './assets';
import type { AudioManager } from './audio';
import { Boss, type BossHitEvent } from './boss';
import { YSortCamera } from './camera';
import {
  type CombatTarget,
  Enemy,
  type EnemyHitEvent,
  shouldEnemyBeElite,
} from './enemy';
import { moveAndCollideX, moveAndCollideY } from './entity';
import type { InputManager } from './input';
import {
  computeRunRank,
  JuiceManager,
  loadBestRecord,
  saveBestRecord,
} from './juice';
import { MagicPlayer } from './magic';
import { parseCsv } from './mapLoader';
import {
  type BossFlowField,
  buildBossCSpaceGrid,
  computeFlowField,
  sampleFlowField,
} from './navigation';
import { AnimationPlayer, ParticleEffect } from './particles';
import {
  type ArrowFireRequest,
  normalizeAngleDiff,
  Player,
  type WeaponAttackRequest,
} from './player';
import { createPlayerArrow, type Projectile } from './projectiles';
import {
  BOUNDARY_TILE_ID,
  BOW_SWORD_HIT_REFILL,
  EMPTY_TILE_ID,
  ENTITY_IDS,
  FIXED_DT,
  HEIGHT,
  MAP_COLS,
  MAP_ROWS,
  PLAYER_MAX_STATS,
  RELIC_DEFINITIONS,
  RELIC_ORDER,
  SPIN_ATTACK_RADIUS,
  STAT_ORDER,
  TILESIZE,
  TOTAL_CHESTS,
  TOTAL_SHRINES,
  WIDTH,
} from './settings';
import { Tile } from './tile';
import type {
  BestRecord,
  Collidable,
  DrawableImage,
  GameMode,
  GameSprite,
  LevelLike,
  LightSource,
  MagicName,
  MinimapMarker,
  MonsterAttackType,
  MonsterName,
  PlayerStats,
  RelicId,
  RunStats,
  Vec2,
  WeaponName,
} from './types';
import { type HudContext, type MinimapData, UI } from './ui';
import { Upgrade } from './upgrade';
import { Weapon } from './weapon';
import {
  areAllShrinesActivated,
  createWorldInteractables,
  findNearestWalkableTile,
  HealingFountain,
  LootPickup,
  RelicShrine,
  resolveBossSpawnPosition,
  rollEnemyLootDrops,
  rollGrassLootDrop,
  TreasureChest,
} from './worldObjects';

export type AttackableSprite = Tile | Enemy | Boss;

interface NgPlusCarryOver {
  stats: PlayerStats;
  upgradeCost: PlayerStats;
  exp: number;
  weaponIndex: number;
  weapon: WeaponName;
  magicIndex: number;
  magic: MagicName;
  relics: RelicId[];
}

const GRASS_LEAF_MIN = 3;
const GRASS_LEAF_MAX = 6;
const GRASS_LEAF_Y_OFFSET = 75;
const FOG_REVEAL_RADIUS_TILES = 7;
const HEAL_KNOCKBACK_RADIUS = 165;
const FOUNTAIN_POPUP_INTERVAL_MS = 650;

function removeFromArray<T>(array: T[], item: T): void {
  const index = array.indexOf(item);
  if (index !== -1) {
    array.splice(index, 1);
  }
}

function pruneDeadInPlace<T extends { alive?: boolean }>(array: T[]): void {
  let writeIndex = 0;
  for (let readIndex = 0; readIndex < array.length; readIndex++) {
    const item = array[readIndex];
    if (item.alive !== false) {
      array[writeIndex] = item;
      writeIndex += 1;
    }
  }
  array.length = writeIndex;
}

function upscaleFramesNearest(
  frames: readonly DrawableImage[],
  scale: number,
): DrawableImage[] {
  const intScale = Math.max(1, Math.round(scale));
  if (intScale === 1 || typeof document === 'undefined') {
    return [...frames];
  }
  return frames.map((frame) => {
    const w =
      typeof HTMLImageElement !== 'undefined' && frame instanceof HTMLImageElement
        ? frame.naturalWidth || frame.width
        : frame.width;
    const h =
      typeof HTMLImageElement !== 'undefined' && frame instanceof HTMLImageElement
        ? frame.naturalHeight || frame.height
        : frame.height;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, w * intScale);
    canvas.height = Math.max(1, h * intScale);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(frame, 0, 0, canvas.width, canvas.height);
    }
    return canvas;
  });
}

function entityIdToMonsterName(entityId: string): MonsterName | null {
  switch (entityId) {
    case ENTITY_IDS.bamboo:
      return 'bamboo';
    case ENTITY_IDS.spirit:
      return 'spirit';
    case ENTITY_IDS.raccoon:
      return 'raccoon';
    case ENTITY_IDS.squid:
      return 'squid';
    default:
      return null;
  }
}

export class Level implements LevelLike {
  public readonly visibleSprites: GameSprite[] = [];
  public readonly obstacleSprites: Collidable[] = [];
  public readonly attackSprites: GameSprite[] = [];
  public readonly attackableSprites: AttackableSprite[] = [];
  public readonly enemies: Enemy[] = [];
  public readonly bossMinions: Enemy[] = [];
  public readonly projectiles: Projectile[] = [];
  public readonly pickups: LootPickup[] = [];
  public chests: TreasureChest[] = [];
  public shrines: RelicShrine[] = [];
  public fountains: HealingFountain[] = [];

  public player!: Player;
  public upgrade!: Upgrade;
  public boss: Boss | null = null;
  public currentAttack: Weapon | null = null;

  public mode: GameMode = 'title';
  public gamePaused = false;
  public gameOver = false;
  public showMinimap = true;
  public showHelp = false;
  public helpTab: 0 | 1 | 2 = 0;

  public ngPlusLevel = 0;
  public kills = 0;
  public chestsOpened = 0;
  public shrinesActivated = 0;
  public guardianDefeated = false;
  public finalBossAwakened = false;
  public bossDefeated = false;
  public runElapsedMs = 0;
  public bestRecord: BestRecord;
  public lastRunStats: RunStats | null = null;

  public readonly juice: JuiceManager;

  private readonly assets: AssetManager;
  private readonly input: InputManager;
  private readonly audio?: AudioManager;
  private readonly camera: YSortCamera;
  private readonly ui: UI;
  private readonly animationPlayer: AnimationPlayer;
  private readonly magicPlayer: MagicPlayer;
  private readonly hudPortrait: DrawableImage | null;
  private readonly sanctuaryHeroSprite: DrawableImage | null;
  private readonly cutImpactFrames: readonly DrawableImage[];
  private readonly sparkBurstFrames: readonly DrawableImage[];

  private terrainGrid: Uint8Array = new Uint8Array(MAP_COLS * MAP_ROWS);
  private exploredGrid: Uint8Array = new Uint8Array(MAP_COLS * MAP_ROWS);
  private blockedSet: Set<string> = new Set();
  private reachableSet: Set<string> = new Set();
  private bossCSpaceGrid: Uint8Array | null = null;
  private bossFlowField: BossFlowField | null = null;
  private bossCSpaceDirty = true;
  private bossFlowTargetCol = -1;
  private bossFlowTargetRow = -1;
  private fountainPopupAccumMs = 0;
  private lastNowMs = 0;
  private nearbyInteractLabel: string | null = null;

  constructor(assets: AssetManager, input: InputManager, audio?: AudioManager) {
    this.assets = assets;
    this.input = input;
    this.audio = audio;

    const floorImage = this.assets.getImageInGroup('tilemap', 'ground.png');
    this.camera = new YSortCamera(floorImage);
    this.ui = new UI(this.assets);
    this.animationPlayer = new AnimationPlayer(this.assets);
    this.magicPlayer = new MagicPlayer(this.animationPlayer, this.audio);
    this.sanctuaryHeroSprite =
      this.assets.getHeroFrames('down_idle')[0] ??
      this.assets.getFrames('player/down_idle')[0] ??
      null;
    this.hudPortrait =
      this.assets.getHeroPortrait() ?? this.sanctuaryHeroSprite;
    this.cutImpactFrames = upscaleFramesNearest(
      this.assets.getCombatSheetFrames('cut'),
      2,
    );
    this.sparkBurstFrames = this.assets.getCombatSheetFrames('spark');
    this.juice = new JuiceManager();
    this.bestRecord = loadBestRecord();

    this.buildWorld(0);
    this.setMode('title');
  }

  private setMode(nextMode: GameMode): void {
    this.mode = nextMode;
    this.gamePaused = nextMode === 'paused';
    this.gameOver = nextMode === 'gameover';
  }

  /**
   * Resets to a fresh NG0 run in active playing state (preserving existing reset() contract).
   */
  public reset(): void {
    this.startNewGame(0);
  }

  public startNewGame(
    ngPlusLevel = 0,
    carryOver?: NgPlusCarryOver,
  ): void {
    this.buildWorld(ngPlusLevel, carryOver);
    this.setMode('playing');

    if (ngPlusLevel > 0) {
      this.juice.showBanner(
        `NEW GAME +${ngPlusLevel}`,
        'FOES GROW STRONGER · ALL RELICS KEPT',
        '#ffd166',
        3000,
      );
    } else {
      this.juice.showBanner(
        'THE GROVE AWAKENS',
        'ACTIVATE 3 SHRINES TO SUMMON THE GUARDIAN',
        '#56cfe1',
        2600,
      );
    }
  }

  private buildWorld(ngPlusLevel: number, carryOver?: NgPlusCarryOver): void {
    this.visibleSprites.length = 0;
    this.obstacleSprites.length = 0;
    this.attackSprites.length = 0;
    this.attackableSprites.length = 0;
    this.enemies.length = 0;
    this.bossMinions.length = 0;
    this.projectiles.length = 0;
    this.pickups.length = 0;
    this.chests = [];
    this.shrines = [];
    this.fountains = [];
    this.boss = null;
    this.currentAttack = null;
    this.showHelp = false;
    this.helpTab = 0;

    this.ngPlusLevel = Math.max(0, ngPlusLevel);
    this.kills = 0;
    this.chestsOpened = 0;
    this.shrinesActivated = 0;
    this.guardianDefeated = false;
    this.finalBossAwakened = false;
    this.bossDefeated = false;
    this.runElapsedMs = 0;
    this.lastRunStats = null;
    this.fountainPopupAccumMs = 0;
    this.juice.clear();
    this.camera.reset();

    this.terrainGrid = new Uint8Array(MAP_COLS * MAP_ROWS);
    this.exploredGrid = new Uint8Array(MAP_COLS * MAP_ROWS);
    this.bossCSpaceGrid = null;
    this.bossFlowField = null;
    this.bossCSpaceDirty = true;
    this.bossFlowTargetCol = -1;
    this.bossFlowTargetRow = -1;

    this.player = this.createMap(carryOver);
    this.upgrade = new Upgrade(this.player, this.input, () => {
      this.audio?.playUpgrade();
    });
    this.revealFogAround(this.player.rect.center);
  }

  private createEnemyOptions(
    isElite: boolean,
    visualSpecies?: MonsterVisualSpecies,
  ): {
    isElite: boolean;
    ngPlusLevel: number;
    visualSpecies?: MonsterVisualSpecies;
    onSpawnProjectile: (projectile: Projectile) => void;
    onShockwave: (
      pos: Vec2,
      radius: number,
      damage: number,
      color: string,
      nowMs: number,
    ) => void;
    onHitJuice: (event: EnemyHitEvent) => void;
    onBlinkAfterimage: (fromPos: Vec2, toPos: Vec2, rect: Tile['rect']) => void;
    onDeath: (enemy: Enemy) => void;
  } {
    return {
      isElite,
      ngPlusLevel: this.ngPlusLevel,
      visualSpecies,
      onSpawnProjectile: (projectile) => {
        this.projectiles.push(projectile);
      },
      onShockwave: (pos, radius, _damage, color) => {
        this.juice.spawnShockwave(pos.x, pos.y, radius, color, 380, 5);
        this.juice.addShake(5.5, 220);
      },
      onHitJuice: (event) => {
        this.handleEnemyHitJuice(event);
      },
      onBlinkAfterimage: (fromPos, toPos) => {
        this.juice.spawnShockwave(fromPos.x, fromPos.y, 44, '#56cfe1', 220, 3);
        this.juice.spawnHitSparks(toPos.x, toPos.y, '#56cfe1', 8);
      },
      onDeath: (enemy) => {
        this.handleEnemyDeath(enemy);
      },
    };
  }

  private createMap(carryOver?: NgPlusCarryOver): Player {
    const layouts = {
      boundary: parseCsv(this.assets.getMapRaw('boundary')),
      grass: parseCsv(this.assets.getMapRaw('grass')),
      object: parseCsv(this.assets.getMapRaw('object')),
      entities: parseCsv(this.assets.getMapRaw('entities')),
    };

    const grassImages = this.assets.getFrames('grass');
    const objectImages = this.assets.getFrames('objects');

    let spawnedPlayer: Player | null = null;
    let playerSpawnTile = { col: 33, row: 21 };

    // 1. Boundary obstacles (invisible, obstacle-only)
    for (let rowIndex = 0; rowIndex < layouts.boundary.length; rowIndex++) {
      const row = layouts.boundary[rowIndex];
      for (let colIndex = 0; colIndex < row.length; colIndex++) {
        const col = row[colIndex];
        if (col === BOUNDARY_TILE_ID) {
          const x = colIndex * TILESIZE;
          const y = rowIndex * TILESIZE;
          const tile = new Tile(x, y, 'invisible');
          this.obstacleSprites.push(tile);
          if (rowIndex < MAP_ROWS && colIndex < MAP_COLS) {
            this.terrainGrid[rowIndex * MAP_COLS + colIndex] = 1;
          }
        }
      }
    }

    // 2. Grass tiles (random graphic from manifest.graphics['grass'], visible + obstacle + attackable)
    for (let rowIndex = 0; rowIndex < layouts.grass.length; rowIndex++) {
      const row = layouts.grass[rowIndex];
      for (let colIndex = 0; colIndex < row.length; colIndex++) {
        const col = row[colIndex];
        if (col !== EMPTY_TILE_ID) {
          const x = colIndex * TILESIZE;
          const y = rowIndex * TILESIZE;
          const randomGrassImage =
            grassImages[Math.floor(Math.random() * grassImages.length)];
          const tile = new Tile(x, y, 'grass', randomGrassImage);
          this.visibleSprites.push(tile);
          this.obstacleSprites.push(tile);
          this.attackableSprites.push(tile);
          if (rowIndex < MAP_ROWS && colIndex < MAP_COLS) {
            this.terrainGrid[rowIndex * MAP_COLS + colIndex] = 2;
          }
        }
      }
    }

    // 3. Object tiles (manifest.graphics['objects'][Number(col)], y - 64 anchor, visible + obstacle)
    for (let rowIndex = 0; rowIndex < layouts.object.length; rowIndex++) {
      const row = layouts.object[rowIndex];
      for (let colIndex = 0; colIndex < row.length; colIndex++) {
        const col = row[colIndex];
        if (col !== EMPTY_TILE_ID) {
          const objectId = Number(col);
          const objectImage = objectImages[objectId];
          if (!objectImage) {
            throw new Error(
              `Missing object graphic for ID "${col}" at row=${rowIndex}, col=${colIndex}`,
            );
          }
          const x = colIndex * TILESIZE;
          const y = rowIndex * TILESIZE;
          const tile = new Tile(x, y, 'object', objectImage, undefined, objectId);
          this.visibleSprites.push(tile);
          this.obstacleSprites.push(tile);
          if (rowIndex < MAP_ROWS && colIndex < MAP_COLS) {
            this.terrainGrid[rowIndex * MAP_COLS + colIndex] = 3;
          }
        }
      }
    }

    // 4. Entities: player ('394') and all 35 enemies ('390'..'393', ~20% deterministic Elites + 6 iconic CC0 species)
    let enemySpawnIndex = 0;
    let bambooCount = 0;
    let squidCount = 0;
    for (let rowIndex = 0; rowIndex < layouts.entities.length; rowIndex++) {
      const row = layouts.entities[rowIndex];
      for (let colIndex = 0; colIndex < row.length; colIndex++) {
        const col = row[colIndex];
        if (col === EMPTY_TILE_ID) {
          continue;
        }
        const x = colIndex * TILESIZE;
        const y = rowIndex * TILESIZE;

        if (col === ENTITY_IDS.player) {
          playerSpawnTile = { col: colIndex, row: rowIndex };
          spawnedPlayer = new Player(
            x,
            y,
            this.assets,
            this.input,
            this.obstacleSprites,
            {
              createAttack: (req) => this.createAttack(req),
              destroyAttack: () => this.destroyAttack(),
              createMagic: (style, strength, cost) =>
                this.createMagic(style, strength, cost),
              fireArrow: (req) => this.fireArrow(req),
              findStickyAimTarget: (origin, aimAngle, maxRange, maxConeRad) =>
                this.findStickyAimTarget(origin, aimAngle, maxRange, maxConeRad),
              onWeaponProgress: (progress) => {
                this.currentAttack?.setProgress(progress);
              },
              onDashStart: () => {
                this.juice.spawnDustPuff(
                  this.player.rect.centerX,
                  this.player.rect.bottom - 6,
                  6,
                );
                this.juice.spawnHitSparks(
                  this.player.rect.centerX,
                  this.player.rect.centerY + 12,
                  '#56cfe1',
                  6,
                );
              },
              onDashAfterimage: (image, rect) => {
                this.juice.spawnAfterimage(image, rect, '#56cfe1', 210);
              },
              onPerfectDodge: (pos) => {
                this.juice.triggerHitstop(65);
                this.juice.addShake(5, 180);
                this.juice.spawnShockwave(pos.x, pos.y, 76, '#ffd166', 260, 3);
                this.juice.spawnText(pos.x, pos.y - 34, 'DODGE!', 'crit');
                this.juice.spawnText(pos.x, pos.y - 14, '+15 MP', 'exp');
              },
              onChargeReady: (pos) => {
                this.juice.spawnShockwave(pos.x, pos.y, 58, '#ffd166', 240, 3);
                this.juice.spawnHitSparks(pos.x, pos.y, '#ffd166', 8);
              },
              onSpinRelease: (pos) => {
                this.juice.addShake(5, 190);
                this.juice.spawnShockwave(
                  pos.x,
                  pos.y,
                  SPIN_ATTACK_RADIUS + 14,
                  '#ffd166',
                  260,
                  4,
                );
              },
              onBowPowerFlash: (muzzlePos) => {
                this.juice.spawnShockwave(
                  muzzlePos.x,
                  muzzlePos.y,
                  36,
                  '#ffe066',
                  200,
                  3,
                );
                this.juice.spawnHitSparks(muzzlePos.x, muzzlePos.y, '#ffe066', 8);
              },
              onArrowEmpty: (pos) => {
                this.juice.addShake(2, 90);
                this.juice.spawnText(pos.x, pos.y - 32, 'NO ARROWS', 'status');
              },
            },
            this.audio,
          );

          if (carryOver) {
            spawnedPlayer.stats = { ...carryOver.stats };
            spawnedPlayer.upgradeCost = { ...carryOver.upgradeCost };
            spawnedPlayer.exp = carryOver.exp;
            spawnedPlayer.health = spawnedPlayer.stats.health;
            spawnedPlayer.energy = spawnedPlayer.stats.energy;
            spawnedPlayer.weaponIndex = carryOver.weaponIndex;
            spawnedPlayer.weapon = carryOver.weapon;
            spawnedPlayer.magicIndex = carryOver.magicIndex;
            spawnedPlayer.magic = carryOver.magic;
            for (const relic of carryOver.relics) {
              spawnedPlayer.addRelic(relic);
            }
          }

          this.visibleSprites.push(spawnedPlayer);
        } else {
          const monsterName = entityIdToMonsterName(col);
          if (!monsterName) {
            throw new Error(
              `Unknown entity ID "${col}" at row=${rowIndex}, col=${colIndex}`,
            );
          }
          const isElite = shouldEnemyBeElite(enemySpawnIndex, monsterName);
          enemySpawnIndex += 1;

          let visualSpecies: MonsterVisualSpecies;
          if (monsterName === 'bamboo') {
            visualSpecies = bambooCount % 2 === 0 ? 'cyclops' : 'skull';
            bambooCount += 1;
          } else if (monsterName === 'squid') {
            visualSpecies = squidCount % 2 === 0 ? 'eye' : 'dragon';
            squidCount += 1;
          } else if (monsterName === 'spirit') {
            visualSpecies = 'flame_mob';
          } else {
            visualSpecies = 'beast';
          }

          const enemy = new Enemy(
            monsterName,
            { x, y },
            this.assets,
            this.obstacleSprites,
            (amount, attackType, nowMs) =>
              this.damagePlayer(amount, attackType, nowMs),
            (amount) => this.addExp(amount),
            (pos, name) => this.triggerDeathParticles(pos, name),
            this.audio,
            this.createEnemyOptions(isElite, visualSpecies),
          );
          this.visibleSprites.push(enemy);
          this.attackableSprites.push(enemy);
          this.enemies.push(enemy);
        }
      }
    }

    if (!spawnedPlayer) {
      throw new Error(
        `Player spawn ID (${ENTITY_IDS.player}) not found in map_Entities.csv`,
      );
    }

    // 5. Interactive world objects (6 Treasure Chests, 3 Shrines, 2 Healing Fountains)
    const bundle = createWorldInteractables(
      layouts.boundary,
      layouts.object,
      layouts.grass,
      playerSpawnTile,
    );
    this.chests = bundle.chests;
    this.shrines = bundle.shrines;
    this.fountains = bundle.fountains;
    this.blockedSet = bundle.blockedSet;
    this.reachableSet = bundle.reachableSet;

    for (const chest of this.chests) {
      this.visibleSprites.push(chest);
    }
    for (const shrine of this.shrines) {
      this.visibleSprites.push(shrine);
    }
    for (const fountain of this.fountains) {
      this.visibleSprites.push(fountain);
    }

    return spawnedPlayer;
  }

  private getCombatTargets(): CombatTarget[] {
    const targets: CombatTarget[] = [];
    for (const enemy of this.enemies) {
      if (enemy.alive && enemy.health > 0) {
        targets.push(enemy);
      }
    }
    if (this.boss && this.boss.alive && this.boss.active && this.boss.health > 0) {
      targets.push(this.boss);
    }
    return targets;
  }

  private getUnownedRelics(): RelicId[] {
    return RELIC_ORDER.filter((id) => !this.player.hasRelic(id));
  }

  private grantRelic(relicId: RelicId, pos: Vec2): void {
    const def = RELIC_DEFINITIONS[relicId];
    const isNew = this.player.addRelic(relicId);
    if (isNew) {
      this.juice.spawnText(pos.x, pos.y - 26, def.name, 'crit');
      this.juice.showBanner(def.name, def.shortDesc, def.color, 2800);
    } else {
      // Duplicate relic converts into bonus EXP
      this.addExp(200);
      this.juice.spawnText(pos.x, pos.y - 24, '+200 EXP', 'exp');
    }
  }

  private handleEnemyHitJuice(event: EnemyHitEvent): void {
    const label = event.isCrit ? `${event.damage}!` : String(event.damage);
    const kind =
      event.source === 'burn' || event.source === 'poison'
        ? 'status'
        : event.isCrit
          ? 'crit'
          : 'damage';
    const sparkColor =
      event.source === 'burn'
        ? '#ff6b35'
        : event.source === 'poison'
          ? '#76ff7a'
          : event.isCrit
            ? '#ffd166'
            : '#ffffff';

    this.juice.spawnText(event.pos.x, event.pos.y - 24, label, kind);
    this.juice.spawnHitSparks(
      event.pos.x,
      event.pos.y,
      sparkColor,
      event.isCrit ? 12 : 6,
    );
  }

  private handleBossHitJuice(event: BossHitEvent): void {
    const label = event.isCrit ? `${event.damage}!` : String(event.damage);
    const kind =
      event.source === 'burn' || event.source === 'poison'
        ? 'status'
        : event.isCrit
          ? 'crit'
          : 'damage';
    this.juice.spawnText(event.pos.x, event.pos.y - 52, label, kind);
    this.juice.spawnHitSparks(
      event.pos.x,
      event.pos.y,
      event.isCrit ? '#ffd166' : '#ff9f1c',
      event.isCrit ? 14 : 7,
    );
  }

  private handleEnemyDeath(enemy: Enemy): void {
    this.kills += 1;
    this.juice.addShake(enemy.isElite ? 6 : 3.5, enemy.isElite ? 220 : 140);
    this.juice.spawnHitSparks(
      enemy.rect.centerX,
      enemy.rect.centerY,
      enemy.isElite ? '#ffd166' : '#ff9f43',
      enemy.isElite ? 16 : 10,
    );

    const effectiveExp = Math.round(
      enemy.exp * this.juice.getExpMultiplier(this.lastNowMs),
    );
    this.juice.spawnText(
      enemy.rect.centerX,
      enemy.rect.centerY - 36,
      `+${effectiveExp} EXP`,
      'exp',
    );

    // Vampire Fang passive heal on kill
    const healed = this.player.onEnemyKilled();
    if (healed > 0) {
      this.juice.spawnText(
        this.player.rect.centerX,
        this.player.rect.centerY - 32,
        `+${Math.round(healed)} HP`,
        'heal',
      );
    }

    // Loot pickups
    const drops = rollEnemyLootDrops(
      enemy.rect.center,
      enemy.isElite,
      this.getUnownedRelics(),
    );
    for (const drop of drops) {
      this.pickups.push(drop);
      this.visibleSprites.push(drop);
    }
  }

  private spawnBossMinion(requestedPos: Vec2): void {
    const col = Math.floor(requestedPos.x / TILESIZE);
    const row = Math.floor(requestedPos.y / TILESIZE);
    const safe = findNearestWalkableTile(
      col,
      row,
      this.blockedSet,
      MAP_COLS,
      MAP_ROWS,
      undefined,
      this.reachableSet,
    );
    const minionSpecies: MonsterVisualSpecies =
      this.bossMinions.length % 2 === 0 ? 'skull' : 'cyclops';
    const minion = new Enemy(
      'bamboo',
      { x: safe.x, y: safe.y },
      this.assets,
      this.obstacleSprites,
      (amount, attackType, nowMs) => this.damagePlayer(amount, attackType, nowMs),
      (amount) => this.addExp(amount),
      (pos, name) => this.triggerDeathParticles(pos, name),
      this.audio,
      this.createEnemyOptions(false, minionSpecies),
    );
    this.visibleSprites.push(minion);
    this.attackableSprites.push(minion);
    this.enemies.push(minion);
    this.bossMinions.push(minion);
    this.juice.spawnShockwave(
      minion.rect.centerX,
      minion.rect.centerY,
      54,
      '#ff6b35',
      260,
      3,
    );
  }

  private sampleBossFlowDirection(pos: Vec2): Vec2 | null {
    const targetCol = Math.max(
      0,
      Math.min(MAP_COLS - 1, Math.floor(this.player.rect.centerX / TILESIZE)),
    );
    const targetRow = Math.max(
      0,
      Math.min(MAP_ROWS - 1, Math.floor(this.player.rect.centerY / TILESIZE)),
    );

    if (this.bossCSpaceDirty || !this.bossCSpaceGrid) {
      this.bossCSpaceGrid = buildBossCSpaceGrid(
        MAP_COLS,
        MAP_ROWS,
        this.obstacleSprites,
      );
      this.bossCSpaceDirty = false;
      this.bossFlowField = null;
    }

    if (
      !this.bossFlowField ||
      this.bossFlowTargetCol !== targetCol ||
      this.bossFlowTargetRow !== targetRow
    ) {
      this.bossFlowField = computeFlowField(
        this.bossCSpaceGrid,
        MAP_COLS,
        MAP_ROWS,
        targetCol,
        targetRow,
        TILESIZE,
      );
      this.bossFlowTargetCol = targetCol;
      this.bossFlowTargetRow = targetRow;
    }

    return sampleFlowField(this.bossFlowField, pos);
  }

  /**
   * Smashes all alive destructible tree tiles (`objectId` 0..7) intersecting `(center, radius)`,
   * leaving stone pillars, boulders, and statues (`8..20`) untouched. Clears `terrainGrid`,
   * bursts wood splinters + leaves, prunes obstacles immediately, and invalidates the Flow Field.
   */
  public destroyTreesInRadius(center: Vec2, radius: number): number {
    if (radius <= 0) {
      return 0;
    }
    const radiusSq = radius * radius;
    let destroyed = 0;

    for (const obs of this.obstacleSprites) {
      if (!(obs instanceof Tile)) {
        continue;
      }
      if (!obs.alive || obs.spriteType !== 'object' || !obs.destructible) {
        continue;
      }

      const hb = obs.hitbox;
      const closestX = Math.max(hb.left, Math.min(center.x, hb.right));
      const closestY = Math.max(hb.top, Math.min(center.y, hb.bottom));
      const dx = center.x - closestX;
      const dy = center.y - closestY;
      if (dx * dx + dy * dy > radiusSq) {
        continue;
      }

      obs.alive = false;
      destroyed += 1;

      const tileCol = Math.floor(obs.rect.x / TILESIZE);
      const tileRow = Math.floor((obs.rect.y + TILESIZE) / TILESIZE);
      if (
        tileCol >= 0 &&
        tileCol < MAP_COLS &&
        tileRow >= 0 &&
        tileRow < MAP_ROWS
      ) {
        this.terrainGrid[tileRow * MAP_COLS + tileCol] = 0;
      }

      const fxX = hb.centerX;
      const fxY = hb.centerY;
      this.juice.spawnTreeSmash(fxX, fxY);
      const leafCount = 3 + (destroyed % 2);
      for (let i = 0; i < leafCount; i++) {
        this.animationPlayer.createGrassParticles(
          { x: fxX, y: fxY - 24 },
          (particle) => {
            this.visibleSprites.push(particle);
          },
        );
      }
    }

    if (destroyed > 0) {
      pruneDeadInPlace(this.obstacleSprites);
      this.bossCSpaceDirty = true;
      this.bossFlowField = null;
      this.juice.addShake(Math.min(7, 4.5 + destroyed * 0.35), 140);
    }

    return destroyed;
  }

  public awakenBoss(nowMs: number): void {
    if (this.boss && !this.boss.defeated) {
      return;
    }

    const spawnPos = resolveBossSpawnPosition(
      this.blockedSet,
      this.reachableSet,
      this.player.rect.center,
      MAP_COLS,
      MAP_ROWS,
    );
    this.destroyTreesInRadius(spawnPos, 210);

    const boss = new Boss(
      spawnPos,
      this.assets,
      this.obstacleSprites,
      (amount, attackType, t) => this.damagePlayer(amount, attackType, t),
      (amount) => this.addExp(amount),
      (pos, name) => this.triggerDeathParticles(pos, name),
      this.audio,
      {
        ngPlusLevel: this.ngPlusLevel,
        startActive: true,
        sampleFlowDirection: (pos) => this.sampleBossFlowDirection(pos),
        onDestroyTreesInRadius: (center, radius) =>
          this.destroyTreesInRadius(center, radius),
        onSpawnProjectile: (proj) => {
          this.projectiles.push(proj);
        },
        onShockwave: (pos, radius, _dmg, color) => {
          this.juice.spawnShockwave(pos.x, pos.y, radius, color, 460, 6);
          this.juice.addShake(8, 280);
        },
        onSummonMinion: (pos) => {
          this.spawnBossMinion(pos);
        },
        getActiveMinionCount: () =>
          this.bossMinions.filter((m) => m.alive).length,
        onPhaseChange: (phase, activeBoss) => {
          this.audio?.playBossRoar();
          this.juice.addShake(9, 400);
          this.juice.showBanner(
            activeBoss.name,
            `PHASE ${phase === 2 ? 'II' : 'I'} · ENRAGED!`,
            '#ff2a4b',
            3000,
          );
        },
        onHitJuice: (event) => {
          this.handleBossHitJuice(event);
        },
        onDefeated: (defeatedBoss) => {
          this.handleBossDefeated(defeatedBoss);
        },
      },
    );

    this.boss = boss;
    this.visibleSprites.push(boss);
    this.attackableSprites.push(boss);

    this.audio?.playBossRoar();
    this.juice.addShake(10, 500);
    this.juice.spawnShockwave(spawnPos.x, spawnPos.y, 240, '#ff4d2e', 560, 6);
    this.juice.showBanner(
      boss.name,
      'PHASE I · THE ANCIENT GUARDIAN AWAKENS!',
      '#ff4d2e',
      3400,
    );
    // Keep reference to nowMs for potential future timing hooks
    this.lastNowMs = nowMs;
  }

  public awakenFinalBoss(nowMs: number): void {
    if (this.finalBossAwakened && this.boss && !this.boss.defeated) {
      return;
    }

    const spawnPos = resolveBossSpawnPosition(
      this.blockedSet,
      this.reachableSet,
      this.player.rect.center,
      MAP_COLS,
      MAP_ROWS,
    );
    this.destroyTreesInRadius(spawnPos, 210);

    const finalBoss = new Boss(
      spawnPos,
      this.assets,
      this.obstacleSprites,
      (amount, attackType, t) => this.damagePlayer(amount, attackType, t),
      (amount) => this.addExp(amount),
      (pos, name) => this.triggerDeathParticles(pos, name),
      this.audio,
      {
        archetype: 'milk_frog',
        ngPlusLevel: this.ngPlusLevel,
        startActive: true,
        sampleFlowDirection: (pos) => this.sampleBossFlowDirection(pos),
        onDestroyTreesInRadius: (center, radius) =>
          this.destroyTreesInRadius(center, radius),
        onSpawnProjectile: (proj) => {
          this.projectiles.push(proj);
        },
        onShockwave: (pos, radius, _dmg, color) => {
          this.juice.spawnShockwave(pos.x, pos.y, radius, color, 460, 6);
          this.juice.addShake(8.5, 300);
        },
        onLeapLand: (pos, radius, color) => {
          this.juice.spawnLandingRing(pos.x, pos.y, radius, color);
          this.juice.addDirectionalKick(0, 8.5, 160);
        },
        onSummonMinion: (pos) => {
          this.spawnBossMinion(pos);
        },
        getActiveMinionCount: () =>
          this.bossMinions.filter((m) => m.alive).length,
        onPhaseChange: (phase, activeBoss) => {
          // Boss already fires playFrogRoar() & onShockwave() during checkPhaseTransition;
          // fall back to playBossRoar() only when playFrogRoar isn't wired on audio.
          if (!this.audio?.playFrogRoar) {
            this.audio?.playBossRoar();
          }

          if (phase === 3) {
            this.juice.triggerHitstop(85);
            this.juice.addShake(13, 520);
            this.juice.spawnHitSparks(
              activeBoss.rect.centerX,
              activeBoss.rect.centerY,
              '#ff453a',
              26,
            );
            this.juice.spawnImpactFlash(
              activeBoss.rect.centerX,
              activeBoss.rect.centerY,
              '#d92b3a',
              76,
              180,
            );
            this.juice.showBanner(
              'THE GREAT MILK FROG',
              'PHASE III · 红温',
              '#d92b3a',
              3400,
            );
          } else if (phase === 2) {
            this.juice.triggerHitstop(85);
            this.juice.addShake(9, 440);
            this.juice.spawnHitSparks(
              activeBoss.rect.centerX,
              activeBoss.rect.centerY,
              '#ffd166',
              20,
            );
            this.juice.showBanner(
              'THE GREAT MILK FROG',
              'PHASE II · 一字嘴',
              '#d99b26',
              3200,
            );
          }
        },
        onHitJuice: (event) => {
          this.handleBossHitJuice(event);
        },
        onDefeated: (defeatedBoss) => {
          this.handleBossDefeated(defeatedBoss);
        },
      },
    );

    this.boss = finalBoss;
    this.finalBossAwakened = true;
    this.visibleSprites.push(finalBoss);
    this.attackableSprites.push(finalBoss);

    if (this.audio?.playFrogRoar) {
      this.audio.playFrogRoar();
    } else {
      this.audio?.playBossRoar();
    }
    this.juice.addShake(11, 540);
    this.juice.spawnShockwave(spawnPos.x, spawnPos.y, 260, '#ffe066', 580, 6);
    this.juice.spawnImpactFlash(spawnPos.x, spawnPos.y, '#ffe066', 72, 180);
    this.juice.showBanner(
      'THE GREAT MILK FROG',
      'PHASE I · 唐笑',
      '#e8b339',
      3600,
    );
    this.lastNowMs = nowMs;
  }

  private buildRunStats(bossDefeated: boolean): RunStats {
    const partial = {
      elapsedMs: Math.round(this.runElapsedMs),
      kills: this.kills,
      maxCombo: this.juice.getMaxCombo(),
      chestsOpened: this.chestsOpened,
      shrinesActivated: this.shrinesActivated,
      bossDefeated,
      ngPlusLevel: this.ngPlusLevel,
    };
    const { score, rank } = computeRunRank(partial);
    return { ...partial, score, rank };
  }

  private handleBossDefeated(boss: Boss): void {
    this.kills += 1;

    if (boss.archetype !== 'milk_frog') {
      // Stage 1 Guardian vanquished -> Hero Rally + immediately awaken True Final Boss (The Great Milk Frog)!
      this.guardianDefeated = true;
      this.juice.addShake(10, 480);
      this.juice.spawnShockwave(
        boss.rect.centerX,
        boss.rect.centerY,
        260,
        '#ffd166',
        560,
        6,
      );
      this.juice.spawnHitSparks(
        boss.rect.centerX,
        boss.rect.centerY,
        '#ffd166',
        24,
      );

      // Hero Rally: restore +45% max HP, +50% max MP (clamped to max), and full quiver
      this.player.health = Math.min(
        this.player.stats.health,
        this.player.health + Math.round(this.player.stats.health * 0.45),
      );
      this.player.energy = Math.min(
        this.player.stats.energy,
        this.player.energy + Math.round(this.player.stats.energy * 0.5),
      );
      this.player.arrows = this.player.maxArrows;

      const heroPos = this.player.rect.center;
      this.juice.spawnShockwave(heroPos.x, heroPos.y, 120, '#52f28b', 360, 4);
      this.juice.spawnText(heroPos.x, heroPos.y - 44, 'HERO RALLY!', 'crit');
      this.juice.spawnText(heroPos.x, heroPos.y - 22, '+HP / +MP / FULL QUIVER', 'heal');

      this.awakenFinalBoss(this.lastNowMs);
      return;
    }

    // Stage 2 True Final Boss (The Great Milk Frog) vanquished -> Victory!
    this.bossDefeated = true;
    this.audio?.playVictory();
    this.juice.addShake(13, 640);
    this.juice.spawnShockwave(
      boss.rect.centerX,
      boss.rect.centerY,
      300,
      '#ffe066',
      680,
      6,
    );
    this.juice.spawnHitSparks(
      boss.rect.centerX,
      boss.rect.centerY,
      '#ffe066',
      32,
    );

    const stats = this.buildRunStats(true);
    this.lastRunStats = stats;
    this.bestRecord = saveBestRecord(stats);
    this.setMode('victory');
  }

  public findStickyAimTarget(
    origin: Vec2,
    aimAngle: number,
    maxRange: number,
    maxConeRad: number,
  ): Vec2 | null {
    const targets = this.getCombatTargets();
    let bestPos: Vec2 | null = null;
    let bestDist = Number.POSITIVE_INFINITY;

    for (const target of targets) {
      const dx = target.rect.centerX - origin.x;
      const dy = target.rect.centerY - origin.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= 4 || dist > maxRange) {
        continue;
      }
      const angleToTarget = Math.atan2(dy, dx);
      const diff = Math.abs(normalizeAngleDiff(angleToTarget, aimAngle));
      if (diff <= maxConeRad && dist < bestDist) {
        bestDist = dist;
        bestPos = target.rect.center;
      }
    }

    return bestPos;
  }

  private spawnCutImpact(pos: Vec2): void {
    if (this.cutImpactFrames.length === 0) {
      return;
    }
    const effect = new ParticleEffect(
      pos,
      this.cutImpactFrames,
      'particle',
      { x: 0, y: 0 },
      undefined,
      { additive: true, animationSpeed: 0.34 },
    );
    this.visibleSprites.push(effect);
  }

  private spawnSparkBurst(pos: Vec2, scale = 2): void {
    if (this.sparkBurstFrames.length === 0) {
      return;
    }
    const effect = new ParticleEffect(
      pos,
      this.sparkBurstFrames,
      'particle',
      { x: 0, y: 0 },
      undefined,
      { additive: true, scale, animationSpeed: 0.32 },
    );
    this.visibleSprites.push(effect);
  }

  public fireArrow(request: ArrowFireRequest): void {
    const arrowSprite = this.assets.getCombatSprite(
      request.tier === 'power' ? 'arrow_gold' : 'arrow',
    );
    const arrow = createPlayerArrow(
      request.origin,
      request.angle,
      request.speed,
      request.damage,
      request.tier,
      arrowSprite,
      0,
    );
    this.projectiles.push(arrow);

    const isPower = request.tier === 'power';
    const cos = Math.cos(request.angle);
    const sin = Math.sin(request.angle);
    if (isPower) {
      this.audio?.playPowerShot();
      this.juice.addShake(4.5, 140);
      this.juice.addDirectionalKick(-cos * 5, -sin * 5, 100);
      this.juice.spawnImpactFlash(
        request.origin.x,
        request.origin.y,
        '#ffe066',
        34,
        100,
      );
      this.juice.spawnDirectionalSparks(
        request.origin.x,
        request.origin.y,
        request.angle,
        '#ffe066',
        10,
      );
      this.juice.spawnShockwave(
        request.origin.x,
        request.origin.y,
        44,
        '#ffe066',
        210,
        3,
      );
      this.juice.spawnDustPuff(
        this.player.rect.centerX,
        this.player.rect.bottom - 6,
        4,
      );
    } else {
      this.audio?.playBowRelease();
      this.juice.addShake(1.8, 70);
      this.juice.addDirectionalKick(-cos * 2.2, -sin * 2.2, 70);
      this.juice.spawnDirectionalSparks(
        request.origin.x,
        request.origin.y,
        request.angle,
        '#fffaf0',
        5,
      );
    }
  }

  public createAttack(request?: WeaponAttackRequest): void {
    this.destroyAttack();
    const weapon = new Weapon(this.player, this.assets, request);
    this.currentAttack = weapon;
    this.visibleSprites.push(weapon);
    this.attackSprites.push(weapon);
    // Grounded lunge / spin dust cloud under feet
    this.juice.spawnDustPuff(
      this.player.rect.centerX,
      this.player.rect.bottom - 6,
      request?.isSpinAttack ? 7 : 4,
    );
  }

  public destroyAttack(): void {
    if (this.currentAttack) {
      const finished = this.currentAttack;
      // Only spawn procedural after-trail if authentic CC0 slash sheet wasn't rendered
      if (!finished.isSpinAttack && !finished.hasAuthenticSlashSheet()) {
        const pivot = finished.getPivot();
        this.juice.spawnAngledSlashArc(
          pivot.x,
          pivot.y,
          finished.startAngle,
          finished.endAngle,
          '#fffaf0',
          finished.sweepRadius - 6,
          90,
          finished.sweepDir,
        );
      }
      finished.alive = false;
      removeFromArray(this.visibleSprites, finished);
      removeFromArray(this.attackSprites, finished);
      this.currentAttack = null;
    }
  }

  public createMagic(style: MagicName, strength: number, cost: number): void {
    const nowMs = this.lastNowMs;

    if (style === 'heal') {
      const cast = this.magicPlayer.heal(
        this.player,
        strength,
        cost,
        (particle) => {
          this.visibleSprites.push(particle);
        },
        (center) => {
          this.juice.spawnImpactFlash(center.x, center.y, '#52f28b', 42, 120);
          this.juice.spawnShockwave(
            center.x,
            center.y,
            HEAL_KNOCKBACK_RADIUS,
            '#52f28b',
            380,
            4,
          );
          this.juice.spawnText(
            center.x,
            center.y - 36,
            `+${Math.round(strength)} HP`,
            'heal',
          );
          // Gentle obstacle-safe protective pushback on nearby enemies
          for (const enemy of this.enemies) {
            if (!enemy.alive) continue;
            const dx = enemy.rect.centerX - center.x;
            const dy = enemy.rect.centerY - center.y;
            const dist = Math.hypot(dx, dy);
            if (dist > 0 && dist <= HEAL_KNOCKBACK_RADIUS) {
              moveAndCollideX(enemy.hitbox, (dx / dist) * 28, this.obstacleSprites);
              moveAndCollideY(enemy.hitbox, (dy / dist) * 28, this.obstacleSprites);
              enemy.rect.center = enemy.hitbox.center;
            }
          }
        },
      );
      if (cast) {
        this.juice.addShake(2.5, 110);
      }
      return;
    }

    if (style === 'flame') {
      const spawned = this.magicPlayer.flame(this.player, cost, (particle) => {
        this.visibleSprites.push(particle);
        this.attackSprites.push(particle);
      });
      if (spawned.length > 0) {
        this.juice.addShake(3.5, 140);
      }
      return;
    }

    if (style === 'frost') {
      const targets = this.getCombatTargets();
      const result = this.magicPlayer.frost(
        this.player,
        cost,
        targets,
        (particle) => {
          this.visibleSprites.push(particle);
        },
        (center, radius) => {
          this.juice.spawnImpactFlash(center.x, center.y, '#6fffe9', 48, 125);
          this.juice.spawnShockwave(center.x, center.y, radius, '#6fffe9', 420, 5);
          this.juice.addShake(4.5, 170);
        },
      );
      if (result.cast) {
        for (const target of result.hitTargets) {
          const hit = target.takeDirectDamage(
            strength,
            this.player.rect.center,
            nowMs,
            {
              ignoreInvulnerability: true,
              freezeMs: result.freezeDurationMs,
              knockbackScale: 0.7,
              source: 'magic',
            },
          );
          if (hit) {
            this.juice.registerHit(nowMs);
            this.juice.spawnText(
              target.rect.centerX,
              target.rect.centerY - 42,
              'FROZEN!',
              'status',
            );
          }
        }
      }
      return;
    }

    if (style === 'thunder') {
      const targets = this.getCombatTargets();
      const result = this.magicPlayer.thunder(
        this.player,
        cost,
        targets,
        (particle) => {
          this.visibleSprites.push(particle);
        },
        (points) => {
          this.juice.spawnLightningChain(points, '#9ef0ff', 300);
          for (let i = 1; i < points.length; i++) {
            this.juice.spawnImpactFlash(
              points[i].x,
              points[i].y,
              '#9ef0ff',
              36,
              110,
            );
          }
          this.juice.addShake(5.5, 200);
        },
      );
      if (result.cast) {
        for (const target of result.hitTargets) {
          const hit = target.takeDirectDamage(
            strength,
            this.player.rect.center,
            nowMs,
            {
              ignoreInvulnerability: true,
              stunMs: 260,
              knockbackScale: 0.85,
              isCrit: true,
              source: 'magic',
            },
          );
          if (hit) {
            this.juice.registerHit(nowMs);
          }
        }
      }
    }
  }

  private openChest(chest: TreasureChest): void {
    const reward = chest.open();
    if (!reward) {
      return;
    }

    this.chestsOpened += 1;
    this.audio?.playChest();
    this.addExp(reward.exp);

    this.juice.addShake(4, 160);
    this.juice.spawnShockwave(
      chest.rect.centerX,
      chest.rect.centerY,
      88,
      '#ffd166',
      380,
      4,
    );
    this.juice.spawnHitSparks(
      chest.rect.centerX,
      chest.rect.centerY,
      '#ffd166',
      16,
    );
    this.juice.spawnText(
      chest.rect.centerX,
      chest.rect.centerY - 44,
      `+${reward.exp} EXP`,
      'exp',
    );
    this.grantRelic(reward.relicId, chest.rect.center);
  }

  private activateShrine(shrine: RelicShrine, nowMs: number): void {
    if (!shrine.activate()) {
      return;
    }

    this.shrinesActivated += 1;
    this.audio?.playShrine();

    // Permanent +10% max HP & MP boost (capped at PLAYER_MAX_STATS) + restoration burst
    this.player.stats.health = Math.min(
      PLAYER_MAX_STATS.health,
      Math.round(this.player.stats.health * 1.1),
    );
    this.player.stats.energy = Math.min(
      PLAYER_MAX_STATS.energy,
      Math.round(this.player.stats.energy * 1.1),
    );
    this.player.health = Math.min(
      this.player.stats.health,
      this.player.health + Math.round(this.player.stats.health * 0.25),
    );
    this.player.energy = Math.min(
      this.player.stats.energy,
      this.player.energy + Math.round(this.player.stats.energy * 0.35),
    );

    this.juice.addShake(6, 260);
    this.juice.spawnShockwave(
      shrine.rect.centerX,
      shrine.rect.centerY,
      130,
      '#56cfe1',
      460,
      5,
    );
    this.juice.spawnHitSparks(
      shrine.rect.centerX,
      shrine.rect.centerY - 12,
      '#ffd166',
      18,
    );
    this.juice.spawnText(
      shrine.rect.centerX,
      shrine.rect.centerY - 36,
      '+10% MAX HP/MP',
      'heal',
    );

    if (areAllShrinesActivated(this.shrines)) {
      this.awakenBoss(nowMs);
    } else {
      this.juice.showBanner(
        shrine.name,
        `SHRINES ${this.shrinesActivated}/${TOTAL_SHRINES} · +10% MAX HP & MP`,
        '#56cfe1',
        2600,
      );
    }
  }

  private isCombatActiveNear(pos: Vec2): boolean {
    if (this.player.attacking) {
      return true;
    }
    if (this.boss && this.boss.alive && this.boss.active) {
      const bossDist = Math.hypot(
        this.boss.rect.centerX - pos.x,
        this.boss.rect.centerY - pos.y,
      );
      if (bossDist <= 260) {
        return true;
      }
    }
    for (const enemy of this.enemies) {
      if (!enemy.alive || enemy.status === 'idle') {
        continue;
      }
      const dist = Math.hypot(
        enemy.rect.centerX - pos.x,
        enemy.rect.centerY - pos.y,
      );
      if (dist <= 170) {
        return true;
      }
    }
    return false;
  }

  private updateWorldInteractables(nowMs: number): void {
    const playerCenter = this.player.rect.center;
    let closestChest: TreasureChest | null = null;
    let closestShrine: RelicShrine | null = null;

    // 1. Healing Fountains
    let healedByFountain = false;
    for (const fountain of this.fountains) {
      if (fountain.isPlayerInRange(playerCenter)) {
        const res = fountain.applyHealing(this.player, FIXED_DT);
        if (res.healedHp > 0.01 || res.restoredMp > 0.01) {
          healedByFountain = true;
        }
      }
    }
    if (healedByFountain) {
      this.fountainPopupAccumMs += FIXED_DT;
      if (this.fountainPopupAccumMs >= FOUNTAIN_POPUP_INTERVAL_MS) {
        this.fountainPopupAccumMs = 0;
        this.juice.spawnText(
          playerCenter.x,
          playerCenter.y - 34,
          '+HP / +MP',
          'heal',
        );
        this.juice.spawnHitSparks(playerCenter.x, playerCenter.y, '#48f5c7', 5);
      }
    } else {
      this.fountainPopupAccumMs = FOUNTAIN_POPUP_INTERVAL_MS * 0.5;
    }

    // 2. Treasure Chests proximity (suppress visual pill during active nearby combat; F still works)
    for (const chest of this.chests) {
      const nearby = chest.canInteract(this.player.rect);
      chest.playerNearby = nearby;
      chest.suppressPrompt =
        nearby && this.isCombatActiveNear(chest.rect.center);
      if (nearby && !closestChest) {
        closestChest = chest;
      }
    }

    // 3. Ancient Relic Shrines proximity (F, attack, or stepping onto crystal activates!)
    for (const shrine of this.shrines) {
      const nearby = shrine.canInteract(this.player.rect);
      shrine.playerNearby = nearby;
      shrine.suppressPrompt =
        nearby && this.isCombatActiveNear(shrine.rect.center);
      if (nearby && !shrine.activated) {
        const dist = Math.hypot(
          playerCenter.x - shrine.rect.centerX,
          playerCenter.y - shrine.rect.centerY,
        );
        if (dist <= 44) {
          this.activateShrine(shrine, nowMs);
          continue;
        }
        if (!closestShrine) {
          closestShrine = shrine;
        }
      }
    }

    this.nearbyInteractLabel = closestChest
      ? 'OPEN CHEST'
      : closestShrine
        ? 'ACTIVATE'
        : null;

    if (this.input.wasInteractPressed()) {
      if (closestChest) {
        this.openChest(closestChest);
      } else if (closestShrine) {
        this.activateShrine(closestShrine, nowMs);
      }
    }
  }

  private collectPickup(pickup: LootPickup): void {
    this.audio?.playPickup();
    const pos = this.player.rect.center;

    switch (pickup.kind) {
      case 'heart': {
        this.player.health = Math.min(
          this.player.stats.health,
          this.player.health + pickup.value,
        );
        this.juice.spawnText(pos.x, pos.y - 26, `+${pickup.value} HP`, 'heal');
        break;
      }
      case 'mana': {
        this.player.energy = Math.min(
          this.player.stats.energy,
          this.player.energy + pickup.value,
        );
        this.juice.spawnText(pos.x, pos.y - 26, `+${pickup.value} MP`, 'exp');
        break;
      }
      case 'gem': {
        const gained = this.addExp(pickup.value);
        this.juice.spawnText(pos.x, pos.y - 26, `+${gained} EXP`, 'exp');
        break;
      }
      case 'frenzy': {
        this.player.activateFrenzy(pickup.value);
        this.juice.spawnShockwave(pos.x, pos.y, 92, '#ff6b35', 340, 4);
        this.juice.spawnText(pos.x, pos.y - 34, 'FRENZY!', 'crit');
        break;
      }
      case 'relic': {
        const id = pickup.relicId ?? this.getUnownedRelics()[0] ?? RELIC_ORDER[0];
        this.grantRelic(id, pos);
        break;
      }
    }
  }

  private updatePickups(): void {
    const playerCenter = this.player.rect.center;
    for (const pickup of this.pickups) {
      if (!pickup.alive) {
        continue;
      }
      if (pickup.updatePickup(playerCenter, FIXED_DT)) {
        this.collectPickup(pickup);
      }
    }
  }

  private cutGrassTile(grass: Tile): void {
    const leafPos: Vec2 = {
      x: grass.rect.centerX,
      y: grass.rect.centerY - GRASS_LEAF_Y_OFFSET,
    };
    const leafCount =
      Math.floor(Math.random() * (GRASS_LEAF_MAX - GRASS_LEAF_MIN + 1)) +
      GRASS_LEAF_MIN;
    for (let i = 0; i < leafCount; i++) {
      this.animationPlayer.createGrassParticles(leafPos, (particle) => {
        this.visibleSprites.push(particle);
      });
    }

    const gCol = Math.floor(grass.rect.x / TILESIZE);
    const gRow = Math.floor(grass.rect.y / TILESIZE);
    if (gCol >= 0 && gCol < MAP_COLS && gRow >= 0 && gRow < MAP_ROWS) {
      this.terrainGrid[gRow * MAP_COLS + gCol] = 0;
    }

    const grassDrop = rollGrassLootDrop(grass.rect.center);
    if (grassDrop) {
      this.pickups.push(grassDrop);
      this.visibleSprites.push(grassDrop);
    }

    grass.alive = false;
  }

  private updateProjectiles(nowMs: number): void {
    const combatTargets = this.getCombatTargets();

    for (const proj of this.projectiles) {
      if (!proj.alive) {
        continue;
      }
      proj.update(FIXED_DT, this.obstacleSprites);
      if (!proj.alive) {
        continue;
      }

      if (proj.owner === 'enemy') {
        if (proj.rect.intersects(this.player.hitbox)) {
          if (this.player.tryPerfectDodge(nowMs)) {
            proj.alive = false;
          } else {
            this.damagePlayer(
              proj.damage,
              proj.kind === 'orb' ? 'thunder' : 'slash',
              nowMs,
            );
            proj.alive = false;
          }
        }
      } else {
        // Player arrows slice cleanly through grass tiles!
        if (proj.cutsGrass) {
          for (const targetSprite of this.attackableSprites) {
            if (
              targetSprite.alive &&
              targetSprite.spriteType === 'grass' &&
              proj.rect.intersects(targetSprite.rect)
            ) {
              this.cutGrassTile(targetSprite);
            }
          }
        }

        const isArrow =
          proj.kind === 'arrow' || proj.kind === 'power_arrow';
        const isPowerArrow = proj.kind === 'power_arrow';

        // Player-owned arrows, piercing Power Shots, and parried golden projectiles damage enemies/boss!
        for (const target of combatTargets) {
          if (!proj.alive) {
            break;
          }
          if (proj.applyHitToTarget(target, nowMs)) {
            const projAngle = Math.atan2(proj.vel.y, proj.vel.x);
            if (isArrow) {
              this.spawnCutImpact(target.rect.center);
              if (isPowerArrow) {
                this.audio?.playCrit();
                this.juice.triggerHitstop(42);
                this.juice.addShake(5.5, 170);
                this.juice.addDirectionalKick(
                  Math.cos(projAngle) * 6.5,
                  Math.sin(projAngle) * 6.5,
                  120,
                );
                this.juice.spawnImpactFlash(
                  proj.pos.x,
                  proj.pos.y,
                  '#ffe066',
                  40,
                  110,
                );
                this.juice.spawnDirectionalSparks(
                  proj.pos.x,
                  proj.pos.y,
                  projAngle,
                  '#ffe066',
                  14,
                );
              } else {
                this.audio?.playArrowHit();
                this.juice.triggerHitstop(18);
                this.juice.addShake(2.5, 85);
                this.juice.addDirectionalKick(
                  Math.cos(projAngle) * 3.2,
                  Math.sin(projAngle) * 3.2,
                  80,
                );
                this.juice.spawnImpactFlash(
                  proj.pos.x,
                  proj.pos.y,
                  '#fffaf0',
                  26,
                  85,
                );
                this.juice.spawnDirectionalSparks(
                  proj.pos.x,
                  proj.pos.y,
                  projAngle,
                  '#fffaf0',
                  9,
                );
              }

              if (this.player.hasRelic('flame_ring') && target.alive) {
                target.applyBurn(2600, 6);
              }

              const combo = this.juice.registerHit(nowMs);
              if (
                this.player.hasRelic('thunder_charm') &&
                combo > 0 &&
                combo % 5 === 0 &&
                target.alive
              ) {
                this.triggerThunderCharmStrike(target, nowMs);
              }

              if (!proj.piercing) {
                break;
              }
            } else {
              // Parried golden projectile
              this.audio?.playCrit();
              this.juice.triggerHitstop(55);
              this.juice.addShake(7, 220);
              this.juice.addDirectionalKick(
                Math.cos(projAngle) * 7,
                Math.sin(projAngle) * 7,
                130,
              );
              this.juice.spawnImpactFlash(
                proj.pos.x,
                proj.pos.y,
                '#ffe066',
                44,
                125,
              );
              this.juice.spawnDirectionalSparks(
                proj.pos.x,
                proj.pos.y,
                projAngle,
                '#ffe066',
                14,
              );
              this.juice.registerHit(nowMs);
              break;
            }
          }
        }
      }
    }
  }

  private triggerThunderCharmStrike(
    target: CombatTarget,
    nowMs: number,
  ): void {
    const strikeDamage = this.player.stats.magic + 18;
    const pos = target.rect.center;
    this.audio?.playThunder();
    this.animationPlayer.createThunderStrike(pos, (p) => {
      this.visibleSprites.push(p);
    });
    this.juice.spawnImpactFlash(pos.x, pos.y, '#ffd166', 38, 115);
    this.juice.spawnLightningChain(
      [{ x: pos.x, y: pos.y - 220 }, pos],
      '#ffd166',
      280,
    );
    this.juice.spawnText(pos.x, pos.y - 46, 'THUNDER!', 'crit');
    target.takeDirectDamage(strikeDamage, this.player.rect.center, nowMs, {
      ignoreInvulnerability: true,
      stunMs: 280,
      isCrit: true,
      source: 'magic',
    });
  }

  public playerAttackLogic(nowMs: number): void {
    if (this.attackSprites.length === 0) {
      return;
    }

    for (const attackSprite of this.attackSprites) {
      if (!attackSprite.alive) {
        continue;
      }

      const isWeapon = attackSprite instanceof Weapon;
      const intersectsTarget = (targetRect: Tile['rect']): boolean =>
        isWeapon
          ? attackSprite.intersectsRect(targetRect)
          : attackSprite.rect.intersects(targetRect);

      // 1. Weapon Parry against incoming enemy projectiles (exact swept-arc hitspheres!)
      if (isWeapon) {
        for (const proj of this.projectiles) {
          if (
            proj.tryParry(
              (r) => attackSprite.intersectsRect(r),
              this.player.rect.center,
            )
          ) {
            const parryAngle = Math.atan2(proj.vel.y, proj.vel.x);
            this.audio?.playParry();
            this.juice.triggerHitstop(55);
            this.juice.addShake(6, 200);
            this.juice.addDirectionalKick(
              Math.cos(parryAngle) * 6,
              Math.sin(parryAngle) * 6,
              120,
            );
            this.juice.spawnImpactFlash(
              proj.pos.x,
              proj.pos.y,
              '#ffe066',
              44,
              125,
            );
            this.spawnSparkBurst(proj.pos, 2);
            this.juice.spawnShockwave(proj.pos.x, proj.pos.y, 64, '#ffe066', 240, 3);
            this.juice.spawnDirectionalSparks(
              proj.pos.x,
              proj.pos.y,
              parryAngle,
              '#ffe066',
              14,
            );
            this.juice.spawnText(proj.pos.x, proj.pos.y - 20, 'PARRY!', 'crit');
            this.juice.registerHit(nowMs);
          }
        }

        // Striking chests / shrines also opens or activates them!
        for (const chest of this.chests) {
          if (!chest.opened && attackSprite.intersectsRect(chest.rect)) {
            this.openChest(chest);
          }
        }
        for (const shrine of this.shrines) {
          if (!shrine.activated && attackSprite.intersectsRect(shrine.rect)) {
            this.activateShrine(shrine, nowMs);
          }
        }
      }

      // 2. Attackable targets (grass, enemies, boss)
      for (const targetSprite of this.attackableSprites) {
        if (!targetSprite.alive) {
          continue;
        }
        if (!intersectsTarget(targetSprite.rect)) {
          continue;
        }

        if (targetSprite.spriteType === 'grass') {
          this.cutGrassTile(targetSprite);
        } else if (targetSprite instanceof Enemy || targetSprite instanceof Boss) {
          if (isWeapon) {
            if (attackSprite.hitTargets.has(targetSprite)) {
              continue;
            }
            const trait = attackSprite.trait;
            const baseDamage = this.player.getEffectiveWeaponDamage(
              attackSprite.damageMultiplier,
            );
            const critChance =
              trait.critChance +
              this.juice.getCritBonus(nowMs) +
              (this.player.hasRelic('crit_emblem') ? 0.2 : 0);
            const wasEmpowered = this.player.empoweredCrit;
            const isCrit = wasEmpowered || Math.random() < critChance;
            const finalDamage = isCrit
              ? Math.round(baseDamage * (wasEmpowered ? 2.0 : 1.65))
              : baseDamage;

            const applied = targetSprite.takeDirectDamage(
              finalDamage,
              this.player.rect.center,
              nowMs,
              {
                knockbackScale: trait.knockbackScale,
                isCrit,
                source: 'weapon',
                burnMs: this.player.hasRelic('flame_ring') ? 2600 : undefined,
                poisonMs: trait.poisonDamage > 0 ? 3000 : undefined,
                poisonDamage: trait.poisonDamage,
                stunMs: trait.cleaveRadius > 0 ? 220 : undefined,
              },
            );

            if (applied) {
              attackSprite.hitTargets.add(targetSprite);
              const hitPos = targetSprite.rect.center;
              const strikeAngle = attackSprite.isSpinAttack
                ? Math.atan2(
                    hitPos.y - this.player.rect.centerY,
                    hitPos.x - this.player.rect.centerX,
                  )
                : attackSprite.aimAngle;
              this.spawnCutImpact(hitPos);
              this.juice.spawnImpactFlash(
                hitPos.x,
                hitPos.y,
                isCrit ? '#ffe066' : '#fffaf0',
                isCrit ? 38 : 26,
                isCrit ? 110 : 85,
              );
              this.juice.spawnDirectionalSparks(
                hitPos.x,
                hitPos.y,
                strikeAngle,
                isCrit ? '#ffe066' : '#fffaf0',
                isCrit ? 12 : 8,
              );
              this.juice.addDirectionalKick(
                Math.cos(strikeAngle) * (isCrit ? 6 : 3.5),
                Math.sin(strikeAngle) * (isCrit ? 6 : 3.5),
                isCrit ? 120 : 85,
              );
              if (wasEmpowered) {
                this.player.empoweredCrit = false;
              }
              // Sword -> Bow Synergy Loop: every Sword strike refills +2 arrows!
              const refilled = this.player.refillArrows(BOW_SWORD_HIT_REFILL);
              if (refilled > 0) {
                this.juice.spawnText(
                  this.player.rect.centerX,
                  this.player.rect.centerY - 38,
                  `+${refilled} ARROWS`,
                  'exp',
                );
              }
              if (isCrit) {
                this.audio?.playCrit();
                this.juice.triggerHitstop(45);
                this.juice.addShake(5, 160);
                if (trait.manaOnCrit > 0) {
                  this.player.energy = Math.min(
                    this.player.stats.energy,
                    this.player.energy + trait.manaOnCrit,
                  );
                  this.juice.spawnText(
                    this.player.rect.centerX,
                    this.player.rect.centerY - 26,
                    `+${trait.manaOnCrit} MP`,
                    'exp',
                  );
                }
              } else {
                this.juice.triggerHitstop(22);
                this.juice.addShake(2.5, 90);
              }

              const combo = this.juice.registerHit(nowMs);
              if (
                this.player.hasRelic('thunder_charm') &&
                combo > 0 &&
                combo % 5 === 0 &&
                targetSprite.alive
              ) {
                this.triggerThunderCharmStrike(targetSprite, nowMs);
              }
            }
          } else {
            // Flame magic particle hit -> magic damage + burn DOT
            const isFlame =
              attackSprite instanceof ParticleEffect &&
              attackSprite.magicElement === 'flame';
            const magicDmg = this.player.getFullMagicDamage(
              isFlame ? 'flame' : this.player.magic,
            );
            const applied = targetSprite.takeDirectDamage(
              magicDmg,
              attackSprite.rect.center,
              nowMs,
              {
                source: 'magic',
                burnMs: isFlame ? 2600 : undefined,
                burnDamage: 7,
              },
            );
            if (applied) {
              this.juice.registerHit(nowMs);
            }
          }
        }
      }
    }
  }

  public damagePlayer(
    amount: number,
    attackType: MonsterAttackType,
    nowMs: number,
  ): void {
    const damaged = this.player.takeDamage(amount, nowMs);
    if (!damaged) {
      return;
    }

    this.juice.resetCombo();
    this.juice.addShake(6, 200);
    this.juice.spawnText(
      this.player.rect.centerX,
      this.player.rect.centerY - 26,
      `-${Math.round(amount)}`,
      'status',
    );
    this.animationPlayer.createParticles(
      attackType,
      this.player.rect.center,
      (particle) => {
        this.visibleSprites.push(particle);
      },
    );
  }

  public triggerDeathParticles(pos: Vec2, monsterName: MonsterName): void {
    this.animationPlayer.createParticles(monsterName, pos, (particle) => {
      this.visibleSprites.push(particle);
    });

    if (monsterName === 'raccoon') {
      // Beast & Demon Cyclops Boss: fiery orange smoke + additive nova starburst + spark burst + warm flash
      this.animationPlayer.createParticles(
        'spirit',
        pos,
        (particle) => {
          this.visibleSprites.push(particle);
        },
        'particle',
        undefined,
        { additive: true, scale: 2, animationSpeed: 0.22 },
      );
      this.spawnSparkBurst(pos, 3);
      this.juice.spawnImpactFlash(pos.x, pos.y, '#ff9f43', 64, 150);
    } else {
      this.juice.spawnImpactFlash(pos.x, pos.y, '#fff3b0', 26, 90);
    }
  }

  public addExp(amount: number): number {
    const mult = this.juice.getExpMultiplier(this.lastNowMs);
    const total = Math.round(amount * mult);
    this.player.exp += total;
    return total;
  }

  public toggleMenu(): void {
    if (this.mode !== 'playing' && this.mode !== 'paused') {
      return;
    }
    this.showHelp = false;
    this.setMode(this.mode === 'paused' ? 'playing' : 'paused');
  }

  private revealFogAround(worldPos: Vec2): void {
    const centerCol = Math.floor(worldPos.x / TILESIZE);
    const centerRow = Math.floor(worldPos.y / TILESIZE);
    const r = FOG_REVEAL_RADIUS_TILES;
    const rSq = r * r;

    const minR = Math.max(0, centerRow - r);
    const maxR = Math.min(MAP_ROWS - 1, centerRow + r);
    const minC = Math.max(0, centerCol - r);
    const maxC = Math.min(MAP_COLS - 1, centerCol + r);

    for (let row = minR; row <= maxR; row++) {
      const dr = row - centerRow;
      const rowOffset = row * MAP_COLS;
      for (let col = minC; col <= maxC; col++) {
        const dc = col - centerCol;
        if (dc * dc + dr * dr <= rSq) {
          this.exploredGrid[rowOffset + col] = 1;
        }
      }
    }
  }

  private collectLightSources(): LightSource[] {
    const lights: LightSource[] = [
      {
        x: this.player.rect.centerX,
        y: this.player.rect.centerY,
        radius: 175,
        color: '#ffe5b4',
        intensity: 0.78,
      },
    ];

    for (const shrine of this.shrines) {
      lights.push(shrine.getLightSource());
    }
    for (const fountain of this.fountains) {
      lights.push(fountain.getLightSource());
    }
    for (const chest of this.chests) {
      const light = chest.getLightSource();
      if (light) lights.push(light);
    }
    for (const proj of this.projectiles) {
      if (proj.alive) {
        lights.push(proj.getLightSource());
      }
    }
    for (const pickup of this.pickups) {
      if (pickup.alive) {
        const light = pickup.getLightSource();
        if (light) lights.push(light);
      }
    }
    for (const attack of this.attackSprites) {
      if (attack.alive && attack.spriteType === 'magic') {
        lights.push({
          x: attack.rect.centerX,
          y: attack.rect.centerY,
          radius: 115,
          color: '#ff8c42',
          intensity: 0.6,
        });
      }
    }
    if (this.boss && this.boss.alive && this.boss.active) {
      const isMilkFrog = this.boss.archetype === 'milk_frog';
      if (isMilkFrog) {
        const phase = this.boss.phase;
        lights.push({
          x: this.boss.rect.centerX,
          y: this.boss.rect.centerY,
          radius: phase === 3 ? 285 : phase === 2 ? 245 : 230,
          color:
            phase === 3 ? '#ff382e' : phase === 2 ? '#ffaa33' : '#ffe066',
          intensity: phase === 3 ? 0.9 : phase === 2 ? 0.8 : 0.74,
        });
      } else {
        lights.push({
          x: this.boss.rect.centerX,
          y: this.boss.rect.centerY,
          radius: 215,
          color: this.boss.phase === 2 ? '#ff2a4b' : '#ffd166',
          intensity: 0.7,
        });
      }
    }

    return lights;
  }

  private buildMinimapData(): MinimapData {
    const markers: MinimapMarker[] = [];

    for (const fountain of this.fountains) {
      markers.push({
        x: fountain.rect.centerX,
        y: fountain.rect.centerY,
        kind: 'fountain',
      });
    }
    for (const chest of this.chests) {
      if (!chest.opened) {
        markers.push({
          x: chest.rect.centerX,
          y: chest.rect.centerY,
          kind: 'chest',
        });
      }
    }
    for (const shrine of this.shrines) {
      if (!shrine.activated) {
        markers.push({
          x: shrine.rect.centerX,
          y: shrine.rect.centerY,
          kind: 'shrine',
        });
      }
    }
    for (const enemy of this.enemies) {
      if (enemy.alive) {
        markers.push({
          x: enemy.rect.centerX,
          y: enemy.rect.centerY,
          kind: enemy.isElite ? 'elite' : 'enemy',
        });
      }
    }

    // Draw player on top of regular/elite enemies so the player dot is always clearly readable
    markers.push({
      x: this.player.rect.centerX,
      y: this.player.rect.centerY,
      kind: 'player',
    });

    if (this.boss && this.boss.alive && this.boss.active) {
      markers.push({
        x: this.boss.rect.centerX,
        y: this.boss.rect.centerY,
        kind: 'boss',
      });
    }

    return {
      cols: MAP_COLS,
      rows: MAP_ROWS,
      explored: this.exploredGrid,
      terrain: this.terrainGrid,
      markers,
    };
  }

  private pruneDeadSprites(): void {
    pruneDeadInPlace(this.visibleSprites);
    pruneDeadInPlace(this.obstacleSprites);
    pruneDeadInPlace(this.attackSprites);
    pruneDeadInPlace(this.attackableSprites);
    pruneDeadInPlace(this.enemies);
    pruneDeadInPlace(this.bossMinions);
    pruneDeadInPlace(this.projectiles);
    pruneDeadInPlace(this.pickups);
  }

  public update(nowMs: number): void {
    this.lastNowMs = nowMs;

    // Global audio mute toggle (works in all modes)
    if (this.input.wasMutePressed()) {
      this.audio?.toggleMute();
    }

    // 1. Title Screen Mode (animate scenic ambiance behind title)
    if (this.mode === 'title') {
      this.juice.update(FIXED_DT, nowMs);
      for (const chest of this.chests) chest.update(nowMs);
      for (const shrine of this.shrines) shrine.update(nowMs);
      for (const fountain of this.fountains) fountain.update(nowMs);

      if (this.input.wasStartPressed()) {
        this.audio?.unlock();
        this.setMode('playing');
        this.juice.showBanner(
          'THE GROVE AWAKENS',
          'ACTIVATE 3 SHRINES TO SUMMON THE GUARDIAN',
          '#56cfe1',
          2600,
        );
      }
      return;
    }

    // 2. Game Over Mode
    if (this.mode === 'gameover') {
      if (this.input.wasRestartPressed()) {
        this.startNewGame(0);
      }
      return;
    }

    // 3. Victory Mode (Enter = New Game+, R = Fresh Run)
    if (this.mode === 'victory') {
      this.juice.update(FIXED_DT, nowMs);
      if (this.input.wasEnterPressed()) {
        const carryOver: NgPlusCarryOver = {
          stats: { ...this.player.stats },
          upgradeCost: { ...this.player.upgradeCost },
          exp: this.player.exp,
          weaponIndex: this.player.weaponIndex,
          weapon: this.player.weapon,
          magicIndex: this.player.magicIndex,
          magic: this.player.magic,
          relics: this.player.getActiveRelics(),
        };
        this.startNewGame(this.ngPlusLevel + 1, carryOver);
      } else if (this.input.wasRestartPressed()) {
        this.startNewGame(0);
      }
      return;
    }

    // 4. Pause / Upgrade Menu toggle (M, or Escape to close)
    if (
      this.input.wasToggleMenuPressed() ||
      (this.mode === 'paused' && this.input.wasEscapePressed())
    ) {
      this.toggleMenu();
      return;
    }

    if (this.mode === 'paused') {
      const tap = this.input.getCanvasTap();
      if (tap) {
        const result = this.upgrade.handleTap(tap.x, tap.y, nowMs);
        if (result === 'close') {
          this.toggleMenu();
          return;
        }
      }
      this.upgrade.update(nowMs);
      return;
    }

    // 5. Multi-Tab Field Journal (H / Esc to close, Left/Right/A/D/1/2/3 or tap tabs)
    if (this.showHelp) {
      const tap = this.input.getCanvasTap();
      if (tap) {
        if (tap.y >= 648 || tap.x < 120 || tap.x > WIDTH - 120) {
          this.showHelp = false;
          return;
        }
        if (tap.y >= 36 && tap.y <= 116) {
          const relX = tap.x - 138;
          if (relX >= 0 && relX <= 760) {
            const tabIdx = Math.min(2, Math.max(0, Math.floor(relX / 250)));
            this.helpTab = tabIdx as 0 | 1 | 2;
            return;
          }
        }
      }
      if (this.input.wasHelpTogglePressed() || this.input.wasEscapePressed()) {
        this.showHelp = false;
        return;
      }
      if (this.input.wasRightJustPressed()) {
        this.helpTab = ((this.helpTab + 1) % 3) as 0 | 1 | 2;
      } else if (this.input.wasLeftJustPressed()) {
        this.helpTab = ((this.helpTab + 2) % 3) as 0 | 1 | 2;
      } else {
        const digit = this.input.getJustPressedDigit();
        if (digit !== null) {
          this.helpTab = (digit - 1) as 0 | 1 | 2;
        }
      }
      return;
    }

    // Playing Mode toggles (Tab minimap, H Field Journal, direct HUD quick-taps)
    const playTap = this.input.getCanvasTap();
    if (playTap) {
      const bossActive = Boolean(
        this.boss && this.boss.alive && this.boss.active && !this.boss.defeated,
      );
      if (playTap.x <= 108 && playTap.y >= 604) {
        this.input.pulseVirtualKey('KeyQ');
      } else if (playTap.x > 108 && playTap.x <= 212 && playTap.y >= 604) {
        this.input.pulseVirtualKey('KeyE');
      } else if (!bossActive && playTap.x >= 1060 && playTap.y <= 212) {
        this.showMinimap = !this.showMinimap;
      } else if (!bossActive && playTap.x >= 1050 && playTap.y >= 610) {
        this.toggleMenu();
        return;
      }
    }
    if (this.input.wasMinimapTogglePressed()) {
      this.showMinimap = !this.showMinimap;
    }
    if (this.input.wasHelpTogglePressed()) {
      this.showHelp = true;
      return;
    }

    // 6. Active gameplay tick (Juice ticks even during hitstop so shake & sparks settle crisply)
    this.runElapsedMs += FIXED_DT;
    this.juice.update(FIXED_DT, nowMs);
    if (this.juice.consumeTick(FIXED_DT)) {
      return;
    }

    for (const sprite of [...this.visibleSprites]) {
      if (sprite.alive) {
        sprite.update?.(nowMs);
      }
    }

    for (const enemy of [...this.enemies]) {
      if (enemy.alive) {
        enemy.enemyUpdate(this.player, nowMs);
      }
    }

    if (this.boss && this.boss.alive && this.boss.active) {
      this.boss.bossUpdate(this.player, nowMs);
    }

    this.playerAttackLogic(nowMs);
    this.updateProjectiles(nowMs);
    this.updateWorldInteractables(nowMs);
    this.updatePickups();
    this.revealFogAround(this.player.rect.center);
    this.pruneDeadSprites();

    if (this.player.health <= 0 && this.mode === 'playing') {
      const stats = this.buildRunStats(false);
      this.lastRunStats = stats;
      this.bestRecord = saveBestRecord(stats);
      this.setMode('gameover');
      this.audio?.playDeath();
    }
  }

  private canAffordAnyUpgrade(): boolean {
    for (const stat of STAT_ORDER) {
      if (
        this.player.stats[stat] < this.player.maxStats[stat] &&
        this.player.exp >= this.player.upgradeCost[stat]
      ) {
        return true;
      }
    }
    return false;
  }

  public getMobileHudState(): {
    mode: GameMode;
    showHelp: boolean;
    helpTab: 0 | 1 | 2;
    weapon: WeaponName;
    magic: MagicName;
    arrows: number;
    maxArrows: number;
    dashReadyRatio: number;
    canAffordUpgrade: boolean;
    isMuted: boolean;
    interactLabel: string | null;
    isDrawingBow: boolean;
    bowPowerWindow: boolean;
  } {
    return {
      mode: this.mode,
      showHelp: this.showHelp,
      helpTab: this.helpTab,
      weapon: this.player.weapon,
      magic: this.player.magic,
      arrows: this.player.arrows,
      maxArrows: this.player.maxArrows,
      dashReadyRatio: this.player.getDashCooldownRatio(this.lastNowMs),
      canAffordUpgrade: this.canAffordAnyUpgrade(),
      isMuted: this.audio?.isMuted() ?? false,
      interactLabel: this.nearbyInteractLabel,
      isDrawingBow: this.player.isDrawingBow,
      bowPowerWindow: this.player.isInBowPowerWindow(),
    };
  }

  public draw(ctx: CanvasRenderingContext2D): void {
    const lights = this.collectLightSources();
    const activeBossRect =
      this.boss && this.boss.alive && this.boss.active && !this.boss.defeated
        ? this.boss.rect
        : null;

    this.camera.draw(ctx, this.player, this.visibleSprites, {
      shakeOffset: this.juice.getShakeOffset(),
      drawWorldUnderlay: (c, offset) => {
        for (const fountain of this.fountains) {
          fountain.drawUnderlay(c, offset);
        }
        for (const shrine of this.shrines) {
          shrine.drawUnderlay(c, offset);
        }
        for (const enemy of this.enemies) {
          if (enemy.alive) {
            enemy.drawUnderlay(c, offset);
          }
        }
        if (this.boss && this.boss.alive && this.boss.active) {
          this.boss.drawUnderlay(c, offset);
        }
        this.juice.drawWorldUnderlay(c, offset);
      },
      drawWorldOverlay: (c, offset) => {
        for (const proj of this.projectiles) {
          if (proj.alive) {
            proj.drawWithOffset(c, offset);
          }
        }
        for (const enemy of this.enemies) {
          if (enemy.alive) {
            enemy.drawOverlay(c, offset, activeBossRect);
          }
        }
        this.juice.drawWorldOverlay(c, offset);
      },
      drawAtmosphere: (c, offset) => {
        const bossOverheat = Boolean(
          this.boss &&
            this.boss.alive &&
            this.boss.active &&
            !this.boss.defeated &&
            this.boss.archetype === 'milk_frog' &&
            this.boss.phase === 3,
        );
        this.juice.drawAtmosphere(c, lights, offset, this.lastNowMs, {
          lowHpRatio:
            this.player.health / Math.max(1, this.player.stats.health),
          bossOverheat,
        });
      },
    });

    // Full-screen modals completely hide the underlying combat HUD and banners (0 bleed-through)
    if (this.mode === 'title') {
      this.ui.displayTitle(ctx, this.bestRecord, this.lastNowMs);
      return;
    }

    if (this.mode === 'paused') {
      this.upgrade.draw(ctx, this.sanctuaryHeroSprite, this.lastNowMs);
      return;
    }

    if (this.showHelp) {
      this.ui.displayHelp(ctx, this.helpTab);
      return;
    }

    if (this.mode === 'gameover') {
      this.ui.displayGameOver(ctx, this.player.exp, this.audio?.isMuted(), {
        kills: this.kills,
        maxCombo: this.juice.getMaxCombo(),
        ngPlusLevel: this.ngPlusLevel,
      });
      return;
    }

    if (this.mode === 'victory' && this.lastRunStats) {
      this.ui.displayVictory(ctx, this.lastRunStats, this.bestRecord);
      return;
    }

    let offscreenBossAngle: number | null = null;
    if (
      this.boss &&
      this.boss.alive &&
      this.boss.active &&
      !this.boss.defeated
    ) {
      const camOffset = this.camera.getOffset();
      const bossScreenX = this.boss.rect.centerX - camOffset.x;
      const bossScreenY = this.boss.rect.centerY - camOffset.y;
      if (
        bossScreenX < 0 ||
        bossScreenX > WIDTH ||
        bossScreenY < 0 ||
        bossScreenY > HEIGHT
      ) {
        offscreenBossAngle = Math.atan2(
          bossScreenY - HEIGHT / 2,
          bossScreenX - WIDTH / 2,
        );
      }
    }

    const hudContext: HudContext = {
      nowMs: this.lastNowMs,
      dashReadyRatio: this.player.getDashCooldownRatio(this.lastNowMs),
      chargeRatio: this.player.getChargeRatio(),
      relics: this.player.getActiveRelics(),
      frenzyActive: this.player.isFrenzyActive(),
      frenzyRatio: this.player.getFrenzyRatio(),
      empoweredCrit: this.player.empoweredCrit,
      shrinesActivated: this.shrinesActivated,
      totalShrines: TOTAL_SHRINES,
      chestsOpened: this.chestsOpened,
      totalChests: TOTAL_CHESTS,
      ngPlusLevel: this.ngPlusLevel,
      bossHud: this.boss ? this.boss.getBossHudState() : null,
      offscreenBossAngle,
      showMinimap: this.showMinimap,
      minimap: this.showMinimap ? this.buildMinimapData() : null,
      combo: this.juice.getComboCount(this.lastNowMs),
      comboTimerRatio: this.juice.getComboTimerRatio(this.lastNowMs),
      expMultiplier: this.juice.getExpMultiplier(this.lastNowMs),
      critBonus: this.juice.getCritBonus(this.lastNowMs),
      isMuted: this.audio?.isMuted() ?? false,
      interactPrompt: null,
      playerPortrait: this.hudPortrait,
      canAffordUpgrade: this.canAffordAnyUpgrade(),
      arrows: this.player.arrows,
      maxArrows: this.player.maxArrows,
      bowDrawRatio: this.player.getBowDrawRatio(),
      bowPowerWindow: this.player.isInBowPowerWindow(),
    };

    this.ui.display(ctx, this.player, hudContext);
    this.juice.drawScreenBanners(ctx);
  }
}
