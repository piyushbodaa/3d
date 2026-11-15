import * as THREE from "three/webgpu";
import { BASE_PATH } from "../days";

// Deterministic 32-bit PRNG (Tommy Ettinger's mulberry32).
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Smooth 3D value noise for sculpting organic bark, boulders, leaves, and hollows on the CPU.
export function makeNoise(seed: number) {
  const random = mulberry32(seed);
  const table = new Float32Array(512).map(() => random() * 2 - 1);
  const hash = (x: number, y: number, z: number) =>
    table[(((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) >>> 0) & 511];
  const fade = (t: number) => t * t * (3 - 2 * t);
  const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
  return (x: number, y: number, z: number) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const zi = Math.floor(z);
    const u = fade(x - xi);
    const w = fade(y - yi);
    const t = fade(z - zi);
    const c = (dx: number, dy: number, dz: number) => hash(xi + dx, yi + dy, zi + dz);
    return lerp(
      lerp(lerp(c(0, 0, 0), c(1, 0, 0), u), lerp(c(0, 1, 0), c(1, 1, 0), u), w),
      lerp(lerp(c(0, 0, 1), c(1, 0, 1), u), lerp(c(0, 1, 1), c(1, 1, 1), u), w),
      t
    );
  };
}

// Deforms a unit sphere with a custom morphology callback and recomputes smooth vertex normals.
export function shapedSphere(shape: (p: THREE.Vector3) => void, wide = 36, high = 24) {
  const g = new THREE.SphereGeometry(1, wide, high);
  const p = g.getAttribute("position");
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    shape(v);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

// Six-segment arachnid leg proportions: coxa, trochanter-femur, patella, tibia, metatarsus, tarsus.
export const STANDARD_SEGMENTS: readonly [number, number, number, number, number, number] = [
  0.07, 0.3, 0.08, 0.24, 0.22, 0.09
];

export const TARANTULA_SEGMENTS: readonly [number, number, number, number, number, number] = [
  0.09, 0.28, 0.11, 0.22, 0.19, 0.11
];

export const SALTICID_SEGMENTS: readonly [number, number, number, number, number, number] = [
  0.08, 0.3, 0.1, 0.23, 0.18, 0.11
];

export const HERSILIA_SEGMENTS: readonly [number, number, number, number, number, number] = [
  0.05, 0.31, 0.06, 0.27, 0.23, 0.08
];

export type LegIKOptions = {
  hip: THREE.Vector3;
  foot: THREE.Vector3;
  up: THREE.Vector3;
  length: number;
  segments?: readonly [number, number, number, number, number, number];
  slant?: number;
  coxaRise?: number;
  kneeScale?: number;
};

const _across = new THREE.Vector3();

// Solves the 7 joint positions (hip -> coxa-end -> femur-end/knee -> patella-end -> tibia-end -> metatarsus-end -> foot)
// in the vertical plane spanned by (foot - hip) and `up`, preserving rigid segment lengths.
export function solveLegIK(opts: LegIKOptions, outJoints: THREE.Vector3[]) {
  const {
    hip,
    foot,
    up,
    length,
    segments = STANDARD_SEGMENTS,
    slant = 1.15,
    coxaRise = 0.4,
    kneeScale = 1
  } = opts;

  const L0 = segments[0] * length;
  const L1 = segments[1] * length;
  const L2 = segments[2] * length;
  const L3 = segments[3] * length;
  const L4 = segments[4] * length;
  const L5 = segments[5] * length;

  _across.subVectors(foot, hip);
  const rise = _across.dot(up);
  _across.addScaledVector(up, -rise);
  let out = _across.length();
  if (out < 1e-6) {
    _across.set(1, 0, 0).addScaledVector(up, -up.x).normalize();
    out = 1e-6;
  } else {
    _across.divideScalar(out);
  }

  const at2 = (x: number, y: number, target: THREE.Vector3) =>
    target.copy(hip).addScaledVector(_across, x).addScaledVector(up, y);

  const cx = L0 * 0.9;
  const cy = L0 * coxaRise;
  const lower = L4 + L5;
  let ax = out - Math.cos(slant) * lower;
  let ay = rise + Math.sin(slant) * lower;

  const upper = L1;
  const middle = L2 + L3;
  let dx = ax - cx;
  let dy = ay - cy;
  let span = Math.hypot(dx, dy);
  const most = (upper + middle) * 0.995;
  const least = Math.abs(upper - middle) * 1.05;
  if (span > most || span < least) {
    const clamped = span > most ? most : least;
    const inv = 1 / Math.max(span, 1e-9);
    ax = cx + dx * inv * clamped;
    ay = cy + dy * inv * clamped;
    dx = ax - cx;
    dy = ay - cy;
    span = clamped;
  }

  const along = (span * span + upper * upper - middle * middle) / (2 * span);
  const h = Math.sqrt(Math.max(0, upper * upper - along * along)) * kneeScale;
  const kx = cx + (dx * along) / span - (dy * h) / span;
  const ky = cy + (dy * along) / span + (dx * h) / span;
  const pk = L2 / middle;
  const tx = kx + (ax - kx) * pk;
  const ty = ky + (ay - ky) * pk + L2 * 0.22 * kneeScale;
  const fx = ax + Math.cos(slant) * lower;
  const fy = ay - Math.sin(slant) * lower;
  const mt = L4 / lower;

  at2(0, 0, outJoints[0]);
  at2(cx, cy, outJoints[1]);
  at2(kx, ky, outJoints[2]);
  at2(tx, ty, outJoints[3]);
  at2(ax, ay, outJoints[4]);
  at2(ax + (fx - ax) * mt, ay + (fy - ay) * mt + L5 * 0.14 * kneeScale, outJoints[5]);
  at2(fx, fy, outJoints[6]);

  return _across;
}

export type BarkScans = {
  colour: THREE.Texture;
  normal: THREE.Texture;
  height: THREE.Texture;
  rough: THREE.Texture;
};

export function loadBarkScans(fine: number): BarkScans {
  const size = fine < 0.75 ? "1k" : "2k";
  const load = (name: string, srgb: boolean) => {
    const t = new THREE.TextureLoader().load(`${BASE_PATH}/assets/bark/bark_brown_02_${name}.jpg`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 8;
    return t;
  };
  return {
    colour: load(`diff_${size}`, true),
    normal: load(`nor_gl_${size}`, false),
    height: load("disp_1k", false),
    rough: load("rough_1k", false)
  };
}

export type MossScans = {
  mossColour: THREE.Texture;
  mossHeight: THREE.Texture;
  stoneColour: THREE.Texture;
  stoneNormal: THREE.Texture;
};

export function loadMossScans(fine: number): MossScans {
  const size = fine < 0.75 ? "1k" : "2k";
  const load = (name: string, srgb: boolean) => {
    const t = new THREE.TextureLoader().load(`${BASE_PATH}/assets/moss/${name}.jpg`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 8;
    return t;
  };
  return {
    mossColour: load(`moss_diff_${size}`, true),
    mossHeight: load("moss_disp_1k", false),
    stoneColour: load(`stone_diff_${size}`, true),
    stoneNormal: load("face_nor_1k", false)
  };
}

const BARK_TILE = 0.3;

// Builds a tapering, knot-swollen limb geometry along a 3D curve with seamless circumferential bark UVs and `aRadius`.
export function barkTube(
  curve: THREE.Curve<THREE.Vector3>,
  from: number,
  to: number,
  seed: number,
  swellings: number[],
  fine: number,
  tile = BARK_TILE
) {
  const noise = makeNoise(seed);
  const length = curve.getLength();
  const steps = Math.min(400, Math.max(24, Math.round((length / 0.012) * fine)));
  const sides = Math.max(
    10,
    Math.round((from > 0.2 ? 60 : from > 0.03 ? 36 : from > 0.012 ? 22 : 12) * fine)
  );
  const frames = curve.computeFrenetFrames(steps, false);
  const position: number[] = [];
  const normal: number[] = [];
  const radius: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  const n = new THREE.Vector3();
  const offset = noise(seed, 1, 2) * 10;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const at = curve.getPointAt(t);
    const s = t * length;
    let r = from + (to - from) * t ** 0.75;
    for (const k of swellings) {
      r *= 1 + 0.35 * Math.exp(-((((t - k) * length) / (r * 2.5)) ** 2));
    }
    r *= 1 + 0.07 * noise(s * 3, 0, seed);
    if (t > 0.985) r *= Math.sqrt(Math.max(0, (1 - t) / 0.015));
    const around = Math.max(1, Math.round((2 * Math.PI * r) / tile));
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      n.copy(frames.normals[i])
        .multiplyScalar(Math.cos(a))
        .addScaledVector(frames.binormals[i], Math.sin(a));
      position.push(at.x + n.x * r, at.y + n.y * r, at.z + n.z * r);
      normal.push(n.x, n.y, n.z);
      radius.push(r);
      uvs.push((j / sides) * around, s / tile + offset);
    }
  }
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < sides; j++) {
      const a = i * (sides + 1) + j;
      const b = a + sides + 1;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute("aRadius", new THREE.Float32BufferAttribute(radius, 1));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  return geometry;
}

export function budGeometry() {
  const g = new THREE.ConeGeometry(1, 3, 10, 4);
  g.translate(0, 1.5, 0);
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / 3;
    const swell = Math.sin(Math.PI * Math.min(1, y * 1.3)) * 0.6 + 0.4;
    p.setXYZ(i, p.getX(i) * swell, p.getY(i), p.getZ(i) * swell);
  }
  g.computeVertexNormals();
  return g;
}

export function leafGeometry(curl = 0.16, fold = 0.28) {
  const geometry = new THREE.PlaneGeometry(1, 1, 20, 10);
  const p = geometry.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + 0.5;
    const y = p.getY(i) * 0.9;
    p.setXYZ(i, x, y, Math.abs(y) * fold - x * x * curl + Math.sin(x * 9 + y * 3) * 0.009);
  }
  geometry.computeVertexNormals();
  return geometry;
}
