import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Shuffle } from 'lucide-react';
import { computeDigest, mulberry32, seededShuffle } from '../utils/prng';
import { sound } from '../utils/sound';
import { loadRoundSnapshot, saveRoundSnapshot } from '../utils/storage';
import type { GameComponentProps } from './gameProps';

const COLS = 12;
const ROWS = 8;
const PAD_COLS = COLS + 2; // 14 (0..13, outer border empty for Onet wrap paths)
const PAD_ROWS = ROWS + 2; // 10 (0..9)
const TOTAL_PAIRS = (COLS * ROWS) / 2; // 48 pairs = 96 tiles

// 24 highly distinguishable emojis × 4 tiles each = 96 tiles (48 pairs)
const ONET_ICONS = [
  { emoji: '⚡', bg: '#3B2F0E' },
  { emoji: '🔥', bg: '#3D1914' },
  { emoji: '💧', bg: '#102C44' },
  { emoji: '🍀', bg: '#113322' },
  { emoji: '🍎', bg: '#3E1621' },
  { emoji: '🍌', bg: '#3C3210' },
  { emoji: '🍇', bg: '#2C1B47' },
  { emoji: '🍉', bg: '#183629' },
  { emoji: '🍓', bg: '#421627' },
  { emoji: '🍊', bg: '#412611' },
  { emoji: '🦊', bg: '#3F2312' },
  { emoji: '🐼', bg: '#1E2D45' },
  { emoji: '🐸', bg: '#153820' },
  { emoji: '🐙', bg: '#3B1836' },
  { emoji: '🦋', bg: '#132E4A' },
  { emoji: '🐝', bg: '#3B310F' },
  { emoji: '🐳', bg: '#0E2E48' },
  { emoji: '🦄', bg: '#351D4A' },
  { emoji: '🚀', bg: '#1D2948' },
  { emoji: '💎', bg: '#0F3340' },
  { emoji: '👑', bg: '#3D2F0E' },
  { emoji: '🎸', bg: '#3D1A22' },
  { emoji: '🎯', bg: '#3B1C28' },
  { emoji: '🌈', bg: '#1B2D4A' },
];

type Cell = number | null; // index into ONET_ICONS, or null if cleared/empty
interface Point {
  r: number; // padded row: 0..9
  c: number; // padded col: 0..13
}

interface PikachuSnapshot {
  grid: Cell[]; // flattened PAD_ROWS * PAD_COLS
  clearedPairs: number;
  hintsUsed: number;
  shufflesUsed: number;
  autoShuffles: number;
}

function idxOf(r: number, c: number): number {
  return r * PAD_COLS + c;
}

function isLineClear(grid: Cell[], r1: number, c1: number, r2: number, c2: number): boolean {
  if (r1 === r2) {
    const start = Math.min(c1, c2) + 1;
    const end = Math.max(c1, c2);
    for (let c = start; c < end; c += 1) {
      if (grid[idxOf(r1, c)] !== null) return false;
    }
    return true;
  }
  if (c1 === c2) {
    const start = Math.min(r1, r2) + 1;
    const end = Math.max(r1, r2);
    for (let r = start; r < end; r += 1) {
      if (grid[idxOf(r, c1)] !== null) return false;
    }
    return true;
  }
  return false;
}

function pathLength(pts: Point[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i += 1) {
    len += Math.abs(pts[i].r - pts[i - 1].r) + Math.abs(pts[i].c - pts[i - 1].c);
  }
  return len;
}

/**
 * Standard Onet path finder: connects two matching tiles with at most 2 right-angle turns
 * (up to 3 straight segments), permitted to route through the padded outer perimeter border.
 */
function findOnetPath(grid: Cell[], a: Point, b: Point): Point[] | null {
  if (a.r === b.r && a.c === b.c) return null;
  const va = grid[idxOf(a.r, a.c)];
  const vb = grid[idxOf(b.r, b.c)];
  if (va === null || vb === null || va !== vb) return null;

  // 0 turns
  if ((a.r === b.r || a.c === b.c) && isLineClear(grid, a.r, a.c, b.r, b.c)) {
    return [a, b];
  }

  let best: Point[] | null = null;
  let bestLen = Infinity;
  const consider = (pts: Point[]) => {
    const l = pathLength(pts);
    if (l < bestLen) {
      bestLen = l;
      best = pts;
    }
  };

  // 1 turn
  if (grid[idxOf(a.r, b.c)] === null && isLineClear(grid, a.r, a.c, a.r, b.c) && isLineClear(grid, a.r, b.c, b.r, b.c)) {
    consider([a, { r: a.r, c: b.c }, b]);
  }
  if (grid[idxOf(b.r, a.c)] === null && isLineClear(grid, a.r, a.c, b.r, a.c) && isLineClear(grid, b.r, a.c, b.r, b.c)) {
    consider([a, { r: b.r, c: a.c }, b]);
  }
  if (best) return best;

  // 2 turns via horizontal bridge row r
  for (let r = 0; r < PAD_ROWS; r += 1) {
    if (r === a.r || r === b.r) continue;
    if (grid[idxOf(r, a.c)] !== null || grid[idxOf(r, b.c)] !== null) continue;
    if (
      isLineClear(grid, a.r, a.c, r, a.c) &&
      isLineClear(grid, r, a.c, r, b.c) &&
      isLineClear(grid, r, b.c, b.r, b.c)
    ) {
      consider([a, { r, c: a.c }, { r, c: b.c }, b]);
    }
  }

  // 2 turns via vertical bridge col c
  for (let c = 0; c < PAD_COLS; c += 1) {
    if (c === a.c || c === b.c) continue;
    if (grid[idxOf(a.r, c)] !== null || grid[idxOf(b.r, c)] !== null) continue;
    if (
      isLineClear(grid, a.r, a.c, a.r, c) &&
      isLineClear(grid, a.r, c, b.r, c) &&
      isLineClear(grid, b.r, c, b.r, b.c)
    ) {
      consider([a, { r: a.r, c }, { r: b.r, c }, b]);
    }
  }

  return best;
}

function findAnyValidPair(grid: Cell[]): [Point, Point] | null {
  const byType = new Map<number, Point[]>();
  for (let r = 1; r <= ROWS; r += 1) {
    for (let c = 1; c <= COLS; c += 1) {
      const v = grid[idxOf(r, c)];
      if (v !== null) {
        const list = byType.get(v) ?? [];
        list.push({ r, c });
        byType.set(v, list);
      }
    }
  }
  for (const pts of byType.values()) {
    for (let i = 0; i < pts.length; i += 1) {
      for (let j = i + 1; j < pts.length; j += 1) {
        if (findOnetPath(grid, pts[i], pts[j])) {
          return [pts[i], pts[j]];
        }
      }
    }
  }
  return null;
}

function countValidPairs(grid: Cell[]): number {
  let count = 0;
  const byType = new Map<number, Point[]>();
  for (let r = 1; r <= ROWS; r += 1) {
    for (let c = 1; c <= COLS; c += 1) {
      const v = grid[idxOf(r, c)];
      if (v !== null) {
        const list = byType.get(v) ?? [];
        list.push({ r, c });
        byType.set(v, list);
      }
    }
  }
  for (const pts of byType.values()) {
    for (let i = 0; i < pts.length; i += 1) {
      for (let j = i + 1; j < pts.length; j += 1) {
        if (findOnetPath(grid, pts[i], pts[j])) count += 1;
      }
    }
  }
  return count;
}

function createInitialGrid(seed: number): Cell[] {
  const baseTiles: number[] = [];
  for (let t = 0; t < ONET_ICONS.length; t += 1) {
    baseTiles.push(t, t, t, t); // 24 * 4 = 96 tiles
  }

  for (let attempt = 0; attempt < 30; attempt += 1) {
    const rng = mulberry32((seed + attempt * 65537) >>> 0);
    const shuffled = seededShuffle(baseTiles, rng);
    const grid: Cell[] = new Array(PAD_ROWS * PAD_COLS).fill(null);
    let k = 0;
    for (let r = 1; r <= ROWS; r += 1) {
      for (let c = 1; c <= COLS; c += 1) {
        grid[idxOf(r, c)] = shuffled[k];
        k += 1;
      }
    }
    if (countValidPairs(grid) >= 6) return grid;
  }

  // Fallback with guaranteed adjacent pairs
  const grid: Cell[] = new Array(PAD_ROWS * PAD_COLS).fill(null);
  let k = 0;
  for (let r = 1; r <= ROWS; r += 1) {
    for (let c = 1; c <= COLS; c += 1) {
      grid[idxOf(r, c)] = baseTiles[k];
      k += 1;
    }
  }
  return grid;
}

function shuffleRemainingGrid(grid: Cell[], subSeed: number): Cell[] {
  const positions: number[] = [];
  const values: number[] = [];
  for (let r = 1; r <= ROWS; r += 1) {
    for (let c = 1; c <= COLS; c += 1) {
      const i = idxOf(r, c);
      const v = grid[i];
      if (v !== null) {
        positions.push(i);
        values.push(v);
      }
    }
  }
  if (values.length <= 2) return [...grid];

  for (let attempt = 0; attempt < 40; attempt += 1) {
    const rng = mulberry32((subSeed + attempt * 104729) >>> 0);
    const shuffled = seededShuffle(values, rng);
    const next = [...grid];
    for (let i = 0; i < positions.length; i += 1) {
      next[positions[i]] = shuffled[i];
    }
    if (findAnyValidPair(next)) {
      return next;
    }
  }

  // Guaranteed pair placement on first two occupied slots if all random shuffles stayed locked
  const next = [...grid];
  const sorted = [...values].sort((a, b) => a - b);
  for (let i = 0; i < positions.length; i += 1) {
    next[positions[i]] = sorted[i];
  }
  return next;
}

export const PikachuGame = memo(function PikachuGame({
  seed,
  snapshotKey,
  disabled = false,
  onMetrics,
  onFinish,
  onToast,
}: GameComponentProps) {
  const initialGrid = useMemo(() => createInitialGrid(seed), [seed]);

  const [state, setState] = useState<PikachuSnapshot>(() => {
    const saved = loadRoundSnapshot<PikachuSnapshot>(snapshotKey);
    if (saved && Array.isArray(saved.grid) && saved.grid.length === PAD_ROWS * PAD_COLS) {
      return saved;
    }
    return {
      grid: initialGrid,
      clearedPairs: 0,
      hintsUsed: 0,
      shufflesUsed: 0,
      autoShuffles: 0,
    };
  });

  const [selected, setSelected] = useState<Point | null>(null);
  const [activePath, setActivePath] = useState<Point[] | null>(null);
  const [clearingPair, setClearingPair] = useState<[Point, Point] | null>(null);

  const finishedRef = useRef(false);
  const clearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (clearTimerRef.current) clearTimeout(clearTimerRef.current);
    };
  }, []);

  const remainingPairs = TOTAL_PAIRS - state.clearedPairs;

  useEffect(() => {
    saveRoundSnapshot(snapshotKey, state);
    const solved = remainingPairs <= 0;
    onMetrics({
      progress: solved ? 100 : Math.round((state.clearedPairs / TOTAL_PAIRS) * 100),
      moves: state.clearedPairs,
      hudLabel: `Còn lại: ${remainingPairs}/${TOTAL_PAIRS} cặp`,
    });

    if (solved && !finishedRef.current) {
      finishedRef.current = true;
      sound.playFinish();
      onFinish({
        gameType: 'pikachu',
        seed,
        moves: TOTAL_PAIRS,
        completedUnits: TOTAL_PAIRS,
        digest: computeDigest(['pikachu', seed, state.clearedPairs, 0, state.shufflesUsed]),
        meta: {
          hintsUsed: 0,
          shufflesUsed: state.shufflesUsed,
        },
      });
    }
  }, [state, remainingPairs, snapshotKey, seed, onMetrics, onFinish]);

  const handleTileClick = useCallback(
    (r: number, c: number) => {
      if (disabled || finishedRef.current || clearingPair) return;
      const val = state.grid[idxOf(r, c)];
      if (val === null) return;

      if (!selected) {
        sound.playSelect();
        setSelected({ r, c });
        return;
      }

      if (selected.r === r && selected.c === c) {
        sound.playClick();
        setSelected(null);
        return;
      }

      const path = findOnetPath(state.grid, selected, { r, c });
      if (!path) {
        sound.playError();
        // Switch selection smoothly to newly tapped tile for fast Onet play
        setSelected({ r, c });
        return;
      }

      const first = selected;
      const second = { r, c };
      setSelected(null);
      setActivePath(path);
      setClearingPair([first, second]);
      sound.playMatch();

      clearTimerRef.current = setTimeout(() => {
        let didAutoShuffle = false;
        setState((prev) => {
          const nextGrid = [...prev.grid];
          nextGrid[idxOf(first.r, first.c)] = null;
          nextGrid[idxOf(second.r, second.c)] = null;
          const nextCleared = prev.clearedPairs + 1;

          // Auto-shuffle for free (NO time penalty) if deadlocked with tiles remaining
          if (nextCleared < TOTAL_PAIRS && !findAnyValidPair(nextGrid)) {
            didAutoShuffle = true;
            const reshuffled = shuffleRemainingGrid(
              nextGrid,
              seed ^ ((prev.autoShuffles + prev.shufflesUsed + 1) * 99991),
            );
            return {
              ...prev,
              grid: reshuffled,
              clearedPairs: nextCleared,
              autoShuffles: prev.autoShuffles + 1,
            };
          }

          return {
            ...prev,
            grid: nextGrid,
            clearedPairs: nextCleared,
          };
        });
        setActivePath(null);
        setClearingPair(null);

        if (didAutoShuffle) {
          onToast?.('Bàn hết nước đi — đã tự động xáo trộn miễn phí!', 'info');
        }
      }, 240);
    },
    [disabled, clearingPair, state.grid, selected, seed, onToast],
  );

  const handleShuffle = (isAuto = false) => {
    if (disabled || finishedRef.current || clearingPair || remainingPairs <= 0) return;
    sound.playClick();
    setSelected(null);
    setState((prev) => {
      const nextGrid = shuffleRemainingGrid(
        prev.grid,
        seed ^ ((prev.shufflesUsed + prev.autoShuffles + 7) * 48271),
      );
      return {
        ...prev,
        grid: nextGrid,
        shufflesUsed: isAuto ? prev.shufflesUsed : prev.shufflesUsed + 1,
        autoShuffles: isAuto ? prev.autoShuffles + 1 : prev.autoShuffles,
      };
    });
    if (isAuto) {
      onToast?.('Bàn hết nước đi — đã tự động xáo trộn miễn phí!', 'info');
    }
  };

  const isSamePt = (a: Point | null, r: number, c: number) => a !== null && a.r === r && a.c === c;
  const isClearing = (r: number, c: number) =>
    clearingPair !== null && (isSamePt(clearingPair[0], r, c) || isSamePt(clearingPair[1], r, c));

  // Build SVG polyline coordinates in the 14×10 padded coordinate space
  const pathPointsAttr = activePath
    ? activePath.map((p) => `${p.c + 0.5},${p.r + 0.5}`).join(' ')
    : '';

  return (
    <div className="w-full flex flex-col items-center gap-3">
      {/* Control Toolbar (No time penalty per user's confirmed clarification!) */}
      <div className="w-full max-w-[820px] flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs sm:text-sm text-slate-300 font-mono tabular-nums">
          Còn: <strong className="text-[#FBBF24]">{remainingPairs}</strong>/{TOTAL_PAIRS} cặp
          {state.shufflesUsed > 0 && (
            <span className="text-slate-400 ml-2 text-xs">· Xáo {state.shufflesUsed}</span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={disabled || Boolean(clearingPair) || remainingPairs <= 0}
            onClick={() => handleShuffle(false)}
            className="min-h-[44px] px-3.5 sm:px-4 rounded-xl bg-[#162447] hover:bg-[#1E305C] disabled:opacity-45 border border-slate-400/20 text-slate-100 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Shuffle className="w-4 h-4 text-[#2DD4BF]" />
            <span>Xáo trộn</span>
          </button>
        </div>
      </div>

      {/* Padded 14x10 container so outer perimeter Onet lines render cleanly around the 12x8 grid */}
      <div className="w-full max-w-[820px] rounded-2xl sm:rounded-3xl bg-[#0B152C] border border-slate-400/20 shadow-2xl p-1 sm:p-2 select-none overflow-x-auto">
        <div
          className="relative w-full min-w-[332px]"
          style={{ aspectRatio: `${PAD_COLS} / ${PAD_ROWS}` }}
        >
          {/* SVG glowing connector line overlay */}
          {activePath && (
            <svg
              viewBox={`0 0 ${PAD_COLS} ${PAD_ROWS}`}
              className="pointer-events-none absolute inset-0 w-full h-full z-20"
              preserveAspectRatio="none"
            >
              <polyline
                points={pathPointsAttr}
                fill="none"
                stroke="#2DD4BF"
                strokeWidth="0.24"
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity="0.45"
              />
              <polyline
                points={pathPointsAttr}
                fill="none"
                stroke="#FEF08A"
                strokeWidth="0.11"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx={activePath[0].c + 0.5} cy={activePath[0].r + 0.5} r="0.18" fill="#FEF08A" />
              <circle
                cx={activePath[activePath.length - 1].c + 0.5}
                cy={activePath[activePath.length - 1].r + 0.5}
                r="0.18"
                fill="#FEF08A"
              />
            </svg>
          )}

          {/* Subtle dashed border framing the 12x8 playable zone inside the 14x10 padding */}
          <div
            className="pointer-events-none absolute rounded-xl border border-slate-400/12 bg-[#0F1B35]/60"
            style={{
              left: `${(1 / PAD_COLS) * 100}%`,
              right: `${(1 / PAD_COLS) * 100}%`,
              top: `${(1 / PAD_ROWS) * 100}%`,
              bottom: `${(1 / PAD_ROWS) * 100}%`,
            }}
          />

          {/* 12x8 playable cells */}
          <div
            className="absolute grid grid-cols-12 grid-rows-8 gap-[2px] sm:gap-1 p-[2px]"
            style={{
              left: `${(1 / PAD_COLS) * 100}%`,
              right: `${(1 / PAD_COLS) * 100}%`,
              top: `${(1 / PAD_ROWS) * 100}%`,
              bottom: `${(1 / PAD_ROWS) * 100}%`,
            }}
          >
            {Array.from({ length: ROWS * COLS }, (_, i) => {
              const r = Math.floor(i / COLS) + 1;
              const c = (i % COLS) + 1;
              const val = state.grid[idxOf(r, c)];
              if (val === null) {
                return <div key={i} className="w-full h-full" />;
              }

              const icon = ONET_ICONS[val];
              const isSel = isSamePt(selected, r, c);
              const isClear = isClearing(r, c);

              return (
                <button
                  key={i}
                  type="button"
                  disabled={disabled}
                  onClick={() => handleTileClick(r, c)}
                  aria-label={`Ô ${icon.emoji} hàng ${r} cột ${c}`}
                  style={{ backgroundColor: icon.bg }}
                  className={`relative w-full h-full rounded-[6px] sm:rounded-xl flex items-center justify-center border transition-transform duration-100 focus-visible:outline-none ${
                    isClear
                      ? 'scale-110 opacity-40 border-[#2DD4BF] ring-2 ring-[#2DD4BF]'
                      : isSel
                        ? 'scale-[1.06] z-10 border-[#2DD4BF] ring-2 ring-[#2DD4BF] shadow-[0_0_12px_rgba(45,212,191,0.5)]'
                        : 'border-white/18 hover:border-white/45 active:scale-95'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="leading-none text-[15px] min-[400px]:text-[18px] sm:text-2xl md:text-[26px]"
                  >
                    {icon.emoji}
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
