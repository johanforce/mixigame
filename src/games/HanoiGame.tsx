import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { Crown, RotateCcw, Shuffle, Undo2 } from 'lucide-react';
import { computeDigest, mulberry32 } from '../utils/prng';
import { sound } from '../utils/sound';
import { loadRoundSnapshot, saveRoundSnapshot } from '../utils/storage';
import type { GameComponentProps } from './gameProps';

const MAX_HISTORY = 260;

type PegsState = [number[], number[], number[]];

interface HanoiSetup {
  title: string;
  ruleSummary: string;
  badgeColor: string;
  diskCount: number;
  targetPeg: 0 | 1 | 2;
  initialPegs: PegsState;
  initialOptimalMoves: number;
}

interface HanoiSnapshot {
  pegs: PegsState;
  moves: number;
  totalMoves: number;
  undosUsed: number;
}

interface DragState {
  fromPeg: 0 | 1 | 2;
  disk: number;
  pointerId: number;
  startX: number;
  startY: number;
  dx: number;
  dy: number;
  active: boolean;
  hoverPeg: 0 | 1 | 2 | null;
}

const PEG_NAMES = ['Cọc 1', 'Cọc 2', 'Cọc 3'] as const;

const DISK_STYLES: Record<number, { bg: string; border: string; text: string }> = {
  1: { bg: 'linear-gradient(180deg, #FB7185 0%, #E11D48 100%)', border: '#FDA4AF', text: '#FFFFFF' },
  2: { bg: 'linear-gradient(180deg, #FB923C 0%, #EA580C 100%)', border: '#FDBA74', text: '#FFFFFF' },
  3: { bg: 'linear-gradient(180deg, #FCD34D 0%, #D97706 100%)', border: '#FDE68A', text: '#0A1224' },
  4: { bg: 'linear-gradient(180deg, #4ADE80 0%, #16A34A 100%)', border: '#86EFAC', text: '#052E16' },
  5: { bg: 'linear-gradient(180deg, #2DD4BF 0%, #0D9488 100%)', border: '#99F6E4', text: '#042F2E' },
  6: { bg: 'linear-gradient(180deg, #38BDF8 0%, #0284C7 100%)', border: '#BAE6FD', text: '#FFFFFF' },
  7: { bg: 'linear-gradient(180deg, #818CF8 0%, #4F46E5 100%)', border: '#C7D2FE', text: '#FFFFFF' },
};

function clonePegs(pegs: PegsState): PegsState {
  return [[...pegs[0]], [...pegs[1]], [...pegs[2]]];
}

function isValidPegsState(raw: unknown, diskCount: number): raw is PegsState {
  if (!Array.isArray(raw) || raw.length !== 3) return false;
  const seen = new Set<number>();
  for (let p = 0; p < 3; p += 1) {
    const col = raw[p];
    if (!Array.isArray(col)) return false;
    for (let i = 0; i < col.length; i += 1) {
      const d = col[i];
      if (!Number.isInteger(d) || d < 1 || d > diskCount || seen.has(d)) return false;
      if (i > 0 && d >= col[i - 1]) return false;
      seen.add(d);
    }
  }
  return seen.size === diskCount;
}

function computeStandardRemainingMoves(
  pegs: PegsState,
  diskCount: number,
  targetPeg: 0 | 1 | 2,
): number {
  const pegOfDisk = new Int8Array(diskCount + 1);
  for (let p = 0; p < 3; p += 1) {
    const col = pegs[p];
    for (let i = 0; i < col.length; i += 1) {
      pegOfDisk[col[i]] = p;
    }
  }
  let desired: number = targetPeg;
  let remaining = 0;
  for (let d = diskCount; d >= 1; d -= 1) {
    const cur = pegOfDisk[d];
    if (cur !== desired) {
      remaining += 1 << (d - 1);
      desired = 3 - desired - cur;
    }
  }
  return remaining;
}

function checkMoveRule(
  fromPeg: 0 | 1 | 2,
  toPeg: 0 | 1 | 2,
  movingDisk: number,
  targetTop: number | null,
): { ok: true } | { ok: false; reason: string } {
  if (fromPeg === toPeg) {
    return { ok: false, reason: 'Đĩa đang ở cọc này.' };
  }
  if (targetTop !== null && movingDisk > targetTop) {
    return { ok: false, reason: 'Không thể đặt đĩa lớn lên trên đĩa nhỏ hơn!' };
  }
  return { ok: true };
}

function buildHanoiSetup(seed: number): HanoiSetup {
  const rng = mulberry32((seed ^ 0x48414e4f) >>> 0);
  const targetPeg = Math.floor(rng() * 3) as 0 | 1 | 2;
  const diskCount = 7;
  let bestPegs: PegsState = [[], [], []];
  let bestRem = 0;
  for (let attempt = 0; attempt < 90; attempt += 1) {
    const cand: PegsState = [[], [], []];
    for (let d = diskCount; d >= 1; d -= 1) {
      const p = Math.floor(rng() * 3);
      cand[p].push(d);
    }
    const rem = computeStandardRemainingMoves(cand, diskCount, targetPeg);
    if (rem >= 82 && rem <= 116) {
      bestPegs = cand;
      bestRem = rem;
      break;
    }
    if (Math.abs(rem - 98) < Math.abs(bestRem - 98)) {
      bestPegs = cand;
      bestRem = rem;
    }
  }
  return {
    title: 'Tháp Hà Nội (7 đĩa xáo trộn)',
    ruleSummary:
      '7 đĩa được chia ngẫu nhiên trên 3 cọc. Di chuyển tự do giữa mọi cọc (không vi phạm đĩa lớn đè đĩa nhỏ) để đưa toàn bộ về Cọc Đích.',
    badgeColor: 'text-[#FBBF24] border-[#FBBF24]/40 bg-[#FBBF24]/12',
    diskCount,
    targetPeg,
    initialPegs: bestPegs,
    initialOptimalMoves: bestRem,
  };
}

function countAnchoredTargetDisks(targetCol: number[], diskCount: number): number {
  let count = 0;
  for (let i = 0; i < targetCol.length; i += 1) {
    if (targetCol[i] === diskCount - i) {
      count += 1;
    } else {
      break;
    }
  }
  return count;
}

export const HanoiGame = memo(function HanoiGame({
  seed,
  snapshotKey,
  disabled = false,
  onMetrics,
  onFinish,
  onToast,
}: GameComponentProps) {
  const setup = useMemo(() => buildHanoiSetup(seed), [seed]);

  const [state, setState] = useState<HanoiSnapshot>(() => {
    const saved = loadRoundSnapshot<Partial<HanoiSnapshot>>(snapshotKey);
    if (
      saved &&
      isValidPegsState(saved.pegs, setup.diskCount) &&
      typeof saved.moves === 'number'
    ) {
      return {
        pegs: clonePegs(saved.pegs),
        moves: Math.max(0, Math.floor(saved.moves)),
        totalMoves: Math.max(
          Math.floor(saved.moves),
          typeof saved.totalMoves === 'number' ? Math.floor(saved.totalMoves) : 0,
        ),
        undosUsed: typeof saved.undosUsed === 'number' ? Math.max(0, Math.floor(saved.undosUsed)) : 0,
      };
    }
    return {
      pegs: clonePegs(setup.initialPegs),
      moves: 0,
      totalMoves: 0,
      undosUsed: 0,
    };
  });

  const [history, setHistory] = useState<PegsState[]>([]);
  const [selectedPeg, setSelectedPeg] = useState<0 | 1 | 2 | null>(null);
  const [invalidPeg, setInvalidPeg] = useState<0 | 1 | 2 | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);

  const pegRefs = useRef<(HTMLDivElement | null)[]>([null, null, null]);
  const invalidTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finishedRef = useRef(false);
  const suppressNextPegClickRef = useRef(false);

  const remainingOptimal = useMemo(() => {
    return computeStandardRemainingMoves(state.pegs, setup.diskCount, setup.targetPeg);
  }, [setup, state.pegs]);

  const anchoredCount = useMemo(
    () => countAnchoredTargetDisks(state.pegs[setup.targetPeg], setup.diskCount),
    [state.pegs, setup.targetPeg, setup.diskCount],
  );
  const isSolved =
    remainingOptimal === 0 && state.pegs[setup.targetPeg].length === setup.diskCount;

  const progressPct = isSolved
    ? 100
    : Math.max(
        0,
        Math.min(
          99,
          Math.round(
            ((setup.initialOptimalMoves - remainingOptimal) /
              Math.max(1, setup.initialOptimalMoves)) *
              100,
          ),
        ),
      );

  useEffect(() => {
    saveRoundSnapshot(snapshotKey, state);

    onMetrics({
      progress: progressPct,
      moves: state.moves,
      hudLabel: `Số bước: ${state.moves} · Đích: ${anchoredCount}/${setup.diskCount} đĩa`,
      extra: {
        progressDetail: `${anchoredCount}/${setup.diskCount} đĩa · ${setup.title}`,
      },
    });

    if (isSolved && !finishedRef.current) {
      finishedRef.current = true;
      sound.playFinish();
      const proofMoves = Math.max(state.totalMoves, state.moves, setup.initialOptimalMoves);
      onFinish({
        gameType: 'hanoi',
        seed,
        moves: proofMoves,
        completedUnits: setup.diskCount,
        digest: computeDigest([
          'hanoi',
          seed,
          setup.targetPeg,
          proofMoves,
          state.moves,
        ]),
        meta: {
          undosUsed: state.undosUsed,
        },
      });
    }
  }, [state, progressPct, anchoredCount, isSolved, snapshotKey, seed, setup, onMetrics, onFinish]);

  useEffect(() => {
    return () => {
      if (invalidTimerRef.current) clearTimeout(invalidTimerRef.current);
    };
  }, []);

  const flashInvalidPeg = useCallback(
    (pegIdx: 0 | 1 | 2, reason: string) => {
      sound.playError();
      setInvalidPeg(pegIdx);
      if (invalidTimerRef.current) clearTimeout(invalidTimerRef.current);
      invalidTimerRef.current = setTimeout(() => {
        setInvalidPeg((cur) => (cur === pegIdx ? null : cur));
      }, 420);
      onToast?.(reason, 'warning');
    },
    [onToast],
  );

  const tryMoveDisk = useCallback(
    (fromPeg: 0 | 1 | 2, toPeg: 0 | 1 | 2): boolean => {
      if (disabled || finishedRef.current || fromPeg === toPeg) return false;

      const sourceCol = state.pegs[fromPeg];
      const targetCol = state.pegs[toPeg];
      if (sourceCol.length === 0) return false;

      const movingDisk = sourceCol[sourceCol.length - 1];
      const targetTop = targetCol.length > 0 ? targetCol[targetCol.length - 1] : null;

      const check = checkMoveRule(fromPeg, toPeg, movingDisk, targetTop);
      if (!check.ok) {
        flashInvalidPeg(toPeg, check.reason);
        return false;
      }

      const prevSnapshot = clonePegs(state.pegs);
      const nextPegs = clonePegs(state.pegs);
      nextPegs[fromPeg].pop();
      nextPegs[toPeg].push(movingDisk);

      const newAnchored = countAnchoredTargetDisks(nextPegs[setup.targetPeg], setup.diskCount);
      if (toPeg === setup.targetPeg && newAnchored > anchoredCount) {
        sound.playMatch();
      } else {
        sound.playClick();
      }

      setHistory((prev) => [...prev.slice(-MAX_HISTORY), prevSnapshot]);
      setState((cur) => ({
        ...cur,
        pegs: nextPegs,
        moves: cur.moves + 1,
        totalMoves: cur.totalMoves + 1,
      }));
      setSelectedPeg(null);
      return true;
    },
    [disabled, state.pegs, anchoredCount, setup.targetPeg, setup.diskCount, flashInvalidPeg],
  );

  const handlePegAction = useCallback(
    (pegIdx: 0 | 1 | 2) => {
      if (disabled || finishedRef.current) return;
      if (selectedPeg === null) {
        if (state.pegs[pegIdx].length > 0) {
          setSelectedPeg(pegIdx);
          sound.playClick();
        } else {
          flashInvalidPeg(pegIdx, 'Cọc này trống, không có đĩa để chọn.');
        }
      } else if (selectedPeg === pegIdx) {
        setSelectedPeg(null);
      } else {
        tryMoveDisk(selectedPeg, pegIdx);
      }
    },
    [disabled, selectedPeg, state.pegs, flashInvalidPeg, tryMoveDisk],
  );

  const handleUndo = useCallback(() => {
    if (disabled || finishedRef.current || history.length === 0) return;
    const lastPegs = history[history.length - 1];
    setHistory((prev) => prev.slice(0, -1));
    setState((cur) => ({
      ...cur,
      pegs: lastPegs,
      moves: Math.max(0, cur.moves - 1),
      undosUsed: cur.undosUsed + 1,
    }));
    setSelectedPeg(null);
    sound.playClick();
  }, [disabled, history]);

  const handleReset = useCallback(() => {
    if (disabled || finishedRef.current) return;
    setHistory((prev) => [...prev.slice(-MAX_HISTORY), clonePegs(state.pegs)]);
    setState((cur) => ({
      ...cur,
      pegs: clonePegs(setup.initialPegs),
      moves: 0,
    }));
    setSelectedPeg(null);
    sound.playClick();
  }, [disabled, state.pegs, setup.initialPegs]);

  // Keyboard controls: 1, 2, 3
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (disabled || finishedRef.current) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      let targetPegIdx: 0 | 1 | 2 | null = null;
      if (e.key === '1') targetPegIdx = 0;
      else if (e.key === '2') targetPegIdx = 1;
      else if (e.key === '3') targetPegIdx = 2;

      if (targetPegIdx !== null) {
        e.preventDefault();
        handlePegAction(targetPegIdx);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [disabled, handlePegAction]);

  // Pointer dragging support
  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      if (!drag) return;
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      const active = drag.active || Math.hypot(dx, dy) > 8;

      let hoverPeg: 0 | 1 | 2 | null = null;
      for (let i = 0; i < 3; i += 1) {
        const el = pegRefs.current[i];
        if (el) {
          const rect = el.getBoundingClientRect();
          if (
            e.clientX >= rect.left &&
            e.clientX <= rect.right &&
            e.clientY >= rect.top &&
            e.clientY <= rect.bottom
          ) {
            hoverPeg = i as 0 | 1 | 2;
            break;
          }
        }
      }

      setDrag((cur) => (cur ? { ...cur, dx, dy, active, hoverPeg } : null));
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (!drag) return;
      const { fromPeg, hoverPeg, active } = drag;
      setDrag(null);

      if (active && hoverPeg !== null && hoverPeg !== fromPeg) {
        suppressNextPegClickRef.current = true;
        setTimeout(() => {
          suppressNextPegClickRef.current = false;
        }, 120);
        tryMoveDisk(fromPeg, hoverPeg);
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [drag, tryMoveDisk]);

  const handleTopDiskPointerDown = (
    pegIdx: 0 | 1 | 2,
    disk: number,
    e: ReactPointerEvent<HTMLDivElement>,
  ) => {
    if (disabled || finishedRef.current || e.button > 0) return;
    setDrag({
      fromPeg: pegIdx,
      disk,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      dx: 0,
      dy: 0,
      active: false,
      hoverPeg: null,
    });
  };

  return (
    <div className="w-full flex flex-col items-center gap-3.5 select-none">
      {/* Variant Rule Card */}
      <div className="w-full max-w-[740px] rounded-2xl bg-[#111D3B] border border-slate-400/20 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="space-y-0.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`px-2.5 py-0.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 ${setup.badgeColor}`}
            >
              <Shuffle className="w-3.5 h-3.5 shrink-0" />
              <span>{setup.title}</span>
            </span>
            <span className="text-xs text-slate-400 font-mono tabular-nums">
              Tối thiểu {setup.initialOptimalMoves} bước
            </span>
          </div>
          <p className="text-xs text-slate-300 leading-snug">{setup.ruleSummary}</p>
        </div>
      </div>

      {/* Top Action & Metric Strip */}
      <div className="w-full max-w-[740px] flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs sm:text-sm font-mono tabular-nums text-slate-300">
          <span>
            Số bước: <strong className="text-white">{state.moves}</strong>
          </span>
          <span>
            Về đích:{' '}
            <strong className="text-[#FBBF24]">
              {anchoredCount}/{setup.diskCount}
            </strong>
          </span>
          <span className="text-[#2DD4BF]">~{remainingOptimal} bước còn lại</span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={disabled || isSolved || history.length === 0}
            onClick={handleUndo}
            className="min-h-[40px] px-3 rounded-xl bg-[#162447] hover:bg-[#1E305C] disabled:opacity-40 disabled:cursor-not-allowed border border-slate-400/20 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Undo2 className="w-3.5 h-3.5 shrink-0" />
            <span>Hoàn tác</span>
          </button>
          <button
            type="button"
            disabled={disabled || isSolved || state.moves === 0}
            onClick={handleReset}
            className="min-h-[40px] px-3 rounded-xl bg-[#162447] hover:bg-[#1E305C] disabled:opacity-40 disabled:cursor-not-allowed border border-slate-400/20 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span>Chơi lại</span>
          </button>
        </div>
      </div>

      {/* Main 3-Peg Stage */}
      <div className="w-full max-w-[740px] rounded-3xl bg-[#0B1428] border border-slate-400/20 p-3 sm:p-5 shadow-2xl space-y-2.5">
        <div className="grid grid-cols-3 gap-2 sm:gap-5 items-end">
          {([0, 1, 2] as const).map((pegIdx) => {
            const disks = state.pegs[pegIdx];
            const isTarget = pegIdx === setup.targetPeg;
            const isSelected = selectedPeg === pegIdx;
            const isInvalid = invalidPeg === pegIdx;
            const isDragTarget =
              drag?.active && drag.hoverPeg === pegIdx && drag.fromPeg !== pegIdx;

            const selectedDisk =
              selectedPeg !== null && state.pegs[selectedPeg].length > 0
                ? state.pegs[selectedPeg][state.pegs[selectedPeg].length - 1]
                : null;
            const topDisk = disks.length > 0 ? disks[disks.length - 1] : null;
            const canAcceptSelected =
              selectedPeg !== null &&
              selectedPeg !== pegIdx &&
              selectedDisk !== null &&
              checkMoveRule(selectedPeg, pegIdx, selectedDisk, topDisk).ok;

            return (
              <div
                key={pegIdx}
                ref={(el) => {
                  pegRefs.current[pegIdx] = el;
                }}
                role="button"
                tabIndex={disabled ? -1 : 0}
                aria-label={`${PEG_NAMES[pegIdx]}${isTarget ? ' (Cọc đích)' : ''} — ${disks.length} đĩa`}
                onClick={() => {
                  if (suppressNextPegClickRef.current) return;
                  handlePegAction(pegIdx);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handlePegAction(pegIdx);
                  }
                }}
                className={`group relative rounded-2xl pt-8 pb-3 px-1.5 sm:px-3 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF] cursor-pointer ${
                  isInvalid
                    ? 'bg-[#EF4444]/15 ring-2 ring-[#EF4444]'
                    : isDragTarget
                      ? 'bg-[#2DD4BF]/12 ring-2 ring-[#2DD4BF]'
                      : isSelected
                        ? 'bg-[#162447] ring-2 ring-[#FBBF24]/80'
                        : canAcceptSelected
                          ? 'bg-[#111E3C] hover:bg-[#182952] ring-1 ring-[#2DD4BF]/45'
                          : isTarget
                            ? 'bg-[#121D38] hover:bg-[#172548] ring-1 ring-[#FBBF24]/30'
                            : 'bg-[#0F1B35]/70 hover:bg-[#142346] ring-1 ring-slate-400/10'
                }`}
              >
                {isTarget ? (
                  <div className="absolute top-2 inset-x-0 flex items-center justify-center gap-1 text-[11px] font-bold text-[#FBBF24] pointer-events-none">
                    <Crown className="w-3.5 h-3.5 shrink-0" />
                    <span>ĐÍCH</span>
                  </div>
                ) : (
                  <div className="absolute top-2 inset-x-0 text-center text-[11px] font-medium text-slate-500 pointer-events-none">
                    Phím {pegIdx + 1}
                  </div>
                )}

                <div className="relative h-[220px] sm:h-[244px] flex flex-col-reverse items-center justify-start">
                  <div
                    aria-hidden="true"
                    className={`absolute bottom-0 top-3 w-2.5 sm:w-3 rounded-t-full transition-colors pointer-events-none ${
                      isTarget
                        ? 'bg-gradient-to-b from-[#FDE68A] via-[#F59E0B] to-[#92400E]'
                        : 'bg-gradient-to-b from-slate-400 via-slate-500 to-slate-700'
                    }`}
                  />

                  {disks.map((diskSize, stackIdx) => {
                    const isTop = stackIdx === disks.length - 1;
                    const isLifted = isTop && isSelected && !(drag?.active && drag.fromPeg === pegIdx);
                    const isBeingDragged =
                      isTop && drag?.active && drag.fromPeg === pegIdx && drag.disk === diskSize;
                    const widthPct = 34 + ((diskSize - 1) / (setup.diskCount - 1)) * 60;
                    const style = DISK_STYLES[diskSize] ?? DISK_STYLES[1];

                    return (
                      <div
                        key={diskSize}
                        onPointerDown={
                          isTop ? (e) => handleTopDiskPointerDown(pegIdx, diskSize, e) : undefined
                        }
                        style={{
                          width: `${widthPct}%`,
                          background: style.bg,
                          borderColor: style.border,
                          color: style.text,
                          transform: isBeingDragged
                            ? `translate3d(${drag.dx}px, ${drag.dy}px, 0) scale(1.04)`
                            : isLifted
                              ? 'translate3d(0, -14px, 0) scale(1.03)'
                              : 'translate3d(0, 0, 0)',
                          zIndex: isBeingDragged ? 40 : isLifted ? 20 : 10,
                          touchAction: isTop ? 'none' : 'auto',
                        }}
                        className={`relative h-[26px] sm:h-[29px] mt-[2px] rounded-lg border-t border-b border-black/30 shadow-md flex items-center justify-center font-mono tabular-nums text-xs sm:text-sm font-extrabold select-none ${
                          isBeingDragged
                            ? 'transition-none shadow-2xl ring-2 ring-white/80 cursor-grabbing'
                            : isTop
                              ? 'transition-transform duration-150 cursor-grab hover:brightness-110'
                              : 'transition-transform duration-150 pointer-events-none'
                        } ${isLifted ? 'ring-2 ring-white/90 shadow-lg' : ''}`}
                      >
                        <span>{diskSize}</span>
                      </div>
                    );
                  })}
                </div>

                <div
                  className={`mt-1 h-2.5 sm:h-3 w-full rounded-full ${
                    isTarget
                      ? 'bg-gradient-to-r from-[#B45309] via-[#FBBF24] to-[#B45309]'
                      : 'bg-slate-600/80'
                  }`}
                />

                <div className="mt-2 text-center text-xs font-bold text-slate-300">
                  {PEG_NAMES[pegIdx]}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <p className="text-xs text-slate-400 text-center max-w-[680px] leading-relaxed">
        Chạm cọc, kéo đĩa trên cùng, hoặc bấm phím{' '}
        <span className="font-mono text-slate-200">1 · 2 · 3</span> để đưa đủ {setup.diskCount} đĩa
        về <strong className="text-[#FBBF24]">{PEG_NAMES[setup.targetPeg]} (ĐÍCH)</strong>.
      </p>
    </div>
  );
});
