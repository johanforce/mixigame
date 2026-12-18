import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Eraser, RotateCcw, Undo2, AlertTriangle } from 'lucide-react';
import { computeDigest, mulberry32, seededShuffle } from '../utils/prng';
import { sound } from '../utils/sound';
import { loadRoundSnapshot, saveRoundResultSnapshot, saveRoundSnapshot } from '../utils/storage';
import type { GameComponentProps } from './gameProps';

const SIZE = 6;
const TOTAL_CELLS = SIZE * SIZE; // 36
const MAX_HISTORY = 120;

// Cell values: -1 = empty, 0 = Dương (Trắng ○), 1 = Âm (Đen ●)
type CellValue = -1 | 0 | 1;
type InputMode = 'cycle' | 'white' | 'black' | 'erase';

export interface YinYangPuzzle {
  clues: CellValue[];
  solution: (0 | 1)[];
  clueCount: number;
}

export interface YinYangSnapshot {
  cells: CellValue[];
  moves: number;
  undosUsed: number;
}

interface HistoryEntry {
  cells: CellValue[];
}

const FALLBACK_SOLUTION: (0 | 1)[] = [
  0, 0, 1, 1, 1, 0,
  0, 1, 1, 0, 1, 0,
  0, 1, 0, 0, 1, 0,
  0, 1, 0, 1, 1, 0,
  0, 0, 0, 1, 0, 0,
  1, 1, 1, 1, 0, 0,
];

const FALLBACK_CLUES: CellValue[] = [
  0, -1, -1, -1, -1, 0,
  -1, 1, -1, 0, -1, -1,
  -1, -1, -1, -1, 1, -1,
  -1, -1, -1, 1, -1, -1,
  -1, 0, -1, -1, -1, -1,
  1, -1, -1, 1, -1, 0,
];

function has2x2OrCheckerAround(board: CellValue[], idx: number): boolean {
  const v = board[idx];
  if (v === -1) return false;
  const r = Math.floor(idx / SIZE);
  const c = idx % SIZE;
  for (let dr = -1; dr <= 0; dr += 1) {
    const tr = r + dr;
    if (tr < 0 || tr + 1 >= SIZE) continue;
    for (let dc = -1; dc <= 0; dc += 1) {
      const tc = c + dc;
      if (tc < 0 || tc + 1 >= SIZE) continue;
      const a = board[tr * SIZE + tc];
      const b = board[tr * SIZE + tc + 1];
      const d = board[(tr + 1) * SIZE + tc];
      const e = board[(tr + 1) * SIZE + tc + 1];
      if (a === v && b === v && d === v && e === v) {
        return true;
      }
      // Topological rule: a valid Yin-Yang grid can never form a 2x2 diagonal checkerboard
      if (a !== -1 && b !== -1 && d !== -1 && e !== -1 && a === e && b === d && a !== b) {
        return true;
      }
    }
  }
  return false;
}

function find2x2Violations(board: CellValue[]): Set<number> {
  const bad = new Set<number>();
  for (let r = 0; r < SIZE - 1; r += 1) {
    for (let c = 0; c < SIZE - 1; c += 1) {
      const i0 = r * SIZE + c;
      const i1 = i0 + 1;
      const i2 = i0 + SIZE;
      const i3 = i2 + 1;
      const v = board[i0];
      if (v !== -1 && board[i1] === v && board[i2] === v && board[i3] === v) {
        bad.add(i0);
        bad.add(i1);
        bad.add(i2);
        bad.add(i3);
      }
    }
  }
  return bad;
}

/**
 * Checks whether all placed cells of `color` can connect to one another
 * through `color` or empty (-1) cells.
 */
function canConnectColor(board: CellValue[], color: 0 | 1): boolean {
  let totalOfColor = 0;
  let start = -1;
  for (let i = 0; i < TOTAL_CELLS; i += 1) {
    if (board[i] === color) {
      totalOfColor += 1;
      if (start === -1) start = i;
    }
  }
  if (totalOfColor <= 1) return true;

  const visited = new Uint8Array(TOTAL_CELLS);
  const queue = new Int8Array(TOTAL_CELLS);
  let head = 0;
  let tail = 0;
  queue[tail++] = start;
  visited[start] = 1;
  let seenColor = 1;

  while (head < tail) {
    const cur = queue[head++];
    const r = Math.floor(cur / SIZE);
    const c = cur % SIZE;

    const neighbors = [
      r > 0 ? cur - SIZE : -1,
      r + 1 < SIZE ? cur + SIZE : -1,
      c > 0 ? cur - 1 : -1,
      c + 1 < SIZE ? cur + 1 : -1,
    ];
    for (let k = 0; k < 4; k += 1) {
      const nb = neighbors[k];
      if (nb === -1 || visited[nb]) continue;
      if (board[nb] === 1 - color) continue;
      visited[nb] = 1;
      if (board[nb] === color) seenColor += 1;
      queue[tail++] = nb;
    }
  }

  return seenColor === totalOfColor;
}

function countComponents(board: CellValue[], color: 0 | 1): number {
  const visited = new Uint8Array(TOTAL_CELLS);
  const queue = new Int8Array(TOTAL_CELLS);
  let components = 0;

  for (let i = 0; i < TOTAL_CELLS; i += 1) {
    if (board[i] !== color || visited[i]) continue;
    components += 1;
    let head = 0;
    let tail = 0;
    queue[tail++] = i;
    visited[i] = 1;
    while (head < tail) {
      const cur = queue[head++];
      const r = Math.floor(cur / SIZE);
      const c = cur % SIZE;
      if (r > 0 && !visited[cur - SIZE] && board[cur - SIZE] === color) {
        visited[cur - SIZE] = 1;
        queue[tail++] = cur - SIZE;
      }
      if (r + 1 < SIZE && !visited[cur + SIZE] && board[cur + SIZE] === color) {
        visited[cur + SIZE] = 1;
        queue[tail++] = cur + SIZE;
      }
      if (c > 0 && !visited[cur - 1] && board[cur - 1] === color) {
        visited[cur - 1] = 1;
        queue[tail++] = cur - 1;
      }
      if (c + 1 < SIZE && !visited[cur + 1] && board[cur + 1] === color) {
        visited[cur + 1] = 1;
        queue[tail++] = cur + 1;
      }
    }
  }
  return components;
}

function isPlacementLocallyValid(board: CellValue[], idx: number, color: 0 | 1): boolean {
  const prev = board[idx];
  board[idx] = color;
  const ok =
    !has2x2OrCheckerAround(board, idx) &&
    canConnectColor(board, 0) &&
    canConnectColor(board, 1);
  board[idx] = prev;
  return ok;
}

function generateFullYinYangBoard(rng: () => number): (0 | 1)[] | null {
  const board = new Array<CellValue>(TOTAL_CELLS).fill(-1);
  let steps = 0;
  const maxSteps = 25000;

  function dfs(idx: number): boolean {
    if (steps >= maxSteps) return false;
    steps += 1;
    if (idx === TOTAL_CELLS) {
      let whites = 0;
      for (let i = 0; i < TOTAL_CELLS; i += 1) {
        if (board[i] === 0) whites += 1;
      }
      if (whites < 14 || whites > 22) return false;
      return countComponents(board, 0) === 1 && countComponents(board, 1) === 1;
    }

    const firstColor: 0 | 1 = rng() < 0.5 ? 0 : 1;
    const order: [0 | 1, 0 | 1] = [firstColor, firstColor === 0 ? 1 : 0];

    for (let k = 0; k < 2; k += 1) {
      const col = order[k];
      if (isPlacementLocallyValid(board, idx, col)) {
        board[idx] = col;
        if (dfs(idx + 1)) return true;
        board[idx] = -1;
      }
    }
    return false;
  }

  if (dfs(0)) {
    return board as (0 | 1)[];
  }
  return null;
}

function propagateBasic(work: CellValue[]): boolean {
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < TOTAL_CELLS; i += 1) {
      if (work[i] !== -1) continue;
      const can0 = isPlacementLocallyValid(work, i, 0);
      const can1 = isPlacementLocallyValid(work, i, 1);
      if (!can0 && !can1) return false;
      if (can0 && !can1) {
        work[i] = 0;
        changed = true;
      } else if (can1 && !can0) {
        work[i] = 1;
        changed = true;
      }
    }
  }
  return true;
}

/**
 * Medium human-deducible solver:
 * Combines basic local rules (no 2x2 monochrome, no 2x2 checkerboard, connectivity)
 * with 1-step hypothesis contradiction checks so puzzles require genuine thinking
 * without needing blind guessing.
 */
function solveMediumYinYang(initial: CellValue[]): boolean {
  const work = initial.slice() as CellValue[];
  if (!propagateBasic(work)) return false;

  let progress = true;
  while (progress) {
    progress = false;
    for (let i = 0; i < TOTAL_CELLS; i += 1) {
      if (work[i] !== -1) continue;
      const try0 = work.slice() as CellValue[];
      try0[i] = 0;
      const ok0 =
        !has2x2OrCheckerAround(try0, i) &&
        canConnectColor(try0, 0) &&
        canConnectColor(try0, 1) &&
        propagateBasic(try0);

      const try1 = work.slice() as CellValue[];
      try1[i] = 1;
      const ok1 =
        !has2x2OrCheckerAround(try1, i) &&
        canConnectColor(try1, 0) &&
        canConnectColor(try1, 1) &&
        propagateBasic(try1);

      if (!ok0 && !ok1) return false;
      if (ok0 && !ok1) {
        work[i] = 0;
        if (!propagateBasic(work)) return false;
        progress = true;
      } else if (ok1 && !ok0) {
        work[i] = 1;
        if (!propagateBasic(work)) return false;
        progress = true;
      }
    }
  }

  for (let i = 0; i < TOTAL_CELLS; i += 1) {
    if (work[i] === -1) return false;
  }
  return (
    find2x2Violations(work).size === 0 &&
    countComponents(work, 0) === 1 &&
    countComponents(work, 1) === 1
  );
}

export function generateYinYangMedium(seed: number): YinYangPuzzle {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const rng = mulberry32((seed + attempt * 7919) >>> 0);
    const solution = generateFullYinYangBoard(rng);
    if (!solution) continue;

    const clues: CellValue[] = solution.slice();
    const indices = seededShuffle(
      Array.from({ length: TOTAL_CELLS }, (_, i) => i),
      rng,
    );
    const targetClues = 8 + Math.floor(rng() * 3); // 8..10 clues for Medium challenge
    let currentClues = TOTAL_CELLS;

    for (const idx of indices) {
      if (currentClues <= targetClues) break;
      const saved = clues[idx];
      clues[idx] = -1;
      if (solveMediumYinYang(clues)) {
        currentClues -= 1;
      } else {
        clues[idx] = saved;
      }
    }

    // Ensure board is genuinely sparse (<= 12 clues)
    if (currentClues <= 12) {
      return { clues, solution, clueCount: currentClues };
    }
  }

  const fallbackCount = FALLBACK_CLUES.filter((v) => v !== -1).length;
  return {
    clues: FALLBACK_CLUES.slice(),
    solution: FALLBACK_SOLUTION.slice(),
    clueCount: fallbackCount,
  };
}

export const YinYangGame = memo(function YinYangGame({
  seed,
  snapshotKey,
  disabled = false,
  onMetrics,
  onFinish,
  onToast,
}: GameComponentProps) {
  const puzzle = useMemo(() => generateYinYangMedium(seed), [seed]);
  const { clues, clueCount } = puzzle;
  const targetFillable = TOTAL_CELLS - clueCount;

  const [state, setState] = useState<YinYangSnapshot>(() => {
    const saved = loadRoundSnapshot<YinYangSnapshot>(snapshotKey);
    if (
      saved &&
      Array.isArray(saved.cells) &&
      saved.cells.length === TOTAL_CELLS &&
      typeof saved.moves === 'number'
    ) {
      const cells: CellValue[] = saved.cells.map((v, i) =>
        clues[i] !== -1 ? clues[i] : v === 0 || v === 1 ? v : -1,
      );
      return {
        cells,
        moves: saved.moves,
        undosUsed: typeof saved.undosUsed === 'number' ? saved.undosUsed : 0,
      };
    }
    return {
      cells: clues.slice(),
      moves: 0,
      undosUsed: 0,
    };
  });

  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [inputMode, setInputMode] = useState<InputMode>('cycle');
  const finishedRef = useRef(false);

  const analysis = useMemo(() => {
    let filledTotal = 0;
    let filledByUser = 0;
    let blackCount = 0;
    let whiteCount = 0;
    for (let i = 0; i < TOTAL_CELLS; i += 1) {
      const v = state.cells[i];
      if (v !== -1) {
        filledTotal += 1;
        if (clues[i] === -1) filledByUser += 1;
        if (v === 0) whiteCount += 1;
        else blackCount += 1;
      }
    }
    const violations2x2 = find2x2Violations(state.cells);
    const blackComponents = countComponents(state.cells, 1);
    const whiteComponents = countComponents(state.cells, 0);
    const allFilled = filledTotal === TOTAL_CELLS;
    const isSolved =
      allFilled &&
      violations2x2.size === 0 &&
      blackComponents === 1 &&
      whiteComponents === 1;

    return {
      filledTotal,
      filledByUser,
      blackCount,
      whiteCount,
      violations2x2,
      blackComponents,
      whiteComponents,
      allFilled,
      isSolved,
    };
  }, [state.cells, clues]);

  useEffect(() => {
    saveRoundSnapshot(snapshotKey, state);
    const pct =
      targetFillable > 0
        ? Math.round((analysis.filledByUser / targetFillable) * 100)
        : 100;
    onMetrics({
      progress: analysis.isSolved ? 100 : Math.min(99, pct),
      moves: state.moves,
      hudLabel: `Đã điền: ${analysis.filledTotal}/${TOTAL_CELLS}`,
    });

    if (analysis.isSolved && !finishedRef.current) {
      finishedRef.current = true;
      saveRoundResultSnapshot(snapshotKey, state);
      sound.playFinish();
      const digest = computeDigest([
        'yinyang',
        seed,
        state.cells.join(''),
        state.moves,
      ]);
      onFinish({
        gameType: 'yinyang',
        seed,
        moves: Math.max(state.moves, 12),
        completedUnits: TOTAL_CELLS,
        digest,
        meta: {
          undosUsed: state.undosUsed,
        },
      });
    }
  }, [
    state,
    snapshotKey,
    targetFillable,
    analysis.filledByUser,
    analysis.filledTotal,
    analysis.isSolved,
    onMetrics,
    onFinish,
    seed,
  ]);

  const applyCellChange = useCallback(
    (idx: number, nextValue: CellValue) => {
      if (disabled || analysis.isSolved) return;
      if (clues[idx] !== -1) {
        sound.playError();
        onToast?.('Ô cố định từ đề bài, không thể thay đổi.', 'warning');
        return;
      }

      if (state.cells[idx] === nextValue) return;
      sound.playClick();
      setState((prev) => {
        if (prev.cells[idx] === nextValue) return prev;
        setHistory((h) => [...h.slice(-(MAX_HISTORY - 1)), { cells: prev.cells.slice() }]);
        const nextCells = prev.cells.slice();
        nextCells[idx] = nextValue;
        return {
          ...prev,
          cells: nextCells,
          moves: prev.moves + 1,
        };
      });
    },
    [disabled, analysis.isSolved, clues, state.cells, onToast],
  );

  const handleCellClick = useCallback(
    (idx: number) => {
      if (disabled || analysis.isSolved) return;
      if (clues[idx] !== -1) {
        sound.playError();
        onToast?.('Ô cố định từ đề bài, không thể thay đổi.', 'warning');
        return;
      }

      const cur = state.cells[idx];
      let next: CellValue;
      if (inputMode === 'cycle') {
        next = cur === -1 ? 0 : cur === 0 ? 1 : -1;
      } else if (inputMode === 'white') {
        next = cur === 0 ? -1 : 0;
      } else if (inputMode === 'black') {
        next = cur === 1 ? -1 : 1;
      } else {
        next = -1;
      }
      applyCellChange(idx, next);
    },
    [disabled, analysis.isSolved, clues, state.cells, inputMode, applyCellChange, onToast],
  );

  const handleCellRightClick = useCallback(
    (e: React.MouseEvent, idx: number) => {
      e.preventDefault();
      if (disabled || analysis.isSolved || clues[idx] !== -1) return;
      const cur = state.cells[idx];
      // Quick-toggle Âm ● (Black) on right-click
      applyCellChange(idx, cur === 1 ? -1 : 1);
    },
    [disabled, analysis.isSolved, clues, state.cells, applyCellChange],
  );

  const handleUndo = useCallback(() => {
    if (disabled || analysis.isSolved || history.length === 0) return;
    const prevSnapshot = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setState((prev) => ({
      ...prev,
      cells: prevSnapshot.cells,
      undosUsed: prev.undosUsed + 1,
    }));
    sound.playClick();
  }, [disabled, analysis.isSolved, history]);

  const handleReset = useCallback(() => {
    if (disabled || analysis.isSolved) return;
    if (analysis.filledByUser === 0) return;
    setHistory((h) => [...h.slice(-(MAX_HISTORY - 1)), { cells: state.cells.slice() }]);
    setState((prev) => ({
      ...prev,
      cells: clues.slice(),
      moves: prev.moves + 1,
    }));
    sound.playClick();
  }, [disabled, analysis.isSolved, analysis.filledByUser, state.cells, clues]);

  const hasDisconnectWarning =
    analysis.allFilled &&
    (analysis.blackComponents > 1 || analysis.whiteComponents > 1) &&
    analysis.violations2x2.size === 0;

  return (
    <div className="w-full max-w-2xl flex flex-col items-center gap-3 sm:gap-4">
      {/* Compact Rules & Live Connectivity Bar */}
      <div className="w-full rounded-2xl bg-[#14223F]/90 border border-slate-400/20 px-3.5 py-2.5 sm:px-4 sm:py-3 flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-lg" aria-hidden="true">
              ☯️
            </span>
            <span className="font-display text-sm sm:text-base font-bold text-white">
              Thái Cực Đồ 6×6 · Trung bình
            </span>
            <span className="px-2 py-0.5 rounded-lg bg-slate-700/70 border border-slate-500/30 text-[11px] font-mono text-slate-300">
              {clueCount} gợi ý cố định
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs font-mono tabular-nums">
            <span className="text-slate-400">
              Đã điền:{' '}
              <strong className="text-white">
                {analysis.filledTotal}/{TOTAL_CELLS}
              </strong>
            </span>
            <span className="text-slate-600">·</span>
            <span className="text-slate-400">
              Bước: <strong className="text-amber-300">{state.moves}</strong>
            </span>
          </div>
        </div>

        <p className="text-xs text-slate-300 leading-relaxed">
          Đặt quân <strong className="text-white">Dương ○</strong> và{' '}
          <strong className="text-slate-200">Âm ●</strong> lên các giao điểm sao cho: (1) Tất cả
          quân Trắng nối liền thành 1 cụm, (2) Tất cả quân Đen nối liền thành 1 cụm, (3) Không có
          khối <strong className="text-rose-300">2×2 cùng màu</strong>.
        </p>

        {/* Live status chips */}
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
          <div
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border ${
              analysis.whiteComponents === 1
                ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                : 'bg-slate-800/70 border-slate-600/40 text-slate-300'
            }`}
          >
            <span className="w-2.5 h-2.5 rounded-full bg-slate-100 border border-slate-400 inline-block" />
            <span>
              Dương: {analysis.whiteCount} quân · {analysis.whiteComponents} cụm
            </span>
          </div>

          <div
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border ${
              analysis.blackComponents === 1
                ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                : 'bg-slate-800/70 border-slate-600/40 text-slate-300'
            }`}
          >
            <span className="w-2.5 h-2.5 rounded-full bg-slate-950 border border-slate-500 inline-block" />
            <span>
              Âm: {analysis.blackCount} quân · {analysis.blackComponents} cụm
            </span>
          </div>

          {analysis.violations2x2.size > 0 && (
            <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/20 border border-rose-400/50 text-rose-200">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>Có khối 2×2 cùng màu!</span>
            </div>
          )}

          {hasDisconnectWarning && (
            <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-400/50 text-amber-200">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>Các quân cùng màu chưa nối liền thành 1 cụm!</span>
            </div>
          )}

          {analysis.isSolved && (
            <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/25 border border-emerald-400/60 text-emerald-200">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>Hoàn thành hợp lệ!</span>
            </div>
          )}
        </div>
      </div>

      {/* 6x6 Wooden Go (Cờ vây) Goban Board */}
      <div
        className="w-full max-w-[390px] sm:max-w-[430px] rounded-2xl p-2 sm:p-2.5 shadow-2xl border-2 border-[#5C3A1E]"
        style={{
          background:
            'linear-gradient(145deg, #8B5A2B 0%, #6E4520 50%, #563417 100%)',
          boxShadow:
            '0 18px 40px rgba(0,0,0,0.55), inset 0 1px 1px rgba(255,230,190,0.28)',
        }}
      >
        <div
          className="relative w-full aspect-square rounded-xl overflow-hidden border border-[#4A2E14]/60"
          style={{
            backgroundColor: '#D8A657',
            backgroundImage: [
              'repeating-linear-gradient(90deg, rgba(120,72,24,0.06) 0px, rgba(120,72,24,0.06) 2px, transparent 2px, transparent 11px)',
              'repeating-linear-gradient(90deg, rgba(255,232,185,0.08) 0px, rgba(255,232,185,0.08) 4px, transparent 4px, transparent 19px)',
              'radial-gradient(circle at 30% 25%, #E7BA71 0%, #D49E4C 60%, #BC8639 100%)',
            ].join(', '),
            boxShadow: 'inset 0 2px 10px rgba(62,36,12,0.32)',
          }}
        >
          {/* Go grid lines, hoshi star points & 2x2 violation highlights */}
          <svg
            viewBox="0 0 600 600"
            className="absolute inset-0 w-full h-full pointer-events-none"
            aria-hidden="true"
          >
            {/* 2x2 violation shaded squares */}
            {Array.from({ length: (SIZE - 1) * (SIZE - 1) }, (_, k) => {
              const r = Math.floor(k / (SIZE - 1));
              const c = k % (SIZE - 1);
              const i0 = r * SIZE + c;
              const v = state.cells[i0];
              if (
                v === -1 ||
                state.cells[i0 + 1] !== v ||
                state.cells[i0 + SIZE] !== v ||
                state.cells[i0 + SIZE + 1] !== v
              ) {
                return null;
              }
              return (
                <rect
                  key={`bad-${r}-${c}`}
                  x={50 + c * 100}
                  y={50 + r * 100}
                  width={100}
                  height={100}
                  fill="rgba(225, 29, 72, 0.28)"
                  stroke="rgba(225, 29, 72, 0.85)"
                  strokeWidth="3"
                />
              );
            })}

            {/* Vertical & horizontal intersection lines */}
            {Array.from({ length: SIZE }, (_, i) => {
              const pos = 50 + i * 100;
              const isEdge = i === 0 || i === SIZE - 1;
              return (
                <g key={i}>
                  <line
                    x1={50}
                    y1={pos}
                    x2={550}
                    y2={pos}
                    stroke="#2B1A0D"
                    strokeOpacity={isEdge ? 0.92 : 0.78}
                    strokeWidth={isEdge ? 2.6 : 1.7}
                  />
                  <line
                    x1={pos}
                    y1={50}
                    x2={pos}
                    y2={550}
                    stroke="#2B1A0D"
                    strokeOpacity={isEdge ? 0.92 : 0.78}
                    strokeWidth={isEdge ? 2.6 : 1.7}
                  />
                </g>
              );
            })}

            {/* Subtle Hoshi star points at (1,1), (1,4), (4,1), (4,4) */}
            {[
              [150, 150],
              [450, 150],
              [150, 450],
              [450, 450],
            ].map(([cx, cy], idx) => (
              <circle key={idx} cx={cx} cy={cy} r={4.5} fill="#2B1A0D" fillOpacity={0.85} />
            ))}
          </svg>

          {/* 6x6 Intersections clickable layer */}
          <div
            className="relative z-10 w-full h-full grid grid-cols-6 grid-rows-6"
            role="grid"
            aria-label="Bàn cờ vây Thái Cực Đồ 6×6"
          >
            {state.cells.map((val, idx) => {
              const isClue = clues[idx] !== -1;
              const is2x2Bad = analysis.violations2x2.has(idx);
              const r = Math.floor(idx / SIZE) + 1;
              const c = (idx % SIZE) + 1;
              const label =
                val === 0 ? 'Dương Trắng' : val === 1 ? 'Âm Đen' : 'Trống';

              return (
                <button
                  key={idx}
                  type="button"
                  disabled={disabled || analysis.isSolved}
                  onClick={() => handleCellClick(idx)}
                  onContextMenu={(e) => handleCellRightClick(e, idx)}
                  aria-label={`Giao điểm hàng ${r} cột ${c}: ${label}${isClue ? ' (cố định)' : ''}`}
                  className={`group min-w-0 min-h-0 aspect-square flex items-center justify-center relative select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-900/70 ${
                    isClue ? 'cursor-default' : 'cursor-pointer'
                  }`}
                >
                  {/* Hover preview on empty intersection */}
                  {val === -1 && !disabled && !analysis.isSolved && (
                    <span
                      className={`w-[66%] h-[66%] rounded-full opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none ${
                        inputMode === 'white'
                          ? 'bg-white/45 border border-slate-500/40'
                          : inputMode === 'black'
                            ? 'bg-slate-950/45 border border-slate-700/50'
                            : inputMode === 'erase'
                              ? 'border-2 border-dashed border-rose-800/50'
                              : 'border-2 border-dashed border-[#3B2310]/45 bg-amber-100/15'
                      }`}
                    />
                  )}

                  {/* White Go Stone (Dương ○) */}
                  {val === 0 && (
                    <span
                      className={`w-[78%] h-[78%] rounded-full transition-transform group-active:scale-95 ${
                        is2x2Bad
                          ? 'ring-3 ring-rose-600'
                          : isClue
                            ? 'ring-1 ring-[#6B4423]/40'
                            : ''
                      }`}
                      style={{
                        background:
                          'radial-gradient(circle at 32% 28%, #FFFFFF 0%, #F4F1EA 58%, #D6CFC2 88%, #B8B0A2 100%)',
                        boxShadow:
                          '2px 4px 7px rgba(34,20,8,0.48), inset 0 -2px 4px rgba(100,90,75,0.22)',
                      }}
                    />
                  )}

                  {/* Black Go Stone (Âm ●) */}
                  {val === 1 && (
                    <span
                      className={`w-[78%] h-[78%] rounded-full transition-transform group-active:scale-95 ${
                        is2x2Bad
                          ? 'ring-3 ring-rose-500'
                          : ''
                      }`}
                      style={{
                        background:
                          'radial-gradient(circle at 32% 28%, #525B6B 0%, #202632 45%, #0D1118 82%, #05070B 100%)',
                        boxShadow:
                          '2px 4px 8px rgba(24,14,6,0.58), inset 0 1px 2px rgba(255,255,255,0.2)',
                      }}
                    />
                  )}

                  {/* Subtle anchor dot marking fixed clue stones */}
                  {isClue && (
                    <span
                      className={`absolute w-2 h-2 rounded-full pointer-events-none ${
                        val === 0
                          ? 'bg-[#6B4423]/75 ring-1 ring-white/50'
                          : 'bg-amber-300/90 ring-1 ring-black/40'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Controls: Input Mode Segmented Selector + Undo + Reset */}
      <div className="w-full max-w-[420px] flex flex-col gap-2">
        <div className="grid grid-cols-4 gap-1.5 p-1 rounded-xl bg-[#0D1830] border border-slate-500/25">
          <button
            type="button"
            onClick={() => setInputMode('cycle')}
            className={`min-h-[40px] px-2 rounded-lg text-xs font-bold transition-colors ${
              inputMode === 'cycle'
                ? 'bg-[#2DD4BF] text-[#042F2E]'
                : 'text-slate-300 hover:bg-white/5'
            }`}
          >
            Xoay vòng
          </button>
          <button
            type="button"
            onClick={() => setInputMode('white')}
            className={`min-h-[40px] px-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
              inputMode === 'white'
                ? 'bg-slate-100 text-slate-900'
                : 'text-slate-300 hover:bg-white/5'
            }`}
          >
            <span className="w-3 h-3 rounded-full bg-white border border-slate-400 shrink-0" />
            <span>Dương</span>
          </button>
          <button
            type="button"
            onClick={() => setInputMode('black')}
            className={`min-h-[40px] px-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
              inputMode === 'black'
                ? 'bg-slate-700 text-white ring-1 ring-slate-300'
                : 'text-slate-300 hover:bg-white/5'
            }`}
          >
            <span className="w-3 h-3 rounded-full bg-slate-950 border border-slate-400 shrink-0" />
            <span>Âm</span>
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
            disabled={disabled || analysis.isSolved || analysis.filledByUser === 0}
            className="flex-1 min-h-[42px] px-3 rounded-xl bg-[#14223F] hover:bg-[#1B2D52] disabled:opacity-40 border border-slate-400/20 text-xs sm:text-sm font-bold text-slate-200 inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <RotateCcw className="w-4 h-4 shrink-0" />
            <span>Xóa quân tự đặt</span>
          </button>
        </div>

        <p className="text-[11px] text-center text-slate-400">
          Mẹo: Quân có chấm giữa là quân cố định từ đề bài. Chuột phải vào giao điểm để đặt nhanh
          quân Âm ●.
        </p>
      </div>
    </div>
  );
});
