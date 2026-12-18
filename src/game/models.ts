import * as THREE from 'three/webgpu';
import type { PigArchetype, WeaponId } from './types';

const _m4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3();

function copyAttrFloats(
  attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
  itemSize: number,
  dst: Float32Array,
  floatOffset: number,
): void {
  if (!('isInterleavedBufferAttribute' in attr && attr.isInterleavedBufferAttribute) && attr.array instanceof Float32Array) {
    dst.set(attr.array, floatOffset);
    return;
  }
  const count = attr.count;
  let idx = floatOffset;
  for (let i = 0; i < count; i++) {
    dst[idx++] = attr.getX(i);
    dst[idx++] = attr.getY(i);
    if (itemSize === 3) {
      dst[idx++] = attr.getZ(i);
    }
  }
}

/**
 * Helper to transform, de-index, and merge multiple geometries into a single GPU buffer.
 * Disposes intermediate part geometries automatically.
 */
export function mergePartGeometries(
  parts: Array<{
    geo: THREE.BufferGeometry;
    pos?: [number, number, number];
    rot?: [number, number, number];
    scale?: [number, number, number];
    matrix?: THREE.Matrix4;
  }>,
): THREE.BufferGeometry {
  if (parts.length === 0) {
    return new THREE.BufferGeometry();
  }

  const prepared: THREE.BufferGeometry[] = [];
  let totalVertices = 0;

  for (const part of parts) {
    const g = part.geo.index ? part.geo.toNonIndexed() : part.geo.clone();
    if (!g.getAttribute('normal')) {
      g.computeVertexNormals();
    }
    const posAttr = g.getAttribute('position');
    const vCount = posAttr.count;
    if (!g.getAttribute('uv')) {
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(vCount * 2), 2));
    }
    if (part.matrix) {
      g.applyMatrix4(part.matrix);
    } else if (part.pos || part.rot || part.scale) {
      _pos.set(...(part.pos ?? [0, 0, 0]));
      _euler.set(...(part.rot ?? [0, 0, 0]));
      _quat.setFromEuler(_euler);
      _scale.set(...(part.scale ?? [1, 1, 1]));
      _m4.compose(_pos, _quat, _scale);
      g.applyMatrix4(_m4);
    }
    totalVertices += vCount;
    prepared.push(g);
    part.geo.dispose();
  }

  const positions = new Float32Array(totalVertices * 3);
  const normals = new Float32Array(totalVertices * 3);
  const uvs = new Float32Array(totalVertices * 2);

  let vOffset = 0;
  for (const g of prepared) {
    const posAttr = g.getAttribute('position');
    const normAttr = g.getAttribute('normal');
    const uvAttr = g.getAttribute('uv');
    const count = posAttr.count;
    copyAttrFloats(posAttr, 3, positions, vOffset * 3);
    copyAttrFloats(normAttr, 3, normals, vOffset * 3);
    copyAttrFloats(uvAttr, 2, uvs, vOffset * 2);
    vOffset += count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.computeBoundingSphere();
  return merged;
}

export function createRadialShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(48, 48, 6, 48, 48, 44);
  grad.addColorStop(0, 'rgba(10, 8, 6, 0.72)');
  grad.addColorStop(0.55, 'rgba(10, 8, 6, 0.32)');
  grad.addColorStop(1, 'rgba(10, 8, 6, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 96, 96);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a soft feathered volumetric beam-shaft gradient for the PC flashlight cone.
 */
export function createVolumetricBeamTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  const data = img.data;
  for (let y = 0; y < h; y++) {
    // v = 0 at narrow near-lens end -> v = 1 at far open mouth
    const v = y / (h - 1);
    const fadeNear = Math.min(1, v * 5.0);
    const fadeFar = Math.pow(Math.max(0, 1 - v), 1.65);
    const alpha = fadeNear * fadeFar;
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      data[idx] = 255;
      data[idx + 1] = 238;
      data[idx + 2] = 204;
      data[idx + 3] = Math.round(alpha * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

export function createSunbeamTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 192);
  grad.addColorStop(0, 'rgba(255, 212, 130, 0.28)');
  grad.addColorStop(0.45, 'rgba(248, 196, 108, 0.13)');
  grad.addColorStop(1, 'rgba(240, 182, 92, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 96, 192);

  ctx.globalCompositeOperation = 'destination-in';
  const hGrad = ctx.createLinearGradient(0, 0, 96, 0);
  hGrad.addColorStop(0, 'rgba(0,0,0,0)');
  hGrad.addColorStop(0.3, 'rgba(0,0,0,1)');
  hGrad.addColorStop(0.7, 'rgba(0,0,0,1)');
  hGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = hGrad;
  ctx.fillRect(0, 0, 96, 192);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates an authentic Granny-style projected flashlight beam cookie:
 * blazing warm-ivory center hotspot, subtle parabolic reflector double-ring
 * + micro dusty-glass mottling, and smooth dark-tapering outer spill corona.
 */
export function createFlashlightBeamTexture(dualZone = false): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const half = size * 0.5;
  const edgeRadius = size * 0.485;
  const rng = seededNoise(818);

  // Precompute subtle deterministic radial lens imperfections & off-axis filament tint
  const ringFreq = 3.0;
  const mottleAmp = 0.045;
  const grid = 16;
  const cellNoise = new Float32Array(grid * grid);
  for (let i = 0; i < cellNoise.length; i++) {
    cellNoise[i] = rng() - 0.5;
  }
  const sampleMottle = (u: number, v: number) => {
    const gx = Math.min(grid - 1.001, Math.max(0, u * (grid - 1)));
    const gy = Math.min(grid - 1.001, Math.max(0, v * (grid - 1)));
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const fx = gx - x0;
    const fy = gy - y0;
    const a = cellNoise[y0 * grid + x0];
    const b = cellNoise[y0 * grid + x0 + 1];
    const c = cellNoise[(y0 + 1) * grid + x0];
    const d = cellNoise[(y0 + 1) * grid + x0 + 1];
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
  };

  for (let y = 0; y < size; y++) {
    const dy = y + 0.5 - half;
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - half;
      const u = x / size;
      const r = Math.hypot(dx, dy) / edgeRadius;
      const idx = (y * size + x) * 4;

      if (r >= 1.0) {
        data[idx] = 0;
        data[idx + 1] = 0;
        data[idx + 2] = 0;
        data[idx + 3] = 255;
        continue;
      }

      // 1. Intense Granny-style tungsten-LED center hotspot
      const hotspotRadius = dualZone ? 0.36 : 0.43;
      const hT = Math.min(1, r / hotspotRadius);
      const hotspot = Math.pow(1 - hT, 1.85);

      // 2. Subtle parabolic reflector optical double-ring (characteristic of incandescent/tactical lens)
      const angle = Math.atan2(dy, dx);
      const asym = 1 + 0.03 * Math.cos(angle * ringFreq + 0.6);
      const rOpt = r * asym;
      const innerRing = Math.exp(-Math.pow((rOpt - (dualZone ? 0.42 : 0.49)) / 0.055, 2)) * 0.16;
      const outerRing = Math.exp(-Math.pow((rOpt - (dualZone ? 0.72 : 0.77)) / 0.07, 2)) * 0.085;

      // 3. Soft warm spill corona tapering smoothly to pure black at r = 1.0
      const spillCurve = dualZone
        ? Math.pow(Math.max(0, 1 - r), 1.55) * 0.46
        : Math.pow(Math.max(0, 1 - r), 1.8) * 0.36;

      // Outer edge cosine fade guarantees zero square box artifact inside SpotLight frustum
      const edgeFade = r > 0.78 ? Math.cos(((r - 0.78) / 0.22) * (Math.PI * 0.5)) : 1.0;

      // Micro dusty lens mottling stronger near outer glass bezel
      const mottle = 1 + sampleMottle(u, v) * mottleAmp * (0.35 + r * 0.9);

      const totalLum = Math.max(
        0,
        Math.min(1, (hotspot * 1.04 + spillCurve + innerRing * 0.9 + outerRing * 0.85) * mottle * edgeFade),
      );

      // Color shifts subtly from crisp warm-ivory in center hotspot to amber-ambered spill halo
      const warmth = Math.min(1, Math.pow(r, 0.85));
      const cR = totalLum * (1.0 - warmth * 0.06);
      const cG = totalLum * (0.96 - warmth * 0.22);
      const cB = totalLum * (0.88 - warmth * 0.44);

      data[idx] = Math.round(Math.max(0, Math.min(255, cR * 255)));
      data[idx + 1] = Math.round(Math.max(0, Math.min(255, cG * 255)));
      data[idx + 2] = Math.round(Math.max(0, Math.min(255, cB * 255)));
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

function seededNoise(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Create a BoxGeometry whose UVs are scaled by real-world meters (1/tileSize)
 * so textures never stretch on wide barn walls or long hay-bale maze segments.
 */
export function createBoxWithWorldUVs(
  w: number,
  h: number,
  d: number,
  tileSize = 2.0,
): THREE.BoxGeometry {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.getAttribute('uv');
  if (!uv || uv.count < 24) return geo;

  const faceScales: Array<[number, number]> = [
    [d / tileSize, h / tileSize], // +X
    [d / tileSize, h / tileSize], // -X
    [w / tileSize, d / tileSize], // +Y
    [w / tileSize, d / tileSize], // -Y
    [w / tileSize, h / tileSize], // +Z
    [w / tileSize, h / tileSize], // -Z
  ];

  for (let face = 0; face < 6; face++) {
    const [su, sv] = faceScales[face];
    const base = face * 4;
    for (let v = 0; v < 4; v++) {
      uv.setXY(base + v, uv.getX(base + v) * su, uv.getY(base + v) * sv);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

/**
 * Create a CylinderGeometry with world-proportional UVs for hay rolls and barrels.
 */
export function createCylinderWithWorldUVs(
  rTop: number,
  rBot: number,
  len: number,
  segs: number,
  tileSize = 1.6,
): THREE.CylinderGeometry {
  const geo = new THREE.CylinderGeometry(rTop, rBot, len, segs);
  const uv = geo.getAttribute('uv');
  if (!uv) return geo;
  const circ = Math.PI * (rTop + rBot);
  const su = Math.max(1, circ / tileSize);
  const sv = Math.max(1, len / tileSize);
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  }
  uv.needsUpdate = true;
  return geo;
}

export type ProceduralSurfaceKind =
  | 'hay'
  | 'hayBand'
  | 'darkTimber'
  | 'wainscot'
  | 'burlap'
  | 'iron'
  | 'feed'
  | 'cobble'
  | 'twine';

export interface ProceduralTextureSet {
  map: THREE.CanvasTexture | null;
  bumpMap: THREE.CanvasTexture;
}

export interface ProceduralSurfaceOptions {
  bumpOnly?: boolean;
}

/**
 * Generate seamless tileable procedural color + bump textures for haystacks and barn surfaces.
 * When bumpOnly is true (e.g. a real photo diffuse map is already loaded), skips color canvas work.
 */
export function createProceduralSurfaceTexture(
  kind: ProceduralSurfaceKind,
  maxAnisotropy = 4,
  options?: ProceduralSurfaceOptions,
): ProceduralTextureSet {
  const size = 512;
  const bumpOnly = Boolean(options?.bumpOnly);
  const colorCanvas = bumpOnly ? null : document.createElement('canvas');
  let cCtx: CanvasRenderingContext2D | null = null;
  if (colorCanvas) {
    colorCanvas.width = size;
    colorCanvas.height = size;
    cCtx = colorCanvas.getContext('2d')!;
  }

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const seedMap: Record<ProceduralSurfaceKind, number> = {
    hay: 101,
    hayBand: 202,
    darkTimber: 303,
    wainscot: 404,
    burlap: 505,
    iron: 606,
    feed: 707,
    cobble: 808,
    twine: 909,
  };
  const rng = seededNoise(seedMap[kind]);

  const addWrappedToPath = (path: Path2D, x1: number, y1: number, x2: number, y2: number) => {
    const minX = Math.min(x1, x2);
    const maxX = Math.max(x1, x2);
    const minY = Math.min(y1, y2);
    const maxY = Math.max(y1, y2);
    const oxList =
      minX < 2 ? (maxX > size - 2 ? [-size, 0, size] : [0, size]) : maxX > size - 2 ? [-size, 0] : [0];
    const oyList =
      minY < 2 ? (maxY > size - 2 ? [-size, 0, size] : [0, size]) : maxY > size - 2 ? [-size, 0] : [0];
    for (let ix = 0; ix < oxList.length; ix++) {
      const ox = oxList[ix];
      for (let iy = 0; iy < oyList.length; iy++) {
        const oy = oyList[iy];
        path.moveTo(x1 + ox, y1 + oy);
        path.lineTo(x2 + ox, y2 + oy);
      }
    }
  };

  if (kind === 'hay' || kind === 'hayBand') {
    // Muted, sun-cured realistic dried hay & straw matching natural barn earth
    const isBand = kind === 'hayBand';
    if (cCtx) {
      cCtx.fillStyle = isBand ? '#7f6739' : '#967c49';
      cCtx.fillRect(0, 0, size, size);
    }
    bCtx.fillStyle = '#727272';
    bCtx.fillRect(0, 0, size, size);

    // Subtle compressed bale strata & shadow creases
    const strataCount = isBand ? 18 : 14;
    for (let s = 0; s < strataCount; s++) {
      const y = (s / strataCount) * size + (rng() - 0.5) * 8;
      const bandH = 4 + rng() * 9;
      if (cCtx) {
        cCtx.fillStyle = isBand ? 'rgba(54, 40, 18, 0.28)' : 'rgba(66, 50, 22, 0.22)';
        cCtx.fillRect(0, y, size, bandH);
      }
      bCtx.fillStyle = 'rgba(32, 32, 32, 0.36)';
      bCtx.fillRect(0, y, size, bandH * 0.75);
    }

    for (let b = 0; b < 5; b++) {
      const sy = (b / 5) * size + 10;
      if (cCtx) {
        cCtx.fillStyle = 'rgba(42, 31, 13, 0.34)';
        cCtx.fillRect(0, sy, size, 3);
      }
      bCtx.fillStyle = '#2b2b2b';
      bCtx.fillRect(0, sy, size, 4);
    }

    // Fine densely packed dried stalks in muted olive-wheat-ochre palette (batched into 4 Path2D tone buckets for fast startup)
    const stalkCount = isBand ? 3400 : 3800;
    const bPaths = [new Path2D(), new Path2D(), new Path2D(), new Path2D()];
    const cPaths = cCtx ? [new Path2D(), new Path2D(), new Path2D(), new Path2D()] : null;
    for (let i = 0; i < stalkCount; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const angle = (rng() - 0.5) * 0.54 + (rng() < 0.14 ? (rng() - 0.5) * 1.9 : 0);
      const len = 14 + rng() * 44;
      const x2 = x + Math.cos(angle) * len;
      const y2 = y + Math.sin(angle) * len;

      const tone = rng();
      const bucket = tone < 0.26 ? 0 : tone < 0.68 ? 1 : tone < 0.92 ? 2 : 3;
      rng(); // keep RNG stream length parity
      if (cPaths) addWrappedToPath(cPaths[bucket], x, y, x2, y2);
      addWrappedToPath(bPaths[bucket], x, y, x2, y2);
    }

    const cTones = isBand
      ? [
          'rgba(72, 54, 24, 0.78)',
          'rgba(138, 114, 62, 0.76)',
          'rgba(168, 144, 88, 0.72)',
          'rgba(196, 174, 118, 0.65)',
        ]
      : [
          'rgba(84, 64, 30, 0.76)',
          'rgba(158, 132, 74, 0.78)',
          'rgba(186, 160, 102, 0.74)',
          'rgba(210, 188, 134, 0.68)',
        ];
    const bTones = ['#484848', '#9e9e9e', '#d4d4d4', '#ececec'];
    bCtx.lineWidth = 1.25;
    if (cCtx) cCtx.lineWidth = 1.25;
    for (let b = 0; b < 4; b++) {
      if (cCtx && cPaths) {
        cCtx.strokeStyle = cTones[b];
        cCtx.stroke(cPaths[b]);
      }
      bCtx.strokeStyle = bTones[b];
      bCtx.stroke(bPaths[b]);
    }

    // Subtle smooth organic straw flecks (avoiding harsh high-frequency pixel noise)
    if (cCtx) {
      for (let i = 0; i < 420; i++) {
        const x = rng() * size;
        const y = rng() * size;
        cCtx.fillStyle =
          rng() < 0.58 ? 'rgba(54, 40, 18, 0.16)' : 'rgba(202, 180, 126, 0.14)';
        cCtx.beginPath();
        cCtx.ellipse(x, y, 2.2 + rng() * 2.2, 1.4 + rng() * 1.4, rng() * Math.PI, 0, Math.PI * 2);
        cCtx.fill();
      }
    }
  } else if (kind === 'darkTimber' || kind === 'wainscot') {
    const isWainscot = kind === 'wainscot';
    if (cCtx) {
      cCtx.fillStyle = isWainscot ? '#493524' : '#563e29';
      cCtx.fillRect(0, 0, size, size);
    }
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);

    const plankCount = isWainscot ? 8 : 5;
    const plankStep = size / plankCount;

    for (let p = 0; p < plankCount; p++) {
      const shadeDelta = Math.floor((rng() - 0.5) * 18);
      if (cCtx) {
        const r = (isWainscot ? 74 : 88) + shadeDelta;
        const g = (isWainscot ? 54 : 64) + Math.floor(shadeDelta * 0.72);
        const b = (isWainscot ? 36 : 42) + Math.floor(shadeDelta * 0.54);
        cCtx.fillStyle = `rgb(${r},${g},${b})`;
        if (isWainscot) {
          cCtx.fillRect(p * plankStep, 0, plankStep, size);
        } else {
          cCtx.fillRect(0, p * plankStep, size, plankStep);
        }
      }
    }

    const bWoodPaths = [new Path2D(), new Path2D()];
    const cWoodPaths = cCtx ? [new Path2D(), new Path2D()] : null;
    for (let i = 0; i < 1400; i++) {
      const v = rng() * size;
      const len = 35 + rng() * 110;
      const u = rng() * size;
      const dark = rng() < 0.56;
      rng(); // keep RNG cadence identical
      const jitter = (rng() - 0.5) * 2.5;
      const bucket = dark ? 0 : 1;
      if (isWainscot) {
        addWrappedToPath(bWoodPaths[bucket], v, u, v + jitter, u + len);
        if (cWoodPaths) addWrappedToPath(cWoodPaths[bucket], v, u, v + jitter, u + len);
      } else {
        addWrappedToPath(bWoodPaths[bucket], u, v, u + len, v + jitter);
        if (cWoodPaths) addWrappedToPath(cWoodPaths[bucket], u, v, u + len, v + jitter);
      }
    }
    bCtx.lineWidth = 1.45;
    bCtx.strokeStyle = '#545454';
    bCtx.stroke(bWoodPaths[0]);
    bCtx.strokeStyle = '#ababab';
    bCtx.stroke(bWoodPaths[1]);
    if (cCtx && cWoodPaths) {
      cCtx.lineWidth = 1.45;
      cCtx.strokeStyle = 'rgba(30, 19, 10, 0.30)';
      cCtx.stroke(cWoodPaths[0]);
      cCtx.strokeStyle = 'rgba(118, 86, 56, 0.18)';
      cCtx.stroke(cWoodPaths[1]);
    }

    // Natural wood knots & weathering blotches
    if (cCtx) {
      for (let k = 0; k < 14; k++) {
        const kx = rng() * size;
        const ky = rng() * size;
        const kr = 4 + rng() * 8;
        cCtx.fillStyle = 'rgba(26, 16, 8, 0.35)';
        cCtx.beginPath();
        cCtx.ellipse(kx, ky, isWainscot ? kr * 0.55 : kr * 1.3, isWainscot ? kr * 1.3 : kr * 0.55, 0, 0, Math.PI * 2);
        cCtx.fill();
      }
      cCtx.fillStyle = 'rgba(18, 11, 6, 0.72)';
    }
    bCtx.fillStyle = '#222222';
    for (let p = 0; p < plankCount; p++) {
      const pos = p * plankStep;
      if (isWainscot) {
        if (cCtx) cCtx.fillRect(pos, 0, 2.5, size);
        bCtx.fillRect(pos, 0, 3, size);
      } else {
        if (cCtx) cCtx.fillRect(0, pos, size, 2.5);
        bCtx.fillRect(0, pos, size, 3);
      }
    }
  } else if (kind === 'burlap') {
    if (cCtx) {
      cCtx.fillStyle = '#8e7858';
      cCtx.fillRect(0, 0, size, size);
    }
    bCtx.fillStyle = '#787878';
    bCtx.fillRect(0, 0, size, size);

    const step = 4;
    for (let y = 0; y < size; y += step) {
      const l = 132 + Math.floor((rng() - 0.5) * 24);
      if (cCtx) {
        cCtx.fillStyle = `rgb(${l}, ${Math.floor(l * 0.86)}, ${Math.floor(l * 0.64)})`;
        cCtx.fillRect(0, y, size, 2);
      }
      bCtx.fillStyle = '#a0a0a0';
      bCtx.fillRect(0, y, size, 1.8);
    }
    for (let x = 0; x < size; x += step) {
      const l = 124 + Math.floor((rng() - 0.5) * 26);
      if (cCtx) {
        cCtx.fillStyle = `rgba(${l}, ${Math.floor(l * 0.84)}, ${Math.floor(l * 0.62)}, 0.58)`;
        cCtx.fillRect(x, 0, 2, size);
      }
      bCtx.fillStyle = 'rgba(176, 176, 176, 0.56)';
      bCtx.fillRect(x, 0, 1.8, size);
    }
    if (cCtx) {
      for (let i = 0; i < 360; i++) {
        cCtx.fillStyle = rng() < 0.5 ? 'rgba(54, 42, 26, 0.11)' : 'rgba(184, 162, 126, 0.09)';
        cCtx.beginPath();
        cCtx.arc(rng() * size, rng() * size, 1.6 + rng() * 1.5, 0, Math.PI * 2);
        cCtx.fill();
      }
    }
  } else if (kind === 'iron') {
    if (cCtx) {
      cCtx.fillStyle = '#292725';
      cCtx.fillRect(0, 0, size, size);
    }
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);

    const bIronPaths = [new Path2D(), new Path2D()];
    const cIronPaths = cCtx ? [new Path2D(), new Path2D(), new Path2D()] : null;
    for (let i = 0; i < 900; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const len = 12 + rng() * 38;
      const shadeRoll = rng();
      const isRust = rng() < 0.18;
      rng(); // preserve lw roll cadence
      const dy = (rng() - 0.5) * 3;
      const bvRoll = rng();
      if (cIronPaths) {
        const cBucket = isRust ? 0 : shadeRoll < 0.5 ? 1 : 2;
        addWrappedToPath(cIronPaths[cBucket], x, y, x + len, y + dy);
      }
      addWrappedToPath(bIronPaths[bvRoll < 0.5 ? 0 : 1], x, y, x + len, y + dy);
    }
    if (cCtx && cIronPaths) {
      cCtx.lineWidth = 1.5;
      cCtx.strokeStyle = 'rgba(84, 48, 28, 0.24)';
      cCtx.stroke(cIronPaths[0]);
      cCtx.strokeStyle = 'rgba(36, 35, 34, 0.36)';
      cCtx.stroke(cIronPaths[1]);
      cCtx.strokeStyle = 'rgba(54, 53, 52, 0.36)';
      cCtx.stroke(cIronPaths[2]);
    }
    bCtx.lineWidth = 1.5;
    bCtx.strokeStyle = 'rgba(116, 116, 116, 0.35)';
    bCtx.stroke(bIronPaths[0]);
    bCtx.strokeStyle = 'rgba(140, 140, 140, 0.35)';
    bCtx.stroke(bIronPaths[1]);
  } else if (kind === 'cobble') {
    if (cCtx) {
      cCtx.fillStyle = '#474139';
      cCtx.fillRect(0, 0, size, size);
    }
    bCtx.fillStyle = '#2d2d2d';
    bCtx.fillRect(0, 0, size, size);

    const rows = 6;
    const rowH = size / rows;
    for (let r = 0; r < rows; r++) {
      let cx = -(rng() * 32);
      const yBase = r * rowH;
      while (cx < size + 20) {
        const bw = 62 + rng() * 58;
        const bh = rowH - (6 + rng() * 5);
        const by = yBase + 3 + (rng() - 0.5) * 3;
        const bx = cx + 3;
        const stoneW = bw - 6;
        const radius = 7 + rng() * 6;

        const base = 92 + Math.floor((rng() - 0.5) * 28);
        const warm = Math.floor((rng() - 0.3) * 14);
        if (cCtx) {
          cCtx.fillStyle = `rgb(${base + warm}, ${base + Math.floor(warm * 0.45)}, ${base - 6})`;
          cCtx.beginPath();
          cCtx.roundRect(bx, by, stoneW, bh, radius);
          cCtx.fill();
        }

        const bv = 148 + Math.floor((rng() - 0.5) * 40);
        bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
        bCtx.beginPath();
        bCtx.roundRect(bx, by, stoneW, bh, radius);
        bCtx.fill();

        if (cCtx) {
          for (let k = 0; k < 14; k++) {
            const sx = bx + 5 + rng() * Math.max(4, stoneW - 10);
            const sy = by + 5 + rng() * Math.max(4, bh - 10);
            cCtx.fillStyle =
              rng() < 0.55
                ? 'rgba(34, 30, 26, 0.12)'
                : rng() < 0.85
                  ? 'rgba(176, 168, 154, 0.10)'
                  : 'rgba(66, 74, 48, 0.11)';
            cCtx.beginPath();
            cCtx.arc(sx, sy, 2.4 + rng() * 3.5, 0, Math.PI * 2);
            cCtx.fill();
          }
        }

        cx += bw;
      }
    }
  } else if (kind === 'twine') {
    if (cCtx) {
      cCtx.fillStyle = '#685233';
      cCtx.fillRect(0, 0, size, size);
    }
    bCtx.fillStyle = '#747474';
    bCtx.fillRect(0, 0, size, size);

    for (let i = -size; i < size * 2; i += 6) {
      if (cCtx) {
        cCtx.strokeStyle = i % 12 === 0 ? '#7d643f' : '#4f3c22';
        cCtx.lineWidth = 3;
        cCtx.beginPath();
        cCtx.moveTo(i, 0);
        cCtx.lineTo(i + size * 0.5, size);
        cCtx.stroke();
      }
      bCtx.strokeStyle = i % 12 === 0 ? '#adadad' : '#585858';
      bCtx.lineWidth = 3;
      bCtx.beginPath();
      bCtx.moveTo(i, 0);
      bCtx.lineTo(i + size * 0.5, size);
      bCtx.stroke();
    }
  } else {
    if (cCtx) {
      cCtx.fillStyle = '#5f492a';
      cCtx.fillRect(0, 0, size, size);
    }
    bCtx.fillStyle = '#747474';
    bCtx.fillRect(0, 0, size, size);

    for (let i = 0; i < 1200; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const rx = 2.0 + rng() * 2.8;
      const ry = 1.4 + rng() * 2.0;
      const roll = rng();
      const rot = rng() * Math.PI;
      if (cCtx) {
        cCtx.fillStyle = roll < 0.36 ? '#a88c52' : roll < 0.74 ? '#8a6d3a' : '#4d391e';
        cCtx.beginPath();
        cCtx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
        cCtx.fill();
      }
      const bv = 122 + Math.floor(rng() * 58);
      bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.beginPath();
      bCtx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      bCtx.fill();
    }
  }

  // Smooth the height bump map slightly so grazing spotlight rays never sparkle with pixel noise
  const smoothBumpCanvas = document.createElement('canvas');
  smoothBumpCanvas.width = size;
  smoothBumpCanvas.height = size;
  const sbCtx = smoothBumpCanvas.getContext('2d')!;
  sbCtx.filter = 'blur(0.75px)';
  sbCtx.drawImage(bumpCanvas, 0, 0);
  sbCtx.filter = 'none';

  let map: THREE.CanvasTexture | null = null;
  if (colorCanvas) {
    map = new THREE.CanvasTexture(colorCanvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.generateMipmaps = true;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.magFilter = THREE.LinearFilter;
    map.anisotropy = maxAnisotropy;
  }

  const bumpMap = new THREE.CanvasTexture(smoothBumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.generateMipmaps = true;
  bumpMap.minFilter = THREE.LinearMipmapLinearFilter;
  bumpMap.magFilter = THREE.LinearFilter;
  bumpMap.anisotropy = maxAnisotropy;

  return { map, bumpMap };
}

export function createProceduralBumpTexture(
  kind: 'wood' | 'straw' | 'plaster',
  maxAnisotropy = 4,
): THREE.CanvasTexture {
  const size = 256;
  const raw = document.createElement('canvas');
  raw.width = size;
  raw.height = size;
  const ctx = raw.getContext('2d')!;
  const rng = seededNoise(kind === 'wood' ? 911 : kind === 'straw' ? 922 : 933);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  if (kind === 'wood') {
    for (let y = 0; y < size; y += 4) {
      const shade = 122 + Math.floor(Math.sin(y * 0.16) * 10 + (rng() - 0.5) * 10);
      ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      ctx.fillRect(0, y, size, 4);
    }
    ctx.fillStyle = 'rgba(72, 72, 72, 0.72)';
    for (let x = 32; x < size; x += 64) {
      ctx.fillRect(x, 0, 2.5, size);
    }
  } else if (kind === 'straw') {
    ctx.lineCap = 'round';
    for (let i = 0; i < 240; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const a = (rng() - 0.5) * 0.8 + (rng() < 0.2 ? (rng() - 0.5) * 2.2 : 0);
      const l = 12 + rng() * 20;
      const v = 136 + Math.floor(rng() * 44);
      ctx.strokeStyle = `rgba(${v},${v},${v},0.48)`;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      ctx.stroke();
    }
  } else {
    // Broad soft plaster troweling swells instead of gritty pixel squares
    for (let i = 0; i < 160; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const r = 8 + rng() * 18;
      const v = 114 + Math.floor(rng() * 32);
      ctx.fillStyle = `rgba(${v},${v},${v},0.22)`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const smoothed = document.createElement('canvas');
  smoothed.width = size;
  smoothed.height = size;
  const sCtx = smoothed.getContext('2d')!;
  sCtx.filter = kind === 'plaster' ? 'blur(1.4px)' : 'blur(0.85px)';
  sCtx.drawImage(raw, 0, 0);
  sCtx.filter = 'none';

  const tex = new THREE.CanvasTexture(smoothed);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export interface CatModelHandle {
  group: THREE.Group;
  tailPivot: THREE.Group;
  headGroup: THREE.Group;
  shadow: THREE.Mesh;
  eyeMat: THREE.MeshStandardMaterial;
}

/**
 * Detailed multi-part ginger-tabby barn cat grounded at y=0 bottom-center,
 * batched by material for fast rendering while preserving head & tail pivots.
 */
export function createCatModel(shadowTex: THREE.Texture): CatModelHandle {
  const group = new THREE.Group();

  const furMat = new THREE.MeshStandardMaterial({
    color: 0xd97d36,
    roughness: 0.78,
    metalness: 0.02,
    envMapIntensity: 0.3,
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0x9b4b1a,
    roughness: 0.82,
    metalness: 0.02,
    envMapIntensity: 0.25,
  });
  const creamMat = new THREE.MeshStandardMaterial({
    color: 0xf6e8d2,
    roughness: 0.86,
    metalness: 0.0,
    envMapIntensity: 0.25,
  });
  const earInnerMat = new THREE.MeshStandardMaterial({
    color: 0xe69895,
    roughness: 0.72,
    metalness: 0.0,
    envMapIntensity: 0.2,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0x8be046,
    emissive: 0x3b6910,
    emissiveIntensity: 0.7,
    roughness: 0.14,
    metalness: 0.08,
  });
  const pupilMat = new THREE.MeshStandardMaterial({
    color: 0x111111,
    roughness: 0.1,
    metalness: 0.1,
  });
  const noseMat = new THREE.MeshStandardMaterial({
    color: 0xd46a6a,
    roughness: 0.35,
    metalness: 0.0,
  });
  const whiskerMat = new THREE.MeshStandardMaterial({
    color: 0xf8f4ec,
    roughness: 0.4,
    metalness: 0.0,
  });
  const collarMat = new THREE.MeshStandardMaterial({
    color: 0x8f2e22,
    roughness: 0.65,
    metalness: 0.06,
    envMapIntensity: 0.25,
  });
  const bellMat = new THREE.MeshStandardMaterial({
    color: 0xe3b149,
    roughness: 0.22,
    metalness: 0.88,
    envMapIntensity: 1.1,
  });

  // Contact shadow
  const shadowMesh = new THREE.Mesh(
    new THREE.CircleGeometry(0.44, 16),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    }),
  );
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.024;
  group.add(shadowMesh);

  // Merge body fur parts (haunches + folded hind thighs + chest torso + front legs)
  const bodyFurGeo = mergePartGeometries([
    {
      geo: new THREE.SphereGeometry(0.165, 12, 10),
      pos: [0, 0.19, -0.09],
      scale: [0.95, 0.92, 1.12],
    },
    {
      geo: new THREE.SphereGeometry(0.088, 9, 8),
      pos: [-0.108, 0.125, -0.095],
      scale: [0.75, 1.05, 1.28],
    },
    {
      geo: new THREE.SphereGeometry(0.088, 9, 8),
      pos: [0.108, 0.125, -0.095],
      scale: [0.75, 1.05, 1.28],
    },
    {
      geo: new THREE.SphereGeometry(0.145, 12, 10),
      pos: [0, 0.25, 0.06],
      scale: [0.9, 1.05, 1.18],
    },
    {
      geo: new THREE.CylinderGeometry(0.036, 0.03, 0.17, 8),
      pos: [-0.072, 0.11, 0.145],
    },
    {
      geo: new THREE.CylinderGeometry(0.036, 0.03, 0.17, 8),
      pos: [0.072, 0.11, 0.145],
    },
  ]);
  const bodyFurMesh = new THREE.Mesh(bodyFurGeo, furMat);
  bodyFurMesh.castShadow = true;
  bodyFurMesh.receiveShadow = true;
  group.add(bodyFurMesh);

  // Merge tabby back stripes
  const stripeParts = [0, 1, 2].map((i) => ({
    geo: new THREE.TorusGeometry(0.132, 0.014, 5, 10, Math.PI),
    pos: [0, 0.22 - i * 0.015, 0.04 - i * 0.075] as [number, number, number],
    rot: [0.2, Math.PI / 2, 0] as [number, number, number],
  }));
  group.add(new THREE.Mesh(mergePartGeometries(stripeParts), stripeMat));

  // Barn-cat leather collar & tiny brass bell
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.014, 6, 14), collarMat);
  collar.rotation.x = Math.PI / 2 + 0.28;
  collar.position.set(0, 0.325, 0.13);
  group.add(collar);
  const bell = new THREE.Mesh(new THREE.SphereGeometry(0.021, 8, 8), bellMat);
  bell.position.set(0, 0.292, 0.215);
  group.add(bell);

  // Merge body cream bib + 4 paws
  const bodyCreamGeo = mergePartGeometries([
    {
      geo: new THREE.SphereGeometry(0.115, 10, 8),
      pos: [0, 0.25, 0.145],
      scale: [0.88, 1.18, 0.72],
    },
    {
      geo: new THREE.SphereGeometry(0.044, 8, 6),
      pos: [-0.072, 0.03, 0.175],
      scale: [1, 0.68, 1.3],
    },
    {
      geo: new THREE.SphereGeometry(0.044, 8, 6),
      pos: [0.072, 0.03, 0.175],
      scale: [1, 0.68, 1.3],
    },
    {
      geo: new THREE.SphereGeometry(0.044, 8, 6),
      pos: [-0.11, 0.035, -0.06],
      scale: [1.08, 0.72, 1.35],
    },
    {
      geo: new THREE.SphereGeometry(0.044, 8, 6),
      pos: [0.11, 0.035, -0.06],
      scale: [1.08, 0.72, 1.35],
    },
  ]);
  group.add(new THREE.Mesh(bodyCreamGeo, creamMat));

  // Animated Head group
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.41, 0.165);
  group.add(headGroup);

  const headFurGeo = mergePartGeometries([
    {
      geo: new THREE.SphereGeometry(0.138, 14, 12),
      scale: [1.06, 0.96, 0.98],
    },
    {
      geo: new THREE.ConeGeometry(0.056, 0.115, 4),
      pos: [-0.095, 0.13, 0],
      rot: [0, -0.25, 0.28],
    },
    {
      geo: new THREE.ConeGeometry(0.056, 0.115, 4),
      pos: [0.095, 0.13, 0],
      rot: [0, 0.25, -0.28],
    },
  ]);
  const headMesh = new THREE.Mesh(headFurGeo, furMat);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headGroup.add(headMesh);

  // Tabby brow "M" stripes on forehead
  const headStripeGeo = mergePartGeometries([
    { geo: new THREE.BoxGeometry(0.013, 0.042, 0.014), pos: [0, 0.082, 0.112], rot: [-0.35, 0, 0] },
    { geo: new THREE.BoxGeometry(0.011, 0.038, 0.014), pos: [-0.03, 0.076, 0.108], rot: [-0.35, 0, 0.22] },
    { geo: new THREE.BoxGeometry(0.011, 0.038, 0.014), pos: [0.03, 0.076, 0.108], rot: [-0.35, 0, -0.22] },
  ]);
  headGroup.add(new THREE.Mesh(headStripeGeo, stripeMat));

  const headCreamGeo = mergePartGeometries([
    {
      geo: new THREE.SphereGeometry(0.068, 8, 6),
      pos: [-0.078, -0.04, 0.06],
      scale: [1.1, 0.8, 0.85],
    },
    {
      geo: new THREE.SphereGeometry(0.068, 8, 6),
      pos: [0.078, -0.04, 0.06],
      scale: [1.1, 0.8, 0.85],
    },
    {
      geo: new THREE.SphereGeometry(0.064, 8, 6),
      pos: [0, -0.035, 0.11],
      scale: [1.18, 0.84, 0.9],
    },
  ]);
  headGroup.add(new THREE.Mesh(headCreamGeo, creamMat));

  const innerEarGeo = mergePartGeometries([
    {
      geo: new THREE.ConeGeometry(0.033, 0.072, 4),
      pos: [-0.095, 0.125, 0.022],
      rot: [0, -0.25, 0.28],
    },
    {
      geo: new THREE.ConeGeometry(0.033, 0.072, 4),
      pos: [0.095, 0.125, 0.022],
      rot: [0, 0.25, -0.28],
    },
  ]);
  headGroup.add(new THREE.Mesh(innerEarGeo, earInnerMat));

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.024, 4), noseMat);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, -0.015, 0.166);
  headGroup.add(nose);

  const whiskerParts: Array<{
    geo: THREE.BufferGeometry;
    pos: [number, number, number];
    rot: [number, number, number];
  }> = [];
  for (const side of [-1, 1]) {
    for (let w = -1; w <= 1; w++) {
      whiskerParts.push({
        geo: new THREE.CylinderGeometry(0.0025, 0.001, 0.11, 4),
        pos: [side * 0.088, -0.032 + w * 0.014, 0.12],
        rot: [0, -side * 0.2, Math.PI / 2 + side * w * 0.15],
      });
    }
  }
  headGroup.add(new THREE.Mesh(mergePartGeometries(whiskerParts), whiskerMat));

  const eyeGeo = mergePartGeometries([
    { geo: new THREE.SphereGeometry(0.027, 8, 8), pos: [-0.058, 0.024, 0.12] },
    { geo: new THREE.SphereGeometry(0.027, 8, 8), pos: [0.058, 0.024, 0.12] },
  ]);
  headGroup.add(new THREE.Mesh(eyeGeo, eyeMat));

  const pupilGeo = mergePartGeometries([
    {
      geo: new THREE.SphereGeometry(0.014, 6, 6),
      pos: [-0.059, 0.024, 0.141],
      scale: [0.55, 1.25, 0.8],
    },
    {
      geo: new THREE.SphereGeometry(0.014, 6, 6),
      pos: [0.059, 0.024, 0.141],
      scale: [0.55, 1.25, 0.8],
    },
  ]);
  headGroup.add(new THREE.Mesh(pupilGeo, pupilMat));

  // Plush curved TubeGeometry tail with tabby bands and cream tip
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.16, -0.2);
  group.add(tailPivot);

  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.08, -0.15),
    new THREE.Vector3(0.04, 0.24, -0.23),
    new THREE.Vector3(0.06, 0.39, -0.15),
  ]);
  const tailMesh = new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 12, 0.033, 6, false), furMat);
  tailMesh.castShadow = true;
  tailPivot.add(tailMesh);

  const tailBandsGeo = mergePartGeometries([
    { geo: new THREE.TorusGeometry(0.034, 0.008, 5, 10), pos: [0.01, 0.12, -0.18], rot: [0.9, 0, 0] },
    { geo: new THREE.TorusGeometry(0.034, 0.008, 5, 10), pos: [0.04, 0.25, -0.22], rot: [0.25, 0, 0] },
  ]);
  tailPivot.add(new THREE.Mesh(tailBandsGeo, stripeMat));

  const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.036, 7, 7), creamMat);
  tailTip.position.set(0.06, 0.39, -0.15);
  tailPivot.add(tailTip);

  // Freeze static sub-meshes on cat (only group, headGroup, tailPivot animate)
  group.traverse((child) => {
    if (child !== group && child !== headGroup && child !== tailPivot) {
      child.matrixAutoUpdate = false;
      child.updateMatrix();
    }
  });

  return { group, tailPivot, headGroup, shadow: shadowMesh, eyeMat };
}

export interface TyrchykModelHandle {
  group: THREE.Group;
  headGroup: THREE.Group;
  shadow: THREE.Mesh;
}

/**
 * Grounded composite 3D character ("Тирчик" — cautious 14-year-old teenager hiding in cover)
 * built at y=0 bottom-center in a low crouched teen stance with hoodie, sneakers, backpack,
 * baseball cap, and messy hair bangs (zero facial hair).
 */
export function createTyrchykModel(shadowTex: THREE.Texture): TyrchykModelHandle {
  const group = new THREE.Group();

  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xdab294,
    roughness: 0.72,
    metalness: 0.0,
    envMapIntensity: 0.22,
  });
  const hoodieMat = new THREE.MeshStandardMaterial({
    color: 0x35423c,
    roughness: 0.88,
    metalness: 0.02,
    envMapIntensity: 0.18,
  });
  const hoodTrimMat = new THREE.MeshStandardMaterial({
    color: 0x262e2a,
    roughness: 0.9,
    metalness: 0.02,
    envMapIntensity: 0.16,
  });
  const jeansMat = new THREE.MeshStandardMaterial({
    color: 0x2c3645,
    roughness: 0.86,
    metalness: 0.02,
    envMapIntensity: 0.18,
  });
  const sneakerMat = new THREE.MeshStandardMaterial({
    color: 0x222429,
    roughness: 0.78,
    metalness: 0.04,
    envMapIntensity: 0.22,
  });
  const sneakerSoleMat = new THREE.MeshStandardMaterial({
    color: 0xbcb6aa,
    roughness: 0.75,
    metalness: 0.02,
    envMapIntensity: 0.2,
  });
  const packMat = new THREE.MeshStandardMaterial({
    color: 0x4b3b2d,
    roughness: 0.86,
    metalness: 0.04,
    envMapIntensity: 0.2,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x4a3525,
    roughness: 0.84,
    metalness: 0.02,
    envMapIntensity: 0.18,
  });
  const capMat = new THREE.MeshStandardMaterial({
    color: 0x2b303a,
    roughness: 0.82,
    metalness: 0.04,
    envMapIntensity: 0.22,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0x161210,
    roughness: 0.22,
    metalness: 0.05,
  });

  const shadowMesh = new THREE.Mesh(
    new THREE.CircleGeometry(0.46, 16),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    }),
  );
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.024;
  group.add(shadowMesh);

  // Canvas sneakers & pale rubber soles grounded cleanly at y = 0
  const sneakerGeo = mergePartGeometries([
    { geo: new THREE.BoxGeometry(0.115, 0.068, 0.215), pos: [-0.11, 0.062, 0.04] },
    { geo: new THREE.BoxGeometry(0.115, 0.068, 0.215), pos: [0.11, 0.062, 0.02] },
    { geo: new THREE.CylinderGeometry(0.055, 0.06, 0.07, 8), pos: [-0.11, 0.105, -0.02] },
    { geo: new THREE.CylinderGeometry(0.055, 0.06, 0.07, 8), pos: [0.11, 0.105, -0.04] },
  ]);
  const sneakerMesh = new THREE.Mesh(sneakerGeo, sneakerMat);
  sneakerMesh.castShadow = true;
  sneakerMesh.receiveShadow = true;
  group.add(sneakerMesh);

  const soleGeo = mergePartGeometries([
    { geo: new THREE.BoxGeometry(0.12, 0.028, 0.225), pos: [-0.11, 0.015, 0.042] },
    { geo: new THREE.BoxGeometry(0.12, 0.028, 0.225), pos: [0.11, 0.015, 0.022] },
  ]);
  group.add(new THREE.Mesh(soleGeo, sneakerSoleMat));

  // Crouched teen denim legs (bent shins + angled thighs + slim hips -> lower hiding silhouette!)
  const jeansGeo = mergePartGeometries([
    // Left shin & thigh bent forward in cautious squat
    { geo: new THREE.CylinderGeometry(0.068, 0.056, 0.34, 9), pos: [-0.11, 0.26, 0.055], rot: [0.46, 0, 0] },
    { geo: new THREE.CylinderGeometry(0.082, 0.068, 0.36, 9), pos: [-0.11, 0.44, 0.005], rot: [-0.88, 0, 0] },
    // Right shin & thigh
    { geo: new THREE.CylinderGeometry(0.068, 0.056, 0.34, 9), pos: [0.11, 0.25, 0.035], rot: [0.42, 0, 0] },
    { geo: new THREE.CylinderGeometry(0.082, 0.068, 0.36, 9), pos: [0.11, 0.43, -0.01], rot: [-0.84, 0, 0] },
    // Hips
    { geo: new THREE.BoxGeometry(0.31, 0.14, 0.19), pos: [0, 0.51, -0.07] },
  ]);
  const jeansMesh = new THREE.Mesh(jeansGeo, jeansMat);
  jeansMesh.castShadow = true;
  jeansMesh.receiveShadow = true;
  group.add(jeansMesh);

  // Slim 14-year-old torso hunched forward in an oversized dark hoodie
  const hoodieGeo = mergePartGeometries([
    {
      geo: new THREE.CylinderGeometry(0.145, 0.155, 0.42, 12),
      pos: [0, 0.72, -0.01],
      rot: [0.28, 0, 0],
      scale: [1.12, 1, 0.76],
    },
    // Hooded sweatshirt kangaroo pocket & hem rib
    { geo: new THREE.BoxGeometry(0.24, 0.12, 0.05), pos: [0, 0.61, 0.075], rot: [0.28, 0, 0] },
    // Hunched shoulders & arms tucked in front of knees
    { geo: new THREE.CylinderGeometry(0.054, 0.045, 0.34, 8), pos: [-0.19, 0.72, 0.07], rot: [-0.52, 0.12, 0.16] },
    { geo: new THREE.CylinderGeometry(0.054, 0.045, 0.34, 8), pos: [0.19, 0.72, 0.07], rot: [-0.52, -0.12, -0.16] },
  ]);
  const hoodieMesh = new THREE.Mesh(hoodieGeo, hoodieMat);
  hoodieMesh.castShadow = true;
  hoodieMesh.receiveShadow = true;
  group.add(hoodieMesh);

  // Draped hoodie collar bunched behind neck + cuffs
  const hoodTrimGeo = mergePartGeometries([
    { geo: new THREE.TorusGeometry(0.115, 0.036, 7, 12), pos: [0, 0.91, 0.02], rot: [1.18, 0, 0] },
    { geo: new THREE.CylinderGeometry(0.046, 0.046, 0.05, 8), pos: [-0.17, 0.56, 0.16], rot: [-0.52, 0, 0] },
    { geo: new THREE.CylinderGeometry(0.046, 0.046, 0.05, 8), pos: [0.17, 0.56, 0.16], rot: [-0.52, 0, 0] },
  ]);
  group.add(new THREE.Mesh(hoodTrimGeo, hoodTrimMat));

  // Small daypack / school backpack worn on hunched back
  const packGeo = mergePartGeometries([
    { geo: new THREE.BoxGeometry(0.26, 0.31, 0.13), pos: [0, 0.73, -0.155], rot: [0.28, 0, 0] },
    { geo: new THREE.BoxGeometry(0.21, 0.14, 0.05), pos: [0, 0.68, -0.22], rot: [0.28, 0, 0] },
    { geo: new THREE.BoxGeometry(0.04, 0.24, 0.16), pos: [-0.11, 0.78, -0.04], rot: [0.28, 0, 0] },
    { geo: new THREE.BoxGeometry(0.04, 0.24, 0.16), pos: [0.11, 0.78, -0.04], rot: [0.28, 0, 0] },
  ]);
  const packMesh = new THREE.Mesh(packGeo, packMat);
  packMesh.castShadow = true;
  packMesh.receiveShadow = true;
  group.add(packMesh);

  // Tucked teen hands
  const handsGeo = mergePartGeometries([
    { geo: new THREE.SphereGeometry(0.044, 8, 8), pos: [-0.155, 0.53, 0.185] },
    { geo: new THREE.SphereGeometry(0.044, 8, 8), pos: [0.155, 0.53, 0.185] },
  ]);
  const handsMesh = new THREE.Mesh(handsGeo, skinMat);
  handsMesh.castShadow = true;
  group.add(handsMesh);

  // Youthful 14 y.o. head & smooth face (zero mustache, big nervous eyes, messy hair bangs, tilted baseball cap)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.99, 0.065);
  group.add(headGroup);

  const headGeo = mergePartGeometries([
    { geo: new THREE.CylinderGeometry(0.058, 0.066, 0.09, 8), pos: [0, -0.055, -0.01], rot: [0.2, 0, 0] },
    { geo: new THREE.SphereGeometry(0.118, 12, 10), pos: [0, 0.055, 0.006], scale: [0.92, 1.02, 0.96] },
    { geo: new THREE.SphereGeometry(0.022, 7, 7), pos: [0, 0.042, 0.115], scale: [0.82, 0.95, 0.85] },
    { geo: new THREE.SphereGeometry(0.021, 6, 6), pos: [-0.108, 0.05, 0], scale: [0.55, 1.05, 0.78] },
    { geo: new THREE.SphereGeometry(0.021, 6, 6), pos: [0.108, 0.05, 0], scale: [0.55, 1.05, 0.78] },
  ]);
  const headMesh = new THREE.Mesh(headGeo, skinMat);
  headMesh.castShadow = true;
  headGroup.add(headMesh);

  const eyesGeo = mergePartGeometries([
    { geo: new THREE.SphereGeometry(0.0165, 7, 7), pos: [-0.042, 0.072, 0.102] },
    { geo: new THREE.SphereGeometry(0.0165, 7, 7), pos: [0.042, 0.072, 0.102] },
  ]);
  headGroup.add(new THREE.Mesh(eyesGeo, eyeMat));

  // Youthful thin eyebrows + messy tousled teen hair + side bangs (zero facial hair!)
  const hairGeo = mergePartGeometries([
    { geo: new THREE.BoxGeometry(0.036, 0.01, 0.016), pos: [-0.042, 0.098, 0.104], rot: [0, 0, 0.08] },
    { geo: new THREE.BoxGeometry(0.036, 0.01, 0.016), pos: [0.042, 0.098, 0.104], rot: [0, 0, -0.08] },
    { geo: new THREE.SphereGeometry(0.116, 10, 8), pos: [0, 0.072, -0.024], scale: [1.02, 0.96, 0.94] },
    // Messy front hair tufts peeking out below cap brim
    { geo: new THREE.BoxGeometry(0.048, 0.028, 0.036), pos: [-0.035, 0.118, 0.096], rot: [0.22, 0.18, 0.28] },
    { geo: new THREE.BoxGeometry(0.042, 0.026, 0.034), pos: [0.026, 0.116, 0.098], rot: [0.18, -0.22, -0.24] },
    { geo: new THREE.BoxGeometry(0.038, 0.042, 0.03), pos: [-0.092, 0.088, 0.025], rot: [0.12, 0, 0.15] },
    { geo: new THREE.BoxGeometry(0.038, 0.042, 0.03), pos: [0.092, 0.088, 0.025], rot: [0.12, 0, -0.15] },
  ]);
  const hairMesh = new THREE.Mesh(hairGeo, hairMat);
  hairMesh.castShadow = true;
  headGroup.add(hairMesh);

  // Youthful tilted baseball cap with curved visor
  const capGeo = mergePartGeometries([
    {
      geo: new THREE.SphereGeometry(0.124, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56),
      pos: [0, 0.085, 0],
      rot: [-0.14, 0.08, 0.04],
      scale: [0.96, 0.95, 1.04],
    },
    {
      geo: new THREE.CylinderGeometry(0.12, 0.124, 0.016, 12, 1, false, -Math.PI * 0.42, Math.PI * 0.84),
      pos: [0, 0.114, 0.075],
      rot: [0.12, 0.08, 0.04],
      scale: [0.95, 1, 1.24],
    },
  ]);
  const capMesh = new THREE.Mesh(capGeo, capMat);
  capMesh.castShadow = true;
  headGroup.add(capMesh);

  group.traverse((child) => {
    if (child !== group && child !== headGroup) {
      child.matrixAutoUpdate = false;
      child.updateMatrix();
    }
  });

  return { group, headGroup, shadow: shadowMesh };
}

export interface PigModelHandle {
  group: THREE.Group;
  bodyGroup: THREE.Group;
  legs: THREE.Mesh[];
  shadowCasters: THREE.Mesh[];
  shadow: THREE.Mesh;
  eyeMat: THREE.MeshStandardMaterial;
  bodyMat: THREE.MeshStandardMaterial;
}

let _pigFurTex: THREE.Texture | null = null;

function disposePigShared(): void {
  if (!_pigShared) return;
  _pigShared.hoofMat.dispose();
  _pigShared.scleraMat.dispose();
  _pigShared.tuskMat.dispose();
  _pigShared.shadowMat.dispose();
  _pigShared.hideMap.dispose();
  _pigShared.hideBump.dispose();
  _pigShared.snoutMatCharger.dispose();
  _pigShared.snoutMatStd.dispose();
  _pigShared.spotMatFlanker.dispose();
  _pigShared.armorIronMat.dispose();
  _pigShared.crownGoldMat.dispose();
  _pigShared.legGeo.dispose();
  _pigShared.hoofCapGeo.dispose();
  _pigShared.shadowGeoCharger.dispose();
  _pigShared.shadowGeoBrute.dispose();
  _pigShared.shadowGeoStd.dispose();
  _pigShared.shadowGeoKing.dispose();
  _pigShared.scleraGeo.dispose();
  _pigShared.irisGeo.dispose();
  _pigShared.tuskGeoCharger.dispose();
  _pigShared.tuskGeoBrute.dispose();
  _pigShared.tuskGeoFlanker.dispose();
  _pigShared.tuskGeoKing.dispose();
  _pigShared.spotGeoFlanker.dispose();
  _pigShared.bruteArmorGeo.dispose();
  _pigShared.kingArmorGeo.dispose();
  _pigShared.kingCrownGeo.dispose();
  for (const g of Object.values(_pigShared.staticBodyByArchetype)) g?.dispose();
  for (const g of Object.values(_pigShared.snoutTailByArchetype)) g?.dispose();
  for (const g of Object.values(_pigShared.hoofDetailByArchetype)) g?.dispose();
  _pigShared = null;
}

export function setPigFurTexture(tex: THREE.Texture | null): void {
  if (_pigFurTex === tex) return;
  _pigFurTex = tex;
  disposePigShared();
}

// Shared pig resources to avoid redundant GPU buffer/material uploads across pigs
let _pigShared: {
  hoofMat: THREE.MeshStandardMaterial;
  scleraMat: THREE.MeshStandardMaterial;
  tuskMat: THREE.MeshStandardMaterial;
  shadowMat: THREE.MeshBasicMaterial;
  hideMap: THREE.CanvasTexture;
  hideBump: THREE.CanvasTexture;
  legGeo: THREE.BufferGeometry;
  hoofCapGeo: THREE.BufferGeometry;
  shadowGeoCharger: THREE.BufferGeometry;
  shadowGeoBrute: THREE.BufferGeometry;
  shadowGeoStd: THREE.BufferGeometry;
  shadowGeoKing: THREE.BufferGeometry;
  snoutMatCharger: THREE.MeshStandardMaterial;
  snoutMatStd: THREE.MeshStandardMaterial;
  spotMatFlanker: THREE.MeshStandardMaterial;
  armorIronMat: THREE.MeshStandardMaterial;
  crownGoldMat: THREE.MeshStandardMaterial;
  staticBodyByArchetype: Partial<Record<PigArchetype, THREE.BufferGeometry>>;
  snoutTailByArchetype: Partial<Record<PigArchetype, THREE.BufferGeometry>>;
  hoofDetailByArchetype: Partial<Record<PigArchetype, THREE.BufferGeometry>>;
  scleraGeo: THREE.BufferGeometry;
  irisGeo: THREE.BufferGeometry;
  tuskGeoCharger: THREE.BufferGeometry;
  tuskGeoBrute: THREE.BufferGeometry;
  tuskGeoFlanker: THREE.BufferGeometry;
  tuskGeoKing: THREE.BufferGeometry;
  spotGeoFlanker: THREE.BufferGeometry;
  bruteArmorGeo: THREE.BufferGeometry;
  kingArmorGeo: THREE.BufferGeometry;
  kingCrownGeo: THREE.BufferGeometry;
} | null = null;

function getPigShared(shadowTex: THREE.Texture) {
  if (_pigShared) {
    if (_pigShared.shadowMat.map !== shadowTex) {
      _pigShared.shadowMat.map = shadowTex;
      _pigShared.shadowMat.needsUpdate = true;
    }
    return _pigShared;
  }

  // Subtle neutral grayscale hide & coarse bristle map so pig coats look organic instead of plastic
  const hideSize = 256;
  const hideColorCanvas = document.createElement('canvas');
  hideColorCanvas.width = hideSize;
  hideColorCanvas.height = hideSize;
  const hc = hideColorCanvas.getContext('2d')!;
  const hideBumpCanvas = document.createElement('canvas');
  hideBumpCanvas.width = hideSize;
  hideBumpCanvas.height = hideSize;
  const hb = hideBumpCanvas.getContext('2d')!;
  const hRng = seededNoise(515);

  hc.fillStyle = '#e4e0dc';
  hc.fillRect(0, 0, hideSize, hideSize);
  hb.fillStyle = '#808080';
  hb.fillRect(0, 0, hideSize, hideSize);

  for (let i = 0; i < 650; i++) {
    const x = hRng() * hideSize;
    const y = hRng() * hideSize;
    const r = 2 + hRng() * 9;
    hc.fillStyle = hRng() > 0.45 ? 'rgba(170, 158, 148, 0.14)' : 'rgba(255, 250, 245, 0.14)';
    hc.beginPath();
    hc.arc(x, y, r, 0, Math.PI * 2);
    hc.fill();
  }
  for (let i = 0; i < 1400; i++) {
    const x = hRng() * hideSize;
    const y = hRng() * hideSize;
    const angle = (hRng() - 0.5) * 0.65;
    const len = 6 + hRng() * 14;
    hc.strokeStyle = hRng() > 0.3 ? 'rgba(118, 108, 100, 0.24)' : 'rgba(255, 252, 248, 0.22)';
    hc.lineWidth = 0.8 + hRng() * 0.7;
    hc.beginPath();
    hc.moveTo(x, y);
    hc.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
    hc.stroke();
    hb.strokeStyle = hRng() > 0.4 ? '#b8b8b8' : '#585858';
    hb.lineWidth = 0.8 + hRng() * 0.7;
    hb.beginPath();
    hb.moveTo(x, y);
    hb.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
    hb.stroke();
  }
  const hideMap = new THREE.CanvasTexture(hideColorCanvas);
  hideMap.colorSpace = THREE.SRGBColorSpace;
  hideMap.wrapS = THREE.RepeatWrapping;
  hideMap.wrapT = THREE.RepeatWrapping;
  hideMap.generateMipmaps = true;
  hideMap.minFilter = THREE.LinearMipmapLinearFilter;
  hideMap.magFilter = THREE.LinearFilter;
  hideMap.repeat.set(2, 2);

  const hideBump = new THREE.CanvasTexture(hideBumpCanvas);
  hideBump.wrapS = THREE.RepeatWrapping;
  hideBump.wrapT = THREE.RepeatWrapping;
  hideBump.generateMipmaps = true;
  hideBump.minFilter = THREE.LinearMipmapLinearFilter;
  hideBump.magFilter = THREE.LinearFilter;
  hideBump.repeat.set(2, 2);

  const hoofMat = new THREE.MeshStandardMaterial({
    color: 0x241d19,
    roughness: 0.38,
    metalness: 0.1,
    envMapIntensity: 0.25,
  });
  const scleraMat = new THREE.MeshStandardMaterial({
    color: 0xf4eee6,
    roughness: 0.28,
    metalness: 0.0,
    envMapIntensity: 0.2,
  });
  const tuskMat = new THREE.MeshStandardMaterial({
    color: 0xf7eed9,
    roughness: 0.24,
    metalness: 0.05,
    envMapIntensity: 0.3,
  });
  const snoutMatCharger = new THREE.MeshStandardMaterial({
    color: 0x7a5649,
    roughness: 0.4,
    metalness: 0.0,
    envMapIntensity: 0.25,
  });
  const snoutMatStd = new THREE.MeshStandardMaterial({
    color: 0xe98c8a,
    roughness: 0.4,
    metalness: 0.0,
    envMapIntensity: 0.25,
  });
  const spotMatFlanker = new THREE.MeshStandardMaterial({
    color: 0x4d342a,
    roughness: 0.85,
    metalness: 0.02,
    envMapIntensity: 0.2,
  });
  const armorIronMat = new THREE.MeshStandardMaterial({
    color: 0x484c52,
    roughness: 0.36,
    metalness: 0.86,
    envMapIntensity: 0.95,
  });
  const crownGoldMat = new THREE.MeshStandardMaterial({
    color: 0xdca83a,
    emissive: 0x261700,
    emissiveIntensity: 0.22,
    roughness: 0.28,
    metalness: 0.88,
    envMapIntensity: 1.05,
  });

  // Upper leg + knee bulge (body colored) + separate dark cloven hoof cap
  const legGeo = mergePartGeometries([
    { geo: new THREE.CylinderGeometry(0.084, 0.057, 0.25, 8), pos: [0, 0.01, 0] },
    { geo: new THREE.SphereGeometry(0.068, 7, 7), pos: [0, 0.075, 0.012], scale: [1.0, 0.9, 1.1] },
  ]);
  const hoofCapGeo = new THREE.CylinderGeometry(0.057, 0.064, 0.086, 8);

  const scleraGeo = mergePartGeometries([
    { geo: new THREE.SphereGeometry(0.042, 8, 8), pos: [-0.135, 0.565, 0.585] },
    { geo: new THREE.SphereGeometry(0.042, 8, 8), pos: [0.135, 0.565, 0.585] },
  ]);
  const irisGeo = mergePartGeometries([
    { geo: new THREE.SphereGeometry(0.03, 7, 7), pos: [-0.145, 0.565, 0.61] },
    { geo: new THREE.SphereGeometry(0.03, 7, 7), pos: [0.145, 0.565, 0.61] },
  ]);

  const makeTuskGeo = (tipY: number, radius: number) =>
    mergePartGeometries(
      [-1, 1].map((side) => {
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(side * 0.05, 0.04, 0.04),
          new THREE.Vector3(side * 0.075, tipY, 0.02),
        ]);
        return {
          geo: new THREE.TubeGeometry(curve, 6, radius, 5, false),
          pos: [side * 0.095, 0.42, 0.63] as [number, number, number],
        };
      }),
    );

  // Forged-iron brow & shoulder armor plates for rare Brute boars
  const bruteArmorParts: Parameters<typeof mergePartGeometries>[0] = [
    { geo: new THREE.CylinderGeometry(0.355, 0.365, 0.21, 12, 1, true, -Math.PI * 0.54, Math.PI * 1.08), pos: [0, 0.555, 0.16], rot: [Math.PI / 2, 0, 0] },
    { geo: new THREE.BoxGeometry(0.26, 0.055, 0.13), pos: [0, 0.715, 0.5], rot: [0.24, 0, 0] },
  ];
  for (const side of [-1, 1]) {
    bruteArmorParts.push({
      geo: new THREE.BoxGeometry(0.06, 0.14, 0.28),
      pos: [side * 0.32, 0.52, 0.16],
      rot: [0, 0, side * -0.18],
    });
  }
  const bruteArmorGeo = mergePartGeometries(bruteArmorParts);

  // Forged-iron shoulder armor plates + brow guard for the King of Pigs
  const kingArmorParts: Parameters<typeof mergePartGeometries>[0] = [
    { geo: new THREE.CylinderGeometry(0.355, 0.365, 0.24, 12, 1, true, -Math.PI * 0.62, Math.PI * 1.24), pos: [0, 0.55, 0.16], rot: [Math.PI / 2, 0, 0] },
    { geo: new THREE.BoxGeometry(0.28, 0.06, 0.14), pos: [0, 0.72, 0.5], rot: [0.22, 0, 0] },
  ];
  for (const side of [-1, 1]) {
    kingArmorParts.push({
      geo: new THREE.SphereGeometry(0.16, 8, 7),
      pos: [side * 0.31, 0.53, 0.19],
      scale: [0.46, 0.95, 1.15],
    });
  }
  const kingArmorGeo = mergePartGeometries(kingArmorParts);

  // Hammered brass-gold crown + snout ring for the King of Pigs
  const crownParts: Parameters<typeof mergePartGeometries>[0] = [
    { geo: new THREE.CylinderGeometry(0.135, 0.12, 0.075, 10, 1, true), pos: [0, 0.785, 0.42], rot: [-0.08, 0, 0.07] },
    { geo: new THREE.TorusGeometry(0.128, 0.014, 6, 12), pos: [0, 0.752, 0.422], rot: [Math.PI / 2 - 0.08, 0.07, 0] },
    // Heavy brass nose ring beneath the snout
    { geo: new THREE.TorusGeometry(0.064, 0.013, 6, 12), pos: [0, 0.395, 0.752], rot: [0.2, 0, 0] },
  ];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    crownParts.push({
      geo: new THREE.ConeGeometry(0.026, 0.085, 5),
      pos: [Math.cos(a) * 0.124, 0.855, 0.42 + Math.sin(a) * 0.124],
      rot: [-0.08 + Math.sin(a) * 0.14, 0, 0.07 - Math.cos(a) * 0.14],
    });
  }
  const kingCrownGeo = mergePartGeometries(crownParts);

  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });

  _pigShared = {
    hoofMat,
    scleraMat,
    tuskMat,
    shadowMat,
    hideMap,
    hideBump,
    legGeo,
    hoofCapGeo,
    shadowGeoCharger: new THREE.CircleGeometry(0.7, 16),
    shadowGeoBrute: new THREE.CircleGeometry(0.84, 16),
    shadowGeoStd: new THREE.CircleGeometry(0.58, 16),
    shadowGeoKing: new THREE.CircleGeometry(1.18, 18),
    snoutMatCharger,
    snoutMatStd,
    spotMatFlanker,
    armorIronMat,
    crownGoldMat,
    staticBodyByArchetype: {},
    snoutTailByArchetype: {},
    hoofDetailByArchetype: {},
    scleraGeo,
    irisGeo,
    tuskGeoCharger: makeTuskGeo(0.13, 0.02),
    tuskGeoBrute: makeTuskGeo(0.16, 0.023),
    tuskGeoFlanker: makeTuskGeo(0.08, 0.014),
    tuskGeoKing: makeTuskGeo(0.19, 0.026),
    spotGeoFlanker: mergePartGeometries([
      { geo: new THREE.SphereGeometry(0.15, 8, 8), pos: [0.2, 0.58, -0.06], scale: [0.8, 0.65, 1.2] },
      { geo: new THREE.SphereGeometry(0.13, 8, 8), pos: [-0.18, 0.55, 0.14], scale: [0.8, 0.7, 1.1] },
    ]),
    bruteArmorGeo,
    kingArmorGeo,
    kingCrownGeo,
  };

  return _pigShared;
}

export function disposeSharedModelCaches(): void {
  disposePigShared();
  disposeGunShared();
}

function buildPigStaticBodyGeo(archetype: PigArchetype): THREE.BufferGeometry {
  const isCharger = archetype === 'charger' || archetype === 'brute' || archetype === 'king';
  const isBrute = archetype === 'brute';
  const isKing = archetype === 'king';
  const lathePts = [
    new THREE.Vector2(0.0, -0.5),
    new THREE.Vector2(0.18, -0.46),
    new THREE.Vector2(0.3, -0.3),
    new THREE.Vector2(0.34, -0.05),
    new THREE.Vector2(0.35, 0.18),
    new THREE.Vector2(0.31, 0.36),
    new THREE.Vector2(0.22, 0.47),
    new THREE.Vector2(0.0, 0.5),
  ];
  const torsoGeo = new THREE.LatheGeometry(lathePts, 14);
  torsoGeo.rotateX(Math.PI / 2);

  const earShape = new THREE.Shape();
  earShape.moveTo(0, 0);
  earShape.quadraticCurveTo(0.09, 0.04, 0.06, 0.18);
  earShape.quadraticCurveTo(0, 0.22, -0.06, 0.16);
  earShape.quadraticCurveTo(-0.08, 0.04, 0, 0);
  const earBaseGeo = new THREE.ExtrudeGeometry(earShape, {
    depth: 0.025,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.01,
    bevelSegments: 1,
  });
  earBaseGeo.center();

  const parts: Parameters<typeof mergePartGeometries>[0] = [
    { geo: torsoGeo, pos: [0, 0.48, 0], scale: isKing ? [1.04, 1.08, 1.04] : isBrute ? [1.02, 1.05, 1.02] : [0.95, 1.02, 1.0] },
    { geo: new THREE.SphereGeometry(0.255, 12, 10), pos: [0, 0.51, 0.44], scale: isBrute ? [1.02, 0.98, 1.1] : [0.96, 0.94, 1.08] },
    { geo: new THREE.SphereGeometry(0.11, 8, 6), pos: [-0.13, 0.39, 0.46] },
    { geo: new THREE.SphereGeometry(0.11, 8, 6), pos: [0.13, 0.39, 0.46] },
    {
      geo: new THREE.CylinderGeometry(0.135, 0.175, 0.22, 10),
      pos: [0, 0.46, 0.61],
      rot: [Math.PI / 2, 0, 0],
    },
    {
      geo: earBaseGeo.clone(),
      pos: [-0.175, 0.68, 0.38],
      rot: [isCharger ? 0.3 : 0.72, -0.25, 0.55],
    },
    {
      geo: earBaseGeo,
      pos: [0.175, 0.68, 0.38],
      rot: [isCharger ? 0.3 : 0.72, 0.25, -0.55],
    },
  ];

  if (isCharger) {
    parts.push({
      geo: new THREE.SphereGeometry(isKing ? 0.35 : isBrute ? 0.33 : 0.31, 10, 8),
      pos: [0, isKing ? 0.56 : 0.54, 0.22],
      scale: isKing ? [1.02, 1.12, 1.02] : isBrute ? [0.98, 1.1, 0.98] : [0.92, 1.06, 0.95],
    });
  }

  return mergePartGeometries(parts);
}

function buildPigSnoutAndTailGeo(): THREE.BufferGeometry {
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.52, -0.46),
    new THREE.Vector3(0.05, 0.58, -0.54),
    new THREE.Vector3(-0.04, 0.64, -0.53),
    new THREE.Vector3(0.04, 0.7, -0.58),
  ]);
  return mergePartGeometries([
    {
      geo: new THREE.CylinderGeometry(0.118, 0.125, 0.065, 12),
      pos: [0, 0.455, 0.72],
      rot: [Math.PI / 2, 0, 0],
    },
    {
      geo: new THREE.TorusGeometry(0.112, 0.016, 6, 12),
      pos: [0, 0.455, 0.742],
    },
    {
      geo: new THREE.TubeGeometry(tailCurve, 10, 0.022, 5, false),
    },
  ]);
}

function buildPigHoofDetailGeo(isCharger: boolean, isKing = false): THREE.BufferGeometry {
  const parts: Parameters<typeof mergePartGeometries>[0] = [
    { geo: new THREE.SphereGeometry(0.022, 6, 6), pos: [-0.044, 0.455, 0.754], scale: [0.68, 1.15, 0.35] },
    { geo: new THREE.SphereGeometry(0.022, 6, 6), pos: [0.044, 0.455, 0.754], scale: [0.68, 1.15, 0.35] },
  ];
  if (isCharger || isKing) {
    const spineCount = isKing ? 8 : 6;
    for (let i = 0; i < spineCount; i++) {
      parts.push({
        geo: new THREE.ConeGeometry(isKing ? 0.068 : 0.055, isKing ? 0.2 : 0.15, 5),
        pos: [0, (isKing ? 0.89 : 0.84) - i * 0.016, 0.33 - i * 0.105],
        rot: [-0.35, 0, 0],
      });
    }
    for (const side of [-1, 1]) {
      parts.push({
        geo: new THREE.BoxGeometry(0.09, 0.025, 0.05),
        pos: [side * 0.132, 0.615, 0.59],
        rot: [0, 0, side * 0.35],
      });
    }
  }
  return mergePartGeometries(parts);
}

/**
 * High-craft composite pig/boar/King-of-Pigs model optimized via geometry batching
 * and shared buffers, while keeping animated trotters, hit-flash bodyMat, and telegraph eyeMat.
 */
export function createPigModel(
  archetype: PigArchetype,
  shadowTex: THREE.Texture,
): PigModelHandle {
  const shared = getPigShared(shadowTex);
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const isKing = archetype === 'king';
  const isBrute = archetype === 'brute';
  const isCharger = archetype === 'charger';
  const isFlanker = archetype === 'flanker';

  const baseColor = isKing
    ? 0x2f211c
    : isBrute
      ? 0x322621
      : isCharger
        ? 0x4c372d
        : isFlanker
          ? 0xa97461
          : 0xe8a5a1;

  const useFurPhoto = (isKing || isBrute || isCharger || isFlanker) && _pigFurTex !== null;
  const bodyMat = new THREE.MeshStandardMaterial({
    color: useFurPhoto ? (isKing ? 0x7b5d50 : isBrute ? 0x6a554c : isCharger ? 0xb89c8a : 0xd9b3a3) : baseColor,
    map: useFurPhoto ? _pigFurTex! : shared.hideMap,
    bumpMap: shared.hideBump,
    bumpScale: isKing ? 0.03 : isBrute ? 0.026 : isCharger ? 0.022 : 0.012,
    roughness: isKing || isBrute || isCharger ? 0.9 : 0.72,
    metalness: 0.02,
    envMapIntensity: 0.2,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: isKing ? 0x4a1d14 : isBrute ? 0x422014 : isCharger ? 0x3b2416 : isFlanker ? 0x2e2118 : 0x261a14,
    emissive: isKing ? 0x3a0f08 : 0x000000,
    emissiveIntensity: isKing ? 0.08 : 0.0,
    roughness: 0.16,
    metalness: 0.08,
  });

  // Contact shadow (shared material across all pigs)
  const shadowMesh = new THREE.Mesh(
    isKing
      ? shared.shadowGeoKing
      : isBrute
        ? shared.shadowGeoBrute
        : isCharger
          ? shared.shadowGeoCharger
          : shared.shadowGeoStd,
    shared.shadowMat,
  );
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.024;
  group.add(shadowMesh);

  const scaleFactor = isKing ? 1.88 : isBrute ? 1.38 : isCharger ? 1.16 : isFlanker ? 0.99 : 0.94;
  bodyGroup.scale.setScalar(scaleFactor);

  // Cached static body mesh
  if (!shared.staticBodyByArchetype[archetype]) {
    shared.staticBodyByArchetype[archetype] = buildPigStaticBodyGeo(archetype);
  }
  const bodyMesh = new THREE.Mesh(shared.staticBodyByArchetype[archetype]!, bodyMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  bodyGroup.add(bodyMesh);

  // Flanker dappled spots
  if (isFlanker) {
    bodyGroup.add(new THREE.Mesh(shared.spotGeoFlanker, shared.spotMatFlanker));
  }

  // Snout & tail merged
  if (!shared.snoutTailByArchetype[archetype]) {
    shared.snoutTailByArchetype[archetype] = buildPigSnoutAndTailGeo();
  }
  bodyGroup.add(
    new THREE.Mesh(
      shared.snoutTailByArchetype[archetype]!,
      isKing || isBrute || isCharger ? shared.snoutMatCharger : shared.snoutMatStd,
    ),
  );

  // Nostrils, mane tufts & angry brow merged
  if (!shared.hoofDetailByArchetype[archetype]) {
    shared.hoofDetailByArchetype[archetype] = buildPigHoofDetailGeo(
      isCharger || isBrute,
      isKing,
    );
  }
  bodyGroup.add(new THREE.Mesh(shared.hoofDetailByArchetype[archetype]!, shared.hoofMat));

  // Eyes (sclera + iris)
  bodyGroup.add(new THREE.Mesh(shared.scleraGeo, shared.scleraMat));
  bodyGroup.add(new THREE.Mesh(shared.irisGeo, eyeMat));

  // Tusks
  if (isKing || isBrute || isCharger || isFlanker) {
    bodyGroup.add(
      new THREE.Mesh(
        isKing
          ? shared.tuskGeoKing
          : isBrute
            ? shared.tuskGeoBrute
            : isCharger
              ? shared.tuskGeoCharger
              : shared.tuskGeoFlanker,
        shared.tuskMat,
      ),
    );
  }

  const extraCasters: THREE.Mesh[] = [];
  if (isBrute) {
    const bruteArmorMesh = new THREE.Mesh(shared.bruteArmorGeo, shared.armorIronMat);
    bruteArmorMesh.castShadow = true;
    bruteArmorMesh.receiveShadow = true;
    bodyGroup.add(bruteArmorMesh);
    extraCasters.push(bruteArmorMesh);
  }
  if (isKing) {
    const armorMesh = new THREE.Mesh(shared.kingArmorGeo, shared.armorIronMat);
    armorMesh.castShadow = true;
    armorMesh.receiveShadow = true;
    bodyGroup.add(armorMesh);
    extraCasters.push(armorMesh);

    const crownMesh = new THREE.Mesh(shared.kingCrownGeo, shared.crownGoldMat);
    crownMesh.castShadow = true;
    crownMesh.receiveShadow = true;
    bodyGroup.add(crownMesh);
    extraCasters.push(crownMesh);
  }

  // Four jointed trotters with dark cloven hoof caps
  const legs: THREE.Mesh[] = [];
  const legOffsets: Array<[number, number]> = [
    [-0.175, 0.25],
    [0.175, 0.25],
    [-0.18, -0.25],
    [0.18, -0.25],
  ];
  for (const [lx, lz] of legOffsets) {
    const leg = new THREE.Mesh(shared.legGeo, bodyMat);
    leg.position.set(lx, 0.19, lz);
    leg.castShadow = true;
    leg.receiveShadow = true;
    const hoofCap = new THREE.Mesh(shared.hoofCapGeo, shared.hoofMat);
    hoofCap.position.set(0, -0.145, 0.008);
    hoofCap.matrixAutoUpdate = false;
    hoofCap.updateMatrix();
    leg.add(hoofCap);
    bodyGroup.add(leg);
    legs.push(leg);
  }

  // Freeze static sub-meshes on pig (group, bodyGroup, and 4 legs remain dynamic)
  const legSet = new Set<THREE.Object3D>(legs);
  bodyGroup.traverse((child) => {
    if (child !== bodyGroup && !legSet.has(child)) {
      child.matrixAutoUpdate = false;
      child.updateMatrix();
    }
  });
  shadowMesh.matrixAutoUpdate = false;
  shadowMesh.updateMatrix();

  return {
    group,
    bodyGroup,
    legs,
    shadowCasters: [bodyMesh, ...extraCasters, ...legs],
    shadow: shadowMesh,
    eyeMat,
    bodyMat,
  };
}

interface CachedGunGeos {
  walnut?: THREE.BufferGeometry;
  steel?: THREE.BufferGeometry;
  dark?: THREE.BufferGeometry;
  brass?: THREE.BufferGeometry;
  bore?: THREE.BufferGeometry;
  gripPanel?: THREE.BufferGeometry;
  flashPos: [number, number, number];
  flashScale: number;
}

let _gunShared: {
  walnutMap: THREE.CanvasTexture;
  walnutBump: THREE.CanvasTexture;
  checkeredBump: THREE.CanvasTexture;
  steelMap: THREE.CanvasTexture;
  walnutMats: Record<WeaponId, THREE.MeshStandardMaterial>;
  gripCheckeredMat: THREE.MeshStandardMaterial;
  steelMat: THREE.MeshStandardMaterial;
  darkSteelMat: THREE.MeshStandardMaterial;
  boreMat: THREE.MeshStandardMaterial;
  brassMat: THREE.MeshStandardMaterial;
  flashMat: THREE.MeshBasicMaterial;
  flashPlaneGeo: THREE.PlaneGeometry;
  flashCoreGeo: THREE.SphereGeometry;
  byWeapon: Partial<Record<WeaponId, CachedGunGeos>>;
} | null = null;

function disposeGunShared(): void {
  if (!_gunShared) return;
  _gunShared.walnutMap.dispose();
  _gunShared.walnutBump.dispose();
  _gunShared.checkeredBump.dispose();
  _gunShared.steelMap.dispose();
  Object.values(_gunShared.walnutMats).forEach((m) => m.dispose());
  _gunShared.gripCheckeredMat.dispose();
  _gunShared.steelMat.dispose();
  _gunShared.darkSteelMat.dispose();
  _gunShared.boreMat.dispose();
  _gunShared.brassMat.dispose();
  _gunShared.flashMat.dispose();
  _gunShared.flashPlaneGeo.dispose();
  _gunShared.flashCoreGeo.dispose();
  for (const entry of Object.values(_gunShared.byWeapon)) {
    if (!entry) continue;
    entry.walnut?.dispose();
    entry.steel?.dispose();
    entry.dark?.dispose();
    entry.brass?.dispose();
    entry.bore?.dispose();
    entry.gripPanel?.dispose();
  }
  _gunShared = null;
}

function createWeaponTextures() {
  const rng = seededNoise(642);

  // Hand-rubbed walnut grain diffuse & bump
  const wCanvas = document.createElement('canvas');
  wCanvas.width = 256;
  wCanvas.height = 128;
  const wc = wCanvas.getContext('2d')!;
  const wbCanvas = document.createElement('canvas');
  wbCanvas.width = 256;
  wbCanvas.height = 128;
  const wbc = wbCanvas.getContext('2d')!;

  wc.fillStyle = '#a87d56';
  wc.fillRect(0, 0, 256, 128);
  wbc.fillStyle = '#808080';
  wbc.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 90; i++) {
    const y = (i / 90) * 128;
    const wave = Math.sin(i * 0.45) * 4;
    wc.strokeStyle = i % 3 === 0 ? 'rgba(64, 34, 14, 0.34)' : 'rgba(196, 148, 100, 0.24)';
    wc.lineWidth = 1.6 + rng() * 1.4;
    wc.beginPath();
    wc.moveTo(0, y);
    wc.bezierCurveTo(85, y + wave, 170, y - wave, 256, y);
    wc.stroke();

    wbc.strokeStyle = i % 2 === 0 ? 'rgba(110,110,110,0.4)' : 'rgba(148,148,148,0.4)';
    wbc.lineWidth = 1.5;
    wbc.beginPath();
    wbc.moveTo(0, y);
    wbc.bezierCurveTo(85, y + wave, 170, y - wave, 256, y);
    wbc.stroke();
  }

  const walnutMap = new THREE.CanvasTexture(wCanvas);
  walnutMap.colorSpace = THREE.SRGBColorSpace;
  walnutMap.wrapS = THREE.RepeatWrapping;
  walnutMap.wrapT = THREE.RepeatWrapping;
  walnutMap.generateMipmaps = true;
  walnutMap.minFilter = THREE.LinearMipmapLinearFilter;

  const walnutBump = new THREE.CanvasTexture(wbCanvas);
  walnutBump.wrapS = THREE.RepeatWrapping;
  walnutBump.wrapT = THREE.RepeatWrapping;
  walnutBump.generateMipmaps = true;
  walnutBump.minFilter = THREE.LinearMipmapLinearFilter;

  // Diamond checkered grip bump
  const cCanvas = document.createElement('canvas');
  cCanvas.width = 128;
  cCanvas.height = 128;
  const cc = cCanvas.getContext('2d')!;
  cc.fillStyle = '#888888';
  cc.fillRect(0, 0, 128, 128);
  cc.strokeStyle = '#484848';
  cc.lineWidth = 1.5;
  for (let i = -128; i < 256; i += 8) {
    cc.beginPath();
    cc.moveTo(i, 0);
    cc.lineTo(i + 128, 128);
    cc.stroke();
    cc.beginPath();
    cc.moveTo(i + 128, 0);
    cc.lineTo(i, 128);
    cc.stroke();
  }
  const checkeredBump = new THREE.CanvasTexture(cCanvas);
  checkeredBump.wrapS = THREE.RepeatWrapping;
  checkeredBump.wrapT = THREE.RepeatWrapping;
  checkeredBump.repeat.set(3, 3);

  // Brushed blued gunmetal texture
  const sCanvas = document.createElement('canvas');
  sCanvas.width = 256;
  sCanvas.height = 128;
  const sc = sCanvas.getContext('2d')!;
  sc.fillStyle = '#b4bcc6';
  sc.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 120; i++) {
    const y = rng() * 128;
    sc.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(20,24,30,0.09)';
    sc.fillRect(0, y, 256, 1.2);
  }
  const steelMap = new THREE.CanvasTexture(sCanvas);
  steelMap.colorSpace = THREE.SRGBColorSpace;
  steelMap.wrapS = THREE.RepeatWrapping;
  steelMap.wrapT = THREE.RepeatWrapping;

  return { walnutMap, walnutBump, checkeredBump, steelMap };
}

function getGunShared() {
  if (_gunShared) return _gunShared;
  const { walnutMap, walnutBump, checkeredBump, steelMap } = createWeaponTextures();
  _gunShared = {
    walnutMap,
    walnutBump,
    checkeredBump,
    steelMap,
    walnutMats: {
      shotgun: new THREE.MeshStandardMaterial({
        color: 0x8d4e29,
        map: walnutMap,
        bumpMap: walnutBump,
        bumpScale: 0.008,
        roughness: 0.48,
        metalness: 0.04,
        envMapIntensity: 0.45,
      }),
      revolver: new THREE.MeshStandardMaterial({
        color: 0x673a1f,
        map: walnutMap,
        bumpMap: walnutBump,
        bumpScale: 0.008,
        roughness: 0.5,
        metalness: 0.04,
        envMapIntensity: 0.42,
      }),
      carbine: new THREE.MeshStandardMaterial({
        color: 0x7b4725,
        map: walnutMap,
        bumpMap: walnutBump,
        bumpScale: 0.008,
        roughness: 0.48,
        metalness: 0.04,
        envMapIntensity: 0.45,
      }),
    },
    gripCheckeredMat: new THREE.MeshStandardMaterial({
      color: 0x452714,
      map: walnutMap,
      bumpMap: checkeredBump,
      bumpScale: 0.014,
      roughness: 0.78,
      metalness: 0.04,
    }),
    steelMat: new THREE.MeshStandardMaterial({
      color: 0x353c47,
      map: steelMap,
      roughness: 0.24,
      metalness: 0.9,
      envMapIntensity: 1.35,
    }),
    darkSteelMat: new THREE.MeshStandardMaterial({
      color: 0x1b1f26,
      map: steelMap,
      roughness: 0.34,
      metalness: 0.84,
      envMapIntensity: 1.05,
    }),
    boreMat: new THREE.MeshStandardMaterial({
      color: 0x070709,
      roughness: 0.92,
      metalness: 0.1,
    }),
    brassMat: new THREE.MeshStandardMaterial({
      color: 0xdfb152,
      roughness: 0.18,
      metalness: 0.92,
      envMapIntensity: 1.4,
    }),
    flashMat: new THREE.MeshBasicMaterial({
      color: 0xffd275,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
    }),
    flashPlaneGeo: new THREE.PlaneGeometry(0.16, 0.16),
    flashCoreGeo: new THREE.SphereGeometry(0.032, 6, 6),
    byWeapon: {},
  };
  return _gunShared;
}

function buildGunCacheEntry(weaponId: WeaponId): CachedGunGeos {
  const walnutParts: Parameters<typeof mergePartGeometries>[0] = [];
  const steelParts: Parameters<typeof mergePartGeometries>[0] = [];
  const darkParts: Parameters<typeof mergePartGeometries>[0] = [];
  const brassParts: Parameters<typeof mergePartGeometries>[0] = [];
  const boreParts: Parameters<typeof mergePartGeometries>[0] = [];
  let gripPanelGeo: THREE.BufferGeometry | undefined;
  let flashPos: [number, number, number] = [0, 0.03, -0.58];
  let flashScale = 1.0;

  if (weaponId === 'shotgun') {
    // Sculpted sawed-off walnut pistol grip + curved wrist
    const stockShape = new THREE.Shape();
    stockShape.moveTo(-0.02, 0.024);
    stockShape.quadraticCurveTo(0.065, 0.018, 0.135, -0.028);
    stockShape.quadraticCurveTo(0.195, -0.062, 0.215, -0.118);
    stockShape.lineTo(0.11, -0.14);
    stockShape.quadraticCurveTo(0.06, -0.082, 0.02, -0.045);
    stockShape.closePath();

    const stockGeo = new THREE.ExtrudeGeometry(stockShape, {
      depth: 0.046,
      bevelEnabled: true,
      bevelThickness: 0.009,
      bevelSize: 0.007,
      bevelSegments: 2,
    });
    stockGeo.rotateY(-Math.PI / 2);
    stockGeo.translate(0.023, 0.006, 0.055);
    walnutParts.push({ geo: stockGeo });

    // Contoured beaver-tail forend + diamond checkered grip insert
    walnutParts.push({
      geo: new THREE.CylinderGeometry(0.034, 0.038, 0.27, 12),
      pos: [0, -0.006, -0.18],
      rot: [Math.PI / 2, 0, 0],
      scale: [1.14, 1, 0.68],
    });
    gripPanelGeo = mergePartGeometries([
      {
        geo: new THREE.CylinderGeometry(0.036, 0.038, 0.14, 10),
        pos: [0, -0.008, -0.18],
        rot: [Math.PI / 2, 0, 0],
        scale: [1.16, 1, 0.7],
      },
      {
        geo: new THREE.BoxGeometry(0.05, 0.044, 0.072),
        pos: [0, -0.052, 0.148],
        rot: [0.55, 0, 0],
      },
    ]);

    // Brass buttcap, forend latch, sideplates, dual hammers & front bead sight
    brassParts.push({
      geo: new THREE.BoxGeometry(0.054, 0.018, 0.108),
      pos: [0, -0.122, 0.218],
      rot: [0.22, 0, 0],
    });
    brassParts.push({ geo: new THREE.BoxGeometry(0.07, 0.013, 0.024), pos: [0, -0.016, -0.22] });
    brassParts.push({ geo: new THREE.SphereGeometry(0.0085, 8, 8), pos: [0, 0.059, -0.545] });
    brassParts.push({
      geo: new THREE.CylinderGeometry(0.012, 0.012, 0.014, 8),
      pos: [0, 0.042, 0.028],
    });

    const guardCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, -0.038),
      new THREE.Vector3(0, -0.035, -0.015),
      new THREE.Vector3(0, -0.038, 0.03),
      new THREE.Vector3(0, 0, 0.048),
    ]);
    brassParts.push({
      geo: new THREE.TubeGeometry(guardCurve, 10, 0.0055, 6, false),
      pos: [0, -0.024, 0.045],
    });

    for (const side of [-1, 1]) {
      brassParts.push({
        geo: new THREE.BoxGeometry(0.006, 0.046, 0.102),
        pos: [side * 0.041, 0.008, 0.02],
      });
      const hammerCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, 0.034, 0.015),
        new THREE.Vector3(0, 0.044, -0.014),
      ]);
      brassParts.push({
        geo: new THREE.TubeGeometry(hammerCurve, 8, 0.007, 6, false),
        pos: [side * 0.024, 0.034, 0.044],
      });
    }

    // Boxlock steel receiver, hinge pin knuckle, twin tapered barrels & muzzle ring
    steelParts.push({ geo: new THREE.BoxGeometry(0.08, 0.072, 0.16), pos: [0, 0.008, 0.015] });
    steelParts.push({
      geo: new THREE.CylinderGeometry(0.016, 0.016, 0.084, 10),
      pos: [0, 0.008, -0.056],
      rot: [0, 0, Math.PI / 2],
    });

    const barrelPts = [
      new THREE.Vector2(0.0235, 0),
      new THREE.Vector2(0.0225, 0.14),
      new THREE.Vector2(0.0198, 0.49),
      new THREE.Vector2(0.0188, 0.525),
    ];
    const barrelGeo = new THREE.LatheGeometry(barrelPts, 14);
    barrelGeo.rotateX(-Math.PI / 2);
    for (const side of [-1, 1]) {
      steelParts.push({ geo: barrelGeo.clone(), pos: [side * 0.021, 0.03, -0.045] });
      boreParts.push({
        geo: new THREE.CircleGeometry(0.0135, 10),
        pos: [side * 0.021, 0.03, -0.571],
        rot: [0, Math.PI, 0],
      });
    }
    barrelGeo.dispose();

    // Raised ventilated top rib, under-barrel lug, top tang, angled break lever & double triggers
    darkParts.push({ geo: new THREE.BoxGeometry(0.018, 0.012, 0.52), pos: [0, 0.049, -0.31] });
    darkParts.push({ geo: new THREE.BoxGeometry(0.018, 0.014, 0.46), pos: [0, 0.012, -0.29] });
    darkParts.push({
      geo: new THREE.BoxGeometry(0.012, 0.009, 0.062),
      pos: [0.004, 0.052, 0.068],
      rot: [0, -0.2, 0],
    });
    for (const tz of [0.032, 0.052]) {
      darkParts.push({
        geo: new THREE.BoxGeometry(0.005, 0.024, 0.008),
        pos: [0, -0.038, tz],
        rot: [0.26, 0, 0],
      });
    }

    flashPos = [0, 0.03, -0.595];
    flashScale = 1.38;
  } else if (weaponId === 'revolver') {
    // Classic Nagant M1895 flared grip + diamond checkered grip panels + lanyard loop
    const gripShape = new THREE.Shape();
    gripShape.moveTo(0, 0.005);
    gripShape.lineTo(0.06, -0.004);
    gripShape.quadraticCurveTo(0.088, -0.072, 0.114, -0.145);
    gripShape.lineTo(0.042, -0.152);
    gripShape.quadraticCurveTo(0.026, -0.078, 0, -0.035);
    gripShape.closePath();

    const gripGeo = new THREE.ExtrudeGeometry(gripShape, {
      depth: 0.034,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.005,
      bevelSegments: 2,
    });
    gripGeo.rotateY(-Math.PI / 2);
    gripGeo.translate(0.017, -0.005, 0.05);
    walnutParts.push({ geo: gripGeo });

    gripPanelGeo = mergePartGeometries([
      {
        geo: new THREE.BoxGeometry(0.044, 0.095, 0.044),
        pos: [0, -0.078, 0.108],
        rot: [0.35, 0, 0],
      },
    ]);

    brassParts.push({
      geo: new THREE.BoxGeometry(0.045, 0.018, 0.072),
      pos: [0, -0.148, 0.126],
      rot: [0.12, 0, 0],
    });
    brassParts.push({
      geo: new THREE.TorusGeometry(0.013, 0.0032, 6, 12),
      pos: [0, -0.168, 0.132],
    });
    brassParts.push({
      geo: new THREE.CylinderGeometry(0.008, 0.008, 0.048, 8),
      pos: [0, -0.075, 0.11],
      rot: [0, 0, Math.PI / 2],
    });
    // Cylinder star collar, ramped front sight, loading gate & trigger guard
    brassParts.push({
      geo: new THREE.CylinderGeometry(0.024, 0.024, 0.01, 12),
      pos: [0, 0.024, 0.03],
      rot: [Math.PI / 2, 0, 0],
    });
    brassParts.push({ geo: new THREE.BoxGeometry(0.006, 0.024, 0.024), pos: [0, 0.057, -0.34] });
    brassParts.push({ geo: new THREE.BoxGeometry(0.016, 0.028, 0.032), pos: [0.024, 0.018, 0.018] });
    const guardCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.02, -0.022),
      new THREE.Vector3(0, -0.056, -0.002),
      new THREE.Vector3(0, -0.054, 0.034),
      new THREE.Vector3(0, -0.02, 0.046),
    ]);
    brassParts.push({ geo: new THREE.TubeGeometry(guardCurve, 10, 0.0052, 6, false) });

    // Frame, top strap + rear notch, recoil shield, stepped 7-shot fluted cylinder & octagonal barrel
    steelParts.push({ geo: new THREE.BoxGeometry(0.038, 0.042, 0.165), pos: [0, -0.005, -0.005] });
    steelParts.push({ geo: new THREE.BoxGeometry(0.032, 0.016, 0.148), pos: [0, 0.057, -0.01] });
    steelParts.push({
      geo: new THREE.CylinderGeometry(0.036, 0.036, 0.028, 14),
      pos: [0, 0.025, 0.048],
      rot: [Math.PI / 2, 0, 0],
    });
    steelParts.push({
      geo: new THREE.CylinderGeometry(0.036, 0.036, 0.072, 14),
      pos: [0, 0.024, -0.01],
      rot: [Math.PI / 2, 0, 0],
    });
    steelParts.push({
      geo: new THREE.CylinderGeometry(0.017, 0.022, 0.295, 8),
      pos: [0, 0.033, -0.22],
      rot: [Math.PI / 2, 0, 0],
    });
    // Ejector rod housing tube alongside right/lower barrel
    steelParts.push({
      geo: new THREE.CylinderGeometry(0.01, 0.01, 0.22, 8),
      pos: [0.012, 0.01, -0.18],
      rot: [Math.PI / 2, 0, 0],
    });

    // 7 dark cylinder flutes, hollow ejector rod + knurled tip, spur hammer & trigger
    for (let i = 0; i < 7; i++) {
      const a = (i * Math.PI * 2) / 7;
      darkParts.push({
        geo: new THREE.CylinderGeometry(0.0068, 0.0068, 0.052, 6),
        pos: [Math.cos(a) * 0.0325, 0.024 + Math.sin(a) * 0.0325, -0.01],
        rot: [Math.PI / 2, 0, 0],
      });
    }
    const hammerCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.03, 0.048),
      new THREE.Vector3(0, 0.07, 0.068),
      new THREE.Vector3(0, 0.076, 0.09),
    ]);
    darkParts.push({ geo: new THREE.TubeGeometry(hammerCurve, 8, 0.007, 6, false) });
    darkParts.push({
      geo: new THREE.CylinderGeometry(0.006, 0.006, 0.25, 8),
      pos: [0, 0.008, -0.195],
      rot: [Math.PI / 2, 0, 0],
    });
    darkParts.push({
      geo: new THREE.CylinderGeometry(0.011, 0.011, 0.014, 10),
      pos: [0, 0.008, -0.32],
      rot: [Math.PI / 2, 0, 0],
    });
    darkParts.push({
      geo: new THREE.BoxGeometry(0.005, 0.024, 0.008),
      pos: [0, -0.036, 0.012],
      rot: [0.25, 0, 0],
    });

    boreParts.push({
      geo: new THREE.CircleGeometry(0.0105, 10),
      pos: [0, 0.033, -0.369],
      rot: [0, Math.PI, 0],
    });

    flashPos = [0, 0.033, -0.388];
    flashScale = 0.92;
  } else {
    // Cavalry Bolt-Action Carbine with sculpted stock, handguard, barrel bands & tangent sights
    const stockShape = new THREE.Shape();
    stockShape.moveTo(0, 0.026);
    stockShape.lineTo(0.082, 0.024);
    stockShape.lineTo(0.365, 0.01);
    stockShape.lineTo(0.375, -0.108);
    stockShape.quadraticCurveTo(0.24, -0.075, 0.14, -0.068);
    stockShape.quadraticCurveTo(0.082, -0.084, 0.056, -0.046);
    stockShape.lineTo(0, -0.026);
    stockShape.closePath();

    const stockGeo = new THREE.ExtrudeGeometry(stockShape, {
      depth: 0.042,
      bevelEnabled: true,
      bevelThickness: 0.007,
      bevelSize: 0.006,
      bevelSegments: 2,
    });
    stockGeo.rotateY(-Math.PI / 2);
    stockGeo.translate(0.021, 0, 0.02);
    walnutParts.push({ geo: stockGeo });
    walnutParts.push({
      geo: new THREE.CylinderGeometry(0.028, 0.033, 0.44, 12),
      pos: [0, 0.009, -0.195],
      rot: [Math.PI / 2, 0, 0],
      scale: [0.95, 1, 1.06],
    });
    // Upper wooden barrel handguard
    walnutParts.push({
      geo: new THREE.CylinderGeometry(0.021, 0.024, 0.28, 10, 1, false, -Math.PI * 0.4, Math.PI * 0.8),
      pos: [0, 0.034, -0.25],
      rot: [Math.PI / 2, 0, 0],
    });
    gripPanelGeo = mergePartGeometries([
      {
        geo: new THREE.BoxGeometry(0.046, 0.044, 0.082),
        pos: [0, -0.034, 0.095],
        rot: [0.42, 0, 0],
      },
    ]);

    // Brass buttplate, twin barrel bands, sling swivels, front post & curved trigger guard
    brassParts.push({ geo: new THREE.BoxGeometry(0.048, 0.12, 0.018), pos: [0, -0.048, 0.395] });
    for (const bz of [-0.145, -0.375]) {
      brassParts.push({ geo: new THREE.BoxGeometry(0.056, 0.06, 0.024), pos: [0, 0.019, bz] });
    }
    brassParts.push({
      geo: new THREE.TorusGeometry(0.012, 0.0028, 5, 10),
      pos: [0, -0.02, -0.375],
      rot: [0, Math.PI / 2, 0],
    });
    brassParts.push({
      geo: new THREE.TorusGeometry(0.012, 0.0028, 5, 10),
      pos: [0, -0.088, 0.27],
      rot: [0, Math.PI / 2, 0],
    });
    brassParts.push({ geo: new THREE.BoxGeometry(0.005, 0.019, 0.015), pos: [0, 0.058, -0.665] });
    const guardCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.012, -0.022),
      new THREE.Vector3(0, -0.05, 0.004),
      new THREE.Vector3(0, -0.046, 0.044),
      new THREE.Vector3(0, -0.015, 0.054),
    ]);
    brassParts.push({ geo: new THREE.TubeGeometry(guardCurve, 10, 0.0052, 6, false) });

    // Cylindrical steel receiver, turned-down bolt stem & spherical knob, magazine box & free-float barrel
    steelParts.push({
      geo: new THREE.CylinderGeometry(0.028, 0.028, 0.215, 12),
      pos: [0, 0.028, -0.02],
      rot: [Math.PI / 2, 0, 0],
    });
    steelParts.push({
      geo: new THREE.CylinderGeometry(0.006, 0.006, 0.058, 8),
      pos: [0.036, 0.032, 0.012],
      rot: [0, 0, Math.PI / 2.4],
    });
    steelParts.push({ geo: new THREE.SphereGeometry(0.014, 10, 10), pos: [0.064, 0.022, 0.014] });
    steelParts.push({ geo: new THREE.BoxGeometry(0.032, 0.042, 0.092), pos: [0, -0.026, -0.03] });

    const barrelPts = [
      new THREE.Vector2(0.021, 0),
      new THREE.Vector2(0.0175, 0.14),
      new THREE.Vector2(0.0142, 0.46),
      new THREE.Vector2(0.0135, 0.59),
    ];
    const barrelGeo = new THREE.LatheGeometry(barrelPts, 14);
    barrelGeo.rotateX(-Math.PI / 2);
    steelParts.push({ geo: barrelGeo, pos: [0, 0.038, -0.11] });

    // Open ejection port recess, cleaning rod, tangent leaf rear sight, hooded front sight, safety wing & trigger
    darkParts.push({ geo: new THREE.BoxGeometry(0.02, 0.018, 0.075), pos: [0.021, 0.038, -0.01] });
    darkParts.push({
      geo: new THREE.CylinderGeometry(0.0085, 0.0085, 0.47, 8),
      pos: [0, 0.012, -0.36],
      rot: [Math.PI / 2, 0, 0],
    });
    darkParts.push({ geo: new THREE.BoxGeometry(0.022, 0.018, 0.052), pos: [0, 0.06, -0.175] });
    darkParts.push({ geo: new THREE.BoxGeometry(0.014, 0.024, 0.022), pos: [0, 0.048, 0.088] });
    darkParts.push({
      geo: new THREE.CylinderGeometry(0.0135, 0.0135, 0.026, 10, 1, true, -Math.PI * 0.72, Math.PI * 1.44),
      pos: [0, 0.062, -0.665],
      rot: [Math.PI / 2, 0, 0],
    });
    darkParts.push({
      geo: new THREE.BoxGeometry(0.005, 0.022, 0.008),
      pos: [0, -0.028, 0.02],
      rot: [0.25, 0, 0],
    });

    boreParts.push({
      geo: new THREE.CircleGeometry(0.0088, 10),
      pos: [0, 0.038, -0.701],
      rot: [0, Math.PI, 0],
    });

    flashPos = [0, 0.038, -0.72];
    flashScale = 1.02;
  }

  return {
    walnut: walnutParts.length ? mergePartGeometries(walnutParts) : undefined,
    steel: steelParts.length ? mergePartGeometries(steelParts) : undefined,
    dark: darkParts.length ? mergePartGeometries(darkParts) : undefined,
    brass: brassParts.length ? mergePartGeometries(brassParts) : undefined,
    bore: boreParts.length ? mergePartGeometries(boreParts) : undefined,
    gripPanel: gripPanelGeo,
    flashPos,
    flashScale,
  };
}

/**
 * High-craft composite 3D gun models batched by material (~6 draw calls per gun)
 * with cached shared geometries, wood/gunmetal textures across viewmodels & world pickups.
 */
export function createGunModel(weaponId: WeaponId): THREE.Group {
  const shared = getGunShared();
  if (!shared.byWeapon[weaponId]) {
    shared.byWeapon[weaponId] = buildGunCacheEntry(weaponId);
  }
  const entry = shared.byWeapon[weaponId]!;

  const group = new THREE.Group();
  if (entry.walnut) group.add(new THREE.Mesh(entry.walnut, shared.walnutMats[weaponId]));
  if (entry.gripPanel) group.add(new THREE.Mesh(entry.gripPanel, shared.gripCheckeredMat));
  if (entry.steel) group.add(new THREE.Mesh(entry.steel, shared.steelMat));
  if (entry.dark) group.add(new THREE.Mesh(entry.dark, shared.darkSteelMat));
  if (entry.brass) group.add(new THREE.Mesh(entry.brass, shared.brassMat));
  if (entry.bore) group.add(new THREE.Mesh(entry.bore, shared.boreMat));

  const flashGroup = new THREE.Group();
  flashGroup.position.set(...entry.flashPos);
  flashGroup.scale.setScalar(entry.flashScale);
  flashGroup.visible = false;
  const p1 = new THREE.Mesh(shared.flashPlaneGeo, shared.flashMat);
  const p2 = new THREE.Mesh(shared.flashPlaneGeo, shared.flashMat);
  p2.rotation.z = Math.PI / 4;
  const core = new THREE.Mesh(shared.flashCoreGeo, shared.flashMat);
  flashGroup.add(p1, p2, core);
  group.add(flashGroup);
  group.userData.muzzleFlash = flashGroup;

  return group;
}

/**
 * Generates geometry parts for a wooden farm feed cart at world coordinates (cx, 0, cz)
 * so all carts in the barn can be merged into the global static geometry buckets.
 */
export function buildFeedCartParts(
  cx: number,
  cz: number,
  w: number,
  h: number,
  d: number,
  baseY = 0,
): {
  wood: Parameters<typeof mergePartGeometries>[0];
  darkTimber: Parameters<typeof mergePartGeometries>[0];
  iron: Parameters<typeof mergePartGeometries>[0];
  hay: Parameters<typeof mergePartGeometries>[0];
} {
  const isWideZ = d >= w;
  const bedW = isWideZ ? w * 0.86 : w * 0.88;
  const bedD = isWideZ ? d * 0.88 : d * 0.86;
  const bedH = h * 0.56;

  const wood: Parameters<typeof mergePartGeometries>[0] = [
    { geo: new THREE.BoxGeometry(bedW, bedH, bedD), pos: [cx, baseY + 0.42 + bedH / 2, cz] },
  ];
  const darkTimber: Parameters<typeof mergePartGeometries>[0] = [
    { geo: new THREE.BoxGeometry(bedW + 0.08, 0.07, bedD + 0.08), pos: [cx, baseY + 0.42 + bedH + 0.035, cz] },
  ];
  const hayGeo = new THREE.SphereGeometry(Math.min(bedW, bedD) * 0.46, 10, 7);
  const hayUv = hayGeo.getAttribute('uv');
  if (hayUv) {
    for (let i = 0; i < hayUv.count; i++) {
      hayUv.setXY(i, hayUv.getX(i) * 2.4, hayUv.getY(i) * 1.4);
    }
    hayUv.needsUpdate = true;
  }
  const hay: Parameters<typeof mergePartGeometries>[0] = [
    {
      geo: hayGeo,
      pos: [cx, baseY + 0.42 + bedH, cz],
      scale: [bedW / Math.min(bedW, bedD), 0.55, bedD / Math.min(bedW, bedD)],
    },
  ];
  const iron: Parameters<typeof mergePartGeometries>[0] = [];

  const wheelX = isWideZ ? bedW / 2 + 0.06 : bedW * 0.34;
  const wheelZ = isWideZ ? bedD * 0.34 : bedD / 2 + 0.06;
  const rot: [number, number, number] = isWideZ ? [0, 0, Math.PI / 2] : [Math.PI / 2, 0, 0];

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const wx = cx + sx * wheelX;
      const wz = cz + sz * wheelZ;
      darkTimber.push({
        geo: new THREE.CylinderGeometry(0.3, 0.3, 0.075, 12),
        pos: [wx, baseY + 0.32, wz],
        rot,
      });
      iron.push({
        geo: new THREE.TorusGeometry(0.31, 0.025, 6, 14),
        pos: [wx, baseY + 0.32, wz],
        rot: isWideZ ? [0, Math.PI / 2, 0] : [0, 0, 0],
      });
      iron.push({
        geo: new THREE.CylinderGeometry(0.075, 0.075, 0.13, 8),
        pos: [wx, baseY + 0.32, wz],
        rot,
      });
      // Crossed wheel rim spokes for handcrafted barn-cart silhouette
      for (const a of [0, Math.PI / 2]) {
        iron.push({
          geo: new THREE.BoxGeometry(0.54, 0.032, 0.095),
          pos: [wx, baseY + 0.32, wz],
          rot: isWideZ ? [a, 0, Math.PI / 2] : [0, 0, a],
        });
      }
    }
  }

  return { wood, darkTimber, iron, hay };
}

/**
 * Generates geometry parts for a bulging tied burlap grain sack at (cx, baseY, cz).
 */
export function buildGrainSackParts(
  cx: number,
  cz: number,
  height: number,
  baseY = 0,
): {
  sack: Parameters<typeof mergePartGeometries>[0];
  rope: Parameters<typeof mergePartGeometries>[0];
} {
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.34, 0.04),
    new THREE.Vector2(0.42, height * 0.38),
    new THREE.Vector2(0.32, height * 0.72),
    new THREE.Vector2(0.11, height * 0.84),
    new THREE.Vector2(0.18, height * 0.98),
    new THREE.Vector2(0.0, height),
  ];
  return {
    sack: [{ geo: new THREE.LatheGeometry(pts, 12), pos: [cx, baseY, cz] }],
    rope: [
      {
        geo: new THREE.TorusGeometry(0.12, 0.022, 6, 10),
        pos: [cx, baseY + height * 0.84, cz],
        rot: [Math.PI / 2, 0, 0],
      },
      {
        geo: new THREE.TorusGeometry(0.125, 0.014, 5, 10),
        pos: [cx, baseY + height * 0.8, cz],
        rot: [Math.PI / 2, 0.12, 0],
      },
    ],
  };
}

/**
 * Generates geometry parts for a hanging lantern at world coordinates (x, y, z)
 * with chain stretching cleanly up to ceiling/truss height (beamY).
 */
export function buildLanternParts(
  x: number,
  y: number,
  z: number,
  beamY = 6.45,
): {
  iron: Parameters<typeof mergePartGeometries>[0];
  glass: Parameters<typeof mergePartGeometries>[0];
} {
  const topCapY = y + 0.22;
  const rodLen = Math.max(0.45, beamY - topCapY);
  const iron: Parameters<typeof mergePartGeometries>[0] = [
    { geo: new THREE.CylinderGeometry(0.015, 0.015, rodLen, 6), pos: [x, topCapY + rodLen / 2, z] },
    { geo: new THREE.ConeGeometry(0.24, 0.16, 8), pos: [x, y + 0.16, z] },
    { geo: new THREE.CylinderGeometry(0.14, 0.17, 0.06, 8), pos: [x, y - 0.14, z] },
    { geo: new THREE.TorusGeometry(0.045, 0.01, 5, 10), pos: [x, y - 0.2, z] },
  ];
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    iron.push({
      geo: new THREE.CylinderGeometry(0.008, 0.008, 0.26, 4),
      pos: [x + Math.cos(a) * 0.12, y, z + Math.sin(a) * 0.12],
    });
  }
  const glass: Parameters<typeof mergePartGeometries>[0] = [
    { geo: new THREE.CylinderGeometry(0.11, 0.09, 0.24, 8), pos: [x, y, z] },
  ];
  return { iron, glass };
}

/**
 * Normalize extruded geometry UVs into meters so wood grain & plaster scale cleanly.
 */
export function scaleExtrudeWorldUVs(
  geo: THREE.BufferGeometry,
  tileSize = 2.0,
): THREE.BufferGeometry {
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  const uv = geo.getAttribute('uv');
  if (!pos || !norm || !uv) return geo;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const nz = Math.abs(norm.getZ(i));

    if (nx >= ny && nx >= nz) {
      uv.setXY(i, z / tileSize, y / tileSize);
    } else if (ny >= nx && ny >= nz) {
      uv.setXY(i, x / tileSize, z / tileSize);
    } else {
      uv.setXY(i, x / tileSize, y / tileSize);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

export interface StaircaseBuildParams {
  minX: number;
  maxX: number;
  startZ: number;
  topZ: number;
  topY: number;
  treadCount: number;
  leftRail: boolean;
  rightRail: boolean;
  lanternSide: 'left' | 'right';
  eastWallLedgerMaxX?: number;
}

/**
 * Architectural closed-stringer barn staircase using exact mitered ExtrudeGeometry carriages,
 * non-overlapping treads & risers, smooth triangular under-stair spandrels, step-seated
 * balusters, plumb newel posts, and an integrated craftsman lantern atop the entry newel.
 */
export function buildStaircaseParts(params: StaircaseBuildParams): {
  wood: Parameters<typeof mergePartGeometries>[0];
  darkTimber: Parameters<typeof mergePartGeometries>[0];
  wainscot: Parameters<typeof mergePartGeometries>[0];
  iron: Parameters<typeof mergePartGeometries>[0];
  glass: Parameters<typeof mergePartGeometries>[0];
} {
  const {
    minX,
    maxX,
    startZ,
    topZ,
    topY,
    treadCount,
    leftRail,
    rightRail,
    lanternSide,
    eastWallLedgerMaxX,
  } = params;

  const wood: Parameters<typeof mergePartGeometries>[0] = [];
  const darkTimber: Parameters<typeof mergePartGeometries>[0] = [];
  const wainscot: Parameters<typeof mergePartGeometries>[0] = [];
  const iron: Parameters<typeof mergePartGeometries>[0] = [];
  const glass: Parameters<typeof mergePartGeometries>[0] = [];

  const stairW = maxX - minX;
  const stairRun = startZ - topZ;
  const stepH = topY / treadCount;
  const stepD = stairRun / treadCount;
  const slope = topY / stairRun;

  const stringerW = 0.11;
  const innerW = stairW - stringerW * 2;
  const stairCx = (minX + maxX) / 2;

  const makeZProfileExtrude = (
    pts: Array<[number, number]>,
    xStart: number,
    widthX: number,
    tileSize = 2.0,
  ): THREE.BufferGeometry => {
    const shape = new THREE.Shape();
    shape.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      shape.lineTo(pts[i][0], pts[i][1]);
    }
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: widthX, bevelEnabled: false });
    // rotateY(+PI/2) maps local (+X, +Y, +Z) -> world (+Z_extrude -> +X, +Y -> +Y, -X_shape -> Z)
    geo.rotateY(Math.PI / 2);
    geo.translate(xStart, 0, startZ);
    return scaleExtrudeWorldUVs(geo, tileSize);
  };

  // 1. Non-overlapping treads & risers seated strictly between left & right closed stringers
  const treadThick = 0.048;
  const riserThick = 0.044;
  for (let s = 0; s < treadCount; s++) {
    const zFront = startZ - s * stepD;
    const zBack = zFront - stepD;
    const stepTopY = (s + 1) * stepH;
    const riserBotY = s * stepH;
    const riserTopY = stepTopY - treadThick;
    const riserH = Math.max(0.02, riserTopY - riserBotY);

    darkTimber.push({
      geo: createBoxWithWorldUVs(innerW, riserH, riserThick, 1.4),
      pos: [stairCx, riserBotY + riserH / 2, zFront - riserThick * 0.5],
    });

    const bullnose = 0.032;
    const treadDepth = stepD + bullnose;
    const treadCz = (zBack + (zFront + bullnose)) / 2;
    wood.push({
      geo: createBoxWithWorldUVs(innerW, treadThick, treadDepth, 1.4),
      pos: [stairCx, stepTopY - treadThick * 0.5, treadCz],
    });
  }

  // 2. Closed-stringer carriages (mitered plumb ends + flat ground foot at y=0)
  const stringerTopAtStart = stepH + 0.14;
  const stringerTopAtEnd = topY + 0.14;
  const soffitDrop = 0.28;
  const footRun = Math.min(stairRun * 0.45, Math.max(0.24, soffitDrop / slope));
  const rearSoffitY = Math.max(0.2, topY - soffitDrop);

  const stringerPts: Array<[number, number]> = [
    [0, 0],
    [0, stringerTopAtStart],
    [stairRun, stringerTopAtEnd],
    [stairRun, rearSoffitY],
    [footRun, 0],
  ];

  darkTimber.push(
    { geo: makeZProfileExtrude(stringerPts, minX, stringerW, 2.0) },
    { geo: makeZProfileExtrude(stringerPts, maxX - stringerW, stringerW, 2.0) },
  );

  // Solid angled underside soffit plank spanning between carriages
  const soffitPts: Array<[number, number]> = [
    [footRun, 0],
    [footRun + 0.1, 0],
    [stairRun, rearSoffitY],
    [stairRun, rearSoffitY + 0.055],
  ];
  darkTimber.push({
    geo: makeZProfileExtrude(soffitPts, minX + stringerW, innerW, 2.0),
  });

  // 3. Smooth triangular wainscot side spandrel strictly beneath the stringer soffit
  const buildSpandrel = (xCenter: number) => {
    const spandrelPts: Array<[number, number]> = [
      [footRun + 0.02, 0.01],
      [stairRun - 0.02, 0.01],
      [stairRun - 0.02, Math.max(0.18, rearSoffitY + 0.01)],
    ];
    wainscot.push({
      geo: makeZProfileExtrude(spandrelPts, xCenter - 0.028, 0.056, 1.8),
    });
  };
  buildSpandrel(minX + stringerW * 0.5);
  if (rightRail) {
    buildSpandrel(maxX - stringerW * 0.5);
  }

  // Optional east-wall skirting trim closing any small wall offset (e.g. Maze NE stair)
  if (eastWallLedgerMaxX !== undefined && eastWallLedgerMaxX > maxX) {
    const gapW = eastWallLedgerMaxX - maxX;
    const ledgerPts: Array<[number, number]> = [
      [0, 0],
      [0, stringerTopAtStart],
      [stairRun, stringerTopAtEnd],
      [stairRun, 0],
    ];
    wainscot.push({
      geo: makeZProfileExtrude(ledgerPts, maxX, gapW, 1.8),
    });
  }

  // 4. Plumb Newel Posts, Mitered Handrails, Step-Seated Balusters & Entry Lantern
  const addSideRailing = (centerX: number, withLantern: boolean) => {
    const postSize = 0.135;
    const botPostH = 1.06;
    const topPostH = 1.02;
    const botPostZ = startZ - 0.06;
    const topPostZ = topZ;

    // Bottom newel post + bevel cap
    darkTimber.push(
      {
        geo: createBoxWithWorldUVs(postSize, botPostH, postSize, 1.5),
        pos: [centerX, botPostH / 2, botPostZ],
      },
      {
        geo: createBoxWithWorldUVs(postSize + 0.04, 0.045, postSize + 0.04, 1.2),
        pos: [centerX, botPostH + 0.0225, botPostZ],
      },
    );

    // Top newel post + bevel cap seated cleanly on loft landing elevation
    darkTimber.push(
      {
        geo: createBoxWithWorldUVs(postSize, topPostH, postSize, 1.5),
        pos: [centerX, topY + topPostH / 2, topPostZ],
      },
      {
        geo: createBoxWithWorldUVs(postSize + 0.04, 0.045, postSize + 0.04, 1.2),
        pos: [centerX, topY + topPostH + 0.0225, topPostZ],
      },
    );

    // Mitered extruded handrail connecting bottom newel to top newel cleanly
    const railStartSx = 0.08;
    const railEndSx = stairRun - 0.03;
    const railYStart = 0.9;
    const railYEnd = topY + 0.88;
    const railThickY = 0.085;
    const railW = 0.095;
    const railPts: Array<[number, number]> = [
      [railStartSx, railYStart],
      [railStartSx, railYStart + railThickY],
      [railEndSx, railYEnd + railThickY],
      [railEndSx, railYEnd],
    ];
    darkTimber.push({
      geo: makeZProfileExtrude(railPts, centerX - railW / 2, railW, 1.8),
    });

    // Balusters seated directly onto the stringer top cap and plugging into handrail soffit
    for (let s = 1; s < treadCount; s += 2) {
      const sx = (s + 0.5) * stepD;
      if (sx < 0.25 || sx > stairRun - 0.22) continue;
      const frac = (sx - railStartSx) / Math.max(0.1, railEndSx - railStartSx);
      const yBot = stringerTopAtStart + (sx / stairRun) * (stringerTopAtEnd - stringerTopAtStart) - 0.02;
      const yTop = railYStart + frac * (railYEnd - railYStart) + 0.02;
      const balH = Math.max(0.2, yTop - yBot);
      darkTimber.push({
        geo: createBoxWithWorldUVs(0.055, balH, 0.055, 1.4),
        pos: [centerX, yBot + balH / 2, startZ - sx],
      });
    }

    // Unified entry lantern mounted directly atop the bottom newel cap
    if (withLantern) {
      const baseTop = botPostH + 0.045;
      iron.push({
        geo: new THREE.BoxGeometry(0.14, 0.03, 0.14),
        pos: [centerX, baseTop + 0.015, botPostZ],
      });
      glass.push({
        geo: new THREE.BoxGeometry(0.14, 0.19, 0.14),
        pos: [centerX, baseTop + 0.125, botPostZ],
      });
      iron.push({
        geo: new THREE.ConeGeometry(0.145, 0.09, 4),
        pos: [centerX, baseTop + 0.26, botPostZ],
        rot: [0, Math.PI / 4, 0],
      });
    }
  };

  if (leftRail) {
    addSideRailing(minX + stringerW * 0.5, lanternSide === 'left');
  }
  if (rightRail) {
    addSideRailing(maxX - stringerW * 0.5, lanternSide === 'right');
  }

  return { wood, darkTimber, wainscot, iron, glass };
}

/**
 * Multi-part timber feed trough on A-frame trestle legs with iron corner straps & mounded grain feed.
 */
export function buildFeedTroughParts(
  cx: number,
  cz: number,
  w: number,
  _h: number,
  d: number,
  baseY = 0,
): {
  wood: Parameters<typeof mergePartGeometries>[0];
  darkTimber: Parameters<typeof mergePartGeometries>[0];
  iron: Parameters<typeof mergePartGeometries>[0];
  feed: Parameters<typeof mergePartGeometries>[0];
} {
  const isLongZ = d >= w;
  const len = isLongZ ? d : w;
  const wid = isLongZ ? w : d;
  const wallRot = isLongZ ? 0 : Math.PI / 2;

  const wood: Parameters<typeof mergePartGeometries>[0] = [];
  const darkTimber: Parameters<typeof mergePartGeometries>[0] = [];
  const iron: Parameters<typeof mergePartGeometries>[0] = [];
  const feed: Parameters<typeof mergePartGeometries>[0] = [];

  const legOffsets = [-len * 0.36, len * 0.36];
  const halfWid = wid * 0.42;
  for (const lOff of legOffsets) {
    for (const side of [-1, 1]) {
      const lx = cx + (isLongZ ? side * halfWid * 0.8 : lOff);
      const lz = cz + (isLongZ ? lOff : side * halfWid * 0.8);
      darkTimber.push({
        geo: createBoxWithWorldUVs(0.11, 0.38, 0.11, 1.0),
        pos: [lx, baseY + 0.19, lz],
        rot: isLongZ ? [0, 0, side * -0.18] : [side * 0.18, 0, 0],
      });
    }
    darkTimber.push({
      geo: createBoxWithWorldUVs(isLongZ ? wid * 0.86 : 0.09, 0.08, isLongZ ? 0.09 : wid * 0.86, 1.0),
      pos: [cx + (isLongZ ? 0 : lOff), baseY + 0.18, cz + (isLongZ ? lOff : 0)],
    });
  }

  // Hollow basin bottom floor
  wood.push({
    geo: createBoxWithWorldUVs(isLongZ ? wid * 0.68 : len - 0.1, 0.06, isLongZ ? len - 0.1 : wid * 0.68, 1.4),
    pos: [cx, baseY + 0.27, cz],
  });

  // Slanted V-wall trough planks + upper beveled oak rim
  for (const side of [-1, 1]) {
    const px = cx + (isLongZ ? side * (wid * 0.4) : 0);
    const pz = cz + (isLongZ ? 0 : side * (wid * 0.4));
    wood.push({
      geo: createBoxWithWorldUVs(0.065, 0.3, len - 0.04, 1.4),
      pos: [px, baseY + 0.4, pz],
      rot: [0, wallRot, side * -0.22],
    });
    darkTimber.push({
      geo: createBoxWithWorldUVs(0.09, 0.055, len + 0.02, 1.4),
      pos: [cx + (isLongZ ? side * (wid * 0.45) : 0), baseY + 0.54, cz + (isLongZ ? 0 : side * (wid * 0.45))],
      rot: [0, wallRot, 0],
    });
  }

  // End bulkheads + forged iron corner straps
  for (const endSide of [-1, 1]) {
    const ex = cx + (isLongZ ? 0 : endSide * (len * 0.47));
    const ez = cz + (isLongZ ? endSide * (len * 0.47) : 0);
    wood.push({
      geo: createBoxWithWorldUVs(isLongZ ? wid * 0.94 : 0.075, 0.32, isLongZ ? 0.075 : wid * 0.94, 1.2),
      pos: [ex, baseY + 0.4, ez],
    });
    for (const cSide of [-1, 1]) {
      iron.push({
        geo: createBoxWithWorldUVs(0.095, 0.28, 0.095, 1.0),
        pos: [
          ex + (isLongZ ? cSide * (wid * 0.44) : 0),
          baseY + 0.41,
          ez + (isLongZ ? 0 : cSide * (wid * 0.44)),
        ],
      });
    }
  }

  // Mounded grain feed inside hollow basin
  const feedGeo = createBoxWithWorldUVs(
    Math.max(0.2, (isLongZ ? wid : len) - 0.24),
    0.09,
    Math.max(0.2, (isLongZ ? len : wid) - 0.24),
    1.1,
  );
  feed.push({ geo: feedGeo, pos: [cx, baseY + 0.43, cz] });

  return { wood, darkTimber, iron, feed };
}

/**
 * Bowed coopered oak barrel with Lathe staves, recessed heads, 4 fitted iron hoops & side bung plug.
 */
export function buildOakBarrelParts(
  cx: number,
  cz: number,
  w: number,
  h: number,
  d: number,
  baseY = 0,
): {
  wood: Parameters<typeof mergePartGeometries>[0];
  darkTimber: Parameters<typeof mergePartGeometries>[0];
  iron: Parameters<typeof mergePartGeometries>[0];
} {
  const maxR = Math.min(w, d) * 0.48;
  const endR = maxR * 0.8;
  const midR = maxR * 1.03;

  const pts = [
    new THREE.Vector2(0, 0.025),
    new THREE.Vector2(endR * 0.92, 0.025),
    new THREE.Vector2(endR, 0.0),
    new THREE.Vector2(maxR * 0.92, h * 0.16),
    new THREE.Vector2(midR, h * 0.5),
    new THREE.Vector2(maxR * 0.92, h * 0.84),
    new THREE.Vector2(endR, h),
    new THREE.Vector2(endR * 0.92, h - 0.03),
    new THREE.Vector2(0, h - 0.03),
  ];
  const staveGeo = new THREE.LatheGeometry(pts, 16);
  const uvAttr = staveGeo.getAttribute('uv');
  if (uvAttr) {
    for (let i = 0; i < uvAttr.count; i++) {
      uvAttr.setXY(i, uvAttr.getX(i) * 3.0, uvAttr.getY(i) * 1.5);
    }
    uvAttr.needsUpdate = true;
  }

  const wood: Parameters<typeof mergePartGeometries>[0] = [
    { geo: staveGeo, pos: [cx, baseY, cz] },
  ];
  const darkTimber: Parameters<typeof mergePartGeometries>[0] = [
    {
      geo: new THREE.CylinderGeometry(0.026, 0.032, 0.055, 8),
      pos: [cx + midR * 0.97, baseY + h * 0.5, cz],
      rot: [0, 0, Math.PI / 2],
    },
  ];
  const iron: Parameters<typeof mergePartGeometries>[0] = [];
  const hoopProfiles: Array<[number, number]> = [
    [0.12, maxR * 0.9],
    [0.34, maxR * 0.99],
    [0.66, maxR * 0.99],
    [0.88, maxR * 0.9],
  ];
  for (const [frac, hoopR] of hoopProfiles) {
    iron.push({
      geo: new THREE.CylinderGeometry(hoopR, hoopR, 0.044, 16, 1, true),
      pos: [cx, baseY + h * frac, cz],
    });
    iron.push({
      geo: new THREE.TorusGeometry(hoopR, 0.011, 5, 16),
      pos: [cx, baseY + h * frac, cz],
      rot: [Math.PI / 2, 0, 0],
    });
  }

  return { wood, darkTimber, iron };
}

/**
 * Framed shipping crate with recessed slat core, proud rail border, diagonal X-brace & iron corner brackets.
 */
export function buildCrateParts(
  cx: number,
  cz: number,
  w: number,
  h: number,
  d: number,
  baseY = 0,
  rotY = 0,
): {
  crate: Parameters<typeof mergePartGeometries>[0];
  darkTimber: Parameters<typeof mergePartGeometries>[0];
  iron: Parameters<typeof mergePartGeometries>[0];
} {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, 0, 'YXZ'));
  const one = new THREE.Vector3(1, 1, 1);
  const v = new THREE.Vector3();
  const makeMat = (lx: number, ly: number, lz: number, localRotY = 0, localRotZ = 0, localRotX = 0) => {
    v.set(lx, ly, lz).applyQuaternion(q);
    const lq = new THREE.Quaternion().setFromEuler(new THREE.Euler(localRotX, localRotY, localRotZ, 'YXZ'));
    return new THREE.Matrix4().compose(
      new THREE.Vector3(cx + v.x, baseY + ly, cz + v.z),
      q.clone().multiply(lq),
      one,
    );
  };

  const inset = 0.036;
  const railT = 0.055;
  const crate: Parameters<typeof mergePartGeometries>[0] = [
    {
      geo: createBoxWithWorldUVs(w - inset * 2, h - inset * 1.4, d - inset * 2, 1.2),
      matrix: makeMat(0, h / 2, 0),
    },
  ];
  const darkTimber: Parameters<typeof mergePartGeometries>[0] = [];
  const iron: Parameters<typeof mergePartGeometries>[0] = [];

  // Horizontal proud top & bottom perimeter rails
  for (const ry of [railT * 0.55, h - railT * 0.55]) {
    darkTimber.push({
      geo: createBoxWithWorldUVs(w, railT, d, 1.4),
      matrix: makeMat(0, ry, 0),
    });
  }

  // Vertical corner posts + diagonal face braces on all 4 sides
  const faceWDiag = Math.hypot(Math.max(0.2, w - 0.14), Math.max(0.2, h - 0.14));
  const faceWAng = Math.atan2(Math.max(0.2, h - 0.14), Math.max(0.2, w - 0.14));
  for (const sz of [-1, 1]) {
    crate.push({
      geo: createBoxWithWorldUVs(faceWDiag, 0.052, 0.028, 1.2),
      matrix: makeMat(0, h / 2, sz * (d / 2 - 0.02), 0, sz * faceWAng, 0),
    });
  }
  const faceDDiag = Math.hypot(Math.max(0.2, d - 0.14), Math.max(0.2, h - 0.14));
  const faceDAng = Math.atan2(Math.max(0.2, h - 0.14), Math.max(0.2, d - 0.14));
  for (const sx of [-1, 1]) {
    crate.push({
      geo: createBoxWithWorldUVs(0.028, 0.052, faceDDiag, 1.2),
      matrix: makeMat(sx * (w / 2 - 0.02), h / 2, 0, 0, 0, sx * faceDAng),
    });
  }

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      darkTimber.push({
        geo: createBoxWithWorldUVs(railT, h - 0.04, railT, 1.1),
        matrix: makeMat(sx * (w / 2 - railT * 0.52), h / 2, sz * (d / 2 - railT * 0.52)),
      });
      iron.push({
        geo: createBoxWithWorldUVs(0.068, 0.085, 0.068, 0.9),
        matrix: makeMat(sx * (w / 2 - 0.024), h - 0.045, sz * (d / 2 - 0.024)),
      });
    }
  }

  return { crate, darkTimber, iron };
}

/**
 * Tactical matte-black handheld flashlight viewmodel with a shrouded matte hood & recessed lens (zero light leak).
 */
export function createFlashlightModel(): THREE.Group {
  const group = new THREE.Group();

  const gripBlackMat = new THREE.MeshPhysicalMaterial({
    color: 0x070709,
    roughness: 0.95,
    metalness: 0.0,
    ior: 1.08,
    specularIntensity: 0.02,
    envMapIntensity: 0.01,
  });
  const satinBlackMat = new THREE.MeshPhysicalMaterial({
    color: 0x0e0f13,
    roughness: 0.88,
    metalness: 0.0,
    ior: 1.1,
    specularIntensity: 0.03,
    envMapIntensity: 0.02,
  });
  const tipMat = new THREE.MeshStandardMaterial({
    color: 0xd8c896,
    emissive: 0x6e5828,
    emissiveIntensity: 0.18,
    roughness: 0.25,
    metalness: 0.04,
  });

  // Tail cap & main matte black barrel
  const tailCap = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.02, 0.024, 14), satinBlackMat);
  tailCap.rotation.x = Math.PI / 2;
  tailCap.position.z = 0.095;
  group.add(tailCap);

  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.022, 0.165, 14), gripBlackMat);
  handle.rotation.x = Math.PI / 2;
  group.add(handle);

  // Subtle black knurled grip collars
  for (let i = 0; i < 3; i++) {
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.0215, 0.0022, 6, 14), satinBlackMat);
    collar.position.z = -0.025 + i * 0.036;
    group.add(collar);
  }

  // Flared satin-black bezel head + forward matte shroud hood blocking backward/side light bleed
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.029, 0.022, 0.028, 14), satinBlackMat);
  neck.rotation.x = Math.PI / 2;
  neck.position.z = -0.094;
  group.add(neck);

  const bezel = new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.031, 0.038, 16), satinBlackMat);
  bezel.rotation.x = Math.PI / 2;
  bezel.position.z = -0.125;
  group.add(bezel);

  const shroudOuter = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0345, 0.0335, 0.03, 18, 1, true),
    gripBlackMat,
  );
  shroudOuter.rotation.x = Math.PI / 2;
  shroudOuter.position.z = -0.152;
  group.add(shroudOuter);

  const shroudRim = new THREE.Mesh(new THREE.TorusGeometry(0.033, 0.0022, 6, 18), satinBlackMat);
  shroudRim.position.z = -0.166;
  group.add(shroudRim);

  // Black side power button
  const switchBtn = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.007, 0.022), gripBlackMat);
  switchBtn.position.set(0, 0.022, -0.052);
  group.add(switchBtn);

  // Recessed warm lens tucked inside the matte shroud hood
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.025, 16), tipMat);
  lens.rotation.y = Math.PI;
  lens.position.z = -0.136;
  group.add(lens);

  group.traverse((c) => {
    c.castShadow = false;
    c.receiveShadow = false;
    if (c !== group) {
      c.matrixAutoUpdate = false;
      c.updateMatrix();
    }
  });
  return group;
}


