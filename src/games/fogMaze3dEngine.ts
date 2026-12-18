import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { AVATAR_OPTIONS } from '../shared/types';
import type { Maze3DActorState } from '../shared/types';
import {
  DIR_E,
  DIR_N,
  DIR_S,
  DIR_W,
  MAZE_MAX_FLAGS,
  MAZE_SIZE,
  MAZE_TOTAL_CELLS,
  MAZE_TRAIL_MAX_AGE,
  MAZE_VISION_RADIUS,
} from './mazeGenerator';
import type { MazeData } from './mazeGenerator';

export const CELL_SIZE = 3.2;
const WALL_HEIGHT = 2.38;
const WALL_THICK = 0.42;
const PILLAR_SIZE = 0.56;
const PILLAR_HEIGHT = 2.54;
const HALF_MAZE_WORLD = (MAZE_SIZE * CELL_SIZE) / 2;

export type Maze3DCameraPreset = 'angled' | 'behind' | 'overhead';

export interface Maze3DRenderSnapshot {
  playerIdx: number;
  facing: number;
  stepCount: number;
  visitedStep: number[];
  flags: number[];
  consumedItems?: number[];
  revealAll?: boolean;
  highlightPath?: number[];
  cameraPreset: Maze3DCameraPreset;
  cameraYaw: number;
}

interface MistPuff {
  sprite: THREE.Sprite;
  baseAngle: number;
  radius: number;
  height: number;
  speed: number;
  phase: number;
  baseScale: number;
}

interface ActorVisual {
  playerId: string;
  name: string;
  avatarId: number;
  group: THREE.Group;
  bodyRoot: THREE.Group;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  torsoGroup: THREE.Group;
  headGroup: THREE.Group;
  shadowMesh: THREE.Mesh;
  nameSprite: THREE.Sprite;
  nameTexture: THREE.CanvasTexture;
  lanternLight: THREE.PointLight | null;
  lanternCoreMat: THREE.MeshStandardMaterial;
  tintedMaterials: THREE.MeshStandardMaterial[];
  curX: number;
  curZ: number;
  targetX: number;
  targetZ: number;
  waypoints: Array<{ x: number; z: number }>;
  queuedCellIdx: number | null;
  curYaw: number;
  targetYaw: number;
  walkPhase: number;
  moveEnergy: number;
  targetOpacity: number;
  curOpacity: number;
  lastCellIdx: number | null;
  stunGroup: THREE.Group;
  stunUntilMs: number;
}

export interface Maze3DEngineCallbacks {
  onCellTap: (cellIdx: number) => void;
  onSwipeStep: (fwd: number, right: number) => void;
}

export interface Maze3DEngineHandle {
  updateLocalState: (next: Maze3DRenderSnapshot) => void;
  updateActors: (actors: Maze3DActorState[], myPlayerId: string) => void;
  getVisibleOpponentIds: () => string[];
  dispose: () => void;
}

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) ?? '') : '';
    const lose = gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
    return /SwiftShader|llvmpipe|Software|Microsoft Basic|Apple Software/i.test(rendererStr);
  } catch {
    return false;
  }
}

export function cellIdxToWorld(cellIdx: number): { x: number; z: number } {
  const r = Math.floor(cellIdx / MAZE_SIZE);
  const c = cellIdx % MAZE_SIZE;
  return {
    x: (c - MAZE_SIZE / 2 + 0.5) * CELL_SIZE,
    z: (r - MAZE_SIZE / 2 + 0.5) * CELL_SIZE,
  };
}

function worldToCellIdx(wx: number, wz: number): number | null {
  const c = Math.floor((wx + HALF_MAZE_WORLD) / CELL_SIZE);
  const r = Math.floor((wz + HALF_MAZE_WORLD) / CELL_SIZE);
  if (r < 0 || r >= MAZE_SIZE || c < 0 || c >= MAZE_SIZE) return null;
  return r * MAZE_SIZE + c;
}

function createFloorTileTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#cfddf0';
  ctx.fillRect(0, 0, 256, 256);

  // Outer carved bevel & dark mortar groove
  ctx.strokeStyle = '#7389ab';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 246, 246);

  ctx.strokeStyle = '#e5eefb';
  ctx.lineWidth = 3;
  ctx.strokeRect(14, 14, 228, 228);

  // Inner runic square frame & corner rivets
  ctx.strokeStyle = 'rgba(72, 118, 168, 0.36)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(38, 38, 180, 180);

  ctx.fillStyle = 'rgba(94, 155, 205, 0.45)';
  for (const [rx, ry] of [
    [38, 38],
    [218, 38],
    [38, 218],
    [218, 218],
  ]) {
    ctx.beginPath();
    ctx.arc(rx, ry, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  for (let i = 0; i < 480; i += 1) {
    const x = ((i * 73) % 240) + 8;
    const y = ((i * 137) % 240) + 8;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.18)' : 'rgba(50,70,104,0.14)';
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

function createWallStoneTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#466796');
  grad.addColorStop(0.11, '#2b4269');
  grad.addColorStop(0.84, '#1d2d4d');
  grad.addColorStop(1, '#121c33');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Stone block courses
  ctx.strokeStyle = 'rgba(8, 14, 28, 0.62)';
  ctx.lineWidth = 4;
  for (const y of [52, 122, 192]) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }

  // Highlight lip under stone joints
  ctx.strokeStyle = 'rgba(180, 210, 255, 0.12)';
  ctx.lineWidth = 2;
  for (const y of [55, 125, 195]) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }

  const joints: Array<[number, number, number]> = [
    [128, 0, 52],
    [64, 52, 122],
    [192, 52, 122],
    [128, 122, 192],
    [76, 192, 256],
    [204, 192, 256],
  ];
  for (const [x, y1, y2] of joints) {
    ctx.strokeStyle = 'rgba(8, 14, 28, 0.58)';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(x, y1);
    ctx.lineTo(x, y2);
    ctx.stroke();
  }

  // Architectural glowing runic crest & amber-cyan cornice band
  ctx.fillStyle = 'rgba(56, 189, 248, 0.42)';
  ctx.fillRect(0, 10, 256, 5);
  ctx.fillStyle = 'rgba(251, 191, 36, 0.28)';
  ctx.fillRect(0, 236, 256, 4);

  for (let i = 0; i < 400; i += 1) {
    const x = (i * 97) % 256;
    const y = (i * 53) % 256;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.07)' : 'rgba(8,14,28,0.16)';
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

function createMistCloudTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, 256, 256);

  // Layer 4 soft off-center radial lobes to look like an organic swirling mist bank
  const lobes: Array<[number, number, number, number]> = [
    [128, 128, 118, 0.52],
    [92, 118, 86, 0.36],
    [164, 134, 84, 0.34],
    [126, 98, 78, 0.3],
  ];
  for (const [cx, cy, rad, alpha] of lobes) {
    const grad = ctx.createRadialGradient(cx, cy, rad * 0.08, cx, cy, rad);
    grad.addColorStop(0, `rgba(18, 33, 66, ${alpha})`);
    grad.addColorStop(0.5, `rgba(11, 22, 46, ${alpha * 0.55})`);
    grad.addColorStop(1, 'rgba(6, 12, 26, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(3, 6, 14, 0.65)');
  grad.addColorStop(0.55, 'rgba(3, 6, 14, 0.3)');
  grad.addColorStop(1, 'rgba(3, 6, 14, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createNameplateTexture(
  name: string,
  avatarId: number,
  isSelf: boolean,
  ringHex: string,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 78;
  const ctx = canvas.getContext('2d')!;
  const avatar = AVATAR_OPTIONS[avatarId] ?? AVATAR_OPTIONS[0];
  const label = isSelf ? `${avatar.emoji} ${name} (Bạn)` : `${avatar.emoji} ${name}`;

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const padX = 12;
  const padY = 12;
  const w = canvas.width - padX * 2;
  const h = canvas.height - padY * 2;

  ctx.beginPath();
  ctx.roundRect(padX, padY, w, h, 16);
  ctx.fillStyle = isSelf ? 'rgba(12, 26, 52, 0.92)' : 'rgba(10, 18, 36, 0.88)';
  ctx.fill();
  ctx.lineWidth = isSelf ? 4 : 2.5;
  ctx.strokeStyle = isSelf ? '#FBBF24' : ringHex;
  ctx.stroke();

  ctx.font = '700 25px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#F8FAFC';
  ctx.fillText(label.slice(0, 18), canvas.width / 2, canvas.height / 2 + 1);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Injects pixel-accurate smooth 2-cell mist/fog falloff directly on the GPU so
 * walls & tiles never pop up/down mechanically and transition smoothly at 60/120fps.
 */
function applyMazeMistShader(
  material: THREE.MeshStandardMaterial,
  sharedUniforms: {
    uPlayerPos: { value: THREE.Vector3 };
    uMazeFogColor: { value: THREE.Vector3 };
    uMazeTime: { value: number };
    uFullReveal: { value: number };
  },
  isWall: boolean,
) {
  material.customProgramCacheKey = () => (isWall ? 'maze-mist-wall-v2' : 'maze-mist-tile-v2');
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uPlayerPos = sharedUniforms.uPlayerPos;
    shader.uniforms.uMazeFogColor = sharedUniforms.uMazeFogColor;
    shader.uniforms.uMazeTime = sharedUniforms.uMazeTime;
    shader.uniforms.uFullReveal = sharedUniforms.uFullReveal;
    shader.uniforms.uIsWall = { value: isWall ? 1.0 : 0.0 };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vMazeWorldPos;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
vec4 mazeWp = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
  mazeWp = instanceMatrix * mazeWp;
#endif
mazeWp = modelMatrix * mazeWp;
vMazeWorldPos = mazeWp.xyz;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec3 uPlayerPos;
uniform vec3 uMazeFogColor;
uniform float uMazeTime;
uniform float uFullReveal;
uniform float uIsWall;
varying vec3 vMazeWorldPos;`,
      )
      .replace(
        '#include <dithering_fragment>',
        `vec2 deltaCells = abs(vMazeWorldPos.xz - uPlayerPos.xz) / ${CELL_SIZE.toFixed(2)};
float chebDist = max(deltaCells.x, deltaCells.y);
float radialDist = length(deltaCells);
float fogMetric = mix(chebDist, radialDist, 0.24);
float mistWave = sin(vMazeWorldPos.x * 0.58 + uMazeTime * 0.85) * cos(vMazeWorldPos.z * 0.58 - uMazeTime * 0.72) * 0.14;
float fogBlend = smoothstep(1.58, 2.52, fogMetric + mistWave) * (1.0 - clamp(uFullReveal, 0.0, 1.0));
gl_FragColor.rgb = mix(gl_FragColor.rgb, uMazeFogColor, fogBlend);
if (uIsWall > 0.5 && fogBlend >= 0.992) {
  discard;
}
#include <dithering_fragment>`,
      );
  };
}

function createExplorerActorVisual(
  playerId: string,
  name: string,
  avatarId: number,
  isSelf: boolean,
  shadowTex: THREE.CanvasTexture,
  castShadow: boolean,
  stunAssets: {
    ringGeo: THREE.TorusGeometry;
    starGeo: THREE.OctahedronGeometry;
    ringMat: THREE.MeshBasicMaterial;
    starMat: THREE.MeshBasicMaterial;
  },
): ActorVisual {
  const avatar = AVATAR_OPTIONS[avatarId] ?? AVATAR_OPTIONS[0];
  const group = new THREE.Group();
  const bodyRoot = new THREE.Group();
  group.add(bodyRoot);

  const jacketMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(avatar.bg),
    roughness: 0.62,
    metalness: 0.12,
    transparent: true,
    opacity: 1,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(avatar.ring),
    roughness: 0.32,
    metalness: 0.45,
    transparent: true,
    opacity: 1,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.8,
    metalness: 0.06,
    transparent: true,
    opacity: 1,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.5,
    metalness: 0.18,
    transparent: true,
    opacity: 1,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xf7cdb0,
    roughness: 0.68,
    metalness: 0.02,
    transparent: true,
    opacity: 1,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    emissive: new THREE.Color(0x0369a1),
    emissiveIntensity: 0.45,
    roughness: 0.16,
    metalness: 0.78,
    transparent: true,
    opacity: 1,
  });
  const packMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.72,
    metalness: 0.16,
    transparent: true,
    opacity: 1,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    roughness: 0.28,
    metalness: 0.85,
    transparent: true,
    opacity: 1,
  });
  const lanternCoreMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: new THREE.Color(isSelf ? 0xfbbf24 : 0x38bdf8),
    emissiveIntensity: isSelf ? 2.1 : 1.2,
    roughness: 0.2,
    metalness: 0.1,
    transparent: true,
    opacity: 1,
  });

  const tintedMaterials = [
    jacketMat,
    trimMat,
    pantsMat,
    bootMat,
    skinMat,
    visorMat,
    packMat,
    brassMat,
    lanternCoreMat,
  ];

  const buildLeg = (xOffset: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(xOffset, 0.68, 0);

    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.46, 0.24), pantsMat);
    thigh.position.y = -0.23;
    thigh.castShadow = castShadow;
    pivot.add(thigh);

    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.31), bootMat);
    boot.position.set(0, -0.57, 0.03);
    boot.castShadow = castShadow;
    pivot.add(boot);

    return pivot;
  };
  const leftLegPivot = buildLeg(-0.15);
  const rightLegPivot = buildLeg(0.15);
  bodyRoot.add(leftLegPivot, rightLegPivot);

  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 1.02, 0);
  bodyRoot.add(torsoGroup);

  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.62, 0.32), jacketMat);
  chest.castShadow = castShadow;
  torsoGroup.add(chest);

  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.1, 0.34), bootMat);
  belt.position.y = -0.22;
  torsoGroup.add(belt);

  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.05), brassMat);
  buckle.position.set(0, -0.22, 0.17);
  torsoGroup.add(buckle);

  const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.46, 0.2), packMat);
  backpack.position.set(0, 0.04, -0.24);
  backpack.castShadow = castShadow;
  torsoGroup.add(backpack);

  const packStrap = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.08, 0.22), trimMat);
  packStrap.position.set(0, 0.16, -0.24);
  torsoGroup.add(packStrap);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.56, 0);
  bodyRoot.add(headGroup);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), skinMat);
  head.castShadow = castShadow;
  headGroup.add(head);

  const helmet = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.22, 0.46), trimMat);
  helmet.position.set(0, 0.16, 0);
  helmet.castShadow = castShadow;
  headGroup.add(helmet);

  const brim = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 0.16), trimMat);
  brim.position.set(0, 0.08, 0.26);
  headGroup.add(brim);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.05), visorMat);
  visor.position.set(0, 0.02, 0.21);
  headGroup.add(visor);

  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.37, 1.24, 0);
  const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.54, 0.2), jacketMat);
  leftArm.position.y = -0.22;
  leftArm.castShadow = castShadow;
  leftArmPivot.add(leftArm);
  const leftHand = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.14, 0.16), skinMat);
  leftHand.position.y = -0.5;
  leftArmPivot.add(leftHand);
  bodyRoot.add(leftArmPivot);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.37, 1.24, 0);
  const rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.54, 0.2), jacketMat);
  rightArm.position.y = -0.22;
  rightArm.castShadow = castShadow;
  rightArmPivot.add(rightArm);
  const rightHand = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.14, 0.16), skinMat);
  rightHand.position.y = -0.5;
  rightArmPivot.add(rightHand);

  const lanternGroup = new THREE.Group();
  lanternGroup.position.set(0, -0.52, 0.22);
  const lanternCap = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.11, 6), brassMat);
  lanternCap.position.y = 0.14;
  const lanternCore = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.18, 8), lanternCoreMat);
  const lanternBase = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.06, 6), brassMat);
  lanternBase.position.y = -0.11;
  lanternGroup.add(lanternCap, lanternCore, lanternBase);
  rightArmPivot.add(lanternGroup);
  bodyRoot.add(rightArmPivot);

  let lanternLight: THREE.PointLight | null = null;
  if (isSelf) {
    lanternLight = new THREE.PointLight(0xffbe55, 6.2, 15.5, 1.45);
    lanternLight.position.set(0.36, 1.5, 0.42);
    bodyRoot.add(lanternLight);
  }

  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.72,
  });
  const shadowMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.15), shadowMat);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.085;
  group.add(shadowMesh);

  if (isSelf) {
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ringMesh = new THREE.Mesh(new THREE.RingGeometry(0.48, 0.6, 28), ringMat);
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.y = 0.092;
    group.add(ringMesh);
  }

  const nameTexture = createNameplateTexture(name, avatarId, isSelf, avatar.ring);
  const spriteMat = new THREE.SpriteMaterial({
    map: nameTexture,
    transparent: true,
    depthTest: false,
  });
  const nameSprite = new THREE.Sprite(spriteMat);
  nameSprite.position.set(0, 2.38, 0);
  nameSprite.scale.set(2.15, 0.52, 1);
  nameSprite.renderOrder = 10;
  group.add(nameSprite);

  const stunGroup = new THREE.Group();
  stunGroup.position.set(0, 2.02, 0);
  const stunRing = new THREE.Mesh(stunAssets.ringGeo, stunAssets.ringMat);
  stunRing.rotation.x = Math.PI / 2;
  stunGroup.add(stunRing);
  for (let sIdx = 0; sIdx < 3; sIdx += 1) {
    const angle = (sIdx / 3) * Math.PI * 2;
    const star = new THREE.Mesh(stunAssets.starGeo, stunAssets.starMat);
    star.position.set(Math.cos(angle) * 0.42, 0.05, Math.sin(angle) * 0.42);
    stunGroup.add(star);
  }
  stunGroup.visible = false;
  group.add(stunGroup);

  return {
    playerId,
    name,
    avatarId,
    group,
    bodyRoot,
    leftLegPivot,
    rightLegPivot,
    leftArmPivot,
    rightArmPivot,
    torsoGroup,
    headGroup,
    shadowMesh,
    nameSprite,
    nameTexture,
    lanternLight,
    lanternCoreMat,
    tintedMaterials,
    curX: 0,
    curZ: 0,
    targetX: 0,
    targetZ: 0,
    waypoints: [],
    queuedCellIdx: null,
    curYaw: 0,
    targetYaw: 0,
    walkPhase: 0,
    moveEnergy: 0,
    targetOpacity: 1,
    curOpacity: 1,
    lastCellIdx: null,
    stunGroup,
    stunUntilMs: 0,
  };
}

function shortestAngleDiff(from: number, to: number): number {
  let diff = (to - from) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

export function mountMaze3DEngine(
  container: HTMLElement,
  maze: MazeData,
  initialSnapshot: Maze3DRenderSnapshot,
  myPlayerId: string,
  myName: string,
  myAvatarId: number,
  callbacks: Maze3DEngineCallbacks,
): Maze3DEngineHandle {
  const isSoftwareGl = detectSoftwareWebGL();
  const width = Math.max(300, container.clientWidth);
  const height = Math.max(300, container.clientHeight);

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.touchAction = 'none';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const fogHex = 0x060c1a;
  const fogColor = new THREE.Color(fogHex);
  scene.background = fogColor;
  scene.fog = new THREE.FogExp2(fogHex, 0.042);

  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  pmremGenerator.dispose();

  const camera = new THREE.PerspectiveCamera(48, width / height, 0.25, 110);

  const hemiLight = new THREE.HemisphereLight(0x9ec5ff, 0x101c36, 0.78);
  scene.add(hemiLight);

  const dirLight = new THREE.DirectionalLight(0xffe6bd, 1.42);
  dirLight.castShadow = !isSoftwareGl;
  dirLight.shadow.mapSize.set(1024, 1024);
  dirLight.shadow.camera.near = 2;
  dirLight.shadow.camera.far = 42;
  const shadowHalf = 13;
  dirLight.shadow.camera.left = -shadowHalf;
  dirLight.shadow.camera.right = shadowHalf;
  dirLight.shadow.camera.top = shadowHalf;
  dirLight.shadow.camera.bottom = -shadowHalf;
  dirLight.shadow.bias = -0.0008;
  scene.add(dirLight);
  scene.add(dirLight.target);

  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const floorTex = createFloorTileTexture(maxAniso);
  const wallTex = createWallStoneTexture(maxAniso);
  const shadowTex = createContactShadowTexture();
  const mistTex = createMistCloudTexture();

  // Shared GPU Mist Uniforms (smooth sRGB #060c1a = 0.0235, 0.0471, 0.1020)
  const sharedMistUniforms = {
    uPlayerPos: { value: new THREE.Vector3() },
    uMazeFogColor: { value: new THREE.Vector3(0.0235, 0.0471, 0.102) },
    uMazeTime: { value: 0 },
    uFullReveal: { value: 0 },
  };

  // Base ground plane
  const groundGeo = new THREE.PlaneGeometry(MAZE_SIZE * CELL_SIZE + 34, MAZE_SIZE * CELL_SIZE + 34);
  const groundMat = new THREE.MeshStandardMaterial({
    color: fogHex,
    roughness: 0.96,
    metalness: 0.04,
  });
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.rotation.x = -Math.PI / 2;
  groundMesh.position.y = -0.03;
  groundMesh.receiveShadow = true;
  scene.add(groundMesh);

  // 1. Floor Tiles (InstancedMesh, static geometry + GPU mist shader + dirty-only color upload)
  const tileGeo = new THREE.BoxGeometry(CELL_SIZE * 0.95, 0.14, CELL_SIZE * 0.95);
  const tileMat = new THREE.MeshStandardMaterial({
    map: floorTex,
    roughness: 0.72,
    metalness: 0.14,
  });
  applyMazeMistShader(tileMat, sharedMistUniforms, false);

  const tileMesh = new THREE.InstancedMesh(tileGeo, tileMat, MAZE_TOTAL_CELLS);
  tileMesh.receiveShadow = true;
  tileMesh.frustumCulled = false;

  const dummyObj = new THREE.Object3D();
  const tempColor = new THREE.Color();
  for (let idx = 0; idx < MAZE_TOTAL_CELLS; idx += 1) {
    const pos = cellIdxToWorld(idx);
    dummyObj.position.set(pos.x, 0, pos.z);
    dummyObj.scale.set(1, 1, 1);
    dummyObj.updateMatrix();
    tileMesh.setMatrixAt(idx, dummyObj.matrix);
    tileMesh.setColorAt(idx, tempColor.setHex(0x233c69));
  }
  tileMesh.instanceMatrix.needsUpdate = true;
  if (tileMesh.instanceColor) tileMesh.instanceColor.needsUpdate = true;
  tileMesh.computeBoundingSphere();
  scene.add(tileMesh);

  // 2. Breadcrumb Trail Crystals (InstancedMesh, updated only on step change)
  const crumbGeo = new THREE.CylinderGeometry(0.28, 0.38, 0.09, 14);
  const crumbMat = new THREE.MeshStandardMaterial({
    color: 0x2dd4bf,
    emissive: new THREE.Color(0x14b8a6),
    emissiveIntensity: 1.05,
    roughness: 0.26,
    metalness: 0.25,
  });
  const crumbMesh = new THREE.InstancedMesh(crumbGeo, crumbMat, MAZE_TOTAL_CELLS);
  crumbMesh.frustumCulled = false;
  scene.add(crumbMesh);

  // 3. Static Architectural Maze Walls + Corner Pillars (GPU Mist Shader handles smooth fog fade!)
  const hWallPositions: Array<{ x: number; z: number }> = [];
  const vWallPositions: Array<{ x: number; z: number }> = [];
  const cornerHasWall = new Uint8Array((MAZE_SIZE + 1) * (MAZE_SIZE + 1));

  for (let r = 0; r <= MAZE_SIZE; r += 1) {
    for (let c = 0; c < MAZE_SIZE; c += 1) {
      let closed = false;
      if (r === 0) closed = (maze.openMask[c] & DIR_N) === 0;
      else if (r === MAZE_SIZE) closed = (maze.openMask[(MAZE_SIZE - 1) * MAZE_SIZE + c] & DIR_S) === 0;
      else closed = (maze.openMask[(r - 1) * MAZE_SIZE + c] & DIR_S) === 0;
      if (!closed) continue;
      hWallPositions.push({
        x: (c - MAZE_SIZE / 2 + 0.5) * CELL_SIZE,
        z: (r - MAZE_SIZE / 2) * CELL_SIZE,
      });
      cornerHasWall[r * (MAZE_SIZE + 1) + c] = 1;
      cornerHasWall[r * (MAZE_SIZE + 1) + c + 1] = 1;
    }
  }

  for (let r = 0; r < MAZE_SIZE; r += 1) {
    for (let c = 0; c <= MAZE_SIZE; c += 1) {
      let closed = false;
      if (c === 0) closed = (maze.openMask[r * MAZE_SIZE] & DIR_W) === 0;
      else if (c === MAZE_SIZE) closed = (maze.openMask[r * MAZE_SIZE + (MAZE_SIZE - 1)] & DIR_E) === 0;
      else closed = (maze.openMask[r * MAZE_SIZE + (c - 1)] & DIR_E) === 0;
      if (!closed) continue;
      vWallPositions.push({
        x: (c - MAZE_SIZE / 2) * CELL_SIZE,
        z: (r - MAZE_SIZE / 2 + 0.5) * CELL_SIZE,
      });
      cornerHasWall[r * (MAZE_SIZE + 1) + c] = 1;
      cornerHasWall[(r + 1) * (MAZE_SIZE + 1) + c] = 1;
    }
  }

  const pillarPositions: Array<{ x: number; z: number }> = [];
  for (let r = 0; r <= MAZE_SIZE; r += 1) {
    for (let c = 0; c <= MAZE_SIZE; c += 1) {
      if (cornerHasWall[r * (MAZE_SIZE + 1) + c]) {
        pillarPositions.push({
          x: (c - MAZE_SIZE / 2) * CELL_SIZE,
          z: (r - MAZE_SIZE / 2) * CELL_SIZE,
        });
      }
    }
  }

  const wallMat = new THREE.MeshStandardMaterial({
    map: wallTex,
    roughness: 0.62,
    metalness: 0.24,
  });
  applyMazeMistShader(wallMat, sharedMistUniforms, true);

  const hWallGeo = new THREE.BoxGeometry(CELL_SIZE + WALL_THICK * 0.5, WALL_HEIGHT, WALL_THICK);
  const vWallGeo = new THREE.BoxGeometry(WALL_THICK, WALL_HEIGHT, CELL_SIZE + WALL_THICK * 0.5);
  const pillarGeo = new THREE.BoxGeometry(PILLAR_SIZE, PILLAR_HEIGHT, PILLAR_SIZE);

  const hWallMesh = new THREE.InstancedMesh(hWallGeo, wallMat, Math.max(1, hWallPositions.length));
  hWallMesh.castShadow = !isSoftwareGl;
  hWallMesh.receiveShadow = true;
  hWallMesh.frustumCulled = false;
  hWallPositions.forEach((p, i) => {
    dummyObj.position.set(p.x, WALL_HEIGHT / 2 + 0.05, p.z);
    dummyObj.scale.set(1, 1, 1);
    dummyObj.updateMatrix();
    hWallMesh.setMatrixAt(i, dummyObj.matrix);
  });
  hWallMesh.instanceMatrix.needsUpdate = true;

  const vWallMesh = new THREE.InstancedMesh(vWallGeo, wallMat, Math.max(1, vWallPositions.length));
  vWallMesh.castShadow = !isSoftwareGl;
  vWallMesh.receiveShadow = true;
  vWallMesh.frustumCulled = false;
  vWallPositions.forEach((p, i) => {
    dummyObj.position.set(p.x, WALL_HEIGHT / 2 + 0.05, p.z);
    dummyObj.scale.set(1, 1, 1);
    dummyObj.updateMatrix();
    vWallMesh.setMatrixAt(i, dummyObj.matrix);
  });
  vWallMesh.instanceMatrix.needsUpdate = true;

  const pillarMesh = new THREE.InstancedMesh(pillarGeo, wallMat, Math.max(1, pillarPositions.length));
  pillarMesh.castShadow = !isSoftwareGl;
  pillarMesh.receiveShadow = true;
  pillarMesh.frustumCulled = false;
  pillarPositions.forEach((p, i) => {
    dummyObj.position.set(p.x, PILLAR_HEIGHT / 2 + 0.05, p.z);
    dummyObj.scale.set(1, 1, 1);
    dummyObj.updateMatrix();
    pillarMesh.setMatrixAt(i, dummyObj.matrix);
  });
  pillarMesh.instanceMatrix.needsUpdate = true;

  scene.add(hWallMesh, vWallMesh, pillarMesh);

  // 4. Drifting 3D Volumetric Mist Ring surrounding the 2-cell vision boundary
  const mistGroup = new THREE.Group();
  const mistPuffs: MistPuff[] = [];
  const mistMaterials: THREE.SpriteMaterial[] = [];
  const mistCount = 34;

  for (let i = 0; i < mistCount; i += 1) {
    const mat = new THREE.SpriteMaterial({
      map: mistTex,
      transparent: true,
      opacity: 0.44 + (i % 3) * 0.08,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    const angle = (i / mistCount) * Math.PI * 2;
    const radius = 7.4 + (i % 4) * 1.15;
    const baseScale = 5.4 + (i % 3) * 1.4;
    sprite.scale.set(baseScale, baseScale * 0.65, 1);
    mistGroup.add(sprite);
    mistMaterials.push(mat);
    mistPuffs.push({
      sprite,
      baseAngle: angle,
      radius,
      height: 1.15 + (i % 4) * 0.42,
      speed: (i % 2 === 0 ? 1 : -1) * (0.045 + (i % 5) * 0.012),
      phase: i * 1.37,
      baseScale,
    });
  }
  scene.add(mistGroup);

  // 5. Exit Portal 3D Landmark (Stepped shrine + crystal + beam)
  const exitPos = cellIdxToWorld(maze.exitIdx);
  const exitGroup = new THREE.Group();
  exitGroup.position.set(exitPos.x, 0.08, exitPos.z);

  const portalRingMat = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    emissive: new THREE.Color(0x16a34a),
    emissiveIntensity: 1.7,
    roughness: 0.2,
    metalness: 0.6,
  });
  const portalRing = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.11, 12, 32), portalRingMat);
  portalRing.rotation.x = Math.PI / 2;
  portalRing.position.y = 0.14;

  const portalPedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.75, 0.92, 0.22, 18),
    portalRingMat,
  );
  portalPedestal.position.y = 0.08;

  const portalGemMat = new THREE.MeshStandardMaterial({
    color: 0x86efac,
    emissive: new THREE.Color(0x22c55e),
    emissiveIntensity: 2.1,
    roughness: 0.12,
    metalness: 0.35,
  });
  const portalGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.48, 0), portalGemMat);
  portalGem.position.y = 1.35;

  const portalBeamMat = new THREE.MeshBasicMaterial({
    color: 0x4ade80,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const portalBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.88, 5.4, 18, 1, true),
    portalBeamMat,
  );
  portalBeam.position.y = 2.7;

  const exitLight = new THREE.PointLight(0x22c55e, 3.8, 11, 1.5);
  exitLight.position.y = 1.4;
  exitGroup.add(portalPedestal, portalRing, portalGem, portalBeam, exitLight);
  scene.add(exitGroup);

  // 6. Flags (MAX 3, visible through fog)
  const flagGroups: THREE.Group[] = [];
  const flagPoleMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.3,
    metalness: 0.75,
  });
  const flagPennantMat = new THREE.MeshStandardMaterial({
    color: 0xf43f8e,
    emissive: new THREE.Color(0xbe123c),
    emissiveIntensity: 1.25,
    roughness: 0.38,
    metalness: 0.15,
    side: THREE.DoubleSide,
  });
  const flagBaseMat = new THREE.MeshStandardMaterial({
    color: 0xf43f8e,
    emissive: new THREE.Color(0x9d174d),
    emissiveIntensity: 0.85,
    roughness: 0.35,
    metalness: 0.3,
  });

  const flagShape = new THREE.Shape();
  flagShape.moveTo(0, 0);
  flagShape.lineTo(0.88, -0.22);
  flagShape.lineTo(0, -0.48);
  flagShape.closePath();
  const flagBannerGeo = new THREE.ShapeGeometry(flagShape);
  const flagPoleGeo = new THREE.CylinderGeometry(0.055, 0.065, 2.08, 8);
  const flagBaseGeo = new THREE.CylinderGeometry(0.45, 0.56, 0.14, 16);
  const flagTipGeo = new THREE.SphereGeometry(0.11, 10, 10);

  for (let i = 0; i < MAZE_MAX_FLAGS; i += 1) {
    const fg = new THREE.Group();
    const base = new THREE.Mesh(flagBaseGeo, flagBaseMat);
    base.position.y = 0.14;
    const pole = new THREE.Mesh(flagPoleGeo, flagPoleMat);
    pole.position.set(0, 1.12, 0);
    const banner = new THREE.Mesh(flagBannerGeo, flagPennantMat);
    banner.position.set(0.04, 2.08, 0);
    const tip = new THREE.Mesh(flagTipGeo, flagPennantMat);
    tip.position.set(0, 2.2, 0);
    fg.add(base, pole, banner, tip);
    fg.visible = false;
    scene.add(fg);
    flagGroups.push(fg);
  }

  // 6b. Wormhole Portals (3 pairs across map)
  const whOuterRingGeo = new THREE.TorusGeometry(0.84, 0.1, 10, 28);
  const whCoreGeo = new THREE.CircleGeometry(0.74, 24);
  const whOrbGeo = new THREE.OctahedronGeometry(0.24, 0);
  const whCoreMat = new THREE.MeshBasicMaterial({
    color: 0x050214,
    transparent: true,
    opacity: 0.92,
  });

  const wormholeVisuals = maze.wormholes.map((wh) => {
    const pos = cellIdxToWorld(wh.cellIdx);
    const group = new THREE.Group();
    group.position.set(pos.x, 0.09, pos.z);

    const ringMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(wh.colorHex),
      emissive: new THREE.Color(wh.colorHex),
      emissiveIntensity: 1.85,
      roughness: 0.2,
      metalness: 0.55,
      transparent: true,
      opacity: 1,
    });

    const ring = new THREE.Mesh(whOuterRingGeo, ringMat);
    ring.rotation.x = Math.PI / 2;

    const core = new THREE.Mesh(whCoreGeo, whCoreMat);
    core.rotation.x = -Math.PI / 2;
    core.position.y = 0.02;

    const orb = new THREE.Mesh(whOrbGeo, ringMat);
    orb.position.y = 0.72;

    group.add(ring, core, orb);
    group.visible = false;
    scene.add(group);

    return {
      cellIdx: wh.cellIdx,
      r: Math.floor(wh.cellIdx / MAZE_SIZE),
      c: wh.cellIdx % MAZE_SIZE,
      group,
      ring,
      orb,
      ringMat,
    };
  });

  // 6c. Item Pickups ([D] Path Reveal 5s & [G] Light Reveal 15s)
  const itemPedestalGeo = new THREE.CylinderGeometry(0.38, 0.48, 0.14, 14);
  const itemCrystalGeo = new THREE.OctahedronGeometry(0.32, 0);
  const itemHaloGeo = new THREE.TorusGeometry(0.46, 0.045, 8, 24);
  const itemPedestalMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.4,
    metalness: 0.55,
  });

  const itemVisuals = maze.items.map((item) => {
    const pos = cellIdxToWorld(item.cellIdx);
    const color =
      item.kind === 'path_reveal'
        ? 0xfbbf24
        : item.kind === 'light_reveal'
          ? 0x38bdf8
          : 0xe879f9;
    const group = new THREE.Group();
    group.position.set(pos.x, 0.08, pos.z);

    const mat = new THREE.MeshStandardMaterial({
      color,
      emissive: new THREE.Color(color),
      emissiveIntensity: 1.9,
      roughness: 0.16,
      metalness: 0.45,
      transparent: true,
      opacity: 1,
    });

    const pedestal = new THREE.Mesh(itemPedestalGeo, itemPedestalMat);
    pedestal.position.y = 0.07;

    const crystal = new THREE.Mesh(itemCrystalGeo, mat);
    crystal.position.y = 0.72;

    const halo = new THREE.Mesh(itemHaloGeo, mat);
    halo.position.y = 0.72;
    halo.rotation.x = Math.PI / 3;

    group.add(pedestal, crystal, halo);
    group.visible = false;
    scene.add(group);

    return {
      cellIdx: item.cellIdx,
      r: Math.floor(item.cellIdx / MAZE_SIZE),
      c: item.cellIdx % MAZE_SIZE,
      group,
      crystal,
      halo,
      mat,
    };
  });

  // 6d. Shortest-path golden beacons (shown for 5s when [D] item is active)
  const pathBeaconGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.08, 4);
  const pathBeaconMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: new THREE.Color(0x22c55e),
    emissiveIntensity: 1.8,
    roughness: 0.22,
    metalness: 0.35,
  });
  const pathBeaconMesh = new THREE.InstancedMesh(pathBeaconGeo, pathBeaconMat, MAZE_TOTAL_CELLS);
  pathBeaconMesh.frustumCulled = false;
  pathBeaconMesh.visible = false;
  scene.add(pathBeaconMesh);

  // 7. Self + Opponent 3D Explorer Humanoids
  const stunRingGeo = new THREE.TorusGeometry(0.4, 0.032, 6, 20);
  const stunStarGeo = new THREE.OctahedronGeometry(0.085, 0);
  const stunRingMat = new THREE.MeshBasicMaterial({
    color: 0xe879f9,
    transparent: true,
    opacity: 0.92,
  });
  const stunStarMat = new THREE.MeshBasicMaterial({
    color: 0xfacc15,
  });
  const stunAssets = {
    ringGeo: stunRingGeo,
    starGeo: stunStarGeo,
    ringMat: stunRingMat,
    starMat: stunStarMat,
  };

  const actorsMap = new Map<string, ActorVisual>();

  const ensureActor = (
    playerId: string,
    name: string,
    avatarId: number,
    isSelf: boolean,
    cellIdx: number,
    facing: number,
  ): ActorVisual => {
    let av = actorsMap.get(playerId);
    if (!av) {
      av = createExplorerActorVisual(
        playerId,
        name,
        avatarId,
        isSelf,
        shadowTex,
        !isSoftwareGl,
        stunAssets,
      );
      const pos = cellIdxToWorld(cellIdx);
      av.curX = pos.x;
      av.curZ = pos.z;
      av.targetX = pos.x;
      av.targetZ = pos.z;
      av.waypoints = [];
      av.queuedCellIdx = cellIdx;
      av.curYaw = facing;
      av.targetYaw = facing;
      av.lastCellIdx = cellIdx;
      av.group.position.set(pos.x, 0, pos.z);
      av.bodyRoot.rotation.y = facing;
      scene.add(av.group);
      actorsMap.set(playerId, av);
    }
    return av;
  };

  let localSnap: Maze3DRenderSnapshot = {
    ...initialSnapshot,
    visitedStep: initialSnapshot.visitedStep.slice(),
    flags: initialSnapshot.flags.slice(),
  };

  const selfVisual = ensureActor(
    myPlayerId || 'self',
    myName || 'Bạn',
    myAvatarId,
    true,
    localSnap.playerIdx,
    localSnap.facing,
  );

  // Pre-allocated colors (zero GC inside frame loop / tile sync)
  const colNormalTile = new THREE.Color(0x284373);
  const colTrailTile = new THREE.Color(0x1f5970);
  const colFlagTile = new THREE.Color(0x882458);
  const colExitTile = new THREE.Color(0x1e6b48);
  const colWorking = new THREE.Color();

  let tilesNeedUpload = true;

  const syncTilesAndCrumbs = () => {
    const flagSet = new Set(localSnap.flags);
    for (let idx = 0; idx < MAZE_TOTAL_CELLS; idx += 1) {
      const visitStep = localSnap.visitedStep[idx];
      const age = visitStep >= 0 ? localSnap.stepCount - visitStep : Infinity;
      const hasTrail = age >= 0 && age <= MAZE_TRAIL_MAX_AGE;

      if (idx === maze.exitIdx) {
        colWorking.copy(colExitTile);
      } else if (hasTrail) {
        const t = Math.max(0.18, 1 - age / MAZE_TRAIL_MAX_AGE);
        colWorking.copy(colNormalTile).lerp(colTrailTile, t * 0.72);
      } else {
        colWorking.copy(colNormalTile);
      }

      if (flagSet.has(idx)) {
        colWorking.lerp(colFlagTile, 0.58);
      }
      tileMesh.setColorAt(idx, colWorking);

      if (hasTrail && idx !== localSnap.playerIdx) {
        const t = Math.max(0.1, 1 - age / MAZE_TRAIL_MAX_AGE);
        const wpos = cellIdxToWorld(idx);
        const s = 0.45 + t * 0.65;
        dummyObj.position.set(wpos.x, 0.08, wpos.z);
        dummyObj.scale.set(s, 0.7 + t * 0.6, s);
        dummyObj.updateMatrix();
        crumbMesh.setMatrixAt(idx, dummyObj.matrix);
      } else {
        dummyObj.position.set(0, -5, 0);
        dummyObj.scale.set(0, 0, 0);
        dummyObj.updateMatrix();
        crumbMesh.setMatrixAt(idx, dummyObj.matrix);
      }
    }
    if (tileMesh.instanceColor) tileMesh.instanceColor.needsUpdate = true;
    crumbMesh.instanceMatrix.needsUpdate = true;

    const pathCells = localSnap.highlightPath ?? [];
    if (pathCells.length > 0) {
      const pathSet = new Set(pathCells);
      for (let idx = 0; idx < MAZE_TOTAL_CELLS; idx += 1) {
        if (pathSet.has(idx)) {
          const wpos = cellIdxToWorld(idx);
          dummyObj.position.set(wpos.x, 0.11, wpos.z);
          dummyObj.scale.set(1, 1, 1);
          dummyObj.updateMatrix();
          pathBeaconMesh.setMatrixAt(idx, dummyObj.matrix);
        } else {
          dummyObj.position.set(0, -5, 0);
          dummyObj.scale.set(0, 0, 0);
          dummyObj.updateMatrix();
          pathBeaconMesh.setMatrixAt(idx, dummyObj.matrix);
        }
      }
      pathBeaconMesh.instanceMatrix.needsUpdate = true;
      pathBeaconMesh.visible = true;
    } else {
      pathBeaconMesh.visible = false;
    }

    tilesNeedUpload = false;
  };

  // Steady Third-Person Camera state
  let currentCamYaw = localSnap.cameraYaw;
  let targetCamYaw = localSnap.cameraYaw;
  let currentZoom = 1;
  let targetZoom = 1;

  const camLookAt = new THREE.Vector3(selfVisual.curX, 0.85, selfVisual.curZ);
  const desiredCamPos = new THREE.Vector3();
  const desiredLookAt = new THREE.Vector3();

  // Floor raycasting & swipe gestures
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  const floorHit = new THREE.Vector3();
  const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.07);

  let pointerDown = false;
  let downX = 0;
  let downY = 0;
  let activePointerId: number | null = null;
  const canvasEl = renderer.domElement;

  const onPointerDown = (e: PointerEvent) => {
    if (e.button === 2) return;
    activePointerId = e.pointerId;
    pointerDown = true;
    downX = e.clientX;
    downY = e.clientY;
    try {
      canvasEl.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  };

  const onPointerUp = (e: PointerEvent) => {
    if (!pointerDown || e.pointerId !== activePointerId) return;
    pointerDown = false;
    activePointerId = null;
    try {
      canvasEl.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }

    const dx = e.clientX - downX;
    const dy = e.clientY - downY;
    const dist = Math.hypot(dx, dy);

    if (dist <= 12) {
      const rect = canvasEl.getBoundingClientRect();
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      if (raycaster.ray.intersectPlane(floorPlane, floorHit)) {
        const tappedCell = worldToCellIdx(floorHit.x, floorHit.z);
        if (tappedCell !== null) {
          callbacks.onCellTap(tappedCell);
        }
      }
      return;
    }

    if (dist >= 28) {
      if (Math.abs(dx) >= Math.abs(dy)) {
        callbacks.onSwipeStep(0, dx > 0 ? 1 : -1);
      } else {
        callbacks.onSwipeStep(dy < 0 ? 1 : -1, 0);
      }
    }
  };

  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    targetZoom = Math.min(1.35, Math.max(0.75, targetZoom + e.deltaY * 0.0007));
  };

  canvasEl.addEventListener('pointerdown', onPointerDown);
  canvasEl.addEventListener('pointerup', onPointerUp);
  canvasEl.addEventListener('pointercancel', onPointerUp);
  canvasEl.addEventListener('wheel', onWheel, { passive: false });

  const handleResize = () => {
    const w = Math.max(280, container.clientWidth);
    const h = Math.max(280, container.clientHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };
  const resizeObserver = new ResizeObserver(handleResize);
  resizeObserver.observe(container);

  let disposed = false;
  let rafId = 0;
  let swTimerId: ReturnType<typeof setTimeout> | null = null;
  let lastTime = performance.now();

  const afterDraw = (cb: () => void) => {
    if (disposed) return;
    if (!isSoftwareGl) {
      rafId = requestAnimationFrame(cb);
      return;
    }
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const sync = typeof gl.fenceSync === 'function' ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    if (!sync) {
      swTimerId = setTimeout(() => {
        if (!disposed) cb();
      }, 80);
      return;
    }
    gl.flush();
    const wait = () => {
      if (disposed) {
        gl.deleteSync(sync);
        return;
      }
      const status = gl.clientWaitSync(sync, 0, 0);
      if (status === gl.CONDITION_SATISFIED || status === gl.ALREADY_SIGNALED) {
        gl.deleteSync(sync);
        swTimerId = setTimeout(() => {
          if (!disposed) cb();
        }, 80);
      } else {
        swTimerId = setTimeout(wait, 16);
      }
    };
    swTimerId = setTimeout(wait, 16);
  };

  const cellOccupancy = new Map<number, string[]>();

  const updateActorsPositionsTarget = () => {
    cellOccupancy.clear();
    for (const av of actorsMap.values()) {
      if (av.lastCellIdx === null) continue;
      const list = cellOccupancy.get(av.lastCellIdx);
      if (list) list.push(av.playerId);
      else cellOccupancy.set(av.lastCellIdx, [av.playerId]);
    }

    for (const av of actorsMap.values()) {
      if (av.lastCellIdx === null) continue;
      const base = cellIdxToWorld(av.lastCellIdx);
      const occupants = cellOccupancy.get(av.lastCellIdx);
      let nextX = base.x;
      let nextZ = base.z;
      if (occupants && occupants.length > 1) {
        const idx = occupants.indexOf(av.playerId);
        const angle = (idx / occupants.length) * Math.PI * 2 + 0.35;
        const rad = av.playerId === selfVisual.playerId ? 0.42 : 0.62;
        nextX = base.x + Math.cos(angle) * rad;
        nextZ = base.z + Math.sin(angle) * rad;
      }

      const cellChanged = av.queuedCellIdx !== av.lastCellIdx;
      av.targetX = nextX;
      av.targetZ = nextZ;

      if (cellChanged) {
        av.queuedCellIdx = av.lastCellIdx;
        if (Math.hypot(nextX - av.curX, nextZ - av.curZ) > 0.02) {
          if (av.waypoints.length >= 4) {
            av.waypoints.splice(0, av.waypoints.length - 2);
          }
          av.waypoints.push({ x: nextX, z: nextZ });
        }
      } else if (av.waypoints.length > 0) {
        const lastWp = av.waypoints[av.waypoints.length - 1];
        lastWp.x = nextX;
        lastWp.z = nextZ;
      } else if (Math.hypot(nextX - av.curX, nextZ - av.curZ) > 0.04) {
        av.waypoints.push({ x: nextX, z: nextZ });
      }
    }
  };

  const renderTick = () => {
    if (disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    const elapsedSec = now * 0.001;

    if (tilesNeedUpload) {
      syncTilesAndCrumbs();
    }

    const pr = Math.floor(localSnap.playerIdx / MAZE_SIZE);
    const pc = localSnap.playerIdx % MAZE_SIZE;

    // 1. Exit Portal, Flags, Wormholes & Items
    const targetReveal = localSnap.revealAll ? 1.0 : 0.0;
    sharedMistUniforms.uFullReveal.value +=
      (targetReveal - sharedMistUniforms.uFullReveal.value) * Math.min(1, dt * 8);
    const fullRevealAmt = sharedMistUniforms.uFullReveal.value;

    const exitR = Math.floor(maze.exitIdx / MAZE_SIZE);
    const exitC = maze.exitIdx % MAZE_SIZE;
    const exitCheb = Math.max(Math.abs(exitR - pr), Math.abs(exitC - pc));
    const exitVisible = exitCheb <= MAZE_VISION_RADIUS || fullRevealAmt > 0.2;
    portalGem.rotation.y = elapsedSec * 1.8;
    portalGem.position.y = 1.32 + Math.sin(elapsedSec * 2.5) * 0.14;
    portalBeamMat.opacity = exitVisible ? 0.3 : 0.09;
    portalBeam.scale.set(exitVisible ? 1 : 0.55, exitVisible ? 1 : 0.6, exitVisible ? 1 : 0.55);
    exitLight.intensity = exitVisible ? 3.8 : 1.1;

    for (let i = 0; i < MAZE_MAX_FLAGS; i += 1) {
      const fg = flagGroups[i];
      const fIdx = localSnap.flags[i];
      if (fIdx !== undefined) {
        const fPos = cellIdxToWorld(fIdx);
        fg.position.set(fPos.x, 0, fPos.z);
        fg.rotation.y = Math.sin(elapsedSec * 2.4 + i) * 0.08;
        fg.visible = true;
      } else {
        fg.visible = false;
      }
    }

    for (const wh of wormholeVisuals) {
      const cheb = Math.max(Math.abs(wh.r - pr), Math.abs(wh.c - pc));
      const vis = cheb <= MAZE_VISION_RADIUS + 1 || fullRevealAmt > 0.15;
      wh.group.visible = vis;
      if (!vis) continue;
      const alpha = fullRevealAmt > 0.15 ? 1 : cheb <= MAZE_VISION_RADIUS ? 1 : 0.35;
      wh.ringMat.opacity = alpha;
      wh.ring.rotation.z = elapsedSec * 1.4;
      wh.orb.rotation.y = elapsedSec * 2.2;
      wh.orb.position.y = 0.7 + Math.sin(elapsedSec * 3.1 + wh.cellIdx) * 0.12;
    }

    const consumedSet = new Set(localSnap.consumedItems ?? []);
    for (const iv of itemVisuals) {
      if (consumedSet.has(iv.cellIdx)) {
        iv.group.visible = false;
        continue;
      }
      const cheb = Math.max(Math.abs(iv.r - pr), Math.abs(iv.c - pc));
      const vis = cheb <= MAZE_VISION_RADIUS + 1 || fullRevealAmt > 0.15;
      iv.group.visible = vis;
      if (!vis) continue;
      iv.mat.opacity = fullRevealAmt > 0.15 ? 1 : cheb <= MAZE_VISION_RADIUS ? 1 : 0.35;
      iv.crystal.rotation.y = elapsedSec * 2.1;
      iv.crystal.position.y = 0.72 + Math.sin(elapsedSec * 2.7 + iv.cellIdx) * 0.12;
      iv.halo.rotation.z = elapsedSec * 1.7;
    }

    // 2. Animate Self + Opponent 3D Humanoids (continuous smooth corridor gliding)
    const rotFollow = 1 - Math.exp(-dt * 18);
    const cruiseSpeed = CELL_SIZE / 0.175;

    for (const av of actorsMap.values()) {
      const isSelf = av === selfVisual;
      if (!isSelf && av.lastCellIdx !== null) {
        const ar = Math.floor(av.lastCellIdx / MAZE_SIZE);
        const ac = av.lastCellIdx % MAZE_SIZE;
        const aCheb = Math.max(Math.abs(ar - pr), Math.abs(ac - pc));
        av.targetOpacity =
          localSnap.revealAll || aCheb <= MAZE_VISION_RADIUS
            ? 1
            : aCheb === MAZE_VISION_RADIUS + 1
              ? 0.36
              : 0;
      } else {
        av.targetOpacity = 1;
      }

      av.curOpacity += (av.targetOpacity - av.curOpacity) * Math.min(1, dt * 10);
      if (av.curOpacity < 0.03) {
        av.group.visible = false;
        continue;
      }
      av.group.visible = true;
      for (const m of av.tintedMaterials) {
        m.opacity = av.curOpacity;
      }
      (av.nameSprite.material as THREE.SpriteMaterial).opacity = Math.min(1, av.curOpacity * 1.1);
      (av.shadowMesh.material as THREE.MeshBasicMaterial).opacity = 0.72 * av.curOpacity;

      let movedDist = 0;
      let budget = dt;
      while (av.waypoints.length > 0 && budget > 0.0001) {
        const wp = av.waypoints[0];
        const dx = wp.x - av.curX;
        const dz = wp.z - av.curZ;
        const dist = Math.hypot(dx, dz);

        if (dist <= 0.012) {
          av.curX = wp.x;
          av.curZ = wp.z;
          av.waypoints.shift();
          continue;
        }

        if (dist > 0.18) {
          av.targetYaw = Math.atan2(dx, dz);
        }

        const speed =
          av.waypoints.length > 1
            ? cruiseSpeed * Math.min(1.55, 1 + (av.waypoints.length - 1) * 0.22)
            : Math.min(cruiseSpeed, Math.max(5.4, dist * 11.2));

        const maxStep = speed * budget;
        if (maxStep >= dist) {
          av.curX = wp.x;
          av.curZ = wp.z;
          movedDist += dist;
          budget -= dist / speed;
          av.waypoints.shift();
        } else {
          const ratio = maxStep / dist;
          av.curX += dx * ratio;
          av.curZ += dz * ratio;
          movedDist += maxStep;
          budget = 0;
        }
      }

      if (av.waypoints.length === 0) {
        const rdx = av.targetX - av.curX;
        const rdz = av.targetZ - av.curZ;
        const rDist = Math.hypot(rdx, rdz);
        if (rDist > 0.005) {
          const pull = 1 - Math.exp(-dt * 14);
          av.curX += rdx * pull;
          av.curZ += rdz * pull;
          movedDist += rDist * pull;
        }
      }

      av.group.position.set(av.curX, 0, av.curZ);

      av.curYaw += shortestAngleDiff(av.curYaw, av.targetYaw) * rotFollow;
      av.bodyRoot.rotation.y = av.curYaw;

      const actualVel = movedDist / dt;
      const targetEnergy = Math.min(1, actualVel / (cruiseSpeed * 0.85));
      av.moveEnergy += (targetEnergy - av.moveEnergy) * Math.min(1, dt * 14);
      av.walkPhase += dt * (3.5 + av.moveEnergy * 11.5);

      const swing = Math.sin(av.walkPhase) * 0.65 * av.moveEnergy;
      const bob = Math.abs(Math.sin(av.walkPhase)) * 0.075 * av.moveEnergy;
      const idleBreath = Math.sin(elapsedSec * 2.2 + av.curX) * 0.022 * (1 - av.moveEnergy);

      av.bodyRoot.position.y = 0.07 + bob + idleBreath;
      av.leftLegPivot.rotation.x = swing;
      av.rightLegPivot.rotation.x = -swing;
      av.leftArmPivot.rotation.x = -swing * 0.85;
      av.rightArmPivot.rotation.x = -0.35 + swing * 0.4;
      av.torsoGroup.rotation.z = Math.cos(av.walkPhase) * 0.04 * av.moveEnergy;
      av.headGroup.rotation.y = Math.sin(elapsedSec * 1.3 + av.curZ) * 0.05 * (1 - av.moveEnergy);

      const isStunned = av.stunUntilMs > now;
      av.stunGroup.visible = isStunned;
      if (isStunned) {
        av.stunGroup.rotation.y = elapsedSec * 5.8;
        av.stunGroup.position.y = 2.02 + Math.sin(elapsedSec * 7.5) * 0.05;
        av.headGroup.rotation.z = Math.sin(elapsedSec * 16) * 0.14;
      } else {
        av.headGroup.rotation.z = 0;
      }
    }

    // 3. Update GPU Smooth Mist Shader Uniforms + Drifting 3D Mist Clouds around player
    sharedMistUniforms.uPlayerPos.value.set(selfVisual.curX, 0, selfVisual.curZ);
    sharedMistUniforms.uMazeTime.value = elapsedSec;
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.density = 0.042 * (1 - fullRevealAmt * 0.84);
    }
    hemiLight.intensity = 0.78 + fullRevealAmt * 0.55;

    mistGroup.visible = fullRevealAmt < 0.96;
    mistGroup.position.set(selfVisual.curX, 0, selfVisual.curZ);
    for (let idx = 0; idx < mistPuffs.length; idx += 1) {
      const puff = mistPuffs[idx];
      mistMaterials[idx].opacity = (0.44 + (idx % 3) * 0.08) * (1 - fullRevealAmt);
      const a = puff.baseAngle + elapsedSec * puff.speed;
      const r = puff.radius + Math.sin(elapsedSec * 0.45 + puff.phase) * 0.55;
      puff.sprite.position.set(
        Math.cos(a) * r,
        puff.height + Math.sin(elapsedSec * 0.65 + puff.phase) * 0.25,
        Math.sin(a) * r,
      );
      const s = puff.baseScale * (0.92 + Math.sin(elapsedSec * 0.5 + puff.phase) * 0.08);
      puff.sprite.scale.set(s, s * 0.65, 1);
    }

    // 4. Shadow camera follows player
    dirLight.position.set(selfVisual.curX + 7.5, 16, selfVisual.curZ + 5.5);
    dirLight.target.position.set(selfVisual.curX, 0, selfVisual.curZ);
    dirLight.target.updateMatrixWorld();

    // 5. Silky Smooth Third-Person Camera
    const desiredYaw =
      localSnap.cameraPreset === 'behind' ? localSnap.facing + Math.PI : localSnap.cameraYaw;
    targetCamYaw = desiredYaw;
    currentCamYaw += shortestAngleDiff(currentCamYaw, targetCamYaw) * (1 - Math.exp(-dt * 12));
    currentZoom += (targetZoom - currentZoom) * (1 - Math.exp(-dt * 12));

    let camHeight = 8.4;
    let camDist = 6.2;
    let lookY = 0.8;
    if (localSnap.cameraPreset === 'behind') {
      camHeight = 4.6;
      camDist = 4.9;
      lookY = 1.15;
    } else if (localSnap.cameraPreset === 'overhead') {
      camHeight = 13.6;
      camDist = 3.4;
      lookY = 0.45;
    }
    camHeight *= currentZoom;
    camDist *= currentZoom;

    desiredLookAt.set(selfVisual.curX, lookY, selfVisual.curZ);
    camLookAt.lerp(desiredLookAt, 1 - Math.exp(-dt * 20));

    desiredCamPos.set(
      desiredLookAt.x + Math.sin(currentCamYaw) * camDist,
      camHeight,
      desiredLookAt.z + Math.cos(currentCamYaw) * camDist,
    );
    camera.position.lerp(desiredCamPos, 1 - Math.exp(-dt * 18));
    camera.lookAt(camLookAt);

    renderer.render(scene, camera);
    afterDraw(renderTick);
  };

  updateActorsPositionsTarget();
  syncTilesAndCrumbs();
  renderTick();

  return {
    updateLocalState(next: Maze3DRenderSnapshot) {
      const prevIdx = localSnap.playerIdx;
      const prevPathLen = localSnap.highlightPath?.length ?? 0;
      const nextPathLen = next.highlightPath?.length ?? 0;
      const prevConsumedLen = localSnap.consumedItems?.length ?? 0;
      const nextConsumedLen = next.consumedItems?.length ?? 0;

      const visualChanged =
        next.playerIdx !== prevIdx ||
        next.stepCount !== localSnap.stepCount ||
        next.flags.length !== localSnap.flags.length ||
        prevPathLen !== nextPathLen ||
        prevConsumedLen !== nextConsumedLen;

      localSnap = {
        ...next,
        visitedStep: next.visitedStep.slice(),
        flags: next.flags.slice(),
        consumedItems: next.consumedItems ? next.consumedItems.slice() : [],
        highlightPath: next.highlightPath ? next.highlightPath.slice() : [],
      };

      // Snap smoothly on wormhole teleport (> 1 cell jump) instead of walking through walls
      const jumpDist =
        Math.abs(Math.floor(next.playerIdx / MAZE_SIZE) - Math.floor(prevIdx / MAZE_SIZE)) +
        Math.abs((next.playerIdx % MAZE_SIZE) - (prevIdx % MAZE_SIZE));
      if (jumpDist > 1) {
        const tpPos = cellIdxToWorld(next.playerIdx);
        selfVisual.curX = tpPos.x;
        selfVisual.curZ = tpPos.z;
        selfVisual.targetX = tpPos.x;
        selfVisual.targetZ = tpPos.z;
        selfVisual.waypoints = [];
        selfVisual.queuedCellIdx = next.playerIdx;
        selfVisual.group.position.set(tpPos.x, 0, tpPos.z);
      }

      selfVisual.lastCellIdx = next.playerIdx;
      selfVisual.targetYaw = next.facing;
      if (visualChanged) {
        tilesNeedUpload = true;
        updateActorsPositionsTarget();
      }
    },

    updateActors(actors: Maze3DActorState[], currentMyId: string) {
      const seen = new Set<string>();
      const nowPerf = performance.now();
      for (const a of actors) {
        if (a.playerId === currentMyId) {
          selfVisual.stunUntilMs =
            a.stunRemainingMs && a.stunRemainingMs > 0 ? nowPerf + a.stunRemainingMs : 0;
          continue;
        }
        if (a.status === 'spectating') continue;
        seen.add(a.playerId);
        const cell =
          typeof a.cellIdx === 'number' && a.cellIdx >= 0 && a.cellIdx < MAZE_TOTAL_CELLS
            ? a.cellIdx
            : maze.startIdx;
        const av = ensureActor(a.playerId, a.name, a.avatarId, false, cell, a.facing || 0);
        av.lastCellIdx = cell;
        av.targetYaw = a.facing || 0;
        av.stunUntilMs =
          a.stunRemainingMs && a.stunRemainingMs > 0 ? nowPerf + a.stunRemainingMs : 0;
      }

      for (const [id, av] of actorsMap.entries()) {
        if (id === selfVisual.playerId) continue;
        if (!seen.has(id)) {
          scene.remove(av.group);
          av.nameTexture.dispose();
          av.tintedMaterials.forEach((m) => m.dispose());
          (av.shadowMesh.material as THREE.Material).dispose();
          (av.nameSprite.material as THREE.Material).dispose();
          actorsMap.delete(id);
        }
      }
      updateActorsPositionsTarget();
    },

    getVisibleOpponentIds() {
      camera.updateMatrixWorld();
      const proj = new THREE.Vector3();
      const visibleIds: string[] = [];
      for (const av of actorsMap.values()) {
        if (av === selfVisual) continue;
        if (!av.group.visible || av.curOpacity < 0.12) continue;

        let inScreen = false;
        for (const y of [0.85, 1.55]) {
          proj.set(av.curX, y, av.curZ).project(camera);
          if (
            proj.z >= -1 &&
            proj.z <= 1 &&
            Math.abs(proj.x) <= 0.98 &&
            Math.abs(proj.y) <= 0.98
          ) {
            inScreen = true;
            break;
          }
        }
        if (inScreen) {
          visibleIds.push(av.playerId);
        }
      }
      return visibleIds;
    },

    dispose() {
      disposed = true;
      cancelAnimationFrame(rafId);
      if (swTimerId !== null) clearTimeout(swTimerId);
      resizeObserver.disconnect();
      canvasEl.removeEventListener('pointerdown', onPointerDown);
      canvasEl.removeEventListener('pointerup', onPointerUp);
      canvasEl.removeEventListener('pointercancel', onPointerUp);
      canvasEl.removeEventListener('wheel', onWheel);

      for (const av of actorsMap.values()) {
        av.nameTexture.dispose();
        av.tintedMaterials.forEach((m) => m.dispose());
        (av.shadowMesh.material as THREE.Material).dispose();
        (av.nameSprite.material as THREE.Material).dispose();
      }
      actorsMap.clear();

      mistMaterials.forEach((m) => m.dispose());
      mistTex.dispose();

      groundGeo.dispose();
      groundMat.dispose();
      tileGeo.dispose();
      tileMat.dispose();
      crumbGeo.dispose();
      crumbMat.dispose();
      hWallGeo.dispose();
      vWallGeo.dispose();
      pillarGeo.dispose();
      wallMat.dispose();
      flagPoleGeo.dispose();
      flagBannerGeo.dispose();
      flagBaseGeo.dispose();
      flagTipGeo.dispose();
      flagPoleMat.dispose();
      flagPennantMat.dispose();
      flagBaseMat.dispose();
      whOuterRingGeo.dispose();
      whCoreGeo.dispose();
      whOrbGeo.dispose();
      whCoreMat.dispose();
      wormholeVisuals.forEach((w) => w.ringMat.dispose());
      itemPedestalGeo.dispose();
      itemCrystalGeo.dispose();
      itemHaloGeo.dispose();
      itemPedestalMat.dispose();
      itemVisuals.forEach((iv) => iv.mat.dispose());
      stunRingGeo.dispose();
      stunStarGeo.dispose();
      stunRingMat.dispose();
      stunStarMat.dispose();
      pathBeaconGeo.dispose();
      pathBeaconMat.dispose();
      portalPedestal.geometry.dispose();
      portalRing.geometry.dispose();
      portalRingMat.dispose();
      portalGem.geometry.dispose();
      portalGemMat.dispose();
      portalBeam.geometry.dispose();
      portalBeamMat.dispose();
      floorTex.dispose();
      wallTex.dispose();
      shadowTex.dispose();
      envTex.dispose();

      renderer.dispose();
      if (canvasEl.parentNode === container) {
        container.removeChild(canvasEl);
      }
    },
  };
}
