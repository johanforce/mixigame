import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Crosshair,
  Grid3X3,
  Heart,
  Pause,
  Play,
  RotateCcw,
  Shield,
  ShoppingBag,
  Star,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { TankzorsEngine } from '../games/tankzors/engine';
import {
  DEFAULT_SAVE,
  RESEARCH_DEFS,
  TOTAL_LEVELS,
  WEAPON_ORDER,
  WEAPONS,
} from '../games/tankzors/types';
import type {
  AllyTypeId,
  Direction,
  EquipmentId,
  HudSnapshot,
  ResearchId,
  TankzorsSaveData,
} from '../games/tankzors/types';

type ShopTab = 'weapons' | 'secondary' | 'allies' | 'defense' | 'repair' | 'gear' | 'research';

const SHOP_TABS: Array<{ id: ShopTab; label: string }> = [
  { id: 'weapons', label: 'Chính (7)' },
  { id: 'secondary', label: 'Phụ (7)' },
  { id: 'allies', label: 'Đồng minh (3)' },
  { id: 'defense', label: 'Giáp (3)' },
  { id: 'repair', label: 'Sửa chữa (3)' },
  { id: 'gear', label: 'Trang bị (6)' },
  { id: 'research', label: 'Nghiên cứu (9)' },
];

const SECONDARY_ITEMS: Array<{
  id: EquipmentId;
  name: string;
  pack: number;
  cost: number;
  desc: string;
  keyHint?: string;
}> = [
  { id: 'artillery', name: 'Pháo kích (Artillery)', pack: 2, cost: 60, desc: 'Bắn đạn pháo hạng nặng nổ rộng vào địch', keyHint: 'F' },
  { id: 'mine1', name: 'Mìn TMD-5', pack: 2, cost: 20, desc: 'Mìn chống tăng tiêu chuẩn (ST 6)', keyHint: 'M' },
  { id: 'mine2', name: 'Mìn TMD-9', pack: 2, cost: 45, desc: 'Mìn hạng nặng (ST 14 + nổ lan)', keyHint: 'M' },
  { id: 'tnt1', name: 'Thuốc nổ TNT x70', pack: 2, cost: 35, desc: 'Bom hẹn giờ 2s (ST 11 · bán kính 1.7 ô)', keyHint: 'T' },
  { id: 'tnt2', name: 'Thuốc nổ TNT x100', pack: 2, cost: 60, desc: 'Bom hẹn giờ 2s (ST 18 · bán kính 2.4 ô)', keyHint: 'T' },
  { id: 'tnt3', name: 'Thuốc nổ TNT x160', pack: 1, cost: 110, desc: 'Bom cực mạnh 2s (ST 28 · bán kính 3.2 ô)', keyHint: 'T' },
  { id: 'airstrike', name: 'Không kích (Airstrike)', pack: 1, cost: 140, desc: 'Gọi máy bay thả bom dọc tuyến địch', keyHint: 'G' },
];

const ALLY_ITEMS: Array<{ id: AllyTypeId; name: string; cost: number; desc: string }> = [
  { id: 'ally_light', name: 'Xe đồng minh hạng nhẹ', cost: 65, desc: 'Cơ động nhanh, hỗ trợ bắn tỉa cạnh bạn' },
  { id: 'ally_heavy', name: 'Xe đồng minh hạng nặng', cost: 120, desc: 'Giáp dày, hỏa lực mạnh, giữ tuyến trước' },
  { id: 'ally_siege', name: 'Xe công thành đồng minh', cost: 150, desc: 'Pháo tầm xa công phá lô cốt & Boss' },
];

const RESEARCH_ORDER: ResearchId[] = [
  'interest',
  'bullet',
  'artillery',
  'mine',
  'tnt',
  'armor',
  'shield',
  'airstrike',
  'ally',
];

interface TankzorsProModalProps {
  open: boolean;
  onClose: () => void;
}

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  levelIndex: 0,
  levelName: 'Đang tải...',
  missionLabel: 'Tiêu diệt toàn bộ địch',
  missionDetail: '',
  timerSeconds: null,
  timerMode: null,
  hp: 8,
  maxHp: 8,
  shield: 0,
  maxShield: 0,
  lives: 3,
  enemiesRemaining: 0,
  enemiesAlive: 0,
  enemiesTotal: 0,
  alliesAlive: 0,
  blueFlagsLeft: 0,
  carryingRedFlag: false,
  radarEnemyLeft: 0,
  reactorEnemyLeft: 0,
  turretsEnemyLeft: 0,
  coins: DEFAULT_SAVE.coins,
  stars: 0,
  kills: 0,
  activeWeapon: 'light',
  ammo: { ...DEFAULT_SAVE.ammo },
  mines: DEFAULT_SAVE.mines,
  equipment: { ...DEFAULT_SAVE.equipment },
  consumables: { ...DEFAULT_SAVE.consumables },
  research: { ...DEFAULT_SAVE.research },
  radar: DEFAULT_SAVE.radar,
  thermalLevel: DEFAULT_SAVE.thermalLevel,
  freezeTimer: 0,
  speedTimer: 0,
  score: 0,
  rewardCoins: 0,
  rewardStars: 0,
  defeatReason: '',
  modernTank: false,
  armorLevel: 0,
  shieldLevel: 0,
  muted: false,
};

function formatTimer(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

export function TankzorsProModal({ open, onClose }: TankzorsProModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<TankzorsEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [saveSnapshot, setSaveSnapshot] = useState<TankzorsSaveData>({
    ...DEFAULT_SAVE,
    ammo: { ...DEFAULT_SAVE.ammo },
    equipment: { ...DEFAULT_SAVE.equipment },
    consumables: { ...DEFAULT_SAVE.consumables },
    research: { ...DEFAULT_SAVE.research },
    completedLevels: [],
  });
  const [levelDrawerOpen, setLevelDrawerOpen] = useState(false);
  const [shopOpen, setShopOpen] = useState(false);
  const [shopTab, setShopTab] = useState<ShopTab>('weapons');
  const [logoFailed, setLogoFailed] = useState(false);

  useEffect(() => {
    if (!open || !canvasRef.current) return;
    const engine = new TankzorsEngine(canvasRef.current, (snap) => {
      setHud(snap);
      setSaveSnapshot(engine.getSave());
    });
    engineRef.current = engine;
    setSaveSnapshot(engine.getSave());

    const ro = new ResizeObserver(() => engine.resize());
    if (canvasRef.current.parentElement) {
      ro.observe(canvasRef.current.parentElement);
    }

    return () => {
      ro.disconnect();
      engine.destroy();
      engineRef.current = null;
    };
  }, [open]);

  if (!open) return null;

  const engine = engineRef.current;

  const handleTouchDir = (dir: Direction | null) => {
    engine?.setTouchDir(dir);
  };

  const openShop = () => {
    if (hud.phase === 'playing') engine?.togglePause();
    setLevelDrawerOpen(false);
    setShopOpen(true);
  };

  const closeShop = () => {
    setShopOpen(false);
  };

  const openLevels = () => {
    if (hud.phase === 'playing') engine?.togglePause();
    setShopOpen(false);
    setLevelDrawerOpen(true);
  };

  const launchLevel = (idx: number) => {
    setLevelDrawerOpen(false);
    setShopOpen(false);
    void engine?.startLevel(idx);
  };

  const hpPct = Math.max(0, Math.min(100, (hud.hp / Math.max(1, hud.maxHp)) * 100));
  const shieldPct = hud.maxShield > 0 ? Math.max(0, Math.min(100, (hud.shield / hud.maxShield) * 100)) : 0;

  return (
    <div
      className="fixed inset-0 z-[70] flex flex-col bg-[#140d0b] text-[#f8efe2] select-none"
      role="dialog"
      aria-modal="true"
      aria-label="Tankzors Pro Web"
    >
      {/* Top command bar */}
      <header className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-2.5 sm:px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 bg-[#23110e] border-b border-[#b88635]/40">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#3c1b15] hover:bg-[#52241c] border border-[#b88635]/40 text-xs font-bold text-[#f8e3b7] transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Về sảnh</span>
          </button>

          <div className="flex items-center gap-2 min-w-0">
            <img
              src="/tankzors/texture_hd/ui/icon.png"
              alt=""
              className="w-6 h-6 rounded"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-extrabold tracking-wide text-[#f6d27d] whitespace-nowrap">
                  Màn {String(hud.levelIndex + 1).padStart(2, '0')}/{TOTAL_LEVELS}
                </span>
                {hud.timerSeconds !== null && (
                  <span
                    className={`px-1.5 py-0.5 rounded text-[11px] font-mono font-bold ${
                      hud.timerMode === 'lose' ? 'bg-red-900/80 text-red-200' : 'bg-emerald-900/80 text-emerald-200'
                    }`}
                  >
                    {formatTimer(hud.timerSeconds)}
                  </span>
                )}
              </div>
              <div className="text-[11px] text-[#e5cfb0]/80 truncate max-w-[200px] sm:max-w-[300px]">
                {hud.missionLabel}
              </div>
            </div>
          </div>
        </div>

        {/* Status telemetry chips */}
        <div className="flex items-center gap-1.5 sm:gap-2 text-xs font-semibold max-w-full overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div className="hidden md:flex items-center gap-1.5 px-2 py-1 rounded bg-black/35 border border-white/10">
            <Heart className="w-3.5 h-3.5 text-emerald-400" />
            <div className="w-16 h-2 bg-black/70 rounded overflow-hidden">
              <div className="h-full bg-emerald-400 transition-all" style={{ width: `${hpPct}%` }} />
            </div>
            <span className="font-mono text-[11px]">{hud.hp}/{hud.maxHp}</span>
          </div>

          {hud.maxShield > 0 && (
            <div className="hidden lg:flex items-center gap-1.5 px-2 py-1 rounded bg-black/35 border border-white/10">
              <Shield className="w-3.5 h-3.5 text-sky-400" />
              <div className="w-12 h-2 bg-black/70 rounded overflow-hidden">
                <div className="h-full bg-sky-400 transition-all" style={{ width: `${shieldPct}%` }} />
              </div>
            </div>
          )}

          <span className="px-2 py-1 rounded bg-black/35 border border-white/10 text-red-300 font-mono text-[11px]" title="Địch còn lại">
            Địch: {hud.enemiesRemaining}
          </span>
          <span className="px-2 py-1 rounded bg-black/35 border border-white/10 text-rose-300 font-mono text-[11px]" title="Số mạng">
            ♥ {hud.lives}
          </span>
          <span className="px-2 py-1 rounded bg-black/35 border border-[#d4a44d]/40 text-[#f8d474] font-mono text-[11px]" title="Xu hiện có">
            {hud.coins} xu
          </span>

          <button
            type="button"
            onClick={openShop}
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[#3c2712] hover:bg-[#523618] border border-[#d4a44d]/45 text-[#f6d27d] text-xs font-bold cursor-pointer"
            title="Kho vũ khí & Nâng cấp"
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Kho</span>
          </button>
          <button
            type="button"
            onClick={openLevels}
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[#2d1b18] hover:bg-[#432924] border border-[#b88635]/40 text-[#f8e3b7] text-xs font-bold cursor-pointer"
            title="Chọn bản đồ (70 màn)"
          >
            <Grid3X3 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">70 màn</span>
          </button>
          <button
            type="button"
            onClick={() => engine?.togglePause()}
            className="p-1.5 rounded-lg bg-[#2d1b18] hover:bg-[#432924] border border-white/15 cursor-pointer"
            aria-label={hud.phase === 'paused' ? 'Tiếp tục' : 'Tạm dừng'}
            title={hud.phase === 'paused' ? 'Tiếp tục (P)' : 'Tạm dừng (P)'}
          >
            {hud.phase === 'paused' ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => engine?.toggleMute()}
            className="p-1.5 rounded-lg bg-[#2d1b18] hover:bg-[#432924] border border-white/15 cursor-pointer"
            aria-label={hud.muted ? 'Bật âm thanh' : 'Tắt âm thanh'}
          >
            {hud.muted ? <VolumeX className="w-3.5 h-3.5 text-red-300" /> : <Volume2 className="w-3.5 h-3.5 text-amber-200" />}
          </button>
        </div>
      </header>

      {/* Main viewport canvas area */}
      <div className="relative flex-1 min-h-0 overflow-hidden bg-[#181412]">
        <canvas
          ref={canvasRef}
          className="block w-full h-full"
          style={{ imageRendering: 'pixelated' }}
        />

        {/* Subtle active buffs indicator */}
        {hud.phase === 'playing' && (hud.freezeTimer > 0 || hud.speedTimer > 0 || hud.carryingRedFlag) && (
          <div className="pointer-events-none absolute top-3 left-3 flex flex-wrap gap-1.5">
            {hud.carryingRedFlag && (
              <span className="px-2 py-0.5 rounded bg-red-800/90 border border-red-400 text-[11px] font-bold text-white">
                Đang giữ cờ đỏ — về căn cứ!
              </span>
            )}
            {hud.freezeTimer > 0 && (
              <span className="px-2 py-0.5 rounded bg-sky-900/90 border border-sky-400 text-[11px] font-bold text-sky-100">
                Đóng băng {Math.ceil(hud.freezeTimer)}s
              </span>
            )}
            {hud.speedTimer > 0 && (
              <span className="px-2 py-0.5 rounded bg-cyan-900/90 border border-cyan-300 text-[11px] font-bold text-cyan-100">
                Tăng tốc {Math.ceil(hud.speedTimer)}s
              </span>
            )}
          </div>
        )}

        {/* Mobile touch controls */}
        {hud.phase === 'playing' && (
          <div className="pointer-events-none absolute inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] flex items-end justify-between md:hidden">
            <div className="pointer-events-auto grid grid-cols-3 gap-1 w-32 h-32 touch-none">
              <div />
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  handleTouchDir('up');
                }}
                onPointerUp={() => handleTouchDir(null)}
                onPointerCancel={() => handleTouchDir(null)}
                onPointerLeave={() => handleTouchDir(null)}
                className="flex items-center justify-center rounded-lg bg-black/55 border border-amber-300/40 text-amber-100 active:bg-amber-700/70 touch-none"
                aria-label="Lên"
              >
                <ArrowUp className="w-5 h-5" />
              </button>
              <div />
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  handleTouchDir('left');
                }}
                onPointerUp={() => handleTouchDir(null)}
                onPointerCancel={() => handleTouchDir(null)}
                onPointerLeave={() => handleTouchDir(null)}
                className="flex items-center justify-center rounded-lg bg-black/55 border border-amber-300/40 text-amber-100 active:bg-amber-700/70 touch-none"
                aria-label="Trái"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <div />
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  handleTouchDir('right');
                }}
                onPointerUp={() => handleTouchDir(null)}
                onPointerCancel={() => handleTouchDir(null)}
                onPointerLeave={() => handleTouchDir(null)}
                className="flex items-center justify-center rounded-lg bg-black/55 border border-amber-300/40 text-amber-100 active:bg-amber-700/70 touch-none"
                aria-label="Phải"
              >
                <ArrowRight className="w-5 h-5" />
              </button>
              <div />
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  handleTouchDir('down');
                }}
                onPointerUp={() => handleTouchDir(null)}
                onPointerCancel={() => handleTouchDir(null)}
                onPointerLeave={() => handleTouchDir(null)}
                className="flex items-center justify-center rounded-lg bg-black/55 border border-amber-300/40 text-amber-100 active:bg-amber-700/70 touch-none"
                aria-label="Xuống"
              >
                <ArrowDown className="w-5 h-5" />
              </button>
              <div />
            </div>

            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                engine?.setTouchFire(true);
              }}
              onPointerUp={() => engine?.setTouchFire(false)}
              onPointerCancel={() => engine?.setTouchFire(false)}
              onPointerLeave={() => engine?.setTouchFire(false)}
              className="pointer-events-auto w-16 h-16 rounded-full bg-[#b91c1c]/85 border-2 border-[#f6d27d] text-white flex items-center justify-center shadow-lg active:scale-95 touch-none"
              aria-label="Bắn"
            >
              <Crosshair className="w-7 h-7" />
            </button>
          </div>
        )}

        {/* Title overlay */}
        {hud.phase === 'title' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/62 backdrop-blur-[2px] px-4 text-center">
            {!logoFailed ? (
              <img
                src="/tankzors/texture_hd/ui/intro_logo.png"
                alt="Tankzors Pro"
                className="w-72 max-w-[82vw] mb-4 drop-shadow-2xl"
                onError={() => setLogoFailed(true)}
              />
            ) : (
              <h2 className="text-4xl font-black tracking-wider text-[#f6d27d] mb-3">TANKZORS PRO</h2>
            )}
            <p className="text-sm text-[#f3e3c6] mb-1 font-semibold">
              Bản dựng web từ tài nguyên gốc · 70 bản đồ chiến dịch
            </p>
            <p className="text-xs text-[#e5cfb0]/75 mb-5 max-w-md">
              Màn {hud.levelIndex + 1}: {hud.missionLabel} · Di chuyển: WASD / Mũi tên · Bắn: Space · Đạn: 1–7 · Mìn: M · TNT: T · Pháo: F · Không kích: G · Sửa: R
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => launchLevel(hud.levelIndex)}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-b from-[#d93829] to-[#8f1d14] hover:from-[#e64435] hover:to-[#a52218] border-2 border-[#f6d27d] text-[#fff6e0] font-extrabold text-sm shadow-xl cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Chơi Màn {String(hud.levelIndex + 1).padStart(2, '0')}</span>
              </button>
              <button
                type="button"
                onClick={openLevels}
                className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-[#2d1b18] hover:bg-[#432924] border border-[#b88635]/60 text-[#f8e3b7] font-bold text-sm cursor-pointer"
              >
                <Grid3X3 className="w-4 h-4" />
                <span>Chọn màn (1–70)</span>
              </button>
            </div>
          </div>
        )}

        {/* Pause overlay */}
        {hud.phase === 'paused' && !levelDrawerOpen && !shopOpen && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/68 backdrop-blur-[2px] px-4 text-center">
            <h2 className="text-2xl font-extrabold text-[#f6d27d] mb-2">Tạm dừng</h2>
            <p className="text-xs text-[#e5cfb0]/80 mb-5">Màn {hud.levelIndex + 1}: {hud.missionLabel}</p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => engine?.togglePause()}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#b91c1c] hover:bg-[#dc2626] border border-[#f6d27d] text-white font-bold text-sm cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" /> Tiếp tục
              </button>
              <button
                type="button"
                onClick={() => launchLevel(hud.levelIndex)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#2d1b18] hover:bg-[#432924] border border-[#b88635]/50 text-[#f8e3b7] font-bold text-sm cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" /> Chơi lại
              </button>
              <button
                type="button"
                onClick={openShop}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#3c2712] hover:bg-[#523618] border border-[#d4a44d]/50 text-[#f6d27d] font-bold text-sm cursor-pointer"
              >
                <ShoppingBag className="w-4 h-4" /> Kho vũ khí
              </button>
            </div>
          </div>
        )}

        {/* Victory overlay */}
        {hud.phase === 'victory' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/72 backdrop-blur-[2px] px-4 text-center">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-900/60 border border-[#f6d27d]/60 text-[#f6d27d] text-xs font-bold mb-2">
              <Star className="w-3.5 h-3.5 fill-current" /> Hoàn thành nhiệm vụ
            </div>
            <h2 className="text-3xl font-black text-[#fde047] mb-2">
              Thắng Màn {String(hud.levelIndex + 1).padStart(2, '0')}!
            </h2>
            <div className="flex flex-wrap justify-center gap-4 text-xs text-[#f3e3c6] mb-6 bg-black/40 px-5 py-3 rounded-xl border border-[#b88635]/35">
              <span>Hạ gục: <strong className="text-white">{hud.kills}</strong></span>
              <span>Điểm: <strong className="text-white">{hud.score}</strong></span>
              <span>Thưởng: <strong className="text-[#fde047]">+{hud.rewardCoins} xu</strong></span>
              {hud.rewardStars > 0 && <span>Sao: <strong className="text-[#fde047]">+{hud.rewardStars}</strong></span>}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3">
              {hud.levelIndex + 1 < TOTAL_LEVELS && (
                <button
                  type="button"
                  onClick={() => launchLevel(hud.levelIndex + 1)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-b from-[#d93829] to-[#8f1d14] border-2 border-[#f6d27d] text-white font-extrabold text-sm cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" /> Màn tiếp theo ({hud.levelIndex + 2})
                </button>
              )}
              <button
                type="button"
                onClick={openShop}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#3c2712] hover:bg-[#523618] border border-[#d4a44d]/50 text-[#f6d27d] font-bold text-sm cursor-pointer"
              >
                <ShoppingBag className="w-4 h-4" /> Nâng cấp
              </button>
              <button
                type="button"
                onClick={() => launchLevel(hud.levelIndex)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#2d1b18] hover:bg-[#432924] border border-white/20 text-[#f8e3b7] font-bold text-sm cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" /> Chơi lại
              </button>
            </div>
          </div>
        )}

        {/* Defeat overlay */}
        {hud.phase === 'defeat' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/75 backdrop-blur-[2px] px-4 text-center">
            <h2 className="text-3xl font-black text-red-400 mb-2">Thất bại</h2>
            <p className="text-sm text-[#f3e3c6] mb-5">{hud.defeatReason || 'Xe tăng của bạn đã bị phá hủy.'}</p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => launchLevel(hud.levelIndex)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#b91c1c] hover:bg-[#dc2626] border border-[#f6d27d] text-white font-extrabold text-sm cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" /> Thử lại Màn {hud.levelIndex + 1}
              </button>
              <button
                type="button"
                onClick={openLevels}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#2d1b18] hover:bg-[#432924] border border-white/20 text-[#f8e3b7] font-bold text-sm cursor-pointer"
              >
                <Grid3X3 className="w-4 h-4" /> Chọn màn khác
              </button>
            </div>
          </div>
        )}

        {/* 70-Level Campaign Selector Drawer */}
        {levelDrawerOpen && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/78 backdrop-blur-sm p-3 sm:p-6">
            <div className="w-full max-w-3xl max-h-full flex flex-col rounded-2xl bg-[#211310] border border-[#b88635]/50 shadow-2xl overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3 border-b border-[#b88635]/30">
                <div>
                  <h3 className="text-base font-extrabold text-[#f6d27d]">Chiến dịch 70 bản đồ gốc</h3>
                  <p className="text-[11px] text-[#e5cfb0]/75">
                    Đã hoàn thành: {saveSnapshot.completedLevels.length}/{TOTAL_LEVELS} · Chọn bất kỳ màn nào để chơi ngay
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setLevelDrawerOpen(false)}
                  className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
                  aria-label="Đóng"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-3 sm:p-4 grid grid-cols-5 sm:grid-cols-7 md:grid-cols-10 gap-2">
                {Array.from({ length: TOTAL_LEVELS }, (_, idx) => {
                  const done = saveSnapshot.completedLevels.includes(idx);
                  const current = hud.levelIndex === idx;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => launchLevel(idx)}
                      className={`relative h-11 rounded-lg font-mono text-xs font-bold border transition-colors cursor-pointer ${
                        current
                          ? 'bg-[#b91c1c] border-[#f6d27d] text-white'
                          : done
                            ? 'bg-emerald-900/55 border-emerald-400/60 text-emerald-100 hover:bg-emerald-800/65'
                            : 'bg-[#2d1c17] border-[#b88635]/30 text-[#f3e3c6] hover:bg-[#442921]'
                      }`}
                    >
                      {String(idx + 1).padStart(2, '0')}
                      {done && (
                        <Star className="w-2.5 h-2.5 fill-amber-300 text-amber-300 absolute top-1 right-1" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Armory / Shop Drawer (7 original Tankzors Pro categories) */}
        {shopOpen && (() => {
          const armorDiscountMult = 1 - hud.research.armor * 0.1;
          const armorDiscountPct = hud.research.armor * 10;
          const tempArmorCost = Math.round(45 * armorDiscountMult);
          const permArmorCost = Math.round((80 + hud.armorLevel * 60) * armorDiscountMult);
          const shieldCost = Math.round((90 + hud.shieldLevel * 65) * armorDiscountMult);
          const repairNowCost = Math.round(35 * armorDiscountMult);
          const repairAlliesCost = Math.round(hud.alliesAlive * 20 * armorDiscountMult);
          const isFull = hud.hp >= hud.maxHp && hud.shield >= hud.maxShield;
          const inBattle = hud.phase === 'playing' || hud.phase === 'paused';

          return (
            <div className="absolute inset-0 flex items-center justify-center bg-black/78 backdrop-blur-sm p-3 sm:p-6">
              <div className="w-full max-w-3xl max-h-full flex flex-col rounded-2xl bg-[#211310] border border-[#b88635]/50 shadow-2xl overflow-hidden">
                <div className="flex items-center justify-between px-4 py-3 border-b border-[#b88635]/30">
                  <div>
                    <h3 className="text-base font-extrabold text-[#f6d27d]">Kho vũ khí & Nâng cấp (38 mục)</h3>
                    <p className="text-xs text-[#fde047] font-mono">
                      Xu: {hud.coins} · Sao: {hud.stars} · Mạng: {hud.lives} · HP: {hud.hp}/{hud.maxHp}
                      {hud.maxShield > 0 ? ` · Khiên: ${hud.shield}/${hud.maxShield}` : ''}
                      {armorDiscountPct > 0 ? ` · Giảm giá giáp -${armorDiscountPct}%` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={closeShop}
                    className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
                    aria-label="Đóng"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* 7-category tab bar */}
                <div className="flex items-center gap-1 px-3 py-2 bg-[#1a0f0c] border-b border-[#b88635]/25 overflow-x-auto">
                  {SHOP_TABS.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setShopTab(t.id)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap border transition-colors cursor-pointer ${
                        shopTab === t.id
                          ? 'bg-[#b91c1c] border-[#f6d27d] text-white'
                          : 'bg-[#2c1a15] border-[#b88635]/25 text-[#e5cfb0] hover:bg-[#3f251e]'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                <div className="flex-1 overflow-y-auto p-3 sm:p-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  {shopTab === 'weapons' &&
                    WEAPON_ORDER.map((id) => {
                      const def = WEAPONS[id];
                      const dmg = def.damage + hud.research.bullet;
                      if (id === 'light') {
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => engine?.selectWeapon('light')}
                            className="flex items-center justify-between p-3 rounded-xl bg-[#2d1c17] hover:bg-[#3e261f] border border-[#b88635]/30 text-left cursor-pointer"
                          >
                            <div>
                              <div className="font-bold text-[#f8e3b7]">[{def.key}] {def.name}</div>
                              <div className="text-[11px] text-[#e5cfb0]/80">ST {dmg} · Vô hạn đạn</div>
                              <div className="text-[10px] text-emerald-300">
                                {hud.activeWeapon === 'light' ? 'Đang trang bị' : 'Nhấn để chọn'}
                              </div>
                            </div>
                            <span className="px-2 py-1 rounded bg-[#472b12] text-emerald-300 font-mono font-bold shrink-0">
                              MIỄN PHÍ
                            </span>
                          </button>
                        );
                      }
                      const affordable = hud.coins >= def.cost;
                      return (
                        <button
                          key={id}
                          type="button"
                          disabled={!affordable}
                          onClick={() => engine?.buyAmmo(id)}
                          className="flex items-center justify-between p-3 rounded-xl bg-[#2d1c17] hover:bg-[#3e261f] disabled:opacity-45 border border-[#b88635]/30 text-left cursor-pointer disabled:cursor-not-allowed"
                        >
                          <div>
                            <div className="font-bold text-[#f8e3b7]">
                              [{def.key}] {def.name} (+{def.ammoPack})
                            </div>
                            <div className="text-[11px] text-[#e5cfb0]/80">
                              {def.desc}
                              {hud.research.bullet > 0 ? ` (+${hud.research.bullet} NC)` : ''}
                            </div>
                            <div className="text-[10px] text-[#f6d27d]/80">Đang có: {hud.ammo[id]} viên</div>
                          </div>
                          <span className="px-2 py-1 rounded bg-[#472b12] text-[#fde047] font-mono font-bold shrink-0">
                            {def.cost} xu
                          </span>
                        </button>
                      );
                    })}

                  {shopTab === 'secondary' &&
                    SECONDARY_ITEMS.map((item) => {
                      const affordable = hud.coins >= item.cost;
                      const owned = hud.equipment[item.id];
                      return (
                        <button
                          key={item.id}
                          type="button"
                          disabled={!affordable}
                          onClick={() => engine?.buyEquipment(item.id)}
                          className="flex items-center justify-between p-3 rounded-xl bg-[#2d1c17] hover:bg-[#3e261f] disabled:opacity-45 border border-[#b88635]/30 text-left cursor-pointer disabled:cursor-not-allowed"
                        >
                          <div>
                            <div className="font-bold text-[#f8e3b7]">
                              {item.name} (+{item.pack})
                            </div>
                            <div className="text-[11px] text-[#e5cfb0]/80">{item.desc}</div>
                            <div className="text-[10px] text-[#f6d27d]/80">
                              Đang có: {owned} {item.keyHint ? `· Phím [${item.keyHint}]` : ''}
                            </div>
                          </div>
                          <span className="px-2 py-1 rounded bg-[#472b12] text-[#fde047] font-mono font-bold shrink-0">
                            {item.cost} xu
                          </span>
                        </button>
                      );
                    })}

                  {shopTab === 'allies' && (
                    <>
                      <div className="sm:col-span-2 px-3 py-2 rounded-lg bg-black/35 border border-white/10 text-[11px] text-[#e5cfb0]">
                        Xe đồng minh đang chiến đấu: <strong className="text-emerald-300">{hud.alliesAlive}</strong>
                        {hud.research.ally > 0 && ` · Nghiên cứu đồng minh: +${hud.research.ally * 4} HP`}
                        {!inBattle && ' · Hãy vào màn chơi để gọi tiếp viện.'}
                      </div>
                      {ALLY_ITEMS.map((item) => {
                        const canBuy = inBattle && hud.coins >= item.cost;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            disabled={!canBuy}
                            onClick={() => engine?.buyAlly(item.id)}
                            className="flex items-center justify-between p-3 rounded-xl bg-[#2d1c17] hover:bg-[#3e261f] disabled:opacity-45 border border-[#b88635]/30 text-left cursor-pointer disabled:cursor-not-allowed"
                          >
                            <div>
                              <div className="font-bold text-[#f8e3b7]">{item.name}</div>
                              <div className="text-[11px] text-[#e5cfb0]/80">{item.desc}</div>
                            </div>
                            <span className="px-2 py-1 rounded bg-[#472b12] text-[#fde047] font-mono font-bold shrink-0">
                              {item.cost} xu
                            </span>
                          </button>
                        );
                      })}
                    </>
                  )}

                  {shopTab === 'defense' && (
                    <>
                      <button
                        type="button"
                        disabled={!inBattle || hud.coins < tempArmorCost}
                        onClick={() => engine?.buyTempArmor()}
                        className="flex items-center justify-between p-3 rounded-xl bg-[#2d1c17] hover:bg-[#3e261f] disabled:opacity-45 border border-[#b88635]/30 text-left cursor-pointer disabled:cursor-not-allowed"
                      >
                        <div>
                          <div className="font-bold text-[#f8e3b7]">Giáp tạm thời (+4 HP màn này)</div>
                          <div className="text-[11px] text-[#e5cfb0]/75">Cộng thêm HP tối đa trong trận hiện tại</div>
                        </div>
                        <span className="px-2 py-1 rounded bg-[#472b12] text-[#fde047] font-mono font-bold shrink-0">
                          {tempArmorCost} xu
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={hud.armorLevel >= 5 || hud.coins < permArmorCost}
                        onClick={() => engine?.upgradeArmor()}
                        className="flex items-center justify-between p-3 rounded-xl bg-[#2d1c17] hover:bg-[#3e261f] disabled:opacity-45 border border-[#b88635]/30 text-left cursor-pointer disabled:cursor-not-allowed"
                      >
                        <div>
                          <div className="font-bold text-[#f8e3b7]">Giáp vĩnh viễn (+3 HP tối đa)</div>
                          <div className="text-[11px] text-[#e5cfb0]/75">Cấp {hud.armorLevel}/5 · Lưu sang mọi màn</div>
                        </div>
                        <span className="px-2 py-1 rounded bg-[#472b12] text-[#fde047] font-mono font-bold shrink-0">
                          {hud.armorLevel >= 5 ? 'TỐI ĐA' : `${permArmorCost} xu`}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={hud.shieldLevel >= 5 || hud.coins < shieldCost}
                        onClick={() => engine?.upgradeShield()}
                        className="flex items-center justify-between p-3 rounded-xl bg-[#2d1c17] hover:bg-[#3e261f] disabled:opacity-45 border border-[#b88635]/30 text-left cursor-pointer disabled:cursor-not-allowed"
                      >
                        <div>
                          <div className="font-bold text-[#f8e3b7]">Khiên năng lượng (+3)</div>
                          <div className="text-[11px] text-[#e5cfb0]/75">Cấp {hud.shieldLevel}/5 · Tự nạp đầy mỗi màn</div>
                        </div>
                        <span className="px-2 py-1 rounded bg-[#472b12] text-[#fde047] font-mono font-bold shrink-0">
                          {hud.shieldLevel >= 5 ? 'TỐI ĐA' : `${shieldCost} xu`}
                        </span>
                      </button>
                    </>
                  )}

                  {shopTab === 'repair' && (
                    <>
                      <button
                        type="button"
                        disabled={hud.coins < 40}
                        onClick={() => engine?.buyConsumable('repair_kit')}
                        className="flex items-center justify-between p-3 rounded-xl bg-[#2d1c17] hover:bg-[#3e261f] disabled:opacity-45 border border-[#b88635]/30 text-left cursor-pointer disabled:cursor-not-allowed"
                      >
                        <div>
                          <div className="font-bold text-[#f8e3b7]">Bộ sửa chữa cầm tay (+1)</div>
                          <div className="text-[11px] text-[#e5cfb0]/75">
                            Dùng ngay trong trận bằng phím [R] · Đang có: {hud.consumables.repair_kit}
                          </div>
                        </div>
                        <span className="px-2 py-1 rounded bg-[#472b12] text-[#fde047] font-mono font-bold shrink-0">
                          40 xu
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={isFull || hud.coins < repairNowCost}
                        onClick={() => engine?.buyRepair()}
                        className="flex items-center justify-between p-3 rounded-xl bg-[#2d1c17] hover:bg-[#3e261f] disabled:opacity-45 border border-[#b88635]/30 text-left cursor-pointer disabled:cursor-not-allowed"
                      >
                        <div>
                          <div className="font-bold text-[#f8e3b7]">Sửa chữa toàn bộ ngay</div>
                          <div className="text-[11px] text-[#e5cfb0]/75">
                            {isFull ? 'HP & Khiên đã đầy' : `Hồi đầy (${hud.hp}/${hud.maxHp} HP)`}
                          </div>
                        </div>
                        <span className="px-2 py-1 rounded bg-[#472b12] text-[#fde047] font-mono font-bold shrink-0">
                          {isFull ? 'ĐẦY' : `${repairNowCost} xu`}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={hud.alliesAlive === 0 || hud.coins < repairAlliesCost}
                        onClick={() => engine?.buyRepairAllies()}
                        className="flex items-center justify-between p-3 rounded-xl bg-[#2d1c17] hover:bg-[#3e261f] disabled:opacity-45 border border-[#b88635]/30 text-left cursor-pointer disabled:cursor-not-allowed"
                      >
                        <div>
                          <div className="font-bold text-[#f8e3b7]">Sửa toàn bộ đồng minh</div>
                          <div className="text-[11px] text-[#e5cfb0]/75">
                            Đang có {hud.alliesAlive} xe đồng minh trên sân
                          </div>
                        </div>
                        <span className="px-2 py-1 rounded bg-[#472b12] text-[#fde047] font-mono font-bold shrink-0">
                          {hud.alliesAlive === 0 ? 'TRỐNG' : `${repairAlliesCost} xu`}
                        </span>
                      </button>
                    </>
                  )}

                  {shopTab === 'gear' && (
                    <>
                      <button
                        type="button"
                        disabled={hud.radar || hud.coins < 180}
                        onClick={() => engine?.buyRadar()}
                        className="flex items-center justify-between p-3 rounded-xl bg-[#2d1c17] hover:bg-[#3e261f] disabled:opacity-45 border border-[#b88635]/30 text-left cursor-pointer disabled:cursor-not-allowed"
                      >
                        <div>
                          <div className="font-bold text-[#f8e3b7]">Radar chiến thuật</div>
                          <div className="text-[11px] text-[#e5cfb0]/75">
                            {hud.radar ? 'Đã lắp đặt' : 'Hiện toàn bộ địch, đồng minh & hộp tiếp tế trên bản đồ nhỏ'}
                          </div>
                        </div>
                        <span className="px-2 py-1 rounded bg-[#472b12] text-[#fde047] font-mono font-bold shrink-0">
                          {hud.radar ? 'ĐÃ CÓ' : '180 xu'}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={hud.thermalLevel >= 4 || hud.coins < 120 + hud.thermalLevel * 50}
                        onClick={() => engine?.upgradeThermal()}
                        className="flex items-center justify-between p-3 rounded-xl bg-[#2d1c17] hover:bg-[#3e261f] disabled:opacity-45 border border-[#b88635]/30 text-left cursor-pointer disabled:cursor-not-allowed"
                      >
                        <div>
                          <div className="font-bold text-[#f8e3b7]">Kính tầm nhiệt (Phát hiện mìn)</div>
                          <div className="text-[11px] text-[#e5cfb0]/75">
                            Cấp {hud.thermalLevel}/4 · Khoanh đỏ mìn địch gần xe tăng
                          </div>
                        </div>
                        <span className="px-2 py-1 rounded bg-[#472b12] text-[#fde047] font-mono font-bold shrink-0">
                          {hud.thermalLevel >= 4 ? 'TỐI ĐA' : `${120 + hud.thermalLevel * 50} xu`}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={hud.modernTank || hud.coins < 280}
                        onClick={() => engine?.buyModernTank()}
                        className="flex items-center justify-between p-3 rounded-xl bg-[#341a14] hover:bg-[#4b251c] disabled:opacity-45 border border-[#f6d27d]/45 text-left cursor-pointer disabled:cursor-not-allowed"
                      >
                        <div>
                          <div className="font-bold text-[#f6d27d]">Khung gầm Hiện đại (Modern)</div>
                          <div className="text-[11px] text-[#e5cfb0]/75">
                            {hud.modernTank ? 'Đã sở hữu' : '+8 HP, chạy nhanh & +15% tốc bắn'}
                          </div>
                        </div>
                        <span className="px-2 py-1 rounded bg-[#472b12] text-[#fde047] font-mono font-bold shrink-0">
                          {hud.modernTank ? 'ĐÃ CÓ' : '280 xu'}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={hud.coins < 35}
                        onClick={() => engine?.buyConsumable('speed')}
                        className="flex items-center justify-between p-3 rounded-xl bg-[#2d1c17] hover:bg-[#3e261f] disabled:opacity-45 border border-[#b88635]/30 text-left cursor-pointer disabled:cursor-not-allowed"
                      >
                        <div>
                          <div className="font-bold text-[#f8e3b7]">Bình tăng tốc (+1)</div>
                          <div className="text-[11px] text-[#e5cfb0]/75">
                            +40% tốc độ trong 12s · Đang có: {hud.consumables.speed}
                          </div>
                        </div>
                        <span className="px-2 py-1 rounded bg-[#472b12] text-[#fde047] font-mono font-bold shrink-0">
                          35 xu
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={hud.coins < 95}
                        onClick={() => engine?.buyConsumable('freeze')}
                        className="flex items-center justify-between p-3 rounded-xl bg-[#2d1c17] hover:bg-[#3e261f] disabled:opacity-45 border border-[#b88635]/30 text-left cursor-pointer disabled:cursor-not-allowed"
                      >
                        <div>
                          <div className="font-bold text-[#f8e3b7]">Đóng băng kẻ địch (+1)</div>
                          <div className="text-[11px] text-[#e5cfb0]/75">
                            Đóng băng toàn bộ địch trong 10s · Đang có: {hud.consumables.freeze}
                          </div>
                        </div>
                        <span className="px-2 py-1 rounded bg-[#472b12] text-[#fde047] font-mono font-bold shrink-0">
                          95 xu
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={hud.coins < 150 || hud.lives >= 9}
                        onClick={() => engine?.buyLife()}
                        className="flex items-center justify-between p-3 rounded-xl bg-[#2d1c17] hover:bg-[#3e261f] disabled:opacity-45 border border-[#b88635]/30 text-left cursor-pointer disabled:cursor-not-allowed"
                      >
                        <div>
                          <div className="font-bold text-[#f8e3b7]">Thêm 1 mạng</div>
                          <div className="text-[11px] text-[#e5cfb0]/75">Hiện tại: {hud.lives}/9 mạng</div>
                        </div>
                        <span className="px-2 py-1 rounded bg-[#472b12] text-[#fde047] font-mono font-bold shrink-0">
                          {hud.lives >= 9 ? 'TỐI ĐA' : '150 xu'}
                        </span>
                      </button>
                    </>
                  )}

                  {shopTab === 'research' &&
                    RESEARCH_ORDER.map((id) => {
                      const def = RESEARCH_DEFS[id];
                      const cur = hud.research[id];
                      const maxed = cur >= def.maxLevel;
                      const cost = def.baseCost + cur * 60;
                      return (
                        <button
                          key={id}
                          type="button"
                          disabled={maxed || hud.coins < cost}
                          onClick={() => engine?.buyResearch(id)}
                          className="flex items-center justify-between p-3 rounded-xl bg-[#2d1c17] hover:bg-[#3e261f] disabled:opacity-45 border border-[#b88635]/30 text-left cursor-pointer disabled:cursor-not-allowed"
                        >
                          <div>
                            <div className="font-bold text-[#f8e3b7]">{def.name}</div>
                            <div className="text-[11px] text-[#e5cfb0]/80">{def.desc}</div>
                            <div className="text-[10px] text-amber-300">Cấp {cur}/{def.maxLevel}</div>
                          </div>
                          <span className="px-2 py-1 rounded bg-[#472b12] text-[#fde047] font-mono font-bold shrink-0">
                            {maxed ? 'TỐI ĐA' : `${cost} xu`}
                          </span>
                        </button>
                      );
                    })}
                </div>
              </div>
            </div>
          );
        })()}
      </div>

      {/* Bottom weapon & quick-action belt */}
      <footer className="shrink-0 flex items-center justify-start sm:justify-center gap-1 sm:gap-1.5 px-2 py-2 bg-[#23110e] border-t border-[#b88635]/40 overflow-x-auto">
        {WEAPON_ORDER.map((id) => {
          const def = WEAPONS[id];
          const count = id === 'light' ? '∞' : hud.ammo[id];
          const active = hud.activeWeapon === id;
          const empty = id !== 'light' && hud.ammo[id] <= 0;
          return (
            <button
              key={id}
              type="button"
              disabled={empty}
              onClick={() => engine?.selectWeapon(id)}
              className={`flex items-center gap-1 px-2 py-1.5 rounded-lg border text-[11px] font-bold whitespace-nowrap transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                active
                  ? 'bg-[#b91c1c] border-[#f6d27d] text-white shadow'
                  : 'bg-[#2e1a15] border-[#b88635]/30 text-[#f3e3c6] hover:bg-[#42261e]'
              }`}
            >
              <span className="font-mono text-[10px] opacity-75">[{def.key}]</span>
              <span>{def.shortName}</span>
              <span className="font-mono text-[10px] text-[#fde047]">{count}</span>
            </button>
          );
        })}

        <span className="w-px h-5 bg-[#b88635]/30 mx-0.5 shrink-0" />

        <button
          type="button"
          disabled={hud.equipment.mine1 + hud.equipment.mine2 <= 0 || hud.phase !== 'playing'}
          onClick={() => engine?.deployMine(1)}
          className="flex items-center gap-1 px-2 py-1.5 rounded-lg border border-amber-500/40 bg-[#3a2611] hover:bg-[#523618] text-amber-200 text-[11px] font-bold whitespace-nowrap cursor-pointer disabled:opacity-40"
        >
          <span className="font-mono text-[10px] opacity-75">[M]</span>
          <span>Mìn</span>
          <span className="font-mono text-[10px] text-[#fde047]">
            {hud.equipment.mine1 + hud.equipment.mine2}
          </span>
        </button>

        <button
          type="button"
          disabled={
            hud.equipment.tnt1 + hud.equipment.tnt2 + hud.equipment.tnt3 <= 0 ||
            hud.phase !== 'playing'
          }
          onClick={() => engine?.deployBestTnt()}
          className="flex items-center gap-1 px-2 py-1.5 rounded-lg border border-orange-500/40 bg-[#3a2111] hover:bg-[#543018] text-orange-200 text-[11px] font-bold whitespace-nowrap cursor-pointer disabled:opacity-40"
        >
          <span className="font-mono text-[10px] opacity-75">[T]</span>
          <span>TNT</span>
          <span className="font-mono text-[10px] text-[#fde047]">
            {hud.equipment.tnt1 + hud.equipment.tnt2 + hud.equipment.tnt3}
          </span>
        </button>

        <button
          type="button"
          disabled={hud.equipment.artillery <= 0 || hud.phase !== 'playing'}
          onClick={() => engine?.callArtillery()}
          className="flex items-center gap-1 px-2 py-1.5 rounded-lg border border-red-500/40 bg-[#3a1616] hover:bg-[#542020] text-red-200 text-[11px] font-bold whitespace-nowrap cursor-pointer disabled:opacity-40"
        >
          <span className="font-mono text-[10px] opacity-75">[F]</span>
          <span>Pháo</span>
          <span className="font-mono text-[10px] text-[#fde047]">{hud.equipment.artillery}</span>
        </button>

        <button
          type="button"
          disabled={hud.equipment.airstrike <= 0 || hud.phase !== 'playing'}
          onClick={() => engine?.callAirstrike()}
          className="flex items-center gap-1 px-2 py-1.5 rounded-lg border border-yellow-500/40 bg-[#382d12] hover:bg-[#524219] text-yellow-200 text-[11px] font-bold whitespace-nowrap cursor-pointer disabled:opacity-40"
        >
          <span className="font-mono text-[10px] opacity-75">[G]</span>
          <span>Bomb</span>
          <span className="font-mono text-[10px] text-[#fde047]">{hud.equipment.airstrike}</span>
        </button>

        <button
          type="button"
          disabled={hud.consumables.repair_kit <= 0 || hud.phase !== 'playing'}
          onClick={() => engine?.useConsumable('repair_kit')}
          className="flex items-center gap-1 px-2 py-1.5 rounded-lg border border-emerald-500/40 bg-[#153120] hover:bg-[#1e472e] text-emerald-200 text-[11px] font-bold whitespace-nowrap cursor-pointer disabled:opacity-40"
        >
          <span className="font-mono text-[10px] opacity-75">[R]</span>
          <span>Sửa</span>
          <span className="font-mono text-[10px] text-[#fde047]">{hud.consumables.repair_kit}</span>
        </button>

        <button
          type="button"
          disabled={hud.consumables.speed <= 0 || hud.phase !== 'playing'}
          onClick={() => engine?.useConsumable('speed')}
          className="flex items-center gap-1 px-2 py-1.5 rounded-lg border border-cyan-500/40 bg-[#122e36] hover:bg-[#1b434f] text-cyan-200 text-[11px] font-bold whitespace-nowrap cursor-pointer disabled:opacity-40"
        >
          <span>Tốc</span>
          <span className="font-mono text-[10px] text-[#fde047]">{hud.consumables.speed}</span>
        </button>

        <button
          type="button"
          disabled={hud.consumables.freeze <= 0 || hud.phase !== 'playing'}
          onClick={() => engine?.useConsumable('freeze')}
          className="flex items-center gap-1 px-2 py-1.5 rounded-lg border border-sky-500/40 bg-[#15243b] hover:bg-[#1e3557] text-sky-200 text-[11px] font-bold whitespace-nowrap cursor-pointer disabled:opacity-40"
        >
          <span>Băng</span>
          <span className="font-mono text-[10px] text-[#fde047]">{hud.consumables.freeze}</span>
        </button>
      </footer>
    </div>
  );
}
