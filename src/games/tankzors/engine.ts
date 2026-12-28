import { tankzorsAudio } from './audio';
import { loadTankzorsMap } from './mapParser';
import { drawSpriteFrame, loadTankzorsSprites } from './sprites';
import type { TankzorsSprites } from './sprites';
import {
  getMissionInfo,
  loadTankzorsSave,
  RESEARCH_DEFS,
  saveTankzorsSave,
  TOTAL_LEVELS,
  WEAPON_ORDER,
  WEAPONS,
} from './types';
import type {
  AirstrikeEntity,
  AllyTypeId,
  BulletEntity,
  ConsumableId,
  Direction,
  EquipmentId,
  ExplosionEntity,
  FloatingText,
  GamePhase,
  HudSnapshot,
  MapBonus,
  MapBuilding,
  MapMine,
  MapWall,
  ParsedMap,
  ResearchId,
  TankEntity,
  TankzorsSaveData,
  TimedBomb,
  TrackMark,
  WeaponId,
} from './types';

// Exact SubBuilds.java enemy stats table: [tankType, hp, weaponCode, shield, speedBonus]
// tankType: 1=light, 2=kamikaze, 3=heavy, 4=siege
const ENEMY_STATS_TABLE: number[][][] = [
  [
    [1, 3, 1, 0, 0],
    [1, 3, 1, 0, 1],
    [1, 5, 1, 0, 1],
    [1, 3, 2, 4, 0],
    [1, 5, 2, 0, 2],
  ],
  [
    [1, 5, 1, 0, 0],
    [1, 7, 1, 0, 0],
    [1, 9, 1, 0, 0],
    [1, 8, 3, 5, 0],
    [1, 7, 1, 0, 0],
  ],
  [
    [1, 6, 2, 0, 0],
    [1, 8, 2, 0, 0],
    [1, 9, 2, 3, 0],
    [1, 9, 4, 7, 0],
    [1, 10, 7, 0, 0],
  ],
  [
    [2, 1, 1, 0, 0],
    [2, 3, 1, 0, 0],
    [2, 3, 1, 0, 1],
    [2, 5, 1, 0, 2],
    [2, 1, 1, 0, 2],
  ],
  [
    [3, 8, 3, 0, 0],
    [3, 10, 3, 3, 0],
    [3, 12, 3, 4, 0],
    [3, 16, 5, 8, 0],
    [3, 24, 3, 10, 0],
  ],
  [
    [3, 8, 4, 0, 0],
    [3, 10, 4, 3, 0],
    [3, 12, 4, 4, 0],
    [3, 16, 6, 8, 0],
    [3, 12, 4, 16, 0],
  ],
  [
    [4, 5, 1, 0, 0],
    [4, 10, 1, 0, 0],
    [4, 15, 1, 0, 0],
    [4, 24, 1, 0, 0],
    [4, 32, 1, 0, 0],
  ],
  [
    [3, 20, 3, 7, 0],
    [3, 28, 3, 14, 0],
    [3, 36, 5, 18, 1],
    [3, 55, 7, 25, 1],
    [3, 75, 6, 35, 1],
  ],
];

const TURRET_STATS: Array<[number, number]> = [
  [8, 1],
  [12, 1],
  [8, 2],
  [12, 2],
  [14, 3],
  [15, 4],
  [18, 5],
  [22, 6],
  [26, 7],
  [26, 7],
];

const DIR_VEC: Record<Direction, { x: number; y: number }> = {
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  up: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
};

// Matches Tank.java angleSet: 0=DOWN, 90=LEFT, 180=UP, 270=RIGHT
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

const ALL_DIRS: Direction[] = ['up', 'down', 'left', 'right'];

function weaponFromCode(code: number): WeaponId {
  switch (code) {
    case 2:
      return 'double';
    case 3:
    case 4:
      return 'plasma';
    case 5:
    case 6:
      return 'ap';
    case 7:
      return 'rocket';
    default:
      return 'light';
  }
}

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

function groundFrame(kind: string, variant: number): number {
  switch (kind) {
    case 'grass':
      return variant % 6; // 0..5
    case 'sand':
      return 67 + (variant % 8); // 67..74
    case 'plate':
      return 33 + (variant % 6); // 33..38
    case 'road':
      return 90 + (variant % 4); // 90..93
    default:
      return 0;
  }
}

function stoneFrameForHp(hp: number): number {
  if (hp >= 5) return 0;
  if (hp === 4) return 3;
  if (hp === 3) return 5;
  if (hp === 2) return 7;
  return 6;
}

function bonusFrames(kind: MapBonus['kind']): number[] {
  switch (kind) {
    case 'speed':
      return [0, 1, 2];
    case 'life':
      return [3, 4, 5];
    case 'freeze':
      return [6, 7, 8];
    case 'repair':
      return [9, 10, 11];
    case 'star':
      return [12, 13, 14];
    case 'coin':
      return [15, 16, 17];
    case 'box1':
    case 'box2':
    case 'box3':
      return [18, 19];
  }
}

export class TankzorsEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private sprites: TankzorsSprites | null = null;
  private onHudUpdate: (snapshot: HudSnapshot) => void;

  private rafId: number | null = null;
  private lastTime = 0;
  private hudEmitAccum = 0;
  private phase: GamePhase = 'title';
  private save: TankzorsSaveData;

  private map: ParsedMap | null = null;
  private wallGrid: Array<Array<MapWall | null>> = [];
  private buildings: MapBuilding[] = [];
  private mines: MapMine[] = [];
  private bonuses: MapBonus[] = [];

  private player: TankEntity | null = null;
  private enemies: TankEntity[] = [];
  private allies: TankEntity[] = [];
  private bullets: BulletEntity[] = [];
  private explosions: ExplosionEntity[] = [];
  private tracks: TrackMark[] = [];
  private floats: FloatingText[] = [];
  private bombs: TimedBomb[] = [];
  private airstrikes: AirstrikeEntity[] = [];

  private enemyQueue: number[] = [];
  private allyQueue: number[] = [];
  private enemiesTotal = 0;
  private activeWeapon: WeaponId = 'light';
  private freezeTimer = 0;
  private timerSeconds: number | null = null;
  private timerMode: 'win' | 'lose' | null = null;
  private missionLabel = '';
  private missionDetail = '';
  private kills = 0;
  private score = 0;
  private rewardCoins = 0;
  private rewardStars = 0;
  private defeatReason = '';
  private shakeTimer = 0;
  private shakeMag = 0;
  private nextId = 1000;
  private animClock = 0;

  // Input state
  private keys = new Set<string>();
  private touchDir: Direction | null = null;
  private touchFire = false;
  private bufferedDir: Direction | null = null;
  private bufferedDirTimer = 0;

  // Camera
  private camX = 0;
  private camY = 0;
  private tilePx = 32;
  private viewW = 640;
  private viewH = 480;

  private loadingLevel = false;

  constructor(canvas: HTMLCanvasElement, onHudUpdate: (snapshot: HudSnapshot) => void) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Không thể khởi tạo Canvas 2D.');
    }
    this.ctx = context;
    this.onHudUpdate = onHudUpdate;
    this.save = loadTankzorsSave();
    tankzorsAudio.setMuted(this.save.muted);

    this.resize();
    this.bindEvents();
    void this.initAssets();
  }

  private async initAssets(): Promise<void> {
    try {
      this.sprites = await loadTankzorsSprites();
      await this.loadLevel(this.save.selectedLevel, 'title');
    } catch {
      this.defeatReason = 'Không thể tải tài nguyên đồ họa Tankzors Pro.';
      this.emitHud();
    }
    this.startLoop();
  }

  public destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('resize', this.resize);
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('resize', this.resize);
  }

  public resize = (): void => {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const dpr = Math.min(2.5, Math.max(1.5, window.devicePixelRatio || 1));
    this.viewW = Math.max(300, Math.floor(rect.width));
    this.viewH = Math.max(240, Math.floor(rect.height));
    this.canvas.width = Math.floor(this.viewW * dpr);
    this.canvas.height = Math.floor(this.viewH * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.imageSmoothingQuality = 'high';
    this.recomputeTileSize();
  };

  private recomputeTileSize(): void {
    if (!this.map) return;
    const fitW = this.viewW / this.map.width;
    const fitH = this.viewH / this.map.height;
    const fit = Math.floor(Math.min(fitW, fitH));
    if (fit >= 26) {
      // Whole map fits comfortably on screen
      this.tilePx = Math.min(48, Math.max(26, fit));
    } else {
      // Larger campaign maps use crisp scrolling camera
      this.tilePx = Math.min(42, Math.max(28, Math.floor(Math.min(this.viewW, this.viewH) / 14)));
    }
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }
    tankzorsAudio.unlock();
    this.keys.add(code);

    if (this.phase === 'playing') {
      if (code === 'ArrowUp' || code === 'KeyW') this.queuePlayerDir('up');
      else if (code === 'ArrowDown' || code === 'KeyS') this.queuePlayerDir('down');
      else if (code === 'ArrowLeft' || code === 'KeyA') this.queuePlayerDir('left');
      else if (code === 'ArrowRight' || code === 'KeyD') this.queuePlayerDir('right');
      else if (code === 'Digit1') this.selectWeapon('light');
      else if (code === 'Digit2') this.selectWeapon('plasma');
      else if (code === 'Digit3') this.selectWeapon('double');
      else if (code === 'Digit4') this.selectWeapon('double_plasma');
      else if (code === 'Digit5') this.selectWeapon('ap');
      else if (code === 'Digit6') this.selectWeapon('ap2');
      else if (code === 'Digit7') this.selectWeapon('rocket');
      else if (code === 'KeyQ') this.cycleWeapon(-1);
      else if (code === 'KeyE') this.cycleWeapon(1);
      else if (code === 'KeyM' || code === 'ShiftLeft' || code === 'ShiftRight') this.deployMine(1);
      else if (code === 'KeyT') this.deployBestTnt();
      else if (code === 'KeyF') this.callArtillery();
      else if (code === 'KeyG') this.callAirstrike();
      else if (code === 'KeyR') this.useConsumable('repair_kit');
      else if (code === 'KeyP' || code === 'Escape') this.togglePause();
    } else if (this.phase === 'paused' && (code === 'KeyP' || code === 'Escape')) {
      this.togglePause();
    }
  };

  private queuePlayerDir(dir: Direction): void {
    this.bufferedDir = dir;
    this.bufferedDirTimer = 0.22;
  }

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  public setTouchDir(dir: Direction | null): void {
    tankzorsAudio.unlock();
    this.touchDir = dir;
    if (dir) this.queuePlayerDir(dir);
  }

  public setTouchFire(firing: boolean): void {
    tankzorsAudio.unlock();
    this.touchFire = firing;
  }

  public getSave(): TankzorsSaveData {
    return { ...this.save, ammo: { ...this.save.ammo }, completedLevels: [...this.save.completedLevels] };
  }

  public toggleMute(): void {
    tankzorsAudio.unlock();
    this.save.muted = !this.save.muted;
    tankzorsAudio.setMuted(this.save.muted);
    saveTankzorsSave(this.save);
    this.emitHud();
  }

  public togglePause(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.keys.clear();
      this.touchDir = null;
      this.touchFire = false;
      this.emitHud();
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
      this.lastTime = performance.now();
      this.emitHud();
    }
  }

  public selectWeapon(id: WeaponId): void {
    if (id !== 'light' && this.save.ammo[id] <= 0) return;
    if (this.activeWeapon !== id) {
      this.activeWeapon = id;
      if (this.player) this.player.weapon = id;
      tankzorsAudio.play('ui_weap_switch', 0.3);
      this.emitHud();
    }
  }

  public cycleWeapon(step: number): void {
    const idx = WEAPON_ORDER.indexOf(this.activeWeapon);
    for (let k = 1; k <= WEAPON_ORDER.length; k++) {
      const next = WEAPON_ORDER[(idx + step * k + WEAPON_ORDER.length) % WEAPON_ORDER.length];
      if (next === 'light' || this.save.ammo[next] > 0) {
        this.selectWeapon(next);
        return;
      }
    }
  }

  public deployMine(tier: 1 | 2 = 1): void {
    if (this.phase !== 'playing' || !this.player || !this.map) return;
    const key: EquipmentId = tier === 2 ? 'mine2' : 'mine1';
    if (this.save.equipment[key] <= 0) {
      if (tier === 1 && this.save.equipment.mine2 > 0) {
        this.deployMine(2);
      }
      return;
    }
    const gx = this.player.gx;
    const gy = this.player.gy;
    if (this.mines.some((m) => m.active && m.gx === gx && m.gy === gy)) return;
    this.save.equipment[key] -= 1;
    this.save.mines = this.save.equipment.mine1;
    saveTankzorsSave(this.save);
    const dmg = (tier === 2 ? 14 : 6) + this.save.research.mine * 3;
    this.mines.push({
      id: this.nextId++,
      gx,
      gy,
      faction: 'ally',
      damage: dmg,
      active: true,
      tier,
    });
    tankzorsAudio.play('fx_mine_deploy', 0.45);
    this.addFloat(this.player.x, this.player.y - 0.5, tier === 2 ? 'Đặt TMD-9' : 'Đặt TMD-5', '#fde68a');
    this.emitHud();
  }

  public deployTnt(tier: 1 | 2 | 3 = 1): void {
    if (this.phase !== 'playing' || !this.player || !this.map) return;
    const key: EquipmentId = tier === 3 ? 'tnt3' : tier === 2 ? 'tnt2' : 'tnt1';
    if (this.save.equipment[key] <= 0) return;
    this.save.equipment[key] -= 1;
    saveTankzorsSave(this.save);
    const bonusR = this.save.research.tnt * 0.4;
    const radius = (tier === 3 ? 3.2 : tier === 2 ? 2.4 : 1.7) + bonusR;
    const damage = tier === 3 ? 28 : tier === 2 ? 18 : 11;
    this.bombs.push({
      id: this.nextId++,
      gx: this.player.gx,
      gy: this.player.gy,
      tier,
      fuse: 2.0,
      maxFuse: 2.0,
      radius,
      damage,
    });
    tankzorsAudio.play('fx_mine_deploy', 0.48);
    this.addFloat(this.player.x, this.player.y - 0.5, `Đặt TNT x${tier === 3 ? 160 : tier === 2 ? 100 : 70}!`, '#fb923c');
    this.emitHud();
  }

  public deployBestTnt(): void {
    if (this.save.equipment.tnt1 > 0) this.deployTnt(1);
    else if (this.save.equipment.tnt2 > 0) this.deployTnt(2);
    else if (this.save.equipment.tnt3 > 0) this.deployTnt(3);
  }

  public callArtillery(): void {
    if (this.phase !== 'playing' || !this.player || !this.map) return;
    if (this.save.equipment.artillery <= 0) return;
    this.save.equipment.artillery -= 1;
    saveTankzorsSave(this.save);

    const p = this.player;
    const v = DIR_VEC[p.dir];
    let tx = Math.max(0, Math.min(this.map.width - 1, p.gx + v.x * 4)) + 0.5;
    let ty = Math.max(0, Math.min(this.map.height - 1, p.gy + v.y * 4)) + 0.5;
    // Prefer closest enemy within 9 tiles
    let bestD = 9.5;
    for (const e of this.enemies) {
      if (e.hp <= 0) continue;
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      if (d < bestD) {
        bestD = d;
        tx = e.x;
        ty = e.y;
      }
    }

    const dmg = 14 + this.save.research.artillery * 4;
    const radius = 1.9 + this.save.research.artillery * 0.35;
    tankzorsAudio.play('shell_artillery', 0.5);
    this.spawnExplosion('big_red', tx, ty, radius * 1.4);
    this.shake(0.35, 7);
    this.dealAreaExplosion(tx, ty, radius, dmg, true, 'ally');
    this.addFloat(tx, ty - 0.5, 'Pháo kích!', '#fca5a5');
    this.emitHud();
  }

  public callAirstrike(): void {
    if (this.phase !== 'playing' || !this.player || !this.map) return;
    if (this.save.equipment.airstrike <= 0) return;
    this.save.equipment.airstrike -= 1;
    saveTankzorsSave(this.save);

    const p = this.player;
    let targetY = p.y;
    // Target row with most enemies
    let bestRowCount = 0;
    for (const e of this.enemies) {
      if (e.hp <= 0) continue;
      const c = this.enemies.filter((o) => o.hp > 0 && Math.abs(o.gy - e.gy) <= 1).length;
      if (c > bestRowCount) {
        bestRowCount = c;
        targetY = e.y;
      }
    }

    const drops = 4 + this.save.research.airstrike;
    const dmg = 16 + this.save.research.airstrike * 5;
    this.airstrikes.push({
      id: this.nextId++,
      x: -2,
      y: targetY,
      targetY,
      vx: 8.5,
      nextDropX: 1.5,
      dropsLeft: drops,
      damage: dmg,
    });
    tankzorsAudio.play('shell_warhead', 0.45);
    this.addFloat(p.x, p.y - 0.5, 'Gọi Không kích!', '#fde047');
    this.emitHud();
  }

  public useConsumable(id: ConsumableId): boolean {
    if (this.phase !== 'playing' || !this.player) return false;
    if (this.save.consumables[id] <= 0) return false;
    const p = this.player;
    if (id === 'repair_kit' && p.hp >= p.maxHp && p.shield >= p.maxShield) return false;

    this.save.consumables[id] -= 1;
    saveTankzorsSave(this.save);
    if (id === 'repair_kit') {
      p.hp = p.maxHp;
      p.shield = p.maxShield;
      tankzorsAudio.play('fx_powerup_use_repair', 0.45);
      this.addFloat(p.x, p.y - 0.5, 'Sửa đầy!', '#86efac');
    } else if (id === 'speed') {
      p.speedBoostTimer = Math.max(p.speedBoostTimer, 12);
      tankzorsAudio.play('fx_powerup_use_speed', 0.45);
      this.addFloat(p.x, p.y - 0.5, 'Tăng tốc 12s!', '#67e8f9');
    } else if (id === 'freeze') {
      this.freezeTimer = Math.max(this.freezeTimer, 10);
      tankzorsAudio.play('fx_powerup_use_freeze', 0.45);
      this.addFloat(p.x, p.y - 0.5, 'Đóng băng 10s!', '#93c5fd');
    }
    this.emitHud();
    return true;
  }

  private armorDiscount(): number {
    return 1 - this.save.research.armor * 0.1;
  }

  // Shop / Armory purchases
  public buyAmmo(id: Exclude<WeaponId, 'light'>): boolean {
    const def = WEAPONS[id];
    if (this.save.coins < def.cost) return false;
    this.save.coins -= def.cost;
    this.save.ammo[id] += def.ammoPack;
    saveTankzorsSave(this.save);
    tankzorsAudio.play('fx_powerup_pickup', 0.4);
    if (this.player) {
      this.addFloat(this.player.x, this.player.y - 0.5, `+${def.ammoPack} ${def.shortName}`, '#fde047');
    }
    this.emitHud();
    return true;
  }

  public buyEquipment(id: EquipmentId): boolean {
    const cfg: Record<EquipmentId, { cost: number; qty: number }> = {
      artillery: { cost: 60, qty: 2 },
      mine1: { cost: 20, qty: 2 },
      mine2: { cost: 45, qty: 2 },
      tnt1: { cost: 35, qty: 2 },
      tnt2: { cost: 60, qty: 2 },
      tnt3: { cost: 110, qty: 1 },
      airstrike: { cost: 140, qty: 1 },
    };
    const item = cfg[id];
    if (this.save.coins < item.cost) return false;
    this.save.coins -= item.cost;
    this.save.equipment[id] += item.qty;
    if (id === 'mine1') this.save.mines = this.save.equipment.mine1;
    saveTankzorsSave(this.save);
    tankzorsAudio.play('fx_powerup_pickup', 0.4);
    this.emitHud();
    return true;
  }

  public buyConsumable(id: ConsumableId): boolean {
    const cost = id === 'speed' ? 35 : id === 'repair_kit' ? 40 : 95;
    if (this.save.coins < cost) return false;
    this.save.coins -= cost;
    this.save.consumables[id] += 1;
    saveTankzorsSave(this.save);
    tankzorsAudio.play('fx_powerup_pickup', 0.4);
    this.emitHud();
    return true;
  }

  public buyAlly(id: AllyTypeId): boolean {
    const costs: Record<AllyTypeId, number> = {
      ally_light: 65,
      ally_heavy: 120,
      ally_siege: 150,
    };
    const cost = costs[id];
    if (this.save.coins < cost || !this.player || !this.map) return false;

    // Find a free adjacent tile near player (radius 1..2)
    let spawn: { gx: number; gy: number } | null = null;
    for (let r = 1; r <= 3 && !spawn; r++) {
      for (let dy = -r; dy <= r && !spawn; dy++) {
        for (let dx = -r; dx <= r && !spawn; dx++) {
          const nx = this.player.gx + dx;
          const ny = this.player.gy + dy;
          if (this.isTilePassableTerrain(nx, ny) && !this.isTileOccupiedByOtherTank(-1, nx, ny)) {
            spawn = { gx: nx, gy: ny };
          }
        }
      }
    }
    if (!spawn) return false;

    this.save.coins -= cost;
    saveTankzorsSave(this.save);
    const typeIdx = id === 'ally_heavy' ? 4 : id === 'ally_siege' ? 6 : 0;
    const ally = this.createTankFromTable(typeIdx, 'ally', spawn.gx, spawn.gy);
    ally.maxHp += this.save.research.ally * 4;
    ally.hp = ally.maxHp;
    this.allies.push(ally);
    tankzorsAudio.play('fx_powerup_get_star', 0.45);
    this.addFloat(ally.x, ally.y - 0.5, 'Đồng minh tới!', '#93c5fd');
    this.emitHud();
    return true;
  }

  public buyTempArmor(): boolean {
    const cost = Math.round(45 * this.armorDiscount());
    if (this.save.coins < cost || !this.player) return false;
    this.save.coins -= cost;
    this.player.maxHp += 4;
    this.player.hp += 4;
    saveTankzorsSave(this.save);
    tankzorsAudio.play('fx_powerup_use_repair', 0.45);
    this.emitHud();
    return true;
  }

  public buyRepair(): boolean {
    const cost = Math.round(35 * this.armorDiscount());
    if (this.save.coins < cost || !this.player) return false;
    if (this.player.hp >= this.player.maxHp && this.player.shield >= this.player.maxShield) return false;
    this.save.coins -= cost;
    this.player.hp = this.player.maxHp;
    this.player.shield = this.player.maxShield;
    saveTankzorsSave(this.save);
    tankzorsAudio.play('fx_powerup_use_repair', 0.45);
    this.addFloat(this.player.x, this.player.y - 0.5, 'Đầy máu!', '#86efac');
    this.emitHud();
    return true;
  }

  public buyRepairAllies(): boolean {
    const aliveAllies = this.allies.filter((a) => a.hp > 0);
    if (aliveAllies.length === 0) return false;
    const cost = Math.round(aliveAllies.length * 20 * this.armorDiscount());
    if (this.save.coins < cost) return false;
    this.save.coins -= cost;
    for (const a of aliveAllies) {
      a.hp = a.maxHp;
      a.shield = a.maxShield;
    }
    saveTankzorsSave(this.save);
    tankzorsAudio.play('fx_powerup_use_repair', 0.45);
    this.emitHud();
    return true;
  }

  public buyLife(): boolean {
    const cost = 150;
    if (this.save.coins < cost || this.save.lives >= 9) return false;
    this.save.coins -= cost;
    this.save.lives += 1;
    saveTankzorsSave(this.save);
    tankzorsAudio.play('fx_powerup_get_star', 0.45);
    this.emitHud();
    return true;
  }

  public upgradeArmor(): boolean {
    if (this.save.armorLevel >= 5) return false;
    const cost = Math.round((80 + this.save.armorLevel * 60) * this.armorDiscount());
    if (this.save.coins < cost) return false;
    this.save.coins -= cost;
    this.save.armorLevel += 1;
    if (this.player) {
      this.player.maxHp += 3;
      this.player.hp = this.player.maxHp;
    }
    saveTankzorsSave(this.save);
    tankzorsAudio.play('fx_powerup_get_star', 0.45);
    this.emitHud();
    return true;
  }

  public upgradeShield(): boolean {
    if (this.save.shieldLevel >= 5) return false;
    const cost = Math.round((90 + this.save.shieldLevel * 65) * this.armorDiscount());
    if (this.save.coins < cost) return false;
    this.save.coins -= cost;
    this.save.shieldLevel += 1;
    if (this.player) {
      this.player.maxShield += 3;
      this.player.shield = this.player.maxShield;
    }
    saveTankzorsSave(this.save);
    tankzorsAudio.play('fx_powerup_get_star', 0.45);
    this.emitHud();
    return true;
  }

  public buyRadar(): boolean {
    const cost = 180;
    if (this.save.radar || this.save.coins < cost) return false;
    this.save.coins -= cost;
    this.save.radar = true;
    saveTankzorsSave(this.save);
    tankzorsAudio.play('fx_powerup_get_star', 0.45);
    this.emitHud();
    return true;
  }

  public upgradeThermal(): boolean {
    if (this.save.thermalLevel >= 4) return false;
    const cost = 120 + this.save.thermalLevel * 50;
    if (this.save.coins < cost) return false;
    this.save.coins -= cost;
    this.save.thermalLevel += 1;
    saveTankzorsSave(this.save);
    tankzorsAudio.play('fx_powerup_get_star', 0.45);
    this.emitHud();
    return true;
  }

  public buyModernTank(): boolean {
    const cost = 280;
    if (this.save.modernTank || this.save.coins < cost) return false;
    this.save.coins -= cost;
    this.save.modernTank = true;
    if (this.player) {
      this.player.maxHp += 8;
      this.player.hp = this.player.maxHp;
      this.player.speed = 4.1;
    }
    saveTankzorsSave(this.save);
    tankzorsAudio.play('fx_powerup_get_star', 0.5);
    this.emitHud();
    return true;
  }

  public buyResearch(id: ResearchId): boolean {
    const def = RESEARCH_DEFS[id];
    const cur = this.save.research[id];
    if (cur >= def.maxLevel) return false;
    const coinCost = def.baseCost + cur * 60;
    if (this.save.coins < coinCost) return false;
    this.save.coins -= coinCost;
    this.save.research[id] = cur + 1;
    if (id === 'shield' && this.player) {
      this.player.maxShield += 2;
      this.player.shield += 2;
    }
    saveTankzorsSave(this.save);
    tankzorsAudio.play('fx_powerup_get_star', 0.5);
    this.emitHud();
    return true;
  }

  public getArmorDiscountPercent(): number {
    return this.save.research.armor * 10;
  }

  public async startLevel(levelIndex: number): Promise<void> {
    tankzorsAudio.unlock();
    tankzorsAudio.play('ui_button_down', 0.35);
    await this.loadLevel(levelIndex, 'playing');
  }

  public async loadLevel(levelIndex: number, targetPhase: GamePhase): Promise<void> {
    if (this.loadingLevel) return;
    this.loadingLevel = true;
    try {
      const safeIdx = Math.max(0, Math.min(TOTAL_LEVELS - 1, levelIndex));
      const parsed = await loadTankzorsMap(safeIdx);
      this.map = parsed;
      this.save.selectedLevel = safeIdx;
      saveTankzorsSave(this.save);

      // Build wall grid
      this.wallGrid = Array.from({ length: parsed.height }, () =>
        Array.from({ length: parsed.width }, () => null),
      );
      for (const w of parsed.walls) {
        if (w.gy >= 0 && w.gy < parsed.height && w.gx >= 0 && w.gx < parsed.width) {
          this.wallGrid[w.gy][w.gx] = w;
        }
      }

      this.buildings = parsed.buildings;
      this.mines = parsed.mines;
      this.bonuses = parsed.bonuses;
      this.bullets = [];
      this.explosions = [];
      this.tracks = [];
      this.floats = [];
      this.bombs = [];
      this.airstrikes = [];
      this.enemies = [];
      this.allies = [];
      this.kills = 0;
      this.score = 0;
      this.freezeTimer = 0;
      this.rewardCoins = 0;
      this.rewardStars = 0;
      this.defeatReason = '';
      this.keys.clear();
      this.touchDir = null;
      this.touchFire = false;

      // Mission setup
      const info = getMissionInfo(parsed.missionCode);
      this.missionLabel = info.label;
      this.timerSeconds = info.timerSeconds;
      this.timerMode = info.timerMode;
      this.missionDetail = '';

      // Spawn player
      const baseHp = 8 + (this.save.modernTank ? 8 : 0) + this.save.armorLevel * 3;
      const baseShield = this.save.shieldLevel * 3 + this.save.research.shield * 2;
      this.bufferedDir = null;
      this.bufferedDirTimer = 0;
      this.player = {
        id: this.nextId++,
        kind: 'user',
        faction: 'ally',
        x: parsed.playerSpawn.gx + 0.5,
        y: parsed.playerSpawn.gy + 0.5,
        gx: parsed.playerSpawn.gx,
        gy: parsed.playerSpawn.gy,
        targetGx: parsed.playerSpawn.gx,
        targetGy: parsed.playerSpawn.gy,
        moving: false,
        fromX: parsed.playerSpawn.gx + 0.5,
        fromY: parsed.playerSpawn.gy + 0.5,
        toX: parsed.playerSpawn.gx + 0.5,
        toY: parsed.playerSpawn.gy + 0.5,
        moveProgress: 0,
        moveDuration: 0.25,
        lastGx: parsed.playerSpawn.gx,
        lastGy: parsed.playerSpawn.gy,
        waitTimer: 0,
        dir: 'up',
        angle: DIR_ANGLE.up,
        hp: baseHp,
        maxHp: baseHp,
        shield: baseShield,
        maxShield: baseShield,
        speed: this.save.modernTank ? 4.1 : 3.2,
        weapon: this.activeWeapon,
        fireCooldown: 0,
        aiTimer: 0,
        aiTurnCooldown: 0,
        isBoss: false,
        stuckTimer: 0,
        lastX: parsed.playerSpawn.gx + 0.5,
        lastY: parsed.playerSpawn.gy + 0.5,
        speedBoostTimer: 0,
        invulnTimer: 1.5,
        trackAccum: 0,
        hitFlash: 0,
        tier: 0,
        carryingRedFlag: false,
      };
      if (this.activeWeapon !== 'light' && this.save.ammo[this.activeWeapon] <= 0) {
        this.activeWeapon = 'light';
        this.player.weapon = 'light';
      }

      // Build enemy & ally queues
      this.enemyQueue = [];
      for (let t = 0; t < 8; t++) {
        const count = parsed.enemyCounts[t] ?? 0;
        for (let k = 0; k < count; k++) this.enemyQueue.push(t);
      }
      this.allyQueue = [];
      for (let t = 0; t < 8; t++) {
        const count = parsed.allyCounts[t] ?? 0;
        for (let k = 0; k < count; k++) this.allyQueue.push(t);
      }

      // Spawn turrets from map
      for (const ts of parsed.turrets) {
        const st = TURRET_STATS[Math.min(ts.tier, TURRET_STATS.length - 1)];
        const turret: TankEntity = {
          id: this.nextId++,
          kind: 'turret',
          faction: ts.faction,
          x: ts.gx + 0.5,
          y: ts.gy + 0.5,
          gx: ts.gx,
          gy: ts.gy,
          targetGx: ts.gx,
          targetGy: ts.gy,
          moving: false,
          fromX: ts.gx + 0.5,
          fromY: ts.gy + 0.5,
          toX: ts.gx + 0.5,
          toY: ts.gy + 0.5,
          moveProgress: 0,
          moveDuration: 0,
          lastGx: ts.gx,
          lastGy: ts.gy,
          waitTimer: 0,
          dir: 'down',
          angle: 0,
          hp: st[0],
          maxHp: st[0],
          shield: 0,
          maxShield: 0,
          speed: 0,
          weapon: weaponFromCode(st[1]),
          fireCooldown: 1.0 + Math.random() * 0.8,
          aiTimer: 0,
          aiTurnCooldown: 0,
          isBoss: false,
          stuckTimer: 0,
          lastX: ts.gx + 0.5,
          lastY: ts.gy + 0.5,
          speedBoostTimer: 0,
          invulnTimer: 0,
          trackAccum: 0,
          hitFlash: 0,
          tier: ts.tier,
          carryingRedFlag: false,
        };
        if (ts.faction === 'enemy') this.enemies.push(turret);
        else this.allies.push(turret);
      }

      this.enemiesTotal =
        this.enemyQueue.length + this.enemies.filter((e) => e.kind === 'turret').length;

      this.recomputeTileSize();
      this.centerCameraOn(this.player.x, this.player.y, true);

      // Spawn initial enemies immediately for instant action
      const initialSpawn = Math.min(parsed.maxEnemies, this.enemyQueue.length, parsed.enemySpawns.length || 1);
      for (let i = 0; i < initialSpawn; i++) {
        this.trySpawnEnemy(i);
      }

      this.phase = targetPhase;
      this.lastTime = performance.now();
      this.emitHud();
    } finally {
      this.loadingLevel = false;
    }
  }

  private startLoop(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.lastTime = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now;
      this.animClock += dt;

      if (this.phase === 'playing') {
        this.update(dt);
      } else {
        this.updateVisuals(dt);
      }
      this.render();

      this.hudEmitAccum += dt;
      if (this.hudEmitAccum >= 0.08) {
        this.hudEmitAccum = 0;
        this.emitHud();
      }
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private updateVisuals(dt: number): void {
    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const ex = this.explosions[i];
      ex.elapsed += dt;
      if (ex.elapsed >= ex.duration) this.explosions.splice(i, 1);
    }
    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
  }

  private update(dt: number): void {
    if (!this.map || !this.player) return;

    if (this.freezeTimer > 0) this.freezeTimer = Math.max(0, this.freezeTimer - dt);
    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);

    // Timer mission countdown
    if (this.timerSeconds !== null) {
      this.timerSeconds = Math.max(0, this.timerSeconds - dt);
      if (this.timerSeconds <= 0) {
        if (this.timerMode === 'win') {
          this.handleVictory();
          return;
        }
        if (this.timerMode === 'lose') {
          this.handleDefeat('Hết thời gian nhiệm vụ!');
          return;
        }
      }
    }

    this.updatePlayer(dt);
    this.updateHangars(dt);
    this.updateAI(this.enemies, dt, this.freezeTimer > 0);
    this.updateAI(this.allies, dt, false);
    this.updateBullets(dt);
    this.updateBombsAndAirstrikes(dt);
    this.updateMines();
    this.updateBonuses(dt);
    this.updateFlags();
    this.updateExplosions(dt);
    this.updateFloats(dt);
    this.updateTracks(dt);

    if (this.player) {
      this.centerCameraOn(this.player.x, this.player.y, false);
    }

    this.checkMissionStatus();
  }

  private updatePlayer(dt: number): void {
    const p = this.player;
    if (!p) return;

    if (p.fireCooldown > 0) p.fireCooldown = Math.max(0, p.fireCooldown - dt);
    if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    if (p.speedBoostTimer > 0) p.speedBoostTimer = Math.max(0, p.speedBoostTimer - dt);
    if (p.hitFlash > 0) p.hitFlash = Math.max(0, p.hitFlash - dt);
    if (this.bufferedDirTimer > 0) {
      this.bufferedDirTimer = Math.max(0, this.bufferedDirTimer - dt);
      if (this.bufferedDirTimer <= 0) this.bufferedDir = null;
    }

    // Advance ongoing 1-tile step smoothly
    if (p.moving) {
      this.advanceTankStep(p, dt);
    }

    // Determine currently held or buffered direction
    let heldDir: Direction | null = this.touchDir;
    if (!heldDir) {
      if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) heldDir = 'up';
      else if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) heldDir = 'down';
      else if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) heldDir = 'left';
      else if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) heldDir = 'right';
    }
    const desiredDir = heldDir ?? this.bufferedDir;

    if (!p.moving && desiredDir) {
      const targetAngle = DIR_ANGLE[desiredDir];
      p.dir = desiredDir;
      const diff = shortestAngleDiff(p.angle, targetAngle);
      const turnRate = 24;
      if (Math.abs(diff) > 0.08) {
        p.angle =
          Math.abs(diff) <= turnRate * dt
            ? targetAngle
            : normalizeAngle(p.angle + Math.sign(diff) * turnRate * dt);
      } else {
        p.angle = targetAngle;
        const speed = p.speed * (p.speedBoostTimer > 0 ? 1.4 : 1);
        const started = this.beginTileStep(p, desiredDir, speed);
        if (started || !heldDir) {
          this.bufferedDir = null;
          this.bufferedDirTimer = 0;
        }
      }
    }

    const firing =
      this.touchFire || this.keys.has('Space') || this.keys.has('KeyJ') || this.keys.has('Enter');
    if (firing && p.fireCooldown <= 0) {
      this.fireTank(p, true);
    }
  }

  private beginTileStep(tank: TankEntity, dir: Direction, speedTilesPerSec: number): boolean {
    if (!this.map || tank.moving) return false;
    const vec = DIR_VEC[dir];
    const ngx = tank.gx + vec.x;
    const ngy = tank.gy + vec.y;

    // Kamikaze ramming directly onto player tile
    if (tank.kind === 'kamikaze' && tank.faction === 'enemy' && this.player && this.player.hp > 0) {
      if (
        (this.player.gx === ngx && this.player.gy === ngy) ||
        (this.player.targetGx === ngx && this.player.targetGy === ngy)
      ) {
        this.damageTank(this.player, 3, tank);
        this.spawnExplosion('big', tank.x, tank.y, 1.8);
        tankzorsAudio.play('explosion_medium01', 0.5);
        tank.hp = 0;
        return false;
      }
    }

    if (!this.isTileFreeForTank(tank, ngx, ngy)) {
      return false;
    }

    tank.dir = dir;
    tank.angle = DIR_ANGLE[dir];
    tank.lastGx = tank.gx;
    tank.lastGy = tank.gy;
    tank.targetGx = ngx;
    tank.targetGy = ngy;
    tank.fromX = tank.gx + 0.5;
    tank.fromY = tank.gy + 0.5;
    tank.toX = ngx + 0.5;
    tank.toY = ngy + 0.5;
    tank.moveProgress = 0;
    tank.moveDuration = 1 / Math.max(0.8, speedTilesPerSec);
    tank.moving = true;
    return true;
  }

  private advanceTankStep(tank: TankEntity, dt: number): void {
    tank.moveProgress += dt / Math.max(0.05, tank.moveDuration);
    const t = Math.min(1, tank.moveProgress);
    tank.x = tank.fromX + (tank.toX - tank.fromX) * t;
    tank.y = tank.fromY + (tank.toY - tank.fromY) * t;

    if (t >= 1) {
      tank.gx = tank.targetGx;
      tank.gy = tank.targetGy;
      tank.x = tank.gx + 0.5;
      tank.y = tank.gy + 0.5;
      tank.moving = false;
      tank.moveProgress = 0;

      // Leave crisp tread mark centered on the tile we left/entered
      this.tracks.push({ x: tank.fromX, y: tank.fromY, dir: tank.dir, alpha: 0.4 });
      if (this.tracks.length > 140) this.tracks.shift();

      // Spike damage check upon entering tile
      const w = this.getWall(tank.gx, tank.gy);
      if (w && w.kind === 'spike' && tank.invulnTimer <= 0) {
        this.damageTank(tank, 2, null);
        tank.invulnTimer = 0.6;
      }
    }
  }

  private isTilePassableTerrain(gx: number, gy: number): boolean {
    if (!this.map) return false;
    if (gx < 0 || gy < 0 || gx >= this.map.width || gy >= this.map.height) return false;
    const w = this.getWall(gx, gy);
    if (w && !w.passable) return false;
    for (const b of this.buildings) {
      if (!b.active) continue;
      if (
        (b.kind === 'radar_ally' ||
          b.kind === 'radar_enemy' ||
          b.kind === 'reactor_ally' ||
          b.kind === 'reactor_enemy') &&
        b.gx === gx &&
        b.gy === gy
      ) {
        return false;
      }
    }
    return true;
  }

  private isTileOccupiedByOtherTank(selfId: number, gx: number, gy: number): boolean {
    const others = [...this.enemies, ...this.allies];
    if (this.player) others.push(this.player);
    for (const o of others) {
      if (o.id === selfId || o.hp <= 0) continue;
      if (o.gx === gx && o.gy === gy) return true;
      if (o.moving && o.targetGx === gx && o.targetGy === gy) return true;
    }
    return false;
  }

  private isTileFreeForTank(tank: TankEntity, gx: number, gy: number): boolean {
    if (!this.isTilePassableTerrain(gx, gy)) return false;
    if (this.isTileOccupiedByOtherTank(tank.id, gx, gy)) return false;
    return true;
  }

  private updateHangars(dt: number): void {
    if (!this.map) return;
    if (this.enemies.filter((e) => e.kind !== 'turret').length < this.map.maxEnemies && this.enemyQueue.length > 0) {
      let hangarIdx = 0;
      for (const b of this.buildings) {
        if (b.kind !== 'hangar_enemy') continue;
        b.spawnCooldown -= dt;
        if (b.spawnCooldown <= 0 && this.enemyQueue.length > 0) {
          if (this.trySpawnEnemy(hangarIdx, b)) {
            b.spawnCooldown = 3.2;
          } else {
            b.spawnCooldown = 0.8;
          }
        }
        hangarIdx++;
      }
    }

    // Optional ally spawns
    if (this.allies.filter((a) => a.kind !== 'turret').length < this.map.maxAllies && this.allyQueue.length > 0) {
      for (const b of this.buildings) {
        if (b.kind !== 'hangar_ally') continue;
        b.spawnCooldown -= dt;
        if (b.spawnCooldown <= 0 && this.allyQueue.length > 0) {
          if (!this.isTileOccupiedByOtherTank(-1, b.gx, b.gy) && this.isTilePassableTerrain(b.gx, b.gy)) {
            const typeIdx = this.allyQueue.shift() ?? 0;
            this.allies.push(this.createTankFromTable(typeIdx, 'ally', b.gx, b.gy));
            b.spawnCooldown = 4.0;
          } else {
            b.spawnCooldown = 1.0;
          }
        }
      }
    }
  }

  private trySpawnEnemy(spawnIndex: number, hangar?: MapBuilding): boolean {
    if (!this.map || this.enemyQueue.length === 0) return false;
    const spawn = hangar
      ? { gx: hangar.gx, gy: hangar.gy }
      : this.map.enemySpawns[spawnIndex % this.map.enemySpawns.length];
    if (!spawn) return false;
    if (this.isTileOccupiedByOtherTank(-1, spawn.gx, spawn.gy) || !this.isTilePassableTerrain(spawn.gx, spawn.gy)) {
      return false;
    }
    const typeIdx = this.enemyQueue.shift() ?? 0;
    const tank = this.createTankFromTable(typeIdx, 'enemy', spawn.gx, spawn.gy);
    this.enemies.push(tank);
    return true;
  }

  private createTankFromTable(
    typeIdx: number,
    faction: 'enemy' | 'ally',
    gx: number,
    gy: number,
  ): TankEntity {
    const diff = Math.max(0, Math.min(4, (this.map?.difficulty ?? 1) - 1));
    const row = ENEMY_STATS_TABLE[Math.max(0, Math.min(7, typeIdx))];
    const prm = row[diff];
    const kind =
      prm[0] === 2 ? 'kamikaze' : prm[0] === 3 ? 'heavy' : prm[0] === 4 ? 'siege' : 'light';
    const baseSpeed = kind === 'kamikaze' ? 2.9 : kind === 'light' ? 2.1 : kind === 'siege' ? 1.35 : 1.7;
    return {
      id: this.nextId++,
      kind,
      faction,
      x: gx + 0.5,
      y: gy + 0.5,
      gx,
      gy,
      targetGx: gx,
      targetGy: gy,
      moving: false,
      fromX: gx + 0.5,
      fromY: gy + 0.5,
      toX: gx + 0.5,
      toY: gy + 0.5,
      moveProgress: 0,
      moveDuration: 1 / baseSpeed,
      lastGx: gx,
      lastGy: gy,
      waitTimer: 0,
      dir: faction === 'enemy' ? 'down' : 'up',
      angle: faction === 'enemy' ? DIR_ANGLE.down : DIR_ANGLE.up,
      hp: prm[1],
      maxHp: prm[1],
      shield: prm[3],
      maxShield: prm[3],
      speed: baseSpeed + prm[4] * 0.25,
      weapon: weaponFromCode(prm[2]),
      fireCooldown: 0.7 + Math.random() * 0.9,
      aiTimer: 0.1 + Math.random() * 0.3,
      aiTurnCooldown: 0,
      isBoss: typeIdx === 7,
      stuckTimer: 0,
      lastX: gx + 0.5,
      lastY: gy + 0.5,
      speedBoostTimer: 0,
      invulnTimer: 0.6,
      trackAccum: 0,
      hitFlash: 0,
      tier: typeIdx,
      carryingRedFlag: false,
    };
  }

  private findNextStepDir(
    tank: TankEntity,
    goalGx: number,
    goalGy: number,
    allowDestructible: boolean,
  ): Direction | null {
    if (!this.map) return null;
    if (tank.gx === goalGx && tank.gy === goalGy) return null;

    const w = this.map.width;
    const h = this.map.height;
    const visited = new Uint8Array(w * h);
    const queue: Array<{ gx: number; gy: number; firstDir: Direction | null }> = [
      { gx: tank.gx, gy: tank.gy, firstDir: null },
    ];
    visited[tank.gy * w + tank.gx] = 1;

    let head = 0;
    const maxNodes = 260;

    while (head < queue.length && head < maxNodes) {
      const cur = queue[head++];
      for (const dir of ALL_DIRS) {
        const v = DIR_VEC[dir];
        const nx = cur.gx + v.x;
        const ny = cur.gy + v.y;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const idx = ny * w + nx;
        if (visited[idx]) continue;

        const isGoal = nx === goalGx && ny === goalGy;
        if (isGoal) {
          return cur.firstDir ?? dir;
        }

        const wall = this.getWall(nx, ny);
        if (wall && !wall.passable) {
          if (!allowDestructible || !wall.destructible || wall.needsAp) continue;
        }
        // Solid big buildings block movement
        let blockedByBuild = false;
        for (const b of this.buildings) {
          if (
            b.active &&
            b.gx === nx &&
            b.gy === ny &&
            (b.kind === 'radar_ally' ||
              b.kind === 'radar_enemy' ||
              b.kind === 'reactor_ally' ||
              b.kind === 'reactor_enemy')
          ) {
            blockedByBuild = true;
            break;
          }
        }
        if (blockedByBuild) continue;

        // For immediate first step, skip tiles currently occupied by another tank
        if (cur.firstDir === null && this.isTileOccupiedByOtherTank(tank.id, nx, ny)) {
          continue;
        }

        visited[idx] = 1;
        queue.push({ gx: nx, gy: ny, firstDir: cur.firstDir ?? dir });
      }
    }
    return null;
  }

  private updateAI(list: TankEntity[], dt: number, frozen: boolean): void {
    for (let i = list.length - 1; i >= 0; i--) {
      const t = list[i];
      if (t.hp <= 0) {
        list.splice(i, 1);
        continue;
      }
      if (t.hitFlash > 0) t.hitFlash = Math.max(0, t.hitFlash - dt);
      if (t.invulnTimer > 0) t.invulnTimer = Math.max(0, t.invulnTimer - dt);
      if (frozen) continue;
      if (t.fireCooldown > 0) t.fireCooldown = Math.max(0, t.fireCooldown - dt);

      const target = this.pickTarget(t);

      // Turret: stationary auto-aim and fire
      if (t.kind === 'turret') {
        if (target) {
          const dx = target.x - t.x;
          const dy = target.y - t.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 9.5) {
            t.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
            t.angle = normalizeAngle(Math.atan2(-dx, dy));
            if (t.fireCooldown <= 0 && (Math.abs(dx) < 0.7 || Math.abs(dy) < 0.7 || dist < 6)) {
              this.fireTank(t, false);
              t.fireCooldown = 1.2 + Math.random() * 0.5;
            }
          }
        }
        continue;
      }

      // Advance ongoing 1-tile step cleanly
      if (t.moving) {
        this.advanceTankStep(t, dt);
        continue;
      }

      // Wait calmly if previously blocked by another tank or pausing after shot (prevents spinning!)
      if (t.waitTimer > 0) {
        t.waitTimer = Math.max(0, t.waitTimer - dt);
        continue;
      }

      // Smoothly check if aligned with target on row or column to shoot
      if (target && t.fireCooldown <= 0) {
        const dx = target.gx - t.gx;
        const dy = target.gy - t.gy;
        const manhattan = Math.abs(dx) + Math.abs(dy);
        if (manhattan <= 9 && (dx === 0 || dy === 0)) {
          const shootDir: Direction =
            dx === 0 ? (dy > 0 ? 'down' : 'up') : dx > 0 ? 'right' : 'left';
          if (this.hasLineOfSight(t.x, t.y, shootDir, manhattan)) {
            t.dir = shootDir;
            t.angle = DIR_ANGLE[shootDir];
            this.fireTank(t, false);
            t.fireCooldown = 1.0 + Math.random() * 0.5;
            t.waitTimer = 0.28;
            continue;
          }
        }
      }

      // Decide next 1-tile step using BFS pathfinding (open path first, then through destructible walls)
      let nextDir: Direction | null = null;
      if (target) {
        nextDir = this.findNextStepDir(t, target.gx, target.gy, false);
        if (!nextDir) {
          nextDir = this.findNextStepDir(t, target.gx, target.gy, true);
        }
      }

      if (nextDir) {
        const v = DIR_VEC[nextDir];
        const ngx = t.gx + v.x;
        const ngy = t.gy + v.y;
        const wallAhead = this.getWall(ngx, ngy);

        // If a destructible wall blocks the path, turn calmly toward it and shoot
        if (wallAhead && !wallAhead.passable && wallAhead.destructible && !wallAhead.needsAp) {
          t.dir = nextDir;
          t.angle = DIR_ANGLE[nextDir];
          if (t.fireCooldown <= 0) {
            this.fireTank(t, false);
            t.fireCooldown = 0.85;
          }
          t.waitTimer = 0.3;
          continue;
        }

        if (this.beginTileStep(t, nextDir, t.speed)) {
          continue;
        }
      }

      // Fallback: pick strictly among walkable adjacent tiles, avoiding backtracking unless dead-end
      const walkable = ALL_DIRS.filter((d) => {
        const v = DIR_VEC[d];
        return this.isTileFreeForTank(t, t.gx + v.x, t.gy + v.y);
      });
      if (walkable.length > 0) {
        const nonBack = walkable.filter((d) => {
          const v = DIR_VEC[d];
          return !(t.gx + v.x === t.lastGx && t.gy + v.y === t.lastGy);
        });
        const choices = nonBack.length > 0 ? nonBack : walkable;
        const chosen = choices.includes(t.dir) && Math.random() < 0.55
          ? t.dir
          : choices[Math.floor(Math.random() * choices.length)];
        this.beginTileStep(t, chosen, t.speed);
      } else {
        // Completely boxed in: wait calmly without spinning
        t.waitTimer = 0.4;
      }
    }
  }

  private pickTarget(tank: TankEntity): { x: number; y: number; gx: number; gy: number } | null {
    if (tank.faction === 'enemy') {
      let best: { x: number; y: number; gx: number; gy: number } | null = null;
      let bestDist = Infinity;
      if (this.player && this.player.hp > 0) {
        best = { x: this.player.x, y: this.player.y, gx: this.player.gx, gy: this.player.gy };
        bestDist = Math.hypot(this.player.x - tank.x, this.player.y - tank.y);
      }
      for (const a of this.allies) {
        if (a.hp <= 0) continue;
        const d = Math.hypot(a.x - tank.x, a.y - tank.y);
        if (d < bestDist) {
          bestDist = d;
          best = { x: a.x, y: a.y, gx: a.gx, gy: a.gy };
        }
      }
      for (const b of this.buildings) {
        if (b.active && (b.kind === 'radar_ally' || b.kind === 'reactor_ally')) {
          const d = Math.hypot(b.gx + 0.5 - tank.x, b.gy + 0.5 - tank.y);
          if (d < bestDist * 0.95) {
            bestDist = d;
            best = { x: b.gx + 0.5, y: b.gy + 0.5, gx: b.gx, gy: b.gy };
          }
        }
      }
      return best;
    } else {
      let best: { x: number; y: number; gx: number; gy: number } | null = null;
      let bestDist = Infinity;
      for (const e of this.enemies) {
        if (e.hp <= 0) continue;
        const d = Math.hypot(e.x - tank.x, e.y - tank.y);
        if (d < bestDist) {
          bestDist = d;
          best = { x: e.x, y: e.y, gx: e.gx, gy: e.gy };
        }
      }
      return best;
    }
  }

  private hasLineOfSight(x: number, y: number, dir: Direction, maxDist: number): boolean {
    const v = DIR_VEC[dir];
    for (let d = 0.6; d < maxDist - 0.4; d += 0.5) {
      const w = this.getWall(Math.floor(x + v.x * d), Math.floor(y + v.y * d));
      if (w && !w.passable && !w.destructible) return false;
    }
    return true;
  }

  private fireTank(tank: TankEntity, isPlayer: boolean): void {
    let weaponId = isPlayer ? this.activeWeapon : tank.weapon;
    if (isPlayer && weaponId !== 'light') {
      if (this.save.ammo[weaponId] <= 0) {
        weaponId = 'light';
        this.activeWeapon = 'light';
        tank.weapon = 'light';
      } else {
        this.save.ammo[weaponId] -= 1;
        if (this.save.ammo[weaponId] <= 0) {
          this.activeWeapon = 'light';
          tank.weapon = 'light';
        }
        saveTankzorsSave(this.save);
      }
    }

    const def = WEAPONS[weaponId];
    const v = DIR_VEC[tank.dir];
    const perpX = -v.y;
    const perpY = v.x;
    const bulletBonus = isPlayer ? this.save.research.bullet : 0;
    const baseDmg = isPlayer
      ? def.damage + bulletBonus
      : Math.max(1, Math.min(4, def.damage));

    if (def.twin) {
      // Twin parallel barrel shot (costs 1 ammo, split across 2 parallel projectiles)
      for (const offset of [-0.14, 0.14]) {
        this.bullets.push({
          id: this.nextId++,
          faction: tank.faction,
          weapon: weaponId,
          x: tank.x + v.x * 0.42 + perpX * offset,
          y: tank.y + v.y * 0.42 + perpY * offset,
          vx: v.x * def.speed,
          vy: v.y * def.speed,
          dir: tank.dir,
          damage: Math.max(1, Math.ceil(baseDmg / 2)),
          armorPiercing: def.armorPiercing,
          splashRadius: def.splashRadius,
          life: 2.2,
        });
      }
    } else {
      this.bullets.push({
        id: this.nextId++,
        faction: tank.faction,
        weapon: weaponId,
        x: tank.x + v.x * 0.42,
        y: tank.y + v.y * 0.42,
        vx: v.x * def.speed,
        vy: v.y * def.speed,
        dir: tank.dir,
        damage: baseDmg,
        armorPiercing: def.armorPiercing,
        splashRadius: def.splashRadius,
        life: 2.2,
      });
    }

    const cdMult = isPlayer && this.save.modernTank ? 0.85 : 1;
    tank.fireCooldown = isPlayer ? def.cooldown * cdMult : Math.max(0.75, def.cooldown * 2.1);
    tankzorsAudio.play(def.sound, isPlayer ? 0.35 : 0.16);
  }

  private updateBullets(dt: number): void {
    if (!this.map) return;

    const removed = new Set<number>();

    for (let i = 0; i < this.bullets.length; i++) {
      if (removed.has(i)) continue;
      const b = this.bullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;

      if (
        b.life <= 0 ||
        b.x < 0 ||
        b.y < 0 ||
        b.x >= this.map.width ||
        b.y >= this.map.height
      ) {
        removed.add(i);
        continue;
      }

      // Check walls
      const gx = Math.floor(b.x);
      const gy = Math.floor(b.y);
      const w = this.getWall(gx, gy);
      if (w && !w.passable) {
        this.handleWallHit(w, b);
        removed.add(i);
        continue;
      }

      // Check enemy/ally radar/reactor buildings
      let hitBuilding = false;
      for (const bld of this.buildings) {
        if (!bld.active || bld.faction === b.faction) continue;
        if (
          bld.kind === 'radar_ally' ||
          bld.kind === 'radar_enemy' ||
          bld.kind === 'reactor_ally' ||
          bld.kind === 'reactor_enemy'
        ) {
          if (Math.abs(b.x - (bld.gx + 0.5)) < 0.65 && Math.abs(b.y - (bld.gy + 0.5)) < 0.65) {
            bld.hp -= b.damage;
            const isPl = b.weapon === 'plasma' || b.weapon === 'double_plasma';
            this.spawnExplosion(isPl ? 'plasma' : 'small', b.x, b.y, 0.85);
            tankzorsAudio.play('hit_metal01', 0.25);
            if (bld.hp <= 0) {
              bld.active = false;
              this.spawnExplosion('big', bld.gx + 0.5, bld.gy + 0.5, 2.5);
              this.shake(0.35, 7);
              tankzorsAudio.play('explosion_large', 0.55);
              if (bld.faction === 'enemy') {
                this.addReward(60, 1);
                this.addFloat(bld.gx + 0.5, bld.gy, '+60 xu', '#fde047');
              }
            }
            hitBuilding = true;
            break;
          }
        }
      }
      if (hitBuilding) {
        removed.add(i);
        continue;
      }

      // Check tanks
      const targets =
        b.faction === 'ally'
          ? this.enemies
          : this.player
            ? [this.player, ...this.allies]
            : this.allies;
      let hitTank = false;
      for (const t of targets) {
        if (t.hp <= 0) continue;
        if (Math.abs(b.x - t.x) < 0.44 && Math.abs(b.y - t.y) < 0.44) {
          const isPl = b.weapon === 'plasma' || b.weapon === 'double_plasma';
          this.damageTank(t, b.damage, null, isPl);
          if (b.splashRadius > 0) {
            // Exclude direct hit target so splash does not double-damage it
            this.applySplash(b, t.id);
          }
          removed.add(i);
          hitTank = true;
          break;
        }
      }
      if (hitTank) continue;

      // Bullet-vs-bullet cancel without skipping indices
      for (let j = i + 1; j < this.bullets.length; j++) {
        if (removed.has(j)) continue;
        const o = this.bullets[j];
        if (o.faction !== b.faction && Math.hypot(o.x - b.x, o.y - b.y) < 0.35) {
          this.spawnExplosion('small', (o.x + b.x) / 2, (o.y + b.y) / 2, 0.55);
          removed.add(i);
          removed.add(j);
          break;
        }
      }
    }

    if (removed.size > 0) {
      this.bullets = this.bullets.filter((_, idx) => !removed.has(idx));
    }
  }

  private handleWallHit(w: MapWall, b: BulletEntity): void {
    const isPlasma = b.weapon === 'plasma' || b.weapon === 'double_plasma';
    if (w.destructible && (!w.needsAp || b.armorPiercing)) {
      w.hp -= b.damage;
      if (w.kind === 'cactus' || w.kind === 'tree') {
        tankzorsAudio.play('hit_bush', 0.25);
      } else if (w.kind === 'stone') {
        tankzorsAudio.play('hit_wall_def01', 0.25);
      } else {
        tankzorsAudio.play('hit_wall_concrete', 0.25);
      }
      if (w.hp <= 0) {
        this.wallGrid[w.gy][w.gx] = null;
        this.spawnExplosion(isPlasma ? 'plasma' : 'small', w.gx + 0.5, w.gy + 0.5, 1.0);
      } else {
        this.spawnExplosion(isPlasma ? 'plasma' : 'small', b.x, b.y, 0.55);
      }
    } else {
      tankzorsAudio.play('hit_metal01', 0.22);
      this.spawnExplosion('small', b.x, b.y, 0.48);
    }
    if (b.splashRadius > 0) this.applySplash(b);
  }

  private applySplash(b: BulletEntity, excludeTankId?: number): void {
    const isPlasma = b.weapon === 'plasma' || b.weapon === 'double_plasma';
    this.spawnExplosion(isPlasma ? 'big_plasma' : 'big_red', b.x, b.y, 1.9);
    const list =
      b.faction === 'ally'
        ? this.enemies
        : this.player
          ? [this.player, ...this.allies]
          : this.allies;
    for (const t of list) {
      if (t.hp <= 0 || t.id === excludeTankId) continue;
      if (Math.hypot(t.x - b.x, t.y - b.y) <= b.splashRadius) {
        this.damageTank(t, Math.ceil(b.damage * 0.55), null, isPlasma);
      }
    }
  }

  private damageTank(
    t: TankEntity,
    dmg: number,
    _attacker: TankEntity | null,
    isPlasma = false,
  ): void {
    if (t.hp <= 0 || t.invulnTimer > 0) return;
    t.hitFlash = 0.14;
    if (t.shield > 0) {
      const absorbed = Math.min(t.shield, dmg);
      t.shield -= absorbed;
      dmg -= absorbed;
    }
    if (dmg > 0) {
      t.hp = Math.max(0, t.hp - dmg);
    }

    if (t.hp <= 0) {
      const big = t.isBoss || t.kind === 'heavy' || t.kind === 'siege' || t.kind === 'user';
      this.spawnExplosion(
        isPlasma ? (big ? 'big_plasma' : 'plasma') : big ? 'big' : 'small',
        t.x,
        t.y,
        t.isBoss ? 2.6 : big ? 1.8 : 1.3,
      );
      tankzorsAudio.play(
        t.isBoss ? 'explosion_large' : big ? 'explosion_medium01' : 'explosion_small01',
        0.48,
      );
      this.shake(big ? 0.24 : 0.1, big ? 5 : 2.5);

      if (t.faction === 'enemy') {
        this.kills += 1;
        const coinReward = t.isBoss ? 80 : t.kind === 'heavy' ? 20 : t.kind === 'siege' ? 25 : 10;
        const scoreReward = t.isBoss ? 500 : t.kind === 'heavy' ? 200 : 100;
        this.addReward(coinReward, t.isBoss ? 1 : 0);
        this.score += scoreReward;
        this.addFloat(t.x, t.y - 0.3, `+${coinReward} xu`, '#fde047');

        // Chance to drop bonus crate
        if (Math.random() < (t.isBoss ? 1 : 0.2)) {
          const kinds: MapBonus['kind'][] = ['coin', 'repair', 'speed', 'freeze', 'star'];
          this.bonuses.push({
            id: this.nextId++,
            gx: Math.floor(t.x),
            gy: Math.floor(t.y),
            kind: kinds[Math.floor(Math.random() * kinds.length)],
            active: true,
            animTime: 0,
          });
        }
      } else if (t.kind === 'user') {
        this.handlePlayerDeath();
      }
    } else {
      this.spawnExplosion(isPlasma ? 'plasma' : 'small', t.x, t.y, 0.65);
      tankzorsAudio.play('hit_metal01', 0.22);
    }
  }

  private handlePlayerDeath(): void {
    if (!this.map || !this.player) return;
    if (this.save.lives > 1) {
      this.save.lives -= 1;
      saveTankzorsSave(this.save);
      const p = this.player;
      p.gx = this.map.playerSpawn.gx;
      p.gy = this.map.playerSpawn.gy;
      p.targetGx = p.gx;
      p.targetGy = p.gy;
      p.lastGx = p.gx;
      p.lastGy = p.gy;
      p.moving = false;
      p.moveProgress = 0;
      p.x = p.gx + 0.5;
      p.y = p.gy + 0.5;
      p.fromX = p.x;
      p.fromY = p.y;
      p.toX = p.x;
      p.toY = p.y;
      p.dir = 'up';
      p.angle = DIR_ANGLE.up;
      p.hp = p.maxHp;
      p.shield = p.maxShield;
      p.invulnTimer = 2.5;
      p.carryingRedFlag = false;
      this.bufferedDir = null;
      this.bufferedDirTimer = 0;
      // Restore red flag if dropped
      for (const b of this.buildings) {
        if (b.kind === 'flag_red' && b.grabbed) {
          b.grabbed = false;
          b.active = true;
        }
      }
      this.addFloat(p.x, p.y - 0.6, `Còn ${this.save.lives} mạng`, '#fca5a5');
    } else {
      this.save.lives = 1;
      saveTankzorsSave(this.save);
      this.handleDefeat('Xe tăng đã bị tiêu diệt!');
    }
  }

  private dealAreaExplosion(
    cx: number,
    cy: number,
    radius: number,
    damage: number,
    armorPiercing: boolean,
    faction: 'ally' | 'enemy',
    excludeTankId?: number,
  ): void {
    if (!this.map) return;

    // Damage destructible walls inside blast radius
    const minGx = Math.max(0, Math.floor(cx - radius));
    const maxGx = Math.min(this.map.width - 1, Math.ceil(cx + radius));
    const minGy = Math.max(0, Math.floor(cy - radius));
    const maxGy = Math.min(this.map.height - 1, Math.ceil(cy + radius));
    for (let gy = minGy; gy <= maxGy; gy++) {
      for (let gx = minGx; gx <= maxGx; gx++) {
        const w = this.getWall(gx, gy);
        if (!w || !w.destructible) continue;
        if (w.needsAp && !armorPiercing) continue;
        if (Math.hypot(gx + 0.5 - cx, gy + 0.5 - cy) <= radius) {
          w.hp -= damage;
          if (w.hp <= 0) {
            this.wallGrid[gy][gx] = null;
          }
        }
      }
    }

    // Damage opposing buildings
    for (const bld of this.buildings) {
      if (!bld.active || bld.faction === faction) continue;
      if (
        bld.kind === 'radar_ally' ||
        bld.kind === 'radar_enemy' ||
        bld.kind === 'reactor_ally' ||
        bld.kind === 'reactor_enemy'
      ) {
        if (Math.hypot(bld.gx + 0.5 - cx, bld.gy + 0.5 - cy) <= radius + 0.4) {
          bld.hp -= damage;
          if (bld.hp <= 0) {
            bld.active = false;
            this.spawnExplosion('big', bld.gx + 0.5, bld.gy + 0.5, 2.5);
            tankzorsAudio.play('explosion_large', 0.55);
            if (bld.faction === 'enemy') {
              this.addReward(60, 1);
              this.addFloat(bld.gx + 0.5, bld.gy, '+60 xu', '#fde047');
            }
          }
        }
      }
    }

    // Damage opposing tanks
    const targets =
      faction === 'ally'
        ? this.enemies
        : this.player
          ? [this.player, ...this.allies]
          : this.allies;
    for (const t of targets) {
      if (t.hp <= 0 || t.id === excludeTankId) continue;
      const dist = Math.hypot(t.x - cx, t.y - cy);
      if (dist <= radius) {
        const falloff = Math.max(0.45, 1 - (dist / (radius + 0.5)) * 0.45);
        this.damageTank(t, Math.max(1, Math.round(damage * falloff)), null, false);
      }
    }
  }

  private updateBombsAndAirstrikes(dt: number): void {
    // Timed TNT charges
    for (let i = this.bombs.length - 1; i >= 0; i--) {
      const bm = this.bombs[i];
      bm.fuse -= dt;
      if (bm.fuse <= 0) {
        const cx = bm.gx + 0.5;
        const cy = bm.gy + 0.5;
        this.spawnExplosion('big_red', cx, cy, bm.radius * 1.45);
        this.shake(0.38, bm.tier === 3 ? 9 : bm.tier === 2 ? 7 : 5);
        tankzorsAudio.play('explosion_large', 0.55);
        this.dealAreaExplosion(cx, cy, bm.radius, bm.damage, true, 'ally');
        this.bombs.splice(i, 1);
      }
    }

    // Overhead airstrike bombers
    if (!this.map) return;
    for (let i = this.airstrikes.length - 1; i >= 0; i--) {
      const a = this.airstrikes[i];
      a.x += a.vx * dt;
      if (a.dropsLeft > 0 && a.x >= a.nextDropX && a.x <= this.map.width - 0.5) {
        const dropX = Math.max(0.5, Math.min(this.map.width - 0.5, a.x));
        const dropY = a.targetY + (Math.random() - 0.5) * 1.2;
        this.spawnExplosion('big_red', dropX, dropY, 2.3);
        this.shake(0.26, 6);
        tankzorsAudio.play('explosion_large', 0.45);
        this.dealAreaExplosion(dropX, dropY, 2.0, a.damage, true, 'ally');
        a.dropsLeft -= 1;
        a.nextDropX += Math.max(2.2, (this.map.width - 2) / Math.max(3, 4 + this.save.research.airstrike));
      }
      if (a.x > this.map.width + 4) {
        this.airstrikes.splice(i, 1);
      }
    }
  }

  private updateMines(): void {
    const tanks = this.player ? [this.player, ...this.enemies, ...this.allies] : [...this.enemies, ...this.allies];
    for (const m of this.mines) {
      if (!m.active) continue;
      for (const t of tanks) {
        if (t.hp <= 0 || t.faction === m.faction || t.kind === 'turret') continue;
        if (Math.hypot(t.x - (m.gx + 0.5), t.y - (m.gy + 0.5)) < 0.52) {
          m.active = false;
          const cx = m.gx + 0.5;
          const cy = m.gy + 0.5;
          const isTmd9 = m.tier === 2;
          this.spawnExplosion(isTmd9 ? 'big_red' : 'big', cx, cy, isTmd9 ? 2.2 : 1.7);
          tankzorsAudio.play(isTmd9 ? 'explosion_large' : 'explosion_medium01', 0.48);
          this.damageTank(t, m.damage, null);
          if (isTmd9) {
            this.shake(0.24, 5);
            this.dealAreaExplosion(cx, cy, 1.85, Math.ceil(m.damage * 0.65), true, m.faction, t.id);
          }
          break;
        }
      }
    }
  }

  private updateBonuses(dt: number): void {
    const p = this.player;
    if (!p) return;
    for (const b of this.bonuses) {
      if (!b.active) continue;
      b.animTime += dt;
      if (Math.hypot(p.x - (b.gx + 0.5), p.y - (b.gy + 0.5)) < 0.68) {
        b.active = false;
        switch (b.kind) {
          case 'speed':
            p.speedBoostTimer = 10;
            tankzorsAudio.play('fx_powerup_use_speed', 0.45);
            this.addFloat(p.x, p.y - 0.5, 'Tăng tốc!', '#67e8f9');
            break;
          case 'life':
            this.save.lives = Math.min(9, this.save.lives + 1);
            saveTankzorsSave(this.save);
            tankzorsAudio.play('fx_powerup_get_star', 0.45);
            this.addFloat(p.x, p.y - 0.5, '+1 mạng!', '#f472b6');
            break;
          case 'freeze':
            this.freezeTimer = 8;
            tankzorsAudio.play('fx_powerup_use_freeze', 0.45);
            this.addFloat(p.x, p.y - 0.5, 'Đóng băng địch!', '#93c5fd');
            break;
          case 'repair':
            p.hp = p.maxHp;
            p.shield = p.maxShield;
            tankzorsAudio.play('fx_powerup_use_repair', 0.45);
            this.addFloat(p.x, p.y - 0.5, 'Sửa chữa đầy!', '#86efac');
            break;
          case 'star':
            this.addReward(20, 1);
            tankzorsAudio.play('fx_powerup_get_star', 0.45);
            this.addFloat(p.x, p.y - 0.5, '+1 Sao', '#fde047');
            break;
          case 'coin':
            this.addReward(30, 0);
            tankzorsAudio.play('fx_powerup_pickup', 0.42);
            this.addFloat(p.x, p.y - 0.5, '+30 xu', '#fde047');
            break;
          case 'box1':
            this.save.ammo.double += 12;
            this.save.ammo.plasma += 6;
            saveTankzorsSave(this.save);
            this.addReward(25, 0);
            tankzorsAudio.play('fx_powerup_pickup', 0.42);
            this.addFloat(p.x, p.y - 0.5, 'Hộp đạn!', '#fed7aa');
            break;
          case 'box2':
            this.save.ammo.ap += 5;
            this.save.ammo.rocket += 2;
            saveTankzorsSave(this.save);
            this.addReward(30, 0);
            tankzorsAudio.play('fx_powerup_pickup', 0.42);
            this.addFloat(p.x, p.y - 0.5, 'Hộp đạn nặng!', '#fed7aa');
            break;
          case 'box3':
            this.save.ammo.double += 10;
            this.save.ammo.plasma += 5;
            this.save.equipment.mine1 += 1;
            this.save.mines = this.save.equipment.mine1;
            saveTankzorsSave(this.save);
            this.addReward(30, 0);
            tankzorsAudio.play('fx_powerup_pickup', 0.42);
            this.addFloat(p.x, p.y - 0.5, 'Hộp tiếp tế!', '#fed7aa');
            break;
        }
      }
    }
  }

  private updateFlags(): void {
    const p = this.player;
    if (!p || !this.map) return;
    const code = this.map.missionCode;
    const enemiesLeft = this.getEnemiesRemaining();

    for (const b of this.buildings) {
      if (!b.active) continue;
      const dist = Math.hypot(p.x - (b.gx + 0.5), p.y - (b.gy + 0.5));
      if (dist > 0.72) continue;

      if (b.kind === 'flag_blue') {
        b.active = false;
        tankzorsAudio.play('fx_flag_pickup', 0.45);
        this.addReward(25, 0);
        this.addFloat(p.x, p.y - 0.5, 'Thu thập cờ xanh!', '#60a5fa');
      } else if (b.kind === 'flag_red' && !p.carryingRedFlag) {
        b.active = false;
        b.grabbed = true;
        p.carryingRedFlag = true;
        tankzorsAudio.play('fx_flag_pickup', 0.5);
        this.addFloat(p.x, p.y - 0.5, 'Đem về căn cứ!', '#fca5a5');
      } else if (b.kind === 'flag_yellow') {
        if (code === 2 || (code === 4 && enemiesLeft === 0) || (code === 5 && !this.hasBossAlive())) {
          b.active = false;
          this.handleVictory();
          return;
        }
      } else if (b.kind === 'hangar_ally' && p.carryingRedFlag) {
        p.carryingRedFlag = false;
        this.handleVictory();
        return;
      }
    }
  }

  private checkMissionStatus(): void {
    if (!this.map || this.phase !== 'playing') return;
    const code = this.map.missionCode;
    const enemiesLeft = this.getEnemiesRemaining();
    const blueLeft = this.buildings.filter((b) => b.active && b.kind === 'flag_blue').length;
    const radarAllyLeft = this.buildings.filter((b) => b.active && b.kind === 'radar_ally').length;
    const hasRadarAllyInMap = this.buildings.some((b) => b.kind === 'radar_ally');
    const radarEnemyLeft = this.buildings.filter((b) => b.active && b.kind === 'radar_enemy').length;
    const reactorEnemyLeft = this.buildings.filter((b) => b.active && b.kind === 'reactor_enemy').length;
    const turretsEnemyLeft = this.enemies.filter((e) => e.hp > 0 && e.kind === 'turret').length;

    if ((code === 53 || code === 54 || code === 55) && hasRadarAllyInMap && radarAllyLeft === 0) {
      this.handleDefeat('Radar đồng minh đã bị phá hủy!');
      return;
    }

    if (code === 6 || code === 35 || code === 36 || code === 37) {
      if (blueLeft === 0) this.handleVictory();
      return;
    }
    if (code === 56) {
      if (radarEnemyLeft === 0) this.handleVictory();
      return;
    }
    if (code === 57) {
      if (reactorEnemyLeft === 0) this.handleVictory();
      return;
    }
    if (code === 58) {
      if (radarEnemyLeft === 0 && reactorEnemyLeft === 0) this.handleVictory();
      return;
    }
    if (code === 66) {
      if (turretsEnemyLeft === 0 && enemiesLeft === 0) this.handleVictory();
      return;
    }
    if (code === 2 || code === 3 || code === 4 || code === 5 || code === 40 || code === 41 || code === 42) {
      // Handled in updateFlags
      if (code === 2 && !this.buildings.some((b) => b.kind === 'flag_yellow') && enemiesLeft === 0) {
        this.handleVictory();
      }
      return;
    }
    if (code === 20 || code === 21 || code === 22 || code === 23 || code === 24 || code === 54) {
      // Handled by timer
      return;
    }

    // Default destroy all enemies
    if (enemiesLeft === 0 && radarEnemyLeft === 0 && reactorEnemyLeft === 0) {
      this.handleVictory();
    }
  }

  private handleVictory(): void {
    if (this.phase !== 'playing' || !this.map) return;
    this.phase = 'victory';
    const baseBonus = 60 + this.map.index * 8;
    const levelBonus = Math.round(baseBonus * (1 + this.save.research.interest * 0.1));
    this.addReward(levelBonus, 1);
    if (!this.save.completedLevels.includes(this.map.index)) {
      this.save.completedLevels.push(this.map.index);
    }
    if (this.map.index + 1 > this.save.unlockedLevel) {
      this.save.unlockedLevel = Math.min(TOTAL_LEVELS - 1, this.map.index + 1);
    }
    saveTankzorsSave(this.save);
    tankzorsAudio.play('fx_powerup_get_star', 0.55);
    this.emitHud();
  }

  private handleDefeat(reason: string): void {
    if (this.phase !== 'playing') return;
    this.phase = 'defeat';
    this.defeatReason = reason;
    this.keys.clear();
    this.touchDir = null;
    this.touchFire = false;
    this.emitHud();
  }

  private addReward(coins: number, stars: number): void {
    this.save.coins += coins;
    this.save.stars += stars;
    this.rewardCoins += coins;
    this.rewardStars += stars;
    saveTankzorsSave(this.save);
  }

  private spawnExplosion(kind: ExplosionEntity['kind'], x: number, y: number, size: number): void {
    const duration = kind === 'small' || kind === 'plasma' ? 0.34 : 0.55;
    this.explosions.push({ id: this.nextId++, kind, x, y, size, elapsed: 0, duration });
  }

  private addFloat(x: number, y: number, text: string, color: string): void {
    this.floats.push({ id: this.nextId++, x, y, text, color, life: 0.9, maxLife: 0.9 });
  }

  private shake(duration: number, mag: number): void {
    this.shakeTimer = Math.max(this.shakeTimer, duration);
    this.shakeMag = Math.max(this.shakeMag, mag);
  }

  private updateExplosions(dt: number): void {
    for (let i = this.explosions.length - 1; i >= 0; i--) {
      this.explosions[i].elapsed += dt;
      if (this.explosions[i].elapsed >= this.explosions[i].duration) this.explosions.splice(i, 1);
    }
  }

  private updateFloats(dt: number): void {
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i];
      f.life -= dt;
      f.y -= dt * 0.8;
      if (f.life <= 0) this.floats.splice(i, 1);
    }
  }

  private updateTracks(dt: number): void {
    for (let i = this.tracks.length - 1; i >= 0; i--) {
      this.tracks[i].alpha -= dt * 0.035;
      if (this.tracks[i].alpha <= 0.02) this.tracks.splice(i, 1);
    }
  }

  private centerCameraOn(tx: number, ty: number, instant: boolean): void {
    if (!this.map) return;
    const worldW = this.map.width * this.tilePx;
    const worldH = this.map.height * this.tilePx;
    let targetX = tx * this.tilePx - this.viewW / 2;
    let targetY = ty * this.tilePx - this.viewH / 2;

    if (worldW <= this.viewW) targetX = -(this.viewW - worldW) / 2;
    else targetX = Math.max(0, Math.min(worldW - this.viewW, targetX));

    if (worldH <= this.viewH) targetY = -(this.viewH - worldH) / 2;
    else targetY = Math.max(0, Math.min(worldH - this.viewH, targetY));

    if (instant) {
      this.camX = targetX;
      this.camY = targetY;
    } else {
      this.camX += (targetX - this.camX) * 0.14;
      this.camY += (targetY - this.camY) * 0.14;
    }
  }

  private getWall(gx: number, gy: number): MapWall | null {
    if (!this.map || gx < 0 || gy < 0 || gx >= this.map.width || gy >= this.map.height) return null;
    return this.wallGrid[gy][gx];
  }

  private getEnemiesRemaining(): number {
    return this.enemyQueue.length + this.enemies.filter((e) => e.hp > 0).length;
  }

  private hasBossAlive(): boolean {
    return (
      this.enemyQueue.some((t) => t === 7) ||
      this.enemies.some((e) => e.hp > 0 && e.isBoss)
    );
  }

  private emitHud(): void {
    const map = this.map;
    const p = this.player;
    this.onHudUpdate({
      phase: this.phase,
      levelIndex: map?.index ?? this.save.selectedLevel,
      levelName: map?.name ?? '',
      missionLabel: this.missionLabel,
      missionDetail: this.missionDetail,
      timerSeconds: this.timerSeconds,
      timerMode: this.timerMode,
      hp: Math.ceil(p?.hp ?? 0),
      maxHp: p?.maxHp ?? 8,
      shield: Math.ceil(p?.shield ?? 0),
      maxShield: p?.maxShield ?? 0,
      lives: this.save.lives,
      enemiesRemaining: this.getEnemiesRemaining(),
      enemiesAlive: this.enemies.filter((e) => e.hp > 0).length,
      enemiesTotal: this.enemiesTotal,
      alliesAlive: this.allies.filter((a) => a.hp > 0).length,
      blueFlagsLeft: this.buildings.filter((b) => b.active && b.kind === 'flag_blue').length,
      carryingRedFlag: Boolean(p?.carryingRedFlag),
      radarEnemyLeft: this.buildings.filter((b) => b.active && b.kind === 'radar_enemy').length,
      reactorEnemyLeft: this.buildings.filter((b) => b.active && b.kind === 'reactor_enemy').length,
      turretsEnemyLeft: this.enemies.filter((e) => e.hp > 0 && e.kind === 'turret').length,
      coins: this.save.coins,
      stars: this.save.stars,
      kills: this.kills,
      activeWeapon: this.activeWeapon,
      ammo: { ...this.save.ammo },
      mines: this.save.equipment.mine1,
      equipment: { ...this.save.equipment },
      consumables: { ...this.save.consumables },
      research: { ...this.save.research },
      radar: this.save.radar,
      thermalLevel: this.save.thermalLevel,
      freezeTimer: this.freezeTimer,
      speedTimer: p?.speedBoostTimer ?? 0,
      score: this.score,
      rewardCoins: this.rewardCoins,
      rewardStars: this.rewardStars,
      defeatReason: this.defeatReason,
      modernTank: this.save.modernTank,
      armorLevel: this.save.armorLevel,
      shieldLevel: this.save.shieldLevel,
      muted: this.save.muted,
    });
  }

  private render(): void {
    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#181412';
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    if (!this.map || !this.sprites) return;

    const tp = this.tilePx;
    const sp = this.sprites;

    const shakeX = this.shakeTimer > 0 ? (Math.random() - 0.5) * this.shakeMag * 2 : 0;
    const shakeY = this.shakeTimer > 0 ? (Math.random() - 0.5) * this.shakeMag * 2 : 0;

    ctx.save();
    ctx.translate(Math.round(-this.camX + shakeX), Math.round(-this.camY + shakeY));

    // World frame border
    ctx.strokeStyle = 'rgba(217, 169, 78, 0.45)';
    ctx.lineWidth = 2;
    ctx.strokeRect(-1, -1, this.map.width * tp + 2, this.map.height * tp + 2);

    // 1. Ground tiles
    for (let gy = 0; gy < this.map.height; gy++) {
      const sy = gy * tp;
      if (sy + tp < this.camY - tp || sy > this.camY + this.viewH + tp) continue;
      for (let gx = 0; gx < this.map.width; gx++) {
        const sx = gx * tp;
        if (sx + tp < this.camX - tp || sx > this.camX + this.viewW + tp) continue;
        const g = this.map.ground[gy][gx];
        drawSpriteFrame(ctx, sp.ground, groundFrame(g.kind, g.variant), sx, sy, tp, tp);
      }
    }

    // 2. Tank tread tracks
    for (const tr of this.tracks) {
      ctx.save();
      ctx.globalAlpha = tr.alpha;
      const frame = tr.dir === 'up' || tr.dir === 'down' ? 0 : 1;
      drawSpriteFrame(
        ctx,
        sp.tracks,
        frame,
        tr.x * tp - tp * 0.45,
        tr.y * tp - tp * 0.45,
        tp * 0.9,
        tp * 0.9,
      );
      ctx.restore();
    }

    // 3. Mines & thermal detection highlights
    for (const m of this.mines) {
      if (!m.active) continue;
      drawSpriteFrame(
        ctx,
        sp.mines,
        m.faction === 'enemy' ? 0 : 1,
        m.gx * tp,
        m.gy * tp,
        tp,
        tp,
      );
      if (m.tier === 2 && m.faction === 'ally') {
        ctx.save();
        ctx.strokeStyle = 'rgba(251, 146, 60, 0.85)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc((m.gx + 0.5) * tp, (m.gy + 0.5) * tp, tp * 0.34, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      if (m.faction === 'enemy' && this.save.thermalLevel > 0) {
        ctx.save();
        const detectRange = 4 + this.save.thermalLevel * 2.5;
        const nearPlayer =
          this.player && Math.hypot(this.player.x - (m.gx + 0.5), this.player.y - (m.gy + 0.5)) <= detectRange;
        if (nearPlayer || this.save.thermalLevel >= 4) {
          ctx.strokeStyle = 'rgba(248, 113, 113, 0.9)';
          ctx.lineWidth = 2;
          ctx.strokeRect(m.gx * tp + 3, m.gy * tp + 3, tp - 6, tp - 6);
        }
        ctx.restore();
      }
    }

    // 3b. Timed TNT charges
    for (const bm of this.bombs) {
      const cx = (bm.gx + 0.5) * tp;
      const cy = (bm.gy + 0.5) * tp;
      const ratio = Math.max(0, bm.fuse / bm.maxFuse);
      const pulse = 0.65 + 0.35 * Math.sin(this.animClock * 18);
      ctx.save();
      ctx.strokeStyle = `rgba(251, 146, 60, ${0.35 * pulse})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, bm.radius * tp, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = bm.tier === 3 ? '#dc2626' : bm.tier === 2 ? '#ea580c' : '#d97706';
      ctx.fillRect(cx - tp * 0.24, cy - tp * 0.24, tp * 0.48, tp * 0.48);
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(cx - tp * 0.24, cy - tp * 0.24, tp * 0.48, tp * 0.48);

      ctx.fillStyle = '#fff';
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(bm.fuse.toFixed(1), cx, cy + 3);
      this.drawBar(cx - tp * 0.3, cy - tp * 0.38, tp * 0.6, ratio, '#facc15', 2.5);
      ctx.restore();
    }

    // 4. Spikes & Walls
    for (let gy = 0; gy < this.map.height; gy++) {
      for (let gx = 0; gx < this.map.width; gx++) {
        const w = this.wallGrid[gy][gx];
        if (!w) continue;
        if (w.kind === 'spike') {
          drawSpriteFrame(ctx, sp.spikes, w.variant, gx * tp, gy * tp, tp, tp);
        } else if (w.kind === 'stone') {
          drawSpriteFrame(ctx, sp.walls, stoneFrameForHp(w.hp), gx * tp, gy * tp, tp, tp);
        } else {
          drawSpriteFrame(ctx, sp.walls, w.variant, gx * tp, gy * tp, tp, tp);
        }
      }
    }

    // 5. Buildings / Flags / Hangars / Radar / Reactor
    for (const b of this.buildings) {
      if (!b.active) continue;
      const bx = b.gx * tp;
      const by = b.gy * tp;
      if (b.kind === 'hangar_ally') {
        drawSpriteFrame(ctx, sp.buildings, 0, bx, by, tp, tp);
      } else if (b.kind === 'hangar_enemy') {
        drawSpriteFrame(ctx, sp.buildings, 1, bx, by, tp, tp);
      } else if (b.kind === 'flag_blue') {
        drawSpriteFrame(ctx, sp.buildings, 2, bx, by, tp, tp);
      } else if (b.kind === 'flag_red') {
        drawSpriteFrame(ctx, sp.buildings, 3, bx, by, tp, tp);
      } else if (b.kind === 'flag_yellow') {
        drawSpriteFrame(ctx, sp.buildings, 4, bx, by, tp, tp);
      } else if (b.kind === 'radar_ally' || b.kind === 'radar_enemy') {
        const sz = tp * 1.65;
        drawSpriteFrame(ctx, sp.bigBuilds, 0, bx - (sz - tp) / 2, by - (sz - tp) / 2, sz, sz);
        this.drawBar(bx, by - 5, tp, b.hp / b.maxHp, b.faction === 'ally' ? '#22c55e' : '#ef4444');
      } else if (b.kind === 'reactor_ally' || b.kind === 'reactor_enemy') {
        const sz = tp * 1.65;
        drawSpriteFrame(ctx, sp.bigBuilds, 1, bx - (sz - tp) / 2, by - (sz - tp) / 2, sz, sz);
        this.drawBar(bx, by - 5, tp, b.hp / b.maxHp, b.faction === 'ally' ? '#22c55e' : '#f97316');
      }
    }

    // 6. Bonuses & supply crates (static frame — no blinking or bobbing)
    for (const b of this.bonuses) {
      if (!b.active) continue;
      const frames = bonusFrames(b.kind);
      drawSpriteFrame(ctx, sp.powerups, frames[0], b.gx * tp + tp * 0.08, b.gy * tp + tp * 0.08, tp * 0.84, tp * 0.84);
    }

    // 7. Tanks (allies, enemies, player)
    for (const a of this.allies) this.drawTank(a, tp);
    for (const e of this.enemies) this.drawTank(e, tp);
    if (this.player && this.player.hp > 0) this.drawTank(this.player, tp);

    // 8. Bullets
    for (const bl of this.bullets) {
      const def = WEAPONS[bl.weapon];
      const fIdx = def.bulletFrames[DIR_FRAME_INDEX[bl.dir]];
      const sz = tp * 0.72;
      drawSpriteFrame(ctx, sp.bullets, fIdx, bl.x * tp - sz / 2, bl.y * tp - sz / 2, sz, sz);
    }

    // 9. Palm decor overlay
    for (const pm of this.map.palms) {
      const sz = tp * 2.2;
      ctx.save();
      ctx.globalAlpha = 0.88;
      drawSpriteFrame(ctx, sp.palms, pm.variant, pm.gx * tp - (sz - tp) / 2, pm.gy * tp - (sz - tp) / 2, sz, sz);
      ctx.restore();
    }

    // 10. Explosions
    for (const ex of this.explosions) {
      const sheet =
        ex.kind === 'small'
          ? sp.explSmall
          : ex.kind === 'plasma'
            ? sp.explPlasma
            : ex.kind === 'big_plasma'
              ? sp.explBigPlasma
              : ex.kind === 'big_red'
                ? sp.explBigRed
                : sp.explBig;
      const frame = Math.min(sheet.frameCount - 1, Math.floor((ex.elapsed / ex.duration) * sheet.frameCount));
      const sz = ex.size * tp;
      drawSpriteFrame(ctx, sheet, frame, ex.x * tp - sz / 2, ex.y * tp - sz / 2, sz, sz);
    }

    // 10b. Overhead airstrike bombers
    for (const air of this.airstrikes) {
      const sz = tp * 2.5;
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.beginPath();
      ctx.ellipse(air.x * tp + tp * 0.35, air.targetY * tp + tp * 0.55, sz * 0.32, sz * 0.16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.translate(air.x * tp, air.targetY * tp);
      ctx.rotate(Math.PI / 2);
      drawSpriteFrame(ctx, sp.aircrafts, 0, -sz / 2, -sz / 2, sz, sz);
      ctx.restore();
    }

    // 11. Floating text
    ctx.textAlign = 'center';
    ctx.font = 'bold 12px sans-serif';
    for (const f of this.floats) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, f.life / f.maxLife);
      ctx.fillStyle = '#000';
      ctx.fillText(f.text, f.x * tp + 1, f.y * tp + 1);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x * tp, f.y * tp);
      ctx.restore();
    }

    ctx.restore();

    // Freeze tint
    if (this.freezeTimer > 0) {
      ctx.fillStyle = 'rgba(96, 165, 250, 0.08)';
      ctx.fillRect(0, 0, this.viewW, this.viewH);
    }

    // Minimap in bottom-right corner
    this.renderMinimap();
  }

  private drawTank(t: TankEntity, tp: number): void {
    const ctx = this.ctx;
    const sp = this.sprites!;
    const cx = t.x * tp;
    const cy = t.y * tp;
    const size = t.isBoss ? tp * 1.2 : tp * 0.96;

    const sheet =
      t.kind === 'turret'
        ? sp.turret
        : t.kind === 'user'
          ? this.save.modernTank
            ? sp.tankHeavy
            : sp.tankLight
          : t.kind === 'heavy'
            ? sp.tankHeavy
            : t.kind === 'siege'
              ? sp.tankSiege
              : t.kind === 'kamikaze'
                ? sp.tankKamikaze
                : sp.tankLight;

    const frameIdx = Math.round((normalizeAngle(t.angle) / (Math.PI * 2)) * sheet.frameCount) % sheet.frameCount;

    ctx.save();
    if (t.invulnTimer > 0 && Math.floor(this.animClock * 16) % 2 === 0) {
      ctx.globalAlpha = 0.55;
    }

    // Distinct faction ground halo for instant readability
    if (t.kind === 'user') {
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.78)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.5, 0, Math.PI * 2);
      ctx.stroke();
    } else if (t.faction === 'enemy') {
      ctx.fillStyle = t.isBoss ? 'rgba(220, 38, 38, 0.34)' : 'rgba(239, 68, 68, 0.18)';
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.48, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(59, 130, 246, 0.22)';
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.46, 0, Math.PI * 2);
      ctx.fill();
    }

    if (t.hitFlash > 0) {
      ctx.filter = 'brightness(2.2)';
    }
    drawSpriteFrame(ctx, sheet, frameIdx, cx - size / 2, cy - size / 2, size, size);
    ctx.restore();

    // Carrying red flag marker
    if (t.carryingRedFlag) {
      drawSpriteFrame(ctx, sp.buildings, 3, cx - tp * 0.25, cy - tp * 0.85, tp * 0.5, tp * 0.5);
    }

    // Health bar
    if (t.kind !== 'user' || t.hp < t.maxHp || t.shield > 0) {
      const barW = tp * 0.85;
      this.drawBar(
        cx - barW / 2,
        cy - size * 0.58,
        barW,
        t.hp / Math.max(1, t.maxHp),
        t.faction === 'ally' ? '#22c55e' : t.isBoss ? '#f97316' : '#ef4444',
      );
      if (t.maxShield > 0 && t.shield > 0) {
        this.drawBar(cx - barW / 2, cy - size * 0.58 - 4, barW, t.shield / t.maxShield, '#38bdf8', 2.5);
      }
    }
  }

  private drawBar(x: number, y: number, w: number, ratio: number, color: string, h = 3): void {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(0,0,0,0.72)';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, Math.max(0, Math.min(1, ratio)) * w, h);
  }

  private renderMinimap(): void {
    if (!this.map) return;
    const ctx = this.ctx;
    const scale = Math.max(3, Math.min(6, Math.floor(110 / Math.max(this.map.width, this.map.height))));
    const mw = this.map.width * scale;
    const mh = this.map.height * scale;
    const ox = this.viewW - mw - 12;
    const oy = this.viewH - mh - 12;
    if (ox < 8 || oy < 8) return;

    ctx.save();
    ctx.fillStyle = 'rgba(15, 12, 10, 0.78)';
    ctx.fillRect(ox - 2, oy - 2, mw + 4, mh + 4);
    ctx.strokeStyle = 'rgba(217, 169, 78, 0.55)';
    ctx.lineWidth = 1;
    ctx.strokeRect(ox - 2, oy - 2, mw + 4, mh + 4);

    for (let gy = 0; gy < this.map.height; gy++) {
      for (let gx = 0; gx < this.map.width; gx++) {
        const w = this.wallGrid[gy][gx];
        if (w && !w.passable) {
          ctx.fillStyle = w.destructible ? '#8c785c' : '#64748b';
          ctx.fillRect(ox + gx * scale, oy + gy * scale, scale, scale);
        }
      }
    }
    for (const b of this.buildings) {
      if (!b.active) continue;
      if (b.kind === 'flag_yellow') ctx.fillStyle = '#facc15';
      else if (b.kind === 'flag_blue') ctx.fillStyle = '#60a5fa';
      else if (b.kind === 'flag_red') ctx.fillStyle = '#f87171';
      else if (b.kind === 'radar_enemy' || b.kind === 'reactor_enemy') ctx.fillStyle = '#fb923c';
      else if (b.kind === 'radar_ally' || b.kind === 'reactor_ally') ctx.fillStyle = '#4ade80';
      else continue;
      ctx.fillRect(ox + b.gx * scale, oy + b.gy * scale, scale + 1, scale + 1);
    }
    if (this.save.radar) {
      for (const b of this.bonuses) {
        if (!b.active) continue;
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(ox + b.gx * scale, oy + b.gy * scale, Math.max(2, scale - 1), Math.max(2, scale - 1));
      }
      for (const a of this.allies) {
        ctx.fillStyle = '#22c55e';
        ctx.fillRect(ox + Math.floor(a.x) * scale, oy + Math.floor(a.y) * scale, scale, scale);
      }
    }
    for (const e of this.enemies) {
      if (!this.save.radar && this.player) {
        const d = Math.hypot(e.x - this.player.x, e.y - this.player.y);
        if (d > 10 && !e.isBoss) continue;
      }
      ctx.fillStyle = e.isBoss ? '#f97316' : '#ef4444';
      const dot = e.isBoss ? scale + 1 : scale;
      ctx.fillRect(ox + Math.floor(e.x) * scale, oy + Math.floor(e.y) * scale, dot, dot);
    }
    if (this.player) {
      ctx.fillStyle = '#fde047';
      ctx.fillRect(
        ox + Math.floor(this.player.x) * scale - 1,
        oy + Math.floor(this.player.y) * scale - 1,
        scale + 2,
        scale + 2,
      );
    }
    ctx.restore();
  }
}
