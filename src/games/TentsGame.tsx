import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eraser,
  Info,
  RotateCcw,
  Undo2,
  X,
} from 'lucide-react';
import { computeDigest, mulberry32, seededShuffle } from '../utils/prng';
import { sound } from '../utils/sound';
import { loadRoundSnapshot, saveRoundResultSnapshot, saveRoundSnapshot } from '../utils/storage';
import type { GameComponentProps } from './gameProps';

const SIZE = 8;
const TOTAL_CELLS = SIZE * SIZE; // 64
const MAX_HISTORY = 140;

const DIRS4: readonly [number, number][] = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

const DIRS8: readonly [number, number][] = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0],
  [1, 1],
];

// Player cell mark for non-tree cells: 0 = empty, 1 = tent (⛺), 2 = grass/X mark (✕)
type CellMark = 0 | 1 | 2;
type InputMode = 'cycle' | 'tent' | 'grass' | 'erase';

export interface TentsPuzzle {
  trees: number[];
  treeSet: Set<number>;
  rowTargets: number[];
  colTargets: number[];
  treeCount: number;
  solutionTents: number[];
}

export interface TentsSnapshot {
  marks: CellMark[];
  moves: number;
  undosUsed: number;
}

const FALLBACK_TREES = [
  54, 38, 49, 12, 44, 32, 59, 7, 8, 6, 16, 35,
];
const FALLBACK_SOLUTION_TENTS = [
  0, 5, 11, 15, 17, 27, 30, 33, 43, 55, 57, 60,
];
const FALLBACK_ROW_TARGETS = [2, 2, 1, 2, 1, 1, 1, 2];
const FALLBACK_COL_TARGETS = [1, 3, 0, 3, 1, 1, 1, 2];

function hasPerfectMatching(trees: number[], tentSet: Set<number>): boolean {
  const tentList = Array.from(tentSet);
  if (trees.length !== tentList.length) return false;
  const adj: number[][] = trees.map((tIdx) => {
    const tr = Math.floor(tIdx / SIZE);
    const tc = tIdx % SIZE;
    const res: number[] = [];
    for (let j = 0; j < tentList.length; j += 1) {
      const pIdx = tentList[j];
      const pr = Math.floor(pIdx / SIZE);
      const pc = pIdx % SIZE;
      if (Math.abs(tr - pr) + Math.abs(tc - pc) === 1) {
        res.push(j);
      }
    }
    return res;
  });

  const matchTent = new Int16Array(tentList.length).fill(-1);
  function dfs(u: number, seen: Uint8Array): boolean {
    for (const v of adj[u]) {
      if (seen[v]) continue;
      seen[v] = 1;
      if (matchTent[v] === -1 || dfs(matchTent[v], seen)) {
        matchTent[v] = u;
        return true;
      }
    }
    return false;
  }

  for (let i = 0; i < trees.length; i += 1) {
    if (!dfs(i, new Uint8Array(tentList.length))) return false;
  }
  return true;
}

function countTentsSolutions(
  trees: number[],
  treeSet: Set<number>,
  rowTargets: number[],
  colTargets: number[],
  limit = 2,
): number {
  const isCandidate = new Uint8Array(TOTAL_CELLS);
  for (const tIdx of trees) {
    const tr = Math.floor(tIdx / SIZE);
    const tc = tIdx % SIZE;
    for (const [dr, dc] of DIRS4) {
      const nr = tr + dr;
      const nc = tc + dc;
      if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE) {
        const idx = nr * SIZE + nc;
        if (!treeSet.has(idx) && rowTargets[nr] > 0 && colTargets[nc] > 0) {
          isCandidate[idx] = 1;
        }
      }
    }
  }

  const rowCands: number[][] = Array.from({ length: SIZE }, () => []);
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      const idx = r * SIZE + c;
      if (isCandidate[idx]) rowCands[r].push(idx);
    }
  }

  let solutions = 0;
  const colRem = colTargets.slice();
  const blocked = new Uint8Array(TOTAL_CELLS);
  const placedTents: number[] = [];

  function solveRow(r: number): void {
    if (solutions >= limit) return;
    if (r === SIZE) {
      for (let c = 0; c < SIZE; c += 1) {
        if (colRem[c] !== 0) return;
      }
      if (hasPerfectMatching(trees, new Set(placedTents))) {
        solutions += 1;
      }
      return;
    }

    const need = rowTargets[r];
    if (need === 0) {
      solveRow(r + 1);
      return;
    }

    const cands = rowCands[r].filter((idx) => !blocked[idx] && colRem[idx % SIZE] > 0);
    if (cands.length < need) return;

    function pickInRow(start: number, left: number): void {
      if (solutions >= limit) return;
      if (left === 0) {
        solveRow(r + 1);
        return;
      }
      if (cands.length - start < left) return;

      for (let i = start; i <= cands.length - left; i += 1) {
        const idx = cands[i];
        const c = idx % SIZE;
        if (colRem[c] <= 0 || blocked[idx]) continue;

        const prev = placedTents[placedTents.length - 1];
        if (
          prev !== undefined &&
          Math.floor(prev / SIZE) === r &&
          Math.abs((prev % SIZE) - c) <= 1
        ) {
          continue;
        }

        colRem[c] -= 1;
        placedTents.push(idx);
        const newlyBlocked: number[] = [];
        for (const [dr, dc] of DIRS8) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr > r && nr < SIZE && nc >= 0 && nc < SIZE) {
            const bIdx = nr * SIZE + nc;
            if (!blocked[bIdx]) {
              blocked[bIdx] = 1;
              newlyBlocked.push(bIdx);
            }
          }
        }

        pickInRow(i + 1, left - 1);

        for (const bIdx of newlyBlocked) blocked[bIdx] = 0;
        placedTents.pop();
        colRem[c] += 1;
      }
    }

    pickInRow(0, need);
  }

  solveRow(0);
  return solutions;
}

function classifyMediumHuman(
  trees: number[],
  rowTargets: number[],
  colTargets: number[],
): { basicOnly: boolean; mediumSolvable: boolean } {
  const initState = (): Int8Array => {
    const s = new Int8Array(TOTAL_CELLS).fill(-1);
    for (const t of trees) s[t] = 0;
    const adjTree = new Uint8Array(TOTAL_CELLS);
    for (const t of trees) {
      const tr = Math.floor(t / SIZE);
      const tc = t % SIZE;
      for (const [dr, dc] of DIRS4) {
        const nr = tr + dr;
        const nc = tc + dc;
        if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE) {
          adjTree[nr * SIZE + nc] = 1;
        }
      }
    }
    for (let i = 0; i < TOTAL_CELLS; i += 1) {
      if (!adjTree[i]) s[i] = 0;
    }
    return s;
  };

  const placeTent = (s: Int8Array, idx: number): boolean => {
    if (s[idx] === 0) return false;
    s[idx] = 1;
    const r = Math.floor(idx / SIZE);
    const c = idx % SIZE;
    for (const [dr, dc] of DIRS8) {
      const nr = r + dr;
      const nc = c + dc;
      if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE) {
        const nIdx = nr * SIZE + nc;
        if (s[nIdx] === 1) return false;
        s[nIdx] = 0;
      }
    }
    return true;
  };

  const propagate = (s: Int8Array, useTreeAndCluster: boolean): boolean => {
    let changed = true;
    while (changed) {
      changed = false;
      for (let r = 0; r < SIZE; r += 1) {
        let tents = 0;
        const unk: number[] = [];
        for (let c = 0; c < SIZE; c += 1) {
          const v = s[r * SIZE + c];
          if (v === 1) tents += 1;
          else if (v === -1) unk.push(r * SIZE + c);
        }
        if (tents > rowTargets[r] || tents + unk.length < rowTargets[r]) return false;
        if (tents === rowTargets[r] && unk.length > 0) {
          for (const u of unk) s[u] = 0;
          changed = true;
        } else if (tents + unk.length === rowTargets[r] && unk.length > 0) {
          for (const u of unk) {
            if (!placeTent(s, u)) return false;
          }
          changed = true;
        }
      }

      for (let c = 0; c < SIZE; c += 1) {
        let tents = 0;
        const unk: number[] = [];
        for (let r = 0; r < SIZE; r += 1) {
          const v = s[r * SIZE + c];
          if (v === 1) tents += 1;
          else if (v === -1) unk.push(r * SIZE + c);
        }
        if (tents > colTargets[c] || tents + unk.length < colTargets[c]) return false;
        if (tents === colTargets[c] && unk.length > 0) {
          for (const u of unk) s[u] = 0;
          changed = true;
        } else if (tents + unk.length === colTargets[c] && unk.length > 0) {
          for (const u of unk) {
            if (!placeTent(s, u)) return false;
          }
          changed = true;
        }
      }

      if (useTreeAndCluster) {
        for (const trIdx of trees) {
          const tr = Math.floor(trIdx / SIZE);
          const tc = trIdx % SIZE;
          const nbs: number[] = [];
          let hasTent = false;
          for (const [dr, dc] of DIRS4) {
            const nr = tr + dr;
            const nc = tc + dc;
            if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE) {
              const idx = nr * SIZE + nc;
              if (s[idx] === 1) hasTent = true;
              else if (s[idx] === -1) nbs.push(idx);
            }
          }
          if (!hasTent && nbs.length === 0) return false;
          if (!hasTent && nbs.length === 1) {
            if (!placeTent(s, nbs[0])) return false;
            changed = true;
          }
        }
      }
    }
    return true;
  };

  const sBasic = initState();
  propagate(sBasic, false);
  let basicOnly = true;
  for (let i = 0; i < TOTAL_CELLS; i += 1) {
    if (sBasic[i] === -1) {
      basicOnly = false;
      break;
    }
  }

  const sMed = initState();
  if (!propagate(sMed, true)) return { basicOnly, mediumSolvable: false };

  let prog = true;
  while (prog) {
    prog = false;
    for (let i = 0; i < TOTAL_CELLS; i += 1) {
      if (sMed[i] !== -1) continue;
      const t1 = sMed.slice();
      const ok1 = placeTent(t1, i) && propagate(t1, true);
      const t0 = sMed.slice();
      t0[i] = 0;
      const ok0 = propagate(t0, true);
      if (!ok1 && !ok0) return { basicOnly, mediumSolvable: false };
      if (ok1 && !ok0) {
        if (!placeTent(sMed, i) || !propagate(sMed, true)) {
          return { basicOnly, mediumSolvable: false };
        }
        prog = true;
      } else if (ok0 && !ok1) {
        sMed[i] = 0;
        if (!propagate(sMed, true)) return { basicOnly, mediumSolvable: false };
        prog = true;
      }
    }
  }

  const allTents = new Set<number>();
  for (let i = 0; i < TOTAL_CELLS; i += 1) {
    if (sMed[i] === -1) return { basicOnly, mediumSolvable: false };
    if (sMed[i] === 1) allTents.add(i);
  }
  return {
    basicOnly,
    mediumSolvable: hasPerfectMatching(trees, allTents),
  };
}

export function generateTentsMedium(seed: number): TentsPuzzle {
  const allIndices = Array.from({ length: TOTAL_CELLS }, (_, i) => i);

  for (let pass = 0; pass < 2; pass += 1) {
    const requireNonTrivial = pass === 0;
    for (let attempt = 0; attempt < 180; attempt += 1) {
      const rng = mulberry32((seed + attempt * 7919 + pass * 104729) >>> 0);
      const targetCount = 12 + (attempt % 2); // 12 or 13 pairs for balanced 8x8 Medium
      const cells = seededShuffle(allIndices, rng);
      const tents: number[] = [];
      const blocked = new Uint8Array(TOTAL_CELLS);

      for (const idx of cells) {
        if (tents.length >= targetCount) break;
        if (blocked[idx]) continue;
        tents.push(idx);
        const r = Math.floor(idx / SIZE);
        const c = idx % SIZE;
        blocked[idx] = 1;
        for (const [dr, dc] of DIRS8) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE) {
            blocked[nr * SIZE + nc] = 1;
          }
        }
      }
      if (tents.length < targetCount) continue;

      const tentSet = new Set(tents);
      const treeSet = new Set<number>();
      const trees: number[] = [];
      let ok = true;

      for (const tIdx of tents) {
        const r = Math.floor(tIdx / SIZE);
        const c = tIdx % SIZE;
        const nbs = seededShuffle(DIRS4, rng)
          .map(([dr, dc]) => [r + dr, c + dc])
          .filter(([nr, nc]) => nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE)
          .map(([nr, nc]) => nr * SIZE + nc)
          .filter((nIdx) => !tentSet.has(nIdx) && !treeSet.has(nIdx));
        if (nbs.length === 0) {
          ok = false;
          break;
        }
        treeSet.add(nbs[0]);
        trees.push(nbs[0]);
      }
      if (!ok) continue;

      const rowTargets = new Array<number>(SIZE).fill(0);
      const colTargets = new Array<number>(SIZE).fill(0);
      for (const t of tents) {
        rowTargets[Math.floor(t / SIZE)] += 1;
        colTargets[t % SIZE] += 1;
      }

      if (countTentsSolutions(trees, treeSet, rowTargets, colTargets, 2) !== 1) continue;

      const cls = classifyMediumHuman(trees, rowTargets, colTargets);
      if (!cls.mediumSolvable) continue;
      if (requireNonTrivial && cls.basicOnly) continue;

      return {
        trees,
        treeSet,
        rowTargets,
        colTargets,
        treeCount: trees.length,
        solutionTents: tents.slice(),
      };
    }
  }

  return {
    trees: FALLBACK_TREES.slice(),
    treeSet: new Set(FALLBACK_TREES),
    rowTargets: FALLBACK_ROW_TARGETS.slice(),
    colTargets: FALLBACK_COL_TARGETS.slice(),
    treeCount: FALLBACK_TREES.length,
    solutionTents: FALLBACK_SOLUTION_TENTS.slice(),
  };
}

export const TentsGame = memo(function TentsGame({
  seed,
  snapshotKey,
  disabled = false,
  onMetrics,
  onFinish,
  onToast,
}: GameComponentProps) {
  const puzzle = useMemo(() => generateTentsMedium(seed), [seed]);
  const { trees, treeSet, rowTargets, colTargets, treeCount } = puzzle;

  const [state, setState] = useState<TentsSnapshot>(() => {
    const saved = loadRoundSnapshot<TentsSnapshot>(snapshotKey);
    if (
      saved &&
      Array.isArray(saved.marks) &&
      saved.marks.length === TOTAL_CELLS &&
      typeof saved.moves === 'number'
    ) {
      const marks: CellMark[] = saved.marks.map((v, idx) =>
        treeSet.has(idx) ? 0 : v === 1 || v === 2 ? v : 0,
      );
      return {
        marks,
        moves: saved.moves,
        undosUsed: typeof saved.undosUsed === 'number' ? saved.undosUsed : 0,
      };
    }
    return {
      marks: new Array<CellMark>(TOTAL_CELLS).fill(0),
      moves: 0,
      undosUsed: 0,
    };
  });

  const [history, setHistory] = useState<CellMark[][]>([]);
  const [inputMode, setInputMode] = useState<InputMode>('tent');
  const [infoOpen, setInfoOpen] = useState(false);
  const finishedRef = useRef(false);

  // Close Info dialog with Escape
  useEffect(() => {
    if (!infoOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setInfoOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [infoOpen]);

  const analysis = useMemo(() => {
    const rowCounts = new Array<number>(SIZE).fill(0);
    const colCounts = new Array<number>(SIZE).fill(0);
    const tentSet = new Set<number>();

    for (let i = 0; i < TOTAL_CELLS; i += 1) {
      if (!treeSet.has(i) && state.marks[i] === 1) {
        tentSet.add(i);
        rowCounts[Math.floor(i / SIZE)] += 1;
        colCounts[i % SIZE] += 1;
      }
    }

    const touchingTents = new Set<number>();
    for (const idx of tentSet) {
      const r = Math.floor(idx / SIZE);
      const c = idx % SIZE;
      for (const [dr, dc] of DIRS8) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE) {
          const nb = nr * SIZE + nc;
          if (tentSet.has(nb)) {
            touchingTents.add(idx);
            touchingTents.add(nb);
          }
        }
      }
    }

    const rowOver = rowCounts.some((cnt, r) => cnt > rowTargets[r]);
    const colOver = colCounts.some((cnt, c) => cnt > colTargets[c]);
    const rowsExact = rowCounts.every((cnt, r) => cnt === rowTargets[r]);
    const colsExact = colCounts.every((cnt, c) => cnt === colTargets[c]);

    const matchingValid =
      tentSet.size === treeCount &&
      touchingTents.size === 0 &&
      rowsExact &&
      colsExact &&
      hasPerfectMatching(trees, tentSet);

    const matchingMismatch =
      tentSet.size === treeCount &&
      touchingTents.size === 0 &&
      rowsExact &&
      colsExact &&
      !matchingValid;

    return {
      tentCount: tentSet.size,
      rowCounts,
      colCounts,
      touchingTents,
      rowOver,
      colOver,
      matchingMismatch,
      isSolved: matchingValid,
    };
  }, [state.marks, treeSet, trees, treeCount, rowTargets, colTargets]);

  useEffect(() => {
    saveRoundSnapshot(snapshotKey, state);
    const pct =
      treeCount > 0 ? Math.round((Math.min(analysis.tentCount, treeCount) / treeCount) * 100) : 100;
    onMetrics({
      progress: analysis.isSolved ? 100 : Math.min(99, pct),
      moves: state.moves,
      hudLabel: `Lều: ${analysis.tentCount}/${treeCount}`,
    });

    if (analysis.isSolved && !finishedRef.current) {
      finishedRef.current = true;
      saveRoundResultSnapshot(snapshotKey, state);
      sound.playFinish();
      const tentIndices = state.marks
        .map((m, idx) => (m === 1 ? idx : -1))
        .filter((x) => x >= 0)
        .join(',');
      const digest = computeDigest(['tents', seed, tentIndices, state.moves]);
      onFinish({
        gameType: 'tents',
        seed,
        moves: Math.max(state.moves, treeCount),
        completedUnits: treeCount,
        digest,
        meta: {
          undosUsed: state.undosUsed,
        },
      });
    }
  }, [
    state,
    snapshotKey,
    treeCount,
    analysis.tentCount,
    analysis.isSolved,
    onMetrics,
    onFinish,
    seed,
  ]);

  const applyMark = useCallback(
    (idx: number, nextMark: CellMark) => {
      if (disabled || analysis.isSolved || treeSet.has(idx)) return;
      if (state.marks[idx] === nextMark) return;
      sound.playClick();
      setState((prev) => {
        if (prev.marks[idx] === nextMark) return prev;
        setHistory((h) => [...h.slice(-(MAX_HISTORY - 1)), prev.marks.slice()]);
        const nextMarks = prev.marks.slice();
        nextMarks[idx] = nextMark;
        return {
          ...prev,
          marks: nextMarks,
          moves: prev.moves + 1,
        };
      });
    },
    [disabled, analysis.isSolved, treeSet, state.marks],
  );

  const handleCellClick = useCallback(
    (idx: number) => {
      if (disabled || analysis.isSolved) return;
      if (treeSet.has(idx)) {
        sound.playError();
        onToast?.('Ô này có cây cố định — đặt lều ở ô kề ngang/dọc!', 'info');
        return;
      }
      const cur = state.marks[idx];
      let next: CellMark;
      if (inputMode === 'cycle') {
        next = cur === 0 ? 1 : cur === 1 ? 2 : 0;
      } else if (inputMode === 'tent') {
        next = cur === 1 ? 0 : 1;
      } else if (inputMode === 'grass') {
        next = cur === 2 ? 0 : 2;
      } else {
        next = 0;
      }
      applyMark(idx, next);
    },
    [disabled, analysis.isSolved, treeSet, state.marks, inputMode, applyMark, onToast],
  );

  const handleCellRightClick = useCallback(
    (e: React.MouseEvent, idx: number) => {
      e.preventDefault();
      if (disabled || analysis.isSolved || treeSet.has(idx)) return;
      const cur = state.marks[idx];
      applyMark(idx, cur === 2 ? 0 : 2);
    },
    [disabled, analysis.isSolved, treeSet, state.marks, applyMark],
  );

  // Clicking a satisfied row/column clue marks remaining empty cells in that line as grass (✕)
  const handleFillRowGrass = useCallback(
    (r: number) => {
      if (disabled || analysis.isSolved) return;
      if (analysis.rowCounts[r] !== rowTargets[r]) return;
      const emptyInRow: number[] = [];
      for (let c = 0; c < SIZE; c += 1) {
        const idx = r * SIZE + c;
        if (!treeSet.has(idx) && state.marks[idx] === 0) emptyInRow.push(idx);
      }
      if (emptyInRow.length === 0) return;
      sound.playSelect();
      setState((prev) => {
        setHistory((h) => [...h.slice(-(MAX_HISTORY - 1)), prev.marks.slice()]);
        const nextMarks = prev.marks.slice();
        for (const idx of emptyInRow) nextMarks[idx] = 2;
        return {
          ...prev,
          marks: nextMarks,
          moves: prev.moves + 1,
        };
      });
    },
    [disabled, analysis.isSolved, analysis.rowCounts, rowTargets, treeSet, state.marks],
  );

  const handleFillColGrass = useCallback(
    (c: number) => {
      if (disabled || analysis.isSolved) return;
      if (analysis.colCounts[c] !== colTargets[c]) return;
      const emptyInCol: number[] = [];
      for (let r = 0; r < SIZE; r += 1) {
        const idx = r * SIZE + c;
        if (!treeSet.has(idx) && state.marks[idx] === 0) emptyInCol.push(idx);
      }
      if (emptyInCol.length === 0) return;
      sound.playSelect();
      setState((prev) => {
        setHistory((h) => [...h.slice(-(MAX_HISTORY - 1)), prev.marks.slice()]);
        const nextMarks = prev.marks.slice();
        for (const idx of emptyInCol) nextMarks[idx] = 2;
        return {
          ...prev,
          marks: nextMarks,
          moves: prev.moves + 1,
        };
      });
    },
    [disabled, analysis.isSolved, analysis.colCounts, colTargets, treeSet, state.marks],
  );

  const handleUndo = useCallback(() => {
    if (disabled || analysis.isSolved || history.length === 0) return;
    const prevMarks = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setState((prev) => ({
      ...prev,
      marks: prevMarks,
      undosUsed: prev.undosUsed + 1,
    }));
    sound.playClick();
  }, [disabled, analysis.isSolved, history]);

  const handleReset = useCallback(() => {
    if (disabled || analysis.isSolved) return;
    if (state.marks.every((m) => m === 0)) return;
    setHistory((h) => [...h.slice(-(MAX_HISTORY - 1)), state.marks.slice()]);
    setState((prev) => ({
      ...prev,
      marks: new Array<CellMark>(TOTAL_CELLS).fill(0),
      moves: prev.moves + 1,
    }));
    sound.playClick();
  }, [disabled, analysis.isSolved, state.marks]);

  return (
    <div className="w-full max-w-2xl flex flex-col items-center gap-3 sm:gap-4">
      {/* Compact Header Strip with Info Button */}
      <div className="w-full rounded-2xl bg-[#14223F]/90 border border-slate-400/20 px-3.5 py-2.5 sm:px-4 sm:py-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-lg shrink-0" aria-hidden="true">
            ⛺
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-display text-sm sm:text-base font-bold text-white">
                Cắm lều 8×8 · Trung bình
              </span>
              <span className="px-2 py-0.5 rounded-lg bg-emerald-500/15 border border-emerald-400/30 text-[11px] font-mono tabular-nums text-emerald-200">
                Lều: {analysis.tentCount}/{treeCount}
              </span>
              <span className="text-xs text-slate-400 font-mono tabular-nums">
                Bước: <strong className="text-amber-300">{state.moves}</strong>
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            sound.playClick();
            setInfoOpen(true);
          }}
          className="min-h-[38px] px-3 rounded-xl bg-[#1B2F56] hover:bg-[#233B6B] border border-sky-400/35 text-xs sm:text-sm font-bold text-sky-200 inline-flex items-center gap-1.5 transition-colors shrink-0"
          aria-label="Xem luật chơi và hướng dẫn"
        >
          <Info className="w-4 h-4 shrink-0" />
          <span>Luật &amp; Cách chơi</span>
        </button>
      </div>

      {/* Live Conflict / Completion Pills (only when active) */}
      {(analysis.touchingTents.size > 0 ||
        analysis.rowOver ||
        analysis.colOver ||
        analysis.matchingMismatch ||
        analysis.isSolved) && (
        <div className="w-full flex flex-wrap items-center justify-center gap-2 text-xs font-semibold">
          {analysis.touchingTents.size > 0 && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-rose-500/20 border border-rose-400/50 text-rose-200">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>Có lều đang chạm nhau (kể cả chéo)!</span>
            </div>
          )}
          {(analysis.rowOver || analysis.colOver) && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-rose-500/20 border border-rose-400/50 text-rose-200">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>Có hàng hoặc cột vượt quá số lều quy định!</span>
            </div>
          )}
          {analysis.matchingMismatch && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-amber-500/20 border border-amber-400/50 text-amber-200">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>Số lều đã đủ nhưng chưa ghép 1–1 đúng từng cây!</span>
            </div>
          )}
          {analysis.isSolved && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-emerald-500/25 border border-emerald-400/60 text-emerald-200">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>Hoàn thành hợp lệ!</span>
            </div>
          )}
        </div>
      )}

      {/* 8x8 Tents Board: Unboxed Clue Headers + Tight Eye-Friendly Grid */}
      <div className="w-full max-w-[430px] sm:max-w-[470px] rounded-2xl bg-[#121B2E] border border-slate-500/20 p-3 sm:p-4 shadow-2xl">
        <div
          className="grid grid-cols-[26px_1fr] sm:grid-cols-[32px_1fr] grid-rows-[26px_1fr] sm:grid-rows-[32px_1fr] gap-1.5 items-stretch"
          role="grid"
          aria-label="Bảng Cắm lều 8×8"
        >
          {/* Top-left corner info shortcut */}
          <button
            type="button"
            onClick={() => {
              sound.playClick();
              setInfoOpen(true);
            }}
            aria-label="Mở hướng dẫn luật chơi"
            title="Xem luật chơi"
            className="rounded-md hover:bg-white/10 flex items-center justify-center text-slate-400 hover:text-sky-300 transition-colors"
          >
            <Info className="w-4 h-4" />
          </button>

          {/* Column target numbers */}
          <div className="grid grid-cols-8 gap-[1px] px-[3px]">
            {colTargets.map((target, c) => {
              const cur = analysis.colCounts[c];
              const isOver = cur > target;
              const isExact = cur === target;
              return (
                <button
                  key={`col-${c}`}
                  type="button"
                  onClick={() => handleFillColGrass(c)}
                  title={
                    isExact
                      ? 'Đã đủ số lều — bấm để bôi cỏ xanh các ô trống còn lại của cột'
                      : `Cột ${c + 1}: ${cur}/${target} lều`
                  }
                  className={`font-mono tabular-nums text-sm sm:text-base font-extrabold flex items-center justify-center rounded transition-colors ${
                    isOver
                      ? 'text-rose-400'
                      : isExact
                        ? 'text-slate-500 hover:text-emerald-300 cursor-pointer'
                        : 'text-slate-200 cursor-default'
                  }`}
                >
                  {target}
                </button>
              );
            })}
          </div>

          {/* Row target numbers */}
          <div className="grid grid-rows-8 gap-[1px] py-[3px]">
            {rowTargets.map((rTarget, r) => {
              const rCur = analysis.rowCounts[r];
              const rOver = rCur > rTarget;
              const rExact = rCur === rTarget;
              return (
                <button
                  key={`row-${r}`}
                  type="button"
                  onClick={() => handleFillRowGrass(r)}
                  title={
                    rExact
                      ? 'Đã đủ số lều — bấm để bôi cỏ xanh các ô trống còn lại của hàng'
                      : `Hàng ${r + 1}: ${rCur}/${rTarget} lều`
                  }
                  className={`font-mono tabular-nums text-sm sm:text-base font-extrabold flex items-center justify-center rounded transition-colors ${
                    rOver
                      ? 'text-rose-400'
                      : rExact
                        ? 'text-slate-500 hover:text-emerald-300 cursor-pointer'
                        : 'text-slate-200 cursor-default'
                  }`}
                >
                  {rTarget}
                </button>
              );
            })}
          </div>

          {/* Crisp double-bordered 8x8 Square Grid */}
          <div className="aspect-square w-full border-2 border-[#364663] bg-[#121B2E] p-[2px]">
            <div className="w-full h-full grid grid-cols-8 grid-rows-8 gap-[1px] bg-[#1C263B] border border-[#1C263B]">
              {Array.from({ length: TOTAL_CELLS }, (_, idx) => {
                const r = Math.floor(idx / SIZE);
                const c = idx % SIZE;
                const isTree = treeSet.has(idx);
                const mark = state.marks[idx];
                const isTouching = analysis.touchingTents.has(idx);

                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={disabled || analysis.isSolved}
                    onClick={() => handleCellClick(idx)}
                    onContextMenu={(e) => handleCellRightClick(e, idx)}
                    aria-label={`Hàng ${r + 1} cột ${c + 1}: ${
                      isTree ? 'Cây' : mark === 1 ? 'Lều' : mark === 2 ? 'Cỏ xanh' : 'Trống'
                    }`}
                    className={`min-w-0 min-h-0 aspect-square flex items-center justify-center relative select-none overflow-hidden transition-colors ${
                      isTouching
                        ? 'bg-[#7F2D36] ring-2 ring-inset ring-rose-400 cursor-pointer'
                        : isTree
                          ? 'bg-[#386347] cursor-default'
                          : mark === 1
                            ? 'bg-[#386347] hover:bg-[#417252] cursor-pointer'
                            : mark === 2
                              ? 'bg-[#386347] hover:bg-[#417252] cursor-pointer'
                              : 'bg-[#615A50] hover:bg-[#6D655A] cursor-pointer'
                    }`}
                  >
                    {isTree && (
                      <span className="text-lg sm:text-2xl leading-none drop-shadow-xs" aria-hidden="true">
                        🌳
                      </span>
                    )}

                    {!isTree && mark === 1 && (
                      <span
                        className="text-lg sm:text-2xl leading-none drop-shadow-xs"
                        aria-hidden="true"
                      >
                        ⛺
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Controls */}
      <div className="w-full max-w-[470px] flex flex-col gap-2">
        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#0D1830] border border-slate-500/25">
          <button
            type="button"
            onClick={() => setInputMode('tent')}
            className={`min-h-[40px] px-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
              inputMode === 'tent'
                ? 'bg-amber-400 text-slate-950'
                : 'text-slate-300 hover:bg-white/5'
            }`}
          >
            <span aria-hidden="true">⛺</span>
            <span>Lều (Chuột trái)</span>
          </button>
          <button
            type="button"
            onClick={() => setInputMode('grass')}
            className={`min-h-[40px] px-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
              inputMode === 'grass'
                ? 'bg-[#386347] text-emerald-50 border border-emerald-400/50'
                : 'text-slate-300 hover:bg-white/5'
            }`}
          >
            <span className="w-3 h-3 rounded-sm bg-[#386347] border border-emerald-300/60 shrink-0" />
            <span>Cỏ (Chuột phải)</span>
          </button>
          <button
            type="button"
            onClick={() => setInputMode('erase')}
            className={`min-h-[40px] px-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1 transition-colors ${
              inputMode === 'erase'
                ? 'bg-rose-500/30 text-rose-100 border border-rose-400/50'
                : 'text-slate-300 hover:bg-white/5'
            }`}
          >
            <Eraser className="w-3.5 h-3.5 shrink-0" />
            <span>Xóa</span>
          </button>
        </div>

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleUndo}
            disabled={disabled || analysis.isSolved || history.length === 0}
            className="flex-1 min-h-[42px] px-3 rounded-xl bg-[#14223F] hover:bg-[#1B2D52] disabled:opacity-40 border border-slate-400/20 text-xs sm:text-sm font-bold text-slate-200 inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <Undo2 className="w-4 h-4 shrink-0" />
            <span>Hoàn tác</span>
          </button>

          <button
            type="button"
            onClick={handleReset}
            disabled={disabled || analysis.isSolved || state.marks.every((m) => m === 0)}
            className="flex-1 min-h-[42px] px-3 rounded-xl bg-[#14223F] hover:bg-[#1B2D52] disabled:opacity-40 border border-slate-400/20 text-xs sm:text-sm font-bold text-slate-200 inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <RotateCcw className="w-4 h-4 shrink-0" />
            <span>Xóa bảng</span>
          </button>
        </div>
      </div>

      {/* Rules & How-to-Play Info Dialog */}
      {infoOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="tents-info-title"
          onClick={() => setInfoOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[#101C36] border border-slate-400/25 shadow-2xl p-5 space-y-4 text-left"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="text-2xl" aria-hidden="true">
                  ⛺
                </span>
                <div>
                  <h2 id="tents-info-title" className="font-display text-lg font-extrabold text-white">
                    Luật &amp; Cách chơi Cắm Lều 8×8
                  </h2>
                  <p className="text-xs text-emerald-300 font-semibold">Chế độ: Trung bình</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInfoOpen(false)}
                aria-label="Đóng hướng dẫn"
                className="w-9 h-9 rounded-xl bg-white/5 hover:bg-white/15 text-slate-300 hover:text-white inline-flex items-center justify-center transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-sm text-slate-200 leading-relaxed">
              <div className="rounded-xl bg-[#162647] border border-slate-500/20 p-3 space-y-2">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                  3 Quy tắc bắt buộc
                </h3>
                <ul className="space-y-1.5 text-xs sm:text-sm text-slate-200">
                  <li>
                    <strong className="text-white">1. Mỗi cây 1 lều (1–1):</strong> Mỗi cây{' '}
                    <span aria-hidden="true">🌳</span> ghép cặp với đúng <strong>1 chiếc lều</strong>{' '}
                    <span aria-hidden="true">⛺</span> nằm kề theo chiều{' '}
                    <strong>ngang hoặc dọc</strong> (không tính chéo).
                  </li>
                  <li>
                    <strong className="text-white">2. Lều không chạm nhau:</strong> Không có 2 lều
                    nào được đứng sát nhau, kể cả <strong>đường chéo</strong> (8 ô xung quanh mỗi
                    lều đều phải trống lều).
                  </li>
                  <li>
                    <strong className="text-white">3. Đủ số hàng &amp; cột:</strong> Các số ở đầu
                    mỗi hàng và cột cho biết chính xác số lều cần đặt trên hàng/cột đó.
                  </li>
                </ul>
              </div>

              <div className="rounded-xl bg-[#162647] border border-slate-500/20 p-3 space-y-1.5">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-emerald-300">
                  Cách thao tác nhanh
                </h3>
                <ul className="space-y-1 text-xs sm:text-sm text-slate-300">
                  <li>
                    • <strong className="text-white">Chuột trái</strong> để đặt hoặc bỏ{' '}
                    <strong className="text-white">⛺ Lều</strong> (trên điện thoại có thể chuyển
                    nhanh chế độ Lều / Cỏ / Xóa ở thanh bên dưới).
                  </li>
                  <li>
                    • <strong className="text-white">Chuột phải</strong> để bôi hoặc bỏ nền{' '}
                    <strong className="text-emerald-300">cỏ xanh</strong> (đánh dấu ô chắc chắn
                    không có lều).
                  </li>
                  <li>
                    • Khi một hàng/cột đã đủ số lều (số mờ đi), bấm trực tiếp vào{' '}
                    <strong className="text-emerald-300">số đầu hàng/cột</strong> để tự bôi cỏ xanh
                    vào các ô trống còn lại.
                  </li>
                </ul>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setInfoOpen(false)}
              className="w-full min-h-[44px] rounded-xl bg-[#22C55E] hover:bg-[#16A34A] text-[#052E16] font-extrabold text-sm transition-colors"
            >
              Đã hiểu, vào chơi!
            </button>
          </div>
        </div>
      )}
    </div>
  );
});
