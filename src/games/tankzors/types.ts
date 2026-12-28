export type Direction = 'up' | 'down' | 'left' | 'right';

export type Faction = 'ally' | 'enemy';

export type GroundKind = 'grass' | 'sand' | 'plate' | 'road';

export type WallKind =
  | 'stone'
  | 'concrete1'
  | 'concrete2'
  | 'concrete3'
  | 'iron_blue'
  | 'iron_orange'
  | 'cactus'
  | 'tree'
  | 'spike';

export type BuildingKind =
  | 'hangar_ally'
  | 'hangar_enemy'
  | 'radar_ally'
  | 'radar_enemy'
  | 'reactor_ally'
  | 'reactor_enemy'
  | 'flag_yellow'
  | 'flag_blue'
  | 'flag_red';

export type TankKind = 'user' | 'light' | 'kamikaze' | 'heavy' | 'siege' | 'turret';

export type BonusKind = 'speed' | 'life' | 'freeze' | 'repair' | 'star' | 'coin' | 'box1' | 'box2' | 'box3';

export type WeaponId =
  | 'light'
  | 'plasma'
  | 'double'
  | 'double_plasma'
  | 'ap'
  | 'ap2'
  | 'rocket';

export type EquipmentId =
  | 'artillery'
  | 'mine1'
  | 'mine2'
  | 'tnt1'
  | 'tnt2'
  | 'tnt3'
  | 'airstrike';

export type ConsumableId = 'repair_kit' | 'speed' | 'freeze';

export type AllyTypeId = 'ally_light' | 'ally_heavy' | 'ally_siege';

export type ResearchId =
  | 'interest'
  | 'bullet'
  | 'artillery'
  | 'mine'
  | 'tnt'
  | 'armor'
  | 'shield'
  | 'airstrike'
  | 'ally';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  shortName: string;
  key: string;
  damage: number;
  speed: number; // tiles per second
  cooldown: number; // seconds
  armorPiercing: boolean;
  splashRadius: number; // tiles
  twin?: boolean;
  infinite?: boolean;
  ammoPack: number;
  cost: number;
  bulletFrames: [number, number, number, number]; // [down, left, up, right]
  sound: string;
  desc: string;
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  light: {
    id: 'light',
    name: 'Đạn thường',
    shortName: 'Thường',
    key: '1',
    damage: 1,
    speed: 9.5,
    cooldown: 0.34,
    armorPiercing: false,
    splashRadius: 0,
    infinite: true,
    ammoPack: 0,
    cost: 0,
    bulletFrames: [0, 1, 2, 3],
    sound: 'shell_default',
    desc: 'ST 1 · Vô hạn đạn',
  },
  plasma: {
    id: 'plasma',
    name: 'Plasma',
    shortName: 'Plasma',
    key: '2',
    damage: 2,
    speed: 11.8,
    cooldown: 0.32,
    armorPiercing: false,
    splashRadius: 0.65,
    ammoPack: 15,
    cost: 25,
    bulletFrames: [4, 5, 6, 7],
    sound: 'shell_plasma',
    desc: 'ST 2 · Nổ lan nhẹ · Bắn nhanh',
  },
  double: {
    id: 'double',
    name: 'Đạn đôi',
    shortName: 'Đôi',
    key: '3',
    damage: 2,
    speed: 10.5,
    cooldown: 0.36,
    armorPiercing: false,
    splashRadius: 0,
    twin: true,
    ammoPack: 15,
    cost: 30,
    bulletFrames: [0, 1, 2, 3],
    sound: 'shell_double',
    desc: '2 tia song song · ST 2',
  },
  double_plasma: {
    id: 'double_plasma',
    name: 'Plasma đôi',
    shortName: 'PL×2',
    key: '4',
    damage: 4,
    speed: 12.2,
    cooldown: 0.38,
    armorPiercing: false,
    splashRadius: 0.75,
    twin: true,
    ammoPack: 12,
    cost: 45,
    bulletFrames: [4, 5, 6, 7],
    sound: 'shell_plasma_double',
    desc: '2 tia Plasma · ST 4 + nổ lan',
  },
  ap: {
    id: 'ap',
    name: 'Xuyên giáp',
    shortName: 'AP',
    key: '5',
    damage: 5,
    speed: 13.5,
    cooldown: 0.45,
    armorPiercing: true,
    splashRadius: 0,
    ammoPack: 12,
    cost: 60,
    bulletFrames: [13, 14, 15, 16],
    sound: 'shell_ap',
    desc: 'ST 5 · Phá tường sắt cam',
  },
  ap2: {
    id: 'ap2',
    name: 'Xuyên giáp cường hóa',
    shortName: 'AP+',
    key: '6',
    damage: 8,
    speed: 14.5,
    cooldown: 0.48,
    armorPiercing: true,
    splashRadius: 0.4,
    ammoPack: 10,
    cost: 85,
    bulletFrames: [13, 14, 15, 16],
    sound: 'shell_ap',
    desc: 'ST 8 · Xuyên giáp cực mạnh',
  },
  rocket: {
    id: 'rocket',
    name: 'Đầu đạn / Tên lửa',
    shortName: 'Rocket',
    key: '7',
    damage: 11,
    speed: 9.0,
    cooldown: 0.62,
    armorPiercing: true,
    splashRadius: 1.45,
    ammoPack: 6,
    cost: 100,
    bulletFrames: [8, 9, 10, 11],
    sound: 'shell_warhead',
    desc: 'ST 11 · Xuyên giáp + nổ rộng',
  },
};

export const WEAPON_ORDER: WeaponId[] = [
  'light',
  'plasma',
  'double',
  'double_plasma',
  'ap',
  'ap2',
  'rocket',
];

export const RESEARCH_DEFS: Record<
  ResearchId,
  { name: string; desc: string; maxLevel: number; baseCost: number; starCost: number }
> = {
  interest: {
    name: 'Lãi suất chiến dịch',
    desc: '+10% xu thưởng cuối mỗi màn / cấp',
    maxLevel: 3,
    baseCost: 90,
    starCost: 1,
  },
  bullet: {
    name: 'Nghiên cứu đạn dược',
    desc: '+1 sát thương cho mọi loại đạn chính / cấp',
    maxLevel: 3,
    baseCost: 110,
    starCost: 1,
  },
  artillery: {
    name: 'Nghiên cứu pháo binh',
    desc: '+4 ST & mở rộng nổ pháo kích / cấp',
    maxLevel: 3,
    baseCost: 100,
    starCost: 1,
  },
  mine: {
    name: 'Nghiên cứu mìn',
    desc: '+3 ST mìn TMD-5 & TMD-9 / cấp',
    maxLevel: 3,
    baseCost: 85,
    starCost: 1,
  },
  tnt: {
    name: 'Nghiên cứu thuốc nổ TNT',
    desc: '+0.4 ô bán kính nổ TNT / cấp',
    maxLevel: 3,
    baseCost: 95,
    starCost: 1,
  },
  armor: {
    name: 'Nghiên cứu giáp thép',
    desc: 'Giảm 10% giá giáp & sửa chữa / cấp (tối đa 30%)',
    maxLevel: 3,
    baseCost: 100,
    starCost: 1,
  },
  shield: {
    name: 'Nghiên cứu khiên năng lượng',
    desc: '+2 khiên khởi đầu mỗi màn / cấp',
    maxLevel: 3,
    baseCost: 110,
    starCost: 1,
  },
  airstrike: {
    name: 'Nghiên cứu không kích',
    desc: '+1 đợt bom & tăng ST máy bay / cấp',
    maxLevel: 3,
    baseCost: 130,
    starCost: 1,
  },
  ally: {
    name: 'Nghiên cứu xe đồng minh',
    desc: '+4 HP cho xe tiếp viện đồng minh / cấp',
    maxLevel: 3,
    baseCost: 110,
    starCost: 1,
  },
};

export const TOTAL_LEVELS = 70;

export interface MapTileGround {
  kind: GroundKind;
  variant: number;
}

export interface MapWall {
  gx: number;
  gy: number;
  kind: WallKind;
  hp: number;
  maxHp: number;
  variant: number;
  passable: boolean;
  destructible: boolean;
  needsAp: boolean;
}

export interface MapBuilding {
  id: number;
  gx: number;
  gy: number;
  kind: BuildingKind;
  faction: Faction;
  hp: number;
  maxHp: number;
  active: boolean;
  spawnCount: number;
  spawnCooldown: number;
  grabbed?: boolean;
}

export interface MapMine {
  id: number;
  gx: number;
  gy: number;
  faction: Faction;
  damage: number;
  active: boolean;
  tier?: 1 | 2;
}

export interface TimedBomb {
  id: number;
  gx: number;
  gy: number;
  tier: 1 | 2 | 3;
  fuse: number;
  maxFuse: number;
  radius: number;
  damage: number;
}

export interface AirstrikeEntity {
  id: number;
  x: number;
  y: number;
  targetY: number;
  vx: number;
  nextDropX: number;
  dropsLeft: number;
  damage: number;
}

export interface MapBonus {
  id: number;
  gx: number;
  gy: number;
  kind: BonusKind;
  active: boolean;
  animTime: number;
}

export interface MapTurretSpawn {
  gx: number;
  gy: number;
  faction: Faction;
  tier: number;
}

export interface ParsedMap {
  index: number;
  name: string;
  width: number;
  height: number;
  difficulty: number;
  missionCode: number;
  maxEnemies: number;
  enemyCounts: number[]; // length 8
  maxAllies: number;
  allyCounts: number[]; // length 8
  params: number[];
  ground: MapTileGround[][]; // [gy][gx], gy=0 at top
  walls: MapWall[];
  buildings: MapBuilding[];
  mines: MapMine[];
  bonuses: MapBonus[];
  turrets: MapTurretSpawn[];
  palms: Array<{ gx: number; gy: number; variant: number }>;
  playerSpawn: { gx: number; gy: number };
  enemySpawns: Array<{ gx: number; gy: number }>;
  allySpawns: Array<{ gx: number; gy: number }>;
  radarHp: number;
  reactorHp: number;
}

export interface TankEntity {
  id: number;
  kind: TankKind;
  faction: Faction;
  x: number; // visual tile center coords
  y: number;
  gx: number; // logical grid tile
  gy: number;
  targetGx: number; // destination tile during a 1-tile step
  targetGy: number;
  moving: boolean;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  moveProgress: number;
  moveDuration: number;
  lastGx: number;
  lastGy: number;
  waitTimer: number;
  dir: Direction;
  angle: number; // radians, 0 = down, matches Tank.java sprite mapping
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  speed: number; // tiles per second
  weapon: WeaponId;
  fireCooldown: number;
  aiTimer: number;
  aiTurnCooldown: number;
  isBoss: boolean;
  stuckTimer: number;
  lastX: number;
  lastY: number;
  speedBoostTimer: number;
  invulnTimer: number;
  trackAccum: number;
  hitFlash: number;
  tier: number;
  carryingRedFlag: boolean;
}

export interface BulletEntity {
  id: number;
  faction: Faction;
  weapon: WeaponId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  dir: Direction;
  damage: number;
  armorPiercing: boolean;
  splashRadius: number;
  life: number;
}

export interface ExplosionEntity {
  id: number;
  kind: 'small' | 'big' | 'plasma' | 'big_plasma' | 'big_red';
  x: number;
  y: number;
  size: number; // tiles
  elapsed: number;
  duration: number;
}

export interface TrackMark {
  x: number;
  y: number;
  dir: Direction;
  alpha: number;
}

export interface FloatingText {
  id: number;
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export type GamePhase = 'title' | 'playing' | 'paused' | 'victory' | 'defeat';

export interface TankzorsSaveData {
  unlockedLevel: number; // 0-based max unlocked
  completedLevels: number[];
  coins: number;
  stars: number;
  lives: number;
  armorLevel: number; // 0..5 permanent armor
  shieldLevel: number; // 0..5 energy shield
  modernTank: boolean;
  radar: boolean;
  thermalLevel: number; // 0..4
  mines: number; // TMD-5 (legacy synced)
  equipment: Record<EquipmentId, number>;
  consumables: Record<ConsumableId, number>;
  research: Record<ResearchId, number>;
  ammo: Record<Exclude<WeaponId, 'light'>, number>;
  muted: boolean;
  selectedLevel: number;
}

export const DEFAULT_SAVE: TankzorsSaveData = {
  unlockedLevel: 0,
  completedLevels: [],
  coins: 180,
  stars: 1,
  lives: 4,
  armorLevel: 0,
  shieldLevel: 0,
  modernTank: false,
  radar: false,
  thermalLevel: 0,
  mines: 3,
  equipment: {
    artillery: 2,
    mine1: 3,
    mine2: 1,
    tnt1: 2,
    tnt2: 1,
    tnt3: 0,
    airstrike: 1,
  },
  consumables: {
    repair_kit: 1,
    speed: 1,
    freeze: 1,
  },
  research: {
    interest: 0,
    bullet: 0,
    artillery: 0,
    mine: 0,
    tnt: 0,
    armor: 0,
    shield: 0,
    airstrike: 0,
    ally: 0,
  },
  ammo: {
    plasma: 15,
    double: 25,
    double_plasma: 10,
    ap: 8,
    ap2: 4,
    rocket: 4,
  },
  muted: false,
  selectedLevel: 0,
};

export interface MissionStatus {
  code: number;
  label: string;
  detail: string;
  timerSeconds: number | null;
  timerMode: 'win' | 'lose' | null;
}

export interface HudSnapshot {
  phase: GamePhase;
  levelIndex: number;
  levelName: string;
  missionLabel: string;
  missionDetail: string;
  timerSeconds: number | null;
  timerMode: 'win' | 'lose' | null;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  lives: number;
  enemiesRemaining: number;
  enemiesAlive: number;
  enemiesTotal: number;
  alliesAlive: number;
  blueFlagsLeft: number;
  carryingRedFlag: boolean;
  radarEnemyLeft: number;
  reactorEnemyLeft: number;
  turretsEnemyLeft: number;
  coins: number;
  stars: number;
  kills: number;
  activeWeapon: WeaponId;
  ammo: Record<Exclude<WeaponId, 'light'>, number>;
  mines: number;
  equipment: Record<EquipmentId, number>;
  consumables: Record<ConsumableId, number>;
  research: Record<ResearchId, number>;
  radar: boolean;
  thermalLevel: number;
  freezeTimer: number;
  speedTimer: number;
  score: number;
  rewardCoins: number;
  rewardStars: number;
  defeatReason: string;
  modernTank: boolean;
  armorLevel: number;
  shieldLevel: number;
  muted: boolean;
}

export function getMissionInfo(code: number): {
  label: string;
  timerSeconds: number | null;
  timerMode: 'win' | 'lose' | null;
} {
  switch (code) {
    case 1:
      return { label: 'Tiêu diệt toàn bộ địch', timerSeconds: null, timerMode: null };
    case 2:
      return { label: 'Tiến tới cờ vàng', timerSeconds: null, timerMode: null };
    case 3:
    case 40:
    case 41:
    case 42:
      return { label: 'Cướp cờ đỏ về căn cứ', timerSeconds: null, timerMode: null };
    case 4:
      return { label: 'Diệt địch & tới cờ vàng', timerSeconds: null, timerMode: null };
    case 5:
      return { label: 'Diệt Boss & tới cờ vàng', timerSeconds: null, timerMode: null };
    case 6:
      return { label: 'Thu thập toàn bộ cờ xanh', timerSeconds: null, timerMode: null };
    case 11:
    case 12:
    case 14:
      return { label: 'Bảo vệ đồng minh & diệt địch', timerSeconds: null, timerMode: null };
    case 20:
      return { label: 'Cầm cự 40 giây', timerSeconds: 40, timerMode: 'win' };
    case 21:
      return { label: 'Cầm cự 1 phút', timerSeconds: 60, timerMode: 'win' };
    case 22:
      return { label: 'Cầm cự 2 phút', timerSeconds: 120, timerMode: 'win' };
    case 23:
      return { label: 'Cầm cự 3 phút', timerSeconds: 180, timerMode: 'win' };
    case 24:
      return { label: 'Cầm cự 5 phút', timerSeconds: 300, timerMode: 'win' };
    case 31:
      return { label: 'Phá hủy căn cứ & diệt địch', timerSeconds: null, timerMode: null };
    case 35:
      return { label: 'Lấy cờ xanh trong 1 phút', timerSeconds: 60, timerMode: 'lose' };
    case 36:
      return { label: 'Lấy cờ xanh trong 2 phút', timerSeconds: 120, timerMode: 'lose' };
    case 37:
      return { label: 'Lấy cờ xanh trong 3 phút', timerSeconds: 180, timerMode: 'lose' };
    case 53:
      return { label: 'Bảo vệ Radar đồng minh', timerSeconds: null, timerMode: null };
    case 54:
      return { label: 'Giữ Radar trong 7 phút', timerSeconds: 420, timerMode: 'win' };
    case 55:
      return { label: 'Bảo vệ Radar & diệt địch', timerSeconds: null, timerMode: null };
    case 56:
      return { label: 'Phá hủy Radar địch', timerSeconds: null, timerMode: null };
    case 57:
      return { label: 'Phá hủy Lò phản ứng địch', timerSeconds: null, timerMode: null };
    case 58:
      return { label: 'Phá hủy Radar & Lò địch', timerSeconds: null, timerMode: null };
    case 66:
      return { label: 'Phá hủy tháp pháo & diệt địch', timerSeconds: null, timerMode: null };
    default:
      return { label: 'Tiêu diệt toàn bộ địch', timerSeconds: null, timerMode: null };
  }
}

export const SAVE_STORAGE_KEY = 'tocdo_tankzors_pro_save_v1';

export function loadTankzorsSave(): TankzorsSaveData {
  const cloneDefault = (): TankzorsSaveData => ({
    ...DEFAULT_SAVE,
    ammo: { ...DEFAULT_SAVE.ammo },
    equipment: { ...DEFAULT_SAVE.equipment },
    consumables: { ...DEFAULT_SAVE.consumables },
    research: { ...DEFAULT_SAVE.research },
    completedLevels: [],
  });
  try {
    const raw = localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return cloneDefault();
    const parsed = JSON.parse(raw) as Partial<TankzorsSaveData>;
    const mine1 = Math.max(0, Number(parsed.equipment?.mine1 ?? parsed.mines ?? DEFAULT_SAVE.equipment.mine1));
    return {
      unlockedLevel: Math.max(0, Math.min(TOTAL_LEVELS - 1, Number(parsed.unlockedLevel) || 0)),
      completedLevels: Array.isArray(parsed.completedLevels)
        ? parsed.completedLevels.filter((n) => typeof n === 'number' && n >= 0 && n < TOTAL_LEVELS)
        : [],
      coins: Math.max(0, Number(parsed.coins) || 0),
      stars: Math.max(0, Number(parsed.stars) || 0),
      lives: Math.max(1, Math.min(9, Number(parsed.lives) || 3)),
      armorLevel: Math.max(0, Math.min(5, Number(parsed.armorLevel) || 0)),
      shieldLevel: Math.max(0, Math.min(5, Number(parsed.shieldLevel) || 0)),
      modernTank: Boolean(parsed.modernTank),
      radar: Boolean(parsed.radar),
      thermalLevel: Math.max(0, Math.min(4, Number(parsed.thermalLevel) || 0)),
      mines: mine1,
      equipment: {
        artillery: Math.max(0, Number(parsed.equipment?.artillery ?? DEFAULT_SAVE.equipment.artillery)),
        mine1,
        mine2: Math.max(0, Number(parsed.equipment?.mine2 ?? DEFAULT_SAVE.equipment.mine2)),
        tnt1: Math.max(0, Number(parsed.equipment?.tnt1 ?? DEFAULT_SAVE.equipment.tnt1)),
        tnt2: Math.max(0, Number(parsed.equipment?.tnt2 ?? DEFAULT_SAVE.equipment.tnt2)),
        tnt3: Math.max(0, Number(parsed.equipment?.tnt3 ?? DEFAULT_SAVE.equipment.tnt3)),
        airstrike: Math.max(0, Number(parsed.equipment?.airstrike ?? DEFAULT_SAVE.equipment.airstrike)),
      },
      consumables: {
        repair_kit: Math.max(0, Number(parsed.consumables?.repair_kit ?? DEFAULT_SAVE.consumables.repair_kit)),
        speed: Math.max(0, Number(parsed.consumables?.speed ?? DEFAULT_SAVE.consumables.speed)),
        freeze: Math.max(0, Number(parsed.consumables?.freeze ?? DEFAULT_SAVE.consumables.freeze)),
      },
      research: {
        interest: Math.max(0, Math.min(3, Number(parsed.research?.interest ?? 0))),
        bullet: Math.max(0, Math.min(3, Number(parsed.research?.bullet ?? 0))),
        artillery: Math.max(0, Math.min(3, Number(parsed.research?.artillery ?? 0))),
        mine: Math.max(0, Math.min(3, Number(parsed.research?.mine ?? 0))),
        tnt: Math.max(0, Math.min(3, Number(parsed.research?.tnt ?? 0))),
        armor: Math.max(0, Math.min(3, Number(parsed.research?.armor ?? 0))),
        shield: Math.max(0, Math.min(3, Number(parsed.research?.shield ?? 0))),
        airstrike: Math.max(0, Math.min(3, Number(parsed.research?.airstrike ?? 0))),
        ally: Math.max(0, Math.min(3, Number(parsed.research?.ally ?? 0))),
      },
      ammo: {
        plasma: Math.max(0, Number(parsed.ammo?.plasma ?? DEFAULT_SAVE.ammo.plasma)),
        double: Math.max(0, Number(parsed.ammo?.double ?? DEFAULT_SAVE.ammo.double)),
        double_plasma: Math.max(0, Number(parsed.ammo?.double_plasma ?? DEFAULT_SAVE.ammo.double_plasma)),
        ap: Math.max(0, Number(parsed.ammo?.ap ?? DEFAULT_SAVE.ammo.ap)),
        ap2: Math.max(0, Number(parsed.ammo?.ap2 ?? DEFAULT_SAVE.ammo.ap2)),
        rocket: Math.max(0, Number(parsed.ammo?.rocket ?? DEFAULT_SAVE.ammo.rocket)),
      },
      muted: Boolean(parsed.muted),
      selectedLevel: Math.max(0, Math.min(TOTAL_LEVELS - 1, Number(parsed.selectedLevel) || 0)),
    };
  } catch {
    return cloneDefault();
  }
}

export function saveTankzorsSave(data: TankzorsSaveData): void {
  try {
    localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}
