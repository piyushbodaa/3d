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
  mx_noise_float,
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

export const gryffindoriSignal = {
  alarmNode: -1,
  alarmAt: 0,
  rustleTwitchAt: 0,
  perchOffset: new THREE.Vector3()
};

const AIM = [24, 54, 106, 150].map((d) => (d * Math.PI) / 180);
const LENGTH = [1.02, 0.94, 0.62, 0.84];
const SPAN = [0.82, 0.78, 0.72, 0.82];

type FoliageLeg = {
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
};

export function GryffindoriSpider({
  web,
  nightAmount,
  dayPerch
}: {
  web: SilkWeb;
  nightAmount: number;
  dayPerch: THREE.Vector3;
}) {
  const body = 0.175;
  const legBase = 0.31;

  const parts = useMemo(() => {
    const grain = mx_fractal_noise_float(positionLocal.mul(320), 3, 2, 0.55) as any;

    const fuzz = (base: any, amount: number) =>
      Fn(() => {
        const V = normalize(cameraPosition.sub(positionWorld)) as any;
        const N = normalize(normalWorld) as any;
        const rim = pow(dot(N, V).abs().oneMinus(), 2.6) as any;
        const back = pow(max(dot(V.negate(), sky.toLight), 0), 2).mul(0.7).add(0.3) as any;
        return base.mul(0.06).add(sky.light.mul(rim.mul(back).mul(sky.power).mul(amount)));
      })();

    // Woody sepia-ochre carapace clothed in short pale-cream hairs
    const caraMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.62 });
    const caraCol = mix(color("#6a4b2c"), color("#b89566"), grain.mul(0.5).add(0.5)) as any;
    caraMat.colorNode = caraCol;
    caraMat.emissiveNode = fuzz(caraCol, 0.42) as any;

    // Iconic Sorting-Hat dry-leaf mimic abdomen:
    // Warm枯れ葉 ochre-tan dorsum, dark midrib line, oblique leaf-vein striae, and fungal-spot stippling!
    const hatMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.68 });
    const ax = positionLocal.x as any;
    const ay = positionLocal.y as any; // +y anterior shoulders, -y long bent conical wizard-hat apex!
    const az = positionLocal.z as any;
    const absX = ax.abs() as any;

    const midrib = smoothstep(0.048, 0.008, ax.sub(ay.min(0).pow(2).mul(0.22)).abs()) as any;
    const veins = smoothstep(
      0.08,
      0.01,
      fract(ay.mul(5.5).add(absX.mul(2.8))).sub(0.5).abs()
    ).mul(smoothstep(0.04, 0.25, absX)) as any;
    const creaseFold = smoothstep(0.14, 0.02, ay.add(0.35).abs()).mul(0.65) as any;
    const speckles = smoothstep(0.42, 0.58, mx_noise_float(positionLocal.mul(28))) as any;
    const apexDark = smoothstep(-0.35, -1.1, ay) as any;
    const dorsalMask = smoothstep(-0.15, 0.35, az) as any;

    let leafBody: any = mix(color("#be9358"), color("#916838"), grain.mul(0.5).add(0.45));
    leafBody = mix(leafBody, color("#d8b67c"), veins.mul(0.45));
    leafBody = mix(leafBody, color("#3e2612"), midrib.mul(0.85).max(creaseFold.mul(0.55)));
    leafBody = mix(leafBody, color("#4a3019"), speckles.mul(0.55).max(apexDark.mul(0.65)));
    leafBody = mix(color("#3b2818"), leafBody, dorsalMask.mul(0.85).add(0.15));

    hatMat.colorNode = leafBody;
    hatMat.emissiveNode = fuzz(leafBody, 0.4) as any;

    // Pale-ochre & dark-brown banded spiny legs
    const band = fract(positionLocal.y.mul(2.5)).sub(0.5).abs().mul(2) as any;
    const limbCol = mix(color("#3c2716"), color("#b58c56"), smoothstep(0.35, 0.6, band)).mul(
      grain.mul(0.2).add(1)
    ) as any;
    const limbMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.58 });
    limbMat.colorNode = limbCol;
    limbMat.emissiveNode = fuzz(limbCol, 0.55) as any;

    const eyeMat = new THREE.MeshStandardNodeMaterial({ color: "#090807", roughness: 0.06 });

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
    // Compact cephalothorax tucked partly beneath the overhanging anterior rim of the Sorting-Hat abdomen!
    addMesh(
      shapedSphere((p) => {
        const front = Math.max(0, p.y);
        p.x *= 1 - front * 0.35;
        p.z *= 0.65 + front * 0.18;
      }),
      caraMat,
      [0, b * 0.22, b * 0.05],
      [b * 0.2, b * 0.24, b * 0.14]
    );

    const eyeGeo = new THREE.SphereGeometry(1, 10, 8);
    geometries.push(eyeGeo);
    for (const [ex, ey, ez, er] of [
      [0.028, 0.42, 0.12, 0.018],
      [-0.028, 0.42, 0.12, 0.018],
      [0.034, 0.39, 0.13, 0.016],
      [-0.034, 0.39, 0.13, 0.016],
      [0.075, 0.4, 0.1, 0.013],
      [-0.075, 0.4, 0.1, 0.013]
    ]) {
      const em = new THREE.Mesh(eyeGeo, eyeMat);
      em.position.set(ex * b, ey * b, ez * b);
      em.scale.setScalar(er * b);
      group.add(em);
    }

    // Sub-triangular, elongated conical Sorting-Hat abdomen with signature bent/drooping wizard-hat apex!
    const abdomen = addMesh(
      shapedSphere(
        (p) => {
          // Broad sub-triangular brim/shoulders at anterior (+y), tapering into a long cone toward -y,
          // with wizard-hat creases and a distinct sideways + dorsal bend near the pointed apex!
          const u = (1 - p.y) * 0.5; // 0 at front brim (+y), 1 at rear tip (-y)
          const brim = u < 0.28 ? 1.18 - u * 0.4 : Math.max(0.06, (1 - u) * 1.48);
          p.x *= brim;
          p.z *= Math.max(0.07, (1 - u * 0.85) * 0.88);
          // Elongate posterior cone
          if (p.y < 0) p.y *= 1.48;
          // Wizard-hat folds & bent peak toward -y!
          const tail = Math.max(0, u - 0.48) / 0.52;
          p.x += tail * tail * 0.46; // Signature lateral hook of Eriovixia gryffindori!
          p.z += tail * 0.18 - Math.sin(u * 13) * 0.045 * (1 - u * 0.4);
          // Subtle shoulder humps at brim
          if (u < 0.3 && p.z > 0) {
            p.z += 0.14 * Math.exp(-(((Math.abs(p.x) - 0.55) ** 2 + (u - 0.18) ** 2) * 16));
          }
        },
        56,
        40
      ),
      hatMat,
      [0, -b * 0.28, b * 0.13],
      [b * 0.36, b * 0.48, b * 0.28]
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
      materials: [caraMat, hatMat, limbMat, eyeMat],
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
      wait: 0,
      home: true,
      seenAlarm: 0,
      seenTwitch: 0,
      twitch: 0,
      at: new THREE.Vector3(),
      yaw: -Math.PI / 2,
      heading: new THREE.Vector3(0, -1, 0),
      started: false,
      time: 0,
      legs: Array.from({ length: 8 }, (_, i): FoliageLeg => {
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
          swingFor: 0.12
        };
      })
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [web]
  );

  const sc = useMemo(
    () => ({
      a: new THREE.Vector3(),
      b: new THREE.Vector3(),
      d: new THREE.Vector3(),
      tuckedFoot: new THREE.Vector3(),
      webFoot: new THREE.Vector3(),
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
    const { a, b, d, tuckedFoot, webFoot, right, up, want, hip, joints, basis, q, m, yAxis } = sc;

    // Smooth blend factor: 0 = tucked motionless on dry leaf cluster; 1 = unfurled on nocturnal orb web!
    const awake = THREE.MathUtils.smoothstep(nightAmount, 0.32, 0.78);

    if (gryffindoriSignal.rustleTwitchAt !== s.seenTwitch) {
      s.seenTwitch = gryffindoriSignal.rustleTwitchAt;
      s.twitch = 1;
    }
    s.twitch *= Math.exp(-delta * 5);

    if (awake > 0.7 && gryffindoriSignal.alarmAt !== s.seenAlarm && gryffindoriSignal.alarmNode >= 0) {
      s.seenAlarm = gryffindoriSignal.alarmAt;
      const from = s.route[0] ?? web.hub;
      const route = web.path(from, gryffindoriSignal.alarmNode);
      if (route.length > 1) {
        s.route = route;
        s.leg = 0;
        s.u = 0;
        s.home = false;
        sound.play("scurry", { gain: 0.25, pitch: 1.3 });
      }
    } else if (awake <= 0.7) {
      s.seenAlarm = gryffindoriSignal.alarmAt;
      s.route = [web.hub];
      s.leg = 0;
      s.u = 0;
    }

    // Compute nocturnal web position
    const moving = awake > 0.75 && s.route.length > 1 && s.leg < s.route.length - 1;
    const topSpeed = 0.7;
    const wantedSpeed = moving ? (s.home ? topSpeed * 0.35 : topSpeed) : 0;
    s.speed += (wantedSpeed - s.speed) * (1 - Math.exp(-delta * 14));

    const hubTarget = b;
    if (moving) {
      nodePos(s.route[s.leg], a);
      nodePos(s.route[s.leg + 1], hubTarget);
      s.u += (s.speed * delta) / Math.max(1e-4, a.distanceTo(hubTarget));
      while (s.u >= 1 && s.leg < s.route.length - 1) {
        s.u -= 1;
        s.leg++;
      }
      if (s.leg >= s.route.length - 1) {
        const end = s.route[s.route.length - 1];
        s.wait = s.home ? 0 : 2.2;
        s.route = [end];
        s.leg = 0;
        s.u = 0;
        nodePos(end, hubTarget);
      } else {
        nodePos(s.route[s.leg], a);
        nodePos(s.route[s.leg + 1], d);
        hubTarget.copy(a).lerp(d, s.u);
      }
    } else {
      const rest = s.route[0] ?? web.hub;
      nodePos(rest, hubTarget);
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
      }
    }

    // Blend body position between curled dry-leaf perch (moving with grabbed leaf!) and nocturnal orb hub!
    a.copy(dayPerch).add(gryffindoriSignal.perchOffset);
    want.lerpVectors(a, hubTarget, awake);
    if (!s.started) s.at.copy(want);
    s.at.lerp(want, 1 - Math.exp(-delta * 12));

    const targetYaw = awake > 0.5 ? -Math.PI / 2 : -1.18 + Math.sin(s.twitch * 18) * 0.08 * s.twitch;
    const by = Math.atan2(Math.sin(targetYaw - s.yaw), Math.cos(targetYaw - s.yaw));
    s.yaw += by * (1 - Math.exp(-delta * 6));
    s.heading.set(Math.cos(s.yaw), Math.sin(s.yaw), 0);

    up.set(0, 0, 1);
    right.crossVectors(s.heading, up).normalize();
    const lift = body * (0.14 + awake * 0.16);
    basis.makeBasis(right, s.heading, up);
    basis.setPosition(s.at.x, s.at.y, s.at.z + lift);
    parts.group.matrixAutoUpdate = false;
    parts.group.matrix.copy(basis);
    parts.group.matrixWorldNeedsUpdate = true;

    parts.abdomen.rotation.x = (1 - awake) * -0.14 + Math.sin(s.time * 1.4) * 0.025;

    let slot = 0;
    const bone = (from: THREE.Vector3, to: THREE.Vector3, r: number, drawJoint: boolean) => {
      d.subVectors(to, from);
      const len = d.length();
      q.setFromUnitVectors(yAxis, d.divideScalar(Math.max(len, 1e-9)));
      parts.segments.setMatrixAt(slot, m.compose(from, q, sc.s.set(r, len, r)));
      parts.joints.setMatrixAt(slot, m.compose(from, q, sc.s.setScalar(drawJoint ? r * 1.25 : 0)));
      slot++;
    };

    const swinging = [0, 0];
    s.legs.forEach((l) => l.swing >= 0 && swinging[l.set]++);

    s.legs.forEach((leg, li) => {
      const length = legBase * LENGTH[leg.k];
      const angle = AIM[leg.k];
      hip
        .set(
          Math.sin(angle * 0.8) * body * 0.16 * leg.side,
          body * (0.22 - leg.k * 0.05),
          body * 0.05
        )
        .applyMatrix4(basis);

      // Day mimicry pose: legs drawn tightly inward under/around the brim of the Sorting Hat!
      const tuckAngle = (16 + leg.k * 18) * (Math.PI / 180);
      const tuckReach = body * (0.28 - leg.k * 0.02) + s.twitch * 0.02;
      tuckedFoot
        .copy(s.at)
        .addScaledVector(s.heading, Math.cos(tuckAngle) * tuckReach)
        .addScaledVector(right, Math.sin(tuckAngle) * tuckReach * leg.side)
        .addScaledVector(up, 0.01);

      // Nocturnal web pose
      const reach = length * SPAN[leg.k];
      want
        .copy(s.at)
        .addScaledVector(s.heading, Math.cos(angle) * reach)
        .addScaledVector(right, Math.sin(angle) * reach * leg.side);

      if (!s.started) {
        leg.node = grip(want, length * 0.6);
        if (leg.node >= 0) nodePos(leg.node, leg.foot);
        else leg.foot.copy(want);
      }

      if (awake > 0.6) {
        if (leg.swing >= 0) {
          leg.swing += delta / leg.swingFor;
          const t = Math.min(1, leg.swing);
          if (leg.toNode >= 0) nodePos(leg.toNode, b);
          else b.copy(leg.to);
          leg.foot
            .lerpVectors(leg.from, b, t * t * (3 - 2 * t))
            .addScaledVector(up, Math.sin(t * Math.PI) * length * 0.14);
          if (t >= 1) {
            leg.swing = -1;
            leg.node = leg.toNode;
          }
        } else {
          if (leg.node >= 0) nodePos(leg.node, leg.foot);
          else leg.foot.copy(want);
          const far = leg.foot.distanceTo(want);
          const strained = leg.foot.distanceTo(hip) > length * 0.92;
          if ((far > length * 0.24 || strained) && (strained || swinging[1 - leg.set] === 0)) {
            let target = grip(want, length * 0.4, leg.node);
            if (target < 0) target = grip(want, length * 0.75, leg.node);
            leg.toNode = target;
            leg.to.copy(want);
            leg.from.copy(leg.foot);
            leg.swing = 0;
            leg.swingFor = 0.12;
            swinging[leg.set]++;
          }
        }
        webFoot.copy(leg.foot);
      } else {
        webFoot.copy(want);
      }

      a.lerpVectors(tuckedFoot, webFoot, awake);

      const across = solveLegIK(
        {
          hip,
          foot: a,
          up,
          length: length * (0.68 + awake * 0.32),
          segments: STANDARD_SEGMENTS,
          slant: 0.95 + awake * 0.2,
          kneeScale: 0.72 + awake * 0.28
        },
        joints
      );

      const r = body * 0.052;
      const taper = [1.15, 1, 0.86, 0.8, 0.56, 0.38];
      for (let n = 0; n < 6; n++) bone(joints[n], joints[n + 1], r * taper[n], n > 0);

      let spine = li * 10;
      const spike = (base: THREE.Vector3, dir: THREE.Vector3, sLen: number, sWidth: number) => {
        q.setFromUnitVectors(yAxis, dir.normalize());
        parts.spines.setMatrixAt(spine++, m.compose(base, q, sc.s.set(sWidth, sLen, sWidth)));
      };
      for (const n of [1, 3, 4]) {
        d.subVectors(joints[n + 1], joints[n]).normalize();
        for (let k = 0; k < 3; k++) {
          b.lerpVectors(joints[n], joints[n + 1], (k + 1) / 4);
          tuckedFoot
            .copy(d)
            .multiplyScalar(0.55)
            .addScaledVector(up, 0.55)
            .addScaledVector(across, k % 2 ? 0.45 : -0.45);
          spike(b, tuckedFoot, r * taper[n] * 3.3, r * taper[n] * 0.17);
        }
      }
      d.subVectors(joints[6], joints[5]).normalize();
      spike(joints[6], tuckedFoot.copy(d).addScaledVector(up, -0.9), r * 0.9, r * 0.22);
    });

    for (const side of [-1, 1]) {
      const tap = awake * Math.max(0, Math.sin(s.time * 6.5 + side * 1.4));
      joints[0].set(side * body * 0.075, body * 0.38, body * 0.05).applyMatrix4(basis);
      joints[1].set(side * body * 0.11, body * 0.5, body * (0.12 - tap * 0.03)).applyMatrix4(basis);
      joints[2].set(side * body * 0.1, body * 0.61, body * (0.02 - tap * 0.08)).applyMatrix4(basis);
      joints[3].set(side * body * 0.085, body * 0.66, body * (-0.03 - tap * 0.06)).applyMatrix4(basis);
      const pr = body * 0.042;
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
