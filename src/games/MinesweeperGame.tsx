import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react';
import { Bomb, Flag, MousePointerClick, X } from 'lucide-react';
import { computeDigest, mulberry32, seededShuffle } from '../utils/prng';
import { sound } from '../utils/sound';
import { loadRoundSnapshot, saveRoundSnapshot } from '../utils/storage';
import type { GameComponentProps } from './gameProps';

const ROWS = 16;
const COLS = 16;
const TOTAL_CELLS = ROWS * COLS; // 256
const MINE_COUNT = 40; // Classic Intermediate (~3-7 min)
const SAFE_CELLS = TOTAL_CELLS - MINE_COUNT; // 216
const MAX_MISTAKES = 3;
const LONG_PRESS_MS = 360;

const NUMBER_COLORS: Record<number, string> = {
  1: 'text-[#38BDF8]',
  2: 'text-[#4ADE80]',
  3: 'text-[#FB7185]',
  4: 'text-[#A78BFA]',
  5: 'text-[#FBBF24]',
  6: 'text-[#2DD4BF]',
  7: 'text-[#F472B6]',
  8: 'text-[#E2E8F0]',
};

interface MinesweeperBoard {
  mines: Uint8Array; // 1 = mine, 0 = safe
  adj: Uint8Array; // 0..8 adjacent mine count
  initialRevealed: number[];
}

interface MinesweeperSnapshot {
  revealed: number[];
  flagged: number[];
  hitMines: number[];
  mistakes: number;
  moves: number;
}

function getNeighbors(idx: number): number[] {
  const r = Math.floor(idx / COLS);
  const c = idx % COLS;
  const out: number[] = [];
  for (let dr = -1; dr <= 1; dr += 1) {
    const nr = r + dr;
    if (nr < 0 || nr >= ROWS) continue;
    for (let dc = -1; dc <= 1; dc += 1) {
      if (dr === 0 && dc === 0) continue;
      const nc = c + dc;
      if (nc < 0 || nc >= COLS) continue;
      out.push(nr * COLS + nc);
    }
  }
  return out;
}

const NEIGHBORS: number[][] = Array.from({ length: TOTAL_CELLS }, (_, i) => getNeighbors(i));

function floodReveal(
  startIdx: number,
  mines: Uint8Array,
  adj: Uint8Array,
  already: Set<number>,
): number[] {
  if (already.has(startIdx) || mines[startIdx]) return [];
  const added: number[] = [];
  const queue: number[] = [startIdx];
  already.add(startIdx);
  let head = 0;

  while (head < queue.length) {
    const cur = queue[head++];
    added.push(cur);
    if (adj[cur] === 0) {
      const nb = NEIGHBORS[cur];
      for (let i = 0; i < nb.length; i += 1) {
        const nxt = nb[i];
        if (!already.has(nxt) && !mines[nxt]) {
          already.add(nxt);
          queue.push(nxt);
        }
      }
    }
  }
  return added;
}

function buildMinesweeperBoard(seed: number): MinesweeperBoard {
  const rng = mulberry32(seed >>> 0);

  let best: MinesweeperBoard | null = null;
  let bestDist = Infinity;

  for (let tries = 0; tries < 60; tries += 1) {
    const sr = 4 + Math.floor(rng() * 8);
    const sc = 4 + Math.floor(rng() * 8);
    const startIdx = sr * COLS + sc;

    const forbidden = new Set<number>([startIdx, ...NEIGHBORS[startIdx]]);
    const candidates: number[] = [];
    for (let i = 0; i < TOTAL_CELLS; i += 1) {
      if (!forbidden.has(i)) candidates.push(i);
    }

    const shuffled = seededShuffle(candidates, rng);
    const mines = new Uint8Array(TOTAL_CELLS);
    for (let i = 0; i < MINE_COUNT; i += 1) {
      mines[shuffled[i]] = 1;
    }

    const adj = new Uint8Array(TOTAL_CELLS);
    for (let i = 0; i < TOTAL_CELLS; i += 1) {
      if (mines[i]) continue;
      let count = 0;
      const nb = NEIGHBORS[i];
      for (let j = 0; j < nb.length; j += 1) {
        if (mines[nb[j]]) count += 1;
      }
      adj[i] = count;
    }

    const openedSet = new Set<number>();
    const initialRevealed = floodReveal(startIdx, mines, adj, openedSet);
    const openCount = initialRevealed.length;

    if (openCount >= 16 && openCount <= 48) {
      return { mines, adj, initialRevealed };
    }

    const dist = Math.abs(openCount - 28);
    if (dist < bestDist) {
      bestDist = dist;
      best = { mines, adj, initialRevealed };
    }
  }

  return best!;
}

export const MinesweeperGame = memo(function MinesweeperGame({
  seed,
  snapshotKey,
  disabled = false,
  onMetrics,
  onFinish,
  onFail,
  onToast,
}: GameComponentProps) {
  const board = useMemo(() => buildMinesweeperBoard(seed), [seed]);

  const [state, setState] = useState<MinesweeperSnapshot>(() => {
    const saved = loadRoundSnapshot<Partial<MinesweeperSnapshot>>(snapshotKey);
    if (
      saved &&
      Array.isArray(saved.revealed) &&
      Array.isArray(saved.flagged) &&
      typeof saved.moves === 'number'
    ) {
      const hitMines = Array.isArray(saved.hitMines)
        ? saved.hitMines.filter((n) => Number.isInteger(n) && n >= 0 && n < TOTAL_CELLS && board.mines[n] === 1)
        : [];
      const mistakes =
        typeof saved.mistakes === 'number' && saved.mistakes >= hitMines.length
          ? Math.min(MAX_MISTAKES, Math.floor(saved.mistakes))
          : Math.min(MAX_MISTAKES, hitMines.length);
      return {
        revealed: saved.revealed.filter((n) => Number.isInteger(n) && n >= 0 && n < TOTAL_CELLS),
        flagged: saved.flagged.filter(
          (n) => Number.isInteger(n) && n >= 0 && n < TOTAL_CELLS && !hitMines.includes(n),
        ),
        hitMines,
        mistakes,
        moves: saved.moves,
      };
    }
    return {
      revealed: board.initialRevealed,
      flagged: [],
      hitMines: [],
      mistakes: 0,
      moves: 0,
    };
  });

  const [inputMode, setInputMode] = useState<'open' | 'flag'>('open');
  const [lastHitIdx, setLastHitIdx] = useState<number | null>(null);
  const finishedRef = useRef(false);
  const failedRef = useRef(false);
  const prevMistakesRef = useRef(state.mistakes);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressOriginRef = useRef<{ x: number; y: number } | null>(null);
  const suppressNextClickRef = useRef<number>(-1);

  const revealedSet = useMemo(() => new Set(state.revealed), [state.revealed]);
  const flaggedSet = useMemo(() => new Set(state.flagged), [state.flagged]);
  const hitMineSet = useMemo(() => new Set(state.hitMines), [state.hitMines]);

  const revealedCount = state.revealed.length;
  const minesRemaining = MINE_COUNT - state.flagged.length - state.hitMines.length;
  const isLost = state.mistakes >= MAX_MISTAKES;
  const isSolved = !isLost && revealedCount === SAFE_CELLS;

  // Handle mistake sound/toast and 3-mistake loss trigger cleanly outside state updaters
  useEffect(() => {
    const prev = prevMistakesRef.current;
    if (state.mistakes > prev) {
      prevMistakesRef.current = state.mistakes;
      const latestHit = state.hitMines[state.hitMines.length - 1] ?? null;
      if (latestHit !== null) {
        setLastHitIdx(latestHit);
        const flashId = setTimeout(
          () => setLastHitIdx((cur) => (cur === latestHit ? null : cur)),
          550,
        );
        if (state.mistakes < MAX_MISTAKES) {
          sound.playError();
          onToast?.(
            `Trúng mìn! (${state.mistakes}/${MAX_MISTAKES}) — Còn ${MAX_MISTAKES - state.mistakes} lượt sai.`,
            'warning',
          );
          return () => clearTimeout(flashId);
        }
      }
    }

    if (isLost && !failedRef.current && !finishedRef.current) {
      failedRef.current = true;
      sound.playEliminated();
      const delay = state.mistakes > prev ? 750 : 120;
      const id = setTimeout(() => {
        onFail?.('Dò mìn sai 3 lần', { isMistakeLimit: true });
      }, delay);
      return () => clearTimeout(id);
    }
    return undefined;
  }, [state.mistakes, state.hitMines, isLost, onFail, onToast]);

  useEffect(() => {
    saveRoundSnapshot(snapshotKey, state);

    const initialCount = board.initialRevealed.length;
    const progressDenom = Math.max(1, SAFE_CELLS - initialCount);
    const rawProgress = Math.max(
      0,
      Math.round(((revealedCount - initialCount) / progressDenom) * 100),
    );

    onMetrics({
      progress: isSolved ? 100 : isLost ? Math.min(95, rawProgress) : Math.min(99, rawProgress),
      moves: state.moves,
      hudLabel: `Đã mở: ${revealedCount}/${SAFE_CELLS} · Lỗi: ${state.mistakes}/${MAX_MISTAKES}`,
    });

    if (isSolved && !finishedRef.current && !failedRef.current) {
      finishedRef.current = true;
      sound.playFinish();
      onFinish({
        gameType: 'minesweeper',
        seed,
        moves: Math.max(state.moves, 5),
        completedUnits: SAFE_CELLS,
        digest: computeDigest(['minesweeper', seed, state.mistakes, state.moves, revealedCount]),
      });
    }
  }, [
    state,
    board.initialRevealed.length,
    revealedCount,
    isSolved,
    isLost,
    snapshotKey,
    seed,
    onMetrics,
    onFinish,
  ]);

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    };
  }, []);

  const toggleFlag = useCallback(
    (idx: number) => {
      if (disabled || finishedRef.current || failedRef.current) return;
      setState((prev) => {
        if (prev.mistakes >= MAX_MISTAKES) return prev;
        if (prev.revealed.includes(idx) || prev.hitMines.includes(idx)) return prev;
        const exists = prev.flagged.includes(idx);
        sound.playSelect();
        return {
          ...prev,
          flagged: exists ? prev.flagged.filter((f) => f !== idx) : [...prev.flagged, idx],
          moves: prev.moves + 1,
        };
      });
    },
    [disabled],
  );

  const openCell = useCallback(
    (idx: number) => {
      if (disabled || finishedRef.current || failedRef.current) return;
      setState((prev) => {
        if (prev.mistakes >= MAX_MISTAKES) return prev;
        const revSet = new Set(prev.revealed);
        const flgSet = new Set(prev.flagged);
        const hitSet = new Set(prev.hitMines);

        if (hitSet.has(idx)) return prev;

        // Revealed numbered cell -> chord open (counts both flagged AND already-exploded mines!)
        if (revSet.has(idx)) {
          const need = board.adj[idx];
          if (need === 0) return prev;
          const nb = NEIGHBORS[idx];
          let adjKnownMines = 0;
          const toOpen: number[] = [];
          for (let i = 0; i < nb.length; i += 1) {
            const n = nb[i];
            if (flgSet.has(n) || hitSet.has(n)) adjKnownMines += 1;
            else if (!revSet.has(n)) toOpen.push(n);
          }
          if (adjKnownMines !== need || toOpen.length === 0) return prev;

          const newlyOpened: number[] = [];
          let newlyHitMine: number | null = null;

          for (let i = 0; i < toOpen.length; i += 1) {
            const target = toOpen[i];
            if (board.mines[target]) {
              // Stop at first hit mine so 1 bad chord counts as strictly 1 mistake
              newlyHitMine = target;
              break;
            }
            const chunk = floodReveal(target, board.mines, board.adj, revSet);
            for (let k = 0; k < chunk.length; k += 1) newlyOpened.push(chunk[k]);
          }

          if (newlyHitMine !== null) {
            return {
              ...prev,
              revealed: newlyOpened.length > 0 ? [...prev.revealed, ...newlyOpened] : prev.revealed,
              hitMines: [...prev.hitMines, newlyHitMine],
              mistakes: Math.min(MAX_MISTAKES, prev.mistakes + 1),
              moves: prev.moves + 1,
            };
          }

          if (newlyOpened.length === 0) return prev;
          if (newlyOpened.length >= 6) sound.playMatch();
          else sound.playClick();

          return {
            ...prev,
            revealed: [...prev.revealed, ...newlyOpened],
            moves: prev.moves + 1,
          };
        }

        if (flgSet.has(idx)) return prev;

        // Direct mine hit: expose this bomb, increment mistakes, continue playing if < 3
        if (board.mines[idx]) {
          return {
            ...prev,
            hitMines: [...prev.hitMines, idx],
            mistakes: Math.min(MAX_MISTAKES, prev.mistakes + 1),
            moves: prev.moves + 1,
          };
        }

        const chunk = floodReveal(idx, board.mines, board.adj, revSet);
        if (chunk.length === 0) return prev;

        const sweptSet = new Set(chunk);
        const nextFlagged = prev.flagged.some((f) => sweptSet.has(f))
          ? prev.flagged.filter((f) => !sweptSet.has(f))
          : prev.flagged;

        if (chunk.length >= 6) sound.playMatch();
        else sound.playClick();

        return {
          ...prev,
          revealed: [...prev.revealed, ...chunk],
          flagged: nextFlagged,
          moves: prev.moves + 1,
        };
      });
    },
    [disabled, board],
  );

  const cancelLongPress = useCallback(() => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressOriginRef.current = null;
  }, []);

  const handleCellPointerDown = (idx: number, e: ReactPointerEvent<HTMLButtonElement>) => {
    if (disabled || isLost || isSolved) return;
    if (e.pointerType !== 'touch') return;
    if (inputMode !== 'open' || revealedSet.has(idx) || hitMineSet.has(idx)) return;

    cancelLongPress();
    longPressOriginRef.current = { x: e.clientX, y: e.clientY };
    longPressTimerRef.current = setTimeout(() => {
      longPressTimerRef.current = null;
      suppressNextClickRef.current = idx;
      toggleFlag(idx);
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(18);
        } catch {
          // ignore
        }
      }
    }, LONG_PRESS_MS);
  };

  const handleCellPointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const origin = longPressOriginRef.current;
    if (!origin) return;
    if (Math.hypot(e.clientX - origin.x, e.clientY - origin.y) > 8) {
      cancelLongPress();
    }
  };

  const handleCellClick = (idx: number) => {
    cancelLongPress();
    if (suppressNextClickRef.current === idx) {
      suppressNextClickRef.current = -1;
      return;
    }
    if (disabled || isLost || isSolved || hitMineSet.has(idx)) return;

    if (inputMode === 'flag') {
      if (revealedSet.has(idx)) {
        openCell(idx);
      } else {
        toggleFlag(idx);
      }
    } else {
      openCell(idx);
    }
  };

  const handleCellContextMenu = (idx: number, e: ReactMouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    cancelLongPress();
    if (disabled || isLost || isSolved) return;
    if (!revealedSet.has(idx) && !hitMineSet.has(idx)) {
      toggleFlag(idx);
    }
  };

  return (
    <div className="w-full flex flex-col items-center gap-3.5 select-none">
      {/* Control Toolbar */}
      <div className="w-full max-w-[608px] flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs sm:text-sm font-mono tabular-nums text-slate-300">
          <span className="inline-flex items-center gap-1.5" title="Số mìn chưa xác định">
            <Bomb className="w-4 h-4 text-[#FB7185] shrink-0" />
            <strong className={minesRemaining < 0 ? 'text-[#EF4444]' : 'text-white'}>
              {minesRemaining}
            </strong>
          </span>
          <span>
            Ô an toàn: <strong className="text-[#2DD4BF]">{revealedCount}</strong>/{SAFE_CELLS}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="text-slate-400 font-sans">Lỗi:</span>
            <strong
              className={
                state.mistakes >= MAX_MISTAKES
                  ? 'text-[#EF4444]'
                  : state.mistakes > 0
                    ? 'text-[#F59E0B]'
                    : 'text-white'
              }
            >
              {state.mistakes}/{MAX_MISTAKES}
            </strong>
            <span className="inline-flex items-center gap-1 ml-0.5" aria-hidden="true">
              {Array.from({ length: MAX_MISTAKES }, (_, i) => (
                <span
                  key={i}
                  className={`w-2 h-2 rounded-full transition-colors ${
                    i < state.mistakes ? 'bg-[#EF4444]' : 'bg-slate-600/80'
                  }`}
                />
              ))}
            </span>
          </span>
        </div>

        {/* Open / Flag Mode Toggle */}
        <div className="inline-flex p-1 rounded-2xl bg-[#0F1B35] border border-slate-400/20">
          <button
            type="button"
            disabled={disabled || isLost || isSolved}
            onClick={() => {
              sound.playSelect();
              setInputMode('open');
            }}
            aria-pressed={inputMode === 'open'}
            className={`min-h-[40px] px-3.5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              inputMode === 'open'
                ? 'bg-[#2DD4BF] text-[#0A1224]'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <MousePointerClick className="w-4 h-4 shrink-0" />
            <span>Mở ô</span>
          </button>
          <button
            type="button"
            disabled={disabled || isLost || isSolved}
            onClick={() => {
              sound.playSelect();
              setInputMode('flag');
            }}
            aria-pressed={inputMode === 'flag'}
            className={`min-h-[40px] px-3.5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              inputMode === 'flag'
                ? 'bg-[#FB7185] text-[#0A1224]'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Flag className="w-4 h-4 shrink-0" />
            <span>Cắm cờ</span>
          </button>
        </div>
      </div>

      {/* Game Over Banner when 3 mistakes reached */}
      {isLost && (
        <div className="w-full max-w-[608px] rounded-2xl bg-[#EF4444]/18 border border-[#EF4444]/50 px-4 py-3 flex items-center justify-center gap-2.5 text-sm font-bold text-[#FCA5A5]">
          <Bomb className="w-5 h-5 text-[#EF4444] shrink-0" />
          <span>Đã dò sai 3/3 lần — Thua vòng này!</span>
        </div>
      )}

      {/* 16x16 Scroll-Safe Square Board */}
      <div className="w-full max-w-[608px] flex flex-col gap-1">
        <p className="sm:hidden text-[11px] text-center text-amber-100/65">
          Vuốt ngang để xem đủ 16 cột · Nhấn giữ để cắm cờ nhanh
        </p>
        <div className="w-full overflow-x-auto pb-1">
        <div
          className="min-w-[448px] w-full aspect-square rounded-2xl sm:rounded-3xl bg-[#0B1428] border-2 border-slate-400/20 p-1.5 sm:p-2.5 shadow-2xl grid gap-[2px]"
          style={{
            gridTemplateColumns: `repeat(${COLS}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${ROWS}, minmax(0, 1fr))`,
          }}
          onContextMenu={(e) => e.preventDefault()}
        >
          {Array.from({ length: TOTAL_CELLS }, (_, idx) => {
            const isRevealed = revealedSet.has(idx);
            const isFlagged = flaggedSet.has(idx);
            const isHitMine = hitMineSet.has(idx);
            const isJustHit = lastHitIdx === idx;
            const isMine = board.mines[idx] === 1;
            const isWrongFlag = isLost && isFlagged && !isMine;
            const showUnfoundMine = isLost && isMine && !isFlagged && !isHitMine;
            const showWinFlag = isSolved && isMine && !isHitMine;
            const count = board.adj[idx];

            let cellClass =
              'bg-[#1F3461] hover:bg-[#2A457E] border-t border-l border-white/15 border-b border-r border-[#081020]/70';
            if (isHitMine) {
              cellClass = isJustHit
                ? 'bg-[#EF4444] border border-white/80 text-white ring-2 ring-[#FCA5A5] z-10'
                : 'bg-[#B91C1C] border border-[#FCA5A5]/50 text-white';
            } else if (isWrongFlag) {
              cellClass = 'bg-[#451A25] border border-[#EF4444]/60 text-[#FCA5A5]';
            } else if (showUnfoundMine) {
              cellClass = 'bg-[#17213A] border border-slate-600/40 text-[#FB7185]';
            } else if (isRevealed) {
              cellClass =
                count > 0
                  ? 'bg-[#0E1932] hover:bg-[#132245] border border-slate-500/15'
                  : 'bg-[#091224] border border-slate-600/10';
            } else if (isFlagged || showWinFlag) {
              cellClass =
                'bg-[#263C6D] border-t border-l border-white/15 border-b border-r border-[#081020]/70';
            }

            return (
              <button
                key={idx}
                type="button"
                disabled={disabled}
                onPointerDown={(e) => handleCellPointerDown(idx, e)}
                onPointerMove={handleCellPointerMove}
                onPointerUp={cancelLongPress}
                onPointerCancel={cancelLongPress}
                onClick={() => handleCellClick(idx)}
                onContextMenu={(e) => handleCellContextMenu(idx, e)}
                aria-label={`Ô hàng ${Math.floor(idx / COLS) + 1} cột ${(idx % COLS) + 1}`}
                className={`relative w-full h-full min-w-0 min-h-0 aspect-square overflow-hidden p-0 rounded-[4px] font-mono tabular-nums font-extrabold text-[13px] sm:text-[15px] leading-none transition-colors duration-75 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#2DD4BF] ${cellClass}`}
              >
                <span className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  {isHitMine ? (
                    <Bomb className="w-[58%] h-[58%] fill-current" />
                  ) : isWrongFlag ? (
                    <X className="w-[62%] h-[62%] stroke-[3]" />
                  ) : showUnfoundMine ? (
                    <Bomb className="w-[54%] h-[54%]" />
                  ) : showWinFlag || isFlagged ? (
                    <Flag
                      className={`w-[54%] h-[54%] fill-current ${
                        showWinFlag ? 'text-[#22C55E]' : 'text-[#FB7185]'
                      }`}
                    />
                  ) : isRevealed && count > 0 ? (
                    <span className={NUMBER_COLORS[count]}>{count}</span>
                  ) : null}
                </span>
              </button>
            );
          })}
        </div>
        </div>
      </div>
    </div>
  );
});
