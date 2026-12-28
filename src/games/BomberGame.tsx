import { useCallback, useEffect, useRef, useState } from 'react';
import { Bomb, Flame, Footprints, Shield, Skull, Trophy, Zap } from 'lucide-react';
import { getSocket } from '../lib/socket';
import type { BomberPublicState } from '../shared/types';
import {
  BOMBER_COLS,
  BOMBER_ITEM_META,
  BOMBER_PLAYER_RADIUS,
  BOMBER_ROWS,
  CELL_HARD,
  CELL_SOFT,
  CELL_SUDDEN,
  cellIdx,
  stepBomberEntityMovement,
} from './bomberEngine';
import { sound } from '../utils/sound';

interface BomberGameProps {
  initialState: BomberPublicState;
  myPlayerId: string;
}

const TILE_PX = 50;
const CANVAS_W = BOMBER_COLS * TILE_PX; // 750
const CANVAS_H = BOMBER_ROWS * TILE_PX; // 650

function formatSubRoundClock(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function BomberGame({ initialState, myPlayerId }: BomberGameProps) {
  const [hudState, setHudState] = useState<BomberPublicState>(initialState);
  const stateRef = useRef<BomberPublicState>(initialState);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Smoothed visual positions for 60fps interpolation + client-side prediction
  const visualPosRef = useRef<Map<string, { x: number; y: number }>>(new Map());
  const localPredRef = useRef<{ x: number; y: number; round: number; alive: boolean } | null>(null);
  const lastStateAtRef = useRef<number>(performance.now());
  const shakeRef = useRef<number>(0);
  const feedSeenAtRef = useRef<Map<string, number>>(new Map());
  const [feedNow, setFeedNow] = useState<number>(() => Date.now());

  // Input tracking (MRU order so turning corners while holding another key responds instantly)
  const pressedOrderRef = useRef<('up' | 'down' | 'left' | 'right')[]>([]);
  const touchDirRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const lastSentInputRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });

  const getCurrentInputDir = useCallback((): { dx: number; dy: number } => {
    if (touchDirRef.current.dx !== 0 || touchDirRef.current.dy !== 0) {
      return touchDirRef.current;
    }
    const order = pressedOrderRef.current;
    if (order.length === 0) return { dx: 0, dy: 0 };
    const latest = order[order.length - 1];
    if (latest === 'left') return { dx: -1, dy: 0 };
    if (latest === 'right') return { dx: 1, dy: 0 };
    if (latest === 'up') return { dx: 0, dy: -1 };
    return { dx: 0, dy: 1 };
  }, []);

  const emitInput = useCallback((placeBomb = false) => {
    const socket = getSocket();
    if (!socket.connected) return;

    const { dx, dy } = getCurrentInputDir();
    lastSentInputRef.current = { dx, dy };
    socket.emit('bomber:input', { dx, dy, placeBomb });
  }, [getCurrentInputDir]);

  // Subscribe to 40Hz authoritative bomber:state updates
  useEffect(() => {
    stateRef.current = initialState;
    lastStateAtRef.current = performance.now();
    setHudState(initialState);
  }, [initialState]);

  useEffect(() => {
    const now = Date.now();
    let minRemaining = Infinity;
    for (const kf of hudState.killFeed) {
      if (!feedSeenAtRef.current.has(kf.id)) {
        feedSeenAtRef.current.set(kf.id, now);
      }
      const seenAt = feedSeenAtRef.current.get(kf.id) ?? now;
      const rem = 5000 - (now - seenAt);
      if (rem > 0 && rem < minRemaining) {
        minRemaining = rem;
      }
    }
    if (!Number.isFinite(minRemaining)) return;
    const timer = window.setTimeout(() => {
      setFeedNow(Date.now());
    }, Math.max(50, minRemaining + 20));
    return () => window.clearTimeout(timer);
  }, [hudState.killFeed, feedNow]);

  useEffect(() => {
    const socket = getSocket();

    const onBomberState = (payload: { bomber?: BomberPublicState }) => {
      if (!payload?.bomber) return;
      const prev = stateRef.current;
      const next = payload.bomber;

      // Trigger crisp audio feedback from authoritative diffs
      const prevBombIds = new Set(prev.bombs.map((b) => b.id));
      if (next.bombs.some((b) => !prevBombIds.has(b.id))) {
        sound.playBombPlant();
      }
      if (next.blasts.length > prev.blasts.length) {
        sound.playExplosion();
        shakeRef.current = Math.min(8, shakeRef.current + 5);
      }

      const prevMe = prev.players.find((p) => p.playerId === myPlayerId);
      const nextMe = next.players.find((p) => p.playerId === myPlayerId);
      if (prevMe && nextMe) {
        if (
          nextMe.maxBombs > prevMe.maxBombs ||
          nextMe.flameRange > prevMe.flameRange ||
          nextMe.speedLevel > prevMe.speedLevel ||
          (nextMe.hasKick && !prevMe.hasKick) ||
          (nextMe.shield && !prevMe.shield)
        ) {
          sound.playPowerUp();
        }
        if (prevMe.alive && !nextMe.alive) {
          sound.playEliminated();
        }
      }

      if (prev.phase === 'playing' && next.phase === 'round_break') {
        if (next.roundWinnerType !== 'draw') {
          sound.playPlayerFinished();
        }
      }

      // Snap visual interpolation on round transition
      if (prev.bo3CurrentRound !== next.bo3CurrentRound) {
        visualPosRef.current.clear();
        localPredRef.current = null;
      }

      stateRef.current = next;
      lastStateAtRef.current = performance.now();
      setHudState(next);
    };

    socket.on('bomber:state', onBomberState);
    return () => {
      socket.off('bomber:state', onBomberState);
    };
  }, [myPlayerId]);

  // Keyboard listeners + keepalive input emitter while moving
  useEffect(() => {
    const keyToDir = (key: string): 'up' | 'down' | 'left' | 'right' | null => {
      const k = key.toLowerCase();
      if (k === 'w' || k === 'arrowup') return 'up';
      if (k === 's' || k === 'arrowdown') return 'down';
      if (k === 'a' || k === 'arrowleft') return 'left';
      if (k === 'd' || k === 'arrowright') return 'right';
      return null;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement instanceof HTMLInputElement ||
        document.activeElement instanceof HTMLTextAreaElement
      ) {
        return;
      }
      const dir = keyToDir(e.key);
      if (dir) {
        e.preventDefault();
        if (!e.repeat) {
          const filtered = pressedOrderRef.current.filter((d) => d !== dir);
          filtered.push(dir);
          pressedOrderRef.current = filtered;
          emitInput(false);
        }
        return;
      }
      if (e.code === 'Space' || e.key === 'Enter' || e.key.toLowerCase() === 'j') {
        e.preventDefault();
        if (!e.repeat) {
          emitInput(true);
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const dir = keyToDir(e.key);
      if (dir) {
        const nextOrder = pressedOrderRef.current.filter((d) => d !== dir);
        if (nextOrder.length !== pressedOrderRef.current.length) {
          pressedOrderRef.current = nextOrder;
          emitInput(false);
        }
      }
    };

    const onBlur = () => {
      pressedOrderRef.current = [];
      touchDirRef.current = { dx: 0, dy: 0 };
      emitInput(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

    const keepAliveId = setInterval(() => {
      if (lastSentInputRef.current.dx !== 0 || lastSentInputRef.current.dy !== 0) {
        emitInput(false);
      }
    }, 60);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      clearInterval(keepAliveId);
    };
  }, [emitInput]);

  // 60fps Canvas Render Loop
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();

    const drawRoundRect = (
      ctx: CanvasRenderingContext2D,
      x: number,
      y: number,
      w: number,
      h: number,
      r: number,
    ) => {
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, r);
    };

    const renderFrame = (ts: number) => {
      const dtSec = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;

      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const targetW = CANVAS_W * dpr;
        const targetH = CANVAS_H * dpr;
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const st = stateRef.current;
          ctx.save();
          ctx.scale(dpr, dpr);

          // Screen shake decay
          if (shakeRef.current > 0.1) {
            const sx = (Math.random() - 0.5) * shakeRef.current * 1.8;
            const sy = (Math.random() - 0.5) * shakeRef.current * 1.8;
            ctx.translate(sx, sy);
            shakeRef.current *= Math.pow(0.01, dtSec);
          } else {
            shakeRef.current = 0;
          }

          // 1. Warm Evergreen & Torchlit Floor Tiles
          for (let gy = 0; gy < st.height; gy += 1) {
            for (let gx = 0; gx < st.width; gx += 1) {
              const px = gx * TILE_PX;
              const py = gy * TILE_PX;
              ctx.fillStyle = (gx + gy) % 2 === 0 ? '#133322' : '#183F2A';
              ctx.fillRect(px, py, TILE_PX, TILE_PX);
              // Subtle warm candlelight snow glints on alternate tiles
              if ((gx * 7 + gy * 13) % 5 === 0) {
                ctx.fillStyle = 'rgba(245, 196, 81, 0.14)';
                ctx.fillRect(px + 6, py + 6, 3, 3);
                ctx.fillRect(px + TILE_PX - 11, py + TILE_PX - 11, 2, 2);
              }
            }
          }

          // 2. Snow-Capped Ornamented Pillars & Festive Gift-Box Crates
          for (let gy = 0; gy < st.height; gy += 1) {
            for (let gx = 0; gx < st.width; gx += 1) {
              const val = st.grid[gy * st.width + gx];
              const px = gx * TILE_PX;
              const py = gy * TILE_PX;

              if (val === CELL_HARD) {
                // Soft drop shadow
                ctx.fillStyle = 'rgba(5, 16, 11, 0.5)';
                ctx.fillRect(px + 2, py + 6, TILE_PX - 2, TILE_PX - 2);
                // Evergreen timber pillar base
                drawRoundRect(ctx, px + 1, py + 1, TILE_PX - 2, TILE_PX - 2, 7);
                ctx.fillStyle = '#1E4631';
                ctx.fill();
                // Inner bevel
                drawRoundRect(ctx, px + 4, py + 7, TILE_PX - 8, TILE_PX - 13, 4);
                ctx.fillStyle = '#2A5C40';
                ctx.fill();
                // Crisp snow cap along top edge
                drawRoundRect(ctx, px + 2, py + 1, TILE_PX - 4, 11, 5);
                ctx.fillStyle = '#FFFDF7';
                ctx.fill();
                ctx.fillStyle = '#FEF3C7';
                ctx.fillRect(px + 6, py + 3, TILE_PX - 12, 2.5);
                // Tiny Christmas ornaments on inner pillars
                if (gx > 0 && gx < st.width - 1 && gy > 0 && gy < st.height - 1) {
                  ctx.fillStyle = (gx + gy) % 2 === 0 ? '#D92B3A' : '#F5C451';
                  ctx.beginPath();
                  ctx.arc(px + TILE_PX / 2, py + TILE_PX / 2 + 4, 3.6, 0, Math.PI * 2);
                  ctx.fill();
                }
              } else if (val === CELL_SOFT) {
                const isRedGift = (gx + gy) % 2 === 0;
                // Ground shadow
                ctx.fillStyle = 'rgba(5, 16, 11, 0.45)';
                ctx.fillRect(px + 3, py + 6, TILE_PX - 4, TILE_PX - 4);
                // Gift box body (Santa Red or Holly Green)
                drawRoundRect(ctx, px + 2, py + 2, TILE_PX - 4, TILE_PX - 4, 6);
                ctx.fillStyle = isRedGift ? '#991B1B' : '#14532D';
                ctx.fill();
                drawRoundRect(ctx, px + 4, py + 4, TILE_PX - 8, TILE_PX - 9, 4);
                ctx.fillStyle = isRedGift ? '#D92B3A' : '#15803D';
                ctx.fill();
                // Golden cross ribbons
                ctx.fillStyle = '#F5C451';
                ctx.fillRect(px + TILE_PX / 2 - 3, py + 3, 6, TILE_PX - 7);
                ctx.fillRect(px + 3, py + TILE_PX / 2 - 3, TILE_PX - 6, 6);
                // Center ribbon bow highlight
                ctx.fillStyle = '#FEF08A';
                drawRoundRect(ctx, px + TILE_PX / 2 - 5, py + TILE_PX / 2 - 5, 10, 10, 3);
                ctx.fill();
              } else if (val === CELL_SUDDEN) {
                drawRoundRect(ctx, px + 1, py + 1, TILE_PX - 2, TILE_PX - 2, 5);
                ctx.fillStyle = '#7F1D1D';
                ctx.fill();
                drawRoundRect(ctx, px + 4, py + 4, TILE_PX - 8, TILE_PX - 8, 4);
                ctx.fillStyle = '#D92B3A';
                ctx.fill();
                // Gold warning band
                ctx.strokeStyle = '#F5C451';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.moveTo(px + 9, py + TILE_PX - 9);
                ctx.lineTo(px + TILE_PX - 9, py + 9);
                ctx.stroke();
              }
            }
          }

          // 3. Power-up Item Drops
          const bob = Math.sin(ts / 220) * 2.5;
          for (const item of st.items) {
            const meta = BOMBER_ITEM_META[item.type];
            const cx = item.gx * TILE_PX + TILE_PX / 2;
            const cy = item.gy * TILE_PX + TILE_PX / 2 + bob;

            // Aura glow
            ctx.save();
            ctx.globalAlpha = 0.25 + 0.1 * Math.sin(ts / 180);
            ctx.fillStyle = meta.color;
            ctx.beginPath();
            ctx.arc(cx, cy, 19, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();

            drawRoundRect(ctx, cx - 16, cy - 16, 32, 32, 8);
            ctx.fillStyle = meta.bg;
            ctx.fill();
            ctx.lineWidth = 2;
            ctx.strokeStyle = meta.color;
            ctx.stroke();

            ctx.font = '16px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(meta.icon, cx, cy - 1);

            ctx.font = 'bold 8px sans-serif';
            ctx.fillStyle = '#F8FAFC';
            ctx.fillText(meta.shortLabel, cx, cy + 12);
          }

          // 4. Placed Ornament Bombs (with 60fps slide extrapolation for kicked bombs)
          const stateAgeSec = Math.min(0.03, Math.max(0, (ts - lastStateAtRef.current) / 1000));
          for (const bomb of st.bombs) {
            const rawBx = (bomb.x ?? bomb.gx + 0.5) + (bomb.vx !== 0 ? bomb.vx * stateAgeSec : 0);
            const rawBy = (bomb.y ?? bomb.gy + 0.5) + (bomb.vy !== 0 ? bomb.vy * stateAgeSec : 0);
            const bx = Math.max(1.5, Math.min(BOMBER_COLS - 1.5, rawBx));
            const by = Math.max(1.5, Math.min(BOMBER_ROWS - 1.5, rawBy));
            const cx = bx * TILE_PX;
            const cy = by * TILE_PX;
            const fuseFrac = Math.max(0, Math.min(1, bomb.fuseRemainingMs / bomb.fuseTotalMs));
            const pulseSpeed = fuseFrac < 0.35 ? 65 : 150;
            const scale = 1 + Math.sin(ts / pulseSpeed) * (fuseFrac < 0.35 ? 0.11 : 0.06);

            ctx.save();
            ctx.translate(cx, cy);
            ctx.scale(scale, scale);

            // Ground shadow
            ctx.fillStyle = 'rgba(0,0,0,0.45)';
            ctx.beginPath();
            ctx.ellipse(0, 12, 14, 6, 0, 0, Math.PI * 2);
            ctx.fill();

            // Ornament bomb sphere
            const grad = ctx.createRadialGradient(-5, -5, 2, 0, 1, 17);
            if (bomb.ownerTeam === 'blue') {
              grad.addColorStop(0, '#7DD3FC');
              grad.addColorStop(0.6, '#0369A1');
              grad.addColorStop(1, '#082F49');
            } else {
              grad.addColorStop(0, '#475569');
              grad.addColorStop(0.65, '#111827');
              grad.addColorStop(1, '#030712');
            }
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(0, 1, 16, 0, Math.PI * 2);
            ctx.fill();

            // Festive gold stripe across ornament center
            ctx.strokeStyle = 'rgba(245, 196, 81, 0.45)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(-14, 2);
            ctx.quadraticCurveTo(0, 6, 14, 2);
            ctx.stroke();

            // Team / danger countdown ring
            ctx.strokeStyle =
              fuseFrac < 0.32
                ? '#EF4444'
                : bomb.ownerTeam === 'red'
                  ? '#FB7185'
                  : bomb.ownerTeam === 'blue'
                    ? '#38BDF8'
                    : '#F5C451';
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            ctx.arc(0, 1, 16, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * fuseFrac);
            ctx.stroke();

            // Golden ornament cap & sparkling fuse
            ctx.fillStyle = '#F5C451';
            drawRoundRect(ctx, -4.5, -17, 9, 5, 2);
            ctx.fill();

            ctx.strokeStyle = '#F59E0B';
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.moveTo(0, -17);
            ctx.quadraticCurveTo(5, -23, 9, -19);
            ctx.stroke();

            ctx.fillStyle = Math.floor(ts / 80) % 2 === 0 ? '#FEF08A' : '#FB7185';
            ctx.beginPath();
            ctx.arc(9, -19, 3.8, 0, Math.PI * 2);
            ctx.fill();

            ctx.restore();
          }

          // 5. Active Explosion Blasts
          for (const bl of st.blasts) {
            const px = bl.gx * TILE_PX;
            const py = bl.gy * TILE_PX;
            const cx = px + TILE_PX / 2;
            const cy = py + TILE_PX / 2;
            const alpha = Math.min(1, bl.remainingMs / 150);

            ctx.save();
            ctx.globalAlpha = alpha;
            const outerR = 23;
            const innerR = 13;

            if (bl.dir === 'center') {
              ctx.fillStyle = '#EA580C';
              ctx.beginPath();
              ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
              ctx.fill();
              ctx.fillStyle = '#FACC15';
              ctx.beginPath();
              ctx.arc(cx, cy, innerR + 3, 0, Math.PI * 2);
              ctx.fill();
              ctx.fillStyle = '#FEF9C3';
              ctx.beginPath();
              ctx.arc(cx, cy, 8, 0, Math.PI * 2);
              ctx.fill();
            } else if (bl.dir === 'h') {
              drawRoundRect(ctx, px, cy - 16, TILE_PX, 32, 8);
              ctx.fillStyle = '#EA580C';
              ctx.fill();
              drawRoundRect(ctx, px, cy - 10, TILE_PX, 20, 6);
              ctx.fillStyle = '#FACC15';
              ctx.fill();
              ctx.fillStyle = '#FEF9C3';
              ctx.fillRect(px, cy - 4, TILE_PX, 8);
            } else {
              drawRoundRect(ctx, cx - 16, py, 32, TILE_PX, 8);
              ctx.fillStyle = '#EA580C';
              ctx.fill();
              drawRoundRect(ctx, cx - 10, py, 20, TILE_PX, 6);
              ctx.fillStyle = '#FACC15';
              ctx.fill();
              ctx.fillStyle = '#FEF9C3';
              ctx.fillRect(cx - 4, py, 8, TILE_PX);
            }
            ctx.restore();
          }

          // 6. Players (Alive sorted by Y for natural top-down overlap)
          const lerpAlpha = 1 - Math.exp(-26 * dtSec);
          const sortedPlayers = [...st.players].sort((a, b) => a.y - b.y);

          for (const p of sortedPlayers) {
            const isMe = p.playerId === myPlayerId;
            let vpos: { x: number; y: number };
            let renderFacing = p.facing;
            let renderMoving = p.moving;

            if (isMe) {
              let pred = localPredRef.current;
              if (
                !pred ||
                pred.round !== st.bo3CurrentRound ||
                (!pred.alive && p.alive) ||
                Math.hypot(p.x - pred.x, p.y - pred.y) > 1.35
              ) {
                pred = { x: p.x, y: p.y, round: st.bo3CurrentRound, alive: p.alive };
                localPredRef.current = pred;
              } else if (st.phase === 'playing' && p.alive) {
                const { dx, dy } = getCurrentInputDir();
                const r = BOMBER_PLAYER_RADIUS;
                const solidBombCells = new Set<number>();
                for (const b of st.bombs) {
                  if (b.vx === 0 && b.vy === 0) {
                    const overlapX = Math.abs(pred.x - (b.gx + 0.5)) < 0.5 + r * 0.7;
                    const overlapY = Math.abs(pred.y - (b.gy + 0.5)) < 0.5 + r * 0.7;
                    if (!overlapX || !overlapY) {
                      solidBombCells.add(cellIdx(b.gx, b.gy));
                    }
                  }
                }

                const stepped = stepBomberEntityMovement(
                  st.grid,
                  solidBombCells,
                  pred.x,
                  pred.y,
                  dx,
                  dy,
                  p.speedLevel,
                  dtSec,
                );
                pred.x = stepped.x;
                pred.y = stepped.y;
                pred.alive = p.alive;

                // Soft reconciliation toward authoritative server position
                const errX = p.x - pred.x;
                const errY = p.y - pred.y;
                const errDist = Math.hypot(errX, errY);
                if (dx === 0 && dy === 0) {
                  const pull = 1 - Math.exp(-18 * dtSec);
                  pred.x += errX * pull;
                  pred.y += errY * pull;
                } else if (errDist > 0.28) {
                  const pull = 1 - Math.exp(-8 * dtSec);
                  pred.x += errX * pull;
                  pred.y += errY * pull;
                }

                if (dx !== 0 || dy !== 0) {
                  renderMoving = true;
                  renderFacing = dx > 0 ? 'right' : dx < 0 ? 'left' : dy > 0 ? 'down' : 'up';
                } else {
                  renderMoving = false;
                }
              } else {
                pred.x = p.x;
                pred.y = p.y;
                pred.alive = p.alive;
              }
              vpos = pred;
            } else {
              let rpos = visualPosRef.current.get(p.playerId);
              if (!rpos || Math.hypot(p.x - rpos.x, p.y - rpos.y) > 2.2) {
                rpos = { x: p.x, y: p.y };
                visualPosRef.current.set(p.playerId, rpos);
              } else {
                rpos.x += (p.x - rpos.x) * lerpAlpha;
                rpos.y += (p.y - rpos.y) * lerpAlpha;
              }
              vpos = rpos;
            }

            if (!p.alive) continue;

            const px = vpos.x * TILE_PX;
            const py = vpos.y * TILE_PX;
            const walkBob = renderMoving ? Math.abs(Math.sin(ts / 80)) * 3 : 0;

            ctx.save();

            // Self indicator ring on ground
            if (isMe) {
              ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.ellipse(px, py + 12, 18, 9, 0, 0, Math.PI * 2);
              ctx.stroke();
            }

            // Shield bubble
            if (p.shield) {
              ctx.strokeStyle = '#2DD4BF';
              ctx.fillStyle = 'rgba(45, 212, 191, 0.16)';
              ctx.lineWidth = 2.5;
              ctx.beginPath();
              ctx.arc(px, py - 2, 23, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
            }

            // Drop shadow
            ctx.fillStyle = 'rgba(0,0,0,0.45)';
            ctx.beginPath();
            ctx.ellipse(px, py + 13, 13, 6, 0, 0, Math.PI * 2);
            ctx.fill();

            // Feet
            const footStep = renderMoving ? Math.sin(ts / 65) * 4 : 0;
            ctx.fillStyle = '#0F172A';
            ctx.beginPath();
            ctx.arc(px - 6, py + 11 + footStep, 4.5, 0, Math.PI * 2);
            ctx.arc(px + 6, py + 11 - footStep, 4.5, 0, Math.PI * 2);
            ctx.fill();

            // Body
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(px, py + 2 - walkBob, 13, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#0A1224';
            ctx.lineWidth = 2;
            ctx.stroke();

            // Helmet / Head
            ctx.fillStyle = '#F8FAFC';
            ctx.beginPath();
            ctx.arc(px, py - 7 - walkBob, 12.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = p.color;
            ctx.lineWidth = 2.5;
            ctx.stroke();

            // Cute Festive Santa Hat
            ctx.fillStyle = '#E11D48';
            ctx.beginPath();
            ctx.moveTo(px - 10, py - 15 - walkBob);
            ctx.lineTo(px + 2, py - 28 - walkBob);
            ctx.lineTo(px + 10, py - 15 - walkBob);
            ctx.closePath();
            ctx.fill();
            // White fluffy hat brim
            ctx.fillStyle = '#FFFFFF';
            drawRoundRect(ctx, px - 11.5, py - 17.5 - walkBob, 23, 5, 2.5);
            ctx.fill();
            // Pom-pom
            ctx.beginPath();
            ctx.arc(px + 3, py - 28.5 - walkBob, 3.6, 0, Math.PI * 2);
            ctx.fill();

            // Visor + directional eyes
            let eyeDx = 0;
            let eyeDy = 0;
            if (renderFacing === 'left') eyeDx = -3.5;
            else if (renderFacing === 'right') eyeDx = 3.5;
            else if (renderFacing === 'up') eyeDy = -3.5;
            else eyeDy = 2;

            ctx.fillStyle = '#1E293B';
            drawRoundRect(ctx, px - 8 + eyeDx * 0.6, py - 11 + eyeDy * 0.5 - walkBob, 16, 8, 4);
            ctx.fill();

            if (renderFacing !== 'up') {
              ctx.fillStyle = '#FFFFFF';
              ctx.beginPath();
              ctx.arc(px - 3.2 + eyeDx, py - 7 + eyeDy * 0.6 - walkBob, 2, 0, Math.PI * 2);
              ctx.arc(px + 3.2 + eyeDx, py - 7 + eyeDy * 0.6 - walkBob, 2, 0, Math.PI * 2);
              ctx.fill();
            }

            // Player Name Tag
            const tag = isMe ? `${p.name} (Bạn)` : p.name;
            ctx.font = 'bold 10px sans-serif';
            const textW = ctx.measureText(tag).width;
            const pillW = Math.min(110, textW + 10);
            drawRoundRect(ctx, px - pillW / 2, py - 44 - walkBob, pillW, 14, 4);
            ctx.fillStyle = isMe ? 'rgba(7, 19, 16, 0.92)' : 'rgba(7, 19, 16, 0.8)';
            ctx.fill();
            ctx.strokeStyle = p.color;
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.fillStyle = isMe ? '#F5C451' : '#F8FAFC';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(tag, px, py - 37 - walkBob, 102);

            ctx.restore();
          }

          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, [getCurrentInputDir, myPlayerId]);

  const me = hudState.players.find((p) => p.playerId === myPlayerId);
  const breakRemainSec = hudState.phaseEndsAt
    ? Math.max(0, Math.ceil((hudState.phaseEndsAt - Date.now()) / 1000))
    : 0;

  const setTouchDir = (dx: number, dy: number) => {
    touchDirRef.current = { dx, dy };
    emitInput(false);
  };

  return (
    <div className="w-full max-w-[920px] flex flex-col gap-3 select-none">
      {/* Top BO3 Match Scorebar */}
      <div className="rounded-2xl bg-[#132E21] border border-[#F5C451]/25 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="px-2.5 py-1 rounded-lg bg-[#D92B3A] border border-[#F5C451]/45 text-xs font-extrabold text-white font-mono tabular-nums">
            Ván {hudState.bo3CurrentRound} · BO3
          </span>
          <span className="text-xs font-bold text-amber-100/85">
            {hudState.matchMode === 'team' ? '2vs2 Hội Xuân (Đỏ vs Xanh)' : '1vs1vs1vs1 Hội Xuân'}
          </span>
        </div>

        {/* Team Scores or Player Win Pips */}
        {hudState.matchMode === 'team' ? (
          <div className="flex items-center gap-3 font-mono tabular-nums">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-[#FB7185]">ĐỘI ĐỎ</span>
              <span className="text-lg font-extrabold text-white">{hudState.teamScores.red}</span>
            </div>
            <span className="text-xs text-amber-100/40">—</span>
            <div className="flex items-center gap-2">
              <span className="text-lg font-extrabold text-white">{hudState.teamScores.blue}</span>
              <span className="text-xs font-bold text-[#38BDF8]">ĐỘI XANH</span>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {hudState.players.map((p) => (
              <div
                key={p.playerId}
                className={`px-2 py-1 rounded-lg border text-xs flex items-center gap-1.5 ${
                  p.alive
                    ? 'bg-[#0F261B] border-[#F5C451]/25 text-white'
                    : 'bg-[#0F261B]/50 border-amber-100/10 text-amber-100/40'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: p.color }}
                />
                <span className="font-semibold truncate max-w-[76px]">{p.name}</span>
                <span className="font-mono tabular-nums text-[11px] text-[#F5C451] font-bold">
                  {p.roundWins}/{hudState.bo3TargetWins}
                </span>
                {!p.alive && <Skull className="w-3 h-3 text-[#EF4444] shrink-0" />}
              </div>
            ))}
          </div>
        )}

        {/* Sub-round timer */}
        <div
          className={`font-mono tabular-nums text-sm font-extrabold px-2.5 py-1 rounded-lg ${
            hudState.suddenDeathActive
              ? 'bg-[#D92B3A]/30 text-[#FDA4AF] animate-pulse'
              : 'bg-[#0F261B] text-amber-50 border border-[#F5C451]/20'
          }`}
        >
          {hudState.suddenDeathActive ? '⚠️ ' : ''}
          {formatSubRoundClock(hudState.roundTimeLeftMs)}
        </div>
      </div>

      {/* Eliminated Spectator Non-Blocking Banner */}
      {me && !me.alive && hudState.phase === 'playing' && (
        <div className="rounded-xl bg-[#D92B3A]/20 border border-[#D92B3A]/45 px-4 py-2 text-xs sm:text-sm font-semibold text-[#FDA4AF] flex items-center justify-center gap-2">
          <Skull className="w-4 h-4 shrink-0" />
          <span>Bạn đã trúng bom và bị loại ở ván này — đang theo dõi diễn biến đến khi hết ván!</span>
        </div>
      )}

      {/* Main Arena Canvas Container with Warm Candy-Cane Holiday Rim */}
      <div className="p-1.5 rounded-2xl santa-ribbon-strip shadow-2xl">
        <div className="relative rounded-xl bg-[#0A1C13] overflow-hidden">
          <canvas
            ref={canvasRef}
            className="w-full aspect-[15/13] block touch-none"
          />

          {/* Kill Feed Top-Right Overlay (non-blocking, auto-dismisses after 5s) */}
          {(() => {
            const now = Math.max(Date.now(), feedNow);
            const activeIds = new Set<string>();
            for (const kf of hudState.killFeed) {
              activeIds.add(kf.id);
              if (!feedSeenAtRef.current.has(kf.id)) {
                feedSeenAtRef.current.set(kf.id, now);
              }
            }
            for (const existingId of feedSeenAtRef.current.keys()) {
              if (!activeIds.has(existingId)) feedSeenAtRef.current.delete(existingId);
            }
            const visibleFeed = hudState.killFeed
              .filter((kf) => now - (feedSeenAtRef.current.get(kf.id) ?? now) < 5000)
              .slice(0, 3);
            if (visibleFeed.length === 0) return null;
            return (
              <div className="pointer-events-none absolute top-2.5 right-2.5 flex flex-col items-end gap-1 max-w-[65%]">
                {visibleFeed.map((kf) => (
                  <div
                    key={kf.id}
                    className="px-2.5 py-1 rounded-lg bg-[#0A1C13]/88 border border-[#F5C451]/25 text-[11px] font-semibold text-amber-50 truncate max-w-full"
                  >
                    {kf.text}
                  </div>
                ))}
              </div>
            );
          })()}

          {/* Inter-round BO3 Break Card */}
          {hudState.phase === 'round_break' && (
            <div className="absolute inset-0 bg-[#05100B]/75 flex items-center justify-center p-4">
              <div className="max-w-sm w-full rounded-3xl bg-[#132E21] border border-[#F5C451]/55 p-6 text-center space-y-3 shadow-2xl">
                <Trophy className="w-10 h-10 text-[#F5C451] mx-auto" />
                <h3 className="font-display text-xl sm:text-2xl font-extrabold text-white">
                  {hudState.roundWinnerLabel ?? `Kết thúc Ván ${hudState.bo3CurrentRound}`}
                </h3>
                {hudState.matchMode === 'team' ? (
                  <div className="text-sm font-mono tabular-nums font-bold text-amber-50">
                    <span className="text-[#FB7185]">Đỏ {hudState.teamScores.red}</span>
                    {' — '}
                    <span className="text-[#38BDF8]">{hudState.teamScores.blue} Xanh</span>
                    <span className="text-xs text-amber-100/60 font-sans ml-2">(Chạm {hudState.bo3TargetWins})</span>
                  </div>
                ) : (
                  <div className="flex flex-wrap justify-center gap-2 pt-1">
                    {hudState.players.map((p) => (
                      <span
                        key={p.playerId}
                        className="px-2.5 py-1 rounded-lg bg-[#0F261B] text-xs font-bold text-amber-50"
                      >
                        {p.name}: <span className="text-[#F5C451]">{p.roundWins}</span>
                      </span>
                    ))}
                  </div>
                )}
                <p className="text-xs text-amber-100/75 font-mono tabular-nums">
                  Ván {hudState.bo3CurrentRound + 1} bắt đầu sau {breakRemainSec}s...
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Power-up Strip + Keyboard Hint */}
      {me && (
        <div className="rounded-2xl bg-[#132E21] border border-[#F5C451]/25 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums">
            <span className="inline-flex items-center gap-1.5 text-[#F5C451] font-bold">
              <Bomb className="w-4 h-4" />
              <span>Bom: {me.maxBombs}</span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-[#FB7185] font-bold">
              <Flame className="w-4 h-4" />
              <span>Lửa: {me.flameRange}</span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-[#38BDF8] font-bold">
              <Zap className="w-4 h-4" />
              <span>Tốc: {me.speedLevel}</span>
            </span>
            <span
              className={`inline-flex items-center gap-1 font-bold ${
                me.hasKick ? 'text-[#A78BFA]' : 'text-amber-100/40'
              }`}
            >
              <Footprints className="w-4 h-4" />
              <span>{me.hasKick ? 'Đá bom: Bật' : 'Đá bom: Chưa'}</span>
            </span>
            <span
              className={`inline-flex items-center gap-1 font-bold ${
                me.shield ? 'text-[#34D399]' : 'text-amber-100/40'
              }`}
            >
              <Shield className="w-4 h-4" />
              <span>{me.shield ? 'Khiên: Có' : 'Khiên: Không'}</span>
            </span>
          </div>

          <div className="hidden md:block text-[11px] text-amber-100/70">
            Di chuyển: <strong className="text-amber-50">WASD / Phím mũi tên</strong> · Đặt bom:{' '}
            <strong className="text-[#F5C451]">Space</strong>
          </div>
        </div>
      )}

      {/* Touch / Mobile Controls */}
      <div className="md:hidden flex items-center justify-between gap-4 px-2 pt-1 pb-[max(0.5rem,env(safe-area-inset-bottom))] select-none">
        <div className="grid grid-cols-3 gap-1.5 w-[156px]">
          <div />
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              setTouchDir(0, -1);
            }}
            onPointerUp={() => setTouchDir(0, 0)}
            onPointerCancel={() => setTouchDir(0, 0)}
            onPointerLeave={() => setTouchDir(0, 0)}
            className="h-12 rounded-xl bg-[#132E21] active:bg-[#D92B3A] border border-[#F5C451]/30 text-white font-bold text-lg flex items-center justify-center touch-none"
            aria-label="Lên"
          >
            ▲
          </button>
          <div />
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              setTouchDir(-1, 0);
            }}
            onPointerUp={() => setTouchDir(0, 0)}
            onPointerCancel={() => setTouchDir(0, 0)}
            onPointerLeave={() => setTouchDir(0, 0)}
            className="h-12 rounded-xl bg-[#132E21] active:bg-[#D92B3A] border border-[#F5C451]/30 text-white font-bold text-lg flex items-center justify-center touch-none"
            aria-label="Trái"
          >
            ◀
          </button>
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              setTouchDir(0, 1);
            }}
            onPointerUp={() => setTouchDir(0, 0)}
            onPointerCancel={() => setTouchDir(0, 0)}
            onPointerLeave={() => setTouchDir(0, 0)}
            className="h-12 rounded-xl bg-[#132E21] active:bg-[#D92B3A] border border-[#F5C451]/30 text-white font-bold text-lg flex items-center justify-center touch-none"
            aria-label="Xuống"
          >
            ▼
          </button>
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              setTouchDir(1, 0);
            }}
            onPointerUp={() => setTouchDir(0, 0)}
            onPointerCancel={() => setTouchDir(0, 0)}
            onPointerLeave={() => setTouchDir(0, 0)}
            className="h-12 rounded-xl bg-[#132E21] active:bg-[#D92B3A] border border-[#F5C451]/30 text-white font-bold text-lg flex items-center justify-center touch-none"
            aria-label="Phải"
          >
            ▶
          </button>
        </div>

        <button
          type="button"
          disabled={!me?.alive}
          onPointerDown={(e) => {
            e.preventDefault();
            emitInput(true);
          }}
          className="w-24 h-24 rounded-full bg-[#D92B3A] active:bg-[#B91C2B] disabled:opacity-40 border-4 border-[#F5C451]/70 text-white font-display font-extrabold text-sm flex flex-col items-center justify-center gap-1 shadow-xl touch-none"
        >
          <span className="text-2xl leading-none">💣</span>
          <span>Đặt bom</span>
        </button>
      </div>
    </div>
  );
}
