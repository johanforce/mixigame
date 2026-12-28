import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Compass,
  Eye,
  Flag,
  Maximize2,
  Minimize2,
  Orbit,
  RotateCcw,
  RotateCw,
  Route,
  Sun,
  Users,
  X,
  Zap,
  ZoomIn,
} from 'lucide-react';
import { AVATAR_OPTIONS } from '../shared/types';
import type { Maze3DActorState } from '../shared/types';
import { getSocket } from '../lib/socket';
import { computeDigest } from '../utils/prng';
import { sound } from '../utils/sound';
import { loadRoundSnapshot, saveRoundResultSnapshot, saveRoundSnapshot } from '../utils/storage';
import type { GameComponentProps } from './gameProps';
import {
  computeShortestPath,
  DIR_E,
  DIR_N,
  DIR_S,
  DIR_W,
  generateFogMaze,
  MAZE_MAX_FLAGS,
  MAZE_SIZE,
  MAZE_TOTAL_CELLS,
  MAZE_TRAIL_MAX_AGE,
  MAZE_VISION_RADIUS,
} from './mazeGenerator';
import type { FogMazeSnapshot, MazeItemKind } from './mazeGenerator';
import { mountMaze3DEngine } from './fogMaze3dEngine';
import type { Maze3DCameraPreset, Maze3DEngineHandle } from './fogMaze3dEngine';

const CARDINALS = [
  { id: 'N', short: 'B', full: 'Bắc', dr: -1, dc: 0, bit: DIR_N },
  { id: 'E', short: 'Đ', full: 'Đông', dr: 0, dc: 1, bit: DIR_E },
  { id: 'S', short: 'N', full: 'Nam', dr: 1, dc: 0, bit: DIR_S },
  { id: 'W', short: 'T', full: 'Tây', dr: 0, dc: -1, bit: DIR_W },
] as const;

const CAMERA_PRESET_LABELS: Record<Maze3DCameraPreset, string> = {
  angled: 'Thứ 3: Xiên 3D (Ổn định)',
  behind: 'Thứ 3: Sau lưng nhân vật',
  overhead: 'Thứ 3: Trên cao',
};

function getInitialFacingYaw(openMask: Uint8Array, startIdx: number): number {
  const mask = openMask[startIdx];
  if ((mask & DIR_E) !== 0) return Math.PI / 2;
  if ((mask & DIR_S) !== 0) return 0;
  if ((mask & DIR_N) !== 0) return Math.PI;
  if ((mask & DIR_W) !== 0) return -Math.PI / 2;
  return Math.PI / 2;
}

function yawToDirIndex(yaw: number): number {
  const raw = Math.round((Math.PI - yaw) / (Math.PI / 2));
  return ((raw % 4) + 4) % 4;
}

function yawToCompassDeg(yaw: number): number {
  const deg = (Math.atan2(Math.sin(yaw), -Math.cos(yaw)) * 180) / Math.PI;
  return ((deg % 360) + 360) % 360;
}

function getExitCornerAzimuth(exitDirectionLabel: string): number {
  if (exitDirectionLabel.includes('↗')) return 45;
  if (exitDirectionLabel.includes('↘')) return 135;
  if (exitDirectionLabel.includes('↙')) return 225;
  return 315;
}

const COMPASS_POINTS: ReadonlyArray<{ deg: number; label: string; major: boolean }> = [
  { deg: 0, label: 'B', major: true },
  { deg: 45, label: 'ĐB', major: false },
  { deg: 90, label: 'Đ', major: true },
  { deg: 135, label: 'ĐN', major: false },
  { deg: 180, label: 'N', major: true },
  { deg: 225, label: 'TN', major: false },
  { deg: 270, label: 'T', major: true },
  { deg: 315, label: 'TB', major: false },
];

const CSGOCompassBar = memo(function CSGOCompassBar({
  targetYaw,
  exitAzimuthDeg,
}: {
  targetYaw: number;
  exitAzimuthDeg: number;
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const targetDegRef = useRef<number>(yawToCompassDeg(targetYaw));
  const currentDegRef = useRef<number>(yawToCompassDeg(targetYaw));
  const exitAzimuthRef = useRef<number>(exitAzimuthDeg);
  const [readoutDeg, setReadoutDeg] = useState<number>(() => Math.round(yawToCompassDeg(targetYaw)));
  const lastReadoutRef = useRef<number>(Math.round(yawToCompassDeg(targetYaw)));

  targetDegRef.current = yawToCompassDeg(targetYaw);
  exitAzimuthRef.current = exitAzimuthDeg;

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;

    let rafId = 0;
    let width = Math.max(180, wrap.clientWidth);
    let height = 38;
    let lastTime = performance.now();

    const drawCompass = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const pw = Math.round(width * dpr);
      const ph = Math.round(height * dpr);
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      const centerX = width / 2;
      const bearing = currentDegRef.current;
      const pxPerDeg = width < 250 ? 2.1 : 2.6;
      const halfSpanDeg = width / (2 * pxPerDeg) + 12;

      // Minor & numeric degree ticks every 5 degrees
      const startTick = Math.floor((bearing - halfSpanDeg) / 5) * 5;
      const endTick = Math.ceil((bearing + halfSpanDeg) / 5) * 5;

      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';

      for (let rawDeg = startTick; rawDeg <= endTick; rawDeg += 5) {
        const normDeg = ((rawDeg % 360) + 360) % 360;
        const delta = rawDeg - bearing;
        const x = centerX + delta * pxPerDeg;
        if (x < -20 || x > width + 20) continue;

        const cardinal = COMPASS_POINTS.find((p) => p.deg === normDeg);
        const isFifteen = normDeg % 15 === 0;

        if (cardinal) {
          ctx.strokeStyle = cardinal.deg === 0 ? '#FBBF24' : '#E2E8F0';
          ctx.lineWidth = cardinal.major ? 1.8 : 1.3;
          ctx.beginPath();
          ctx.moveTo(x, 4);
          ctx.lineTo(x, cardinal.major ? 13 : 11);
          ctx.stroke();

          ctx.font = cardinal.major
            ? '800 12px ui-sans-serif, system-ui, sans-serif'
            : '700 10px ui-sans-serif, system-ui, sans-serif';
          ctx.fillStyle = cardinal.deg === 0 ? '#FBBF24' : cardinal.major ? '#F8FAFC' : '#94A3B8';
          ctx.fillText(cardinal.label, x, 16);
        } else if (isFifteen) {
          ctx.strokeStyle = 'rgba(203, 213, 225, 0.55)';
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(x, 5);
          ctx.lineTo(x, 11);
          ctx.stroke();

          ctx.font = '600 9px ui-monospace, SFMono-Regular, Menlo, monospace';
          ctx.fillStyle = 'rgba(148, 163, 184, 0.85)';
          ctx.fillText(String(normDeg), x, 16);
        } else {
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.32)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(x, 6);
          ctx.lineTo(x, 10);
          ctx.stroke();
        }
      }

      // Subtle green diamond marker for exit corner quadrant (matches maze.exitDirectionLabel)
      const exitDelta = ((exitAzimuthRef.current - bearing + 540) % 360) - 180;
      const exitX = centerX + exitDelta * pxPerDeg;
      if (exitX >= 10 && exitX <= width - 10) {
        ctx.fillStyle = '#4ADE80';
        ctx.beginPath();
        ctx.moveTo(exitX, 29);
        ctx.lineTo(exitX + 4, 33);
        ctx.lineTo(exitX, 37);
        ctx.lineTo(exitX - 4, 33);
        ctx.closePath();
        ctx.fill();
      }

      // Smooth CS:GO edge fade mask
      ctx.globalCompositeOperation = 'destination-out';
      const fadeW = Math.min(44, width * 0.18);
      const leftGrad = ctx.createLinearGradient(0, 0, fadeW, 0);
      leftGrad.addColorStop(0, 'rgba(0,0,0,1)');
      leftGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = leftGrad;
      ctx.fillRect(0, 0, fadeW, height);

      const rightGrad = ctx.createLinearGradient(width - fadeW, 0, width, 0);
      rightGrad.addColorStop(0, 'rgba(0,0,0,0)');
      rightGrad.addColorStop(1, 'rgba(0,0,0,1)');
      ctx.fillStyle = rightGrad;
      ctx.fillRect(width - fadeW, 0, fadeW, height);

      ctx.globalCompositeOperation = 'source-over';

      // Center golden chevron pointer
      ctx.fillStyle = '#FBBF24';
      ctx.beginPath();
      ctx.moveTo(centerX, 7);
      ctx.lineTo(centerX - 4.5, 1);
      ctx.lineTo(centerX + 4.5, 1);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(centerX, 8);
      ctx.lineTo(centerX, height - 2);
      ctx.stroke();

      ctx.restore();
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const target = targetDegRef.current;
      const cur = currentDegRef.current;
      const diff = ((target - cur + 540) % 360) - 180;

      if (Math.abs(diff) > 0.05) {
        const next = (cur + diff * (1 - Math.exp(-15 * dt)) + 360) % 360;
        currentDegRef.current = next;
        const rounded = Math.round(next) % 360;
        if (rounded !== lastReadoutRef.current) {
          lastReadoutRef.current = rounded;
          setReadoutDeg(rounded);
        }
        drawCompass();
        rafId = requestAnimationFrame(tick);
      } else {
        currentDegRef.current = target;
        const rounded = Math.round(target) % 360;
        if (rounded !== lastReadoutRef.current) {
          lastReadoutRef.current = rounded;
          setReadoutDeg(rounded);
        }
        drawCompass();
        rafId = 0;
      }
    };

    const startAnim = () => {
      if (rafId) cancelAnimationFrame(rafId);
      lastTime = performance.now();
      rafId = requestAnimationFrame(tick);
    };

    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0) {
        width = rect.width;
        drawCompass();
      }
    });
    ro.observe(wrap);

    startAnim();

    return () => {
      ro.disconnect();
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [targetYaw, exitAzimuthDeg]);

  const cardinalLabel = useMemo(() => {
    const idx = Math.round(readoutDeg / 45) % 8;
    return COMPASS_POINTS[idx]?.label ?? 'B';
  }, [readoutDeg]);

  return (
    <div className="pointer-events-none absolute top-2.5 left-2.5 right-[166px] sm:right-[198px] md:left-1/2 md:right-auto md:-translate-x-1/2 md:w-[364px] rounded-xl bg-[#060C1A]/90 border border-slate-400/25 px-2 pt-1 pb-1.5 shadow-xl flex flex-col items-center">
      <div ref={wrapRef} className="w-full h-[38px]">
        <canvas ref={canvasRef} className="w-full h-full block" aria-label="La bàn trượt kiểu CS:GO" />
      </div>
      <div className="mt-0.5 flex items-center gap-2 text-[10px] font-mono leading-none">
        <span className="px-1.5 py-0.5 rounded bg-[#0F1B36] border border-[#FBBF24]/35 text-[#FBBF24] font-bold tabular-nums">
          {String(readoutDeg).padStart(3, '0')}° {cardinalLabel}
        </span>
        <span className="text-[#4ADE80] font-sans font-semibold hidden sm:inline">◆ Hướng đích</span>
      </div>
    </div>
  );
});

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function drawMazeMinimapCanvas(
  canvas: HTMLCanvasElement,
  size: number,
  detailed: boolean,
  params: {
    maze: ReturnType<typeof generateFogMaze>;
    state: FogMazeSnapshot;
    actors: Maze3DActorState[];
    myPlayerId: string;
    facingYaw: number;
    dirIdx: number;
    fullReveal: boolean;
    highlightPath: number[];
  },
) {
  const { maze, state, actors, myPlayerId, facingYaw, dirIdx, fullReveal, highlightPath } = params;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const targetW = Math.round(size * dpr);
  if (canvas.width !== targetW || canvas.height !== targetW) {
    canvas.width = targetW;
    canvas.height = targetW;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, size, size);

  ctx.fillStyle = '#060C1A';
  ctx.fillRect(0, 0, size, size);

  const pad = detailed ? 28 : 16;
  const inner = size - pad * 2;
  const cell = inner / MAZE_SIZE;

  const pr = Math.floor(state.playerIdx / MAZE_SIZE);
  const pc = state.playerIdx % MAZE_SIZE;
  const flagSet = new Set(state.flags);
  const consumedSet = new Set(state.consumedItems ?? []);
  const wormholeByCell = new Map(maze.wormholes.map((w) => [w.cellIdx, w]));
  const itemByCell = new Map(maze.items.map((it) => [it.cellIdx, it]));

  // Subtle cell grid in detailed expanded view
  if (detailed) {
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    for (let i = 1; i < MAZE_SIZE; i += 1) {
      const p = pad + i * cell;
      ctx.moveTo(p, pad);
      ctx.lineTo(p, pad + inner);
      ctx.moveTo(pad, p);
      ctx.lineTo(pad + inner, p);
    }
    ctx.stroke();
  }

  for (let r = 0; r < MAZE_SIZE; r += 1) {
    for (let c = 0; c < MAZE_SIZE; c += 1) {
      const idx = r * MAZE_SIZE + c;
      const x = pad + c * cell;
      const y = pad + r * cell;
      const cheb = Math.max(Math.abs(r - pr), Math.abs(c - pc));
      const inFogVision = cheb <= MAZE_VISION_RADIUS;
      const visible = fullReveal || inFogVision;

      const visitStep = state.visitedStep[idx];
      const age = visitStep >= 0 ? state.stepCount - visitStep : Infinity;
      const hasTrail = age >= 0 && age <= MAZE_TRAIL_MAX_AGE;

      if (inFogVision) {
        ctx.fillStyle = cheb === 0 ? '#27467B' : cheb === 1 ? '#1C325C' : '#142447';
        ctx.fillRect(x, y, cell + 0.4, cell + 0.4);
      } else if (fullReveal) {
        ctx.fillStyle = '#122244';
        ctx.fillRect(x, y, cell + 0.4, cell + 0.4);
      } else if (hasTrail) {
        const t = 1 - age / (MAZE_TRAIL_MAX_AGE + 1);
        ctx.fillStyle = `rgba(17, 45, 78, ${(0.32 + t * 0.48).toFixed(2)})`;
        ctx.fillRect(x, y, cell + 0.4, cell + 0.4);
      }

      if (hasTrail && idx !== state.playerIdx) {
        const t = Math.max(0.14, 1 - age / MAZE_TRAIL_MAX_AGE);
        ctx.fillStyle = `rgba(45, 212, 191, ${(t * 0.92).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(x + cell / 2, y + cell / 2, Math.max(1.2, cell * 0.26 * t), 0, Math.PI * 2);
        ctx.fill();
      }

      const wh = wormholeByCell.get(idx);
      if (wh && (visible || visitStep >= 0)) {
        ctx.strokeStyle = wh.colorHex;
        ctx.lineWidth = detailed ? 2 : 1.3;
        ctx.beginPath();
        ctx.arc(x + cell / 2, y + cell / 2, Math.max(2, cell * 0.34), 0, Math.PI * 2);
        ctx.stroke();
      }

      const item = itemByCell.get(idx);
      if (item && !consumedSet.has(idx) && visible) {
        ctx.fillStyle =
          item.kind === 'path_reveal'
            ? '#FBBF24'
            : item.kind === 'light_reveal'
              ? '#38BDF8'
              : '#E879F9';
        const cx = x + cell / 2;
        const cy = y + cell / 2;
        const rad = Math.max(2.1, cell * 0.32);
        ctx.beginPath();
        ctx.moveTo(cx, cy - rad);
        ctx.lineTo(cx + rad, cy);
        ctx.lineTo(cx, cy + rad);
        ctx.lineTo(cx - rad, cy);
        ctx.closePath();
        ctx.fill();
      }

      if (idx === maze.exitIdx) {
        ctx.fillStyle = visible ? '#22C55E' : 'rgba(34, 197, 94, 0.6)';
        ctx.beginPath();
        ctx.arc(x + cell / 2, y + cell / 2, visible ? cell * 0.44 : cell * 0.34, 0, Math.PI * 2);
        ctx.fill();
        if (detailed) {
          ctx.strokeStyle = '#BBF7D0';
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }
      }

      if (visible) {
        const mask = maze.openMask[idx];
        ctx.strokeStyle = '#7DD3FC';
        ctx.lineWidth = detailed ? 2.2 : 1.2;
        ctx.beginPath();
        if ((mask & DIR_N) === 0) {
          ctx.moveTo(x, y);
          ctx.lineTo(x + cell, y);
        }
        if ((mask & DIR_E) === 0) {
          ctx.moveTo(x + cell, y);
          ctx.lineTo(x + cell, y + cell);
        }
        if ((mask & DIR_S) === 0) {
          ctx.moveTo(x, y + cell);
          ctx.lineTo(x + cell, y + cell);
        }
        if ((mask & DIR_W) === 0) {
          ctx.moveTo(x, y);
          ctx.lineTo(x, y + cell);
        }
        ctx.stroke();
      }

      if (flagSet.has(idx)) {
        ctx.fillStyle = '#F43F8E';
        ctx.beginPath();
        ctx.arc(x + cell / 2, y + cell / 2, Math.max(2.2, cell * 0.36), 0, Math.PI * 2);
        ctx.fill();
        if (detailed) {
          ctx.strokeStyle = '#FBCFE8';
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }
      }
    }
  }

  // Highlight true shortest path when [D] item is active
  if (highlightPath.length > 1) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(74, 222, 128, 0.45)';
    ctx.lineWidth = detailed ? 6.5 : 3.4;
    ctx.beginPath();
    highlightPath.forEach((cellIdx, i) => {
      const r = Math.floor(cellIdx / MAZE_SIZE);
      const c = cellIdx % MAZE_SIZE;
      const hx = pad + (c + 0.5) * cell;
      const hy = pad + (r + 0.5) * cell;
      if (i === 0) ctx.moveTo(hx, hy);
      else ctx.lineTo(hx, hy);
    });
    ctx.stroke();

    ctx.strokeStyle = '#FBBF24';
    ctx.lineWidth = detailed ? 2.8 : 1.6;
    ctx.stroke();
    ctx.restore();
  }

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.32)';
  ctx.lineWidth = detailed ? 1.5 : 1;
  ctx.strokeRect(pad, pad, inner, inner);

  // Nearby opponents
  for (const a of actors) {
    if (a.playerId === myPlayerId || a.status === 'spectating') continue;
    const cellIdx = a.cellIdx ?? maze.startIdx;
    const ar = Math.floor(cellIdx / MAZE_SIZE);
    const ac = cellIdx % MAZE_SIZE;
    if (Math.max(Math.abs(ar - pr), Math.abs(ac - pc)) > MAZE_VISION_RADIUS + 1) continue;
    const ax = pad + (ac + 0.5) * cell;
    const ay = pad + (ar + 0.5) * cell;
    const av = AVATAR_OPTIONS[a.avatarId] ?? AVATAR_OPTIONS[0];
    ctx.fillStyle = av.ring;
    ctx.beginPath();
    ctx.arc(ax, ay, detailed ? 5.2 : 2.7, 0, Math.PI * 2);
    ctx.fill();
    if (detailed) {
      ctx.strokeStyle = '#060C1A';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.font = '700 10px ui-sans-serif, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = '#E2E8F0';
      ctx.fillText(a.name.slice(0, 10), ax, ay - 7);
    }
  }

  // Player Position + Vision Cone + Directional Compass Needle (Kim chỉ hướng)
  const px = pad + (pc + 0.5) * cell;
  const py = pad + (pr + 0.5) * cell;
  const dirX = Math.sin(facingYaw);
  const dirY = Math.cos(facingYaw);
  const needleAngle = Math.atan2(dirY, dirX);

  ctx.fillStyle = 'rgba(251, 191, 36, 0.24)';
  ctx.beginPath();
  ctx.moveTo(px, py);
  ctx.arc(px, py, cell * 2.55, needleAngle - 0.52, needleAngle + 0.52);
  ctx.closePath();
  ctx.fill();

  const tipDist = cell * (detailed ? 2.1 : 1.9);
  const perpX = -dirY;
  const perpY = dirX;
  const wing = detailed ? 4.2 : 2.4;
  ctx.fillStyle = '#EF4444';
  ctx.beginPath();
  ctx.moveTo(px + dirX * tipDist, py + dirY * tipDist);
  ctx.lineTo(px + perpX * wing, py + perpY * wing);
  ctx.lineTo(px - dirX * wing, py - dirY * wing);
  ctx.lineTo(px - perpX * wing, py - perpY * wing);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#FBBF24';
  ctx.beginPath();
  ctx.arc(px, py, detailed ? 5.2 : 3.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#FEF3C7';
  ctx.lineWidth = detailed ? 1.8 : 1.1;
  ctx.stroke();

  // Cardinal Labels (Bắc / Đông / Nam / Tây)
  ctx.font = detailed
    ? '800 12px ui-sans-serif, system-ui, sans-serif'
    : '800 10px ui-sans-serif, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const offset = detailed ? 14 : 8;
  const labels = [
    { txt: detailed ? 'Bắc (B)' : 'B', x: size / 2, y: offset, active: dirIdx === 0 },
    { txt: detailed ? 'Đ' : 'Đ', x: size - offset, y: size / 2, active: dirIdx === 1 },
    { txt: detailed ? 'Nam (N)' : 'N', x: size / 2, y: size - offset, active: dirIdx === 2 },
    { txt: detailed ? 'T' : 'T', x: offset, y: size / 2, active: dirIdx === 3 },
  ];
  for (const lb of labels) {
    ctx.fillStyle = lb.active ? '#FBBF24' : '#94A3B8';
    ctx.fillText(lb.txt, lb.x, lb.y);
  }

  ctx.restore();
}

type ActiveChallenge =
  | {
      kind: 'wormhole';
      cellIdx: number;
      targetIdx: number;
      label: string;
      colorHex: string;
      step: 'choose' | 'math';
      a: number;
      b: number;
      endsAt: number;
    }
  | {
      kind: 'item';
      itemKind: MazeItemKind;
      cellIdx: number;
      a: number;
      b: number;
      endsAt: number;
    };

export const FogMaze3DGame = memo(function FogMaze3DGame({
  seed,
  snapshotKey,
  disabled = false,
  myPlayerId = '',
  roomEntries = [],
  onMetrics,
  onFinish,
  onToast,
}: GameComponentProps) {
  const maze = useMemo(() => generateFogMaze(seed), [seed]);
  const wormholeByCell = useMemo(
    () => new Map(maze.wormholes.map((w) => [w.cellIdx, w])),
    [maze.wormholes],
  );
  const itemByCell = useMemo(
    () => new Map(maze.items.map((it) => [it.cellIdx, it])),
    [maze.items],
  );

  const [state, setState] = useState<FogMazeSnapshot>(() => {
    const saved = loadRoundSnapshot<Partial<FogMazeSnapshot>>(snapshotKey);
    if (
      saved &&
      typeof saved.playerIdx === 'number' &&
      saved.playerIdx >= 0 &&
      saved.playerIdx < MAZE_TOTAL_CELLS &&
      Array.isArray(saved.visitedStep) &&
      saved.visitedStep.length === MAZE_TOTAL_CELLS &&
      typeof saved.stepCount === 'number'
    ) {
      return {
        playerIdx: saved.playerIdx,
        stepCount: Math.max(0, Math.floor(saved.stepCount)),
        visitedStep: saved.visitedStep.map((v) => (typeof v === 'number' ? v : -1)),
        flags: Array.isArray(saved.flags)
          ? saved.flags
              .filter((f): f is number => Number.isInteger(f) && f >= 0 && f < MAZE_TOTAL_CELLS)
              .slice(0, MAZE_MAX_FLAGS)
          : [],
        itemPathCount: Math.max(0, Math.floor(saved.itemPathCount ?? 0)),
        itemLightCount: Math.max(0, Math.floor(saved.itemLightCount ?? 0)),
        itemStunCount: Math.max(0, Math.floor(saved.itemStunCount ?? 0)),
        consumedItems: Array.isArray(saved.consumedItems)
          ? saved.consumedItems.filter(
              (c): c is number => Number.isInteger(c) && c >= 0 && c < MAZE_TOTAL_CELLS,
            )
          : [],
      };
    }
    const initVisited = new Array<number>(MAZE_TOTAL_CELLS).fill(-1);
    initVisited[maze.startIdx] = 0;
    return {
      playerIdx: maze.startIdx,
      stepCount: 0,
      visitedStep: initVisited,
      flags: [],
      itemPathCount: 0,
      itemLightCount: 0,
      itemStunCount: 0,
      consumedItems: [],
    };
  });

  const [facingYaw, setFacingYaw] = useState<number>(() =>
    getInitialFacingYaw(maze.openMask, maze.startIdx),
  );
  const [cameraPreset, setCameraPreset] = useState<Maze3DCameraPreset>('angled');
  const [cameraYaw, setCameraYaw] = useState<number>(0); // 0 = Camera looks North (Screen Up = North)
  const [expandedView, setExpandedView] = useState(false);
  const [minimapExpanded, setMinimapExpanded] = useState(false);
  const [dockExpanded, setDockExpanded] = useState(true);
  const [pathRevealEndsAt, setPathRevealEndsAt] = useState<number | null>(null);
  const [lightRevealEndsAt, setLightRevealEndsAt] = useState<number | null>(null);
  const [stunnedEndsAt, setStunnedEndsAt] = useState<number | null>(null);
  const [stunnedByName, setStunnedByName] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [activeChallenge, setActiveChallenge] = useState<ActiveChallenge | null>(null);
  const [challengeInput, setChallengeInput] = useState('');
  const [actors, setActors] = useState<Maze3DActorState[]>(() =>
    roomEntries.map((e) => ({
      playerId: e.playerId,
      name: e.name,
      avatarId: e.avatarId,
      cellIdx: e.mazeCellIdx ?? maze.startIdx,
      facing: e.mazeFacing ?? 0,
      stepCount: e.moves,
      status: e.status,
    })),
  );

  const mountRef = useRef<HTMLDivElement | null>(null);
  const minimapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const expandedMinimapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const challengeInputRef = useRef<HTMLInputElement | null>(null);
  const engineRef = useRef<Maze3DEngineHandle | null>(null);
  const finishedRef = useRef(false);
  const lastReportedDistRef = useRef<number>(maze.distToExit[state.playerIdx]);
  const holdDelayRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const skipWormholeCellRef = useRef<number | null>(state.playerIdx);
  const bypassedWormholeRef = useRef<number | null>(null);
  const prevPlayerCellRef = useRef<number>(state.playerIdx);

  const stateRef = useRef(state);
  stateRef.current = state;
  const facingYawRef = useRef(facingYaw);
  facingYawRef.current = facingYaw;
  const cameraPresetRef = useRef(cameraPreset);
  cameraPresetRef.current = cameraPreset;
  const cameraYawRef = useRef(cameraYaw);
  cameraYawRef.current = cameraYaw;
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;
  const activeChallengeRef = useRef(activeChallenge);
  activeChallengeRef.current = activeChallenge;
  const stunnedEndsAtRef = useRef(stunnedEndsAt);
  stunnedEndsAtRef.current = stunnedEndsAt;

  const dirIdx = yawToDirIndex(facingYaw);
  const currentCardinal = CARDINALS[dirIdx];

  const myEntry = useMemo(
    () => roomEntries.find((e) => e.playerId === myPlayerId) ?? null,
    [roomEntries, myPlayerId],
  );
  const myName = myEntry?.name ?? 'Bạn';
  const myAvatarId = myEntry?.avatarId ?? 0;

  const currentDist = Math.max(0, maze.distToExit[state.playerIdx]);
  const isFlagAtPlayer = state.flags.includes(state.playerIdx);
  const isPathRevealActive = pathRevealEndsAt !== null && nowMs < pathRevealEndsAt;
  const isLightRevealActive = lightRevealEndsAt !== null && nowMs < lightRevealEndsAt;
  const isSelfStunned = stunnedEndsAt !== null && nowMs < stunnedEndsAt;
  const fullReveal = isPathRevealActive || isLightRevealActive;
  const highlightPath = useMemo(() => {
    if (!isPathRevealActive) return [];
    return computeShortestPath(maze.openMask, state.playerIdx, maze.exitIdx);
  }, [isPathRevealActive, maze.exitIdx, maze.openMask, state.playerIdx]);

  const { activeRacersCount, nearbyCount } = useMemo(() => {
    const pr = Math.floor(state.playerIdx / MAZE_SIZE);
    const pc = state.playerIdx % MAZE_SIZE;
    let active = 0;
    let nearby = 0;
    for (const a of actors) {
      if (a.status === 'spectating') continue;
      active += 1;
      if (a.playerId === myPlayerId) continue;
      const cell = a.cellIdx ?? maze.startIdx;
      const ar = Math.floor(cell / MAZE_SIZE);
      const ac = cell % MAZE_SIZE;
      if (Math.max(Math.abs(ar - pr), Math.abs(ac - pc)) <= 3) {
        nearby += 1;
      }
    }
    return { activeRacersCount: Math.max(1, active), nearbyCount: nearby };
  }, [actors, maze.startIdx, myPlayerId, state.playerIdx]);

  // Save snapshot (debounced so rapid walking stays 60fps smooth)
  useEffect(() => {
    const timer = setTimeout(() => {
      saveRoundSnapshot(snapshotKey, stateRef.current);
    }, 350);
    return () => clearTimeout(timer);
  }, [snapshotKey, state]);

  useEffect(() => {
    return () => {
      saveRoundSnapshot(snapshotKey, stateRef.current);
    };
  }, [snapshotKey]);

  // Report metrics, emit real-time 3D position to server, and check win (hide % completion from UI)
  useEffect(() => {
    const won = state.playerIdx === maze.exitIdx;
    const progress = won ? 100 : 0;
    const distDelta = Math.abs(currentDist - lastReportedDistRef.current);
    const urgent = won || distDelta >= 2 || state.stepCount <= 1;
    if (urgent) {
      lastReportedDistRef.current = currentDist;
    }

    const detail = `${state.stepCount} bước`;

    onMetrics({
      progress,
      moves: state.stepCount,
      hudLabel: `Đã đi: ${state.stepCount} bước`,
      extra: {
        bfsDist: currentDist,
        progressDetail: detail,
        urgent,
      },
    });

    if (!won) {
      const socket = getSocket();
      if (socket.connected) {
        socket.emit('maze3d:move', {
          cellIdx: state.playerIdx,
          facing: facingYaw,
          stepCount: state.stepCount,
          bfsDist: currentDist,
          progress,
          progressDetail: detail,
        });
      }
    }

    if (won && !finishedRef.current) {
      finishedRef.current = true;
      saveRoundResultSnapshot(snapshotKey, state);
      sound.playFinish();
      onFinish({
        gameType: 'fogmaze3d',
        seed,
        moves: state.stepCount,
        completedUnits: 1,
        digest: computeDigest(['fogmaze3d', seed, state.stepCount, state.flags.length]),
      });
    }
  }, [
    currentDist,
    facingYaw,
    maze.exitIdx,
    maze.shortestPathLen,
    onFinish,
    onMetrics,
    seed,
    snapshotKey,
    state,
  ]);

  // Sync actor list from roomEntries & live maze3d:actors socket stream
  useEffect(() => {
    setActors((prev) => {
      if (roomEntries.length === 0) return prev;
      const prevMap = new Map(prev.map((a) => [a.playerId, a]));
      return roomEntries.map((e) => {
        const existing = prevMap.get(e.playerId);
        return {
          playerId: e.playerId,
          name: e.name,
          avatarId: e.avatarId,
          cellIdx: e.mazeCellIdx ?? existing?.cellIdx ?? maze.startIdx,
          facing: e.mazeFacing ?? existing?.facing ?? 0,
          stepCount: e.moves,
          status: e.status,
        };
      });
    });
  }, [maze.startIdx, roomEntries]);

  const stopHoldMovement = useCallback(() => {
    if (holdDelayRef.current) {
      clearTimeout(holdDelayRef.current);
      holdDelayRef.current = null;
    }
    if (holdTimerRef.current) {
      clearInterval(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  }, []);

  const startHoldMovement = useCallback(
    (fn: () => void) => {
      stopHoldMovement();
      fn();
      holdDelayRef.current = setTimeout(() => {
        holdDelayRef.current = null;
        fn();
        holdTimerRef.current = setInterval(fn, 175);
      }, 260);
    },
    [stopHoldMovement],
  );

  useEffect(() => {
    const socket = getSocket();
    const handleActors = (payload: { actors?: Maze3DActorState[] }) => {
      if (!Array.isArray(payload?.actors)) return;
      setActors(payload.actors);
      const me = payload.actors.find((a) => a.playerId === myPlayerId);
      if (me && typeof me.stunRemainingMs === 'number') {
        if (me.stunRemainingMs > 0) {
          setStunnedEndsAt(Date.now() + me.stunRemainingMs);
        } else if (stunnedEndsAtRef.current !== null) {
          setStunnedEndsAt(null);
          setStunnedByName(null);
        }
      }
    };
    const handleStunned = (payload: {
      byPlayerId?: string;
      byName?: string;
      targetIds?: string[];
      targetNames?: string[];
      durationMs?: number;
    }) => {
      const targetIds = Array.isArray(payload?.targetIds) ? payload.targetIds : [];
      const dur = Math.max(500, Number(payload?.durationMs) || 3000);
      if (myPlayerId && targetIds.includes(myPlayerId)) {
        stopHoldMovement();
        sound.playError();
        setStunnedEndsAt(Date.now() + dur);
        setStunnedByName(payload.byName || 'Đối thủ');
        onToast?.(`⚡ Bạn bị ${payload.byName || 'đối thủ'} làm choáng 3 giây!`, 'error');
      } else if (myPlayerId && payload?.byPlayerId === myPlayerId && targetIds.length > 0) {
        const names = Array.isArray(payload?.targetNames) ? payload.targetNames.join(', ') : '';
        onToast?.(
          names
            ? `⚡ Đã làm choáng ${names} trong 3 giây!`
            : `⚡ Đã làm choáng ${targetIds.length} đối thủ trên màn hình (3s)!`,
          'success',
        );
      }
    };
    socket.on('maze3d:actors', handleActors);
    socket.on('maze3d:stunned', handleStunned);
    return () => {
      socket.off('maze3d:actors', handleActors);
      socket.off('maze3d:stunned', handleStunned);
    };
  }, [myPlayerId, onToast, stopHoldMovement]);

  // Push local state updates to Three.js engine
  useEffect(() => {
    engineRef.current?.updateLocalState({
      playerIdx: state.playerIdx,
      facing: facingYaw,
      stepCount: state.stepCount,
      visitedStep: state.visitedStep,
      flags: state.flags,
      consumedItems: state.consumedItems ?? [],
      revealAll: fullReveal,
      highlightPath,
      cameraPreset,
      cameraYaw,
    });
  }, [cameraPreset, cameraYaw, facingYaw, fullReveal, highlightPath, state]);

  // Push multiplayer actor updates to Three.js engine
  useEffect(() => {
    engineRef.current?.updateActors(actors, myPlayerId);
  }, [actors, myPlayerId]);

  // Render Corner & Expanded Mini-map with N/E/S/W labels, Fog-of-war, Breadcrumbs, Flags, Wormholes, Items & Path
  useEffect(() => {
    const params = {
      maze,
      state,
      actors,
      myPlayerId,
      facingYaw,
      dirIdx,
      fullReveal,
      highlightPath,
    };
    if (minimapCanvasRef.current) {
      drawMazeMinimapCanvas(minimapCanvasRef.current, 168, false, params);
    }
    if (minimapExpanded && expandedMinimapCanvasRef.current) {
      drawMazeMinimapCanvas(expandedMinimapCanvasRef.current, 460, true, params);
    }
  }, [actors, dirIdx, facingYaw, fullReveal, highlightPath, maze, minimapExpanded, myPlayerId, state]);

  const tryStepCardinal = useCallback(
    (dr: number, dc: number) => {
      if (disabledRef.current || finishedRef.current || activeChallengeRef.current) return;
      if (stunnedEndsAtRef.current !== null && Date.now() < stunnedEndsAtRef.current) return;
      const bit = dr === -1 ? DIR_N : dr === 1 ? DIR_S : dc === 1 ? DIR_E : DIR_W;
      const targetFacing =
        dr === -1 ? Math.PI : dr === 1 ? 0 : dc === 1 ? Math.PI / 2 : -Math.PI / 2;

      setFacingYaw(targetFacing);
      setState((prev) => {
        if (prev.playerIdx === maze.exitIdx) return prev;
        if ((maze.openMask[prev.playerIdx] & bit) === 0) {
          sound.playError();
          return prev;
        }
        const nr = Math.floor(prev.playerIdx / MAZE_SIZE) + dr;
        const nc = (prev.playerIdx % MAZE_SIZE) + dc;
        if (nr < 0 || nr >= MAZE_SIZE || nc < 0 || nc >= MAZE_SIZE) return prev;

        const nxt = nr * MAZE_SIZE + nc;
        const nextStep = prev.stepCount + 1;
        const nextVisited = prev.visitedStep.slice();
        nextVisited[nxt] = nextStep;
        sound.playSlide();
        return {
          ...prev,
          playerIdx: nxt,
          stepCount: nextStep,
          visitedStep: nextVisited,
        };
      });
    },
    [maze],
  );

  // Move relative to current 3rd-person camera angle (in steady 'angled'/'overhead' mode, Screen-Up moves straight away from camera!)
  const moveRelativeToView = useCallback(
    (forwardInput: number, rightInput: number) => {
      const effectiveYaw =
        cameraPresetRef.current === 'behind'
          ? facingYawRef.current + Math.PI
          : cameraYawRef.current;

      const fwdX = -Math.sin(effectiveYaw);
      const fwdZ = -Math.cos(effectiveYaw);
      const rightX = Math.cos(effectiveYaw);
      const rightZ = -Math.sin(effectiveYaw);

      const wx = fwdX * forwardInput + rightX * rightInput;
      const wz = fwdZ * forwardInput + rightZ * rightInput;

      if (Math.abs(wx) >= Math.abs(wz)) {
        tryStepCardinal(0, wx >= 0 ? 1 : -1);
      } else {
        tryStepCardinal(wz >= 0 ? 1 : -1, 0);
      }
    },
    [tryStepCardinal],
  );

  const rotateCamera90 = useCallback((dir: -1 | 1) => {
    sound.playClick();
    if (cameraPresetRef.current === 'behind') {
      setFacingYaw((prev) => prev + (dir === 1 ? Math.PI / 2 : -Math.PI / 2));
    } else {
      setCameraYaw((prev) => prev + (dir === 1 ? Math.PI / 2 : -Math.PI / 2));
    }
  }, []);

  const toggleFlagAt = useCallback(
    (cellIdx?: number) => {
      if (disabledRef.current || finishedRef.current) return;
      if (stunnedEndsAtRef.current !== null && Date.now() < stunnedEndsAtRef.current) return;
      const targetCell = cellIdx ?? stateRef.current.playerIdx;
      const alreadyHas = stateRef.current.flags.includes(targetCell);

      if (!alreadyHas && stateRef.current.flags.length >= MAZE_MAX_FLAGS) {
        sound.playError();
        onToast?.('Tối đa 3 cờ đánh dấu! Hãy gỡ 1 cờ cũ trước.', 'warning');
        return;
      }

      sound.playClick();
      setState((prev) => {
        const exists = prev.flags.includes(targetCell);
        if (exists) {
          return { ...prev, flags: prev.flags.filter((f) => f !== targetCell) };
        }
        if (prev.flags.length >= MAZE_MAX_FLAGS) return prev;
        return { ...prev, flags: [...prev.flags, targetCell] };
      });
    },
    [onToast],
  );

  const handleCellTapRef = useRef<(cellIdx: number) => void>(() => {});
  handleCellTapRef.current = (cellIdx: number) => {
    const cur = stateRef.current.playerIdx;
    if (cellIdx === cur) {
      toggleFlagAt(cur);
      return;
    }
    const pr = Math.floor(cur / MAZE_SIZE);
    const pc = cur % MAZE_SIZE;
    const tr = Math.floor(cellIdx / MAZE_SIZE);
    const tc = cellIdx % MAZE_SIZE;
    const dr = tr - pr;
    const dc = tc - pc;
    if (Math.abs(dr) + Math.abs(dc) === 1) {
      tryStepCardinal(dr, dc);
    } else if (Math.max(Math.abs(dr), Math.abs(dc)) <= 2) {
      if (Math.abs(dr) >= Math.abs(dc)) {
        tryStepCardinal(Math.sign(dr), 0);
      } else {
        tryStepCardinal(0, Math.sign(dc));
      }
    }
  };

  const handleSwipeStepRef = useRef<(fwd: number, right: number) => void>(() => {});
  handleSwipeStepRef.current = (fwd, right) => {
    moveRelativeToView(fwd, right);
  };

  // Mount isolated Three.js canvas once per maze seed
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const handle = mountMaze3DEngine(
      el,
      maze,
      {
        playerIdx: stateRef.current.playerIdx,
        facing: facingYawRef.current,
        stepCount: stateRef.current.stepCount,
        visitedStep: stateRef.current.visitedStep,
        flags: stateRef.current.flags,
        cameraPreset: cameraPresetRef.current,
        cameraYaw: cameraYawRef.current,
      },
      myPlayerId,
      myName,
      myAvatarId,
      {
        onCellTap: (cellIdx) => handleCellTapRef.current(cellIdx),
        onSwipeStep: (fwd, right) => handleSwipeStepRef.current(fwd, right),
      },
    );

    engineRef.current = handle;
    handle.updateActors(actors, myPlayerId);

    return () => {
      engineRef.current = null;
      handle.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maze, myPlayerId, myName, myAvatarId]);

  // Teleport helper for wormholes
  const teleportThroughWormhole = useCallback(
    (targetIdx: number, message: string) => {
      skipWormholeCellRef.current = targetIdx;
      bypassedWormholeRef.current = null;
      activeChallengeRef.current = null;
      setActiveChallenge(null);
      setChallengeInput('');
      sound.playSnap();
      onToast?.(message, 'info');
      setState((prev) => {
        const nextVisited = prev.visitedStep.slice();
        nextVisited[targetIdx] = prev.stepCount;
        return {
          ...prev,
          playerIdx: targetIdx,
          visitedStep: nextVisited,
        };
      });
    },
    [onToast],
  );

  // Detect landing on Wormholes or Item Pickups
  useEffect(() => {
    const cell = state.playerIdx;
    if (cell === prevPlayerCellRef.current) return;
    prevPlayerCellRef.current = cell;

    if (skipWormholeCellRef.current !== null && skipWormholeCellRef.current !== cell) {
      skipWormholeCellRef.current = null;
    }
    if (bypassedWormholeRef.current !== null && bypassedWormholeRef.current !== cell) {
      bypassedWormholeRef.current = null;
    }

    if (cell === maze.exitIdx) return;

    const wh = wormholeByCell.get(cell);
    if (
      wh &&
      skipWormholeCellRef.current !== cell &&
      bypassedWormholeRef.current !== cell
    ) {
      stopHoldMovement();
      sound.playClick();
      setChallengeInput('');
      setActiveChallenge({
        kind: 'wormhole',
        cellIdx: cell,
        targetIdx: wh.targetIdx,
        label: wh.label,
        colorHex: wh.colorHex,
        step: 'choose',
        a: randomInt(10, 99),
        b: randomInt(10, 99),
        endsAt: Date.now() + 10000,
      });
      return;
    }

    const item = itemByCell.get(cell);
    if (item && !(state.consumedItems ?? []).includes(cell)) {
      stopHoldMovement();
      sound.playClick();
      setChallengeInput('');
      const isThreeDigit = item.kind === 'path_reveal' || item.kind === 'stun_visible';
      setActiveChallenge({
        kind: 'item',
        itemKind: item.kind,
        cellIdx: cell,
        a: isThreeDigit ? randomInt(100, 999) : randomInt(10, 99),
        b: isThreeDigit ? randomInt(100, 999) : randomInt(10, 99),
        endsAt: Date.now() + 10000,
      });
    }
  }, [itemByCell, maze.exitIdx, state.consumedItems, state.playerIdx, stopHoldMovement, wormholeByCell]);

  // Live timer for active item boosts (5s / 15s), stun duration (3s), and math challenges (10s)
  const needsTimerTick =
    pathRevealEndsAt !== null ||
    lightRevealEndsAt !== null ||
    stunnedEndsAt !== null ||
    activeChallenge?.kind === 'item' ||
    (activeChallenge?.kind === 'wormhole' && activeChallenge.step === 'math');

  useEffect(() => {
    if (!needsTimerTick) return;
    setNowMs(Date.now());
    const id = setInterval(() => {
      const now = Date.now();
      setNowMs(now);

      if (pathRevealEndsAt !== null && now >= pathRevealEndsAt) {
        setPathRevealEndsAt(null);
        setMinimapExpanded(false);
        onToast?.('Hết 5 giây soi đường — bản đồ đã tắt.', 'info');
      }

      if (lightRevealEndsAt !== null && now >= lightRevealEndsAt) {
        setLightRevealEndsAt(null);
        onToast?.('Hết 15 giây soi sáng toàn bản đồ.', 'info');
      }

      if (stunnedEndsAt !== null && now >= stunnedEndsAt) {
        setStunnedEndsAt(null);
        setStunnedByName(null);
        onToast?.('Đã hết choáng — bạn có thể di chuyển lại!', 'info');
      }

      const currentChallenge = activeChallengeRef.current;
      if (
        currentChallenge?.kind === 'wormhole' &&
        currentChallenge.step === 'math' &&
        now >= currentChallenge.endsAt
      ) {
        sound.playError();
        teleportThroughWormhole(
          currentChallenge.targetIdx,
          'Hết 10 giây trả lời nhanh! Bạn bị phạt chui vào lỗ sâu!',
        );
      } else if (
        currentChallenge?.kind === 'item' &&
        now >= currentChallenge.endsAt
      ) {
        activeChallengeRef.current = null;
        setActiveChallenge(null);
        setChallengeInput('');
        sound.playError();
        setState((prev) => ({
          ...prev,
          consumedItems: prev.consumedItems?.includes(currentChallenge.cellIdx)
            ? prev.consumedItems
            : [...(prev.consumedItems ?? []), currentChallenge.cellIdx],
        }));
        onToast?.('Hết 10 giây tính toán! Đã bỏ qua vật phẩm.', 'warning');
      }
    }, 100);
    return () => clearInterval(id);
  }, [lightRevealEndsAt, needsTimerTick, onToast, pathRevealEndsAt, stunnedEndsAt, teleportThroughWormhole]);

  // Focus math input automatically when math step opens
  useEffect(() => {
    if (
      activeChallenge &&
      (activeChallenge.kind === 'item' || activeChallenge.step === 'math')
    ) {
      const t = setTimeout(() => challengeInputRef.current?.focus(), 40);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [activeChallenge]);

  const activatePathItem = useCallback(() => {
    if (disabledRef.current || finishedRef.current || activeChallengeRef.current) return;
    if (stunnedEndsAtRef.current !== null && Date.now() < stunnedEndsAtRef.current) return;
    if ((stateRef.current.itemPathCount ?? 0) <= 0) {
      sound.playError();
      onToast?.('Bạn chưa có vật phẩm Soi đường (D)!', 'warning');
      return;
    }
    sound.playFinish();
    setState((prev) => ({
      ...prev,
      itemPathCount: Math.max(0, (prev.itemPathCount ?? 0) - 1),
    }));
    setPathRevealEndsAt(Date.now() + 5000);
    setMinimapExpanded(true);
    onToast?.('Đã bật bản đồ soi đường đúng trong 5 giây!', 'success');
  }, [onToast]);

  const activateLightItem = useCallback(() => {
    if (disabledRef.current || finishedRef.current || activeChallengeRef.current) return;
    if (stunnedEndsAtRef.current !== null && Date.now() < stunnedEndsAtRef.current) return;
    if ((stateRef.current.itemLightCount ?? 0) <= 0) {
      sound.playError();
      onToast?.('Bạn chưa có vật phẩm Soi sáng (G)!', 'warning');
      return;
    }
    sound.playClick();
    setState((prev) => ({
      ...prev,
      itemLightCount: Math.max(0, (prev.itemLightCount ?? 0) - 1),
    }));
    setLightRevealEndsAt(Date.now() + 15000);
    onToast?.('Đã soi sáng toàn bộ bản đồ trong 15 giây!', 'success');
  }, [onToast]);

  const activateStunItem = useCallback(() => {
    if (disabledRef.current || finishedRef.current || activeChallengeRef.current) return;
    if (stunnedEndsAtRef.current !== null && Date.now() < stunnedEndsAtRef.current) return;
    if ((stateRef.current.itemStunCount ?? 0) <= 0) {
      sound.playError();
      onToast?.('Bạn chưa có vật phẩm Làm choáng (H)!', 'warning');
      return;
    }
    const targetIds = engineRef.current?.getVisibleOpponentIds() ?? [];
    if (targetIds.length === 0) {
      sound.playError();
      onToast?.('Không có đối thủ nào đang thấy trên màn hình!', 'warning');
      return;
    }
    const socket = getSocket();
    if (!socket.connected) {
      sound.playError();
      onToast?.('Chưa kết nối máy chủ để làm choáng đối thủ.', 'warning');
      return;
    }
    sound.playSnap();
    setState((prev) => ({
      ...prev,
      itemStunCount: Math.max(0, (prev.itemStunCount ?? 0) - 1),
    }));
    socket.emit('maze3d:stun', { targetIds });
  }, [onToast]);

  const submitChallengeAnswer = useCallback(() => {
    const ch = activeChallengeRef.current;
    if (!ch) return;
    const expected = ch.a + ch.b;
    const parsed = Number.parseInt(challengeInput.trim(), 10);
    const isCorrect = Number.isInteger(parsed) && parsed === expected;

    if (ch.kind === 'wormhole') {
      if (ch.step !== 'math') return;
      if (isCorrect) {
        sound.playClick();
        bypassedWormholeRef.current = ch.cellIdx;
        setActiveChallenge(null);
        setChallengeInput('');
        onToast?.('Trả lời đúng! Bạn đã đi qua lỗ sâu an toàn.', 'success');
      } else {
        sound.playError();
        teleportThroughWormhole(
          ch.targetIdx,
          `Sai rồi (${ch.a} + ${ch.b} = ${expected})! Bạn bị rơi vào lỗ sâu!`,
        );
      }
      return;
    }

    // Item pickup math check
    setState((prev) => {
      const nextConsumed = prev.consumedItems?.includes(ch.cellIdx)
        ? prev.consumedItems
        : [...(prev.consumedItems ?? []), ch.cellIdx];
      if (isCorrect) {
        return {
          ...prev,
          consumedItems: nextConsumed,
          itemPathCount:
            ch.itemKind === 'path_reveal' ? (prev.itemPathCount ?? 0) + 1 : prev.itemPathCount,
          itemLightCount:
            ch.itemKind === 'light_reveal' ? (prev.itemLightCount ?? 0) + 1 : prev.itemLightCount,
          itemStunCount:
            ch.itemKind === 'stun_visible' ? (prev.itemStunCount ?? 0) + 1 : prev.itemStunCount,
        };
      }
      return {
        ...prev,
        consumedItems: nextConsumed,
      };
    });

    activeChallengeRef.current = null;
    setActiveChallenge(null);
    setChallengeInput('');

    if (isCorrect) {
      sound.playFinish();
      onToast?.(
        ch.itemKind === 'path_reveal'
          ? 'Chính xác! Nhận vật phẩm Soi đường 5s — Nhấn D để dùng.'
          : ch.itemKind === 'light_reveal'
            ? 'Chính xác! Nhận vật phẩm Soi sáng 15s — Nhấn G để dùng.'
            : 'Chính xác! Nhận vật phẩm Làm choáng 3s — Nhấn H để dùng.',
        'success',
      );
    } else {
      sound.playError();
      onToast?.(
        `Sai rồi (${ch.a} + ${ch.b} = ${expected})! Không mở được vật phẩm.`,
        'error',
      );
    }
  }, [challengeInput, onToast, teleportThroughWormhole]);

  // Keyboard navigation (Arrow keys move; D/G/H dedicated to items; Q/E rotate; M minimap; F flag)
  useEffect(() => {
    const heldOrder: string[] = [];
    const heldFns = new Map<string, () => void>();

    const removeHeldKey = (k: string) => {
      const idx = heldOrder.indexOf(k);
      if (idx !== -1) heldOrder.splice(idx, 1);
      heldFns.delete(k);
    };

    const clearAllHeld = () => {
      heldOrder.length = 0;
      heldFns.clear();
      stopHoldMovement();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (disabledRef.current || finishedRef.current) return;
      if (activeChallengeRef.current) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      const k = e.key.toLowerCase();
      if (k === 'escape') {
        if (minimapExpanded) {
          setMinimapExpanded(false);
          return;
        }
        if (expandedView) {
          setExpandedView(false);
          return;
        }
      }
      if (k === 'm' && !e.repeat) {
        e.preventDefault();
        sound.playClick();
        setMinimapExpanded((v) => !v);
        return;
      }
      if (stunnedEndsAtRef.current !== null && Date.now() < stunnedEndsAtRef.current) {
        return;
      }
      if (k === 'd' && !e.repeat) {
        e.preventDefault();
        activatePathItem();
        return;
      }
      if (k === 'g' && !e.repeat) {
        e.preventDefault();
        activateLightItem();
        return;
      }
      if (k === 'h' && !e.repeat) {
        e.preventDefault();
        activateStunItem();
        return;
      }
      if (k === 'arrowup') {
        e.preventDefault();
        if (!e.repeat && !heldFns.has(k)) {
          const fn = () => moveRelativeToView(1, 0);
          heldOrder.push(k);
          heldFns.set(k, fn);
          startHoldMovement(fn);
        }
      } else if (k === 'arrowdown') {
        e.preventDefault();
        if (!e.repeat && !heldFns.has(k)) {
          const fn = () => moveRelativeToView(-1, 0);
          heldOrder.push(k);
          heldFns.set(k, fn);
          startHoldMovement(fn);
        }
      } else if (k === 'arrowleft') {
        e.preventDefault();
        if (cameraPresetRef.current === 'behind') {
          if (!e.repeat) rotateCamera90(1);
        } else if (!e.repeat && !heldFns.has(k)) {
          const fn = () => moveRelativeToView(0, -1);
          heldOrder.push(k);
          heldFns.set(k, fn);
          startHoldMovement(fn);
        }
      } else if (k === 'arrowright') {
        e.preventDefault();
        if (cameraPresetRef.current === 'behind') {
          if (!e.repeat) rotateCamera90(-1);
        } else if (!e.repeat && !heldFns.has(k)) {
          const fn = () => moveRelativeToView(0, 1);
          heldOrder.push(k);
          heldFns.set(k, fn);
          startHoldMovement(fn);
        }
      } else if (k === 'q') {
        e.preventDefault();
        if (!e.repeat) rotateCamera90(1);
      } else if (k === 'e') {
        e.preventDefault();
        if (!e.repeat) rotateCamera90(-1);
      } else if (k === 'f' || e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) toggleFlagAt();
      } else if (k === 'v') {
        e.preventDefault();
        setCameraPreset((p) => (p === 'angled' ? 'behind' : p === 'behind' ? 'overhead' : 'angled'));
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (!heldFns.has(k)) return;
      const wasActive = heldOrder[heldOrder.length - 1] === k;
      removeHeldKey(k);
      if (heldOrder.length === 0) {
        stopHoldMovement();
      } else if (wasActive) {
        const prevKey = heldOrder[heldOrder.length - 1];
        const prevFn = heldFns.get(prevKey);
        if (prevFn) startHoldMovement(prevFn);
        else stopHoldMovement();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearAllHeld);
    return () => {
      clearAllHeld();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearAllHeld);
    };
  }, [
    activateLightItem,
    activatePathItem,
    activateStunItem,
    expandedView,
    minimapExpanded,
    moveRelativeToView,
    rotateCamera90,
    startHoldMovement,
    stopHoldMovement,
    toggleFlagAt,
  ]);

  const startHoldPad = (fwd: number, right: number) => {
    startHoldMovement(() => moveRelativeToView(fwd, right));
  };

  const stopHoldPad = () => {
    stopHoldMovement();
  };

  const myAvatar = AVATAR_OPTIONS[myAvatarId] ?? AVATAR_OPTIONS[0];
  const cycleCameraPreset = () => {
    sound.playClick();
    setCameraPreset((p) => (p === 'angled' ? 'behind' : p === 'behind' ? 'overhead' : 'angled'));
  };

  return (
    <div
      className={
        expandedView
          ? 'fixed inset-0 z-40 bg-[#050A16] p-2 sm:p-3 flex flex-col gap-2 select-none'
          : 'w-full flex flex-col gap-2.5 select-none'
      }
    >
      {/* Top Info & Compass Strip */}
      <div className="w-full rounded-2xl bg-[#101B36] border border-slate-400/20 px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="text-base" aria-hidden="true">
            {myAvatar.emoji}
          </span>
          <Compass className="w-4 h-4 text-[#FBBF24] shrink-0" />
          <span className="font-bold text-white">
            Hướng:{' '}
            <span className="text-[#FBBF24]">
              {currentCardinal.full} ({currentCardinal.short})
            </span>
          </span>
          <span className="hidden md:inline text-slate-500">·</span>
          <span className="hidden md:inline font-semibold text-slate-300 truncate">
            Đích: <strong className="text-[#4ADE80]">{maze.exitDirectionLabel}</strong>
          </span>
        </div>

        <div className="flex items-center gap-2.5 sm:gap-3 font-mono tabular-nums shrink-0">
          <span className="inline-flex items-center gap-1 text-[#38BDF8] font-bold">
            <Users className="w-3.5 h-3.5" />
            {activeRacersCount} cùng map
            {nearbyCount > 0 ? ` (${nearbyCount} gần)` : ''}
          </span>
          <span className="text-slate-500">·</span>
          <span className="text-[#F43F8E] font-bold">
            Cờ: {state.flags.length}/{MAZE_MAX_FLAGS}
          </span>
          <span className="text-slate-500">·</span>
          <span className="text-[#2DD4BF] font-bold">Bước: {state.stepCount}</span>

          <button
            type="button"
            onClick={() => {
              sound.playClick();
              setExpandedView((v) => !v);
            }}
            className="min-h-[34px] px-2.5 rounded-xl bg-[#18274B] hover:bg-[#223564] border border-slate-400/25 text-slate-100 font-sans text-xs font-bold inline-flex items-center gap-1.5 transition-colors ml-1"
            title={expandedView ? 'Thu nhỏ màn hình' : 'Phóng to toàn màn hình'}
          >
            {expandedView ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{expandedView ? 'Thu nhỏ' : 'Phóng to'}</span>
          </button>
        </div>
      </div>

      {/* Main Large Third-Person 3D Viewport + Corner Minimap */}
      <div
        className={
          expandedView
            ? 'w-full flex-1 min-h-0 rounded-2xl border border-slate-400/25 bg-[#050A16] shadow-2xl overflow-hidden relative'
            : 'w-full h-[62vh] min-h-[420px] sm:h-[68vh] sm:min-h-[490px] rounded-2xl border border-slate-400/25 bg-[#050A16] shadow-2xl overflow-hidden relative'
        }
      >
        <div
          ref={mountRef}
          className="w-full h-full"
          aria-label="Mê cung 3D góc nhìn thứ 3"
        />

        {/* CS:GO-style Horizontal Sliding Compass Bar */}
        <CSGOCompassBar
          targetYaw={facingYaw}
          exitAzimuthDeg={getExitCornerAzimuth(maze.exitDirectionLabel)}
        />

        {/* Top-Right Corner Mini-map (Clickable to expand) */}
        <button
          type="button"
          onClick={() => {
            sound.playClick();
            setMinimapExpanded(true);
          }}
          className="absolute top-3 right-3 rounded-2xl bg-[#070E1F]/94 hover:bg-[#0D1833] border border-slate-400/35 hover:border-[#38BDF8]/60 p-1.5 shadow-xl flex flex-col items-center transition-colors cursor-pointer group"
          title="Mở to mini-map để xem kỹ (Phím M)"
          aria-label="Mở to mini-map"
        >
          <canvas
            ref={minimapCanvasRef}
            className="w-[144px] h-[144px] sm:w-[168px] sm:h-[168px] rounded-xl block"
          />
          <div className="mt-1 flex items-center justify-between w-full px-1 text-[10px] font-semibold text-slate-300">
            <span className="text-[#FBBF24]">▲ Kim chỉ hướng</span>
            <span className="inline-flex items-center gap-1 text-[#38BDF8] group-hover:text-white transition-colors">
              <ZoomIn className="w-3 h-3" />
              <span>Mở to</span>
            </span>
          </div>
        </button>

        {/* Stunned Banner Overlay (non-blur over WebGL) */}
        {isSelfStunned && stunnedEndsAt !== null && (
          <div className="pointer-events-none absolute bottom-12 left-1/2 -translate-x-1/2 z-20 px-4 py-2 rounded-xl bg-[#4A044E]/95 border border-[#E879F9] shadow-2xl flex items-center gap-2 text-white">
            <Zap className="w-4 h-4 text-[#FACC15] animate-pulse shrink-0" />
            <span className="text-xs sm:text-sm font-extrabold whitespace-nowrap">
              {stunnedByName ? `${stunnedByName} làm choáng bạn!` : 'Bạn đang bị choáng!'}{' '}
              <span className="font-mono text-[#FACC15] tabular-nums">
                {Math.max(0, (stunnedEndsAt - nowMs) / 1000).toFixed(1)}s
              </span>
            </span>
          </div>
        )}

        {/* Bottom-left subtle control hint */}
        <div className="pointer-events-none hidden sm:block absolute bottom-3 left-3 px-2.5 py-1 rounded-lg bg-[#070E1F]/90 border border-slate-400/20 text-[11px] text-slate-300">
          {cameraPreset === 'behind'
            ? '↑ Tiến · ↓ Lùi · ←/→ Xoay 90° · D Soi đường · G Soi sáng · H Choáng 3s · M Bản đồ · F Cờ'
            : 'Mũi tên (↑↓←→) đi · Q/E xoay · D Soi đường · G Soi sáng · H Choáng 3s · M Bản đồ · F Cờ'}
        </div>
      </div>

      {/* Expanded High-Resolution Minimap Modal */}
      {minimapExpanded && (
        <div
          className="fixed inset-0 z-50 bg-[#050A16]/90 flex items-center justify-center p-3 sm:p-5"
          onClick={() => {
            sound.playClick();
            setMinimapExpanded(false);
          }}
        >
          <div
            className="w-full max-w-[540px] rounded-2xl bg-[#0B152C] border border-slate-400/35 p-3 sm:p-4 shadow-2xl flex flex-col gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <Compass className="w-4 h-4 text-[#FBBF24]" />
                <h3 className="text-sm sm:text-base font-bold text-white">
                  Bản đồ mê cung 25×25
                </h3>
                <span className="text-xs font-mono text-[#4ADE80]">
                  ({maze.exitDirectionLabel})
                </span>
                {isPathRevealActive && pathRevealEndsAt !== null && (
                  <span className="px-2 py-0.5 rounded-lg bg-[#22C55E]/20 border border-[#22C55E]/50 text-[#4ADE80] font-mono text-xs font-bold tabular-nums">
                    Soi đường {Math.max(0, (pathRevealEndsAt - nowMs) / 1000).toFixed(1)}s
                  </span>
                )}
                {!isPathRevealActive && isLightRevealActive && lightRevealEndsAt !== null && (
                  <span className="px-2 py-0.5 rounded-lg bg-[#38BDF8]/20 border border-[#38BDF8]/50 text-[#38BDF8] font-mono text-xs font-bold tabular-nums">
                    Soi sáng {Math.ceil(Math.max(0, lightRevealEndsAt - nowMs) / 1000)}s
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  sound.playClick();
                  setMinimapExpanded(false);
                }}
                className="min-h-[36px] px-2.5 rounded-xl bg-[#18274B] hover:bg-[#223564] border border-slate-400/25 text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
              >
                <X className="w-4 h-4" />
                <span>Đóng (M)</span>
              </button>
            </div>

            <div className="w-full flex justify-center">
              <canvas
                ref={expandedMinimapCanvasRef}
                className="w-[min(86vw,460px)] h-[min(86vw,460px)] rounded-xl border border-slate-400/25 block"
                aria-label="Bản đồ mê cung phóng to"
              />
            </div>

            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[11px] text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#FBBF24] inline-block" />
                <span>Bạn & kim hướng</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#22C55E] inline-block" />
                <span>Cổng đích</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#A855F7] inline-block" />
                <span>Lỗ sâu</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#38BDF8] inline-block" />
                <span>Soi đường/sáng</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#E879F9] inline-block" />
                <span>Choáng (H)</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#F43F8E] inline-block" />
                <span>Cờ</span>
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Wormhole Choice & Quick Math / Item Unlock Modal */}
      {activeChallenge && (
        <div className="fixed inset-0 z-50 bg-[#050A16]/90 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#0F1B36] border border-slate-400/35 p-5 shadow-2xl flex flex-col gap-4">
            {activeChallenge.kind === 'wormhole' ? (
              activeChallenge.step === 'choose' ? (
                <>
                  <div className="flex items-center gap-2.5">
                    <Orbit className="w-5 h-5 shrink-0" style={{ color: activeChallenge.colorHex }} />
                    <div>
                      <h3 className="text-base font-bold text-white">
                        Gặp {activeChallenge.label}!
                      </h3>
                      <p className="text-xs text-slate-300 mt-0.5">
                        Bạn muốn chui vào lỗ sâu để dịch chuyển sang đầu bên kia hay trả lời nhanh để đi qua?
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        teleportThroughWormhole(
                          activeChallenge.targetIdx,
                          `Bạn đã chui vào ${activeChallenge.label} và dịch chuyển!`,
                        )
                      }
                      className="min-h-[44px] px-4 rounded-xl bg-[#7E22CE] hover:bg-[#9333EA] text-white text-xs font-bold transition-colors"
                    >
                      Chui vào lỗ sâu
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        sound.playClick();
                        setChallengeInput('');
                        setActiveChallenge({
                          ...activeChallenge,
                          step: 'math',
                          endsAt: Date.now() + 10000,
                        });
                      }}
                      className="min-h-[44px] px-4 rounded-xl bg-[#18274B] hover:bg-[#223564] border border-[#38BDF8]/40 text-[#38BDF8] text-xs font-bold transition-colors"
                    >
                      Đi qua (Tính nhanh 10s)
                    </button>
                  </div>
                </>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    submitChallengeAnswer();
                  }}
                  className="flex flex-col gap-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-base font-bold text-white">
                      Trả lời nhanh để đi qua
                    </h3>
                    <span className="px-2 py-0.5 rounded-lg bg-[#EF4444]/20 border border-[#EF4444]/45 text-[#FCA5A5] font-mono text-xs font-bold tabular-nums">
                      {Math.max(0, (activeChallenge.endsAt - nowMs) / 1000).toFixed(1)}s
                    </span>
                  </div>
                  <p className="text-xs text-slate-300">
                    Có 10 giây tính toán — trả lời sai hoặc hết giờ sẽ bị phạt chui vào lỗ sâu!
                  </p>
                  <div className="rounded-xl bg-[#070E1F] border border-slate-400/20 py-3 text-center font-mono text-2xl font-extrabold text-[#FBBF24]">
                    {activeChallenge.a} + {activeChallenge.b} = ?
                  </div>
                  <input
                    ref={challengeInputRef}
                    type="number"
                    inputMode="numeric"
                    value={challengeInput}
                    onChange={(e) => setChallengeInput(e.target.value)}
                    placeholder="Nhập kết quả..."
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#070E1F] border border-slate-400/30 text-white font-mono text-base font-bold focus:outline-none focus:border-[#38BDF8]"
                  />
                  <button
                    type="submit"
                    className="min-h-[44px] w-full rounded-xl bg-[#22C55E] hover:bg-[#16A34A] text-[#05110A] text-sm font-extrabold transition-colors"
                  >
                    Xác nhận đi qua
                  </button>
                </form>
              )
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  submitChallengeAnswer();
                }}
                className="flex flex-col gap-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {activeChallenge.itemKind === 'path_reveal' ? (
                      <Route className="w-5 h-5 text-[#FBBF24] shrink-0" />
                    ) : activeChallenge.itemKind === 'light_reveal' ? (
                      <Sun className="w-5 h-5 text-[#38BDF8] shrink-0" />
                    ) : (
                      <Zap className="w-5 h-5 text-[#E879F9] shrink-0" />
                    )}
                    <h3 className="text-base font-bold text-white truncate">
                      {activeChallenge.itemKind === 'path_reveal'
                        ? 'Mở Vật phẩm Soi Đường (Phím D)'
                        : activeChallenge.itemKind === 'light_reveal'
                          ? 'Mở Vật phẩm Soi Sáng (Phím G)'
                          : 'Mở Vật phẩm Làm Choáng 3s (Phím H)'}
                    </h3>
                  </div>
                  <span className="px-2 py-0.5 rounded-lg bg-[#EF4444]/20 border border-[#EF4444]/45 text-[#FCA5A5] font-mono text-xs font-bold tabular-nums shrink-0">
                    {Math.max(0, (activeChallenge.endsAt - nowMs) / 1000).toFixed(1)}s
                  </span>
                </div>
                <p className="text-xs text-slate-300">
                  {activeChallenge.itemKind === 'path_reveal'
                    ? 'Có 10 giây tính đúng phép cộng 2 số 3 chữ số để nhận vật phẩm soi đường 5 giây (hết giờ sẽ bỏ qua).'
                    : activeChallenge.itemKind === 'light_reveal'
                      ? 'Có 10 giây tính đúng phép cộng 2 số 2 chữ số để nhận vật phẩm soi sáng 15 giây (hết giờ sẽ bỏ qua).'
                      : 'Có 10 giây tính đúng phép cộng 2 số 3 chữ số để nhận vật phẩm làm choáng 3 giây tất cả đối thủ thấy trên màn hình (hết giờ sẽ bỏ qua).'}
                </p>
                <div className="rounded-xl bg-[#070E1F] border border-slate-400/20 py-3 text-center font-mono text-2xl font-extrabold text-[#FBBF24]">
                  {activeChallenge.a} + {activeChallenge.b} = ?
                </div>
                <input
                  ref={challengeInputRef}
                  type="number"
                  inputMode="numeric"
                  value={challengeInput}
                  onChange={(e) => setChallengeInput(e.target.value)}
                  placeholder="Nhập đáp án..."
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#070E1F] border border-slate-400/30 text-white font-mono text-base font-bold focus:outline-none focus:border-[#38BDF8]"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setState((prev) => ({
                        ...prev,
                        consumedItems: prev.consumedItems?.includes(activeChallenge.cellIdx)
                          ? prev.consumedItems
                          : [...(prev.consumedItems ?? []), activeChallenge.cellIdx],
                      }));
                      setActiveChallenge(null);
                      setChallengeInput('');
                    }}
                    className="min-h-[44px] px-4 rounded-xl bg-[#18274B] hover:bg-[#223564] text-slate-300 text-xs font-bold transition-colors"
                  >
                    Bỏ qua
                  </button>
                  <button
                    type="submit"
                    className="min-h-[44px] flex-1 rounded-xl bg-[#FBBF24] hover:bg-[#F59E0B] text-[#060C1A] text-sm font-extrabold transition-colors"
                  >
                    Mở vật phẩm
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Collapsible Bottom Control Dock */}
      <div className="w-full rounded-2xl bg-[#101B36] border border-slate-400/20 overflow-hidden shrink-0">
        <div className="px-2.5 sm:px-3.5 py-1.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto sm:flex-wrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden min-w-0">
            <button
              type="button"
              onClick={cycleCameraPreset}
              className="min-h-[38px] px-3 rounded-xl bg-[#18274B] hover:bg-[#223564] border border-slate-400/20 text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Eye className="w-3.5 h-3.5 text-[#38BDF8]" />
              <span>{CAMERA_PRESET_LABELS[cameraPreset]}</span>
            </button>

            <button
              type="button"
              onClick={() => toggleFlagAt()}
              disabled={disabled || isSelfStunned}
              className={`min-h-[38px] px-3.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                isFlagAtPlayer
                  ? 'bg-[#F43F8E] border-[#F43F8E] text-white'
                  : 'bg-[#18274B] hover:bg-[#223564] border-slate-400/20 text-[#F9A8D4]'
              }`}
            >
              <Flag className="w-3.5 h-3.5" />
              <span>
                {isFlagAtPlayer ? 'Gỡ cờ (F)' : `Cắm cờ ${state.flags.length}/${MAZE_MAX_FLAGS}`}
              </span>
            </button>

            <button
              type="button"
              onClick={activatePathItem}
              disabled={disabled || isSelfStunned || (state.itemPathCount ?? 0) <= 0}
              className={`min-h-[38px] px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                isPathRevealActive
                  ? 'bg-[#22C55E] border-[#22C55E] text-[#05110A]'
                  : (state.itemPathCount ?? 0) > 0
                    ? 'bg-[#FBBF24]/20 hover:bg-[#FBBF24]/30 border-[#FBBF24]/60 text-[#FBBF24]'
                    : 'bg-[#0B1328] border-slate-400/15 text-slate-500 cursor-not-allowed'
              }`}
              title="Mở bản đồ sáng toàn bộ + soi đường đúng 5s (Phím D)"
            >
              <Route className="w-3.5 h-3.5" />
              <span>
                {isPathRevealActive && pathRevealEndsAt !== null
                  ? `Soi đường ${Math.max(0, (pathRevealEndsAt - nowMs) / 1000).toFixed(1)}s`
                  : `Soi đường (D): ${state.itemPathCount ?? 0}`}
              </span>
            </button>

            <button
              type="button"
              onClick={activateLightItem}
              disabled={disabled || isSelfStunned || (state.itemLightCount ?? 0) <= 0}
              className={`min-h-[38px] px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                isLightRevealActive
                  ? 'bg-[#38BDF8] border-[#38BDF8] text-[#05110A]'
                  : (state.itemLightCount ?? 0) > 0
                    ? 'bg-[#38BDF8]/20 hover:bg-[#38BDF8]/30 border-[#38BDF8]/60 text-[#38BDF8]'
                    : 'bg-[#0B1328] border-slate-400/15 text-slate-500 cursor-not-allowed'
              }`}
              title="Soi sáng toàn bản đồ 15s (Phím G)"
            >
              <Sun className="w-3.5 h-3.5" />
              <span>
                {isLightRevealActive && lightRevealEndsAt !== null
                  ? `Soi sáng ${Math.ceil(Math.max(0, lightRevealEndsAt - nowMs) / 1000)}s`
                  : `Soi sáng (G): ${state.itemLightCount ?? 0}`}
              </span>
            </button>

            <button
              type="button"
              onClick={activateStunItem}
              disabled={disabled || isSelfStunned || (state.itemStunCount ?? 0) <= 0}
              className={`min-h-[38px] px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                (state.itemStunCount ?? 0) > 0 && !isSelfStunned
                  ? 'bg-[#E879F9]/20 hover:bg-[#E879F9]/30 border-[#E879F9]/60 text-[#F0ABFC]'
                  : 'bg-[#0B1328] border-slate-400/15 text-slate-500 cursor-not-allowed'
              }`}
              title="Làm choáng 3 giây tất cả đối thủ thấy trên màn hình (Phím H)"
            >
              <Zap className="w-3.5 h-3.5" />
              <span>{`Choáng 3s (H): ${state.itemStunCount ?? 0}`}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setDockExpanded((v) => !v)}
            className="min-h-[36px] px-2.5 rounded-xl bg-[#0B1328] hover:bg-[#18274B] border border-slate-400/15 text-slate-300 text-xs font-semibold inline-flex items-center gap-1 transition-colors shrink-0"
            aria-expanded={dockExpanded}
          >
            <span>{dockExpanded ? 'Ẩn nút' : 'Hiện nút'}</span>
            {dockExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
          </button>
        </div>

        {dockExpanded && (
          <div className="px-3.5 pb-2.5 pt-1 border-t border-slate-400/10 flex flex-wrap items-center justify-center sm:justify-between gap-3">
            {/* Tactile D-Pad */}
            <div className="grid grid-cols-3 gap-1.5 w-[174px]">
              <div />
              <button
                type="button"
                disabled={disabled || isSelfStunned}
                onPointerDown={() => startHoldPad(1, 0)}
                onPointerUp={stopHoldPad}
                onPointerLeave={stopHoldPad}
                onPointerCancel={stopHoldPad}
                className="h-11 rounded-xl bg-[#18274B] hover:bg-[#223564] active:bg-[#2DD4BF] active:text-[#0A1224] border border-slate-400/20 text-white flex items-center justify-center transition-colors touch-none disabled:opacity-45"
                aria-label="Đi lên"
              >
                <ArrowUp className="w-5 h-5" />
              </button>
              <div />
              <button
                type="button"
                disabled={disabled || isSelfStunned}
                onPointerDown={() => {
                  if (cameraPreset === 'behind') rotateCamera90(1);
                  else startHoldPad(0, -1);
                }}
                onPointerUp={stopHoldPad}
                onPointerLeave={stopHoldPad}
                onPointerCancel={stopHoldPad}
                className="h-11 rounded-xl bg-[#18274B] hover:bg-[#223564] active:bg-[#2DD4BF] active:text-[#0A1224] border border-slate-400/20 text-white flex items-center justify-center transition-colors touch-none disabled:opacity-45"
                aria-label="Sang trái"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                disabled={disabled || isSelfStunned}
                onPointerDown={() => startHoldPad(-1, 0)}
                onPointerUp={stopHoldPad}
                onPointerLeave={stopHoldPad}
                onPointerCancel={stopHoldPad}
                className="h-11 rounded-xl bg-[#18274B] hover:bg-[#223564] active:bg-[#2DD4BF] active:text-[#0A1224] border border-slate-400/20 text-white flex items-center justify-center transition-colors touch-none disabled:opacity-45"
                aria-label="Đi xuống"
              >
                <ArrowDown className="w-5 h-5" />
              </button>
              <button
                type="button"
                disabled={disabled || isSelfStunned}
                onPointerDown={() => {
                  if (cameraPreset === 'behind') rotateCamera90(-1);
                  else startHoldPad(0, 1);
                }}
                onPointerUp={stopHoldPad}
                onPointerLeave={stopHoldPad}
                onPointerCancel={stopHoldPad}
                className="h-11 rounded-xl bg-[#18274B] hover:bg-[#223564] active:bg-[#2DD4BF] active:text-[#0A1224] border border-slate-400/20 text-white flex items-center justify-center transition-colors touch-none disabled:opacity-45"
                aria-label="Sang phải"
              >
                <ArrowRight className="w-5 h-5" />
              </button>
            </div>

            {/* Rotate 90 deg + Legend */}
            <div className="flex flex-col items-center sm:items-end gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => rotateCamera90(1)}
                  className="min-h-[38px] px-3 rounded-xl bg-[#18274B] hover:bg-[#223564] border border-slate-400/20 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Xoay 90° (Q)</span>
                </button>
                {cameraPreset !== 'behind' && (
                  <button
                    type="button"
                    onClick={() => {
                      sound.playClick();
                      setCameraYaw(0);
                    }}
                    className="min-h-[38px] px-2.5 rounded-xl bg-[#0B1328] hover:bg-[#18274B] border border-slate-400/15 text-slate-300 text-xs font-semibold transition-colors"
                  >
                    Chuẩn Bắc
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => rotateCamera90(-1)}
                  className="min-h-[38px] px-3 rounded-xl bg-[#18274B] hover:bg-[#223564] border border-slate-400/20 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  <span>Xoay 90° (E)</span>
                  <RotateCw className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="text-[11px] text-slate-400 text-center sm:text-right leading-snug">
                <strong className="text-[#FBBF24]">B = Bắc · Đ = Đông · N = Nam · T = Tây</strong> · Bán kính 2 ô · Dấu chân 25 bước
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
});
