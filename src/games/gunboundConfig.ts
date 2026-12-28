export type GunboundTeam = 'red' | 'blue';

export type GunboundMobileId =
  | 'armor'
  | 'mage'
  | 'aduka'
  | 'boomer'
  | 'lightning'
  | 'bigfoot';

export type GunboundMapId =
  | 'miramo'
  | 'sea_of_hero'
  | 'metamine'
  | 'adium_root';

export type GunboundMapChoice = GunboundMapId | 'random';

export type GunboundShotType = 's1' | 's2' | 'ss';

export type GunboundItemId = 'dual' | 'dual_plus' | 'teleport' | 'power_up' | 'repair';

export type GunboundBotDifficulty = 'easy' | 'medium' | 'hard';

export type GunboundTurnOrderMode = 'team_alternate' | 'classic_delay';

export const GB_WORLD_W = 1600;
export const GB_WORLD_H = 820;
export const GB_TERRAIN_SCALE = 2; // Logical collision grid: 800 x 410
export const GB_GRID_W = GB_WORLD_W / GB_TERRAIN_SCALE; // 800
export const GB_GRID_H = GB_WORLD_H / GB_TERRAIN_SCALE; // 410

export const GB_MAX_PER_TEAM = 4;
export const GB_TURN_TIME_MS = 20_000;
export const GB_DELAY_PER_SEC = 10;
export const GB_PASS_DELAY = 250;
export const GB_TIMEOUT_DELAY = 200;
export const GB_MAX_WIND_POWER = 26;
export const GB_GRAVITY = 380; // px/s^2 in world coords
export const GB_MAX_LAUNCH_SPEED = 900; // px/s at 100% power
export const GB_WIND_ACCEL_UNIT = 13.5; // px/s^2 per wind unit

export interface GunboundShotDef {
  id: GunboundShotType;
  label: string;
  name: string;
  damage: number;
  blastRadius: number;
  craterRadius: number;
  count: number;
  delay: number;
  spreadDeg?: number;
  burstIntervalMs?: number;
  thorCharge?: number;
  special?:
    | 'none'
    | 'armor_ss'
    | 'mage_s2'
    | 'mage_ss'
    | 'aduka_thor'
    | 'boomer_backshot'
    | 'boomer_ss'
    | 'lightning_bolt'
    | 'cluster';
}

export interface GunboundMobileDef {
  id: GunboundMobileId;
  name: string;
  classLabel: string;
  summary: string;
  maxHp: number;
  maxShield: number;
  shieldRegenPerTurn: number;
  defense: number; // % reduction (0..0.15)
  moveFuel: number; // horizontal px per turn
  angleMin: number; // degrees above horizontal
  angleMax: number;
  windFactor: number;
  gravityFactor: number;
  primaryColor: string;
  accentColor: string;
  shots: Record<GunboundShotType, GunboundShotDef>;
  ssUnlockTurn: number; // starts available on player's Nth turn (0 = ready after 2 turns)
}

export const GB_MOBILE_ORDER: GunboundMobileId[] = [
  'armor',
  'mage',
  'aduka',
  'boomer',
  'lightning',
  'bigfoot',
];

export const GB_MOBILES: Record<GunboundMobileId, GunboundMobileDef> = {
  armor: {
    id: 'armor',
    name: 'Armor',
    classLabel: 'Cơ khí · Nổ',
    summary: 'Hỏa lực lớn, đào hố chuẩn và đạn SS giãn nổ cực mạnh.',
    maxHp: 1000,
    maxShield: 0,
    shieldRegenPerTurn: 0,
    defense: 0.08,
    moveFuel: 130,
    angleMin: 10,
    angleMax: 55,
    windFactor: 1.0,
    gravityFactor: 1.0,
    primaryColor: '#475569',
    accentColor: '#f59e0b',
    ssUnlockTurn: 2,
    shots: {
      s1: {
        id: 's1',
        label: 'S1',
        name: 'Đại bác nặng',
        damage: 170,
        blastRadius: 56,
        craterRadius: 34,
        count: 1,
        delay: 750,
        special: 'none',
      },
      s2: {
        id: 's2',
        label: 'S2',
        name: 'Song pháo xuyên giáp',
        damage: 145,
        blastRadius: 48,
        craterRadius: 30,
        count: 2,
        delay: 900,
        burstIntervalMs: 220,
        special: 'none',
      },
      ss: {
        id: 'ss',
        label: 'SS',
        name: 'Bom giãn nở Titan',
        damage: 340,
        blastRadius: 88,
        craterRadius: 56,
        count: 1,
        delay: 1200,
        special: 'armor_ss',
      },
    },
  },
  mage: {
    id: 'mage',
    name: 'Mage',
    classLabel: 'Khiên · Tia sáng',
    summary: 'Có khiên tự hồi mỗi lượt, đạn kép xoắn đẹp và SS xuyên khiên.',
    maxHp: 780,
    maxShield: 260,
    shieldRegenPerTurn: 45,
    defense: 0.04,
    moveFuel: 155,
    angleMin: 15,
    angleMax: 50,
    windFactor: 0.92,
    gravityFactor: 0.96,
    primaryColor: '#312e81',
    accentColor: '#38bdf8',
    ssUnlockTurn: 2,
    shots: {
      s1: {
        id: 's1',
        label: 'S1',
        name: 'Cầu năng lượng',
        damage: 165,
        blastRadius: 46,
        craterRadius: 24,
        count: 1,
        delay: 740,
        special: 'none',
      },
      s2: {
        id: 's2',
        label: 'S2',
        name: 'Song cầu xoắn',
        damage: 130,
        blastRadius: 42,
        craterRadius: 22,
        count: 2,
        delay: 880,
        burstIntervalMs: 120,
        special: 'mage_s2',
      },
      ss: {
        id: 'ss',
        label: 'SS',
        name: 'Phá khiên Thiên Hà',
        damage: 310,
        blastRadius: 72,
        craterRadius: 34,
        count: 1,
        delay: 1180,
        special: 'mage_ss',
      },
    },
  },
  aduka: {
    id: 'aduka',
    name: 'Aduka',
    classLabel: 'Sinh học · Thor',
    summary: 'Gọi tia Thor từ vệ tinh trời! Thor cấp càng cao bắn càng khủng.',
    maxHp: 960,
    maxShield: 0,
    shieldRegenPerTurn: 0,
    defense: 0.06,
    moveFuel: 145,
    angleMin: 10,
    angleMax: 55,
    windFactor: 1.0,
    gravityFactor: 0.98,
    primaryColor: '#1e293b',
    accentColor: '#a855f7',
    ssUnlockTurn: 2,
    shots: {
      s1: {
        id: 's1',
        label: 'S1',
        name: 'Đạn kích điện',
        damage: 130,
        blastRadius: 36,
        craterRadius: 18,
        count: 1,
        delay: 720,
        thorCharge: 0.35,
        special: 'none',
      },
      s2: {
        id: 's2',
        label: 'S2',
        name: 'Tia Thor vệ tinh',
        damage: 115,
        blastRadius: 48,
        craterRadius: 16,
        count: 1,
        delay: 880,
        thorCharge: 0.95,
        special: 'aduka_thor',
      },
      ss: {
        id: 'ss',
        label: 'SS',
        name: 'Pháo quỹ đạo Thor',
        damage: 210,
        blastRadius: 78,
        craterRadius: 28,
        count: 1,
        delay: 1240,
        thorCharge: 1.3,
        special: 'aduka_thor',
      },
    },
  },
  boomer: {
    id: 'boomer',
    name: 'Boomer',
    classLabel: 'Sinh học · Gió',
    summary: 'Ăn gió mạnh, sát thương cao, thưởng thêm khi bắn móc từ phía sau.',
    maxHp: 850,
    maxShield: 0,
    shieldRegenPerTurn: 0,
    defense: 0.02,
    moveFuel: 165,
    angleMin: 5,
    angleMax: 85,
    windFactor: 1.55,
    gravityFactor: 0.82,
    primaryColor: '#78350f',
    accentColor: '#facc15',
    ssUnlockTurn: 2,
    shots: {
      s1: {
        id: 's1',
        label: 'S1',
        name: 'Boomerang tốc độ',
        damage: 175,
        blastRadius: 42,
        craterRadius: 18,
        count: 1,
        delay: 700,
        special: 'boomer_backshot',
      },
      s2: {
        id: 's2',
        label: 'S2',
        name: 'Tứ kiếm hồi quy',
        damage: 78,
        blastRadius: 34,
        craterRadius: 14,
        count: 4,
        delay: 860,
        spreadDeg: 3.5,
        burstIntervalMs: 110,
        special: 'boomer_backshot',
      },
      ss: {
        id: 'ss',
        label: 'SS',
        name: 'Hoàng kim hồi phong',
        damage: 325,
        blastRadius: 68,
        craterRadius: 26,
        count: 1,
        delay: 1160,
        special: 'boomer_ss',
      },
    },
  },
  lightning: {
    id: 'lightning',
    name: 'Lightning',
    classLabel: 'Cơ khí · Sấm sét',
    summary: 'Gọi sét giáng từ trời khi chạm đất, khắc chế xe cơ khí.',
    maxHp: 820,
    maxShield: 160,
    shieldRegenPerTurn: 25,
    defense: 0.03,
    moveFuel: 160,
    angleMin: 18,
    angleMax: 52,
    windFactor: 1.0,
    gravityFactor: 0.96,
    primaryColor: '#0f172a',
    accentColor: '#22d3ee',
    ssUnlockTurn: 2,
    shots: {
      s1: {
        id: 's1',
        label: 'S1',
        name: 'Tia sét đơn',
        damage: 155,
        blastRadius: 44,
        craterRadius: 22,
        count: 1,
        delay: 730,
        thorCharge: 0.2,
        special: 'lightning_bolt',
      },
      s2: {
        id: 's2',
        label: 'S2',
        name: 'Song lôi giáng thế',
        damage: 118,
        blastRadius: 46,
        craterRadius: 20,
        count: 2,
        delay: 890,
        burstIntervalMs: 220,
        thorCharge: 0.35,
        special: 'lightning_bolt',
      },
      ss: {
        id: 'ss',
        label: 'SS',
        name: 'Tam lôi hủy diệt',
        damage: 115,
        blastRadius: 58,
        craterRadius: 24,
        count: 3,
        delay: 1200,
        spreadDeg: 6,
        burstIntervalMs: 180,
        thorCharge: 0.5,
        special: 'lightning_bolt',
      },
    },
  },
  bigfoot: {
    id: 'bigfoot',
    name: 'Bigfoot',
    classLabel: 'Sinh học · Đào hố',
    summary: 'Máu trâu, phóng chùm tên lửa cày nát địa hình cực dễ Bunge!',
    maxHp: 1150,
    maxShield: 0,
    shieldRegenPerTurn: 0,
    defense: 0.1,
    moveFuel: 150,
    angleMin: 20,
    angleMax: 50,
    windFactor: 1.05,
    gravityFactor: 1.02,
    primaryColor: '#14532d',
    accentColor: '#fb923c',
    ssUnlockTurn: 2,
    shots: {
      s1: {
        id: 's1',
        label: 'S1',
        name: 'Chùm 4 tên lửa',
        damage: 58,
        blastRadius: 44,
        craterRadius: 28,
        count: 4,
        delay: 780,
        spreadDeg: 4.5,
        burstIntervalMs: 90,
        special: 'cluster',
      },
      s2: {
        id: 's2',
        label: 'S2',
        name: 'Mưa 6 lựu đạn',
        damage: 52,
        blastRadius: 48,
        craterRadius: 32,
        count: 6,
        delay: 950,
        spreadDeg: 6,
        burstIntervalMs: 80,
        special: 'cluster',
      },
      ss: {
        id: 'ss',
        label: 'SS',
        name: 'Bão 9 đầu đạn',
        damage: 56,
        blastRadius: 56,
        craterRadius: 36,
        count: 9,
        delay: 1280,
        spreadDeg: 7.5,
        burstIntervalMs: 65,
        special: 'cluster',
      },
    },
  },
};

export interface GunboundItemDef {
  id: GunboundItemId;
  name: string;
  shortLabel: string;
  desc: string;
  delay: number;
  startQty: number;
  accent: string;
}

export const GB_ITEM_ORDER: GunboundItemId[] = [
  'dual',
  'dual_plus',
  'teleport',
  'power_up',
  'repair',
];

export const GB_ITEMS: Record<GunboundItemId, GunboundItemDef> = {
  dual: {
    id: 'dual',
    name: 'Bắn đôi',
    shortLabel: 'Dual',
    desc: 'Bắn 2 loạt đạn đã chọn liên tiếp trong cùng một lượt.',
    delay: 580,
    startQty: 1,
    accent: '#f59e0b',
  },
  dual_plus: {
    id: 'dual_plus',
    name: 'Đôi S1+S2',
    shortLabel: 'Dual+',
    desc: 'Tự động bắn S1 rồi nối tiếp bằng S2.',
    delay: 420,
    startQty: 1,
    accent: '#fb7185',
  },
  teleport: {
    id: 'teleport',
    name: 'Dịch chuyển',
    shortLabel: 'Tele',
    desc: 'Bắn pháo định vị để dịch chuyển xe đến nơi đạn rơi.',
    delay: 320,
    startQty: 1,
    accent: '#38bdf8',
  },
  power_up: {
    id: 'power_up',
    name: 'Tăng lực',
    shortLabel: '+40%',
    desc: 'Tăng 40% sát thương cho phát bắn trong lượt này.',
    delay: 280,
    startQty: 1,
    accent: '#facc15',
  },
  repair: {
    id: 'repair',
    name: 'Sửa chữa',
    shortLabel: '+200',
    desc: 'Hồi ngay 200 HP cho xe của bạn.',
    delay: 320,
    startQty: 1,
    accent: '#4ade80',
  },
};

export interface GunboundMapDef {
  id: GunboundMapId;
  name: string;
  desc: string;
  skyTop: string;
  skyMid: string;
  skyBottom: string;
  cloudColor: string;
  waterTop: string;
  waterBottom: string;
  crustColor: string;
  soilTop: string;
  soilBottom: string;
  rockColor: string;
  sunColor: string;
  startThorLevel: number;
}

export const GB_MAP_ORDER: GunboundMapId[] = [
  'miramo',
  'sea_of_hero',
  'metamine',
  'adium_root',
];

export const GB_MAPS: Record<GunboundMapId, GunboundMapDef> = {
  miramo: {
    id: 'miramo',
    name: 'Miramo Town',
    desc: 'Đồi cỏ ngập nắng và cầu đá cổ điển — dễ làm quen, cân bằng.',
    skyTop: '#2563eb',
    skyMid: '#60a5fa',
    skyBottom: '#dbeafe',
    cloudColor: 'rgba(255,255,255,0.82)',
    waterTop: '#0284c7',
    waterBottom: '#0c4a6e',
    crustColor: '#4ade80',
    soilTop: '#b45309',
    soilBottom: '#78350f',
    rockColor: '#57534e',
    sunColor: '#fef08a',
    startThorLevel: 1,
  },
  sea_of_hero: {
    id: 'sea_of_hero',
    name: 'Sea of Hero',
    desc: 'Hai pháo đài đá trên mặt biển sâu — thiên đường Bunge!',
    skyTop: '#0369a1',
    skyMid: '#38bdf8',
    skyBottom: '#bae6fd',
    cloudColor: 'rgba(240,249,255,0.84)',
    waterTop: '#0369a1',
    waterBottom: '#082f49',
    crustColor: '#fde68a',
    soilTop: '#d6d3d1',
    soilBottom: '#78716c',
    rockColor: '#44403c',
    sunColor: '#fef9c3',
    startThorLevel: 1,
  },
  metamine: {
    id: 'metamine',
    name: 'Metamine',
    desc: 'Hẻm núi đá sắt dựng đứng — tuyệt đỉnh bắn góc cao.',
    skyTop: '#1e1b4b',
    skyMid: '#4c1d95',
    skyBottom: '#f59e0b',
    cloudColor: 'rgba(254,215,170,0.45)',
    waterTop: '#9a3412',
    waterBottom: '#431407',
    crustColor: '#f59e0b',
    soilTop: '#64748b',
    soilBottom: '#334155',
    rockColor: '#1e293b',
    sunColor: '#fdba74',
    startThorLevel: 2,
  },
  adium_root: {
    id: 'adium_root',
    name: 'Adium Root',
    desc: 'Đảo cổ nổi giữa tầng mây sấm — Thor mạnh ngay từ đầu!',
    skyTop: '#0f172a',
    skyMid: '#1e3a5f',
    skyBottom: '#38bdf8',
    cloudColor: 'rgba(226,232,240,0.52)',
    waterTop: '#0f766e',
    waterBottom: '#042f2e',
    crustColor: '#34d399',
    soilTop: '#52525b',
    soilBottom: '#27272a',
    rockColor: '#18181b',
    sunColor: '#e0f2fe',
    startThorLevel: 2,
  },
};

export interface GunboundConfig {
  teams: Record<string, GunboundTeam>;
  mobiles: Record<string, GunboundMobileId>;
  mapId: GunboundMapChoice;
  botRedCount?: number;
  botBlueCount?: number;
  botDifficulty?: GunboundBotDifficulty;
  turnOrderMode?: GunboundTurnOrderMode;
}

export interface GunboundCrater {
  id: number;
  x: number; // world px
  y: number;
  r: number; // world px
}

export interface GunboundPlayerPublic {
  playerId: string;
  name: string;
  avatar: number;
  isBot?: boolean;
  team: GunboundTeam;
  mobile: GunboundMobileId;
  x: number;
  y: number;
  angle: number; // degrees above horizontal (relative to facing)
  facing: 1 | -1;
  slopeDeg: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  alive: boolean;
  delay: number;
  fuel: number;
  maxFuel: number;
  turnsTaken: number;
  selectedShot: GunboundShotType;
  lastPower: number; // 0..100 marker
  activeItem: GunboundItemId | null;
  items: Record<GunboundItemId, number>;
  kills: number;
  bunges: number;
  damageDealt: number;
  fallsOut: boolean;
}

export interface GunboundProjectilePublic {
  id: string;
  ownerId: string;
  team: GunboundTeam;
  mobile: GunboundMobileId;
  shot: GunboundShotType;
  isTeleport: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  golden: boolean;
}

export interface GunboundEventPublic {
  id: string;
  kind:
    | 'explosion'
    | 'thor_beam'
    | 'lightning'
    | 'float'
    | 'bunge'
    | 'teleport'
    | 'heal'
    | 'shot_sfx';
  x: number;
  y: number;
  tx?: number;
  ty?: number;
  r?: number;
  text?: string;
  color?: string;
  sfx?: string;
}

export interface GunboundPublicState {
  phase: 'playing' | 'ended';
  mapId: GunboundMapId;
  seed: number;
  turnNumber: number;
  activePlayerId: string | null;
  turnPhase: 'aim' | 'firing' | 'settling';
  turnTimeLeftMs: number;
  windPower: number; // 0..26
  windAngleDeg: number; // 0 = right, 90 = up, 180 = left, 270 = down
  thorLevel: number; // 1..6
  thorProgress: number; // 0..1 toward next level
  thorX: number;
  thorY: number;
  winnerTeam: GunboundTeam | 'draw' | null;
  reason: string | null;
  players: GunboundPlayerPublic[];
  projectiles: GunboundProjectilePublic[];
  craters?: GunboundCrater[]; // full list on initial sync; incremental delta afterward
  craterTotal: number;
  events: GunboundEventPublic[];
  turnOrder: string[]; // playerIds sorted by active turn order
  turnOrderMode: GunboundTurnOrderMode;
  elapsedMs: number;
  serverNow: number;
}

export function normalizeGunboundBotCounts(
  humanRedCount: number,
  humanBlueCount: number,
  rawBotRed?: number | null,
  rawBotBlue?: number | null,
): { botRedCount: number; botBlueCount: number } {
  const maxRedBots = Math.max(0, GB_MAX_PER_TEAM - Math.max(0, humanRedCount));
  const maxBlueBots = Math.max(0, GB_MAX_PER_TEAM - Math.max(0, humanBlueCount));
  const hasExplicitRed = typeof rawBotRed === 'number' && Number.isFinite(rawBotRed);
  const hasExplicitBlue = typeof rawBotBlue === 'number' && Number.isFinite(rawBotBlue);

  let botRedCount = hasExplicitRed
    ? Math.max(0, Math.min(maxRedBots, Math.floor(rawBotRed!)))
    : 0;
  let botBlueCount = hasExplicitBlue
    ? Math.max(0, Math.min(maxBlueBots, Math.floor(rawBotBlue!)))
    : 0;

  // When solo (1 human total) and host has not set any enemy bots yet, default to 1 opponent bot
  const totalHumans = humanRedCount + humanBlueCount;
  if (totalHumans === 1 && !hasExplicitRed && !hasExplicitBlue) {
    if (humanRedCount === 1 && maxBlueBots >= 1) botBlueCount = 1;
    else if (humanBlueCount === 1 && maxRedBots >= 1) botRedCount = 1;
  }

  return { botRedCount, botBlueCount };
}

export function normalizeGunboundTeams(
  playerIds: string[],
  rawTeams?: Record<string, GunboundTeam> | null,
): Record<string, GunboundTeam> {
  const out: Record<string, GunboundTeam> = {};
  let redCount = 0;
  let blueCount = 0;

  for (const id of playerIds) {
    const req = rawTeams?.[id];
    if (req === 'red' && redCount < GB_MAX_PER_TEAM) {
      out[id] = 'red';
      redCount += 1;
    } else if (req === 'blue' && blueCount < GB_MAX_PER_TEAM) {
      out[id] = 'blue';
      blueCount += 1;
    }
  }
  for (const id of playerIds) {
    if (out[id]) continue;
    if (redCount <= blueCount && redCount < GB_MAX_PER_TEAM) {
      out[id] = 'red';
      redCount += 1;
    } else {
      out[id] = 'blue';
      blueCount += 1;
    }
  }
  // Ensure at least 1 player per team if >= 2 players
  if (playerIds.length >= 2 && (redCount === 0 || blueCount === 0)) {
    for (let i = 0; i < playerIds.length; i++) {
      out[playerIds[i]] = i % 2 === 0 ? 'red' : 'blue';
    }
  }
  return out;
}

export function normalizeGunboundMobiles(
  playerIds: string[],
  rawMobiles?: Record<string, GunboundMobileId> | null,
): Record<string, GunboundMobileId> {
  const out: Record<string, GunboundMobileId> = {};
  for (let i = 0; i < playerIds.length; i++) {
    const id = playerIds[i];
    const req = rawMobiles?.[id];
    if (req && GB_MOBILES[req]) {
      out[id] = req;
    } else {
      out[id] = GB_MOBILE_ORDER[i % GB_MOBILE_ORDER.length];
    }
  }
  return out;
}

export function resolveGunboundMapId(choice: GunboundMapChoice | undefined, seed: number): GunboundMapId {
  if (choice && choice !== 'random' && GB_MAPS[choice]) return choice;
  return GB_MAP_ORDER[Math.abs(seed) % GB_MAP_ORDER.length];
}

function seededNoise(seed: number, x: number): number {
  const v = Math.sin((x * 0.011 + seed * 1.37)) * 43758.5453;
  return v - Math.floor(v);
}

/**
 * Deterministic terrain generator shared identically between server collision grid
 * and client pixel-art canvas renderer so physics and visuals never drift!
 */
export function buildGunboundTerrainMask(mapId: GunboundMapId, seed: number): Uint8Array {
  const mask = new Uint8Array(GB_GRID_W * GB_GRID_H);
  const s = (seed % 997) * 0.017 + 1.1;

  for (let gx = 0; gx < GB_GRID_W; gx++) {
    const u = gx / (GB_GRID_W - 1); // 0..1 across map
    const centerDist = Math.abs(u - 0.5) * 2; // 0 center, 1 edges

    if (mapId === 'miramo') {
      // Wide lush hills with a central valley arch + gentle dips for classic duels
      const hillL = Math.exp(-Math.pow((u - 0.2) / 0.16, 2)) * 95;
      const hillR = Math.exp(-Math.pow((u - 0.8) / 0.16, 2)) * 95;
      const midRidge = Math.exp(-Math.pow((u - 0.5) / 0.11, 2)) * 68;
      const waves =
        Math.sin(u * Math.PI * 4 + s) * 18 +
        Math.sin(u * Math.PI * 9 + s * 2.1) * 7 +
        (seededNoise(seed, gx) - 0.5) * 2;
      const topY = Math.round(285 - hillL - hillR - midRidge - waves);
      const bottomCut =
        centerDist < 0.09 ? Math.round(GB_GRID_H - 1) : GB_GRID_H - 1;
      for (let gy = Math.max(85, topY); gy <= bottomCut; gy++) {
        mask[gy * GB_GRID_W + gx] = 1;
      }
      // Carve small scenic arch cave under the mid ridge
      const archDx = (u - 0.5) * 260;
      if (Math.abs(archDx) < 34) {
        const archH = Math.sqrt(Math.max(0, 34 * 34 - archDx * archDx)) * 0.72;
        const archBase = 372;
        for (let gy = Math.round(archBase - archH); gy <= archBase + 38 && gy < GB_GRID_H; gy++) {
          if (gy >= 0) mask[gy * GB_GRID_W + gx] = 0;
        }
      }
    } else if (mapId === 'sea_of_hero') {
      // Two floating fortress cliffs over deep ocean chasm + small mid pillar
      const inLeft = u >= 0.05 && u <= 0.37;
      const inRight = u >= 0.63 && u <= 0.95;
      const inMid = u >= 0.44 && u <= 0.56;
      if (inLeft || inRight) {
        const edge = inLeft
          ? Math.min(u - 0.05, 0.37 - u)
          : Math.min(u - 0.63, 0.95 - u);
        const taper = Math.max(0, Math.min(1, edge / 0.06));
        const waves = Math.sin(u * Math.PI * 10 + s) * 14 + Math.cos(u * Math.PI * 5 + s) * 10;
        const topY = Math.round(235 - waves * taper + (1 - taper) * 26);
        const botY = Math.round(350 + taper * 48 + Math.sin(u * 25 + s) * 8);
        for (let gy = Math.max(90, topY); gy <= Math.min(GB_GRID_H - 1, botY); gy++) {
          mask[gy * GB_GRID_W + gx] = 1;
        }
      } else if (inMid) {
        const edge = Math.min(u - 0.44, 0.56 - u);
        const taper = Math.max(0, Math.min(1, edge / 0.03));
        const topY = Math.round(258 - taper * 22);
        const botY = Math.round(315 + taper * 46);
        for (let gy = topY; gy <= Math.min(GB_GRID_H - 1, botY); gy++) {
          mask[gy * GB_GRID_W + gx] = 1;
        }
      }
    } else if (mapId === 'metamine') {
      // High cliffs on both flanks plunging into a narrow rock canyon
      const cliffL = u < 0.35 ? 110 * Math.pow(1 - u / 0.35, 1.35) : 0;
      const cliffR = u > 0.65 ? 110 * Math.pow((u - 0.65) / 0.35, 1.35) : 0;
      const spike =
        Math.exp(-Math.pow((u - 0.5) / 0.065, 2)) * 118 +
        Math.sin(u * Math.PI * 14 + s) * 11;
      const topY = Math.round(295 - cliffL - cliffR - spike);
      const botY = GB_GRID_H - 1;
      for (let gy = Math.max(70, topY); gy <= botY; gy++) {
        // Leave a deep molten gap under edges of center pillar
        if (Math.abs(u - 0.5) > 0.08 && Math.abs(u - 0.5) < 0.16 && gy > 348) continue;
        mask[gy * GB_GRID_W + gx] = 1;
      }
    } else {
      // Adium Root: multi-tier floating sky ruin islands
      const platform = (
        cx: number,
        hw: number,
        topBase: number,
        thick: number,
      ) => {
        const d = Math.abs(u - cx);
        if (d > hw) return;
        const taper = Math.max(0, 1 - Math.pow(d / hw, 2.2));
        const top = Math.round(topBase + Math.sin(u * 26 + s) * 7 - taper * 12);
        const bot = Math.round(topBase + 20 + thick * taper);
        for (let gy = Math.max(85, top); gy <= Math.min(GB_GRID_H - 1, bot); gy++) {
          mask[gy * GB_GRID_W + gx] = 1;
        }
      };
      platform(0.16, 0.13, 215, 108);
      platform(0.36, 0.095, 272, 74);
      platform(0.5, 0.09, 198, 72);
      platform(0.64, 0.095, 272, 74);
      platform(0.84, 0.13, 215, 108);
    }
  }

  return mask;
}

export function carveTerrainMask(
  mask: Uint8Array,
  worldX: number,
  worldY: number,
  worldR: number,
): void {
  const cx = worldX / GB_TERRAIN_SCALE;
  const cy = worldY / GB_TERRAIN_SCALE;
  const r = worldR / GB_TERRAIN_SCALE;
  const r2 = r * r;
  const x0 = Math.max(0, Math.floor(cx - r - 1));
  const x1 = Math.min(GB_GRID_W - 1, Math.ceil(cx + r + 1));
  const y0 = Math.max(0, Math.floor(cy - r - 1));
  const y1 = Math.min(GB_GRID_H - 1, Math.ceil(cy + r + 1));
  for (let gy = y0; gy <= y1; gy++) {
    const dy = gy - cy;
    const rowOff = gy * GB_GRID_W;
    for (let gx = x0; gx <= x1; gx++) {
      const dx = gx - cx;
      if (dx * dx + dy * dy <= r2) {
        mask[rowOff + gx] = 0;
      }
    }
  }
}
