import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { Eye, EyeOff, Loader2, ZoomIn, ZoomOut } from 'lucide-react';
import { JIGSAW_IMAGE_BY_ID } from '../shared/types';
import type { JigsawImageId } from '../shared/types';
import { generateSeededArtwork } from '../utils/artwork';
import { computeDigest, mulberry32, seededShuffle } from '../utils/prng';
import { sound } from '../utils/sound';
import { loadRoundSnapshot, saveRoundSnapshot } from '../utils/storage';
import type { GameComponentProps } from './gameProps';

interface JigsawGameProps extends GameComponentProps {
  imageId?: JigsawImageId;
}

const GRID = 8;
const TOTAL_PIECES = GRID * GRID; // 64 pieces
const ART_SIZE = 512;
const TILE_PX = ART_SIZE / GRID; // 64
const PAD_PX = 20; // ~31% protrusion budget so tabs never clip
const PAD_FRAC = PAD_PX / TILE_PX; // 0.3125
const PIECE_CANVAS_PX = TILE_PX + PAD_PX * 2; // 104

interface EdgeMatrix {
  hEdges: number[][]; // [GRID + 1][GRID]: 0 flat, +1 tab down, -1 tab up
  vEdges: number[][]; // [GRID][GRID + 1]: 0 flat, +1 tab right, -1 tab left
}

interface PieceAsset {
  id: number; // r * GRID + c
  row: number;
  col: number;
  isBorder: boolean;
  dataUrl: string;
}

interface JigsawSnapshot {
  placed: number[]; // piece IDs locked in place
  moves: number;
}

interface DragState {
  pieceId: number;
  pointerId: number;
  clientX: number;
  clientY: number;
  active: boolean; // becomes true once drag threshold crossed
  startX: number;
  startY: number;
  isTouch: boolean;
}

/**
 * Symmetric classic interlocking jigsaw Bezier edge from (x1, y1) to (x2, y2).
 * dir = 0 (flat border), +1 (outward tab relative to clockwise winding), -1 (inward blank).
 */
function traceJigsawEdge(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  dir: number,
) {
  if (dir === 0) {
    ctx.lineTo(x2, y2);
    return;
  }
  const dx = x2 - x1;
  const dy = y2 - y1;
  // Outward unit normal scaled by edge length for clockwise rectangle path
  const nx = dy * dir;
  const ny = -dx * dir;

  const pt = (u: number, v: number): [number, number] => [
    x1 + dx * u + nx * v,
    y1 + dy * u + ny * v,
  ];

  ctx.lineTo(...pt(0.34, 0));
  ctx.bezierCurveTo(...pt(0.41, 0), ...pt(0.34, 0.06), ...pt(0.34, 0.125));
  ctx.bezierCurveTo(...pt(0.34, 0.225), ...pt(0.42, 0.245), ...pt(0.5, 0.245));
  ctx.bezierCurveTo(...pt(0.58, 0.245), ...pt(0.66, 0.225), ...pt(0.66, 0.125));
  ctx.bezierCurveTo(...pt(0.66, 0.06), ...pt(0.59, 0), ...pt(0.66, 0));
  ctx.lineTo(x2, y2);
}

function tracePieceOutline(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  top: number,
  right: number,
  bottom: number,
  left: number,
) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  traceJigsawEdge(ctx, x, y, x + w, y, top);
  traceJigsawEdge(ctx, x + w, y, x + w, y + h, right);
  traceJigsawEdge(ctx, x + w, y + h, x, y + h, bottom);
  traceJigsawEdge(ctx, x, y + h, x, y, left);
  ctx.closePath();
}

function buildEdgeMatrix(seed: number): EdgeMatrix {
  const rng = mulberry32((seed ^ 0x51a9c3f1) >>> 0);
  const hEdges: number[][] = Array.from({ length: GRID + 1 }, (_, r) =>
    Array.from({ length: GRID }, () => (r === 0 || r === GRID ? 0 : rng() < 0.5 ? 1 : -1)),
  );
  const vEdges: number[][] = Array.from({ length: GRID }, () =>
    Array.from({ length: GRID + 1 }, (_, c) => (c === 0 || c === GRID ? 0 : rng() < 0.5 ? 1 : -1)),
  );
  return { hEdges, vEdges };
}

interface JigsawAssets {
  artworkUrl: string;
  edges: EdgeMatrix;
  pieces: PieceAsset[];
  trayOrder: number[];
}

function drawCoverSquare(img: HTMLImageElement, size: number, cropBiasY: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;

  ctx.fillStyle = '#0F1B35';
  ctx.fillRect(0, 0, size, size);

  if (iw <= 0 || ih <= 0) return canvas;

  if (iw >= ih) {
    const sw = ih;
    const sx = Math.round((iw - sw) * 0.5);
    ctx.drawImage(img, sx, 0, sw, ih, 0, 0, size, size);
  } else {
    const sh = iw;
    const clampedBias = Math.max(0, Math.min(1, cropBiasY));
    const sy = Math.round((ih - sh) * clampedBias);
    ctx.drawImage(img, 0, sy, iw, sh, 0, 0, size, size);
  }
  return canvas;
}

function buildJigsawAssets(
  seed: number,
  sourceImg?: HTMLImageElement | null,
  cropBiasY = 0.5,
): JigsawAssets {
  const art = sourceImg
    ? drawCoverSquare(sourceImg, ART_SIZE, cropBiasY)
    : generateSeededArtwork(seed, ART_SIZE);
  const artworkUrl = art.toDataURL('image/jpeg', 0.92);
  const edges = buildEdgeMatrix(seed);

  const pieces: PieceAsset[] = [];
  const off = document.createElement('canvas');
  off.width = PIECE_CANVAS_PX;
  off.height = PIECE_CANVAS_PX;
  const ctx = off.getContext('2d')!;

  for (let r = 0; r < GRID; r += 1) {
    for (let c = 0; c < GRID; c += 1) {
      ctx.clearRect(0, 0, PIECE_CANVAS_PX, PIECE_CANVAS_PX);

      const top = -edges.hEdges[r][c];
      const right = edges.vEdges[r][c + 1];
      const bottom = edges.hEdges[r + 1][c];
      const left = -edges.vEdges[r][c];

      ctx.save();
      tracePieceOutline(ctx, PAD_PX, PAD_PX, TILE_PX, TILE_PX, top, right, bottom, left);
      ctx.clip();
      ctx.drawImage(art, PAD_PX - c * TILE_PX, PAD_PX - r * TILE_PX);

      // Subtle inner highlight rim for crisp tactile 3D puzzle piece feel
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
      ctx.lineWidth = 2.6;
      ctx.stroke();
      ctx.restore();

      // Subtle dark outline so interlocking seams stay legible
      tracePieceOutline(ctx, PAD_PX, PAD_PX, TILE_PX, TILE_PX, top, right, bottom, left);
      ctx.strokeStyle = 'rgba(10, 18, 36, 0.65)';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      pieces.push({
        id: r * GRID + c,
        row: r,
        col: c,
        isBorder: r === 0 || r === GRID - 1 || c === 0 || c === GRID - 1,
        dataUrl: off.toDataURL('image/png'),
      });
    }
  }

  const rng = mulberry32((seed ^ 0x2c1b3c6d) >>> 0);
  const trayOrder = seededShuffle(
    Array.from({ length: TOTAL_PIECES }, (_, i) => i),
    rng,
  );

  return { artworkUrl, edges, pieces, trayOrder };
}

export const JigsawGame = memo(function JigsawGame({
  seed,
  imageId = 'meme_1',
  snapshotKey,
  disabled = false,
  onMetrics,
  onFinish,
}: JigsawGameProps) {
  const imageOption = JIGSAW_IMAGE_BY_ID[imageId] ?? JIGSAW_IMAGE_BY_ID.procedural;

  const [assets, setAssets] = useState<JigsawAssets | null>(() =>
    imageOption.url ? null : buildJigsawAssets(seed),
  );

  useEffect(() => {
    let cancelled = false;
    if (!imageOption.url) {
      setAssets(buildJigsawAssets(seed));
      return () => {
        cancelled = true;
      };
    }

    setAssets(null);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (cancelled) return;
      setAssets(buildJigsawAssets(seed, img, imageOption.cropBiasY));
    };
    img.onerror = () => {
      if (cancelled) return;
      setAssets(buildJigsawAssets(seed));
    };
    img.src = imageOption.url;

    return () => {
      cancelled = true;
    };
  }, [seed, imageOption.url, imageOption.cropBiasY]);

  const pieces = assets?.pieces ?? [];
  const trayOrder = assets?.trayOrder ?? [];
  const artworkUrl = assets?.artworkUrl ?? '';

  const [state, setState] = useState<JigsawSnapshot>(() => {
    const saved = loadRoundSnapshot<JigsawSnapshot>(snapshotKey);
    if (saved && Array.isArray(saved.placed) && typeof saved.moves === 'number') {
      return saved;
    }
    return { placed: [], moves: 0 };
  });

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [trayFilter, setTrayFilter] = useState<'all' | 'border'>('all');
  const [showPreviewCard, setShowPreviewCard] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [lastSnappedId, setLastSnappedId] = useState<number | null>(null);
  const [wrongCell, setWrongCell] = useState<number | null>(null);
  const [activeDrag, setActiveDrag] = useState<{ pieceId: number; sizePx: number } | null>(null);
  const [hoverCell, setHoverCell] = useState<{ row: number; col: number } | null>(null);

  const boardRef = useRef<HTMLDivElement | null>(null);
  const boardRectRef = useRef<DOMRect | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const ghostImgRef = useRef<HTMLImageElement | null>(null);
  const dragSizeRef = useRef<number>(68);
  const hoverKeyRef = useRef<number>(-1);
  const finishedRef = useRef(false);

  const placedSet = useMemo(() => new Set(state.placed), [state.placed]);
  const placedCount = state.placed.length;

  useEffect(() => {
    saveRoundSnapshot(snapshotKey, state);
    const solved = placedCount === TOTAL_PIECES;
    onMetrics({
      progress: solved ? 100 : Math.round((placedCount / TOTAL_PIECES) * 100),
      moves: Math.max(state.moves, placedCount),
      hudLabel: `Đã ghép: ${placedCount}/${TOTAL_PIECES}`,
    });

    if (solved && !finishedRef.current) {
      finishedRef.current = true;
      sound.playFinish();
      onFinish({
        gameType: 'jigsaw',
        seed,
        moves: Math.max(state.moves, TOTAL_PIECES),
        completedUnits: TOTAL_PIECES,
        digest: computeDigest(['jigsaw', seed, placedCount, state.moves]),
      });
    }
  }, [state, placedCount, snapshotKey, seed, onMetrics, onFinish]);

  const attemptSnap = useCallback(
    (pieceId: number, targetRow: number, targetCol: number) => {
      if (disabled || finishedRef.current || placedSet.has(pieceId)) return false;
      const p = pieces[pieceId];
      if (!p) return false;
      if (p.row === targetRow && p.col === targetCol) {
        sound.playSnap();
        setState((prev) => {
          if (prev.placed.includes(pieceId)) return prev;
          return {
            placed: [...prev.placed, pieceId],
            moves: prev.moves + 1,
          };
        });
        setLastSnappedId(pieceId);
        setSelectedId((cur) => (cur === pieceId ? null : cur));
        setTimeout(() => setLastSnappedId((cur) => (cur === pieceId ? null : cur)), 420);
        return true;
      }

      sound.playError();
      setState((prev) => ({ ...prev, moves: prev.moves + 1 }));
      const wrongIdx = targetRow * GRID + targetCol;
      setWrongCell(wrongIdx);
      setTimeout(() => setWrongCell((cur) => (cur === wrongIdx ? null : cur)), 320);
      return false;
    },
    [disabled, placedSet, pieces],
  );

  const positionGhost = useCallback((clientX: number, clientY: number, isTouch: boolean) => {
    const el = ghostImgRef.current;
    if (!el) return;
    const half = dragSizeRef.current / 2;
    const x = clientX - half;
    const y = clientY - half - (isTouch ? 24 : 0);
    el.style.transform = `translate3d(${x}px, ${y}px, 0) scale(1.06)`;
  }, []);

  // Position ghost synchronously before paint on mount (never overwrite via React style prop)
  useLayoutEffect(() => {
    const cur = dragRef.current;
    if (activeDrag && cur) {
      positionGhost(cur.clientX, cur.clientY, cur.isTouch);
    }
  }, [activeDrag, positionGhost]);

  // Ref-driven global pointer listeners: 0 React re-renders during drag movement
  useEffect(() => {
    const getBoardCell = (rect: DOMRect | null, clientX: number, clientY: number) => {
      if (!rect) return null;
      const rx = clientX - rect.left;
      const ry = clientY - rect.top;
      if (rx < -24 || ry < -24 || rx > rect.width + 24 || ry > rect.height + 24) return null;
      const col = Math.floor((rx / rect.width) * GRID);
      const row = Math.floor((ry / rect.height) * GRID);
      if (row < 0 || row >= GRID || col < 0 || col >= GRID) return null;
      return { row, col };
    };

    const clearHover = () => {
      if (hoverKeyRef.current !== -1) {
        hoverKeyRef.current = -1;
        setHoverCell(null);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const cur = dragRef.current;
      if (!cur || e.pointerId !== cur.pointerId) return;
      const dx = e.clientX - cur.startX;
      const dy = e.clientY - cur.startY;

      if (!cur.active) {
        if (cur.isTouch) {
          if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.25) {
            dragRef.current = null;
            boardRectRef.current = null;
            return;
          }
          if (Math.abs(dy) > 8) {
            e.preventDefault();
            cur.active = true;
            cur.clientX = e.clientX;
            cur.clientY = e.clientY;
            const rect = boardRef.current?.getBoundingClientRect() ?? null;
            boardRectRef.current = rect;
            const cellW = rect ? rect.width / GRID : 56;
            const sizePx = Math.max(54, Math.min(118, cellW * (1 + 2 * PAD_FRAC)));
            dragSizeRef.current = sizePx;
            setActiveDrag({ pieceId: cur.pieceId, sizePx });
          }
          return;
        }
        if (Math.hypot(dx, dy) > 4) {
          cur.active = true;
          cur.clientX = e.clientX;
          cur.clientY = e.clientY;
          const rect = boardRef.current?.getBoundingClientRect() ?? null;
          boardRectRef.current = rect;
          const cellW = rect ? rect.width / GRID : 56;
          const sizePx = Math.max(54, Math.min(118, cellW * (1 + 2 * PAD_FRAC)));
          dragSizeRef.current = sizePx;
          setActiveDrag({ pieceId: cur.pieceId, sizePx });
        }
        return;
      }

      e.preventDefault();
      cur.clientX = e.clientX;
      cur.clientY = e.clientY;
      positionGhost(e.clientX, e.clientY, cur.isTouch);

      const visualY = e.clientY - (cur.isTouch ? 24 : 0);
      const hit = getBoardCell(boardRectRef.current, e.clientX, visualY);
      const nextKey = hit ? hit.row * GRID + hit.col : -1;
      if (nextKey !== hoverKeyRef.current) {
        hoverKeyRef.current = nextKey;
        setHoverCell(hit);
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const cur = dragRef.current;
      if (!cur || e.pointerId !== cur.pointerId) return;
      dragRef.current = null;

      if (!cur.active) {
        boardRectRef.current = null;
        sound.playSelect();
        setSelectedId((prev) => (prev === cur.pieceId ? null : cur.pieceId));
        clearHover();
        return;
      }

      const dropY = e.clientY - (cur.isTouch ? 24 : 0);
      const rect = boardRef.current?.getBoundingClientRect() ?? boardRectRef.current;
      boardRectRef.current = null;
      if (rect) {
        const piece = pieces[cur.pieceId];
        if (!piece) {
          setActiveDrag(null);
          clearHover();
          return;
        }
        const cellW = rect.width / GRID;
        const cellH = rect.height / GRID;
        const targetCenterX = rect.left + (piece.col + 0.5) * cellW;
        const targetCenterY = rect.top + (piece.row + 0.5) * cellH;
        const distToTrue = Math.hypot(e.clientX - targetCenterX, dropY - targetCenterY);

        if (distToTrue <= cellW * 0.68) {
          attemptSnap(cur.pieceId, piece.row, piece.col);
        } else {
          const hit = getBoardCell(rect, e.clientX, dropY);
          if (hit) {
            attemptSnap(cur.pieceId, hit.row, hit.col);
          }
        }
      }

      setActiveDrag(null);
      clearHover();
    };

    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [pieces, attemptSnap, positionGhost]);

  const handleTrayPieceDown = (pieceId: number, e: ReactPointerEvent<HTMLButtonElement>) => {
    if (disabled || finishedRef.current || placedSet.has(pieceId)) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    dragRef.current = {
      pieceId,
      pointerId: e.pointerId,
      clientX: e.clientX,
      clientY: e.clientY,
      active: false,
      startX: e.clientX,
      startY: e.clientY,
      isTouch: e.pointerType === 'touch',
    };
  };

  const remainingPieces = useMemo(() => {
    if (!pieces.length) return [];
    return trayOrder
      .filter((id) => !placedSet.has(id))
      .map((id) => pieces[id])
      .filter((p) => Boolean(p) && (trayFilter === 'border' ? p.isBorder : true));
  }, [trayOrder, placedSet, pieces, trayFilter]);

  const remainingBorderCount = useMemo(
    () => (pieces.length ? trayOrder.filter((id) => !placedSet.has(id) && pieces[id]?.isBorder).length : 0),
    [trayOrder, placedSet, pieces],
  );

  if (!assets) {
    return (
      <div className="w-full max-w-[490px] aspect-square rounded-3xl bg-[#0B152C] border-2 border-slate-400/20 flex flex-col items-center justify-center gap-3 text-slate-300 shadow-2xl">
        <Loader2 className="w-7 h-7 animate-spin text-[#F43F8E]" />
        <span className="text-sm font-semibold">Đang cắt 64 mảnh tranh...</span>
      </div>
    );
  }

  return (
    <div className="w-full flex flex-col items-center gap-3.5 select-none">
      {/* Control Toolbar */}
      <div className="w-full max-w-[760px] flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs sm:text-sm text-slate-300 font-mono tabular-nums">
          Đã ghép: <strong className="text-[#F43F8E]">{placedCount}</strong>/{TOTAL_PIECES} mảnh
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">

          <button
            type="button"
            onClick={() => {
              sound.playClick();
              setShowPreviewCard((v) => !v);
            }}
            className={`min-h-[40px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              showPreviewCard
                ? 'bg-[#FBBF24]/15 border-[#FBBF24]/50 text-[#FBBF24]'
                : 'bg-[#162447] border-slate-400/20 text-slate-200 hover:bg-[#1E305C]'
            }`}
          >
            {showPreviewCard ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>Hình mẫu</span>
          </button>

          <div className="inline-flex items-center rounded-xl bg-[#162447] border border-slate-400/20 p-0.5">
            <button
              type="button"
              disabled={zoom <= 1}
              onClick={() => setZoom((z) => Math.max(1, Number((z - 0.25).toFixed(2))))}
              className="w-9 h-9 rounded-lg hover:bg-white/10 disabled:opacity-35 inline-flex items-center justify-center text-slate-200"
              aria-label="Thu nhỏ khung ghép"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <span className="px-1.5 font-mono tabular-nums text-[11px] font-bold text-slate-200">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              disabled={zoom >= 1.75}
              onClick={() => setZoom((z) => Math.min(1.75, Number((z + 0.25).toFixed(2))))}
              className="w-9 h-9 rounded-lg hover:bg-white/10 disabled:opacity-35 inline-flex items-center justify-center text-slate-200"
              aria-label="Phóng to khung ghép"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Board + Optional Preview */}
      <div className="w-full max-w-[760px] flex flex-col sm:flex-row items-center sm:items-start justify-center gap-4">
        <div className="w-full max-w-[490px] overflow-auto rounded-3xl bg-[#0B152C] border-2 border-slate-400/20 p-2 sm:p-3 shadow-2xl">
          <div
            ref={boardRef}
            className="relative mx-auto aspect-square bg-[#0F1B35] rounded-xl overflow-hidden"
            style={{ width: `${zoom * 100}%` }}
          >
            {/* Interactive 8x8 drop / tap slots (plain subtle grid without shape hints) */}
            <div className="absolute inset-0 grid grid-cols-8 grid-rows-8 z-10">
              {Array.from({ length: TOTAL_PIECES }, (_, idx) => {
                const r = Math.floor(idx / GRID);
                const c = idx % GRID;
                const isOccupied = placedSet.has(idx);
                const isHover = hoverCell?.row === r && hoverCell?.col === c && !isOccupied;
                const isWrong = wrongCell === idx;

                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={disabled || isOccupied}
                    onClick={() => {
                      if (selectedId !== null) {
                        attemptSnap(selectedId, r, c);
                      }
                    }}
                    aria-label={`Ô hàng ${r + 1} cột ${c + 1}`}
                    className={`w-full h-full border border-slate-400/12 transition-colors focus-visible:outline-none ${
                      isWrong
                        ? 'bg-[#EF4444]/40'
                        : isHover
                          ? 'bg-[#FBBF24]/28 ring-1 ring-inset ring-[#FBBF24]'
                          : selectedId !== null && !isOccupied
                            ? 'hover:bg-[#2DD4BF]/20'
                            : ''
                    }`}
                  />
                );
              })}
            </div>

            {/* Locked interlocking pieces */}
            {state.placed.map((id) => {
              const p = pieces[id];
              const isJustSnapped = lastSnappedId === id;
              const cellPct = 100 / GRID;
              const sizePct = cellPct * (1 + 2 * PAD_FRAC);
              return (
                <img
                  key={id}
                  src={p.dataUrl}
                  alt=""
                  draggable={false}
                  className={`pointer-events-none absolute z-20 transition-transform duration-200 ${
                    isJustSnapped ? 'scale-[1.06] brightness-125 z-30' : 'scale-100'
                  }`}
                  style={{
                    left: `${(p.col - PAD_FRAC) * cellPct}%`,
                    top: `${(p.row - PAD_FRAC) * cellPct}%`,
                    width: `${sizePct}%`,
                    height: `${sizePct}%`,
                    maxWidth: 'none',
                  }}
                />
              );
            })}
          </div>
        </div>

        {showPreviewCard && (
          <div className="w-40 sm:w-44 shrink-0 rounded-2xl bg-[#162447] border border-slate-400/20 p-2.5 space-y-2 shadow-xl">
            <div className="text-xs font-semibold text-slate-300 text-center">Hình mẫu 8×8</div>
            <img
              src={artworkUrl}
              alt="Hình mẫu ghép tranh Jigsaw 8x8"
              className="w-full aspect-square rounded-xl object-cover border border-white/15"
            />
          </div>
        )}
      </div>

      {/* Shuffled Scrollable Piece Tray */}
      <div className="w-full max-w-[760px] rounded-3xl bg-[#162447] border border-slate-400/15 p-3 sm:p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex p-0.5 rounded-xl bg-[#0F1B35] border border-slate-400/15">
            <button
              type="button"
              onClick={() => {
                sound.playSelect();
                setTrayFilter('all');
              }}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                trayFilter === 'all' ? 'bg-[#F43F8E] text-white' : 'text-slate-300 hover:text-white'
              }`}
            >
              Tất cả ({TOTAL_PIECES - placedCount})
            </button>
            <button
              type="button"
              onClick={() => {
                sound.playSelect();
                setTrayFilter('border');
              }}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                trayFilter === 'border' ? 'bg-[#F43F8E] text-white' : 'text-slate-300 hover:text-white'
              }`}
            >
              Mảnh viền ({remainingBorderCount})
            </button>
          </div>
        </div>

        {/* Horizontal scroll on mobile (drag vertically to lift piece), clean scrollable grid on desktop */}
        <div className="flex sm:grid sm:grid-cols-8 gap-2 overflow-x-auto sm:overflow-y-auto sm:max-h-[196px] pb-1.5 pt-1 touch-pan-x sm:touch-auto">
          {remainingPieces.length === 0 ? (
            <div className="col-span-full w-full py-6 text-center text-xs text-slate-400">
              {placedCount === TOTAL_PIECES
                ? 'Tuyệt vời! Bạn đã ghép hoàn chỉnh bức tranh!'
                : 'Đã ghép hết mảnh viền — chuyển sang tab Tất cả để ghép phần giữa.'}
            </div>
          ) : (
            remainingPieces.map((p) => {
              const isSelected = selectedId === p.id;
              const isDraggingThis = activeDrag?.pieceId === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onPointerDown={(e) => handleTrayPieceDown(p.id, e)}
                  aria-label={`Mảnh ghép ${p.id + 1}`}
                  className={`relative shrink-0 w-[68px] h-[68px] sm:w-full sm:h-auto sm:aspect-square rounded-xl flex items-center justify-center p-1 transition-transform duration-100 focus-visible:outline-none ${
                    isDraggingThis
                      ? 'opacity-25 scale-90 bg-[#0F1B35]'
                      : isSelected
                        ? 'bg-[#2DD4BF]/20 ring-2 ring-[#2DD4BF] scale-[1.04]'
                        : 'bg-[#0F1B35]/85 hover:bg-[#1E305C] border border-slate-400/12'
                  }`}
                >
                  <img
                    src={p.dataUrl}
                    alt=""
                    draggable={false}
                    className="w-full h-full object-contain pointer-events-none"
                  />
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Floating dragged toothed piece moved directly via ref transform */}
      {activeDrag && (
        <img
          ref={ghostImgRef}
          src={pieces[activeDrag.pieceId].dataUrl}
          alt=""
          draggable={false}
          className="pointer-events-none fixed top-0 left-0 z-50 will-change-transform drop-shadow-[0_8px_12px_rgba(0,0,0,0.48)]"
          style={{
            width: activeDrag.sizePx,
            height: activeDrag.sizePx,
          }}
        />
      )}
    </div>
  );
});
