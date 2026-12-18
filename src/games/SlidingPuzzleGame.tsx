import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { RotateCcw } from 'lucide-react';
import { generateSeededArtwork } from '../utils/artwork';
import { computeDigest, mulberry32 } from '../utils/prng';
import { sound } from '../utils/sound';
import { loadRoundSnapshot, saveRoundSnapshot } from '../utils/storage';
import type { GameComponentProps } from './gameProps';

const SIZE = 4;
const TOTAL = SIZE * SIZE;
type DisplayMode = 'both' | 'number' | 'image';

interface SlidingSnapshot {
  board: number[];
  moves: number;
  logTail: number[];
}

function isSolved(board: number[]): boolean {
  for (let i = 0; i < TOTAL - 1; i += 1) {
    if (board[i] !== i + 1) return false;
  }
  return board[TOTAL - 1] === 0;
}

function countCorrect(board: number[]): number {
  let c = 0;
  for (let i = 0; i < TOTAL - 1; i += 1) {
    if (board[i] === i + 1) c += 1;
  }
  return c;
}

function isSolvable4x4(board: number[]): boolean {
  let inversions = 0;
  for (let i = 0; i < TOTAL; i += 1) {
    const a = board[i];
    if (a === 0) continue;
    for (let j = i + 1; j < TOTAL; j += 1) {
      const b = board[j];
      if (b !== 0 && a > b) inversions += 1;
    }
  }
  const blankIdx = board.indexOf(0);
  const blankRowFromBottom = SIZE - Math.floor(blankIdx / SIZE);
  // For even grid (4x4): solvable iff (blankRowFromBottom is odd && inversions even) || (even && odd)
  return (blankRowFromBottom % 2 === 1) === (inversions % 2 === 0);
}

function createInitialBoard(seed: number): number[] {
  const rng = mulberry32(seed);
  const board = Array.from({ length: TOTAL }, (_, i) => (i === TOTAL - 1 ? 0 : i + 1));
  let blank = TOTAL - 1;
  let prevBlank = -1;

  const slideCount = 135;
  for (let step = 0; step < slideCount; step += 1) {
    const r = Math.floor(blank / SIZE);
    const c = blank % SIZE;
    const neighbors: number[] = [];
    if (r > 0) neighbors.push((r - 1) * SIZE + c);
    if (r < SIZE - 1) neighbors.push((r + 1) * SIZE + c);
    if (c > 0) neighbors.push(r * SIZE + (c - 1));
    if (c < SIZE - 1) neighbors.push(r * SIZE + (c + 1));

    const filtered = neighbors.filter((n) => n !== prevBlank);
    const pool = filtered.length > 0 ? filtered : neighbors;
    const pick = pool[Math.floor(rng() * pool.length)];

    board[blank] = board[pick];
    board[pick] = 0;
    prevBlank = blank;
    blank = pick;
  }

  // Ensure sufficiently scrambled and never already solved
  let extra = 0;
  while ((isSolved(board) || countCorrect(board) > 4 || !isSolvable4x4(board)) && extra < 50) {
    const r = Math.floor(blank / SIZE);
    const c = blank % SIZE;
    const neighbors: number[] = [];
    if (r > 0) neighbors.push((r - 1) * SIZE + c);
    if (r < SIZE - 1) neighbors.push((r + 1) * SIZE + c);
    if (c > 0) neighbors.push(r * SIZE + (c - 1));
    if (c < SIZE - 1) neighbors.push(r * SIZE + (c + 1));
    const pick = neighbors[Math.floor(rng() * neighbors.length)];
    board[blank] = board[pick];
    board[pick] = 0;
    blank = pick;
    extra += 1;
  }

  return board;
}

export const SlidingPuzzleGame = memo(function SlidingPuzzleGame({
  seed,
  snapshotKey,
  disabled = false,
  onMetrics,
  onFinish,
}: GameComponentProps) {
  const initialBoard = useMemo(() => createInitialBoard(seed), [seed]);
  const artworkUrl = useMemo(() => {
    const canvas = generateSeededArtwork(seed, 480);
    return canvas.toDataURL('image/png');
  }, [seed]);

  const [state, setState] = useState<SlidingSnapshot>(() => {
    const saved = loadRoundSnapshot<SlidingSnapshot>(snapshotKey);
    if (saved && Array.isArray(saved.board) && saved.board.length === TOTAL && isSolvable4x4(saved.board)) {
      return saved;
    }
    return { board: initialBoard, moves: 0, logTail: [] };
  });

  const [displayMode, setDisplayMode] = useState<DisplayMode>('both');
  const finishedRef = useRef(false);
  const swipeStartRef = useRef<{ tile: number; x: number; y: number } | null>(null);

  useEffect(() => {
    saveRoundSnapshot(snapshotKey, state);
    const solved = isSolved(state.board);
    const correct = countCorrect(state.board);
    const progress = solved ? 100 : Math.min(99, Math.round((correct / (TOTAL - 1)) * 100));
    onMetrics({
      progress,
      moves: state.moves,
      hudLabel: `Số bước: ${state.moves}`,
    });

    if (solved && !finishedRef.current && state.moves > 0) {
      finishedRef.current = true;
      sound.playFinish();
      onFinish({
        gameType: 'sliding',
        seed,
        moves: state.moves,
        completedUnits: 15,
        digest: computeDigest(['sliding', seed, state.moves, ...state.logTail.slice(-24)]),
      });
    }
  }, [state, snapshotKey, seed, onMetrics, onFinish]);

  const slideAtIndex = useCallback(
    (tileIdx: number) => {
      if (disabled || finishedRef.current) return;
      setState((prev) => {
        const blankIdx = prev.board.indexOf(0);
        if (tileIdx === blankIdx) return prev;
        const tr = Math.floor(tileIdx / SIZE);
        const tc = tileIdx % SIZE;
        const br = Math.floor(blankIdx / SIZE);
        const bc = blankIdx % SIZE;

        if (tr !== br && tc !== bc) return prev;

        const next = [...prev.board];
        let stepCount = 0;

        if (tr === br) {
          // Slide horizontally along row
          const dir = tc < bc ? -1 : 1;
          for (let c = bc; c !== tc; c += dir) {
            next[tr * SIZE + c] = next[tr * SIZE + (c + dir)];
            stepCount += 1;
          }
          next[tileIdx] = 0;
        } else {
          // Slide vertically along column
          const dir = tr < br ? -1 : 1;
          for (let r = br; r !== tr; r += dir) {
            next[r * SIZE + tc] = next[(r + dir) * SIZE + tc];
            stepCount += 1;
          }
          next[tileIdx] = 0;
        }

        sound.playSlide();
        const nextLog = [...prev.logTail.slice(-30), prev.board[tileIdx]];
        return {
          board: next,
          moves: prev.moves + stepCount,
          logTail: nextLog,
        };
      });
    },
    [disabled],
  );

  // Keyboard arrow support
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (disabled || finishedRef.current) return;
      const blankIdx = state.board.indexOf(0);
      const br = Math.floor(blankIdx / SIZE);
      const bc = blankIdx % SIZE;
      let targetIdx = -1;
      if (e.key === 'ArrowUp' && br < SIZE - 1) targetIdx = (br + 1) * SIZE + bc;
      else if (e.key === 'ArrowDown' && br > 0) targetIdx = (br - 1) * SIZE + bc;
      else if (e.key === 'ArrowLeft' && bc < SIZE - 1) targetIdx = br * SIZE + (bc + 1);
      else if (e.key === 'ArrowRight' && bc > 0) targetIdx = br * SIZE + (bc - 1);
      if (targetIdx !== -1) {
        e.preventDefault();
        slideAtIndex(targetIdx);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [state.board, disabled, slideAtIndex]);

  const handleTilePointerDown = (tileVal: number, e: ReactPointerEvent<HTMLButtonElement>) => {
    if (disabled || finishedRef.current) return;
    swipeStartRef.current = { tile: tileVal, x: e.clientX, y: e.clientY };
  };

  const handleTilePointerUp = (tileVal: number, e: ReactPointerEvent<HTMLButtonElement>) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start || start.tile !== tileVal) return;

    const idx = state.board.indexOf(tileVal);
    const blankIdx = state.board.indexOf(0);
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    const dist = Math.hypot(dx, dy);

    if (dist < 14) {
      // Tap / Click
      slideAtIndex(idx);
      return;
    }

    // Swipe direction must point toward blank tile
    const tr = Math.floor(idx / SIZE);
    const tc = idx % SIZE;
    const br = Math.floor(blankIdx / SIZE);
    const bc = blankIdx % SIZE;
    if (Math.abs(dx) > Math.abs(dy)) {
      if (tr === br && ((dx > 0 && bc > tc) || (dx < 0 && bc < tc))) {
        slideAtIndex(idx);
      }
    } else {
      if (tc === bc && ((dy > 0 && br > tr) || (dy < 0 && br < tr))) {
        slideAtIndex(idx);
      }
    }
  };

  const handleReset = () => {
    if (disabled || finishedRef.current) return;
    sound.playClick();
    setState((prev) => ({
      board: [...initialBoard],
      moves: prev.moves,
      logTail: prev.logTail,
    }));
  };

  return (
    <div className="w-full flex flex-col items-center gap-4">
      {/* Compact control bar */}
      <div className="w-full max-w-[460px] flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex p-1 rounded-xl bg-[#0F1B35] border border-slate-400/15">
          {(
            [
              ['both', 'Ảnh + Số'],
              ['number', 'Chỉ số'],
              ['image', 'Chỉ ảnh'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                sound.playSelect();
                setDisplayMode(key);
              }}
              className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                displayMode === key
                  ? 'bg-[#FBBF24] text-[#0A1224]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleReset}
            className="w-11 h-11 rounded-xl bg-[#162447] hover:bg-[#1E305C] border border-slate-400/15 text-slate-300 hover:text-white inline-flex items-center justify-center transition-colors"
            title="Về trạng thái ban đầu (giữ số bước)"
            aria-label="Về trạng thái ban đầu"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Board + Optional Side Preview */}
      <div className="w-full flex flex-col sm:flex-row items-center justify-center gap-4">
        <div
          className="relative w-full max-w-[440px] aspect-square rounded-3xl bg-[#0B152C] border-2 border-slate-400/20 p-2 shadow-2xl select-none touch-none"
          aria-label="Bàn ghép tranh trượt 4x4"
        >
          <div className="relative w-full h-full">
            {/* Subtle empty grid background slots */}
            <div className="absolute inset-0 grid grid-cols-4 grid-rows-4 gap-1.5 pointer-events-none">
              {Array.from({ length: TOTAL }, (_, i) => (
                <div key={i} className="rounded-xl bg-[#0F1B35]/80 border border-slate-400/8" />
              ))}
            </div>

            {/* 15 animated sliding tiles keyed by tile value so CSS transform slides smoothly */}
            {Array.from({ length: TOTAL - 1 }, (_, n) => {
              const tileVal = n + 1;
              const currentIdx = state.board.indexOf(tileVal);
              const curRow = Math.floor(currentIdx / SIZE);
              const curCol = currentIdx % SIZE;
              const origRow = Math.floor((tileVal - 1) / SIZE);
              const origCol = (tileVal - 1) % SIZE;

              return (
                <button
                  key={tileVal}
                  type="button"
                  disabled={disabled}
                  onPointerDown={(e) => handleTilePointerDown(tileVal, e)}
                  onPointerUp={(e) => handleTilePointerUp(tileVal, e)}
                  style={{
                    width: '25%',
                    height: '25%',
                    transform: `translate3d(${curCol * 100}%, ${curRow * 100}%, 0)`,
                  }}
                  className="absolute top-0 left-0 p-[3px] will-change-transform transition-transform duration-150 ease-out focus-visible:outline-none"
                  aria-label={`Ô số ${tileVal}`}
                >
                  <div
                    className="w-full h-full rounded-xl overflow-hidden relative flex items-center justify-center shadow-md border border-white/20 hover:border-white/40 transition-shadow"
                    style={
                      displayMode !== 'number'
                        ? {
                            backgroundImage: `url(${artworkUrl})`,
                            backgroundSize: '400% 400%',
                            backgroundPosition: `${(origCol / (SIZE - 1)) * 100}% ${(origRow / (SIZE - 1)) * 100}%`,
                          }
                        : {
                            backgroundColor: '#1E305C',
                          }
                    }
                  >
                    {displayMode === 'number' && (
                      <span className="font-display text-2xl sm:text-3xl font-extrabold text-white drop-shadow tabular-nums">
                        {tileVal}
                      </span>
                    )}
                    {displayMode === 'both' && (
                      <span className="absolute top-1.5 left-1.5 min-w-[24px] h-6 px-1.5 rounded-lg font-mono text-xs font-extrabold tabular-nums flex items-center justify-center shadow bg-[#0A1224]/80 text-white border border-white/20">
                        {tileVal}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
});
