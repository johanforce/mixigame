import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { Check, Lightbulb, Sparkles } from 'lucide-react';
import { computeDigest, mulberry32, seededShuffle } from '../utils/prng';
import { sound } from '../utils/sound';
import { loadRoundSnapshot, saveRoundSnapshot } from '../utils/storage';
import type { GameComponentProps } from './gameProps';

const GRID_SIZE = 10;
const WORD_COUNT = 9;
const WIN_TARGET_WORDS = 5;
const WRONG_PENALTY_SEC = 3;
const HINT_PENALTY_SEC = 15;

interface ThemePack {
  id: string;
  label: string;
  words: string[];
}

const WORD_THEMES: ThemePack[] = [
  {
    id: 'food',
    label: 'Ẩm thực Việt',
    words: [
      'BANHMI',
      'PHOBO',
      'BUNBO',
      'COMTAM',
      'CHAGIO',
      'GOICUON',
      'BANHXEO',
      'MIQUANG',
      'BANHCUON',
      'NEMRAN',
      'XOIGAC',
      'CHETROI',
      'TRASUA',
      'CAPHE',
      'HUITIEU',
      'BUNRIEU',
      'LAUTHAI',
      'NEMCHUA',
      'CAOLAU',
    ],
  },
  {
    id: 'places',
    label: 'Địa danh Việt Nam',
    words: [
      'HANOI',
      'SAIGON',
      'DANANG',
      'DALAT',
      'PHUQUOC',
      'SAPA',
      'NINHBINH',
      'HOIAN',
      'NHATRANG',
      'VUNGTAU',
      'CANTHO',
      'HALONG',
      'CONDAO',
      'QUYNHON',
      'MUINE',
      'TAMDAO',
      'CAMAU',
      'HAGIANG',
      'PHANTHIET',
    ],
  },
  {
    id: 'animals',
    label: 'Động vật',
    words: [
      'GAUTRUC',
      'CAMAP',
      'CAHEO',
      'DAIBANG',
      'BACHTUOC',
      'TEGIAC',
      'NGUAVAN',
      'CHIMSE',
      'KANGURU',
      'CAOCAO',
      'CONVOI',
      'CONMEO',
      'CONCHO',
      'SUATU',
      'HUOUCAO',
      'CHIMSAU',
      'BAODOM',
      'CASAU',
    ],
  },
  {
    id: 'fruits',
    label: 'Trái cây',
    words: [
      'SAURIENG',
      'CHOMCHOM',
      'MANGCUT',
      'DUAHAU',
      'VUASUA',
      'CHERRY',
      'CHUOI',
      'OIXANH',
      'XOAI',
      'BUOI',
      'CHANH',
      'DUDU',
      'QUYT',
      'DUALUOI',
      'TAOTAU',
      'NHOLONG',
      'MITTO',
    ],
  },
  {
    id: 'jobs',
    label: 'Nghề nghiệp',
    words: [
      'BACSI',
      'GIAOVIEN',
      'KYSU',
      'HOASI',
      'DAUBEP',
      'PHICONG',
      'NONGDAN',
      'CONGAN',
      'LUATSU',
      'DIENVIEN',
      'THIETKE',
      'NHABAO',
      'THOMAY',
      'KETOAN',
      'THUKY',
      'CASI',
      'LAPTRINH',
      'THOMOC',
    ],
  },
  {
    id: 'nature',
    label: 'Thiên nhiên',
    words: [
      'MATTROI',
      'MATTRANG',
      'CAUVONG',
      'THACNUOC',
      'BIENCA',
      'HOANGHON',
      'BINHMINH',
      'SAOBANG',
      'TUYETROI',
      'BAOTO',
      'SUONGMU',
      'DONGSONG',
      'DAMMAY',
      'GIOBIEN',
      'RUNGCAY',
      'CONSUOI',
      'NGONNUI',
    ],
  },
  {
    id: 'sports',
    label: 'Thể thao',
    words: [
      'BONGDA',
      'BONGRO',
      'CAULONG',
      'BOILOI',
      'CHAYBO',
      'QUANVOT',
      'VOTHUAT',
      'DAPXE',
      'BONGCHAY',
      'COVUA',
      'COTUONG',
      'NHAYCAO',
      'NHAYXA',
      'DIENKINH',
      'CUATA',
      'BONGBA',
      'DAUCAU',
    ],
  },
  {
    id: 'study',
    label: 'Học tập & Đời sống',
    words: [
      'BUTCHI',
      'BUTMUC',
      'THUOCKE',
      'BALO',
      'QUYENVO',
      'BANGDEN',
      'MAYTINH',
      'GHEGO',
      'BANDEN',
      'DONGHO',
      'GIAYVE',
      'HOPBUT',
      'SACHVO',
      'TAYBUT',
      'KEODAN',
      'DENBAN',
      'TUIDEO',
    ],
  },
];

// 3 natural reading directions only: left->right, top->bottom, top-left->bottom-right
const DIRECTIONS: ReadonlyArray<{ dr: number; dc: number; kind: 'h' | 'v' | 'd' }> = [
  { dr: 0, dc: 1, kind: 'h' },
  { dr: 1, dc: 0, kind: 'v' },
  { dr: 1, dc: 1, kind: 'd' },
];

const WORD_COLORS = [
  'rgba(45, 212, 191, 0.34)', // teal
  'rgba(251, 191, 36, 0.34)', // amber
  'rgba(244, 63, 142, 0.34)', // pink
  'rgba(56, 189, 248, 0.34)', // sky
  'rgba(167, 139, 250, 0.34)', // violet
  'rgba(74, 222, 128, 0.34)', // emerald
  'rgba(251, 146, 60, 0.34)', // orange
  'rgba(232, 121, 249, 0.34)', // fuchsia
  'rgba(96, 165, 250, 0.34)', // blue
];

const WORD_TEXT_ACCENTS = [
  '#5EEAD4',
  '#FDE047',
  '#F9A8D4',
  '#7DD3FC',
  '#C4B5FD',
  '#86EFAC',
  '#FDBA74',
  '#F0ABFC',
  '#93C5FD',
];

const FILLER_POOL = 'AAANNNHHHOOOIIIUUUEEETTTCCGGMBDPPSLKVRXY';

interface WordPlacement {
  word: string;
  cells: number[]; // row * GRID_SIZE + col
  colorIdx: number;
}

interface WordSearchPuzzle {
  themeLabel: string;
  grid: string[]; // length 100
  placements: WordPlacement[];
  wordIndexMap: Map<string, number>;
}

interface WordSearchSnapshot {
  foundWords: string[];
  hintedWords: string[];
  wrongSelections: number;
  hintsUsed: number;
  moves: number;
}

function reverseStr(s: string): string {
  return s.split('').reverse().join('');
}

function hasSubstringConflict(candidate: string, chosen: string[]): boolean {
  const rev = reverseStr(candidate);
  for (const w of chosen) {
    if (w.includes(candidate) || candidate.includes(w) || w.includes(rev) || rev.includes(w)) {
      return true;
    }
  }
  return false;
}

function buildWordSearchPuzzle(seed: number): WordSearchPuzzle {
  const rng = mulberry32(seed >>> 0);
  const theme = WORD_THEMES[Math.floor(rng() * WORD_THEMES.length)];

  // Select 9 mutually substring-free words
  const shuffledPool = seededShuffle(theme.words, rng);
  const chosenWords: string[] = [];
  for (const w of shuffledPool) {
    if (w.length >= 4 && w.length <= 9 && !hasSubstringConflict(w, chosenWords)) {
      chosenWords.push(w);
      if (chosenWords.length === WORD_COUNT) break;
    }
  }

  // Sort longest first for high placement success
  const sortedForPlace = [...chosenWords].sort((a, b) => b.length - a.length);

  for (let attempt = 0; attempt < 80; attempt += 1) {
    const grid = new Array<string>(GRID_SIZE * GRID_SIZE).fill('');
    const placements: WordPlacement[] = [];
    const kindCounts = { h: 0, v: 0, d: 0 };
    let allPlaced = true;

    for (let wi = 0; wi < sortedForPlace.length; wi += 1) {
      const word = sortedForPlace[wi];
      // Encourage balanced horizontal / vertical / diagonal distribution
      const candidates: Array<{ r: number; c: number; dr: number; dc: number; kind: 'h' | 'v' | 'd'; overlaps: number }> = [];

      for (let r = 0; r < GRID_SIZE; r += 1) {
        for (let c = 0; c < GRID_SIZE; c += 1) {
          for (const dir of DIRECTIONS) {
            const endR = r + dir.dr * (word.length - 1);
            const endC = c + dir.dc * (word.length - 1);
            if (endR < 0 || endR >= GRID_SIZE || endC < 0 || endC >= GRID_SIZE) continue;

            let ok = true;
            let overlaps = 0;
            for (let k = 0; k < word.length; k += 1) {
              const nr = r + dir.dr * k;
              const nc = c + dir.dc * k;
              const existing = grid[nr * GRID_SIZE + nc];
              if (existing !== '' && existing !== word[k]) {
                ok = false;
                break;
              }
              if (existing === word[k]) overlaps += 1;
            }
            if (ok) {
              candidates.push({ r, c, dr: dir.dr, dc: dir.dc, kind: dir.kind, overlaps });
            }
          }
        }
      }

      if (candidates.length === 0) {
        allPlaced = false;
        break;
      }

      // Bias toward underrepresented orientation (so every puzzle mixes horizontal, vertical, diagonal)
      const minKind = Math.min(kindCounts.h, kindCounts.v, kindCounts.d);
      const preferred = candidates.filter((cand) => kindCounts[cand.kind] === minKind);
      const pool = preferred.length > 0 ? preferred : candidates;
      const picked = pool[Math.floor(rng() * pool.length)];

      const cells: number[] = [];
      for (let k = 0; k < word.length; k += 1) {
        const nr = picked.r + picked.dr * k;
        const nc = picked.c + picked.dc * k;
        const idx = nr * GRID_SIZE + nc;
        grid[idx] = word[k];
        cells.push(idx);
      }
      kindCounts[picked.kind] += 1;
      placements.push({ word, cells, colorIdx: wi % WORD_COLORS.length });
    }

    if (allPlaced && kindCounts.h >= 2 && kindCounts.v >= 2 && kindCounts.d >= 2) {
      for (let i = 0; i < grid.length; i += 1) {
        if (!grid[i]) {
          grid[i] = FILLER_POOL[Math.floor(rng() * FILLER_POOL.length)];
        }
      }
      // Sort display list alphabetically or by original chosen order
      const displayPlacements = seededShuffle(placements, rng).map((p, idx) => ({
        ...p,
        colorIdx: idx % WORD_COLORS.length,
      }));
      const wordIndexMap = new Map<string, number>();
      displayPlacements.forEach((p, idx) => wordIndexMap.set(p.word, idx));
      return {
        themeLabel: theme.label,
        grid,
        placements: displayPlacements,
        wordIndexMap,
      };
    }
  }

  // Deterministic guaranteed fallback if rare orientation constraint misses
  const fallbackGrid = new Array<string>(GRID_SIZE * GRID_SIZE).fill('');
  const fallbackPlacements: WordPlacement[] = [];
  sortedForPlace.forEach((word, wi) => {
    const row = wi;
    const cells: number[] = [];
    for (let k = 0; k < word.length; k += 1) {
      const idx = row * GRID_SIZE + k;
      fallbackGrid[idx] = word[k];
      cells.push(idx);
    }
    fallbackPlacements.push({ word, cells, colorIdx: wi % WORD_COLORS.length });
  });
  for (let i = 0; i < fallbackGrid.length; i += 1) {
    if (!fallbackGrid[i]) fallbackGrid[i] = FILLER_POOL[i % FILLER_POOL.length];
  }
  const wordIndexMap = new Map<string, number>();
  fallbackPlacements.forEach((p, idx) => wordIndexMap.set(p.word, idx));
  return {
    themeLabel: theme.label,
    grid: fallbackGrid,
    placements: fallbackPlacements,
    wordIndexMap,
  };
}

function computeSnappedPath(startIdx: number, curIdx: number): number[] {
  const sr = Math.floor(startIdx / GRID_SIZE);
  const sc = startIdx % GRID_SIZE;
  const cr = Math.floor(curIdx / GRID_SIZE);
  const cc = curIdx % GRID_SIZE;
  const dr = cr - sr;
  const dc = cc - sc;
  if (dr === 0 && dc === 0) return [startIdx];

  // Snap to closest 8-way compass direction
  const angle = Math.atan2(dr, dc);
  const octant = Math.round(angle / (Math.PI / 4));
  const snappedAngle = octant * (Math.PI / 4);
  const stepR = Math.round(Math.sin(snappedAngle));
  const stepC = Math.round(Math.cos(snappedAngle));

  const len = Math.max(Math.abs(dr), Math.abs(dc));
  const path: number[] = [];
  for (let k = 0; k <= len; k += 1) {
    const r = sr + stepR * k;
    const c = sc + stepC * k;
    if (r < 0 || r >= GRID_SIZE || c < 0 || c >= GRID_SIZE) break;
    path.push(r * GRID_SIZE + c);
  }
  return path;
}

export const WordSearchGame = memo(function WordSearchGame({
  seed,
  snapshotKey,
  disabled = false,
  onMetrics,
  onFinish,
  onToast,
}: GameComponentProps) {
  const puzzle = useMemo(() => buildWordSearchPuzzle(seed), [seed]);

  const [state, setState] = useState<WordSearchSnapshot>(() => {
    const saved = loadRoundSnapshot<Partial<WordSearchSnapshot>>(snapshotKey);
    if (saved && Array.isArray(saved.foundWords)) {
      const validWords = new Set(puzzle.placements.map((p) => p.word));
      return {
        foundWords: saved.foundWords.filter((w): w is string => typeof w === 'string' && validWords.has(w)),
        hintedWords: Array.isArray(saved.hintedWords)
          ? saved.hintedWords.filter((w): w is string => typeof w === 'string' && validWords.has(w))
          : [],
        wrongSelections: typeof saved.wrongSelections === 'number' ? Math.max(0, saved.wrongSelections) : 0,
        hintsUsed: typeof saved.hintsUsed === 'number' ? Math.max(0, saved.hintsUsed) : 0,
        moves: typeof saved.moves === 'number' ? Math.max(0, saved.moves) : 0,
      };
    }
    return {
      foundWords: [],
      hintedWords: [],
      wrongSelections: 0,
      hintsUsed: 0,
      moves: 0,
    };
  });

  const [dragPath, setDragPath] = useState<number[]>([]);
  const [errorPath, setErrorPath] = useState<number[]>([]);
  const [penaltyFlash, setPenaltyFlash] = useState<string | null>(null);
  const dragStartRef = useRef<number | null>(null);
  const dragPathRef = useRef<number[]>([]);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const finishedRef = useRef(false);
  const prevWordsCountRef = useRef(state.foundWords.length);
  const prevPenaltyRef = useRef(
    state.wrongSelections * WRONG_PENALTY_SEC + state.hintsUsed * HINT_PENALTY_SEC,
  );

  const foundSet = useMemo(() => new Set(state.foundWords), [state.foundWords]);
  const penaltySec = state.wrongSelections * WRONG_PENALTY_SEC + state.hintsUsed * HINT_PENALTY_SEC;

  // Map each cell -> highlight color from found words, plus active first-letter hints
  const { cellColors, hintedCells } = useMemo(() => {
    const colors = new Map<number, string>();
    for (const p of puzzle.placements) {
      if (foundSet.has(p.word)) {
        const bg = WORD_COLORS[p.colorIdx];
        for (const idx of p.cells) {
          colors.set(idx, bg);
        }
      }
    }
    const hints = new Set<number>();
    for (const hw of state.hintedWords) {
      if (!foundSet.has(hw)) {
        const idx = puzzle.wordIndexMap.get(hw);
        if (idx !== undefined) {
          hints.add(puzzle.placements[idx].cells[0]);
        }
      }
    }
    return { cellColors: colors, hintedCells: hints };
  }, [foundSet, puzzle, state.hintedWords]);

  // Save snapshot
  useEffect(() => {
    saveRoundSnapshot(snapshotKey, state);
  }, [snapshotKey, state]);

  // Report metrics & check win (5 out of 9 words)
  useEffect(() => {
    const foundCount = state.foundWords.length;
    const progress =
      foundCount >= WIN_TARGET_WORDS
        ? 100
        : Math.min(99, Math.round((foundCount / WIN_TARGET_WORDS) * 100));
    const urgent =
      foundCount !== prevWordsCountRef.current || penaltySec !== prevPenaltyRef.current;
    prevWordsCountRef.current = foundCount;
    prevPenaltyRef.current = penaltySec;

    onMetrics({
      progress,
      moves: state.moves,
      hudLabel: `${foundCount}/${WIN_TARGET_WORDS} từ${penaltySec > 0 ? ` · +${penaltySec}s` : ''}`,
      extra: {
        wordsFound: foundCount,
        penaltyMs: penaltySec * 1000,
        progressDetail: `${foundCount}/${WIN_TARGET_WORDS} từ${penaltySec > 0 ? ` (+${penaltySec}s)` : ''}`,
        urgent,
      },
    });

    if (foundCount >= WIN_TARGET_WORDS && !finishedRef.current) {
      finishedRef.current = true;
      sound.playFinish();
      onFinish({
        gameType: 'wordsearch',
        seed,
        moves: Math.max(WIN_TARGET_WORDS, state.moves),
        completedUnits: foundCount,
        digest: computeDigest([
          'wordsearch',
          seed,
          state.moves,
          state.wrongSelections,
          state.hintsUsed,
        ]),
        meta: {
          wrongSelections: state.wrongSelections,
          hintsUsed: state.hintsUsed,
        },
      });
    }
  }, [onFinish, onMetrics, penaltySec, seed, state.foundWords.length, state.hintsUsed, state.moves, state.wrongSelections]);

  const showFlash = useCallback((label: string) => {
    setPenaltyFlash(label);
    setTimeout(() => {
      setPenaltyFlash((cur) => (cur === label ? null : cur));
    }, 1100);
  }, []);

  const getCellFromPoint = useCallback((clientX: number, clientY: number): number | null => {
    const el = gridRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    if (x < 0 || y < 0 || x >= rect.width || y >= rect.height) return null;
    const c = Math.min(GRID_SIZE - 1, Math.max(0, Math.floor((x / rect.width) * GRID_SIZE)));
    const r = Math.min(GRID_SIZE - 1, Math.max(0, Math.floor((y / rect.height) * GRID_SIZE)));
    return r * GRID_SIZE + c;
  }, []);

  const commitSelection = useCallback(
    (path: number[]) => {
      if (path.length < 2 || disabled || finishedRef.current) return;
      const forward = path.map((idx) => puzzle.grid[idx]).join('');
      const backward = reverseStr(forward);

      const matched = puzzle.placements.find(
        (p) => p.word === forward || p.word === backward,
      );

      if (matched) {
        if (foundSet.has(matched.word)) {
          // Already found — no penalty
          sound.playClick();
          return;
        }
        sound.playMatch();
        setState((prev) => {
          if (prev.foundWords.includes(matched.word)) return prev;
          return {
            ...prev,
            foundWords: [...prev.foundWords, matched.word],
            moves: prev.moves + 1,
          };
        });
        return;
      }

      // Wrong drag selection -> +3s penalty
      sound.playError();
      setErrorPath(path);
      setTimeout(() => setErrorPath([]), 380);
      showFlash(`Sai! +${WRONG_PENALTY_SEC}s`);
      setState((prev) => ({
        ...prev,
        wrongSelections: prev.wrongSelections + 1,
        moves: prev.moves + 1,
      }));
    },
    [disabled, foundSet, puzzle, showFlash],
  );

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (disabled || finishedRef.current) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const idx = getCellFromPoint(e.clientX, e.clientY);
    if (idx === null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartRef.current = idx;
    dragPathRef.current = [idx];
    setDragPath([idx]);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragStartRef.current === null) return;
    const idx = getCellFromPoint(e.clientX, e.clientY);
    if (idx === null) return;
    const nextPath = computeSnappedPath(dragStartRef.current, idx);
    const prev = dragPathRef.current;
    if (
      nextPath.length !== prev.length ||
      nextPath[nextPath.length - 1] !== prev[prev.length - 1]
    ) {
      dragPathRef.current = nextPath;
      setDragPath(nextPath);
    }
  };

  const handlePointerEnd = () => {
    if (dragStartRef.current === null) return;
    const finalPath = dragPathRef.current;
    dragStartRef.current = null;
    dragPathRef.current = [];
    setDragPath([]);
    commitSelection(finalPath);
  };

  const handleHint = () => {
    if (disabled || finishedRef.current) return;
    const unhinted = puzzle.placements.find(
      (p) => !foundSet.has(p.word) && !state.hintedWords.includes(p.word),
    );
    if (!unhinted) {
      onToast?.('Tất cả các từ còn lại đã được sáng chữ cái đầu!', 'info');
      return;
    }
    sound.playSelect();
    showFlash(`Gợi ý +${HINT_PENALTY_SEC}s`);
    setState((prev) => ({
      ...prev,
      hintedWords: [...prev.hintedWords, unhinted.word],
      hintsUsed: prev.hintsUsed + 1,
    }));
  };

  const dragSet = useMemo(() => new Set(dragPath), [dragPath]);
  const errorSet = useMemo(() => new Set(errorPath), [errorPath]);
  const previewWord = dragPath.length >= 2 ? dragPath.map((i) => puzzle.grid[i]).join('') : '';

  const canHint = puzzle.placements.some(
    (p) => !foundSet.has(p.word) && !state.hintedWords.includes(p.word),
  );

  return (
    <div className="w-full max-w-[780px] flex flex-col items-center gap-3.5 select-none">
      {/* Compact Game Toolbar */}
      <div className="w-full flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-2xl bg-[#162447]/95 border border-slate-400/15">
        <div className="flex items-center gap-3 text-xs sm:text-sm min-w-0">
          <span className="inline-flex items-center gap-1.5 font-bold text-[#10B981]">
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>Chủ đề: {puzzle.themeLabel}</span>
          </span>
          <span className="text-slate-500">·</span>
          <span className="font-mono tabular-nums text-slate-200 font-semibold">
            Đã tìm {state.foundWords.length}/{WIN_TARGET_WORDS} từ
          </span>
          {penaltySec > 0 && (
            <>
              <span className="text-slate-500">·</span>
              <span className="font-mono tabular-nums font-bold text-[#F59E0B]">
                Phạt +{penaltySec}s
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          {penaltyFlash && (
            <span className="text-xs font-bold text-[#FB7185] font-mono tabular-nums animate-pulse">
              {penaltyFlash}
            </span>
          )}
          <button
            type="button"
            disabled={disabled || !canHint}
            onClick={handleHint}
            className="min-h-[40px] px-3.5 rounded-xl bg-[#FBBF24]/15 hover:bg-[#FBBF24]/25 disabled:opacity-40 border border-[#FBBF24]/35 text-[#FDE047] text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Lightbulb className="w-4 h-4 shrink-0" />
            <span>Gợi ý (+15s)</span>
          </button>
        </div>
      </div>

      {/* Main Split: 10x10 Grid + 9-Word Sidebar */}
      <div className="w-full flex flex-col md:flex-row items-center md:items-start justify-center gap-5">
        {/* 10x10 Letter Grid */}
        <div className="w-full max-w-[440px] flex flex-col items-center gap-2">
          <div className="w-full flex items-center justify-between px-1 text-xs text-slate-400 min-h-[20px]">
            <span>Kéo trái→phải, trên→dưới hoặc chéo ↘ · tìm {WIN_TARGET_WORDS}/{WORD_COUNT} từ (sai +{WRONG_PENALTY_SEC}s)</span>
            {previewWord && (
              <span className="font-mono font-bold text-[#2DD4BF] tracking-wider">
                {previewWord}
              </span>
            )}
          </div>

          <div
            ref={gridRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerEnd}
            onPointerCancel={handlePointerEnd}
            className="w-full aspect-square p-2 sm:p-2.5 rounded-3xl bg-[#0F1B35] border border-slate-400/20 shadow-2xl touch-none select-none grid grid-cols-10 grid-rows-10 gap-1 sm:gap-1.5"
            role="grid"
            aria-label="Bảng chữ tìm từ 10x10"
          >
            {puzzle.grid.map((letter, idx) => {
              const isDragging = dragSet.has(idx);
              const isError = errorSet.has(idx);
              const foundBg = cellColors.get(idx);
              const isHint = hintedCells.has(idx);

              return (
                <div
                  key={idx}
                  role="gridcell"
                  className={`relative rounded-xl flex items-center justify-center font-sans font-extrabold text-base sm:text-lg tracking-wide transition-transform duration-100 ${
                    isError
                      ? 'bg-[#EF4444]/65 text-white scale-95'
                      : isDragging
                        ? 'bg-[#2DD4BF] text-[#0A1224] scale-[1.06] shadow-md z-10'
                        : isHint
                          ? 'bg-[#FBBF24]/25 text-[#FDE047] ring-2 ring-[#FBBF24] z-10'
                          : foundBg
                            ? 'text-white'
                            : 'bg-[#162447] text-slate-100 hover:bg-[#1E305C]'
                  }`}
                  style={
                    !isError && !isDragging && !isHint && foundBg
                      ? { backgroundColor: foundBg }
                      : undefined
                  }
                >
                  {letter}
                </div>
              );
            })}
          </div>
        </div>

        {/* 9-Word Target Checklist Beside Grid */}
        <aside className="w-full max-w-[440px] md:w-[270px] rounded-3xl bg-[#162447]/95 border border-slate-400/15 p-4 space-y-3 shrink-0">
          <div className="flex items-center justify-between border-b border-slate-400/15 pb-2.5">
            <h2 className="font-display text-sm sm:text-base font-bold text-white">
              Tìm {WIN_TARGET_WORDS}/{WORD_COUNT} từ
            </h2>
            <span className="font-mono tabular-nums text-xs text-[#2DD4BF] font-bold">
              {state.foundWords.length}/{WIN_TARGET_WORDS}
            </span>
          </div>

          <div className="grid grid-cols-3 md:grid-cols-1 gap-2">
            {puzzle.placements.map((p) => {
              const found = foundSet.has(p.word);
              const hinted = !found && state.hintedWords.includes(p.word);
              const accent = WORD_TEXT_ACCENTS[p.colorIdx];
              return (
                <div
                  key={p.word}
                  className={`px-3 py-2 rounded-xl border text-xs sm:text-sm font-mono font-bold tracking-wider flex items-center justify-between gap-2 transition-colors ${
                    found
                      ? 'bg-[#0F1B35]/60 border-slate-400/10 text-slate-500 line-through'
                      : hinted
                        ? 'bg-[#FBBF24]/12 border-[#FBBF24]/45 text-[#FDE047]'
                        : 'bg-[#0F1B35] border-slate-400/15 text-slate-100'
                  }`}
                >
                  <span className="truncate" style={found ? { color: accent, opacity: 0.7 } : undefined}>
                    {p.word}
                  </span>
                  {found && <Check className="w-3.5 h-3.5 text-[#22C55E] shrink-0" />}
                  {hinted && <Lightbulb className="w-3.5 h-3.5 text-[#FBBF24] shrink-0" />}
                </div>
              );
            })}
          </div>

          <div className="pt-2 border-t border-slate-400/10 text-[11px] text-slate-400 leading-relaxed space-y-1">
            <p>• Chọn sai dải chữ: +3 giây/lần.</p>
            <p>• Dùng gợi ý chữ cái đầu: +15 giây/lần.</p>
          </div>
        </aside>
      </div>
    </div>
  );
});
