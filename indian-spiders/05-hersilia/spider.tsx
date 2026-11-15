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
  mix,
  mx_fractal_noise_float,
  mx_noise_float,
  normalWorld,
  normalize,
  positionLocal,
  positionWorld,
  pow,
  smoothstep,
  uniform
} from "three/tsl";
import { HERSILIA_SEGMENTS, shapedSphere, solveLegIK } from "../shared/arachnid/math";
import { sky } from "../shared/arachnid/sky";
import { useDispose } from "../shared/engine/dispose";
import { sound } from "../shared/engine/sound";

/* eslint-disable @typescript-eslint/no-explicit-any -- TSL's node types do not model every operator. */

export const TRUNK_RADIUS = 1.45;
export const TRUNK_CENTER_Z = -1.18;

// Maps cylindrical trunk coordinates (theta around Y axis, y height) to 3D position & outward normal!
export function trunkPoint(theta: number, y: number, lift = 0, out = new THREE.Vector3()) {
  const r = TRUNK_RADIUS + lift;
  return out.set(Math.sin(theta) * r, y, Math.cos(theta) * r + TRUNK_CENTER_Z);
}

export function trunkNormal(theta: number, out = new THREE.Vector3()) {
  return out.set(Math.sin(theta), 0, Math.cos(theta)).normalize();
}

export type BarkAnt = {
  id: number;
  theta: number;
  y: number;
  vx: number;
  vy: number;
  wrapped: number; // 0 = free & walking, >0 = mummified in silk on the bark!
  held: boolean;
};

export const hersiliaSignal = {
  ants: [] as BarkAnt[],
  spawnAt: 0,
  clearWrapsAt: 0
};

// Authentic Hersilia savignyi leg proportions:
// Legs I, II, and IV are enormously long & radially splayed; Leg III is ~1/3 length!
const HERSILIA_LEN = [1.18, 1.24, 0.42, 1.14];
const HERSILIA_AIM = [32, 68, 104, 142].map((d) => (d * Math.PI) / 180);
const HERSILIA_SPAN = [0.92, 0.94, 0.84, 0.92];

type BarkLeg = {
  side: number;
  k: number;
  set: number;
  foot: THREE.Vector3;
  from: THREE.Vector3;
  to: THREE.Vector3;
  swing: number;
  swingFor: number;
};

export function HersiliaSpider({ spotter }: { spotter: boolean }) {
  const body = 0.16;
  const legBase = 0.56; // Huge ~70mm radial legspan relative to flat 9mm body!

  const spotterUniform = useMemo(() => uniform(0), []);
  spotterUniform.value = spotter ? 1 : 0;

  const parts = useMemo(() => {
    const barkNoise = mx_fractal_noise_float(positionLocal.mul(18), 3, 2, 0.55) as any;
    const fineSpeck = mx_noise_float(positionLocal.mul(120)) as any;

    const spotterRim = () =>
      Fn(() => {
        const V = normalize(cameraPosition.sub(positionWorld)) as any;
        const N = normalize(normalWorld) as any;
        const rim = pow(dot(N, V).abs().oneMinus(), 2.0) as any;
        return color("#b8ff6a")
          .mul(rim)
          .mul(spotterUniform)
          .mul(1.25)
          .add(sky.light.mul(rim).mul(0.06));
      })();

    // Lichen-and-bark mottled wafer-flat prosoma & sub-pentagonal abdomen!
    const bodyMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.78 });
    const x = positionLocal.x.abs() as any;
    const y = positionLocal.y as any;
    const lichenPatch = smoothstep(-0.08, 0.28, barkNoise) as any;
    const darkChevron = smoothstep(0.14, 0.03, fract(y.mul(3.5).add(x.mul(1.8))).sub(0.5).abs()).mul(
      smoothstep(0.55, 0.15, x)
    ) as any;
    let mottled: any = mix(color("#5e5141"), color("#9ca689"), lichenPatch);
    mottled = mix(mottled, color("#c9d1b8"), smoothstep(0.32, 0.55, fineSpeck).mul(0.65));
    mottled = mix(mottled, color("#261f18"), darkChevron.mul(0.75));
    bodyMat.colorNode = mottled;
    bodyMat.emissiveNode = spotterRim() as any;

    // Finely annulated (ring-banded) camouflage legs & long twin spinnerets
    const limbMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.72 });
    const annuli = smoothstep(0.22, 0.52, fract(positionLocal.y.mul(4.5)).sub(0.5).abs()) as any;
    const limbCol = mix(color("#342b22"), color("#a9b396"), annuli).mul(
      fineSpeck.mul(0.15).add(0.95)
    ) as any;
    limbMat.colorNode = limbCol;
    limbMat.emissiveNode = spotterRim() as any;

    const eyeMat = new THREE.MeshStandardNodeMaterial({ color: "#080808", roughness: 0.08 });

    const group = new THREE.Group();
    const geometries: THREE.BufferGeometry[] = [];
    const addMesh = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      pos: [number, number, number],
      sc: [number, number, number]
    ) => {
      geometries.push(geo);
      const m = new THREE.Mesh(geo, mat);
      m.position.set(...pos);
      m.scale.set(...sc);
      group.add(m);
      return m;
    };

    const b = body;
    // Wafer-flat circular Hersiliid carapace with raised median ocular tubercle
    addMesh(
      shapedSphere((p) => {
        p.z *= 0.36;
        if (p.z > 0 && p.y > 0.25 && Math.abs(p.x) < 0.32) p.z += 0.24; // Ocular tubercle
      }, 32, 20),
      bodyMat,
      [0, b * 0.2, b * 0.03],
      [b * 0.26, b * 0.26, b * 0.14]
    );

    const eyeGeo = new THREE.SphereGeometry(1, 10, 8);
    geometries.push(eyeGeo);
    for (const [ex, ey, ez, er] of [
      [0.028, 0.34, 0.095, 0.018],
      [-0.028, 0.34, 0.095, 0.018],
      [0.055, 0.31, 0.088, 0.015],
      [-0.055, 0.31, 0.088, 0.015]
    ]) {
      const em = new THREE.Mesh(eyeGeo, eyeMat);
      em.position.set(ex * b, ey * b, ez * b);
      em.scale.setScalar(er * b);
      group.add(em);
    }

    // Wafer-flat sub-pentagonal abdomen
    addMesh(
      shapedSphere((p) => {
        p.z *= 0.38;
        p.x *= 1.08 - Math.max(0, -p.y - 0.15) * 0.42;
      }, 38, 24),
      bodyMat,
      [0, -b * 0.28, b * 0.035],
      [b * 0.31, b * 0.36, b * 0.16]
    );

    // Instanced bones: 8 legs * 6 segments + 2 palps * 3 + 2 TWIN ARTICULATED SPINNERET TAILS * 3 segments!
    const totalSegs = 8 * 6 + 2 * 3 + 2 * 3;
    const tube = new THREE.CylinderGeometry(0.78, 1, 1, 9, 1).translate(0, 0.5, 0);
    const segInst = new THREE.InstancedMesh(tube, limbMat, totalSegs);
    segInst.frustumCulled = false;

    const knob = new THREE.SphereGeometry(1, 9, 7);
    const jointInst = new THREE.InstancedMesh(knob, limbMat, totalSegs);
    jointInst.frustumCulled = false;

    // Live silk ribbon stream cast from twin spinneret tips during the 360° whirling capture!
    const streamGeo = new THREE.BufferGeometry();
    const streamPos = new Float32Array(12); // 2 lines (left & right spinneret -> prey)
    streamGeo.setAttribute("position", new THREE.BufferAttribute(streamPos, 3));
    const streamMat = new THREE.LineBasicNodeMaterial({
      color: "#f5f8ff",
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending
    });
    const silkStream = new THREE.LineSegments(streamGeo, streamMat);
    silkStream.frustumCulled = false;

    geometries.push(tube, knob, streamGeo);

    return {
      group,
      segInst,
      jointInst,
      silkStream,
      streamPos,
      materials: [bodyMat, limbMat, eyeMat, streamMat],
      geometries
    };
  }, [body, spotterUniform]);

  useDispose(...parts.materials, ...parts.geometries);

  const state = useMemo(
    () => ({
      theta: 0,
      y: 0.04,
      yaw: -Math.PI / 2, // Facing head-down on the trunk at rest!
      mode: "ambush" as "ambush" | "sprint" | "whirl" | "return",
      targetAnt: null as BarkAnt | null,
      whirlAngle: 0,
      whirlProgress: 0,
      started: false,
      time: 0,
      legs: Array.from({ length: 8 }, (_, i): BarkLeg => {
        const side = i < 4 ? -1 : 1;
        const k = i % 4;
        return {
          side,
          k,
          set: (k + (side > 0 ? 1 : 0)) % 2,
          foot: new THREE.Vector3(),
          from: new THREE.Vector3(),
          to: new THREE.Vector3(),
          swing: -1,
          swingFor: 0.06
        };
      })
    }),
    []
  );

  const sc = useMemo(
    () => ({
      pos: new THREE.Vector3(),
      up: new THREE.Vector3(),
      tangentX: new THREE.Vector3(),
      tangentY: new THREE.Vector3(0, 1, 0),
      heading: new THREE.Vector3(),
      right: new THREE.Vector3(),
      basis: new THREE.Matrix4(),
      hip: new THREE.Vector3(),
      want: new THREE.Vector3(),
      preyWorld: new THREE.Vector3(),
      d: new THREE.Vector3(),
      q: new THREE.Quaternion(),
      m: new THREE.Matrix4(),
      s: new THREE.Vector3(),
      yAxis: new THREE.Vector3(0, 1, 0),
      joints: Array.from({ length: 7 }, () => new THREE.Vector3())
    }),
    []
  );

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 1 / 30);
    const s = state;
    s.time += delta;

    // Check if an unwrapped bark-ant has wandered or been dropped inside Hersilia's radial tripwire zone!
    if (s.mode === "ambush") {
      const candidate = hersiliaSignal.ants.find((ant) => {
        if (ant.wrapped > 0 || ant.held) return false;
        const dx = ant.theta * TRUNK_RADIUS;
        const dy = ant.y - 0.04;
        return Math.hypot(dx, dy) < 0.62;
      });
      if (candidate) {
        s.targetAnt = candidate;
        s.mode = "sprint";
        sound.play("pluck", { gain: 0.25, pitch: 1.5 });
        sound.play("scurry", { gain: 0.45, pitch: 1.4 });
      }
    }

    if (s.mode === "sprint" && s.targetAnt) {
      const ant = s.targetAnt;
      const dx = (ant.theta - s.theta) * TRUNK_RADIUS;
      const dy = ant.y - s.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 0.16) {
        s.mode = "whirl";
        s.whirlProgress = 0;
        s.whirlAngle = Math.atan2(dy, dx) + Math.PI;
        sound.play("silkwrap", { gain: 0.78, pitch: 1.05 });
      } else {
        const sprintSpeed = 2.4;
        const step = Math.min(dist, sprintSpeed * delta);
        s.theta += ((dx / dist) * step) / TRUNK_RADIUS;
        s.y += (dy / dist) * step;
        s.yaw = Math.atan2(dy, dx);
      }
    } else if (s.mode === "whirl" && s.targetAnt) {
      // 3.5 ultra-fast 360° revolutions around the prey, keeping twin spinneret tails aimed inward at the ant!
      const ant = s.targetAnt;
      s.whirlProgress += delta * 1.45; // ~0.7s for 3.5 full orbits!
      const orbitR = 0.145;
      const thetaOrbit = s.whirlAngle + s.whirlProgress * Math.PI * 2 * 3.5;
      s.theta = ant.theta + (Math.cos(thetaOrbit) * orbitR) / TRUNK_RADIUS;
      s.y = ant.y + Math.sin(thetaOrbit) * orbitR;
      // Face tangentially around the circle while angling abdomen/spinnerets inward toward prey!
      s.yaw = thetaOrbit + Math.PI * 0.62;
      ant.vx = 0;
      ant.vy = 0;
      ant.wrapped = Math.min(1, s.whirlProgress);

      if (Math.random() < delta * 14) {
        sound.play("scurry", { gain: 0.22, pitch: 1.55, gap: 0.06 });
      }
      if (s.whirlProgress >= 1) {
        ant.wrapped = 1;
        s.mode = "return";
        s.targetAnt = null;
      }
    } else if (s.mode === "return") {
      const dx = (0 - s.theta) * TRUNK_RADIUS;
      const dy = 0.04 - s.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 0.02) {
        s.theta = 0;
        s.y = 0.04;
        s.mode = "ambush";
      } else {
        const step = Math.min(dist, 1.35 * delta);
        s.theta += ((dx / dist) * step) / TRUNK_RADIUS;
        s.y += (dy / dist) * step;
        s.yaw = Math.atan2(dy, dx);
      }
    } else {
      // Settle head-down at ambush hub
      const by = Math.atan2(Math.sin(-Math.PI / 2 - s.yaw), Math.cos(-Math.PI / 2 - s.yaw));
      s.yaw += by * (1 - Math.exp(-delta * 6));
    }

    // Construct tangent frame flush on the curved cylindrical bark!
    const { pos, up, tangentX, tangentY, heading, right, basis, hip, want, preyWorld, d, q, m, joints, yAxis } = sc;
    trunkPoint(s.theta, s.y, 0.016, pos); // Pressed wafer-flat only 16mm above bark!
    trunkNormal(s.theta, up);
    tangentX.set(Math.cos(s.theta), 0, -Math.sin(s.theta)).normalize();
    tangentY.set(0, 1, 0);

    heading
      .copy(tangentX)
      .multiplyScalar(Math.cos(s.yaw))
      .addScaledVector(tangentY, Math.sin(s.yaw))
      .normalize();
    right.crossVectors(heading, up).normalize();

    basis.makeBasis(right, heading, up);
    basis.setPosition(pos);
    parts.group.matrixAutoUpdate = false;
    parts.group.matrix.copy(basis);
    parts.group.matrixWorldNeedsUpdate = true;

    let slot = 0;
    const bone = (from: THREE.Vector3, to: THREE.Vector3, r: number, drawJoint: boolean) => {
      d.subVectors(to, from);
      const len = d.length();
      q.setFromUnitVectors(yAxis, d.divideScalar(Math.max(len, 1e-9)));
      parts.segInst.setMatrixAt(slot, m.compose(from, q, sc.s.set(r, len, r)));
      parts.jointInst.setMatrixAt(slot, m.compose(from, q, sc.s.setScalar(drawJoint ? r * 1.2 : 0)));
      slot++;
    };

    const swinging = [0, 0];
    s.legs.forEach((l) => l.swing >= 0 && swinging[l.set]++);

    s.legs.forEach((leg) => {
      const length = legBase * HERSILIA_LEN[leg.k];
      const angle = HERSILIA_AIM[leg.k];
      hip
        .set(
          Math.sin(angle * 0.85) * body * 0.2 * leg.side,
          body * (0.22 - leg.k * 0.055),
          body * 0.02
        )
        .applyMatrix4(basis);

      const reach = length * HERSILIA_SPAN[leg.k];
      // Project desired foot position onto curved cylindrical bark!
      const localEast = (Math.cos(s.yaw) * Math.cos(angle) + Math.sin(s.yaw) * Math.sin(angle) * leg.side) * reach;
      const localNorth = (Math.sin(s.yaw) * Math.cos(angle) - Math.cos(s.yaw) * Math.sin(angle) * leg.side) * reach;
      trunkPoint(s.theta + localEast / TRUNK_RADIUS, s.y + localNorth, 0.003, want);

      if (!s.started) leg.foot.copy(want);

      if (leg.swing >= 0) {
        leg.swing += delta / leg.swingFor;
        const t = Math.min(1, leg.swing);
        leg.foot
          .lerpVectors(leg.from, leg.to, t * t * (3 - 2 * t))
          .addScaledVector(up, Math.sin(t * Math.PI) * length * 0.07);
        if (t >= 1) leg.swing = -1;
      } else {
        const dist = leg.foot.distanceTo(want);
        const strained = leg.foot.distanceTo(hip) > length * 0.96;
        const threshold = s.mode === "ambush" ? 0.16 : 0.1;
        if ((dist > length * threshold || strained) && (strained || swinging[1 - leg.set] === 0)) {
          leg.from.copy(leg.foot);
          leg.to.copy(want);
          leg.swing = 0;
          leg.swingFor = s.mode === "ambush" ? 0.08 : 0.042;
          swinging[leg.set]++;
        }
      }

      // Ultra-low bark-hugging knees (kneeScale = 0.28, slant = 0.35) so Hersilia casts zero shadow!
      solveLegIK(
        {
          hip,
          foot: leg.foot,
          up,
          length,
          segments: HERSILIA_SEGMENTS,
          slant: 0.38,
          coxaRise: 0.15,
          kneeScale: 0.3
        },
        joints
      );

      const baseR = body * 0.036;
      const taper = [1.15, 0.95, 0.85, 0.72, 0.5, 0.34];
      for (let n = 0; n < 6; n++) bone(joints[n], joints[n + 1], baseR * taper[n], n > 0);
    });

    // Palps
    for (const side of [-1, 1]) {
      joints[0].set(side * body * 0.09, body * 0.36, body * 0.02).applyMatrix4(basis);
      joints[1].set(side * body * 0.15, body * 0.48, body * 0.03).applyMatrix4(basis);
      joints[2].set(side * body * 0.14, body * 0.58, body * 0.01).applyMatrix4(basis);
      joints[3].set(side * body * 0.11, body * 0.63, body * 0.005).applyMatrix4(basis);
      const pr = body * 0.034;
      bone(joints[0], joints[1], pr, false);
      bone(joints[1], joints[2], pr * 0.9, true);
      bone(joints[2], joints[3], pr * 0.85, true);
    }

    // SIGNATURE TWIN ARTICULATED SPINNERET TAILS ("Two-Tailed Spider")!
    // Nearly as long as her entire body; elevated & whipping silk ribbons during 360° whirl!
    const whirling = s.mode === "whirl" && s.targetAnt;
    if (whirling && s.targetAnt) {
      trunkPoint(s.targetAnt.theta, s.targetAnt.y, 0.015, preyWorld);
    }
    parts.silkStream.visible = Boolean(whirling);

    for (let ti = 0; ti < 2; ti++) {
      const side = ti === 0 ? -1 : 1;
      const whip = whirling ? Math.sin(s.time * 42 + side * 1.4) * 0.08 : Math.sin(s.time * 1.4 + side) * 0.015;
      const liftTail = whirling ? 0.14 : 0.02;
      joints[0].set(side * body * 0.075, -body * 0.62, body * 0.035).applyMatrix4(basis);
      joints[1]
        .set(side * body * (0.11 + whip), -body * 0.98, body * (0.04 + liftTail))
        .applyMatrix4(basis);
      joints[2]
        .set(side * body * (0.14 + whip * 1.6), -body * 1.38, body * (0.05 + liftTail * 1.6))
        .applyMatrix4(basis);
      joints[3]
        .set(side * body * (0.16 + whip * 2.1), -body * 1.74, body * (0.06 + liftTail * 2.1))
        .applyMatrix4(basis);

      const sr = body * 0.032;
      bone(joints[0], joints[1], sr, false);
      bone(joints[1], joints[2], sr * 0.82, true);
      bone(joints[2], joints[3], sr * 0.58, true);

      if (whirling) {
        const sp = parts.streamPos;
        const base = ti * 6;
        sp[base] = joints[3].x;
        sp[base + 1] = joints[3].y;
        sp[base + 2] = joints[3].z;
        sp[base + 3] = preyWorld.x + (Math.random() - 0.5) * 0.02;
        sp[base + 4] = preyWorld.y + (Math.random() - 0.5) * 0.02;
        sp[base + 5] = preyWorld.z;
      }
    }
    if (whirling) {
      parts.silkStream.geometry.attributes.position.needsUpdate = true;
    }

    s.started = true;
    parts.segInst.instanceMatrix.needsUpdate = true;
    parts.jointInst.instanceMatrix.needsUpdate = true;
  });

  return (
    <>
      <primitive object={parts.group} />
      <primitive object={parts.segInst} />
      <primitive object={parts.jointInst} />
      <primitive object={parts.silkStream} />
    </>
  );
}
