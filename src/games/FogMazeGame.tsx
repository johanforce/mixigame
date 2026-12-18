import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Compass,
  Flag,
} from 'lucide-react';
import {
  DIR_E,
  DIR_N,
  DIR_S,
  DIR_W,
  generateFogMaze,
  MAZE_MAX_FLAGS,
  MAZE_SIZE,
  MAZE_TOTAL_CELLS,
  MAZE_TRAIL_MAX_AGE,
  MAZE_VISION_RADIUS,
} from './mazeGenerator';
import type { FogMazeSnapshot, MazeData } from './mazeGenerator';
import { computeDigest } from '../utils/prng';
import { sound } from '../utils/sound';
import { loadRoundSnapshot, saveRoundResultSnapshot, saveRoundSnapshot } from '../utils/storage';
import type { GameComponentProps } from './gameProps';

export { DIR_E, DIR_N, DIR_S, DIR_W, generateFogMaze, MAZE_SIZE };
export type { FogMazeSnapshot, MazeData };

const TOTAL_CELLS = MAZE_TOTAL_CELLS;
const VISION_RADIUS = MAZE_VISION_RADIUS;
const TRAIL_MAX_AGE = MAZE_TRAIL_MAX_AGE;
const MAX_FLAGS = MAZE_MAX_FLAGS;

export const FogMazeGame = memo(function FogMazeGame({
  seed,
  snapshotKey,
  disabled = false,
  onMetrics,
  onFinish,
  onToast,
}: GameComponentProps) {
  const maze = useMemo(() => generateFogMaze(seed), [seed]);

  const [state, setState] = useState<FogMazeSnapshot>(() => {
    const saved = loadRoundSnapshot<Partial<FogMazeSnapshot>>(snapshotKey);
    if (
      saved &&
      typeof saved.playerIdx === 'number' &&
      saved.playerIdx >= 0 &&
      saved.playerIdx < TOTAL_CELLS &&
      Array.isArray(saved.visitedStep) &&
      saved.visitedStep.length === TOTAL_CELLS &&
      typeof saved.stepCount === 'number'
    ) {
      return {
        playerIdx: saved.playerIdx,
        stepCount: Math.max(0, Math.floor(saved.stepCount)),
        visitedStep: saved.visitedStep.map((v) => (typeof v === 'number' ? v : -1)),
        flags: Array.isArray(saved.flags)
          ? saved.flags
              .filter((f): f is number => Number.isInteger(f) && f >= 0 && f < TOTAL_CELLS)
              .slice(0, MAX_FLAGS)
          : [],
      };
    }
    const initVisited = new Array<number>(TOTAL_CELLS).fill(-1);
    initVisited[maze.startIdx] = 0;
    return {
      playerIdx: maze.startIdx,
      stepCount: 0,
      visitedStep: initVisited,
      flags: [],
    };
  });

  const [flagMode, setFlagMode] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerDownRef = useRef<{ x: number; y: number; cellIdx: number | null } | null>(null);
  const finishedRef = useRef(false);
  const lastReportedDistRef = useRef<number>(maze.distToExit[state.playerIdx]);

  const currentDist = Math.max(0, maze.distToExit[state.playerIdx]);
  const isFlagAtPlayer = state.flags.includes(state.playerIdx);

  // Save snapshot
  useEffect(() => {
    saveRoundSnapshot(snapshotKey, state);
  }, [snapshotKey, state]);

  // Report metrics & check win
  useEffect(() => {
    const won = state.playerIdx === maze.exitIdx;
    const progress = won
      ? 100
      : Math.min(
          99,
          Math.max(0, Math.round((1 - currentDist / Math.max(1, maze.shortestPathLen)) * 100)),
        );
    const distDelta = Math.abs(currentDist - lastReportedDistRef.current);
    const urgent = won || distDelta >= 2 || state.stepCount <= 1;
    if (urgent) {
      lastReportedDistRef.current = currentDist;
    }

    onMetrics({
      progress,
      moves: state.stepCount,
      hudLabel: `Còn ${currentDist} ô · ${state.stepCount} bước`,
      extra: {
        bfsDist: currentDist,
        progressDetail: `Cách cổng ${currentDist} ô · ${state.stepCount} bước`,
        urgent,
      },
    });

    if (won && !finishedRef.current) {
      finishedRef.current = true;
      saveRoundResultSnapshot(snapshotKey, state);
      sound.playFinish();
      onFinish({
        gameType: 'fogmaze',
        seed,
        moves: state.stepCount,
        completedUnits: 1,
        digest: computeDigest(['fogmaze', seed, state.stepCount, state.flags.length]),
      });
    }
  }, [currentDist, maze.exitIdx, maze.shortestPathLen, onFinish, onMetrics, seed, snapshotKey, state]);

  const tryMove = useCallback(
    (dr: number, dc: number) => {
      if (disabled || finishedRef.current) return;
      const bit = dr === -1 ? DIR_N : dr === 1 ? DIR_S : dc === 1 ? DIR_E : DIR_W;
      setState((prev) => {
        if (prev.playerIdx === maze.exitIdx) return prev;
        if ((maze.openMask[prev.playerIdx] & bit) === 0) {
          sound.playError();
          return prev;
        }
        const nr = Math.floor(prev.playerIdx / MAZE_SIZE) + dr;
        const nc = (prev.playerIdx % MAZE_SIZE) + dc;
        if (nr < 0 || nr >= MAZE_SIZE || nc < 0 || nc >= MAZE_SIZE) return prev;

        const nxt = nr * MAZE_SIZE + nc;
        const nextStep = prev.stepCount + 1;
        const nextVisited = prev.visitedStep.slice();
        nextVisited[nxt] = nextStep;
        sound.playSlide();
        return {
          ...prev,
          playerIdx: nxt,
          stepCount: nextStep,
          visitedStep: nextVisited,
        };
      });
    },
    [disabled, maze],
  );

  const toggleFlagAt = useCallback(
    (cellIdx: number) => {
      if (disabled || finishedRef.current) return;
      setState((prev) => {
        if (prev.flags.includes(cellIdx)) {
          sound.playClick();
          return { ...prev, flags: prev.flags.filter((f) => f !== cellIdx) };
        }
        if (prev.flags.length >= MAX_FLAGS) {
          sound.playError();
          onToast?.(`Đã đặt tối đa ${MAX_FLAGS} cờ. Bấm vào cờ cũ để gỡ bớt.`, 'warning');
          return prev;
        }
        sound.playSnap();
        return { ...prev, flags: [...prev.flags, cellIdx] };
      });
    },
    [disabled, onToast],
  );

  // Keyboard controls (WASD / Arrows / F to flag)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (disabled || finishedRef.current) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        tryMove(-1, 0);
      } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        e.preventDefault();
        tryMove(1, 0);
      } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        tryMove(0, -1);
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        tryMove(0, 1);
      } else if (e.key === 'f' || e.key === 'F' || e.key === ' ') {
        e.preventDefault();
        setState((prev) => {
          if (prev.flags.includes(prev.playerIdx)) {
            sound.playClick();
            return { ...prev, flags: prev.flags.filter((f) => f !== prev.playerIdx) };
          }
          if (prev.flags.length >= MAX_FLAGS) {
            sound.playError();
            onToast?.(`Đã đặt tối đa ${MAX_FLAGS} cờ. Bấm vào cờ cũ để gỡ bớt.`, 'warning');
            return prev;
          }
          sound.playSnap();
          return { ...prev, flags: [...prev.flags, prev.playerIdx] };
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [disabled, onToast, tryMove]);

  // Crisp 60fps Canvas 2D Render
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const displaySize = canvas.clientWidth || 500;
    const targetPx = Math.round(displaySize * dpr);
    if (canvas.width !== targetPx || canvas.height !== targetPx) {
      canvas.width = targetPx;
      canvas.height = targetPx;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.scale(dpr, dpr);

    const size = displaySize;
    const pad = 6;
    const inner = size - pad * 2;
    const cell = inner / MAZE_SIZE;

    // 1. Deep fog background
    ctx.fillStyle = '#060C1A';
    ctx.fillRect(0, 0, size, size);

    const pr = Math.floor(state.playerIdx / MAZE_SIZE);
    const pc = state.playerIdx % MAZE_SIZE;
    const flagSet = new Set(state.flags);

    // 2. Render cells (fog vs visible radius 2 vs fading 25-step trail)
    for (let r = 0; r < MAZE_SIZE; r += 1) {
      for (let c = 0; c < MAZE_SIZE; c += 1) {
        const idx = r * MAZE_SIZE + c;
        const x = pad + c * cell;
        const y = pad + r * cell;
        const cheb = Math.max(Math.abs(r - pr), Math.abs(c - pc));
        const visible = cheb <= VISION_RADIUS;

        const visitStep = state.visitedStep[idx];
        const age = visitStep >= 0 ? state.stepCount - visitStep : Infinity;
        const hasTrail = age >= 0 && age <= TRAIL_MAX_AGE;

        if (visible) {
          // Illuminated tile inside player lantern radius
          const lightBoost = cheb === 0 ? '#1F3561' : cheb === 1 ? '#182A50' : '#12203E';
          ctx.fillStyle = lightBoost;
          ctx.fillRect(x, y, cell + 0.5, cell + 0.5);

          // Subtle inner grid hairlines for spatial clarity
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
          ctx.lineWidth = 0.75;
          ctx.strokeRect(x, y, cell, cell);
        } else if (hasTrail) {
          // Subtle dim glow in fog for recently visited trail
          const t = 1 - age / (TRAIL_MAX_AGE + 1);
          ctx.fillStyle = `rgba(14, 34, 62, ${(0.25 + t * 0.45).toFixed(3)})`;
          ctx.fillRect(x, y, cell + 0.4, cell + 0.4);
        }

        // Fading breadcrumb dot (disappears after 25 steps)
        if (hasTrail && idx !== state.playerIdx) {
          const t = Math.max(0.08, 1 - age / TRAIL_MAX_AGE);
          ctx.fillStyle = `rgba(45, 212, 191, ${(t * 0.85).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(x + cell / 2, y + cell / 2, Math.max(2, cell * (0.14 + t * 0.14)), 0, Math.PI * 2);
          ctx.fill();
        }

        // Exit portal (visible when within radius 2, plus subtle corner beacon)
        if (idx === maze.exitIdx) {
          if (visible) {
            ctx.fillStyle = 'rgba(34, 197, 94, 0.28)';
            ctx.fillRect(x + 1, y + 1, cell - 2, cell - 2);
            ctx.strokeStyle = '#22C55E';
            ctx.lineWidth = 2;
            ctx.strokeRect(x + 2.5, y + 2.5, cell - 5, cell - 5);
            ctx.fillStyle = '#4ADE80';
            ctx.beginPath();
            ctx.arc(x + cell / 2, y + cell / 2, cell * 0.24, 0, Math.PI * 2);
            ctx.fill();
          } else {
            // Very subtle exit corner beacon on the maze edge
            ctx.fillStyle = 'rgba(34, 197, 94, 0.35)';
            ctx.beginPath();
            ctx.arc(x + cell / 2, y + cell / 2, Math.max(2.5, cell * 0.18), 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // Walls drawn ONLY for visible cells within radius 2
        if (visible) {
          const mask = maze.openMask[idx];
          ctx.strokeStyle = '#7DD3FC';
          ctx.lineWidth = Math.max(2, cell * 0.13);
          ctx.lineCap = 'round';
          ctx.beginPath();
          if ((mask & DIR_N) === 0) {
            ctx.moveTo(x, y);
            ctx.lineTo(x + cell, y);
          }
          if ((mask & DIR_E) === 0) {
            ctx.moveTo(x + cell, y);
            ctx.lineTo(x + cell, y + cell);
          }
          if ((mask & DIR_S) === 0) {
            ctx.moveTo(x, y + cell);
            ctx.lineTo(x + cell, y + cell);
          }
          if ((mask & DIR_W) === 0) {
            ctx.moveTo(x, y);
            ctx.lineTo(x, y + cell);
          }
          ctx.stroke();
        }

        // Player-placed flags remain visible even in fog!
        if (flagSet.has(idx)) {
          ctx.fillStyle = 'rgba(244, 63, 142, 0.22)';
          ctx.beginPath();
          ctx.arc(x + cell / 2, y + cell / 2, cell * 0.42, 0, Math.PI * 2);
          ctx.fill();

          // Crisp flag pole & pennant
          const px = x + cell * 0.34;
          const pyTop = y + cell * 0.2;
          const pyBot = y + cell * 0.82;
          ctx.strokeStyle = '#F8FAFC';
          ctx.lineWidth = Math.max(1.5, cell * 0.08);
          ctx.beginPath();
          ctx.moveTo(px, pyTop);
          ctx.lineTo(px, pyBot);
          ctx.stroke();

          ctx.fillStyle = '#F43F8E';
          ctx.beginPath();
          ctx.moveTo(px, pyTop);
          ctx.lineTo(x + cell * 0.82, y + cell * 0.34);
          ctx.lineTo(px, y + cell * 0.5);
          ctx.closePath();
          ctx.fill();
        }
      }
    }

    // 3. Outer maze frame border
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(pad, pad, inner, inner);

    // 4. Player lantern halo & avatar token
    const pCx = pad + (pc + 0.5) * cell;
    const pCy = pad + (pr + 0.5) * cell;
    const grad = ctx.createRadialGradient(pCx, pCy, cell * 0.1, pCx, pCy, cell * 2.6);
    grad.addColorStop(0, 'rgba(251, 191, 36, 0.28)');
    grad.addColorStop(1, 'rgba(251, 191, 36, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(pCx, pCy, cell * 2.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FBBF24';
    ctx.beginPath();
    ctx.arc(pCx, pCy, cell * 0.33, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FEF3C7';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.restore();
  }, [maze, state]);

  const getCellFromClient = (clientX: number, clientY: number): number | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const pad = 6;
    const inner = rect.width - pad * 2;
    const x = clientX - rect.left - pad;
    const y = clientY - rect.top - pad;
    if (x < 0 || y < 0 || x >= inner || y >= inner) return null;
    const c = Math.min(MAZE_SIZE - 1, Math.max(0, Math.floor((x / inner) * MAZE_SIZE)));
    const r = Math.min(MAZE_SIZE - 1, Math.max(0, Math.floor((y / inner) * MAZE_SIZE)));
    return r * MAZE_SIZE + c;
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (e.button === 2) return;
    pointerDownRef.current = {
      x: e.clientX,
      y: e.clientY,
      cellIdx: getCellFromClient(e.clientX, e.clientY),
    };
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const start = pointerDownRef.current;
    pointerDownRef.current = null;
    if (!start || disabled || finishedRef.current) return;

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    const dist = Math.hypot(dx, dy);

    if (dist >= 18) {
      // Swipe gesture moves 1 step
      if (Math.abs(dx) > Math.abs(dy)) {
        tryMove(0, dx > 0 ? 1 : -1);
      } else {
        tryMove(dy > 0 ? 1 : -1, 0);
      }
      return;
    }

    const cellIdx = start.cellIdx;
    if (cellIdx === null) return;

    const pr = Math.floor(state.playerIdx / MAZE_SIZE);
    const pc = state.playerIdx % MAZE_SIZE;
    const r = Math.floor(cellIdx / MAZE_SIZE);
    const c = cellIdx % MAZE_SIZE;
    const visible = Math.max(Math.abs(r - pr), Math.abs(c - pc)) <= VISION_RADIUS;

    if (flagMode) {
      if (visible || state.flags.includes(cellIdx)) {
        toggleFlagAt(cellIdx);
      }
      return;
    }

    // Tap an existing flag outside orthogonal step -> quick remove
    if (state.flags.includes(cellIdx) && Math.abs(r - pr) + Math.abs(c - pc) !== 1) {
      toggleFlagAt(cellIdx);
      return;
    }

    // Tap adjacent cell -> move 1 step
    if (Math.abs(r - pr) + Math.abs(c - pc) === 1) {
      tryMove(r - pr, c - pc);
    }
  };

  const handleContextMenu = (e: ReactMouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    if (disabled || finishedRef.current) return;
    const cellIdx = getCellFromClient(e.clientX, e.clientY);
    if (cellIdx === null) return;
    const pr = Math.floor(state.playerIdx / MAZE_SIZE);
    const pc = state.playerIdx % MAZE_SIZE;
    const r = Math.floor(cellIdx / MAZE_SIZE);
    const c = cellIdx % MAZE_SIZE;
    const visible = Math.max(Math.abs(r - pr), Math.abs(c - pc)) <= VISION_RADIUS;
    if (visible || state.flags.includes(cellIdx)) {
      toggleFlagAt(cellIdx);
    }
  };

  return (
    <div className="w-full max-w-[780px] flex flex-col items-center gap-3.5 select-none">
      {/* Top Info & Flag Controls */}
      <div className="w-full flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-2xl bg-[#162447]/95 border border-slate-400/15">
        <div className="flex flex-wrap items-center gap-2.5 text-xs sm:text-sm">
          <span className="inline-flex items-center gap-1.5 font-bold text-[#06B6D4]">
            <Compass className="w-4 h-4 shrink-0" />
            <span>Cổng ra: {maze.exitDirectionLabel}</span>
          </span>
          <span className="text-slate-500">·</span>
          <span className="font-mono tabular-nums text-slate-200 font-semibold">
            {state.stepCount} bước
          </span>
          <span className="text-slate-500">·</span>
          <span className="font-mono tabular-nums text-[#F43F8E] font-bold">
            Cờ: {state.flags.length}/{MAX_FLAGS}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={disabled}
            onClick={() => toggleFlagAt(state.playerIdx)}
            className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              isFlagAtPlayer
                ? 'bg-[#F43F8E]/20 border-[#F43F8E] text-[#F9A8D4]'
                : 'bg-[#0F1B35] hover:bg-[#1E305C] border-slate-400/20 text-slate-200'
            }`}
          >
            <Flag className="w-3.5 h-3.5 shrink-0" />
            <span>{isFlagAtPlayer ? 'Gỡ cờ ở đây' : 'Cắm cờ ở đây (F)'}</span>
          </button>

          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              sound.playClick();
              setFlagMode((v) => !v);
            }}
            aria-pressed={flagMode}
            className={`min-h-[40px] px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              flagMode
                ? 'bg-[#FBBF24] border-[#FBBF24] text-[#0A1224]'
                : 'bg-[#0F1B35] hover:bg-[#1E305C] border-slate-400/20 text-slate-300'
            }`}
            title="Chạm ô sáng hoặc cờ để cắm/gỡ cờ"
          >
            <span>{flagMode ? 'Đang chọn cắm cờ' : 'Chế độ cờ'}</span>
          </button>
        </div>
      </div>

      {/* Main Split: 25x25 Maze Canvas + Controls / Legend Sidebar */}
      <div className="w-full flex flex-col md:flex-row items-center md:items-start justify-center gap-5">
        <div className="w-full max-w-[490px] flex flex-col items-center gap-2">
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerUp={handlePointerUp}
            onContextMenu={handleContextMenu}
            className="w-full aspect-square rounded-3xl border border-slate-400/20 shadow-2xl touch-none cursor-crosshair bg-[#060C1A]"
            aria-label="Bản đồ mê cung sương mù 25x25"
          />
        </div>

        {/* Right Controls & Legend */}
        <aside className="w-full max-w-[490px] md:w-[250px] rounded-3xl bg-[#162447]/95 border border-slate-400/15 p-4 space-y-4 shrink-0">
          {/* Tactile D-Pad */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="font-bold text-slate-200">Điều hướng</span>
              <span>WASD / Phím mũi tên</span>
            </div>
            <div className="grid grid-cols-3 gap-2 max-w-[192px] mx-auto pt-1">
              <div />
              <button
                type="button"
                disabled={disabled}
                onClick={() => tryMove(-1, 0)}
                className="h-12 rounded-xl bg-[#0F1B35] hover:bg-[#1E305C] active:scale-95 border border-slate-400/20 text-white flex items-center justify-center transition-transform"
                aria-label="Đi lên"
              >
                <ArrowUp className="w-5 h-5" />
              </button>
              <div />
              <button
                type="button"
                disabled={disabled}
                onClick={() => tryMove(0, -1)}
                className="h-12 rounded-xl bg-[#0F1B35] hover:bg-[#1E305C] active:scale-95 border border-slate-400/20 text-white flex items-center justify-center transition-transform"
                aria-label="Sang trái"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => tryMove(1, 0)}
                className="h-12 rounded-xl bg-[#0F1B35] hover:bg-[#1E305C] active:scale-95 border border-slate-400/20 text-white flex items-center justify-center transition-transform"
                aria-label="Đi xuống"
              >
                <ArrowDown className="w-5 h-5" />
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => tryMove(0, 1)}
                className="h-12 rounded-xl bg-[#0F1B35] hover:bg-[#1E305C] active:scale-95 border border-slate-400/20 text-white flex items-center justify-center transition-transform"
                aria-label="Sang phải"
              >
                <ArrowRight className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-400/15 space-y-2 text-xs text-slate-300 leading-relaxed">
            <div className="flex items-center gap-2.5">
              <span className="w-3.5 h-3.5 rounded-full bg-[#FBBF24] ring-2 ring-[#FEF3C7]/60 shrink-0" />
              <span>Vị trí của bạn (tầm nhìn 2 ô)</span>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="w-3.5 h-3.5 rounded-full bg-[#2DD4BF]/80 shrink-0" />
              <span>Dấu vết mờ dần sau 25 bước</span>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="w-3.5 h-3.5 rounded-full bg-[#F43F8E] shrink-0" />
              <span>Cờ đánh dấu ngã rẽ (luôn sáng)</span>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="w-3.5 h-3.5 rounded bg-[#22C55E] shrink-0" />
              <span>Cổng thoát ({maze.exitDirectionLabel})</span>
            </div>
          </div>

          <p className="text-[11px] text-slate-400 leading-relaxed border-t border-slate-400/10 pt-2.5">
            Vuốt trên bản đồ hoặc chạm ô kế bên để di chuyển. Chuột phải hoặc bật Chế độ cờ để cắm/gỡ tối đa 3 cờ.
          </p>
        </aside>
      </div>
    </div>
  );
});
