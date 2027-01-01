import type {
  FunctionalMapName,
  HitboxCategory,
  HitboxOffset,
  MagicConfig,
  MagicName,
  MonsterConfig,
  MonsterName,
  PlayerStats,
  RelicDefinition,
  RelicId,
  StatName,
  WeaponConfig,
  WeaponName,
  WeaponTrait,
} from './types';

// Game setup
export const WIDTH = 1280;
export const HEIGHT = 720;
export const FPS = 60;
export const FIXED_DT = 1000 / FPS;
export const MAX_FRAME_DELTA_MS = 100;
export const TILESIZE = 64;
export const MAP_COLS = 57;
export const MAP_ROWS = 50;

export const MANIFEST_URL = '/assets/manifest.json';

export const HITBOX_OFFSET: Readonly<Record<HitboxCategory, HitboxOffset>> = {
  player: { dx: -6, dy: -26 },
  object: { dx: 0, dy: -40 },
  grass: { dx: 0, dy: -10 },
  invisible: { dx: 0, dy: 0 },
  enemy: { dx: 0, dy: -10 },
};

// Map CSV keys in manifest.map and Tiled entity IDs
export const FUNCTIONAL_MAP_KEYS: Readonly<Record<FunctionalMapName, string>> = {
  boundary: 'map_FloorBlocks.csv',
  grass: 'map_Grass.csv',
  object: 'map_Objects.csv',
  entities: 'map_Entities.csv',
};

export const EMPTY_TILE_ID = '-1';
export const BOUNDARY_TILE_ID = '395';
export const ENTITY_IDS = {
  player: '394',
  bamboo: '390',
  spirit: '391',
  raccoon: '392',
  squid: '393',
} as const;

// UI layout & font
export const BAR_HEIGHT = 20;
export const HEALTH_BAR_WIDTH = 200;
export const ENERGY_BAR_WIDTH = 140;
export const ITEM_BOX_SIZE = 80;
export const UI_FONT_FAMILY = 'Press Start 2P';
export const UI_CJK_FONT_FAMILY = 'PixelCJK';
export const UI_FONT_SIZE = 18;

// General colors
export const WATER_COLOR = '#71ddee';
export const UI_BG_COLOR = '#222222';
export const UI_BORDER_COLOR = '#111111';
export const TEXT_COLOR = '#EEEEEE';

// UI colors
export const HEALTH_COLOR = 'red';
export const ENERGY_COLOR = 'blue';
export const UI_BORDER_COLOR_ACTIVE = 'gold';

// Upgrade menu colors
export const TEXT_COLOR_SELECTED = '#111111';
export const BAR_COLOR = '#EEEEEE';
export const BAR_COLOR_SELECTED = '#111111';
export const UPGRADE_BG_COLOR_SELECTED = '#EEEEEE';

// Player stats, cooldowns, and combat constants
export const STAT_ORDER: readonly StatName[] = [
  'health',
  'energy',
  'attack',
  'magic',
  'speed',
];

export const PLAYER_INITIAL_STATS: Readonly<PlayerStats> = {
  health: 100,
  energy: 60,
  attack: 10,
  magic: 4,
  speed: 5,
};

export const PLAYER_MAX_STATS: Readonly<PlayerStats> = {
  health: 300,
  energy: 140,
  attack: 20,
  magic: 10,
  speed: 10,
};

export const PLAYER_INITIAL_UPGRADE_COST: Readonly<PlayerStats> = {
  health: 100,
  energy: 100,
  attack: 100,
  magic: 100,
  speed: 100,
};

export const PLAYER_INITIAL_HEALTH_RATIO = 0.5;
export const PLAYER_INITIAL_ENERGY_RATIO = 0.8;
// Matches original Python default so the upgrade menu can be tested immediately (set to 0 for strict progression).
export const PLAYER_INITIAL_EXP = 5000;

export const ANIMATION_SPEED = 0.15;
export const ENERGY_RECOVERY_RATE = 0.01;
export const PLAYER_ATTACK_COOLDOWN_MS = 400;
export const SWITCH_DURATION_COOLDOWN_MS = 120;
export const PLAYER_INVULNERABILITY_MS = 500;
export const ENEMY_ATTACK_COOLDOWN_MS = 400;
export const ENEMY_INVULNERABILITY_MS = 300;
export const UPGRADE_SELECTION_COOLDOWN_MS = 300;
export const UPGRADE_STAT_MULTIPLIER = 1.2;
export const UPGRADE_COST_MULTIPLIER = 1.4;

// Dash, Perfect Dodge, Charge Spin, Combo, Frenzy, Atmosphere, and Exploration constants
export const DASH_DURATION_MS = 160;
export const DASH_COOLDOWN_MS = 600;
export const DASH_SPEED_MULT = 2.6;
export const DASH_ENERGY_COST = 8;
export const PERFECT_DODGE_WINDOW_MS = 180;
export const PERFECT_DODGE_ENERGY_REFUND = 15;

export const CHARGE_THRESHOLD_MS = 450;
export const CHARGE_DAMAGE_MULT = 1.85;
export const SPIN_ATTACK_RADIUS = 80;
export const SWORD_COMBO_WINDOW_MS = 1200;
export const SWORD_FINISHER_MULT = 1.5;

export const COMBO_TIMEOUT_MS = 3500;
export const FRENZY_DURATION_MS = 10000;
export const FRENZY_DAMAGE_MULT = 1.5;
export const FRENZY_COOLDOWN_MULT = 0.65;

export const DAY_CYCLE_MS = 180000;
export const TOTAL_CHESTS = 6;
export const TOTAL_SHRINES = 3;
export const TOTAL_FOUNTAINS = 2;

export const FROST_NOVA_RADIUS = 185;
export const FROST_FREEZE_DURATION_MS = 2500;
export const THUNDER_CHAIN_RADIUS = 340;
export const THUNDER_MAX_TARGETS = 4;

export const BEST_RECORD_STORAGE_KEY = 'zelda_web_best_record_v1';

// Sword 8-way frame data, cancel windows, input buffer, lunge, and swept arc constants (60Hz fixed ticks)
export const SWORD_STARTUP_MS = 33;
export const SWORD_ACTIVE_MS = 100;
export const SWORD_RECOVERY_MS = 133;
export const SWORD_MOVE_CANCEL_OFFSET_MS = 33;

export const SWORD_FINISHER_STARTUP_MS = 50;
export const SWORD_FINISHER_ACTIVE_MS = 133;
export const SWORD_FINISHER_RECOVERY_MS = 167;
export const SWORD_FINISHER_MOVE_CANCEL_OFFSET_MS = 67;

export const SWORD_SWEEP_HALF_ANGLE_RAD = (58 * Math.PI) / 180;
export const SWORD_SWEEP_RADIUS = 72;
export const SWORD_LUNGE_SPEED = 4.6;
export const SWORD_LUNGE_DURATION_MS = 110;

export const INPUT_BUFFER_WINDOW_MS = 120;
export const DIAGONAL_RELEASE_GRACE_MS = 55;
export const STICKY_AIM_MAX_RAD = (12 * Math.PI) / 180;

// Bow 8-way draw-release, Power Shot timing window, and 6-arrow quiver constants
export const BOW_MAX_ARROWS = 6;
export const BOW_PASSIVE_REGEN_MS = 2800;
export const BOW_SWORD_HIT_REFILL = 2;
export const BOW_DRAW_MOVE_SPEED_MULT = 0.58;
export const BOW_QUICK_THRESHOLD_MS = 180;
export const BOW_POWER_WINDOW_START_MS = 420;
export const BOW_POWER_WINDOW_END_MS = 620;
export const BOW_RELEASE_RECOVERY_MS = 110;

export const BOW_QUICK_DAMAGE_MULT = 0.8;
export const BOW_CHARGED_DAMAGE_MULT = 1.45;
export const BOW_POWER_DAMAGE_MULT = 2.2;
export const BOW_FULL_DAMAGE_MULT = 1.6;

export const BOW_QUICK_SPEED = 11;
export const BOW_CHARGED_SPEED = 14;
export const BOW_POWER_SPEED = 18.5;
export const BOW_FULL_SPEED = 15;
export const BOW_MUZZLE_OFFSET = 26;

// Weapons (Q key instant toggle: 2 orthogonal archetypes — Sword & Bow)
export const WEAPON_ORDER: readonly WeaponName[] = ['sword', 'bow'];

export const WEAPON_DATA: Readonly<Record<WeaponName, WeaponConfig>> = {
  sword: { cooldown: 60, damage: 16, graphicKey: 'weapons/sword' },
  bow: { cooldown: 80, damage: 14, graphicKey: '' },
};

export const WEAPON_TRAITS: Readonly<Record<WeaponName, WeaponTrait>> = {
  sword: {
    critChance: 0.16,
    rangeScale: 1.0,
    knockbackScale: 1.05,
    cleaveRadius: 0,
    poisonDamage: 0,
    manaOnCrit: 0,
    comboFinisher: true,
    speedBonus: 0,
    arcColor: '#f8fafc',
    label: 'SWORD · 3-HIT ARC',
    isRanged: false,
  },
  bow: {
    critChance: 0.2,
    rangeScale: 1.0,
    knockbackScale: 0.9,
    cleaveRadius: 0,
    poisonDamage: 0,
    manaOnCrit: 0,
    comboFinisher: false,
    speedBonus: 0,
    arcColor: '#ffe066',
    label: 'BOW · POWER SHOT',
    isRanged: true,
  },
};

// Magic (E key cycle order)
export const MAGIC_ORDER: readonly MagicName[] = [
  'flame',
  'heal',
  'frost',
  'thunder',
];

export const MAGIC_DATA: Readonly<Record<MagicName, MagicConfig>> = {
  flame: { strength: 5, cost: 20, graphicKey: 'particles/flame' },
  heal: { strength: 20, cost: 10, graphicKey: 'particles/heal' },
  frost: { strength: 12, cost: 18, graphicKey: '' },
  thunder: { strength: 22, cost: 25, graphicKey: '' },
};

// Passive Relics
export const RELIC_ORDER: readonly RelicId[] = [
  'vampire_fang',
  'thunder_charm',
  'wind_boots',
  'flame_ring',
  'arcane_pendant',
  'crit_emblem',
];

export const RELIC_DEFINITIONS: Readonly<Record<RelicId, RelicDefinition>> = {
  vampire_fang: {
    id: 'vampire_fang',
    name: 'VAMPIRE FANG',
    shortDesc: '+10 HP ON KILL',
    color: '#e63946',
  },
  thunder_charm: {
    id: 'thunder_charm',
    name: 'THUNDER CHARM',
    shortDesc: '5TH COMBO LIGHTNING',
    color: '#ffd166',
  },
  wind_boots: {
    id: 'wind_boots',
    name: 'WIND BOOTS',
    shortDesc: '-35% DASH CD +10% SPD',
    color: '#56cfe1',
  },
  flame_ring: {
    id: 'flame_ring',
    name: 'FLAME RING',
    shortDesc: 'WEAPON HITS BURN',
    color: '#ff6b35',
  },
  arcane_pendant: {
    id: 'arcane_pendant',
    name: 'ARCANE PENDANT',
    shortDesc: '-25% MP COST +50% REGEN',
    color: '#9d4edd',
  },
  crit_emblem: {
    id: 'crit_emblem',
    name: 'CRIT EMBLEM',
    shortDesc: '+20% CRIT CHANCE',
    color: '#f9c74f',
  },
};

// Monsters
export const MONSTER_DATA: Readonly<Record<MonsterName, MonsterConfig>> = {
  squid: {
    health: 100,
    exp: 100,
    damage: 20,
    attackType: 'slash',
    attackSoundKey: 'attack/slash.wav',
    speed: 3,
    resistance: 3,
    attackRadius: 80,
    noticeRadius: 360,
  },
  raccoon: {
    health: 300,
    exp: 250,
    damage: 40,
    attackType: 'claw',
    attackSoundKey: 'attack/claw.wav',
    speed: 2,
    resistance: 3,
    attackRadius: 120,
    noticeRadius: 400,
  },
  spirit: {
    health: 100,
    exp: 110,
    damage: 8,
    attackType: 'thunder',
    attackSoundKey: 'attack/fireball.wav',
    speed: 4,
    resistance: 3,
    attackRadius: 60,
    noticeRadius: 350,
  },
  bamboo: {
    health: 70,
    exp: 120,
    damage: 6,
    attackType: 'leaf_attack',
    attackSoundKey: 'attack/slash.wav',
    speed: 3,
    resistance: 3,
    attackRadius: 50,
    noticeRadius: 300,
  },
};

// Audio volumes
export const AUDIO_VOLUMES = {
  bgm: 0.5,
  sword: 0.4,
  magic: 0.6,
  enemy: 0.6,
  synth: 0.28,
} as const;
