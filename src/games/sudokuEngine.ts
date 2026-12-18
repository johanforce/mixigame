import { mulberry32, seededShuffle } from '../utils/prng';

export const SUDOKU_SIZE = 9;
export const SUDOKU_CELLS = 81;

export const ROW_OF = new Uint8Array(SUDOKU_CELLS);
export const COL_OF = new Uint8Array(SUDOKU_CELLS);
export const BOX_OF = new Uint8Array(SUDOKU_CELLS);
export const UNITS: number[][] = [];
export const PEERS: number[][] = Array.from({ length: SUDOKU_CELLS }, () => []);

const ALL_DIGITS_MASK = 0x3fe; // bits 1..9

for (let i = 0; i < SUDOKU_CELLS; i += 1) {
  const r = Math.floor(i / 9);
  const c = i % 9;
  ROW_OF[i] = r;
  COL_OF[i] = c;
  BOX_OF[i] = Math.floor(r / 3) * 3 + Math.floor(c / 3);
}

for (let r = 0; r < 9; r += 1) {
  UNITS.push(Array.from({ length: 9 }, (_, c) => r * 9 + c));
}
for (let c = 0; c < 9; c += 1) {
  UNITS.push(Array.from({ length: 9 }, (_, r) => r * 9 + c));
}
for (let b = 0; b < 9; b += 1) {
  const br = Math.floor(b / 3) * 3;
  const bc = (b % 3) * 3;
  const cells: number[] = [];
  for (let dr = 0; dr < 3; dr += 1) {
    for (let dc = 0; dc < 3; dc += 1) {
      cells.push((br + dr) * 9 + (bc + dc));
    }
  }
  UNITS.push(cells);
}

for (let i = 0; i < SUDOKU_CELLS; i += 1) {
  const set = new Set<number>();
  const r = ROW_OF[i];
  const c = COL_OF[i];
  const b = BOX_OF[i];
  for (const idx of UNITS[r]) if (idx !== i) set.add(idx);
  for (const idx of UNITS[9 + c]) if (idx !== i) set.add(idx);
  for (const idx of UNITS[18 + b]) if (idx !== i) set.add(idx);
  PEERS[i] = Array.from(set);
}

function popcount(mask: number): number {
  let m = mask;
  let count = 0;
  while (m) {
    m &= m - 1;
    count += 1;
  }
  return count;
}

function lowestDigit(mask: number): number {
  for (let d = 1; d <= 9; d += 1) {
    if (mask & (1 << d)) return d;
  }
  return 0;
}

function generateSolvedGrid(rng: () => number): number[] {
  const board = new Array<number>(SUDOKU_CELLS).fill(0);
  const rowMask = new Int32Array(9);
  const colMask = new Int32Array(9);
  const boxMask = new Int32Array(9);

  // Fill diagonal 3x3 boxes independently first for instant randomization
  for (let b = 0; b < 9; b += 4) {
    const digits = seededShuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], rng);
    const cells = UNITS[18 + b];
    for (let k = 0; k < 9; k += 1) {
      const idx = cells[k];
      const d = digits[k];
      const bit = 1 << d;
      board[idx] = d;
      rowMask[ROW_OF[idx]] |= bit;
      colMask[COL_OF[idx]] |= bit;
      boxMask[b] |= bit;
    }
  }

  function backtrack(): boolean {
    let bestIdx = -1;
    let bestMask = 0;
    let bestCount = 10;

    for (let i = 0; i < SUDOKU_CELLS; i += 1) {
      if (board[i] !== 0) continue;
      const used = rowMask[ROW_OF[i]] | colMask[COL_OF[i]] | boxMask[BOX_OF[i]];
      const avail = ALL_DIGITS_MASK & ~used;
      const cnt = popcount(avail);
      if (cnt === 0) return false;
      if (cnt < bestCount) {
        bestCount = cnt;
        bestIdx = i;
        bestMask = avail;
        if (cnt === 1) break;
      }
    }

    if (bestIdx === -1) return true;

    const r = ROW_OF[bestIdx];
    const c = COL_OF[bestIdx];
    const b = BOX_OF[bestIdx];

    const digits: number[] = [];
    for (let d = 1; d <= 9; d += 1) {
      if (bestMask & (1 << d)) digits.push(d);
    }
    for (let i = digits.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = digits[i];
      digits[i] = digits[j];
      digits[j] = tmp;
    }

    for (let i = 0; i < digits.length; i += 1) {
      const d = digits[i];
      const bit = 1 << d;
      board[bestIdx] = d;
      rowMask[r] |= bit;
      colMask[c] |= bit;
      boxMask[b] |= bit;
      if (backtrack()) return true;
      board[bestIdx] = 0;
      rowMask[r] &= ~bit;
      colMask[c] &= ~bit;
      boxMask[b] &= ~bit;
    }
    return false;
  }

  backtrack();
  return board;
}

export function countSolutions(puzzle: readonly number[], limit = 2): number {
  const board = puzzle.slice();
  const rowMask = new Int32Array(9);
  const colMask = new Int32Array(9);
  const boxMask = new Int32Array(9);

  for (let i = 0; i < SUDOKU_CELLS; i += 1) {
    const d = board[i];
    if (d === 0) continue;
    const bit = 1 << d;
    const r = ROW_OF[i];
    const c = COL_OF[i];
    const b = BOX_OF[i];
    if ((rowMask[r] | colMask[c] | boxMask[b]) & bit) return 0;
    rowMask[r] |= bit;
    colMask[c] |= bit;
    boxMask[b] |= bit;
  }

  let found = 0;

  function search(): void {
    if (found >= limit) return;
    let bestIdx = -1;
    let bestMask = 0;
    let bestCount = 10;

    for (let i = 0; i < SUDOKU_CELLS; i += 1) {
      if (board[i] !== 0) continue;
      const used = rowMask[ROW_OF[i]] | colMask[COL_OF[i]] | boxMask[BOX_OF[i]];
      const avail = ALL_DIGITS_MASK & ~used;
      const cnt = popcount(avail);
      if (cnt === 0) return;
      if (cnt < bestCount) {
        bestCount = cnt;
        bestIdx = i;
        bestMask = avail;
        if (cnt === 1) break;
      }
    }

    if (bestIdx === -1) {
      found += 1;
      return;
    }

    const r = ROW_OF[bestIdx];
    const c = COL_OF[bestIdx];
    const b = BOX_OF[bestIdx];
    let mask = bestMask;
    while (mask) {
      const bit = mask & -mask;
      mask ^= bit;
      board[bestIdx] = lowestDigit(bit);
      rowMask[r] |= bit;
      colMask[c] |= bit;
      boxMask[b] |= bit;
      search();
      board[bestIdx] = 0;
      rowMask[r] &= ~bit;
      colMask[c] &= ~bit;
      boxMask[b] &= ~bit;
      if (found >= limit) return;
    }
  }

  search();
  return found;
}

export interface SudokuGrade {
  solved: boolean;
  clues: number;
  initialNakedSingles: number;
  nakedSingles: number;
  hiddenSingles: number;
  lockedCandidates: number;
  nakedPairs: number;
  score: number;
}

/**
 * Human-logic Sudoku solver / grader.
 * Uses only fair human techniques suitable for a 5-10 minute Medium puzzle:
 * 1. Naked Singles
 * 2. Hidden Singles
 * 3. Locked Candidates (Pointing Pairs/Triples & Box-Line Reduction)
 * 4. Naked Pairs
 */
export function gradeSudoku(puzzle: readonly number[]): SudokuGrade {
  const board = puzzle.slice();
  const cands = new Int32Array(SUDOKU_CELLS);
  let clues = 0;
  let remaining = 0;

  for (let i = 0; i < SUDOKU_CELLS; i += 1) {
    if (board[i] !== 0) {
      clues += 1;
      cands[i] = 0;
    } else {
      remaining += 1;
      cands[i] = ALL_DIGITS_MASK;
    }
  }

  const place = (idx: number, d: number) => {
    const bit = 1 << d;
    board[idx] = d;
    cands[idx] = 0;
    remaining -= 1;
    const peers = PEERS[idx];
    for (let k = 0; k < peers.length; k += 1) {
      cands[peers[k]] &= ~bit;
    }
  };

  // Initial candidate pruning from givens
  for (let i = 0; i < SUDOKU_CELLS; i += 1) {
    if (board[i] !== 0) {
      const bit = 1 << board[i];
      const peers = PEERS[i];
      for (let k = 0; k < peers.length; k += 1) {
        cands[peers[k]] &= ~bit;
      }
    }
  }

  let initialNakedSingles = 0;
  for (let i = 0; i < SUDOKU_CELLS; i += 1) {
    if (board[i] === 0 && popcount(cands[i]) === 1) {
      initialNakedSingles += 1;
    }
  }

  let nakedSingles = 0;
  let hiddenSingles = 0;
  let lockedCandidates = 0;
  let nakedPairs = 0;

  while (remaining > 0) {
    let progressed = false;

    // 1. Naked Singles
    for (let i = 0; i < SUDOKU_CELLS; i += 1) {
      if (board[i] === 0 && popcount(cands[i]) === 1) {
        place(i, lowestDigit(cands[i]));
        nakedSingles += 1;
        progressed = true;
      }
    }
    if (progressed) continue;

    // 2. Hidden Singles
    for (let u = 0; u < UNITS.length; u += 1) {
      const unit = UNITS[u];
      for (let d = 1; d <= 9; d += 1) {
        const bit = 1 << d;
        let lastCell = -1;
        let count = 0;
        for (let k = 0; k < 9; k += 1) {
          const idx = unit[k];
          if (board[idx] === 0 && (cands[idx] & bit)) {
            lastCell = idx;
            count += 1;
            if (count > 1) break;
          }
        }
        if (count === 1 && lastCell !== -1) {
          place(lastCell, d);
          hiddenSingles += 1;
          progressed = true;
          break;
        }
      }
      if (progressed) break;
    }
    if (progressed) continue;

    // 3a. Pointing Pairs / Triples (box -> row/col)
    for (let b = 0; b < 9; b += 1) {
      const box = UNITS[18 + b];
      for (let d = 1; d <= 9; d += 1) {
        const bit = 1 << d;
        let rowFound = -1;
        let colFound = -1;
        let sameRow = true;
        let sameCol = true;
        let cnt = 0;

        for (let k = 0; k < 9; k += 1) {
          const idx = box[k];
          if (board[idx] === 0 && (cands[idx] & bit)) {
            cnt += 1;
            const r = ROW_OF[idx];
            const c = COL_OF[idx];
            if (rowFound === -1) rowFound = r;
            else if (rowFound !== r) sameRow = false;
            if (colFound === -1) colFound = c;
            else if (colFound !== c) sameCol = false;
          }
        }
        if (cnt < 2) continue;

        if (sameRow && rowFound !== -1) {
          const rowUnit = UNITS[rowFound];
          let removed = false;
          for (let k = 0; k < 9; k += 1) {
            const idx = rowUnit[k];
            if (BOX_OF[idx] !== b && (cands[idx] & bit)) {
              cands[idx] &= ~bit;
              removed = true;
            }
          }
          if (removed) {
            lockedCandidates += 1;
            progressed = true;
            break;
          }
        }

        if (sameCol && colFound !== -1) {
          const colUnit = UNITS[9 + colFound];
          let removed = false;
          for (let k = 0; k < 9; k += 1) {
            const idx = colUnit[k];
            if (BOX_OF[idx] !== b && (cands[idx] & bit)) {
              cands[idx] &= ~bit;
              removed = true;
            }
          }
          if (removed) {
            lockedCandidates += 1;
            progressed = true;
            break;
          }
        }
      }
      if (progressed) break;
    }
    if (progressed) continue;

    // 3b. Box-Line Reduction (row/col -> box)
    for (let u = 0; u < 18; u += 1) {
      const line = UNITS[u];
      for (let d = 1; d <= 9; d += 1) {
        const bit = 1 << d;
        let boxFound = -1;
        let sameBox = true;
        let cnt = 0;

        for (let k = 0; k < 9; k += 1) {
          const idx = line[k];
          if (board[idx] === 0 && (cands[idx] & bit)) {
            cnt += 1;
            const b = BOX_OF[idx];
            if (boxFound === -1) boxFound = b;
            else if (boxFound !== b) {
              sameBox = false;
              break;
            }
          }
        }
        if (cnt >= 2 && sameBox && boxFound !== -1) {
          const boxUnit = UNITS[18 + boxFound];
          const isRow = u < 9;
          let removed = false;
          for (let k = 0; k < 9; k += 1) {
            const idx = boxUnit[k];
            const onLine = isRow ? ROW_OF[idx] === u : COL_OF[idx] === u - 9;
            if (!onLine && (cands[idx] & bit)) {
              cands[idx] &= ~bit;
              removed = true;
            }
          }
          if (removed) {
            lockedCandidates += 1;
            progressed = true;
            break;
          }
        }
      }
      if (progressed) break;
    }
    if (progressed) continue;

    // 4. Naked Pairs
    for (let u = 0; u < UNITS.length; u += 1) {
      const unit = UNITS[u];
      const pairs: { idx: number; mask: number }[] = [];
      for (let k = 0; k < 9; k += 1) {
        const idx = unit[k];
        if (board[idx] === 0 && popcount(cands[idx]) === 2) {
          pairs.push({ idx, mask: cands[idx] });
        }
      }
      for (let a = 0; a < pairs.length && !progressed; a += 1) {
        for (let b = a + 1; b < pairs.length; b += 1) {
          if (pairs[a].mask === pairs[b].mask) {
            const pairMask = pairs[a].mask;
            let removed = false;
            for (let k = 0; k < 9; k += 1) {
              const idx = unit[k];
              if (idx !== pairs[a].idx && idx !== pairs[b].idx && (cands[idx] & pairMask)) {
                cands[idx] &= ~pairMask;
                removed = true;
              }
            }
            if (removed) {
              nakedPairs += 1;
              progressed = true;
              break;
            }
          }
        }
      }
      if (progressed) break;
    }
    if (progressed) continue;

    break;
  }

  const solved = remaining === 0;
  const score =
    nakedSingles * 1 +
    hiddenSingles * 3.5 +
    lockedCandidates * 14 +
    nakedPairs * 18 -
    initialNakedSingles * 2;

  return {
    solved,
    clues,
    initialNakedSingles,
    nakedSingles,
    hiddenSingles,
    lockedCandidates,
    nakedPairs,
    score,
  };
}

export interface GeneratedSudoku {
  puzzle: number[]; // 0 = empty, 1..9 = given
  solution: number[]; // 1..9 solved
  grade: SudokuGrade;
  emptyCount: number;
}

/**
 * Generates a deterministic Medium-difficulty 9x9 Sudoku puzzle from `seed`.
 * Target: 30-35 given clues, unique solution, 100% solvable via human logic
 * (Naked/Hidden Singles + Locked Candidates + Naked Pairs) without guessing,
 * and NOT trivially solvable by Naked Singles alone. Typical solve time: 5-10 min.
 */
export function generateMediumSudoku(seed: number): GeneratedSudoku {
  const rng = mulberry32((seed ^ 0x9e3779b9) >>> 0);

  let best: GeneratedSudoku | null = null;
  let bestRank = -Infinity;

  const isIdealMedium = (g: SudokuGrade): boolean => {
    if (!g.solved) return false;
    if (g.clues < 30 || g.clues > 35) return false;
    if (g.initialNakedSingles > 6) return false;
    const hasIntermediate = g.lockedCandidates + g.nakedPairs >= 1;
    // Sweet spot: requires solid hidden singles scanning + ideally 1-3 locked candidates / naked pairs
    if (hasIntermediate && g.hiddenSingles >= 8 && g.lockedCandidates + g.nakedPairs <= 5) {
      return true;
    }
    return g.hiddenSingles >= 15;
  };

  for (let attempt = 0; attempt < 24; attempt += 1) {
    const solution = generateSolvedGrid(rng);
    const puzzle = solution.slice();
    let clues = 81;
    const targetClues = 30 + (attempt % 4); // 30..33

    // Build 180-degree symmetric pairs (0..39 paired with 80..41, plus center 40)
    const halfOrder = seededShuffle(
      Array.from({ length: 40 }, (_, i) => i),
      rng,
    );

    // Phase 1: symmetric pair digging (pleasing classic Sudoku layout)
    for (let k = 0; k < halfOrder.length && clues > targetClues + 1; k += 1) {
      const a = halfOrder[k];
      const b = 80 - a;
      const savedA = puzzle[a];
      const savedB = puzzle[b];
      if (savedA === 0 || savedB === 0) continue;

      puzzle[a] = 0;
      puzzle[b] = 0;

      if (countSolutions(puzzle, 2) !== 1) {
        puzzle[a] = savedA;
        puzzle[b] = savedB;
        continue;
      }

      if (clues - 2 <= 40 && !gradeSudoku(puzzle).solved) {
        puzzle[a] = savedA;
        puzzle[b] = savedB;
        continue;
      }

      clues -= 2;
    }

    // Phase 2: single-cell polish if still above targetClues
    if (clues > targetClues) {
      const singles = seededShuffle(
        Array.from({ length: SUDOKU_CELLS }, (_, i) => i).filter((i) => puzzle[i] !== 0),
        rng,
      );
      for (let k = 0; k < singles.length && clues > targetClues; k += 1) {
        const idx = singles[k];
        const saved = puzzle[idx];
        puzzle[idx] = 0;
        if (countSolutions(puzzle, 2) !== 1 || !gradeSudoku(puzzle).solved) {
          puzzle[idx] = saved;
          continue;
        }
        clues -= 1;
      }
    }

    const grade = gradeSudoku(puzzle);
    if (!grade.solved) continue;

    const candidate: GeneratedSudoku = {
      puzzle,
      solution,
      grade,
      emptyCount: SUDOKU_CELLS - grade.clues,
    };

    if (isIdealMedium(grade)) {
      return candidate;
    }

    // Rank fallback closest to ideal Medium profile
    const cluePenalty = Math.abs(grade.clues - 32) * 8;
    const easyPenalty = grade.hiddenSingles < 10 ? (10 - grade.hiddenSingles) * 10 : 0;
    const hardPenalty =
      grade.lockedCandidates + grade.nakedPairs > 6
        ? (grade.lockedCandidates + grade.nakedPairs - 6) * 12
        : 0;
    const initPenalty = Math.max(0, grade.initialNakedSingles - 6) * 6;
    const rank =
      grade.hiddenSingles * 4 +
      Math.min(4, grade.lockedCandidates + grade.nakedPairs) * 12 -
      cluePenalty -
      easyPenalty -
      hardPenalty -
      initPenalty;

    if (rank > bestRank) {
      bestRank = rank;
      best = candidate;
    }
  }

  return best!;
}

/**
 * Returns a Set of cell indices that directly violate Sudoku rules
 * (duplicate digit in the same row, column, or 3x3 box).
 * Never peeks at the hidden solution.
 */
export function findRuleConflicts(values: readonly number[]): Set<number> {
  const conflicts = new Set<number>();
  for (let u = 0; u < UNITS.length; u += 1) {
    const unit = UNITS[u];
    const firstSeen = new Int8Array(10).fill(-1);
    for (let k = 0; k < 9; k += 1) {
      const idx = unit[k];
      const v = values[idx];
      if (v < 1 || v > 9) continue;
      if (firstSeen[v] !== -1) {
        conflicts.add(firstSeen[v]);
        conflicts.add(idx);
      } else {
        firstSeen[v] = idx;
      }
    }
  }
  return conflicts;
}
