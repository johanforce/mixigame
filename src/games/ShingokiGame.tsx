import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eraser,
  HelpCircle,
  Pencil,
  RotateCcw,
  Undo2,
  X,
} from 'lucide-react';
import { computeDigest, mulberry32, seededShuffle } from '../utils/prng';
import { sound } from '../utils/sound';
import { loadRoundSnapshot, saveRoundResultSnapshot, saveRoundSnapshot } from '../utils/storage';
import type { GameComponentProps } from './gameProps';

const CELLS = 5; // 5x5 squares
const VERTS = CELLS + 1; // 6x6 vertices
const TOTAL_VERTS = VERTS * VERTS; // 36
const H_EDGES = VERTS * CELLS; // 6 * 5 = 30
const V_EDGES = CELLS * VERTS; // 5 * 6 = 30
const TOTAL_EDGES = H_EDGES + V_EDGES; // 60
const MAX_HISTORY = 140;

// SVG coordinate constants
const PAD = 28;
const CELL_PX = 64;
const VIEW_SIZE = CELLS * CELL_PX + PAD * 2; // 376

// Edge states: 0 = empty, 1 = loop segment (ON), 2 = crossed out (×)
type EdgeMark = 0 | 1 | 2;
type ClueColor = 'white' | 'black';
type ToolMode = 'auto' | 'line' | 'cross' | 'erase';

export interface ShingokiClue {
  r: number;
  c: number;
  vIdx: number;
  color: ClueColor;
  value: number;
}

export interface ShingokiPuzzle {
  clues: ShingokiClue[];
  clueByVert: Map<number, ShingokiClue>;
  solutionEdges: number[];
}

export interface ShingokiSnapshot {
  edges: EdgeMark[];
  moves: number;
  undosUsed: number;
}

// Directions: 0 = Up, 1 = Right, 2 = Down, 3 = Left
const DR = [-1, 0, 1, 0] as const;
const DC = [0, 1, 0, -1] as const;

function hEdgeIdx(r: number, c: number): number {
  return r * CELLS + c;
}

function vEdgeIdx(r: number, c: number): number {
  return H_EDGES + r * VERTS + c;
}

function getEdgeInDir(r: number, c: number, dir: number): number {
  if (dir === 0) return r > 0 ? vEdgeIdx(r - 1, c) : -1;
  if (dir === 1) return c < CELLS ? hEdgeIdx(r, c) : -1;
  if (dir === 2) return r < CELLS ? vEdgeIdx(r, c) : -1;
  return c > 0 ? hEdgeIdx(r, c - 1) : -1;
}

export function getEdgeEndpoints(e: number): [number, number] {
  if (e < H_EDGES) {
    const r = Math.floor(e / CELLS);
    const c = e % CELLS;
    return [r * VERTS + c, r * VERTS + c + 1];
  }
  const ve = e - H_EDGES;
  const r = Math.floor(ve / VERTS);
  const c = ve % VERTS;
  return [r * VERTS + c, (r + 1) * VERTS + c];
}

function edgeBetweenVerts(v1: number, v2: number): number {
  const r1 = Math.floor(v1 / VERTS);
  const c1 = v1 % VERTS;
  const r2 = Math.floor(v2 / VERTS);
  const c2 = v2 % VERTS;
  if (r1 === r2 && Math.abs(c1 - c2) === 1) {
    return hEdgeIdx(r1, Math.min(c1, c2));
  }
  if (c1 === c2 && Math.abs(r1 - r2) === 1) {
    return vEdgeIdx(Math.min(r1, r2), c1);
  }
  return -1;
}

function extractBoundaryEdgesFromRegion(region: Uint8Array): Uint8Array {
  const edges = new Uint8Array(TOTAL_EDGES);
  // Horizontal boundary edges
  for (let r = 0; r < VERTS; r += 1) {
    for (let c = 0; c < CELLS; c += 1) {
      const above = r > 0 ? region[(r - 1) * CELLS + c] : 0;
      const below = r < CELLS ? region[r * CELLS + c] : 0;
      if (above !== below) edges[hEdgeIdx(r, c)] = 1;
    }
  }
  // Vertical boundary edges
  for (let r = 0; r < CELLS; r += 1) {
    for (let c = 0; c < VERTS; c += 1) {
      const left = c > 0 ? region[r * CELLS + (c - 1)] : 0;
      const right = c < CELLS ? region[r * CELLS + c] : 0;
      if (left !== right) edges[vEdgeIdx(r, c)] = 1;
    }
  }
  return edges;
}

function hasCheckerboardPinch(region: Uint8Array): boolean {
  for (let r = 0; r < CELLS - 1; r += 1) {
    for (let c = 0; c < CELLS - 1; c += 1) {
      const a = region[r * CELLS + c];
      const b = region[r * CELLS + c + 1];
      const d = region[(r + 1) * CELLS + c];
      const e = region[(r + 1) * CELLS + c + 1];
      if ((a === 1 && e === 1 && b === 0 && d === 0) || (a === 0 && e === 0 && b === 1 && d === 1)) {
        return true;
      }
    }
  }
  return false;
}

function isRegionValidSingleLoop(region: Uint8Array): boolean {
  if (hasCheckerboardPinch(region)) return false;

  // 1. Check inside cells (value === 1) form a single 4-connected component
  let insideCount = 0;
  let startIn = -1;
  for (let i = 0; i < CELLS * CELLS; i += 1) {
    if (region[i] === 1) {
      insideCount += 1;
      if (startIn === -1) startIn = i;
    }
  }
  if (insideCount < 4) return false;

  const visIn = new Uint8Array(CELLS * CELLS);
  const q: number[] = [startIn];
  visIn[startIn] = 1;
  let seenIn = 0;
  for (let head = 0; head < q.length; head += 1) {
    const cur = q[head];
    seenIn += 1;
    const r = Math.floor(cur / CELLS);
    const c = cur % CELLS;
    for (let d = 0; d < 4; d += 1) {
      const nr = r + DR[d];
      const nc = c + DC[d];
      if (nr >= 0 && nr < CELLS && nc >= 0 && nc < CELLS) {
        const ni = nr * CELLS + nc;
        if (region[ni] === 1 && !visIn[ni]) {
          visIn[ni] = 1;
          q.push(ni);
        }
      }
    }
  }
  if (seenIn !== insideCount) return false;

  // 2. Check all outside cells (value === 0) can reach the outer border without holes
  const visOut = new Uint8Array(CELLS * CELLS);
  const qOut: number[] = [];
  let outsideCount = 0;
  for (let r = 0; r < CELLS; r += 1) {
    for (let c = 0; c < CELLS; c += 1) {
      const idx = r * CELLS + c;
      if (region[idx] === 0) {
        outsideCount += 1;
        if (r === 0 || r === CELLS - 1 || c === 0 || c === CELLS - 1) {
          visOut[idx] = 1;
          qOut.push(idx);
        }
      }
    }
  }
  let seenOut = 0;
  for (let head = 0; head < qOut.length; head += 1) {
    const cur = qOut[head];
    seenOut += 1;
    const r = Math.floor(cur / CELLS);
    const c = cur % CELLS;
    for (let d = 0; d < 4; d += 1) {
      const nr = r + DR[d];
      const nc = c + DC[d];
      if (nr >= 0 && nr < CELLS && nc >= 0 && nc < CELLS) {
        const ni = nr * CELLS + nc;
        if (region[ni] === 0 && !visOut[ni]) {
          visOut[ni] = 1;
          qOut.push(ni);
        }
      }
    }
  }
  return seenOut === outsideCount;
}

function measureArmLength(
  edges: ArrayLike<number>,
  r: number,
  c: number,
  dir: number,
): number {
  let len = 0;
  let curR = r;
  let curC = c;
  while (true) {
    const e = getEdgeInDir(curR, curC, dir);
    if (e === -1 || edges[e] !== 1) break;
    len += 1;
    curR += DR[dir];
    curC += DC[dir];
  }
  return len;
}

function extractAllCluesFromLoop(edges: Uint8Array): ShingokiClue[] {
  const clues: ShingokiClue[] = [];
  for (let r = 0; r < VERTS; r += 1) {
    for (let c = 0; c < VERTS; c += 1) {
      const dirs: number[] = [];
      for (let d = 0; d < 4; d += 1) {
        const e = getEdgeInDir(r, c, d);
        if (e !== -1 && edges[e] === 1) dirs.push(d);
      }
      if (dirs.length !== 2) continue;
      const [d1, d2] = dirs;
      const isStraight = (d1 + 2) % 4 === d2;
      const l1 = measureArmLength(edges, r, c, d1);
      const l2 = measureArmLength(edges, r, c, d2);
      clues.push({
        r,
        c,
        vIdx: r * VERTS + c,
        color: isStraight ? 'white' : 'black',
        value: l1 + l2,
      });
    }
  }
  return clues;
}

function isShingokiSolved(edges: ArrayLike<number>, clues: ShingokiClue[]): boolean {
  const degrees = new Uint8Array(TOTAL_VERTS);
  let onEdgeCount = 0;
  let firstActiveVert = -1;

  for (let r = 0; r < VERTS; r += 1) {
    for (let c = 0; c < VERTS; c += 1) {
      let deg = 0;
      for (let d = 0; d < 4; d += 1) {
        const e = getEdgeInDir(r, c, d);
        if (e !== -1 && edges[e] === 1) deg += 1;
      }
      if (deg !== 0 && deg !== 2) return false;
      const v = r * VERTS + c;
      degrees[v] = deg;
      if (deg === 2 && firstActiveVert === -1) firstActiveVert = v;
    }
  }

  for (let e = 0; e < TOTAL_EDGES; e += 1) {
    if (edges[e] === 1) onEdgeCount += 1;
  }
  if (onEdgeCount < 4 || firstActiveVert === -1) return false;

  // Verify every clue vertex
  for (const clue of clues) {
    if (degrees[clue.vIdx] !== 2) return false;
    const dirs: number[] = [];
    for (let d = 0; d < 4; d += 1) {
      const e = getEdgeInDir(clue.r, clue.c, d);
      if (e !== -1 && edges[e] === 1) dirs.push(d);
    }
    if (dirs.length !== 2) return false;
    const isStraight = (dirs[0] + 2) % 4 === dirs[1];
    if (clue.color === 'white' && !isStraight) return false;
    if (clue.color === 'black' && isStraight) return false;
    const sum =
      measureArmLength(edges, clue.r, clue.c, dirs[0]) +
      measureArmLength(edges, clue.r, clue.c, dirs[1]);
    if (sum !== clue.value) return false;
  }

  // Verify all active vertices form a single connected loop
  const visited = new Uint8Array(TOTAL_VERTS);
  const q: number[] = [firstActiveVert];
  visited[firstActiveVert] = 1;
  let visitedVerts = 0;
  let activeVertsTotal = 0;
  for (let v = 0; v < TOTAL_VERTS; v += 1) {
    if (degrees[v] === 2) activeVertsTotal += 1;
  }

  for (let head = 0; head < q.length; head += 1) {
    const v = q[head];
    visitedVerts += 1;
    const r = Math.floor(v / VERTS);
    const c = v % VERTS;
    for (let d = 0; d < 4; d += 1) {
      const e = getEdgeInDir(r, c, d);
      if (e !== -1 && edges[e] === 1) {
        const nv = (r + DR[d]) * VERTS + (c + DC[d]);
        if (!visited[nv]) {
          visited[nv] = 1;
          q.push(nv);
        }
      }
    }
  }

  return visitedVerts === activeVertsTotal;
}

/**
 * Constraint-propagation + MRV backtracking Shingoki solver for uniqueness check.
 * Edge encoding inside solver: -1 = unknown, 0 = OFF, 1 = ON.
 */
function countShingokiSolutions(
  clues: ShingokiClue[],
  limit = 2,
  maxNodes = 3500,
): { count: number; nodes: number; aborted: boolean } {
  const clueMap = new Map<number, ShingokiClue>();
  for (const cl of clues) clueMap.set(cl.vIdx, cl);

  let solutions = 0;
  let nodes = 0;
  let aborted = false;

  const setE = (state: Int8Array, e: number, val: 0 | 1): boolean => {
    if (e < 0) return val === 0;
    const cur = state[e];
    if (cur !== -1) return cur === val;
    state[e] = val;
    return true;
  };

  const getArmBounds = (
    state: Int8Array,
    r: number,
    c: number,
    dir: number,
  ): { min: number; max: number } => {
    let min = 0;
    let max = 0;
    let allOne = true;
    let curR = r;
    let curC = c;

    for (let step = 1; step <= CELLS; step += 1) {
      const ek = getEdgeInDir(curR, curC, dir);
      if (ek === -1 || state[ek] === 0) break;

      if (step >= 2) {
        const curV = curR * VERTS + curC;
        const p1 = getEdgeInDir(curR, curC, (dir + 1) & 3);
        const p2 = getEdgeInDir(curR, curC, (dir + 3) & 3);
        if ((p1 !== -1 && state[p1] === 1) || (p2 !== -1 && state[p2] === 1)) {
          break;
        }
        const cl = clueMap.get(curV);
        if (cl && cl.color === 'black') {
          break;
        }
      }

      max = step;
      if (allOne && state[ek] === 1) {
        min = step;
      } else {
        allOne = false;
      }
      curR += DR[dir];
      curC += DC[dir];
    }

    return { min, max };
  };

  const forceStraightLen = (
    state: Int8Array,
    r: number,
    c: number,
    dir: number,
    len: number,
  ): boolean => {
    let curR = r;
    let curC = c;
    for (let s = 0; s < len; s += 1) {
      const e = getEdgeInDir(curR, curC, dir);
      if (!setE(state, e, 1)) return false;
      curR += DR[dir];
      curC += DC[dir];
    }
    return true;
  };

  const forbidStepAfter = (
    state: Int8Array,
    r: number,
    c: number,
    dir: number,
    len: number,
  ): boolean => {
    const endR = r + DR[dir] * len;
    const endC = c + DC[dir] * len;
    if (endR < 0 || endR >= VERTS || endC < 0 || endC >= VERTS) return true;
    const nextE = getEdgeInDir(endR, endC, dir);
    if (nextE !== -1) {
      if (!setE(state, nextE, 0)) return false;
    }
    return true;
  };

  const propagate = (state: Int8Array): boolean => {
    let changed = true;
    while (changed) {
      changed = false;

      // 1. Vertex degree constraints
      for (let r = 0; r < VERTS; r += 1) {
        for (let c = 0; c < VERTS; c += 1) {
          let onCount = 0;
          const unk: number[] = [];
          for (let d = 0; d < 4; d += 1) {
            const e = getEdgeInDir(r, c, d);
            if (e === -1) continue;
            if (state[e] === 1) onCount += 1;
            else if (state[e] === -1) unk.push(e);
          }
          if (onCount > 2) return false;
          if (onCount === 2 && unk.length > 0) {
            for (const e of unk) {
              if (!setE(state, e, 0)) return false;
              changed = true;
            }
          } else if (onCount === 1 && unk.length === 0) {
            return false;
          } else if (onCount === 1 && unk.length === 1) {
            if (!setE(state, unk[0], 1)) return false;
            changed = true;
          } else if (onCount === 0 && unk.length === 1) {
            if (!setE(state, unk[0], 0)) return false;
            changed = true;
          }
        }
      }

      // 2. Clue constraints
      for (const cl of clues) {
        const inc = [
          getEdgeInDir(cl.r, cl.c, 0),
          getEdgeInDir(cl.r, cl.c, 1),
          getEdgeInDir(cl.r, cl.c, 2),
          getEdgeInDir(cl.r, cl.c, 3),
        ];
        const bounds = [
          getArmBounds(state, cl.r, cl.c, 0),
          getArmBounds(state, cl.r, cl.c, 1),
          getArmBounds(state, cl.r, cl.c, 2),
          getArmBounds(state, cl.r, cl.c, 3),
        ];

        if (cl.color === 'white') {
          const hPossible =
            inc[1] !== -1 &&
            inc[3] !== -1 &&
            state[inc[1]] !== 0 &&
            state[inc[3]] !== 0 &&
            (inc[0] === -1 || state[inc[0]] !== 1) &&
            (inc[2] === -1 || state[inc[2]] !== 1) &&
            Math.max(1, bounds[1].min) + Math.max(1, bounds[3].min) <= cl.value &&
            bounds[1].max + bounds[3].max >= cl.value;

          const vPossible =
            inc[0] !== -1 &&
            inc[2] !== -1 &&
            state[inc[0]] !== 0 &&
            state[inc[2]] !== 0 &&
            (inc[1] === -1 || state[inc[1]] !== 1) &&
            (inc[3] === -1 || state[inc[3]] !== 1) &&
            Math.max(1, bounds[0].min) + Math.max(1, bounds[2].min) <= cl.value &&
            bounds[0].max + bounds[2].max >= cl.value;

          if (!hPossible && !vPossible) return false;

          if (hPossible !== vPossible) {
            const [dA, dB, pA, pB] = hPossible ? [1, 3, 0, 2] : [0, 2, 1, 3];
            const prevA = state[inc[dA]];
            const prevB = state[inc[dB]];
            if (!setE(state, inc[dA], 1) || !setE(state, inc[dB], 1)) return false;
            if (prevA === -1 || prevB === -1) changed = true;
            if (inc[pA] !== -1 && state[inc[pA]] === -1) {
              if (!setE(state, inc[pA], 0)) return false;
              changed = true;
            }
            if (inc[pB] !== -1 && state[inc[pB]] === -1) {
              if (!setE(state, inc[pB], 0)) return false;
              changed = true;
            }

            const effMinA = Math.max(1, bounds[dA].min);
            const effMinB = Math.max(1, bounds[dB].min);
            const needA = Math.max(1, cl.value - bounds[dB].max);
            const needB = Math.max(1, cl.value - bounds[dA].max);

            if (needA > effMinA) {
              if (!forceStraightLen(state, cl.r, cl.c, dA, needA)) return false;
              changed = true;
            }
            if (needB > effMinB) {
              if (!forceStraightLen(state, cl.r, cl.c, dB, needB)) return false;
              changed = true;
            }

            const limMaxA = Math.min(bounds[dA].max, cl.value - effMinB);
            const limMaxB = Math.min(bounds[dB].max, cl.value - effMinA);
            if (effMinA === limMaxA) {
              const endR = cl.r + DR[dA] * effMinA;
              const endC = cl.c + DC[dA] * effMinA;
              const beyond = endR >= 0 && endR < VERTS && endC >= 0 && endC < VERTS ? getEdgeInDir(endR, endC, dA) : -1;
              if (beyond !== -1 && state[beyond] === -1) changed = true;
              if (!forbidStepAfter(state, cl.r, cl.c, dA, effMinA)) return false;
            }
            if (effMinB === limMaxB) {
              const endR = cl.r + DR[dB] * effMinB;
              const endC = cl.c + DC[dB] * effMinB;
              const beyond = endR >= 0 && endR < VERTS && endC >= 0 && endC < VERTS ? getEdgeInDir(endR, endC, dB) : -1;
              if (beyond !== -1 && state[beyond] === -1) changed = true;
              if (!forbidStepAfter(state, cl.r, cl.c, dB, effMinB)) return false;
            }
          }
        } else {
          // Black circle: 4 corner pairs
          const pairs: readonly [number, number][] = [
            [0, 1],
            [1, 2],
            [2, 3],
            [3, 0],
          ];
          const validPairs: [number, number][] = [];
          for (const [dA, dB] of pairs) {
            const oppA = (dA + 2) & 3;
            const oppB = (dB + 2) & 3;
            if (
              inc[dA] !== -1 &&
              inc[dB] !== -1 &&
              state[inc[dA]] !== 0 &&
              state[inc[dB]] !== 0 &&
              (inc[oppA] === -1 || state[inc[oppA]] !== 1) &&
              (inc[oppB] === -1 || state[inc[oppB]] !== 1) &&
              Math.max(1, bounds[dA].min) + Math.max(1, bounds[dB].min) <= cl.value &&
              bounds[dA].max + bounds[dB].max >= cl.value
            ) {
              validPairs.push([dA, dB]);
            }
          }
          if (validPairs.length === 0) return false;

          for (let d = 0; d < 4; d += 1) {
            const partners: number[] = [];
            let inAll = true;
            let inNone = true;
            for (const [pA, pB] of validPairs) {
              if (pA === d) {
                inNone = false;
                partners.push(pB);
              } else if (pB === d) {
                inNone = false;
                partners.push(pA);
              } else {
                inAll = false;
              }
            }
            if (inNone && inc[d] !== -1 && state[inc[d]] !== 0) {
              if (!setE(state, inc[d], 0)) return false;
              changed = true;
            }
            if (inAll) {
              if (state[inc[d]] === -1) changed = true;
              if (!setE(state, inc[d], 1)) return false;
              const opp = (d + 2) & 3;
              if (inc[opp] !== -1 && state[inc[opp]] === -1) changed = true;
              if (inc[opp] !== -1 && !setE(state, inc[opp], 0)) return false;

              let maxPartner = 0;
              let minPartner = CELLS;
              for (const p of partners) {
                if (bounds[p].max > maxPartner) maxPartner = bounds[p].max;
                const eff = Math.max(1, bounds[p].min);
                if (eff < minPartner) minPartner = eff;
              }
              const effMinD = Math.max(1, bounds[d].min);
              const needD = Math.max(1, cl.value - maxPartner);
              if (needD > effMinD) {
                if (!forceStraightLen(state, cl.r, cl.c, d, needD)) return false;
                changed = true;
              }
              const limMaxD = Math.min(bounds[d].max, cl.value - minPartner);
              if (effMinD === limMaxD) {
                const endR = cl.r + DR[d] * effMinD;
                const endC = cl.c + DC[d] * effMinD;
                const beyond =
                  endR >= 0 && endR < VERTS && endC >= 0 && endC < VERTS
                    ? getEdgeInDir(endR, endC, d)
                    : -1;
                if (beyond !== -1 && state[beyond] === -1) changed = true;
                if (!forbidStepAfter(state, cl.r, cl.c, d, effMinD)) return false;
              }
            }
          }
        }
      }

      // 3. Premature closed subloop detection
      const compId = new Int16Array(TOTAL_VERTS).fill(-1);
      const compClues: number[] = [];
      const compEdges: number[] = [];
      const compHasOpenEnd: boolean[] = [];
      let totalOn = 0;
      for (let e = 0; e < TOTAL_EDGES; e += 1) {
        if (state[e] === 1) totalOn += 1;
      }

      let cIdx = 0;
      for (let v = 0; v < TOTAL_VERTS; v += 1) {
        if (compId[v] !== -1) continue;
        const r0 = Math.floor(v / VERTS);
        const c0 = v % VERTS;
        let deg0 = 0;
        for (let d = 0; d < 4; d += 1) {
          const e = getEdgeInDir(r0, c0, d);
          if (e !== -1 && state[e] === 1) deg0 += 1;
        }
        if (deg0 === 0) continue;

        const q = [v];
        compId[v] = cIdx;
        let clCnt = 0;
        let degSum = 0;
        let hasOpen = false;

        for (let head = 0; head < q.length; head += 1) {
          const cur = q[head];
          if (clueMap.has(cur)) clCnt += 1;
          const r = Math.floor(cur / VERTS);
          const c = cur % VERTS;
          let deg = 0;
          for (let d = 0; d < 4; d += 1) {
            const e = getEdgeInDir(r, c, d);
            if (e !== -1 && state[e] === 1) {
              deg += 1;
              const nv = (r + DR[d]) * VERTS + (c + DC[d]);
              if (compId[nv] === -1) {
                compId[nv] = cIdx;
                q.push(nv);
              }
            }
          }
          degSum += deg;
          if (deg === 1) hasOpen = true;
        }
        compClues.push(clCnt);
        compEdges.push(degSum / 2);
        compHasOpenEnd.push(hasOpen);
        cIdx += 1;
      }

      for (let ci = 0; ci < cIdx; ci += 1) {
        if (!compHasOpenEnd[ci]) {
          // Closed loop found! It is invalid if any clue or ON edge is outside it
          if (compClues[ci] < clues.length || compEdges[ci] < totalOn) {
            return false;
          }
        }
      }

      // Prevent closing an open path prematurely via an unknown edge
      if (totalOn > 0) {
        for (let e = 0; e < TOTAL_EDGES; e += 1) {
          if (state[e] !== -1) continue;
          const [u, v] = getEdgeEndpoints(e);
          const cu = compId[u];
          const cv = compId[v];
          if (cu !== -1 && cu === cv) {
            if (compClues[cu] < clues.length || compEdges[cu] < totalOn) {
              if (!setE(state, e, 0)) return false;
              changed = true;
            }
          }
        }
      }
    }

    return true;
  };

  const dfs = (state: Int8Array): void => {
    if (solutions >= limit || aborted) return;
    nodes += 1;
    if (nodes > maxNodes) {
      aborted = true;
      return;
    }

    if (!propagate(state)) return;

    // Choose best undecided edge (preferring edges near clues or degree-1 vertices)
    let bestEdge = -1;
    let bestPriority = -1;

    for (let e = 0; e < TOTAL_EDGES; e += 1) {
      if (state[e] !== -1) continue;
      const [u, v] = getEdgeEndpoints(e);
      let prio = 1;
      if (clueMap.has(u) || clueMap.has(v)) prio += 10;

      for (const endV of [u, v]) {
        const er = Math.floor(endV / VERTS);
        const ec = endV % VERTS;
        let onDeg = 0;
        let unkDeg = 0;
        for (let d = 0; d < 4; d += 1) {
          const ne = getEdgeInDir(er, ec, d);
          if (ne !== -1) {
            if (state[ne] === 1) onDeg += 1;
            else if (state[ne] === -1) unkDeg += 1;
          }
        }
        if (onDeg === 1) prio += 20;
        if (unkDeg === 2) prio += 4;
      }

      if (prio > bestPriority) {
        bestPriority = prio;
        bestEdge = e;
      }
    }

    if (bestEdge === -1) {
      if (isShingokiSolved(state, clues)) {
        solutions += 1;
      }
      return;
    }

    const s1 = state.slice();
    s1[bestEdge] = 1;
    dfs(s1);

    if (solutions >= limit || aborted) return;

    const s0 = state.slice();
    s0[bestEdge] = 0;
    dfs(s0);
  };

  const initial = new Int8Array(TOTAL_EDGES).fill(-1);
  dfs(initial);

  return { count: solutions, nodes, aborted };
}

function generateRandomLoopEdges(rng: () => number): Uint8Array | null {
  const region = new Uint8Array(CELLS * CELLS);
  // Seed a 2x2 block near center
  const sr = 1 + Math.floor(rng() * 2);
  const sc = 1 + Math.floor(rng() * 2);
  region[sr * CELLS + sc] = 1;
  region[sr * CELLS + sc + 1] = 1;
  region[(sr + 1) * CELLS + sc] = 1;
  region[(sr + 1) * CELLS + sc + 1] = 1;

  for (let step = 0; step < 150; step += 1) {
    const candidates: number[] = [];
    for (let r = 0; r < CELLS; r += 1) {
      for (let c = 0; c < CELLS; c += 1) {
        const idx = r * CELLS + c;
        let adj = 0;
        for (let d = 0; d < 4; d += 1) {
          const nr = r + DR[d];
          const nc = c + DC[d];
          if (nr >= 0 && nr < CELLS && nc >= 0 && nc < CELLS && region[nr * CELLS + nc] === 1) {
            adj += 1;
          }
        }
        if (region[idx] === 0 && adj >= 1 && adj <= 3) {
          candidates.push(idx);
        } else if (region[idx] === 1 && adj >= 1 && adj <= 3) {
          candidates.push(idx);
        }
      }
    }
    if (candidates.length === 0) break;
    const pick = candidates[Math.floor(rng() * candidates.length)];
    const prev = region[pick];
    region[pick] = prev === 1 ? 0 : 1;
    if (!isRegionValidSingleLoop(region)) {
      region[pick] = prev;
    }
  }

  const edges = extractBoundaryEdgesFromRegion(region);
  let len = 0;
  for (let e = 0; e < TOTAL_EDGES; e += 1) len += edges[e];
  if (len < 16 || len > 32) return null;
  return edges;
}

const FALLBACK_CLUE_SPECS: readonly [number, number, ClueColor, number][] = [
  [0, 1, 'black', 4],
  [1, 1, 'black', 2],
  [1, 4, 'black', 2],
  [2, 1, 'black', 3],
  [2, 5, 'white', 3],
  [4, 3, 'black', 3],
  [5, 2, 'white', 2],
];

const FALLBACK_SOLUTION_EDGES: number[] = [
  1, 2, 3, 5, 9, 11, 12, 15, 17, 21, 23, 24, 26, 27, 31, 34, 36, 41, 42, 43, 45, 47, 50, 53, 55, 57,
];

function buildPuzzleObject(clues: ShingokiClue[], solutionEdges: number[]): ShingokiPuzzle {
  const sorted = clues
    .slice()
    .sort((a, b) => (a.r !== b.r ? a.r - b.r : a.c - b.c));
  const clueByVert = new Map<number, ShingokiClue>();
  for (const cl of sorted) clueByVert.set(cl.vIdx, cl);
  return { clues: sorted, clueByVert, solutionEdges };
}

export function generateShingokiPuzzle(seed: number): ShingokiPuzzle {
  for (let attempt = 0; attempt < 36; attempt += 1) {
    const rng = mulberry32((seed + attempt * 7919) >>> 0);
    const edges = generateRandomLoopEdges(rng);
    if (!edges) continue;

    const allClues = extractAllCluesFromLoop(edges);
    if (allClues.length < 10) continue;

    // Require healthy mix of black and white clues
    const whiteCount = allClues.filter((c) => c.color === 'white').length;
    const blackCount = allClues.length - whiteCount;
    if (whiteCount < 2 || blackCount < 4) continue;

    // Check full clues uniqueness first
    const fullCheck = countShingokiSolutions(allClues, 2, 1800);
    if (fullCheck.aborted || fullCheck.count !== 1) continue;

    // Greedily prune clues to reach comfortable 5x5 density (~7..12 clues) while preserving uniqueness
    let active = allClues.slice();
    const order = seededShuffle(
      allClues.map((_, idx) => idx),
      rng,
    );
    const removedSet = new Set<number>();

    for (const dropIdx of order) {
      if (allClues.length - removedSet.size <= 7) break;
      removedSet.add(dropIdx);
      const candidate = allClues.filter((_, idx) => !removedSet.has(idx));
      const check = countShingokiSolutions(candidate, 2, 1400);
      if (check.aborted || check.count !== 1) {
        removedSet.delete(dropIdx);
      } else {
        active = candidate;
      }
    }

    if (active.length < 6 || active.length > 14) continue;
    const activeWhites = active.filter((c) => c.color === 'white').length;
    const activeBlacks = active.length - activeWhites;
    if (activeWhites < 2 || activeBlacks < 3) continue;

    const finalCheck = countShingokiSolutions(active, 2, 3000);
    if (!finalCheck.aborted && finalCheck.count === 1) {
      const solEdges: number[] = [];
      for (let e = 0; e < TOTAL_EDGES; e += 1) {
        if (edges[e] === 1) solEdges.push(e);
      }
      return buildPuzzleObject(active, solEdges);
    }
  }

  // Deterministic guaranteed-unique fallback puzzle
  const fallbackClues: ShingokiClue[] = FALLBACK_CLUE_SPECS.map(([r, c, color, value]) => ({
    r,
    c,
    vIdx: r * VERTS + c,
    color,
    value,
  }));
  return buildPuzzleObject(fallbackClues, FALLBACK_SOLUTION_EDGES.slice());
}

type ClueEvalState = 'ok' | 'error' | 'pending';

function evaluateClueState(
  edges: EdgeMark[],
  clue: ShingokiClue,
): ClueEvalState {
  const dirs: number[] = [];
  for (let d = 0; d < 4; d += 1) {
    const e = getEdgeInDir(clue.r, clue.c, d);
    if (e !== -1 && edges[e] === 1) dirs.push(d);
  }
  if (dirs.length > 2) return 'error';
  if (dirs.length === 2) {
    const isStraight = (dirs[0] + 2) % 4 === dirs[1];
    if (clue.color === 'white' && !isStraight) return 'error';
    if (clue.color === 'black' && isStraight) return 'error';

    const l1 = measureArmLength(edges, clue.r, clue.c, dirs[0]);
    const l2 = measureArmLength(edges, clue.r, clue.c, dirs[1]);
    if (l1 + l2 > clue.value) return 'error';

    // Check whether both arms have terminated at a turn or boundary
    const end1R = clue.r + DR[dirs[0]] * l1;
    const end1C = clue.c + DC[dirs[0]] * l1;
    const end2R = clue.r + DR[dirs[1]] * l2;
    const end2C = clue.c + DC[dirs[1]] * l2;

    const end1Deg = countOnDegree(edges, end1R, end1C);
    const end2Deg = countOnDegree(edges, end2R, end2C);

    if (end1Deg === 2 && end2Deg === 2) {
      return l1 + l2 === clue.value ? 'ok' : 'error';
    }
    return 'pending';
  }
  if (dirs.length === 1) {
    const l = measureArmLength(edges, clue.r, clue.c, dirs[0]);
    if (l >= clue.value) return 'error';
  }
  return 'pending';
}

function countOnDegree(edges: EdgeMark[], r: number, c: number): number {
  let deg = 0;
  for (let d = 0; d < 4; d += 1) {
    const e = getEdgeInDir(r, c, d);
    if (e !== -1 && edges[e] === 1) deg += 1;
  }
  return deg;
}

function isValidSnapshotState(raw: unknown): raw is ShingokiSnapshot {
  if (!raw || typeof raw !== 'object') return false;
  const s = raw as Partial<ShingokiSnapshot>;
  if (!Array.isArray(s.edges) || s.edges.length !== TOTAL_EDGES) return false;
  if (typeof s.moves !== 'number' || !Number.isFinite(s.moves)) return false;
  for (let i = 0; i < TOTAL_EDGES; i += 1) {
    const v = s.edges[i];
    if (v !== 0 && v !== 1 && v !== 2) return false;
  }
  return true;
}

export const ShingokiGame = memo(function ShingokiGame({
  seed,
  snapshotKey,
  disabled = false,
  onMetrics,
  onFinish,
}: GameComponentProps) {
  const puzzle = useMemo(() => generateShingokiPuzzle(seed), [seed]);

  const [state, setState] = useState<ShingokiSnapshot>(() => {
    const saved = loadRoundSnapshot<unknown>(snapshotKey);
    if (isValidSnapshotState(saved)) {
      return {
        edges: saved.edges.slice() as EdgeMark[],
        moves: Math.max(0, Math.floor(saved.moves)),
        undosUsed:
          typeof saved.undosUsed === 'number' ? Math.max(0, Math.floor(saved.undosUsed)) : 0,
      };
    }
    return {
      edges: new Array<EdgeMark>(TOTAL_EDGES).fill(0),
      moves: 0,
      undosUsed: 0,
    };
  });

  const [history, setHistory] = useState<EdgeMark[][]>([]);
  const [tool, setTool] = useState<ToolMode>('auto');
  const [hoverEdge, setHoverEdge] = useState<number | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const finishedRef = useRef(false);

  const dragRef = useRef<{
    active: boolean;
    pointerId: number;
    startEdge: number | null;
    startEdgeDist: number;
    startVertDist: number;
    lastVert: number | null;
    vertStack: number[];
    moved: boolean;
    preEdges: EdgeMark[];
    curEdges: EdgeMark[];
    button: number;
  } | null>(null);

  const evaluation = useMemo(() => {
    const clueStatuses = new Map<number, ClueEvalState>();
    let okClues = 0;
    let errorClues = 0;

    for (const cl of puzzle.clues) {
      const st = evaluateClueState(state.edges, cl);
      clueStatuses.set(cl.vIdx, st);
      if (st === 'ok') okClues += 1;
      else if (st === 'error') errorClues += 1;
    }

    const branchErrors: number[] = [];
    let onCount = 0;
    for (let e = 0; e < TOTAL_EDGES; e += 1) {
      if (state.edges[e] === 1) onCount += 1;
    }

    for (let r = 0; r < VERTS; r += 1) {
      for (let c = 0; c < VERTS; c += 1) {
        const deg = countOnDegree(state.edges, r, c);
        if (deg > 2) {
          branchErrors.push(r * VERTS + c);
        }
      }
    }

    const solved = isShingokiSolved(state.edges, puzzle.clues);
    const hasSplitLoops =
      !solved &&
      okClues === puzzle.clues.length &&
      errorClues === 0 &&
      branchErrors.length === 0 &&
      onCount > 0;

    return {
      clueStatuses,
      okClues,
      errorClues,
      branchErrors,
      onCount,
      solved,
      hasSplitLoops,
    };
  }, [puzzle.clues, state.edges]);

  const progressPct = useMemo(() => {
    if (evaluation.solved) return 100;
    const clueRatio = evaluation.okClues / Math.max(1, puzzle.clues.length);
    const edgeBoost = Math.min(10, Math.round((evaluation.onCount / 22) * 10));
    return Math.min(96, Math.round(clueRatio * 86) + edgeBoost);
  }, [evaluation.okClues, evaluation.onCount, evaluation.solved, puzzle.clues.length]);

  useEffect(() => {
    saveRoundSnapshot(snapshotKey, state);

    onMetrics({
      progress: progressPct,
      moves: state.moves,
      hudLabel: `Manh mối: ${evaluation.okClues}/${puzzle.clues.length} · Bước: ${state.moves}`,
      extra: {
        progressDetail: `${evaluation.okClues}/${puzzle.clues.length} nút`,
      },
    });

    if (evaluation.solved && !finishedRef.current && state.moves > 0) {
      finishedRef.current = true;
      saveRoundResultSnapshot(snapshotKey, state);
      sound.playFinish();
      const proofMoves = Math.max(state.moves, 4);
      const onList: number[] = [];
      for (let e = 0; e < TOTAL_EDGES; e += 1) {
        if (state.edges[e] === 1) onList.push(e);
      }
      onFinish({
        gameType: 'shingoki',
        seed,
        moves: proofMoves,
        completedUnits: puzzle.clues.length,
        digest: computeDigest([
          'shingoki',
          seed,
          onList.join(','),
          proofMoves,
          state.undosUsed,
        ]),
        meta: {
          undosUsed: state.undosUsed,
        },
      });
    }
  }, [
    evaluation.okClues,
    evaluation.solved,
    onFinish,
    onMetrics,
    progressPct,
    puzzle.clues.length,
    seed,
    snapshotKey,
    state,
  ]);

  const commitEdgeMutation = useCallback(
    (nextEdges: EdgeMark[], prevSnapshot: EdgeMark[]) => {
      let changed = false;
      for (let i = 0; i < TOTAL_EDGES; i += 1) {
        if (nextEdges[i] !== prevSnapshot[i]) {
          changed = true;
          break;
        }
      }
      if (!changed) return;

      setHistory((h) => [...h.slice(-(MAX_HISTORY - 1)), prevSnapshot]);
      setState((prev) => ({
        edges: nextEdges,
        moves: prev.moves + 1,
        undosUsed: prev.undosUsed,
      }));
    },
    [],
  );

  const getBoardCoords = useCallback((clientX: number, clientY: number): { x: number; y: number } | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: ((clientX - rect.left) / rect.width) * VIEW_SIZE,
      y: ((clientY - rect.top) / rect.height) * VIEW_SIZE,
    };
  }, []);

  const findNearestTargets = useCallback((x: number, y: number) => {
    // Nearest vertex
    const vr = Math.max(0, Math.min(VERTS - 1, Math.round((y - PAD) / CELL_PX)));
    const vc = Math.max(0, Math.min(VERTS - 1, Math.round((x - PAD) / CELL_PX)));
    const vx = PAD + vc * CELL_PX;
    const vy = PAD + vr * CELL_PX;
    const vertDist = Math.hypot(x - vx, y - vy);
    const vert = vr * VERTS + vc;

    // Nearest edge midpoint
    let bestEdge = -1;
    let bestEdgeDist = Infinity;
    // Horizontal edges
    for (let r = 0; r < VERTS; r += 1) {
      const ey = PAD + r * CELL_PX;
      if (Math.abs(y - ey) > CELL_PX * 0.65) continue;
      for (let c = 0; c < CELLS; c += 1) {
        const ex = PAD + (c + 0.5) * CELL_PX;
        const dist = Math.hypot(x - ex, y - ey);
        if (dist < bestEdgeDist) {
          bestEdgeDist = dist;
          bestEdge = hEdgeIdx(r, c);
        }
      }
    }
    // Vertical edges
    for (let r = 0; r < CELLS; r += 1) {
      const ey = PAD + (r + 0.5) * CELL_PX;
      if (Math.abs(y - ey) > CELL_PX * 0.65) continue;
      for (let c = 0; c < VERTS; c += 1) {
        const ex = PAD + c * CELL_PX;
        const dist = Math.hypot(x - ex, y - ey);
        if (dist < bestEdgeDist) {
          bestEdgeDist = dist;
          bestEdge = vEdgeIdx(r, c);
        }
      }
    }

    return { vert, vertDist, edge: bestEdge, edgeDist: bestEdgeDist };
  }, []);

  const applySingleEdgeTap = useCallback(
    (edgeIdx: number, rightClick: boolean) => {
      if (disabled || finishedRef.current || edgeIdx < 0) return;

      setState((prev) => {
        const cur = prev.edges[edgeIdx];
        let nextVal: EdgeMark = cur;
        if (rightClick) {
          nextVal = cur === 2 ? 0 : 2;
        } else if (tool === 'auto') {
          nextVal = cur === 0 ? 1 : cur === 1 ? 2 : 0;
        } else if (tool === 'line') {
          nextVal = cur === 1 ? 0 : 1;
        } else if (tool === 'cross') {
          nextVal = cur === 2 ? 0 : 2;
        } else {
          nextVal = 0;
        }

        if (nextVal === cur) return prev;

        if (nextVal === 1) sound.playSlide();
        else if (nextVal === 2) sound.playSelect();
        else sound.playClick();

        const nextEdges = prev.edges.slice();
        nextEdges[edgeIdx] = nextVal;
        setHistory((h) => [...h.slice(-(MAX_HISTORY - 1)), prev.edges.slice()]);
        return {
          edges: nextEdges,
          moves: prev.moves + 1,
          undosUsed: prev.undosUsed,
        };
      });
    },
    [disabled, tool],
  );

  const handlePointerDown = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      if (disabled || finishedRef.current) return;
      if (e.button === 2) {
        const pt = getBoardCoords(e.clientX, e.clientY);
        if (!pt) return;
        const { edge, edgeDist, vertDist } = findNearestTargets(pt.x, pt.y);
        if (edge !== -1 && edgeDist <= CELL_PX * 0.42 && vertDist >= CELL_PX * 0.24) {
          applySingleEdgeTap(edge, true);
        }
        return;
      }
      if (e.button !== 0) return;

      const pt = getBoardCoords(e.clientX, e.clientY);
      if (!pt) return;
      const { vert, vertDist, edge, edgeDist } = findNearestTargets(pt.x, pt.y);

      e.currentTarget.setPointerCapture(e.pointerId);
      dragRef.current = {
        active: true,
        pointerId: e.pointerId,
        startEdge: edge,
        startEdgeDist: edgeDist,
        startVertDist: vertDist,
        lastVert: vertDist <= CELL_PX * 0.56 ? vert : null,
        vertStack: vertDist <= CELL_PX * 0.56 ? [vert] : [],
        moved: false,
        preEdges: state.edges.slice(),
        curEdges: state.edges.slice(),
        button: e.button,
      };
    },
    [applySingleEdgeTap, disabled, findNearestTargets, getBoardCoords, state.edges],
  );

  const handlePointerMove = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      const pt = getBoardCoords(e.clientX, e.clientY);
      if (!pt) return;
      const { vert, vertDist, edge, edgeDist } = findNearestTargets(pt.x, pt.y);

      if (edge !== -1 && edgeDist <= CELL_PX * 0.4 && vertDist >= CELL_PX * 0.24) {
        setHoverEdge(edge);
      } else {
        setHoverEdge(null);
      }

      const d = dragRef.current;
      if (!d || !d.active || d.pointerId !== e.pointerId) return;
      if (vertDist > CELL_PX * 0.42) return;

      if (d.lastVert === null) {
        d.lastVert = vert;
        d.vertStack = [vert];
        return;
      }
      if (vert === d.lastVert) return;

      // Walk orthogonal steps if fast pointer skipped an intermediate collinear vertex
      const r1 = Math.floor(d.lastVert / VERTS);
      const c1 = d.lastVert % VERTS;
      const r2 = Math.floor(vert / VERTS);
      const c2 = vert % VERTS;
      const dr = r2 - r1;
      const dc = c2 - c1;

      const stepVerts: number[] = [];
      if (dr === 0 && dc !== 0) {
        const s = dc > 0 ? 1 : -1;
        for (let c = c1 + s; c !== c2 + s; c += s) stepVerts.push(r1 * VERTS + c);
      } else if (dc === 0 && dr !== 0) {
        const s = dr > 0 ? 1 : -1;
        for (let r = r1 + s; r !== r2 + s; r += s) stepVerts.push(r * VERTS + c1);
      } else if (Math.abs(dr) === 1 && Math.abs(dc) === 1) {
        // Diagonal move: wait until user clearly aligns with one axis
        return;
      } else {
        return;
      }

      if (stepVerts.length === 0) return;

      const nextEdges = d.curEdges.slice();
      let anyMutated = false;

      for (const nextV of stepVerts) {
        if (d.lastVert === null) break;
        const eIdx = edgeBetweenVerts(d.lastVert, nextV);
        if (eIdx === -1) break;

        const prevBackV =
          d.vertStack.length >= 2 ? d.vertStack[d.vertStack.length - 2] : null;
        const isBacktrack = prevBackV === nextV;

        if (tool === 'cross') {
          if (nextEdges[eIdx] !== 2) {
            nextEdges[eIdx] = 2;
            anyMutated = true;
          }
        } else if (tool === 'erase') {
          if (nextEdges[eIdx] !== 0) {
            nextEdges[eIdx] = 0;
            anyMutated = true;
          }
        } else if (isBacktrack) {
          if (nextEdges[eIdx] === 1) {
            nextEdges[eIdx] = 0;
            anyMutated = true;
          }
          d.vertStack.pop();
          d.lastVert = nextV;
          d.moved = true;
          continue;
        } else if (nextEdges[eIdx] !== 1) {
          nextEdges[eIdx] = 1;
          anyMutated = true;
        }

        d.vertStack.push(nextV);
        d.lastVert = nextV;
        d.moved = true;
      }

      d.curEdges = nextEdges;
      if (!anyMutated) return;

      if (tool === 'cross') sound.playSelect();
      else if (tool === 'erase') sound.playClick();
      else sound.playSlide();

      setState((prev) => ({
        ...prev,
        edges: nextEdges,
      }));
    },
    [findNearestTargets, getBoardCoords, tool],
  );

  const handlePointerUpOrCancel = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      const d = dragRef.current;
      if (!d || d.pointerId !== e.pointerId) return;
      dragRef.current = null;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }

      if (d.moved) {
        commitEdgeMutation(d.curEdges, d.preEdges);
      } else if (
        d.startEdge !== null &&
        d.startEdge !== -1 &&
        d.startEdgeDist <= CELL_PX * 0.42 &&
        d.startVertDist >= CELL_PX * 0.24
      ) {
        applySingleEdgeTap(d.startEdge, false);
      }
    },
    [applySingleEdgeTap, commitEdgeMutation],
  );

  const handleUndo = useCallback(() => {
    if (disabled || finishedRef.current || history.length === 0) return;
    sound.playClick();
    const prevEdges = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setState((prev) => ({
      edges: prevEdges.slice(),
      moves: prev.moves + 1,
      undosUsed: prev.undosUsed + 1,
    }));
  }, [disabled, history]);

  const handleReset = useCallback(() => {
    if (disabled || finishedRef.current) return;
    const hasAny = state.edges.some((v) => v !== 0);
    if (!hasAny) return;
    sound.playClick();
    setHistory((h) => [...h.slice(-(MAX_HISTORY - 1)), state.edges.slice()]);
    setState((prev) => ({
      edges: new Array<EdgeMark>(TOTAL_EDGES).fill(0),
      moves: prev.moves + 1,
      undosUsed: prev.undosUsed,
    }));
  }, [disabled, state.edges]);

  const totalErrorCount = evaluation.errorClues + evaluation.branchErrors.length;

  return (
    <div className="w-full flex flex-col items-center gap-3.5 sm:gap-4">
      {/* Control Toolbar */}
      <div className="w-full max-w-[468px] flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs sm:text-sm text-slate-300 font-mono tabular-nums">
          Manh mối:{' '}
          <strong className="text-[#22C55E]">
            {evaluation.okClues}/{puzzle.clues.length}
          </strong>
          {' · '}
          Bước: <strong className="text-white">{state.moves}</strong>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={disabled || history.length === 0}
            onClick={handleUndo}
            className="min-h-[44px] px-3.5 sm:px-4 rounded-xl bg-[#162447] hover:bg-[#1E305C] disabled:opacity-45 border border-slate-400/20 text-slate-100 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Undo2 className="w-4 h-4 text-[#2DD4BF]" />
            <span>Hoàn tác (+1)</span>
          </button>

          <button
            type="button"
            disabled={disabled}
            onClick={handleReset}
            className="w-11 h-11 rounded-xl bg-[#162447] hover:bg-[#1E305C] border border-slate-400/20 text-slate-300 hover:text-white inline-flex items-center justify-center transition-colors"
            title="Xóa hết nét vẽ (+1 bước)"
            aria-label="Xóa hết nét vẽ"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              sound.playClick();
              setHelpOpen(true);
            }}
            className="w-11 h-11 rounded-xl bg-[#162447] hover:bg-[#1E305C] border border-slate-400/20 text-slate-300 hover:text-[#FBBF24] inline-flex items-center justify-center transition-colors"
            title="Cách chơi Shingoki 5×5"
            aria-label="Cách chơi Shingoki 5×5"
          >
            <HelpCircle className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Arena Card */}
      <div className="w-full max-w-[440px] rounded-3xl bg-[#0B152B] border border-slate-400/15 shadow-2xl p-3 sm:p-4 space-y-3 select-none">
        {/* Tool Mode Switcher */}
        <div
          className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#070E1F] border border-slate-400/15"
          role="group"
          aria-label="Công cụ vẽ Shingoki"
        >
          {(
            [
              { id: 'auto', label: 'Tự động', icon: Pencil },
              { id: 'line', label: 'Nét nối', icon: CheckCircle2 },
              { id: 'cross', label: 'Đánh ×', icon: X },
              { id: 'erase', label: 'Tẩy', icon: Eraser },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tool === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  sound.playClick();
                  setTool(item.id);
                }}
                className={`min-h-[40px] px-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#1E305C] text-white shadow-sm ring-1 ring-[#2DD4BF]/50'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon
                  className={`w-3.5 h-3.5 shrink-0 ${
                    active ? 'text-[#2DD4BF]' : 'text-slate-400'
                  }`}
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* 5x5 Interactive SVG Grid */}
        <div className="relative rounded-2xl bg-[#070E1F] border border-slate-400/15 p-1.5 sm:p-2">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${VIEW_SIZE} ${VIEW_SIZE}`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUpOrCancel}
            onPointerCancel={handlePointerUpOrCancel}
            onPointerLeave={() => setHoverEdge(null)}
            onContextMenu={(e) => e.preventDefault()}
            className="w-full h-auto block touch-none cursor-crosshair"
            role="img"
            aria-label="Bảng câu đố Shingoki 5×5"
          >
            {/* Subtle 5x5 background cells */}
            {Array.from({ length: CELLS }, (_, r) =>
              Array.from({ length: CELLS }, (__, c) => {
                const alt = (r + c) % 2 === 0;
                return (
                  <rect
                    key={`cell-${r}-${c}`}
                    x={PAD + c * CELL_PX}
                    y={PAD + r * CELL_PX}
                    width={CELL_PX}
                    height={CELL_PX}
                    fill={alt ? 'rgba(30, 41, 59, 0.22)' : 'rgba(15, 23, 42, 0.34)'}
                  />
                );
              }),
            )}

            {/* Base grid lines */}
            {Array.from({ length: VERTS }, (_, i) => {
              const pos = PAD + i * CELL_PX;
              return (
                <g key={`grid-${i}`}>
                  <line
                    x1={PAD}
                    y1={pos}
                    x2={PAD + CELLS * CELL_PX}
                    y2={pos}
                    stroke="rgba(148, 163, 184, 0.22)"
                    strokeWidth={1.35}
                  />
                  <line
                    x1={pos}
                    y1={PAD}
                    x2={pos}
                    y2={PAD + CELLS * CELL_PX}
                    stroke="rgba(148, 163, 184, 0.22)"
                    strokeWidth={1.35}
                  />
                </g>
              );
            })}

            {/* Vertex dots */}
            {Array.from({ length: VERTS }, (_, r) =>
              Array.from({ length: VERTS }, (__, c) => {
                const vIdx = r * VERTS + c;
                if (puzzle.clueByVert.has(vIdx)) return null;
                const isBranchErr = evaluation.branchErrors.includes(vIdx);
                return (
                  <circle
                    key={`dot-${vIdx}`}
                    cx={PAD + c * CELL_PX}
                    cy={PAD + r * CELL_PX}
                    r={isBranchErr ? 6 : 2.6}
                    fill={isBranchErr ? '#FB7185' : 'rgba(148, 163, 184, 0.35)'}
                  />
                );
              }),
            )}

            {/* Hover highlight on undecided/active edge */}
            {hoverEdge !== null && (
              (() => {
                const [u, v] = getEdgeEndpoints(hoverEdge);
                const x1 = PAD + (u % VERTS) * CELL_PX;
                const y1 = PAD + Math.floor(u / VERTS) * CELL_PX;
                const x2 = PAD + (v % VERTS) * CELL_PX;
                const y2 = PAD + Math.floor(v / VERTS) * CELL_PX;
                return (
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke="rgba(56, 189, 248, 0.35)"
                    strokeWidth={11}
                    strokeLinecap="round"
                  />
                );
              })()
            )}

            {/* Player loop segments (ON) and crosses (×) */}
            {state.edges.map((val, eIdx) => {
              if (val === 0) return null;
              const [u, v] = getEdgeEndpoints(eIdx);
              const x1 = PAD + (u % VERTS) * CELL_PX;
              const y1 = PAD + Math.floor(u / VERTS) * CELL_PX;
              const x2 = PAD + (v % VERTS) * CELL_PX;
              const y2 = PAD + Math.floor(v / VERTS) * CELL_PX;

              if (val === 1) {
                return (
                  <line
                    key={`edge-${eIdx}`}
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={evaluation.solved ? '#22C55E' : '#2DD4BF'}
                    strokeWidth={6}
                    strokeLinecap="round"
                  />
                );
              }

              const mx = (x1 + x2) / 2;
              const my = (y1 + y2) / 2;
              const s = 5.5;
              return (
                <g key={`cross-${eIdx}`} stroke="#64748B" strokeWidth={2.2} strokeLinecap="round">
                  <line x1={mx - s} y1={my - s} x2={mx + s} y2={my + s} />
                  <line x1={mx + s} y1={my - s} x2={mx - s} y2={my + s} />
                </g>
              );
            })}

            {/* Shingoki Clue Circles on Vertices */}
            {puzzle.clues.map((cl) => {
              const cx = PAD + cl.c * CELL_PX;
              const cy = PAD + cl.r * CELL_PX;
              const st = evaluation.clueStatuses.get(cl.vIdx) ?? 'pending';
              const isWhite = cl.color === 'white';

              let ringColor = isWhite ? '#0F172A' : '#CBD5E1';
              let haloColor: string | null = null;
              if (st === 'error') {
                ringColor = '#FB7185';
                haloColor = 'rgba(251, 113, 133, 0.36)';
              } else if (st === 'ok') {
                ringColor = '#22C55E';
                haloColor = 'rgba(34, 197, 94, 0.28)';
              }

              return (
                <g key={`clue-${cl.vIdx}`} className="pointer-events-none">
                  {haloColor && <circle cx={cx} cy={cy} r={18.5} fill={haloColor} />}
                  <circle
                    cx={cx}
                    cy={cy}
                    r={15}
                    fill={isWhite ? '#F8FAFC' : '#090D16'}
                    stroke={ringColor}
                    strokeWidth={2.6}
                  />
                  <text
                    x={cx}
                    y={cy + 0.5}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={isWhite ? '#0F172A' : '#F8FAFC'}
                    fontSize={15}
                    fontWeight={800}
                    fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                  >
                    {cl.value}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {/* Live Status / Guidance Banner */}
      {totalErrorCount > 0 ? (
        <p className="text-xs text-[#FB7185] text-center max-w-md px-3 py-1.5 rounded-xl bg-[#FB7185]/10 border border-[#FB7185]/25 inline-flex items-center gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>
            Đang có {totalErrorCount} điểm sai quy tắc (vòng đỏ: rẽ/đi thẳng sai, nhánh thừa hoặc vượt tổng).
          </span>
        </p>
      ) : evaluation.hasSplitLoops ? (
        <p className="text-xs text-[#FBBF24] text-center max-w-md px-3 py-1.5 rounded-xl bg-[#FBBF24]/10 border border-[#FBBF24]/25">
          Các manh mối đã khớp, nhưng bạn đang có nhiều vòng tách rời — hãy nối thành 1 vòng khép kín duy nhất.
        </p>
      ) : (
        <p className="text-xs text-slate-400 text-center max-w-md px-2">
          Kéo qua các điểm để vẽ nét, hoặc chạm cạnh để xoay vòng <strong className="text-slate-200">Nét → × → Trống</strong> (chuột phải để đánh ×).
        </p>
      )}

      {/* Help Modal */}
      {helpOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="shingoki-help-title"
          onClick={() => setHelpOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-[#162447] border border-slate-400/20 shadow-2xl p-5 sm:p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 id="shingoki-help-title" className="font-display text-lg font-extrabold text-white">
                Cách chơi Shingoki 5×5
              </h2>
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                className="w-9 h-9 rounded-xl hover:bg-white/10 text-slate-400 hover:text-white inline-flex items-center justify-center"
                aria-label="Đóng hướng dẫn"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-sm text-slate-300 leading-relaxed">
              <p>
                <strong className="text-white">Mục tiêu:</strong> Vẽ <strong className="text-white">1 vòng khép kín duy nhất</strong> dọc theo lưới đi qua tất cả vòng tròn (không rẽ nhánh, không tự cắt).
              </p>
              <div className="space-y-2 rounded-xl bg-[#0F1B35] p-3 border border-slate-400/15">
                <p>
                  <strong className="text-white">Vòng tròn Trắng (○):</strong> Đường phải <strong className="text-[#2DD4BF]">đi thẳng</strong> qua (không được rẽ tại đây).
                </p>
                <p>
                  <strong className="text-white">Vòng tròn Đen (●):</strong> Đường phải <strong className="text-[#FBBF24]">rẽ góc 90°</strong> tại đây (không được đi thẳng).
                </p>
                <p>
                  <strong className="text-white">Con số trong vòng tròn:</strong> Bằng <strong className="text-white">tổng độ dài 2 đoạn thẳng</strong> nối từ vòng tròn cho tới điểm rẽ kế tiếp ở cả hai phía.
                </p>
              </div>
              <p className="text-xs text-[#2DD4BF] bg-[#0F1B35] rounded-xl p-3 border border-[#2DD4BF]/20">
                <strong>Mẹo thao tác:</strong> Trên điện thoại hoặc máy tính, bạn có thể <strong>kéo ngón tay/chuột</strong> qua các giao điểm để nối dây nhanh, hoặc dùng chế độ <strong>Đánh ×</strong> để gạch bỏ những cạnh chắc chắn không đi qua.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setHelpOpen(false)}
              className="w-full min-h-[44px] rounded-xl bg-[#FBBF24] hover:bg-[#F59E0B] text-[#0A1224] font-display font-bold text-sm transition-colors"
            >
              Đã hiểu, chơi tiếp
            </button>
          </div>
        </div>
      )}
    </div>
  );
});
