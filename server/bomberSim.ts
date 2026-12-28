import {
  BOMBER_BLAST_DURATION_MS,
  BOMBER_BO3_TARGET_WINS,
  BOMBER_BOMB_FUSE_MS,
  BOMBER_COLS,
  BOMBER_CORNER_SPAWNS,
  BOMBER_FFA_COLORS,
  BOMBER_KICK_SPEED,
  BOMBER_MAX_BOMBS_CAP,
  BOMBER_MAX_FLAME_CAP,
  BOMBER_MAX_SPEED_LEVEL,
  BOMBER_PLAYER_RADIUS,
  BOMBER_ROUND_BREAK_MS,
  BOMBER_ROUND_DURATION_MS,
  BOMBER_ROWS,
  BOMBER_SUDDEN_DEATH_START_MS,
  BOMBER_SUDDEN_DEATH_STEP_MS,
  BOMBER_TEAM_COLORS,
  BOMBER_TEAM_SPAWNS,
  buildSuddenDeathSpiral,
  cellIdx,
  CELL_EMPTY,
  CELL_HARD,
  CELL_SOFT,
  CELL_SUDDEN,
  createSeededRng,
  generateBomberGrid,
  isInsideGrid,
  isSolidCell,
  normalizeBomberTeams,
  rollBomberItemDrop,
  stepBomberEntityMovement,
} from '../src/games/bomberEngine.ts';
import type {
  BomberBlastCell,
  BomberBombState,
  BomberConfig,
  BomberItemDrop,
  BomberItemType,
  BomberKillFeedItem,
  BomberMatchMode,
  BomberPlayerState,
  BomberPublicState,
  BomberTeam,
} from '../src/shared/types.ts';

export interface BomberParticipantInput {
  playerId: string;
  name: string;
  avatarId: number;
}

interface BomberInputState {
  dx: number;
  dy: number;
  plantQueued: boolean;
}

interface BomberPlayerInternal extends BomberPlayerState {
  invulnUntil: number;
  passingBombIds: Set<string>;
  input: BomberInputState;
  botCooldownMs: number;
  botTargetDir: { dx: number; dy: number };
}

interface BomberBombInternal extends BomberBombState {
  fx: number;
  fy: number;
  passingPlayerIds: Set<string>;
}

interface BomberItemInternal extends BomberItemDrop {
  spawnedAt: number;
}

export interface BomberMatchInternal {
  seed: number;
  matchMode: BomberMatchMode;
  bo3CurrentRound: number;
  bo3TargetWins: number;
  phase: 'playing' | 'round_break' | 'match_end';
  phaseEndsAt: number | null;
  roundTimeLeftMs: number;
  suddenDeathActive: boolean;
  suddenDeathSpiral: { gx: number; gy: number }[];
  suddenDeathIdx: number;
  suddenDeathAccumMs: number;
  roundWinnerLabel: string | null;
  roundWinnerType: 'player' | 'team' | 'draw' | null;
  grid: number[];
  bombs: BomberBombInternal[];
  blasts: BomberBlastCell[];
  items: BomberItemInternal[];
  players: Map<string, BomberPlayerInternal>;
  playerOrder: string[];
  teams: Record<string, BomberTeam>;
  teamScores: { red: number; blue: number };
  killFeed: BomberKillFeedItem[];
  elimCounter: number;
  winConfirmDelayMs: number | null;
  nextIdSeq: number;
  rng: () => number;
}

export function createBomberMatch(
  seed: number,
  participants: BomberParticipantInput[],
  config?: BomberConfig | null,
): BomberMatchInternal {
  const matchMode: BomberMatchMode = config?.matchMode === 'team' ? 'team' : 'ffa';
  const roster: { playerId: string; name: string; avatarId: number; isBot: boolean }[] =
    participants.map((p) => ({ ...p, isBot: false }));

  // Solo practice mode: spawn bots only when 1 human enters alone
  if (roster.length === 1) {
    if (matchMode === 'team') {
      roster.push(
        { playerId: '__bot_ally__', name: 'Bot Đồng Đội', avatarId: 4, isBot: true },
        { playerId: '__bot_enemy_1__', name: 'Bot Đối Thủ 1', avatarId: 0, isBot: true },
        { playerId: '__bot_enemy_2__', name: 'Bot Đối Thủ 2', avatarId: 3, isBot: true },
      );
    } else {
      roster.push(
        { playerId: '__bot_1__', name: 'Bot Lửa', avatarId: 0, isBot: true },
        { playerId: '__bot_2__', name: 'Bot Băng', avatarId: 7, isBot: true },
        { playerId: '__bot_3__', name: 'Bot Nấm', avatarId: 4, isBot: true },
      );
    }
  }

  const playerIds = roster.map((r) => r.playerId);
  const teams = normalizeBomberTeams(playerIds, matchMode, config?.teams);
  // Ensure solo human ally bot matches human's team in team mode
  if (participants.length === 1 && matchMode === 'team') {
    const humanId = participants[0].playerId;
    const humanTeam: BomberTeam = teams[humanId] ?? 'red';
    const enemyTeam: BomberTeam = humanTeam === 'red' ? 'blue' : 'red';
    teams[humanId] = humanTeam;
    teams['__bot_ally__'] = humanTeam;
    teams['__bot_enemy_1__'] = enemyTeam;
    teams['__bot_enemy_2__'] = enemyTeam;
  }

  const players = new Map<string, BomberPlayerInternal>();
  roster.forEach((p, idx) => {
    const team = matchMode === 'team' ? teams[p.playerId] : null;
    const color =
      matchMode === 'team' && team
        ? BOMBER_TEAM_COLORS[team]
        : BOMBER_FFA_COLORS[idx % BOMBER_FFA_COLORS.length];
    players.set(p.playerId, {
      playerId: p.playerId,
      name: p.name,
      avatarId: p.avatarId,
      isBot: p.isBot,
      slotIndex: idx,
      team,
      color,
      x: 1.5,
      y: 1.5,
      facing: 'down',
      moving: false,
      alive: true,
      shield: false,
      maxBombs: 1,
      activeBombs: 0,
      flameRange: 2,
      speedLevel: 1,
      hasKick: false,
      roundWins: 0,
      kills: 0,
      eliminatedOrder: null,
      invulnUntil: 0,
      passingBombIds: new Set(),
      input: { dx: 0, dy: 0, plantQueued: false },
      botCooldownMs: 0,
      botTargetDir: { dx: 0, dy: 0 },
    });
  });

  const match: BomberMatchInternal = {
    seed,
    matchMode,
    bo3CurrentRound: 1,
    bo3TargetWins: BOMBER_BO3_TARGET_WINS,
    phase: 'playing',
    phaseEndsAt: null,
    roundTimeLeftMs: BOMBER_ROUND_DURATION_MS,
    suddenDeathActive: false,
    suddenDeathSpiral: buildSuddenDeathSpiral(),
    suddenDeathIdx: 0,
    suddenDeathAccumMs: 0,
    roundWinnerLabel: null,
    roundWinnerType: null,
    grid: [],
    bombs: [],
    blasts: [],
    items: [],
    players,
    playerOrder: playerIds,
    teams,
    teamScores: { red: 0, blue: 0 },
    killFeed: [],
    elimCounter: 0,
    winConfirmDelayMs: null,
    nextIdSeq: 1,
    rng: createSeededRng(seed ^ 0x9e3779b9),
  };

  initBomberSubRound(match);
  return match;
}

export function initBomberSubRound(match: BomberMatchInternal) {
  let redIdx = 0;
  let blueIdx = 0;
  const assignedSpawns: { playerId: string; gx: number; gy: number; facing: 'down' | 'up' | 'left' | 'right' }[] = [];

  match.playerOrder.forEach((pid, idx) => {
    const p = match.players.get(pid);
    if (!p) return;
    let slot;
    if (match.matchMode === 'team' && p.team) {
      const teamPool = BOMBER_TEAM_SPAWNS[p.team];
      const ti = p.team === 'red' ? redIdx++ : blueIdx++;
      slot = teamPool[ti % teamPool.length];
    } else {
      slot = BOMBER_CORNER_SPAWNS[idx % BOMBER_CORNER_SPAWNS.length];
    }
    assignedSpawns.push({ playerId: pid, gx: slot.gx, gy: slot.gy, facing: slot.facing });
  });

  match.grid = generateBomberGrid(match.seed, match.bo3CurrentRound, assignedSpawns);
  match.bombs = [];
  match.blasts = [];
  match.items = [];
  match.phase = 'playing';
  match.phaseEndsAt = null;
  match.roundTimeLeftMs = BOMBER_ROUND_DURATION_MS;
  match.suddenDeathActive = false;
  match.suddenDeathIdx = 0;
  match.suddenDeathAccumMs = 0;
  match.roundWinnerLabel = null;
  match.roundWinnerType = null;
  match.elimCounter = 0;
  match.winConfirmDelayMs = null;
  match.rng = createSeededRng(match.seed ^ Math.imul(match.bo3CurrentRound + 31, 1597334677));

  for (const sp of assignedSpawns) {
    const p = match.players.get(sp.playerId);
    if (!p) continue;
    p.x = sp.gx + 0.5;
    p.y = sp.gy + 0.5;
    p.facing = sp.facing;
    p.moving = false;
    p.alive = true;
    p.shield = false;
    p.maxBombs = 1;
    p.activeBombs = 0;
    p.flameRange = 2;
    p.speedLevel = 1;
    p.hasKick = false;
    p.eliminatedOrder = null;
    p.invulnUntil = 0;
    p.passingBombIds.clear();
    p.input = { dx: 0, dy: 0, plantQueued: false };
    p.botCooldownMs = 200;
    p.botTargetDir = { dx: 0, dy: 0 };
  }

  pushFeed(match, `💣 Ván ${match.bo3CurrentRound} bắt đầu! Trúng bom loại ngay!`);
}

const BOMBER_KILL_FEED_TTL_MS = 5000;

function pruneExpiredFeed(match: BomberMatchInternal, now = Date.now()) {
  if (match.killFeed.length === 0) return;
  match.killFeed = match.killFeed.filter((kf) => now - kf.createdAt < BOMBER_KILL_FEED_TTL_MS);
}

function pushFeed(match: BomberMatchInternal, text: string) {
  const now = Date.now();
  pruneExpiredFeed(match, now);
  match.killFeed.unshift({
    id: `kf_${match.nextIdSeq++}`,
    text,
    createdAt: now,
  });
  if (match.killFeed.length > 5) {
    match.killFeed.length = 5;
  }
}

export function setBomberPlayerInput(
  match: BomberMatchInternal,
  playerId: string,
  dx: number,
  dy: number,
  placeBomb: boolean,
) {
  const p = match.players.get(playerId);
  if (!p || !p.alive || match.phase !== 'playing') return;
  const ndx = dx > 0.3 ? 1 : dx < -0.3 ? -1 : 0;
  const ndy = dy > 0.3 ? 1 : dy < -0.3 ? -1 : 0;
  // Prefer single-axis cardinal input if both set, keeping the cleanest direction
  p.input.dx = ndx;
  p.input.dy = ndx !== 0 && ndy !== 0 ? 0 : ndy;
  if (placeBomb) {
    p.input.plantQueued = true;
  }
}

export function handleBomberPlayerDisconnectOrQuit(
  match: BomberMatchInternal,
  playerId: string,
) {
  const p = match.players.get(playerId);
  if (!p) return;
  if (p.alive) {
    p.alive = false;
    match.elimCounter += 1;
    p.eliminatedOrder = match.elimCounter;
    pushFeed(match, `🚪 ${p.name} đã rời trận.`);
  }
}

function isTileBlockedForBombSlide(
  match: BomberMatchInternal,
  gx: number,
  gy: number,
  selfBombId: string,
): boolean {
  if (!isInsideGrid(gx, gy)) return true;
  if (isSolidCell(match.grid[cellIdx(gx, gy)])) return true;
  if (match.bombs.some((b) => b.id !== selfBombId && b.gx === gx && b.gy === gy)) return true;
  if (
    Array.from(match.players.values()).some(
      (p) => p.alive && Math.floor(p.x) === gx && Math.floor(p.y) === gy,
    )
  ) {
    return true;
  }
  return false;
}

function tryKickBomb(
  match: BomberMatchInternal,
  player: BomberPlayerInternal,
  targetGx: number,
  targetGy: number,
  dx: number,
  dy: number,
) {
  if (!player.hasKick) return;
  const bomb = match.bombs.find(
    (b) => b.gx === targetGx && b.gy === targetGy && b.vx === 0 && b.vy === 0,
  );
  if (!bomb) return;
  const nextGx = targetGx + dx;
  const nextGy = targetGy + dy;
  if (!isTileBlockedForBombSlide(match, nextGx, nextGy, bomb.id)) {
    bomb.vx = dx * BOMBER_KICK_SPEED;
    bomb.vy = dy * BOMBER_KICK_SPEED;
  }
}

function updatePlayerMovement(
  match: BomberMatchInternal,
  player: BomberPlayerInternal,
  dtSec: number,
) {
  const { dx, dy } = player.input;
  if (dx === 0 && dy === 0) {
    player.moving = false;
    return;
  }

  player.moving = true;
  if (dx > 0) player.facing = 'right';
  else if (dx < 0) player.facing = 'left';
  else if (dy > 0) player.facing = 'down';
  else if (dy < 0) player.facing = 'up';

  const solidBombCells = new Set<number>();
  for (const b of match.bombs) {
    if (b.vx === 0 && b.vy === 0 && !player.passingBombIds.has(b.id)) {
      solidBombCells.add(cellIdx(b.gx, b.gy));
    }
  }

  const res = stepBomberEntityMovement(
    match.grid,
    solidBombCells,
    player.x,
    player.y,
    dx,
    dy,
    player.speedLevel,
    dtSec,
  );
  player.x = res.x;
  player.y = res.y;

  if (res.blockedFrontTile) {
    tryKickBomb(
      match,
      player,
      res.blockedFrontTile.gx,
      res.blockedFrontTile.gy,
      dx !== 0 ? dx : 0,
      dx === 0 ? dy : 0,
    );
  }

  const r = BOMBER_PLAYER_RADIUS;
  // Clear passing flags once player leaves bomb tile
  for (const bombId of Array.from(player.passingBombIds)) {
    const b = match.bombs.find((bm) => bm.id === bombId);
    if (!b) {
      player.passingBombIds.delete(bombId);
      continue;
    }
    const overlapX = Math.abs(player.x - (b.gx + 0.5)) < 0.5 + r * 0.7;
    const overlapY = Math.abs(player.y - (b.gy + 0.5)) < 0.5 + r * 0.7;
    if (!overlapX || !overlapY) {
      player.passingBombIds.delete(bombId);
      b.passingPlayerIds.delete(player.playerId);
    }
  }
}

function plantBombForPlayer(match: BomberMatchInternal, player: BomberPlayerInternal) {
  if (!player.alive) return;
  if (player.activeBombs >= player.maxBombs) return;
  const gx = Math.floor(player.x);
  const gy = Math.floor(player.y);
  if (!isInsideGrid(gx, gy) || isSolidCell(match.grid[cellIdx(gx, gy)])) return;
  if (match.bombs.some((b) => b.gx === gx && b.gy === gy)) return;

  const bombId = `b_${match.nextIdSeq++}`;
  const passing = new Set<string>();
  for (const p of match.players.values()) {
    if (!p.alive) continue;
    if (Math.floor(p.x) === gx && Math.floor(p.y) === gy) {
      passing.add(p.playerId);
      p.passingBombIds.add(bombId);
    }
  }

  match.bombs.push({
    id: bombId,
    ownerId: player.playerId,
    ownerTeam: player.team,
    gx,
    gy,
    x: gx + 0.5,
    y: gy + 0.5,
    fx: gx + 0.5,
    fy: gy + 0.5,
    range: player.flameRange,
    fuseRemainingMs: BOMBER_BOMB_FUSE_MS,
    fuseTotalMs: BOMBER_BOMB_FUSE_MS,
    vx: 0,
    vy: 0,
    passingPlayerIds: passing,
  });
  player.activeBombs += 1;
}

function detonateBomb(match: BomberMatchInternal, bomb: BomberBombInternal) {
  const idx = match.bombs.indexOf(bomb);
  if (idx === -1) return;
  match.bombs.splice(idx, 1);

  const owner = match.players.get(bomb.ownerId);
  if (owner && owner.activeBombs > 0) {
    owner.activeBombs -= 1;
  }

  const addBlast = (gx: number, gy: number, dir: 'center' | 'h' | 'v') => {
    const existing = match.blasts.find((bl) => bl.gx === gx && bl.gy === gy);
    if (existing) {
      existing.remainingMs = Math.max(existing.remainingMs, BOMBER_BLAST_DURATION_MS);
    } else {
      match.blasts.push({
        gx,
        gy,
        dir,
        ownerId: bomb.ownerId,
        remainingMs: BOMBER_BLAST_DURATION_MS,
      });
    }
    // Destroy items sitting on blast tile (unless freshly spawned in the same explosion wave)
    const nowTs = Date.now();
    match.items = match.items.filter(
      (it) => !(it.gx === gx && it.gy === gy && nowTs - it.spawnedAt > 120),
    );
  };

  addBlast(bomb.gx, bomb.gy, 'center');

  const dirs: { dx: number; dy: number; dir: 'h' | 'v' }[] = [
    { dx: 1, dy: 0, dir: 'h' },
    { dx: -1, dy: 0, dir: 'h' },
    { dx: 0, dy: 1, dir: 'v' },
    { dx: 0, dy: -1, dir: 'v' },
  ];

  const chainBombs: BomberBombInternal[] = [];

  for (const d of dirs) {
    for (let step = 1; step <= bomb.range; step += 1) {
      const tx = bomb.gx + d.dx * step;
      const ty = bomb.gy + d.dy * step;
      if (!isInsideGrid(tx, ty)) break;
      const cIdx = cellIdx(tx, ty);
      const cell = match.grid[cIdx];
      if (cell === CELL_HARD || cell === CELL_SUDDEN) {
        break;
      }
      if (cell === CELL_SOFT) {
        match.grid[cIdx] = CELL_EMPTY;
        addBlast(tx, ty, d.dir);
        const dropType = rollBomberItemDrop(match.rng);
        if (dropType) {
          match.items.push({
            id: `it_${match.nextIdSeq++}`,
            gx: tx,
            gy: ty,
            type: dropType,
            spawnedAt: Date.now(),
          });
        }
        break;
      }

      addBlast(tx, ty, d.dir);

      const hitBomb = match.bombs.find((b) => b.gx === tx && b.gy === ty);
      if (hitBomb && !chainBombs.includes(hitBomb)) {
        chainBombs.push(hitBomb);
      }
    }
  }

  for (const cb of chainBombs) {
    detonateBomb(match, cb);
  }
}

function applyItemToPlayer(player: BomberPlayerInternal, type: BomberItemType) {
  switch (type) {
    case 'bomb':
      player.maxBombs = Math.min(BOMBER_MAX_BOMBS_CAP, player.maxBombs + 1);
      break;
    case 'flame':
      player.flameRange = Math.min(BOMBER_MAX_FLAME_CAP, player.flameRange + 1);
      break;
    case 'speed':
      player.speedLevel = Math.min(BOMBER_MAX_SPEED_LEVEL, player.speedLevel + 1);
      break;
    case 'kick':
      player.hasKick = true;
      break;
    case 'max_flame':
      player.flameRange = BOMBER_MAX_FLAME_CAP;
      break;
    case 'shield':
      player.shield = true;
      break;
  }
}

function updateBotInputs(match: BomberMatchInternal, dtMs: number) {
  const bots = Array.from(match.players.values()).filter((p) => p.isBot && p.alive);
  if (bots.length === 0) return;

  // Build danger set from bombs & blasts
  const danger = new Set<number>();
  for (const bl of match.blasts) {
    danger.add(cellIdx(bl.gx, bl.gy));
  }
  for (const b of match.bombs) {
    danger.add(cellIdx(b.gx, b.gy));
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (const [dx, dy] of dirs) {
      for (let s = 1; s <= b.range; s += 1) {
        const tx = b.gx + dx * s;
        const ty = b.gy + dy * s;
        if (!isInsideGrid(tx, ty)) break;
        const cell = match.grid[cellIdx(tx, ty)];
        if (cell === CELL_HARD || cell === CELL_SUDDEN) break;
        danger.add(cellIdx(tx, ty));
        if (cell === CELL_SOFT) break;
      }
    }
  }

  for (const bot of bots) {
    bot.botCooldownMs -= dtMs;
    const bx = Math.floor(bot.x);
    const by = Math.floor(bot.y);
    const inDanger = danger.has(cellIdx(bx, by));

    if (inDanger || bot.botCooldownMs <= 0) {
      bot.botCooldownMs = inDanger ? 140 : 280;
      const dirs = [
        { dx: 1, dy: 0 },
        { dx: -1, dy: 0 },
        { dx: 0, dy: 1 },
        { dx: 0, dy: -1 },
      ];

      if (inDanger) {
        // BFS up to 5 steps to nearest safe non-danger tile
        const queue: { gx: number; gy: number; firstDir: { dx: number; dy: number } | null }[] = [
          { gx: bx, gy: by, firstDir: null },
        ];
        const visited = new Set<number>([cellIdx(bx, by)]);
        let safeDir: { dx: number; dy: number } | null = null;
        while (queue.length > 0) {
          const cur = queue.shift()!;
          if ((cur.gx !== bx || cur.gy !== by) && !danger.has(cellIdx(cur.gx, cur.gy))) {
            safeDir = cur.firstDir;
            break;
          }
          for (const d of dirs) {
            const nx = cur.gx + d.dx;
            const ny = cur.gy + d.dy;
            if (!isInsideGrid(nx, ny)) continue;
            const idx = cellIdx(nx, ny);
            if (visited.has(idx)) continue;
            if (isSolidCell(match.grid[idx])) continue;
            if (match.bombs.some((bm) => bm.gx === nx && bm.gy === ny)) continue;
            visited.add(idx);
            queue.push({ gx: nx, gy: ny, firstDir: cur.firstDir ?? d });
          }
        }
        bot.botTargetDir = safeDir ?? { dx: 0, dy: 0 };
      } else {
        const walkable = dirs.filter((d) => {
          const nx = bx + d.dx;
          const ny = by + d.dy;
          if (!isInsideGrid(nx, ny)) return false;
          const idx = cellIdx(nx, ny);
          return !isSolidCell(match.grid[idx]) && !danger.has(idx) && !match.bombs.some((bm) => bm.gx === nx && bm.gy === ny);
        });
        if (walkable.length > 0) {
          const choice = walkable[Math.floor(match.rng() * walkable.length)];
          bot.botTargetDir = choice;
          // Plant bomb occasionally next to soft block or enemy if there's an escape tile
          const nearSoftOrEnemy = dirs.some((d) => {
            const nx = bx + d.dx;
            const ny = by + d.dy;
            if (!isInsideGrid(nx, ny)) return false;
            if (match.grid[cellIdx(nx, ny)] === CELL_SOFT) return true;
            return Array.from(match.players.values()).some(
              (o) =>
                o.alive &&
                o.playerId !== bot.playerId &&
                (match.matchMode !== 'team' || o.team !== bot.team) &&
                Math.abs(o.x - bot.x) + Math.abs(o.y - bot.y) <= 2.5,
            );
          });
          if (nearSoftOrEnemy && walkable.length >= 1 && bot.activeBombs === 0 && match.rng() < 0.35) {
            bot.input.plantQueued = true;
          }
        } else {
          bot.botTargetDir = { dx: 0, dy: 0 };
        }
      }
    }

    bot.input.dx = bot.botTargetDir.dx;
    bot.input.dy = bot.botTargetDir.dy;
  }
}

export interface BomberTickOutcome {
  matchEnded: boolean;
  roundJustEnded: boolean;
}

export function stepBomberMatch(match: BomberMatchInternal, dtMs: number): BomberTickOutcome {
  const now = Date.now();
  pruneExpiredFeed(match, now);

  if (match.phase === 'match_end') {
    return { matchEnded: true, roundJustEnded: false };
  }

  if (match.phase === 'round_break') {
    if (match.phaseEndsAt && now >= match.phaseEndsAt) {
      match.bo3CurrentRound += 1;
      initBomberSubRound(match);
    }
    return { matchEnded: false, roundJustEnded: false };
  }

  const dtSec = dtMs / 1000;
  match.roundTimeLeftMs = Math.max(0, match.roundTimeLeftMs - dtMs);

  // Sudden death collapsing walls
  if (match.roundTimeLeftMs <= BOMBER_SUDDEN_DEATH_START_MS) {
    if (!match.suddenDeathActive) {
      match.suddenDeathActive = true;
      pushFeed(match, '⚠️ Tường sắt đang khép lại!');
    }
    match.suddenDeathAccumMs += dtMs;
    while (
      match.suddenDeathAccumMs >= BOMBER_SUDDEN_DEATH_STEP_MS &&
      match.suddenDeathIdx < match.suddenDeathSpiral.length
    ) {
      match.suddenDeathAccumMs -= BOMBER_SUDDEN_DEATH_STEP_MS;
      const cell = match.suddenDeathSpiral[match.suddenDeathIdx++];
      const idx = cellIdx(cell.gx, cell.gy);
      match.grid[idx] = CELL_SUDDEN;
      match.items = match.items.filter((it) => !(it.gx === cell.gx && it.gy === cell.gy));
      match.bombs = match.bombs.filter((bm) => {
        if (bm.gx === cell.gx && bm.gy === cell.gy) {
          const owner = match.players.get(bm.ownerId);
          if (owner && owner.activeBombs > 0) {
            owner.activeBombs -= 1;
          }
          return false;
        }
        return true;
      });
      for (const p of match.players.values()) {
        if (p.alive && Math.floor(p.x) === cell.gx && Math.floor(p.y) === cell.gy) {
          p.alive = false;
          match.elimCounter += 1;
          p.eliminatedOrder = match.elimCounter;
          pushFeed(match, `🧱 ${p.name} bị tường sắt ép trúng!`);
        }
      }
    }
  }

  // Bot AI
  updateBotInputs(match, dtMs);

  // Player planting & movement
  for (const p of match.players.values()) {
    if (!p.alive) continue;
    if (p.input.plantQueued) {
      p.input.plantQueued = false;
      plantBombForPlayer(match, p);
    }
    updatePlayerMovement(match, p, dtSec);
  }

  // Sliding kicked bombs with continuous coordinates
  for (const bomb of [...match.bombs]) {
    if (bomb.vx !== 0 || bomb.vy !== 0) {
      const nextFx = bomb.fx + bomb.vx * dtSec;
      const nextFy = bomb.fy + bomb.vy * dtSec;
      const leadGx =
        bomb.vx !== 0 ? Math.floor(nextFx + Math.sign(bomb.vx) * 0.45) : bomb.gx;
      const leadGy =
        bomb.vy !== 0 ? Math.floor(nextFy + Math.sign(bomb.vy) * 0.45) : bomb.gy;

      if (
        (leadGx !== bomb.gx || leadGy !== bomb.gy) &&
        isTileBlockedForBombSlide(match, leadGx, leadGy, bomb.id)
      ) {
        bomb.fx = bomb.gx + 0.5;
        bomb.fy = bomb.gy + 0.5;
        bomb.x = bomb.fx;
        bomb.y = bomb.fy;
        bomb.vx = 0;
        bomb.vy = 0;
      } else {
        bomb.fx = Math.max(1.5, Math.min(BOMBER_COLS - 1.5, nextFx));
        bomb.fy = Math.max(1.5, Math.min(BOMBER_ROWS - 1.5, nextFy));
        bomb.gx = Math.floor(bomb.fx);
        bomb.gy = Math.floor(bomb.fy);
        bomb.x = bomb.fx;
        bomb.y = bomb.fy;

        // If kicked bomb slides directly into an active blast, detonate immediately
        if (match.blasts.some((bl) => bl.gx === bomb.gx && bl.gy === bomb.gy)) {
          detonateBomb(match, bomb);
        }
      }
    }
  }

  // Item pickup
  for (const p of match.players.values()) {
    if (!p.alive) continue;
    const gx = Math.floor(p.x);
    const gy = Math.floor(p.y);
    const itemIdx = match.items.findIndex((it) => it.gx === gx && it.gy === gy);
    if (itemIdx !== -1) {
      const item = match.items[itemIdx];
      match.items.splice(itemIdx, 1);
      applyItemToPlayer(p, item.type);
    }
  }

  // Countdown bomb fuses
  const exploding = match.bombs.filter((b) => {
    b.fuseRemainingMs -= dtMs;
    return b.fuseRemainingMs <= 0;
  });
  for (const b of exploding) {
    detonateBomb(match, b);
  }

  // Blast damage & expiry
  for (const p of match.players.values()) {
    if (!p.alive) continue;
    const gx = Math.floor(p.x);
    const gy = Math.floor(p.y);
    const hitBlast = match.blasts.find((bl) => bl.gx === gx && bl.gy === gy);
    if (!hitBlast) continue;

    // In 2vs2 team mode, teammate bombs do not harm allies (self-bomb still hits!)
    const owner = match.players.get(hitBlast.ownerId);
    if (
      match.matchMode === 'team' &&
      owner &&
      owner.playerId !== p.playerId &&
      owner.team &&
      owner.team === p.team
    ) {
      continue;
    }

    if (now < p.invulnUntil) continue;

    if (p.shield) {
      p.shield = false;
      p.invulnUntil = now + 1100;
      pushFeed(match, `🛡️ ${p.name} dùng Khiên chắn trúng bom!`);
      continue;
    }

    // Instant elimination
    p.alive = false;
    match.elimCounter += 1;
    p.eliminatedOrder = match.elimCounter;
    if (owner && owner.playerId !== p.playerId) {
      owner.kills += 1;
      pushFeed(match, `💥 ${owner.name} hạ ${p.name}!`);
    } else {
      pushFeed(match, `💀 ${p.name} dính bom tự nổ!`);
    }
  }

  // Expire blasts
  match.blasts = match.blasts.filter((bl) => {
    bl.remainingMs -= dtMs;
    return bl.remainingMs > 0;
  });

  // Check sub-round end condition
  const alivePlayers = Array.from(match.players.values()).filter((p) => p.alive);
  let shouldConclude = false;

  if (match.roundTimeLeftMs <= 0) {
    shouldConclude = true;
  } else if (match.matchMode === 'team') {
    const redAlive = alivePlayers.some((p) => p.team === 'red');
    const blueAlive = alivePlayers.some((p) => p.team === 'blue');
    if (!redAlive || !blueAlive) {
      if (match.winConfirmDelayMs === null) {
        match.winConfirmDelayMs = 450;
      } else {
        match.winConfirmDelayMs -= dtMs;
        if (match.winConfirmDelayMs <= 0) {
          shouldConclude = true;
        }
      }
    }
  } else {
    if (alivePlayers.length <= 1) {
      if (match.winConfirmDelayMs === null) {
        match.winConfirmDelayMs = 450;
      } else {
        match.winConfirmDelayMs -= dtMs;
        if (match.winConfirmDelayMs <= 0) {
          shouldConclude = true;
        }
      }
    }
  }

  if (!shouldConclude) {
    return { matchEnded: false, roundJustEnded: false };
  }

  // Determine sub-round winner
  let matchEnded = false;
  if (match.matchMode === 'team') {
    const redAlive = alivePlayers.filter((p) => p.team === 'red').length;
    const blueAlive = alivePlayers.filter((p) => p.team === 'blue').length;
    if (redAlive > 0 && blueAlive === 0) {
      match.teamScores.red += 1;
      for (const p of match.players.values()) {
        if (p.team === 'red') p.roundWins += 1;
      }
      match.roundWinnerLabel = `Đội Đỏ thắng Ván ${match.bo3CurrentRound}!`;
      match.roundWinnerType = 'team';
      pushFeed(match, `🏆 ${match.roundWinnerLabel}`);
    } else if (blueAlive > 0 && redAlive === 0) {
      match.teamScores.blue += 1;
      for (const p of match.players.values()) {
        if (p.team === 'blue') p.roundWins += 1;
      }
      match.roundWinnerLabel = `Đội Xanh thắng Ván ${match.bo3CurrentRound}!`;
      match.roundWinnerType = 'team';
      pushFeed(match, `🏆 ${match.roundWinnerLabel}`);
    } else {
      match.roundWinnerLabel = `Ván ${match.bo3CurrentRound} hòa — đấu tiếp!`;
      match.roundWinnerType = 'draw';
      pushFeed(match, `🤝 Ván ${match.bo3CurrentRound} hòa!`);
    }

    if (
      match.teamScores.red >= match.bo3TargetWins ||
      match.teamScores.blue >= match.bo3TargetWins ||
      match.bo3CurrentRound >= 6
    ) {
      matchEnded = true;
    }
  } else {
    if (alivePlayers.length === 1) {
      const winner = alivePlayers[0];
      winner.roundWins += 1;
      match.roundWinnerLabel = `${winner.name} thắng Ván ${match.bo3CurrentRound}!`;
      match.roundWinnerType = 'player';
      pushFeed(match, `🏆 ${match.roundWinnerLabel}`);
    } else {
      match.roundWinnerLabel = `Ván ${match.bo3CurrentRound} hòa — đấu tiếp!`;
      match.roundWinnerType = 'draw';
      pushFeed(match, `🤝 Ván ${match.bo3CurrentRound} hòa!`);
    }

    const hasChampion = Array.from(match.players.values()).some(
      (p) => p.roundWins >= match.bo3TargetWins,
    );
    if (hasChampion || match.bo3CurrentRound >= 7) {
      matchEnded = true;
    }
  }

  if (matchEnded) {
    match.phase = 'match_end';
    match.phaseEndsAt = null;
    return { matchEnded: true, roundJustEnded: true };
  }

  match.phase = 'round_break';
  match.phaseEndsAt = now + BOMBER_ROUND_BREAK_MS;
  return { matchEnded: false, roundJustEnded: true };
}

export function serializeBomberState(match: BomberMatchInternal): BomberPublicState {
  return {
    matchMode: match.matchMode,
    bo3CurrentRound: match.bo3CurrentRound,
    bo3TargetWins: match.bo3TargetWins,
    phase: match.phase,
    phaseEndsAt: match.phaseEndsAt,
    roundTimeLeftMs: match.roundTimeLeftMs,
    suddenDeathActive: match.suddenDeathActive,
    roundWinnerLabel: match.roundWinnerLabel,
    roundWinnerType: match.roundWinnerType,
    width: BOMBER_COLS,
    height: BOMBER_ROWS,
    grid: match.grid,
    bombs: match.bombs.map(({ passingPlayerIds: _ignored, fx: _fx, fy: _fy, ...rest }) => rest),
    blasts: match.blasts,
    items: match.items.map(({ spawnedAt: _sa, ...it }) => it),
    players: Array.from(match.players.values()).map(
      ({
        invulnUntil: _inv,
        passingBombIds: _pb,
        input: _in,
        botCooldownMs: _bc,
        botTargetDir: _bt,
        ...pub
      }) => pub,
    ),
    teamScores: { ...match.teamScores },
    killFeed: match.killFeed,
  };
}
