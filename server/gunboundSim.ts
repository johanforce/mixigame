import {
  buildGunboundTerrainMask,
  carveTerrainMask,
  GB_DELAY_PER_SEC,
  GB_GRAVITY,
  GB_GRID_H,
  GB_GRID_W,
  GB_ITEM_ORDER,
  GB_ITEMS,
  GB_MAPS,
  GB_MAX_LAUNCH_SPEED,
  GB_MAX_WIND_POWER,
  GB_MOBILE_ORDER,
  GB_MOBILES,
  GB_PASS_DELAY,
  GB_TERRAIN_SCALE,
  GB_TIMEOUT_DELAY,
  GB_TURN_TIME_MS,
  GB_WIND_ACCEL_UNIT,
  GB_WORLD_H,
  GB_WORLD_W,
  normalizeGunboundBotCounts,
  normalizeGunboundMobiles,
  normalizeGunboundTeams,
  resolveGunboundMapId,
} from '../src/games/gunboundConfig';
import type {
  GunboundBotDifficulty,
  GunboundConfig,
  GunboundCrater,
  GunboundEventPublic,
  GunboundItemId,
  GunboundMapId,
  GunboundMobileId,
  GunboundPlayerPublic,
  GunboundProjectilePublic,
  GunboundPublicState,
  GunboundShotType,
  GunboundTeam,
  GunboundTurnOrderMode,
} from '../src/games/gunboundConfig';

interface BotTurnPlan {
  thinkMsLeft: number;
  moveDir: -1 | 0 | 1;
  moveMsLeft: number;
  targetFacing: 1 | -1;
  targetAngle: number;
  targetPower: number;
  targetShot: GunboundShotType;
  wantedItem: GunboundItemId | null;
  itemUsed: boolean;
  replanAfterMove: boolean;
}

interface GunboundPlayerInternal {
  playerId: string;
  name: string;
  avatar: number;
  isBot: boolean;
  botPlan: BotTurnPlan | null;
  team: GunboundTeam;
  mobile: GunboundMobileId;
  x: number;
  y: number;
  vy: number;
  angle: number;
  facing: 1 | -1;
  slopeDeg: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  alive: boolean;
  fallsOut: boolean;
  delay: number;
  fuel: number;
  maxFuel: number;
  turnsTaken: number;
  selectedShot: GunboundShotType;
  lastPower: number;
  activeItem: GunboundItemId | null;
  items: Record<GunboundItemId, number>;
  kills: number;
  bunges: number;
  damageDealt: number;
  lastAttackerId: string | null;
  moveDir: -1 | 0 | 1;
  aimDir: -1 | 0 | 1;
  powerUpActive: boolean;
  pendingDelayAdd: number;
}

interface GunboundProjectileInternal {
  id: string;
  ownerId: string;
  team: GunboundTeam;
  mobile: GunboundMobileId;
  shot: GunboundShotType;
  isTeleport: boolean;
  powerUp: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  ageSec: number;
  golden: boolean;
  helixPhase: number;
  helixSign: number;
}

interface PendingBurstShot {
  ownerId: string;
  shot: GunboundShotType;
  power: number; // 0..100
  angle: number;
  facing: 1 | -1;
  originX: number;
  originY: number;
  isTeleport: boolean;
  powerUp: boolean;
  spreadOffsetDeg: number;
  helixSign: number;
  waitMs: number;
}

export interface GunboundMatchInternal {
  phase: 'playing' | 'ended';
  mapId: GunboundMapId;
  seed: number;
  rngState: number;
  mask: Uint8Array;
  craters: GunboundCrater[];
  nextCraterId: number;
  sentCraterCount: number;
  turnNumber: number;
  activePlayerId: string | null;
  lastTurnTeam: GunboundTeam | null;
  turnOrderMode: GunboundTurnOrderMode;
  botDifficulty: GunboundBotDifficulty;
  turnPhase: 'aim' | 'firing' | 'settling';
  turnTimeLeftMs: number;
  turnElapsedMs: number;
  settleTimerMs: number;
  windPower: number;
  windAngleDeg: number;
  thorLevel: number;
  thorProgress: number;
  thorX: number;
  thorY: number;
  thorDir: 1 | -1;
  winnerTeam: GunboundTeam | 'draw' | null;
  reason: string | null;
  players: Map<string, GunboundPlayerInternal>;
  projectiles: GunboundProjectileInternal[];
  pendingShots: PendingBurstShot[];
  events: GunboundEventPublic[];
  nextEventSeq: number;
  nextProjSeq: number;
  elapsedMs: number;
  maxDurationMs: number;
  suddenDeathWindCounter: number;
}

export interface GunboundMatchParticipant {
  id: string;
  name: string;
  avatar: number;
}

function nextRand(m: GunboundMatchInternal): number {
  let x = m.rngState >>> 0;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  m.rngState = x >>> 0;
  return m.rngState / 4294967296;
}

function pushEvent(
  m: GunboundMatchInternal,
  ev: Omit<GunboundEventPublic, 'id'>,
): void {
  m.nextEventSeq += 1;
  m.events.push({
    ...ev,
    id: `gbe_${m.nextEventSeq}`,
  });
  if (m.events.length > 80) {
    m.events.splice(0, m.events.length - 80);
  }
}

function isSolid(mask: Uint8Array, wx: number, wy: number): boolean {
  const gx = Math.floor(wx / GB_TERRAIN_SCALE);
  const gy = Math.floor(wy / GB_TERRAIN_SCALE);
  if (gx < 0 || gx >= GB_GRID_W) return false;
  if (gy < 0) return false;
  if (gy >= GB_GRID_H) return false;
  return mask[gy * GB_GRID_W + gx] === 1;
}

function findSurfaceY(mask: Uint8Array, wx: number, startY = 0): number | null {
  const gx = Math.max(0, Math.min(GB_GRID_W - 1, Math.floor(wx / GB_TERRAIN_SCALE)));
  const startGy = Math.max(0, Math.floor(startY / GB_TERRAIN_SCALE));
  for (let gy = startGy; gy < GB_GRID_H; gy++) {
    if (mask[gy * GB_GRID_W + gx] === 1) {
      return gy * GB_TERRAIN_SCALE;
    }
  }
  return null;
}

function computeSlopeDeg(mask: Uint8Array, wx: number, wy: number): number {
  const left = findSurfaceY(mask, wx - 16, Math.max(0, wy - 28));
  const right = findSurfaceY(mask, wx + 16, Math.max(0, wy - 28));
  if (left === null || right === null) return 0;
  const dy = Math.max(-22, Math.min(22, right - left));
  return Math.round((Math.atan2(dy, 32) * 180) / Math.PI);
}

function findSafeSpawnX(mask: Uint8Array, preferredX: number, dir: 1 | -1): number {
  for (let offset = 0; offset < 280; offset += 8) {
    const cx = Math.max(64, Math.min(GB_WORLD_W - 64, preferredX + offset * dir));
    const sy = findSurfaceY(mask, cx, 0);
    if (sy !== null && sy < GB_WORLD_H - 40) return cx;
  }
  for (let offset = 0; offset < 280; offset += 8) {
    const cx = Math.max(64, Math.min(GB_WORLD_W - 64, preferredX - offset * dir));
    const sy = findSurfaceY(mask, cx, 0);
    if (sy !== null && sy < GB_WORLD_H - 40) return cx;
  }
  return Math.max(64, Math.min(GB_WORLD_W - 64, preferredX));
}

function getSortedAliveOrder(m: GunboundMatchInternal): GunboundPlayerInternal[] {
  const alive = Array.from(m.players.values())
    .filter((p) => p.alive)
    .sort((a, b) => a.delay - b.delay || a.playerId.localeCompare(b.playerId));

  if (m.turnOrderMode !== 'team_alternate' || alive.length <= 1) {
    return alive;
  }

  // Strictly alternate between Red and Blue whenever both sides have living units
  const reds = alive.filter((p) => p.team === 'red');
  const blues = alive.filter((p) => p.team === 'blue');
  if (reds.length === 0 || blues.length === 0) {
    return alive;
  }

  const startTeam: GunboundTeam = m.lastTurnTeam === 'red' ? 'blue' : 'red';
  const result: GunboundPlayerInternal[] = [];
  let ri = 0;
  let bi = 0;
  let pickTeam: GunboundTeam = startTeam;
  while (ri < reds.length || bi < blues.length) {
    if (pickTeam === 'red' && ri < reds.length) {
      result.push(reds[ri++]);
    } else if (pickTeam === 'blue' && bi < blues.length) {
      result.push(blues[bi++]);
    } else if (ri < reds.length) {
      result.push(reds[ri++]);
    } else if (bi < blues.length) {
      result.push(blues[bi++]);
    }
    pickTeam = pickTeam === 'red' ? 'blue' : 'red';
  }
  return result;
}

function rollWind(m: GunboundMatchInternal, gentle = false): void {
  const maxW = gentle ? 14 : GB_MAX_WIND_POWER;
  const change = m.turnNumber === 0 || nextRand(m) < 0.72;
  if (!change) return;
  m.windPower = Math.floor(nextRand(m) * (maxW + 1));
  // Bias slightly toward horizontal winds for crisp, readable shots like classic GunBound
  if (nextRand(m) < 0.55) {
    const base = nextRand(m) < 0.5 ? 0 : 180;
    m.windAngleDeg = (base + (nextRand(m) - 0.5) * 44 + 360) % 360;
  } else {
    m.windAngleDeg = Math.floor(nextRand(m) * 360);
  }
}

export function createGunboundMatch(
  seed: number,
  participants: GunboundMatchParticipant[],
  config?: GunboundConfig | null,
): GunboundMatchInternal {
  const normalizedSeed = Math.abs(Math.floor(seed)) || 1001;
  const mapId = resolveGunboundMapId(config?.mapId, normalizedSeed);
  const mask = buildGunboundTerrainMask(mapId, normalizedSeed);
  const playerIds = participants.map((p) => p.id);
  const teams = normalizeGunboundTeams(playerIds, config?.teams);
  const mobiles = normalizeGunboundMobiles(playerIds, config?.mobiles);

  const turnOrderMode: GunboundTurnOrderMode =
    config?.turnOrderMode === 'classic_delay' ? 'classic_delay' : 'team_alternate';
  const botDifficulty: GunboundBotDifficulty =
    config?.botDifficulty === 'easy' || config?.botDifficulty === 'hard'
      ? config.botDifficulty
      : 'medium';

  const match: GunboundMatchInternal = {
    phase: 'playing',
    mapId,
    seed: normalizedSeed,
    rngState: (normalizedSeed * 1664525 + 1013904223) >>> 0,
    mask,
    craters: [],
    nextCraterId: 1,
    sentCraterCount: 0,
    turnNumber: 0,
    activePlayerId: null,
    lastTurnTeam: null,
    turnOrderMode,
    botDifficulty,
    turnPhase: 'aim',
    turnTimeLeftMs: GB_TURN_TIME_MS,
    turnElapsedMs: 0,
    settleTimerMs: 0,
    windPower: 0,
    windAngleDeg: 0,
    thorLevel: GB_MAPS[mapId].startThorLevel,
    thorProgress: 0,
    thorX: GB_WORLD_W / 2,
    thorY: 74,
    thorDir: 1,
    winnerTeam: null,
    reason: null,
    players: new Map(),
    projectiles: [],
    pendingShots: [],
    events: [],
    nextEventSeq: 1,
    nextProjSeq: 1,
    elapsedMs: 0,
    maxDurationMs: 15 * 60 * 1000,
    suddenDeathWindCounter: 0,
  };

  interface SpawnEntry extends GunboundMatchParticipant {
    isBot: boolean;
    fixedMobile?: GunboundMobileId;
  }

  const redList: SpawnEntry[] = [];
  const blueList: SpawnEntry[] = [];
  for (const pt of participants) {
    const entry: SpawnEntry = { ...pt, isBot: false };
    if (teams[pt.id] === 'red') redList.push(entry);
    else blueList.push(entry);
  }

  const { botRedCount, botBlueCount } = normalizeGunboundBotCounts(
    redList.length,
    blueList.length,
    config?.botRedCount,
    config?.botBlueCount,
  );

  const redBotNames = ['Raon Đỏ', 'Armor AI', 'Aduka AI', 'Chiến Xa Đỏ'];
  const blueBotNames = ['Raon Xanh', 'Mage AI', 'Boomer AI', 'Tia Sét AI'];

  for (let i = 0; i < botRedCount; i++) {
    const mob = GB_MOBILE_ORDER[(normalizedSeed + i * 2) % GB_MOBILE_ORDER.length];
    redList.push({
      id: `bot_red_${i + 1}`,
      name: redBotNames[i % redBotNames.length],
      avatar: (i + 2) % 8,
      isBot: true,
      fixedMobile: mob,
    });
  }
  for (let i = 0; i < botBlueCount; i++) {
    const mob = GB_MOBILE_ORDER[(normalizedSeed + i * 2 + 1) % GB_MOBILE_ORDER.length];
    blueList.push({
      id: `bot_blue_${i + 1}`,
      name: blueBotNames[i % blueBotNames.length],
      avatar: (i + 5) % 8,
      isBot: true,
      fixedMobile: mob,
    });
  }

  const placeTeam = (list: SpawnEntry[], team: GunboundTeam) => {
    const baseXs =
      team === 'red'
        ? [170, 290, 410, 520]
        : [GB_WORLD_W - 170, GB_WORLD_W - 290, GB_WORLD_W - 410, GB_WORLD_W - 520];
    list.forEach((pt, idx) => {
      const mobileId = pt.fixedMobile ?? mobiles[pt.id] ?? 'armor';
      const def = GB_MOBILES[mobileId];
      const spawnX = findSafeSpawnX(
        mask,
        baseXs[idx % baseXs.length] + Math.round((nextRand(match) - 0.5) * 40),
        team === 'red' ? 1 : -1,
      );
      const sy = findSurfaceY(mask, spawnX, 0) ?? 320;
      const facing: 1 | -1 = team === 'red' ? 1 : -1;
      const items: Record<GunboundItemId, number> = {
        dual: GB_ITEMS.dual.startQty,
        dual_plus: GB_ITEMS.dual_plus.startQty,
        teleport: GB_ITEMS.teleport.startQty,
        power_up: GB_ITEMS.power_up.startQty,
        repair: GB_ITEMS.repair.startQty,
      };
      // Stagger opening delay evenly by team slot so sides trade turns cleanly
      const initDelay = idx * 40 + (team === 'blue' ? 20 : 0) + Math.floor(nextRand(match) * 14);
      match.players.set(pt.id, {
        playerId: pt.id,
        name: pt.name,
        avatar: pt.avatar,
        isBot: pt.isBot,
        botPlan: null,
        team,
        mobile: mobileId,
        x: spawnX,
        y: sy,
        vy: 0,
        angle: Math.max(def.angleMin, Math.min(def.angleMax, 38)),
        facing,
        slopeDeg: computeSlopeDeg(mask, spawnX, sy),
        hp: def.maxHp,
        maxHp: def.maxHp,
        shield: def.maxShield,
        maxShield: def.maxShield,
        alive: true,
        fallsOut: false,
        delay: initDelay,
        fuel: def.moveFuel,
        maxFuel: def.moveFuel,
        turnsTaken: 0,
        selectedShot: 's1',
        lastPower: 55,
        activeItem: null,
        items,
        kills: 0,
        bunges: 0,
        damageDealt: 0,
        lastAttackerId: null,
        moveDir: 0,
        aimDir: 0,
        powerUpActive: false,
        pendingDelayAdd: 0,
      });
    });
  };

  placeTeam(redList, 'red');
  placeTeam(blueList, 'blue');
  rollWind(match, true);

  // Give human team the very first turn whenever possible
  const firstCandidate = getSortedAliveOrder(match);
  const firstHuman = firstCandidate.find((p) => !p.isBot) ?? firstCandidate[0] ?? null;
  if (firstHuman) {
    match.activePlayerId = firstHuman.playerId;
    match.lastTurnTeam = firstHuman.team;
    match.turnNumber = 1;
    firstHuman.turnsTaken = 1;
    firstHuman.fuel = firstHuman.maxFuel;
    match.turnPhase = 'aim';
    match.turnTimeLeftMs = GB_TURN_TIME_MS;
    if (firstHuman.isBot) {
      firstHuman.botPlan = buildBotTurnPlan(match, firstHuman, false);
    }
  }

  return match;
}

function checkWinCondition(m: GunboundMatchInternal): boolean {
  if (m.phase === 'ended') return true;
  const redAlive = Array.from(m.players.values()).filter((p) => p.team === 'red' && p.alive).length;
  const blueAlive = Array.from(m.players.values()).filter((p) => p.team === 'blue' && p.alive).length;

  if (m.players.size >= 2) {
    if (redAlive === 0 && blueAlive === 0) {
      m.phase = 'ended';
      m.winnerTeam = 'draw';
      m.reason = 'Cả hai phe đều bị tiêu diệt!';
      return true;
    }
    if (redAlive === 0) {
      m.phase = 'ended';
      m.winnerTeam = 'blue';
      m.reason = 'Đội Xanh quét sạch đối thủ!';
      return true;
    }
    if (blueAlive === 0) {
      m.phase = 'ended';
      m.winnerTeam = 'red';
      m.reason = 'Đội Đỏ quét sạch đối thủ!';
      return true;
    }
  } else if (redAlive === 0 && blueAlive === 0) {
    m.phase = 'ended';
    m.winnerTeam = 'draw';
    m.reason = 'Kết thúc trận đấu.';
    return true;
  }
  return false;
}

function advanceToNextTurn(m: GunboundMatchInternal): void {
  if (checkWinCondition(m)) return;

  // Regenerate shields & clear per-turn flags on the player who just finished
  if (m.activePlayerId) {
    const prev = m.players.get(m.activePlayerId);
    if (prev) {
      prev.moveDir = 0;
      prev.aimDir = 0;
      prev.activeItem = null;
      prev.powerUpActive = false;
      if (prev.pendingDelayAdd > 0) {
        prev.delay += prev.pendingDelayAdd;
        prev.pendingDelayAdd = 0;
      }
    }
  }

  // Re-normalize delays so numbers stay compact and readable
  const aliveList = getSortedAliveOrder(m);
  if (aliveList.length === 0) return;
  const minDelay = aliveList[0].delay;
  if (minDelay > 0) {
    for (const p of aliveList) {
      p.delay -= minDelay;
    }
  }

  const next = aliveList[0];
  m.activePlayerId = next.playerId;
  m.lastTurnTeam = next.team;
  m.turnNumber += 1;
  m.turnPhase = 'aim';
  m.turnTimeLeftMs = GB_TURN_TIME_MS;
  m.turnElapsedMs = 0;

  next.turnsTaken += 1;
  next.fuel = next.maxFuel;
  next.moveDir = 0;
  next.aimDir = 0;
  next.activeItem = null;
  next.powerUpActive = false;
  next.pendingDelayAdd = 0;
  next.botPlan = null;

  // Mage / Lightning shield regeneration each turn
  const def = GB_MOBILES[next.mobile];
  if (def.shieldRegenPerTurn > 0 && next.shield < next.maxShield) {
    next.shield = Math.min(next.maxShield, next.shield + def.shieldRegenPerTurn);
  }

  // Shift wind dynamically
  const suddenDeath = m.elapsedMs >= 10 * 60 * 1000;
  rollWind(m, false);
  if (suddenDeath) {
    m.windPower = Math.max(12, m.windPower);
    m.thorLevel = Math.min(6, Math.max(m.thorLevel, 4));
  }

  if (next.isBot) {
    next.botPlan = buildBotTurnPlan(m, next, false);
  }

  pushEvent(m, {
    kind: 'shot_sfx',
    x: next.x,
    y: next.y,
    sfx: 'turn',
  });
}

function simulateBotTrajectory(
  m: GunboundMatchInternal,
  shooter: GunboundPlayerInternal,
  facing: 1 | -1,
  angleDeg: number,
  power: number,
  target: GunboundPlayerInternal,
): { minDist: number; selfSafe: boolean; allySafe: boolean } {
  const def = GB_MOBILES[shooter.mobile];
  const speed = (power / 100) * GB_MAX_LAUNCH_SPEED;
  const rad = (angleDeg * Math.PI) / 180;
  let vx = Math.cos(rad) * speed * facing;
  let vy = -Math.sin(rad) * speed;
  let x = shooter.x + facing * 18;
  let y = shooter.y - 24;

  const wRad = (m.windAngleDeg * Math.PI) / 180;
  const windAx = Math.cos(wRad) * m.windPower * GB_WIND_ACCEL_UNIT * def.windFactor;
  const windAy = -Math.sin(wRad) * m.windPower * GB_WIND_ACCEL_UNIT * 0.55 * def.windFactor;
  const gravY = GB_GRAVITY * def.gravityFactor;

  const dt = 0.032;
  let t = 0;
  let minDist = Infinity;
  let allySafe = true;
  let impactT = 0;

  while (t < 7.2) {
    t += dt;
    vx += windAx * dt;
    vy += (gravY + windAy) * dt;
    x += vx * dt;
    y += vy * dt;

    if (x < -120 || x > GB_WORLD_W + 120 || y > GB_WORLD_H + 80) {
      impactT = t;
      break;
    }

    const dTarget = Math.hypot(x - target.x, y - (target.y - 16));
    if (dTarget < minDist) {
      minDist = dTarget;
    }

    if (t >= 0.14) {
      for (const ally of m.players.values()) {
        if (!ally.alive || ally.playerId === shooter.playerId || ally.team !== shooter.team) continue;
        if (Math.hypot(x - ally.x, y - (ally.y - 16)) < 36) {
          allySafe = false;
        }
      }
      if (dTarget <= 22 || isSolid(m.mask, x, y)) {
        impactT = t;
        break;
      }
    }
  }

  const endDistToSelf = Math.hypot(x - shooter.x, y - (shooter.y - 16));
  const selfSafe = impactT > 0.35 && endDistToSelf > 76;
  return { minDist, selfSafe, allySafe };
}

function solveBestShotForTarget(
  m: GunboundMatchInternal,
  shooter: GunboundPlayerInternal,
  target: GunboundPlayerInternal,
): { facing: 1 | -1; angle: number; power: number; minDist: number; selfSafe: boolean; allySafe: boolean } {
  const def = GB_MOBILES[shooter.mobile];
  const naturalFacing: 1 | -1 = target.x >= shooter.x ? 1 : -1;
  const facings: (1 | -1)[] =
    shooter.mobile === 'boomer' && m.windPower >= 8
      ? [naturalFacing, (naturalFacing === 1 ? -1 : 1) as 1 | -1]
      : [naturalFacing];

  let best = {
    facing: naturalFacing,
    angle: Math.max(def.angleMin, Math.min(def.angleMax, 48)),
    power: 55,
    score: Infinity,
    minDist: Infinity,
    selfSafe: false,
    allySafe: true,
  };

  // Coarse ballistic grid search against live terrain & wind
  for (const f of facings) {
    const stepA = 5;
    for (let a = Math.max(def.angleMin, 16); a <= Math.min(def.angleMax, 84); a += stepA) {
      for (let p = 18; p <= 96; p += 5) {
        const res = simulateBotTrajectory(m, shooter, f, a, p, target);
        const penalty = (res.selfSafe ? 0 : 900) + (res.allySafe ? 0 : 500) + (f !== naturalFacing ? 18 : 0);
        const sc = res.minDist + penalty;
        if (sc < best.score) {
          best = {
            facing: f,
            angle: a,
            power: p,
            score: sc,
            minDist: res.minDist,
            selfSafe: res.selfSafe,
            allySafe: res.allySafe,
          };
        }
      }
    }
  }

  // Micro-refinement pass around best coarse solution
  const baseA = best.angle;
  const baseP = best.power;
  const baseF = best.facing;
  for (let a = Math.max(def.angleMin, baseA - 4); a <= Math.min(def.angleMax, baseA + 4); a += 1) {
    for (let p = Math.max(12, baseP - 4); p <= Math.min(100, baseP + 4); p += 1) {
      const res = simulateBotTrajectory(m, shooter, baseF, a, p, target);
      const penalty = (res.selfSafe ? 0 : 900) + (res.allySafe ? 0 : 500);
      const sc = res.minDist + penalty;
      if (sc < best.score) {
        best = {
          facing: baseF,
          angle: a,
          power: p,
          score: sc,
          minDist: res.minDist,
          selfSafe: res.selfSafe,
          allySafe: res.allySafe,
        };
      }
    }
  }

  return best;
}

function buildBotTurnPlan(
  m: GunboundMatchInternal,
  bot: GunboundPlayerInternal,
  skipMove: boolean,
): BotTurnPlan {
  const def = GB_MOBILES[bot.mobile];
  const enemies = Array.from(m.players.values()).filter((p) => p.alive && p.team !== bot.team);
  if (enemies.length === 0) {
    return {
      thinkMsLeft: 500,
      moveDir: 0,
      moveMsLeft: 0,
      targetFacing: bot.facing,
      targetAngle: bot.angle,
      targetPower: 50,
      targetShot: 's1',
      wantedItem: null,
      itemUsed: false,
      replanAfterMove: false,
    };
  }

  // Prioritize low-HP or nearest enemy target
  const scoredEnemies = enemies
    .map((e) => {
      const dist = Math.abs(e.x - bot.x);
      const hpRatio = (e.hp + e.shield) / (e.maxHp + e.maxShield);
      return { enemy: e, priority: dist * 0.35 + hpRatio * 520 };
    })
    .sort((a, b) => a.priority - b.priority);

  let chosenTarget = scoredEnemies[0].enemy;
  let solution = solveBestShotForTarget(m, bot, chosenTarget);

  if ((!solution.selfSafe || solution.minDist > 85) && scoredEnemies.length > 1) {
    for (let i = 1; i < scoredEnemies.length; i++) {
      const alt = solveBestShotForTarget(m, bot, scoredEnemies[i].enemy);
      if (alt.selfSafe && alt.minDist < solution.minDist) {
        chosenTarget = scoredEnemies[i].enemy;
        solution = alt;
      }
    }
  }

  // Reposition briefly if stuck in a crater / blocked by terrain slope or near edge
  let moveDir: -1 | 0 | 1 = 0;
  let moveMsLeft = 0;
  let replanAfterMove = false;
  if (!skipMove && bot.fuel > 25) {
    const blockedOrSteep = !solution.selfSafe || solution.minDist > 75 || Math.abs(bot.slopeDeg) > 26;
    if (blockedOrSteep) {
      const towardEnemy: 1 | -1 = chosenTarget.x >= bot.x ? 1 : -1;
      // Avoid walking off cliffs into void
      const probeX = bot.x + towardEnemy * 28;
      const probeY = findSurfaceY(m.mask, probeX, Math.max(0, bot.y - 24));
      if (probeY !== null && probeY < GB_WORLD_H - 45) {
        moveDir = towardEnemy;
        moveMsLeft = 360;
        replanAfterMove = true;
      } else {
        const away = (towardEnemy === 1 ? -1 : 1) as 1 | -1;
        const backY = findSurfaceY(m.mask, bot.x + away * 28, Math.max(0, bot.y - 24));
        if (backY !== null && backY < GB_WORLD_H - 45) {
          moveDir = away;
          moveMsLeft = 320;
          replanAfterMove = true;
        }
      }
    } else if (nextRand(m) < 0.35) {
      const drift: 1 | -1 = nextRand(m) < 0.5 ? 1 : -1;
      const probeY = findSurfaceY(m.mask, bot.x + drift * 22, Math.max(0, bot.y - 20));
      if (probeY !== null && probeY < GB_WORLD_H - 45 && Math.abs(probeY - bot.y) <= 10) {
        moveDir = drift;
        moveMsLeft = 180;
        replanAfterMove = true;
      }
    }
  }

  // Calibrated scatter by difficulty so Bot feels human & fair
  const angleScatter =
    m.botDifficulty === 'easy' ? 6.5 : m.botDifficulty === 'medium' ? 2.4 : 0.7;
  const powerScatter =
    m.botDifficulty === 'easy' ? 8.0 : m.botDifficulty === 'medium' ? 3.2 : 1.0;

  const finalAngle = Math.max(
    def.angleMin,
    Math.min(def.angleMax, Math.round(solution.angle + (nextRand(m) * 2 - 1) * angleScatter)),
  );
  const finalPower = Math.max(
    14,
    Math.min(99, Math.round(solution.power + (nextRand(m) * 2 - 1) * powerScatter)),
  );

  // Pick smart shot & item
  let targetShot: GunboundShotType = 's1';
  if (bot.turnsTaken >= def.ssUnlockTurn && solution.minDist < 42 && nextRand(m) < 0.75) {
    targetShot = 'ss';
  } else if (solution.minDist < 48 || nextRand(m) < 0.6) {
    targetShot = 's2';
  }

  let wantedItem: GunboundItemId | null = null;
  if (bot.hp < bot.maxHp * 0.5 && bot.items.repair > 0) {
    wantedItem = 'repair';
  } else if (
    m.botDifficulty !== 'easy' &&
    solution.selfSafe &&
    solution.minDist < 30 &&
    targetShot !== 'ss'
  ) {
    if (bot.items.dual > 0 && nextRand(m) < 0.45) wantedItem = 'dual';
    else if (bot.items.power_up > 0 && nextRand(m) < 0.4) wantedItem = 'power_up';
  }

  return {
    thinkMsLeft: skipMove ? 320 : 650 + Math.floor(nextRand(m) * 450),
    moveDir,
    moveMsLeft,
    targetFacing: solution.facing,
    targetAngle: finalAngle,
    targetPower: finalPower,
    targetShot,
    wantedItem,
    itemUsed: false,
    replanAfterMove,
  };
}

export function setGunboundInput(
  m: GunboundMatchInternal,
  playerId: string,
  moveDir: -1 | 0 | 1,
  aimDir: -1 | 0 | 1,
  angle?: number,
): void {
  if (m.phase !== 'playing' || m.turnPhase !== 'aim' || m.activePlayerId !== playerId) return;
  const p = m.players.get(playerId);
  if (!p || !p.alive) return;
  p.moveDir = moveDir;
  p.aimDir = aimDir;
  if (typeof angle === 'number' && Number.isFinite(angle)) {
    const def = GB_MOBILES[p.mobile];
    p.angle = Math.max(def.angleMin, Math.min(def.angleMax, Math.round(angle)));
  }
}

export function setGunboundFacingAndAngle(
  m: GunboundMatchInternal,
  playerId: string,
  facing: 1 | -1,
  angle: number,
): void {
  if (m.phase !== 'playing' || m.turnPhase !== 'aim' || m.activePlayerId !== playerId) return;
  const p = m.players.get(playerId);
  if (!p || !p.alive) return;
  const def = GB_MOBILES[p.mobile];
  p.facing = facing === -1 ? -1 : 1;
  p.angle = Math.max(def.angleMin, Math.min(def.angleMax, Math.round(angle)));
}

export function selectGunboundShot(
  m: GunboundMatchInternal,
  playerId: string,
  shot: GunboundShotType,
): { ok: boolean; error?: string } {
  if (m.phase !== 'playing' || m.turnPhase !== 'aim' || m.activePlayerId !== playerId) {
    return { ok: false, error: 'Chưa tới lượt bạn.' };
  }
  const p = m.players.get(playerId);
  if (!p || !p.alive) return { ok: false, error: 'Xe không còn hoạt động.' };
  const def = GB_MOBILES[p.mobile];
  if (shot === 'ss' && p.turnsTaken < def.ssUnlockTurn) {
    return { ok: false, error: `SS mở ở lượt thứ ${def.ssUnlockTurn} của bạn.` };
  }
  if (shot !== 's1' && shot !== 's2' && shot !== 'ss') {
    return { ok: false, error: 'Loại đạn không hợp lệ.' };
  }
  p.selectedShot = shot;
  return { ok: true };
}

export function useGunboundItem(
  m: GunboundMatchInternal,
  playerId: string,
  itemId: GunboundItemId,
): { ok: boolean; error?: string } {
  if (m.phase !== 'playing' || m.turnPhase !== 'aim' || m.activePlayerId !== playerId) {
    return { ok: false, error: 'Chưa tới lượt bạn.' };
  }
  const p = m.players.get(playerId);
  if (!p || !p.alive) return { ok: false, error: 'Xe không còn hoạt động.' };
  if (!GB_ITEMS[itemId]) return { ok: false, error: 'Vật phẩm không hợp lệ.' };
  if ((p.items[itemId] ?? 0) <= 0) return { ok: false, error: 'Đã hết vật phẩm này.' };

  if (itemId === 'repair') {
    if (p.hp >= p.maxHp) return { ok: false, error: 'Máu đang đầy.' };
    p.items.repair -= 1;
    p.hp = Math.min(p.maxHp, p.hp + 200);
    p.pendingDelayAdd += GB_ITEMS.repair.delay;
    pushEvent(m, {
      kind: 'heal',
      x: p.x,
      y: p.y - 24,
      text: '+200 HP',
      color: '#4ade80',
      sfx: 'heal',
    });
    return { ok: true };
  }

  if (itemId === 'power_up') {
    if (p.powerUpActive) return { ok: false, error: 'Đã bật Tăng lực rồi.' };
    p.items.power_up -= 1;
    p.powerUpActive = true;
    p.pendingDelayAdd += GB_ITEMS.power_up.delay;
    pushEvent(m, {
      kind: 'float',
      x: p.x,
      y: p.y - 34,
      text: 'Tăng lực +40%!',
      color: '#facc15',
      sfx: 'item',
    });
    return { ok: true };
  }

  // Toggle active shot modifier items (dual, dual_plus, teleport)
  if (p.activeItem === itemId) {
    return { ok: true };
  }
  if (p.activeItem) {
    return { ok: false, error: 'Chỉ dùng 1 hiệu ứng bắn mỗi lượt.' };
  }
  p.items[itemId] -= 1;
  p.activeItem = itemId;
  p.pendingDelayAdd += GB_ITEMS[itemId].delay;
  pushEvent(m, {
    kind: 'float',
    x: p.x,
    y: p.y - 34,
    text: `${GB_ITEMS[itemId].name}!`,
    color: GB_ITEMS[itemId].accent,
    sfx: 'item',
  });
  return { ok: true };
}

export function passGunboundTurn(
  m: GunboundMatchInternal,
  playerId: string,
): { ok: boolean; error?: string } {
  if (m.phase !== 'playing' || m.turnPhase !== 'aim' || m.activePlayerId !== playerId) {
    return { ok: false, error: 'Chưa tới lượt bạn.' };
  }
  const p = m.players.get(playerId);
  if (!p || !p.alive) return { ok: false, error: 'Xe không còn hoạt động.' };
  const timePenalty = Math.floor(m.turnElapsedMs / 1000) * GB_DELAY_PER_SEC;
  p.delay += GB_PASS_DELAY + timePenalty;
  pushEvent(m, {
    kind: 'float',
    x: p.x,
    y: p.y - 28,
    text: `Bỏ lượt (+${GB_PASS_DELAY + timePenalty})`,
    color: '#cbd5e1',
  });
  advanceToNextTurn(m);
  return { ok: true };
}

function enqueueBurst(
  m: GunboundMatchInternal,
  p: GunboundPlayerInternal,
  shot: GunboundShotType,
  power: number,
  angle: number,
  facing: 1 | -1,
  isTeleport: boolean,
  startDelayMs: number,
): void {
  const def = GB_MOBILES[p.mobile];
  const sDef = def.shots[shot];
  const count = isTeleport ? 1 : sDef.count;
  const spread = isTeleport ? 0 : sDef.spreadDeg ?? 0;
  const interval = sDef.burstIntervalMs ?? 120;

  for (let i = 0; i < count; i++) {
    const spreadOffset =
      count <= 1 ? 0 : ((i / (count - 1)) - 0.5) * 2 * spread;
    m.pendingShots.push({
      ownerId: p.playerId,
      shot,
      power,
      angle,
      facing,
      originX: p.x,
      originY: p.y - 20,
      isTeleport,
      powerUp: p.powerUpActive,
      spreadOffsetDeg: spreadOffset,
      helixSign: i % 2 === 0 ? 1 : -1,
      waitMs: startDelayMs + i * interval,
    });
  }
}

export function fireGunboundShot(
  m: GunboundMatchInternal,
  playerId: string,
  power: number,
  angle?: number,
  facing?: 1 | -1,
): { ok: boolean; error?: string } {
  if (m.phase !== 'playing' || m.turnPhase !== 'aim' || m.activePlayerId !== playerId) {
    return { ok: false, error: 'Chưa tới lượt bạn.' };
  }
  const p = m.players.get(playerId);
  if (!p || !p.alive) return { ok: false, error: 'Xe không còn hoạt động.' };
  const def = GB_MOBILES[p.mobile];
  const clampedPower = Math.max(8, Math.min(100, Number.isFinite(power) ? power : p.lastPower));
  if (facing === 1 || facing === -1) {
    p.facing = facing;
  }
  if (typeof angle === 'number' && Number.isFinite(angle)) {
    p.angle = Math.max(def.angleMin, Math.min(def.angleMax, angle));
  }

  let shot = p.selectedShot;
  if (shot === 'ss' && p.turnsTaken < def.ssUnlockTurn) {
    shot = 's1';
  }

  p.moveDir = 0;
  p.aimDir = 0;
  p.lastPower = clampedPower;

  const isTeleport = p.activeItem === 'teleport';
  const timePenalty = Math.floor(m.turnElapsedMs / 1000) * GB_DELAY_PER_SEC;

  if (isTeleport) {
    enqueueBurst(m, p, 's1', clampedPower, p.angle, p.facing, true, 0);
    p.delay += 520 + timePenalty;
  } else if (p.activeItem === 'dual') {
    enqueueBurst(m, p, shot, clampedPower, p.angle, p.facing, false, 0);
    enqueueBurst(m, p, shot, clampedPower, p.angle, p.facing, false, 480);
    p.delay += def.shots[shot].delay + timePenalty;
  } else if (p.activeItem === 'dual_plus') {
    enqueueBurst(m, p, 's1', clampedPower, p.angle, p.facing, false, 0);
    enqueueBurst(m, p, 's2', clampedPower, p.angle, p.facing, false, 460);
    p.delay += def.shots.s1.delay + timePenalty;
  } else {
    enqueueBurst(m, p, shot, clampedPower, p.angle, p.facing, false, 0);
    p.delay += def.shots[shot].delay + timePenalty;
  }

  // Push any used item delay immediately when the volley concludes
  if (p.pendingDelayAdd > 0) {
    p.delay += p.pendingDelayAdd;
    p.pendingDelayAdd = 0;
  }

  m.turnPhase = 'firing';
  return { ok: true };
}

function spawnProjectileFromPending(m: GunboundMatchInternal, ps: PendingBurstShot): void {
  const p = m.players.get(ps.ownerId);
  if (!p) return;
  const speed = (ps.power / 100) * GB_MAX_LAUNCH_SPEED;
  const effAngleDeg = Math.max(2, Math.min(89, ps.angle + ps.spreadOffsetDeg));
  const rad = (effAngleDeg * Math.PI) / 180;
  const vx = Math.cos(rad) * speed * ps.facing;
  const vy = -Math.sin(rad) * speed;

  m.nextProjSeq += 1;
  m.projectiles.push({
    id: `gbp_${m.nextProjSeq}`,
    ownerId: ps.ownerId,
    team: p.team,
    mobile: p.mobile,
    shot: ps.shot,
    isTeleport: ps.isTeleport,
    powerUp: ps.powerUp,
    x: ps.originX + ps.facing * 18,
    y: ps.originY - 4,
    vx,
    vy,
    ageSec: 0,
    golden: false,
    helixPhase: 0,
    helixSign: ps.helixSign,
  });

  pushEvent(m, {
    kind: 'shot_sfx',
    x: ps.originX,
    y: ps.originY,
    sfx: 'shoot',
  });
}

function addThorCharge(m: GunboundMatchInternal, amount: number): void {
  if (amount <= 0) return;
  m.thorProgress += amount;
  while (m.thorProgress >= 1 && m.thorLevel < 6) {
    m.thorProgress -= 1;
    m.thorLevel += 1;
  }
  if (m.thorLevel >= 6) {
    m.thorProgress = 1;
  }
}

function applyDamageToPlayer(
  m: GunboundMatchInternal,
  target: GunboundPlayerInternal,
  attacker: GunboundPlayerInternal | null,
  rawDmg: number,
  pierceShield: boolean,
  labelSuffix = '',
): void {
  if (!target.alive || rawDmg <= 0) return;
  const def = GB_MOBILES[target.mobile];
  const dmg = Math.max(1, Math.round(rawDmg * (1 - def.defense)));

  if (!pierceShield && target.shield > 0) {
    const absorbed = Math.min(target.shield, dmg);
    target.shield -= absorbed;
    const rem = dmg - absorbed;
    target.hp = Math.max(0, target.hp - rem);
  } else {
    target.hp = Math.max(0, target.hp - dmg);
  }

  target.lastAttackerId = attacker?.playerId ?? target.lastAttackerId;
  if (attacker && attacker.playerId !== target.playerId && attacker.team !== target.team) {
    attacker.damageDealt += dmg;
    addThorCharge(m, dmg / 520);
  }

  pushEvent(m, {
    kind: 'float',
    x: target.x,
    y: target.y - 38,
    text: `-${dmg}${labelSuffix}`,
    color: labelSuffix.includes('BACK') ? '#facc15' : pierceShield ? '#c084fc' : '#fca5a5',
  });

  if (target.hp <= 0) {
    target.alive = false;
    target.hp = 0;
    if (attacker && attacker.team !== target.team) {
      attacker.kills += 1;
    }
    pushEvent(m, {
      kind: 'explosion',
      x: target.x,
      y: target.y - 12,
      r: 72,
      sfx: 'explosion',
    });
    pushEvent(m, {
      kind: 'float',
      x: target.x,
      y: target.y - 54,
      text: 'HẠ GỤC!',
      color: '#fde047',
    });
  }
}

function detonateProjectile(
  m: GunboundMatchInternal,
  proj: GunboundProjectileInternal,
): void {
  const owner = m.players.get(proj.ownerId) ?? null;

  if (proj.isTeleport && owner && owner.alive) {
    const destX = Math.max(32, Math.min(GB_WORLD_W - 32, proj.x));
    const surface = findSurfaceY(m.mask, destX, Math.max(0, proj.y - 50));
    owner.x = destX;
    owner.y = surface !== null ? surface : Math.min(GB_WORLD_H - 120, proj.y);
    owner.vy = 0;
    owner.slopeDeg = computeSlopeDeg(m.mask, owner.x, owner.y);
    pushEvent(m, {
      kind: 'teleport',
      x: owner.x,
      y: owner.y - 16,
      sfx: 'teleport',
    });
    return;
  }

  const def = GB_MOBILES[proj.mobile];
  const sDef = def.shots[proj.shot];
  let craterR = sDef.craterRadius;
  let blastR = sDef.blastRadius;
  let baseDmg = sDef.damage;

  if (sDef.special === 'armor_ss' && proj.golden) {
    blastR *= 1.25;
    craterR *= 1.2;
    baseDmg *= 1.35;
  } else if (sDef.special === 'boomer_ss' && proj.golden) {
    baseDmg *= 1.3;
  }

  if (proj.powerUp) {
    baseDmg *= 1.4;
  }

  // Carve destructible crater identically for server & clients
  carveTerrainMask(m.mask, proj.x, proj.y, craterR);
  m.nextCraterId += 1;
  m.craters.push({
    id: m.nextCraterId,
    x: Math.round(proj.x),
    y: Math.round(proj.y),
    r: Math.round(craterR),
  });

  const isThorSpecial = sDef.special === 'aduka_thor';
  const isLightning = sDef.special === 'lightning_bolt';

  if (isThorSpecial) {
    const thorMult = 1 + (m.thorLevel - 1) * 0.34;
    baseDmg = Math.round(baseDmg * thorMult);
    addThorCharge(m, sDef.thorCharge ?? 0.8);
    pushEvent(m, {
      kind: 'thor_beam',
      x: m.thorX,
      y: m.thorY + 14,
      tx: proj.x,
      ty: proj.y,
      r: blastR,
      sfx: 'thor',
    });
  } else if (isLightning) {
    pushEvent(m, {
      kind: 'lightning',
      x: proj.x + (nextRand(m) - 0.5) * 40,
      y: 0,
      tx: proj.x,
      ty: proj.y,
      r: blastR,
      sfx: 'lightning',
    });
    if (sDef.thorCharge) addThorCharge(m, sDef.thorCharge);
  } else {
    pushEvent(m, {
      kind: 'explosion',
      x: proj.x,
      y: proj.y,
      r: blastR,
      sfx: 'explosion',
    });
    if (sDef.thorCharge) addThorCharge(m, sDef.thorCharge);
  }

  // Apply splash damage with classic GunBound falloff + backshot/mech modifiers
  const pierceShield = sDef.special === 'mage_ss';
  for (const target of m.players.values()) {
    if (!target.alive) continue;
    const dist = Math.hypot(proj.x - target.x, proj.y - (target.y - 16));
    if (dist > blastR + 20) continue;
    const falloff = Math.max(0.32, 1 - Math.max(0, dist - 14) / (blastR + 20));
    let dealt = baseDmg * falloff;
    let suffix = '';

    // Boomer backshot bonus: projectile arrives behind target's facing direction
    if (
      (sDef.special === 'boomer_backshot' || sDef.special === 'boomer_ss') &&
      Math.sign(proj.vx) === target.facing &&
      target.playerId !== proj.ownerId
    ) {
      dealt *= 1.25;
      suffix = ' BACK!';
    }
    // Lightning deals +15% vs mechanical mobiles
    if (isLightning && (target.mobile === 'armor' || target.mobile === 'lightning')) {
      dealt *= 1.15;
    }

    // Thor bonus beam hits non-aduka attacks occasionally at high Thor levels
    if (!isThorSpecial && m.thorLevel >= 4 && target.playerId !== proj.ownerId && dist < blastR * 0.7) {
      const thorBonus = Math.round(28 * (m.thorLevel - 2));
      dealt += thorBonus;
      pushEvent(m, {
        kind: 'thor_beam',
        x: m.thorX,
        y: m.thorY + 14,
        tx: target.x,
        ty: target.y - 12,
        r: 28,
        sfx: 'thor',
      });
    }

    applyDamageToPlayer(m, target, owner, dealt, pierceShield, suffix);
  }
}

export function handleGunboundDisconnect(
  m: GunboundMatchInternal,
  playerId: string,
): void {
  const p = m.players.get(playerId);
  if (!p || !p.alive) return;
  p.alive = false;
  p.hp = 0;
  p.moveDir = 0;
  p.aimDir = 0;
  pushEvent(m, {
    kind: 'float',
    x: p.x,
    y: p.y - 24,
    text: `${p.name} rời trận`,
    color: '#cbd5e1',
  });
  if (m.activePlayerId === playerId && m.phase === 'playing') {
    advanceToNextTurn(m);
  } else {
    checkWinCondition(m);
  }
}

export function stepGunboundMatch(
  m: GunboundMatchInternal,
  dtMs: number,
): { ended: boolean; winnerTeam: GunboundTeam | 'draw' | null } {
  if (m.phase === 'ended') {
    return { ended: true, winnerTeam: m.winnerTeam };
  }

  const dtSec = Math.min(0.05, Math.max(0.001, dtMs / 1000));
  m.elapsedMs += dtMs;

  // Drift Thor's Hammer orbital satellite smoothly across top sky
  m.thorX += m.thorDir * 38 * dtSec;
  if (m.thorX > GB_WORLD_W - 140) {
    m.thorX = GB_WORLD_W - 140;
    m.thorDir = -1;
  } else if (m.thorX < 140) {
    m.thorX = 140;
    m.thorDir = 1;
  }
  m.thorY = 72 + Math.sin(m.elapsedMs * 0.0016) * 10;

  // Move active player left/right with fuel & apply gravity to ALL players
  for (const p of m.players.values()) {
    if (!p.alive) continue;
    const def = GB_MOBILES[p.mobile];

    if (m.turnPhase === 'aim' && m.activePlayerId === p.playerId) {
      if (p.aimDir !== 0) {
        p.angle = Math.max(
          def.angleMin,
          Math.min(def.angleMax, p.angle + p.aimDir * 44 * dtSec),
        );
      }
      if (p.moveDir !== 0 && p.fuel > 0) {
        p.facing = p.moveDir;
        const stepX = Math.min(p.fuel, 82 * dtSec) * p.moveDir;
        const nextX = Math.max(24, Math.min(GB_WORLD_W - 24, p.x + stepX));
        // Auto-climb gentle terrain slopes up to 14px; stop on steep vertical cliffs
        const climbedY = findSurfaceY(m.mask, nextX, Math.max(0, p.y - 16));
        if (climbedY === null || climbedY >= p.y - 14) {
          p.x = nextX;
          p.fuel = Math.max(0, p.fuel - Math.abs(stepX));
          if (climbedY !== null && climbedY <= p.y + 10) {
            p.y = climbedY;
            p.vy = 0;
          }
          p.slopeDeg = computeSlopeDeg(m.mask, p.x, p.y);
        }
      }
    }

    // Gravity settle / fall into abyss (BUNGE!)
    const groundBelow = isSolid(m.mask, p.x, p.y + 2);
    if (!groundBelow) {
      p.vy = Math.min(620, p.vy + GB_GRAVITY * 1.15 * dtSec);
      const nextY = p.y + p.vy * dtSec;
      const hitY = findSurfaceY(m.mask, p.x, Math.max(0, p.y - 2));
      if (hitY !== null && hitY <= nextY + 2) {
        p.y = hitY;
        p.vy = 0;
        p.slopeDeg = computeSlopeDeg(m.mask, p.x, p.y);
      } else {
        p.y = nextY;
      }
      if (p.y > GB_WORLD_H + 34) {
        p.alive = false;
        p.fallsOut = true;
        p.hp = 0;
        const attacker = p.lastAttackerId ? m.players.get(p.lastAttackerId) : null;
        if (attacker && attacker.team !== p.team) {
          attacker.bunges += 1;
          attacker.kills += 1;
        }
        pushEvent(m, {
          kind: 'bunge',
          x: Math.max(80, Math.min(GB_WORLD_W - 80, p.x)),
          y: GB_WORLD_H - 40,
          text: 'BUNGE!',
          color: '#38bdf8',
          sfx: 'bunge',
        });
      }
    } else {
      p.vy = 0;
      const exactY = findSurfaceY(m.mask, p.x, Math.max(0, p.y - 8));
      if (exactY !== null && exactY <= p.y + 4) {
        p.y = exactY;
      }
      p.slopeDeg = computeSlopeDeg(m.mask, p.x, p.y);
    }
  }

  // Turn timer & Bot AI execution during aim phase
  if (m.turnPhase === 'aim' && m.activePlayerId) {
    m.turnElapsedMs += dtMs;
    m.turnTimeLeftMs = Math.max(0, GB_TURN_TIME_MS - m.turnElapsedMs);

    const active = m.players.get(m.activePlayerId);
    if (active && active.alive && active.isBot) {
      if (!active.botPlan) {
        active.botPlan = buildBotTurnPlan(m, active, false);
      }
      const plan = active.botPlan;

      if (plan.thinkMsLeft > 0) {
        plan.thinkMsLeft -= dtMs;
      } else if (plan.moveMsLeft > 0) {
        active.moveDir = plan.moveDir;
        plan.moveMsLeft -= dtMs;
        if (plan.moveMsLeft <= 0) {
          active.moveDir = 0;
          if (plan.replanAfterMove) {
            active.botPlan = buildBotTurnPlan(m, active, true);
          }
        }
      } else {
        active.moveDir = 0;
        active.facing = plan.targetFacing;
        // Smoothly rotate barrel toward planned firing angle
        const diff = plan.targetAngle - active.angle;
        const stepAng = 68 * dtSec;
        if (Math.abs(diff) <= stepAng) {
          active.angle = plan.targetAngle;
          if (!plan.itemUsed) {
            plan.itemUsed = true;
            if (plan.wantedItem) {
              useGunboundItem(m, active.playerId, plan.wantedItem);
            }
            selectGunboundShot(m, active.playerId, plan.targetShot);
          } else {
            fireGunboundShot(
              m,
              active.playerId,
              plan.targetPower,
              plan.targetAngle,
              plan.targetFacing,
            );
            active.botPlan = null;
          }
        } else {
          active.angle += Math.sign(diff) * stepAng;
        }
      }
    }

    if (m.turnTimeLeftMs <= 0 && m.turnPhase === 'aim') {
      if (active) {
        active.delay += GB_TIMEOUT_DELAY + Math.floor(GB_TURN_TIME_MS / 1000) * GB_DELAY_PER_SEC;
        pushEvent(m, {
          kind: 'float',
          x: active.x,
          y: active.y - 32,
          text: 'Hết giờ!',
          color: '#fb7185',
        });
      }
      advanceToNextTurn(m);
    }
  } else if (m.turnPhase === 'firing') {
    // Release staggered burst shots
    for (let i = m.pendingShots.length - 1; i >= 0; i--) {
      const ps = m.pendingShots[i];
      ps.waitMs -= dtMs;
      if (ps.waitMs <= 0) {
        spawnProjectileFromPending(m, ps);
        m.pendingShots.splice(i, 1);
      }
    }

    // Wind vector
    const wRad = (m.windAngleDeg * Math.PI) / 180;
    const windAxBase = Math.cos(wRad) * m.windPower * GB_WIND_ACCEL_UNIT;
    const windAyBase = -Math.sin(wRad) * m.windPower * GB_WIND_ACCEL_UNIT * 0.55;

    // Step projectiles with substeps to prevent tunneling through thin cliffs
    for (let i = m.projectiles.length - 1; i >= 0; i--) {
      const proj = m.projectiles[i];
      const def = GB_MOBILES[proj.mobile];
      const sDef = def.shots[proj.shot];
      const substeps = 3;
      const subDt = dtSec / substeps;
      let exploded = false;

      for (let s = 0; s < substeps; s++) {
        proj.ageSec += subDt;
        const windFactor = proj.isTeleport ? 0.8 : def.windFactor;
        const gravFactor = proj.isTeleport ? 1.0 : def.gravityFactor;

        proj.vx += windAxBase * windFactor * subDt;
        proj.vy += (GB_GRAVITY * gravFactor + windAyBase * windFactor) * subDt;

        // Armor SS expands & Boomer SS turns gold after 0.9s air time
        if (
          !proj.golden &&
          proj.ageSec >= 0.85 &&
          (sDef.special === 'armor_ss' || sDef.special === 'boomer_ss')
        ) {
          proj.golden = true;
        }

        // Mage S2 curving helix offset perpendicular to velocity
        let stepX = proj.vx * subDt;
        let stepY = proj.vy * subDt;
        if (sDef.special === 'mage_s2' && !proj.isTeleport) {
          proj.helixPhase += subDt * 18;
          const speedLen = Math.max(1, Math.hypot(proj.vx, proj.vy));
          const nx = -proj.vy / speedLen;
          const ny = proj.vx / speedLen;
          const wobble = Math.cos(proj.helixPhase) * 90 * proj.helixSign * subDt;
          stepX += nx * wobble;
          stepY += ny * wobble;
        }

        proj.x += stepX;
        proj.y += stepY;

        // Out of bounds horizontally or dropped below map
        if (proj.x < -120 || proj.x > GB_WORLD_W + 120 || proj.y > GB_WORLD_H + 80) {
          exploded = true;
          break;
        }

        // Direct hit against any alive mobile (after brief 0.14s self-safe window)
        let hitMobile = false;
        if (proj.ageSec >= 0.14 || !proj.isTeleport) {
          for (const target of m.players.values()) {
            if (!target.alive) continue;
            if (target.playerId === proj.ownerId && proj.ageSec < 0.25) continue;
            const d = Math.hypot(proj.x - target.x, proj.y - (target.y - 16));
            if (d <= 22) {
              hitMobile = true;
              break;
            }
          }
        }

        if (hitMobile || isSolid(m.mask, proj.x, proj.y)) {
          detonateProjectile(m, proj);
          exploded = true;
          break;
        }
      }

      if (exploded) {
        m.projectiles.splice(i, 1);
      }
    }

    if (m.pendingShots.length === 0 && m.projectiles.length === 0) {
      m.turnPhase = 'settling';
      m.settleTimerMs = 680;
    }
  } else if (m.turnPhase === 'settling') {
    m.settleTimerMs -= dtMs;
    const anyoneFalling = Array.from(m.players.values()).some((p) => p.alive && p.vy > 0);
    if (m.settleTimerMs <= 0 && !anyoneFalling) {
      advanceToNextTurn(m);
    }
  }

  // Max match duration guard
  if (m.elapsedMs >= m.maxDurationMs && m.phase === 'playing') {
    const redHp = Array.from(m.players.values())
      .filter((p) => p.team === 'red' && p.alive)
      .reduce((s, p) => s + p.hp + p.shield, 0);
    const blueHp = Array.from(m.players.values())
      .filter((p) => p.team === 'blue' && p.alive)
      .reduce((s, p) => s + p.hp + p.shield, 0);
    m.phase = 'ended';
    m.winnerTeam = redHp > blueHp ? 'red' : blueHp > redHp ? 'blue' : 'draw';
    m.reason = 'Hết thời gian trận đấu — phân thắng thua theo tổng HP còn lại.';
  }

  checkWinCondition(m);
  return { ended: m.phase === 'ended', winnerTeam: m.winnerTeam };
}

export function serializeGunboundState(
  m: GunboundMatchInternal,
  includeAllCraters = true,
): GunboundPublicState {
  const players: GunboundPlayerPublic[] = Array.from(m.players.values()).map((p) => ({
    playerId: p.playerId,
    name: p.name,
    avatar: p.avatar,
    isBot: p.isBot,
    team: p.team,
    mobile: p.mobile,
    x: Math.round(p.x * 10) / 10,
    y: Math.round(p.y * 10) / 10,
    angle: Math.round(p.angle * 10) / 10,
    facing: p.facing,
    slopeDeg: p.slopeDeg,
    hp: Math.round(p.hp),
    maxHp: p.maxHp,
    shield: Math.round(p.shield),
    maxShield: p.maxShield,
    alive: p.alive,
    delay: Math.round(p.delay),
    fuel: Math.round(p.fuel),
    maxFuel: p.maxFuel,
    turnsTaken: p.turnsTaken,
    selectedShot: p.selectedShot,
    lastPower: Math.round(p.lastPower * 10) / 10,
    activeItem: p.activeItem,
    items: { ...p.items },
    kills: p.kills,
    bunges: p.bunges,
    damageDealt: Math.round(p.damageDealt),
    fallsOut: p.fallsOut,
  }));

  const projectiles: GunboundProjectilePublic[] = m.projectiles.map((pr) => ({
    id: pr.id,
    ownerId: pr.ownerId,
    team: pr.team,
    mobile: pr.mobile,
    shot: pr.shot,
    isTeleport: pr.isTeleport,
    x: Math.round(pr.x * 10) / 10,
    y: Math.round(pr.y * 10) / 10,
    vx: Math.round(pr.vx * 10) / 10,
    vy: Math.round(pr.vy * 10) / 10,
    golden: pr.golden,
  }));

  const ordered = getSortedAliveOrder(m);
  if (m.activePlayerId && ordered[0]?.playerId !== m.activePlayerId) {
    const idx = ordered.findIndex((x) => x.playerId === m.activePlayerId);
    if (idx > 0) {
      const [activeUnit] = ordered.splice(idx, 1);
      ordered.unshift(activeUnit);
    }
  }
  const turnOrder = ordered.map((p) => p.playerId);

  let cratersOut: GunboundCrater[] | undefined;
  if (includeAllCraters) {
    cratersOut = m.craters;
    m.sentCraterCount = m.craters.length;
  } else if (m.craters.length > m.sentCraterCount) {
    cratersOut = m.craters.slice(m.sentCraterCount);
    m.sentCraterCount = m.craters.length;
  }

  return {
    phase: m.phase,
    mapId: m.mapId,
    seed: m.seed,
    turnNumber: m.turnNumber,
    activePlayerId: m.activePlayerId,
    turnPhase: m.turnPhase,
    turnTimeLeftMs: Math.round(m.turnTimeLeftMs),
    windPower: m.windPower,
    windAngleDeg: Math.round(m.windAngleDeg),
    thorLevel: m.thorLevel,
    thorProgress: Math.round(m.thorProgress * 100) / 100,
    thorX: Math.round(m.thorX),
    thorY: Math.round(m.thorY),
    winnerTeam: m.winnerTeam,
    reason: m.reason,
    players,
    projectiles,
    craters: cratersOut,
    craterTotal: m.craters.length,
    events: m.events.slice(-24),
    turnOrder,
    turnOrderMode: m.turnOrderMode,
    elapsedMs: Math.round(m.elapsedMs),
    serverNow: Date.now(),
  };
}
