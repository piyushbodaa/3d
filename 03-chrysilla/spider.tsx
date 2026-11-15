"use client";

import { useFrame } from "@react-three/fiber";
import { useMemo } from "react";
import * as THREE from "three/webgpu";
import {
  Fn,
  attribute,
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
  smoothstep,
  vec3,
  vec4
} from "three/tsl";
import { SALTICID_SEGMENTS, shapedSphere, solveLegIK } from "../shared/arachnid/math";
import { useDispose } from "../shared/engine/dispose";
import { sound } from "../shared/engine/sound";

/* eslint-disable @typescript-eslint/no-explicit-any -- TSL's node types do not model every operator. */

export const chrysillaSignal = {
  lurePos: new THREE.Vector3(0.42, 0.28, 0.18),
  lureHeld: false,
  jumpNowAt: 0
};

// Salticid compact radial leg angles and strong hind jumping legs III & IV!
const SALTICID_AIM = [28, 62, 108, 144].map((d) => (d * Math.PI) / 180);
const SALTICID_LEN = [1.08, 0.84, 0.88, 1.06];
const SALTICID_SPAN = [0.72, 0.68, 0.66, 0.74];

type JumperLeg = {
  side: number;
  k: number;
  set: number;
  foot: THREE.Vector3;
  from: THREE.Vector3;
  to: THREE.Vector3;
  swing: number;
  swingFor: number;
};

// Height of the mossy Wayanad boulder surface at (x, z) so feet plant accurately on every cushion!
export function boulderHeight(x: number, z: number) {
  const r2 = (x * x) / 1.45 + (z * z) / 1.15;
  const dome = Math.max(-0.45, 0.22 - r2 * 0.32);
  const cushions =
    0.045 * Math.sin(x * 3.4 + 0.4) * Math.cos(z * 3.8 - 0.2) +
    0.022 * Math.cos(x * 7.2 - z * 5.5);
  return dome + cushions;
}

export function ChrysillaRig({ courtship }: { courtship: boolean }) {
  const body = 0.22;
  const legBase = 0.34;

  // Male Chrysilla volupe rig + TSL multi-layer iridescent structural scales
  const male = useMemo(() => {
    const grain = mx_fractal_noise_float(positionLocal.mul(380), 2, 2, 0.5) as any;

    const scaleGlint = (c1: string, c2: string) =>
      Fn(() => {
        const V = normalize(cameraPosition.sub(positionWorld)) as any;
        const N = normalize(normalWorld) as any;
        const ndv = max(dot(N, V), 0) as any;
        return mix(color(c2), color(c1), smoothstep(0.15, 0.78, ndv)).mul(grain.mul(0.24).add(0.95));
      })();

    // Boxy rectangular Salticid cephalothorax: fiery vermilion-orange with TWO blazing turquoise-blue transverse bands!
    const caraMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.28, metalness: 0.35 });
    const cy = positionLocal.y as any;
    const cz = positionLocal.z as any;
    const band1 = smoothstep(0.16, 0.05, cy.sub(0.32).abs()) as any; // Anterior ocular band
    const band2 = smoothstep(0.18, 0.06, cy.add(0.24).abs()) as any; // Posterior thoracic band
    const topMask = smoothstep(-0.2, 0.25, cz) as any;
    const vermilion = scaleGlint("#ff4719", "#c81d08") as any;
    const turquoise = scaleGlint("#1ef2ff", "#1268ff") as any;
    const caraCol = mix(vermilion, turquoise, band1.max(band2).mul(topMask)) as any;
    caraMat.colorNode = caraCol;
    caraMat.emissiveNode = Fn(() => {
      const V = normalize(cameraPosition.sub(positionWorld)) as any;
      const rim = pow(dot(normalize(normalWorld), V).abs().oneMinus(), 2.4) as any;
      return caraCol.mul(0.14).add(color("#2cf0ff").mul(rim).mul(0.25));
    })() as any;

    // Slender elongated Chrysilla abdomen: iridescent copper-gold median stripe flanked by metallic indigo-violet!
    const abMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.26, metalness: 0.42 });
    const ax = positionLocal.x.abs() as any;
    const ay = positionLocal.y as any;
    const az = positionLocal.z as any;
    const bronzeStripe = smoothstep(0.38, 0.16, ax).mul(smoothstep(-0.85, 0.85, ay)) as any;
    const cyanTip = smoothstep(-0.55, -0.9, ay) as any;
    const copper = scaleGlint("#ff9824", "#ffd24a") as any;
    const indigo = scaleGlint("#1d64ff", "#5c16c4") as any;
    let abCol: any = mix(indigo, copper, bronzeStripe);
    abCol = mix(abCol, turquoise, cyanTip.mul(0.7));
    abCol = mix(color("#161224"), abCol, smoothstep(-0.25, 0.25, az));
    abMat.colorNode = abCol;
    abMat.emissiveNode = abCol.mul(0.14) as any;

    // Limbs: per-instance `aLegStyle`: 1.0 = metallic blue-indigo Leg I, 2.0 = blazing turquoise palps, 0.0 = amber-gold Legs II-IV
    const limbMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.34, metalness: 0.28 });
    const legStyle = attribute("aLegStyle", "float") as any;
    const isPalp = smoothstep(1.5, 1.9, legStyle) as any;
    const isLeg1 = smoothstep(0.5, 0.9, legStyle).mul(isPalp.oneMinus()) as any;
    const jointDark = smoothstep(0.32, 0.48, fract(positionLocal.y).sub(0.5).abs()) as any;
    const amberLeg = mix(color("#e8b038"), color("#543314"), jointDark.mul(0.55)) as any;
    const blueLeg1 = scaleGlint("#1e58ff", "#0c1842") as any;
    let lCol: any = mix(amberLeg, blueLeg1, isLeg1);
    lCol = mix(lCol, turquoise, isPalp);
    limbMat.colorNode = lCol;
    limbMat.emissiveNode = lCol.mul(isPalp.mul(0.28).add(0.06)) as any;

    // Deep glossy Salticid corneal lenses with emerald-violet anti-reflective sheen!
    const eyeMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.03, metalness: 0.4 });
    eyeMat.colorNode = Fn(() => {
      const V = normalize(cameraPosition.sub(positionWorld)) as any;
      const N = normalize(normalWorld) as any;
      const fres = pow(max(dot(N, V), 0).oneMinus(), 3) as any;
      return mix(color("#04060a"), color("#12c89b"), fres.mul(0.65));
    })() as any;

    const root = new THREE.Group();
    // Turret prosoma pivots & pitches independently to track the hovering midge!
    const headTurret = new THREE.Group();
    root.add(headTurret);
    const abdomenPivot = new THREE.Group();
    root.add(abdomenPivot);

    const geometries: THREE.BufferGeometry[] = [];
    const addMesh = (
      parent: THREE.Object3D,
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
      parent.add(m);
      return m;
    };

    const b = body;
    // High, flat-topped, vertical-faced Salticid prosoma!
    addMesh(
      headTurret,
      shapedSphere((p) => {
        // Square off the anterior ocular face and flatten the dorsal roof!
        p.x *= 0.92 + Math.max(0, p.y) * 0.12;
        if (p.y > 0.65) p.y = 0.65 + (p.y - 0.65) * 0.28;
        if (p.z > 0.45) p.z = 0.45 + (p.z - 0.45) * 0.35;
      }, 36, 26),
      caraMat,
      [0, b * 0.18, b * 0.12],
      [b * 0.25, b * 0.3, b * 0.22]
    );

    // Iconic 8 Salticid eyes: two HUGE binocular Anterior Median Eyes (AME), flanked by ALE, plus dorsal PME & PLE!
    const eyeGeo = new THREE.SphereGeometry(1, 16, 12);
    geometries.push(eyeGeo);
    for (const [ex, ey, ez, er] of [
      // Giant binocular AME pair right on the flat front face
      [0.068, 0.4, 0.145, 0.062],
      [-0.068, 0.4, 0.145, 0.062],
      // Anterior Lateral Eyes (ALE)
      [0.175, 0.37, 0.15, 0.036],
      [-0.175, 0.37, 0.15, 0.036],
      // Small Posterior Median Eyes (PME)
      [0.19, 0.22, 0.19, 0.014],
      [-0.19, 0.22, 0.19, 0.014],
      // Posterior Lateral Eyes (PLE) giving 360° motion detection!
      [0.185, 0.06, 0.2, 0.03],
      [-0.185, 0.06, 0.2, 0.03]
    ]) {
      const em = new THREE.Mesh(eyeGeo, eyeMat);
      em.position.set(ex * b, ey * b, ez * b);
      em.scale.setScalar(er * b);
      headTurret.add(em);
    }

    // Metallic blue-bronze chelicerae under the AMEs
    for (const s of [-1, 1]) {
      addMesh(
        headTurret,
        shapedSphere((p) => {
          p.z *= 0.8;
        }, 14, 10),
        caraMat,
        [s * b * 0.055, b * 0.39, b * 0.03],
        [b * 0.048, b * 0.05, b * 0.075]
      );
    }

    // Long slender tapering Chrysilla volupe abdomen!
    addMesh(
      abdomenPivot,
      shapedSphere((p) => {
        p.x *= 0.85 - Math.max(0, -p.y) * 0.35;
        p.z *= 0.78 - Math.max(0, -p.y) * 0.28;
      }, 40, 26),
      abMat,
      [0, -b * 0.44, b * 0.1],
      [b * 0.18, b * 0.48, b * 0.16]
    );

    const segCount = 8 * 6 + 2 * 3;
    const styleArr = new Float32Array(segCount);
    for (let li = 0; li < 8; li++) {
      if (li % 4 === 0) {
        for (let s = 0; s < 6; s++) styleArr[li * 6 + s] = 1.0; // Metallic blue Leg I
      }
    }
    for (let ps = 48; ps < segCount; ps++) styleArr[ps] = 2.0; // Turquoise semaphore palps!

    const tube = new THREE.CylinderGeometry(0.82, 1, 1, 10, 1).translate(0, 0.5, 0);
    const segInst = new THREE.InstancedMesh(tube, limbMat, segCount);
    segInst.geometry.setAttribute("aLegStyle", new THREE.InstancedBufferAttribute(styleArr, 1));
    segInst.frustumCulled = false;

    const knob = new THREE.SphereGeometry(1, 10, 8);
    const jointInst = new THREE.InstancedMesh(knob, limbMat, segCount);
    jointInst.geometry.setAttribute("aLegStyle", new THREE.InstancedBufferAttribute(styleArr, 1));
    jointInst.frustumCulled = false;

    // Silk dragline safety thread anchored to the moss during every leap!
    const dragGeo = new THREE.BufferGeometry();
    const dragPositions = new Float32Array(6);
    dragGeo.setAttribute("position", new THREE.BufferAttribute(dragPositions, 3));
    const dragMat = new THREE.LineBasicNodeMaterial({
      transparent: true,
      blending: THREE.AdditiveBlending
    });
    dragMat.colorNode = vec4(vec3(0.75, 0.94, 1.0), 0.75) as any;
    const dragLine = new THREE.Line(dragGeo, dragMat);
    dragLine.frustumCulled = false;

    geometries.push(tube, knob, dragGeo);

    return {
      root,
      headTurret,
      abdomenPivot,
      segInst,
      jointInst,
      dragLine,
      dragPositions,
      materials: [caraMat, abMat, limbMat, eyeMat, dragMat],
      geometries
    };
  }, [body]);

  // Female Chrysilla volupe (cryptic bronze-grey with turquoise "eyebrow" crescents, shown in courtship mode!)
  const female = useMemo(() => {
    const fMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.46, metalness: 0.18 });
    const fy = positionLocal.y as any;
    const fz = positionLocal.z as any;
    const eyebrow = smoothstep(0.12, 0.02, fy.sub(0.36).abs()).mul(smoothstep(0.1, 0.3, fz)) as any;
    fMat.colorNode = mix(color("#6e604c"), color("#26f0ff"), eyebrow) as any;
    const eyeMat = new THREE.MeshStandardNodeMaterial({ color: "#05070a", roughness: 0.04 });

    const grp = new THREE.Group();
    const geos: THREE.BufferGeometry[] = [];
    const b = body * 1.06;
    const cGeo = shapedSphere((p) => {
      if (p.y > 0.65) p.y = 0.65 + (p.y - 0.65) * 0.3;
    }, 28, 20);
    const aGeo = shapedSphere((p) => {
      p.x *= 0.95 - Math.max(0, -p.y) * 0.25;
    }, 30, 22);
    const eGeo = new THREE.SphereGeometry(1, 12, 10);
    const lGeo = new THREE.CylinderGeometry(0.006, 0.009, 0.18, 8);
    geos.push(cGeo, aGeo, eGeo, lGeo);

    const cara = new THREE.Mesh(cGeo, fMat);
    cara.position.set(0, b * 0.16, b * 0.12);
    cara.scale.set(b * 0.25, b * 0.28, b * 0.2);
    grp.add(cara);

    const ab = new THREE.Mesh(aGeo, fMat);
    ab.position.set(0, -b * 0.38, b * 0.12);
    ab.scale.set(b * 0.24, b * 0.42, b * 0.22);
    grp.add(ab);

    for (const sx of [-1, 1]) {
      const e = new THREE.Mesh(eGeo, eyeMat);
      e.position.set(sx * b * 0.068, b * 0.38, b * 0.145);
      e.scale.setScalar(b * 0.058);
      grp.add(e);
    }

    // 8 compact perched legs on the opposite moss cushion
    for (let i = 0; i < 8; i++) {
      const side = i < 4 ? -1 : 1;
      const k = i % 4;
      const ang = SALTICID_AIM[k];
      const upper = new THREE.Mesh(lGeo, fMat);
      upper.position.set(
        side * Math.sin(ang) * 0.09,
        Math.cos(ang) * 0.09 + 0.02,
        0.05
      );
      upper.rotation.z = -side * 0.85;
      upper.rotation.x = Math.cos(ang) * 0.4;
      grp.add(upper);
    }

    return { grp, materials: [fMat, eyeMat], geometries: geos };
  }, [body]);

  useDispose(
    ...male.materials,
    ...male.geometries,
    ...female.materials,
    ...female.geometries
  );

  const state = useMemo(
    () => ({
      pos: new THREE.Vector3(-0.18, boulderHeight(-0.18, 0.06), 0.06),
      yaw: 0.45, // In XZ horizontal plane: yaw=0 is +X, yaw=PI/2 is -Z
      turretYaw: 0,
      turretPitch: 0,
      crouch: 0,
      cooldown: 1.2,
      leaping: false,
      leapT: 0,
      leapDur: 0.36,
      leapStart: new THREE.Vector3(),
      leapEnd: new THREE.Vector3(),
      anchor: new THREE.Vector3(-0.18, boulderHeight(-0.18, 0.06), 0.06),
      seenJump: 0,
      started: false,
      time: 0,
      legs: Array.from({ length: 8 }, (_, i): JumperLeg => {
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
          swingFor: 0.09
        };
      })
    }),
    []
  );

  const sc = useMemo(
    () => ({
      forward: new THREE.Vector3(),
      right: new THREE.Vector3(),
      up: new THREE.Vector3(0, 1, 0),
      basis: new THREE.Matrix4(),
      toTarget: new THREE.Vector3(),
      hip: new THREE.Vector3(),
      want: new THREE.Vector3(),
      d: new THREE.Vector3(),
      b: new THREE.Vector3(),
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

    // Position female on opposite moss mound during courtship!
    const femPos = sc.b.set(0.38, boulderHeight(0.38, -0.14) + 0.01, -0.14);
    female.grp.visible = courtship;
    if (courtship) {
      female.grp.position.copy(femPos);
      // Orient female body (+y local forward, +z local dorsal up) so +z = world +Y and +y faces male!
      const fFwd = sc.d.subVectors(s.pos, femPos).setY(0).normalize();
      const fUp = sc.up.set(0, 1, 0);
      const fRight = sc.right.crossVectors(fFwd, fUp).normalize();
      sc.basis.makeBasis(fRight, fFwd, fUp);
      sc.basis.setPosition(femPos);
      female.grp.matrixAutoUpdate = false;
      female.grp.matrix.copy(sc.basis);
      female.grp.matrixWorldNeedsUpdate = true;
    }

    const focusTarget = courtship ? femPos : chrysillaSignal.lurePos;

    // Manual jump trigger
    if (chrysillaSignal.jumpNowAt !== s.seenJump && !s.leaping && !courtship) {
      s.seenJump = chrysillaSignal.jumpNowAt;
      s.cooldown = 0;
    }

    if (courtship) {
      s.leaping = false;
      s.crouch = 0;
      // Salticid zig-zag side-stepping arc at respectful courtship distance (~0.52 units) from female!
      const arcAngle = Math.sin(s.time * 1.65) * 0.65 + 2.75;
      const wantX = femPos.x + Math.cos(arcAngle) * 0.54;
      const wantZ = femPos.z + Math.sin(arcAngle) * 0.54;
      s.pos.x += (wantX - s.pos.x) * (1 - Math.exp(-delta * 4.2));
      s.pos.z += (wantZ - s.pos.z) * (1 - Math.exp(-delta * 4.2));
      s.pos.y = boulderHeight(s.pos.x, s.pos.z);

      const desiredYaw = Math.atan2(-(femPos.z - s.pos.z), femPos.x - s.pos.x);
      const diff = Math.atan2(Math.sin(desiredYaw - s.yaw), Math.cos(desiredYaw - s.yaw));
      s.yaw += diff * (1 - Math.exp(-delta * 9));
      s.turretYaw = THREE.MathUtils.clamp(diff, -0.35, 0.35);
      s.turretPitch = -0.12 + Math.sin(s.time * 6) * 0.05;
    } else if (s.leaping) {
      s.leapT += delta / s.leapDur;
      const t = Math.min(1, s.leapT);
      s.pos.lerpVectors(s.leapStart, s.leapEnd, t);
      // Parabolic ballistic trajectory arc!
      s.pos.y += Math.sin(t * Math.PI) * 0.36;
      if (t >= 1) {
        s.leaping = false;
        s.pos.y = boulderHeight(s.pos.x, s.pos.z);
        s.anchor.copy(s.pos);
        s.cooldown = 1.5 + Math.random() * 0.8;
        sound.play("scurry", { gain: 0.3, pitch: 1.35 });
      }
    } else {
      // Hunt mode: turret-track the 3D hovering midge lure, stalk onto range, crouch, and pounce!
      sc.toTarget.subVectors(focusTarget, s.pos);
      const horizDist = Math.hypot(sc.toTarget.x, sc.toTarget.z);
      const desiredYaw = Math.atan2(-sc.toTarget.z, sc.toTarget.x);
      const yawErr = Math.atan2(Math.sin(desiredYaw - s.yaw), Math.cos(desiredYaw - s.yaw));

      // Staccato Salticid pivot turns!
      if (Math.abs(yawErr) > 0.22) {
        s.yaw += yawErr * (1 - Math.exp(-delta * 12));
      } else {
        s.yaw += yawErr * (1 - Math.exp(-delta * 5));
      }

      // Binocular turret swivel & upward pitch toward hovering midge!
      const elev = Math.atan2(sc.toTarget.y - 0.06, Math.max(0.08, horizDist));
      s.turretYaw += (THREE.MathUtils.clamp(yawErr, -0.45, 0.45) - s.turretYaw) * (1 - Math.exp(-delta * 16));
      s.turretPitch += (THREE.MathUtils.clamp(-elev * 0.85, -0.65, 0.25) - s.turretPitch) * (1 - Math.exp(-delta * 16));

      // Stalk closer if far, or prepare hydraulic crouch if within striking range!
      if (horizDist > 0.62) {
        const stepSpeed = 0.42;
        s.pos.x += Math.cos(s.yaw) * stepSpeed * delta;
        s.pos.z += -Math.sin(s.yaw) * stepSpeed * delta;
        s.pos.x = THREE.MathUtils.clamp(s.pos.x, -0.85, 0.85);
        s.pos.z = THREE.MathUtils.clamp(s.pos.z, -0.7, 0.7);
        s.pos.y = boulderHeight(s.pos.x, s.pos.z);
        s.crouch *= Math.exp(-delta * 8);
      } else {
        s.cooldown -= delta;
        const prep = s.cooldown < 0.45 ? 1 : 0;
        s.crouch += (prep - s.crouch) * (1 - Math.exp(-delta * 10));
        if (s.cooldown <= 0 && Math.abs(yawErr) < 0.35 && focusTarget.y < boulderHeight(focusTarget.x, focusTarget.z) + 0.52) {
          // Launch hydraulic pounce!
          s.leaping = true;
          s.leapT = 0;
          s.leapDur = 0.32 + Math.min(0.14, horizDist * 0.18);
          s.leapStart.copy(s.pos);
          s.anchor.copy(s.pos).setY(s.pos.y + 0.02);
          const lx = THREE.MathUtils.clamp(focusTarget.x, -0.82, 0.82);
          const lz = THREE.MathUtils.clamp(focusTarget.z, -0.68, 0.68);
          s.leapEnd.set(lx, boulderHeight(lx, lz), lz);
          s.crouch = 0;
          sound.play("pounce", { gain: 0.72, pitch: 1.08 });
        }
      }
    }

    // Build body basis on the mossy boulder: local +y = forward, local +z = dorsal up (+Y world), local +x = right!
    const { forward, right, up, basis, hip, want, d, q, m, joints, yAxis } = sc;
    forward.set(Math.cos(s.yaw), 0, -Math.sin(s.yaw)).normalize();
    up.set(0, 1, 0);
    right.crossVectors(forward, up).normalize();
    const lift = body * (0.24 - s.crouch * 0.08 + (s.leaping ? 0.06 : 0));
    basis.makeBasis(right, forward, up);
    basis.setPosition(s.pos.x, s.pos.y + lift, s.pos.z);
    male.root.matrixAutoUpdate = false;
    male.root.matrix.copy(basis);
    male.root.matrixWorldNeedsUpdate = true;

    male.headTurret.rotation.set(s.turretPitch, 0, s.turretYaw);
    // In courtship, Chrysilla volupe tilts and vibrates his slender bronze-indigo abdomen to the side!
    if (courtship) {
      male.abdomenPivot.rotation.set(
        0.22 + Math.sin(s.time * 14) * 0.06,
        Math.sin(s.time * 1.65) * 0.35,
        Math.cos(s.time * 1.65) * 0.24
      );
    } else {
      male.abdomenPivot.rotation.set(
        s.crouch * 0.15 + Math.sin(s.time * 2.2) * 0.03,
        0,
        0
      );
    }

    // Update shimmering silk dragline during leaps!
    male.dragLine.visible = s.leaping;
    if (s.leaping) {
      const dp = male.dragPositions;
      dp[0] = s.anchor.x;
      dp[1] = s.anchor.y;
      dp[2] = s.anchor.z;
      dp[3] = s.pos.x - forward.x * body * 0.65;
      dp[4] = s.pos.y + lift;
      dp[5] = s.pos.z - forward.z * body * 0.65;
      male.dragLine.geometry.attributes.position.needsUpdate = true;
    }

    const swinging = [0, 0];
    s.legs.forEach((l) => l.swing >= 0 && swinging[l.set]++);
    let slot = 0;
    const bone = (from: THREE.Vector3, to: THREE.Vector3, r: number, drawJoint: boolean) => {
      d.subVectors(to, from);
      const len = d.length();
      q.setFromUnitVectors(yAxis, d.divideScalar(Math.max(len, 1e-9)));
      male.segInst.setMatrixAt(slot, m.compose(from, q, sc.s.set(r, len, r)));
      male.jointInst.setMatrixAt(slot, m.compose(from, q, sc.s.setScalar(drawJoint ? r * 1.24 : 0)));
      slot++;
    };

    s.legs.forEach((leg) => {
      const length = legBase * SALTICID_LEN[leg.k];
      const angle = SALTICID_AIM[leg.k];
      hip
        .set(
          Math.sin(angle * 0.85) * body * 0.19 * leg.side,
          body * (0.24 - leg.k * 0.065),
          body * 0.06
        )
        .applyMatrix4(basis);

      const reach = length * SALTICID_SPAN[leg.k] * (1 - s.crouch * 0.14);
      want
        .copy(s.pos)
        .addScaledVector(forward, Math.cos(angle) * reach)
        .addScaledVector(right, Math.sin(angle) * reach * leg.side);
      want.y = boulderHeight(want.x, want.z);

      // Courtship semaphore: raise metallic indigo-blue Forelegs I high & wide at 45°, waving rhythmically!
      if (courtship && leg.k === 0) {
        const wave = Math.sin(s.time * 9.5 + leg.side * 0.9) * 0.035;
        want
          .copy(s.pos)
          .addScaledVector(forward, 0.16)
          .addScaledVector(right, leg.side * (0.26 + wave))
          .addScaledVector(up, 0.24 + Math.abs(wave));
        leg.swing = -1;
        leg.foot.lerp(want, 1 - Math.exp(-delta * 16));
      } else if (s.leaping) {
        // Forelegs reach forward to seize prey while hind legs trail extended!
        const ext = leg.k < 2 ? 0.2 : -0.22;
        want
          .copy(s.pos)
          .addScaledVector(forward, ext)
          .addScaledVector(right, leg.side * 0.16)
          .addScaledVector(up, leg.k < 2 ? 0.08 : -0.04);
        leg.foot.copy(want);
        leg.swing = -1;
      } else {
        if (!s.started) leg.foot.copy(want);
        if (leg.swing >= 0) {
          leg.swing += delta / leg.swingFor;
          const t = Math.min(1, leg.swing);
          leg.foot
            .lerpVectors(leg.from, leg.to, t * t * (3 - 2 * t))
            .addScaledVector(up, Math.sin(t * Math.PI) * length * 0.18);
          if (t >= 1) leg.swing = -1;
        } else {
          const dist = leg.foot.distanceTo(want);
          const strained = leg.foot.distanceTo(hip) > length * 0.92;
          if ((dist > length * 0.22 || strained) && (strained || swinging[1 - leg.set] === 0)) {
            leg.from.copy(leg.foot);
            leg.to.copy(want);
            leg.swing = 0;
            leg.swingFor = 0.075;
            swinging[leg.set]++;
          }
        }
      }

      solveLegIK(
        {
          hip,
          foot: leg.foot,
          up,
          length,
          segments: SALTICID_SEGMENTS,
          slant: courtship && leg.k === 0 ? 0.45 : 0.95,
          kneeScale: 0.85
        },
        joints
      );

      const baseR = body * (leg.k === 0 ? 0.064 : 0.052);
      const taper = [1.1, 1.08, 0.94, 0.88, 0.68, 0.5];
      for (let n = 0; n < 6; n++) bone(joints[n], joints[n + 1], baseR * taper[n], n > 0);
    });

    // Iridescent turquoise semaphore pedipalps right under the giant AME eyes!
    male.headTurret.updateMatrix();
    for (const side of [-1, 1]) {
      const drum = Math.sin(s.time * (courtship ? 16 : 8) + side * 1.5) * (courtship ? 0.09 : 0.04);
      const toW = (lx: number, ly: number, lz: number, out: THREE.Vector3) =>
        out.set(lx, ly, lz).applyMatrix4(male.headTurret.matrix).applyMatrix4(basis);

      toW(side * body * 0.085, body * 0.37, body * 0.06, joints[0]);
      toW(side * body * (0.14 + (courtship ? 0.06 : 0)), body * 0.48, body * (0.12 + drum), joints[1]);
      toW(side * body * (0.13 + (courtship ? 0.09 : 0)), body * 0.57, body * (0.04 + drum * 1.4), joints[2]);
      toW(side * body * (0.11 + (courtship ? 0.08 : 0)), body * 0.62, body * (-0.02 + drum * 1.4), joints[3]);
      const pr = body * 0.052;
      bone(joints[0], joints[1], pr, false);
      bone(joints[1], joints[2], pr * 0.95, true);
      bone(joints[2], joints[3], pr * 1.15, true);
    }

    s.started = true;
    male.segInst.instanceMatrix.needsUpdate = true;
    male.jointInst.instanceMatrix.needsUpdate = true;
  });

  return (
    <>
      <primitive object={male.root} />
      <primitive object={male.segInst} />
      <primitive object={male.jointInst} />
      <primitive object={male.dragLine} />
      <primitive object={female.grp} />
    </>
  );
}
