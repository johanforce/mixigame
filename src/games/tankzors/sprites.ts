export interface SpriteSheet {
  image: HTMLImageElement;
  frameWidth: number;
  frameHeight: number;
  frameCount: number;
}

export interface TankzorsSprites {
  ground: SpriteSheet;
  walls: SpriteSheet;
  mines: SpriteSheet;
  spikes: SpriteSheet;
  palms: SpriteSheet;
  tracks: SpriteSheet;
  buildings: SpriteSheet;
  bigBuilds: SpriteSheet;
  bullets: SpriteSheet;
  explBig: SpriteSheet;
  explSmall: SpriteSheet;
  explPlasma: SpriteSheet;
  explBigPlasma: SpriteSheet;
  explBigRed: SpriteSheet;
  tankLight: SpriteSheet;
  tankHeavy: SpriteSheet;
  tankSiege: SpriteSheet;
  tankKamikaze: SpriteSheet;
  turret: SpriteSheet;
  powerups: SpriteSheet;
  aircrafts: SpriteSheet;
  uiIcons: HTMLImageElement;
}

const TOTAL_ASSET_COUNT = 22;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (typeof img.decode === 'function') {
        img
          .decode()
          .catch(() => {})
          .finally(() => resolve(img));
      } else {
        resolve(img);
      }
    };
    img.onerror = () => reject(new Error(`Không thể tải hình ảnh: ${src}`));
    img.src = src;
  });
}

function loadSpriteImage(hdSrc: string, fallbackSrc: string): Promise<HTMLImageElement> {
  return loadImage(hdSrc).catch(() => loadImage(fallbackSrc));
}

function makeSheet(
  image: HTMLImageElement,
  baseFrameWidth: number,
  baseFrameHeight: number,
): SpriteSheet {
  const scale = Math.max(1, Math.round(image.height / baseFrameHeight));
  const frameWidth = baseFrameWidth * scale;
  const frameHeight = baseFrameHeight * scale;
  return {
    image,
    frameWidth,
    frameHeight,
    frameCount: Math.max(1, Math.floor(image.width / frameWidth)),
  };
}

let cachedSprites: TankzorsSprites | null = null;
let cachedPromise: Promise<TankzorsSprites> | null = null;
let loadedCount = 0;
const progressListeners = new Set<(loaded: number, total: number) => void>();

function notifyProgress(loaded: number): void {
  loadedCount = loaded;
  for (const listener of progressListeners) {
    listener(loaded, TOTAL_ASSET_COUNT);
  }
}

export function getCachedTankzorsSprites(): TankzorsSprites | null {
  return cachedSprites;
}

export function preloadTankzorsAssets(): void {
  if (cachedSprites || cachedPromise) return;
  void loadTankzorsSprites().catch(() => {});
}

export function loadTankzorsSprites(
  onProgress?: (loaded: number, total: number) => void,
): Promise<TankzorsSprites> {
  if (cachedSprites) {
    onProgress?.(TOTAL_ASSET_COUNT, TOTAL_ASSET_COUNT);
    return Promise.resolve(cachedSprites);
  }
  if (onProgress) {
    onProgress(loadedCount, TOTAL_ASSET_COUNT);
    progressListeners.add(onProgress);
  }
  if (!cachedPromise) {
    loadedCount = 0;
    let done = 0;
    const hdBase = '/tankzors/texture_hd';
    const rawBase = '/tankzors/texture';
    const load = (rel: string) =>
      loadSpriteImage(`${hdBase}/${rel}`, `${rawBase}/${rel}`).then((img) => {
        done += 1;
        notifyProgress(done);
        return img;
      });

    cachedPromise = (async () => {
      const [
        ground,
        walls,
        mines,
        spikes,
        palms,
        tracks,
        buildings,
        bigBuilds,
        bullets,
        explBig,
        explSmall,
        explPlasma,
        explBigPlasma,
        explBigRed,
        tankLight,
        tankHeavy,
        tankSiege,
        tankKamikaze,
        turret,
        powerups,
        aircrafts,
        uiIcons,
      ] = await Promise.all([
        load('terrain/ground.png'),
        load('terrain/walls.png'),
        load('terrain/mines.png'),
        load('terrain/spikes.png'),
        load('terrain/palms.png'),
        load('terrain/tracks.png'),
        load('builds/buildings.png'),
        load('builds/big_builds.png'),
        load('bullet/bullets.png'),
        load('explosion/expl_big.png'),
        load('explosion/expl_small.png'),
        load('explosion/expl_plasma.png'),
        load('explosion/expl_big_plasma.png'),
        load('explosion/expl_big_red.png'),
        load('tanks/tank_light.png'),
        load('tanks/tank_heavy.png'),
        load('tanks/tank_siege.png'),
        load('tanks/tank_kamikaze.png'),
        load('tanks/turret.png'),
        load('ui/powerups.png'),
        load('builds/aircrafts.png'),
        load('ui/icons.png'),
      ]);

      const sprites: TankzorsSprites = {
        ground: makeSheet(ground, 20, 20),
        walls: makeSheet(walls, 20, 20),
        mines: makeSheet(mines, 20, 20),
        spikes: makeSheet(spikes, 20, 20),
        palms: makeSheet(palms, 88, 88),
        tracks: makeSheet(tracks, 20, 20),
        buildings: makeSheet(buildings, 20, 20),
        bigBuilds: makeSheet(bigBuilds, 40, 40),
        bullets: makeSheet(bullets, 24, 24),
        explBig: makeSheet(explBig, 35, 35),
        explSmall: makeSheet(explSmall, 15, 15),
        explPlasma: makeSheet(explPlasma, 15, 15),
        explBigPlasma: makeSheet(explBigPlasma, 40, 40),
        explBigRed: makeSheet(explBigRed, 40, 40),
        tankLight: makeSheet(tankLight, 24, 24),
        tankHeavy: makeSheet(tankHeavy, 24, 24),
        tankSiege: makeSheet(tankSiege, 24, 24),
        tankKamikaze: makeSheet(tankKamikaze, 24, 24),
        turret: makeSheet(turret, 22, 26),
        powerups: makeSheet(powerups, 20, 20),
        aircrafts: makeSheet(aircrafts, 84, 84),
        uiIcons,
      };
      cachedSprites = sprites;
      return sprites;
    })();
    cachedPromise.catch(() => {
      cachedPromise = null;
      loadedCount = 0;
    });
  }

  return cachedPromise.finally(() => {
    if (onProgress) progressListeners.delete(onProgress);
  });
}

export function drawSpriteFrame(
  ctx: CanvasRenderingContext2D,
  sheet: SpriteSheet,
  frameIndex: number,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
): void {
  const safe = Math.max(0, Math.min(sheet.frameCount - 1, Math.floor(frameIndex)));
  ctx.drawImage(
    sheet.image,
    safe * sheet.frameWidth,
    0,
    sheet.frameWidth,
    sheet.frameHeight,
    dx,
    dy,
    dw,
    dh,
  );
}
