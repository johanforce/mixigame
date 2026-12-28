import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  ChevronDown,
  ChevronUp,
  Flame,
  Lock,
  LogOut,
  Maximize2,
  Minimize2,
  Plane,
  PlusSquare,
  Radio,
  RotateCw,
  Share,
  ShoppingBag,
  Star,
  Store,
  Timer,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { getSocket } from '../lib/socket';
import { TankMobaJoystick } from './TankMobaJoystick';
import type { Direction } from './tankzors/types';
import {
  drawSpriteFrame,
  getCachedTankzorsSprites,
  loadTankzorsSprites,
} from './tankzors/sprites';
import type { TankzorsSprites } from './tankzors/sprites';
import { tankzorsAudio } from './tankzors/audio';
import {
  computeTankPvpRespawnMs,
  isInsideTeamSpawnZone,
  TANKPVP_BASE_REPAIR_COST,
  TANKPVP_COLS,
  TANKPVP_CONSUMABLE_DEFS,
  TANKPVP_EQUIP_DEFS,
  TANKPVP_MAPS,
  TANKPVP_ROWS,
  TANKPVP_SOLDIER_MODERN_THRESHOLD,
  TANKPVP_SOLDIER_PLASMA_THRESHOLD,
  TANKPVP_SPAWN_ZONES,
  TANKPVP_UPGRADE_DEFS,
  TANKPVP_WEAPONS,
  TANKPVP_WEAPON_ORDER,
} from './tankPvpConfig';
import type {
  TankPvpConsumableId,
  TankPvpEquipId,
  TankPvpEventPublic,
  TankPvpPlayerPublic,
  TankPvpPublicState,
  TankPvpSoldierPublic,
  TankPvpTeam,
  TankPvpTile,
  TankPvpUpgradeId,
  TankPvpWeaponId,
} from './tankPvpConfig';

interface TankPvpGameProps {
  initialState: TankPvpPublicState;
  myPlayerId: string;
  onToast?: (message: string, tone?: 'info' | 'success' | 'warning' | 'error') => void;
  onRequestQuit?: () => void;
}

interface AckResp {
  ok: boolean;
  error?: string;
}

interface VisualExpl {
  id: string;
  kind: 'expl_small' | 'expl_big' | 'expl_plasma' | 'expl_big_red';
  x: number;
  y: number;
  size: number;
  elapsed: number;
  duration: number;
}

interface VisualFloat {
  id: string;
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

type ShopTab = 'weapons' | 'equip' | 'consumables' | 'upgrades';

const ICONS_SHEET_FRAMES = 43;

const WEAPON_ICON_FRAME: Record<TankPvpWeaponId, number> = {
  light: 4,
  plasma: 5,
  double: 6,
  double_plasma: 7,
  ap: 15,
  rocket: 8,
};

const EQUIP_ICON_FRAME: Record<TankPvpEquipId, number> = {
  mine1: 10,
  mine2: 18,
  tnt: 11,
  artillery: 17,
};

const CONSUMABLE_ICON_FRAME: Record<TankPvpConsumableId | 'repair_now', number> = {
  repair_now: 26,
  repair_kit: 26,
  speed: 13,
  freeze: 12,
};

const UPGRADE_ICON_FRAME: Record<TankPvpUpgradeId, number> = {
  armor: 25,
  shield: 23,
  bullet: 16,
  modern: 27,
};

function TankzorsItemIcon({ frame, size = 28, className = '' }: { frame: number; size?: number; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block shrink-0 ${className}`}
      style={{
        width: size,
        height: size,
        backgroundImage: "url('/tankzors/texture_hd/ui/icons.png')",
        backgroundRepeat: 'no-repeat',
        backgroundSize: `${ICONS_SHEET_FRAMES * size}px ${size}px`,
        backgroundPosition: `-${frame * size}px 0px`,
      }}
    />
  );
}

const TILE_PX = 36;
const CANVAS_W = TANKPVP_COLS * TILE_PX; // 1296
const CANVAS_H = TANKPVP_ROWS * TILE_PX; // 792

const DIR_VEC: Record<Direction, { x: number; y: number }> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

const DIR_ANGLE: Record<Direction, number> = {
  down: 0,
  left: Math.PI / 2,
  up: Math.PI,
  right: (Math.PI * 3) / 2,
};

const DIR_FRAME_INDEX: Record<Direction, number> = {
  down: 0,
  left: 1,
  up: 2,
  right: 3,
};

function normalizeAngle(rad: number): number {
  let a = rad % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a;
}

function shortestAngleDiff(from: number, to: number): number {
  let diff = normalizeAngle(to) - normalizeAngle(from);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function stepVisualAngle(cur: number, target: number, dt: number, rate = 24): number {
  const diff = shortestAngleDiff(cur, target);
  if (Math.abs(diff) <= rate * dt) return target;
  return normalizeAngle(cur + Math.sign(diff) * rate * dt);
}

function hashTile(x: number, y: number): number {
  let n = Math.imul(x + 17, 374761393) + Math.imul(y + 31, 668265263);
  n = (n ^ (n >>> 13)) >>> 0;
  return Math.imul(n, 1274126177) >>> 0;
}

function groundFrame(kind: string, variant: number): number {
  switch (kind) {
    case 'grass':
      return variant % 6; // Clean lush grass frames 0..5
    case 'sand':
      return 55 + (variant % 5); // Clean seamless desert sand frames 55..59
    case 'plate':
      return 33 + (variant % 6); // Clean concrete/metal base plates 33..38
    case 'road':
      return 24 + (variant % 2); // Seamless horizontal asphalt road on grass
    case 'road_sand':
      return 91 + (variant % 2); // Seamless horizontal asphalt road on desert sand
    default:
      return 0;
  }
}

function stoneFrameForHp(hp: number): number {
  if (hp >= 3) return 0;
  if (hp === 2) return 5;
  return 6;
}

function wallFrame(wall: string, hp: number, gx: number, gy: number): number {
  switch (wall) {
    case 'stone':
      return stoneFrameForHp(hp);
    case 'concrete':
      return hp >= 5 ? 8 : hp >= 3 ? 9 : 10;
    case 'iron_blue':
      return 11;
    case 'iron_orange':
      return 12;
    case 'tree':
      return 15 + (hashTile(gx, gy) % 3);
    default:
      return 0;
  }
}

function formatMsClock(ms: number): string {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)')?.matches ?? false;
  const touchPts = (navigator?.maxTouchPoints ?? 0) > 0;
  return coarse || (touchPts && window.innerWidth <= 1180);
}

function detectIOSDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/iphone|ipad|ipod/i.test(ua)) return true;
  return navigator.platform === 'MacIntel' && (navigator.maxTouchPoints ?? 0) > 1;
}

function detectStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  if (nav.standalone === true) return true;
  return Boolean(
    window.matchMedia?.('(display-mode: fullscreen)')?.matches ||
      window.matchMedia?.('(display-mode: standalone)')?.matches,
  );
}

function getFullscreenElement(): Element | null {
  if (typeof document === 'undefined') return null;
  const doc = document as Document & { webkitFullscreenElement?: Element | null };
  return doc.fullscreenElement || doc.webkitFullscreenElement || null;
}

export function TankPvpGame({ initialState, myPlayerId, onToast, onRequestQuit }: TankPvpGameProps) {
  const [hud, setHud] = useState<TankPvpPublicState>(initialState);
  const [shopOpen, setShopOpen] = useState(false);
  const [scoreboardOpen, setScoreboardOpen] = useState(false);
  const [shopTab, setShopTab] = useState<ShopTab>('weapons');
  const [muted, setMuted] = useState(() => tankzorsAudio.isMuted());
  const [spritesReady, setSpritesReady] = useState(() => Boolean(getCachedTankzorsSprites()));
  const [loadProgress, setLoadProgress] = useState(() => (getCachedTankzorsSprites() ? 100 : 0));
  const [buyingKey, setBuyingKey] = useState<string | null>(null);
  const [viewportInfo, setViewportInfo] = useState(() => ({
    isTouch: detectTouchDevice(),
    isPortrait: typeof window !== 'undefined' ? window.innerHeight > window.innerWidth : false,
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 720,
  }));
  const [allowPortrait, setAllowPortrait] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(() => Boolean(getFullscreenElement()));
  const [isStandalone, setIsStandalone] = useState(() => detectStandaloneMode());
  const [showIOSFullscreenGuide, setShowIOSFullscreenGuide] = useState(false);
  const [touchFiring, setTouchFiring] = useState(false);
  // Mobile-only HUD collapse & 120% tank-follow zoom (never applied on desktop)
  const [mobileHudHidden, setMobileHudHidden] = useState(false);
  const [mobileZoomed, setMobileZoomed] = useState(true);

  const isIOSDevice = useMemo(() => detectIOSDevice(), []);
  const isTouchDevice = viewportInfo.isTouch;
  const isPortrait = viewportInfo.isPortrait;
  const isCompactLandscape = isTouchDevice && !isPortrait && viewportInfo.height <= 560;
  const showRotatePrompt = isTouchDevice && isPortrait && !allowPortrait;
  const effectiveHudHidden = isTouchDevice && mobileHudHidden;

  const isTouchRef = useRef(isTouchDevice);
  isTouchRef.current = isTouchDevice;
  const mobileZoomedRef = useRef(mobileZoomed);
  mobileZoomedRef.current = mobileZoomed;
  const cameraRef = useRef<{ x: number; y: number; zoom: number; initialized: boolean }>({
    x: 0,
    y: 0,
    zoom: 1,
    initialized: false,
  });
  const firePointerIdRef = useRef<number | null>(null);
  const hasTriedAutoFsRef = useRef(false);
  const joystickTurnOnlyRef = useRef(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<TankPvpPublicState>(initialState);
  const tilesRef = useRef<TankPvpTile[]>(initialState.tiles ?? []);
  const spritesRef = useRef<TankzorsSprites | null>(getCachedTankzorsSprites());
  const groundCacheRef = useRef<{ canvas: HTMLCanvasElement; mapId: string; width: number; height: number; dpr: number } | null>(null);
  const wallCacheRef = useRef<{ canvas: HTMLCanvasElement; version: number; dpr: number } | null>(null);
  const shopOpenRef = useRef(shopOpen);
  shopOpenRef.current = shopOpen;

  // Client-side smoothed positions, angles, and 0ms turn preview synced directly to 40Hz server authority
  const visualPosRef = useRef<Map<string, { x: number; y: number; vx: number; vy: number }>>(new Map());
  const visualAngleRef = useRef<Map<string, number>>(new Map());
  const lastPacketAtRef = useRef<number>(performance.now());
  const lastHudSyncAtRef = useRef<number>(0);
  const lastHudSigRef = useRef<string>('');
  const lastMyAliveRef = useRef<boolean>(true);
  const seenEventsRef = useRef<Set<string>>(new Set());
  const feedSeenAtRef = useRef<Map<string, number>>(new Map());
  const [feedNow, setFeedNow] = useState<number>(() => Date.now());
  const explsRef = useRef<VisualExpl[]>([]);
  const floatsRef = useRef<VisualFloat[]>([]);
  const animClockRef = useRef(0);
  const shakeRef = useRef(0);

  // Input state
  const pressedDirsRef = useRef<Direction[]>([]);
  const touchDirRef = useRef<Direction | null>(null);
  const keyFireRef = useRef(false);
  const touchFireRef = useRef(false);
  const turnOnlyHoldRef = useRef(false);
  const turnHoldTimerRef = useRef<number | null>(null);
  const localTurnPreviewDirRef = useRef<Direction | null>(null);
  const localTurnLockUntilRef = useRef(0);
  const lastSentInputRef = useRef<{ dir: Direction | null; fire: boolean; turnOnly: boolean }>({
    dir: null,
    fire: false,
    turnOnly: false,
  });

  const me: TankPvpPlayerPublic | undefined = useMemo(
    () => (hud?.players ?? []).find((p) => p.playerId === myPlayerId),
    [hud?.players, myPlayerId],
  );

  // Authoritative base-zone check from 40Hz server state
  const isMeInBaseZone = useMemo(() => {
    if (!me) return false;
    if (me.inBaseZone) return true;
    return isInsideTeamSpawnZone(me.team, Math.floor(me.x), Math.floor(me.y));
  }, [me]);

  const myTeamRadarAlive = me ? (hud?.teamStats?.[me.team]?.radarAlive ?? true) : true;
  const canMeShop = Boolean(
    me &&
      myTeamRadarAlive &&
      (me.alive ? isMeInBaseZone : !me.permanentlyEliminated),
  );

  // Auto-close Armory only if truly out of base, permanently eliminated, or radar destroyed
  useEffect(() => {
    if (shopOpen && !canMeShop) {
      setShopOpen(false);
    }
  }, [shopOpen, canMeShop]);

  // Auto-expire event feed items 5s after appearing on screen
  const visibleKillFeed = useMemo(() => {
    const raw = hud?.killFeed ?? [];
    const now = Date.now();
    const activeIds = new Set<string>();
    for (const kf of raw) {
      activeIds.add(kf.id);
      if (!feedSeenAtRef.current.has(kf.id)) {
        feedSeenAtRef.current.set(kf.id, now);
      }
    }
    for (const existingId of feedSeenAtRef.current.keys()) {
      if (!activeIds.has(existingId)) {
        feedSeenAtRef.current.delete(existingId);
      }
    }
    const checkNow = Math.max(now, feedNow);
    return raw
      .filter((kf) => {
        const seenAt = feedSeenAtRef.current.get(kf.id) ?? checkNow;
        return checkNow - seenAt < 5000;
      })
      .slice(0, 4);
  }, [hud?.killFeed, feedNow]);

  useEffect(() => {
    if (visibleKillFeed.length === 0) return;
    const now = Date.now();
    let minRemaining = 5000;
    for (const kf of visibleKillFeed) {
      const seenAt = feedSeenAtRef.current.get(kf.id) ?? now;
      const remaining = 5000 - (now - seenAt);
      if (remaining < minRemaining) minRemaining = remaining;
    }
    const timer = window.setTimeout(() => {
      setFeedNow(Date.now());
    }, Math.max(50, minRemaining + 20));
    return () => window.clearTimeout(timer);
  }, [visibleKillFeed]);

  // Ensure all HD sprites + UI icons are fully downloaded & decoded before entering gameplay
  useEffect(() => {
    let active = true;
    const cached = getCachedTankzorsSprites();
    if (cached) {
      spritesRef.current = cached;
      setLoadProgress(100);
      setSpritesReady(true);
    } else {
      loadTankzorsSprites((loaded, total) => {
        if (!active) return;
        setLoadProgress(Math.round((loaded / Math.max(1, total)) * 100));
      })
        .then((sp) => {
          if (!active) return;
          spritesRef.current = sp;
          setLoadProgress(100);
          setSpritesReady(true);
        })
        .catch(() => {
          if (!active) return;
          setLoadProgress(100);
          setSpritesReady(true);
        });
    }
    tankzorsAudio.unlock();
    tankzorsAudio.startBattleMusic();
    return () => {
      active = false;
      tankzorsAudio.stopBattleMusic();
    };
  }, []);

  const ingestEvents = useCallback((events: TankPvpEventPublic[]) => {
    for (const ev of events) {
      if (seenEventsRef.current.has(ev.id)) continue;
      seenEventsRef.current.add(ev.id);
      if (seenEventsRef.current.size > 400) {
        const first = seenEventsRef.current.values().next().value;
        if (first) seenEventsRef.current.delete(first);
      }

      if (ev.sfx) {
        tankzorsAudio.play(ev.sfx, ev.sfx === 'explosion_large' ? 0.42 : 0.28, 35);
      }

      if (ev.kind === 'float' && ev.text) {
        floatsRef.current.push({
          id: ev.id,
          x: ev.x,
          y: ev.y,
          text: ev.text,
          color: ev.color ?? '#fde047',
          life: 1.1,
          maxLife: 1.1,
        });
      } else if (ev.kind !== 'float') {
        const duration =
          ev.kind === 'expl_big_red' ? 0.58 : ev.kind === 'expl_big' ? 0.48 : 0.32;
        explsRef.current.push({
          id: ev.id,
          kind: ev.kind,
          x: ev.x,
          y: ev.y,
          size: ev.size ?? (ev.kind === 'expl_small' ? 0.9 : 1.7),
          elapsed: 0,
          duration,
        });
        if (ev.kind === 'expl_big_red' || ev.kind === 'expl_big') {
          shakeRef.current = Math.max(shakeRef.current, ev.kind === 'expl_big_red' ? 6 : 3.5);
        }
      }
    }
  }, []);

  const applyServerSnapshot = useCallback(
    (incoming: TankPvpPublicState) => {
      if (incoming.tiles && incoming.tiles.length > 0) {
        tilesRef.current = incoming.tiles;
      }
      const merged: TankPvpPublicState = incoming.tiles
        ? incoming
        : { ...incoming, tiles: tilesRef.current };

      const prev = stateRef.current;
      const nowMs = performance.now();
      const dtSec = Math.max(0.016, Math.min(0.1, (nowMs - lastPacketAtRef.current) / 1000));
      lastPacketAtRef.current = nowMs;

      // Update smoothed remote velocities for bullets so projectiles glide smoothly
      const prevBullets = new Map((prev?.bullets ?? []).map((b) => [b.id, b]));
      for (const b of merged.bullets ?? []) {
        const pb = prevBullets.get(b.id);
        const cur = visualPosRef.current.get(b.id);
        const vx = pb ? (b.x - pb.x) / dtSec : 0;
        const vy = pb ? (b.y - pb.y) / dtSec : 0;
        if (!cur) {
          visualPosRef.current.set(b.id, { x: b.x, y: b.y, vx, vy });
        } else {
          cur.vx = vx;
          cur.vy = vy;
        }
      }

      // Track authoritative player alive/respawn transitions so respawns snap cleanly to spawn pad
      const serverMe = (merged.players ?? []).find((p) => p.playerId === myPlayerId);
      if (serverMe) {
        if (lastMyAliveRef.current !== serverMe.alive) {
          const justRespawned = !lastMyAliveRef.current && serverMe.alive;
          lastMyAliveRef.current = serverMe.alive;
          visualPosRef.current.delete(myPlayerId);
          visualAngleRef.current.delete(myPlayerId);
          localTurnPreviewDirRef.current = null;
          localTurnLockUntilRef.current = 0;
          turnOnlyHoldRef.current = false;
          joystickTurnOnlyRef.current = false;
          if (turnHoldTimerRef.current !== null) {
            window.clearTimeout(turnHoldTimerRef.current);
            turnHoldTimerRef.current = null;
          }
          // Server wipes input buffers on death/respawn, so reset dedup cache to avoid dropped first move
          lastSentInputRef.current = { dir: null, fire: false, turnOnly: false };
          if (justRespawned) {
            // Snap mobile 120% camera straight to the spawn pad instead of panning across the whole map
            cameraRef.current.initialized = false;
          }
        }
        // Clear turn preview once server confirms facing direction or preview window expires
        if (
          localTurnPreviewDirRef.current &&
          (serverMe.dir === localTurnPreviewDirRef.current || nowMs >= localTurnLockUntilRef.current)
        ) {
          localTurnPreviewDirRef.current = null;
        }
      }

      stateRef.current = merged;
      ingestEvents(merged.events ?? []);

      // Throttle React DOM HUD re-renders to ~10Hz (canvas keeps full 60fps reading stateRef),
      // while pushing immediately on any discrete gameplay/HUD state change.
      const rStats = merged.teamStats?.red;
      const bStats = merged.teamStats?.blue;
      const teamSig = `${rStats?.reactorsAlive ?? 0}${rStats?.radarAlive ? 1 : 0}${rStats?.turretsAlive ?? 0}${rStats?.factoriesAlive ?? 0}:${rStats?.enemyTankKills ?? 0}:${rStats?.soldierTier ?? 0}|${bStats?.reactorsAlive ?? 0}${bStats?.radarAlive ? 1 : 0}${bStats?.turretsAlive ?? 0}${bStats?.factoriesAlive ?? 0}:${bStats?.enemyTankKills ?? 0}:${bStats?.soldierTier ?? 0}`;
      const sig = serverMe
        ? `${merged.phase}|${merged.mapId ?? ''}|${serverMe.alive}|${serverMe.permanentlyEliminated}|${serverMe.hp}|${serverMe.shield}|${serverMe.coins}|${serverMe.stars}|${serverMe.kills}|${serverMe.deaths}|${serverMe.activeWeapon}|${serverMe.inBaseZone}|${serverMe.canShop}|${Math.ceil(serverMe.respawnTimerMs / 1000)}|${merged.killFeed?.[0]?.id ?? ''}|${teamSig}`
        : `${merged.phase}|${merged.mapId ?? ''}|${merged.killFeed?.[0]?.id ?? ''}|${teamSig}`;
      if (sig !== lastHudSigRef.current || nowMs - lastHudSyncAtRef.current >= 100) {
        lastHudSigRef.current = sig;
        lastHudSyncAtRef.current = nowMs;
        setHud(merged);
      }
    },
    [ingestEvents, myPlayerId],
  );

  useEffect(() => {
    if (initialState.tiles && initialState.tiles.length > 0) {
      tilesRef.current = initialState.tiles;
    }
    applyServerSnapshot(initialState);
  }, [initialState, applyServerSnapshot]);

  // Subscribe to 40Hz authoritative delta updates
  useEffect(() => {
    const socket = getSocket();
    const onState = (payload: { tankpvp?: TankPvpPublicState }) => {
      if (!payload?.tankpvp) return;
      applyServerSnapshot(payload.tankpvp);
    };
    socket.on('tankpvp:state', onState);
    return () => {
      socket.off('tankpvp:state', onState);
    };
  }, [applyServerSnapshot]);

  const getDesiredDir = useCallback((): Direction | null => {
    if (shopOpenRef.current) return null;
    if (touchDirRef.current) return touchDirRef.current;
    const order = pressedDirsRef.current;
    return order.length > 0 ? order[order.length - 1] : null;
  }, []);

  const emitInput = useCallback(
    (force = false) => {
      const socket = getSocket();
      if (!socket.connected) return;
      const dir = getDesiredDir();
      const turnOnly = Boolean(dir && turnOnlyHoldRef.current);
      const fire = shopOpenRef.current ? false : keyFireRef.current || touchFireRef.current;

      if (
        !force &&
        dir === lastSentInputRef.current.dir &&
        fire === lastSentInputRef.current.fire &&
        turnOnly === lastSentInputRef.current.turnOnly
      ) {
        return;
      }
      lastSentInputRef.current = { dir, fire, turnOnly };
      socket.emit('tankpvp:input', { dir, fire, turnOnly });
    },
    [getDesiredDir],
  );

  const clearTurnHoldTimer = useCallback(() => {
    if (turnHoldTimerRef.current !== null) {
      window.clearTimeout(turnHoldTimerRef.current);
      turnHoldTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearTurnHoldTimer();
  }, [clearTurnHoldTimer]);

  const engageDirectionInput = useCallback(
    (dir: Direction) => {
      clearTurnHoldTimer();
      const serverMe = stateRef.current.players.find((p) => p.playerId === myPlayerId);
      const currentFacing = localTurnPreviewDirRef.current ?? serverMe?.dir;
      if (currentFacing && dir !== currentFacing) {
        // Quick tap (<125ms): turn in place only (0ms local barrel preview); holding past 125ms rolls forward
        turnOnlyHoldRef.current = true;
        localTurnPreviewDirRef.current = dir;
        localTurnLockUntilRef.current = performance.now() + 260;
        emitInput(true);
        turnHoldTimerRef.current = window.setTimeout(() => {
          turnHoldTimerRef.current = null;
          if (shopOpenRef.current) return;
          if (getDesiredDir() !== dir) return;
          turnOnlyHoldRef.current = false;
          emitInput(true);
        }, 125);
        return;
      }
      // Second press or already facing this direction: advance immediately
      turnOnlyHoldRef.current = false;
      localTurnPreviewDirRef.current = dir;
      localTurnLockUntilRef.current = performance.now() + 220;
      emitInput(true);
    },
    [clearTurnHoldTimer, emitInput, getDesiredDir, myPlayerId],
  );

  const emitAction = useCallback(
    (payload: Record<string, unknown>) => {
      tankzorsAudio.unlock();
      getSocket().emit('tankpvp:action', payload, (res?: AckResp) => {
        if (res && !res.ok && res.error) {
          onToast?.(res.error, 'warning');
        }
      });
    },
    [onToast],
  );

  const emitBuy = useCallback(
    (category: 'weapon' | 'equip' | 'consumable' | 'upgrade' | 'repair_now', id?: string) => {
      tankzorsAudio.unlock();
      const key = `${category}:${id ?? ''}`;
      setBuyingKey(key);
      getSocket().emit('tankpvp:buy', { category, id }, (res?: AckResp) => {
        setBuyingKey(null);
        if (res?.ok) {
          tankzorsAudio.play('fx_powerup_pickup', 0.38);
        } else if (res?.error) {
          onToast?.(res.error, 'warning');
        }
      });
    },
    [onToast],
  );

  const toggleShop = useCallback(() => {
    tankzorsAudio.unlock();
    const st = stateRef.current;
    const curMe = st.players.find((p) => p.playerId === myPlayerId);
    if (!shopOpenRef.current) {
      if (!curMe) return;
      if (curMe.permanentlyEliminated) {
        onToast?.('Bạn đã bị loại trong chế độ 1 mạng.', 'warning');
        return;
      }
      const radarAlive = st.teamStats[curMe.team].radarAlive;
      if (!radarAlive) {
        onToast?.('Máy Radar phe bạn đã bị phá hủy — Kho vũ khí bị khóa vĩnh viễn!', 'error');
        return;
      }
      if (curMe.alive) {
        const inZone =
          curMe.inBaseZone ||
          isInsideTeamSpawnZone(curMe.team, Math.floor(curMe.x), Math.floor(curMe.y));
        if (!inZone) {
          onToast?.('Phải quay về vùng xuất phát (KHO) mới mở được kho đồ!', 'warning');
          return;
        }
      }
    }
    setShopOpen((prev) => {
      const next = !prev;
      shopOpenRef.current = next;
      if (next) {
        clearTurnHoldTimer();
        turnOnlyHoldRef.current = false;
        localTurnPreviewDirRef.current = null;
        emitInput(true);
      }
      return next;
    });
  }, [clearTurnHoldTimer, emitInput, myPlayerId, onToast]);

  // Allow clicking directly inside my team's colored KHO zone on the canvas to open Armory
  const handleCanvasClick = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const cam = isTouchRef.current ? cameraRef.current : { x: 0, y: 0, zoom: 1 };
      const viewW = CANVAS_W / cam.zoom;
      const viewH = CANVAS_H / cam.zoom;
      const worldX = cam.x + ((e.clientX - rect.left) / rect.width) * viewW;
      const worldY = cam.y + ((e.clientY - rect.top) / rect.height) * viewH;
      const gx = Math.floor(worldX / TILE_PX);
      const gy = Math.floor(worldY / TILE_PX);
      const curMe = stateRef.current.players.find((p) => p.playerId === myPlayerId);
      if (curMe && isInsideTeamSpawnZone(curMe.team, gx, gy)) {
        toggleShop();
      }
    },
    [myPlayerId, toggleShop],
  );

  // Keyboard controls
  useEffect(() => {
    const mapKeyDir = (code: string, key: string): Direction | null => {
      const k = key.toLowerCase();
      if (code === 'ArrowUp' || k === 'w') return 'up';
      if (code === 'ArrowDown' || k === 's') return 'down';
      if (code === 'ArrowLeft' || k === 'a') return 'left';
      if (code === 'ArrowRight' || k === 'd') return 'right';
      return null;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      tankzorsAudio.unlock();

      if (e.key.toLowerCase() === 'b') {
        e.preventDefault();
        toggleShop();
        return;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        setScoreboardOpen((prev) => !prev);
        return;
      }
      if (e.key === 'Escape') {
        if (shopOpenRef.current) {
          e.preventDefault();
          setShopOpen(false);
          return;
        }
        if (scoreboardOpen) {
          e.preventDefault();
          setScoreboardOpen(false);
          return;
        }
      }

      if (shopOpenRef.current || !spritesRef.current) return;

      const dir = mapKeyDir(e.code, e.key);
      if (dir) {
        e.preventDefault();
        if (e.repeat || pressedDirsRef.current.includes(dir)) {
          return;
        }
        pressedDirsRef.current.push(dir);
        engageDirectionInput(dir);
        return;
      }

      if (e.code === 'Space' || e.key.toLowerCase() === 'j' || e.code === 'Enter') {
        e.preventDefault();
        keyFireRef.current = true;
        emitInput();
        return;
      }

      const k = e.key.toLowerCase();
      const weaponByKey: Record<string, TankPvpWeaponId> = {
        '1': 'light',
        '2': 'plasma',
        '3': 'double',
        '4': 'double_plasma',
        '5': 'ap',
        '6': 'rocket',
      };
      if (weaponByKey[k]) {
        e.preventDefault();
        emitAction({ type: 'weapon', weapon: weaponByKey[k] });
      } else if (k === 'm') {
        e.preventDefault();
        emitAction({ type: 'mine' });
      } else if (k === 't') {
        e.preventDefault();
        emitAction({ type: 'tnt' });
      } else if (k === 'f') {
        e.preventDefault();
        emitAction({ type: 'artillery' });
      } else if (k === 'r') {
        e.preventDefault();
        emitAction({ type: 'consumable', id: 'repair_kit' });
      } else if (k === 'e') {
        e.preventDefault();
        emitAction({ type: 'consumable', id: 'speed' });
      } else if (k === 'q') {
        e.preventDefault();
        emitAction({ type: 'consumable', id: 'freeze' });
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const dir = mapKeyDir(e.code, e.key);
      if (dir) {
        clearTurnHoldTimer();
        pressedDirsRef.current = pressedDirsRef.current.filter((d) => d !== dir);
        const fallbackDir = getDesiredDir();
        // If another movement key is still held, smoothly continue moving in that direction
        // (never interrupt an already-held key with turnOnly freeze!)
        turnOnlyHoldRef.current = false;
        if (fallbackDir) {
          localTurnPreviewDirRef.current = fallbackDir;
          localTurnLockUntilRef.current = performance.now() + 220;
        }
        emitInput(true);
        return;
      }
      if (e.code === 'Space' || e.key.toLowerCase() === 'j' || e.code === 'Enter') {
        keyFireRef.current = false;
        emitInput();
      }
    };

    const onBlur = () => {
      clearTurnHoldTimer();
      pressedDirsRef.current = [];
      keyFireRef.current = false;
      touchDirRef.current = null;
      touchFireRef.current = false;
      turnOnlyHoldRef.current = false;
      localTurnPreviewDirRef.current = null;
      emitInput(true);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [clearTurnHoldTimer, emitAction, emitInput, engageDirectionInput, getDesiredDir, myPlayerId, scoreboardOpen, toggleShop]);

  // 60fps canvas renderer with client-side prediction for my tank & smooth interpolation for others
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

    const drawBar = (
      ctx: CanvasRenderingContext2D,
      x: number,
      y: number,
      w: number,
      ratio: number,
      color: string,
      h = 3.5,
    ) => {
      ctx.fillStyle = 'rgba(0,0,0,0.78)';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = color;
      ctx.fillRect(x, y, Math.max(0, Math.min(1, ratio)) * w, h);
    };

    const smoothPos = (
      id: string,
      tx: number,
      ty: number,
      dt: number,
      rate = 22,
      extrapolate = false,
      snapDist = 2.5,
    ) => {
      let cur = visualPosRef.current.get(id);
      if (!cur || Math.hypot(tx - cur.x, ty - cur.y) > snapDist) {
        cur = { x: tx, y: ty, vx: 0, vy: 0 };
        visualPosRef.current.set(id, cur);
        return cur;
      }
      if (extrapolate) {
        cur.x += cur.vx * dt;
        cur.y += cur.vy * dt;
      }
      const factor = 1 - Math.exp(-rate * dt);
      cur.x += (tx - cur.x) * factor;
      cur.y += (ty - cur.y) * factor;
      return cur;
    };

    const renderFrame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      animClockRef.current += dt;
      shakeRef.current = Math.max(0, shakeRef.current - dt * 18);

      // Advance explosions & floats
      for (let i = explsRef.current.length - 1; i >= 0; i--) {
        explsRef.current[i].elapsed += dt;
        if (explsRef.current[i].elapsed >= explsRef.current[i].duration) {
          explsRef.current.splice(i, 1);
        }
      }
      for (let i = floatsRef.current.length - 1; i >= 0; i--) {
        const fl = floatsRef.current[i];
        fl.life -= dt;
        fl.y -= dt * 0.9;
        if (fl.life <= 0) floatsRef.current.splice(i, 1);
      }

      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      const st = stateRef.current;
      const sp = spritesRef.current;
      const tiles = tilesRef.current;

      if (canvas && ctx && st && sp && tiles.length >= st.width * st.height) {
        // Lower VRAM cap on touch/mobile GPUs to prevent black canvas flickers & frame drops
        const rawDpr = window.devicePixelRatio || 1;
        const dpr = isTouchRef.current
          ? Math.min(1.5, Math.max(1, rawDpr))
          : Math.min(2, Math.max(1.25, rawDpr));
        const targetW = Math.round(CANVAS_W * dpr);
        const targetH = Math.round(CANVAS_H * dpr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        } else {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = isTouchRef.current ? 'medium' : 'high';
        ctx.fillStyle = '#14110f';
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

        const sx = shakeRef.current > 0 ? (Math.random() - 0.5) * shakeRef.current * 2 : 0;
        const sy = shakeRef.current > 0 ? (Math.random() - 0.5) * shakeRef.current * 2 : 0;

        // Mobile-only 120% smooth tank-following camera (strictly identity on desktop web)
        const cam = cameraRef.current;
        if (!isTouchRef.current) {
          cam.x = 0;
          cam.y = 0;
          cam.zoom = 1;
          cam.initialized = false;
        } else {
          const targetZoom = mobileZoomedRef.current ? 1.2 : 1.0;
          const zoomFactor = 1 - Math.exp(-10 * dt);
          cam.zoom += (targetZoom - cam.zoom) * zoomFactor;
          if (Math.abs(targetZoom - cam.zoom) < 0.002) {
            cam.zoom = targetZoom;
          }

          if (cam.zoom <= 1.001) {
            cam.x = 0;
            cam.y = 0;
            cam.zoom = 1;
            cam.initialized = false;
          } else {
            const viewW = CANVAS_W / cam.zoom;
            const viewH = CANVAS_H / cam.zoom;
            const maxX = Math.max(0, CANVAS_W - viewW);
            const maxY = Math.max(0, CANVAS_H - viewH);
            const meCam = st.players.find((p) => p.playerId === myPlayerId);
            const meVis = visualPosRef.current.get(myPlayerId);
            let focusX = CANVAS_W / 2;
            let focusY = CANVAS_H / 2;
            if (meCam && meCam.alive) {
              focusX = (meVis ? meVis.x : meCam.x) * TILE_PX;
              focusY = (meVis ? meVis.y : meCam.y) * TILE_PX;
            } else if (cam.initialized) {
              focusX = cam.x + viewW / 2;
              focusY = cam.y + viewH / 2;
            }
            const targetX = Math.max(0, Math.min(maxX, focusX - viewW / 2));
            const targetY = Math.max(0, Math.min(maxY, focusY - viewH / 2));
            if (!cam.initialized) {
              cam.x = targetX;
              cam.y = targetY;
              cam.initialized = true;
            } else {
              const followFactor = 1 - Math.exp(-10 * dt);
              cam.x += (targetX - cam.x) * followFactor;
              cam.y += (targetY - cam.y) * followFactor;
            }
            cam.x = Math.max(0, Math.min(maxX, cam.x));
            cam.y = Math.max(0, Math.min(maxY, cam.y));
          }
        }

        ctx.save();
        if (cam.zoom > 1.001) {
          ctx.scale(cam.zoom, cam.zoom);
          ctx.translate(-cam.x + sx, -cam.y + sy);
        } else {
          ctx.translate(Math.round(sx), Math.round(sy));
        }

        // 1. Ground tiles (cached on offscreen canvas -> 1 blit per frame instead of 792!)
        const curMapKey = st.mapId ?? 'classic_front';
        let gCache = groundCacheRef.current;
        if (!gCache || gCache.mapId !== curMapKey || gCache.width !== st.width || gCache.height !== st.height || gCache.dpr !== dpr) {
          const off = document.createElement('canvas');
          off.width = targetW;
          off.height = targetH;
          const octx = off.getContext('2d');
          if (octx) {
            octx.setTransform(dpr, 0, 0, dpr, 0, 0);
            octx.imageSmoothingEnabled = true;
            octx.imageSmoothingQuality = 'high';
            for (let gy = 0; gy < st.height; gy++) {
              for (let gx = 0; gx < st.width; gx++) {
                const tile = tiles[gy * st.width + gx];
                drawSpriteFrame(
                  octx,
                  sp.ground,
                  groundFrame(tile.ground, hashTile(gx, gy)),
                  gx * TILE_PX,
                  gy * TILE_PX,
                  TILE_PX,
                  TILE_PX,
                );
              }
            }
          }
          gCache = { canvas: off, mapId: curMapKey, width: st.width, height: st.height, dpr };
          groundCacheRef.current = gCache;
        }
        ctx.drawImage(gCache.canvas, 0, 0, CANVAS_W, CANVAS_H);

        // Center dividing line
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 8]);
        ctx.beginPath();
        ctx.moveTo((st.width / 2) * TILE_PX, TILE_PX);
        ctx.lineTo((st.width / 2) * TILE_PX, (st.height - 1) * TILE_PX);
        ctx.stroke();
        ctx.restore();

        // 2. Spawn / Armory zones (Red Left, Blue Right) with unmistakable Armory depot icon
        const curMe = st.players.find((p) => p.playerId === myPlayerId);
        for (const team of ['red', 'blue'] as TankPvpTeam[]) {
          const z = TANKPVP_SPAWN_ZONES[team];
          const radarAlive = st.teamStats[team].radarAlive;
          const x = (z.x1 === 0 ? 1 : z.x1) * TILE_PX;
          const w = (z.x2 === st.width - 1 ? z.x2 - 1 : z.x2) * TILE_PX - x + TILE_PX;
          const y = z.y1 * TILE_PX;
          const h = (z.y2 - z.y1 + 1) * TILE_PX;
          const isMyZoneAndHere =
            Boolean(curMe && curMe.team === team && curMe.alive && radarAlive) &&
            (Boolean(curMe?.inBaseZone) ||
              isInsideTeamSpawnZone(team, Math.floor(curMe!.x), Math.floor(curMe!.y)));

          ctx.save();
          ctx.fillStyle = !radarAlive
            ? 'rgba(100,116,139,0.25)'
            : team === 'red'
              ? isMyZoneAndHere
                ? 'rgba(239,68,68,0.34)'
                : 'rgba(239,68,68,0.20)'
              : isMyZoneAndHere
                ? 'rgba(59,130,246,0.34)'
                : 'rgba(59,130,246,0.20)';
          ctx.fillRect(x, y, w, h);

          ctx.strokeStyle = !radarAlive
            ? 'rgba(148,163,184,0.55)'
            : isMyZoneAndHere
              ? '#4ade80'
              : team === 'red'
                ? 'rgba(248,113,113,0.9)'
                : 'rgba(96,165,250,0.9)';
          ctx.lineWidth = isMyZoneAndHere ? 3.5 : 2;
          ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);

          // Draw Armory banner badge at top of zone
          ctx.fillStyle = !radarAlive
            ? 'rgba(51,65,85,0.9)'
            : isMyZoneAndHere
              ? 'rgba(21,128,61,0.95)'
              : team === 'red'
                ? 'rgba(153,27,27,0.92)'
                : 'rgba(30,64,175,0.92)';
          ctx.fillRect(x + 10, y + 4, w - 20, 20);
          ctx.fillStyle = '#fff';
          ctx.font = 'bold 11px monospace';
          ctx.textAlign = 'center';
          ctx.fillText(
            !radarAlive ? 'KHO KHÓA' : isMyZoneAndHere ? 'NHÀ KHO [B]' : 'NHÀ KHO',
            x + w / 2,
            y + 18,
          );
          ctx.restore();
        }

        // 3. Walls (cached on offscreen canvas, rebuilt only when tilesVersion changes -> 1 blit per frame!)
        const wallVer = st.tilesVersion ?? 0;
        let wCache = wallCacheRef.current;
        if (!wCache || wCache.version !== wallVer || wCache.dpr !== dpr) {
          const off = wCache && wCache.dpr === dpr ? wCache.canvas : document.createElement('canvas');
          if (off.width !== targetW || off.height !== targetH) {
            off.width = targetW;
            off.height = targetH;
          }
          const octx = off.getContext('2d');
          if (octx) {
            octx.setTransform(1, 0, 0, 1, 0, 0);
            octx.clearRect(0, 0, targetW, targetH);
            octx.setTransform(dpr, 0, 0, dpr, 0, 0);
            octx.imageSmoothingEnabled = true;
            octx.imageSmoothingQuality = 'high';
            for (let gy = 0; gy < st.height; gy++) {
              for (let gx = 0; gx < st.width; gx++) {
                const tile = tiles[gy * st.width + gx];
                if (tile.wall === 'none') continue;
                drawSpriteFrame(
                  octx,
                  sp.walls,
                  wallFrame(tile.wall, tile.hp, gx, gy),
                  gx * TILE_PX,
                  gy * TILE_PX,
                  TILE_PX,
                  TILE_PX,
                );
              }
            }
          }
          wCache = { canvas: off, version: wallVer, dpr };
          wallCacheRef.current = wCache;
        }
        ctx.drawImage(wCache.canvas, 0, 0, CANVAS_W, CANVAS_H);

        // 4. Soldier factories (hangars)
        for (const f of st.factories) {
          const fx = f.gx * TILE_PX;
          const fy = f.gy * TILE_PX;
          ctx.save();
          if (!f.active) ctx.globalAlpha = 0.4;
          if (sp) {
            drawSpriteFrame(ctx, sp.buildings, f.team === 'blue' ? 0 : 1, fx, fy, TILE_PX, TILE_PX);
          } else {
            ctx.fillStyle = f.team === 'red' ? '#991b1b' : '#1e40af';
            ctx.fillRect(fx + 2, fy + 2, TILE_PX - 4, TILE_PX - 4);
          }
          ctx.strokeStyle = f.active
            ? f.team === 'red'
              ? 'rgba(248,113,113,0.8)'
              : 'rgba(96,165,250,0.8)'
            : 'rgba(148,163,184,0.5)';
          ctx.lineWidth = 2;
          ctx.strokeRect(fx + 1, fy + 1, TILE_PX - 2, TILE_PX - 2);
          ctx.restore();

          if (!f.active) {
            ctx.save();
            ctx.strokeStyle = '#ef4444';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(fx + 6, fy + 6);
            ctx.lineTo(fx + TILE_PX - 6, fy + TILE_PX - 6);
            ctx.moveTo(fx + TILE_PX - 6, fy + 6);
            ctx.lineTo(fx + 6, fy + TILE_PX - 6);
            ctx.stroke();
            ctx.restore();
          } else if (f.respawnTimerMs > 0) {
            drawBar(
              ctx,
              fx + 3,
              fy + TILE_PX - 6,
              TILE_PX - 6,
              1 - Math.min(1, f.respawnTimerMs / 10000),
              '#facc15',
              4,
            );
          }
        }

        // 5. Structures (2 Reactors + 1 Radar per side)
        for (const s of st.structures) {
          if (!s.active) continue;
          const bx = s.gx * TILE_PX;
          const by = s.gy * TILE_PX;
          const sz = TILE_PX * 1.48;
          ctx.save();
          ctx.fillStyle = s.team === 'red' ? 'rgba(239,68,68,0.28)' : 'rgba(59,130,246,0.28)';
          ctx.beginPath();
          ctx.arc(bx + TILE_PX / 2, by + TILE_PX / 2, TILE_PX * 0.72, 0, Math.PI * 2);
          ctx.fill();

          if (sp) {
            drawSpriteFrame(
              ctx,
              sp.bigBuilds,
              s.kind === 'radar' ? 0 : 1,
              bx - (sz - TILE_PX) / 2,
              by - (sz - TILE_PX) / 2,
              sz,
              sz,
            );
          } else {
            ctx.fillStyle = s.kind === 'radar' ? '#06b6d4' : '#f97316';
            ctx.fillRect(bx - 4, by - 4, TILE_PX + 8, TILE_PX + 8);
          }
          ctx.restore();

          drawBar(
            ctx,
            bx - 2,
            by - 10,
            TILE_PX + 4,
            s.hp / Math.max(1, s.maxHp),
            s.team === 'red' ? '#f87171' : '#60a5fa',
            5,
          );
          ctx.save();
          ctx.font = 'bold 9px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = '#000';
          const lbl = s.kind === 'radar' ? 'RADAR' : 'LÒ HN';
          ctx.fillText(lbl, bx + TILE_PX / 2 + 1, by - 12);
          ctx.fillStyle = '#fff';
          ctx.fillText(lbl, bx + TILE_PX / 2, by - 13);
          ctx.restore();
        }

        // 5b. Defensive lane turrets (3 per team)
        for (const tur of st.turrets ?? []) {
          if (!tur.active) continue;
          const cx = (tur.gx + 0.5) * TILE_PX;
          const cy = (tur.gy + 0.5) * TILE_PX;
          const prevA = visualAngleRef.current.get(tur.id) ?? tur.angle;
          const curA = stepVisualAngle(prevA, tur.angle, dt, 14);
          visualAngleRef.current.set(tur.id, curA);

          ctx.save();
          // Bunker pedestal ring
          ctx.fillStyle = 'rgba(15,23,42,0.88)';
          ctx.beginPath();
          ctx.arc(cx, cy, TILE_PX * 0.48, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = tur.team === 'red' ? 'rgba(248,113,113,0.92)' : 'rgba(96,165,250,0.92)';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.arc(cx, cy, TILE_PX * 0.48, 0, Math.PI * 2);
          ctx.stroke();

          const useCheapFx = isTouchRef.current;
          if (!useCheapFx && tur.hitFlashMs > 0) ctx.filter = 'brightness(2.2)';
          const sheet = sp.turret;
          const sz = TILE_PX * 1.08;
          const fIdx = Math.round((normalizeAngle(curA) / (Math.PI * 2)) * sheet.frameCount) % sheet.frameCount;
          drawSpriteFrame(ctx, sheet, fIdx, cx - sz / 2, cy - sz / 2, sz, sz);
          if (useCheapFx && tur.hitFlashMs > 0) {
            ctx.fillStyle = 'rgba(255,255,255,0.45)';
            ctx.beginPath();
            ctx.arc(cx, cy, TILE_PX * 0.45, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();

          drawBar(
            ctx,
            tur.gx * TILE_PX + 2,
            tur.gy * TILE_PX - 6,
            TILE_PX - 4,
            tur.hp / Math.max(1, tur.maxHp),
            tur.team === 'red' ? '#f87171' : '#60a5fa',
            4,
          );
        }

        // 6. Mines
        for (const m of st.mines) {
          if (sp) {
            drawSpriteFrame(
              ctx,
              sp.mines,
              m.team === 'blue' ? 1 : 0,
              m.gx * TILE_PX + 4,
              m.gy * TILE_PX + 4,
              TILE_PX - 8,
              TILE_PX - 8,
            );
          }
          if (m.tier === 2) {
            ctx.save();
            ctx.strokeStyle = 'rgba(251,146,60,0.9)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc((m.gx + 0.5) * TILE_PX, (m.gy + 0.5) * TILE_PX, TILE_PX * 0.34, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }
        }

        // 7. Timed TNT / Artillery bombs
        for (const bm of st.bombs) {
          const cx = (bm.gx + 0.5) * TILE_PX;
          const cy = (bm.gy + 0.5) * TILE_PX;
          const ratio = Math.max(0, bm.fuseMs / Math.max(1, bm.maxFuseMs));
          const pulse = 0.65 + 0.35 * Math.sin(animClockRef.current * 18);
          ctx.save();
          ctx.strokeStyle = `rgba(251,146,60,${0.4 * pulse})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(cx, cy, bm.radius * TILE_PX, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = '#dc2626';
          ctx.fillRect(cx - 10, cy - 10, 20, 20);
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(cx - 10, cy - 10, 20, 20);
          ctx.fillStyle = '#fff';
          ctx.font = 'bold 10px monospace';
          ctx.textAlign = 'center';
          ctx.fillText((bm.fuseMs / 1000).toFixed(1), cx, cy + 4);
          drawBar(ctx, cx - 12, cy - 16, 24, ratio, '#facc15', 3);
          ctx.restore();
        }

        // 8. Soldier tanks (smooth interpolation + smooth angle rotation)
        const activeIds = new Set<string>();
        const drawSoldier = (s: TankPvpSoldierPublic) => {
          activeIds.add(s.id);
          const p = smoothPos(s.id, s.x, s.y, dt, 22, false);
          const prevA = visualAngleRef.current.get(s.id) ?? DIR_ANGLE[s.dir];
          const curA = stepVisualAngle(prevA, DIR_ANGLE[s.dir], dt, 22);
          visualAngleRef.current.set(s.id, curA);

          const cx = p.x * TILE_PX;
          const cy = p.y * TILE_PX;
          const isModern = Boolean(s.modernChassis);
          const hasPlasma = s.weapon === 'plasma';
          const sz = TILE_PX * (isModern ? 0.94 : 0.88);

          ctx.save();
          ctx.fillStyle = s.team === 'red' ? 'rgba(239,68,68,0.28)' : 'rgba(59,130,246,0.28)';
          ctx.beginPath();
          ctx.arc(cx, cy, sz * 0.5, 0, Math.PI * 2);
          ctx.fill();
          if (isModern || hasPlasma) {
            ctx.strokeStyle = hasPlasma ? 'rgba(56,189,248,0.92)' : 'rgba(250,204,21,0.82)';
            ctx.lineWidth = hasPlasma ? 2.2 : 1.7;
            ctx.beginPath();
            ctx.arc(cx, cy, sz * 0.52, 0, Math.PI * 2);
            ctx.stroke();
          }
          const useCheapFx = isTouchRef.current;
          if (!useCheapFx) {
            if (s.freezeMs > 0) ctx.filter = 'hue-rotate(150deg) saturate(1.4)';
            else if (s.hitFlashMs > 0) ctx.filter = 'brightness(2.2)';
          }
          if (sp) {
            const sheet = isModern ? sp.tankHeavy : sp.tankLight;
            const fIdx = Math.round((normalizeAngle(curA) / (Math.PI * 2)) * sheet.frameCount) % sheet.frameCount;
            drawSpriteFrame(ctx, sheet, fIdx, cx - sz / 2, cy - sz / 2, sz, sz);
          } else {
            ctx.fillStyle = s.team === 'red' ? '#ef4444' : '#3b82f6';
            ctx.fillRect(cx - 12, cy - 12, 24, 24);
          }
          if (useCheapFx && (s.freezeMs > 0 || s.hitFlashMs > 0)) {
            ctx.fillStyle = s.freezeMs > 0 ? 'rgba(56,189,248,0.42)' : 'rgba(255,255,255,0.48)';
            ctx.beginPath();
            ctx.arc(cx, cy, sz * 0.48, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
          drawBar(
            ctx,
            cx - 14,
            cy - sz * 0.58,
            28,
            s.hp / Math.max(1, s.maxHp),
            hasPlasma ? '#38bdf8' : s.team === 'red' ? '#f87171' : '#60a5fa',
            3,
          );
        };
        for (const s of st.soldiers) drawSoldier(s);

        // 9. Player tanks
        for (const pl of st.players) {
          if (!pl.alive) {
            // Clear stale position/angle so any player or bot snaps cleanly to spawn pad on respawn
            visualPosRef.current.delete(pl.playerId);
            visualAngleRef.current.delete(pl.playerId);
            continue;
          }
          activeIds.add(pl.playerId);
          const isMe = pl.playerId === myPlayerId;

          // Smoothly follow authoritative 40Hz server trajectory — zero tile jumps or rubber-banding!
          const p = smoothPos(pl.playerId, pl.x, pl.y, dt, isMe ? 30 : 24, false, 3.5);
          const drawX = p.x;
          const drawY = p.y;
          const targetDir =
            isMe && localTurnPreviewDirRef.current && now < localTurnLockUntilRef.current
              ? localTurnPreviewDirRef.current
              : pl.dir;
          const prevA = visualAngleRef.current.get(pl.playerId) ?? DIR_ANGLE[targetDir];
          const drawAngle = stepVisualAngle(prevA, DIR_ANGLE[targetDir], dt, isMe ? 28 : 24);
          visualAngleRef.current.set(pl.playerId, drawAngle);

          const cx = drawX * TILE_PX;
          const cy = drawY * TILE_PX;
          const sz = TILE_PX * 0.98;

          ctx.save();
          if (pl.invulnMs > 0 && Math.floor(animClockRef.current * 14) % 2 === 0) {
            ctx.globalAlpha = 0.55;
          }
          ctx.fillStyle = pl.team === 'red' ? 'rgba(239,68,68,0.34)' : 'rgba(59,130,246,0.34)';
          ctx.beginPath();
          ctx.arc(cx, cy, sz * 0.52, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = isMe ? '#facc15' : pl.team === 'red' ? '#f87171' : '#60a5fa';
          ctx.lineWidth = isMe ? 2.8 : 2;
          ctx.beginPath();
          ctx.arc(cx, cy, sz * 0.54, 0, Math.PI * 2);
          ctx.stroke();

          const useCheapFx = isTouchRef.current;
          if (!useCheapFx) {
            if (pl.freezeMs > 0) ctx.filter = 'hue-rotate(150deg) brightness(1.2)';
            else if (pl.hitFlashMs > 0) ctx.filter = 'brightness(2.2)';
          }

          if (sp) {
            const sheet = pl.upgrades.modern > 0 ? sp.tankHeavy : sp.tankLight;
            const fIdx = Math.round((normalizeAngle(drawAngle) / (Math.PI * 2)) * sheet.frameCount) % sheet.frameCount;
            drawSpriteFrame(ctx, sheet, fIdx, cx - sz / 2, cy - sz / 2, sz, sz);
          } else {
            ctx.fillStyle = pl.team === 'red' ? '#dc2626' : '#2563eb';
            ctx.fillRect(cx - 14, cy - 14, 28, 28);
          }
          if (useCheapFx && (pl.freezeMs > 0 || pl.hitFlashMs > 0)) {
            ctx.fillStyle = pl.freezeMs > 0 ? 'rgba(56,189,248,0.44)' : 'rgba(255,255,255,0.48)';
            ctx.beginPath();
            ctx.arc(cx, cy, sz * 0.5, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();

          const barW = 34;
          drawBar(
            ctx,
            cx - barW / 2,
            cy - sz * 0.62,
            barW,
            pl.hp / Math.max(1, pl.maxHp),
            pl.team === 'red' ? '#f87171' : '#38bdf8',
            4,
          );
          if (pl.maxShield > 0 && pl.shield > 0) {
            drawBar(
              ctx,
              cx - barW / 2,
              cy - sz * 0.62 - 4,
              barW,
              pl.shield / pl.maxShield,
              '#a5f3fc',
              2.5,
            );
          }
          ctx.save();
          ctx.font = isMe ? 'bold 10px sans-serif' : '600 9px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = '#000';
          ctx.fillText(pl.name.slice(0, 12), cx + 1, cy - sz * 0.62 - 7);
          ctx.fillStyle = isMe ? '#fde047' : '#fff';
          ctx.fillText(pl.name.slice(0, 12), cx, cy - sz * 0.62 - 8);
          ctx.restore();
        }

        // 10. Bullets (velocity extrapolated for silky 60fps flight)
        for (const bl of st.bullets) {
          activeIds.add(bl.id);
          const p = smoothPos(bl.id, bl.x, bl.y, dt, 28, true, 3);
          const def = TANKPVP_WEAPONS[bl.weapon];
          const sz = TILE_PX * 0.72;
          if (sp) {
            const fIdx = def.bulletFrames[DIR_FRAME_INDEX[bl.dir]];
            drawSpriteFrame(ctx, sp.bullets, fIdx, p.x * TILE_PX - sz / 2, p.y * TILE_PX - sz / 2, sz, sz);
          } else {
            ctx.fillStyle = bl.team === 'red' ? '#fca5a5' : '#93c5fd';
            ctx.beginPath();
            ctx.arc(p.x * TILE_PX, p.y * TILE_PX, 5, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // 11. Explosions
        for (const ex of explsRef.current) {
          const sz = ex.size * TILE_PX;
          if (sp) {
            const sheet =
              ex.kind === 'expl_small'
                ? sp.explSmall
                : ex.kind === 'expl_plasma'
                  ? sp.explPlasma
                  : ex.kind === 'expl_big_red'
                    ? sp.explBigRed
                    : sp.explBig;
            const frame = Math.min(
              sheet.frameCount - 1,
              Math.floor((ex.elapsed / ex.duration) * sheet.frameCount),
            );
            drawSpriteFrame(ctx, sheet, frame, ex.x * TILE_PX - sz / 2, ex.y * TILE_PX - sz / 2, sz, sz);
          } else {
            ctx.save();
            ctx.fillStyle = 'rgba(251,146,60,0.65)';
            ctx.beginPath();
            ctx.arc(ex.x * TILE_PX, ex.y * TILE_PX, sz * 0.4, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        }

        // 12. Overhead Sudden Death Bomber Airstrikes
        for (const air of st.airstrikes) {
          activeIds.add(air.id);
          const p = smoothPos(air.id, air.x, air.y, dt, 22, false, 6);
          const sz = TILE_PX * 2.6;
          ctx.save();
          ctx.fillStyle = 'rgba(0,0,0,0.34)';
          ctx.beginPath();
          ctx.ellipse(p.x * TILE_PX + 14, p.y * TILE_PX + 22, sz * 0.34, sz * 0.16, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.translate(p.x * TILE_PX, p.y * TILE_PX);
          ctx.rotate(air.dirX === 1 ? Math.PI / 2 : -Math.PI / 2);
          if (sp) {
            drawSpriteFrame(ctx, sp.aircrafts, 0, -sz / 2, -sz / 2, sz, sz);
          } else {
            ctx.fillStyle = '#e2e8f0';
            ctx.fillRect(-18, -8, 36, 16);
          }
          ctx.restore();
        }

        // Cleanup stale visual caches periodically
        if (visualPosRef.current.size > activeIds.size + 40) {
          for (const key of visualPosRef.current.keys()) {
            if (!activeIds.has(key)) visualPosRef.current.delete(key);
          }
          for (const key of visualAngleRef.current.keys()) {
            if (!activeIds.has(key)) visualAngleRef.current.delete(key);
          }
        }

        // 13. Floating text
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        for (const fl of floatsRef.current) {
          ctx.save();
          ctx.globalAlpha = Math.max(0, fl.life / fl.maxLife);
          ctx.fillStyle = '#000';
          ctx.fillText(fl.text, fl.x * TILE_PX + 1, fl.y * TILE_PX + 1);
          ctx.fillStyle = fl.color;
          ctx.fillText(fl.text, fl.x * TILE_PX, fl.y * TILE_PX);
          ctx.restore();
        }

        // Sudden death vignette
        if (st.suddenDeath) {
          const pulse = 0.08 + 0.07 * Math.sin(animClockRef.current * 6);
          ctx.fillStyle = `rgba(220,38,38,${pulse})`;
          ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
        }

        ctx.restore();
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, [getDesiredDir, myPlayerId, spritesReady]);

  const handleToggleMute = () => {
    const next = !muted;
    tankzorsAudio.setMuted(next);
    setMuted(next);
  };

  // Track viewport size, orientation & fullscreen safely (never unmounts canvas)
  useEffect(() => {
    const syncViewport = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      setViewportInfo({
        isTouch: detectTouchDevice(),
        isPortrait: h > w,
        width: w,
        height: h,
      });
      setIsStandalone(detectStandaloneMode());
    };
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(getFullscreenElement()));
    };
    const onVisibilityChange = () => {
      if (document.hidden) {
        clearTurnHoldTimer();
        touchDirRef.current = null;
        joystickTurnOnlyRef.current = false;
        touchFireRef.current = false;
        firePointerIdRef.current = null;
        setTouchFiring(false);
        keyFireRef.current = false;
        pressedDirsRef.current = [];
        turnOnlyHoldRef.current = false;
        localTurnPreviewDirRef.current = null;
        emitInput(true);
      }
    };
    syncViewport();
    window.addEventListener('resize', syncViewport);
    window.addEventListener('orientationchange', syncViewport);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('webkitfullscreenchange', onFullscreenChange);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('orientationchange', syncViewport);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', onFullscreenChange);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [clearTurnHoldTimer, emitInput]);

  const enterFullscreenLandscape = useCallback(async () => {
    const el = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    try {
      if (!getFullscreenElement()) {
        if (el.requestFullscreen) {
          try {
            await el.requestFullscreen({ navigationUI: 'hide' });
          } catch {
            await el.requestFullscreen();
          }
        } else if (el.webkitRequestFullscreen) {
          await el.webkitRequestFullscreen();
        }
      }
    } catch {
      // Restricted iframe or browser policy may decline fullscreen
    }
    try {
      const ori = screen.orientation as unknown as { lock?: (mode: string) => Promise<void> };
      if (ori?.lock) {
        await ori.lock('landscape');
      }
    } catch {
      // Ignore if browser does not support orientation lock
    }
  }, []);

  const tryAutoFullscreenOnce = useCallback(() => {
    if (hasTriedAutoFsRef.current) return;
    if (!isTouchRef.current || isIOSDevice || isStandalone || getFullscreenElement()) return;
    hasTriedAutoFsRef.current = true;
    void enterFullscreenLandscape();
  }, [enterFullscreenLandscape, isIOSDevice, isStandalone]);

  // MOBA joystick handler — firmer turn-first commit so changing lanes never overshoots on mobile
  const handleJoystickChange = useCallback(
    (dir: Direction | null, turnOnly: boolean) => {
      tankzorsAudio.unlock();
      if (dir) {
        tryAutoFullscreenOnce();
      }
      clearTurnHoldTimer();
      touchDirRef.current = dir;
      joystickTurnOnlyRef.current = Boolean(dir && turnOnly);

      if (!dir) {
        turnOnlyHoldRef.current = false;
        localTurnPreviewDirRef.current = null;
        emitInput(true);
        return;
      }

      if (turnOnly) {
        turnOnlyHoldRef.current = true;
        localTurnPreviewDirRef.current = dir;
        localTurnLockUntilRef.current = performance.now() + 260;
        emitInput(true);
        return;
      }

      // When changing direction on mobile, briefly turn in place (115ms) before rolling
      const serverMe = stateRef.current.players.find((p) => p.playerId === myPlayerId);
      const currentFacing = localTurnPreviewDirRef.current ?? serverMe?.dir;
      if (currentFacing && dir !== currentFacing) {
        turnOnlyHoldRef.current = true;
        localTurnPreviewDirRef.current = dir;
        localTurnLockUntilRef.current = performance.now() + 260;
        emitInput(true);
        turnHoldTimerRef.current = window.setTimeout(() => {
          turnHoldTimerRef.current = null;
          if (shopOpenRef.current) return;
          if (touchDirRef.current !== dir || joystickTurnOnlyRef.current) return;
          turnOnlyHoldRef.current = false;
          emitInput(true);
        }, 115);
        return;
      }

      turnOnlyHoldRef.current = false;
      localTurnPreviewDirRef.current = dir;
      localTurnLockUntilRef.current = performance.now() + 220;
      emitInput(true);
    },
    [clearTurnHoldTimer, emitInput, myPlayerId, tryAutoFullscreenOnce],
  );

  // Dedicated pointer-captured fire button so steering + shooting work simultaneously
  const handleFirePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    tankzorsAudio.unlock();
    tryAutoFullscreenOnce();
    if (firePointerIdRef.current !== null) return;
    firePointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    touchFireRef.current = true;
    setTouchFiring(true);
    emitInput(true);
  };

  const handleFirePointerEnd = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (firePointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    firePointerIdRef.current = null;
    touchFireRef.current = false;
    setTouchFiring(false);
    emitInput(true);
  };

  const handleToggleFullscreenLandscape = async () => {
    tankzorsAudio.unlock();
    if (isIOSDevice && !isStandalone) {
      setShowIOSFullscreenGuide(true);
      return;
    }
    if (!getFullscreenElement()) {
      await enterFullscreenLandscape();
    } else {
      const doc = document as Document & { webkitExitFullscreen?: () => Promise<void> | void };
      try {
        if (doc.exitFullscreen) {
          await doc.exitFullscreen();
        } else if (doc.webkitExitFullscreen) {
          await doc.webkitExitFullscreen();
        }
      } catch {
        // Ignore
      }
    }
  };

  const shopLockReason = !me
    ? ''
    : me.permanentlyEliminated
      ? 'Đã bị loại'
      : !myTeamRadarAlive
        ? 'Mất Radar'
        : me.alive && !isMeInBaseZone
          ? 'Về kho'
          : '';

  const controlsDisabled = Boolean(shopOpen || scoreboardOpen || !me?.alive);

  // Release stuck touch-fire if player dies or opens shop/scoreboard while holding FIRE
  useEffect(() => {
    if (controlsDisabled && (firePointerIdRef.current !== null || touchFireRef.current)) {
      firePointerIdRef.current = null;
      touchFireRef.current = false;
      setTouchFiring(false);
      emitInput(true);
    }
  }, [controlsDisabled, emitInput]);

  return (
    <div
      className={
        isCompactLandscape
          ? 'fixed inset-0 z-40 bg-[#0b0f0d] flex flex-col overflow-hidden touch-none select-none pl-[max(6px,env(safe-area-inset-left))] pr-[max(6px,env(safe-area-inset-right))] pt-[max(4px,env(safe-area-inset-top))] pb-[max(4px,env(safe-area-inset-bottom))] gap-1'
          : 'w-full max-w-[1520px] mx-auto flex flex-col gap-2 select-none'
      }
    >
      {/* Compact re-open tab shown ONLY on mobile when the top info bar is hidden */}
      {effectiveHudHidden && (
        <div
          className={
            isCompactLandscape
              ? 'fixed top-[max(4px,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-50 flex items-center gap-1'
              : 'flex items-center justify-center gap-1.5 pt-0.5 shrink-0'
          }
        >
          <button
            type="button"
            onClick={() => setMobileHudHidden(false)}
            className="h-7 px-2.5 rounded-full bg-slate-950/85 hover:bg-slate-900 border border-[#F5C451]/45 text-[10px] font-bold text-amber-200 inline-flex items-center gap-1.5 shadow-lg backdrop-blur-[2px] whitespace-nowrap"
            title="Hiện thanh thông tin"
          >
            {hud.suddenDeath ? (
              <span className="text-red-300 font-mono">{(hud.nextAirstrikeInMs / 1000).toFixed(1)}s</span>
            ) : (
              <span className="text-amber-200 font-mono">{formatMsClock(hud.timeToSuddenDeathMs)}</span>
            )}
            {me && (
              <span className="text-emerald-300 font-mono">
                HP {me.hp}
              </span>
            )}
            <ChevronDown className="w-3.5 h-3.5 text-amber-300" />
          </button>

          <button
            type="button"
            onClick={() => setMobileZoomed((z) => !z)}
            className={`h-7 px-2 rounded-full border text-[10px] font-extrabold font-mono inline-flex items-center gap-1 shadow-lg backdrop-blur-[2px] whitespace-nowrap ${
              mobileZoomed
                ? 'bg-amber-500/90 border-amber-200 text-slate-950'
                : 'bg-slate-950/85 border-white/20 text-slate-200'
            }`}
            title={mobileZoomed ? 'Thu về 100% toàn bản đồ' : 'Phóng to 120% bám theo xe tăng'}
          >
            {mobileZoomed ? <ZoomOut className="w-3 h-3" /> : <ZoomIn className="w-3 h-3" />}
            <span>{mobileZoomed ? '120%' : '100%'}</span>
          </button>
        </div>
      )}

      {/* Unified Compact Combat & Timer Bar (always shown on desktop; collapsible on mobile) */}
      {!effectiveHudHidden && (
        <div
          className={`flex items-center justify-between gap-1.5 rounded-2xl bg-slate-950/85 border border-[#F5C451]/25 shadow-lg shrink-0 ${
            isCompactLandscape
              ? 'px-2 py-1 text-[10px] overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden whitespace-nowrap'
              : 'flex-wrap px-3 py-1.5 text-xs gap-2'
          }`}
        >
        {me ? (
          <div className={`flex items-center font-mono shrink-0 ${isCompactLandscape ? 'gap-1.5' : 'flex-wrap gap-2'}`}>
            <span
              className={`rounded-md font-sans font-extrabold ${
                isCompactLandscape ? 'px-1.5 py-0.5' : 'px-2 py-0.5'
              } ${
                me.team === 'red'
                  ? 'bg-red-950/80 text-red-300 border border-red-500/40'
                  : 'bg-blue-950/80 text-blue-300 border border-blue-500/40'
              }`}
            >
              {me.team === 'red' ? 'ĐỎ' : 'XANH'}
            </span>
            <span className={`rounded-md bg-emerald-950/70 border border-emerald-500/35 text-emerald-300 font-extrabold ${isCompactLandscape ? 'px-1.5 py-0.5' : 'px-2 py-0.5'}`}>
              HP {me.hp}/{me.maxHp}
              {me.maxShield > 0 && ` · 🛡️${me.shield}`}
            </span>
            <span className={`rounded-md bg-amber-950/70 border border-amber-500/35 text-amber-300 font-extrabold ${isCompactLandscape ? 'px-1.5 py-0.5' : 'px-2 py-0.5'}`}>
              {me.coins} xu
            </span>
            <span className={`rounded-md bg-yellow-950/70 border border-yellow-500/35 text-yellow-300 font-extrabold inline-flex items-center gap-0.5 ${isCompactLandscape ? 'px-1.5 py-0.5' : 'px-2 py-0.5'}`}>
              <Star className="w-3 h-3 fill-yellow-300" />
              {me.stars}
            </span>
            <span className="text-slate-100 font-extrabold">
              <span className="text-emerald-300">{me.kills}</span>/<span className="text-red-300">{me.deaths}</span>
            </span>
            {!isCompactLandscape && (
              <>
                <span className="text-orange-300 font-bold">
                  DMG {me.damageDealt}
                </span>
                {(() => {
                  const ts = hud.teamStats?.[me.team];
                  const kills = ts?.enemyTankKills ?? 0;
                  const tier = ts?.soldierTier ?? 0;
                  const label =
                    tier >= 2
                      ? `Lính: Plasma đơn (${kills} hạ)`
                      : tier === 1
                        ? `Lính: Hiện đại · ${kills}/${TANKPVP_SOLDIER_PLASMA_THRESHOLD}`
                        : `Lính: ${kills}/${TANKPVP_SOLDIER_MODERN_THRESHOLD}`;
                  const mapName = hud.mapId && hud.mapId in TANKPVP_MAPS ? TANKPVP_MAPS[hud.mapId].name : '';
                  return (
                    <span className="text-slate-300 font-sans font-semibold">
                      {mapName ? `${mapName} · ` : ''}
                      <span className={tier >= 2 ? 'text-sky-300 font-bold' : tier === 1 ? 'text-amber-300 font-bold' : ''}>
                        {label}
                      </span>
                    </span>
                  );
                })()}
              </>
            )}
          </div>
        ) : (
          <div className="font-mono font-bold text-slate-300">
            {hud.mapId && hud.mapId in TANKPVP_MAPS ? TANKPVP_MAPS[hud.mapId].name : 'Đang theo dõi trận đấu'}
          </div>
        )}

        <div className={`flex items-center ml-auto shrink-0 ${isCompactLandscape ? 'gap-1' : 'flex-wrap gap-2'}`}>
          {/* Integrated Match Timer / Sudden Death */}
          <div
            className={`flex items-center gap-1 px-2 rounded-lg font-mono font-extrabold border ${
              isCompactLandscape ? 'h-7' : 'h-8 px-2.5'
            } ${
              hud.suddenDeath
                ? 'bg-red-600/35 border-red-400 text-red-100 animate-pulse'
                : 'bg-slate-900/90 border-amber-400/35 text-amber-200'
            }`}
            title={hud.suddenDeath ? 'Bão bom càn quét 1 mạng' : 'Thời gian đến Bão bom phút 10'}
          >
            {hud.suddenDeath ? (
              <>
                <Plane className="w-3 h-3 text-red-300" />
                <span>{(hud.nextAirstrikeInMs / 1000).toFixed(1)}s</span>
              </>
            ) : (
              <>
                <Timer className="w-3 h-3 text-amber-300" />
                <span>{formatMsClock(hud.timeToSuddenDeathMs)}</span>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setScoreboardOpen((prev) => !prev)}
            className={`px-2 rounded-lg font-bold inline-flex items-center gap-1 border transition-colors ${
              isCompactLandscape ? 'h-7' : 'h-8 px-2.5'
            } ${
              scoreboardOpen
                ? 'bg-amber-500 border-amber-200 text-slate-950'
                : 'bg-slate-800 hover:bg-slate-700 border-white/15 text-amber-200'
            }`}
            title="Bảng KDA & Công trình (Tab)"
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>{isCompactLandscape ? 'KDA' : '[Tab] KDA'}</span>
          </button>

          <button
            type="button"
            onClick={handleToggleMute}
            className={`rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/10 flex items-center justify-center text-slate-200 ${
              isCompactLandscape ? 'h-7 w-7' : 'h-8 w-8'
            }`}
            title={muted ? 'Bật tiếng' : 'Tắt tiếng'}
          >
            {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>

          {isTouchDevice && !isStandalone && (
            <button
              type="button"
              onClick={handleToggleFullscreenLandscape}
              className={`rounded-lg border flex items-center justify-center transition-colors ${
                isCompactLandscape ? 'h-7 w-7' : 'h-8 w-8'
              } ${
                isFullscreen
                  ? 'bg-slate-800 hover:bg-slate-700 border-white/10 text-amber-200'
                  : 'bg-amber-500/20 hover:bg-amber-500/30 border-amber-400/50 text-amber-200'
              }`}
              title={
                isIOSDevice
                  ? 'Cách bật toàn màn hình trên Safari'
                  : isFullscreen
                    ? 'Thoát toàn màn hình'
                    : 'Bật toàn màn hình & ẩn thanh trình duyệt'
              }
            >
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          )}

          {me && (
            <button
              type="button"
              onClick={toggleShop}
              className={`rounded-lg font-bold inline-flex items-center gap-1 border transition-colors ${
                isCompactLandscape ? 'h-7 px-2' : 'h-8 px-3'
              } ${
                canMeShop
                  ? 'bg-emerald-600 hover:bg-emerald-500 border-emerald-300 text-white shadow-md shadow-emerald-900/40'
                  : 'bg-slate-800/80 border-white/15 text-slate-400'
              }`}
            >
              {canMeShop ? (
                <ShoppingBag className="w-3 h-3" />
              ) : (
                <Lock className="w-3 h-3" />
              )}
              <span>{canMeShop ? (isCompactLandscape ? 'Kho' : '[B] Kho') : shopLockReason || 'Khóa'}</span>
            </button>
          )}

          {isTouchDevice && (
            <button
              type="button"
              onClick={() => setMobileZoomed((z) => !z)}
              className={`rounded-lg border font-mono font-extrabold inline-flex items-center gap-0.5 transition-colors ${
                isCompactLandscape ? 'h-7 px-1.5 text-[10px]' : 'h-8 px-2 text-[11px]'
              } ${
                mobileZoomed
                  ? 'bg-amber-500/90 hover:bg-amber-400 border-amber-200 text-slate-950'
                  : 'bg-slate-800 hover:bg-slate-700 border-white/15 text-slate-200'
              }`}
              title={mobileZoomed ? 'Thu về 100% toàn bản đồ' : 'Phóng to 120% bám theo xe tăng'}
            >
              {mobileZoomed ? <ZoomOut className="w-3 h-3" /> : <ZoomIn className="w-3 h-3" />}
              <span>{mobileZoomed ? '120%' : '100%'}</span>
            </button>
          )}

          {isTouchDevice && (
            <button
              type="button"
              onClick={() => setMobileHudHidden(true)}
              className={`rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/15 flex items-center justify-center text-amber-200 ${
                isCompactLandscape ? 'h-7 w-7' : 'h-8 w-8'
              }`}
              title="Ẩn thanh thông tin"
              aria-label="Ẩn thanh thông tin"
            >
              <ChevronUp className="w-3.5 h-3.5" />
            </button>
          )}

          {isCompactLandscape && onRequestQuit && (
            <button
              type="button"
              onClick={onRequestQuit}
              className="h-7 px-2 rounded-lg bg-red-950/85 hover:bg-red-900 border border-red-400/40 text-red-200 font-bold inline-flex items-center gap-1"
              title="Thoát trận"
            >
              <LogOut className="w-3 h-3" />
            </button>
          )}
        </div>
        </div>
      )}

      {/* Arena Stage — scales to fit both width and height with all 4 corners visible */}
      <div
        className={
          isCompactLandscape
            ? 'relative flex-1 min-h-0 w-full flex items-center justify-center overflow-hidden'
            : 'contents'
        }
      >
        <div
          className={`relative overflow-hidden border-2 border-[#F5C451]/35 bg-[#120f0d] shadow-2xl mx-auto aspect-[36/22] ${
            isCompactLandscape
              ? 'h-full max-h-full w-auto max-w-full rounded-xl'
              : 'w-full rounded-2xl max-w-[min(100%,calc((100dvh-204px)*36/22))]'
          }`}
        >
          <canvas
            ref={canvasRef}
            width={CANVAS_W}
            height={CANVAS_H}
            onClick={handleCanvasClick}
            className="w-full h-full block cursor-pointer touch-none"
          />

          {/* Lightweight compositor-only dim overlay while dead (avoids costly 300ms full-canvas CSS filter stutter) */}
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 bg-[#070a09]/48 transition-opacity duration-150 ${
              me && !me.alive ? 'opacity-100' : 'opacity-0'
            }`}
          />

        {/* Asset Initialization Overlay — ensures 100% of sprites, icons & map caches are ready */}
        {!spritesReady && (
          <div className="absolute inset-0 z-40 bg-[#0b0f0d] flex flex-col items-center justify-center gap-3 px-6 text-center">
            <div className="w-10 h-10 rounded-full border-2 border-[#F5C451]/30 border-t-[#F5C451] animate-spin" />
            <div className="text-sm font-extrabold text-amber-200 tracking-wide">
              Đang khởi tạo bản đồ & tài nguyên...
            </div>
            <div className="w-56 max-w-full h-2 rounded-full bg-slate-800 border border-white/10 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-amber-500 to-yellow-300 transition-[width] duration-150"
                style={{ width: `${Math.max(6, loadProgress)}%` }}
              />
            </div>
            <div className="text-xs font-mono text-slate-400">{loadProgress}%</div>
          </div>
        )}

        {/* Compact Kill Feed (auto-dismisses after 5s) */}
        {visibleKillFeed.length > 0 && (
          <div className="pointer-events-none absolute top-2 right-2 flex flex-col gap-1 max-w-[240px]">
            {visibleKillFeed.map((kf) => (
              <div
                key={kf.id}
                className="px-2.5 py-1 rounded-lg bg-black/72 border border-white/15 text-[11px] font-semibold text-amber-100 backdrop-blur-xs truncate"
              >
                {kf.text}
              </div>
            ))}
          </div>
        )}

        {/* Compact Floating Armory Prompt when standing inside team zone */}
        {canMeShop && me?.alive && !shopOpen && !scoreboardOpen && (
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10">
            <button
              type="button"
              onClick={toggleShop}
              className="px-3.5 py-1.5 rounded-xl bg-emerald-600/95 hover:bg-emerald-500 border-2 border-emerald-200 text-white font-extrabold text-xs sm:text-sm inline-flex items-center gap-2 shadow-xl shadow-black/50 transition-transform active:scale-95 whitespace-nowrap"
            >
              <Store className="w-4 h-4 text-yellow-300" />
              <span>[B] Mở Kho</span>
            </button>
          </div>
        )}

        {/* Non-blocking Grayscale Respawn Banner */}
        {me && !me.alive && !shopOpen && (
          <div
            className={`pointer-events-none absolute inset-x-0 flex justify-center px-3 z-10 ${
              effectiveHudHidden && isCompactLandscape ? 'top-11' : 'top-3'
            }`}
          >
            <div className="pointer-events-auto rounded-2xl bg-slate-950/92 border border-red-400/50 px-4 py-2 shadow-2xl flex items-center gap-3">
              <div className="text-sm sm:text-base font-extrabold text-red-400 font-mono">
                {me.permanentlyEliminated
                  ? 'ĐÃ BỊ LOẠI'
                  : `HỒI SINH: ${Math.max(0, Math.ceil(me.respawnTimerMs / 1000))}s`}
              </div>
              {canMeShop && (
                <button
                  type="button"
                  onClick={toggleShop}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 border border-emerald-200 text-white font-extrabold text-xs inline-flex items-center gap-1.5 shadow-lg whitespace-nowrap"
                >
                  <ShoppingBag className="w-3.5 h-3.5 text-yellow-300" />
                  <span>[B] Kho</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Live KDA & Damage Scoreboard Overlay ([Tab] or button) */}
        {scoreboardOpen && (
          <div
            className={`${isCompactLandscape ? 'fixed inset-0 z-50' : 'absolute inset-0 z-30'} bg-black/72 backdrop-blur-[2px] flex items-center justify-center p-2 sm:p-4`}
            onClick={() => setScoreboardOpen(false)}
          >
            <div
              className="w-full max-w-4xl max-h-[90%] overflow-hidden flex flex-col rounded-2xl bg-[#0e1a14] border border-[#F5C451]/45 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between bg-[#08100c]">
                <div className="flex items-center gap-2">
                  <BarChart3 className="w-5 h-5 text-amber-300" />
                  <span className="font-extrabold text-white text-sm sm:text-base">
                    Bảng KDA & Tổng thu nhập (Tab)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setScoreboardOpen(false)}
                  className="h-8 w-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-3 sm:p-4 overflow-y-auto grid grid-cols-1 lg:grid-cols-2 gap-3">
                {(['red', 'blue'] as TankPvpTeam[]).map((team) => {
                  const members = hud.players
                    .filter((p) => p.team === team)
                    .sort((a, b) => b.kills - a.kills || b.damageDealt - a.damageDealt);
                  const ts = hud.teamStats[team];
                  const isRed = team === 'red';
                  return (
                    <div
                      key={team}
                      className={`rounded-xl border overflow-hidden ${
                        isRed
                          ? 'border-red-500/40 bg-red-950/25'
                          : 'border-blue-500/40 bg-blue-950/25'
                      }`}
                    >
                      <div
                        className={`px-3 py-2 flex flex-col gap-1.5 text-xs font-extrabold ${
                          isRed ? 'bg-red-900/45 text-red-200' : 'bg-blue-900/45 text-blue-200'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span>{isRed ? 'ĐỘI ĐỎ' : 'ĐỘI XANH'}</span>
                          <span className="font-mono text-amber-200">
                            {ts.kills}/{ts.deaths} · {ts.damageDealt} DMG · {ts.coinsEarned ?? 0} xu · {ts.starsEarned ?? 0}★
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono font-bold text-slate-200">
                          <span className="inline-flex items-center gap-1">
                            <Flame className="w-3.5 h-3.5 text-orange-400" />
                            Hạt nhân: {ts.reactorsAlive}/2
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 ${
                              ts.radarAlive ? 'text-emerald-300' : 'text-red-300 line-through'
                            }`}
                          >
                            <Radio className="w-3.5 h-3.5" />
                            Radar: {ts.radarAlive ? '1/1' : '0/1'}
                          </span>
                          <span>Lính: {ts.soldiersAlive}/4</span>
                          <span className="text-amber-200">Ụ súng: {ts.turretsAlive ?? 0}/3</span>
                          <span className="text-slate-300">Xưởng: {ts.factoriesAlive}/4</span>
                          <span
                            className={
                              (ts.soldierTier ?? 0) >= 2
                                ? 'text-sky-300'
                                : (ts.soldierTier ?? 0) === 1
                                  ? 'text-amber-300'
                                  : 'text-slate-300'
                            }
                          >
                            {(ts.soldierTier ?? 0) >= 2
                              ? `Hạ xe: ${ts.enemyTankKills ?? 0} · Plasma đơn`
                              : (ts.soldierTier ?? 0) === 1
                                ? `Hạ xe: ${ts.enemyTankKills ?? 0}/${TANKPVP_SOLDIER_PLASMA_THRESHOLD} · Khung Hiện đại`
                                : `Hạ xe: ${ts.enemyTankKills ?? 0}/${TANKPVP_SOLDIER_MODERN_THRESHOLD}`}
                          </span>
                        </div>
                      </div>
                      <table className="w-full text-[11px] sm:text-xs font-mono">
                        <thead className="text-slate-400 border-b border-white/10">
                          <tr>
                            <th className="py-1.5 px-2.5 text-left font-sans">Tên</th>
                            <th className="py-1.5 px-1 text-right">K</th>
                            <th className="py-1.5 px-1 text-right">D</th>
                            <th className="py-1.5 px-1 text-right">Lính</th>
                            <th className="py-1.5 px-1.5 text-right text-orange-300">Gây</th>
                            <th className="py-1.5 px-1.5 text-right text-rose-300">Nhận</th>
                            <th className="py-1.5 px-1.5 text-right text-amber-300">Xu</th>
                            <th className="py-1.5 px-1.5 text-right text-yellow-300">★</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/5">
                          {members.map((pl) => (
                            <tr
                              key={pl.playerId}
                              className={`${pl.playerId === myPlayerId ? 'bg-white/10 font-bold' : ''} ${
                                !pl.alive ? 'opacity-65' : ''
                              }`}
                            >
                              <td className="py-2 px-2.5 font-sans text-white truncate max-w-[110px]">
                                {pl.name}
                                {pl.playerId === myPlayerId && (
                                  <span className="text-[10px] text-amber-300 ml-1">(Bạn)</span>
                                )}
                              </td>
                              <td className="py-2 px-1 text-right text-emerald-300">{pl.kills}</td>
                              <td className="py-2 px-1 text-right text-red-300">{pl.deaths}</td>
                              <td className="py-2 px-1 text-right text-slate-300">{pl.soldierKills}</td>
                              <td className="py-2 px-1.5 text-right text-orange-300">{pl.damageDealt}</td>
                              <td className="py-2 px-1.5 text-right text-rose-300">{pl.damageTaken}</td>
                              <td className="py-2 px-1.5 text-right text-amber-300">{pl.coinsEarned ?? 0}</td>
                              <td className="py-2 px-1.5 text-right text-yellow-300">{pl.starsEarned ?? 0}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Armory Modal (Base-Only) */}
        {shopOpen && me && (
          <div
            className={`${isCompactLandscape ? 'fixed inset-0 z-50' : 'absolute inset-0 z-20'} bg-black/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4`}
            onClick={() => setShopOpen(false)}
          >
            <div
              className="w-full max-w-2xl max-h-[92%] overflow-hidden flex flex-col rounded-2xl bg-[#101e17] border border-[#F5C451]/45 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2 bg-[#0a140f]">
                <div className="flex items-center gap-3">
                  <ShoppingBag className="w-5 h-5 text-emerald-400" />
                  <div>
                    <div className="font-extrabold text-white text-sm sm:text-base">
                      Kho Vũ Khí Căn Cứ
                    </div>
                    <div className="text-xs font-mono text-amber-300 flex items-center gap-2">
                      <span>{me.coins} xu</span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-0.5 text-yellow-300">
                        <Star className="w-3 h-3 fill-yellow-300" />
                        {me.stars} sao
                      </span>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShopOpen(false)}
                  className="h-8 w-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex gap-1.5 px-4 pt-3 border-b border-white/10 pb-2.5 overflow-x-auto">
                {(
                  [
                    { id: 'weapons', label: 'Đạn (5)' },
                    { id: 'equip', label: 'Phụ (4)' },
                    { id: 'consumables', label: 'Vật phẩm (4)' },
                    { id: 'upgrades', label: 'Nâng cấp ★ (4)' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setShopTab(t.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
                      shopTab === t.id
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="p-4 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {shopTab === 'weapons' &&
                  TANKPVP_WEAPON_ORDER.filter((w) => w !== 'light').map((wId) => {
                    const w = TANKPVP_WEAPONS[wId];
                    const owned = me.ammo[wId as Exclude<TankPvpWeaponId, 'light'>] ?? 0;
                    const canAfford = me.coins >= w.cost;
                    return (
                      <div
                        key={wId}
                        className="rounded-xl bg-slate-900/92 border border-white/12 p-3 flex flex-col justify-between gap-2.5"
                      >
                        <div className="flex items-start gap-3">
                          <div className="w-12 h-12 rounded-xl bg-slate-950/90 border border-amber-400/35 flex items-center justify-center shrink-0 shadow-inner">
                            <TankzorsItemIcon frame={WEAPON_ICON_FRAME[wId]} size={32} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-white text-sm truncate">{w.name}</span>
                              <span className="text-[11px] font-mono text-emerald-300 shrink-0">
                                Có: {owned}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[10px] font-mono">
                              <span className="px-1.5 py-0.5 rounded bg-red-950/80 border border-red-400/30 text-red-200">
                                ST {w.damage}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-amber-950/80 border border-amber-400/30 text-amber-200">
                                +{w.pack} viên
                              </span>
                              {w.armorPiercing && (
                                <span className="px-1.5 py-0.5 rounded bg-orange-950/80 border border-orange-400/35 text-orange-200">
                                  Xuyên giáp
                                </span>
                              )}
                              {w.splashRadius > 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-sky-950/80 border border-sky-400/35 text-sky-200">
                                  Nổ lan
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-300 mt-1">{w.desc}</p>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={!canAfford || buyingKey === `weapon:${wId}`}
                          onClick={() => emitBuy('weapon', wId)}
                          className="h-8 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-extrabold text-xs transition-colors"
                        >
                          Mua ({w.cost} xu)
                        </button>
                      </div>
                    );
                  })}

                {shopTab === 'equip' &&
                  (Object.keys(TANKPVP_EQUIP_DEFS) as TankPvpEquipId[]).map((eqId) => {
                    const eq = TANKPVP_EQUIP_DEFS[eqId];
                    const owned = me.equipment[eqId] ?? 0;
                    const canAfford = me.coins >= eq.cost;
                    return (
                      <div
                        key={eqId}
                        className="rounded-xl bg-slate-900/92 border border-white/12 p-3 flex flex-col justify-between gap-2.5"
                      >
                        <div className="flex items-start gap-3">
                          <div className="w-12 h-12 rounded-xl bg-slate-950/90 border border-orange-400/35 flex items-center justify-center shrink-0 shadow-inner">
                            <TankzorsItemIcon frame={EQUIP_ICON_FRAME[eqId]} size={32} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-white text-sm truncate">{eq.name}</span>
                              <span className="text-[11px] font-mono text-emerald-300 shrink-0">
                                Có: {owned}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 mt-1 text-[10px] font-mono">
                              <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-white/15 text-amber-200">
                                Phím [{eq.key}]
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-amber-950/80 border border-amber-400/30 text-amber-200">
                                +{eq.pack} cái
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-300 mt-1">{eq.desc}</p>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={!canAfford || buyingKey === `equip:${eqId}`}
                          onClick={() => emitBuy('equip', eqId)}
                          className="h-8 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-extrabold text-xs transition-colors"
                        >
                          Mua ({eq.cost} xu)
                        </button>
                      </div>
                    );
                  })}

                {shopTab === 'consumables' && (
                  <>
                    <div className="rounded-xl bg-slate-900/92 border border-emerald-500/35 p-3 flex flex-col justify-between gap-2.5">
                      <div className="flex items-start gap-3">
                        <div className="w-12 h-12 rounded-xl bg-slate-950/90 border border-emerald-400/40 flex items-center justify-center shrink-0 shadow-inner">
                          <TankzorsItemIcon frame={CONSUMABLE_ICON_FRAME.repair_now} size={32} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-emerald-300 text-sm">
                              Sửa chữa tại căn cứ
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-300 mt-1">
                            {me.alive
                              ? 'Hồi đầy HP & Khiên ngay lập tức tại kho'
                              : 'Bạn sẽ tự hồi đầy HP & Khiên khi hồi sinh'}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={
                          !me.alive ||
                          me.coins < TANKPVP_BASE_REPAIR_COST ||
                          (me.hp >= me.maxHp && me.shield >= me.maxShield) ||
                          buyingKey === 'repair_now:'
                        }
                        onClick={() => emitBuy('repair_now')}
                        className="h-8 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-extrabold text-xs transition-colors"
                      >
                        {me.alive ? `Sửa ngay (${TANKPVP_BASE_REPAIR_COST} xu)` : 'Tự hồi khi hồi sinh'}
                      </button>
                    </div>

                    {(Object.keys(TANKPVP_CONSUMABLE_DEFS) as TankPvpConsumableId[]).map((cId) => {
                      const c = TANKPVP_CONSUMABLE_DEFS[cId];
                      const owned = me.consumables[cId] ?? 0;
                      const canAfford = me.coins >= c.cost;
                      return (
                        <div
                          key={cId}
                          className="rounded-xl bg-slate-900/92 border border-white/12 p-3 flex flex-col justify-between gap-2.5"
                        >
                          <div className="flex items-start gap-3">
                            <div className="w-12 h-12 rounded-xl bg-slate-950/90 border border-sky-400/35 flex items-center justify-center shrink-0 shadow-inner">
                              <TankzorsItemIcon frame={CONSUMABLE_ICON_FRAME[cId]} size={32} />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-white text-sm truncate">{c.name}</span>
                                <span className="text-[11px] font-mono text-emerald-300 shrink-0">
                                  Có: {owned}
                                </span>
                              </div>
                              <div className="mt-1 text-[10px] font-mono">
                                <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-white/15 text-sky-200">
                                  Phím [{c.key}]
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-300 mt-1">{c.desc}</p>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={!canAfford || buyingKey === `consumable:${cId}`}
                            onClick={() => emitBuy('consumable', cId)}
                            className="h-8 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-extrabold text-xs transition-colors"
                          >
                            Mua ({c.cost} xu)
                          </button>
                        </div>
                      );
                    })}
                  </>
                )}

                {shopTab === 'upgrades' &&
                  (Object.keys(TANKPVP_UPGRADE_DEFS) as TankPvpUpgradeId[]).map((uId) => {
                    const u = TANKPVP_UPGRADE_DEFS[uId];
                    const lvl = me.upgrades[uId] ?? 0;
                    const maxed = lvl >= u.maxLevel;
                    const coinCost = u.baseCoins + lvl * u.coinStep;
                    const canAfford = !maxed && me.coins >= coinCost && me.stars >= u.starCost;
                    return (
                      <div
                        key={uId}
                        className="rounded-xl bg-slate-900/92 border border-yellow-500/35 p-3 flex flex-col justify-between gap-2.5"
                      >
                        <div className="flex items-start gap-3">
                          <div className="w-12 h-12 rounded-xl bg-slate-950/90 border border-yellow-400/45 flex items-center justify-center shrink-0 shadow-inner">
                            <TankzorsItemIcon frame={UPGRADE_ICON_FRAME[uId]} size={32} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-yellow-200 text-sm truncate">{u.name}</span>
                              <span className="text-[11px] font-mono text-amber-300 shrink-0">
                                Cấp {lvl}/{u.maxLevel}
                              </span>
                            </div>
                            <div className="flex items-center gap-1 mt-1.5" aria-label={`Cấp ${lvl}/${u.maxLevel}`}>
                              {Array.from({ length: u.maxLevel }).map((_, i) => (
                                <span
                                  key={i}
                                  className={`h-2 flex-1 max-w-[26px] rounded-sm ${
                                    i < lvl
                                      ? 'bg-yellow-400 shadow-[0_0_6px_rgba(250,204,21,0.5)]'
                                      : 'bg-slate-700/80'
                                  }`}
                                />
                              ))}
                            </div>
                            <p className="text-[11px] text-slate-300 mt-1.5">{u.desc}</p>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={!canAfford || buyingKey === `upgrade:${uId}`}
                          onClick={() => emitBuy('upgrade', uId)}
                          className="h-8 rounded-lg bg-yellow-400 hover:bg-yellow-300 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-extrabold text-xs transition-colors"
                        >
                          {maxed
                            ? 'Đã tối đa'
                            : `Nâng cấp (${coinCost} xu + ${u.starCost} ★)`}
                        </button>
                      </div>
                    );
                  })}
              </div>
            </div>
          </div>
        )}
      </div>

        {/* Floating MOBA Controls for Immersive Mobile Landscape */}
        {isCompactLandscape && me && !shopOpen && !scoreboardOpen && (
          <>
            {/* Left Thumb: MOBA Virtual Joystick */}
            <div className="fixed bottom-[max(12px,env(safe-area-inset-bottom))] left-[max(14px,env(safe-area-inset-left))] z-50">
              <TankMobaJoystick
                size={118}
                disabled={controlsDisabled}
                onChange={handleJoystickChange}
              />
            </div>

            {/* Bottom-Center: Compact Weapon Strip */}
            <div className="fixed bottom-[max(8px,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-50 flex items-center gap-1 px-1.5 py-1 rounded-xl bg-slate-950/65 border border-white/15 backdrop-blur-[2px] max-w-[calc(100vw-350px)] sm:max-w-[calc(100vw-370px)] overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {TANKPVP_WEAPON_ORDER.map((wId) => {
                const w = TANKPVP_WEAPONS[wId];
                const active = me.activeWeapon === wId;
                const qty = w.infinite
                  ? '∞'
                  : String(me.ammo[wId as Exclude<TankPvpWeaponId, 'light'>] ?? 0);
                return (
                  <button
                    key={wId}
                    type="button"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      emitAction({ type: 'weapon', weapon: wId });
                    }}
                    className={`px-1.5 py-1 rounded-lg border text-[10px] font-bold font-mono inline-flex items-center gap-0.5 shrink-0 touch-none ${
                      active
                        ? 'bg-amber-500 border-amber-200 text-slate-950'
                        : 'bg-slate-900/80 border-white/15 text-slate-200'
                    }`}
                  >
                    <TankzorsItemIcon frame={WEAPON_ICON_FRAME[wId]} size={16} />
                    <span>{qty}</span>
                  </button>
                );
              })}
            </div>

            {/* Right Thumb: Tactile Quick-Item Cluster + Multi-Touch FIRE */}
            <div className="fixed bottom-[max(10px,env(safe-area-inset-bottom))] right-[max(14px,env(safe-area-inset-right))] z-50 flex items-end gap-2 touch-none">
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    emitAction({ type: 'mine' });
                  }}
                  className="h-9 w-9 rounded-full bg-slate-950/70 border border-orange-300/45 flex flex-col items-center justify-center relative touch-none active:scale-95"
                  aria-label="Đặt mìn"
                >
                  <TankzorsItemIcon frame={me.equipment.mine1 > 0 ? EQUIP_ICON_FRAME.mine1 : EQUIP_ICON_FRAME.mine2} size={18} />
                  <span className="absolute -bottom-1 -right-0.5 px-1 rounded bg-slate-950 text-[9px] font-mono text-orange-200 leading-tight border border-white/15">
                    {(me.equipment.mine1 ?? 0) + (me.equipment.mine2 ?? 0)}
                  </span>
                </button>
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    emitAction({ type: 'tnt' });
                  }}
                  className="h-9 w-9 rounded-full bg-slate-950/70 border border-red-300/45 flex flex-col items-center justify-center relative touch-none active:scale-95"
                  aria-label="Đặt TNT"
                >
                  <TankzorsItemIcon frame={EQUIP_ICON_FRAME.tnt} size={18} />
                  <span className="absolute -bottom-1 -right-0.5 px-1 rounded bg-slate-950 text-[9px] font-mono text-red-200 leading-tight border border-white/15">
                    {me.equipment.tnt ?? 0}
                  </span>
                </button>
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    emitAction({ type: 'artillery' });
                  }}
                  className="h-9 w-9 rounded-full bg-slate-950/70 border border-amber-300/45 flex flex-col items-center justify-center relative touch-none active:scale-95"
                  aria-label="Pháo kích"
                >
                  <TankzorsItemIcon frame={EQUIP_ICON_FRAME.artillery} size={18} />
                  <span className="absolute -bottom-1 -right-0.5 px-1 rounded bg-slate-950 text-[9px] font-mono text-amber-200 leading-tight border border-white/15">
                    {me.equipment.artillery ?? 0}
                  </span>
                </button>
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    emitAction({ type: 'consumable', id: 'repair_kit' });
                  }}
                  className="h-9 w-9 rounded-full bg-slate-950/70 border border-emerald-300/45 flex flex-col items-center justify-center relative touch-none active:scale-95"
                  aria-label="Sửa chữa"
                >
                  <TankzorsItemIcon frame={CONSUMABLE_ICON_FRAME.repair_kit} size={18} />
                  <span className="absolute -bottom-1 -right-0.5 px-1 rounded bg-slate-950 text-[9px] font-mono text-emerald-200 leading-tight border border-white/15">
                    {me.consumables.repair_kit ?? 0}
                  </span>
                </button>
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    emitAction({ type: 'consumable', id: 'speed' });
                  }}
                  className="h-9 w-9 rounded-full bg-slate-950/70 border border-sky-300/45 flex flex-col items-center justify-center relative touch-none active:scale-95"
                  aria-label="Tăng tốc"
                >
                  <TankzorsItemIcon frame={CONSUMABLE_ICON_FRAME.speed} size={18} />
                  <span className="absolute -bottom-1 -right-0.5 px-1 rounded bg-slate-950 text-[9px] font-mono text-sky-200 leading-tight border border-white/15">
                    {me.consumables.speed ?? 0}
                  </span>
                </button>
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    emitAction({ type: 'consumable', id: 'freeze' });
                  }}
                  className="h-9 w-9 rounded-full bg-slate-950/70 border border-cyan-300/45 flex flex-col items-center justify-center relative touch-none active:scale-95"
                  aria-label="Đóng băng"
                >
                  <TankzorsItemIcon frame={CONSUMABLE_ICON_FRAME.freeze} size={18} />
                  <span className="absolute -bottom-1 -right-0.5 px-1 rounded bg-slate-950 text-[9px] font-mono text-cyan-200 leading-tight border border-white/15">
                    {me.consumables.freeze ?? 0}
                  </span>
                </button>
              </div>

              <button
                type="button"
                onPointerDown={handleFirePointerDown}
                onPointerUp={handleFirePointerEnd}
                onPointerCancel={handleFirePointerEnd}
                onLostPointerCapture={handleFirePointerEnd}
                onContextMenu={(e) => e.preventDefault()}
                className={`h-20 w-20 rounded-full border-2 font-extrabold text-sm shadow-xl touch-none select-none transition-transform ${
                  touchFiring
                    ? 'bg-red-500 border-yellow-200 scale-95 shadow-red-500/50 text-white'
                    : 'bg-red-600/82 border-amber-300/85 text-white shadow-black/50'
                }`}
              >
                BẮN
              </button>
            </div>
          </>
        )}
      </div>

      {/* Desktop & Portrait Bottom Quick-Action Belt */}
      {me && !isCompactLandscape && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Weapons 1-6 */}
          <div className="flex flex-wrap items-center gap-1.5">
            {TANKPVP_WEAPON_ORDER.map((wId) => {
              const w = TANKPVP_WEAPONS[wId];
              const active = me.activeWeapon === wId;
              const qty = w.infinite
                ? '∞'
                : String(me.ammo[wId as Exclude<TankPvpWeaponId, 'light'>] ?? 0);
              return (
                <button
                  key={wId}
                  type="button"
                  onClick={() => emitAction({ type: 'weapon', weapon: wId })}
                  className={`px-2 py-1 rounded-lg border text-[11px] font-bold font-mono inline-flex items-center gap-1.5 transition-colors ${
                    active
                      ? 'bg-amber-500 border-amber-200 text-slate-950'
                      : 'bg-slate-900/85 border-white/15 text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  <TankzorsItemIcon frame={WEAPON_ICON_FRAME[wId]} size={18} />
                  <span>[{w.key}]</span>
                  <span className="hidden sm:inline">{w.shortName}</span>
                  <span className="opacity-80">({qty})</span>
                </button>
              );
            })}
          </div>

          {/* Equipment & Consumables */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => emitAction({ type: 'mine' })}
              className="px-2 py-1 rounded-lg bg-slate-900/85 border border-white/15 text-[11px] font-mono text-orange-200 hover:bg-slate-800 inline-flex items-center gap-1"
            >
              <TankzorsItemIcon frame={me.equipment.mine1 > 0 ? EQUIP_ICON_FRAME.mine1 : EQUIP_ICON_FRAME.mine2} size={18} />
              <span>[M] ({(me.equipment.mine1 ?? 0) + (me.equipment.mine2 ?? 0)})</span>
            </button>
            <button
              type="button"
              onClick={() => emitAction({ type: 'tnt' })}
              className="px-2 py-1 rounded-lg bg-slate-900/85 border border-white/15 text-[11px] font-mono text-red-200 hover:bg-slate-800 inline-flex items-center gap-1"
            >
              <TankzorsItemIcon frame={EQUIP_ICON_FRAME.tnt} size={18} />
              <span>[T] ({me.equipment.tnt ?? 0})</span>
            </button>
            <button
              type="button"
              onClick={() => emitAction({ type: 'artillery' })}
              className="px-2 py-1 rounded-lg bg-slate-900/85 border border-white/15 text-[11px] font-mono text-amber-200 hover:bg-slate-800 inline-flex items-center gap-1"
            >
              <TankzorsItemIcon frame={EQUIP_ICON_FRAME.artillery} size={18} />
              <span>[F] ({me.equipment.artillery ?? 0})</span>
            </button>
            <button
              type="button"
              onClick={() => emitAction({ type: 'consumable', id: 'repair_kit' })}
              className="px-2 py-1 rounded-lg bg-slate-900/85 border border-white/15 text-[11px] font-mono text-emerald-200 hover:bg-slate-800 inline-flex items-center gap-1"
            >
              <TankzorsItemIcon frame={CONSUMABLE_ICON_FRAME.repair_kit} size={18} />
              <span>[R] ({me.consumables.repair_kit ?? 0})</span>
            </button>
            <button
              type="button"
              onClick={() => emitAction({ type: 'consumable', id: 'speed' })}
              className="px-2 py-1 rounded-lg bg-slate-900/85 border border-white/15 text-[11px] font-mono text-sky-200 hover:bg-slate-800 inline-flex items-center gap-1"
            >
              <TankzorsItemIcon frame={CONSUMABLE_ICON_FRAME.speed} size={18} />
              <span>[E] ({me.consumables.speed ?? 0})</span>
            </button>
            <button
              type="button"
              onClick={() => emitAction({ type: 'consumable', id: 'freeze' })}
              className="px-2 py-1 rounded-lg bg-slate-900/85 border border-white/15 text-[11px] font-mono text-cyan-200 hover:bg-slate-800 inline-flex items-center gap-1"
            >
              <TankzorsItemIcon frame={CONSUMABLE_ICON_FRAME.freeze} size={18} />
              <span>[Q] ({me.consumables.freeze ?? 0})</span>
            </button>
          </div>
        </div>
      )}

      {/* Touch Portrait Fallback Controls (MOBA Joystick + FIRE) */}
      {isTouchDevice && !isCompactLandscape && me && (
        <div className="flex items-center justify-between gap-4 px-3 pt-2 pb-1 touch-none">
          <TankMobaJoystick
            size={112}
            disabled={controlsDisabled}
            onChange={handleJoystickChange}
          />
          <button
            type="button"
            onPointerDown={handleFirePointerDown}
            onPointerUp={handleFirePointerEnd}
            onPointerCancel={handleFirePointerEnd}
            onLostPointerCapture={handleFirePointerEnd}
            onContextMenu={(e) => e.preventDefault()}
            className={`h-20 w-20 rounded-full border-2 font-extrabold text-sm shadow-xl touch-none select-none transition-transform ${
              touchFiring
                ? 'bg-red-500 border-yellow-200 scale-95 text-white'
                : 'bg-red-600 border-amber-300 text-white'
            }`}
          >
            BẮN
          </button>
        </div>
      )}

      {/* Non-destructive Portrait Rotation Prompt (canvas stays mounted underneath!) */}
      {showRotatePrompt && (
        <div className="fixed inset-0 z-50 bg-[#0b0f0d]/92 backdrop-blur-sm flex items-center justify-center p-6 text-center touch-none">
          <div className="w-full max-w-xs rounded-2xl bg-[#101e17] border border-[#F5C451]/45 p-6 shadow-2xl flex flex-col items-center gap-3.5">
            <div className="w-16 h-16 rounded-2xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center">
              <RotateCw className="w-9 h-9 text-amber-300 animate-spin [animation-duration:3.5s]" />
            </div>
            <h2 className="text-lg font-extrabold text-amber-200">
              Xoay ngang màn hình
            </h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              Bản đồ Tankzors PvP rộng 36×22 sẽ hiển thị toàn màn hình, sắc nét và dễ điều khiển bằng cần MOBA khi xoay ngang điện thoại.
            </p>
            <div className="flex flex-col w-full gap-2 pt-1">
              {!isStandalone && (
                <button
                  type="button"
                  onClick={handleToggleFullscreenLandscape}
                  className="h-10 w-full rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs inline-flex items-center justify-center gap-2 shadow-lg"
                >
                  <Maximize2 className="w-4 h-4" />
                  <span>
                    {isIOSDevice
                      ? 'Cách ẩn thanh Safari (Toàn MH)'
                      : 'Toàn màn hình & Xoay ngang'}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setAllowPortrait(true)}
                className="h-9 w-full rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/15 text-slate-200 font-bold text-xs"
              >
                Tiếp tục chơi dọc
              </button>
            </div>
          </div>
        </div>
      )}

      {/* iOS Safari Fullscreen (Add to Home Screen) Guide Modal */}
      {showIOSFullscreenGuide && (
        <div
          className="fixed inset-0 z-[60] bg-[#0b0f0d]/92 backdrop-blur-sm flex items-center justify-center p-4 touch-none"
          onClick={() => setShowIOSFullscreenGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-[#101e17] border border-[#F5C451]/45 p-5 shadow-2xl flex flex-col gap-3.5 text-slate-100 max-h-[92dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-extrabold text-amber-200">
                  Bật toàn màn hình trên iPhone / iPad
                </h2>
                <p className="text-[11px] text-slate-300 mt-0.5 leading-relaxed">
                  Safari không cho trang web tự ẩn thanh địa chỉ. Chỉ mất 5 giây để mở full 100% màn hình như app thật:
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSFullscreenGuide(false)}
                className="h-7 w-7 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/15 flex items-center justify-center text-slate-200 shrink-0"
                aria-label="Đóng"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-col gap-2.5 text-xs">
              <div className="flex items-center gap-3 rounded-xl bg-slate-900/80 border border-white/10 p-3">
                <span className="h-8 w-8 rounded-lg bg-sky-500/20 border border-sky-400/40 flex items-center justify-center text-sky-300 shrink-0">
                  <Share className="w-4 h-4" />
                </span>
                <p className="text-slate-200 leading-snug">
                  <strong className="text-amber-200">Bước 1:</strong> Bấm nút <strong className="text-white">Chia sẻ</strong> ở thanh công cụ của Safari.
                </p>
              </div>

              <div className="flex items-center gap-3 rounded-xl bg-slate-900/80 border border-white/10 p-3">
                <span className="h-8 w-8 rounded-lg bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center text-emerald-300 shrink-0">
                  <PlusSquare className="w-4 h-4" />
                </span>
                <p className="text-slate-200 leading-snug">
                  <strong className="text-amber-200">Bước 2:</strong> Chọn <strong className="text-white">Thêm vào MH chính</strong>, sau đó mở lại <strong className="text-amber-200">Tốc Đố Xuân</strong> từ biểu tượng trên màn hình chính.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowIOSFullscreenGuide(false)}
              className="h-10 w-full rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs shadow-lg"
            >
              Đã hiểu
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
