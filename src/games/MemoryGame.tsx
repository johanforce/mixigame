import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { computeDigest, mulberry32, seededShuffle } from '../utils/prng';
import { sound } from '../utils/sound';
import { loadRoundSnapshot, saveRoundSnapshot } from '../utils/storage';
import type { GameComponentProps } from './gameProps';

// 24 distinct high-contrast emojis (48 cards total: 8x6)
const MEMORY_EMOJIS = [
  '🍎', '🍌', '🍇', '🍉', '🍓', '🍒',
  '🦊', '🐼', '🦁', '🐸', '🐙', '🦋',
  '🚀', '⚽', '🎸', '🎯', '👑', '💎',
  '🌻', '🌵', '🌈', '🔥', '❄️', '⚡',
];

const TOTAL_PAIRS = 24;

interface MemorySnapshot {
  matched: number[]; // indices of matched cards
  flips: number; // number of pair attempts (turns)
}

export const MemoryGame = memo(function MemoryGame({
  seed,
  snapshotKey,
  disabled = false,
  onMetrics,
  onFinish,
}: GameComponentProps) {
  const deck = useMemo(() => {
    const rng = mulberry32(seed);
    const pairs: string[] = [];
    for (const emoji of MEMORY_EMOJIS) {
      pairs.push(emoji, emoji);
    }
    return seededShuffle(pairs, rng);
  }, [seed]);

  const [state, setState] = useState<MemorySnapshot>(() => {
    const saved = loadRoundSnapshot<MemorySnapshot>(snapshotKey);
    if (saved && Array.isArray(saved.matched) && typeof saved.flips === 'number') {
      return saved;
    }
    return { matched: [], flips: 0 };
  });

  const [flipped, setFlipped] = useState<number[]>([]);
  const [mismatchPair, setMismatchPair] = useState<number[]>([]);
  const lockRef = useRef(false);
  const finishedRef = useRef(false);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, []);

  const matchedSet = useMemo(() => new Set(state.matched), [state.matched]);
  const pairsFound = Math.floor(state.matched.length / 2);

  useEffect(() => {
    saveRoundSnapshot(snapshotKey, state);
    const solved = pairsFound === TOTAL_PAIRS;
    onMetrics({
      progress: solved ? 100 : Math.round((pairsFound / TOTAL_PAIRS) * 100),
      moves: state.flips,
      hudLabel: `Cặp: ${pairsFound}/${TOTAL_PAIRS} · Lượt: ${state.flips}`,
    });

    if (solved && !finishedRef.current && state.flips >= TOTAL_PAIRS) {
      finishedRef.current = true;
      sound.playFinish();
      onFinish({
        gameType: 'memory',
        seed,
        moves: state.flips,
        completedUnits: TOTAL_PAIRS,
        digest: computeDigest(['memory', seed, state.flips, state.matched.length]),
        meta: { flips: state.flips },
      });
    }
  }, [state, pairsFound, snapshotKey, seed, onMetrics, onFinish]);

  const handleCardClick = useCallback(
    (idx: number) => {
      if (disabled || finishedRef.current || lockRef.current) return;
      if (matchedSet.has(idx) || flipped.includes(idx)) return;

      sound.playFlip();

      if (flipped.length === 0) {
        setFlipped([idx]);
        return;
      }

      if (flipped.length === 1) {
        const first = flipped[0];
        const pair = [first, idx];
        setFlipped(pair);
        lockRef.current = true;

        if (deck[first] === deck[idx]) {
          // Match!
          setTimeout(() => sound.playMatch(), 100);
          timeoutRef.current = setTimeout(() => {
            setState((prev) => ({
              matched: [...prev.matched, first, idx],
              flips: prev.flips + 1,
            }));
            setFlipped([]);
            lockRef.current = false;
          }, 260);
        } else {
          // Mismatch: show for 0.8s then flip back
          setMismatchPair(pair);
          setTimeout(() => sound.playError(), 120);
          timeoutRef.current = setTimeout(() => {
            setState((prev) => ({
              ...prev,
              flips: prev.flips + 1,
            }));
            setFlipped([]);
            setMismatchPair([]);
            lockRef.current = false;
          }, 800);
        }
      }
    },
    [disabled, matchedSet, flipped, deck],
  );

  return (
    <div className="w-full flex flex-col items-center gap-4">
      <div className="w-full max-w-[700px] flex items-center justify-between text-xs sm:text-sm text-slate-300 font-mono tabular-nums">
        <span>
          Đã tìm: <strong className="text-[#22C55E]">{pairsFound}/{TOTAL_PAIRS}</strong> cặp
        </span>
        <span>
          Lượt lật: <strong className="text-white">{state.flips}</strong>
        </span>
      </div>

      {/* 6x8 on narrow portrait phone, 8x6 on tablet/desktop */}
      <div className="w-full max-w-[700px] rounded-3xl bg-[#0F1B35] border border-slate-400/15 p-2.5 sm:p-4 shadow-2xl">
        <div className="grid grid-cols-6 sm:grid-cols-8 gap-1.5 sm:gap-2.5">
          {deck.map((emoji, idx) => {
            const isMatched = matchedSet.has(idx);
            const isFlipped = isMatched || flipped.includes(idx);
            const isMismatch = mismatchPair.includes(idx);

            return (
              <button
                key={idx}
                type="button"
                disabled={disabled || isMatched}
                onClick={() => handleCardClick(idx)}
                aria-label={isFlipped ? `Thẻ ${emoji}` : `Úp thẻ số ${idx + 1}`}
                className="perspective-1000 aspect-[4/4.4] min-h-[46px] sm:min-h-[68px] w-full focus-visible:outline-none select-none"
              >
                <div
                  className={`relative w-full h-full preserve-3d transition-transform duration-300 ease-out ${
                    isFlipped ? 'rotate-y-180' : 'hover:scale-[1.03] active:scale-[0.97]'
                  }`}
                >
                  {/* Card Back */}
                  <div className="backface-hidden absolute inset-0 rounded-xl bg-gradient-to-br from-[#1E3566] to-[#132245] border border-slate-300/20 shadow-md flex items-center justify-center">
                    <span className="w-5 h-5 sm:w-6 sm:h-6 rounded-lg border border-[#2DD4BF]/35 rotate-45 flex items-center justify-center">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#2DD4BF]/60" />
                    </span>
                  </div>

                  {/* Card Front */}
                  <div
                    className={`backface-hidden rotate-y-180 absolute inset-0 rounded-xl flex items-center justify-center text-2xl sm:text-3xl shadow-md border-2 transition-colors ${
                      isMatched
                        ? 'bg-[#12352C] border-[#22C55E]/70 opacity-85'
                        : isMismatch
                          ? 'bg-[#3B1829] border-[#EF4444]'
                          : 'bg-[#1E305C] border-[#FBBF24]'
                    }`}
                  >
                    <span aria-hidden="true" className="leading-none">
                      {emoji}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
});
