import { mulberry32, seededInt } from './prng';

/**
 * Generates a vibrant, richly detailed square procedural illustration on an offscreen canvas
 * using a deterministic seed. Designed specifically for Sliding (4x4) and Jigsaw (8x8) so
 * every region has distinct colors, gradients, shapes, and visual landmarks.
 */
export function generateSeededArtwork(seed: number, size = 640): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const rng = mulberry32(seed ^ 0x9e3779b9);
  const themeIndex = Math.floor(rng() * 5);

  const palettes = [
    {
      // Sunset Bay
      skyTop: '#1E1B4B',
      skyMid: '#BE185D',
      skyLow: '#F59E0B',
      sun: '#FEF08A',
      hillBack: '#4C1D95',
      hillMid: '#0F766E',
      hillFront: '#064E3B',
      waterTop: '#0284C7',
      waterBot: '#082F49',
      accent1: '#FB7185',
      accent2: '#2DD4BF',
      accent3: '#FACC15',
    },
    {
      // Cosmic Aurora
      skyTop: '#090D2B',
      skyMid: '#312E81',
      skyLow: '#0D9488',
      sun: '#FDE047',
      hillBack: '#4338CA',
      hillMid: '#7C3AED',
      hillFront: '#1E1B4B',
      waterTop: '#0EA5E9',
      waterBot: '#172554',
      accent1: '#F472B6',
      accent2: '#34D399',
      accent3: '#FB923C',
    },
    {
      // Tropical Lighthouse
      skyTop: '#0369A1',
      skyMid: '#38BDF8',
      skyLow: '#FEF08A',
      sun: '#FB923C',
      hillBack: '#047857',
      hillMid: '#16A34A',
      hillFront: '#D97706',
      waterTop: '#06B6D4',
      waterBot: '#1D4ED8',
      accent1: '#EF4444',
      accent2: '#FACC15',
      accent3: '#F8FAFC',
    },
    {
      // Golden Terraces
      skyTop: '#0F172A',
      skyMid: '#EA580C',
      skyLow: '#FDE047',
      sun: '#FFFBEB',
      hillBack: '#9A3412',
      hillMid: '#CA8A04',
      hillFront: '#15803D',
      waterTop: '#14B8A6',
      waterBot: '#134E4A',
      accent1: '#EC4899',
      accent2: '#38BDF8',
      accent3: '#A3E635',
    },
    {
      // Lantern Night Harbor
      skyTop: '#172554',
      skyMid: '#6D28D9',
      skyLow: '#F43F5E',
      sun: '#FDE68A',
      hillBack: '#1E3A8A',
      hillMid: '#3730A3',
      hillFront: '#0F766E',
      waterTop: '#2563EB',
      waterBot: '#0B1120',
      accent1: '#FBBF24',
      accent2: '#FB7185',
      accent3: '#22D3EE',
    },
  ];

  const p = palettes[themeIndex];

  // 1. Multi-stop diagonal/vertical sky gradient
  const skyGrad = ctx.createLinearGradient(0, 0, size * 0.2, size * 0.68);
  skyGrad.addColorStop(0, p.skyTop);
  skyGrad.addColorStop(0.52, p.skyMid);
  skyGrad.addColorStop(1, p.skyLow);
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, size, size);

  // 2. Radiant sun/moon & concentric rings
  const sunX = size * (0.24 + rng() * 0.52);
  const sunY = size * (0.22 + rng() * 0.14);
  const sunR = size * (0.095 + rng() * 0.035);

  const glow = ctx.createRadialGradient(sunX, sunY, sunR * 0.4, sunX, sunY, sunR * 3.1);
  glow.addColorStop(0, 'rgba(255, 251, 210, 0.55)');
  glow.addColorStop(0.5, 'rgba(251, 191, 36, 0.18)');
  glow.addColorStop(1, 'rgba(251, 191, 36, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(sunX, sunY, sunR * 3.1, 0, Math.PI * 2);
  ctx.fill();

  // Concentric thin geometric orbit arcs
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = size * 0.004;
  for (let i = 1; i <= 3; i += 1) {
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunR * (1.35 + i * 0.48), rng() * Math.PI, rng() * Math.PI + Math.PI * 1.3);
    ctx.stroke();
  }

  ctx.fillStyle = p.sun;
  ctx.beginPath();
  ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
  ctx.fill();

  // Diagonal light beams in sky
  ctx.save();
  ctx.globalAlpha = 0.12;
  ctx.fillStyle = '#FFFFFF';
  for (let i = 0; i < 4; i += 1) {
    const bx = size * (i * 0.28 + rng() * 0.1);
    ctx.beginPath();
    ctx.moveTo(sunX, sunY);
    ctx.lineTo(bx - size * 0.08, 0);
    ctx.lineTo(bx + size * 0.05, 0);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // 3. Stars & playful geometric sparkles in upper sky
  for (let i = 0; i < 24; i += 1) {
    const sx = rng() * size;
    const sy = rng() * size * 0.42;
    const sr = size * (0.004 + rng() * 0.007);
    ctx.fillStyle = i % 3 === 0 ? p.accent3 : '#FFFFFF';
    ctx.globalAlpha = 0.45 + rng() * 0.5;
    if (i % 4 === 0) {
      // 4-point star
      ctx.beginPath();
      ctx.moveTo(sx, sy - sr * 2.2);
      ctx.lineTo(sx + sr * 0.7, sy - sr * 0.7);
      ctx.lineTo(sx + sr * 2.2, sy);
      ctx.lineTo(sx + sr * 0.7, sy + sr * 0.7);
      ctx.lineTo(sx, sy + sr * 2.2);
      ctx.lineTo(sx - sr * 0.7, sy + sr * 0.7);
      ctx.lineTo(sx - sr * 2.2, sy);
      ctx.lineTo(sx - sr * 0.7, sy - sr * 0.7);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;

  // 4. Stylized clouds + floating hot-air balloons for distinct sky landmarks
  const drawCloud = (cx: number, cy: number, scale: number, tint: string) => {
    ctx.fillStyle = tint;
    ctx.beginPath();
    ctx.roundRect(cx - 56 * scale, cy - 14 * scale, 112 * scale, 28 * scale, 14 * scale);
    ctx.arc(cx - 24 * scale, cy - 12 * scale, 22 * scale, 0, Math.PI * 2);
    ctx.arc(cx + 8 * scale, cy - 20 * scale, 28 * scale, 0, Math.PI * 2);
    ctx.arc(cx + 34 * scale, cy - 8 * scale, 18 * scale, 0, Math.PI * 2);
    ctx.fill();
  };

  drawCloud(size * 0.18, size * 0.18, size / 720, 'rgba(255,255,255,0.82)');
  drawCloud(size * 0.78, size * 0.14, size / 840, 'rgba(254,240,138,0.78)');
  drawCloud(size * 0.52, size * 0.34, size / 920, 'rgba(255,255,255,0.68)');

  // 2 colorful hot-air balloons (helps players tell left vs right immediately!)
  const drawBalloon = (bx: number, by: number, r: number, c1: string, c2: string) => {
    // Ropes
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.7)';
    ctx.lineWidth = Math.max(1.5, r * 0.08);
    ctx.beginPath();
    ctx.moveTo(bx - r * 0.35, by + r * 0.85);
    ctx.lineTo(bx - r * 0.2, by + r * 1.35);
    ctx.moveTo(bx + r * 0.35, by + r * 0.85);
    ctx.lineTo(bx + r * 0.2, by + r * 1.35);
    ctx.stroke();
    // Basket
    ctx.fillStyle = '#92400E';
    ctx.fillRect(bx - r * 0.26, by + r * 1.32, r * 0.52, r * 0.34);
    // Dome
    ctx.fillStyle = c1;
    ctx.beginPath();
    ctx.arc(bx, by, r, 0, Math.PI * 2);
    ctx.fill();
    // Vertical stripe
    ctx.fillStyle = c2;
    ctx.beginPath();
    ctx.ellipse(bx, by, r * 0.45, r * 0.98, 0, 0, Math.PI * 2);
    ctx.fill();
    // Highlight
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath();
    ctx.ellipse(bx - r * 0.32, by - r * 0.28, r * 0.16, r * 0.32, -0.35, 0, Math.PI * 2);
    ctx.fill();
  };

  const leftBalloonX = sunX > size * 0.5 ? size * 0.16 : size * 0.82;
  const rightBalloonX = sunX > size * 0.5 ? size * 0.34 : size * 0.66;
  drawBalloon(leftBalloonX, size * 0.29, size * 0.048, p.accent1, '#FFFBEB');
  drawBalloon(rightBalloonX, size * 0.16, size * 0.032, p.accent2, p.accent3);

  // 5. Layered mountains with geometric facets
  const drawMountainRange = (
    baseY: number,
    peaks: Array<{ x: number; h: number }>,
    fillLeft: string,
    fillRight: string,
    snowCap: boolean,
  ) => {
    for (let i = 0; i < peaks.length; i += 1) {
      const pk = peaks[i];
      const halfW = pk.h * (0.95 + (i % 2) * 0.25);
      // Left facet
      ctx.fillStyle = fillLeft;
      ctx.beginPath();
      ctx.moveTo(pk.x, baseY - pk.h);
      ctx.lineTo(pk.x - halfW, baseY);
      ctx.lineTo(pk.x, baseY);
      ctx.closePath();
      ctx.fill();
      // Right facet
      ctx.fillStyle = fillRight;
      ctx.beginPath();
      ctx.moveTo(pk.x, baseY - pk.h);
      ctx.lineTo(pk.x + halfW, baseY);
      ctx.lineTo(pk.x, baseY);
      ctx.closePath();
      ctx.fill();

      if (snowCap) {
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.beginPath();
        ctx.moveTo(pk.x, baseY - pk.h);
        ctx.lineTo(pk.x - halfW * 0.28, baseY - pk.h * 0.72);
        ctx.lineTo(pk.x - halfW * 0.08, baseY - pk.h * 0.66);
        ctx.lineTo(pk.x, baseY - pk.h * 0.76);
        ctx.lineTo(pk.x + halfW * 0.14, baseY - pk.h * 0.68);
        ctx.lineTo(pk.x + halfW * 0.28, baseY - pk.h * 0.72);
        ctx.closePath();
        ctx.fill();
      }
    }
  };

  const horizonY = size * 0.62;
  drawMountainRange(
    horizonY,
    [
      { x: size * 0.14, h: size * (0.21 + rng() * 0.06) },
      { x: size * 0.42, h: size * (0.26 + rng() * 0.07) },
      { x: size * 0.74, h: size * (0.23 + rng() * 0.06) },
      { x: size * 0.94, h: size * (0.17 + rng() * 0.05) },
    ],
    p.hillBack,
    '#1E1B4B',
    true,
  );

  // Smooth rolling mid hills
  ctx.fillStyle = p.hillMid;
  ctx.beginPath();
  ctx.moveTo(0, horizonY);
  ctx.bezierCurveTo(size * 0.22, horizonY - size * 0.15, size * 0.38, horizonY - size * 0.02, size * 0.56, horizonY - size * 0.11);
  ctx.bezierCurveTo(size * 0.76, horizonY - size * 0.19, size * 0.9, horizonY - size * 0.04, size, horizonY - size * 0.08);
  ctx.lineTo(size, horizonY);
  ctx.closePath();
  ctx.fill();

  // Lighthouse / Pagoda landmark on one side
  const towerOnLeft = themeIndex % 2 === 0;
  const tx = towerOnLeft ? size * 0.2 : size * 0.8;
  const ty = horizonY - size * 0.06;
  ctx.fillStyle = '#F8FAFC';
  ctx.beginPath();
  ctx.moveTo(tx - size * 0.022, ty);
  ctx.lineTo(tx - size * 0.014, ty - size * 0.14);
  ctx.lineTo(tx + size * 0.014, ty - size * 0.14);
  ctx.lineTo(tx + size * 0.022, ty);
  ctx.closePath();
  ctx.fill();
  // Red stripes on lighthouse
  ctx.fillStyle = '#EF4444';
  ctx.fillRect(tx - size * 0.019, ty - size * 0.045, size * 0.038, size * 0.022);
  ctx.fillRect(tx - size * 0.016, ty - size * 0.1, size * 0.032, size * 0.022);
  // Roof + lamp
  ctx.fillStyle = '#FACC15';
  ctx.fillRect(tx - size * 0.013, ty - size * 0.16, size * 0.026, size * 0.02);
  ctx.fillStyle = '#DC2626';
  ctx.beginPath();
  ctx.moveTo(tx - size * 0.02, ty - size * 0.16);
  ctx.lineTo(tx, ty - size * 0.195);
  ctx.lineTo(tx + size * 0.02, ty - size * 0.16);
  ctx.closePath();
  ctx.fill();

  // Stylized pine trees along the shore
  const drawTree = (x: number, y: number, h: number, color: string) => {
    ctx.fillStyle = '#78350F';
    ctx.fillRect(x - h * 0.08, y - h * 0.25, h * 0.16, h * 0.25);
    ctx.fillStyle = color;
    for (let layer = 0; layer < 3; layer += 1) {
      const ly = y - h * (0.22 + layer * 0.24);
      const lw = h * (0.42 - layer * 0.09);
      ctx.beginPath();
      ctx.moveTo(x, ly - h * 0.34);
      ctx.lineTo(x - lw, ly);
      ctx.lineTo(x + lw, ly);
      ctx.closePath();
      ctx.fill();
    }
  };

  for (let i = 0; i < 6; i += 1) {
    const x = size * (0.06 + i * 0.08 + (towerOnLeft ? 0.48 : 0.0));
    drawTree(x, horizonY + size * 0.01, size * (0.06 + rng() * 0.045), i % 2 === 0 ? '#10B981' : '#059669');
  }

  // 6. Rich shimmering ocean / lake below horizon
  const waterGrad = ctx.createLinearGradient(0, horizonY, 0, size);
  waterGrad.addColorStop(0, p.waterTop);
  waterGrad.addColorStop(0.55, '#0F4C81');
  waterGrad.addColorStop(1, p.waterBot);
  ctx.fillStyle = waterGrad;
  ctx.fillRect(0, horizonY, size, size - horizonY);

  // Sun reflection strips on water
  for (let row = 0; row < 12; row += 1) {
    const ry = horizonY + size * (0.018 + row * 0.028);
    const rw = sunR * (1.7 - row * 0.09) + Math.sin(row * 1.4) * 14;
    ctx.fillStyle = row % 2 === 0 ? 'rgba(254, 240, 138, 0.55)' : 'rgba(251, 146, 60, 0.42)';
    ctx.beginPath();
    ctx.roundRect(sunX - rw / 2, ry, rw, size * 0.011, 6);
    ctx.fill();
  }

  // Layered waves across bottom
  const waveColors = ['rgba(45, 212, 191, 0.38)', 'rgba(56, 189, 248, 0.34)', 'rgba(244, 63, 142, 0.25)'];
  for (let w = 0; w < 3; w += 1) {
    const wy = horizonY + size * (0.12 + w * 0.095);
    ctx.fillStyle = waveColors[w];
    ctx.beginPath();
    ctx.moveTo(0, size);
    for (let x = 0; x <= size; x += size / 16) {
      const y = wy + Math.sin((x / size) * Math.PI * 5 + w * 1.9 + seed) * (size * 0.018);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(size, size);
    ctx.closePath();
    ctx.fill();
  }

  // 7. Colorful sailboats in the foreground water
  const drawBoat = (bx: number, by: number, sc: number, sailA: string, sailB: string, hull: string) => {
    // Reflection
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.beginPath();
    ctx.ellipse(bx, by + 16 * sc, 46 * sc, 7 * sc, 0, 0, Math.PI * 2);
    ctx.fill();
    // Main sail
    ctx.fillStyle = sailA;
    ctx.beginPath();
    ctx.moveTo(bx, by - 78 * sc);
    ctx.lineTo(bx - 42 * sc, by - 10 * sc);
    ctx.lineTo(bx, by - 10 * sc);
    ctx.closePath();
    ctx.fill();
    // Secondary sail
    ctx.fillStyle = sailB;
    ctx.beginPath();
    ctx.moveTo(bx + 4 * sc, by - 64 * sc);
    ctx.lineTo(bx + 36 * sc, by - 10 * sc);
    ctx.lineTo(bx + 4 * sc, by - 10 * sc);
    ctx.closePath();
    ctx.fill();
    // Mast
    ctx.fillStyle = '#FEF3C7';
    ctx.fillRect(bx - 2 * sc, by - 82 * sc, 4 * sc, 76 * sc);
    // Hull
    ctx.fillStyle = hull;
    ctx.beginPath();
    ctx.moveTo(bx - 46 * sc, by - 6 * sc);
    ctx.lineTo(bx + 46 * sc, by - 6 * sc);
    ctx.lineTo(bx + 32 * sc, by + 14 * sc);
    ctx.lineTo(bx - 32 * sc, by + 14 * sc);
    ctx.closePath();
    ctx.fill();
    // Stripe on hull
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(bx - 36 * sc, by - 1 * sc, 72 * sc, 4 * sc);
  };

  drawBoat(size * 0.3, size * 0.8, size / 560, p.accent1, p.accent3, '#7C2D12');
  drawBoat(size * 0.72, size * 0.74, size / 700, '#FFFFFF', p.accent2, '#991B1B');

  // 8. Bottom foreground shore corners with flowers/geometric rocks (makes edge/corner pieces distinct!)
  ctx.fillStyle = p.hillFront;
  ctx.beginPath();
  ctx.moveTo(0, size * 0.84);
  ctx.quadraticCurveTo(size * 0.18, size * 0.86, size * 0.28, size);
  ctx.lineTo(0, size);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#1E293B';
  ctx.beginPath();
  ctx.moveTo(size, size * 0.82);
  ctx.quadraticCurveTo(size * 0.8, size * 0.87, size * 0.7, size);
  ctx.lineTo(size, size);
  ctx.closePath();
  ctx.fill();

  // Bright flowers / lanterns on foreground corners
  const dotColors = [p.accent1, p.accent2, p.accent3, '#FFFFFF'];
  for (let i = 0; i < 9; i += 1) {
    const fx = size * (0.03 + rng() * 0.18);
    const fy = size * (0.89 + rng() * 0.09);
    ctx.fillStyle = dotColors[i % dotColors.length];
    ctx.beginPath();
    ctx.arc(fx, fy, size * 0.011, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 8; i += 1) {
    const fx = size * (0.78 + rng() * 0.19);
    const fy = size * (0.88 + rng() * 0.1);
    ctx.fillStyle = dotColors[(i + 2) % dotColors.length];
    ctx.beginPath();
    ctx.arc(fx, fy, size * 0.01, 0, Math.PI * 2);
    ctx.fill();
  }

  // 9. Distinct geometric mosaic ribbon across border edges (great subtle frame for puzzles)
  const borderW = Math.max(4, size * 0.012);
  const gradFrame = ctx.createLinearGradient(0, 0, size, size);
  gradFrame.addColorStop(0, p.accent3);
  gradFrame.addColorStop(0.5, p.accent1);
  gradFrame.addColorStop(1, p.accent2);
  ctx.strokeStyle = gradFrame;
  ctx.lineWidth = borderW;
  ctx.strokeRect(borderW / 2, borderW / 2, size - borderW, size - borderW);

  // Subtle decorative badge stamp variation per seed (floating diamond motif)
  const extraCount = seededInt(rng, 2, 4);
  for (let i = 0; i < extraCount; i += 1) {
    const gx = size * (0.1 + rng() * 0.8);
    const gy = size * (0.44 + rng() * 0.12);
    const gs = size * 0.012;
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.beginPath();
    ctx.moveTo(gx, gy - gs);
    ctx.lineTo(gx + gs, gy);
    ctx.lineTo(gx, gy + gs);
    ctx.lineTo(gx - gs, gy);
    ctx.closePath();
    ctx.fill();
  }

  return canvas;
}
