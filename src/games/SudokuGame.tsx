import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Eraser, Pencil, PenLine, Undo2 } from 'lucide-react';
import { computeDigest } from '../utils/prng';
import { sound } from '../utils/sound';
import { loadRoundSnapshot, saveRoundResultSnapshot, saveRoundSnapshot } from '../utils/storage';
import type { GameComponentProps } from './gameProps';
import {
  BOX_OF,
  COL_OF,
  findRuleConflicts,
  generateMediumSudoku,
  PEERS,
  ROW_OF,
  SUDOKU_CELLS,
} from './sudokuEngine';

const MAX_UNDO_HISTORY = 120;
const MAX_MISTAKES = 3;
const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

export interface SudokuSnapshot {
  values: number[];
  notes: number[];
  moves: number;
  mistakes: number;
  undosUsed: number;
}

interface HistoryEntry {
  values: number[];
  notes: number[];
}

export const SudokuGame = memo(function SudokuGame({
  seed,
  snapshotKey,
  disabled = false,
  onMetrics,
  onFinish,
  onFail,
  onToast,
}: GameComponentProps) {
  const generated = useMemo(() => generateMediumSudoku(seed), [seed]);
  const { puzzle, solution, emptyCount } = generated;

  const [state, setState] = useState<SudokuSnapshot>(() => {
    const saved = loadRoundSnapshot<SudokuSnapshot>(snapshotKey);
    if (
      saved &&
      Array.isArray(saved.values) &&
      saved.values.length === SUDOKU_CELLS &&
      Array.isArray(saved.notes) &&
      saved.notes.length === SUDOKU_CELLS &&
      typeof saved.moves === 'number'
    ) {
      // Ensure fixed clues remain intact even if snapshot was modified
      const values = saved.values.map((v, i) =>
        puzzle[i] !== 0 ? puzzle[i] : Number.isInteger(v) && v >= 0 && v <= 9 ? v : 0,
      );
      const notes = saved.notes.map((m, i) =>
        puzzle[i] !== 0 || values[i] !== 0 ? 0 : Number.isInteger(m) ? m & 0x3fe : 0,
      );
      return {
        values,
        notes,
        moves: saved.moves,
        mistakes:
          typeof saved.mistakes === 'number' && saved.mistakes >= 0
            ? Math.min(MAX_MISTAKES, Math.floor(saved.mistakes))
            : 0,
        undosUsed: typeof saved.undosUsed === 'number' ? saved.undosUsed : 0,
      };
    }
    return {
      values: puzzle.slice(),
      notes: new Array<number>(SUDOKU_CELLS).fill(0),
      moves: 0,
      mistakes: 0,
      undosUsed: 0,
    };
  });

  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [selected, setSelected] = useState<number | null>(() => {
    const firstEmpty = puzzle.findIndex((v) => v === 0);
    return firstEmpty >= 0 ? firstEmpty : 0;
  });
  const [noteMode, setNoteMode] = useState(false);
  const finishedRef = useRef(false);
  const failedRef = useRef(false);
  const prevMistakesRef = useRef(state.mistakes);

  const isLost = state.mistakes >= MAX_MISTAKES;
  const conflicts = useMemo(() => findRuleConflicts(state.values), [state.values]);

  const { filledUserCount, digitCounts, wrongSet, isSolved } = useMemo(() => {
    let filled = 0;
    const counts = new Int8Array(10);
    const wrong = new Set<number>();
    let matchesSolution = true;
    for (let i = 0; i < SUDOKU_CELLS; i += 1) {
      const v = state.values[i];
      if (v >= 1 && v <= 9) {
        if (puzzle[i] === 0 && v !== solution[i]) {
          wrong.add(i);
        } else {
          counts[v] += 1;
          if (puzzle[i] === 0) filled += 1;
        }
      }
      if (v !== solution[i]) matchesSolution = false;
    }
    return {
      filledUserCount: filled,
      digitCounts: counts,
      wrongSet: wrong,
      isSolved: !isLost && matchesSolution && conflicts.size === 0,
    };
  }, [state.values, puzzle, solution, conflicts.size, isLost]);

  // Trigger mistake feedback & 3-mistake loss outside state updaters
  useEffect(() => {
    const prev = prevMistakesRef.current;
    if (state.mistakes > prev) {
      prevMistakesRef.current = state.mistakes;
      if (state.mistakes < MAX_MISTAKES) {
        sound.playError();
        onToast?.(
          `Điền sai số! (${state.mistakes}/${MAX_MISTAKES}) — Còn ${MAX_MISTAKES - state.mistakes} lượt sai.`,
          'warning',
        );
      }
    }

    if (isLost && !failedRef.current && !finishedRef.current) {
      failedRef.current = true;
      saveRoundResultSnapshot(snapshotKey, state);
      sound.playEliminated();
      const delay = state.mistakes > prev ? 750 : 120;
      const id = setTimeout(() => {
        onFail?.('Sudoku sai 3 lần', { isMistakeLimit: true });
      }, delay);
      return () => clearTimeout(id);
    }
    return undefined;
  }, [state, isLost, onFail, onToast, snapshotKey]);

  useEffect(() => {
    saveRoundSnapshot(snapshotKey, state);
    const pct = emptyCount > 0 ? Math.round((filledUserCount / emptyCount) * 100) : 100;
    onMetrics({
      progress: isSolved ? 100 : isLost ? Math.min(95, pct) : Math.min(99, pct),
      moves: state.moves,
      hudLabel: `Đã điền: ${filledUserCount}/${emptyCount} · Lỗi: ${state.mistakes}/${MAX_MISTAKES}`,
    });

    if (isSolved && !finishedRef.current && !failedRef.current) {
      finishedRef.current = true;
      saveRoundResultSnapshot(snapshotKey, state);
      sound.playFinish();
      onFinish({
        gameType: 'sudoku',
        seed,
        moves: Math.max(state.moves, emptyCount),
        completedUnits: emptyCount,
        digest: computeDigest(['sudoku', seed, state.mistakes, state.moves, emptyCount]),
        meta: {
          undosUsed: state.undosUsed,
        },
      });
    }
  }, [
    state,
    filledUserCount,
    emptyCount,
    isSolved,
    isLost,
    snapshotKey,
    seed,
    onMetrics,
    onFinish,
  ]);

  const pushHistory = useCallback((prev: SudokuSnapshot) => {
    setHistory((h) => {
      const next = [...h, { values: prev.values.slice(), notes: prev.notes.slice() }];
      return next.length > MAX_UNDO_HISTORY ? next.slice(next.length - MAX_UNDO_HISTORY) : next;
    });
  }, []);

  const applyDigit = useCallback(
    (digit: number) => {
      if (disabled || finishedRef.current || failedRef.current || selected === null) return;
      if (puzzle[selected] !== 0) return;

      setState((prev) => {
        if (prev.mistakes >= MAX_MISTAKES) return prev;

        if (noteMode) {
          if (prev.values[selected] !== 0) return prev;
          pushHistory(prev);
          const nextNotes = prev.notes.slice();
          nextNotes[selected] ^= 1 << digit;
          sound.playSelect();
          return {
            ...prev,
            notes: nextNotes,
          };
        }

        pushHistory(prev);
        const nextValues = prev.values.slice();
        const nextNotes = prev.notes.slice();

        // Tapping same digit again erases it without counting as a mistake
        if (nextValues[selected] === digit) {
          nextValues[selected] = 0;
          sound.playClick();
          return {
            ...prev,
            values: nextValues,
            moves: prev.moves + 1,
          };
        }

        const isWrong = digit !== solution[selected];
        nextValues[selected] = digit;

        if (isWrong) {
          // Keep existing peer pencil notes intact when player enters a wrong number
          return {
            ...prev,
            values: nextValues,
            moves: prev.moves + 1,
            mistakes: Math.min(MAX_MISTAKES, prev.mistakes + 1),
          };
        }

        // Correct entry: clear cell's notes and auto-prune digit from peer pencil notes
        nextNotes[selected] = 0;
        const bit = 1 << digit;
        const peers = PEERS[selected];
        for (let k = 0; k < peers.length; k += 1) {
          nextNotes[peers[k]] &= ~bit;
        }

        let totalCorrectOfDigit = 0;
        for (let i = 0; i < SUDOKU_CELLS; i += 1) {
          if (nextValues[i] === digit && solution[i] === digit) totalCorrectOfDigit += 1;
        }
        if (totalCorrectOfDigit === 9) sound.playMatch();
        else sound.playClick();

        return {
          ...prev,
          values: nextValues,
          notes: nextNotes,
          moves: prev.moves + 1,
        };
      });
    },
    [disabled, selected, puzzle, solution, noteMode, pushHistory],
  );

  const handleErase = useCallback(() => {
    if (disabled || finishedRef.current || failedRef.current || selected === null) return;
    if (puzzle[selected] !== 0) return;

    setState((prev) => {
      if (prev.mistakes >= MAX_MISTAKES) return prev;
      if (prev.values[selected] === 0 && prev.notes[selected] === 0) return prev;
      pushHistory(prev);
      const nextValues = prev.values.slice();
      const nextNotes = prev.notes.slice();
      nextValues[selected] = 0;
      nextNotes[selected] = 0;
      sound.playClick();
      return {
        ...prev,
        values: nextValues,
        notes: nextNotes,
      };
    });
  }, [disabled, selected, puzzle, pushHistory]);

  const handleUndo = useCallback(() => {
    if (disabled || finishedRef.current || failedRef.current) return;
    setHistory((prevHist) => {
      if (prevHist.length === 0) return prevHist;
      const last = prevHist[prevHist.length - 1];
      sound.playClick();
      // Undo restores board values/notes only — mistake count is never reduced
      setState((prev) =>
        prev.mistakes >= MAX_MISTAKES
          ? prev
          : {
              ...prev,
              values: last.values,
              notes: last.notes,
              undosUsed: prev.undosUsed + 1,
            },
      );
      return prevHist.slice(0, -1);
    });
  }, [disabled]);

  // Keyboard navigation and entry
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (disabled || finishedRef.current || failedRef.current) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndo();
        return;
      }

      if (e.key >= '1' && e.key <= '9') {
        e.preventDefault();
        applyDigit(Number(e.key));
        return;
      }

      if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') {
        e.preventDefault();
        handleErase();
        return;
      }

      const lower = e.key.toLowerCase();
      if (lower === 'n') {
        e.preventDefault();
        sound.playSelect();
        setNoteMode((m) => !m);
        return;
      }
      if (lower === 'z' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        handleUndo();
        return;
      }

      if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        setSelected((cur) => {
          const idx = cur ?? 0;
          const r = ROW_OF[idx];
          const c = COL_OF[idx];
          if (e.key === 'ArrowUp') return ((r + 8) % 9) * 9 + c;
          if (e.key === 'ArrowDown') return ((r + 1) % 9) * 9 + c;
          if (e.key === 'ArrowLeft') return r * 9 + ((c + 8) % 9);
          return r * 9 + ((c + 1) % 9);
        });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [disabled, applyDigit, handleErase, handleUndo]);

  const selectedRow = selected !== null ? ROW_OF[selected] : -1;
  const selectedCol = selected !== null ? COL_OF[selected] : -1;
  const selectedBox = selected !== null ? BOX_OF[selected] : -1;
  const selectedValue = selected !== null ? state.values[selected] : 0;

  return (
    <div className="w-full max-w-[500px] flex flex-col items-center gap-3.5 select-none">
      {/* Top status bar */}
      <div className="w-full flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm font-mono tabular-nums text-slate-300">
        <span>
          Đã điền: <strong className="text-[#A78BFA]">{filledUserCount}</strong>/{emptyCount}
        </span>
        <div className="flex items-center gap-3.5">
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
          <span className="text-slate-400">
            Bước: <strong className="text-white">{state.moves}</strong>
          </span>
        </div>
      </div>

      {/* Game Over Banner when 3 mistakes reached */}
      {isLost && (
        <div className="w-full rounded-2xl bg-[#EF4444]/18 border border-[#EF4444]/50 px-4 py-3 flex items-center justify-center gap-2 text-sm font-bold text-[#FCA5A5]">
          <AlertTriangle className="w-5 h-5 text-[#EF4444] shrink-0" />
          <span>Đã điền sai 3/3 lần — Thua vòng này!</span>
        </div>
      )}

      {/* 9x9 Sudoku Grid */}
      <div className="w-full aspect-square rounded-2xl sm:rounded-3xl bg-[#0B1428] border-2 border-slate-300/35 p-1.5 sm:p-2 shadow-2xl">
        <div className="w-full h-full grid grid-cols-9 grid-rows-9 rounded-xl overflow-hidden border border-slate-300/40">
          {Array.from({ length: SUDOKU_CELLS }, (_, idx) => {
            const r = ROW_OF[idx];
            const c = COL_OF[idx];
            const b = BOX_OF[idx];
            const val = state.values[idx];
            const isGiven = puzzle[idx] !== 0;
            const isSelected = selected === idx;
            const isSameUnit =
              !isSelected &&
              selected !== null &&
              (r === selectedRow || c === selectedCol || b === selectedBox);
            const isSameDigit = !isSelected && selectedValue > 0 && val === selectedValue;
            const isWrongCell = wrongSet.has(idx);
            const isConflict = isWrongCell || conflicts.has(idx);
            const noteMask = state.notes[idx];

            const thickRight = c === 2 || c === 5 ? 'border-r-2 border-r-slate-300/55' : c < 8 ? 'border-r border-r-slate-500/25' : '';
            const thickBottom = r === 2 || r === 5 ? 'border-b-2 border-b-slate-300/55' : r < 8 ? 'border-b border-b-slate-500/25' : '';

            let bgClass = isGiven ? 'bg-[#152445]' : 'bg-[#0E1A33]';
            if (isSelected) {
              bgClass = isConflict ? 'bg-[#EF4444]/35' : 'bg-[#A78BFA]/30';
            } else if (isConflict) {
              bgClass = 'bg-[#EF4444]/22';
            } else if (isSameDigit) {
              bgClass = 'bg-[#A78BFA]/22';
            } else if (isSameUnit) {
              bgClass = isGiven ? 'bg-[#1D315C]' : 'bg-[#16274B]';
            }

            let textClass = isGiven ? 'text-[#F8FAFC] font-extrabold' : 'text-[#38BDF8] font-bold';
            if (isConflict) {
              textClass = isGiven ? 'text-[#FECACA] font-extrabold' : 'text-[#FCA5A5] font-extrabold';
            }

            return (
              <button
                key={idx}
                type="button"
                disabled={disabled}
                onClick={() => setSelected(idx)}
                aria-label={`Ô hàng ${r + 1} cột ${c + 1}${val ? `, số ${val}` : ', trống'}`}
                className={`relative w-full h-full flex items-center justify-center transition-colors duration-75 focus-visible:outline-none ${thickRight} ${thickBottom} ${bgClass} ${
                  isSelected ? 'ring-2 ring-inset ring-[#A78BFA] z-10' : ''
                }`}
              >
                {val > 0 ? (
                  <span className={`font-mono tabular-nums text-[19px] sm:text-[26px] leading-none ${textClass}`}>
                    {val}
                  </span>
                ) : noteMask !== 0 ? (
                  <div className="w-full h-full grid grid-cols-3 grid-rows-3 p-[2px] pointer-events-none">
                    {DIGITS.map((d) => {
                      const has = (noteMask & (1 << d)) !== 0;
                      const hi = has && selectedValue === d;
                      return (
                        <span
                          key={d}
                          className={`flex items-center justify-center font-mono tabular-nums text-[8px] min-[400px]:text-[9px] sm:text-[11px] leading-none font-bold ${
                            hi ? 'text-[#FBBF24]' : has ? 'text-slate-300/85' : 'text-transparent'
                          }`}
                        >
                          {d}
                        </span>
                      );
                    })}
                  </div>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      {/* Mode & Action Toolbar */}
      <div className="w-full flex items-center justify-between gap-2">
        <div className="inline-flex p-1 rounded-2xl bg-[#0F1B35] border border-slate-400/20">
          <button
            type="button"
            disabled={disabled || isLost}
            onClick={() => {
              sound.playSelect();
              setNoteMode(false);
            }}
            aria-pressed={!noteMode}
            className={`min-h-[40px] px-3 sm:px-3.5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              !noteMode ? 'bg-[#A78BFA] text-[#0A1224]' : 'text-slate-300 hover:text-white'
            }`}
          >
            <PenLine className="w-4 h-4 shrink-0" />
            <span>Điền số</span>
          </button>
          <button
            type="button"
            disabled={disabled || isLost}
            onClick={() => {
              sound.playSelect();
              setNoteMode(true);
            }}
            aria-pressed={noteMode}
            className={`min-h-[40px] px-3 sm:px-3.5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              noteMode ? 'bg-[#FBBF24] text-[#0A1224]' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Pencil className="w-4 h-4 shrink-0" />
            <span>Ghi chú</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            disabled={disabled || isLost || history.length === 0}
            onClick={handleUndo}
            className="min-h-[44px] px-3 sm:px-3.5 rounded-xl bg-[#162447] hover:bg-[#1E305C] disabled:opacity-40 border border-slate-400/20 text-slate-200 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Undo2 className="w-4 h-4 shrink-0" />
            <span>Hoàn tác</span>
          </button>
          <button
            type="button"
            disabled={disabled || isLost || selected === null || puzzle[selected] !== 0}
            onClick={handleErase}
            className="hidden sm:inline-flex min-h-[44px] px-3.5 rounded-xl bg-[#162447] hover:bg-[#1E305C] disabled:opacity-40 border border-slate-400/20 text-slate-200 text-sm font-semibold items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Eraser className="w-4 h-4 shrink-0" />
            <span>Xóa</span>
          </button>
        </div>
      </div>

      {/* Number Pad: 2 balanced rows of 5 on mobile (>=48px targets), single row of 9 on desktop */}
      <div className="w-full grid grid-cols-5 sm:grid-cols-9 gap-1.5 sm:gap-2">
        {DIGITS.map((d) => {
          const remaining = 9 - digitCounts[d];
          const done = remaining <= 0;
          return (
            <button
              key={d}
              type="button"
              disabled={disabled || isLost}
              onClick={() => applyDigit(d)}
              aria-label={noteMode ? `Ghi chú số ${d}` : `Điền số ${d}`}
              className={`min-h-[52px] rounded-xl border flex flex-col items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A78BFA] ${
                noteMode
                  ? 'bg-[#162447] hover:bg-[#223664] border-[#FBBF24]/30 text-[#FDE68A]'
                  : done
                    ? 'bg-[#0F1B35]/70 hover:bg-[#162447] border-slate-400/12 text-slate-500'
                    : 'bg-[#162447] hover:bg-[#223664] border-slate-400/25 text-white'
              }`}
            >
              <span className="font-mono tabular-nums text-xl font-extrabold leading-none">
                {d}
              </span>
              <span
                className={`font-mono tabular-nums text-[10px] leading-none mt-1 ${
                  done ? 'text-slate-600' : 'text-slate-400'
                }`}
              >
                {remaining > 0 ? remaining : '✓'}
              </span>
            </button>
          );
        })}

        {/* Mobile Erase button completing the 5x2 pad */}
        <button
          type="button"
          disabled={disabled || isLost || selected === null || puzzle[selected] !== 0}
          onClick={handleErase}
          aria-label="Xóa ô đang chọn"
          className="sm:hidden min-h-[52px] rounded-xl bg-[#162447] hover:bg-[#223664] disabled:opacity-40 border border-slate-400/25 text-slate-200 flex flex-col items-center justify-center gap-0.5 transition-colors"
        >
          <Eraser className="w-5 h-5" />
          <span className="text-[10px] font-semibold leading-none">Xóa</span>
        </button>
      </div>
    </div>
  );
});
