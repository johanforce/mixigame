import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Eye, Maximize2, Route, X } from 'lucide-react';
import { GAME_BY_ID } from '../shared/types';
import type { GameType, RoomPublicState } from '../shared/types';
import {
  buildSnapshotKey,
  loadRoundResultSnapshot,
  loadRoundSnapshot,
} from '../utils/storage';
import { sound } from '../utils/sound';
import { generateMediumSudoku, SUDOKU_CELLS } from '../games/sudokuEngine';
import type { SudokuSnapshot } from '../games/SudokuGame';
import { generateYinYangMedium } from '../games/YinYangGame';
import type { YinYangPuzzle, YinYangSnapshot } from '../games/YinYangGame';
import { generateTentsMedium } from '../games/TentsGame';
import type { TentsPuzzle, TentsSnapshot } from '../games/TentsGame';
import { generateShingokiPuzzle, getEdgeEndpoints } from '../games/ShingokiGame';
import type { ShingokiPuzzle, ShingokiSnapshot } from '../games/ShingokiGame';
import {
  DIR_E,
  DIR_N,
  DIR_S,
  DIR_W,
  generateFogMaze,
  MAZE_SIZE,
} from '../games/FogMazeGame';
import type { FogMazeSnapshot, MazeData } from '../games/FogMazeGame';

export type PreviewableResultGame =
  | 'sudoku'
  | 'yinyang'
  | 'tents'
  | 'shingoki'
  | 'fogmaze'
  | 'fogmaze3d';

const PREVIEWABLE_GAMES = new Set<GameType>([
  'sudoku',
  'yinyang',
  'tents',
  'shingoki',
  'fogmaze',
  'fogmaze3d',
]);

export function isPreviewableResultGame(gameType: GameType): gameType is PreviewableResultGame {
  return PREVIEWABLE_GAMES.has(gameType);
}

type BoardViewMode = 'player' | 'solution';
type MazeLayerMode = 'both' | 'player' | 'optimal';

interface ResolvedBoardData {
  gameType: PreviewableResultGame;
  hasPlayerBoard: boolean;
  sudoku?: {
    puzzle: number[];
    solution: number[];
    snapshot: SudokuSnapshot | null;
  };
  yinyang?: {
    puzzle: YinYangPuzzle;
    snapshot: YinYangSnapshot | null;
  };
  tents?: {
    puzzle: TentsPuzzle;
    snapshot: TentsSnapshot | null;
  };
  shingoki?: {
    puzzle: ShingokiPuzzle;
    snapshot: ShingokiSnapshot | null;
  };
  fogmaze?: {
    maze: MazeData;
    optimalPath: number[];
    snapshot: FogMazeSnapshot | null;
  };
}

function computeMazeOptimalPath(maze: MazeData): number[] {
  const path: number[] = [maze.startIdx];
  let cur = maze.startIdx;
  let guard = 0;
  while (cur !== maze.exitIdx && guard < MAZE_SIZE * MAZE_SIZE) {
    guard += 1;
    const targetDist = maze.distToExit[cur] - 1;
    if (targetDist < 0) break;
    const mask = maze.openMask[cur];
    const r = Math.floor(cur / MAZE_SIZE);
    const c = cur % MAZE_SIZE;
    let nextCell = -1;
    if ((mask & DIR_N) !== 0 && r > 0 && maze.distToExit[cur - MAZE_SIZE] === targetDist) {
      nextCell = cur - MAZE_SIZE;
    } else if ((mask & DIR_E) !== 0 && c < MAZE_SIZE - 1 && maze.distToExit[cur + 1] === targetDist) {
      nextCell = cur + 1;
    } else if ((mask & DIR_S) !== 0 && r < MAZE_SIZE - 1 && maze.distToExit[cur + MAZE_SIZE] === targetDist) {
      nextCell = cur + MAZE_SIZE;
    } else if ((mask & DIR_W) !== 0 && c > 0 && maze.distToExit[cur - 1] === targetDist) {
      nextCell = cur - 1;
    }
    if (nextCell === -1) break;
    path.push(nextCell);
    cur = nextCell;
  }
  return path;
}

function isValidSudokuSnapshot(
  raw: unknown,
  puzzle: number[],
): raw is SudokuSnapshot {
  if (!raw || typeof raw !== 'object') return false;
  const s = raw as Partial<SudokuSnapshot>;
  if (!Array.isArray(s.values) || s.values.length !== SUDOKU_CELLS) return false;
  return s.values.some((v, idx) => puzzle[idx] === 0 && typeof v === 'number' && v >= 1 && v <= 9);
}

function isValidYinYangSnapshot(
  raw: unknown,
  puzzle: YinYangPuzzle,
): raw is YinYangSnapshot {
  if (!raw || typeof raw !== 'object') return false;
  const s = raw as Partial<YinYangSnapshot>;
  if (!Array.isArray(s.cells) || s.cells.length !== 36) return false;
  return s.cells.some((v, idx) => puzzle.clues[idx] === -1 && (v === 0 || v === 1));
}

function isValidTentsSnapshot(raw: unknown): raw is TentsSnapshot {
  if (!raw || typeof raw !== 'object') return false;
  const s = raw as Partial<TentsSnapshot>;
  if (!Array.isArray(s.marks) || s.marks.length !== 64) return false;
  return s.marks.some((v) => v === 1 || v === 2);
}

function isValidShingokiSnapshot(raw: unknown): raw is ShingokiSnapshot {
  if (!raw || typeof raw !== 'object') return false;
  const s = raw as Partial<ShingokiSnapshot>;
  if (!Array.isArray(s.edges) || s.edges.length !== 60) return false;
  return s.edges.some((v) => v === 1 || v === 2);
}

function isValidFogMazeSnapshot(raw: unknown): raw is FogMazeSnapshot {
  if (!raw || typeof raw !== 'object') return false;
  const s = raw as Partial<FogMazeSnapshot>;
  return (
    typeof s.playerIdx === 'number' &&
    typeof s.stepCount === 'number' &&
    Array.isArray(s.visitedStep) &&
    s.visitedStep.length === MAZE_SIZE * MAZE_SIZE
  );
}

/* -------------------------------------------------------------------------- */
/*                               Mini Thumbnails                              */
/* -------------------------------------------------------------------------- */

function SudokuMiniThumb({
  puzzle,
  values,
}: {
  puzzle: number[];
  values: number[];
}) {
  return (
    <div className="w-full h-full grid grid-cols-9 bg-[#070D1C] rounded-lg overflow-hidden border border-slate-400/30">
      {values.map((v, idx) => {
        const r = Math.floor(idx / 9);
        const c = idx % 9;
        const isGiven = puzzle[idx] !== 0;
        const borderRight = c === 2 || c === 5 ? 'border-r border-r-slate-300/50' : '';
        const borderBottom = r === 2 || r === 5 ? 'border-b border-b-slate-300/50' : '';
        return (
          <div
            key={idx}
            className={`flex items-center justify-center text-[7px] leading-none font-mono font-bold ${borderRight} ${borderBottom} ${
              isGiven
                ? 'text-white bg-white/10'
                : v > 0
                  ? 'text-[#2DD4BF]'
                  : 'text-transparent'
            }`}
          >
            {v > 0 ? v : ''}
          </div>
        );
      })}
    </div>
  );
}

function YinYangMiniThumb({ cells }: { cells: number[] }) {
  return (
    <div className="w-full h-full grid grid-cols-6 gap-[2px] p-1 bg-[#070D1C] rounded-lg border border-slate-400/25">
      {cells.map((v, idx) => (
        <div
          key={idx}
          className="flex items-center justify-center rounded-[2px] bg-[#162447]/65"
        >
          {v === 0 && <span className="w-2 h-2 rounded-full bg-slate-100" />}
          {v === 1 && (
            <span className="w-2 h-2 rounded-full bg-[#040814] border border-slate-400/70" />
          )}
        </div>
      ))}
    </div>
  );
}

function TentsMiniThumb({
  treeSet,
  tentSet,
}: {
  treeSet: Set<number>;
  tentSet: Set<number>;
}) {
  return (
    <div className="w-full h-full grid grid-cols-8 gap-[1.5px] p-1 bg-[#070D1C] rounded-lg border border-slate-400/25">
      {Array.from({ length: 64 }, (_, idx) => {
        const isTree = treeSet.has(idx);
        const isTent = tentSet.has(idx);
        return (
          <div
            key={idx}
            className={`rounded-[1.5px] ${
              isTree
                ? 'bg-[#10B981]'
                : isTent
                  ? 'bg-[#FBBF24]'
                  : 'bg-[#162447]/70'
            }`}
          />
        );
      })}
    </div>
  );
}

function ShingokiMiniThumb({
  puzzle,
  edges,
}: {
  puzzle: ShingokiPuzzle;
  edges: number[];
}) {
  const step = 12;
  const offset = 6;
  return (
    <svg
      viewBox="0 0 72 72"
      className="w-full h-full bg-[#070D1C] rounded-lg border border-slate-400/25"
      aria-hidden="true"
    >
      {/* Subtle 5x5 grid */}
      {Array.from({ length: 6 }, (_, i) => {
        const pos = offset + i * step;
        return (
          <g key={i}>
            <line
              x1={offset}
              y1={pos}
              x2={offset + 5 * step}
              y2={pos}
              stroke="rgba(148,163,184,0.16)"
              strokeWidth={0.7}
            />
            <line
              x1={pos}
              y1={offset}
              x2={pos}
              y2={offset + 5 * step}
              stroke="rgba(148,163,184,0.16)"
              strokeWidth={0.7}
            />
          </g>
        );
      })}
      {/* Loop edges */}
      {edges.map((mark, eIdx) => {
        if (mark !== 1) return null;
        const [v1, v2] = getEdgeEndpoints(eIdx);
        const x1 = offset + (v1 % 6) * step;
        const y1 = offset + Math.floor(v1 / 6) * step;
        const x2 = offset + (v2 % 6) * step;
        const y2 = offset + Math.floor(v2 / 6) * step;
        return (
          <line
            key={eIdx}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke="#2DD4BF"
            strokeWidth={2.4}
            strokeLinecap="round"
          />
        );
      })}
      {/* Clues */}
      {puzzle.clues.map((clue) => (
        <circle
          key={clue.vIdx}
          cx={offset + clue.c * step}
          cy={offset + clue.r * step}
          r={2.4}
          fill={clue.color === 'white' ? '#F8FAFC' : '#0A1224'}
          stroke={clue.color === 'white' ? '#0A1224' : '#94A3B8'}
          strokeWidth={0.8}
        />
      ))}
    </svg>
  );
}

function FogMazeMiniThumb({
  maze,
  optimalPath,
  snapshot,
}: {
  maze: MazeData;
  optimalPath: number[];
  snapshot: FogMazeSnapshot | null;
}) {
  const cellPx = 4;
  const size = MAZE_SIZE * cellPx; // 100
  const pathPoints = optimalPath
    .map((idx) => {
      const r = Math.floor(idx / MAZE_SIZE);
      const c = idx % MAZE_SIZE;
      return `${c * cellPx + cellPx / 2},${r * cellPx + cellPx / 2}`;
    })
    .join(' ');

  return (
    <svg
      viewBox={`-2 -2 ${size + 4} ${size + 4}`}
      className="w-full h-full bg-[#070D1C] rounded-lg border border-slate-400/25"
      aria-hidden="true"
    >
      {/* Visited cells highlight */}
      {snapshot?.visitedStep.map((stepVal, idx) => {
        if (stepVal < 0) return null;
        const r = Math.floor(idx / MAZE_SIZE);
        const c = idx % MAZE_SIZE;
        return (
          <rect
            key={`v-${idx}`}
            x={c * cellPx}
            y={r * cellPx}
            width={cellPx}
            height={cellPx}
            fill="rgba(45,212,191,0.34)"
          />
        );
      })}

      {/* Optimal shortest path */}
      {optimalPath.length > 1 && (
        <polyline
          points={pathPoints}
          fill="none"
          stroke="#FBBF24"
          strokeWidth={1.35}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      )}

      {/* Maze walls */}
      {Array.from({ length: MAZE_SIZE * MAZE_SIZE }, (_, idx) => {
        const r = Math.floor(idx / MAZE_SIZE);
        const c = idx % MAZE_SIZE;
        const mask = maze.openMask[idx];
        const x = c * cellPx;
        const y = r * cellPx;
        return (
          <g key={idx}>
            {r === 0 && (mask & DIR_N) === 0 && (
              <line x1={x} y1={y} x2={x + cellPx} y2={y} stroke="rgba(148,163,184,0.55)" strokeWidth={0.55} />
            )}
            {c === 0 && (mask & DIR_W) === 0 && (
              <line x1={x} y1={y} x2={x} y2={y + cellPx} stroke="rgba(148,163,184,0.55)" strokeWidth={0.55} />
            )}
            {(mask & DIR_E) === 0 && (
              <line x1={x + cellPx} y1={y} x2={x + cellPx} y2={y + cellPx} stroke="rgba(148,163,184,0.55)" strokeWidth={0.55} />
            )}
            {(mask & DIR_S) === 0 && (
              <line x1={x} y1={y + cellPx} x2={x + cellPx} y2={y + cellPx} stroke="rgba(148,163,184,0.55)" strokeWidth={0.55} />
            )}
          </g>
        );
      })}

      {/* Start & Exit */}
      <circle
        cx={(maze.startIdx % MAZE_SIZE) * cellPx + cellPx / 2}
        cy={Math.floor(maze.startIdx / MAZE_SIZE) * cellPx + cellPx / 2}
        r={2.1}
        fill="#2DD4BF"
      />
      <circle
        cx={(maze.exitIdx % MAZE_SIZE) * cellPx + cellPx / 2}
        cy={Math.floor(maze.exitIdx / MAZE_SIZE) * cellPx + cellPx / 2}
        r={2.4}
        fill="#22C55E"
      />
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/*                             Full Board Renderers                           */
/* -------------------------------------------------------------------------- */

function SudokuFullBoard({
  puzzle,
  solution,
  snapshot,
  viewMode,
}: {
  puzzle: number[];
  solution: number[];
  snapshot: SudokuSnapshot | null;
  viewMode: BoardViewMode;
}) {
  const showPlayer = viewMode === 'player' && snapshot !== null;
  const displayValues = showPlayer ? snapshot.values : solution;

  let correctCount = 0;
  let wrongCount = 0;
  if (showPlayer) {
    for (let i = 0; i < SUDOKU_CELLS; i += 1) {
      if (puzzle[i] === 0 && displayValues[i] > 0) {
        if (displayValues[i] === solution[i]) correctCount += 1;
        else wrongCount += 1;
      }
    }
  }

  return (
    <div className="w-full flex flex-col items-center gap-3">
      <div className="w-full max-w-[380px] aspect-square grid grid-cols-9 bg-[#0A1224] border-2 border-slate-300/60 rounded-xl overflow-hidden select-none">
        {displayValues.map((val, idx) => {
          const r = Math.floor(idx / 9);
          const c = idx % 9;
          const isGiven = puzzle[idx] !== 0;
          const isWrong = showPlayer && !isGiven && val > 0 && val !== solution[idx];
          const borderRight =
            c === 2 || c === 5
              ? 'border-r-2 border-r-slate-300/60'
              : c < 8
                ? 'border-r border-r-slate-400/20'
                : '';
          const borderBottom =
            r === 2 || r === 5
              ? 'border-b-2 border-b-slate-300/60'
              : r < 8
                ? 'border-b border-b-slate-400/20'
                : '';

          return (
            <div
              key={idx}
              className={`flex items-center justify-center font-mono text-base sm:text-lg font-extrabold ${borderRight} ${borderBottom} ${
                isGiven
                  ? 'text-white bg-white/[0.06]'
                  : isWrong
                    ? 'text-[#FB7185] bg-[#EF4444]/15'
                    : showPlayer
                      ? 'text-[#2DD4BF]'
                      : 'text-[#A78BFA]'
              }`}
            >
              {val > 0 ? val : ''}
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-center gap-4 text-xs text-slate-300">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-white/15 border border-slate-400/40 inline-block" />
          Số đề bài
        </span>
        {showPlayer ? (
          <>
            <span className="inline-flex items-center gap-1.5 text-[#2DD4BF] font-semibold">
              <span className="w-3 h-3 rounded bg-[#2DD4BF]/30 border border-[#2DD4BF] inline-block" />
              Điền đúng ({correctCount})
            </span>
            {wrongCount > 0 && (
              <span className="inline-flex items-center gap-1.5 text-[#FB7185] font-semibold">
                <span className="w-3 h-3 rounded bg-[#EF4444]/30 border border-[#FB7185] inline-block" />
                Điền sai ({wrongCount})
              </span>
            )}
          </>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-[#A78BFA] font-semibold">
            <span className="w-3 h-3 rounded bg-[#A78BFA]/30 border border-[#A78BFA] inline-block" />
            Đáp án hoàn chỉnh
          </span>
        )}
      </div>
    </div>
  );
}

function YinYangFullBoard({
  puzzle,
  snapshot,
  viewMode,
}: {
  puzzle: YinYangPuzzle;
  snapshot: YinYangSnapshot | null;
  viewMode: BoardViewMode;
}) {
  const showPlayer = viewMode === 'player' && snapshot !== null;
  const cells = showPlayer ? snapshot.cells : puzzle.solution;

  return (
    <div className="w-full flex flex-col items-center gap-3">
      <div className="w-full max-w-[330px] aspect-square grid grid-cols-6 gap-1.5 p-3 bg-[#0A1224] border border-slate-400/25 rounded-2xl select-none">
        {cells.map((v, idx) => {
          const isClue = puzzle.clues[idx] !== -1;
          const isWrong = showPlayer && !isClue && (v === 0 || v === 1) && v !== puzzle.solution[idx];
          return (
            <div
              key={idx}
              className={`rounded-xl flex items-center justify-center relative border ${
                isWrong
                  ? 'bg-[#EF4444]/15 border-[#FB7185]/60'
                  : isClue
                    ? 'bg-[#1D2F59] border-[#FBBF24]/45'
                    : 'bg-[#162447]/80 border-slate-400/15'
              }`}
            >
              {v === 0 && (
                <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-slate-100 border-2 border-white shadow-inner" />
              )}
              {v === 1 && (
                <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-[#050A18] border-2 border-slate-400/75 shadow-md" />
              )}
              {isClue && (
                <span
                  className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-[#FBBF24]"
                  aria-hidden="true"
                />
              )}
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-center gap-4 text-xs text-slate-300">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-full bg-slate-100 inline-block" />
          Quân Dương (Trắng)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-full bg-[#050A18] border border-slate-400 inline-block" />
          Quân Âm (Đen)
        </span>
        <span className="inline-flex items-center gap-1.5 text-[#FBBF24]">
          <span className="w-2 h-2 rounded-full bg-[#FBBF24] inline-block" />
          Ô cố định
        </span>
      </div>
    </div>
  );
}

function TentsFullBoard({
  puzzle,
  snapshot,
  viewMode,
}: {
  puzzle: TentsPuzzle;
  snapshot: TentsSnapshot | null;
  viewMode: BoardViewMode;
}) {
  const showPlayer = viewMode === 'player' && snapshot !== null;
  const solSet = useMemo(() => new Set(puzzle.solutionTents), [puzzle.solutionTents]);

  return (
    <div className="w-full flex flex-col items-center gap-3">
      <div className="w-full max-w-[380px] select-none">
        {/* Column targets */}
        <div className="grid grid-cols-9 gap-1 mb-1">
          <div />
          {puzzle.colTargets.map((target, c) => (
            <div
              key={c}
              className="h-6 flex items-center justify-center font-mono tabular-nums text-xs sm:text-sm font-extrabold text-slate-200"
            >
              {target}
            </div>
          ))}
        </div>

        {/* 8 rows */}
        <div className="space-y-1">
          {puzzle.rowTargets.map((rowTarget, r) => (
            <div key={r} className="grid grid-cols-9 gap-1 items-center">
              <div className="h-8 sm:h-9 flex items-center justify-center font-mono tabular-nums text-xs sm:text-sm font-extrabold text-slate-200">
                {rowTarget}
              </div>
              {Array.from({ length: 8 }, (_, c) => {
                const idx = r * 8 + c;
                const isTree = puzzle.treeSet.has(idx);
                const playerMark = showPlayer ? snapshot.marks[idx] : 0;
                const isTent = showPlayer ? playerMark === 1 : solSet.has(idx);
                const isGrass = showPlayer && playerMark === 2;
                const isWrongTent = showPlayer && isTent && !solSet.has(idx);

                return (
                  <div
                    key={c}
                    className={`aspect-square rounded-lg flex items-center justify-center border text-base sm:text-lg ${
                      isTree
                        ? 'bg-[#10B981]/20 border-[#10B981]/45'
                        : isWrongTent
                          ? 'bg-[#EF4444]/15 border-[#FB7185]/60'
                          : isTent
                            ? 'bg-[#FBBF24]/18 border-[#FBBF24]/55'
                            : isGrass
                              ? 'bg-[#0A1224] border-slate-500/20'
                              : 'bg-[#162447]/80 border-slate-400/15'
                    }`}
                  >
                    {isTree ? (
                      <span aria-label="Cây">🌲</span>
                    ) : isTent ? (
                      <span aria-label="Lều">⛺</span>
                    ) : isGrass ? (
                      <span className="text-xs font-bold text-slate-500">×</span>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-4 text-xs text-slate-300">
        <span>🌲 Cây ({puzzle.treeCount})</span>
        <span>⛺ Lều ({puzzle.treeCount})</span>
        {showPlayer && <span className="text-slate-400">× Đánh dấu cỏ</span>}
      </div>
    </div>
  );
}

function ShingokiFullBoard({
  puzzle,
  snapshot,
  viewMode,
}: {
  puzzle: ShingokiPuzzle;
  snapshot: ShingokiSnapshot | null;
  viewMode: BoardViewMode;
}) {
  const showPlayer = viewMode === 'player' && snapshot !== null;
  const solutionSet = useMemo(() => new Set(puzzle.solutionEdges), [puzzle.solutionEdges]);

  const PAD = 28;
  const CELL_PX = 64;
  const VIEW_SIZE = 5 * CELL_PX + PAD * 2; // 376

  return (
    <div className="w-full flex flex-col items-center gap-3">
      <svg
        viewBox={`0 0 ${VIEW_SIZE} ${VIEW_SIZE}`}
        className="w-full max-w-[350px] aspect-square bg-[#0A1224] rounded-2xl border border-slate-400/25 select-none"
        role="img"
        aria-label="Kết quả bàn cờ Shingoki 5×5"
      >
        {/* Base grid */}
        {Array.from({ length: 6 }, (_, i) => {
          const pos = PAD + i * CELL_PX;
          return (
            <g key={i}>
              <line
                x1={PAD}
                y1={pos}
                x2={PAD + 5 * CELL_PX}
                y2={pos}
                stroke="rgba(148,163,184,0.18)"
                strokeWidth={1.5}
              />
              <line
                x1={pos}
                y1={PAD}
                x2={pos}
                y2={PAD + 5 * CELL_PX}
                stroke="rgba(148,163,184,0.18)"
                strokeWidth={1.5}
              />
            </g>
          );
        })}

        {/* Crossed-out marks in player view */}
        {showPlayer &&
          snapshot.edges.map((mark, eIdx) => {
            if (mark !== 2) return null;
            const [v1, v2] = getEdgeEndpoints(eIdx);
            const mx = PAD + (((v1 % 6) + (v2 % 6)) / 2) * CELL_PX;
            const my = PAD + ((Math.floor(v1 / 6) + Math.floor(v2 / 6)) / 2) * CELL_PX;
            return (
              <g key={`x-${eIdx}`} stroke="#EF4444" strokeOpacity={0.55} strokeWidth={2}>
                <line x1={mx - 4} y1={my - 4} x2={mx + 4} y2={my + 4} />
                <line x1={mx + 4} y1={my - 4} x2={mx - 4} y2={my + 4} />
              </g>
            );
          })}

        {/* Loop edges */}
        {Array.from({ length: 60 }, (_, eIdx) => {
          const active = showPlayer ? snapshot.edges[eIdx] === 1 : solutionSet.has(eIdx);
          if (!active) return null;
          const [v1, v2] = getEdgeEndpoints(eIdx);
          const x1 = PAD + (v1 % 6) * CELL_PX;
          const y1 = PAD + Math.floor(v1 / 6) * CELL_PX;
          const x2 = PAD + (v2 % 6) * CELL_PX;
          const y2 = PAD + Math.floor(v2 / 6) * CELL_PX;
          return (
            <line
              key={`e-${eIdx}`}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={showPlayer ? '#22C55E' : '#2DD4BF'}
              strokeWidth={6}
              strokeLinecap="round"
            />
          );
        })}

        {/* Vertices */}
        {Array.from({ length: 36 }, (_, vIdx) => {
          if (puzzle.clueByVert.has(vIdx)) return null;
          const vx = PAD + (vIdx % 6) * CELL_PX;
          const vy = PAD + Math.floor(vIdx / 6) * CELL_PX;
          return (
            <circle
              key={`v-${vIdx}`}
              cx={vx}
              cy={vy}
              r={3}
              fill="rgba(148,163,184,0.45)"
            />
          );
        })}

        {/* Clues */}
        {puzzle.clues.map((clue) => {
          const cx = PAD + clue.c * CELL_PX;
          const cy = PAD + clue.r * CELL_PX;
          const isWhite = clue.color === 'white';
          return (
            <g key={`c-${clue.vIdx}`}>
              <circle
                cx={cx}
                cy={cy}
                r={13}
                fill={isWhite ? '#F8FAFC' : '#0F172A'}
                stroke={isWhite ? '#0F172A' : '#94A3B8'}
                strokeWidth={2.2}
              />
              <text
                x={cx}
                y={cy + 0.5}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={13}
                fontWeight={800}
                fill={isWhite ? '#0F172A' : '#F8FAFC'}
                style={{ fontFamily: 'ui-monospace, monospace' }}
              >
                {clue.value}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="flex flex-wrap items-center justify-center gap-4 text-xs text-slate-300">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-full bg-[#F8FAFC] border border-slate-600 inline-block" />
          Nút Trắng: đi thẳng
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-full bg-[#0F172A] border border-slate-400 inline-block" />
          Nút Đen: rẽ góc 90°
        </span>
      </div>
    </div>
  );
}

function FogMazeFullBoard({
  maze,
  optimalPath,
  snapshot,
  layerMode,
}: {
  maze: MazeData;
  optimalPath: number[];
  snapshot: FogMazeSnapshot | null;
  layerMode: MazeLayerMode;
}) {
  const cellPx = 20;
  const totalPx = MAZE_SIZE * cellPx; // 500
  const showOptimal = layerMode === 'both' || layerMode === 'optimal' || !snapshot;
  const showPlayer = Boolean(snapshot) && (layerMode === 'both' || layerMode === 'player');

  const pathPoints = useMemo(
    () =>
      optimalPath
        .map((idx) => {
          const r = Math.floor(idx / MAZE_SIZE);
          const c = idx % MAZE_SIZE;
          return `${c * cellPx + cellPx / 2},${r * cellPx + cellPx / 2}`;
        })
        .join(' '),
    [optimalPath],
  );

  const visitedCount = useMemo(() => {
    if (!snapshot) return 0;
    let cnt = 0;
    for (let i = 0; i < snapshot.visitedStep.length; i += 1) {
      if (snapshot.visitedStep[i] >= 0) cnt += 1;
    }
    return cnt;
  }, [snapshot]);

  return (
    <div className="w-full flex flex-col items-center gap-3">
      <svg
        viewBox={`-6 -6 ${totalPx + 12} ${totalPx + 12}`}
        className="w-full max-w-[420px] aspect-square bg-[#081022] rounded-2xl border border-slate-400/25 select-none"
        role="img"
        aria-label="Bản đồ mê cung 25×25 không sương mù"
      >
        {/* Visited cells trail */}
        {showPlayer &&
          snapshot &&
          snapshot.visitedStep.map((stepVal, idx) => {
            if (stepVal < 0) return null;
            const r = Math.floor(idx / MAZE_SIZE);
            const c = idx % MAZE_SIZE;
            return (
              <rect
                key={`vis-${idx}`}
                x={c * cellPx + 1}
                y={r * cellPx + 1}
                width={cellPx - 2}
                height={cellPx - 2}
                rx={3}
                fill="rgba(45, 212, 191, 0.24)"
              />
            );
          })}

        {/* Start & Exit cell tiles */}
        <rect
          x={(maze.startIdx % MAZE_SIZE) * cellPx + 1}
          y={Math.floor(maze.startIdx / MAZE_SIZE) * cellPx + 1}
          width={cellPx - 2}
          height={cellPx - 2}
          rx={3}
          fill="rgba(45, 212, 191, 0.38)"
        />
        <rect
          x={(maze.exitIdx % MAZE_SIZE) * cellPx + 1}
          y={Math.floor(maze.exitIdx / MAZE_SIZE) * cellPx + 1}
          width={cellPx - 2}
          height={cellPx - 2}
          rx={3}
          fill="rgba(34, 197, 94, 0.42)"
        />

        {/* Optimal shortest BFS path */}
        {showOptimal && optimalPath.length > 1 && (
          <polyline
            points={pathPoints}
            fill="none"
            stroke="#FBBF24"
            strokeWidth={3.2}
            strokeLinejoin="round"
            strokeLinecap="round"
            strokeOpacity={0.92}
          />
        )}

        {/* Maze Walls */}
        {Array.from({ length: MAZE_SIZE * MAZE_SIZE }, (_, idx) => {
          const r = Math.floor(idx / MAZE_SIZE);
          const c = idx % MAZE_SIZE;
          const mask = maze.openMask[idx];
          const x = c * cellPx;
          const y = r * cellPx;
          return (
            <g key={`w-${idx}`} stroke="#94A3B8" strokeOpacity={0.68} strokeWidth={1.6} strokeLinecap="square">
              {r === 0 && (mask & DIR_N) === 0 && <line x1={x} y1={y} x2={x + cellPx} y2={y} />}
              {c === 0 && (mask & DIR_W) === 0 && <line x1={x} y1={y} x2={x} y2={y + cellPx} />}
              {(mask & DIR_E) === 0 && (
                <line x1={x + cellPx} y1={y} x2={x + cellPx} y2={y + cellPx} />
              )}
              {(mask & DIR_S) === 0 && (
                <line x1={x} y1={y + cellPx} x2={x + cellPx} y2={y + cellPx} />
              )}
            </g>
          );
        })}

        {/* Flags placed by player */}
        {showPlayer &&
          snapshot?.flags.map((fIdx) => {
            const fx = (fIdx % MAZE_SIZE) * cellPx + cellPx / 2;
            const fy = Math.floor(fIdx / MAZE_SIZE) * cellPx + cellPx / 2;
            return (
              <circle
                key={`flag-${fIdx}`}
                cx={fx}
                cy={fy}
                r={4.2}
                fill="#F43F8E"
                stroke="#081022"
                strokeWidth={1.5}
              />
            );
          })}

        {/* Player last position if stopped before exit */}
        {showPlayer && snapshot && snapshot.playerIdx !== maze.exitIdx && (
          <circle
            cx={(snapshot.playerIdx % MAZE_SIZE) * cellPx + cellPx / 2}
            cy={Math.floor(snapshot.playerIdx / MAZE_SIZE) * cellPx + cellPx / 2}
            r={5.5}
            fill="#38BDF8"
            stroke="#081022"
            strokeWidth={1.8}
          />
        )}

        {/* Start S & Exit ★ labels */}
        <text
          x={(maze.startIdx % MAZE_SIZE) * cellPx + cellPx / 2}
          y={Math.floor(maze.startIdx / MAZE_SIZE) * cellPx + cellPx / 2 + 0.5}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={10}
          fontWeight={900}
          fill="#ECFEFF"
        >
          S
        </text>
        <text
          x={(maze.exitIdx % MAZE_SIZE) * cellPx + cellPx / 2}
          y={Math.floor(maze.exitIdx / MAZE_SIZE) * cellPx + cellPx / 2 + 0.5}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={12}
          fontWeight={900}
          fill="#ECFDF5"
        >
          ★
        </text>
      </svg>

      {/* Stats & Legend */}
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs text-slate-300 font-mono tabular-nums">
        <span className="inline-flex items-center gap-1.5 text-[#FBBF24] font-semibold font-sans">
          <span className="w-4 h-1 rounded bg-[#FBBF24] inline-block" />
          Đường ngắn nhất: <strong className="font-mono">{maze.shortestPathLen} bước</strong>
        </span>
        {snapshot && (
          <span className="inline-flex items-center gap-1.5 text-[#2DD4BF] font-semibold font-sans">
            <span className="w-3 h-3 rounded bg-[#2DD4BF]/40 border border-[#2DD4BF] inline-block" />
            Bạn đã đi: <strong className="font-mono">{snapshot.stepCount} bước</strong> ({visitedCount} ô)
          </span>
        )}
        {snapshot && snapshot.flags.length > 0 && (
          <span className="inline-flex items-center gap-1.5 text-[#F43F8E] font-sans font-semibold">
            <span className="w-2.5 h-2.5 rounded-full bg-[#F43F8E] inline-block" />
            Cờ đánh dấu ({snapshot.flags.length})
          </span>
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                         Main Exported Card + Dialog                        */
/* -------------------------------------------------------------------------- */

export function RoundBoardResultPreview({
  room,
  myPlayerId,
}: {
  room: RoomPublicState;
  myPlayerId: string;
}) {
  const round = room.round;
  const gameType = round?.gameType;
  const isSupported = Boolean(round && gameType && isPreviewableResultGame(gameType));

  const myEntry = round?.entries.find((e) => e.playerId === myPlayerId);
  const playerFinished = myEntry?.status === 'finished';

  const snapshotKey = round
    ? buildSnapshotKey(room.id, round.index, round.gameType, round.seed)
    : '';

  const boardData = useMemo<ResolvedBoardData | null>(() => {
    if (!round || !isSupported || !isPreviewableResultGame(round.gameType)) {
      return null;
    }

    const rawSaved =
      loadRoundResultSnapshot<unknown>(snapshotKey) ??
      loadRoundSnapshot<unknown>(snapshotKey);

    if (round.gameType === 'sudoku') {
      const gen = generateMediumSudoku(round.seed);
      const snapshot = isValidSudokuSnapshot(rawSaved, gen.puzzle) ? rawSaved : null;
      return {
        gameType: 'sudoku',
        hasPlayerBoard: snapshot !== null,
        sudoku: {
          puzzle: gen.puzzle,
          solution: gen.solution,
          snapshot,
        },
      };
    }

    if (round.gameType === 'yinyang') {
      const puzzle = generateYinYangMedium(round.seed);
      const snapshot = isValidYinYangSnapshot(rawSaved, puzzle) ? rawSaved : null;
      return {
        gameType: 'yinyang',
        hasPlayerBoard: snapshot !== null,
        yinyang: { puzzle, snapshot },
      };
    }

    if (round.gameType === 'tents') {
      const puzzle = generateTentsMedium(round.seed);
      const snapshot = isValidTentsSnapshot(rawSaved) ? rawSaved : null;
      return {
        gameType: 'tents',
        hasPlayerBoard: snapshot !== null,
        tents: { puzzle, snapshot },
      };
    }

    if (round.gameType === 'shingoki') {
      const puzzle = generateShingokiPuzzle(round.seed);
      const snapshot = isValidShingokiSnapshot(rawSaved) ? rawSaved : null;
      return {
        gameType: 'shingoki',
        hasPlayerBoard: snapshot !== null,
        shingoki: { puzzle, snapshot },
      };
    }

    const maze = generateFogMaze(round.seed);
    const optimalPath = computeMazeOptimalPath(maze);
    const snapshot = isValidFogMazeSnapshot(rawSaved) ? rawSaved : null;
    return {
      gameType: round.gameType === 'fogmaze3d' ? 'fogmaze3d' : 'fogmaze',
      hasPlayerBoard: snapshot !== null,
      fogmaze: { maze, optimalPath, snapshot },
    };
  }, [
    round,
    isSupported,
    snapshotKey,
    room.status,
    myEntry?.status,
    myEntry?.moves,
  ]);

  const [open, setOpen] = useState(false);
  const [viewMode, setViewMode] = useState<BoardViewMode>('player');
  const [mazeLayerMode, setMazeLayerMode] = useState<MazeLayerMode>('both');

  // Reset modal & default tab when round changes
  useEffect(() => {
    setOpen(false);
  }, [snapshotKey]);

  useEffect(() => {
    if (!boardData) return;
    if (!boardData.hasPlayerBoard) {
      setViewMode('solution');
    } else if (playerFinished) {
      setViewMode('player');
    } else {
      setViewMode('player');
    }
    setMazeLayerMode('both');
  }, [boardData, playerFinished]);

  // Escape key dismisses dialog
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open]);

  if (!round || !boardData) return null;

  const game = GAME_BY_ID[round.gameType];
  const effectiveMode: BoardViewMode = boardData.hasPlayerBoard ? viewMode : 'solution';

  const isMazePreview = boardData.gameType === 'fogmaze' || boardData.gameType === 'fogmaze3d';

  const subtitle = (() => {
    if (isMazePreview && boardData.fogmaze) {
      const { maze, snapshot } = boardData.fogmaze;
      if (snapshot) {
        return `Bản đồ 25×25 không sương mù · Bạn đi ${snapshot.stepCount} bước · Ngắn nhất ${maze.shortestPathLen} bước`;
      }
      return `Mở bản đồ mê cung 25×25 không sương mù · Đường ngắn nhất ${maze.shortestPathLen} bước`;
    }
    if (playerFinished && boardData.hasPlayerBoard) {
      return 'Bài giải hoàn chỉnh của bạn · Bấm để mở xem lớn';
    }
    if (boardData.hasPlayerBoard) {
      return 'Xem lại bài làm của bạn và đối chiếu đáp án chuẩn';
    }
    return 'Bấm để mở xem đáp án hoàn chỉnh của bàn chơi';
  })();

  const renderThumbnail = () => {
    if (boardData.gameType === 'sudoku' && boardData.sudoku) {
      const vals = boardData.sudoku.snapshot
        ? boardData.sudoku.snapshot.values
        : boardData.sudoku.solution;
      return <SudokuMiniThumb puzzle={boardData.sudoku.puzzle} values={vals} />;
    }
    if (boardData.gameType === 'yinyang' && boardData.yinyang) {
      const cells = boardData.yinyang.snapshot
        ? boardData.yinyang.snapshot.cells
        : boardData.yinyang.puzzle.solution;
      return <YinYangMiniThumb cells={cells} />;
    }
    if (boardData.gameType === 'tents' && boardData.tents) {
      const tentSet = boardData.tents.snapshot
        ? new Set(
            boardData.tents.snapshot.marks
              .map((m, idx) => (m === 1 ? idx : -1))
              .filter((idx) => idx >= 0),
          )
        : new Set(boardData.tents.puzzle.solutionTents);
      return <TentsMiniThumb treeSet={boardData.tents.puzzle.treeSet} tentSet={tentSet} />;
    }
    if (boardData.gameType === 'shingoki' && boardData.shingoki) {
      let edges: number[];
      if (boardData.shingoki.snapshot) {
        edges = boardData.shingoki.snapshot.edges;
      } else {
        edges = new Array<number>(60).fill(0);
        for (const e of boardData.shingoki.puzzle.solutionEdges) {
          edges[e] = 1;
        }
      }
      return <ShingokiMiniThumb puzzle={boardData.shingoki.puzzle} edges={edges} />;
    }
    if (isMazePreview && boardData.fogmaze) {
      return (
        <FogMazeMiniThumb
          maze={boardData.fogmaze.maze}
          optimalPath={boardData.fogmaze.optimalPath}
          snapshot={boardData.fogmaze.snapshot}
        />
      );
    }
    return null;
  };

  return (
    <>
      {/* Clickable Preview Card on ResultsScreen */}
      <button
        type="button"
        onClick={() => {
          sound.playClick();
          setOpen(true);
        }}
        className="w-full rounded-3xl bg-[#132E21] hover:bg-[#1A3D2C] border border-[#F5C451]/25 hover:border-[#F5C451]/60 p-4 sm:p-5 flex items-center gap-4 text-left transition-all shadow-lg group cursor-pointer"
      >
        <div className="w-20 h-20 sm:w-24 sm:h-24 shrink-0 rounded-2xl bg-[#0A1C13] border border-[#F5C451]/25 p-1.5 shadow-inner group-hover:scale-[1.03] transition-transform">
          {renderThumbnail()}
        </div>

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-2 text-xs font-bold text-[#F5C451]">
            {isMazePreview ? (
              <Route className="w-3.5 h-3.5 shrink-0" />
            ) : playerFinished ? (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-[#34D399]" />
            ) : (
              <Eye className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="truncate">Kết quả bàn chơi · {game.shortName}</span>
          </div>

          <h3 className="font-display text-base sm:text-lg font-extrabold text-white truncate">
            {game.emoji} {game.name}
          </h3>

          <p className="text-xs sm:text-sm text-amber-100/75 leading-snug line-clamp-2">
            {subtitle}
          </p>
        </div>

        <div className="shrink-0 min-h-[44px] px-3 sm:px-4 rounded-2xl bg-[#0F261B] group-hover:bg-[#D92B3A] border border-[#F5C451]/30 group-hover:border-[#D92B3A] text-amber-50 group-hover:text-white inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold transition-colors whitespace-nowrap">
          <Maximize2 className="w-4 h-4 shrink-0" />
          <span className="hidden sm:inline">Mở xem</span>
        </div>
      </button>

      {/* Full Result Dialog */}
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-[#05100B]/80 backdrop-blur-sm animate-fade-in"
          onClick={() => setOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="board-result-dialog-title"
        >
          <div
            className="w-full max-w-xl max-h-[92dvh] flex flex-col rounded-3xl bg-[#132E21] border border-[#F5C451]/30 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="santa-ribbon-strip h-1.5 w-full shrink-0" aria-hidden="true" />
            {/* Header */}
            <div className="px-3.5 sm:px-5 py-3.5 sm:py-4 border-b border-[#F5C451]/15 flex items-center justify-between gap-2.5 sm:gap-3 bg-[#0F261B]">
              <div className="min-w-0">
                <h2
                  id="board-result-dialog-title"
                  className="font-display text-base sm:text-lg font-extrabold text-white truncate"
                >
                  {game.emoji} {game.name}
                </h2>
                <p className="text-xs text-amber-100/65 truncate">
                  {playerFinished
                    ? 'Bạn đã hoàn thành vòng chơi'
                    : boardData.hasPlayerBoard
                      ? 'Kết quả sau cùng của bạn & đáp án chuẩn'
                      : 'Đáp án chuẩn của vòng chơi'}
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  sound.playClick();
                  setOpen(false);
                }}
                className="w-11 h-11 rounded-xl bg-white/5 hover:bg-white/15 text-amber-100/75 hover:text-white inline-flex items-center justify-center shrink-0 transition-colors"
                aria-label="Đóng hộp thoại kết quả"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Switcher bar */}
            {!isMazePreview && boardData.hasPlayerBoard && !playerFinished && (
              <div className="px-5 pt-4 flex justify-center">
                <div className="inline-grid grid-cols-2 p-1 rounded-2xl bg-[#0A1C13] border border-[#F5C451]/20 gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      sound.playClick();
                      setViewMode('player');
                    }}
                    className={`min-h-[40px] px-4 rounded-xl text-xs sm:text-sm font-bold transition-colors whitespace-nowrap ${
                      effectiveMode === 'player'
                        ? 'bg-[#D92B3A] text-white'
                        : 'text-amber-100/75 hover:text-white'
                    }`}
                  >
                    Bài của bạn
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      sound.playClick();
                      setViewMode('solution');
                    }}
                    className={`min-h-[40px] px-4 rounded-xl text-xs sm:text-sm font-bold transition-colors whitespace-nowrap ${
                      effectiveMode === 'solution'
                        ? 'bg-[#F5C451] text-[#0A1C13]'
                        : 'text-amber-100/75 hover:text-white'
                    }`}
                  >
                    Đáp án chuẩn
                  </button>
                </div>
              </div>
            )}

            {isMazePreview && boardData.fogmaze?.snapshot && (
              <div className="px-3.5 sm:px-5 pt-3 sm:pt-4 flex justify-center">
                <div className="w-full sm:w-auto inline-grid grid-cols-3 p-1 rounded-2xl bg-[#0A1C13] border border-[#F5C451]/20 gap-1">
                  {(
                    [
                      { id: 'both', label: 'Cả hai' },
                      { id: 'player', label: 'Đường bạn đi' },
                      { id: 'optimal', label: 'Ngắn nhất' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        sound.playClick();
                        setMazeLayerMode(tab.id);
                      }}
                      className={`min-h-[40px] px-2 sm:px-4 rounded-xl text-[11px] sm:text-sm font-bold transition-colors whitespace-nowrap ${
                        mazeLayerMode === tab.id
                          ? 'bg-[#D92B3A] text-white'
                          : 'text-amber-100/75 hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Board Body */}
            <div className="p-4 sm:p-6 overflow-y-auto flex-1 flex flex-col items-center">
              {boardData.gameType === 'sudoku' && boardData.sudoku && (
                <SudokuFullBoard
                  puzzle={boardData.sudoku.puzzle}
                  solution={boardData.sudoku.solution}
                  snapshot={boardData.sudoku.snapshot}
                  viewMode={effectiveMode}
                />
              )}

              {boardData.gameType === 'yinyang' && boardData.yinyang && (
                <YinYangFullBoard
                  puzzle={boardData.yinyang.puzzle}
                  snapshot={boardData.yinyang.snapshot}
                  viewMode={effectiveMode}
                />
              )}

              {boardData.gameType === 'tents' && boardData.tents && (
                <TentsFullBoard
                  puzzle={boardData.tents.puzzle}
                  snapshot={boardData.tents.snapshot}
                  viewMode={effectiveMode}
                />
              )}

              {boardData.gameType === 'shingoki' && boardData.shingoki && (
                <ShingokiFullBoard
                  puzzle={boardData.shingoki.puzzle}
                  snapshot={boardData.shingoki.snapshot}
                  viewMode={effectiveMode}
                />
              )}

              {isMazePreview && boardData.fogmaze && (
                <FogMazeFullBoard
                  maze={boardData.fogmaze.maze}
                  optimalPath={boardData.fogmaze.optimalPath}
                  snapshot={boardData.fogmaze.snapshot}
                  layerMode={mazeLayerMode}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
