import { mulberry32 } from '../utils/prng';

export const MAZE_SIZE = 25;
export const MAZE_TOTAL_CELLS = MAZE_SIZE * MAZE_SIZE; // 625
export const MAZE_VISION_RADIUS = 2;
export const MAZE_TRAIL_MAX_AGE = 25;
export const MAZE_MAX_FLAGS = 3;
export const MAZE_MIN_SHORTEST_PATH = Math.max(Math.ceil(MAZE_SIZE * 0.6) + 1, 65); // strictly > 60% width

// Bitmask for OPEN passages
export const DIR_N = 1;
export const DIR_E = 2;
export const DIR_S = 4;
export const DIR_W = 8;

const DIRS = [
  { dr: -1, dc: 0, bit: DIR_N, opp: DIR_S },
  { dr: 0, dc: 1, bit: DIR_E, opp: DIR_W },
  { dr: 1, dc: 0, bit: DIR_S, opp: DIR_N },
  { dr: 0, dc: -1, bit: DIR_W, opp: DIR_E },
] as const;

export type MazeItemKind = 'path_reveal' | 'light_reveal' | 'stun_visible';

export interface MazeWormhole {
  id: string;
  pairId: number;
  cellIdx: number;
  targetIdx: number;
  colorHex: string;
  label: string;
}

export interface MazeItemSpawn {
  id: string;
  kind: MazeItemKind;
  cellIdx: number;
}

export interface MazeData {
  openMask: Uint8Array;
  startIdx: number;
  exitIdx: number;
  distToExit: Int16Array;
  shortestPathLen: number;
  exitDirectionLabel: string;
  wormholes: MazeWormhole[];
  items: MazeItemSpawn[];
}

export interface FogMazeSnapshot {
  playerIdx: number;
  stepCount: number;
  visitedStep: number[]; // -1 if unvisited, else stepCount when visited
  flags: number[];
  itemPathCount?: number;
  itemLightCount?: number;
  itemStunCount?: number;
  consumedItems?: number[];
}

function getOppositeCornerPair(variant: number): {
  startIdx: number;
  exitIdx: number;
  exitDirectionLabel: string;
} {
  const v = ((variant % 4) + 4) % 4;
  if (v === 0) {
    return {
      startIdx: 0,
      exitIdx: (MAZE_SIZE - 1) * MAZE_SIZE + (MAZE_SIZE - 1),
      exitDirectionLabel: 'Góc dưới-phải ↘',
    };
  }
  if (v === 1) {
    return {
      startIdx: MAZE_SIZE - 1,
      exitIdx: (MAZE_SIZE - 1) * MAZE_SIZE,
      exitDirectionLabel: 'Góc dưới-trái ↙',
    };
  }
  if (v === 2) {
    return {
      startIdx: (MAZE_SIZE - 1) * MAZE_SIZE,
      exitIdx: MAZE_SIZE - 1,
      exitDirectionLabel: 'Góc trên-phải ↗',
    };
  }
  return {
    startIdx: (MAZE_SIZE - 1) * MAZE_SIZE + (MAZE_SIZE - 1),
    exitIdx: 0,
    exitDirectionLabel: 'Góc trên-trái ↖',
  };
}

function computeBfsDistances(openMask: Uint8Array, exitIdx: number): Int16Array {
  const dist = new Int16Array(MAZE_TOTAL_CELLS).fill(-1);
  const queue = new Int16Array(MAZE_TOTAL_CELLS);
  let head = 0;
  let tail = 0;
  dist[exitIdx] = 0;
  queue[tail++] = exitIdx;

  while (head < tail) {
    const cur = queue[head++];
    const r = Math.floor(cur / MAZE_SIZE);
    const c = cur % MAZE_SIZE;
    const mask = openMask[cur];
    const dNext = dist[cur] + 1;

    if ((mask & DIR_N) !== 0 && r > 0) {
      const nxt = cur - MAZE_SIZE;
      if (dist[nxt] === -1) {
        dist[nxt] = dNext;
        queue[tail++] = nxt;
      }
    }
    if ((mask & DIR_E) !== 0 && c < MAZE_SIZE - 1) {
      const nxt = cur + 1;
      if (dist[nxt] === -1) {
        dist[nxt] = dNext;
        queue[tail++] = nxt;
      }
    }
    if ((mask & DIR_S) !== 0 && r < MAZE_SIZE - 1) {
      const nxt = cur + MAZE_SIZE;
      if (dist[nxt] === -1) {
        dist[nxt] = dNext;
        queue[tail++] = nxt;
      }
    }
    if ((mask & DIR_W) !== 0 && c > 0) {
      const nxt = cur - 1;
      if (dist[nxt] === -1) {
        dist[nxt] = dNext;
        queue[tail++] = nxt;
      }
    }
  }
  return dist;
}

export function computeShortestPath(
  openMask: Uint8Array,
  fromIdx: number,
  toIdx: number,
): number[] {
  if (fromIdx === toIdx) return [fromIdx];
  const parent = new Int16Array(MAZE_TOTAL_CELLS).fill(-1);
  const visited = new Uint8Array(MAZE_TOTAL_CELLS);
  const queue = new Int16Array(MAZE_TOTAL_CELLS);
  let head = 0;
  let tail = 0;
  visited[fromIdx] = 1;
  queue[tail++] = fromIdx;

  while (head < tail) {
    const cur = queue[head++];
    if (cur === toIdx) break;
    const r = Math.floor(cur / MAZE_SIZE);
    const c = cur % MAZE_SIZE;
    const mask = openMask[cur];

    if ((mask & DIR_N) !== 0 && r > 0) {
      const nxt = cur - MAZE_SIZE;
      if (!visited[nxt]) {
        visited[nxt] = 1;
        parent[nxt] = cur;
        queue[tail++] = nxt;
      }
    }
    if ((mask & DIR_E) !== 0 && c < MAZE_SIZE - 1) {
      const nxt = cur + 1;
      if (!visited[nxt]) {
        visited[nxt] = 1;
        parent[nxt] = cur;
        queue[tail++] = nxt;
      }
    }
    if ((mask & DIR_S) !== 0 && r < MAZE_SIZE - 1) {
      const nxt = cur + MAZE_SIZE;
      if (!visited[nxt]) {
        visited[nxt] = 1;
        parent[nxt] = cur;
        queue[tail++] = nxt;
      }
    }
    if ((mask & DIR_W) !== 0 && c > 0) {
      const nxt = cur - 1;
      if (!visited[nxt]) {
        visited[nxt] = 1;
        parent[nxt] = cur;
        queue[tail++] = nxt;
      }
    }
  }

  if (!visited[toIdx]) return [];
  const path: number[] = [];
  let cur = toIdx;
  while (cur !== -1) {
    path.push(cur);
    cur = parent[cur];
  }
  path.reverse();
  return path;
}

function manhattanCells(a: number, b: number): number {
  const ar = Math.floor(a / MAZE_SIZE);
  const ac = a % MAZE_SIZE;
  const br = Math.floor(b / MAZE_SIZE);
  const bc = b % MAZE_SIZE;
  return Math.abs(ar - br) + Math.abs(ac - bc);
}

const WORMHOLE_PAIR_STYLES: ReadonlyArray<{ colorHex: string; label: string }> = [
  { colorHex: '#A855F7', label: 'Lỗ sâu Tím' },
  { colorHex: '#06B6D4', label: 'Lỗ sâu Lam' },
  { colorHex: '#F97316', label: 'Lỗ sâu Cam' },
];

function populateMazeFeatures(
  openMask: Uint8Array,
  startIdx: number,
  exitIdx: number,
  seed: number,
): { wormholes: MazeWormhole[]; items: MazeItemSpawn[] } {
  const rng = mulberry32((seed ^ 0x9e3779b9) >>> 0);
  const distFromStart = computeBfsDistances(openMask, startIdx);
  const used = new Set<number>([startIdx, exitIdx]);

  const allCandidates: number[] = [];
  for (let i = 0; i < MAZE_TOTAL_CELLS; i += 1) {
    if (i === startIdx || i === exitIdx) continue;
    if (manhattanCells(i, startIdx) >= 5 && manhattanCells(i, exitIdx) >= 4) {
      allCandidates.push(i);
    }
  }

  // Shuffle candidates deterministically
  for (let i = allCandidates.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = allCandidates[i];
    allCandidates[i] = allCandidates[j];
    allCandidates[j] = tmp;
  }

  const wormholes: MazeWormhole[] = [];
  const wormholeCells: number[] = [];

  for (let pairId = 0; pairId < WORMHOLE_PAIR_STYLES.length; pairId += 1) {
    const aCell = allCandidates.find(
      (c) => !used.has(c) && wormholeCells.every((w) => manhattanCells(c, w) >= 5),
    );
    if (aCell === undefined) break;
    used.add(aCell);
    wormholeCells.push(aCell);

    const bCell =
      allCandidates.find(
        (c) =>
          !used.has(c) &&
          manhattanCells(c, aCell) >= 12 &&
          wormholeCells.every((w) => manhattanCells(c, w) >= 5),
      ) ??
      allCandidates.find((c) => !used.has(c) && manhattanCells(c, aCell) >= 8);

    if (bCell === undefined) break;
    used.add(bCell);
    wormholeCells.push(bCell);

    const style = WORMHOLE_PAIR_STYLES[pairId];
    wormholes.push(
      {
        id: `wh-${pairId}-a`,
        pairId,
        cellIdx: aCell,
        targetIdx: bCell,
        colorHex: style.colorHex,
        label: style.label,
      },
      {
        id: `wh-${pairId}-b`,
        pairId,
        cellIdx: bCell,
        targetIdx: aCell,
        colorHex: style.colorHex,
        label: style.label,
      },
    );
  }

  const pickItemCell = (minDist: number, maxDist: number): number | undefined => {
    const match = allCandidates.find(
      (c) =>
        !used.has(c) &&
        distFromStart[c] >= minDist &&
        distFromStart[c] <= maxDist &&
        wormholeCells.every((w) => manhattanCells(c, w) >= 2),
    );
    if (match !== undefined) return match;
    return allCandidates.find((c) => !used.has(c));
  };

  const items: MazeItemSpawn[] = [];
  const itemSpecs: Array<{ kind: MazeItemKind; minDist: number; maxDist: number }> = [
    { kind: 'path_reveal', minDist: 7, maxDist: 22 },
    { kind: 'light_reveal', minDist: 6, maxDist: 20 },
    { kind: 'stun_visible', minDist: 8, maxDist: 28 },
    { kind: 'path_reveal', minDist: 24, maxDist: 56 },
    { kind: 'light_reveal', minDist: 22, maxDist: 54 },
  ];
  if (rng() < 0.65) {
    itemSpecs.push({ kind: 'stun_visible', minDist: 26, maxDist: 58 });
  }

  itemSpecs.forEach((spec, idx) => {
    const cell = pickItemCell(spec.minDist, spec.maxDist);
    if (cell !== undefined) {
      used.add(cell);
      items.push({
        id: `item-${idx}-${spec.kind}`,
        kind: spec.kind,
        cellIdx: cell,
      });
    }
  });

  return { wormholes, items };
}

export function generateFogMaze(seed: number): MazeData {
  const rng = mulberry32(seed >>> 0);
  const corner = getOppositeCornerPair(Math.floor(rng() * 4));

  let bestOpenMask: Uint8Array | null = null;
  let bestDistToExit: Int16Array | null = null;
  let bestLen = -1;

  for (let attempt = 0; attempt < 24; attempt += 1) {
    const openMask = new Uint8Array(MAZE_TOTAL_CELLS);
    const visited = new Uint8Array(MAZE_TOTAL_CELLS);
    const active: number[] = [corner.startIdx];
    visited[corner.startIdx] = 1;

    // Growing Tree algorithm (75% newest DFS, 25% random Prim-like) for rich forks & winding paths
    while (active.length > 0) {
      const pickNewest = rng() < 0.75;
      const activePos = pickNewest ? active.length - 1 : Math.floor(rng() * active.length);
      const cur = active[activePos];
      const r = Math.floor(cur / MAZE_SIZE);
      const c = cur % MAZE_SIZE;

      const neighbors: Array<{ nxt: number; bit: number; opp: number }> = [];
      for (const d of DIRS) {
        const nr = r + d.dr;
        const nc = c + d.dc;
        if (nr < 0 || nr >= MAZE_SIZE || nc < 0 || nc >= MAZE_SIZE) continue;
        const nxt = nr * MAZE_SIZE + nc;
        if (!visited[nxt]) {
          neighbors.push({ nxt, bit: d.bit, opp: d.opp });
        }
      }

      if (neighbors.length > 0) {
        const chosen = neighbors[Math.floor(rng() * neighbors.length)];
        openMask[cur] |= chosen.bit;
        openMask[chosen.nxt] |= chosen.opp;
        visited[chosen.nxt] = 1;
        active.push(chosen.nxt);
      } else {
        active.splice(activePos, 1);
      }
    }

    const distToExit = computeBfsDistances(openMask, corner.exitIdx);
    const len = distToExit[corner.startIdx];

    if (len > bestLen) {
      bestLen = len;
      bestOpenMask = openMask;
      bestDistToExit = distToExit;
    }
    if (len >= MAZE_MIN_SHORTEST_PATH) {
      break;
    }
  }

  const finalMask = bestOpenMask!;
  const finalDist = bestDistToExit!;
  const features = populateMazeFeatures(finalMask, corner.startIdx, corner.exitIdx, seed);

  return {
    openMask: finalMask,
    startIdx: corner.startIdx,
    exitIdx: corner.exitIdx,
    distToExit: finalDist,
    shortestPathLen: finalDist[corner.startIdx],
    exitDirectionLabel: corner.exitDirectionLabel,
    wormholes: features.wormholes,
    items: features.items,
  };
}
