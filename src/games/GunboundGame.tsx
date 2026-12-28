import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Flame,
  Heart,
  SkipForward,
  Sparkles,
  Volume2,
  VolumeX,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import { getSocket } from '../lib/socket';
import { gunboundAudio } from './gunboundAudio';
import {
  buildGunboundTerrainMask,
  carveTerrainMask,
  GB_GRID_H,
  GB_GRID_W,
  GB_ITEM_ORDER,
  GB_ITEMS,
  GB_MAPS,
  GB_MOBILES,
  GB_TERRAIN_SCALE,
  GB_WORLD_H,
  GB_WORLD_W,
} from './gunboundConfig';
import type {
  GunboundCrater,
  GunboundEventPublic,
  GunboundItemId,
  GunboundMapId,
  GunboundPlayerPublic,
  GunboundPublicState,
  GunboundShotType,
} from './gunboundConfig';

interface GunboundGameProps {
  initialState: GunboundPublicState;
  myPlayerId: string;
  onToast?: (message: string, tone?: 'info' | 'success' | 'warning' | 'error') => void;
  onRequestQuit?: () => void;
}

interface AckResp {
  ok: boolean;
  error?: string;
}

interface VisualExplosion {
  x: number;
  y: number;
  r: number;
  age: number;
  dur: number;
  color: string;
}

interface VisualBeam {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  age: number;
  dur: number;
  kind: 'thor' | 'lightning';
}

interface VisualFloat {
  x: number;
  y: number;
  text: string;
  color: string;
  age: number;
  dur: number;
}

interface VisualTrailDot {
  x: number;
  y: number;
  color: string;
  age: number;
  dur: number;
  r: number;
}

function buildTerrainCanvas(
  mapId: GunboundMapId,
  seed: number,
  mask: Uint8Array,
): HTMLCanvasElement {
  const def = GB_MAPS[mapId];
  const off = document.createElement('canvas');
  off.width = GB_GRID_W;
  off.height = GB_GRID_H;
  const ctx = off.getContext('2d');
  if (!ctx) return off;

  const img = ctx.createImageData(GB_GRID_W, GB_GRID_H);
  const data = img.data;

  const parseHex = (hex: string): [number, number, number] => {
    const clean = hex.replace('#', '');
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  };

  const crust = parseHex(def.crustColor);
  const soilT = parseHex(def.soilTop);
  const soilB = parseHex(def.soilBottom);
  const rock = parseHex(def.rockColor);

  for (let gx = 0; gx < GB_GRID_W; gx++) {
    let airAbove = 99;
    for (let gy = 0; gy < GB_GRID_H; gy++) {
      const idx = gy * GB_GRID_W + gx;
      if (mask[idx] === 1) {
        const p = idx * 4;
        const stripe = Math.sin(gx * 0.09 + gy * 0.04 + seed) * 0.5 + 0.5;
        const grain = (((gx * 37 + gy * 91 + seed * 13) & 15) / 15 - 0.5) * 18;
        let r = soilT[0];
        let g = soilT[1];
        let b = soilT[2];
        if (airAbove < 5) {
          r = crust[0];
          g = crust[1];
          b = crust[2];
        } else if (airAbove < 9) {
          r = Math.round(crust[0] * 0.45 + soilT[0] * 0.55);
          g = Math.round(crust[1] * 0.45 + soilT[1] * 0.55);
          b = Math.round(crust[2] * 0.45 + soilT[2] * 0.55);
        } else if (airAbove < 42) {
          const t = Math.min(1, (airAbove - 9) / 33);
          r = soilT[0] + (soilB[0] - soilT[0]) * t + stripe * 10;
          g = soilT[1] + (soilB[1] - soilT[1]) * t + stripe * 8;
          b = soilT[2] + (soilB[2] - soilT[2]) * t + stripe * 6;
        } else {
          const t = Math.min(1, (airAbove - 42) / 36);
          r = soilB[0] + (rock[0] - soilB[0]) * t + stripe * 12;
          g = soilB[1] + (rock[1] - soilB[1]) * t + stripe * 12;
          b = soilB[2] + (rock[2] - soilB[2]) * t + stripe * 12;
        }
        data[p] = Math.max(0, Math.min(255, Math.round(r + grain)));
        data[p + 1] = Math.max(0, Math.min(255, Math.round(g + grain)));
        data[p + 2] = Math.max(0, Math.min(255, Math.round(b + grain)));
        data[p + 3] = 255;
        airAbove += 1;
      } else {
        airAbove = 0;
      }
    }
  }

  ctx.putImageData(img, 0, 0);
  return off;
}

function carveTerrainCanvas(off: HTMLCanvasElement, c: GunboundCrater): void {
  const ctx = off.getContext('2d');
  if (!ctx) return;
  const cx = c.x / GB_TERRAIN_SCALE;
  const cy = c.y / GB_TERRAIN_SCALE;
  const r = c.r / GB_TERRAIN_SCALE;

  // Draw subtle scorched crater rim only on existing solid pixels
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = 'rgba(20, 14, 10, 0.55)';
  ctx.beginPath();
  ctx.arc(cx, cy, r + 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Punch hole through terrain
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawMobile(
  ctx: CanvasRenderingContext2D,
  pl: GunboundPlayerPublic,
  isActive: boolean,
  isMe: boolean,
  nowSec: number,
  displayAngle: number,
  displayFacing: 1 | -1,
): void {
  const def = GB_MOBILES[pl.mobile];
  const teamColor = pl.team === 'red' ? '#ef4444' : '#3b82f6';
  const barrelRad = (displayAngle * Math.PI) / 180;

  ctx.save();
  ctx.translate(pl.x, pl.y);

  // Subtle shadow under wheels
  ctx.fillStyle = 'rgba(0,0,0,0.34)';
  ctx.beginPath();
  ctx.ellipse(0, 0, 22, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  // Tilt body to match ground slope
  ctx.save();
  ctx.rotate((pl.slopeDeg * Math.PI) / 180 * 0.65);

  // Mirror horizontally for facing direction
  ctx.save();
  ctx.scale(displayFacing, 1);

  // Cannon / turret arm
  ctx.save();
  ctx.translate(2, -16);
  ctx.rotate(-barrelRad);
  if (pl.mobile === 'armor') {
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, -5, 28, 10);
    ctx.fillStyle = def.accentColor;
    ctx.fillRect(21, -6, 8, 12);
  } else if (pl.mobile === 'aduka') {
    ctx.fillStyle = '#581c87';
    ctx.fillRect(0, -4, 26, 8);
    ctx.fillStyle = '#c084fc';
    ctx.beginPath();
    ctx.moveTo(26, -7);
    ctx.lineTo(35, 0);
    ctx.lineTo(26, 7);
    ctx.closePath();
    ctx.fill();
  } else if (pl.mobile === 'boomer') {
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(14, 0, 11, -0.9, 0.9);
    ctx.stroke();
  } else if (pl.mobile === 'lightning') {
    ctx.fillStyle = '#0ea5e9';
    ctx.fillRect(0, -3, 25, 6);
    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.arc(26, 0, 5, 0, Math.PI * 2);
    ctx.fill();
  } else if (pl.mobile === 'bigfoot') {
    ctx.fillStyle = '#3f6212';
    ctx.fillRect(-4, -9, 24, 18);
    ctx.fillStyle = '#fb923c';
    ctx.fillRect(19, -7, 5, 5);
    ctx.fillRect(19, 2, 5, 5);
  } else {
    // Mage twin staves
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(0, -4, 24, 8);
    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.arc(26, 0, 5.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Chassis silhouettes tailored to each classic GunBound mobile
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2;

  if (pl.mobile === 'armor') {
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.roundRect(-21, -11, 42, 12, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = def.primaryColor;
    ctx.beginPath();
    ctx.roundRect(-16, -24, 30, 16, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = teamColor;
    ctx.fillRect(-10, -21, 18, 5);
  } else if (pl.mobile === 'mage') {
    // Hovering energy pod
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.ellipse(0, -3, 18, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = def.primaryColor;
    ctx.beginPath();
    ctx.arc(0, -16, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = teamColor;
    ctx.beginPath();
    ctx.arc(6, -18, 6, 0, Math.PI * 2);
    ctx.fill();
  } else if (pl.mobile === 'aduka') {
    // Biomechanical beetle carapace
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(-20, -10, 40, 11, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#4c1d95';
    ctx.beginPath();
    ctx.ellipse(0, -17, 19, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#c084fc';
    ctx.beginPath();
    ctx.arc(8, -19, 5, 0, Math.PI * 2);
    ctx.fill();
  } else if (pl.mobile === 'boomer') {
    // Agile tribal wind-glider
    ctx.fillStyle = '#451a03';
    ctx.fillRect(-18, -8, 36, 9);
    ctx.fillStyle = '#a16207';
    ctx.beginPath();
    ctx.moveTo(-18, -8);
    ctx.lineTo(-4, -26);
    ctx.lineTo(14, -18);
    ctx.lineTo(18, -8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#facc15';
    ctx.fillRect(-6, -18, 12, 4);
  } else if (pl.mobile === 'lightning') {
    // Sleek tesla dome walker
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(-19, -9, 38, 10, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#0284c7';
    ctx.beginPath();
    ctx.arc(0, -16, 15, Math.PI, 0);
    ctx.lineTo(15, -9);
    ctx.lineTo(-15, -9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(0, -16, 5, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Bigfoot chunky missile rig
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(-12, -7, 8, 0, Math.PI * 2);
    ctx.arc(12, -7, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = def.primaryColor;
    ctx.beginPath();
    ctx.roundRect(-21, -28, 38, 22, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fb923c';
    ctx.fillRect(-16, -24, 16, 6);
  }

  // Team crest dot on chassis
  ctx.fillStyle = teamColor;
  ctx.beginPath();
  ctx.arc(0, -11, 3.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore(); // end facing flip
  ctx.restore(); // end slope tilt

  // Shield aura bubble (Mage / Lightning)
  if (pl.shield > 0) {
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, -15, 29, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Active turn floating marker arrow
  if (isActive) {
    const bob = Math.sin(nowSec * 6) * 5;
    ctx.fillStyle = isMe ? '#fde047' : '#fb7185';
    ctx.beginPath();
    ctx.moveTo(0, -56 + bob);
    ctx.lineTo(-9, -70 + bob);
    ctx.lineTo(9, -70 + bob);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // HP + Shield bar + Nameplate
  const barW = 48;
  ctx.fillStyle = 'rgba(15,23,42,0.85)';
  ctx.fillRect(-barW / 2 - 1, -48, barW + 2, 7);
  ctx.fillStyle = pl.team === 'red' ? '#f87171' : '#38bdf8';
  ctx.fillRect(-barW / 2, -47, Math.max(0, (pl.hp / pl.maxHp) * barW), 5);
  if (pl.maxShield > 0 && pl.shield > 0) {
    ctx.fillStyle = '#a5f3fc';
    ctx.fillRect(-barW / 2, -51, Math.max(0, (pl.shield / pl.maxShield) * barW), 3);
  }
  const labelName = pl.isBot ? `${pl.name.slice(0, 10)} [BOT]` : pl.name.slice(0, 12);
  ctx.font = isMe ? '700 12px sans-serif' : '600 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(0,0,0,0.85)';
  ctx.fillText(labelName, 1, 16);
  ctx.fillStyle = isMe ? '#fde047' : pl.team === 'red' ? '#fecaca' : '#bfdbfe';
  ctx.fillText(labelName, 0, 15);

  ctx.restore();
}

export function GunboundGame({
  initialState,
  myPlayerId,
  onToast,
  onRequestQuit,
}: GunboundGameProps) {
  const [hud, setHud] = useState<GunboundPublicState>(initialState);
  const [muted, setMuted] = useState(() => gunboundAudio.isMuted());
  const [chargePower, setChargePower] = useState<number>(0);
  const [isCharging, setIsCharging] = useState(false);
  const [showOptionsModal, setShowOptionsModal] = useState(false);
  const [raonFrame, setRaonFrame] = useState(0);
  const [optBtnPhase, setOptBtnPhase] = useState<'normal' | 'ride' | 'click'>('normal');
  const [quitBtnPhase, setQuitBtnPhase] = useState<'normal' | 'ride' | 'click'>('normal');
  const [localAngle, setLocalAngle] = useState<number>(() => {
    const me0 = initialState.players.find((p) => p.playerId === myPlayerId);
    return me0?.angle ?? 38;
  });
  const [localFacing, setLocalFacing] = useState<1 | -1>(() => {
    const me0 = initialState.players.find((p) => p.playerId === myPlayerId);
    return me0?.facing ?? 1;
  });

  useEffect(() => {
    const t = window.setInterval(() => {
      setRaonFrame((f) => (f + 1) % 4);
    }, 240);
    return () => window.clearInterval(t);
  }, []);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<GunboundPublicState>(initialState);
  const terrainMaskRef = useRef<Uint8Array | null>(null);
  const terrainCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const appliedCraterIdsRef = useRef<Set<number>>(new Set());
  const terrainKeyRef = useRef<string>('');
  const seenEventsRef = useRef<Set<string>>(new Set());
  const explosionsRef = useRef<VisualExplosion[]>([]);
  const beamsRef = useRef<VisualBeam[]>([]);
  const floatsRef = useRef<VisualFloat[]>([]);
  const trailRef = useRef<VisualTrailDot[]>([]);
  const shakeRef = useRef(0);

  const chargeRef = useRef<{ active: boolean; val: number; dir: 1 | -1 }>({
    active: false,
    val: 0,
    dir: 1,
  });
  const moveHoldRef = useRef<-1 | 0 | 1>(0);
  const aimHoldRef = useRef<-1 | 0 | 1>(0);
  const localAngleRef = useRef(localAngle);
  localAngleRef.current = localAngle;
  const localFacingRef = useRef<1 | -1>(localFacing);
  localFacingRef.current = localFacing;
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; power: number }>({
    active: false,
    startX: 0,
    startY: 0,
    power: 0,
  });
  const lastHudSyncRef = useRef(0);
  const lastHudSigRef = useRef('');
  const endedSfxPlayedRef = useRef(false);

  const me = useMemo(
    () => hud.players.find((p) => p.playerId === myPlayerId) ?? null,
    [hud.players, myPlayerId],
  );
  const isMyTurn = Boolean(
    hud.phase === 'playing' &&
      hud.turnPhase === 'aim' &&
      hud.activePlayerId === myPlayerId &&
      me?.alive,
  );
  const myMobileDef = me ? GB_MOBILES[me.mobile] : null;
  const ssReady = Boolean(me && myMobileDef && me.turnsTaken >= myMobileDef.ssUnlockTurn);

  const ensureTerrainInit = useCallback((st: GunboundPublicState) => {
    const key = `${st.mapId}:${st.seed}`;
    if (terrainKeyRef.current !== key || !terrainMaskRef.current || !terrainCanvasRef.current) {
      terrainKeyRef.current = key;
      const mask = buildGunboundTerrainMask(st.mapId, st.seed);
      const off = buildTerrainCanvas(st.mapId, st.seed, mask);
      terrainMaskRef.current = mask;
      terrainCanvasRef.current = off;
      appliedCraterIdsRef.current.clear();
    }
    const mask = terrainMaskRef.current;
    const off = terrainCanvasRef.current;
    if (mask && off && st.craters && st.craters.length > 0) {
      for (const c of st.craters) {
        if (appliedCraterIdsRef.current.has(c.id)) continue;
        appliedCraterIdsRef.current.add(c.id);
        carveTerrainMask(mask, c.x, c.y, c.r);
        carveTerrainCanvas(off, c);
      }
    }
  }, []);

  const ingestEvents = useCallback((events: GunboundEventPublic[]) => {
    for (const ev of events) {
      if (seenEventsRef.current.has(ev.id)) continue;
      seenEventsRef.current.add(ev.id);
      if (seenEventsRef.current.size > 260) {
        const first = seenEventsRef.current.values().next().value;
        if (first) seenEventsRef.current.delete(first);
      }
      if (ev.sfx) {
        gunboundAudio.play(ev.sfx);
      }
      if (ev.kind === 'explosion') {
        explosionsRef.current.push({
          x: ev.x,
          y: ev.y,
          r: ev.r ?? 48,
          age: 0,
          dur: 0.42,
          color: '#fb923c',
        });
        shakeRef.current = Math.max(shakeRef.current, Math.min(10, (ev.r ?? 48) * 0.14));
      } else if (ev.kind === 'thor_beam' && ev.tx !== undefined && ev.ty !== undefined) {
        beamsRef.current.push({
          x1: ev.x,
          y1: ev.y,
          x2: ev.tx,
          y2: ev.ty,
          age: 0,
          dur: 0.45,
          kind: 'thor',
        });
        explosionsRef.current.push({
          x: ev.tx,
          y: ev.ty,
          r: ev.r ?? 54,
          age: 0,
          dur: 0.42,
          color: '#c084fc',
        });
        shakeRef.current = Math.max(shakeRef.current, 8);
      } else if (ev.kind === 'lightning' && ev.tx !== undefined && ev.ty !== undefined) {
        beamsRef.current.push({
          x1: ev.x,
          y1: ev.y,
          x2: ev.tx,
          y2: ev.ty,
          age: 0,
          dur: 0.36,
          kind: 'lightning',
        });
        explosionsRef.current.push({
          x: ev.tx,
          y: ev.ty,
          r: ev.r ?? 46,
          age: 0,
          dur: 0.36,
          color: '#38bdf8',
        });
        shakeRef.current = Math.max(shakeRef.current, 6);
      } else if (ev.kind === 'bunge') {
        floatsRef.current.push({
          x: ev.x,
          y: ev.y - 20,
          text: 'BUNGE!',
          color: '#38bdf8',
          age: 0,
          dur: 1.5,
        });
        shakeRef.current = Math.max(shakeRef.current, 9);
      } else if (ev.kind === 'teleport') {
        explosionsRef.current.push({
          x: ev.x,
          y: ev.y,
          r: 44,
          age: 0,
          dur: 0.4,
          color: '#38bdf8',
        });
      } else if ((ev.kind === 'float' || ev.kind === 'heal') && ev.text) {
        floatsRef.current.push({
          x: ev.x,
          y: ev.y,
          text: ev.text,
          color: ev.color ?? '#fde047',
          age: 0,
          dur: 1.15,
        });
      }
    }
  }, []);

  const applySnapshot = useCallback(
    (incoming: GunboundPublicState) => {
      ensureTerrainInit(incoming);
      stateRef.current = incoming;
      ingestEvents(incoming.events ?? []);

      const meServer = incoming.players.find((p) => p.playerId === myPlayerId);
      if (meServer && incoming.activePlayerId !== myPlayerId) {
        setLocalAngle(Math.round(meServer.angle));
        setLocalFacing(meServer.facing);
      }
      if (incoming.phase === 'ended' && !endedSfxPlayedRef.current) {
        endedSfxPlayedRef.current = true;
        gunboundAudio.play('win', 0.4);
      }

      const now = performance.now();
      const sig = `${incoming.phase}|${incoming.turnNumber}|${incoming.activePlayerId}|${incoming.turnPhase}|${Math.ceil(incoming.turnTimeLeftMs / 1000)}|${incoming.windPower}|${incoming.thorLevel}|${incoming.players.map((p) => `${p.hp}:${p.shield}:${p.alive ? 1 : 0}:${p.selectedShot}:${p.activeItem ?? ''}:${p.delay}`).join(',')}`;
      if (sig !== lastHudSigRef.current || now - lastHudSyncRef.current >= 120) {
        lastHudSigRef.current = sig;
        lastHudSyncRef.current = now;
        setHud(incoming);
      }
    },
    [ensureTerrainInit, ingestEvents, myPlayerId],
  );

  useEffect(() => {
    applySnapshot(initialState);
  }, [initialState, applySnapshot]);

  useEffect(() => {
    const socket = getSocket();
    const onState = (payload: { gunbound?: GunboundPublicState }) => {
      if (!payload?.gunbound) return;
      applySnapshot(payload.gunbound);
    };
    socket.on('gunbound:state', onState);
    return () => {
      socket.off('gunbound:state', onState);
    };
  }, [applySnapshot]);

  const sendInput = useCallback((moveDir: -1 | 0 | 1, aimDir: -1 | 0 | 1, angle?: number) => {
    getSocket().emit('gunbound:input', { moveDir, aimDir, angle });
  }, []);

  const emitFire = useCallback(
    (power: number) => {
      if (!isMyTurn) return;
      const p = Math.max(8, Math.min(100, Math.round(power * 10) / 10));
      gunboundAudio.unlock();
      getSocket().emit(
        'gunbound:fire',
        { power: p, angle: localAngleRef.current, facing: localFacingRef.current },
        (res?: AckResp) => {
          if (res && !res.ok && res.error) onToast?.(res.error, 'warning');
        },
      );
    },
    [isMyTurn, onToast],
  );

  const handleSelectShot = useCallback(
    (shot: GunboundShotType) => {
      if (!isMyTurn) return;
      gunboundAudio.play('tick');
      getSocket().emit('gunbound:selectShot', { shot }, (res?: AckResp) => {
        if (res && !res.ok && res.error) onToast?.(res.error, 'warning');
      });
    },
    [isMyTurn, onToast],
  );

  const handleUseItem = useCallback(
    (itemId: GunboundItemId) => {
      if (!isMyTurn) return;
      getSocket().emit('gunbound:useItem', { itemId }, (res?: AckResp) => {
        if (res && !res.ok && res.error) onToast?.(res.error, 'warning');
      });
    },
    [isMyTurn, onToast],
  );

  const handlePass = useCallback(() => {
    if (!isMyTurn) return;
    getSocket().emit('gunbound:pass', {}, (res?: AckResp) => {
      if (res && !res.ok && res.error) onToast?.(res.error, 'warning');
    });
  }, [isMyTurn, onToast]);

  const startCharge = useCallback(() => {
    if (!isMyTurn || chargeRef.current.active) return;
    gunboundAudio.unlock();
    chargeRef.current = { active: true, val: 6, dir: 1 };
    setIsCharging(true);
    setChargePower(6);
  }, [isMyTurn]);

  const releaseCharge = useCallback(() => {
    if (!chargeRef.current.active) return;
    const p = chargeRef.current.val;
    chargeRef.current.active = false;
    setIsCharging(false);
    setChargePower(p);
    emitFire(p);
  }, [emitFire]);

  // Cancel charge cleanly if turn changes
  useEffect(() => {
    if (!isMyTurn && chargeRef.current.active) {
      chargeRef.current.active = false;
      setIsCharging(false);
      setChargePower(0);
    }
    if (!isMyTurn && (moveHoldRef.current !== 0 || aimHoldRef.current !== 0)) {
      moveHoldRef.current = 0;
      aimHoldRef.current = 0;
    }
  }, [isMyTurn]);

  // Keyboard controls (Arrows / WASD / Space / 1-3 / P)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      if (!isMyTurn) return;

      const k = e.key.toLowerCase();
      if (e.code === 'ArrowLeft' || k === 'a') {
        e.preventDefault();
        if (moveHoldRef.current !== -1) {
          moveHoldRef.current = -1;
          setLocalFacing(-1);
          sendInput(-1, aimHoldRef.current, localAngleRef.current);
        }
      } else if (e.code === 'ArrowRight' || k === 'd') {
        e.preventDefault();
        if (moveHoldRef.current !== 1) {
          moveHoldRef.current = 1;
          setLocalFacing(1);
          sendInput(1, aimHoldRef.current, localAngleRef.current);
        }
      } else if (e.code === 'ArrowUp' || k === 'w') {
        e.preventDefault();
        if (aimHoldRef.current !== 1) {
          aimHoldRef.current = 1;
          sendInput(moveHoldRef.current, 1);
        }
      } else if (e.code === 'ArrowDown' || k === 's') {
        e.preventDefault();
        if (aimHoldRef.current !== -1) {
          aimHoldRef.current = -1;
          sendInput(moveHoldRef.current, -1);
        }
      } else if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        startCharge();
      } else if (k === '1') {
        handleSelectShot('s1');
      } else if (k === '2') {
        handleSelectShot('s2');
      } else if (k === '3') {
        handleSelectShot('ss');
      } else if (k === 'p') {
        handlePass();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (e.code === 'ArrowLeft' || k === 'a' || e.code === 'ArrowRight' || k === 'd') {
        if (moveHoldRef.current !== 0) {
          moveHoldRef.current = 0;
          sendInput(0, aimHoldRef.current, localAngleRef.current);
        }
      } else if (e.code === 'ArrowUp' || k === 'w' || e.code === 'ArrowDown' || k === 's') {
        if (aimHoldRef.current !== 0) {
          aimHoldRef.current = 0;
          sendInput(moveHoldRef.current, 0, localAngleRef.current);
        }
      } else if (e.code === 'Space') {
        e.preventDefault();
        releaseCharge();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [handlePass, handleSelectShot, isMyTurn, releaseCharge, sendInput, startCharge]);

  // Direct Canvas Drag-to-Aim (classic GunBound Drag mode works with mouse & touch!)
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isMyTurn || !me || !myMobileDef) return;
    gunboundAudio.unlock();
    const rect = e.currentTarget.getBoundingClientRect();
    const wx = ((e.clientX - rect.left) / rect.width) * GB_WORLD_W;
    const wy = ((e.clientY - rect.top) / rect.height) * GB_WORLD_H;
    dragRef.current = { active: true, startX: wx, startY: wy, power: 0 };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current.active || !isMyTurn || !me || !myMobileDef) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const wx = ((e.clientX - rect.left) / rect.width) * GB_WORLD_W;
    const wy = ((e.clientY - rect.top) / rect.height) * GB_WORLD_H;
    // Pull backwards like a slingshot to aim forward
    const dx = dragRef.current.startX - wx;
    const dy = dragRef.current.startY - wy;
    const dist = Math.hypot(dx, dy);
    if (dist < 14) {
      dragRef.current.power = 0;
      setChargePower(0);
      return;
    }
    const facing: 1 | -1 = dx >= 0 ? 1 : -1;
    const rawDeg = (Math.atan2(-dy, Math.abs(dx)) * 180) / Math.PI;
    const clampedDeg = Math.max(myMobileDef.angleMin, Math.min(myMobileDef.angleMax, rawDeg));
    const power = Math.max(8, Math.min(100, (dist / 240) * 100));
    dragRef.current.power = power;
    setLocalFacing(facing);
    setLocalAngle(Math.round(clampedDeg));
    setChargePower(power);
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current.active) return;
    const p = dragRef.current.power;
    dragRef.current.active = false;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    if (p >= 10 && isMyTurn) {
      emitFire(p);
    }
    setChargePower(0);
  };

  // Main 60fps Canvas Render Loop
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();

    const loop = (ts: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;
      const nowSec = ts / 1000;

      // Smooth hold-angle & power charge bar updates
      const st = stateRef.current;
      const activeMe = st.players.find((p) => p.playerId === myPlayerId);
      if (activeMe && st.activePlayerId === myPlayerId && st.turnPhase === 'aim') {
        const def = GB_MOBILES[activeMe.mobile];
        if (aimHoldRef.current !== 0) {
          const nextA = Math.max(
            def.angleMin,
            Math.min(def.angleMax, localAngleRef.current + aimHoldRef.current * 44 * dt),
          );
          localAngleRef.current = nextA;
          setLocalAngle(Math.round(nextA));
        }
      }
      if (chargeRef.current.active) {
        let v = chargeRef.current.val + chargeRef.current.dir * 66 * dt;
        if (v >= 100) {
          v = 100;
          chargeRef.current.dir = -1;
        } else if (v <= 6) {
          v = 6;
          chargeRef.current.dir = 1;
        }
        chargeRef.current.val = v;
        setChargePower(v);
      }

      shakeRef.current = Math.max(0, shakeRef.current - dt * 22);

      // Update FX lifetimes
      for (let i = explosionsRef.current.length - 1; i >= 0; i--) {
        explosionsRef.current[i].age += dt;
        if (explosionsRef.current[i].age >= explosionsRef.current[i].dur) {
          explosionsRef.current.splice(i, 1);
        }
      }
      for (let i = beamsRef.current.length - 1; i >= 0; i--) {
        beamsRef.current[i].age += dt;
        if (beamsRef.current[i].age >= beamsRef.current[i].dur) {
          beamsRef.current.splice(i, 1);
        }
      }
      for (let i = floatsRef.current.length - 1; i >= 0; i--) {
        floatsRef.current[i].age += dt;
        floatsRef.current[i].y -= dt * 36;
        if (floatsRef.current[i].age >= floatsRef.current[i].dur) {
          floatsRef.current.splice(i, 1);
        }
      }
      for (let i = trailRef.current.length - 1; i >= 0; i--) {
        trailRef.current[i].age += dt;
        if (trailRef.current[i].age >= trailRef.current[i].dur) {
          trailRef.current.splice(i, 1);
        }
      }

      // Emit smoke trails for flying projectiles
      for (const pr of st.projectiles) {
        if (Math.random() < 0.7) {
          trailRef.current.push({
            x: pr.x,
            y: pr.y,
            color: pr.isTeleport
              ? '#38bdf8'
              : pr.golden
                ? '#facc15'
                : pr.team === 'red'
                  ? 'rgba(254,202,202,0.85)'
                  : 'rgba(191,219,254,0.85)',
            age: 0,
            dur: 0.42,
            r: pr.golden ? 5 : 3.5,
          });
        }
      }

      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (canvas && ctx) {
        const mDef = GB_MAPS[st.mapId];
        ctx.save();
        const sx = shakeRef.current > 0 ? (Math.random() - 0.5) * shakeRef.current * 2 : 0;
        const sy = shakeRef.current > 0 ? (Math.random() - 0.5) * shakeRef.current * 2 : 0;
        ctx.translate(sx, sy);

        // 1. Rich sky gradient
        const sky = ctx.createLinearGradient(0, 0, 0, GB_WORLD_H);
        sky.addColorStop(0, mDef.skyTop);
        sky.addColorStop(0.58, mDef.skyMid);
        sky.addColorStop(1, mDef.skyBottom);
        ctx.fillStyle = sky;
        ctx.fillRect(-16, -16, GB_WORLD_W + 32, GB_WORLD_H + 32);

        // 2. Warm sun glow
        const sunX = GB_WORLD_W * 0.78;
        const sunY = 128;
        const sunGrad = ctx.createRadialGradient(sunX, sunY, 18, sunX, sunY, 150);
        sunGrad.addColorStop(0, mDef.sunColor);
        sunGrad.addColorStop(0.4, 'rgba(255,255,255,0.3)');
        sunGrad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = sunGrad;
        ctx.beginPath();
        ctx.arc(sunX, sunY, 150, 0, Math.PI * 2);
        ctx.fill();

        // 3. Drifting parallax clouds
        ctx.fillStyle = mDef.cloudColor;
        for (let i = 0; i < 6; i++) {
          const cx = ((i * 310 + nowSec * (8 + (i % 3) * 4)) % (GB_WORLD_W + 240)) - 120;
          const cy = 96 + (i % 3) * 58;
          ctx.beginPath();
          ctx.ellipse(cx, cy, 58, 20, 0, 0, Math.PI * 2);
          ctx.ellipse(cx + 34, cy - 10, 40, 22, 0, 0, Math.PI * 2);
          ctx.ellipse(cx - 32, cy - 4, 34, 16, 0, 0, Math.PI * 2);
          ctx.fill();
        }

        // 4. Thor's Hammer Orbital Satellite in upper sky
        ctx.save();
        ctx.translate(st.thorX, st.thorY);
        const thorGlow = 0.25 + 0.1 * st.thorLevel + Math.sin(nowSec * 5) * 0.08;
        ctx.fillStyle = `rgba(168, 85, 247, ${thorGlow})`;
        ctx.beginPath();
        ctx.arc(0, 0, 34 + st.thorLevel * 3, 0, Math.PI * 2);
        ctx.fill();
        // Solar wings
        ctx.fillStyle = '#334155';
        ctx.fillRect(-46, -6, 92, 12);
        ctx.fillStyle = '#60a5fa';
        ctx.fillRect(-43, -4, 24, 8);
        ctx.fillRect(19, -4, 24, 8);
        // Core body
        ctx.fillStyle = '#1e1b4b';
        ctx.strokeStyle = '#c084fc';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 15, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Core emitter
        ctx.fillStyle = st.thorLevel >= 4 ? '#facc15' : '#e9d5ff';
        ctx.beginPath();
        ctx.arc(0, 11, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = '800 10px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`T${st.thorLevel}`, 0, 3.5);
        ctx.restore();

        // 5. Destructible terrain canvas scaled cleanly to world
        if (terrainCanvasRef.current) {
          ctx.drawImage(terrainCanvasRef.current, 0, 0, GB_WORLD_W, GB_WORLD_H);
        }

        // 6. Animated water / lava chasm along bottom edge
        const waterY = GB_WORLD_H - 36;
        const wGrad = ctx.createLinearGradient(0, waterY, 0, GB_WORLD_H + 16);
        wGrad.addColorStop(0, mDef.waterTop);
        wGrad.addColorStop(1, mDef.waterBottom);
        ctx.fillStyle = wGrad;
        ctx.beginPath();
        ctx.moveTo(-20, GB_WORLD_H + 20);
        for (let wx = -20; wx <= GB_WORLD_W + 20; wx += 40) {
          const wy = waterY + Math.sin(wx * 0.02 + nowSec * 2.8) * 5;
          ctx.lineTo(wx, wy);
        }
        ctx.lineTo(GB_WORLD_W + 20, GB_WORLD_H + 20);
        ctx.closePath();
        ctx.fill();

        // 7. Short aiming arc preview for active player's turn
        if (
          st.phase === 'playing' &&
          st.turnPhase === 'aim' &&
          st.activePlayerId === myPlayerId &&
          activeMe?.alive
        ) {
          const ang = localAngleRef.current;
          const fac = localFacingRef.current;
          const rad = (ang * Math.PI) / 180;
          ctx.save();
          ctx.strokeStyle = 'rgba(254, 240, 138, 0.85)';
          ctx.lineWidth = 2.5;
          ctx.setLineDash([6, 6]);
          ctx.beginPath();
          ctx.moveTo(activeMe.x + fac * 22, activeMe.y - 20);
          ctx.lineTo(
            activeMe.x + fac * (22 + Math.cos(rad) * 76),
            activeMe.y - 20 - Math.sin(rad) * 76,
          );
          ctx.stroke();
          ctx.restore();
        }

        // 8. Players
        for (const pl of st.players) {
          if (!pl.alive) continue;
          const isMe = pl.playerId === myPlayerId;
          const isActive = pl.playerId === st.activePlayerId && st.phase === 'playing';
          const dispAngle = isMe && isActive && st.turnPhase === 'aim' ? localAngleRef.current : pl.angle;
          const dispFacing = isMe && isActive && st.turnPhase === 'aim' ? localFacingRef.current : pl.facing;
          drawMobile(ctx, pl, isActive, isMe, nowSec, dispAngle, dispFacing);
        }

        // 9. Projectile smoke trails
        for (const dot of trailRef.current) {
          const a = Math.max(0, 1 - dot.age / dot.dur);
          ctx.fillStyle = dot.color;
          ctx.globalAlpha = a * 0.72;
          ctx.beginPath();
          ctx.arc(dot.x, dot.y, dot.r * a, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;

        // 10. Projectiles
        for (const pr of st.projectiles) {
          ctx.save();
          ctx.translate(pr.x, pr.y);
          ctx.rotate(Math.atan2(pr.vy, pr.vx));
          if (pr.isTeleport) {
            ctx.fillStyle = '#38bdf8';
            ctx.beginPath();
            ctx.arc(0, 0, 8, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#e0f2fe';
            ctx.lineWidth = 2;
            ctx.stroke();
          } else if (pr.golden) {
            ctx.fillStyle = '#facc15';
            ctx.beginPath();
            ctx.arc(0, 0, 11, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 2.5;
            ctx.stroke();
          } else {
            ctx.fillStyle = pr.team === 'red' ? '#fef08a' : '#bae6fd';
            ctx.strokeStyle = '#0f172a';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.ellipse(0, 0, 9, 5, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
          ctx.restore();
        }

        // 11. Orbital Thor Beams & Lightning Strikes
        for (const b of beamsRef.current) {
          const alpha = Math.max(0, 1 - b.age / b.dur);
          ctx.save();
          ctx.strokeStyle =
            b.kind === 'thor'
              ? `rgba(192, 132, 252, ${alpha})`
              : `rgba(56, 189, 248, ${alpha})`;
          ctx.lineWidth = (b.kind === 'thor' ? 16 : 9) * alpha;
          ctx.beginPath();
          ctx.moveTo(b.x1, b.y1);
          const midCount = 5;
          for (let s = 1; s < midCount; s++) {
            const t = s / midCount;
            const jx = b.x1 + (b.x2 - b.x1) * t + (Math.random() - 0.5) * 32;
            const jy = b.y1 + (b.y2 - b.y1) * t;
            ctx.lineTo(jx, jy);
          }
          ctx.lineTo(b.x2, b.y2);
          ctx.stroke();
          ctx.strokeStyle = `rgba(255,255,255,${alpha})`;
          ctx.lineWidth = 3 * alpha;
          ctx.stroke();
          ctx.restore();
        }

        // 12. Explosions
        for (const ex of explosionsRef.current) {
          const t = ex.age / ex.dur;
          const r = ex.r * (0.45 + 0.72 * t);
          ctx.save();
          ctx.globalAlpha = Math.max(0, 1 - t);
          ctx.fillStyle = ex.color;
          ctx.beginPath();
          ctx.arc(ex.x, ex.y, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fef9c3';
          ctx.beginPath();
          ctx.arc(ex.x, ex.y, r * 0.52, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // 13. Floating damage / BUNGE / BACKSHOT callouts
        ctx.textAlign = 'center';
        for (const fl of floatsRef.current) {
          const a = Math.max(0, 1 - fl.age / fl.dur);
          ctx.save();
          ctx.globalAlpha = a;
          ctx.font = fl.text.includes('BUNGE') || fl.text.includes('HẠ GỤC') ? '900 22px sans-serif' : '800 17px sans-serif';
          ctx.fillStyle = '#000';
          ctx.fillText(fl.text, fl.x + 2, fl.y + 2);
          ctx.fillStyle = fl.color;
          ctx.fillText(fl.text, fl.x, fl.y);
          ctx.restore();
        }

        ctx.restore();
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [myPlayerId]);

  const activePlayer = hud.players.find((p) => p.playerId === hud.activePlayerId) ?? null;
  const turnSec = Math.max(0, Math.ceil(hud.turnTimeLeftMs / 1000));
  const fuelPct = me ? Math.round((me.fuel / Math.max(1, me.maxFuel)) * 100) : 0;

  return (
    <div className="w-full max-w-[1440px] mx-auto flex flex-col gap-2 select-none px-1 sm:px-2">
      {/* Top Bar: Softnyx Thor's Hammer Steel Header · Turn Queue · Wind Compass · Actions */}
      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-gradient-to-b from-[#28395C] to-[#1A2640] border border-[#93A7C4]/45 shadow-md text-xs">
        {/* Mascot + Turn Order Queue */}
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <img
            src={`/assets/gunbound-ui/vc_anim_${raonFrame}.png`}
            alt="Raon"
            className="hidden sm:block w-6 h-8 object-contain shrink-0 drop-shadow"
            draggable={false}
          />
          <div className="flex items-center gap-1.5 min-w-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {hud.turnOrder.slice(0, 6).map((pid, idx) => {
              const p = hud.players.find((x) => x.playerId === pid);
              if (!p) return null;
              const current = pid === hud.activePlayerId;
              return (
                <div
                  key={pid}
                  className={`px-2 py-1 rounded-lg border shrink-0 whitespace-nowrap flex items-center gap-1 font-semibold ${
                    current
                      ? 'bg-amber-400/20 border-amber-300 text-amber-100'
                      : 'bg-[#121C32]/75 border-[#93A7C4]/25 text-slate-200'
                  }`}
                >
                  <span className="font-mono text-[10px] text-[#B8C5D8]">{idx + 1}.</span>
                  <span className={p.team === 'red' ? 'text-red-300' : 'text-sky-300'}>
                    {p.name.slice(0, 8)}
                    {p.isBot ? ' [BOT]' : ''}
                  </span>
                  <span className="font-mono text-[10px] text-[#93A7C4] tabular-nums">
                    {p.delay}d
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Center Wind Compass + Turn Clock + Thor Lv + Turn Mode */}
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="flex items-center gap-1.5 text-amber-200 font-mono font-bold tabular-nums">
            <Wind className="w-4 h-4 text-sky-300" />
            <div className="relative w-7 h-7 rounded-full bg-[#121C32] border border-[#93A7C4]/50 flex items-center justify-center">
              <span
                className="block w-4 h-0.5 bg-sky-300 rounded-full origin-center"
                style={{
                  transform: `rotate(${-hud.windAngleDeg}deg)`,
                  opacity: hud.windPower === 0 ? 0.25 : 1,
                }}
              />
            </div>
            <span className="text-sm text-sky-200 min-w-[2ch]">{hud.windPower}</span>
          </div>

          <span className="text-[#93A7C4]/45" aria-hidden="true">·</span>

          <div
            className={`font-mono font-extrabold text-sm tabular-nums ${
              turnSec <= 5 && hud.turnPhase === 'aim' ? 'text-red-400' : 'text-amber-300'
            }`}
          >
            {turnSec}s
          </div>

          <span className="hidden md:inline text-[#93A7C4]/45" aria-hidden="true">·</span>

          <div className="hidden md:flex items-center gap-1 font-mono font-bold text-purple-200 tabular-nums whitespace-nowrap">
            <Zap className="w-3.5 h-3.5 text-purple-300" />
            <span>Thor Lv.{hud.thorLevel}</span>
          </div>

          <span className="hidden xl:inline text-[11px] font-semibold text-[#B8C5D8] whitespace-nowrap">
            · {hud.turnOrderMode === 'team_alternate' ? 'Đỏ ↔ Xanh' : 'Delay'}
          </span>
        </div>

        {/* Right Launcher Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              const next = !muted;
              gunboundAudio.setMuted(next);
              setMuted(next);
            }}
            className="h-8 w-8 rounded-lg bg-[#1A2640] hover:bg-[#3C547D] border border-[#93A7C4]/35 flex items-center justify-center text-[#E2E8F0]"
            title={muted ? 'Bật tiếng' : 'Tắt tiếng'}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => setShowOptionsModal(true)}
            onMouseEnter={() => setOptBtnPhase('ride')}
            onMouseLeave={() => setOptBtnPhase('normal')}
            onMouseDown={() => setOptBtnPhase('click')}
            onMouseUp={() => setOptBtnPhase('ride')}
            className="hidden sm:inline-flex items-center rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 cursor-pointer shrink-0"
            aria-label="Hướng dẫn & Bảng đội"
            title="Bảng đội & Điều khiển"
          >
            <img
              src={`/assets/gunbound-ui/option_${optBtnPhase}.png`}
              alt="Option"
              className="h-[26px] w-auto block select-none pointer-events-none"
              draggable={false}
            />
          </button>
          {onRequestQuit && (
            <button
              type="button"
              onClick={onRequestQuit}
              onMouseEnter={() => setQuitBtnPhase('ride')}
              onMouseLeave={() => setQuitBtnPhase('normal')}
              onMouseDown={() => setQuitBtnPhase('click')}
              onMouseUp={() => setQuitBtnPhase('ride')}
              className="inline-flex items-center rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-red-300 cursor-pointer shrink-0"
              aria-label="Thoát trận"
              title="Thoát trận"
            >
              <img
                src={`/assets/gunbound-ui/cancel_${quitBtnPhase}.png`}
                alt="Thoát"
                className="h-[26px] w-auto block select-none pointer-events-none"
                draggable={false}
              />
            </button>
          )}
        </div>
      </div>

      {/* Main Sky-Island Destructible Canvas */}
      <div className="relative w-full aspect-[1600/820] max-h-[calc(100dvh-235px)] mx-auto rounded-2xl overflow-hidden border-2 border-[#93A7C4]/50 shadow-2xl bg-sky-900">
        <canvas
          ref={canvasRef}
          width={GB_WORLD_W}
          height={GB_WORLD_H}
          onPointerDown={handleCanvasPointerDown}
          onPointerMove={handleCanvasPointerMove}
          onPointerUp={handleCanvasPointerUp}
          onPointerCancel={handleCanvasPointerUp}
          className="w-full h-full block touch-none cursor-crosshair"
        />

        {/* Quiet Turn Status Label */}
        {hud.phase === 'playing' && activePlayer && (
          <div className="pointer-events-none absolute top-2.5 left-1/2 -translate-x-1/2 px-3 py-1 rounded-lg bg-[#1A2640]/85 border border-[#93A7C4]/40 text-xs font-bold text-white whitespace-nowrap shadow">
            {isMyTurn
              ? `Lượt của bạn (${GB_MOBILES[activePlayer.mobile].name}) — Kéo chuột/chạm để ngắm hoặc giữ Space bắn`
              : activePlayer.isBot
                ? `${activePlayer.name} [BOT] (${GB_MOBILES[activePlayer.mobile].name}) đang ngắm bắn...`
                : `Đang đến lượt ${activePlayer.name} (${GB_MOBILES[activePlayer.mobile].name})`}
          </div>
        )}

        {/* Match End Overlay (Classic Softnyx Dialog Card) */}
        {hud.phase === 'ended' && (
          <div className="absolute inset-0 bg-slate-950/75 flex items-center justify-center p-4">
            <div className="rounded-xl overflow-hidden bg-gradient-to-b from-[#28395C] to-[#1A2640] border-2 border-[#B8C5D8]/60 shadow-2xl max-w-md w-full">
              <div
                className="h-2.5 w-full bg-repeat-x"
                style={{ backgroundImage: 'url(/assets/gunbound-ui/progress.png)', backgroundSize: 'auto 100%' }}
                aria-hidden="true"
              />
              <div className="p-5 flex items-center gap-4">
                <img
                  src="/assets/gunbound-ui/msgbox_prefix.png"
                  alt="Gunbound Mascot"
                  className="w-16 h-20 object-contain shrink-0 drop-shadow"
                  draggable={false}
                />
                <div className="min-w-0">
                  <div className="text-xl font-extrabold text-amber-300">
                    {hud.winnerTeam === 'red'
                      ? 'Đội Đỏ chiến thắng!'
                      : hud.winnerTeam === 'blue'
                        ? 'Đội Xanh chiến thắng!'
                        : 'Hòa nhau!'}
                  </div>
                  {hud.reason && <p className="text-sm text-[#DCE6F5] mt-1">{hud.reason}</p>}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Option / Teams Guide Modal */}
        {showOptionsModal && (
          <div className="absolute inset-0 z-30 bg-slate-950/75 flex items-center justify-center p-3">
            <div className="rounded-xl overflow-hidden bg-gradient-to-b from-[#28395C] to-[#19243D] border-2 border-[#B8C5D8]/65 shadow-2xl max-w-lg w-full text-xs text-[#E2E8F0]">
              <div className="px-4 py-2.5 bg-[#20304F] border-b border-[#93A7C4]/35 flex items-center justify-between">
                <span className="font-extrabold text-sm text-white">
                  Gunbound Thor’s Hammer · Đội hình & Điều khiển
                </span>
                <button
                  type="button"
                  onClick={() => setShowOptionsModal(false)}
                  className="w-7 h-7 rounded-md bg-[#3C547D] hover:bg-[#4E6B9C] flex items-center justify-center text-white"
                  aria-label="Đóng"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div
                className="h-2 w-full bg-repeat-x"
                style={{ backgroundImage: 'url(/assets/gunbound-ui/progress.png)', backgroundSize: 'auto 100%' }}
                aria-hidden="true"
              />
              <div className="p-4 space-y-3">
                <div className="flex items-start gap-3">
                  <img
                    src="/assets/gunbound-ui/msgbox_prefix.png"
                    alt="Raon"
                    className="w-14 h-18 object-contain shrink-0"
                    draggable={false}
                  />
                  <div className="space-y-1 text-[#DCE6F5] leading-relaxed">
                    <div><strong>Di chuyển & Góc:</strong> Phím Trái/Phải hoặc nút trên cockpit; Phím Lên/Xuống đổi góc bắn.</div>
                    <div><strong>Nạp lực & Bắn:</strong> Giữ phím Space hoặc kéo trực tiếp trên màn hình / giữ nút BẮN.</div>
                    <div><strong>Đạn & Vật phẩm:</strong> Phím 1 / 2 / 3 đổi S1 / S2 / SS; F1-F5 dùng Dual, Tele, Máu, Gió, Sức mạnh.</div>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[#93A7C4]/25">
                  {(['red', 'blue'] as const).map((teamKey) => (
                    <div key={teamKey} className="rounded-lg bg-[#121C32]/80 border border-[#93A7C4]/25 p-2.5 space-y-1">
                      <div className={`font-bold ${teamKey === 'red' ? 'text-red-300' : 'text-sky-300'}`}>
                        {teamKey === 'red' ? 'Đội Đỏ' : 'Đội Xanh'}
                      </div>
                      {hud.players
                        .filter((p) => p.team === teamKey)
                        .map((p) => (
                          <div key={p.playerId} className="flex items-center justify-between gap-2 text-[11px]">
                            <span className={`truncate ${!p.alive ? 'line-through opacity-50' : ''}`}>
                              {p.name}{p.isBot ? ' [BOT]' : ''} · {GB_MOBILES[p.mobile].name}
                            </span>
                            <span className="font-mono text-amber-200 tabular-nums shrink-0">
                              {p.alive ? `${p.hp}HP` : 'KO'}
                            </span>
                          </div>
                        ))}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Classic GunBound Bottom Tactical Cockpit (Thor's Hammer Steel Chassis) */}
      <div className="rounded-xl bg-gradient-to-b from-[#233354] to-[#17233B] border border-[#93A7C4]/45 px-3 py-2 flex flex-wrap lg:flex-nowrap items-center justify-between gap-2.5 text-xs shadow-lg">
        {/* Left: Move + Angle + Shots */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={!isMyTurn}
              onPointerDown={() => {
                moveHoldRef.current = -1;
                setLocalFacing(-1);
                sendInput(-1, aimHoldRef.current, localAngleRef.current);
              }}
              onPointerUp={() => {
                moveHoldRef.current = 0;
                sendInput(0, aimHoldRef.current, localAngleRef.current);
              }}
              onPointerLeave={() => {
                if (moveHoldRef.current === -1) {
                  moveHoldRef.current = 0;
                  sendInput(0, aimHoldRef.current, localAngleRef.current);
                }
              }}
              className="h-10 w-10 sm:h-9 sm:w-9 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 border border-white/15 flex items-center justify-center text-white touch-none"
              aria-label="Di chuyển trái"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              disabled={!isMyTurn}
              onPointerDown={() => {
                moveHoldRef.current = 1;
                setLocalFacing(1);
                sendInput(1, aimHoldRef.current, localAngleRef.current);
              }}
              onPointerUp={() => {
                moveHoldRef.current = 0;
                sendInput(0, aimHoldRef.current, localAngleRef.current);
              }}
              onPointerLeave={() => {
                if (moveHoldRef.current === 1) {
                  moveHoldRef.current = 0;
                  sendInput(0, aimHoldRef.current, localAngleRef.current);
                }
              }}
              className="h-10 w-10 sm:h-9 sm:w-9 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 border border-white/15 flex items-center justify-center text-white touch-none"
              aria-label="Di chuyển phải"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>

          <div className="flex flex-col gap-0.5 min-w-[66px]">
            <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono tabular-nums">
              <span>Xăng</span>
              <span>{fuelPct}%</span>
            </div>
            <div className="w-16 h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div className="h-full bg-emerald-400" style={{ width: `${fuelPct}%` }} />
            </div>
          </div>

          <div className="flex items-center gap-1 font-mono font-extrabold text-amber-300 tabular-nums">
            <Crosshair className="w-4 h-4" />
            <button
              type="button"
              disabled={!isMyTurn}
              onClick={() => {
                if (!myMobileDef) return;
                const next = Math.max(myMobileDef.angleMin, localAngle - 2);
                setLocalAngle(next);
                sendInput(0, 0, next);
              }}
              className="h-9 w-9 sm:h-8 sm:w-6 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 border border-white/10 text-white"
            >
              -
            </button>
            <span className="min-w-[3.5ch] text-center text-sm">{Math.round(localAngle)}°</span>
            <button
              type="button"
              disabled={!isMyTurn}
              onClick={() => {
                if (!myMobileDef) return;
                const next = Math.min(myMobileDef.angleMax, localAngle + 2);
                setLocalAngle(next);
                sendInput(0, 0, next);
              }}
              className="h-9 w-9 sm:h-8 sm:w-6 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 border border-white/10 text-white"
            >
              +
            </button>
          </div>

          {/* Shot Selector S1 / S2 / SS */}
          <div className="flex items-center gap-1">
            {(['s1', 's2', 'ss'] as GunboundShotType[]).map((sId, idx) => {
              const selected = me?.selectedShot === sId;
              const disabledShot = !isMyTurn || (sId === 'ss' && !ssReady);
              return (
                <button
                  key={sId}
                  type="button"
                  disabled={disabledShot}
                  onClick={() => handleSelectShot(sId)}
                  className={`h-9 px-3 rounded-lg border font-extrabold text-xs whitespace-nowrap transition-colors ${
                    selected
                      ? sId === 'ss'
                        ? 'bg-purple-600 border-purple-200 text-white'
                        : 'bg-amber-500 border-amber-200 text-slate-950'
                      : 'bg-slate-800 hover:bg-slate-700 border-white/15 text-slate-200 disabled:opacity-35'
                  }`}
                  title={myMobileDef ? myMobileDef.shots[sId].name : sId.toUpperCase()}
                >
                  {idx + 1}:{sId.toUpperCase()}
                </button>
              );
            })}
          </div>
        </div>

        {/* Center: Classic Power Charge Bar + Hold-to-Fire */}
        <div className="flex items-center gap-2 w-full sm:w-auto sm:flex-1 sm:min-w-[240px]">
          <div className="relative flex-1 h-8 rounded-lg bg-slate-900 border border-white/20 overflow-hidden">
            {/* Previous shot marker */}
            {me && me.lastPower > 0 && (
              <div
                aria-hidden="true"
                className="absolute top-0 bottom-0 w-0.5 bg-white/90 z-10"
                style={{ left: `${me.lastPower}%` }}
              />
            )}
            {/* Quarter guide ticks */}
            <div className="absolute inset-y-0 left-1/4 w-px bg-white/10" />
            <div className="absolute inset-y-0 left-1/2 w-px bg-white/15" />
            <div className="absolute inset-y-0 left-3/4 w-px bg-white/10" />
            {/* Live charge fill */}
            <div
              className={`h-full transition-none ${
                isCharging || dragRef.current.active
                  ? 'bg-gradient-to-r from-emerald-400 via-amber-400 to-red-500'
                  : 'bg-amber-500/45'
              }`}
              style={{ width: `${Math.max(0, Math.min(100, chargePower))}%` }}
            />
            <span className="absolute inset-0 flex items-center justify-center font-mono font-extrabold text-[11px] text-white drop-shadow tabular-nums">
              {Math.round(chargePower)}% {me && me.lastPower > 0 ? `· Trước ${Math.round(me.lastPower)}%` : ''}
            </span>
          </div>

          <button
            type="button"
            disabled={!isMyTurn}
            onPointerDown={startCharge}
            onPointerUp={releaseCharge}
            onPointerCancel={releaseCharge}
            onPointerLeave={releaseCharge}
            className="h-9 px-4 rounded-lg bg-red-600 hover:bg-red-500 disabled:bg-slate-800 disabled:text-slate-500 border border-amber-300/60 text-white font-extrabold text-xs whitespace-nowrap touch-none active:scale-95 transition-transform"
          >
            {isCharging ? 'THẢ BẮN!' : 'BẮN'}
          </button>
        </div>

        {/* Right: 5 Tactical Items + Pass */}
        <div className="flex items-center gap-1 flex-wrap">
          {GB_ITEM_ORDER.map((iId) => {
            const def = GB_ITEMS[iId];
            const qty = me?.items[iId] ?? 0;
            const active = me?.activeItem === iId;
            return (
              <button
                key={iId}
                type="button"
                disabled={!isMyTurn || (qty <= 0 && !active)}
                onClick={() => handleUseItem(iId)}
                className={`h-9 px-2 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-35 transition-colors ${
                  active
                    ? 'bg-amber-500 border-amber-200 text-slate-950'
                    : 'bg-slate-800 hover:bg-slate-700 border-white/15 text-slate-100'
                }`}
                title={`${def.name}: ${def.desc} (+${def.delay} delay)`}
              >
                {iId === 'repair' ? (
                  <Heart className="w-3 h-3 text-emerald-400" />
                ) : iId === 'power_up' ? (
                  <Flame className="w-3 h-3 text-yellow-300" />
                ) : (
                  <Sparkles className="w-3 h-3 text-sky-300" />
                )}
                <span>{def.shortLabel}</span>
                <span className="font-mono text-[10px] opacity-75">({qty})</span>
              </button>
            );
          })}

          <button
            type="button"
            disabled={!isMyTurn}
            onClick={handlePass}
            className="h-9 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 border border-white/15 text-slate-200 font-bold text-[11px] inline-flex items-center gap-1 whitespace-nowrap"
            title="Bỏ lượt (tốn ít delay hơn bắn)"
          >
            <SkipForward className="w-3.5 h-3.5" />
            <span>Bỏ</span>
          </button>
        </div>
      </div>
    </div>
  );
}
