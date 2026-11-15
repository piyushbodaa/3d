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

export const anasujaSignal = {
  alarmNode: -1,
  alarmAt: 0,
  pumpAt: 0
};

// Notice the X-paired resting angles of Argiope anasuja!
// Legs I (34°) & II (43°) pair closely along the front X-arms; Legs III (134°) & IV (143°) pair along the rear X-arms!
const REST_AIM = [34, 43, 134, 143].map((d) => (d * Math.PI) / 180);
const WALK_AIM = [24, 54, 108, 148].map((d) => (d * Math.PI) / 180);
const LEG_LENGTH = [1.05, 0.98, 0.58, 0.92];
const LEG_SPAN = [0.86, 0.84, 0.74, 0.86];

type OrbLeg = {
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

export function AnasujaSpider({ web }: { web: SilkWeb }) {
  const body = 0.165;
  const legBase = 0.34;

  const parts = useMemo(() => {
    const grain = mx_fractal_noise_float(positionLocal.mul(360), 2, 2, 0.5) as any;
    const fuzz = (base: any, amount: number) =>
      Fn(() => {
        const V = normalize(cameraPosition.sub(positionWorld)) as any;
        const N = normalize(normalWorld) as any;
        const rim = pow(dot(N, V).abs().oneMinus(), 2.4) as any;
        const back = pow(max(dot(V.negate(), sky.toLight), 0), 2).mul(0.7).add(0.3) as any;
        return base.mul(0.08).add(sky.light.mul(rim.mul(back).mul(sky.power).mul(amount)));
      })();

    // Silvery-white appressed pubescence on the flat Argiope carapace (glows bright cyan-white in UV mode!)
    const caraMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.36, metalness: 0.12 });
    const silverBase = mix(color("#cfd4dc"), color("#f7f9fc"), grain.mul(0.5).add(0.5)) as any;
    const caraCol = mix(silverBase, color("#9cf0ff"), sky.uvMode.mul(0.75)) as any;
    caraMat.colorNode = caraCol;
    caraMat.emissiveNode = Fn(() => {
      const f = fuzz(caraCol, 0.55) as any;
      return f.add(color("#6ce2ff").mul(sky.uvMode).mul(0.35));
    })() as any;

    // Pentagonal lobed abdomen with transverse vivid yellow, charcoal-black, white, and warm orange-red border bands!
    const abdomenMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.34 });
    const x = positionLocal.x.abs() as any;
    const y = positionLocal.y as any;
    const z = positionLocal.z as any;
    const top = smoothstep(-0.1, 0.45, z) as any;

    // Transverse yellow/black/white signature bars along y (-1 rear to +1 front)
    const barPhase = fract(y.add(0.85).mul(2.85)) as any;
    const blackBar = smoothstep(0.36, 0.44, barPhase).mul(smoothstep(0.78, 0.7, barPhase)) as any;
    const whiteTrim = smoothstep(0.1, 0.02, barPhase.sub(0.38).abs())
      .max(smoothstep(0.1, 0.02, barPhase.sub(0.74).abs())) as any;
    const orangeRim = smoothstep(0.58, 0.85, x).mul(blackBar.oneMinus()) as any;
    const whiteDots = smoothstep(
      0.26,
      0.1,
      fract(y.mul(5.7)).sub(0.5).abs().add(x.sub(0.24).abs().mul(2.2))
    ).mul(blackBar) as any;

    let abCol: any = color("#ffd11a"); // Canary yellow dorsal ground
    abCol = mix(abCol, color("#e8631c"), orangeRim.mul(0.75));
    abCol = mix(abCol, color("#151418"), blackBar.mul(0.95));
    abCol = mix(abCol, color("#f8f9fa"), whiteTrim.mul(0.88).max(whiteDots));
    // Ventral side: dark with two longitudinal yellow-white paraxial stripes
    const ventralStripes = smoothstep(0.12, 0.04, x.sub(0.24).abs()) as any;
    const ventral = mix(color("#18161a"), color("#ffe46b"), ventralStripes) as any;
    abCol = mix(ventral, abCol, top);
    // In UV pollinator vision, white & yellow regions fluoresce/reflect strongly while black bands absorb UV!
    const uvReflect = mix(color("#120d29"), color("#8ff0ff"), blackBar.oneMinus()) as any;
    abCol = mix(abCol, uvReflect, sky.uvMode.mul(0.72)).mul(grain.mul(0.14).add(1));

    abdomenMat.colorNode = abCol;
    abdomenMat.emissiveNode = Fn(() => {
      const f = fuzz(abCol, 0.44) as any;
      return f.add(color("#6ae6ff").mul(blackBar.oneMinus()).mul(sky.uvMode).mul(0.28));
    })() as any;

    // Banded amber-ochre & jet-black Argiope legs
    const band = fract(positionLocal.y.mul(3)).sub(0.5).abs().mul(2) as any;
    const limbCol = mix(color("#171412"), color("#d4892a"), smoothstep(0.38, 0.62, band)).mul(
      grain.mul(0.18).add(1)
    ) as any;
    const limbMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.45 });
    limbMat.colorNode = limbCol;
    limbMat.emissiveNode = fuzz(limbCol, 0.65) as any;

    const eyeMat = new THREE.MeshStandardNodeMaterial({
      color: "#060608",
      roughness: 0.06,
      metalness: 0.25
    });

    const group = new THREE.Group();
    const geometries: THREE.BufferGeometry[] = [];
    const addMesh = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      at: [number, number, number],
      scale: [number, number, number],
      tilt = 0
    ) => {
      geometries.push(geo);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(...at);
      mesh.scale.set(...scale);
      mesh.rotation.x = tilt;
      group.add(mesh);
      return mesh;
    };

    const b = body;
    // Flat silvery shield-like Argiope cephalothorax
    addMesh(
      shapedSphere((p) => {
        const front = Math.max(0, p.y);
        p.x *= 1 - front * 0.36;
        p.z *= 0.56 + front * 0.16;
      }),
      caraMat,
      [0, b * 0.2, b * 0.05],
      [b * 0.22, b * 0.26, b * 0.12]
    );

    // 8 eyes in two rows
    const eyeBall = new THREE.SphereGeometry(1, 10, 8);
    geometries.push(eyeBall);
    for (const [ex, ey, ez, r] of [
      [0.028, 0.43, 0.12, 0.019],
      [-0.028, 0.43, 0.12, 0.019],
      [0.034, 0.39, 0.13, 0.017],
      [-0.034, 0.39, 0.13, 0.017],
      [0.075, 0.41, 0.1, 0.013],
      [-0.075, 0.41, 0.1, 0.013],
      [0.08, 0.38, 0.11, 0.012],
      [-0.08, 0.38, 0.11, 0.012]
    ]) {
      const m = new THREE.Mesh(eyeBall, eyeMat);
      m.position.set(ex * b, ey * b, ez * b);
      m.scale.setScalar(r * b);
      group.add(m);
    }

    for (const s of [-1, 1]) {
      addMesh(
        shapedSphere((p) => {
          p.y *= 1.15;
        }, 16, 12),
        caraMat,
        [s * b * 0.045, b * 0.45, b * 0.02],
        [b * 0.042, b * 0.075, b * 0.04],
        -0.45
      );
    }

    // Pentagonal, scalloped lateral-lobe abdomen characteristic of Argiope anasuja!
    const abdomen = addMesh(
      shapedSphere(
        (p) => {
          // Truncated anterior shoulders, wide pentagonal midpoint at y ≈ -0.1, pointed rear apex, scalloped lateral lobes!
          const frontTrunc = p.y > 0.55 ? 1 - (p.y - 0.55) * 0.55 : 1;
          const pentWidth =
            p.y >= -0.08
              ? 0.78 + (1 - Math.abs(p.y - 0.15)) * 0.34
              : Math.max(0.18, 1.12 * (1 + (p.y + 0.08) * 0.78));
          const lobes = 1 + 0.095 * Math.cos((p.y + 0.2) * 11) * Math.min(1, Math.abs(p.x) * 1.5);
          p.x *= pentWidth * lobes * frontTrunc;
          p.z *= 0.62 * (1 - Math.max(0, -p.y - 0.4) * 0.35);
        },
        52,
        36
      ),
      abdomenMat,
      [0, -b * 0.33, b * 0.09],
      [b * 0.35, b * 0.42, b * 0.24]
    );

    addMesh(
      new THREE.ConeGeometry(1, 2, 10),
      caraMat,
      [0, -b * 0.74, b * 0.05],
      [b * 0.028, b * 0.025, b * 0.028],
      Math.PI
    );

    const legCount = 8 * 6 + 2 * 3;
    const tube = new THREE.CylinderGeometry(0.8, 1, 1, 10, 1).translate(0, 0.5, 0);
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
      materials: [caraMat, abdomenMat, limbMat, eyeMat],
      geometries
    };
  }, [body]);

  useDispose(...parts.materials, ...parts.geometries);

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
      tug: 2.2,
      home: true,
      seenAlarm: 0,
      seenPump: 0,
      pumpTimer: 0,
      at: new THREE.Vector3(),
      heading: new THREE.Vector3(0, -1, 0),
      yaw: -Math.PI / 2,
      started: false,
      time: 0,
      legs: Array.from({ length: 8 }, (_, i): OrbLeg => {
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
          swingFor: 0.1,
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
      right: new THREE.Vector3(),
      up: new THREE.Vector3(0, 0, 1),
      want: new THREE.Vector3(),
      hip: new THREE.Vector3(),
      joints: Array.from({ length: 7 }, () => new THREE.Vector3()),
      basis: new THREE.Matrix4(),
      q: new THREE.Quaternion(),
      m: new THREE.Matrix4(),
      s: new THREE.Vector3(),
      y: new THREE.Vector3(0, 1, 0)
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
    const { a, b, d, right, up, want, hip, joints, basis, q, m } = s3;
    const topSpeed = 0.8;

    const turn = (toward: number, rate: number) => {
      const by = Math.atan2(Math.sin(toward - s.yaw), Math.cos(toward - s.yaw));
      s.yaw += by * (1 - Math.exp(-delta * rate));
      s.heading.set(Math.cos(s.yaw), Math.sin(s.yaw), 0);
    };

    if (anasujaSignal.pumpAt !== s.seenPump) {
      s.seenPump = anasujaSignal.pumpAt;
      s.pumpTimer = 2.8;
      sound.play("whoosh", { gain: 0.32, pitch: 1.5 });
    }

    if (s.pumpTimer > 0) {
      s.pumpTimer = Math.max(0, s.pumpTimer - delta);
      const env = Math.min(1, s.pumpTimer * 1.8);
      web.pumpAmp = 0.032 * env;
      if (Math.floor((s.time - delta) * 9.4) !== Math.floor(s.time * 9.4)) {
        sound.play("rustle", { gain: 0.08 * env, pitch: 1.5, gap: 0.08 });
      }
    } else {
      web.pumpAmp *= Math.exp(-delta * 8);
    }

    if (anasujaSignal.alarmAt !== s.seenAlarm && anasujaSignal.alarmNode >= 0) {
      s.seenAlarm = anasujaSignal.alarmAt;
      const from =
        s.route.length > 1 ? s.route[Math.min(s.leg + 1, s.route.length - 1)] : (s.route[0] ?? web.hub);
      // Tapping right on the hub triggers defensive web-pumping blur!
      if (anasujaSignal.alarmNode === web.hub || web.around[web.hub].some((seg) => web.segments[seg].a === anasujaSignal.alarmNode || web.segments[seg].b === anasujaSignal.alarmNode)) {
        s.pumpTimer = 2.6;
      } else {
        const route = web.path(from, anasujaSignal.alarmNode);
        if (route.length > 1) {
          s.route = route;
          s.leg = 0;
          s.u = 0;
          s.home = false;
          s.dash = 0.28 + Math.random() * 0.3;
          s.frozen = 0;
          sound.play("scurry", { gain: 0.28, pitch: 1.25 });
        }
      }
    }

    let wanted = 0;
    const moving = s.route.length > 1 && s.leg < s.route.length - 1;
    if (moving) {
      if (s.frozen > 0) s.frozen -= delta;
      else {
        s.dash -= delta;
        if (s.dash <= 0 && !s.home) {
          s.frozen = 0.07 + Math.random() * 0.18;
          s.dash = 0.25 + Math.random() * 0.4;
        }
        wanted = s.home ? topSpeed * 0.34 : topSpeed;
        const left = s.route.length - 1 - s.leg - s.u;
        if (left < 3) wanted *= 0.35 + left * 0.2;
      }
    }
    s.speed += (wanted - s.speed) * (1 - Math.exp(-delta * (wanted > s.speed ? 14 : 22)));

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
        s.wait = s.home ? 0 : 1.8 + Math.random() * 2.2;
        s.route = [end];
        s.leg = 0;
        s.u = 0;
      } else {
        nodePos(s.route[s.leg], a);
        nodePos(s.route[s.leg + 1], b);
        want.copy(a).lerp(b, s.u);
        d.copy(s.at);
        s.at.lerp(want, 1 - Math.exp(-delta * 16));
        d.subVectors(s.at, d).setZ(0);
        if (d.lengthSq() > 1e-12) turn(Math.atan2(d.y, d.x), 8);
      }
    } else {
      const rest = s.route[0] ?? web.hub;
      nodePos(rest, a);
      if (!s.started) s.at.copy(a);
      s.at.lerp(a, 1 - Math.exp(-delta * 12));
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
        turn(-Math.PI / 2, 2.5);
        s.tug -= delta;
        if (s.tug <= 0 && s.pumpTimer <= 0) {
          s.tug = 3 + Math.random() * 4.5;
          const leg = s.legs.find(
            (l) => l.k === (Math.random() < 0.6 ? 0 : 1) && l.side === (Math.random() < 0.5 ? -1 : 1)
          );
          if (leg && leg.swing < 0 && leg.node >= 0) {
            leg.from.copy(leg.foot);
            leg.toNode = leg.node;
            leg.swing = 0;
            leg.swingFor = 0.16;
            leg.low = true;
            web.impulse(leg.node, 0, -0.002, 0.004);
          }
        }
      }
    }

    up.set(0, 0, 1);
    right.crossVectors(s.heading, up).normalize();
    const lifted = s.legs.filter((l) => l.swing >= 0).length;
    s.dip += (lifted / 4 - s.dip) * (1 - Math.exp(-delta * 25));
    // During web-pumping defense, she flexes perpendicular to the hub at ~9.4 Hz!
    const pumpFlex =
      s.pumpTimer > 0
        ? Math.sin(web.time * Math.PI * 2 * web.pumpFreq) * 0.045 * Math.min(1, s.pumpTimer * 2)
        : 0;
    const lift = body * (0.31 - Math.min(1, s.speed / topSpeed) * 0.08 - s.dip * 0.03) + pumpFlex;
    basis.makeBasis(right, s.heading, up);
    basis.setPosition(s.at.x, s.at.y, s.at.z + lift);
    parts.group.matrixAutoUpdate = false;
    parts.group.matrix.copy(basis);
    parts.group.matrixWorldNeedsUpdate = true;
    parts.abdomen.rotation.x = Math.sin(s.time * 1.4) * 0.03;

    const swinging = [0, 0];
    s.legs.forEach((leg) => leg.swing >= 0 && swinging[leg.set]++);
    let slot = 0;
    const bone = (from: THREE.Vector3, to: THREE.Vector3, r: number, drawJoint: boolean) => {
      d.subVectors(to, from);
      const len = d.length();
      q.setFromUnitVectors(s3.y, d.divideScalar(Math.max(len, 1e-9)));
      parts.segments.setMatrixAt(slot, m.compose(from, q, s3.s.set(r, len, r)));
      parts.joints.setMatrixAt(slot, m.compose(from, q, s3.s.setScalar(drawJoint ? r * 1.25 : 0)));
      slot++;
    };

    const atHubStill = !moving && (s.route[0] ?? web.hub) === web.hub && s.speed < 0.04;
    s.legs.forEach((leg, li) => {
      const length = legBase * LEG_LENGTH[leg.k];
      // Blend smoothly into paired X-stance at the hub!
      const baseAim = atHubStill ? REST_AIM[leg.k] : WALK_AIM[leg.k];
      const angle = baseAim + (s.speed > 0.05 ? 0 : Math.sin(s.time * 0.7 + leg.k) * 0.02);
      hip
        .set(
          Math.sin(WALK_AIM[leg.k] * 0.8) * body * 0.17 * leg.side,
          body * (0.24 - leg.k * 0.05),
          body * 0.05
        )
        .applyMatrix4(basis);

      const reach = length * LEG_SPAN[leg.k];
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
          .addScaledVector(up, Math.sin(t * Math.PI) * length * (leg.low ? 0.07 : 0.15));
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
        const due = far > length * (s.speed > 0.05 ? 0.26 : 0.22) || strained;
        if (
          s.pumpTimer <= 0 &&
          due &&
          (strained || (swinging[1 - leg.set] === 0 && !(ahead && ahead.swing >= 0 && ahead.swing < 0.5)))
        ) {
          const swingFor = s.speed > 0.05 ? Math.max(0.05, 0.12 - s.speed * 0.07) : 0.14;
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
          slant: atHubStill ? 0.85 : 1.12,
          kneeScale: atHubStill ? 0.65 : 0.95
        },
        joints
      );

      const r = body * 0.048;
      const taper = [1.15, 1, 0.85, 0.78, 0.54, 0.36];
      for (let n = 0; n < 6; n++) bone(joints[n], joints[n + 1], r * taper[n], n > 0);

      let spine = li * 10;
      const spike = (base: THREE.Vector3, dir: THREE.Vector3, sLen: number, sWidth: number) => {
        q.setFromUnitVectors(s3.y, dir.normalize());
        parts.spines.setMatrixAt(spine++, m.compose(base, q, s3.s.set(sWidth, sLen, sWidth)));
      };
      for (const n of [1, 3, 4]) {
        d.subVectors(joints[n + 1], joints[n]).normalize();
        for (let k = 0; k < 3; k++) {
          b.lerpVectors(joints[n], joints[n + 1], (k + 1) / 4);
          a.copy(d)
            .multiplyScalar(0.6)
            .addScaledVector(up, 0.55)
            .addScaledVector(across, k % 2 ? 0.45 : -0.45);
          spike(b, a, r * taper[n] * 3.1, r * taper[n] * 0.16);
        }
      }
      d.subVectors(joints[6], joints[5]).normalize();
      spike(joints[6], a.copy(d).addScaledVector(up, -0.9), r * 0.88, r * 0.22);
    });

    const feel = s.speed < 0.05 ? 1 : 0.2;
    for (const side of [-1, 1]) {
      const tap = Math.max(0, Math.sin(s.time * 7 + side * 1.4)) * feel;
      joints[0].set(side * body * 0.075, body * 0.39, body * 0.06).applyMatrix4(basis);
      joints[1].set(side * body * 0.12, body * 0.53, body * (0.14 - tap * 0.03)).applyMatrix4(basis);
      joints[2].set(side * body * 0.11, body * (0.65 + tap * 0.02), body * (0.02 - tap * 0.09)).applyMatrix4(basis);
      joints[3].set(side * body * 0.09, body * 0.71, body * (-0.04 - tap * 0.07)).applyMatrix4(basis);
      const pr = body * 0.04;
      bone(joints[0], joints[1], pr, false);
      bone(joints[1], joints[2], pr * 0.9, true);
      bone(joints[2], joints[3], pr * 1.05, true);
    }

    s.started = true;
    parts.segments.instanceMatrix.needsUpdate = true;
    parts.joints.instanceMatrix.needsUpdate = true;
    parts.spines.instanceMatrix.needsUpdate = true;
  });

  return (
    <>
      <primitive object={parts.group} />
      <primitive object={parts.segments} />
      <primitive object={parts.joints} />
      <primitive object={parts.spines} />
    </>
  );
}
