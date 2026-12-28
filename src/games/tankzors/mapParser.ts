import type {
  BonusKind,
  BuildingKind,
  GroundKind,
  MapBonus,
  MapBuilding,
  MapMine,
  MapTileGround,
  MapTurretSpawn,
  MapWall,
  ParsedMap,
  WallKind,
} from './types';

function hashTile(x: number, y: number): number {
  let n = Math.imul(x + 17, 374761393) + Math.imul(y + 31, 668265263);
  n = (n ^ (n >>> 13)) >>> 0;
  return Math.imul(n, 1274126177) >>> 0;
}

function resolveGroundFromWallCode(code: number): GroundKind {
  if (code >= 170 && code <= 209) return 'plate';
  if (code >= 210 && code <= 249) return 'sand';
  return 'grass';
}

function makeWall(
  gx: number,
  gy: number,
  kind: WallKind,
  variant: number,
): MapWall {
  switch (kind) {
    case 'stone':
      return { gx, gy, kind, hp: 5, maxHp: 5, variant: 0, passable: false, destructible: true, needsAp: false };
    case 'concrete1':
      return { gx, gy, kind, hp: 6, maxHp: 6, variant: 8, passable: false, destructible: true, needsAp: false };
    case 'concrete2':
      return { gx, gy, kind, hp: 9, maxHp: 9, variant: 9, passable: false, destructible: true, needsAp: false };
    case 'concrete3':
      return { gx, gy, kind, hp: 13, maxHp: 13, variant: 10, passable: false, destructible: true, needsAp: false };
    case 'iron_blue':
      return { gx, gy, kind, hp: 999, maxHp: 999, variant: 11, passable: false, destructible: false, needsAp: true };
    case 'iron_orange':
      return { gx, gy, kind, hp: 18, maxHp: 18, variant: 12, passable: false, destructible: true, needsAp: true };
    case 'cactus':
      return { gx, gy, kind, hp: 1, maxHp: 1, variant: 13 + (variant % 2), passable: false, destructible: true, needsAp: false };
    case 'tree':
      return { gx, gy, kind, hp: 1, maxHp: 1, variant: 15 + (variant % 3), passable: false, destructible: true, needsAp: false };
    case 'spike':
      return { gx, gy, kind, hp: 999, maxHp: 999, variant: variant % 3, passable: true, destructible: false, needsAp: false };
  }
}

function mapCodeToBonus(offset: number): BonusKind | null {
  switch (offset) {
    case 0:
      return 'speed';
    case 1:
      return 'life';
    case 2:
      return 'freeze';
    case 3:
      return 'repair';
    case 4:
      return 'star';
    case 5:
      return 'coin';
    case 6:
      return 'box1';
    case 7:
      return 'box2';
    case 8:
      return 'box3';
    default:
      return null;
  }
}

export function parseMapBinary(index: number, buffer: ArrayBuffer): ParsedMap {
  const bytes = new Uint8Array(buffer);
  let pos = 2; // skip byte 0 & nextStringName byte 1

  const nameByteLen = bytes[pos++] ?? 0;
  const nameLen = Math.floor(nameByteLen / 2);
  let rawName = '';
  for (let i = 0; i < nameLen && pos + 1 < bytes.length; i++) {
    const ch = (bytes[pos] << 8) | bytes[pos + 1];
    pos += 2;
    if (ch >= 32) rawName += String.fromCharCode(ch);
  }
  const name = rawName.trim() || `Chiến dịch ${index + 1}`;

  const width = Math.max(5, bytes[pos++] ?? 15);
  const height = Math.max(5, bytes[pos++] ?? 15);
  pos += 1; // skip reserved byte

  const params: number[] = [];
  for (let i = 0; i < 198; i++) {
    params.push(bytes[pos++] ?? 0);
  }

  const maxEnemies = Math.max(1, params[1] || 3);
  const enemyCounts = params.slice(2, 10);
  const maxAllies = params[10] || 0;
  const allyCounts = params.slice(11, 19);
  const difficulty = Math.max(1, Math.min(5, params[24] || 1));
  const missionCode = params[26] || 1;
  const radarHp = Math.max(15, params[126] || 40);
  const reactorHp = Math.max(25, params[127] || 60);

  const ground: MapTileGround[][] = Array.from({ length: height }, () =>
    Array.from({ length: width }, () => ({ kind: 'grass' as GroundKind, variant: 0 })),
  );

  const walls: MapWall[] = [];
  const buildings: MapBuilding[] = [];
  const mines: MapMine[] = [];
  const bonuses: MapBonus[] = [];
  const turrets: MapTurretSpawn[] = [];
  const palms: Array<{ gx: number; gy: number; variant: number }> = [];
  const enemySpawns: Array<{ gx: number; gy: number }> = [];
  const allySpawns: Array<{ gx: number; gy: number }> = [];

  let nextId = 1;
  let enemyHangarIdx = 0;

  // Binary rows are stored from top row (y = height - 1 in LibGDX) down to bottom row (y = 0)
  // In Canvas 2D, gy = 0 is top row, matching the file order directly.
  for (let gy = 0; gy < height; gy++) {
    for (let gx = 0; gx < width; gx++) {
      const raw = bytes[pos++] ?? 0;
      const code = raw + 1;
      const h = hashTile(gx, gy);

      // Default ground determination
      if ((code >= 24 && code <= 33) || (code >= 95 && code <= 98)) {
        ground[gy][gx] = { kind: 'road', variant: h % 4 };
      } else if ((code >= 11 && code <= 14) || (code >= 56 && code <= 90)) {
        ground[gy][gx] = { kind: 'sand', variant: h % 6 };
      } else if (code >= 34 && code <= 52) {
        ground[gy][gx] = { kind: 'plate', variant: h % 6 };
      } else {
        ground[gy][gx] = { kind: resolveGroundFromWallCode(code), variant: h % 6 };
      }

      // Big builds: Reactor / Radar
      if (code === 91 || code === 92 || code === 93 || code === 94) {
        const isAlly = code === 91 || code === 93;
        const isReactor = code === 91 || code === 92;
        const kind: BuildingKind = isReactor
          ? isAlly
            ? 'reactor_ally'
            : 'reactor_enemy'
          : isAlly
            ? 'radar_ally'
            : 'radar_enemy';
        const hp = isReactor ? reactorHp : radarHp;
        ground[gy][gx] = { kind: 'plate', variant: h % 6 };
        buildings.push({
          id: nextId++,
          gx,
          gy,
          kind,
          faction: isAlly ? 'ally' : 'enemy',
          hp,
          maxHp: hp,
          active: true,
          spawnCount: 0,
          spawnCooldown: 0,
        });
        continue;
      }

      // Mines on road
      if (code === 95 || code === 96) {
        mines.push({ id: nextId++, gx, gy, faction: 'enemy', damage: 4, active: true });
        continue;
      }
      if (code === 97 || code === 98) {
        mines.push({ id: nextId++, gx, gy, faction: 'ally', damage: 4, active: true });
        continue;
      }

      // Palm decor
      if (code === 99) {
        ground[gy][gx] = { kind: 'sand', variant: h % 6 };
        palms.push({ gx, gy, variant: h % 5 });
        continue;
      }

      // Ally Hangars
      if (code === 100 || code === 105 || code === 110) {
        ground[gy][gx] = {
          kind: code === 105 ? 'plate' : code === 110 ? 'sand' : 'grass',
          variant: h % 6,
        };
        allySpawns.push({ gx, gy });
        buildings.push({
          id: nextId++,
          gx,
          gy,
          kind: 'hangar_ally',
          faction: 'ally',
          hp: 999,
          maxHp: 999,
          active: true,
          spawnCount: 0,
          spawnCooldown: 0,
        });
        continue;
      }

      // Enemy Hangars
      if (code === 101 || code === 106 || code === 111) {
        ground[gy][gx] = {
          kind: code === 106 ? 'plate' : code === 111 ? 'sand' : 'grass',
          variant: h % 6,
        };
        enemySpawns.push({ gx, gy });
        const idx = Math.min(enemyHangarIdx, 9);
        const paramCount = params[33 + idx];
        const paramActive = params[53 + idx];
        const active = paramActive === 0 ? false : true;
        enemyHangarIdx++;
        buildings.push({
          id: nextId++,
          gx,
          gy,
          kind: 'hangar_enemy',
          faction: 'enemy',
          hp: 999,
          maxHp: 999,
          active: active || true,
          spawnCount: paramCount > 0 ? paramCount : 20,
          spawnCooldown: 0.8 + (enemyHangarIdx % 3) * 0.4,
        });
        continue;
      }

      // Flags
      if (code === 115 || code === 120 || code === 125) {
        ground[gy][gx] = {
          kind: code === 120 ? 'plate' : code === 125 ? 'sand' : 'grass',
          variant: h % 6,
        };
        buildings.push({
          id: nextId++,
          gx,
          gy,
          kind: 'flag_yellow',
          faction: 'ally',
          hp: 999,
          maxHp: 999,
          active: true,
          spawnCount: 0,
          spawnCooldown: 0,
        });
        continue;
      }
      if (code === 116 || code === 121 || code === 126) {
        ground[gy][gx] = {
          kind: code === 121 ? 'plate' : code === 126 ? 'sand' : 'grass',
          variant: h % 6,
        };
        buildings.push({
          id: nextId++,
          gx,
          gy,
          kind: 'flag_blue',
          faction: 'ally',
          hp: 999,
          maxHp: 999,
          active: true,
          spawnCount: 0,
          spawnCooldown: 0,
        });
        continue;
      }
      if (code === 117 || code === 122 || code === 127) {
        ground[gy][gx] = {
          kind: code === 122 ? 'plate' : code === 127 ? 'sand' : 'grass',
          variant: h % 6,
        };
        buildings.push({
          id: nextId++,
          gx,
          gy,
          kind: 'flag_red',
          faction: 'enemy',
          hp: 999,
          maxHp: 999,
          active: true,
          spawnCount: 0,
          spawnCooldown: 0,
          grabbed: false,
        });
        continue;
      }

      // Walls / Turrets / Bonuses grouped by biome block of 40
      let base = -1;
      if (code >= 130 && code <= 169) base = 130;
      else if (code >= 170 && code <= 209) base = 170;
      else if (code >= 210 && code <= 249) base = 210;

      if (base !== -1) {
        const off = code - base;
        if (off >= 0 && off <= 7) {
          walls.push(makeWall(gx, gy, 'stone', h));
        } else if (off === 8) {
          walls.push(makeWall(gx, gy, 'concrete1', h));
        } else if (off === 9) {
          walls.push(makeWall(gx, gy, 'concrete2', h));
        } else if (off === 10) {
          walls.push(makeWall(gx, gy, 'concrete3', h));
        } else if (off === 11) {
          walls.push(makeWall(gx, gy, 'iron_blue', h));
        } else if (off === 12) {
          walls.push(makeWall(gx, gy, 'iron_orange', h));
        } else if (off === 13 || off === 14) {
          walls.push(makeWall(gx, gy, 'cactus', h));
        } else if (off === 15) {
          walls.push(makeWall(gx, gy, 'tree', h));
        } else if (off >= 16 && off <= 18) {
          walls.push(makeWall(gx, gy, 'spike', off - 16));
        } else if (off === 19) {
          mines.push({ id: nextId++, gx, gy, faction: 'enemy', damage: 4, active: true });
        } else if (off === 20) {
          mines.push({ id: nextId++, gx, gy, faction: 'ally', damage: 4, active: true });
        } else if (off >= 21 && off <= 29) {
          turrets.push({ gx, gy, faction: 'enemy', tier: Math.min(off - 21, 9) });
        } else if (off === 30) {
          turrets.push({ gx, gy, faction: 'ally', tier: 1 });
        } else if (off >= 31 && off <= 39) {
          const bonusKind = mapCodeToBonus(off - 31);
          if (bonusKind) {
            bonuses.push({ id: nextId++, gx, gy, kind: bonusKind, active: true, animTime: (h % 100) / 100 });
          }
        }
      }
    }
  }

  // Fallback spawns if a map has none
  const playerSpawn = allySpawns[0] ?? { gx: Math.floor(width / 2), gy: height - 2 };
  if (enemySpawns.length === 0 && turrets.filter((t) => t.faction === 'enemy').length === 0) {
    enemySpawns.push({ gx: Math.floor(width / 2), gy: 1 });
  }

  return {
    index,
    name,
    width,
    height,
    difficulty,
    missionCode,
    maxEnemies,
    enemyCounts,
    maxAllies,
    allyCounts,
    params,
    ground,
    walls,
    buildings,
    mines,
    bonuses,
    turrets,
    palms,
    playerSpawn,
    enemySpawns,
    allySpawns,
    radarHp,
    reactorHp,
  };
}

const mapCache = new Map<number, ParsedMap>();

export async function loadTankzorsMap(index: number): Promise<ParsedMap> {
  const safeIdx = Math.max(0, Math.min(69, index));
  const cached = mapCache.get(safeIdx);
  if (cached) {
    // Return deep clone so playing doesn't mutate cache
    return structuredClone(cached);
  }
  const fname = `${String(safeIdx).padStart(3, '0')}.map`;
  const res = await fetch(`/tankzors/map/${fname}`);
  if (!res.ok) {
    throw new Error(`Không thể tải bản đồ ${fname}`);
  }
  const buf = await res.arrayBuffer();
  const parsed = parseMapBinary(safeIdx, buf);
  mapCache.set(safeIdx, parsed);
  return structuredClone(parsed);
}
