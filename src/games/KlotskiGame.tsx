import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  Crown,
  RotateCcw,
  Undo2,
} from 'lucide-react';
import { computeDigest, mulberry32 } from '../utils/prng';
import { sound } from '../utils/sound';
import { loadRoundSnapshot, saveRoundSnapshot } from '../utils/storage';
import type { GameComponentProps } from './gameProps';

const COLS = 4;
const ROWS = 5;
const GOAL_ROW = 3;
const GOAL_COL = 1;
const MAX_HISTORY = 300;

type PieceKind = 'hero' | 'horiz' | 'vert' | 'soldier';

interface PieceDef {
  id: number;
  kind: PieceKind;
  w: number;
  h: number;
  label: string;
  initRow: number;
  initCol: number;
}

interface GuideStage {
  title: string;
  body: string;
}

interface KlotskiPuzzleDef {
  id: string;
  name: string;
  optimalMoves: number;
  rows: [string, string, string, string, string];
  /** Optimal BFS waypoints [row, col] for Tào Tháo's top-left corner (unmirrored). */
  heroRoute: [number, number][];
  /** One-line core idea + 3 directional milestones parameterized by left/right labels (mirror-aware). */
  buildGuide: (L: string, R: string) => {
    summary: string;
    stages: [GuideStage, GuideStage, GuideStage];
  };
}

interface KlotskiSnapshot {
  positions: { r: number; c: number }[];
  moves: number;
  totalMoves: number;
  undosUsed: number;
}

interface DragTracker {
  pieceId: number;
  pointerId: number;
  originX: number;
  originY: number;
  startRow: number;
  startCol: number;
  curRow: number;
  curCol: number;
  movedAnyCell: boolean;
  startClientX: number;
  startClientY: number;
  cellW: number;
  cellH: number;
}

const VERT_NAMES = ['Trương Phi', 'Triệu Vân', 'Mã Siêu', 'Hoàng Trung'];
const HORIZ_NAMES = ['Quan Vũ', 'Hạ Hầu'];

/**
 * 12 authentic 4x5 Klotski (Hoa Dung Đạo) layouts.
 * Every layout & directional hint is derived from exact BFS optimal paths
 * (29 to 57 classic piece-moves, calibrated for 2-8 minute speed races).
 */
const KLOTSKI_PUZZLES: KlotskiPuzzleDef[] = [
  {
    id: 'binh_kieu',
    name: 'Binh Kiều Mở Lối',
    optimalMoves: 29,
    rows: ['1BB2', 'aBBb', 'a..b', 'c34d', 'cCCd'],
    heroRoute: [
      [0, 1],
      [1, 1],
      [2, 1],
      [2, 2],
      [3, 2],
      [3, 1],
    ],
    buildGuide: (L, R) => ({
      summary: `Hạ Tào Tháo vào giữa, ép Quan Vũ sang ${L} rồi lách qua cánh ${R} xuống cổng.`,
      stages: [
        {
          title: 'Mở màn',
          body: 'Hạ Tào Tháo xuống giữa ngay, dồn 2 ô Binh lên đỉnh rồi kéo 2 tướng dọc phía trên ra 2 góc.',
        },
        {
          title: 'Đổi cánh',
          body: `Đẩy Quan Vũ sát đáy về phía ${L} để mở trống cánh ${R} cho Tào Tháo lách xuống tầng 3.`,
        },
        {
          title: 'Về đích',
          body: `Nâng Quan Vũ leo lên mép ${L}, hạ Tào Tháo xuống đáy ${R} rồi trượt ngang vào lối ra.`,
        },
      ],
    }),
  },
  {
    id: 'binh_phan_tam_lo',
    name: 'Binh Phân Tam Lộ',
    optimalMoves: 31,
    rows: ['1BB2', 'aBBb', 'a34b', 'c..d', 'cCCd'],
    heroRoute: [
      [0, 1],
      [1, 1],
      [2, 1],
      [2, 2],
      [3, 2],
      [3, 1],
    ],
    buildGuide: (L, R) => ({
      summary: `Đẩy 2 Binh giữa xuống để mở trung tâm, giữ Quan Vũ bên ${L} và hạ cánh ${R}.`,
      stages: [
        {
          title: 'Mở màn',
          body: 'Đẩy 2 ô Binh giữa xuống 2 ô trống, lập tức hạ Tào Tháo vào giữa rồi gom 2 Binh trên đỉnh lại.',
        },
        {
          title: 'Đổi cánh',
          body: `Ép Quan Vũ dạt sang góc đáy ${L}, dọn khoảng trống cánh ${R} để Tào Tháo tụt xuống.`,
        },
        {
          title: 'Về đích',
          body: `Kéo Quan Vũ ngược lên dọc mép ${L}, đưa Tào Tháo xuống đáy ${R} rồi đẩy vào giữa.`,
        },
      ],
    }),
  },
  {
    id: 'truc_dien',
    name: 'Trực Diện Xung Phong',
    optimalMoves: 31,
    rows: ['BBab', 'BBab', '1c23', '4c56', '.CC.'],
    heroRoute: [
      [0, 0],
      [0, 1],
      [1, 1],
      [2, 1],
      [2, 2],
      [3, 2],
      [3, 1],
    ],
    buildGuide: (L, R) => ({
      summary: `Đẩy Quan Vũ sang ${L}, kéo Tào Tháo từ góc ${L} vào giữa rồi vòng cánh ${R}.`,
      stages: [
        {
          title: 'Mở màn',
          body: `Đẩy Quan Vũ sang góc đáy ${L}, dồn 2 ô Binh cánh ${R} xuống đáy rồi hạ tướng dọc ngoài cùng bên ${R}.`,
        },
        {
          title: 'Dẫn đường',
          body: `Kéo Tào Tháo từ góc ${L} vào giữa đỉnh rồi hạ thẳng xuống trung tâm bàn cờ.`,
        },
        {
          title: 'Về đích',
          body: `Lách Tào Tháo qua cánh ${R} xuống đáy, nâng Quan Vũ lên bên ${L} rồi trượt vào cửa ra.`,
        },
      ],
    }),
  },
  {
    id: 'that_bo_thanh_thi',
    name: 'Thất Bộ Thành Thi',
    optimalMoves: 32,
    rows: ['1BB2', 'aBBb', 'a34b', 'cCCd', 'c..d'],
    heroRoute: [
      [0, 1],
      [1, 1],
      [2, 1],
      [2, 2],
      [3, 2],
      [3, 1],
    ],
    buildGuide: (L, R) => ({
      summary: `Hạ Quan Vũ xuống đáy trước, dạt sang ${L} rồi đưa Tào Tháo xuống bên ${R}.`,
      stages: [
        {
          title: 'Mở màn',
          body: 'Hạ Quan Vũ xuống sát đáy, kéo 2 ô Binh giữa xuống theo để nhường chỗ cho Tào Tháo vào giữa.',
        },
        {
          title: 'Đổi cánh',
          body: `Chuyển Quan Vũ sang góc đáy ${L}, giải phóng toàn bộ khoảng xoay phía ${R}.`,
        },
        {
          title: 'Về đích',
          body: `Đẩy Tào Tháo sát mép ${R} xuống đáy, nâng Quan Vũ lên bên ${L} rồi lùi vào cổng.`,
        },
      ],
    }),
  },
  {
    id: 'dong_lo',
    name: 'Đông Lộ Xuất Quân',
    optimalMoves: 35,
    rows: ['BBab', 'BBab', '12CC', '34DD', '..56'],
    heroRoute: [
      [0, 0],
      [1, 0],
      [2, 0],
      [3, 0],
      [3, 1],
    ],
    buildGuide: (L, R) => ({
      summary: `Tào Tháo đi thẳng 1 mạch dọc mép ${L}; dồn cả 2 khối ngang về cánh ${R}.`,
      stages: [
        {
          title: 'Mở màn',
          body: `Kéo 2 ô Binh đáy sang ${L}, hạ cả 2 thanh ngang xuống sát góc đáy ${R}.`,
        },
        {
          title: 'Xẻ cánh',
          body: `Xoay vòng nhóm Binh và thanh ngang trên để dọn thông toàn bộ trục dọc bên ${L}.`,
        },
        {
          title: 'Về đích',
          body: `Hạ thẳng Tào Tháo dọc mép ${L} xuống đáy, xếp 2 thanh ngang lên hàng giữa rồi vào lối ra.`,
        },
      ],
    }),
  },
  {
    id: 'xuat_quan',
    name: 'Xuất Quân Phá Trận',
    optimalMoves: 37,
    rows: ['aBBb', 'aBBb', 'c123', 'c456', '.CC.'],
    heroRoute: [
      [0, 1],
      [0, 0],
      [1, 1],
      [2, 1],
      [2, 0],
      [3, 0],
      [3, 1],
    ],
    buildGuide: (L, R) => ({
      summary: `Chốt Quan Vũ bên ${R}, tạm nép Tào Tháo sang ${L} rồi đi xuống từ cánh ${L}.`,
      stages: [
        {
          title: 'Mở màn',
          body: `Đẩy Quan Vũ sang góc đáy ${R}, dồn các ô Binh cánh ${L} xuống đáy để mở khoảng xoay.`,
        },
        {
          title: 'Lách thế',
          body: `Tạm nép Tào Tháo sang góc trên ${L} để xoay tướng dọc, sau đó trả vào giữa và hạ xuống tầng 3.`,
        },
        {
          title: 'Về đích',
          body: `Đưa Tào Tháo xuống góc đáy ${L}, kéo Quan Vũ leo lên mép ${R} rồi trượt ngang vào cổng.`,
        },
      ],
    }),
  },
  {
    id: 'doan_lo',
    name: 'Đoạn Lộ Phục Binh',
    optimalMoves: 41,
    rows: ['BB12', 'BB34', 'a56b', 'aCCb', '.DD.'],
    heroRoute: [
      [0, 0],
      [1, 0],
      [2, 0],
      [3, 0],
      [3, 1],
    ],
    buildGuide: (L, R) => ({
      summary: `Giữ Tào Tháo đi thẳng dọc mép ${L}, lần lượt đưa 2 khối ngang dạt sang ${R}.`,
      stages: [
        {
          title: 'Mở màn',
          body: `Hạ tướng dọc bên ${L} xuống góc đáy, đẩy 2 ô Binh giữa lên và sang ${L} để mở khóa.`,
        },
        {
          title: 'Gom ngang',
          body: `Dồn cả 2 thanh ngang về phía ${R} để giải phóng hành lang dọc sát mép ${L}.`,
        },
        {
          title: 'Về đích',
          body: `Hạ thẳng Tào Tháo dọc mép ${L} xuống đáy, kéo 2 thanh ngang lên trên rồi trượt vào cửa ra.`,
        },
      ],
    }),
  },
  {
    id: 'song_ho',
    name: 'Song Hổ Thủ Quan',
    optimalMoves: 43,
    rows: ['aBBb', 'aBBb', '1CC2', '3456', '..DD'],
    heroRoute: [
      [0, 1],
      [0, 0],
      [1, 0],
      [2, 0],
      [3, 0],
      [3, 1],
    ],
    buildGuide: (L, R) => ({
      summary: `Đưa Tào Tháo dạt sang góc trên ${L} rồi kéo thẳng xuống đáy theo mép ${L}.`,
      stages: [
        {
          title: 'Mở màn',
          body: `Kéo 2 ô Binh hàng dưới về 2 ô trống góc đáy ${L}, hạ thanh ngang trên xuống để lấy chỗ xoay.`,
        },
        {
          title: `Mở trục ${L}`,
          body: `Chuyển Tào Tháo sang góc trên ${L} và dồn dần 2 thanh ngang chồng qua phía ${R}.`,
        },
        {
          title: 'Về đích',
          body: `Tiến thẳng Tào Tháo dọc mép ${L} xuống đáy, nâng 2 thanh ngang lên hàng giữa rồi vào cổng.`,
        },
      ],
    }),
  },
  {
    id: 'tu_tuong',
    name: 'Tứ Tướng Vây Thành',
    optimalMoves: 45,
    rows: ['1BB2', '3BB4', 'aCCb', 'aDDb', '.56.'],
    heroRoute: [
      [0, 1],
      [0, 2],
      [1, 2],
      [1, 1],
      [2, 1],
      [2, 2],
      [3, 2],
      [3, 1],
    ],
    buildGuide: (L, R) => ({
      summary: `Tách 2 khối ngang: đưa 1 khối leo lên đỉnh ${L}, Tào Tháo vòng bên ${R} xuống.`,
      stages: [
        {
          title: 'Mở màn',
          body: `Hạ 2 tướng dọc xuống sát đáy, đẩy thanh ngang trên dạt sang mép ${L}.`,
        },
        {
          title: 'Đổi tầng',
          body: `Nép Tào Tháo sang ${R} để đưa 1 thanh ngang leo hẳn lên góc trên ${L}, rồi hạ Tào Tháo vào giữa.`,
        },
        {
          title: 'Về đích',
          body: `Giữ thanh ngang còn lại ở mép ${L}, đưa Tào Tháo xuống góc đáy ${R} rồi trượt vào lối ra.`,
        },
      ],
    }),
  },
  {
    id: 'hanh_quan',
    name: 'Hành Quân Xuyên Ải',
    optimalMoves: 52,
    rows: ['BBab', 'BBab', '1234', 'c..d', 'cCCd'],
    heroRoute: [
      [0, 0],
      [0, 1],
      [1, 1],
      [2, 1],
      [2, 2],
      [2, 0],
      [3, 0],
      [3, 1],
    ],
    buildGuide: (L, R) => ({
      summary: `Chốt Quan Vũ ở đáy ${R}; Tào Tháo qua giữa, nhấp ${R} rồi đảo sang ${L} về đích.`,
      stages: [
        {
          title: 'Mở màn',
          body: 'Kéo Binh giữa xuống ô trống, hạ 1 tướng dọc phía trên xuống rồi trượt Tào Tháo vào giữa đỉnh.',
        },
        {
          title: 'Chốt Quan Vũ',
          body: `Ép Quan Vũ sang góc đáy ${R}; khi Tào Tháo xuống tầng 3, nhấp nhẹ sang ${R} rồi đảo qua ${L} để gom Binh.`,
        },
        {
          title: 'Về đích',
          body: `Đẩy Tào Tháo xuống góc đáy ${L}, nâng Quan Vũ lên mép ${R} rồi lùi vào giữa cửa ra.`,
        },
      ],
    }),
  },
  {
    id: 'trung_ke',
    name: 'Trung Kế Trùng Vi',
    optimalMoves: 56,
    rows: ['aBBb', 'aBBb', 'c12d', 'c34d', '.CC.'],
    heroRoute: [
      [0, 1],
      [0, 0],
      [1, 0],
      [1, 1],
      [2, 1],
      [2, 2],
      [2, 0],
      [3, 0],
      [3, 1],
    ],
    buildGuide: (L, R) => ({
      summary: `Nhử Quan Vũ sang ${L} xoay Binh rồi chốt ở đáy ${R}; Tào Tháo hạ chốt cánh ${L}.`,
      stages: [
        {
          title: 'Mở màn',
          body: `Tạm đẩy Quan Vũ sang ${L} để xoay nhóm Binh cánh ${R}, sau đó đổi Quan Vũ sang chốt góc đáy ${R}.`,
        },
        {
          title: 'Xoay giữa bàn',
          body: `Nép Tào Tháo sang ${L} để tụt xuống, vào giữa rồi nhấp qua ${R} đẩy các ô Binh thoát lên trên.`,
        },
        {
          title: 'Về đích',
          body: `Đưa Tào Tháo dạt xuống góc đáy ${L}, nâng Quan Vũ lên mép ${R} rồi trượt vào lối ra.`,
        },
      ],
    }),
  },
  {
    id: 'tuong_soai',
    name: 'Tướng Soái Tịnh Tiến',
    optimalMoves: 57,
    rows: ['aBBb', 'aBBb', '12..', 'c34d', 'cCCd'],
    heroRoute: [
      [0, 1],
      [0, 2],
      [1, 2],
      [1, 1],
      [2, 1],
      [2, 0],
      [2, 2],
      [3, 2],
      [3, 1],
    ],
    buildGuide: (L, R) => ({
      summary: `Mở khóa từ cánh ${R}, chuyển Quan Vũ chốt đáy ${L} rồi đưa Tào Tháo xuống cánh ${R}.`,
      stages: [
        {
          title: 'Mở màn',
          body: `Kéo tướng dọc đáy ${R} lên ô trống, đẩy Quan Vũ sang ${R} gom Binh, rồi chuyển Quan Vũ sang chốt đáy ${L}.`,
        },
        {
          title: 'Xoay giữa bàn',
          body: `Nép Tào Tháo sang ${R} để tụt xuống, vào giữa rồi nhấp qua ${L} đẩy các khối nhỏ thoát lên trên.`,
        },
        {
          title: 'Về đích',
          body: `Hạ Tào Tháo xuống góc đáy ${R}, kéo Quan Vũ leo lên mép ${L} rồi trượt ngang vào cửa ra.`,
        },
      ],
    }),
  },
];

function buildPuzzleFromSeed(seed: number): {
  def: KlotskiPuzzleDef;
  pieces: PieceDef[];
  heroId: number;
  mirror: boolean;
} {
  const rng = mulberry32((seed ^ 0x4b4c4f54) >>> 0);
  const idx = Math.floor(rng() * KLOTSKI_PUZZLES.length);
  const def = KLOTSKI_PUZZLES[idx];
  const mirror = rng() < 0.5;
  const rows = mirror
    ? def.rows.map((r) => r.split('').reverse().join(''))
    : def.rows;

  const seen = new Set<string>();
  const pieces: PieceDef[] = [];
  let vIdx = 0;
  let hIdx = 0;

  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS; c += 1) {
      const ch = rows[r][c];
      if (ch === '.' || seen.has(ch)) continue;
      seen.add(ch);
      let w = 1;
      let h = 1;
      while (c + w < COLS && rows[r][c + w] === ch) w += 1;
      while (r + h < ROWS && rows[r + h][c] === ch) h += 1;

      let kind: PieceKind = 'soldier';
      let label = '';
      if (w === 2 && h === 2) {
        kind = 'hero';
        label = 'Tào Tháo';
      } else if (w === 2 && h === 1) {
        kind = 'horiz';
        label = HORIZ_NAMES[hIdx % HORIZ_NAMES.length];
        hIdx += 1;
      } else if (w === 1 && h === 2) {
        kind = 'vert';
        label = VERT_NAMES[vIdx % VERT_NAMES.length];
        vIdx += 1;
      } else {
        kind = 'soldier';
        label = 'Binh';
      }

      pieces.push({
        id: pieces.length,
        kind,
        w,
        h,
        label,
        initRow: r,
        initCol: c,
      });
    }
  }

  const heroId = pieces.findIndex((p) => p.kind === 'hero');
  return { def, pieces, heroId, mirror };
}

function buildOccupancyGrid(
  pieces: readonly PieceDef[],
  positions: readonly { r: number; c: number }[],
): Int8Array {
  const grid = new Int8Array(ROWS * COLS).fill(-1);
  for (let i = 0; i < pieces.length; i += 1) {
    const p = pieces[i];
    const pos = positions[i];
    for (let dr = 0; dr < p.h; dr += 1) {
      for (let dc = 0; dc < p.w; dc += 1) {
        grid[(pos.r + dr) * COLS + (pos.c + dc)] = i;
      }
    }
  }
  return grid;
}

function canPlaceAt(
  grid: Int8Array,
  pieceId: number,
  w: number,
  h: number,
  nr: number,
  nc: number,
): boolean {
  if (nr < 0 || nc < 0 || nr + h > ROWS || nc + w > COLS) return false;
  for (let dr = 0; dr < h; dr += 1) {
    for (let dc = 0; dc < w; dc += 1) {
      const occ = grid[(nr + dr) * COLS + (nc + dc)];
      if (occ !== -1 && occ !== pieceId) return false;
    }
  }
  return true;
}

function getValidDirs(
  pieces: readonly PieceDef[],
  positions: readonly { r: number; c: number }[],
  pieceId: number,
): Array<{ dr: number; dc: number }> {
  const grid = buildOccupancyGrid(pieces, positions);
  const p = pieces[pieceId];
  const pos = positions[pieceId];
  const dirs: Array<{ dr: number; dc: number }> = [];
  if (canPlaceAt(grid, pieceId, p.w, p.h, pos.r - 1, pos.c)) dirs.push({ dr: -1, dc: 0 });
  if (canPlaceAt(grid, pieceId, p.w, p.h, pos.r + 1, pos.c)) dirs.push({ dr: 1, dc: 0 });
  if (canPlaceAt(grid, pieceId, p.w, p.h, pos.r, pos.c - 1)) dirs.push({ dr: 0, dc: -1 });
  if (canPlaceAt(grid, pieceId, p.w, p.h, pos.r, pos.c + 1)) dirs.push({ dr: 0, dc: 1 });
  return dirs;
}

function isValidSnapshotPositions(
  pieces: readonly PieceDef[],
  positions: unknown,
): positions is { r: number; c: number }[] {
  if (!Array.isArray(positions) || positions.length !== pieces.length) return false;
  const grid = new Int8Array(ROWS * COLS).fill(-1);
  for (let i = 0; i < pieces.length; i += 1) {
    const pos = positions[i] as { r?: unknown; c?: unknown } | null;
    if (!pos || typeof pos.r !== 'number' || typeof pos.c !== 'number') return false;
    if (!Number.isInteger(pos.r) || !Number.isInteger(pos.c)) return false;
    const p = pieces[i];
    if (pos.r < 0 || pos.c < 0 || pos.r + p.h > ROWS || pos.c + p.w > COLS) return false;
    for (let dr = 0; dr < p.h; dr += 1) {
      for (let dc = 0; dc < p.w; dc += 1) {
        const cell = (pos.r + dr) * COLS + (pos.c + dc);
        if (grid[cell] !== -1) return false;
        grid[cell] = i;
      }
    }
  }
  return true;
}

function estimateProgress(
  pieces: readonly PieceDef[],
  positions: readonly { r: number; c: number }[],
  heroId: number,
): number {
  const hero = positions[heroId];
  if (!hero) return 0;
  if (hero.r === GOAL_ROW && hero.c === GOAL_COL) return 100;

  // Vertical descent toward the bottom exit (0..3) carries primary weight
  const rowScore = (hero.r / GOAL_ROW) * 72;
  // Horizontal centering over columns 1..2
  const colDist = Math.abs(hero.c - GOAL_COL);
  const centerScore = colDist === 0 ? 14 : 4;
  // Bonus for keeping the exit doorway empty when Tào Tháo is near the bottom
  const grid = buildOccupancyGrid(pieces, positions);
  let exitBonus = 0;
  if (hero.r >= 1) {
    if (grid[4 * COLS + 1] === -1) exitBonus += 5;
    if (grid[4 * COLS + 2] === -1) exitBonus += 5;
  }
  return Math.max(0, Math.min(96, Math.round(rowScore + centerScore + exitBonus)));
}

export const KlotskiGame = memo(function KlotskiGame({
  seed,
  snapshotKey,
  disabled = false,
  onMetrics,
  onFinish,
}: GameComponentProps) {
  const { def, pieces, heroId, mirror } = useMemo(() => buildPuzzleFromSeed(seed), [seed]);

  const guide = useMemo(() => {
    const L = mirror ? 'phải' : 'trái';
    const R = mirror ? 'trái' : 'phải';
    return def.buildGuide(L, R);
  }, [def, mirror]);

  const routePoints = useMemo(() => {
    // Flip 2x2 top-left column across 4-col grid when mirrored (c' = 2 - c)
    return def.heroRoute.map(([r, c]) => {
      const ac = mirror ? 2 - c : c;
      return { x: (ac + 1) * 20, y: (r + 1) * 20 };
    });
  }, [def, mirror]);

  const initialPositions = useMemo(
    () => pieces.map((p) => ({ r: p.initRow, c: p.initCol })),
    [pieces],
  );

  const [state, setState] = useState<KlotskiSnapshot>(() => {
    const saved = loadRoundSnapshot<Partial<KlotskiSnapshot>>(snapshotKey);
    if (
      saved &&
      isValidSnapshotPositions(pieces, saved.positions) &&
      typeof saved.moves === 'number'
    ) {
      return {
        positions: saved.positions.map((pos) => ({ r: pos.r, c: pos.c })),
        moves: saved.moves,
        totalMoves:
          typeof saved.totalMoves === 'number' ? Math.max(saved.totalMoves, saved.moves) : saved.moves,
        undosUsed: typeof saved.undosUsed === 'number' ? saved.undosUsed : 0,
      };
    }
    return {
      positions: initialPositions.map((pos) => ({ ...pos })),
      moves: 0,
      totalMoves: 0,
      undosUsed: 0,
    };
  });

  const [history, setHistory] = useState<{ r: number; c: number }[][]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [draggingId, setDraggingId] = useState<number | null>(null);
  const [showGuide, setShowGuide] = useState(true);

  const boardInnerRef = useRef<HTMLDivElement | null>(null);
  const pieceElRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const positionsRef = useRef(state.positions);
  positionsRef.current = state.positions;
  const dragRef = useRef<DragTracker | null>(null);
  const dragStartSnapshotRef = useRef<{ r: number; c: number }[] | null>(null);
  const finishedRef = useRef(false);

  const heroPos = state.positions[heroId];
  const isSolved = heroPos?.r === GOAL_ROW && heroPos?.c === GOAL_COL;

  useEffect(() => {
    saveRoundSnapshot(snapshotKey, state);
    const progress = isSolved ? 100 : estimateProgress(pieces, state.positions, heroId);
    onMetrics({
      progress,
      moves: state.moves,
      hudLabel: `${def.name} · ${state.moves} bước`,
    });

    if (isSolved && !finishedRef.current) {
      finishedRef.current = true;
      setSelectedId(null);
      sound.playFinish();
      const proofMoves = Math.max(state.totalMoves, state.moves, 15);
      // Tiny delay so player sees the 2x2 hero piece slide gracefully into the golden exit
      const id = setTimeout(() => {
        onFinish({
          gameType: 'klotski',
          seed,
          moves: proofMoves,
          completedUnits: 1,
          digest: computeDigest(['klotski', def.id, seed, proofMoves, state.moves]),
          meta: {
            undosUsed: state.undosUsed,
          },
        });
      }, 420);
      return () => clearTimeout(id);
    }
    return undefined;
  }, [state, isSolved, pieces, heroId, def.id, def.name, snapshotKey, seed, onMetrics, onFinish]);

  const pushHistory = useCallback((snapshotPos: { r: number; c: number }[]) => {
    const copy = snapshotPos.map((p) => ({ r: p.r, c: p.c }));
    setHistory((prev) => {
      const next = [...prev, copy];
      return next.length > MAX_HISTORY ? next.slice(next.length - MAX_HISTORY) : next;
    });
  }, []);

  const stepPiece = useCallback(
    (pieceId: number, dr: number, dc: number, countMove = true): boolean => {
      if (disabled || finishedRef.current) return false;
      const curPositions = positionsRef.current;
      const p = pieces[pieceId];
      const pos = curPositions[pieceId];
      const nr = pos.r + dr;
      const nc = pos.c + dc;
      const grid = buildOccupancyGrid(pieces, curPositions);
      if (!canPlaceAt(grid, pieceId, p.w, p.h, nr, nc)) return false;

      if (countMove) {
        pushHistory(curPositions);
      }

      const nextPositions = curPositions.map((item, idx) =>
        idx === pieceId ? { r: nr, c: nc } : item,
      );
      positionsRef.current = nextPositions;
      sound.playSlide();
      setState((prev) => ({
        ...prev,
        positions: nextPositions,
        moves: countMove ? prev.moves + 1 : prev.moves,
        totalMoves: countMove ? prev.totalMoves + 1 : prev.totalMoves,
      }));
      return true;
    },
    [disabled, pieces, pushHistory],
  );

  const handleUndo = useCallback(() => {
    if (disabled || finishedRef.current) return;
    setHistory((prevHist) => {
      if (prevHist.length === 0) return prevHist;
      const last = prevHist[prevHist.length - 1];
      positionsRef.current = last;
      sound.playClick();
      setSelectedId(null);
      setState((prev) => ({
        ...prev,
        positions: last,
        moves: Math.max(0, prev.moves - 1),
        undosUsed: prev.undosUsed + 1,
      }));
      return prevHist.slice(0, -1);
    });
  }, [disabled]);

  const handleReset = useCallback(() => {
    if (disabled || finishedRef.current) return;
    if (state.moves === 0 && history.length === 0) return;
    sound.playClick();
    const fresh = initialPositions.map((p) => ({ ...p }));
    positionsRef.current = fresh;
    setHistory([]);
    setSelectedId(null);
    setState((prev) => ({
      ...prev,
      positions: fresh,
      moves: 0,
    }));
  }, [disabled, initialPositions, state.moves, history.length]);

  const setPieceDragOffset = useCallback((pieceId: number, ox: number, oy: number) => {
    const el = pieceElRefs.current[pieceId];
    if (!el) return;
    if (ox === 0 && oy === 0) {
      el.style.transform = '';
    } else {
      el.style.transform = `translate3d(${ox}px, ${oy}px, 0)`;
    }
  }, []);

  // Global ref-driven pointer listeners for magnetic 60fps wooden block sliding (supports multi-cell & L-turns!)
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || e.pointerId !== drag.pointerId) return;
      if (finishedRef.current) {
        setPieceDragOffset(drag.pieceId, 0, 0);
        dragRef.current = null;
        setDraggingId(null);
        return;
      }

      e.preventDefault();
      const dx = e.clientX - drag.originX;
      const dy = e.clientY - drag.originY;
      const p = pieces[drag.pieceId];
      const grid = buildOccupancyGrid(pieces, positionsRef.current);

      const canLeft = canPlaceAt(grid, drag.pieceId, p.w, p.h, drag.curRow, drag.curCol - 1);
      const canRight = canPlaceAt(grid, drag.pieceId, p.w, p.h, drag.curRow, drag.curCol + 1);
      const canUp = canPlaceAt(grid, drag.pieceId, p.w, p.h, drag.curRow - 1, drag.curCol);
      const canDown = canPlaceAt(grid, drag.pieceId, p.w, p.h, drag.curRow + 1, drag.curCol);

      // Pick dominant unlocked axis so blocks glide strictly inside tracks
      let ox = 0;
      let oy = 0;
      const horizAvail = (dx < 0 && canLeft) || (dx > 0 && canRight);
      const vertAvail = (dy < 0 && canUp) || (dy > 0 && canDown);

      if (horizAvail && (!vertAvail || Math.abs(dx) >= Math.abs(dy))) {
        ox = Math.max(canLeft ? -drag.cellW : 0, Math.min(canRight ? drag.cellW : 0, dx));
      } else if (vertAvail) {
        oy = Math.max(canUp ? -drag.cellH : 0, Math.min(canDown ? drag.cellH : 0, dy));
      }

      // Snap across cell boundary once pushed past 44% of a cell (enables continuous 2-cell & L-turn slides!)
      const threshX = drag.cellW * 0.44;
      const threshY = drag.cellH * 0.44;

      if (Math.abs(ox) >= threshX) {
        const dc = ox > 0 ? 1 : -1;
        if (stepPiece(drag.pieceId, 0, dc, false)) {
          drag.curCol += dc;
          drag.originX += dc * drag.cellW;
          drag.movedAnyCell = true;
          const el = pieceElRefs.current[drag.pieceId];
          if (el) el.style.left = `${(drag.curCol / COLS) * 100}%`;

          if (drag.pieceId === heroId && drag.curRow === GOAL_ROW && drag.curCol === GOAL_COL) {
            setPieceDragOffset(drag.pieceId, 0, 0);
            dragRef.current = null;
            dragStartSnapshotRef.current = null;
            setDraggingId(null);
            setState((prev) => ({
              ...prev,
              moves: prev.moves + 1,
              totalMoves: prev.totalMoves + 1,
            }));
            return;
          }

          const remX = e.clientX - drag.originX;
          const nextGrid = buildOccupancyGrid(pieces, positionsRef.current);
          const nextCan = canPlaceAt(
            nextGrid,
            drag.pieceId,
            p.w,
            p.h,
            drag.curRow,
            drag.curCol + (remX > 0 ? 1 : -1),
          );
          setPieceDragOffset(
            drag.pieceId,
            nextCan ? Math.max(-drag.cellW * 0.4, Math.min(drag.cellW * 0.4, remX)) : 0,
            0,
          );
          return;
        }
      } else if (Math.abs(oy) >= threshY) {
        const dr = oy > 0 ? 1 : -1;
        if (stepPiece(drag.pieceId, dr, 0, false)) {
          drag.curRow += dr;
          drag.originY += dr * drag.cellH;
          drag.movedAnyCell = true;
          const el = pieceElRefs.current[drag.pieceId];
          if (el) el.style.top = `${(drag.curRow / ROWS) * 100}%`;

          if (drag.pieceId === heroId && drag.curRow === GOAL_ROW && drag.curCol === GOAL_COL) {
            setPieceDragOffset(drag.pieceId, 0, 0);
            dragRef.current = null;
            dragStartSnapshotRef.current = null;
            setDraggingId(null);
            setState((prev) => ({
              ...prev,
              moves: prev.moves + 1,
              totalMoves: prev.totalMoves + 1,
            }));
            return;
          }

          const remY = e.clientY - drag.originY;
          const nextGrid = buildOccupancyGrid(pieces, positionsRef.current);
          const nextCan = canPlaceAt(
            nextGrid,
            drag.pieceId,
            p.w,
            p.h,
            drag.curRow + (remY > 0 ? 1 : -1),
            drag.curCol,
          );
          setPieceDragOffset(
            drag.pieceId,
            0,
            nextCan ? Math.max(-drag.cellH * 0.4, Math.min(drag.cellH * 0.4, remY)) : 0,
          );
          return;
        }
      }

      setPieceDragOffset(drag.pieceId, ox, oy);
    };

    const onPointerUp = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || e.pointerId !== drag.pointerId) return;
      setPieceDragOffset(drag.pieceId, 0, 0);
      dragRef.current = null;
      setDraggingId(null);

      const startSnap = dragStartSnapshotRef.current;
      dragStartSnapshotRef.current = null;

      if (drag.movedAnyCell) {
        // Count as 1 classic Klotski move if piece ended up in a different cell than where drag began
        if ((drag.curRow !== drag.startRow || drag.curCol !== drag.startCol) && startSnap) {
          pushHistory(startSnap);
          setState((prev) => ({
            ...prev,
            moves: prev.moves + 1,
            totalMoves: prev.totalMoves + 1,
          }));
        }
        setSelectedId(null);
        return;
      }

      // Small quick flick (> 16px) in a valid direction counts as an instant 1-cell slide
      const totalDx = e.clientX - drag.startClientX;
      const totalDy = e.clientY - drag.startClientY;
      if (Math.hypot(totalDx, totalDy) > 16) {
        const horiz = Math.abs(totalDx) >= Math.abs(totalDy);
        const dr = horiz ? 0 : totalDy > 0 ? 1 : -1;
        const dc = horiz ? (totalDx > 0 ? 1 : -1) : 0;
        if (stepPiece(drag.pieceId, dr, dc, true)) {
          setSelectedId(null);
          return;
        }
      }

      // Pure tap / click: auto-slide if exactly 1 valid direction; otherwise toggle selection arrows
      const dirs = getValidDirs(pieces, positionsRef.current, drag.pieceId);
      if (dirs.length === 1) {
        stepPiece(drag.pieceId, dirs[0].dr, dirs[0].dc, true);
        setSelectedId(null);
      } else if (dirs.length > 1) {
        sound.playSelect();
        setSelectedId((cur) => (cur === drag.pieceId ? null : drag.pieceId));
      } else {
        setSelectedId(null);
      }
    };

    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [pieces, heroId, stepPiece, pushHistory, setPieceDragOffset]);

  // Keyboard support for selected piece + Undo
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (disabled || finishedRef.current) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndo();
        return;
      }
      if (selectedId === null) return;
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        stepPiece(selectedId, -1, 0, true);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        stepPiece(selectedId, 1, 0, true);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepPiece(selectedId, 0, -1, true);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepPiece(selectedId, 0, 1, true);
      } else if (e.key === 'Escape') {
        setSelectedId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [disabled, selectedId, stepPiece, handleUndo]);

  const handlePiecePointerDown = (pieceId: number, e: ReactPointerEvent<HTMLButtonElement>) => {
    if (disabled || finishedRef.current || isSolved) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();

    const inner = boardInnerRef.current;
    if (!inner) return;
    const rect = inner.getBoundingClientRect();
    const cellW = rect.width / COLS;
    const cellH = rect.height / ROWS;
    const pos = positionsRef.current[pieceId];

    dragStartSnapshotRef.current = positionsRef.current.map((item) => ({ r: item.r, c: item.c }));
    dragRef.current = {
      pieceId,
      pointerId: e.pointerId,
      originX: e.clientX,
      originY: e.clientY,
      startRow: pos.r,
      startCol: pos.c,
      curRow: pos.r,
      curCol: pos.c,
      movedAnyCell: false,
      startClientX: e.clientX,
      startClientY: e.clientY,
      cellW,
      cellH,
    };
    setDraggingId(pieceId);
  };

  const selectedDirs = useMemo(() => {
    if (selectedId === null || isSolved || draggingId !== null) return [];
    return getValidDirs(pieces, state.positions, selectedId);
  }, [selectedId, isSolved, draggingId, pieces, state.positions]);

  const activeStageIdx = isSolved ? 2 : heroPos && heroPos.r >= 2 ? 2 : heroPos && heroPos.r >= 1 ? 1 : 0;
  const routePolyline = routePoints.map((pt) => `${pt.x},${pt.y}`).join(' ');
  const heroCenterX = heroPos ? (heroPos.c + 1) * 20 : 40;
  const heroCenterY = heroPos ? (heroPos.r + 1) * 20 : 20;

  return (
    <div className="w-full max-w-[740px] flex flex-col items-center gap-3.5 select-none">
      {/* Toolbar */}
      <div className="w-full flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-sm font-display font-bold text-[#FDE68A] truncate">
            {def.name}
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-300">
            Bước: <strong className="text-white">{state.moves}</strong>
            <span className="text-slate-500"> · Chuẩn {def.optimalMoves}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              sound.playClick();
              setShowGuide((v) => !v);
            }}
            aria-pressed={showGuide}
            className={`min-h-[44px] px-3 rounded-xl border text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              showGuide
                ? 'bg-[#FBBF24]/15 border-[#FBBF24]/50 text-[#FDE68A]'
                : 'bg-[#162447] hover:bg-[#1E305C] border-slate-400/20 text-slate-200'
            }`}
          >
            <Compass className="w-4 h-4 shrink-0" />
            <span>Hướng đi</span>
          </button>
          <button
            type="button"
            disabled={disabled || isSolved || history.length === 0}
            onClick={handleUndo}
            className="min-h-[44px] px-3 rounded-xl bg-[#162447] hover:bg-[#1E305C] disabled:opacity-40 border border-slate-400/20 text-slate-200 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Undo2 className="w-4 h-4 shrink-0" />
            <span>Hoàn tác</span>
          </button>
          <button
            type="button"
            disabled={disabled || isSolved || (state.moves === 0 && history.length === 0)}
            onClick={handleReset}
            className="min-h-[44px] px-3 rounded-xl bg-[#162447] hover:bg-[#1E305C] disabled:opacity-40 border border-slate-400/20 text-slate-200 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4 shrink-0" />
            <span>Xếp lại</span>
          </button>
        </div>
      </div>

      {/* Board + Per-Map Strategy Guide Side-by-Side */}
      <div className="w-full flex flex-col md:flex-row items-center md:items-start justify-center gap-4 sm:gap-5">
        {/* Carved Wooden Klotski Tray */}
        <div className="w-full max-w-[420px] rounded-[28px] bg-gradient-to-b from-[#5A371E] via-[#462915] to-[#2F1A0C] p-3 sm:p-3.5 pb-0 shadow-2xl border-2 border-[#8B5A32]/60 ring-1 ring-inset ring-white/10 shrink-0">
        {/* Inner Recessed 4x5 Board */}
        <div
          ref={boardInnerRef}
          className="relative w-full aspect-[4/5] rounded-2xl bg-[#1C110A] shadow-[inset_0_4px_14px_rgba(0,0,0,0.75)] border border-[#2B190D] touch-none"
        >
          {/* Subtle recessed wood grid slots */}
          <div className="absolute inset-0 grid grid-cols-4 grid-rows-5 pointer-events-none rounded-2xl overflow-hidden">
            {Array.from({ length: ROWS * COLS }, (_, i) => {
              const r = Math.floor(i / COLS);
              const c = i % COLS;
              const isGoalSlot = r >= GOAL_ROW && (c === 1 || c === 2);
              return (
                <div
                  key={i}
                  className={`border border-[#6B4423]/15 ${
                    isGoalSlot ? 'bg-[#FBBF24]/[0.04]' : ''
                  }`}
                />
              );
            })}
          </div>

          {/* Wooden Sliding Blocks */}
          {pieces.map((p) => {
            const pos = state.positions[p.id];
            const isDragging = draggingId === p.id;
            const isSelected = selectedId === p.id;
            const isHero = p.kind === 'hero';
            const heroExitShift = isHero && isSolved;

            let surfaceClass =
              'from-[#E8C89B] via-[#D8B07B] to-[#C09058] border-t-[#F6E2C4] border-l-[#F2D7B0] border-b-[#875E30] border-r-[#875E30] text-[#3B210B]';
            let innerRimClass = 'border-[#6E4720]/25';

            if (p.kind === 'hero') {
              surfaceClass =
                'from-[#DC2626] via-[#B91C1C] to-[#881313] border-t-[#FCA5A5]/65 border-l-[#FCA5A5]/50 border-b-[#450A0A] border-r-[#450A0A] text-[#FEF3C7]';
              innerRimClass = 'border-[#FBBF24]/55';
            } else if (p.kind === 'horiz') {
              surfaceClass =
                'from-[#D97706] via-[#B45309] to-[#92400E] border-t-[#FDE68A]/55 border-l-[#FDE68A]/45 border-b-[#451A03] border-r-[#451A03] text-[#FEF3C7]';
              innerRimClass = 'border-[#FDE68A]/35';
            } else if (p.kind === 'vert') {
              surfaceClass =
                'from-[#C48950] via-[#A96E38] to-[#8C5525] border-t-[#EBC49B]/60 border-l-[#EBC49B]/45 border-b-[#4F2D10] border-r-[#4F2D10] text-[#FFF7ED]';
              innerRimClass = 'border-[#FEF3C7]/25';
            }

            return (
              <button
                key={p.id}
                ref={(el) => {
                  pieceElRefs.current[p.id] = el;
                }}
                type="button"
                disabled={disabled}
                onPointerDown={(e) => handlePiecePointerDown(p.id, e)}
                aria-label={`${p.label} tại hàng ${pos.r + 1} cột ${pos.c + 1}`}
                className={`absolute p-[3px] sm:p-1 touch-none focus-visible:outline-none ${
                  isDragging
                    ? 'z-30 cursor-grabbing transition-none'
                    : heroExitShift
                      ? 'z-30 transition-all duration-300 ease-out'
                      : 'z-10 cursor-grab transition-[left,top] duration-100 ease-out'
                }`}
                style={{
                  left: `${(pos.c / COLS) * 100}%`,
                  top: `${((pos.r + (heroExitShift ? 0.24 : 0)) / ROWS) * 100}%`,
                  width: `${(p.w / COLS) * 100}%`,
                  height: `${(p.h / ROWS) * 100}%`,
                }}
              >
                <div
                  className={`relative w-full h-full rounded-xl sm:rounded-2xl bg-gradient-to-br border-2 flex flex-col items-center justify-center shadow-[0_3px_6px_rgba(0,0,0,0.45)] ${surfaceClass} ${
                    isSelected
                      ? 'ring-2 ring-[#FBBF24] brightness-110'
                      : isDragging
                        ? 'brightness-105 shadow-[0_8px_16px_rgba(0,0,0,0.55)]'
                        : 'hover:brightness-105'
                  }`}
                >
                  {/* Carved inner frame line */}
                  <div
                    className={`pointer-events-none absolute inset-[4px] sm:inset-[5px] rounded-[8px] sm:rounded-[11px] border ${innerRimClass}`}
                  />

                  {p.kind === 'hero' ? (
                    <div className="relative flex flex-col items-center justify-center gap-1 px-2 text-center">
                      <span className="w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-[#FBBF24]/18 border border-[#FBBF24]/70 flex items-center justify-center">
                        <Crown className="w-5 h-5 sm:w-6 sm:h-6 text-[#FBBF24]" />
                      </span>
                      <span className="font-display font-extrabold text-base sm:text-xl tracking-wide leading-tight drop-shadow-[0_1px_1px_rgba(0,0,0,0.5)]">
                        {p.label}
                      </span>
                    </div>
                  ) : p.kind === 'horiz' ? (
                    <span className="relative font-display font-bold text-sm sm:text-base tracking-wide px-2 truncate drop-shadow-[0_1px_1px_rgba(0,0,0,0.45)]">
                      {p.label}
                    </span>
                  ) : p.kind === 'vert' ? (
                    <span className="relative font-display font-bold text-xs sm:text-sm leading-snug text-center px-1.5 drop-shadow-[0_1px_1px_rgba(0,0,0,0.45)]">
                      {p.label.split(' ').map((word, idx) => (
                        <span key={idx} className="block">
                          {word}
                        </span>
                      ))}
                    </span>
                  ) : (
                    <div className="relative flex flex-col items-center justify-center gap-0.5">
                      <span className="w-2.5 h-2.5 rotate-45 rounded-[2px] bg-[#6B421D]/45 border border-[#4A2C11]/40" />
                      <span className="font-display font-bold text-[11px] sm:text-xs leading-none opacity-85">
                        {p.label}
                      </span>
                    </div>
                  )}
                </div>
              </button>
            );
          })}

          {/* Clickable Direction Arrows when a multi-direction piece is tapped */}
          {selectedId !== null &&
            selectedDirs.map(({ dr, dc }) => {
              const p = pieces[selectedId];
              const pos = state.positions[selectedId];
              const targetR = dr === 1 ? pos.r + p.h : dr === -1 ? pos.r - 1 : pos.r;
              const targetC = dc === 1 ? pos.c + p.w : dc === -1 ? pos.c - 1 : pos.c;
              const spanW = dr !== 0 ? p.w : 1;
              const spanH = dc !== 0 ? p.h : 1;

              const Icon =
                dr === -1
                  ? ChevronUp
                  : dr === 1
                    ? ChevronDown
                    : dc === -1
                      ? ChevronLeft
                      : ChevronRight;

              return (
                <button
                  key={`${dr}_${dc}`}
                  type="button"
                  onClick={() => {
                    stepPiece(selectedId, dr, dc, true);
                    setSelectedId(null);
                  }}
                  aria-label="Trượt khối gỗ theo hướng này"
                  className="absolute z-40 p-1.5 flex items-center justify-center focus-visible:outline-none"
                  style={{
                    left: `${(targetC / COLS) * 100}%`,
                    top: `${(targetR / ROWS) * 100}%`,
                    width: `${(spanW / COLS) * 100}%`,
                    height: `${(spanH / ROWS) * 100}%`,
                  }}
                >
                  <span className="w-full h-full rounded-xl bg-[#FBBF24]/25 hover:bg-[#FBBF24]/40 border-2 border-dashed border-[#FBBF24] flex items-center justify-center text-[#FDE68A] transition-colors">
                    <Icon className="w-6 h-6 stroke-[3]" />
                  </span>
                </button>
              );
            })}
        </div>

        {/* Carved Bottom Exit Gate (centered strictly under columns 1..2) */}
        <div className="w-full h-8 sm:h-9 flex items-center">
          <div className="w-1/4 h-full" />
          <div
            className={`w-1/2 h-full rounded-b-xl border-x-2 transition-colors flex items-center justify-center gap-1.5 ${
              isSolved
                ? 'bg-[#22C55E]/25 border-[#22C55E]/70 text-[#86EFAC]'
                : 'bg-[#120B06] border-[#FBBF24]/55 text-[#FBBF24]'
            }`}
          >
            <ChevronDown className="w-3.5 h-3.5 stroke-[2.5]" />
            <span className="font-display text-[11px] sm:text-xs font-extrabold tracking-widest uppercase">
              {isSolved ? 'Thoát ải!' : 'Lối ra'}
            </span>
            <ChevronDown className="w-3.5 h-3.5 stroke-[2.5]" />
          </div>
          <div className="w-1/4 h-full" />
        </div>
        </div>

        {/* Per-Map Directional Strategy Panel */}
        {showGuide && (
          <aside className="w-full max-w-[420px] md:w-[290px] md:max-w-[290px] shrink-0 rounded-3xl bg-[#162447] border border-slate-400/18 p-4 space-y-3.5 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#FBBF24]">
                  <Compass className="w-3.5 h-3.5 shrink-0" />
                  <span>Gợi ý hướng đi</span>
                </div>
                <p className="text-xs text-slate-200 leading-relaxed mt-1.5">
                  {guide.summary}
                </p>
              </div>

              {/* Mini 4x5 Route Schematic showing Tào Tháo's BFS route + current dot */}
              <div className="shrink-0 flex flex-col items-center gap-1">
                <svg
                  viewBox="0 0 80 104"
                  className="w-[62px] h-[80px] rounded-lg bg-[#0D1730] border border-slate-400/20"
                  aria-label="Sơ đồ hướng đi của Tào Tháo"
                >
                  <defs>
                    <marker
                      id="klotski-arrow"
                      markerWidth="5"
                      markerHeight="5"
                      refX="3.5"
                      refY="2.5"
                      orient="auto"
                    >
                      <path d="M0,0 L5,2.5 L0,5 Z" fill="#FBBF24" />
                    </marker>
                  </defs>
                  {/* 4x5 faint grid */}
                  {[20, 40, 60].map((x) => (
                    <line key={`vx-${x}`} x1={x} y1={0} x2={x} y2={100} stroke="rgba(148,163,184,0.14)" strokeWidth="1" />
                  ))}
                  {[20, 40, 60, 80].map((y) => (
                    <line key={`hy-${y}`} x1={0} y1={y} x2={80} y2={y} stroke="rgba(148,163,184,0.14)" strokeWidth="1" />
                  ))}
                  {/* Exit gate highlight */}
                  <line x1={20} y1={100} x2={60} y2={100} stroke="#22C55E" strokeWidth="4" strokeLinecap="round" />
                  {/* Optimal BFS route of Tào Tháo center */}
                  <polyline
                    points={routePolyline}
                    fill="none"
                    stroke="#FBBF24"
                    strokeWidth="2.4"
                    strokeDasharray="4 3"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    markerEnd="url(#klotski-arrow)"
                  />
                  {/* Current Tào Tháo position */}
                  <rect
                    x={heroCenterX - 9}
                    y={heroCenterY - 9}
                    width={18}
                    height={18}
                    rx={4}
                    fill="rgba(220,38,38,0.88)"
                    stroke="#FEF3C7"
                    strokeWidth="1.5"
                  />
                </svg>
                <span className="text-[10px] text-slate-400 leading-none">Trục Tào Tháo</span>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-400/15 space-y-2.5">
              {guide.stages.map((stage, idx) => {
                const isActive = idx === activeStageIdx;
                const isDone = idx < activeStageIdx || isSolved;
                return (
                  <div
                    key={stage.title}
                    className={`rounded-2xl p-2.5 border transition-colors ${
                      isActive && !isSolved
                        ? 'bg-[#FBBF24]/10 border-[#FBBF24]/40'
                        : 'bg-[#0F1B35]/70 border-slate-400/10'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-xs font-bold">
                      <span
                        className={`w-5 h-5 rounded-md font-mono text-[11px] flex items-center justify-center shrink-0 ${
                          isDone
                            ? 'bg-[#22C55E]/20 text-[#4ADE80]'
                            : isActive
                              ? 'bg-[#FBBF24] text-[#0A1224]'
                              : 'bg-[#1E305C] text-slate-300'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <span className={isActive && !isSolved ? 'text-[#FDE68A]' : 'text-white'}>
                        {stage.title}
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed mt-1 pl-7">
                      {stage.body}
                    </p>
                  </div>
                );
              })}
            </div>

            <div className="pt-2.5 border-t border-slate-400/12 text-[11px] text-slate-400 leading-snug">
              <strong className="text-slate-200">Mẹo giữ nhịp:</strong> Luôn giữ 2 ô trống nằm liền nhau để dễ xoay các khối lớn (2×1 và 2×2).
            </div>
          </aside>
        )}
      </div>
    </div>
  );
});
