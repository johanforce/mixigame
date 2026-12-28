import type { Direction } from './tankzors/types';

export type TankPvpTeam = 'red' | 'blue';

export type TankPvpWeaponId =
  | 'light'
  | 'plasma'
  | 'double'
  | 'double_plasma'
  | 'ap'
  | 'rocket';

export type TankPvpEquipId = 'mine1' | 'mine2' | 'tnt' | 'artillery';
export type TankPvpConsumableId = 'repair_kit' | 'speed' | 'freeze';
export type TankPvpUpgradeId = 'armor' | 'shield' | 'bullet' | 'modern';

export interface TankPvpWeaponDef {
  id: TankPvpWeaponId;
  name: string;
  shortName: string;
  key: string;
  damage: number;
  speed: number;
  cooldown: number;
  armorPiercing: boolean;
  splashRadius: number;
  twin?: boolean;
  infinite?: boolean;
  pack: number;
  cost: number;
  bulletFrames: [number, number, number, number];
  sound: string;
  desc: string;
}

export const TANKPVP_COLS = 36;
export const TANKPVP_ROWS = 22;

export const TANKPVP_MAX_PER_TEAM = 4;
export const TANKPVP_MAX_SOLDIERS_PER_TEAM = 4;
export const TANKPVP_SOLDIER_RESPAWN_MS = 10_000;
export const TANKPVP_PLAYER_RESPAWN_MS = 5_000;
export const TANKPVP_PLAYER_RESPAWN_STEP_MS = 2_000;
export const TANKPVP_PLAYER_RESPAWN_MAX_MS = 29_000;

/**
 * Progressive respawn countdown: 1st death = 5s, 2nd = 7s, 3rd = 9s, ..., capped at 29s.
 */
export function computeTankPvpRespawnMs(deathCount: number): number {
  const step = Math.max(0, Math.floor(deathCount) - 1);
  return Math.min(
    TANKPVP_PLAYER_RESPAWN_MAX_MS,
    TANKPVP_PLAYER_RESPAWN_MS + step * TANKPVP_PLAYER_RESPAWN_STEP_MS,
  );
}

export const TANKPVP_START_COINS = 65; // Enough for 1-2 packs of Double or Plasma
export const TANKPVP_PASSIVE_COIN_INTERVAL_MS = 5_000;
export const TANKPVP_PASSIVE_COINS = 2;

export const TANKPVP_REWARD_SOLDIER_KILL = 15;
export const TANKPVP_REWARD_PLAYER_KILL_COINS = 45;
export const TANKPVP_REWARD_PLAYER_KILL_STARS = 1;
export const TANKPVP_REWARD_REACTOR_KILL = 80;
export const TANKPVP_REWARD_REACTOR_ASSIST = 30;
export const TANKPVP_REWARD_RADAR_KILL = 70;
export const TANKPVP_REWARD_RADAR_ASSIST = 25;
export const TANKPVP_REWARD_TURRET_KILL = 40;
export const TANKPVP_REWARD_TURRET_ASSIST = 15;

export const TANKPVP_SUDDEN_DEATH_AT_MS = 10 * 60 * 1000; // 10 minutes
export const TANKPVP_AIRSTRIKE_INTERVAL_MS = 5_000; // Every 5s in sudden death
export const TANKPVP_MAX_MATCH_DURATION_MS = 15 * 60 * 1000;

export const TANKPVP_BASE_REPAIR_COST = 25;

// Movement speeds (tiles/sec) — shared between server simulation and client prediction
export const TANKPVP_PLAYER_SPEED = 4.35;
export const TANKPVP_MODERN_SPEED = 5.2;
export const TANKPVP_SPEED_BOOST_MULT = 1.35;
export const TANKPVP_SOLDIER_SPEED = 2.65;
export const TANKPVP_SOLDIER_MODERN_SPEED = 3.15;
export const TANKPVP_SOLDIER_MODERN_HP = 7;

export const TANKPVP_SOLDIER_MODERN_THRESHOLD = 20;
export const TANKPVP_SOLDIER_PLASMA_THRESHOLD = 40;

export const TANKPVP_WEAPONS: Record<TankPvpWeaponId, TankPvpWeaponDef> = {
  light: {
    id: 'light',
    name: 'Đạn thường',
    shortName: 'Thường',
    key: '1',
    damage: 1,
    speed: 9.8,
    cooldown: 0.34,
    armorPiercing: false,
    splashRadius: 0,
    infinite: true,
    pack: 0,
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
    speed: 12.0,
    cooldown: 0.32,
    armorPiercing: false,
    splashRadius: 0.65,
    pack: 12,
    cost: 25,
    bulletFrames: [4, 5, 6, 7],
    sound: 'shell_plasma',
    desc: 'ST 2 · Nổ lan nhẹ',
  },
  double: {
    id: 'double',
    name: 'Đạn đôi',
    shortName: 'Đôi',
    key: '3',
    damage: 2,
    speed: 10.6,
    cooldown: 0.36,
    armorPiercing: false,
    splashRadius: 0,
    twin: true,
    pack: 14,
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
    speed: 12.4,
    cooldown: 0.38,
    armorPiercing: false,
    splashRadius: 0.75,
    twin: true,
    pack: 10,
    cost: 45,
    bulletFrames: [4, 5, 6, 7],
    sound: 'shell_plasma_double',
    desc: '2 tia Plasma · ST 4',
  },
  ap: {
    id: 'ap',
    name: 'Xuyên giáp AP',
    shortName: 'AP',
    key: '5',
    damage: 5,
    speed: 13.6,
    cooldown: 0.45,
    armorPiercing: true,
    splashRadius: 0,
    pack: 8,
    cost: 55,
    bulletFrames: [13, 14, 15, 16],
    sound: 'shell_ap',
    desc: 'ST 5 · Phá tường sắt cam',
  },
  rocket: {
    id: 'rocket',
    name: 'Tên lửa Rocket',
    shortName: 'Rocket',
    key: '6',
    damage: 9,
    speed: 9.2,
    cooldown: 0.6,
    armorPiercing: true,
    splashRadius: 1.45,
    pack: 4,
    cost: 85,
    bulletFrames: [8, 9, 10, 11],
    sound: 'shell_warhead',
    desc: 'ST 9 · Xuyên giáp + nổ rộng',
  },
};

export const TANKPVP_WEAPON_ORDER: TankPvpWeaponId[] = [
  'light',
  'plasma',
  'double',
  'double_plasma',
  'ap',
  'rocket',
];

export const TANKPVP_EQUIP_DEFS: Record<
  TankPvpEquipId,
  { name: string; shortName: string; key: string; cost: number; pack: number; desc: string }
> = {
  mine1: {
    name: 'Mìn TMD-5',
    shortName: 'TMD-5',
    key: 'M',
    cost: 25,
    pack: 2,
    desc: 'Mìn chống tăng (ST 6)',
  },
  mine2: {
    name: 'Mìn TMD-9',
    shortName: 'TMD-9',
    key: 'M',
    cost: 45,
    pack: 2,
    desc: 'Mìn hạng nặng (ST 12 + nổ lan)',
  },
  tnt: {
    name: 'Thuốc nổ TNT',
    shortName: 'TNT',
    key: 'T',
    cost: 45,
    pack: 1,
    desc: 'Hẹn giờ 2s · ST 18 phá công trình mạnh',
  },
  artillery: {
    name: 'Pháo kích',
    shortName: 'Pháo',
    key: 'F',
    cost: 55,
    pack: 1,
    desc: 'Bắn đạn pháo xa nổ rộng 2 ô (ST 14)',
  },
};

export const TANKPVP_CONSUMABLE_DEFS: Record<
  TankPvpConsumableId,
  { name: string; shortName: string; key: string; cost: number; desc: string }
> = {
  repair_kit: {
    name: 'Bộ sửa chữa',
    shortName: 'Sửa',
    key: 'R',
    cost: 35,
    desc: 'Hồi đầy HP & Khiên ngay giữa trận',
  },
  speed: {
    name: 'Tăng tốc (10s)',
    shortName: 'Tốc',
    key: 'E',
    cost: 30,
    desc: 'Chạy nhanh +40% trong 10 giây',
  },
  freeze: {
    name: 'Đóng băng địch',
    shortName: 'Băng',
    key: 'Q',
    cost: 75,
    desc: 'Đóng băng xe địch gần bạn 6 giây',
  },
};

export const TANKPVP_UPGRADE_DEFS: Record<
  TankPvpUpgradeId,
  { name: string; maxLevel: number; starCost: number; baseCoins: number; coinStep: number; desc: string }
> = {
  armor: {
    name: 'Nâng giáp thép',
    maxLevel: 5,
    starCost: 1,
    baseCoins: 50,
    coinStep: 25,
    desc: '+3 HP tối đa / cấp (Hồi đầy ngay)',
  },
  shield: {
    name: 'Khiên năng lượng',
    maxLevel: 5,
    starCost: 1,
    baseCoins: 55,
    coinStep: 25,
    desc: '+3 Khiên / cấp (Tự nạp khi hồi sinh)',
  },
  bullet: {
    name: 'Cường hóa đạn',
    maxLevel: 3,
    starCost: 1,
    baseCoins: 70,
    coinStep: 40,
    desc: '+1 sát thương mọi loại đạn / cấp',
  },
  modern: {
    name: 'Khung gầm Hiện đại',
    maxLevel: 1,
    starCost: 2,
    baseCoins: 140,
    coinStep: 0,
    desc: '+8 HP, chạy nhanh & +15% tốc bắn',
  },
};

export type TankPvpMapId = 'classic_front' | 'desert_fortress' | 'steel_factory';
export type TankPvpMapChoice = TankPvpMapId | 'random';

export interface TankPvpMapMeta {
  id: TankPvpMapId;
  name: string;
  subtitle: string;
  summary: string;
}

export const TANKPVP_MAP_ORDER: TankPvpMapId[] = [
  'classic_front',
  'desert_fortress',
  'steel_factory',
];

export const TANKPVP_MAPS: Record<TankPvpMapId, TankPvpMapMeta> = {
  classic_front: {
    id: 'classic_front',
    name: 'Mặt Trận Cổ Điển',
    subtitle: 'Đồng cỏ & Sa mạc trung tâm',
    summary: '3 tuyến đường cân bằng cổ điển với dải sa mạc ở giữa.',
  },
  desert_fortress: {
    id: 'desert_fortress',
    name: 'Pháo Đài Sa Mạc',
    subtitle: 'Ốc đảo trung lộ & Công sự cát',
    summary: 'Hai đại lộ cánh trên sa mạc bao quanh ốc đảo công sự ở trung tâm.',
  },
  steel_factory: {
    id: 'steel_factory',
    name: 'Xưởng Thép Đô Thị',
    subtitle: 'Hành lang thép & Lô cốt công nghiệp',
    summary: 'Khu xưởng thép nhiều ngã rẽ dọc với lô cốt sắt cam đòi hỏi hỏa lực mạnh.',
  },
};

export function resolveTankPvpMapId(choice?: TankPvpMapChoice | string | null, seed = 1): TankPvpMapId {
  if (choice && choice !== 'random' && choice in TANKPVP_MAPS) {
    return choice as TankPvpMapId;
  }
  const idx = Math.abs(Math.floor(seed || 1)) % TANKPVP_MAP_ORDER.length;
  return TANKPVP_MAP_ORDER[idx];
}

export interface TankPvpConfig {
  teams: Record<string, TankPvpTeam>;
  mapId?: TankPvpMapChoice;
}

export type TankPvpWallKind = 'none' | 'stone' | 'concrete' | 'iron_orange' | 'iron_blue' | 'tree';

export interface TankPvpTile {
  ground: 'grass' | 'sand' | 'road' | 'road_sand' | 'plate';
  wall: TankPvpWallKind;
  hp: number;
  maxHp: number;
}

export interface TankPvpStructure {
  id: string;
  team: TankPvpTeam;
  kind: 'reactor' | 'radar';
  slot: 0 | 1; // reactor 0 controls factories 0,1; reactor 1 controls factories 2,3
  gx: number;
  gy: number;
  hp: number;
  maxHp: number;
  active: boolean;
}

export interface TankPvpTurret {
  id: string;
  team: TankPvpTeam;
  lane: 'top' | 'mid' | 'bot';
  gx: number;
  gy: number;
  hp: number;
  maxHp: number;
  active: boolean;
  angle: number;
  hitFlashMs: number;
}

export interface TankPvpFactory {
  id: string;
  team: TankPvpTeam;
  slot: number; // 0..3
  linkedReactorSlot: 0 | 1;
  gx: number;
  gy: number;
  active: boolean; // false when linked reactor destroyed
  respawnTimerMs: number;
}

export interface TankPvpSpawnZone {
  team: TankPvpTeam;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  pads: Array<{ gx: number; gy: number }>;
}

export const TANKPVP_SPAWN_ZONES: Record<TankPvpTeam, TankPvpSpawnZone> = {
  red: {
    team: 'red',
    x1: 0,
    y1: 8,
    x2: 3,
    y2: 13,
    pads: [
      { gx: 2, gy: 9 },
      { gx: 2, gy: 10 },
      { gx: 2, gy: 11 },
      { gx: 2, gy: 12 },
    ],
  },
  blue: {
    team: 'blue',
    x1: TANKPVP_COLS - 4,
    y1: 8,
    x2: TANKPVP_COLS - 1,
    y2: 13,
    pads: [
      { gx: TANKPVP_COLS - 3, gy: 9 },
      { gx: TANKPVP_COLS - 3, gy: 10 },
      { gx: TANKPVP_COLS - 3, gy: 11 },
      { gx: TANKPVP_COLS - 3, gy: 12 },
    ],
  },
};

export function isInsideTeamSpawnZone(team: TankPvpTeam, gx: number, gy: number): boolean {
  const z = TANKPVP_SPAWN_ZONES[team];
  return gx >= z.x1 && gx <= z.x2 && gy >= z.y1 && gy <= z.y2;
}

export function normalizeTankPvpTeams(
  playerIds: string[],
  rawTeams?: Record<string, TankPvpTeam> | null,
): Record<string, TankPvpTeam> {
  const out: Record<string, TankPvpTeam> = {};
  let redCount = 0;
  let blueCount = 0;

  // Keep valid pre-selected teams up to max 4 per side
  for (const pid of playerIds) {
    const req = rawTeams?.[pid];
    if (req === 'red' && redCount < TANKPVP_MAX_PER_TEAM) {
      out[pid] = 'red';
      redCount += 1;
    } else if (req === 'blue' && blueCount < TANKPVP_MAX_PER_TEAM) {
      out[pid] = 'blue';
      blueCount += 1;
    }
  }

  // Auto-assign remaining players to balance teams
  for (const pid of playerIds) {
    if (out[pid]) continue;
    if (redCount <= blueCount && redCount < TANKPVP_MAX_PER_TEAM) {
      out[pid] = 'red';
      redCount += 1;
    } else if (blueCount < TANKPVP_MAX_PER_TEAM) {
      out[pid] = 'blue';
      blueCount += 1;
    } else {
      out[pid] = 'red';
      redCount += 1;
    }
  }

  return out;
}

export function buildTankPvpArena(mapId: TankPvpMapId = 'classic_front'): {
  mapId: TankPvpMapId;
  tiles: TankPvpTile[];
  structures: TankPvpStructure[];
  turrets: TankPvpTurret[];
  factories: TankPvpFactory[];
} {
  const W = TANKPVP_COLS; // 36
  const H = TANKPVP_ROWS; // 22
  const tiles: TankPvpTile[] = [];

  for (let gy = 0; gy < H; gy++) {
    for (let gx = 0; gx < W; gx++) {
      const mx = gx < W / 2 ? gx : W - 1 - gx; // mirrored x coordinate 0..17
      let ground: TankPvpTile['ground'] = 'grass';

      if (mapId === 'desert_fortress') {
        const inOasis = mx >= 12 && gy >= 7 && gy <= 14;
        if (gy === 3 || gy === 4 || gy === H - 4 || gy === H - 5) {
          ground = 'road_sand';
        } else if (mx <= 5 && gy >= 2 && gy <= H - 3) {
          ground = 'plate';
        } else if (inOasis) {
          ground = gy === 10 || gy === 11 ? 'road' : 'grass';
        } else {
          ground = 'sand';
        }
      } else if (mapId === 'steel_factory') {
        const onHighway = gy === 2 || gy === 10 || gy === 11 || gy === H - 3 || mx === 10 || mx === 11;
        const inFoundry = mx <= 6 || (mx >= 12 && gy >= 5 && gy <= H - 6);
        if (onHighway) {
          ground = 'road';
        } else if (inFoundry) {
          ground = 'plate';
        } else {
          ground = mx >= 15 ? 'road_sand' : 'grass';
        }
      } else {
        const inDesert = mx >= 14; // Wide central desert belt (cols 14..21)
        ground = inDesert ? 'sand' : 'grass';
        if (gy === 10 || gy === 11) ground = inDesert ? 'road_sand' : 'road';
        else if (mx <= 5 && gy >= 2 && gy <= H - 3) ground = 'plate';
      }

      tiles.push({ ground, wall: 'none', hp: 0, maxHp: 0 });
    }
  }

  const setWall = (mx: number, gy: number, wall: TankPvpWallKind) => {
    const hp =
      wall === 'stone' ? 3 : wall === 'concrete' ? 6 : wall === 'iron_orange' ? 10 : wall === 'tree' ? 2 : 9999;
    const apply = (gx: number, y: number) => {
      if (gx < 0 || gx >= W || y < 0 || y >= H) return;
      const t = tiles[y * W + gx];
      t.wall = wall;
      t.hp = hp;
      t.maxHp = hp;
    };
    apply(mx, gy);
    apply(W - 1 - mx, gy);
  };

  // Perimeter border (iron blue indestructible)
  for (let mx = 0; mx < W / 2; mx++) {
    setWall(mx, 0, 'iron_blue');
    setWall(mx, H - 1, 'iron_blue');
  }
  for (let gy = 0; gy < H; gy++) {
    setWall(0, gy, 'iron_blue');
  }

  // === SHARED BASE ANTI-SNIPE BULKHEAD (Keeps Radar & Reactors safe from cross-map shots) ===
  setWall(4, 9, 'iron_orange');
  setWall(4, 10, 'iron_blue');
  setWall(4, 11, 'iron_blue');
  setWall(4, 12, 'iron_orange');
  setWall(5, 10, 'concrete');
  setWall(5, 11, 'concrete');
  setWall(3, 2, 'concrete');
  setWall(3, 3, 'stone');
  setWall(3, 18, 'stone');
  setWall(3, 19, 'concrete');
  setWall(6, 2, 'iron_blue');
  setWall(6, 19, 'iron_blue');

  let turretCoords: {
    top: { mx: number; gy: number };
    mid: { mx: number; gy: number };
    bot: { mx: number; gy: number };
  };

  if (mapId === 'desert_fortress') {
    // Map 2: Pháo Đài Sa Mạc — twin desert outer highways + diagonal oasis citadel
    turretCoords = {
      top: { mx: 9, gy: 3 },
      mid: { mx: 7, gy: 10 },
      bot: { mx: 9, gy: H - 4 },
    };

    // Base courtyard baffles
    setWall(1, 6, 'stone');
    setWall(1, 15, 'stone');
    setWall(6, 6, 'concrete');
    setWall(6, 15, 'concrete');

    // Outer canyon dunes framing the Top & Bottom desert highways (rows 1..4 & 17..20)
    setWall(8, 1, 'stone');
    setWall(8, 5, 'concrete');
    setWall(8, 16, 'concrete');
    setWall(8, 20, 'stone');

    setWall(11, 2, 'iron_orange');
    setWall(11, 6, 'stone');
    setWall(11, 15, 'stone');
    setWall(11, 19, 'iron_orange');

    setWall(13, 1, 'stone');
    setWall(13, 4, 'stone');
    setWall(13, 17, 'stone');
    setWall(13, 20, 'stone');

    // Central Oasis fortress walls (breakable gates + diamond steel pillars)
    setWall(10, 9, 'tree');
    setWall(10, 12, 'tree');
    setWall(12, 8, 'concrete');
    setWall(12, 13, 'concrete');
    setWall(13, 10, 'stone');
    setWall(13, 11, 'stone');

    setWall(14, 7, 'tree');
    setWall(14, 9, 'stone');
    setWall(14, 12, 'stone');
    setWall(14, 14, 'tree');

    setWall(15, 2, 'concrete');
    setWall(15, 5, 'stone');
    setWall(15, 8, 'iron_orange');
    setWall(15, 13, 'iron_orange');
    setWall(15, 16, 'stone');
    setWall(15, 19, 'concrete');

    setWall(16, 10, 'tree');
    setWall(16, 11, 'tree');

    // Centerline desert ruins (open flank lanes, guarded center choke)
    setWall(17, 2, 'stone');
    setWall(17, 5, 'iron_blue');
    setWall(17, 9, 'concrete');
    setWall(17, 12, 'concrete');
    setWall(17, 16, 'iron_blue');
    setWall(17, 19, 'stone');
  } else if (mapId === 'steel_factory') {
    // Map 3: Xưởng Thép Đô Thị — urban industrial grid with heavy steel bunkers & vertical avenues
    turretCoords = {
      top: { mx: 8, gy: 5 },
      mid: { mx: 10, gy: 10 },
      bot: { mx: 8, gy: H - 6 },
    };

    // Reinforced base yard blocks
    setWall(1, 6, 'iron_orange');
    setWall(1, 15, 'iron_orange');
    setWall(6, 5, 'concrete');
    setWall(6, 8, 'stone');
    setWall(6, 13, 'stone');
    setWall(6, 16, 'concrete');

    // Industrial warehouse blocks along cols 8..9 (keeping avenue col 10..11 fast)
    setWall(8, 1, 'concrete');
    setWall(8, 3, 'stone');
    setWall(8, 8, 'iron_blue');
    setWall(8, 13, 'iron_blue');
    setWall(8, 18, 'stone');
    setWall(8, 20, 'concrete');

    setWall(9, 7, 'stone');
    setWall(9, 14, 'stone');

    // Vertical cross-avenue barricades (cols 12..13)
    setWall(12, 1, 'stone');
    setWall(12, 4, 'iron_orange');
    setWall(12, 7, 'concrete');
    setWall(12, 14, 'concrete');
    setWall(12, 17, 'iron_orange');
    setWall(12, 20, 'stone');

    // Central steel foundry bunkers (AP/Rocket breaks iron_orange or flank around)
    setWall(14, 3, 'concrete');
    setWall(14, 6, 'stone');
    setWall(14, 9, 'iron_orange');
    setWall(14, 12, 'iron_orange');
    setWall(14, 15, 'stone');
    setWall(14, 18, 'concrete');

    setWall(15, 7, 'tree');
    setWall(15, 14, 'tree');

    setWall(16, 2, 'stone');
    setWall(16, 5, 'concrete');
    setWall(16, 8, 'stone');
    setWall(16, 13, 'stone');
    setWall(16, 16, 'concrete');
    setWall(16, 19, 'stone');

    // Central steel foundry core divider (mid lane features breakable concrete bridge)
    setWall(17, 4, 'iron_blue');
    setWall(17, 7, 'stone');
    setWall(17, 10, 'concrete');
    setWall(17, 11, 'concrete');
    setWall(17, 14, 'stone');
    setWall(17, 17, 'iron_blue');
  } else {
    // Map 1: Mặt Trận Cổ Điển — classic balanced 3-lane arena
    turretCoords = {
      top: { mx: 8, gy: 2 },
      mid: { mx: 8, gy: 10 },
      bot: { mx: 8, gy: H - 3 },
    };

    // Reactor flank bunkers & column-1 radar baffle (keeps column 2 open for defenders)
    setWall(1, 6, 'concrete');
    setWall(1, 15, 'concrete');
    setWall(6, 5, 'stone');
    setWall(6, 7, 'stone');
    setWall(6, 14, 'stone');
    setWall(6, 16, 'stone');

    // Outer highway staggered baffles (keeping lane rows 1..3 and 18..20 smooth around turrets at x=8)
    setWall(5, 1, 'stone');
    setWall(10, 1, 'concrete');
    setWall(13, 1, 'stone');
    setWall(5, 20, 'stone');
    setWall(10, 20, 'concrete');
    setWall(13, 20, 'stone');

    // Turret forecourt flanking cover
    setWall(10, 4, 'concrete');
    setWall(10, 17, 'concrete');
    setWall(11, 7, 'tree');
    setWall(11, 8, 'iron_orange');
    setWall(11, 13, 'iron_orange');
    setWall(11, 14, 'tree');

    // Inner anti-snipe bastions
    setWall(12, 5, 'concrete');
    setWall(12, 10, 'iron_blue');
    setWall(12, 11, 'iron_blue');
    setWall(12, 16, 'concrete');

    // Approach cover outside desert edge
    setWall(13, 2, 'stone');
    setWall(13, 6, 'stone');
    setWall(13, 15, 'stone');
    setWall(13, 19, 'stone');

    // Wide central desert arena flanking pockets (cols 14..21)
    setWall(14, 4, 'iron_orange');
    setWall(14, 9, 'tree');
    setWall(14, 12, 'tree');
    setWall(14, 17, 'iron_orange');

    setWall(15, 2, 'stone');
    setWall(15, 7, 'stone');
    setWall(15, 14, 'stone');
    setWall(15, 19, 'stone');

    setWall(16, 5, 'concrete');
    setWall(16, 9, 'tree');
    setWall(16, 12, 'tree');
    setWall(16, 16, 'concrete');

    // Centerline fortress divider
    setWall(17, 3, 'stone');
    setWall(17, 6, 'tree');
    setWall(17, 10, 'iron_blue');
    setWall(17, 11, 'iron_blue');
    setWall(17, 15, 'tree');
    setWall(17, 18, 'stone');
  }

  const structures: TankPvpStructure[] = [
    // Red (Left)
    { id: 'red_reactor_0', team: 'red', kind: 'reactor', slot: 0, gx: 1, gy: 2, hp: 42, maxHp: 42, active: true },
    { id: 'red_reactor_1', team: 'red', kind: 'reactor', slot: 1, gx: 1, gy: H - 3, hp: 42, maxHp: 42, active: true },
    { id: 'red_radar', team: 'red', kind: 'radar', slot: 0, gx: 1, gy: 10, hp: 36, maxHp: 36, active: true },
    // Blue (Right)
    { id: 'blue_reactor_0', team: 'blue', kind: 'reactor', slot: 0, gx: W - 2, gy: 2, hp: 42, maxHp: 42, active: true },
    { id: 'blue_reactor_1', team: 'blue', kind: 'reactor', slot: 1, gx: W - 2, gy: H - 3, hp: 42, maxHp: 42, active: true },
    { id: 'blue_radar', team: 'blue', kind: 'radar', slot: 0, gx: W - 2, gy: 10, hp: 36, maxHp: 36, active: true },
  ];

  // 3 defensive gun turrets per team guarding Top, Mid, and Bottom lanes
  const turrets: TankPvpTurret[] = [
    { id: 'red_turret_top', team: 'red', lane: 'top', gx: turretCoords.top.mx, gy: turretCoords.top.gy, hp: 18, maxHp: 18, active: true, angle: Math.PI * 1.5, hitFlashMs: 0 },
    { id: 'red_turret_mid', team: 'red', lane: 'mid', gx: turretCoords.mid.mx, gy: turretCoords.mid.gy, hp: 18, maxHp: 18, active: true, angle: Math.PI * 1.5, hitFlashMs: 0 },
    { id: 'red_turret_bot', team: 'red', lane: 'bot', gx: turretCoords.bot.mx, gy: turretCoords.bot.gy, hp: 18, maxHp: 18, active: true, angle: Math.PI * 1.5, hitFlashMs: 0 },

    { id: 'blue_turret_top', team: 'blue', lane: 'top', gx: W - 1 - turretCoords.top.mx, gy: turretCoords.top.gy, hp: 18, maxHp: 18, active: true, angle: Math.PI * 0.5, hitFlashMs: 0 },
    { id: 'blue_turret_mid', team: 'blue', lane: 'mid', gx: W - 1 - turretCoords.mid.mx, gy: turretCoords.mid.gy, hp: 18, maxHp: 18, active: true, angle: Math.PI * 0.5, hitFlashMs: 0 },
    { id: 'blue_turret_bot', team: 'blue', lane: 'bot', gx: W - 1 - turretCoords.bot.mx, gy: turretCoords.bot.gy, hp: 18, maxHp: 18, active: true, angle: Math.PI * 0.5, hitFlashMs: 0 },
  ];

  // Clear tiles around structures and turrets
  for (const s of structures) {
    const t = tiles[s.gy * W + s.gx];
    t.wall = 'none';
    t.hp = 0;
    t.maxHp = 0;
  }
  for (const tur of turrets) {
    const t = tiles[tur.gy * W + tur.gx];
    t.wall = 'none';
    t.hp = 0;
    t.maxHp = 0;
    if (tur.lane !== 'mid') t.ground = 'plate';
  }

  // 4 soldier factories per team (2 top controlled by reactor 0, 2 bottom controlled by reactor 1)
  const factories: TankPvpFactory[] = [
    { id: 'red_fac_0', team: 'red', slot: 0, linkedReactorSlot: 0, gx: 4, gy: 2, active: true, respawnTimerMs: 0 },
    { id: 'red_fac_1', team: 'red', slot: 1, linkedReactorSlot: 0, gx: 4, gy: 5, active: true, respawnTimerMs: 0 },
    { id: 'red_fac_2', team: 'red', slot: 2, linkedReactorSlot: 1, gx: 4, gy: H - 6, active: true, respawnTimerMs: 0 },
    { id: 'red_fac_3', team: 'red', slot: 3, linkedReactorSlot: 1, gx: 4, gy: H - 3, active: true, respawnTimerMs: 0 },

    { id: 'blue_fac_0', team: 'blue', slot: 0, linkedReactorSlot: 0, gx: W - 5, gy: 2, active: true, respawnTimerMs: 0 },
    { id: 'blue_fac_1', team: 'blue', slot: 1, linkedReactorSlot: 0, gx: W - 5, gy: 5, active: true, respawnTimerMs: 0 },
    { id: 'blue_fac_2', team: 'blue', slot: 2, linkedReactorSlot: 1, gx: W - 5, gy: H - 6, active: true, respawnTimerMs: 0 },
    { id: 'blue_fac_3', team: 'blue', slot: 3, linkedReactorSlot: 1, gx: W - 5, gy: H - 3, active: true, respawnTimerMs: 0 },
  ];

  for (const f of factories) {
    const t = tiles[f.gy * W + f.gx];
    t.wall = 'none';
    t.hp = 0;
    t.maxHp = 0;
    t.ground = 'plate';
  }

  for (const z of [TANKPVP_SPAWN_ZONES.red, TANKPVP_SPAWN_ZONES.blue]) {
    for (let gy = z.y1; gy <= z.y2; gy++) {
      for (let gx = z.x1; gx <= z.x2; gx++) {
        if (gx === 0 || gx === W - 1) continue;
        const t = tiles[gy * W + gx];
        if (t.wall !== 'iron_blue') {
          t.wall = 'none';
          t.hp = 0;
          t.maxHp = 0;
        }
        t.ground = 'plate';
      }
    }
  }

  return { mapId, tiles, structures, turrets, factories };
}

export interface TankPvpPlayerPublic {
  playerId: string;
  name: string;
  avatarId: number;
  isBot?: boolean;
  team: TankPvpTeam;
  slotIndex: number;
  alive: boolean;
  permanentlyEliminated: boolean;
  respawnTimerMs: number;
  x: number;
  y: number;
  gx: number;
  gy: number;
  moving: boolean;
  targetGx: number;
  targetGy: number;
  dir: Direction;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  coins: number;
  coinsEarned: number;
  stars: number;
  starsEarned: number;
  kills: number;
  soldierKills: number;
  deaths: number;
  damageDealt: number;
  damageTaken: number;
  activeWeapon: TankPvpWeaponId;
  ammo: Record<Exclude<TankPvpWeaponId, 'light'>, number>;
  equipment: Record<TankPvpEquipId, number>;
  consumables: Record<TankPvpConsumableId, number>;
  upgrades: Record<TankPvpUpgradeId, number>;
  inBaseZone: boolean;
  canShop: boolean;
  speedBoostMs: number;
  freezeMs: number;
  invulnMs: number;
  hitFlashMs: number;
}

export interface TankPvpSoldierPublic {
  id: string;
  team: TankPvpTeam;
  factorySlot: number;
  modernChassis?: boolean;
  weapon?: 'light' | 'plasma';
  x: number;
  y: number;
  gx: number;
  gy: number;
  moving: boolean;
  targetGx: number;
  targetGy: number;
  dir: Direction;
  hp: number;
  maxHp: number;
  freezeMs: number;
  hitFlashMs: number;
}

export interface TankPvpBulletPublic {
  id: string;
  team: TankPvpTeam;
  weapon: TankPvpWeaponId;
  x: number;
  y: number;
  dir: Direction;
}

export interface TankPvpMinePublic {
  id: string;
  team: TankPvpTeam;
  tier: 1 | 2;
  gx: number;
  gy: number;
}

export interface TankPvpBombPublic {
  id: string;
  team: TankPvpTeam;
  gx: number;
  gy: number;
  fuseMs: number;
  maxFuseMs: number;
  radius: number;
}

export interface TankPvpAirstrikePublic {
  id: string;
  x: number;
  y: number;
  dirX: 1 | -1;
}

export interface TankPvpEventPublic {
  id: string;
  kind: 'expl_small' | 'expl_big' | 'expl_plasma' | 'expl_big_red' | 'float';
  x: number;
  y: number;
  size?: number;
  text?: string;
  color?: string;
  sfx?: string;
}

export interface TankPvpPublicState {
  phase: 'playing' | 'match_end';
  mapId?: TankPvpMapId;
  winnerTeam: TankPvpTeam | 'draw' | null;
  winReason: string | null;
  elapsedMs: number;
  suddenDeath: boolean;
  timeToSuddenDeathMs: number;
  nextAirstrikeInMs: number;
  width: number;
  height: number;
  tilesVersion?: number;
  tiles?: TankPvpTile[];
  structures: TankPvpStructure[];
  turrets?: TankPvpTurret[];
  factories: TankPvpFactory[];
  players: TankPvpPlayerPublic[];
  soldiers: TankPvpSoldierPublic[];
  bullets: TankPvpBulletPublic[];
  mines: TankPvpMinePublic[];
  bombs: TankPvpBombPublic[];
  airstrikes: TankPvpAirstrikePublic[];
  events: TankPvpEventPublic[];
  killFeed: Array<{ id: string; text: string; createdAt: number }>;
  teamStats: Record<
    TankPvpTeam,
    {
      reactorsAlive: number;
      radarAlive: boolean;
      turretsAlive?: number;
      factoriesAlive: number;
      soldiersAlive: number;
      playersAlive: number;
      enemyTankKills?: number;
      soldierTier?: 0 | 1 | 2;
      kills: number;
      deaths: number;
      damageDealt: number;
      damageTaken: number;
      coinsEarned: number;
      starsEarned: number;
    }
  >;
}
