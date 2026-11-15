"use client";

import { useFrame } from "@react-three/fiber";
import { useMemo } from "react";
import * as THREE from "three/webgpu";
import {
  Fn,
  cameraPosition,
  color,
  dot,
  fract,
  max,
  mix,
  mx_fractal_noise_float,
  normalWorld,
  normalize,
  positionLocal,
  positionWorld,
  pow,
  smoothstep
} from "three/tsl";
import { STANDARD_SEGMENTS, shapedSphere, solveLegIK } from "../shared/arachnid/math";
import type { SilkWeb } from "../shared/arachnid/orbweb";
import { sky } from "../shared/arachnid/sky";
import { useDispose } from "../shared/engine/dispose";
import { sound } from "../shared/engine/sound";

/* eslint-disable @typescript-eslint/no-explicit-any -- TSL's node types do not model every operator. */

export const pilipesSignal = {
  alarmNode: -1,
  alarmAt: 0,
  courtshipAt: 0
};

// Nephila pilipes female has extraordinarily long Legs I, II, and IV, and shorter stabilizing Leg III!
const NEPHILA_LEN = [1.14, 1.04, 0.54, 0.98];
const NEPHILA_AIM = [20, 46, 102, 152].map((d) => (d * Math.PI) / 180);
const NEPHILA_SPAN = [0.88, 0.85, 0.75, 0.88];

type GoldenLeg = {
  side: number;
  k: number;
  set: number;
  node: number;
  toNode: number;
  foot: THREE.Vector3;
  from: THREE.Vector3;
  to: THREE.Vector3;
  swing: number;
  swingFor: number;
  low: boolean;
};

export function PilipesPair({ web }: { web: SilkWeb }) {
  // Giant female: body = 0.24, legBase = 0.68 -> ~1.5 unit legspan across the golden wheel!
  const body = 0.24;
  const legBase = 0.68;

  const female = useMemo(() => {
    const grain = mx_fractal_noise_float(positionLocal.mul(360), 2, 2, 0.5) as any;
    const fuzz = (base: any, amount: number) =>
      Fn(() => {
        const V = normalize(cameraPosition.sub(positionWorld)) as any;
        const N = normalize(normalWorld) as any;
        const rim = pow(dot(N, V).abs().oneMinus(), 2.5) as any;
        const back = pow(max(dot(V.negate(), sky.toLight), 0), 2).mul(0.7).add(0.3) as any;
        return base.mul(0.08).add(sky.light.mul(rim.mul(back).mul(sky.power).mul(amount)));
      })();

    // Silvery-white to pale-gold pubescent Nephila pilipes carapace
    const caraMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.36, metalness: 0.16 });
    const caraCol = mix(color("#c4c2b4"), color("#f6f2df"), grain.mul(0.5).add(0.5)) as any;
    caraMat.colorNode = caraCol;
    caraMat.emissiveNode = fuzz(caraCol, 0.5) as any;

    // Long cylindrical Nephila pilipes abdomen:
    // Velvety olive-black dorsum with TWO bold longitudinal canary-yellow stripes + lateral yellow-white spot rows!
    const abdomenMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.36 });
    const x = positionLocal.x.abs() as any;
    const y = positionLocal.y as any;
    const z = positionLocal.z as any;
    const topMask = smoothstep(-0.15, 0.4, z) as any;

    const twinStripes = smoothstep(0.11, 0.04, x.sub(0.26).abs()).mul(
      smoothstep(-0.82, 0.85, y)
    ) as any;
    const anteriorCollar = smoothstep(0.12, 0.03, y.sub(0.78).abs()).mul(
      smoothstep(0.55, 0.2, x)
    ) as any;
    const lateralSpots = smoothstep(
      0.24,
      0.09,
      fract(y.mul(5.2)).sub(0.5).abs().add(x.sub(0.58).abs().mul(1.8))
    ) as any;

    let abCol: any = mix(color("#171914"), color("#2b2e1b"), grain.mul(0.5).add(0.5));
    abCol = mix(abCol, color("#ffd624"), twinStripes.max(anteriorCollar).mul(topMask));
    abCol = mix(abCol, color("#fff099"), lateralSpots.mul(0.9));
    abdomenMat.colorNode = abCol;
    abdomenMat.emissiveNode = fuzz(abCol, 0.42) as any;

    // Long slender jet-black legs with warm golden-yellow joint bands!
    const jointGold = smoothstep(0.32, 0.08, positionLocal.y.sub(0.12).abs()) as any;
    const limbCol = mix(color("#131210"), color("#e6ab22"), jointGold.mul(0.9)).mul(
      grain.mul(0.18).add(1)
    ) as any;
    const limbMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.42 });
    limbMat.colorNode = limbCol;
    limbMat.emissiveNode = fuzz(limbCol, 0.55) as any;

    const hornMat = new THREE.MeshStandardNodeMaterial({
      color: "#090909",
      roughness: 0.08,
      metalness: 0.28
    });

    const group = new THREE.Group();
    const geometries: THREE.BufferGeometry[] = [];
    const addMesh = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      pos: [number, number, number],
      sc: [number, number, number],
      rx = 0
    ) => {
      geometries.push(geo);
      const m = new THREE.Mesh(geo, mat);
      m.position.set(...pos);
      m.scale.set(...sc);
      m.rotation.x = rx;
      group.add(m);
      return m;
    };

    const b = body;
    addMesh(
      shapedSphere((p) => {
        const front = Math.max(0, p.y);
        p.x *= 1 - front * 0.34;
        p.z *= 0.68 + front * 0.2;
      }),
      caraMat,
      [0, b * 0.19, b * 0.06],
      [b * 0.21, b * 0.27, b * 0.14]
    );

    // Pair of glossy black dorsal thoracic tubercles characteristic of Nephila pilipes!
    for (const s of [-1, 1]) {
      addMesh(
        new THREE.ConeGeometry(1, 2.2, 8),
        hornMat,
        [s * b * 0.06, b * 0.16, b * 0.17],
        [b * 0.018, b * 0.024, b * 0.018],
        Math.PI * 0.5
      );
    }

    const eyeBall = new THREE.SphereGeometry(1, 10, 8);
    geometries.push(eyeBall);
    for (const [ex, ey, ez, r] of [
      [0.03, 0.43, 0.14, 0.02],
      [-0.03, 0.43, 0.14, 0.02],
      [0.035, 0.39, 0.15, 0.018],
      [-0.035, 0.39, 0.15, 0.018],
      [0.08, 0.41, 0.11, 0.014],
      [-0.08, 0.41, 0.11, 0.014]
    ]) {
      const m = new THREE.Mesh(eyeBall, hornMat);
      m.position.set(ex * b, ey * b, ez * b);
      m.scale.setScalar(r * b);
      group.add(m);
    }

    // Massive jet-black chelicerae
    for (const s of [-1, 1]) {
      addMesh(
        shapedSphere((p) => {
          p.y *= 1.2;
        }, 16, 12),
        hornMat,
        [s * b * 0.048, b * 0.46, b * 0.025],
        [b * 0.048, b * 0.085, b * 0.045],
        -0.45
      );
    }

    // Long cylindrical opisthosoma extending far behind the carapace!
    const abdomen = addMesh(
      shapedSphere(
        (p) => {
          p.x *= 0.88 - Math.max(0, -p.y - 0.3) * 0.22;
          p.z *= 0.86;
          // Slight upward curve at rear tip typical of Nephila pilipes
          if (p.y < -0.3) p.z += (-p.y - 0.3) * 0.16;
        },
        48,
        32
      ),
      abdomenMat,
      [0, -b * 0.52, b * 0.1],
      [b * 0.16, b * 0.62, b * 0.15]
    );

    const legCount = 8 * 6 + 2 * 3;
    const tube = new THREE.CylinderGeometry(0.78, 1, 1, 10, 1).translate(0, 0.5, 0);
    const segments = new THREE.InstancedMesh(tube, limbMat, legCount);
    segments.frustumCulled = false;
    const knob = new THREE.SphereGeometry(1, 10, 8);
    const joints = new THREE.InstancedMesh(knob, limbMat, legCount);
    joints.frustumCulled = false;
    const spike = new THREE.ConeGeometry(1, 1, 6).translate(0, 0.5, 0);
    const spines = new THREE.InstancedMesh(spike, limbMat, 8 * 10);
    spines.frustumCulled = false;
    geometries.push(tube, knob, spike);

    return {
      group,
      abdomen,
      segments,
      joints,
      spines,
      materials: [caraMat, abdomenMat, limbMat, hornMat],
      geometries
    };
  }, [body]);

  // Tiny crimson-amber dwarf male (~1/8th the giant female's size!) perched cautiously above the hub!
  const dwarfMale = useMemo(() => {
    const mb = body * 0.16; // ~5 mm vs 45 mm female!
    const maleMat = new THREE.MeshStandardNodeMaterial({
      color: "#d94b1e",
      roughness: 0.32,
      emissive: "#ff6a2b",
      emissiveIntensity: 0.22
    });
    const palpBulbMat = new THREE.MeshStandardNodeMaterial({
      color: "#2a120a",
      roughness: 0.18
    });

    const grp = new THREE.Group();
    const geos: THREE.BufferGeometry[] = [];
    const cGeo = new THREE.SphereGeometry(1, 16, 12);
    const aGeo = new THREE.SphereGeometry(1, 16, 12);
    const lGeo = new THREE.CylinderGeometry(0.0014, 0.0022, 1, 6).translate(0, 0.5, 0);
    geos.push(cGeo, aGeo, lGeo);

    const cara = new THREE.Mesh(cGeo, maleMat);
    cara.position.set(0, mb * 0.18, mb * 0.08);
    cara.scale.set(mb * 0.24, mb * 0.28, mb * 0.18);
    grp.add(cara);

    const ab = new THREE.Mesh(aGeo, maleMat);
    ab.position.set(0, -mb * 0.34, mb * 0.09);
    ab.scale.set(mb * 0.18, mb * 0.36, mb * 0.17);
    grp.add(ab);

    // Oversized dark embolus pedipalp bulbs characteristic of adult male Nephilids!
    for (const sx of [-1, 1]) {
      const bulb = new THREE.Mesh(cGeo, palpBulbMat);
      bulb.position.set(sx * mb * 0.12, mb * 0.52, mb * 0.04);
      bulb.scale.setScalar(mb * 0.09);
      grp.add(bulb);
    }

    // 8 delicate amber-crimson legs splayed on the upper golden spokes
    const legMeshes: THREE.Mesh[] = [];
    for (let i = 0; i < 8; i++) {
      const side = i < 4 ? -1 : 1;
      const k = i % 4;
      const ang = NEPHILA_AIM[k];
      const len = mb * 2.9 * NEPHILA_LEN[k];
      const lm = new THREE.Mesh(lGeo, maleMat);
      lm.position.set(side * mb * 0.12, mb * (0.22 - k * 0.06), mb * 0.05);
      lm.scale.set(1, len, 1);
      lm.rotation.z = -side * ang;
      lm.rotation.x = -0.18;
      grp.add(lm);
      legMeshes.push(lm);
    }

    return { grp, legMeshes, materials: [maleMat, palpBulbMat], geometries: geos };
  }, [body]);

  useDispose(
    ...female.materials,
    ...female.geometries,
    ...dwarfMale.materials,
    ...dwarfMale.geometries
  );

  // Pick an upper-right spoke node ~0.42 units above the high hub for the dwarf male's home station!
  const maleHomeNode = useMemo(() => {
    const hx = web.position[web.hub * 3];
    const hy = web.position[web.hub * 3 + 1];
    let best = web.hub;
    let bestScore = Infinity;
    for (let i = 0; i < web.count; i++) {
      if (web.pinned[i]) continue;
      const dx = web.position[i * 3] - (hx + 0.22);
      const dy = web.position[i * 3 + 1] - (hy + 0.38);
      const sc = dx * dx + dy * dy;
      if (sc < bestScore) {
        bestScore = sc;
        best = i;
      }
    }
    return best;
  }, [web]);

  const state = useMemo(
    () => ({
      route: [] as number[],
      leg: 0,
      u: 0,
      speed: 0,
      dash: 0,
      frozen: 0,
      wait: 0,
      dip: 0,
      tug: 2.8,
      home: true,
      seenAlarm: 0,
      seenCourt: 0,
      courting: 0, // >0 while dwarf male approaches & plucks courtship cadence!
      at: new THREE.Vector3(),
      heading: new THREE.Vector3(0, -1, 0),
      yaw: -Math.PI / 2,
      started: false,
      time: 0,
      legs: Array.from({ length: 8 }, (_, i): GoldenLeg => {
        const side = i < 4 ? -1 : 1;
        const k = i % 4;
        return {
          side,
          k,
          set: (k + (side > 0 ? 1 : 0)) % 2,
          node: -1,
          toNode: -1,
          foot: new THREE.Vector3(),
          from: new THREE.Vector3(),
          to: new THREE.Vector3(),
          swing: -1,
          swingFor: 0.12,
          low: false
        };
      })
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [web]
  );

  const s3 = useMemo(
    () => ({
      a: new THREE.Vector3(),
      b: new THREE.Vector3(),
      d: new THREE.Vector3(),
      malePos: new THREE.Vector3(),
      right: new THREE.Vector3(),
      up: new THREE.Vector3(0, 0, 1),
      want: new THREE.Vector3(),
      hip: new THREE.Vector3(),
      joints: Array.from({ length: 7 }, () => new THREE.Vector3()),
      basis: new THREE.Matrix4(),
      q: new THREE.Quaternion(),
      m: new THREE.Matrix4(),
      s: new THREE.Vector3(),
      yAxis: new THREE.Vector3(0, 1, 0)
    }),
    []
  );

  const nodePos = (i: number, out: THREE.Vector3) =>
    out.set(web.position[i * 3], web.position[i * 3 + 1], web.position[i * 3 + 2]);

  const grip = (at: THREE.Vector3, reach: number, avoid = -1) => {
    let best = -1;
    let bestD = reach * reach;
    const p = web.position;
    const held = state.legs.map((l) => (l.swing >= 0 ? l.toNode : l.node));
    for (let i = 0; i < web.count; i++) {
      if (i === avoid || web.pinned[i] || held.includes(i)) continue;
      const d = (p[i * 3] - at.x) ** 2 + (p[i * 3 + 1] - at.y) ** 2 + (p[i * 3 + 2] - at.z) ** 2;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  };

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 1 / 30);
    const s = state;
    s.time += delta;
    const { a, b, d, malePos, right, up, want, hip, joints, basis, q, m, yAxis } = s3;
    const topSpeed = 0.62;

    if (pilipesSignal.courtshipAt !== s.seenCourt) {
      s.seenCourt = pilipesSignal.courtshipAt;
      s.courting = 4.2;
    }

    // Dwarf male positioning & rhythmic courtship plucking!
    nodePos(maleHomeNode, malePos);
    nodePos(web.hub, a);
    if (s.courting > 0) {
      s.courting = Math.max(0, s.courting - delta);
      // Creep cautiously halfway down toward the giant female's hub, plucking soft 3-beat silk signals!
      const approach = Math.sin(Math.min(1, (4.2 - s.courting) / 1.2) * Math.PI * 0.5) *
        Math.min(1, s.courting / 0.9) *
        0.58;
      malePos.lerp(a, approach);
      const beat = s.time * 4.5;
      if (Math.floor(beat) !== Math.floor(beat - delta * 4.5) && Math.floor(beat) % 4 !== 3) {
        web.impulse(maleHomeNode, 0, -0.002, 0.005);
        sound.play("pluck", { gain: 0.14, pitch: 2.15, size: 0.25, pan: malePos.x * 0.4 });
      }
    }
    // Orient dwarf male facing down-spoke toward the giant female
    d.subVectors(a, malePos).setZ(0);
    if (d.lengthSq() < 1e-6) d.set(0, -1, 0);
    d.normalize();
    up.set(0, 0, 1);
    right.crossVectors(d, up).normalize();
    basis.makeBasis(right, d, up);
    basis.setPosition(malePos.x, malePos.y, malePos.z + 0.015);
    dwarfMale.grp.matrixAutoUpdate = false;
    dwarfMale.grp.matrix.copy(basis);
    dwarfMale.grp.matrixWorldNeedsUpdate = true;
    dwarfMale.legMeshes.forEach((lm, idx) => {
      const side = idx < 4 ? -1 : 1;
      const k = idx % 4;
      const tap = s.courting > 0 && k === 0 ? Math.sin(s.time * 22 + side) * 0.18 : 0;
      lm.rotation.z = -side * NEPHILA_AIM[k] + tap;
    });

    // Giant female locomotion
    const turn = (toward: number, rate: number) => {
      const by = Math.atan2(Math.sin(toward - s.yaw), Math.cos(toward - s.yaw));
      s.yaw += by * (1 - Math.exp(-delta * rate));
      s.heading.set(Math.cos(s.yaw), Math.sin(s.yaw), 0);
    };

    if (pilipesSignal.alarmAt !== s.seenAlarm && pilipesSignal.alarmNode >= 0) {
      s.seenAlarm = pilipesSignal.alarmAt;
      const from =
        s.route.length > 1 ? s.route[Math.min(s.leg + 1, s.route.length - 1)] : (s.route[0] ?? web.hub);
      const route = web.path(from, pilipesSignal.alarmNode);
      if (route.length > 1) {
        s.route = route;
        s.leg = 0;
        s.u = 0;
        s.home = false;
        s.dash = 0.35 + Math.random() * 0.3;
        s.frozen = 0;
      }
    }

    let wanted = 0;
    const moving = s.route.length > 1 && s.leg < s.route.length - 1;
    if (moving) {
      if (s.frozen > 0) s.frozen -= delta;
      else {
        s.dash -= delta;
        if (s.dash <= 0 && !s.home) {
          s.frozen = 0.08 + Math.random() * 0.2;
          s.dash = 0.3 + Math.random() * 0.4;
        }
        wanted = s.home ? topSpeed * 0.32 : topSpeed;
        const left = s.route.length - 1 - s.leg - s.u;
        if (left < 3) wanted *= 0.35 + left * 0.2;
      }
    }
    s.speed += (wanted - s.speed) * (1 - Math.exp(-delta * (wanted > s.speed ? 12 : 20)));

    if (moving) {
      nodePos(s.route[s.leg], a);
      nodePos(s.route[s.leg + 1], b);
      s.u += (s.speed * delta) / Math.max(1e-4, a.distanceTo(b));
      while (s.u >= 1 && s.leg < s.route.length - 1) {
        s.u -= 1;
        s.leg++;
      }
      if (s.leg >= s.route.length - 1) {
        const end = s.route[s.route.length - 1];
        s.wait = s.home ? 0 : 2.2 + Math.random() * 2;
        s.route = [end];
        s.leg = 0;
        s.u = 0;
      } else {
        nodePos(s.route[s.leg], a);
        nodePos(s.route[s.leg + 1], b);
        want.copy(a).lerp(b, s.u);
        d.copy(s.at);
        s.at.lerp(want, 1 - Math.exp(-delta * 15));
        d.subVectors(s.at, d).setZ(0);
        if (d.lengthSq() > 1e-12) turn(Math.atan2(d.y, d.x), 6.5);
      }
    } else {
      const rest = s.route[0] ?? web.hub;
      nodePos(rest, a);
      if (!s.started) s.at.copy(a);
      s.at.lerp(a, 1 - Math.exp(-delta * 10));
      if (s.wait > 0) {
        s.wait -= delta;
        if (s.wait <= 0) {
          const route = web.path(rest, web.hub);
          if (route.length > 1) {
            s.route = route;
            s.leg = 0;
            s.u = 0;
            s.home = true;
          }
        }
      } else if (rest === web.hub || s.home) {
        // Gentle head-down poise at the high golden hub (turning slightly attentively when the male courts!)
        const courtTilt = s.courting > 0 ? 0.14 : 0;
        turn(-Math.PI / 2 + courtTilt, 2);
        s.tug -= delta;
        if (s.tug <= 0) {
          s.tug = 3 + Math.random() * 5;
          const leg = s.legs.find(
            (l) => l.k === (Math.random() < 0.6 ? 0 : 1) && l.side === (Math.random() < 0.5 ? -1 : 1)
          );
          if (leg && leg.swing < 0 && leg.node >= 0) {
            leg.from.copy(leg.foot);
            leg.toNode = leg.node;
            leg.swing = 0;
            leg.swingFor = 0.2;
            leg.low = true;
            web.impulse(leg.node, 0, -0.002, 0.004);
          }
        }
      }
    }

    up.set(0, 0, 1);
    right.crossVectors(s.heading, up).normalize();
    const lifted = s.legs.filter((l) => l.swing >= 0).length;
    s.dip += (lifted / 4 - s.dip) * (1 - Math.exp(-delta * 22));
    const lift = body * (0.34 - Math.min(1, s.speed / topSpeed) * 0.08 - s.dip * 0.03);
    basis.makeBasis(right, s.heading, up);
    basis.setPosition(s.at.x, s.at.y, s.at.z + lift);
    female.group.matrixAutoUpdate = false;
    female.group.matrix.copy(basis);
    female.group.matrixWorldNeedsUpdate = true;
    female.abdomen.rotation.x = Math.sin(s.time * 1.2) * 0.03;

    const swinging = [0, 0];
    s.legs.forEach((leg) => leg.swing >= 0 && swinging[leg.set]++);
    let slot = 0;
    const bone = (from: THREE.Vector3, to: THREE.Vector3, r: number, drawJoint: boolean) => {
      d.subVectors(to, from);
      const len = d.length();
      q.setFromUnitVectors(yAxis, d.divideScalar(Math.max(len, 1e-9)));
      female.segments.setMatrixAt(slot, m.compose(from, q, s3.s.set(r, len, r)));
      female.joints.setMatrixAt(slot, m.compose(from, q, s3.s.setScalar(drawJoint ? r * 1.25 : 0)));
      slot++;
    };

    s.legs.forEach((leg, li) => {
      const length = legBase * NEPHILA_LEN[leg.k];
      const angle = NEPHILA_AIM[leg.k] + (s.speed > 0.05 ? 0 : Math.sin(s.time * 0.65 + leg.k) * 0.025);
      hip
        .set(
          Math.sin(NEPHILA_AIM[leg.k] * 0.8) * body * 0.17 * leg.side,
          body * (0.24 - leg.k * 0.05),
          body * 0.06
        )
        .applyMatrix4(basis);

      const reach = length * NEPHILA_SPAN[leg.k];
      want
        .copy(s.at)
        .addScaledVector(s.heading, Math.cos(angle) * reach)
        .addScaledVector(right, Math.sin(angle) * reach * leg.side);

      if (!s.started) {
        leg.node = grip(want, length * 0.6);
        if (leg.node >= 0) nodePos(leg.node, leg.foot);
        else leg.foot.copy(want);
      }
      if (leg.swing >= 0) {
        leg.swing += delta / leg.swingFor;
        const t = Math.min(1, leg.swing);
        if (leg.toNode >= 0) nodePos(leg.toNode, b);
        else b.copy(leg.to);
        leg.foot
          .lerpVectors(leg.from, b, t * t * (3 - 2 * t))
          .addScaledVector(up, Math.sin(t * Math.PI) * length * (leg.low ? 0.07 : 0.16));
        if (t >= 1) {
          leg.swing = -1;
          leg.node = leg.toNode;
          leg.low = false;
        }
      } else {
        if (leg.node >= 0) nodePos(leg.node, leg.foot);
        const far = leg.foot.distanceTo(want);
        const strained = leg.foot.distanceTo(hip) > length * 0.92;
        const ahead = s.legs.find((o) => o.side === leg.side && o.k === leg.k - 1);
        const due = far > length * (s.speed > 0.05 ? 0.26 : 0.2) || strained;
        if (due && (strained || (swinging[1 - leg.set] === 0 && !(ahead && ahead.swing >= 0 && ahead.swing < 0.5)))) {
          const swingFor = s.speed > 0.05 ? Math.max(0.06, 0.14 - s.speed * 0.08) : 0.16;
          d.copy(want).addScaledVector(s.heading, s.speed * swingFor);
          let target = grip(d, length * 0.35, leg.node);
          if (target < 0) target = grip(d, length * 0.7, leg.node);
          leg.toNode = target;
          leg.to.copy(d);
          leg.from.copy(leg.foot);
          leg.swing = 0;
          leg.swingFor = swingFor;
          leg.low = false;
          swinging[leg.set]++;
        }
      }

      const across = solveLegIK(
        {
          hip,
          foot: leg.foot,
          up,
          length,
          segments: STANDARD_SEGMENTS,
          slant: 1.16,
          kneeScale: 1.0
        },
        joints
      );

      // Slender, graceful black-and-gold Nephilid limbs
      const r = body * 0.036;
      const taper = [1.2, 1.0, 0.86, 0.76, 0.52, 0.35];
      for (let n = 0; n < 6; n++) bone(joints[n], joints[n + 1], r * taper[n], n > 0);

      let spine = li * 10;
      const spike = (base: THREE.Vector3, dir: THREE.Vector3, sLen: number, sWidth: number) => {
        q.setFromUnitVectors(yAxis, dir.normalize());
        female.spines.setMatrixAt(spine++, m.compose(base, q, s3.s.set(sWidth, sLen, sWidth)));
      };
      for (const n of [1, 3, 4]) {
        d.subVectors(joints[n + 1], joints[n]).normalize();
        for (let k = 0; k < 3; k++) {
          b.lerpVectors(joints[n], joints[n + 1], (k + 1) / 4);
          a.copy(d)
            .multiplyScalar(0.6)
            .addScaledVector(up, 0.55)
            .addScaledVector(across, k % 2 ? 0.45 : -0.45);
          spike(b, a, r * taper[n] * 2.8, r * taper[n] * 0.16);
        }
      }
      d.subVectors(joints[6], joints[5]).normalize();
      spike(joints[6], a.copy(d).addScaledVector(up, -0.9), r * 0.9, r * 0.22);
    });

    const feel = s.speed < 0.05 ? 1 : 0.2;
    for (const side of [-1, 1]) {
      const tap = Math.max(0, Math.sin(s.time * 6 + side * 1.4)) * feel;
      joints[0].set(side * body * 0.075, body * 0.4, body * 0.07).applyMatrix4(basis);
      joints[1].set(side * body * 0.12, body * 0.55, body * (0.15 - tap * 0.03)).applyMatrix4(basis);
      joints[2].set(side * body * 0.11, body * 0.68, body * (0.02 - tap * 0.09)).applyMatrix4(basis);
      joints[3].set(side * body * 0.095, body * 0.74, body * (-0.04 - tap * 0.07)).applyMatrix4(basis);
      const pr = body * 0.035;
      bone(joints[0], joints[1], pr, false);
      bone(joints[1], joints[2], pr * 0.9, true);
      bone(joints[2], joints[3], pr * 1.05, true);
    }

    s.started = true;
    female.segments.instanceMatrix.needsUpdate = true;
    female.joints.instanceMatrix.needsUpdate = true;
    female.spines.instanceMatrix.needsUpdate = true;
  });

  return (
    <>
      <primitive object={female.group} />
      <primitive object={female.segments} />
      <primitive object={female.joints} />
      <primitive object={female.spines} />
      <primitive object={dwarfMale.grp} />
    </>
  );
}
