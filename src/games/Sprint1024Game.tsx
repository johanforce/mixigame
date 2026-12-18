import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { RotateCcw, Trophy, Undo2 } from 'lucide-react';
import { computeDigest, mulberry32 } from '../utils/prng';
import { sound } from '../utils/sound';
import { loadRoundSnapshot, saveRoundSnapshot } from '../utils/storage';
import type { GameComponentProps } from './gameProps';

const SIZE = 4;
const CELLS = SIZE * SIZE; // 16
const GOAL_TILE = 1024;
const MAX_UNDOS = 1;
const UNDO_PENALTY_SEC = 10;
const STUCK_PENALTY_SEC = 20;

type Direction = 'up' | 'down' | 'left' | 'right';

interface UndoState {
  board: number[];
  score: number;
  moveStep: number;
}

interface Sprint1024Snapshot {
  board: number[];
  score: number;
  moveStep: number;
  totalMoves: number;
  bestMaxTile: number;
  bestScore: number;
  undosUsed: number;
  stuckResets: number;
  undoPrev: UndoState | null;
  lastSpawnIdx: number | null;
  lastMergedIndices: number[];
}

function mixSeed(seed: number, step: number): number {
  let h = (seed ^ Math.imul(step + 0x9e3779b9, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

function createInitialBoard(seed: number): { board: number[]; spawned: number[] } {
  const rng = mulberry32(seed >>> 0);
  const board = new Array<number>(CELLS).fill(0);
  const firstPos = Math.floor(rng() * CELLS);
  board[firstPos] = rng() < 0.9 ? 2 : 4;

  const remaining: number[] = [];
  for (let i = 0; i < CELLS; i += 1) {
    if (i !== firstPos) remaining.push(i);
  }
  const secondPos = remaining[Math.floor(rng() * remaining.length)];
  board[secondPos] = rng() < 0.9 ? 2 : 4;

  return { board, spawned: [firstPos, secondPos] };
}

function spawnTileForStep(board: number[], seed: number, moveStep: number): { nextBoard: number[]; spawnedIdx: number | null } {
  const empty: number[] = [];
  for (let i = 0; i < CELLS; i += 1) {
    if (board[i] === 0) empty.push(i);
  }
  if (empty.length === 0) return { nextBoard: board, spawnedIdx: null };

  // Deterministic per (seed, moveStep): 90% tile 2, 10% tile 4
  const rng = mulberry32(mixSeed(seed, moveStep));
  const value = rng() < 0.9 ? 2 : 4;
  const pos = empty[Math.floor(rng() * empty.length)];
  const nextBoard = board.slice();
  nextBoard[pos] = value;
  return { nextBoard, spawnedIdx: pos };
}

function slideLine(line: number[]): { result: number[]; gained: number; mergedOffsets: number[] } {
  const nonZero = line.filter((v) => v !== 0);
  const result: number[] = [];
  const mergedOffsets: number[] = [];
  let gained = 0;

  let i = 0;
  while (i < nonZero.length) {
    if (i + 1 < nonZero.length && nonZero[i] === nonZero[i + 1]) {
      const merged = nonZero[i] * 2;
      mergedOffsets.push(result.length);
      result.push(merged);
      gained += merged;
      i += 2;
    } else {
      result.push(nonZero[i]);
      i += 1;
    }
  }
  while (result.length < SIZE) result.push(0);
  return { result, gained, mergedOffsets };
}

function applyMove(board: number[], dir: Direction): {
  changed: boolean;
  board: number[];
  gained: number;
  mergedIndices: number[];
} {
  const next = new Array<number>(CELLS).fill(0);
  const mergedIndices: number[] = [];
  let gained = 0;
  let changed = false;

  for (let k = 0; k < SIZE; k += 1) {
    const indices: number[] = [];
    for (let j = 0; j < SIZE; j += 1) {
      if (dir === 'left') indices.push(k * SIZE + j);
      else if (dir === 'right') indices.push(k * SIZE + (SIZE - 1 - j));
      else if (dir === 'up') indices.push(j * SIZE + k);
      else indices.push((SIZE - 1 - j) * SIZE + k);
    }

    const line = indices.map((idx) => board[idx]);
    const { result, gained: lineGain, mergedOffsets } = slideLine(line);
    gained += lineGain;

    for (let j = 0; j < SIZE; j += 1) {
      const idx = indices[j];
      next[idx] = result[j];
      if (next[idx] !== board[idx]) changed = true;
    }
    for (const off of mergedOffsets) {
      mergedIndices.push(indices[off]);
    }
  }

  return { changed, board: next, gained, mergedIndices };
}

function hasAnyValidMove(board: number[]): boolean {
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      const v = board[r * SIZE + c];
      if (v === 0) return true;
      if (c + 1 < SIZE && board[r * SIZE + c + 1] === v) return true;
      if (r + 1 < SIZE && board[(r + 1) * SIZE + c] === v) return true;
    }
  }
  return false;
}

function getMaxTile(board: number[]): number {
  let m = 0;
  for (let i = 0; i < board.length; i += 1) {
    if (board[i] > m) m = board[i];
  }
  return m;
}

const TILE_STYLES: Record<number, { bg: string; text: string; ring?: string }> = {
  0: { bg: '#0F1B35', text: 'transparent' },
  2: { bg: '#1E293B', text: '#E2E8F0' },
  4: { bg: '#334155', text: '#F8FAFC' },
  8: { bg: '#D97706', text: '#FFFBEB' },
  16: { bg: '#EA580C', text: '#FFF7ED' },
  32: { bg: '#DC2626', text: '#FEF2F2' },
  64: { bg: '#E11D48', text: '#FFF1F2' },
  128: { bg: '#0D9488', text: '#F0FDFA', ring: 'rgba(45,212,191,0.45)' },
  256: { bg: '#0284C7', text: '#F0F9FF', ring: 'rgba(56,189,248,0.5)' },
  512: { bg: '#7C3AED', text: '#F5F3FF', ring: 'rgba(167,139,250,0.55)' },
  1024: { bg: '#16A34A', text: '#FFFFFF', ring: 'rgba(74,222,128,0.85)' },
};

export const Sprint1024Game = memo(function Sprint1024Game({
  seed,
  snapshotKey,
  disabled = false,
  onMetrics,
  onFinish,
  onToast,
}: GameComponentProps) {
  const initial = useMemo(() => createInitialBoard(seed), [seed]);

  const [state, setState] = useState<Sprint1024Snapshot>(() => {
    const saved = loadRoundSnapshot<Partial<Sprint1024Snapshot>>(snapshotKey);
    if (
      saved &&
      Array.isArray(saved.board) &&
      saved.board.length === CELLS &&
      typeof saved.score === 'number' &&
      typeof saved.moveStep === 'number'
    ) {
      const maxT = getMaxTile(saved.board);
      return {
        board: saved.board,
        score: Math.max(0, Math.floor(saved.score)),
        moveStep: Math.max(0, Math.floor(saved.moveStep)),
        totalMoves: typeof saved.totalMoves === 'number' ? Math.max(0, Math.floor(saved.totalMoves)) : 0,
        bestMaxTile: typeof saved.bestMaxTile === 'number' ? Math.max(maxT, saved.bestMaxTile) : maxT,
        bestScore: typeof saved.bestScore === 'number' ? Math.max(saved.score, saved.bestScore) : saved.score,
        undosUsed: typeof saved.undosUsed === 'number' ? Math.min(MAX_UNDOS, Math.max(0, saved.undosUsed)) : 0,
        stuckResets: typeof saved.stuckResets === 'number' ? Math.max(0, saved.stuckResets) : 0,
        undoPrev: saved.undoPrev ?? null,
        lastSpawnIdx: typeof saved.lastSpawnIdx === 'number' ? saved.lastSpawnIdx : null,
        lastMergedIndices: Array.isArray(saved.lastMergedIndices) ? saved.lastMergedIndices : [],
      };
    }
    const initMax = getMaxTile(initial.board);
    return {
      board: initial.board,
      score: 0,
      moveStep: 0,
      totalMoves: 0,
      bestMaxTile: initMax,
      bestScore: 0,
      undosUsed: 0,
      stuckResets: 0,
      undoPrev: null,
      lastSpawnIdx: null,
      lastMergedIndices: [],
    };
  });

  const [autoResetNotice, setAutoResetNotice] = useState(false);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const finishedRef = useRef(false);
  const prevMilestoneRef = useRef<{ maxTile: number; penaltySec: number }>({
    maxTile: state.bestMaxTile,
    penaltySec: state.undosUsed * UNDO_PENALTY_SEC + state.stuckResets * STUCK_PENALTY_SEC,
  });

  const currentMaxTile = useMemo(() => getMaxTile(state.board), [state.board]);
  const won = currentMaxTile >= GOAL_TILE;
  const isStuck = !won && !hasAnyValidMove(state.board);
  const undosRemaining = MAX_UNDOS - state.undosUsed;
  const penaltySec = state.undosUsed * UNDO_PENALTY_SEC + state.stuckResets * STUCK_PENALTY_SEC;

  // Save snapshot
  useEffect(() => {
    saveRoundSnapshot(snapshotKey, state);
  }, [snapshotKey, state]);

  // If stuck with 0 undos remaining, apply +20s and auto-restart board after a short clear notice
  useEffect(() => {
    if (!isStuck || undosRemaining > 0 || disabled || finishedRef.current) return;
    setAutoResetNotice(true);
    const timer = setTimeout(() => {
      const fresh = createInitialBoard(seed);
      setState((prev) => ({
        ...prev,
        board: fresh.board,
        score: 0,
        moveStep: 0,
        stuckResets: prev.stuckResets + 1,
        undoPrev: null,
        lastSpawnIdx: null,
        lastMergedIndices: [],
      }));
      setAutoResetNotice(false);
      onToast?.('Hết nước đi! Đã cộng +20 giây và bắt đầu lại bàn mới.', 'warning');
    }, 1250);
    return () => clearTimeout(timer);
  }, [disabled, isStuck, onToast, seed, undosRemaining]);

  // Metrics & finish reporting
  useEffect(() => {
    const progress = won
      ? 100
      : Math.min(99, Math.max(2, Math.round((Math.log2(Math.max(2, state.bestMaxTile)) / 10) * 95)));
    const urgent =
      won ||
      state.bestMaxTile !== prevMilestoneRef.current.maxTile ||
      penaltySec !== prevMilestoneRef.current.penaltySec;
    prevMilestoneRef.current = { maxTile: state.bestMaxTile, penaltySec };

    onMetrics({
      progress,
      moves: state.totalMoves,
      hudLabel: `Ô ${state.bestMaxTile} · ${state.bestScore.toLocaleString('vi-VN')}đ${
        penaltySec > 0 ? ` · +${penaltySec}s` : ''
      }`,
      extra: {
        maxTile: state.bestMaxTile,
        score: state.bestScore,
        penaltyMs: penaltySec * 1000,
        progressDetail: `Ô ${state.bestMaxTile} · ${state.bestScore.toLocaleString('vi-VN')}đ${
          penaltySec > 0 ? ` (+${penaltySec}s)` : ''
        }`,
        urgent,
      },
    });

    if (won && !finishedRef.current) {
      finishedRef.current = true;
      sound.playFinish();
      onFinish({
        gameType: 'sprint1024',
        seed,
        moves: state.totalMoves,
        completedUnits: GOAL_TILE,
        digest: computeDigest([
          'sprint1024',
          seed,
          state.totalMoves,
          state.score,
          state.undosUsed,
          state.stuckResets,
        ]),
        meta: {
          undosUsed: state.undosUsed,
          stuckResets: state.stuckResets,
        },
      });
    }
  }, [onFinish, onMetrics, penaltySec, seed, state.bestMaxTile, state.bestScore, state.score, state.stuckResets, state.totalMoves, state.undosUsed, won]);

  const performMove = useCallback(
    (dir: Direction) => {
      if (disabled || finishedRef.current || autoResetNotice) return;
      setState((prev) => {
        if (getMaxTile(prev.board) >= GOAL_TILE || !hasAnyValidMove(prev.board)) {
          return prev;
        }
        const moved = applyMove(prev.board, dir);
        if (!moved.changed) return prev;

        const nextStep = prev.moveStep + 1;
        const { nextBoard, spawnedIdx } = spawnTileForStep(moved.board, seed, nextStep);
        const nextScore = prev.score + moved.gained;
        const nextMax = getMaxTile(nextBoard);
        const bestMaxTile = Math.max(prev.bestMaxTile, nextMax);
        const bestScore = Math.max(prev.bestScore, nextScore);

        if (moved.gained > 0) {
          if (nextMax >= 256 && nextMax > prev.bestMaxTile) {
            sound.playTubeComplete();
          } else {
            sound.playMatch();
          }
        } else {
          sound.playSlide();
        }

        return {
          ...prev,
          board: nextBoard,
          score: nextScore,
          moveStep: nextStep,
          totalMoves: prev.totalMoves + 1,
          bestMaxTile,
          bestScore,
          undoPrev: {
            board: prev.board,
            score: prev.score,
            moveStep: prev.moveStep,
          },
          lastSpawnIdx: spawnedIdx,
          lastMergedIndices: moved.mergedIndices,
        };
      });
    },
    [autoResetNotice, disabled, seed],
  );

  const handleUndo = () => {
    if (disabled || finishedRef.current || undosRemaining <= 0 || !state.undoPrev) return;
    sound.playSelect();
    setState((prev) => {
      if (!prev.undoPrev || prev.undosUsed >= MAX_UNDOS) return prev;
      return {
        ...prev,
        board: prev.undoPrev.board,
        score: prev.undoPrev.score,
        moveStep: prev.undoPrev.moveStep,
        undosUsed: prev.undosUsed + 1,
        undoPrev: null,
        lastSpawnIdx: null,
        lastMergedIndices: [],
      };
    });
    onToast?.(`Đã hoàn tác 1 bước (+${UNDO_PENALTY_SEC} giây).`, 'info');
  };

  const handleResetAfterStuck = () => {
    if (disabled || finishedRef.current || !isStuck || autoResetNotice) return;
    sound.playClick();
    const fresh = createInitialBoard(seed);
    setState((prev) => ({
      ...prev,
      board: fresh.board,
      score: 0,
      moveStep: 0,
      stuckResets: prev.stuckResets + 1,
      undoPrev: null,
      lastSpawnIdx: null,
      lastMergedIndices: [],
    }));
    onToast?.(`Chơi lại bàn từ đầu (+${STUCK_PENALTY_SEC} giây).`, 'warning');
  };

  // Keyboard navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (disabled || finishedRef.current) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        performMove('up');
      } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        e.preventDefault();
        performMove('down');
      } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        performMove('left');
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        performMove('right');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [disabled, performMove]);

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    swipeStartRef.current = { x: e.clientX, y: e.clientY };
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.hypot(dx, dy) < 24) return;
    if (Math.abs(dx) > Math.abs(dy)) {
      performMove(dx > 0 ? 'right' : 'left');
    } else {
      performMove(dy > 0 ? 'down' : 'up');
    }
  };

  const mergedSet = useMemo(() => new Set(state.lastMergedIndices), [state.lastMergedIndices]);

  return (
    <div className="w-full max-w-[460px] flex flex-col items-center gap-3.5 select-none">
      {/* Top Stats & Undo Toolbar */}
      <div className="w-full flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-2xl bg-[#162447]/95 border border-slate-400/15">
        <div className="flex items-center gap-3 text-xs sm:text-sm">
          <span className="inline-flex items-center gap-1.5 font-bold text-[#FBBF24]">
            <Trophy className="w-4 h-4 shrink-0" />
            <span>Mục tiêu: 1024</span>
          </span>
          <span className="text-slate-500">·</span>
          <span className="font-mono tabular-nums text-slate-200 font-semibold">
            {state.score.toLocaleString('vi-VN')}đ
          </span>
          {penaltySec > 0 && (
            <>
              <span className="text-slate-500">·</span>
              <span className="font-mono tabular-nums font-bold text-[#FB7185]">
                +{penaltySec}s
              </span>
            </>
          )}
        </div>

        <button
          type="button"
          disabled={disabled || undosRemaining <= 0 || !state.undoPrev || autoResetNotice}
          onClick={handleUndo}
          className="min-h-[40px] px-3.5 rounded-xl bg-[#0F1B35] hover:bg-[#1E305C] disabled:opacity-40 border border-slate-400/20 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
        >
          <Undo2 className="w-4 h-4 shrink-0" />
          <span>
            {undosRemaining > 0
              ? `Hoàn tác (${undosRemaining}/1 · +${UNDO_PENALTY_SEC}s)`
              : 'Đã dùng hoàn tác (0/1)'}
          </span>
        </button>
      </div>

      {/* Peak Record Strip (important when resets happen) */}
      <div className="w-full flex items-center justify-between px-3 text-xs text-slate-400 font-mono tabular-nums">
        <span>
          Ô cao nhất: <strong className="text-white">{state.bestMaxTile}</strong>
          {' · '}
          Kỷ lục: <strong className="text-white">{state.bestScore.toLocaleString('vi-VN')}đ</strong>
        </span>
        <span>Lượt chơi lại: {state.stuckResets}</span>
      </div>

      {/* 4x4 Board */}
      <div
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => {
          swipeStartRef.current = null;
        }}
        className="relative w-full aspect-square p-3 sm:p-3.5 rounded-3xl bg-[#0A1224] border border-slate-400/20 shadow-2xl touch-none select-none grid grid-cols-4 grid-rows-4 gap-2.5 sm:gap-3"
        aria-label="Bàn chơi 1024 kích thước 4x4"
      >
        {state.board.map((val, idx) => {
          const style = TILE_STYLES[val] ?? TILE_STYLES[1024];
          const isNew = state.lastSpawnIdx === idx;
          const isMerged = mergedSet.has(idx);
          return (
            <div
              key={idx}
              className={`rounded-2xl flex items-center justify-center font-display font-extrabold tabular-nums transition-transform duration-150 ${
                val >= 1024
                  ? 'text-2xl sm:text-3xl'
                  : val >= 128
                    ? 'text-2xl sm:text-4xl'
                    : 'text-3xl sm:text-4xl'
              } ${isNew || isMerged ? 'scale-[1.03]' : 'scale-100'}`}
              style={{
                backgroundColor: style.bg,
                color: style.text,
                boxShadow: style.ring ? `0 0 0 2px ${style.ring}` : undefined,
              }}
            >
              {val > 0 ? val : ''}
            </div>
          );
        })}

        {/* Stuck Overlay */}
        {isStuck && !won && (
          <div className="absolute inset-0 z-20 rounded-3xl bg-[#0A1224]/88 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center gap-3">
            <div className="text-lg sm:text-xl font-display font-extrabold text-[#FBBF24]">
              Hết nước đi!
            </div>
            <p className="text-xs sm:text-sm text-slate-300 max-w-xs leading-relaxed">
              {autoResetNotice
                ? `Bạn hết lượt hoàn tác — cộng +${STUCK_PENALTY_SEC} giây và đang chơi lại bàn từ đầu...`
                : `Bị kẹt không kết thúc ván. Chơi lại bàn từ đầu sẽ cộng +${STUCK_PENALTY_SEC} giây, hoặc dùng lượt hoàn tác duy nhất (+${UNDO_PENALTY_SEC} giây).`}
            </p>

            {!autoResetNotice && (
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                {undosRemaining > 0 && state.undoPrev && (
                  <button
                    type="button"
                    onClick={handleUndo}
                    className="min-h-[44px] px-4 rounded-xl bg-[#2DD4BF] hover:bg-[#14B8A6] text-[#0A1224] text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <Undo2 className="w-4 h-4" />
                    <span>Hoàn tác (+{UNDO_PENALTY_SEC}s)</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleResetAfterStuck}
                  className="min-h-[44px] px-4 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0A1224] text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Chơi lại bàn (+{STUCK_PENALTY_SEC}s)</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <p className="text-xs text-slate-400 text-center">
        Vuốt trên bàn hoặc dùng phím mũi tên / WASD · Bị kẹt chơi lại từ đầu (+20s) · Hoàn tác 1 lần (+10s)
      </p>
    </div>
  );
});
