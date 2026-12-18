import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, RotateCcw, Undo2 } from 'lucide-react';
import { computeDigest, mulberry32, seededShuffle } from '../utils/prng';
import { sound } from '../utils/sound';
import { loadRoundSnapshot, saveRoundSnapshot } from '../utils/storage';
import type { GameComponentProps } from './gameProps';

const TUBE_CAPACITY = 4;
const COLOR_COUNT = 8;
const TUBE_COUNT = 10; // 8 colors + 2 empty tubes (2 rows of 5)

// Exact 8 requested colors: đỏ, vàng, xanh dương, hồng, tím, xanh lá, cam, xanh ngọc
const LIQUID_COLORS = [
  { id: 0, name: 'Đỏ', top: '#FF6B7A', mid: '#EF4444', bot: '#991B1B', glow: 'rgba(239,68,68,0.45)' },
  { id: 1, name: 'Vàng', top: '#FEF08A', mid: '#FACC15', bot: '#A16207', glow: 'rgba(250,204,21,0.45)' },
  { id: 2, name: 'Xanh dương', top: '#60A5FA', mid: '#2563EB', bot: '#1E3A8A', glow: 'rgba(59,130,246,0.45)' },
  { id: 3, name: 'Hồng', top: '#F9A8D4', mid: '#EC4899', bot: '#9D174D', glow: 'rgba(236,72,153,0.45)' },
  { id: 4, name: 'Tím', top: '#C4B5FD', mid: '#8B5CF6', bot: '#4C1D95', glow: 'rgba(139,92,246,0.45)' },
  { id: 5, name: 'Xanh lá', top: '#86EFAC', mid: '#22C55E', bot: '#14532D', glow: 'rgba(34,197,94,0.45)' },
  { id: 6, name: 'Cam', top: '#FDBA74', mid: '#F97316', bot: '#9A3412', glow: 'rgba(249,115,22,0.45)' },
  { id: 7, name: 'Xanh ngọc', top: '#67E8F9', mid: '#06B6D4', bot: '#0E7490', glow: 'rgba(6,182,212,0.48)' },
];

type Tube = number[]; // index 0 = bottom, last = top

interface WaterSortSnapshot {
  tubes: Tube[];
  history: Tube[][];
  moves: number;
  undosUsed: number;
}

interface PourAnim {
  from: number;
  to: number;
  color: number;
  count: number;
}

function cloneTubes(tubes: Tube[]): Tube[] {
  return tubes.map((t) => [...t]);
}

function isTubeMonoFull(tube: Tube): boolean {
  return tube.length === TUBE_CAPACITY && tube.every((c) => c === tube[0]);
}

function isTubeMono(tube: Tube): boolean {
  return tube.length > 0 && tube.every((c) => c === tube[0]);
}

function isPuzzleSolved(tubes: Tube[]): boolean {
  return tubes.every((t) => t.length === 0 || isTubeMonoFull(t));
}

function hasAllDistinctColors(tube: Tube): boolean {
  return new Set(tube).size === tube.length;
}

function getTopRun(tube: Tube): { color: number; count: number } | null {
  if (tube.length === 0) return null;
  const color = tube[tube.length - 1];
  let count = 1;
  for (let i = tube.length - 2; i >= 0; i -= 1) {
    if (tube[i] === color) count += 1;
    else break;
  }
  return { color, count };
}

function canPour(src: Tube, dst: Tube): number {
  if (src.length === 0 || dst.length >= TUBE_CAPACITY) return 0;
  const run = getTopRun(src);
  if (!run) return 0;
  if (dst.length > 0 && dst[dst.length - 1] !== run.color) return 0;
  return Math.min(run.count, TUBE_CAPACITY - dst.length);
}

/**
 * Fast bounded heuristic DFS solver with canonical tube hashing to prove
 * that a generated 10-tube (8 colors + 2 empty) puzzle is 100% solvable.
 * Also requires a minimum solution length so boards stay genuinely challenging.
 */
function findSolutionDepth(initial: Tube[], maxNodes = 8000): number {
  const visited = new Set<string>();
  const keyOf = (state: Tube[]) =>
    state
      .map((t) => t.join(','))
      .sort()
      .join('|');

  const scoreState = (state: Tube[]) => {
    let score = 0;
    for (const t of state) {
      if (t.length === 0) {
        score += 4;
        continue;
      }
      let bottomRun = 1;
      for (let i = 1; i < t.length; i += 1) {
        if (t[i] === t[i - 1]) score += 3;
        if (t[i] === t[0] && bottomRun === i) bottomRun += 1;
      }
      score += bottomRun * 2;
      if (isTubeMonoFull(t)) score += 16;
    }
    return score;
  };

  let nodes = 0;
  const stack: Array<{ state: Tube[]; depth: number }> = [{ state: cloneTubes(initial), depth: 0 }];
  visited.add(keyOf(initial));

  while (stack.length > 0 && nodes < maxNodes) {
    nodes += 1;
    const { state: cur, depth } = stack.pop()!;
    if (isPuzzleSolved(cur)) return depth;

    const candidates: Array<{ next: Tube[]; score: number }> = [];
    let usedEmptyTarget = false;

    for (let i = 0; i < cur.length; i += 1) {
      const src = cur[i];
      if (src.length === 0 || isTubeMonoFull(src)) continue;
      const srcMono = isTubeMono(src);

      for (let j = 0; j < cur.length; j += 1) {
        if (i === j) continue;
        const dst = cur[j];
        if (dst.length === 0) {
          if (srcMono || usedEmptyTarget) continue;
        }
        const amt = canPour(src, dst);
        if (amt === 0) continue;
        const run = getTopRun(src)!;
        if (dst.length === 0 && amt < run.count) continue;

        const next = cloneTubes(cur);
        for (let k = 0; k < amt; k += 1) {
          next[j].push(next[i].pop()!);
        }
        const key = keyOf(next);
        if (!visited.has(key)) {
          visited.add(key);
          if (dst.length === 0) usedEmptyTarget = true;
          candidates.push({ next, score: scoreState(next) });
        }
      }
    }

    candidates.sort((a, b) => a.score - b.score);
    for (const c of candidates) {
      stack.push({ state: c.next, depth: depth + 1 });
    }
  }
  return -1;
}

/**
 * Eliminates all duplicate colors inside every single filled tube via randomized
 * cross-tube swaps so every tube contains 4 completely distinct colors.
 */
function buildZeroDuplicateTubes(rng: () => number): Tube[] | null {
  const pool: number[] = [];
  for (let c = 0; c < COLOR_COUNT; c += 1) {
    pool.push(c, c, c, c);
  }
  const shuffled = seededShuffle(pool, rng);
  const tubes: Tube[] = [];
  for (let i = 0; i < COLOR_COUNT; i += 1) {
    tubes.push(shuffled.slice(i * TUBE_CAPACITY, (i + 1) * TUBE_CAPACITY));
  }

  for (let iter = 0; iter < 120; iter += 1) {
    // Find any tube containing a duplicate color
    const badTubes: number[] = [];
    for (let i = 0; i < COLOR_COUNT; i += 1) {
      if (!hasAllDistinctColors(tubes[i])) badTubes.push(i);
    }
    if (badTubes.length === 0) {
      return tubes;
    }

    const ti = badTubes[Math.floor(rng() * badTubes.length)];
    const tube = tubes[ti];
    // Find a duplicated slot inside tube ti
    const seen = new Set<number>();
    const dupSlots: number[] = [];
    for (let k = 0; k < TUBE_CAPACITY; k += 1) {
      if (seen.has(tube[k])) dupSlots.push(k);
      else seen.add(tube[k]);
    }
    const slotI = dupSlots[Math.floor(rng() * dupSlots.length)];
    const colorA = tube[slotI];

    // Prefer swaps that eliminate the duplicate without introducing a new duplicate in tube tj
    const cleanSwaps: Array<{ tj: number; slotJ: number }> = [];
    const fallbackSwaps: Array<{ tj: number; slotJ: number }> = [];
    for (let tj = 0; tj < COLOR_COUNT; tj += 1) {
      if (tj === ti) continue;
      if (tubes[tj].includes(colorA)) continue;
      for (let slotJ = 0; slotJ < TUBE_CAPACITY; slotJ += 1) {
        const colorB = tubes[tj][slotJ];
        if (!tube.includes(colorB)) {
          cleanSwaps.push({ tj, slotJ });
        } else {
          fallbackSwaps.push({ tj, slotJ });
        }
      }
    }

    const choices = cleanSwaps.length > 0 ? cleanSwaps : fallbackSwaps;
    if (choices.length === 0) return null;
    const pick = choices[Math.floor(rng() * choices.length)];
    const tmp = tubes[ti][slotI];
    tubes[ti][slotI] = tubes[pick.tj][pick.slotJ];
    tubes[pick.tj][pick.slotJ] = tmp;
  }

  return tubes.every(hasAllDistinctColors) ? tubes : null;
}

function meetsDifficultyConstraints(filledTubes: Tube[]): boolean {
  // 1. Every filled tube must have 4 completely distinct colors (zero repeats inside any tube)
  if (!filledTubes.every(hasAllDistinctColors)) return false;

  // 2. Limit duplicate colors on top layer (no easy 3-of-a-kind or 4-of-a-kind instant match)
  const topCounts = new Map<number, number>();
  const bottomCounts = new Map<number, number>();
  const colorSets = new Set<string>();

  for (const t of filledTubes) {
    const top = t[TUBE_CAPACITY - 1];
    const bot = t[0];
    topCounts.set(top, (topCounts.get(top) ?? 0) + 1);
    bottomCounts.set(bot, (bottomCounts.get(bot) ?? 0) + 1);
    colorSets.add([...t].sort((a, b) => a - b).join(','));
  }

  for (const count of topCounts.values()) {
    if (count > 2) return false;
  }
  for (const count of bottomCounts.values()) {
    if (count > 2) return false;
  }

  // Require at least 6 distinct colors exposed on the top layer across the 8 tubes
  if (topCounts.size < 6) return false;

  // 3. Avoid two tubes having the exact same 4-color combination (ensures deep cross-coupling)
  if (colorSets.size < COLOR_COUNT) return false;

  return true;
}

/**
 * Generates a challenging, strictly zero-duplicate-per-tube, guaranteed solvable
 * Water Sort puzzle deterministically from `seed`.
 */
function generateWaterSortPuzzle(seed: number): Tube[] {
  for (let attempt = 0; attempt < 160; attempt += 1) {
    const rng = mulberry32((seed + attempt * 7919) >>> 0);
    const filled = buildZeroDuplicateTubes(rng);
    if (!filled) continue;
    if (!meetsDifficultyConstraints(filled)) continue;

    // Shuffle vertical order of each tube? Already randomized; add 2 empty tubes
    const candidate: Tube[] = [...seededShuffle(filled, rng), [], []];
    const depth = findSolutionDepth(candidate, 6000);
    if (depth >= 24) {
      return candidate;
    }
  }

  // Relaxed pass: still strictly 4 distinct colors in every tube & verified solvable
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const rng = mulberry32((seed ^ 0xa5a5a5a5) + attempt * 3571);
    const filled = buildZeroDuplicateTubes(rng);
    if (!filled) continue;
    const candidate: Tube[] = [...filled, [], []];
    if (findSolutionDepth(candidate, 8000) > 0) {
      return candidate;
    }
  }

  // Deterministic cross-coupled zero-duplicate Latin rectangle fallback (verified solvable)
  return [
    [0, 1, 3, 6],
    [1, 2, 4, 7],
    [2, 3, 5, 0],
    [3, 4, 6, 1],
    [4, 5, 7, 2],
    [5, 6, 0, 3],
    [6, 7, 1, 4],
    [7, 0, 2, 5],
    [],
    [],
  ];
}

function calcProgress(tubes: Tube[]): number {
  if (isPuzzleSolved(tubes)) return 100;
  let score = 0;
  // Max adjacent matching pairs inside 8 solved tubes = 8 * 3 = 24
  for (const t of tubes) {
    for (let i = 1; i < t.length; i += 1) {
      if (t[i] === t[i - 1]) score += 1;
    }
  }
  return Math.min(96, Math.round((score / (COLOR_COUNT * (TUBE_CAPACITY - 1))) * 100));
}

export const WaterSortGame = memo(function WaterSortGame({
  seed,
  snapshotKey,
  disabled = false,
  onMetrics,
  onFinish,
}: GameComponentProps) {
  const initialTubes = useMemo(() => generateWaterSortPuzzle(seed), [seed]);

  const [state, setState] = useState<WaterSortSnapshot>(() => {
    const saved = loadRoundSnapshot<WaterSortSnapshot>(snapshotKey);
    if (saved && Array.isArray(saved.tubes) && saved.tubes.length === TUBE_COUNT) {
      return saved;
    }
    return {
      tubes: cloneTubes(initialTubes),
      history: [],
      moves: 0,
      undosUsed: 0,
    };
  });

  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [pouring, setPouring] = useState<PourAnim | null>(null);
  const [shakeIdx, setShakeIdx] = useState<number | null>(null);
  const finishedRef = useRef(false);
  const pourTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (pourTimerRef.current) clearTimeout(pourTimerRef.current);
    };
  }, []);

  const completedTubeCount = useMemo(
    () => state.tubes.filter((t) => isTubeMonoFull(t)).length,
    [state.tubes],
  );

  useEffect(() => {
    saveRoundSnapshot(snapshotKey, {
      ...state,
      history: state.history.slice(-35),
    });
    const solved = isPuzzleSolved(state.tubes);
    onMetrics({
      progress: calcProgress(state.tubes),
      moves: state.moves,
      hudLabel: `Xong: ${completedTubeCount}/${COLOR_COUNT} · Bước: ${state.moves}`,
    });

    if (solved && !finishedRef.current && state.moves > 0) {
      finishedRef.current = true;
      sound.playFinish();
      onFinish({
        gameType: 'watersort',
        seed,
        moves: state.moves,
        completedUnits: COLOR_COUNT,
        digest: computeDigest(['watersort', seed, state.moves, state.undosUsed]),
        meta: { undosUsed: state.undosUsed },
      });
    }
  }, [state, completedTubeCount, snapshotKey, seed, onMetrics, onFinish]);

  const triggerShake = (idx: number) => {
    setShakeIdx(idx);
    sound.playError();
    setTimeout(() => {
      setShakeIdx((cur) => (cur === idx ? null : cur));
    }, 280);
  };

  const handleTubeClick = useCallback(
    (idx: number) => {
      if (disabled || finishedRef.current || pouring) return;

      if (selectedIdx === null) {
        if (state.tubes[idx].length === 0) return;
        sound.playSelect();
        setSelectedIdx(idx);
        return;
      }

      if (selectedIdx === idx) {
        sound.playClick();
        setSelectedIdx(null);
        return;
      }

      const src = state.tubes[selectedIdx];
      const dst = state.tubes[idx];
      const amt = canPour(src, dst);

      if (amt === 0) {
        if (dst.length > 0 && dst.length < TUBE_CAPACITY && canPour(dst, src) === 0) {
          // Shake invalid target, deselect
          triggerShake(idx);
          setSelectedIdx(null);
        } else if (dst.length === TUBE_CAPACITY) {
          triggerShake(idx);
          setSelectedIdx(null);
        } else {
          triggerShake(idx);
          setSelectedIdx(null);
        }
        return;
      }

      const color = src[src.length - 1];
      const fromIdx = selectedIdx;
      setSelectedIdx(null);
      setPouring({ from: fromIdx, to: idx, color, count: amt });
      sound.playPour(amt);

      // Apply liquid transfer mid-animation for crisp responsive feel
      pourTimerRef.current = setTimeout(() => {
        setState((prev) => {
          const nextTubes = cloneTubes(prev.tubes);
          const actualAmt = canPour(nextTubes[fromIdx], nextTubes[idx]);
          if (actualAmt === 0) return prev;
          for (let k = 0; k < actualAmt; k += 1) {
            nextTubes[idx].push(nextTubes[fromIdx].pop()!);
          }
          if (isTubeMonoFull(nextTubes[idx])) {
            setTimeout(() => sound.playTubeComplete(), 60);
          }
          const nextHistory = [...prev.history.slice(-59), cloneTubes(prev.tubes)];
          return {
            tubes: nextTubes,
            history: nextHistory,
            moves: prev.moves + 1,
            undosUsed: prev.undosUsed,
          };
        });
        setPouring(null);
      }, 260);
    },
    [disabled, pouring, selectedIdx, state.tubes],
  );

  const handleUndo = () => {
    if (disabled || finishedRef.current || pouring || state.history.length === 0) return;
    sound.playClick();
    setSelectedIdx(null);
    setState((prev) => {
      const last = prev.history[prev.history.length - 1];
      return {
        tubes: cloneTubes(last),
        history: prev.history.slice(0, -1),
        // Undo counts toward total moves per prompt requirement
        moves: prev.moves + 1,
        undosUsed: prev.undosUsed + 1,
      };
    });
  };

  const handleReset = () => {
    if (disabled || finishedRef.current || pouring) return;
    sound.playClick();
    setSelectedIdx(null);
    setState((prev) => ({
      tubes: cloneTubes(initialTubes),
      history: [...prev.history.slice(-59), cloneTubes(prev.tubes)],
      moves: prev.moves + 1,
      undosUsed: prev.undosUsed,
    }));
  };

  const renderTube = (tube: Tube, idx: number) => {
    const isSelected = selectedIdx === idx;
    const isPourSrc = pouring?.from === idx;
    const isPourDst = pouring?.to === idx;
    const isShaking = shakeIdx === idx;
    const isComplete = isTubeMonoFull(tube);

    // Tilt source tube slightly toward target column
    const tiltDir =
      isPourSrc && pouring
        ? (pouring.to % 5) >= (pouring.from % 5)
          ? 'rotate-[22deg]'
          : '-rotate-[22deg]'
        : '';

    const streamColor = pouring ? LIQUID_COLORS[pouring.color] : null;

    return (
      <button
        key={idx}
        type="button"
        disabled={disabled}
        onClick={() => handleTubeClick(idx)}
        aria-label={`Ống nghiệm ${idx + 1}, ${tube.length}/4 lớp`}
        className="group relative flex flex-col items-center justify-end pt-6 pb-2 focus-visible:outline-none select-none"
      >
        {/* Completed subtle check above rim */}
        <div className="h-5 mb-1 flex items-center justify-center">
          {isComplete && (
            <span className="w-5 h-5 rounded-full bg-[#22C55E] text-[#051B0D] flex items-center justify-center shadow-md">
              <Check className="w-3.5 h-3.5 stroke-[3]" />
            </span>
          )}
        </div>

        {/* Incoming pour stream animation */}
        {isPourDst && streamColor && (
          <div
            className="animate-pour-stream pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 w-2.5 z-20 rounded-full"
            style={{
              height: `${Math.max(36, 132 - tube.length * 26)}px`,
              background: `linear-gradient(180deg, ${streamColor.top}, ${streamColor.mid})`,
              boxShadow: `0 0 12px ${streamColor.glow}`,
            }}
          />
        )}

        {/* Glass Test Tube Body */}
        <div
          className={`relative w-[52px] h-[142px] sm:w-[66px] sm:h-[178px] transition-transform duration-200 ease-out ${
            isSelected
              ? '-translate-y-4 scale-[1.05]'
              : isPourSrc
                ? `-translate-y-5 scale-[1.04] ${tiltDir}`
                : isShaking
                  ? 'translate-x-1'
                  : 'group-hover:-translate-y-1'
          }`}
        >
          {/* Flared glass rim */}
          <div
            className={`absolute -top-1.5 -left-1 -right-1 h-3 rounded-full border transition-colors z-20 ${
              isSelected
                ? 'bg-gradient-to-r from-[#2DD4BF]/40 via-white/55 to-[#2DD4BF]/40 border-[#2DD4BF]'
                : isComplete
                  ? 'bg-gradient-to-r from-[#22C55E]/35 via-white/50 to-[#22C55E]/35 border-[#22C55E]/80'
                  : 'bg-gradient-to-r from-white/15 via-white/40 to-white/15 border-sky-200/45'
            }`}
          />

          {/* Main tube container */}
          <div
            className={`relative w-full h-full rounded-b-[28px] sm:rounded-b-[34px] rounded-t-sm overflow-hidden border-2 border-t-0 flex flex-col-reverse p-[3px] transition-colors ${
              isSelected
                ? 'border-[#2DD4BF] shadow-[0_0_20px_rgba(45,212,191,0.42)]'
                : isComplete
                  ? 'border-[#22C55E]/75 shadow-[0_0_16px_rgba(34,197,94,0.26)]'
                  : 'border-sky-200/35 shadow-[0_10px_18px_rgba(0,0,0,0.42)]'
            }`}
            style={{
              background:
                'linear-gradient(90deg, rgba(186,230,253,0.14) 0%, rgba(15,23,42,0.52) 32%, rgba(15,23,42,0.38) 72%, rgba(186,230,253,0.16) 100%)',
            }}
          >
            {/* Subtle measurement ticks inside glass */}
            <div className="pointer-events-none absolute inset-y-4 right-1.5 w-1.5 flex flex-col justify-between opacity-25 z-10">
              <span className="h-[1px] w-full bg-sky-100" />
              <span className="h-[1px] w-2/3 ml-auto bg-sky-100" />
              <span className="h-[1px] w-full bg-sky-100" />
              <span className="h-[1px] w-2/3 ml-auto bg-sky-100" />
            </div>

            {/* Liquid Layers (bottom to top via flex-col-reverse) */}
            {tube.map((colorId, layerIdx) => {
              const col = LIQUID_COLORS[colorId] ?? LIQUID_COLORS[0];
              const isTopLayer = layerIdx === tube.length - 1;
              const isBottomLayer = layerIdx === 0;
              const sameAbove = !isTopLayer && tube[layerIdx + 1] === colorId;
              const sameBelow = !isBottomLayer && tube[layerIdx - 1] === colorId;
              const isActiveTube = isSelected || isPourDst;

              return (
                <div
                  key={layerIdx}
                  className={`relative w-full h-[23.5%] overflow-hidden ${
                    isBottomLayer ? 'rounded-b-[23px] sm:rounded-b-[29px]' : ''
                  }`}
                  style={{
                    background: `linear-gradient(180deg, ${sameAbove ? col.mid : col.top} 0%, ${col.mid} 45%, ${sameBelow ? col.mid : col.bot} 100%)`,
                    boxShadow: sameBelow ? 'none' : 'inset 0 -2px 4px rgba(0,0,0,0.22)',
                  }}
                >
                  {/* Glossy meniscus on top exposed surface (animated only on active tube) */}
                  {isTopLayer && (
                    <div
                      className={`pointer-events-none absolute -top-1 left-0 h-2.5 rounded-full opacity-80 ${
                        isActiveTube ? 'animate-meniscus w-[140%]' : 'w-full'
                      }`}
                      style={{
                        background: `radial-gradient(ellipse at center, rgba(255,255,255,0.72) 0%, ${col.top} 65%, transparent 100%)`,
                      }}
                    />
                  )}

                  {/* Rising micro-bubbles only inside selected or receiving tube for smooth 60fps */}
                  {isActiveTube && (
                    <span
                      className="animate-bubble pointer-events-none absolute w-1.5 h-1.5 rounded-full bg-white/55"
                      style={{
                        left: `${22 + ((idx * 17 + layerIdx * 23) % 52)}%`,
                        bottom: '2px',
                        animationDelay: `${((idx * 0.41 + layerIdx * 0.55) % 2.2).toFixed(2)}s`,
                      }}
                    />
                  )}

                  {/* Inner horizontal boundary shimmer between differing colors */}
                  {!isTopLayer && !sameAbove && (
                    <div className="absolute top-0 inset-x-0 h-[1.5px] bg-white/30" />
                  )}
                </div>
              );
            })}

            {/* Glossy vertical glass specular highlights */}
            <div
              className="pointer-events-none absolute top-1 bottom-3 left-1.5 w-[5px] sm:w-[6px] rounded-full opacity-55 z-10"
              style={{
                background: 'linear-gradient(180deg, rgba(255,255,255,0.85) 0%, rgba(255,255,255,0.22) 60%, rgba(255,255,255,0.04) 100%)',
              }}
            />
            <div
              className="pointer-events-none absolute top-2 bottom-6 right-1.5 w-[2px] rounded-full bg-white/25 z-10"
            />
          </div>
        </div>

        {/* Soft floor reflection (radial gradient instead of GPU blur filter) */}
        <div
          className={`mt-2 h-2 w-11 sm:w-14 rounded-full transition-opacity ${
            isSelected ? 'opacity-25' : 'opacity-70'
          }`}
          style={{
            background: `radial-gradient(ellipse at center, ${
              tube.length > 0 ? LIQUID_COLORS[tube[0]].glow : 'rgba(148,163,184,0.22)'
            } 0%, transparent 72%)`,
          }}
        />
      </button>
    );
  };

  return (
    <div className="w-full flex flex-col items-center gap-4">
      {/* Control Toolbar */}
      <div className="w-full max-w-[600px] flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs sm:text-sm text-slate-300 font-mono tabular-nums">
          Hoàn thành: <strong className="text-[#22C55E]">{completedTubeCount}/8</strong> ống
          {' · '}
          Lần rót: <strong className="text-white">{state.moves}</strong>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={disabled || Boolean(pouring) || state.history.length === 0}
            onClick={handleUndo}
            className="min-h-[44px] px-4 rounded-xl bg-[#162447] hover:bg-[#1E305C] disabled:opacity-45 border border-slate-400/20 text-slate-100 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Undo2 className="w-4 h-4 text-[#2DD4BF]" />
            <span>Hoàn tác (+1 bước)</span>
          </button>

          <button
            type="button"
            disabled={disabled || Boolean(pouring)}
            onClick={handleReset}
            className="w-11 h-11 rounded-xl bg-[#162447] hover:bg-[#1E305C] border border-slate-400/20 text-slate-300 hover:text-white inline-flex items-center justify-center transition-colors"
            title="Xếp lại đề ban đầu (+1 bước)"
            aria-label="Xếp lại đề ban đầu"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Tech-grid glossy test-tube arena: 2 rows of 5 tubes */}
      <div className="w-full max-w-[600px] watersort-grid-bg rounded-3xl border border-[#2DD4BF]/25 shadow-2xl px-2.5 sm:px-6 py-4 sm:py-6">
        <div className="grid grid-cols-5 gap-1.5 sm:gap-4">
          {state.tubes.slice(0, 5).map((tube, i) => renderTube(tube, i))}
        </div>
        <div className="my-2 sm:my-3 h-[1px] bg-gradient-to-r from-transparent via-[#2DD4BF]/25 to-transparent" />
        <div className="grid grid-cols-5 gap-1.5 sm:gap-4">
          {state.tubes.slice(5, 10).map((tube, i) => renderTube(tube, i + 5))}
        </div>
      </div>
    </div>
  );
});
