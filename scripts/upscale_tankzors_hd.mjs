import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const SRC_ROOT = 'public/tankzors/texture';
const DST_ROOT = 'public/tankzors/texture_hd';

// Exact base frame dimensions matching src/games/tankzors/sprites.ts + UI assets
const SHEETS = [
  { rel: 'terrain/ground.png', fw: 20, fh: 20, mode: 'xbr4' },
  { rel: 'terrain/walls.png', fw: 20, fh: 20, mode: 'xbr4' },
  { rel: 'terrain/mines.png', fw: 20, fh: 20, mode: 'xbr4' },
  { rel: 'terrain/spikes.png', fw: 20, fh: 20, mode: 'xbr4' },
  { rel: 'terrain/palms.png', fw: 88, fh: 88, mode: 'xbr2' },
  { rel: 'terrain/tracks.png', fw: 20, fh: 20, mode: 'xbr4' },
  { rel: 'builds/buildings.png', fw: 20, fh: 20, mode: 'xbr4' },
  { rel: 'builds/big_builds.png', fw: 40, fh: 40, mode: 'xbr4' },
  { rel: 'builds/aircrafts.png', fw: 84, fh: 84, mode: 'xbr2' },
  { rel: 'bullet/bullets.png', fw: 24, fh: 24, mode: 'xbr4' },
  { rel: 'explosion/expl_big.png', fw: 35, fh: 35, mode: 'xbr4' },
  { rel: 'explosion/expl_small.png', fw: 15, fh: 15, mode: 'xbr4' },
  { rel: 'explosion/expl_plasma.png', fw: 15, fh: 15, mode: 'xbr4' },
  { rel: 'explosion/expl_big_plasma.png', fw: 40, fh: 40, mode: 'xbr4' },
  { rel: 'explosion/expl_big_red.png', fw: 40, fh: 40, mode: 'xbr4' },
  { rel: 'tanks/tank_light.png', fw: 24, fh: 24, mode: 'xbr4' },
  { rel: 'tanks/tank_heavy.png', fw: 24, fh: 24, mode: 'xbr4' },
  { rel: 'tanks/tank_siege.png', fw: 24, fh: 24, mode: 'xbr4' },
  { rel: 'tanks/tank_kamikaze.png', fw: 24, fh: 24, mode: 'xbr4' },
  { rel: 'tanks/turret.png', fw: 22, fh: 26, mode: 'xbr4' },
  { rel: 'ui/powerups.png', fw: 20, fh: 20, mode: 'xbr4' },
  { rel: 'ui/icons.png', fw: 19, fh: 19, mode: 'xbr4' },
  { rel: 'ui/icon.png', fw: 32, fh: 32, mode: 'xbr4' },
  { rel: 'ui/intro_logo.png', fw: 328, fh: 185, mode: 'lanczos2' },
];

// Read raw RGBA buffer from PNG via ImageMagick
function readPngRgba(filePath) {
  const info = execFileSync('identify', ['-format', '%w %h', filePath], { encoding: 'utf8' }).trim();
  const [w, h] = info.split(' ').map(Number);
  const buf = execFileSync('convert', [filePath, '-depth', '8', 'rgba:-'], {
    maxBuffer: 64 * 1024 * 1024,
  });
  return { w, h, data: new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength) };
}

// Write raw RGBA buffer to optimized PNG via ImageMagick
function writePngRgba(filePath, w, h, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  execFileSync(
    'convert',
    [
      '-size',
      `${w}x${h}`,
      '-depth',
      '8',
      'rgba:-',
      '-strip',
      '-define',
      'png:compression-level=9',
      `png32:${filePath}`,
    ],
    { input: Buffer.from(data.buffer, data.byteOffset, data.byteLength), maxBuffer: 64 * 1024 * 1024 },
  );
}

// Perceptual YUV + alpha distance (based on xBR / HQx metric)
function colorDist(data, idxA, idxB) {
  const aA = data[idxA + 3];
  const aB = data[idxB + 3];
  // If both pixels are virtually transparent, treat as identical
  if (aA < 10 && aB < 10) return 0;
  // Strong penalty for opaque-vs-transparent boundary differences
  const da = Math.abs(aA - aB) * 2.5;
  const dr = data[idxA] - data[idxB];
  const dg = data[idxA + 1] - data[idxB + 1];
  const db = data[idxA + 2] - data[idxB + 2];
  const dy = Math.abs(0.299 * dr + 0.587 * dg + 0.114 * db);
  const du = Math.abs(-0.169 * dr - 0.331 * dg + 0.5 * db);
  const dv = Math.abs(0.5 * dr - 0.419 * dg - 0.081 * db);
  return dy * 2.2 + du * 1.2 + dv * 1.2 + da;
}

// Alpha-aware linear blend between two pixels (factor = weight of B)
function blendPixel(out, oIdx, data, idxA, idxB, factorB) {
  const wA = 1 - factorB;
  const wB = factorB;
  const aA = data[idxA + 3];
  const aB = data[idxB + 3];
  const outA = aA * wA + aB * wB;
  if (outA < 0.5) {
    out[oIdx] = 0;
    out[oIdx + 1] = 0;
    out[oIdx + 2] = 0;
    out[oIdx + 3] = 0;
    return;
  }
  const paA = aA * wA;
  const paB = aB * wB;
  out[oIdx] = Math.min(255, Math.max(0, Math.round((data[idxA] * paA + data[idxB] * paB) / outA)));
  out[oIdx + 1] = Math.min(255, Math.max(0, Math.round((data[idxA + 1] * paA + data[idxB + 1] * paB) / outA)));
  out[oIdx + 2] = Math.min(255, Math.max(0, Math.round((data[idxA + 2] * paA + data[idxB + 2] * paB) / outA)));
  out[oIdx + 3] = Math.min(255, Math.max(0, Math.round(outA)));
}

function copyPixel(out, oIdx, data, idx) {
  out[oIdx] = data[idx];
  out[oIdx + 1] = data[idx + 1];
  out[oIdx + 2] = data[idx + 2];
  out[oIdx + 3] = data[idx + 3];
}

// Threshold for "similar colors" during edge detection
const EQ_THRESHOLD = 48;

function isEq(data, a, b) {
  return colorDist(data, a, b) < EQ_THRESHOLD;
}

// Clean Hyllian-style xBR 2x on a single isolated frame (w x h)
function xbr2xFrame(src, w, h) {
  const ow = w * 2;
  const oh = h * 2;
  const out = new Uint8Array(ow * oh * 4);

  const px = (x, y) => {
    const cx = x < 0 ? 0 : x >= w ? w - 1 : x;
    const cy = y < 0 ? 0 : y >= h ? h - 1 : y;
    return (cy * w + cx) * 4;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      /*
         Neighborhood:
               A1 B1 C1
            A0  A  B  C C4
            D0  D  E  F F4
            G0  G  H  I I4
               G5 H5 I5
      */
      const A1 = px(x - 1, y - 2);
      const B1 = px(x, y - 2);
      const C1 = px(x + 1, y - 2);
      const A0 = px(x - 2, y - 1);
      const A = px(x - 1, y - 1);
      const B = px(x, y - 1);
      const C = px(x + 1, y - 1);
      const C4 = px(x + 2, y - 1);
      const D0 = px(x - 2, y);
      const D = px(x - 1, y);
      const E = px(x, y);
      const F = px(x + 1, y);
      const F4 = px(x + 2, y);
      const G0 = px(x - 2, y + 1);
      const G = px(x - 1, y + 1);
      const H = px(x, y + 1);
      const I = px(x + 1, y + 1);
      const I4 = px(x + 2, y + 1);
      const G5 = px(x - 1, y + 2);
      const H5 = px(x, y + 2);
      const I5 = px(x + 1, y + 2);

      // Compute 4 corner outputs: TL (0,0), TR (1,0), BL (0,1), BR (1,1)
      const oTL = ((y * 2) * ow + x * 2) * 4;
      const oTR = ((y * 2) * ow + (x * 2 + 1)) * 4;
      const oBL = ((y * 2 + 1) * ow + x * 2) * 4;
      const oBR = ((y * 2 + 1) * ow + (x * 2 + 1)) * 4;

      // Default to crisp nearest-neighbor pixel E
      copyPixel(out, oTL, src, E);
      copyPixel(out, oTR, src, E);
      copyPixel(out, oBL, src, E);
      copyPixel(out, oBR, src, E);

      // Helper for one corner using canonical orientation:
      // center E, ortho1 (H), ortho2 (F), diag (I), outer neighbors
      const applyCorner = (outIdx, e, h_, f, i, d, b, c, g, h5, i5, f4, i4) => {
        if (isEq(src, e, h_) || isEq(src, e, f)) return;
        const edr_w =
          colorDist(src, e, c) +
          colorDist(src, e, g) +
          colorDist(src, i, h5) +
          colorDist(src, i, f4) +
          4 * colorDist(src, h_, f);
        const opp_w =
          colorDist(src, h_, d) +
          colorDist(src, h_, i5) +
          colorDist(src, f, i4) +
          colorDist(src, f, b) +
          4 * colorDist(src, e, i);

        if (edr_w < opp_w) {
          const nc = colorDist(src, e, f) <= colorDist(src, e, h_) ? f : h_;
          // Crisp edge-directed blend (preserves classic sharpness while smoothing 45° stairs)
          const strength = colorDist(src, e, nc) < 110 ? 0.55 : 0.78;
          blendPixel(out, outIdx, src, e, nc, strength);
        }
      };

      // BR corner
      applyCorner(oBR, E, H, F, I, D, B, C, G, H5, I5, F4, I4);
      // BL corner
      applyCorner(oBL, E, H, D, G, F, B, A, I, H5, G5, D0, G0);
      // TR corner
      applyCorner(oTR, E, B, F, C, D, H, I, A, B1, C1, F4, C4);
      // TL corner
      applyCorner(oTL, E, B, D, A, F, H, G, C, B1, A1, D0, A0);
    }
  }
  return out;
}

function upscaleStrip(srcImg, fw, fh, scaleSteps) {
  const frames = Math.max(1, Math.floor(srcImg.w / fw));
  const factor = 1 << scaleSteps;
  const outFw = fw * factor;
  const outFh = fh * factor;
  const outW = outFw * frames;
  const outH = outFh;
  const out = new Uint8Array(outW * outH * 4);

  for (let f = 0; f < frames; f++) {
    // Extract single frame cleanly
    let cur = new Uint8Array(fw * fh * 4);
    for (let y = 0; y < fh; y++) {
      const sOff = (y * srcImg.w + f * fw) * 4;
      const dOff = y * fw * 4;
      cur.set(srcImg.data.subarray(sOff, sOff + fw * 4), dOff);
    }
    let cw = fw;
    let ch = fh;
    for (let s = 0; s < scaleSteps; s++) {
      cur = xbr2xFrame(cur, cw, ch);
      cw *= 2;
      ch *= 2;
    }
    // Blit back into horizontal strip
    for (let y = 0; y < outFh; y++) {
      const sOff = y * outFw * 4;
      const dOff = (y * outW + f * outFw) * 4;
      out.set(cur.subarray(sOff, sOff + outFw * 4), dOff);
    }
  }
  return { w: outW, h: outH, data: out };
}

let totalSrcBytes = 0;
let totalDstBytes = 0;

for (const item of SHEETS) {
  const srcPath = path.join(SRC_ROOT, item.rel);
  const dstPath = path.join(DST_ROOT, item.rel);
  if (!fs.existsSync(srcPath)) {
    console.warn(`SKIP missing: ${srcPath}`);
    continue;
  }
  totalSrcBytes += fs.statSync(srcPath).size;

  if (item.mode === 'lanczos2') {
    fs.mkdirSync(path.dirname(dstPath), { recursive: true });
    execFileSync('convert', [
      srcPath,
      '-filter',
      'Lanczos',
      '-resize',
      '200%',
      '-unsharp',
      '0x0.65+0.6+0.02',
      '-strip',
      '-define',
      'png:compression-level=9',
      dstPath,
    ]);
  } else {
    const steps = item.mode === 'xbr2' ? 1 : 2;
    const srcImg = readPngRgba(srcPath);
    const outImg = upscaleStrip(srcImg, item.fw, item.fh, steps);
    writePngRgba(dstPath, outImg.w, outImg.h, outImg.data);
  }

  const dstBytes = fs.statSync(dstPath).size;
  totalDstBytes += dstBytes;
  console.log(
    `OK ${item.rel.padEnd(32)} ${item.mode.padEnd(9)} ${(dstBytes / 1024).toFixed(1).padStart(6)} KB`,
  );
}

console.log(
  `\nTOTAL: ${(totalSrcBytes / 1024).toFixed(1)} KB -> ${(totalDstBytes / 1024).toFixed(1)} KB`,
);
