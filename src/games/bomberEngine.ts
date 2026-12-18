import type { BomberItemType, BomberMatchMode, BomberTeam } from '../shared/types';

export const BOMBER_COLS = 15;
export const BOMBER_ROWS = 13;

export const CELL_EMPTY = 0;
export const CELL_HARD = 1;
export const CELL_SOFT = 2;
export const CELL_SUDDEN = 3;

export const BOMBER_ROUND_DURATION_MS = 120_000;
export const BOMBER_SUDDEN_DEATH_START_MS = 35_000;
export const BOMBER_SUDDEN_DEATH_STEP_MS = 550;
export const BOMBER_ROUND_BREAK_MS = 4_000;
export const BOMBER_BO3_TARGET_WINS = 2;

export const BOMBER_BOMB_FUSE_MS = 1_850;
export const BOMBER_BLAST_DURATION_MS = 420;
export const BOMBER_PLAYER_RADIUS = 0.30;
export const BOMBER_BASE_SPEED = 6.2; // cells per second
export const BOMBER_SPEED_PER_LEVEL = 0.7;
export const BOMBER_MAX_SPEED_LEVEL = 5;
export const BOMBER_MAX_BOMBS_CAP = 6;
export const BOMBER_MAX_FLAME_CAP = 7;
export const BOMBER_KICK_SPEED = 12.0; // cells per second

export const BOMBER_FFA_COLORS: string[] = [
  '#FBBF24', // Gold
  '#2DD4BF', // Teal
  '#F43F8E', // Pink
  '#A78BFA', // Purple
  '#22C55E', // Green
  '#FB923C', // Orange
  '#38BDF8', // Sky
  '#E2E8F0', // Silver
];

export const BOMBER_TEAM_COLORS: Record<BomberTeam, string> = {
  red: '#EF4444',
  blue: '#38BDF8',
};

export interface BomberSpawnSlot {
  gx: number;
  gy: number;
  facing: 'down' | 'up' | 'left' | 'right';
}

// Up to 8 spawn slots; first 4 are the classic corners
export const BOMBER_CORNER_SPAWNS: BomberSpawnSlot[] = [
  { gx: 1, gy: 1, facing: 'down' },     // 0: Top-Left
  { gx: 13, gy: 11, facing: 'up' },     // 1: Bottom-Right
  { gx: 13, gy: 1, facing: 'down' },    // 2: Top-Right
  { gx: 1, gy: 11, facing: 'up' },      // 3: Bottom-Left
  { gx: 7, gy: 1, facing: 'down' },     // 4: Top-Mid
  { gx: 7, gy: 11, facing: 'up' },      // 5: Bottom-Mid
  { gx: 1, gy: 6, facing: 'right' },    // 6: Left-Mid
  { gx: 13, gy: 6, facing: 'left' },    // 7: Right-Mid
];

// Team spawns for 2vs2 (Red on Left side, Blue on Right side)
export const BOMBER_TEAM_SPAWNS: Record<BomberTeam, BomberSpawnSlot[]> = {
  red: [
    { gx: 1, gy: 1, facing: 'right' },
    { gx: 1, gy: 11, facing: 'right' },
    { gx: 1, gy: 6, facing: 'right' },
    { gx: 3, gy: 1, facing: 'down' },
  ],
  blue: [
    { gx: 13, gy: 11, facing: 'left' },
    { gx: 13, gy: 1, facing: 'left' },
    { gx: 13, gy: 6, facing: 'left' },
    { gx: 11, gy: 11, facing: 'up' },
  ],
};

export function createSeededRng(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function cellIdx(gx: number, gy: number): number {
  return gy * BOMBER_COLS + gx;
}

export function isInsideGrid(gx: number, gy: number): boolean {
  return gx >= 0 && gx < BOMBER_COLS && gy >= 0 && gy < BOMBER_ROWS;
}

export function isSolidCell(val: number): boolean {
  return val === CELL_HARD || val === CELL_SOFT || val === CELL_SUDDEN;
}

export function generateBomberGrid(
  seed: number,
  bo3Round: number,
  spawns: BomberSpawnSlot[],
): number[] {
  const rng = createSeededRng(seed ^ Math.imul(bo3Round + 17, 2654435761));
  const grid = new Array<number>(BOMBER_COLS * BOMBER_ROWS).fill(CELL_EMPTY);

  // Safe spawn clearance (spawn tile + 2 cardinal neighbors so players can always drop a first bomb safely)
  const safeSet = new Set<number>();
  for (const sp of spawns) {
    safeSet.add(cellIdx(sp.gx, sp.gy));
    const neighbors = [
      [sp.gx + 1, sp.gy],
      [sp.gx - 1, sp.gy],
      [sp.gx, sp.gy + 1],
      [sp.gx, sp.gy - 1],
    ];
    for (const [nx, ny] of neighbors) {
      if (nx > 0 && nx < BOMBER_COLS - 1 && ny > 0 && ny < BOMBER_ROWS - 1) {
        // Skip alternating hard pillars
        if (!(nx % 2 === 0 && ny % 2 === 0)) {
          safeSet.add(cellIdx(nx, ny));
        }
      }
    }
  }

  for (let y = 0; y < BOMBER_ROWS; y += 1) {
    for (let x = 0; x < BOMBER_COLS; x += 1) {
      const idx = cellIdx(x, y);
      if (x === 0 || x === BOMBER_COLS - 1 || y === 0 || y === BOMBER_ROWS - 1) {
        grid[idx] = CELL_HARD;
      } else if (x % 2 === 0 && y % 2 === 0) {
        grid[idx] = CELL_HARD;
      } else if (safeSet.has(idx)) {
        grid[idx] = CELL_EMPTY;
      } else {
        grid[idx] = rng() < 0.72 ? CELL_SOFT : CELL_EMPTY;
      }
    }
  }

  return grid;
}

export function buildSuddenDeathSpiral(): { gx: number; gy: number }[] {
  const path: { gx: number; gy: number }[] = [];
  let left = 1;
  let right = BOMBER_COLS - 2;
  let top = 1;
  let bottom = BOMBER_ROWS - 2;

  while (left <= right && top <= bottom) {
    for (let x = left; x <= right; x += 1) {
      if (!(x % 2 === 0 && top % 2 === 0)) path.push({ gx: x, gy: top });
    }
    top += 1;

    for (let y = top; y <= bottom; y += 1) {
      if (!(right % 2 === 0 && y % 2 === 0)) path.push({ gx: right, gy: y });
    }
    right -= 1;

    if (top <= bottom) {
      for (let x = right; x >= left; x -= 1) {
        if (!(x % 2 === 0 && bottom % 2 === 0)) path.push({ gx: x, gy: bottom });
      }
      bottom -= 1;
    }

    if (left <= right) {
      for (let y = bottom; y >= top; y -= 1) {
        if (!(left % 2 === 0 && y % 2 === 0)) path.push({ gx: left, gy: y });
      }
      left += 1;
    }
  }

  return path;
}

export function rollBomberItemDrop(rng: () => number): BomberItemType | null {
  if (rng() > 0.38) return null;
  const r = rng();
  if (r < 0.27) return 'bomb';
  if (r < 0.54) return 'flame';
  if (r < 0.76) return 'speed';
  if (r < 0.87) return 'kick';
  if (r < 0.94) return 'shield';
  return 'max_flame';
}

export const BOMBER_ITEM_META: Record<
  BomberItemType,
  { label: string; shortLabel: string; color: string; bg: string; icon: string }
> = {
  bomb: {
    label: 'Thêm 1 Bom',
    shortLabel: '+Bom',
    color: '#FBBF24',
    bg: '#422006',
    icon: '💣',
  },
  flame: {
    label: 'Tăng 1 Tầm Lửa',
    shortLabel: '+Lửa',
    color: '#F97316',
    bg: '#431407',
    icon: '🔥',
  },
  speed: {
    label: 'Giày Tăng Tốc',
    shortLabel: '+Tốc',
    color: '#38BDF8',
    bg: '#082F49',
    icon: '⚡',
  },
  kick: {
    label: 'Đá Bom',
    shortLabel: 'Đá Bom',
    color: '#A78BFA',
    bg: '#2E1065',
    icon: '🥾',
  },
  max_flame: {
    label: 'Lửa Cực Đại',
    shortLabel: 'Max Lửa',
    color: '#F43F5E',
    bg: '#4C0519',
    icon: '💥',
  },
  shield: {
    label: 'Khiên Chắn Bom',
    shortLabel: 'Khiên',
    color: '#2DD4BF',
    bg: '#042F2E',
    icon: '🛡️',
  },
};

export function normalizeBomberTeams(
  playerIds: string[],
  matchMode: BomberMatchMode,
  rawTeams?: Record<string, BomberTeam> | null,
): Record<string, BomberTeam> {
  const result: Record<string, BomberTeam> = {};
  if (matchMode !== 'team') {
    for (let i = 0; i < playerIds.length; i += 1) {
      result[playerIds[i]] = i % 2 === 0 ? 'red' : 'blue';
    }
    return result;
  }

  let redCount = 0;
  let blueCount = 0;
  const unassigned: string[] = [];

  for (const id of playerIds) {
    const t = rawTeams?.[id];
    if (t === 'red') {
      result[id] = 'red';
      redCount += 1;
    } else if (t === 'blue') {
      result[id] = 'blue';
      blueCount += 1;
    } else {
      unassigned.push(id);
    }
  }

  for (const id of unassigned) {
    if (redCount <= blueCount) {
      result[id] = 'red';
      redCount += 1;
    } else {
      result[id] = 'blue';
      blueCount += 1;
    }
  }

  return result;
}

export interface BomberStepResult {
  x: number;
  y: number;
  blockedFrontTile: { gx: number; gy: number } | null;
}

/**
 * Shared deterministic player movement + Boom-Online corner-assist step,
 * used identically by the authoritative server and 60fps client prediction.
 */
export function stepBomberEntityMovement(
  grid: number[],
  solidBombCells: Set<number>,
  startX: number,
  startY: number,
  dx: number,
  dy: number,
  speedLevel: number,
  dtSec: number,
): BomberStepResult {
  let x = startX;
  let y = startY;
  let blockedFrontTile: { gx: number; gy: number } | null = null;

  if ((dx === 0 && dy === 0) || dtSec <= 0) {
    return { x, y, blockedFrontTile };
  }

  const speed = BOMBER_BASE_SPEED + (speedLevel - 1) * BOMBER_SPEED_PER_LEVEL;
  const step = speed * dtSec;
  const r = BOMBER_PLAYER_RADIUS;

  const isBlocked = (gx: number, gy: number): boolean => {
    if (!isInsideGrid(gx, gy)) return true;
    const idx = cellIdx(gx, gy);
    if (isSolidCell(grid[idx])) return true;
    return solidBombCells.has(idx);
  };

  if (dx !== 0) {
    const nextX = x + dx * step;
    const frontX = nextX + dx * r;
    const frontGx = Math.floor(frontX);
    const curGy = Math.floor(y);
    const topGy = Math.floor(y - r * 0.92);
    const botGy = Math.floor(y + r * 0.92);

    const hitTop = isBlocked(frontGx, topGy);
    const hitBot = isBlocked(frontGx, botGy);

    if (!hitTop && !hitBot) {
      x = nextX;
    } else {
      const centerBlocked = isBlocked(frontGx, curGy);
      if (centerBlocked) {
        blockedFrontTile = { gx: frontGx, gy: curGy };
      }

      // Corner-assist: either current lane is open, or one edge already peeks into an open adjacent lane
      let targetLaneGy: number | null = null;
      if (!centerBlocked) {
        targetLaneGy = curGy;
      } else if (!hitTop && hitBot) {
        targetLaneGy = topGy;
      } else if (hitTop && !hitBot) {
        targetLaneGy = botGy;
      }

      if (targetLaneGy !== null) {
        const diff = targetLaneGy + 0.5 - y;
        const alignStep = Math.min(Math.abs(diff), step * 1.45);
        y += Math.sign(diff) * alignStep;

        const newTopGy = Math.floor(y - r * 0.92);
        const newBotGy = Math.floor(y + r * 0.92);
        if (!isBlocked(frontGx, newTopGy) && !isBlocked(frontGx, newBotGy)) {
          x = nextX;
        } else {
          x = dx > 0 ? frontGx - r - 0.001 : frontGx + 1 + r + 0.001;
        }
      } else {
        x = dx > 0 ? frontGx - r - 0.001 : frontGx + 1 + r + 0.001;
      }
    }
  } else if (dy !== 0) {
    const nextY = y + dy * step;
    const frontY = nextY + dy * r;
    const frontGy = Math.floor(frontY);
    const curGx = Math.floor(x);
    const leftGx = Math.floor(x - r * 0.92);
    const rightGx = Math.floor(x + r * 0.92);

    const hitLeft = isBlocked(leftGx, frontGy);
    const hitRight = isBlocked(rightGx, frontGy);

    if (!hitLeft && !hitRight) {
      y = nextY;
    } else {
      const centerBlocked = isBlocked(curGx, frontGy);
      if (centerBlocked) {
        blockedFrontTile = { gx: curGx, gy: frontGy };
      }

      let targetLaneGx: number | null = null;
      if (!centerBlocked) {
        targetLaneGx = curGx;
      } else if (!hitLeft && hitRight) {
        targetLaneGx = leftGx;
      } else if (hitLeft && !hitRight) {
        targetLaneGx = rightGx;
      }

      if (targetLaneGx !== null) {
        const diff = targetLaneGx + 0.5 - x;
        const alignStep = Math.min(Math.abs(diff), step * 1.45);
        x += Math.sign(diff) * alignStep;

        const newLeftGx = Math.floor(x - r * 0.92);
        const newRightGx = Math.floor(x + r * 0.92);
        if (!isBlocked(newLeftGx, frontGy) && !isBlocked(newRightGx, frontGy)) {
          y = nextY;
        } else {
          y = dy > 0 ? frontGy - r - 0.001 : frontGy + 1 + r + 0.001;
        }
      } else {
        y = dy > 0 ? frontGy - r - 0.001 : frontGy + 1 + r + 0.001;
      }
    }
  }

  x = Math.max(1 + r, Math.min(BOMBER_COLS - 1 - r, x));
  y = Math.max(1 + r, Math.min(BOMBER_ROWS - 1 - r, y));

  return { x, y, blockedFrontTile };
}

