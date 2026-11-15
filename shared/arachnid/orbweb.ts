import { mulberry32 } from "./math";

export const enum SilkKind {
  Frame = 0,
  Spoke = 1,
  Spiral = 2,
  Hub = 3,
  Stabilimentum = 4
}

export type AnchorSpec = [deg: number, radius: number, z: number];

export const DEFAULT_ORB_ANCHORS: AnchorSpec[] = [
  [104, 1.42, 0.02],
  [36, 1.5, -0.04],
  [-38, 1.38, 0.05],
  [-104, 1.3, -0.02],
  [-166, 1.46, 0.03],
  [158, 1.4, -0.05]
];

export function anchorVec(spec: AnchorSpec): [number, number, number] {
  const [deg, r, z] = spec;
  const a = (deg * Math.PI) / 180;
  return [Math.cos(a) * r, Math.sin(a) * r, z];
}

export type OrbWebConfig = {
  spokes: number;
  turns: number;
  hubLift: number;
  lopsided: number;
  broken: number;
  scale?: number;
  stabilimentum?: boolean;
  anchors?: AnchorSpec[];
};

export type SilkSegment = {
  a: number;
  b: number;
  rest: number;
  kind: SilkKind;
  alive: boolean;
  order: number;
};

export class SilkWeb {
  count = 0;
  position: Float32Array;
  previous: Float32Array;
  inverseMass: Float32Array;
  load: Float32Array;
  pinned: Uint8Array;
  segments: SilkSegment[] = [];
  around: number[][] = [];
  hub = 0;
  radius = 1;
  spiral: number[] = [];
  grabbed = -1;
  target = new Float32Array(3);
  wind = 0;
  pumpAmp = 0;
  pumpFreq = 9.4;
  time = 0;
  snapped: { x: number; y: number; z: number; kind: SilkKind }[] = [];
  shaken: Float32Array;
  calm: Float32Array;

  constructor(
    points: number[],
    pins: number[],
    segments: SilkSegment[],
    hub: number,
    radius: number,
    spiral: number[]
  ) {
    this.count = points.length / 3;
    this.position = new Float32Array(points);
    this.previous = new Float32Array(points);
    this.inverseMass = new Float32Array(this.count).fill(1);
    this.load = new Float32Array(this.count);
    this.pinned = new Uint8Array(pins);
    this.segments = segments;
    this.hub = hub;
    this.radius = radius;
    this.spiral = spiral;
    this.shaken = new Float32Array(this.count);
    this.calm = new Float32Array(this.count);
    for (let i = 0; i < this.count; i++) {
      if (this.pinned[i]) this.inverseMass[i] = 0;
    }
    this.around = Array.from({ length: this.count }, () => []);
    this.segments.forEach((s, i) => {
      this.around[s.a].push(i);
      this.around[s.b].push(i);
    });
  }

  settle(steps = 110) {
    for (let n = 0; n < steps; n++) this.step(1 / 60, 8);
    this.previous.set(this.position);
    this.shaken.fill(0);
    this.calm.fill(0);
    this.time = 0;
  }

  weigh() {
    for (let i = 0; i < this.count; i++) {
      this.inverseMass[i] = this.pinned[i] ? 0 : 1 / (1 + this.load[i] * 2.4e5);
    }
  }

  impulse(node: number, dx: number, dy: number, dz: number) {
    if (node < 0 || node >= this.count || this.pinned[node]) return;
    this.previous[node * 3] -= dx;
    this.previous[node * 3 + 1] -= dy;
    this.previous[node * 3 + 2] -= dz;
  }

  step(delta: number, iterations: number) {
    if (!(delta > 0)) return;
    const substeps = 2;
    const dt = Math.min(delta, 1 / 30) / substeps;
    const p = this.position;
    const q = this.previous;
    for (let s = 0; s < substeps; s++) {
      this.time += dt;
      const t = this.time;
      for (let i = 0; i < this.count; i++) {
        if (this.inverseMass[i] === 0 || i === this.grabbed) continue;
        const a = i * 3;
        const x = p[a];
        const y = p[a + 1];
        const z = p[a + 2];
        const keep = Math.max(0.92, 0.993 - this.load[i] * 900);
        const vx = (x - q[a]) * keep;
        const vy = (y - q[a + 1]) * keep;
        const vz = (z - q[a + 2]) * keep;
        q[a] = x;
        q[a + 1] = y;
        q[a + 2] = z;
        const push =
          this.wind *
          (0.6 + 0.4 * Math.sin(t * 1.7 + x * 2.3 + y * 1.1) + 0.25 * Math.sin(t * 5.3 - y * 6 + x * 3));
        p[a] = x + vx + push * 0.15 * dt * dt;
        p[a + 1] = y + vy - 0.5 * dt * dt;
        p[a + 2] = z + vz + push * dt * dt;
      }

      // Anti-predator transverse hub pumping (e.g. Argiope anasuja rapid flexing blur).
      if (this.pumpAmp > 1e-4 && this.hub >= 0 && !this.pinned[this.hub] && this.grabbed !== this.hub) {
        const h = this.hub * 3;
        const drive = Math.sin(t * Math.PI * 2 * this.pumpFreq) * this.pumpAmp * dt * 26;
        p[h + 2] += drive;
        for (const segIdx of this.around[this.hub]) {
          const seg = this.segments[segIdx];
          const nb = seg.a === this.hub ? seg.b : seg.a;
          if (!this.pinned[nb] && nb !== this.grabbed) {
            p[nb * 3 + 2] += drive * 0.65;
          }
        }
      }

      if (this.grabbed >= 0) {
        const g = this.grabbed * 3;
        for (let k = 0; k < 3; k++) {
          q[g + k] = p[g + k];
          p[g + k] += (this.target[k] - p[g + k]) * 0.5;
        }
      }

      for (let n = 0; n < iterations; n++) {
        for (const seg of this.segments) {
          if (!seg.alive) continue;
          const wa = seg.a === this.grabbed ? 0 : this.inverseMass[seg.a];
          const wb = seg.b === this.grabbed ? 0 : this.inverseMass[seg.b];
          const sum = wa + wb;
          if (sum === 0) continue;
          const a = seg.a * 3;
          const b = seg.b * 3;
          const dx = p[b] - p[a];
          const dy = p[b + 1] - p[a + 1];
          const dz = p[b + 2] - p[a + 2];
          const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (d <= seg.rest || d === 0) continue;
          const stiff = seg.kind === SilkKind.Spiral ? 0.8 : seg.kind === SilkKind.Stabilimentum ? 0.92 : 1;
          const k = ((d - seg.rest) / (d * sum)) * stiff;
          p[a] += dx * k * wa;
          p[a + 1] += dy * k * wa;
          p[a + 2] += dz * k * wa;
          p[b] -= dx * k * wb;
          p[b + 1] -= dy * k * wb;
          p[b + 2] -= dz * k * wb;
        }
      }
    }

    for (let i = 0; i < this.count; i++) {
      const a = i * 3;
      const speed = Math.hypot(p[a] - q[a], p[a + 1] - q[a + 1], p[a + 2] - q[a + 2]) / dt;
      this.calm[i] += (speed - this.calm[i]) * 0.04;
      this.shaken[i] = Math.max(this.shaken[i] * 0.9, speed - this.calm[i] * 1.5);
    }

    if (this.grabbed >= 0) {
      for (const seg of this.segments) {
        if (!seg.alive) continue;
        const a = seg.a * 3;
        const b = seg.b * 3;
        const d = Math.hypot(p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]);
        const limit =
          seg.kind === SilkKind.Spiral
            ? 1.95
            : seg.kind === SilkKind.Stabilimentum
              ? 2.1
              : seg.kind === SilkKind.Hub
                ? 1.75
                : 1.5;
        if (d > seg.rest * limit) {
          seg.alive = false;
          this.snapped.push({
            x: (p[a] + p[b]) / 2,
            y: (p[a + 1] + p[b + 1]) / 2,
            z: (p[a + 2] + p[b + 2]) / 2,
            kind: seg.kind
          });
        }
      }
    }
  }

  pick(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, within: number, maxOrder = 1) {
    const p = this.position;
    let best = -1;
    let bestScore = within;
    let bestT = 0;
    for (const seg of this.segments) {
      if (!seg.alive || seg.order > maxOrder) continue;
      const a = seg.a * 3;
      const b = seg.b * 3;
      const ux = p[b] - p[a];
      const uy = p[b + 1] - p[a + 1];
      const uz = p[b + 2] - p[a + 2];
      const wx = p[a] - ox;
      const wy = p[a + 1] - oy;
      const wz = p[a + 2] - oz;
      const uu = ux * ux + uy * uy + uz * uz;
      const ud = ux * dx + uy * dy + uz * dz;
      const uw = ux * wx + uy * wy + uz * wz;
      const dw = dx * wx + dy * wy + dz * wz;
      const den = uu - ud * ud;
      const k = den > 1e-12 ? Math.max(0, Math.min(1, (ud * dw - uw) / den)) : 0;
      const qx = p[a] + ux * k - ox;
      const qy = p[a + 1] + uy * k - oy;
      const qz = p[a + 2] + uz * k - oz;
      const t = qx * dx + qy * dy + qz * dz;
      if (t <= 0) continue;
      const miss = Math.hypot(qx - dx * t, qy - dy * t, qz - dz * t) / t;
      if (miss < bestScore) {
        const end = k < 0.5 ? seg.a : seg.b;
        const other = k < 0.5 ? seg.b : seg.a;
        const cand = this.pinned[end] ? (this.pinned[other] ? -1 : other) : end;
        if (cand < 0) continue;
        best = cand;
        bestScore = miss;
        bestT = t;
      }
    }
    return best < 0 ? null : { node: best, distance: bestT };
  }

  path(from: number, to: number) {
    if (from < 0 || to < 0 || from >= this.count || to >= this.count) return [];
    const came = new Int32Array(this.count).fill(-1);
    came[from] = from;
    const queue = [from];
    for (let h = 0; h < queue.length; h++) {
      const n = queue[h];
      if (n === to) break;
      for (const s of this.around[n]) {
        const seg = this.segments[s];
        if (!seg.alive) continue;
        const m = seg.a === n ? seg.b : seg.a;
        if (came[m] >= 0 || this.pinned[m]) continue;
        came[m] = n;
        queue.push(m);
      }
    }
    if (came[to] < 0) return [];
    const route = [to];
    while (route[route.length - 1] !== from) route.push(came[route[route.length - 1]]);
    return route.reverse();
  }
}

export function createOrbWeb(config: OrbWebConfig, seed: number, fine: number): SilkWeb {
  const random = mulberry32(seed);
  const scale = config.scale ?? 1;
  const anchorSpecs = config.anchors ?? DEFAULT_ORB_ANCHORS;
  const points: number[] = [];
  const pins: number[] = [];
  const segments: SilkSegment[] = [];
  const spiral: number[] = [];

  const add = (x: number, y: number, z: number, pin = false) => {
    points.push(x, y, z);
    pins.push(pin ? 1 : 0);
    return points.length / 3 - 1;
  };
  const link = (a: number, b: number, kind: SilkKind, slack = 1, order = 0) => {
    const dx = points[b * 3] - points[a * 3];
    const dy = points[b * 3 + 1] - points[a * 3 + 1];
    const dz = points[b * 3 + 2] - points[a * 3 + 2];
    const taut =
      kind === SilkKind.Spiral
        ? 0.992
        : kind === SilkKind.Stabilimentum
          ? 0.996
          : kind === SilkKind.Hub
            ? 0.99
            : 0.982;
    segments.push({
      a,
      b,
      rest: Math.hypot(dx, dy, dz) * taut * slack,
      kind,
      alive: true,
      order
    });
  };

  const hubY = config.hubLift * 0.5 * scale;
  const hubX = (random() - 0.5) * 0.06 * scale;
  const hub = add(hubX, hubY, 0);

  const corners = anchorSpecs
    .map((spec) => {
      const [ax, ay, az] = anchorVec(spec);
      const x = ax * scale;
      const y = ay * scale;
      const z = az * scale;
      return {
        x,
        y,
        z,
        angle: Math.atan2(y - hubY, x - hubX),
        node: add(x, y, z, true)
      };
    })
    .sort((p, q) => p.angle - q.angle);

  const reach = (angle: number) => {
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    for (let i = 0; i < corners.length; i++) {
      const p = corners[i];
      const q = corners[(i + 1) % corners.length];
      const ex = q.x - p.x;
      const ey = q.y - p.y;
      const den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((p.x - hubX) * ey - (p.y - hubY) * ex) / den;
      const u = ((p.x - hubX) * dy - (p.y - hubY) * dx) / den;
      if (t > 0 && u >= 0 && u <= 1) return { t, edge: i, u };
    }
    return { t: scale, edge: 0, u: 0 };
  };

  const spokes = Math.max(14, Math.round(config.spokes * fine));
  const turns = Math.max(10, Math.round(config.turns * fine));
  const angles = Array.from(
    { length: spokes },
    (_, i) => ((i + (random() - 0.5) * 0.3) / spokes) * Math.PI * 2 - Math.PI
  );
  const ends = angles.map(reach);
  const radius = ends.reduce((sum, end) => sum + end.t, 0) / spokes;

  const along: { r: number; node: number }[][] = angles.map(() => []);
  const hubRings = [0.028, 0.05, 0.072, 0.094].map((r) => r * scale);
  const free = 0.15 * scale;
  const outer = radius * 0.9;
  const spacing = (outer - free) / turns;
  const rings: number[][] = hubRings.map(() => []);
  const crossings: number[][] = [];

  angles.forEach((angle, i) => {
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const at = (r: number) => add(hubX + dx * r, hubY + dy * r, (random() - 0.5) * 0.004 * scale);
    hubRings.forEach((r, k) => {
      const node = at(r);
      rings[k][i] = node;
      along[i].push({ r, node });
    });
    const below = Math.max(0, -dy);
    const step = spacing * (1 + (config.lopsided - 1) * below) * (1 / (1 + (config.lopsided - 1) * 0.35));
    for (let j = 0; ; j++) {
      const r = free + (j + i / spokes) * step;
      if (r > ends[i].t * 0.94) break;
      const node = at(r);
      along[i].push({ r, node });
      (crossings[j] ??= [])[i] = node;
    }
  });

  // Cruciform 4-arm zig-zag stabilimentum ribbons (Argiope anasuja's "signature"):
  // Four diagonal arms (~52°, 128°, -52°, -128°) weaving dense white zig-zag stitches between two adjacent spokes.
  const stabPairs: { spokeA: number; spokeB: number; nodesA: number[]; nodesB: number[] }[] = [];
  if (config.stabilimentum) {
    const armTargets = [52, 128, -52, -128].map((deg) => (deg * Math.PI) / 180);
    for (const targetAngle of armTargets) {
      let bestSpoke = 0;
      let bestDiff = Infinity;
      angles.forEach((a, idx) => {
        const diff = Math.abs(Math.atan2(Math.sin(a - targetAngle), Math.cos(a - targetAngle)));
        if (diff < bestDiff) {
          bestDiff = diff;
          bestSpoke = idx;
        }
      });
      const nextSpoke = (bestSpoke + 1) % spokes;
      const rStart = 0.125 * scale;
      const rEnd = Math.min(ends[bestSpoke].t, ends[nextSpoke].t, radius * 0.44);
      const zigCount = 13;
      const nodesA: number[] = [];
      const nodesB: number[] = [];
      for (let z = 0; z <= zigCount; z++) {
        const r = rStart + ((rEnd - rStart) * z) / zigCount;
        const nA = add(
          hubX + Math.cos(angles[bestSpoke]) * r,
          hubY + Math.sin(angles[bestSpoke]) * r,
          0.0015 * scale
        );
        const rB = r + ((rEnd - rStart) * 0.5) / zigCount;
        const nB = add(
          hubX + Math.cos(angles[nextSpoke]) * rB,
          hubY + Math.sin(angles[nextSpoke]) * rB,
          0.0015 * scale
        );
        along[bestSpoke].push({ r, node: nA });
        along[nextSpoke].push({ r: rB, node: nB });
        nodesA.push(nA);
        nodesB.push(nB);
      }
      stabPairs.push({ spokeA: bestSpoke, spokeB: nextSpoke, nodesA, nodesB });
    }
    along.forEach((chain) => chain.sort((p, q) => p.r - q.r));
  }

  const onEdge: { u: number; node: number }[][] = corners.map(() => []);
  ends.forEach((end, i) => {
    const p = corners[end.edge];
    const q = corners[(end.edge + 1) % corners.length];
    const node = add(p.x + (q.x - p.x) * end.u, p.y + (q.y - p.y) * end.u, p.z + (q.z - p.z) * end.u);
    along[i].push({ r: end.t, node });
    onEdge[end.edge].push({ u: end.u, node });
  });

  corners.forEach((p, i) => {
    const chain = [
      p.node,
      ...onEdge[i].sort((a, b) => a.u - b.u).map((e) => e.node),
      corners[(i + 1) % corners.length].node
    ];
    for (let k = 1; k < chain.length; k++) link(chain[k - 1], chain[k], SilkKind.Frame, 1, 0.08);
  });

  along.forEach((chain, spIdx) => {
    let last = hub;
    for (const { node } of chain) {
      link(last, node, SilkKind.Spoke, 1, 0.1 + (spIdx / spokes) * 0.18);
      last = node;
    }
  });

  rings.forEach((ring, rk) =>
    ring.forEach((node, i) => link(node, ring[(i + 1) % spokes], SilkKind.Hub, 1.01, 0.28 + rk * 0.02))
  );

  const totalRings = Math.max(1, crossings.length);
  crossings.forEach((ring, j) =>
    ring.forEach((node, i) => {
      if (node === undefined) return;
      const next = i + 1 < spokes ? ring[i + 1] : crossings[j + 1]?.[0];
      if (next === undefined) return;
      if (random() < config.broken) return;
      spiral.push(segments.length);
      // Outer-to-inner or progressive order for nocturnal web spinning reveal:
      const order = 0.36 + ((totalRings - 1 - j + (1 - i / spokes)) / totalRings) * 0.56;
      link(node, next, SilkKind.Spiral, 1 + random() * 0.01, Math.min(0.95, order));
    })
  );

  for (const arm of stabPairs) {
    for (let z = 0; z < arm.nodesA.length; z++) {
      link(arm.nodesA[z], arm.nodesB[z], SilkKind.Stabilimentum, 1.002, 0.96 + z * 0.002);
      if (z + 1 < arm.nodesA.length) {
        link(arm.nodesB[z], arm.nodesA[z + 1], SilkKind.Stabilimentum, 1.002, 0.961 + z * 0.002);
      }
    }
  }

  return new SilkWeb(points, pins, segments, hub, radius, spiral);
}

// Asymmetric funnel-sheet entrance curtain for arboreal tarantula hollows (Poecilotheria metallica).
export function createFunnelCurtain(seed: number, fine: number): SilkWeb {
  const random = mulberry32(seed);
  const points: number[] = [];
  const pins: number[] = [];
  const segments: SilkSegment[] = [];
  const spiral: number[] = [];

  const add = (x: number, y: number, z: number, pin = false) => {
    points.push(x, y, z);
    pins.push(pin ? 1 : 0);
    return points.length / 3 - 1;
  };
  const link = (a: number, b: number, kind: SilkKind, slack = 1.005) => {
    const dx = points[b * 3] - points[a * 3];
    const dy = points[b * 3 + 1] - points[a * 3 + 1];
    const dz = points[b * 3 + 2] - points[a * 3 + 2];
    segments.push({
      a,
      b,
      rest: Math.hypot(dx, dy, dz) * slack,
      kind,
      alive: true,
      order: 0.2
    });
  };

  // Funnel mouth rim around the teak hollow (0, 0.05, 0.32), funneling inward to (0, -0.06, -0.26).
  const ringsCount = Math.max(7, Math.round(11 * fine));
  const radialCount = Math.max(16, Math.round(24 * fine));
  const grid: number[][] = [];

  for (let rIdx = 0; rIdx <= ringsCount; rIdx++) {
    const v = rIdx / ringsCount; // 0 = inner throat, 1 = outer bark rim
    const row: number[] = [];
    for (let cIdx = 0; cIdx < radialCount; cIdx++) {
      const a = (cIdx / radialCount) * Math.PI * 2 + (random() - 0.5) * 0.08 * (1 - v * 0.5);
      // Hollow oval taller vertically than horizontally, flaring outward onto the bark collar
      const rx = (0.19 + v * 0.42) * (1 + 0.14 * Math.sin(a * 2 + 0.5));
      const ry = (0.24 + v * 0.56) * (1 + 0.12 * Math.cos(a * 3));
      const x = Math.cos(a) * rx;
      const y = Math.sin(a) * ry + 0.04;
      // Throat recedes into z = -0.18; outer apron drapes forward to z = 0.36 at bottom lip
      const lipForward = Math.max(0, -Math.sin(a)) * 0.14 * v;
      const z = -0.18 + Math.pow(v, 0.8) * 0.48 + lipForward + (random() - 0.5) * 0.012;
      const pin = rIdx === ringsCount || rIdx === 0;
      row.push(add(x, y, z, pin));
    }
    grid.push(row);
  }

  for (let rIdx = 0; rIdx <= ringsCount; rIdx++) {
    for (let cIdx = 0; cIdx < radialCount; cIdx++) {
      const cur = grid[rIdx][cIdx];
      const nextAround = grid[rIdx][(cIdx + 1) % radialCount];
      if (rIdx > 0 && rIdx < ringsCount) {
        if (random() > 0.06) {
          spiral.push(segments.length);
          link(cur, nextAround, SilkKind.Spiral, 1.008);
        }
      } else if (rIdx === ringsCount) {
        link(cur, nextAround, SilkKind.Frame, 1);
      }
      if (rIdx < ringsCount) {
        const outward = grid[rIdx + 1][cIdx];
        link(cur, outward, SilkKind.Spoke, 0.992);
        // Cross-mesh irregular cribellate-like sheet threads
        if (random() < 0.55) {
          const diag = grid[rIdx + 1][(cIdx + 1) % radialCount];
          link(cur, diag, SilkKind.Spiral, 1.012);
        }
      }
    }
  }

  // Sensory trip-lines radiating further out onto the surrounding teak bark!
  const outerRow = grid[ringsCount];
  for (let cIdx = 0; cIdx < radialCount; cIdx += 2) {
    const a = (cIdx / radialCount) * Math.PI * 2;
    const mid = add(
      Math.cos(a) * 0.78,
      Math.sin(a) * 0.96 + 0.04,
      0.34 + (random() - 0.5) * 0.03,
      false
    );
    const tip = add(
      Math.cos(a) * 1.02,
      Math.sin(a) * 1.22 + 0.04,
      0.29,
      true
    );
    link(outerRow[cIdx], mid, SilkKind.Spoke, 0.988);
    link(mid, tip, SilkKind.Frame, 0.988);
  }

  const hub = grid[Math.floor(ringsCount * 0.5)][Math.floor(radialCount * 0.75)];
  return new SilkWeb(points, pins, segments, hub, 0.85, spiral);
}
