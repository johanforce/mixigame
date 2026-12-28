import type { Direction } from '../src/games/tankzors/types.ts';
import {
  buildTankPvpArena,
  computeTankPvpRespawnMs,
  isInsideTeamSpawnZone,
  normalizeTankPvpTeams,
  resolveTankPvpMapId,
  TANKPVP_AIRSTRIKE_INTERVAL_MS,
  TANKPVP_BASE_REPAIR_COST,
  TANKPVP_COLS,
  TANKPVP_CONSUMABLE_DEFS,
  TANKPVP_EQUIP_DEFS,
  TANKPVP_MAPS,
  TANKPVP_MAX_SOLDIERS_PER_TEAM,
  TANKPVP_MODERN_SPEED,
  TANKPVP_PASSIVE_COIN_INTERVAL_MS,
  TANKPVP_PASSIVE_COINS,
  TANKPVP_PLAYER_SPEED,
  TANKPVP_REWARD_PLAYER_KILL_COINS,
  TANKPVP_REWARD_PLAYER_KILL_STARS,
  TANKPVP_REWARD_RADAR_ASSIST,
  TANKPVP_REWARD_RADAR_KILL,
  TANKPVP_REWARD_REACTOR_ASSIST,
  TANKPVP_REWARD_REACTOR_KILL,
  TANKPVP_REWARD_SOLDIER_KILL,
  TANKPVP_REWARD_TURRET_ASSIST,
  TANKPVP_REWARD_TURRET_KILL,
  TANKPVP_ROWS,
  TANKPVP_SOLDIER_MODERN_HP,
  TANKPVP_SOLDIER_MODERN_SPEED,
  TANKPVP_SOLDIER_MODERN_THRESHOLD,
  TANKPVP_SOLDIER_PLASMA_THRESHOLD,
  TANKPVP_SOLDIER_RESPAWN_MS,
  TANKPVP_SOLDIER_SPEED,
  TANKPVP_SPAWN_ZONES,
  TANKPVP_SPEED_BOOST_MULT,
  TANKPVP_START_COINS,
  TANKPVP_SUDDEN_DEATH_AT_MS,
  TANKPVP_UPGRADE_DEFS,
  TANKPVP_WEAPONS,
  type TankPvpAirstrikePublic,
  type TankPvpBombPublic,
  type TankPvpBulletPublic,
  type TankPvpConfig,
  type TankPvpConsumableId,
  type TankPvpEquipId,
  type TankPvpEventPublic,
  type TankPvpFactory,
  type TankPvpMapId,
  type TankPvpMinePublic,
  type TankPvpPlayerPublic,
  type TankPvpPublicState,
  type TankPvpSoldierPublic,
  type TankPvpStructure,
  type TankPvpTeam,
  type TankPvpTile,
  type TankPvpTurret,
  type TankPvpUpgradeId,
  type TankPvpWeaponId,
} from '../src/games/tankPvpConfig.ts';

export interface TankPvpParticipant {
  playerId: string;
  name: string;
  avatarId: number;
}

interface TankPvpMoving {
  moving: boolean;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  targetGx: number;
  targetGy: number;
  moveProgress: number;
  moveDuration: number;
  lastGx: number;
  lastGy: number;
}

interface TankPvpPlayerInternal extends TankPvpPlayerPublic, TankPvpMoving {
  fireCooldownMs: number;
  inputDir: Direction | null;
  inputFire: boolean;
  pendingTurnDir: Direction | null;
  queuedStepDir: Direction | null;
  waitMs: number;
  botDecisionMs: number;
}

interface TankPvpSoldierInternal extends TankPvpSoldierPublic, TankPvpMoving {
  gx: number;
  gy: number;
  modernChassis: boolean;
  weapon: 'light' | 'plasma';
  speed: number;
  fireCooldownMs: number;
  waitMs: number;
}

interface TankPvpBulletInternal extends TankPvpBulletPublic {
  ownerId: string;
  vx: number;
  vy: number;
  damage: number;
  armorPiercing: boolean;
  splashRadius: number;
  lifeMs: number;
}

interface TankPvpMineInternal extends TankPvpMinePublic {
  ownerId: string;
  damage: number;
}

interface TankPvpBombInternal extends TankPvpBombPublic {
  ownerId: string;
  radius: number;
  damage: number;
}

interface TankPvpAirstrikeInternal extends TankPvpAirstrikePublic {
  vx: number;
  targetY: number;
  dropsLeft: number;
  nextDropX: number;
  damage: number;
}

interface TankPvpTurretInternal extends TankPvpTurret {
  fireCooldownMs: number;
}

export interface TankPvpMatchInternal {
  phase: 'playing' | 'match_end';
  mapId: TankPvpMapId;
  winnerTeam: TankPvpTeam | 'draw' | null;
  winReason: string | null;
  elapsedMs: number;
  passiveCoinAccumMs: number;
  suddenDeath: boolean;
  airstrikeAccumMs: number;
  tilesVersion: number;
  tiles: TankPvpTile[];
  structures: TankPvpStructure[];
  turrets: TankPvpTurretInternal[];
  factories: TankPvpFactory[];
  players: Map<string, TankPvpPlayerInternal>;
  soldiers: TankPvpSoldierInternal[];
  enemyTankKills: Record<TankPvpTeam, number>;
  soldierChassisUpgraded: Record<TankPvpTeam, boolean>;
  soldierPlasmaUpgraded: Record<TankPvpTeam, boolean>;
  bullets: TankPvpBulletInternal[];
  mines: TankPvpMineInternal[];
  bombs: TankPvpBombInternal[];
  airstrikes: TankPvpAirstrikeInternal[];
  pendingEvents: TankPvpEventPublic[];
  killFeed: Array<{ id: string; text: string; createdAt: number }>;
  nextId: number;
  rngState: number;
}

const DIR_VEC: Record<Direction, { x: number; y: number }> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

const ALL_DIRS: Direction[] = ['up', 'down', 'left', 'right'];

function nextRng(match: TankPvpMatchInternal): number {
  let x = match.rngState | 0;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  match.rngState = x;
  return ((x >>> 0) % 100000) / 100000;
}

function tileAt(match: TankPvpMatchInternal, gx: number, gy: number): TankPvpTile | null {
  if (gx < 0 || gy < 0 || gx >= TANKPVP_COLS || gy >= TANKPVP_ROWS) return null;
  return match.tiles[gy * TANKPVP_COLS + gx];
}

const TANKPVP_KILL_FEED_TTL_MS = 5000;

function grantPlayerCoins(p: TankPvpPlayerInternal, amount: number): void {
  if (amount <= 0) return;
  p.coins += amount;
  p.coinsEarned += amount;
}

function grantPlayerStars(p: TankPvpPlayerInternal, amount: number): void {
  if (amount <= 0) return;
  p.stars += amount;
  p.starsEarned += amount;
}

function pruneExpiredFeed(match: TankPvpMatchInternal, now = Date.now()): void {
  if (match.killFeed.length === 0) return;
  match.killFeed = match.killFeed.filter((kf) => now - kf.createdAt < TANKPVP_KILL_FEED_TTL_MS);
}

function pushFeed(match: TankPvpMatchInternal, text: string): void {
  const now = Date.now();
  pruneExpiredFeed(match, now);
  match.killFeed.unshift({
    id: `tf_${match.nextId++}`,
    text,
    createdAt: now,
  });
  if (match.killFeed.length > 6) match.killFeed.length = 6;
}

function pushEvent(match: TankPvpMatchInternal, ev: Omit<TankPvpEventPublic, 'id'>): void {
  match.pendingEvents.push({
    id: `ev_${match.nextId++}`,
    ...ev,
  });
  if (match.pendingEvents.length > 40) {
    match.pendingEvents.shift();
  }
}

function enemyOf(team: TankPvpTeam): TankPvpTeam {
  return team === 'red' ? 'blue' : 'red';
}

function getTeamRadar(match: TankPvpMatchInternal, team: TankPvpTeam): TankPvpStructure | undefined {
  return match.structures.find((s) => s.team === team && s.kind === 'radar');
}

function isPlayerInBaseZone(p: TankPvpPlayerInternal): boolean {
  if (isInsideTeamSpawnZone(p.team, p.gx, p.gy)) return true;
  if (isInsideTeamSpawnZone(p.team, Math.floor(p.x), Math.floor(p.y))) return true;
  if (p.moving && isInsideTeamSpawnZone(p.team, p.targetGx, p.targetGy)) return true;
  return false;
}

function isTilePassableTerrain(match: TankPvpMatchInternal, gx: number, gy: number): boolean {
  const t = tileAt(match, gx, gy);
  if (!t || t.wall !== 'none') return false;
  for (const s of match.structures) {
    if (s.active && s.gx === gx && s.gy === gy) return false;
  }
  for (const tur of match.turrets) {
    if (tur.active && tur.gx === gx && tur.gy === gy) return false;
  }
  return true;
}

function isTileOccupied(
  match: TankPvpMatchInternal,
  selfId: string,
  gx: number,
  gy: number,
): boolean {
  for (const p of match.players.values()) {
    if (p.playerId === selfId || !p.alive) continue;
    if (p.gx === gx && p.gy === gy) return true;
    if (p.moving && p.targetGx === gx && p.targetGy === gy) return true;
  }
  for (const s of match.soldiers) {
    if (s.id === selfId || s.hp <= 0) continue;
    if (s.gx === gx && s.gy === gy) return true;
    if (s.moving && s.targetGx === gx && s.targetGy === gy) return true;
  }
  return false;
}

function createPlayerRecord(
  id: string,
  name: string,
  avatarId: number,
  team: TankPvpTeam,
  slotIndex: number,
  isBot = false,
): TankPvpPlayerInternal {
  const pad = TANKPVP_SPAWN_ZONES[team].pads[slotIndex % 4];
  const x = pad.gx + 0.5;
  const y = pad.gy + 0.5;
  return {
    playerId: id,
    name,
    avatarId,
    isBot,
    team,
    slotIndex,
    alive: true,
    permanentlyEliminated: false,
    respawnTimerMs: 0,
    x,
    y,
    gx: pad.gx,
    gy: pad.gy,
    dir: team === 'red' ? 'right' : 'left',
    hp: 10,
    maxHp: 10,
    shield: 0,
    maxShield: 0,
    coins: TANKPVP_START_COINS,
    coinsEarned: 0,
    stars: 0,
    starsEarned: 0,
    kills: 0,
    soldierKills: 0,
    deaths: 0,
    damageDealt: 0,
    damageTaken: 0,
    activeWeapon: 'light',
    ammo: {
      plasma: 0,
      double: 0,
      double_plasma: 0,
      ap: 0,
      rocket: 0,
    },
    equipment: {
      mine1: 0,
      mine2: 0,
      tnt: 0,
      artillery: 0,
    },
    consumables: {
      repair_kit: 0,
      speed: 0,
      freeze: 0,
    },
    upgrades: {
      armor: 0,
      shield: 0,
      bullet: 0,
      modern: 0,
    },
    inBaseZone: true,
    canShop: true,
    speedBoostMs: 0,
    freezeMs: 0,
    invulnMs: 2500,
    hitFlashMs: 0,
    moving: false,
    fromX: x,
    fromY: y,
    toX: x,
    toY: y,
    targetGx: pad.gx,
    targetGy: pad.gy,
    moveProgress: 0,
    moveDuration: 0.28,
    lastGx: pad.gx,
    lastGy: pad.gy,
    fireCooldownMs: 0,
    inputDir: null,
    inputFire: false,
    pendingTurnDir: null,
    queuedStepDir: null,
    waitMs: 0,
    botDecisionMs: 200,
  };
}

export function createTankPvpMatch(
  seed: number,
  participants: TankPvpParticipant[],
  config?: TankPvpConfig | null,
): TankPvpMatchInternal {
  const mapId = resolveTankPvpMapId(config?.mapId, seed);
  const arena = buildTankPvpArena(mapId);
  const humanIds = participants.map((p) => p.playerId);
  const teams = normalizeTankPvpTeams(humanIds, config?.teams);

  const match: TankPvpMatchInternal = {
    phase: 'playing',
    mapId,
    winnerTeam: null,
    winReason: null,
    elapsedMs: 0,
    passiveCoinAccumMs: 0,
    suddenDeath: false,
    airstrikeAccumMs: 0,
    tilesVersion: 1,
    tiles: arena.tiles,
    structures: arena.structures,
    turrets: arena.turrets.map((t) => ({ ...t, fireCooldownMs: 700 })),
    factories: arena.factories,
    players: new Map(),
    soldiers: [],
    enemyTankKills: { red: 0, blue: 0 },
    soldierChassisUpgraded: { red: false, blue: false },
    soldierPlasmaUpgraded: { red: false, blue: false },
    bullets: [],
    mines: [],
    bombs: [],
    airstrikes: [],
    pendingEvents: [],
    killFeed: [],
    nextId: 1,
    rngState: (seed || 1234567) ^ 0x51a7beef,
  };

  let redSlot = 0;
  let blueSlot = 0;
  for (const p of participants) {
    const team = teams[p.playerId] ?? 'red';
    const slot = team === 'red' ? redSlot++ : blueSlot++;
    match.players.set(p.playerId, createPlayerRecord(p.playerId, p.name, p.avatarId, team, slot, false));
  }

  // Solo testing fallback: add 1 opposing AI commander bot if only 1 human enters
  if (participants.length === 1) {
    const humanTeam = teams[participants[0].playerId] ?? 'red';
    const botTeam = enemyOf(humanTeam);
    const botSlot = botTeam === 'red' ? redSlot++ : blueSlot++;
    match.players.set(
      '__tank_bot_enemy__',
      createPlayerRecord('__tank_bot_enemy__', 'Bot Chỉ Huy', 2, botTeam, botSlot, true),
    );
  }

  // Spawn initial wave of 4 soldier tanks per side immediately
  for (const fac of match.factories) {
    spawnSoldierFromFactory(match, fac);
  }

  pushFeed(match, `⚔️ ${TANKPVP_MAPS[mapId].name} · Phá 2 Lò + 1 Radar địch`);
  return match;
}

function spawnSoldierFromFactory(match: TankPvpMatchInternal, fac: TankPvpFactory): boolean {
  if (!fac.active) return false;
  const aliveCount = match.soldiers.filter((s) => s.team === fac.team && s.hp > 0).length;
  if (aliveCount >= TANKPVP_MAX_SOLDIERS_PER_TEAM) return false;
  if (isTileOccupied(match, '', fac.gx, fac.gy) || !isTilePassableTerrain(match, fac.gx, fac.gy)) {
    return false;
  }

  const modernChassis = match.soldierChassisUpgraded[fac.team];
  const weapon: 'light' | 'plasma' = match.soldierPlasmaUpgraded[fac.team] ? 'plasma' : 'light';
  const hp = modernChassis ? TANKPVP_SOLDIER_MODERN_HP : 4;
  const speed = modernChassis ? TANKPVP_SOLDIER_MODERN_SPEED : TANKPVP_SOLDIER_SPEED;
  const x = fac.gx + 0.5;
  const y = fac.gy + 0.5;
  match.soldiers.push({
    id: `sol_${fac.team}_${match.nextId++}`,
    team: fac.team,
    factorySlot: fac.slot,
    modernChassis,
    weapon,
    gx: fac.gx,
    gy: fac.gy,
    x,
    y,
    dir: fac.team === 'red' ? 'right' : 'left',
    hp,
    maxHp: hp,
    speed,
    freezeMs: 0,
    hitFlashMs: 0,
    moving: false,
    fromX: x,
    fromY: y,
    toX: x,
    toY: y,
    targetGx: fac.gx,
    targetGy: fac.gy,
    moveProgress: 0,
    moveDuration: 1 / speed,
    lastGx: fac.gx,
    lastGy: fac.gy,
    fireCooldownMs: 600 + Math.floor(nextRng(match) * 500),
    waitMs: 0,
  });
  return true;
}

export function setTankPvpInput(
  match: TankPvpMatchInternal,
  playerId: string,
  dir: Direction | null,
  fire: boolean,
  turnOnly = false,
): void {
  const p = match.players.get(playerId);
  if (!p || match.phase !== 'playing') return;
  p.inputFire = Boolean(fire);
  const validDir = dir && ALL_DIRS.includes(dir) ? dir : null;
  if (!validDir) {
    p.inputDir = null;
    return;
  }
  if (turnOnly) {
    p.inputDir = null;
    p.queuedStepDir = null;
    if (!p.moving) {
      p.dir = validDir;
      p.pendingTurnDir = null;
    } else {
      p.pendingTurnDir = validDir;
    }
    return;
  }

  p.pendingTurnDir = null;
  p.inputDir = validDir;
  p.queuedStepDir = validDir;
}

export function handleTankPvpDisconnect(match: TankPvpMatchInternal, playerId: string): void {
  const p = match.players.get(playerId);
  if (!p) return;
  p.alive = false;
  p.permanentlyEliminated = true;
  p.inputDir = null;
  p.inputFire = false;
  p.pendingTurnDir = null;
  p.queuedStepDir = null;
  pushFeed(match, `🚪 ${p.name} rời trận`);
}

export function handleTankPvpAction(
  match: TankPvpMatchInternal,
  playerId: string,
  action:
    | { type: 'weapon'; weapon: TankPvpWeaponId }
    | { type: 'mine' }
    | { type: 'tnt' }
    | { type: 'artillery' }
    | { type: 'consumable'; id: TankPvpConsumableId },
): { ok: boolean; error?: string } {
  if (match.phase !== 'playing') return { ok: false, error: 'Trận đấu đã kết thúc.' };
  const p = match.players.get(playerId);
  if (!p || !p.alive) return { ok: false, error: 'Xe tăng của bạn đang bị phá hủy.' };

  if (action.type === 'weapon') {
    const w = action.weapon;
    if (!(w in TANKPVP_WEAPONS)) return { ok: false, error: 'Vũ khí không hợp lệ.' };
    if (w !== 'light' && p.ammo[w] <= 0) return { ok: false, error: 'Đã hết đạn loại này.' };
    p.activeWeapon = w;
    return { ok: true };
  }

  if (action.type === 'mine') {
    const useTier: 1 | 2 | null = p.equipment.mine1 > 0 ? 1 : p.equipment.mine2 > 0 ? 2 : null;
    if (!useTier) return { ok: false, error: 'Bạn không có mìn.' };
    if (match.mines.some((m) => m.gx === p.gx && m.gy === p.gy)) {
      return { ok: false, error: 'Ô này đã có mìn.' };
    }
    if (useTier === 1) p.equipment.mine1 -= 1;
    else p.equipment.mine2 -= 1;
    match.mines.push({
      id: `mn_${match.nextId++}`,
      ownerId: p.playerId,
      team: p.team,
      tier: useTier,
      gx: p.gx,
      gy: p.gy,
      damage: useTier === 2 ? 12 : 6,
    });
    pushEvent(match, {
      kind: 'float',
      x: p.x,
      y: p.y - 0.5,
      text: useTier === 2 ? 'Đặt TMD-9' : 'Đặt TMD-5',
      color: '#fde68a',
      sfx: 'fx_mine_deploy',
    });
    return { ok: true };
  }

  if (action.type === 'tnt') {
    if (p.equipment.tnt <= 0) return { ok: false, error: 'Bạn không có TNT.' };
    p.equipment.tnt -= 1;
    match.bombs.push({
      id: `bm_${match.nextId++}`,
      ownerId: p.playerId,
      team: p.team,
      gx: p.gx,
      gy: p.gy,
      fuseMs: 2000,
      maxFuseMs: 2000,
      radius: 2.3,
      damage: 18,
    });
    pushEvent(match, {
      kind: 'float',
      x: p.x,
      y: p.y - 0.5,
      text: 'Đặt TNT (2s)!',
      color: '#fb923c',
      sfx: 'fx_mine_deploy',
    });
    return { ok: true };
  }

  if (action.type === 'artillery') {
    if (p.equipment.artillery <= 0) return { ok: false, error: 'Bạn không có Pháo kích.' };
    p.equipment.artillery -= 1;
    const v = DIR_VEC[p.dir];
    let tx = Math.max(1, Math.min(TANKPVP_COLS - 2, p.gx + v.x * 5)) + 0.5;
    let ty = Math.max(1, Math.min(TANKPVP_ROWS - 2, p.gy + v.y * 5)) + 0.5;
    // Smart aim toward nearest enemy player/structure/soldier within 10 tiles
    let bestD = 10;
    for (const o of match.players.values()) {
      if (!o.alive || o.team === p.team) continue;
      const d = Math.hypot(o.x - p.x, o.y - p.y);
      if (d < bestD) {
        bestD = d;
        tx = o.x;
        ty = o.y;
      }
    }
    for (const s of match.structures) {
      if (!s.active || s.team === p.team) continue;
      const d = Math.hypot(s.gx + 0.5 - p.x, s.gy + 0.5 - p.y);
      if (d < bestD) {
        bestD = d;
        tx = s.gx + 0.5;
        ty = s.gy + 0.5;
      }
    }
    dealAreaExplosion(match, tx, ty, 2.0, 14, true, p.team, p.playerId);
    pushEvent(match, {
      kind: 'expl_big_red',
      x: tx,
      y: ty,
      size: 2.8,
      sfx: 'shell_artillery',
    });
    pushEvent(match, { kind: 'float', x: tx, y: ty - 0.5, text: 'Pháo kích!', color: '#fca5a5' });
    return { ok: true };
  }

  if (action.type === 'consumable') {
    const id = action.id;
    if (!(id in TANKPVP_CONSUMABLE_DEFS) || p.consumables[id] <= 0) {
      return { ok: false, error: 'Bạn không có vật phẩm này.' };
    }
    if (id === 'repair_kit' && p.hp >= p.maxHp && p.shield >= p.maxShield) {
      return { ok: false, error: 'HP & Khiên đã đầy.' };
    }
    p.consumables[id] -= 1;
    if (id === 'repair_kit') {
      p.hp = p.maxHp;
      p.shield = p.maxShield;
      pushEvent(match, {
        kind: 'float',
        x: p.x,
        y: p.y - 0.5,
        text: 'Sửa đầy!',
        color: '#86efac',
        sfx: 'fx_powerup_use_repair',
      });
    } else if (id === 'speed') {
      p.speedBoostMs = Math.max(p.speedBoostMs, 10_000);
      pushEvent(match, {
        kind: 'float',
        x: p.x,
        y: p.y - 0.5,
        text: 'Tăng tốc 10s!',
        color: '#67e8f9',
        sfx: 'fx_powerup_use_speed',
      });
    } else if (id === 'freeze') {
      let count = 0;
      for (const o of match.players.values()) {
        if (o.alive && o.team !== p.team && Math.hypot(o.x - p.x, o.y - p.y) <= 7.5) {
          o.freezeMs = Math.max(o.freezeMs, 6_000);
          count += 1;
        }
      }
      for (const sol of match.soldiers) {
        if (sol.hp > 0 && sol.team !== p.team && Math.hypot(sol.x - p.x, sol.y - p.y) <= 7.5) {
          sol.freezeMs = Math.max(sol.freezeMs, 6_000);
          count += 1;
        }
      }
      pushEvent(match, {
        kind: 'float',
        x: p.x,
        y: p.y - 0.5,
        text: count > 0 ? `Đóng băng ${count} địch!` : 'Đóng băng (không có địch gần)',
        color: '#93c5fd',
        sfx: 'fx_powerup_use_freeze',
      });
    }
    return { ok: true };
  }

  return { ok: false, error: 'Thao tác không hợp lệ.' };
}

export function handleTankPvpBuy(
  match: TankPvpMatchInternal,
  playerId: string,
  payload: { category: 'weapon' | 'equip' | 'consumable' | 'upgrade' | 'repair_now'; id?: string },
): { ok: boolean; error?: string } {
  if (match.phase !== 'playing') return { ok: false, error: 'Trận đấu đã kết thúc.' };
  const p = match.players.get(playerId);
  if (!p) return { ok: false, error: 'Không tìm thấy người chơi.' };
  if (p.permanentlyEliminated) {
    return { ok: false, error: 'Bạn đã bị loại trong chế độ 1 mạng.' };
  }

  const radar = getTeamRadar(match, p.team);
  if (!radar || !radar.active) {
    return { ok: false, error: 'Radar phe bạn đã bị phá hủy! Không thể vào nhà kho!' };
  }
  if (p.alive && !isPlayerInBaseZone(p)) {
    return { ok: false, error: 'Phải quay về vùng xuất phát mới có thể mua đồ!' };
  }

  if (payload.category === 'repair_now') {
    if (!p.alive) {
      return { ok: false, error: 'Bạn sẽ tự hồi đầy HP & Khiên khi hồi sinh.' };
    }
    if (p.hp >= p.maxHp && p.shield >= p.maxShield) {
      return { ok: false, error: 'HP & Khiên đã đầy.' };
    }
    if (p.coins < TANKPVP_BASE_REPAIR_COST) {
      return { ok: false, error: `Cần ${TANKPVP_BASE_REPAIR_COST} xu.` };
    }
    p.coins -= TANKPVP_BASE_REPAIR_COST;
    p.hp = p.maxHp;
    p.shield = p.maxShield;
    pushEvent(match, {
      kind: 'float',
      x: p.x,
      y: p.y - 0.5,
      text: 'Sửa đầy!',
      color: '#86efac',
      sfx: 'fx_powerup_use_repair',
    });
    return { ok: true };
  }

  if (payload.category === 'weapon') {
    const id = payload.id as Exclude<TankPvpWeaponId, 'light'>;
    if (!id || id === ('light' as string) || !(id in TANKPVP_WEAPONS)) {
      return { ok: false, error: 'Loại đạn không hợp lệ.' };
    }
    const def = TANKPVP_WEAPONS[id];
    if (p.coins < def.cost) return { ok: false, error: `Cần ${def.cost} xu.` };
    p.coins -= def.cost;
    p.ammo[id] += def.pack;
    p.activeWeapon = id;
    pushEvent(match, {
      kind: 'float',
      x: p.x,
      y: p.y - 0.5,
      text: `+${def.pack} ${def.shortName}`,
      color: '#fde047',
      sfx: 'fx_powerup_pickup',
    });
    return { ok: true };
  }

  if (payload.category === 'equip') {
    const id = payload.id as TankPvpEquipId;
    if (!id || !(id in TANKPVP_EQUIP_DEFS)) return { ok: false, error: 'Trang bị không hợp lệ.' };
    const def = TANKPVP_EQUIP_DEFS[id];
    if (p.coins < def.cost) return { ok: false, error: `Cần ${def.cost} xu.` };
    p.coins -= def.cost;
    p.equipment[id] += def.pack;
    pushEvent(match, {
      kind: 'float',
      x: p.x,
      y: p.y - 0.5,
      text: `+${def.pack} ${def.shortName}`,
      color: '#fde047',
      sfx: 'fx_powerup_pickup',
    });
    return { ok: true };
  }

  if (payload.category === 'consumable') {
    const id = payload.id as TankPvpConsumableId;
    if (!id || !(id in TANKPVP_CONSUMABLE_DEFS)) return { ok: false, error: 'Vật phẩm không hợp lệ.' };
    const def = TANKPVP_CONSUMABLE_DEFS[id];
    if (p.coins < def.cost) return { ok: false, error: `Cần ${def.cost} xu.` };
    p.coins -= def.cost;
    p.consumables[id] += 1;
    pushEvent(match, {
      kind: 'float',
      x: p.x,
      y: p.y - 0.5,
      text: `+1 ${def.shortName}`,
      color: '#fde047',
      sfx: 'fx_powerup_pickup',
    });
    return { ok: true };
  }

  if (payload.category === 'upgrade') {
    const id = payload.id as TankPvpUpgradeId;
    if (!id || !(id in TANKPVP_UPGRADE_DEFS)) return { ok: false, error: 'Nâng cấp không hợp lệ.' };
    const def = TANKPVP_UPGRADE_DEFS[id];
    const cur = p.upgrades[id];
    if (cur >= def.maxLevel) return { ok: false, error: 'Đã đạt cấp tối đa.' };
    const coinCost = def.baseCoins + cur * def.coinStep;
    if (p.stars < def.starCost) {
      return { ok: false, error: `Cần ${def.starCost} Sao (hạ người chơi địch để kiếm Sao!).` };
    }
    if (p.coins < coinCost) return { ok: false, error: `Cần ${coinCost} xu.` };

    p.stars -= def.starCost;
    p.coins -= coinCost;
    p.upgrades[id] = cur + 1;
    if (id === 'armor') {
      p.maxHp += 3;
      p.hp = p.maxHp;
    } else if (id === 'shield') {
      p.maxShield += 3;
      p.shield = p.maxShield;
    } else if (id === 'modern') {
      p.maxHp += 8;
      p.hp = p.maxHp;
    }
    pushEvent(match, {
      kind: 'float',
      x: p.x,
      y: p.y - 0.5,
      text: `Nâng ${def.name}!`,
      color: '#fbbf24',
      sfx: 'fx_powerup_get_star',
    });
    return { ok: true };
  }

  return { ok: false, error: 'Danh mục không hợp lệ.' };
}

function beginStep(
  match: TankPvpMatchInternal,
  ent: TankPvpMoving & { gx: number; gy: number; dir: Direction },
  selfId: string,
  dir: Direction,
  speedTilesPerSec: number,
): boolean {
  if (ent.moving) return false;
  const v = DIR_VEC[dir];
  const ngx = ent.gx + v.x;
  const ngy = ent.gy + v.y;
  ent.dir = dir;
  if (!isTilePassableTerrain(match, ngx, ngy) || isTileOccupied(match, selfId, ngx, ngy)) {
    return false;
  }
  ent.lastGx = ent.gx;
  ent.lastGy = ent.gy;
  ent.targetGx = ngx;
  ent.targetGy = ngy;
  ent.fromX = ent.gx + 0.5;
  ent.fromY = ent.gy + 0.5;
  ent.toX = ngx + 0.5;
  ent.toY = ngy + 0.5;
  ent.moveProgress = 0;
  ent.moveDuration = 1 / Math.max(0.8, speedTilesPerSec);
  ent.moving = true;
  return true;
}

function advanceStep(
  ent: TankPvpMoving & { x: number; y: number; gx: number; gy: number },
  dtSec: number,
): number {
  const dur = Math.max(0.05, ent.moveDuration);
  const needed = (1 - ent.moveProgress) * dur;
  if (dtSec >= needed) {
    ent.gx = ent.targetGx;
    ent.gy = ent.targetGy;
    ent.x = ent.gx + 0.5;
    ent.y = ent.gy + 0.5;
    ent.moving = false;
    ent.moveProgress = 0;
    return Math.max(0, dtSec - needed);
  }
  ent.moveProgress += dtSec / dur;
  const t = Math.min(1, ent.moveProgress);
  ent.x = ent.fromX + (ent.toX - ent.fromX) * t;
  ent.y = ent.fromY + (ent.toY - ent.fromY) * t;
  return 0;
}

type LineOfSightResult = 'none' | 'clear' | 'destructible' | 'blocked';

function checkLineOfSight(
  match: TankPvpMatchInternal,
  sx: number,
  sy: number,
  tx: number,
  ty: number,
  maxRange: number,
): { result: LineOfSightResult; dir: Direction | null } {
  if (sx !== tx && sy !== ty) return { result: 'none', dir: null };
  const dist = Math.abs(tx - sx) + Math.abs(ty - sy);
  if (dist === 0 || dist > maxRange) return { result: 'none', dir: null };
  const dir: Direction =
    sx === tx ? (ty > sy ? 'down' : 'up') : tx > sx ? 'right' : 'left';
  const v = DIR_VEC[dir];
  let sawDestructible = false;
  for (let step = 1; step < dist; step++) {
    const cx = sx + v.x * step;
    const cy = sy + v.y * step;
    const tile = tileAt(match, cx, cy);
    if (!tile) return { result: 'blocked', dir };
    if (tile.wall === 'iron_blue' || tile.wall === 'iron_orange') {
      return { result: 'blocked', dir };
    }
    if (tile.wall !== 'none') {
      sawDestructible = true;
    }
  }
  return { result: sawDestructible ? 'destructible' : 'clear', dir };
}

function findNextStepDir(
  match: TankPvpMatchInternal,
  selfId: string,
  sx: number,
  sy: number,
  tx: number,
  ty: number,
  allowDestructible: boolean,
  ignoreOccupiedFirstStep = false,
): Direction | null {
  if (sx === tx && sy === ty) return null;
  const maxNodes = TANKPVP_COLS * TANKPVP_ROWS;
  const visited = new Uint8Array(maxNodes);
  const queue: Array<{ gx: number; gy: number; firstDir: Direction | null }> = [
    { gx: sx, gy: sy, firstDir: null },
  ];
  visited[sy * TANKPVP_COLS + sx] = 1;
  let head = 0;

  while (head < queue.length && head < maxNodes) {
    const cur = queue[head++];
    // Prefer directions leading toward target first for natural flanking
    const dirs = [...ALL_DIRS].sort((a, b) => {
      const va = DIR_VEC[a];
      const vb = DIR_VEC[b];
      const da = Math.abs(cur.gx + va.x - tx) + Math.abs(cur.gy + va.y - ty);
      const db = Math.abs(cur.gx + vb.x - tx) + Math.abs(cur.gy + vb.y - ty);
      return da - db;
    });
    for (const dir of dirs) {
      const v = DIR_VEC[dir];
      const nx = cur.gx + v.x;
      const ny = cur.gy + v.y;
      if (nx < 0 || ny < 0 || nx >= TANKPVP_COLS || ny >= TANKPVP_ROWS) continue;
      const idx = ny * TANKPVP_COLS + nx;
      if (visited[idx]) continue;
      if (nx === tx && ny === ty) return cur.firstDir ?? dir;
      const tile = tileAt(match, nx, ny);
      if (!tile) continue;
      if (tile.wall !== 'none') {
        if (!allowDestructible || tile.wall === 'iron_blue' || tile.wall === 'iron_orange') continue;
      }
      if (match.structures.some((s) => s.active && s.gx === nx && s.gy === ny)) continue;
      if (!ignoreOccupiedFirstStep && cur.firstDir === null && isTileOccupied(match, selfId, nx, ny)) {
        continue;
      }
      visited[idx] = 1;
      queue.push({ gx: nx, gy: ny, firstDir: cur.firstDir ?? dir });
    }
  }
  return null;
}

function chooseSidestepDir(
  match: TankPvpMatchInternal,
  selfId: string,
  gx: number,
  gy: number,
  tx: number,
  ty: number,
): Direction | null {
  const candidates = ALL_DIRS.filter((dir) => {
    const v = DIR_VEC[dir];
    const nx = gx + v.x;
    const ny = gy + v.y;
    return isTilePassableTerrain(match, nx, ny) && !isTileOccupied(match, selfId, nx, ny);
  });
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => {
    const va = DIR_VEC[a];
    const vb = DIR_VEC[b];
    const da = Math.hypot(gx + va.x - tx, gy + va.y - ty);
    const db = Math.hypot(gx + vb.x - tx, gy + vb.y - ty);
    return da - db;
  });
  return candidates[0];
}

function fireWeapon(
  match: TankPvpMatchInternal,
  ownerId: string,
  team: TankPvpTeam,
  x: number,
  y: number,
  dir: Direction,
  weaponId: TankPvpWeaponId,
  damageBonus: number,
  isSoldier: boolean,
): void {
  const def = TANKPVP_WEAPONS[weaponId];
  const v = DIR_VEC[dir];
  const perpX = -v.y;
  const perpY = v.x;
  const totalDmg = isSoldier
    ? weaponId === 'plasma'
      ? TANKPVP_WEAPONS.plasma.damage
      : 1
    : def.damage + damageBonus;

  if (def.twin && !isSoldier) {
    for (const offset of [-0.14, 0.14]) {
      match.bullets.push({
        id: `bl_${match.nextId++}`,
        ownerId,
        team,
        weapon: weaponId,
        x: x + v.x * 0.42 + perpX * offset,
        y: y + v.y * 0.42 + perpY * offset,
        vx: v.x * def.speed,
        vy: v.y * def.speed,
        dir,
        damage: Math.max(1, Math.ceil(totalDmg / 2)),
        armorPiercing: def.armorPiercing,
        splashRadius: def.splashRadius,
        lifeMs: 2200,
      });
    }
  } else {
    match.bullets.push({
      id: `bl_${match.nextId++}`,
      ownerId,
      team,
      weapon: weaponId,
      x: x + v.x * 0.42,
      y: y + v.y * 0.42,
      vx: v.x * def.speed,
      vy: v.y * def.speed,
      dir,
      damage: totalDmg,
      armorPiercing: def.armorPiercing,
      splashRadius: def.splashRadius,
      lifeMs: 2200,
    });
  }
}

function awardStructureDestroy(
  match: TankPvpMatchInternal,
  s: TankPvpStructure,
  attackerId: string | null,
): void {
  s.active = false;
  s.hp = 0;
  const attacker = attackerId ? match.players.get(attackerId) : null;
  const winningTeam = enemyOf(s.team);
  const killerReward = s.kind === 'reactor' ? TANKPVP_REWARD_REACTOR_KILL : TANKPVP_REWARD_RADAR_KILL;
  const assistReward = s.kind === 'reactor' ? TANKPVP_REWARD_REACTOR_ASSIST : TANKPVP_REWARD_RADAR_ASSIST;

  if (attacker && attacker.team === winningTeam) {
    grantPlayerCoins(attacker, killerReward);
    pushEvent(match, {
      kind: 'float',
      x: s.gx + 0.5,
      y: s.gy,
      text: `+${killerReward} xu`,
      color: '#fde047',
    });
  }
  for (const ally of match.players.values()) {
    if (ally.team === winningTeam && ally.playerId !== attackerId) {
      grantPlayerCoins(ally, assistReward);
    }
  }

  pushEvent(match, {
    kind: 'expl_big',
    x: s.gx + 0.5,
    y: s.gy + 0.5,
    size: 2.8,
    sfx: 'explosion_large',
  });

  if (s.kind === 'reactor') {
    let disabledCount = 0;
    for (const f of match.factories) {
      if (f.team === s.team && f.linkedReactorSlot === s.slot && f.active) {
        f.active = false;
        disabledCount += 1;
      }
    }
    pushFeed(
      match,
      `☢️ Lò ${s.team === 'red' ? 'ĐỎ' : 'XANH'} nổ (-${disabledCount} xưởng)`,
    );
  } else {
    pushFeed(
      match,
      `📡 Radar ${s.team === 'red' ? 'ĐỎ' : 'XANH'} nổ (Khóa kho!)`,
    );
  }
}

function resolveAttackerTeam(
  match: TankPvpMatchInternal,
  attackerId: string | null,
): TankPvpTeam | null {
  if (!attackerId || attackerId === '__airstrike__') return null;
  const player = match.players.get(attackerId);
  if (player) return player.team;
  if (attackerId.startsWith('sol_red_') || attackerId.startsWith('red_turret_')) return 'red';
  if (attackerId.startsWith('sol_blue_') || attackerId.startsWith('blue_turret_')) return 'blue';
  const sol = match.soldiers.find((s) => s.id === attackerId);
  if (sol) return sol.team;
  const tur = match.turrets.find((t) => t.id === attackerId);
  if (tur) return tur.team;
  return null;
}

function recordEnemyTankDestroyed(match: TankPvpMatchInternal, killerTeam: TankPvpTeam): void {
  match.enemyTankKills[killerTeam] += 1;
  const total = match.enemyTankKills[killerTeam];
  const teamLabel = killerTeam === 'red' ? 'ĐỎ' : 'XANH';

  if (!match.soldierChassisUpgraded[killerTeam] && total >= TANKPVP_SOLDIER_MODERN_THRESHOLD) {
    match.soldierChassisUpgraded[killerTeam] = true;
    pushFeed(
      match,
      `🛡️ Phe ${teamLabel} hạ ${TANKPVP_SOLDIER_MODERN_THRESHOLD} xe! Lính hồi sinh sau nâng khung gầm Hiện đại!`,
    );
  }

  if (!match.soldierPlasmaUpgraded[killerTeam] && total >= TANKPVP_SOLDIER_PLASMA_THRESHOLD) {
    match.soldierPlasmaUpgraded[killerTeam] = true;
    for (const s of match.soldiers) {
      if (s.team === killerTeam && s.hp > 0) {
        s.weapon = 'plasma';
        pushEvent(match, {
          kind: 'float',
          x: s.x,
          y: s.y - 0.5,
          text: 'Plasma đơn!',
          color: '#38bdf8',
        });
      }
    }
    pushFeed(
      match,
      `⚡ Phe ${teamLabel} hạ ${TANKPVP_SOLDIER_PLASMA_THRESHOLD} xe! Toàn bộ xe lính dùng Plasma đơn vô hạn!`,
    );
  }
}

function damagePlayer(
  match: TankPvpMatchInternal,
  target: TankPvpPlayerInternal,
  dmg: number,
  attackerId: string | null,
): void {
  if (!target.alive || target.invulnMs > 0) return;
  target.hitFlashMs = 150;
  let rem = dmg;
  let appliedDmg = 0;
  if (target.shield > 0) {
    const abs = Math.min(target.shield, rem);
    target.shield -= abs;
    rem -= abs;
    appliedDmg += abs;
  }
  if (rem > 0) {
    const hpLost = Math.min(target.hp, rem);
    target.hp = Math.max(0, target.hp - hpLost);
    appliedDmg += hpLost;
  }
  if (appliedDmg > 0) {
    target.damageTaken += appliedDmg;
    if (attackerId) {
      const attacker = match.players.get(attackerId);
      if (attacker && attacker.team !== target.team) {
        attacker.damageDealt += appliedDmg;
      }
    }
  }
  if (target.hp > 0) {
    pushEvent(match, { kind: 'expl_small', x: target.x, y: target.y, size: 0.65, sfx: 'hit_metal01' });
    return;
  }

  // Player destroyed
  target.alive = false;
  target.deaths += 1;
  target.moving = false;
  target.inputDir = null;
  target.inputFire = false;
  target.pendingTurnDir = null;
  target.queuedStepDir = null;
  if (match.suddenDeath) {
    target.permanentlyEliminated = true;
    target.respawnTimerMs = 0;
  } else {
    target.respawnTimerMs = computeTankPvpRespawnMs(target.deaths);
  }

  pushEvent(match, {
    kind: 'expl_big',
    x: target.x,
    y: target.y,
    size: 1.9,
    sfx: 'explosion_medium01',
  });

  const killer = attackerId ? match.players.get(attackerId) : null;
  if (killer && killer.team !== target.team) {
    killer.kills += 1;
    grantPlayerCoins(killer, TANKPVP_REWARD_PLAYER_KILL_COINS);
    grantPlayerStars(killer, TANKPVP_REWARD_PLAYER_KILL_STARS);
    pushEvent(match, {
      kind: 'float',
      x: target.x,
      y: target.y - 0.5,
      text: `+${TANKPVP_REWARD_PLAYER_KILL_COINS} xu +1★`,
      color: '#fde047',
    });
    pushFeed(match, `💥 ${killer.name} → ${target.name} (+${TANKPVP_REWARD_PLAYER_KILL_COINS} xu, +1★)`);
  } else if (attackerId === '__airstrike__') {
    pushFeed(match, `✈️ ${target.name} trúng bom`);
  } else {
    pushFeed(match, `💥 ${target.name} bị hạ`);
  }

  const killerTeam = resolveAttackerTeam(match, attackerId);
  if (killerTeam && killerTeam !== target.team) {
    recordEnemyTankDestroyed(match, killerTeam);
  }
}

function damageSoldier(
  match: TankPvpMatchInternal,
  sol: TankPvpSoldierInternal,
  dmg: number,
  attackerId: string | null,
): void {
  if (sol.hp <= 0) return;
  sol.hitFlashMs = 140;
  const hpLost = Math.min(sol.hp, dmg);
  sol.hp -= hpLost;
  if (hpLost > 0 && attackerId) {
    const attacker = match.players.get(attackerId);
    if (attacker && attacker.team !== sol.team) {
      attacker.damageDealt += hpLost;
    }
  }
  if (sol.hp > 0) {
    pushEvent(match, { kind: 'expl_small', x: sol.x, y: sol.y, size: 0.55 });
    return;
  }
  pushEvent(match, { kind: 'expl_big', x: sol.x, y: sol.y, size: 1.35, sfx: 'explosion_small01' });

  // Start 10s respawn timer on its factory (only if factory still active)
  const fac = match.factories.find((f) => f.team === sol.team && f.slot === sol.factorySlot);
  if (fac && fac.active) {
    fac.respawnTimerMs = TANKPVP_SOLDIER_RESPAWN_MS;
  }

  const killer = attackerId ? match.players.get(attackerId) : null;
  if (killer && killer.team !== sol.team) {
    killer.soldierKills += 1;
    grantPlayerCoins(killer, TANKPVP_REWARD_SOLDIER_KILL);
    pushEvent(match, {
      kind: 'float',
      x: sol.x,
      y: sol.y - 0.4,
      text: `+${TANKPVP_REWARD_SOLDIER_KILL} xu`,
      color: '#fde047',
    });
  }

  const killerTeam = resolveAttackerTeam(match, attackerId);
  if (killerTeam && killerTeam !== sol.team) {
    recordEnemyTankDestroyed(match, killerTeam);
  }
}

function dealAreaExplosion(
  match: TankPvpMatchInternal,
  cx: number,
  cy: number,
  radius: number,
  damage: number,
  armorPiercing: boolean,
  sourceTeam: TankPvpTeam | 'neutral',
  attackerId: string | null,
  excludeId?: string,
): void {
  const minX = Math.max(0, Math.floor(cx - radius));
  const maxX = Math.min(TANKPVP_COLS - 1, Math.ceil(cx + radius));
  const minY = Math.max(0, Math.floor(cy - radius));
  const maxY = Math.min(TANKPVP_ROWS - 1, Math.ceil(cy + radius));

  for (let gy = minY; gy <= maxY; gy++) {
    for (let gx = minX; gx <= maxX; gx++) {
      const tile = tileAt(match, gx, gy);
      if (!tile || tile.wall === 'none' || tile.wall === 'iron_blue') continue;
      if (tile.wall === 'iron_orange' && !armorPiercing) continue;
      if (Math.hypot(gx + 0.5 - cx, gy + 0.5 - cy) <= radius) {
        tile.hp -= damage;
        if (tile.hp <= 0) {
          tile.wall = 'none';
          tile.hp = 0;
        }
        match.tilesVersion += 1;
      }
    }
  }

  // Damage structures & turrets (sudden death airstrikes skip base structures so final fight is player vs player!)
  if (sourceTeam !== 'neutral') {
    for (const s of match.structures) {
      if (!s.active || s.team === sourceTeam) continue;
      if (Math.hypot(s.gx + 0.5 - cx, s.gy + 0.5 - cy) <= radius + 0.35) {
        const hpLost = Math.min(s.hp, damage);
        s.hp -= hpLost;
        if (hpLost > 0 && attackerId) {
          const attacker = match.players.get(attackerId);
          if (attacker && attacker.team !== s.team) {
            attacker.damageDealt += hpLost;
          }
        }
        if (s.hp <= 0) {
          awardStructureDestroy(match, s, attackerId);
        }
      }
    }
    for (const tur of match.turrets) {
      if (!tur.active || tur.team === sourceTeam) continue;
      if (Math.hypot(tur.gx + 0.5 - cx, tur.gy + 0.5 - cy) <= radius + 0.35) {
        damageTurret(match, tur, damage, attackerId);
      }
    }
  }

  for (const p of match.players.values()) {
    if (!p.alive || p.playerId === excludeId) continue;
    if (sourceTeam !== 'neutral' && p.team === sourceTeam) continue;
    const d = Math.hypot(p.x - cx, p.y - cy);
    if (d <= radius) {
      const scaled = Math.max(1, Math.round(damage * Math.max(0.45, 1 - (d / (radius + 0.5)) * 0.45)));
      damagePlayer(match, p, scaled, attackerId);
    }
  }

  for (const sol of match.soldiers) {
    if (sol.hp <= 0 || sol.id === excludeId) continue;
    if (sourceTeam !== 'neutral' && sol.team === sourceTeam) continue;
    const d = Math.hypot(sol.x - cx, sol.y - cy);
    if (d <= radius) {
      const scaled = Math.max(1, Math.round(damage * Math.max(0.5, 1 - (d / (radius + 0.5)) * 0.45)));
      damageSoldier(match, sol, scaled, attackerId);
    }
  }
}

function damageTurret(
  match: TankPvpMatchInternal,
  tur: TankPvpTurretInternal,
  dmg: number,
  attackerId: string | null,
): void {
  if (!tur.active) return;
  tur.hitFlashMs = 150;
  const hpLost = Math.min(tur.hp, dmg);
  tur.hp -= hpLost;
  if (hpLost > 0 && attackerId) {
    const attacker = match.players.get(attackerId);
    if (attacker && attacker.team !== tur.team) {
      attacker.damageDealt += hpLost;
    }
  }
  if (tur.hp > 0) return;

  tur.active = false;
  tur.hp = 0;
  const winningTeam = enemyOf(tur.team);
  const attacker = attackerId ? match.players.get(attackerId) : null;
  if (attacker && attacker.team === winningTeam) {
    grantPlayerCoins(attacker, TANKPVP_REWARD_TURRET_KILL);
    pushEvent(match, {
      kind: 'float',
      x: tur.gx + 0.5,
      y: tur.gy,
      text: `+${TANKPVP_REWARD_TURRET_KILL} xu`,
      color: '#fde047',
    });
  }
  for (const ally of match.players.values()) {
    if (ally.team === winningTeam && ally.playerId !== attackerId) {
      grantPlayerCoins(ally, TANKPVP_REWARD_TURRET_ASSIST);
    }
  }
  pushEvent(match, {
    kind: 'expl_big',
    x: tur.gx + 0.5,
    y: tur.gy + 0.5,
    size: 2.1,
    sfx: 'explosion_large',
  });
  const laneLabel = tur.lane === 'top' ? 'trên' : tur.lane === 'mid' ? 'giữa' : 'dưới';
  pushFeed(match, `🎯 Ụ súng ${laneLabel} ${tur.team === 'red' ? 'ĐỎ' : 'XANH'} bị phá`);
}

function hasTurretClearShot(
  match: TankPvpMatchInternal,
  sx: number,
  sy: number,
  tx: number,
  ty: number,
): boolean {
  const dx = tx - sx;
  const dy = ty - sy;
  const dist = Math.hypot(dx, dy);
  const steps = Math.ceil(dist * 2.5);
  for (let i = 1; i < steps; i++) {
    const f = i / steps;
    const gx = Math.floor(sx + dx * f);
    const gy = Math.floor(sy + dy * f);
    const tile = tileAt(match, gx, gy);
    if (!tile) return false;
    if (tile.wall === 'iron_blue' || tile.wall === 'iron_orange') return false;
  }
  return true;
}

function updateTurrets(match: TankPvpMatchInternal, dtMs: number): void {
  const RANGE = 8.5;
  const dtSec = dtMs / 1000;
  for (const tur of match.turrets) {
    if (!tur.active) continue;
    if (tur.hitFlashMs > 0) tur.hitFlashMs = Math.max(0, tur.hitFlashMs - dtMs);
    if (tur.fireCooldownMs > 0) tur.fireCooldownMs = Math.max(0, tur.fireCooldownMs - dtMs);

    const sx = tur.gx + 0.5;
    const sy = tur.gy + 0.5;
    let targetX = 0;
    let targetY = 0;
    let bestD = Infinity;
    let found = false;

    for (const sol of match.soldiers) {
      if (sol.hp <= 0 || sol.team === tur.team) continue;
      const d = Math.hypot(sol.x - sx, sol.y - sy);
      if (d <= RANGE && d < bestD && hasTurretClearShot(match, sx, sy, sol.x, sol.y)) {
        bestD = d;
        targetX = sol.x;
        targetY = sol.y;
        found = true;
      }
    }
    for (const p of match.players.values()) {
      if (!p.alive || p.team === tur.team) continue;
      const d = Math.hypot(p.x - sx, p.y - sy);
      if (d <= RANGE && d < bestD && hasTurretClearShot(match, sx, sy, p.x, p.y)) {
        bestD = d;
        targetX = p.x;
        targetY = p.y;
        found = true;
      }
    }

    if (!found) continue;

    const dx = targetX - sx;
    const dy = targetY - sy;
    const len = Math.max(0.001, Math.hypot(dx, dy));
    // Matches DIR_ANGLE convention: down=0, left=pi/2, up=pi, right=3pi/2
    const desiredAngle = Math.atan2(-dx, dy);
    let diff = desiredAngle - tur.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const maxStep = 6.5 * dtSec;
    if (Math.abs(diff) <= maxStep) tur.angle = desiredAngle;
    else tur.angle += Math.sign(diff) * maxStep;

    if (Math.abs(diff) <= 0.4 && tur.fireCooldownMs <= 0) {
      const vx = (dx / len) * 11.2;
      const vy = (dy / len) * 11.2;
      const dir: Direction =
        Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'right' : 'left') : dy >= 0 ? 'down' : 'up';
      match.bullets.push({
        id: `bl_${match.nextId++}`,
        ownerId: tur.id,
        team: tur.team,
        weapon: 'light',
        x: sx + (dx / len) * 0.56,
        y: sy + (dy / len) * 0.56,
        vx,
        vy,
        dir,
        damage: 2,
        armorPiercing: false,
        splashRadius: 0,
        lifeMs: 1100,
      });
      pushEvent(match, {
        kind: 'expl_small',
        x: sx + (dx / len) * 0.56,
        y: sy + (dy / len) * 0.56,
        size: 0.45,
        sfx: 'shell_default',
      });
      tur.fireCooldownMs = 1250;
    }
  }
}

function updateEnemyCommanderBot(match: TankPvpMatchInternal, bot: TankPvpPlayerInternal, dtMs: number): void {
  if (!bot.alive || bot.freezeMs > 0) return;
  bot.botDecisionMs -= dtMs;
  if (bot.botDecisionMs > 0) return;
  bot.botDecisionMs = 180;

  // Spend coins opportunistically when in base
  if (bot.canShop && bot.inBaseZone && bot.coins >= 30 && bot.ammo.double === 0) {
    handleTankPvpBuy(match, bot.playerId, { category: 'weapon', id: 'double' });
  }
  if (bot.canShop && bot.inBaseZone && bot.hp < bot.maxHp * 0.6 && bot.coins >= 25) {
    handleTankPvpBuy(match, bot.playerId, { category: 'repair_now' });
  }

  // Pick nearest enemy player -> soldier -> structure
  let targetGx = bot.team === 'red' ? TANKPVP_COLS - 2 : 1;
  let targetGy = Math.floor(TANKPVP_ROWS / 2);
  let bestD = Infinity;

  for (const p of match.players.values()) {
    if (!p.alive || p.team === bot.team) continue;
    const d = Math.hypot(p.x - bot.x, p.y - bot.y);
    if (d < bestD && d <= 14) {
      bestD = d;
      targetGx = p.gx;
      targetGy = p.gy;
    }
  }
  if (bestD === Infinity) {
    for (const sol of match.soldiers) {
      if (sol.hp <= 0 || sol.team === bot.team) continue;
      const d = Math.hypot(sol.x - bot.x, sol.y - bot.y);
      if (d < bestD && d <= 12) {
        bestD = d;
        targetGx = sol.gx;
        targetGy = sol.gy;
      }
    }
  }
  if (bestD === Infinity) {
    for (const s of match.structures) {
      if (!s.active || s.team === bot.team) continue;
      const d = Math.hypot(s.gx + 0.5 - bot.x, s.gy + 0.5 - bot.y);
      if (d < bestD) {
        bestD = d;
        targetGx = s.gx;
        targetGy = s.gy;
      }
    }
  }

  const los = checkLineOfSight(match, bot.gx, bot.gy, targetGx, targetGy, 9);
  if (los.dir && (los.result === 'clear' || los.result === 'destructible')) {
    bot.inputDir = los.dir;
    bot.inputFire = true;
    return;
  }

  const next =
    findNextStepDir(match, bot.playerId, bot.gx, bot.gy, targetGx, targetGy, false) ??
    findNextStepDir(match, bot.playerId, bot.gx, bot.gy, targetGx, targetGy, true) ??
    chooseSidestepDir(match, bot.playerId, bot.gx, bot.gy, targetGx, targetGy);
  bot.inputDir = next;
  if (next) {
    const v = DIR_VEC[next];
    const t = tileAt(match, bot.gx + v.x, bot.gy + v.y);
    bot.inputFire = Boolean(t && t.wall !== 'none' && t.wall !== 'iron_blue' && t.wall !== 'iron_orange');
  } else {
    bot.inputFire = false;
  }
}

export function stepTankPvpMatch(
  match: TankPvpMatchInternal,
  dtMs: number,
): { matchEnded: boolean } {
  match.pendingEvents = [];
  pruneExpiredFeed(match);
  if (match.phase === 'match_end') return { matchEnded: true };

  const dtSec = dtMs / 1000;
  match.elapsedMs += dtMs;

  // Passive balanced coin trickle (+2 xu / 5s)
  match.passiveCoinAccumMs += dtMs;
  if (match.passiveCoinAccumMs >= TANKPVP_PASSIVE_COIN_INTERVAL_MS) {
    match.passiveCoinAccumMs -= TANKPVP_PASSIVE_COIN_INTERVAL_MS;
    for (const p of match.players.values()) {
      if (p.alive || !p.permanentlyEliminated) {
        grantPlayerCoins(p, TANKPVP_PASSIVE_COINS);
      }
    }
  }

  // 10-minute Sudden Death Airstrike Mode
  if (!match.suddenDeath && match.elapsedMs >= TANKPVP_SUDDEN_DEATH_AT_MS) {
    match.suddenDeath = true;
    match.airstrikeAccumMs = TANKPVP_AIRSTRIKE_INTERVAL_MS; // First strike immediately!
    for (const p of match.players.values()) {
      if (!p.alive) {
        p.permanentlyEliminated = true;
        p.respawnTimerMs = 0;
      }
    }
    pushFeed(match, '✈️ BÃO BOM! Mỗi 5s · 1 MẠNG!');
  }

  if (match.suddenDeath) {
    match.airstrikeAccumMs += dtMs;
    if (match.airstrikeAccumMs >= TANKPVP_AIRSTRIKE_INTERVAL_MS) {
      match.airstrikeAccumMs -= TANKPVP_AIRSTRIKE_INTERVAL_MS;
      // Launch 2 sweeping bombers across random rows
      const rowA = 2 + Math.floor(nextRng(match) * (TANKPVP_ROWS - 4));
      const rowB = Math.max(2, Math.min(TANKPVP_ROWS - 3, (rowA + 5) % (TANKPVP_ROWS - 3) + 2));
      match.airstrikes.push({
        id: `air_${match.nextId++}`,
        x: -2,
        y: rowA + 0.5,
        targetY: rowA + 0.5,
        dirX: 1,
        vx: 9.5,
        dropsLeft: 4,
        nextDropX: 2.5,
        damage: 10,
      });
      match.airstrikes.push({
        id: `air_${match.nextId++}`,
        x: TANKPVP_COLS + 2,
        y: rowB + 0.5,
        targetY: rowB + 0.5,
        dirX: -1,
        vx: -9.5,
        dropsLeft: 4,
        nextDropX: TANKPVP_COLS - 2.5,
        damage: 10,
      });
    }
  }

  // Update factories & soldier respawn (10s after death, capped at 4 alive per team)
  for (const fac of match.factories) {
    if (!fac.active) continue;
    const hasMySoldier = match.soldiers.some((s) => s.team === fac.team && s.factorySlot === fac.slot && s.hp > 0);
    if (hasMySoldier) {
      fac.respawnTimerMs = 0;
      continue;
    }
    const aliveTeamCount = match.soldiers.filter((s) => s.team === fac.team && s.hp > 0).length;
    if (aliveTeamCount >= TANKPVP_MAX_SOLDIERS_PER_TEAM) continue;
    if (fac.respawnTimerMs > 0) {
      fac.respawnTimerMs = Math.max(0, fac.respawnTimerMs - dtMs);
    }
    if (fac.respawnTimerMs <= 0) {
      if (!spawnSoldierFromFactory(match, fac)) {
        fac.respawnTimerMs = 800;
      }
    }
  }

  // Update players
  for (const p of match.players.values()) {
    if (p.hitFlashMs > 0) p.hitFlashMs = Math.max(0, p.hitFlashMs - dtMs);
    if (p.invulnMs > 0) p.invulnMs = Math.max(0, p.invulnMs - dtMs);
    if (p.speedBoostMs > 0) p.speedBoostMs = Math.max(0, p.speedBoostMs - dtMs);
    if (p.freezeMs > 0) p.freezeMs = Math.max(0, p.freezeMs - dtMs);
    if (p.fireCooldownMs > 0) p.fireCooldownMs = Math.max(0, p.fireCooldownMs - dtMs);

    if (!p.alive) {
      if (!p.permanentlyEliminated && !match.suddenDeath) {
        p.respawnTimerMs = Math.max(0, p.respawnTimerMs - dtMs);
        if (p.respawnTimerMs <= 0) {
          const pad = TANKPVP_SPAWN_ZONES[p.team].pads[p.slotIndex % 4];
          p.gx = pad.gx;
          p.gy = pad.gy;
          p.x = pad.gx + 0.5;
          p.y = pad.gy + 0.5;
          p.fromX = p.x;
          p.fromY = p.y;
          p.toX = p.x;
          p.toY = p.y;
          p.targetGx = p.gx;
          p.targetGy = p.gy;
          p.moving = false;
          p.pendingTurnDir = null;
          p.queuedStepDir = null;
          p.inputDir = null;
          p.inputFire = false;
          p.hitFlashMs = 0;
          p.freezeMs = 0;
          p.speedBoostMs = 0;
          p.fireCooldownMs = 0;
          p.dir = p.team === 'red' ? 'right' : 'left';
          p.hp = p.maxHp;
          p.shield = p.maxShield;
          p.invulnMs = 2500;
          p.alive = true;
        }
      }
      const radar = getTeamRadar(match, p.team);
      p.inBaseZone = true;
      p.canShop = !p.permanentlyEliminated && Boolean(radar?.active);
      continue;
    }

    if (p.isBot) {
      updateEnemyCommanderBot(match, p, dtMs);
    }

    // Smooth continuous sub-tick step chaining so movement never pauses on tile edges
    if (p.freezeMs <= 0) {
      const baseSpeed = p.upgrades.modern > 0 ? TANKPVP_MODERN_SPEED : TANKPVP_PLAYER_SPEED;
      const spd = baseSpeed * (p.speedBoostMs > 0 ? TANKPVP_SPEED_BOOST_MULT : 1);
      let remDt = dtSec;
      for (let iter = 0; iter < 2 && remDt > 0; iter++) {
        if (p.moving) {
          remDt = advanceStep(p, remDt);
          if (p.moving) break;
        }
        if (!p.isBot) {
          if (p.pendingTurnDir) {
            p.dir = p.pendingTurnDir;
            p.pendingTurnDir = null;
            p.queuedStepDir = null;
            break;
          }
          const moveDir = p.queuedStepDir ?? p.inputDir;
          if (moveDir) {
            p.queuedStepDir = null;
            if (beginStep(match, p, p.playerId, moveDir, spd)) {
              remDt = advanceStep(p, remDt);
            } else {
              break;
            }
          } else {
            break;
          }
        } else if (p.inputDir) {
          if (beginStep(match, p, p.playerId, p.inputDir, spd)) {
            remDt = advanceStep(p, remDt);
          } else {
            break;
          }
        } else {
          break;
        }
      }
    }

    if (p.freezeMs <= 0 && p.inputFire && p.fireCooldownMs <= 0) {
      let wId = p.activeWeapon;
      if (wId !== 'light') {
        if (p.ammo[wId] <= 0) {
          wId = 'light';
          p.activeWeapon = 'light';
        } else {
          p.ammo[wId] -= 1;
          if (p.ammo[wId] <= 0) p.activeWeapon = 'light';
        }
      }
      const def = TANKPVP_WEAPONS[wId];
      fireWeapon(match, p.playerId, p.team, p.x, p.y, p.dir, wId, p.upgrades.bullet, false);
      const cdMult = p.upgrades.modern > 0 ? 0.85 : 1;
      p.fireCooldownMs = def.cooldown * 1000 * cdMult;
    }

    const radar = getTeamRadar(match, p.team);
    p.inBaseZone = isPlayerInBaseZone(p);
    p.canShop = p.inBaseZone && Boolean(radar?.active);
  }

  // Update defensive lane turrets (3 per side)
  updateTurrets(match, dtMs);

  // Update AI soldier tanks — strict priority:
  // 1) Enemy soldier tanks (within engagement range)
  // 2) Enemy player tanks (within engagement range)
  // 3) Enemy defensive lane turrets (within engagement range)
  // 4) Advance and destroy enemy structures (Reactors / Radar)
  for (let i = match.soldiers.length - 1; i >= 0; i--) {
    const sol = match.soldiers[i];
    if (sol.hp <= 0) {
      match.soldiers.splice(i, 1);
      continue;
    }
    if (sol.hitFlashMs > 0) sol.hitFlashMs = Math.max(0, sol.hitFlashMs - dtMs);
    if (sol.freezeMs > 0) {
      sol.freezeMs = Math.max(0, sol.freezeMs - dtMs);
      continue;
    }
    if (sol.fireCooldownMs > 0) sol.fireCooldownMs = Math.max(0, sol.fireCooldownMs - dtMs);

    // Advance ongoing step with sub-tick carry-over
    let remDt = dtSec;
    if (sol.moving) {
      remDt = advanceStep(sol, remDt);
      if (sol.moving) continue;
    }

    if (sol.waitMs > 0) {
      sol.waitMs = Math.max(0, sol.waitMs - dtMs);
      if (sol.waitMs > 0) continue;
    }

    // Update defensive lane turrets
    // (invoked once per step right before soldiers)

    // Strict target priority selection
    const ENGAGE_RANGE = 14;
    let tgtGx = sol.team === 'red' ? TANKPVP_COLS - 2 : 1;
    let tgtGy = sol.factorySlot < 2 ? 2 : TANKPVP_ROWS - 3;
    let targetKind: 'soldier' | 'player' | 'turret' | 'structure' = 'structure';
    let bestD = Infinity;

    // Priority 1: Enemy soldier tanks
    for (const other of match.soldiers) {
      if (other.hp <= 0 || other.team === sol.team) continue;
      const d = Math.hypot(other.x - sol.x, other.y - sol.y);
      if (d <= ENGAGE_RANGE && d < bestD) {
        bestD = d;
        tgtGx = other.gx;
        tgtGy = other.gy;
        targetKind = 'soldier';
      }
    }

    // Priority 2: Enemy player tanks (only if no enemy soldier in engagement range)
    if (targetKind !== 'soldier') {
      bestD = Infinity;
      for (const o of match.players.values()) {
        if (!o.alive || o.team === sol.team) continue;
        const d = Math.hypot(o.x - sol.x, o.y - sol.y);
        if (d <= ENGAGE_RANGE && d < bestD) {
          bestD = d;
          tgtGx = o.gx;
          tgtGy = o.gy;
          targetKind = 'player';
        }
      }
    }

    // Priority 3: Active enemy lane turrets blocking advance
    if (targetKind === 'structure') {
      bestD = Infinity;
      for (const tur of match.turrets) {
        if (!tur.active || tur.team === sol.team) continue;
        const d = Math.hypot(tur.gx + 0.5 - sol.x, tur.gy + 0.5 - sol.y);
        if (d <= 11 && d < bestD) {
          bestD = d;
          tgtGx = tur.gx;
          tgtGy = tur.gy;
          targetKind = 'turret';
        }
      }
    }

    // Priority 4: Enemy structures (always push forward to enemy base!)
    if (targetKind === 'structure') {
      bestD = Infinity;
      for (const st of match.structures) {
        if (!st.active || st.team === sol.team) continue;
        const d = Math.hypot(st.gx + 0.5 - sol.x, st.gy + 0.5 - sol.y);
        if (d < bestD) {
          bestD = d;
          tgtGx = st.gx;
          tgtGy = st.gy;
          targetKind = 'structure';
        }
      }
    }

    // Check clear or destructible line of sight to fire immediately without getting stuck on iron walls
    const los = checkLineOfSight(match, sol.gx, sol.gy, tgtGx, tgtGy, 8);
    if (los.dir && los.result === 'clear') {
      sol.dir = los.dir;
      if (sol.fireCooldownMs <= 0) {
        fireWeapon(match, sol.id, sol.team, sol.x, sol.y, los.dir, sol.weapon, 0, true);
        sol.fireCooldownMs = 850 + Math.floor(nextRng(match) * 300);
      }
      // Keep advancing closer if far from target (unless already dueling close-range)
      const distTiles = Math.abs(tgtGx - sol.gx) + Math.abs(tgtGy - sol.gy);
      if (distTiles <= 3 || (targetKind === 'soldier' && distTiles <= 4)) {
        continue;
      }
    } else if (los.dir && los.result === 'destructible' && sol.fireCooldownMs <= 0) {
      sol.dir = los.dir;
      fireWeapon(match, sol.id, sol.team, sol.x, sol.y, los.dir, sol.weapon, 0, true);
      sol.fireCooldownMs = 800;
    }

    // Navigate with full-map BFS (first avoiding occupied cells, then breaking soft walls if needed)
    let nextDir =
      findNextStepDir(match, sol.id, sol.gx, sol.gy, tgtGx, tgtGy, false, false) ??
      findNextStepDir(match, sol.id, sol.gx, sol.gy, tgtGx, tgtGy, true, false);

    if (nextDir) {
      const v = DIR_VEC[nextDir];
      const wallAhead = tileAt(match, sol.gx + v.x, sol.gy + v.y);
      if (
        wallAhead &&
        wallAhead.wall !== 'none' &&
        wallAhead.wall !== 'iron_blue' &&
        wallAhead.wall !== 'iron_orange'
      ) {
        sol.dir = nextDir;
        if (sol.fireCooldownMs <= 0) {
          fireWeapon(match, sol.id, sol.team, sol.x, sol.y, nextDir, sol.weapon, 0, true);
          sol.fireCooldownMs = 700;
        }
        continue;
      }
      if (beginStep(match, sol, sol.id, nextDir, sol.speed)) {
        advanceStep(sol, remDt);
        continue;
      }
    }

    // Anti-stuck fallback: sidestep laterally around teammates toward target
    const sidestep = chooseSidestepDir(match, sol.id, sol.gx, sol.gy, tgtGx, tgtGy);
    if (sidestep && beginStep(match, sol, sol.id, sidestep, sol.speed)) {
      advanceStep(sol, remDt);
      continue;
    }

    // Last resort: check if a wall in the fallback BFS path can be cleared
    nextDir = findNextStepDir(match, sol.id, sol.gx, sol.gy, tgtGx, tgtGy, true, true);
    if (nextDir) {
      const v = DIR_VEC[nextDir];
      const wallAhead = tileAt(match, sol.gx + v.x, sol.gy + v.y);
      if (
        wallAhead &&
        wallAhead.wall !== 'none' &&
        wallAhead.wall !== 'iron_blue' &&
        wallAhead.wall !== 'iron_orange'
      ) {
        sol.dir = nextDir;
        if (sol.fireCooldownMs <= 0) {
          fireWeapon(match, sol.id, sol.team, sol.x, sol.y, nextDir, sol.weapon, 0, true);
          sol.fireCooldownMs = 700;
        }
        continue;
      }
    }
    sol.waitMs = 120;
  }

  // Update bullets
  const removedBullets = new Set<number>();
  for (let i = 0; i < match.bullets.length; i++) {
    if (removedBullets.has(i)) continue;
    const b = match.bullets[i];
    b.x += b.vx * dtSec;
    b.y += b.vy * dtSec;
    b.lifeMs -= dtMs;
    if (b.lifeMs <= 0 || b.x < 0 || b.y < 0 || b.x >= TANKPVP_COLS || b.y >= TANKPVP_ROWS) {
      removedBullets.add(i);
      continue;
    }

    const gx = Math.floor(b.x);
    const gy = Math.floor(b.y);
    const tile = tileAt(match, gx, gy);
    if (tile && tile.wall !== 'none') {
      if (tile.wall !== 'iron_blue' && (tile.wall !== 'iron_orange' || b.armorPiercing)) {
        tile.hp -= b.damage;
        if (tile.hp <= 0) {
          tile.wall = 'none';
          tile.hp = 0;
        }
        match.tilesVersion += 1;
      }
      pushEvent(match, {
        kind: b.weapon === 'plasma' || b.weapon === 'double_plasma' ? 'expl_plasma' : 'expl_small',
        x: b.x,
        y: b.y,
        size: 0.65,
      });
      if (b.splashRadius > 0) {
        dealAreaExplosion(match, b.x, b.y, b.splashRadius, Math.ceil(b.damage * 0.55), b.armorPiercing, b.team, b.ownerId);
      }
      removedBullets.add(i);
      continue;
    }

    // Structures hit
    let hitStruct = false;
    for (const s of match.structures) {
      if (!s.active || s.team === b.team) continue;
      if (Math.abs(b.x - (s.gx + 0.5)) < 0.62 && Math.abs(b.y - (s.gy + 0.5)) < 0.62) {
        const hpLost = Math.min(s.hp, b.damage);
        s.hp -= hpLost;
        if (hpLost > 0 && b.ownerId) {
          const attacker = match.players.get(b.ownerId);
          if (attacker && attacker.team !== s.team) {
            attacker.damageDealt += hpLost;
          }
        }
        pushEvent(match, { kind: 'expl_small', x: b.x, y: b.y, size: 0.85, sfx: 'hit_metal01' });
        if (s.hp <= 0) awardStructureDestroy(match, s, b.ownerId);
        hitStruct = true;
        break;
      }
    }
    if (hitStruct) {
      removedBullets.add(i);
      continue;
    }

    // Enemy turrets hit
    let hitTurret = false;
    for (const tur of match.turrets) {
      if (!tur.active || tur.team === b.team) continue;
      if (Math.abs(b.x - (tur.gx + 0.5)) < 0.55 && Math.abs(b.y - (tur.gy + 0.5)) < 0.55) {
        damageTurret(match, tur, b.damage, b.ownerId);
        pushEvent(match, { kind: 'expl_small', x: b.x, y: b.y, size: 0.72, sfx: 'hit_metal01' });
        if (b.splashRadius > 0) {
          dealAreaExplosion(match, b.x, b.y, b.splashRadius, Math.ceil(b.damage * 0.55), b.armorPiercing, b.team, b.ownerId);
        }
        hitTurret = true;
        break;
      }
    }
    if (hitTurret) {
      removedBullets.add(i);
      continue;
    }

    // Enemy players hit
    let hitEntity = false;
    for (const p of match.players.values()) {
      if (!p.alive || p.team === b.team) continue;
      if (Math.abs(b.x - p.x) < 0.44 && Math.abs(b.y - p.y) < 0.44) {
        damagePlayer(match, p, b.damage, b.ownerId);
        if (b.splashRadius > 0) {
          dealAreaExplosion(match, b.x, b.y, b.splashRadius, Math.ceil(b.damage * 0.55), b.armorPiercing, b.team, b.ownerId, p.playerId);
        }
        removedBullets.add(i);
        hitEntity = true;
        break;
      }
    }
    if (hitEntity) continue;

    // Enemy soldiers hit
    for (const sol of match.soldiers) {
      if (sol.hp <= 0 || sol.team === b.team) continue;
      if (Math.abs(b.x - sol.x) < 0.44 && Math.abs(b.y - sol.y) < 0.44) {
        damageSoldier(match, sol, b.damage, b.ownerId);
        if (b.splashRadius > 0) {
          dealAreaExplosion(match, b.x, b.y, b.splashRadius, Math.ceil(b.damage * 0.55), b.armorPiercing, b.team, b.ownerId, sol.id);
        }
        removedBullets.add(i);
        hitEntity = true;
        break;
      }
    }
    if (hitEntity) continue;

    // Bullet vs bullet
    for (let j = i + 1; j < match.bullets.length; j++) {
      if (removedBullets.has(j)) continue;
      const o = match.bullets[j];
      if (o.team !== b.team && Math.hypot(o.x - b.x, o.y - b.y) < 0.34) {
        pushEvent(match, { kind: 'expl_small', x: (o.x + b.x) / 2, y: (o.y + b.y) / 2, size: 0.5 });
        removedBullets.add(i);
        removedBullets.add(j);
        break;
      }
    }
  }
  if (removedBullets.size > 0) {
    match.bullets = match.bullets.filter((_, idx) => !removedBullets.has(idx));
  }

  // Update mines
  for (let i = match.mines.length - 1; i >= 0; i--) {
    const m = match.mines[i];
    const cx = m.gx + 0.5;
    const cy = m.gy + 0.5;
    let triggered = false;
    for (const p of match.players.values()) {
      if (p.alive && p.team !== m.team && Math.hypot(p.x - cx, p.y - cy) < 0.52) {
        damagePlayer(match, p, m.damage, m.ownerId);
        triggered = true;
        break;
      }
    }
    if (!triggered) {
      for (const sol of match.soldiers) {
        if (sol.hp > 0 && sol.team !== m.team && Math.hypot(sol.x - cx, sol.y - cy) < 0.52) {
          damageSoldier(match, sol, m.damage, m.ownerId);
          triggered = true;
          break;
        }
      }
    }
    if (triggered) {
      pushEvent(match, {
        kind: m.tier === 2 ? 'expl_big_red' : 'expl_big',
        x: cx,
        y: cy,
        size: m.tier === 2 ? 2.1 : 1.6,
        sfx: m.tier === 2 ? 'explosion_large' : 'explosion_medium01',
      });
      if (m.tier === 2) {
        dealAreaExplosion(match, cx, cy, 1.8, 8, true, m.team, m.ownerId);
      }
      match.mines.splice(i, 1);
    }
  }

  // Update timed TNT bombs
  for (let i = match.bombs.length - 1; i >= 0; i--) {
    const bm = match.bombs[i];
    bm.fuseMs -= dtMs;
    if (bm.fuseMs <= 0) {
      const cx = bm.gx + 0.5;
      const cy = bm.gy + 0.5;
      pushEvent(match, { kind: 'expl_big_red', x: cx, y: cy, size: 3.1, sfx: 'explosion_large' });
      dealAreaExplosion(match, cx, cy, bm.radius, bm.damage, true, bm.team, bm.ownerId);
      match.bombs.splice(i, 1);
    }
  }

  // Update sudden death airstrike bombers
  for (let i = match.airstrikes.length - 1; i >= 0; i--) {
    const a = match.airstrikes[i];
    a.x += a.vx * dtSec;
    const hitDrop = a.dirX === 1 ? a.x >= a.nextDropX : a.x <= a.nextDropX;
    if (a.dropsLeft > 0 && hitDrop && a.x >= 1.5 && a.x <= TANKPVP_COLS - 1.5) {
      const dy = (nextRng(match) - 0.5) * 2.0;
      const bx = a.x;
      const by = Math.max(1.5, Math.min(TANKPVP_ROWS - 1.5, a.targetY + dy));
      pushEvent(match, { kind: 'expl_big_red', x: bx, y: by, size: 2.8, sfx: 'explosion_large' });
      dealAreaExplosion(match, bx, by, 2.2, a.damage, true, 'neutral', '__airstrike__');
      a.dropsLeft -= 1;
      a.nextDropX += a.dirX * (4.5 + nextRng(match) * 2.0);
    }
    if (a.x > TANKPVP_COLS + 4 || a.x < -4) {
      match.airstrikes.splice(i, 1);
    }
  }

  // Check victory conditions
  const redStructures = match.structures.filter((s) => s.team === 'red' && s.active).length;
  const blueStructures = match.structures.filter((s) => s.team === 'blue' && s.active).length;

  if (blueStructures === 0 && redStructures === 0) {
    match.phase = 'match_end';
    match.winnerTeam = 'draw';
    match.winReason = 'Cả hai căn cứ đều bị phá hủy cùng lúc!';
    return { matchEnded: true };
  }
  if (blueStructures === 0) {
    match.phase = 'match_end';
    match.winnerTeam = 'red';
    match.winReason = 'Đội Đỏ đã phá hủy toàn bộ 2 Lò hạt nhân & 1 Radar của Đội Xanh!';
    return { matchEnded: true };
  }
  if (redStructures === 0) {
    match.phase = 'match_end';
    match.winnerTeam = 'blue';
    match.winReason = 'Đội Xanh đã phá hủy toàn bộ 2 Lò hạt nhân & 1 Radar của Đội Đỏ!';
    return { matchEnded: true };
  }

  if (match.suddenDeath) {
    const redAlive = Array.from(match.players.values()).filter((p) => p.team === 'red' && p.alive).length;
    const blueAlive = Array.from(match.players.values()).filter((p) => p.team === 'blue' && p.alive).length;
    if (redAlive === 0 && blueAlive === 0) {
      match.phase = 'match_end';
      match.winnerTeam = 'draw';
      match.winReason = 'Cả hai phe đều bị tiêu diệt trong đợt bom càn quét!';
      return { matchEnded: true };
    }
    if (blueAlive === 0) {
      match.phase = 'match_end';
      match.winnerTeam = 'red';
      match.winReason = 'Đội Đỏ sống sót cuối cùng sau đợt ném bom phút 10!';
      return { matchEnded: true };
    }
    if (redAlive === 0) {
      match.phase = 'match_end';
      match.winnerTeam = 'blue';
      match.winReason = 'Đội Xanh sống sót cuối cùng sau đợt ném bom phút 10!';
      return { matchEnded: true };
    }
  }

  return { matchEnded: false };
}

export function serializeTankPvpState(
  match: TankPvpMatchInternal,
  includeTiles = true,
): TankPvpPublicState {
  const playersArr = Array.from(match.players.values());
  const makeStats = (team: TankPvpTeam) => {
    const tp = playersArr.filter((p) => p.team === team);
    return {
      reactorsAlive: match.structures.filter((s) => s.team === team && s.kind === 'reactor' && s.active).length,
      radarAlive: match.structures.some((s) => s.team === team && s.kind === 'radar' && s.active),
      turretsAlive: match.turrets.filter((t) => t.team === team && t.active).length,
      factoriesAlive: match.factories.filter((f) => f.team === team && f.active).length,
      soldiersAlive: match.soldiers.filter((s) => s.team === team && s.hp > 0).length,
      playersAlive: tp.filter((p) => p.alive).length,
      enemyTankKills: match.enemyTankKills[team],
      soldierTier: match.soldierPlasmaUpgraded[team]
        ? (2 as const)
        : match.soldierChassisUpgraded[team]
          ? (1 as const)
          : (0 as const),
      kills: tp.reduce((sum, p) => sum + p.kills, 0),
      deaths: tp.reduce((sum, p) => sum + p.deaths, 0),
      damageDealt: tp.reduce((sum, p) => sum + p.damageDealt, 0),
      damageTaken: tp.reduce((sum, p) => sum + p.damageTaken, 0),
      coinsEarned: tp.reduce((sum, p) => sum + p.coinsEarned, 0),
      starsEarned: tp.reduce((sum, p) => sum + p.starsEarned, 0),
    };
  };

  return {
    phase: match.phase,
    mapId: match.mapId,
    winnerTeam: match.winnerTeam,
    winReason: match.winReason,
    elapsedMs: match.elapsedMs,
    suddenDeath: match.suddenDeath,
    timeToSuddenDeathMs: Math.max(0, TANKPVP_SUDDEN_DEATH_AT_MS - match.elapsedMs),
    nextAirstrikeInMs: match.suddenDeath
      ? Math.max(0, TANKPVP_AIRSTRIKE_INTERVAL_MS - match.airstrikeAccumMs)
      : 0,
    width: TANKPVP_COLS,
    height: TANKPVP_ROWS,
    tilesVersion: match.tilesVersion,
    ...(includeTiles ? { tiles: match.tiles } : {}),
    structures: match.structures,
    turrets: match.turrets.map((t) => ({
      id: t.id,
      team: t.team,
      lane: t.lane,
      gx: t.gx,
      gy: t.gy,
      hp: t.hp,
      maxHp: t.maxHp,
      active: t.active,
      angle: t.angle,
      hitFlashMs: t.hitFlashMs,
    })),
    factories: match.factories,
    players: playersArr.map((p) => ({
      playerId: p.playerId,
      name: p.name,
      avatarId: p.avatarId,
      isBot: p.isBot,
      team: p.team,
      slotIndex: p.slotIndex,
      alive: p.alive,
      permanentlyEliminated: p.permanentlyEliminated,
      respawnTimerMs: p.respawnTimerMs,
      x: p.x,
      y: p.y,
      gx: p.gx,
      gy: p.gy,
      moving: p.moving,
      targetGx: p.targetGx,
      targetGy: p.targetGy,
      dir: p.dir,
      hp: p.hp,
      maxHp: p.maxHp,
      shield: p.shield,
      maxShield: p.maxShield,
      coins: p.coins,
      coinsEarned: p.coinsEarned,
      stars: p.stars,
      starsEarned: p.starsEarned,
      kills: p.kills,
      soldierKills: p.soldierKills,
      deaths: p.deaths,
      damageDealt: p.damageDealt,
      damageTaken: p.damageTaken,
      activeWeapon: p.activeWeapon,
      ammo: { ...p.ammo },
      equipment: { ...p.equipment },
      consumables: { ...p.consumables },
      upgrades: { ...p.upgrades },
      inBaseZone: p.inBaseZone,
      canShop: p.canShop,
      speedBoostMs: p.speedBoostMs,
      freezeMs: p.freezeMs,
      invulnMs: p.invulnMs,
      hitFlashMs: p.hitFlashMs,
    })),
    soldiers: match.soldiers.map((s) => ({
      id: s.id,
      team: s.team,
      factorySlot: s.factorySlot,
      modernChassis: s.modernChassis,
      weapon: s.weapon,
      x: s.x,
      y: s.y,
      gx: s.gx,
      gy: s.gy,
      moving: s.moving,
      targetGx: s.targetGx,
      targetGy: s.targetGy,
      dir: s.dir,
      hp: s.hp,
      maxHp: s.maxHp,
      freezeMs: s.freezeMs,
      hitFlashMs: s.hitFlashMs,
    })),
    bullets: match.bullets.map((b) => ({
      id: b.id,
      team: b.team,
      weapon: b.weapon,
      x: b.x,
      y: b.y,
      dir: b.dir,
    })),
    mines: match.mines.map((m) => ({
      id: m.id,
      team: m.team,
      tier: m.tier,
      gx: m.gx,
      gy: m.gy,
    })),
    bombs: match.bombs.map((bm) => ({
      id: bm.id,
      team: bm.team,
      gx: bm.gx,
      gy: bm.gy,
      fuseMs: bm.fuseMs,
      maxFuseMs: bm.maxFuseMs,
      radius: bm.radius,
    })),
    airstrikes: match.airstrikes.map((a) => ({
      id: a.id,
      x: a.x,
      y: a.y,
      dirX: a.dirX,
    })),
    events: match.pendingEvents,
    killFeed: match.killFeed,
    teamStats: {
      red: makeStats('red'),
      blue: makeStats('blue'),
    },
  };
}
