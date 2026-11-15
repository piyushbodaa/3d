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
  sin,
  smoothstep
} from "three/tsl";
import {
  TARANTULA_SEGMENTS,
  shapedSphere,
  solveLegIK
} from "../shared/arachnid/math";
import type { SilkWeb } from "../shared/arachnid/orbweb";
import { sky } from "../shared/arachnid/sky";
import { useDispose } from "../shared/engine/dispose";
import { sound } from "../shared/engine/sound";

/* eslint-disable @typescript-eslint/no-explicit-any -- TSL's node types do not model every operator. */

export const metallicaSignal = {
  coaxAt: 0,
  coaxTarget: new THREE.Vector3(0, 0.02, 0.24),
  threatAt: 0,
  retreatAt: 0
};

const LEG_LENGTH = [1.04, 0.96, 0.82, 1.02];
const LEG_AIM = [26, 58, 108, 146].map((d) => (d * Math.PI) / 180);
const LEG_SPAN = [0.78, 0.76, 0.72, 0.8];

type TarantulaLeg = {
  side: number;
  k: number;
  set: number;
  foot: THREE.Vector3;
  from: THREE.Vector3;
  to: THREE.Vector3;
  swing: number;
  swingFor: number;
};

export function MetallicaSpider({ web }: { web: SilkWeb }) {
  const body = 0.34;
  const legBase = 0.62;

  const parts = useMemo(() => {
    const grain = mx_fractal_noise_float(positionLocal.mul(240), 3, 2, 0.55) as any;

    // Photonic nanostructure thin-film sapphire blue + plush velvet backlit setae
    const sapphireShift = (strength = 1) =>
      Fn(() => {
        const V = normalize(cameraPosition.sub(positionWorld)) as any;
        const N = normalize(normalWorld) as any;
        const ndv = max(dot(N, V), 0) as any;
        const coreBlue = mix(color("#4820a8"), color("#0e54e6"), smoothstep(0.08, 0.55, ndv)) as any;
        const zenithCyan = mix(coreBlue, color("#2ca8ff"), smoothstep(0.55, 0.92, ndv)) as any;
        return zenithCyan.mul(strength).mul(grain.mul(0.22).add(0.95));
      })();

    const velvetRim = (tintHex: string, amount: number) =>
      Fn(() => {
        const V = normalize(cameraPosition.sub(positionWorld)) as any;
        const N = normalize(normalWorld) as any;
        const rim = pow(dot(N, V).abs().oneMinus(), 2.1) as any;
        const back = pow(max(dot(V.negate(), sky.toLight), 0), 2).mul(0.65).add(0.35) as any;
        return color(tintHex).mul(rim).mul(back).mul(sky.power).mul(amount);
      })();

    // Carapace: metallic blue margins, charcoal sub-bands, and a cream-white central star/diamond patch
    const carapaceMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.52, metalness: 0.18 });
    const cx = positionLocal.x.abs() as any;
    const cy = positionLocal.y as any;
    const cz = positionLocal.z as any;
    const starShape = smoothstep(0.34, 0.14, cx.add(cy.sub(0.05).abs().mul(0.55))) as any;
    const darkFrame = smoothstep(0.56, 0.32, cx.add(cy.abs().mul(0.45))).sub(starShape).max(0) as any;
    const topMask = smoothstep(-0.1, 0.35, cz) as any;
    let caraCol: any = sapphireShift(1.05);
    caraCol = mix(caraCol, color("#121520"), darkFrame.mul(topMask).mul(0.85));
    caraCol = mix(caraCol, color("#f0ece1"), starShape.mul(topMask).mul(0.92));
    carapaceMat.colorNode = caraCol;
    carapaceMat.emissiveNode = velvetRim("#3f98ff", 0.38) as any;

    // Opisthosoma (abdomen): plush sapphire sides + cream-white oak-leaf folium split by a dark median dagger + tiger bars
    const abdomenMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.62, metalness: 0.12 });
    const ax = positionLocal.x.abs() as any;
    const ay = positionLocal.y as any;
    const az = positionLocal.z as any;
    const scallops = sin(ay.mul(16)).mul(0.08) as any;
    const foliumEdge = smoothstep(0.42, 0.24, ax.sub(scallops)) as any;
    const medianStripe = smoothstep(0.075, 0.025, ax).mul(smoothstep(-0.7, 0.75, ay)) as any;
    const tigerBars = smoothstep(0.22, 0.06, fract(ay.mul(3.4).add(ax.mul(0.9))).sub(0.5).abs())
      .mul(smoothstep(0.18, 0.55, ax))
      .mul(smoothstep(0.8, 0.35, ax)) as any;
    const abTop = smoothstep(-0.05, 0.4, az) as any;
    let abCol: any = sapphireShift(0.95);
    abCol = mix(abCol, color("#e8e4da"), foliumEdge.mul(abTop).mul(0.88));
    abCol = mix(abCol, color("#131622"), medianStripe.max(tigerBars.mul(0.8)).mul(abTop));
    abCol = mix(color("#10182b"), abCol, abTop.mul(0.82).add(0.18));
    abdomenMat.colorNode = abCol;
    abdomenMat.emissiveNode = velvetRim("#3a8eff", 0.44) as any;

    // Limbs: electric cobalt dorsal velvet + blazing aposematic lemon-yellow ventral warning bands on Legs I/II!
    // Per-instance `aAposematic` attribute = 1 on femur/patella/tibia of anterior legs I, II & palps, 0 elsewhere.
    const limbMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.55, metalness: 0.16 });
    const apo = attribute("aAposematic", "float") as any;
    const segU = positionLocal.y as any; // 0..1 along cylinder
    const whiteRing = smoothstep(0.14, 0.02, segU.sub(0.92).abs()) as any;
    // Local -z on bone cylinders faces ventrally/inward when raised in threat display!
    const ventralSide = smoothstep(-0.05, -0.55, positionLocal.z) as any;
    const yellowBand = smoothstep(0.15, 0.32, segU)
      .mul(smoothstep(0.88, 0.7, segU))
      .mul(ventralSide)
      .mul(apo) as any;
    const blackUnder = ventralSide.mul(apo).mul(0.75) as any;
    let legCol: any = sapphireShift(1.12);
    legCol = mix(legCol, color("#0d0f18"), blackUnder);
    legCol = mix(legCol, color("#ffe01b"), yellowBand);
    legCol = mix(legCol, color("#eef3ff"), whiteRing.mul(0.75));
    limbMat.colorNode = legCol;
    limbMat.emissiveNode = Fn(() => {
      const baseRim = velvetRim("#4aa8ff", 0.52) as any;
      // Subtle aposematic yellow bounce when illuminated in threat pose
      return baseRim.add(color("#ffd800").mul(yellowBand).mul(0.28));
    })() as any;

    const fangMat = new THREE.MeshStandardNodeMaterial({
      color: "#07080c",
      roughness: 0.08,
      metalness: 0.35
    });

    const group = new THREE.Group();
    const rearGroup = new THREE.Group(); // Pitches up during threat display!
    group.add(rearGroup);

    const geometries: THREE.BufferGeometry[] = [];
    const addMesh = (
      parent: THREE.Object3D,
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      pos: [number, number, number],
      scale: [number, number, number],
      rotX = 0,
      rotZ = 0
    ) => {
      geometries.push(geo);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(...pos);
      mesh.scale.set(...scale);
      mesh.rotation.set(rotX, 0, rotZ);
      parent.add(mesh);
      return mesh;
    };

    const b = body;
    // Broad flat arboreal Theraphosid prosoma (cephalothorax) inside rearGroup so it pitches up!
    addMesh(
      rearGroup,
      shapedSphere((p) => {
        p.x *= 1 - Math.max(0, p.y) * 0.22;
        p.z *= 0.58 + Math.max(0, p.y) * 0.14 - Math.max(0, -p.z) * 0.25;
      }),
      carapaceMat,
      [0, b * 0.18, b * 0.06],
      [b * 0.27, b * 0.31, b * 0.16]
    );

    // Raised ocular tubercle with 8 close-set Theraphosid eyes
    const eyeGeo = new THREE.SphereGeometry(1, 10, 8);
    geometries.push(eyeGeo);
    for (const [ex, ey, ez, er] of [
      [0.022, 0.41, 0.155, 0.016],
      [-0.022, 0.41, 0.155, 0.016],
      [0.052, 0.4, 0.145, 0.014],
      [-0.052, 0.4, 0.145, 0.014],
      [0.048, 0.375, 0.145, 0.012],
      [-0.048, 0.375, 0.145, 0.012],
      [0.025, 0.37, 0.15, 0.011],
      [-0.025, 0.37, 0.15, 0.011]
    ]) {
      const em = new THREE.Mesh(eyeGeo, fangMat);
      em.position.set(ex * b, ey * b, ez * b);
      em.scale.setScalar(er * b);
      rearGroup.add(em);
    }

    // Heavy orthognathous chelicerae + articulated paraxial fangs that bare open during threat display!
    const fangs: THREE.Mesh[] = [];
    for (const s of [-1, 1]) {
      addMesh(
        rearGroup,
        shapedSphere((p) => {
          p.y *= 1.15;
        }, 18, 14),
        carapaceMat,
        [s * b * 0.068, b * 0.48, b * 0.035],
        [b * 0.068, b * 0.12, b * 0.075],
        -0.25
      );
      const fangGeo = new THREE.ConeGeometry(1, 3.4, 10);
      fangGeo.translate(0, -1.5, 0);
      const fang = addMesh(
        rearGroup,
        fangGeo,
        fangMat,
        [s * b * 0.066, b * 0.56, b * 0.0],
        [b * 0.018, b * 0.032, b * 0.018],
        0.95
      );
      fangs.push(fang);
    }

    // Plush oval arboreal abdomen + two long articulated Theraphosid posterior spinnerets
    const abdomen = addMesh(
      group,
      shapedSphere((p) => {
        p.x *= 0.92 - Math.max(0, -p.y) * 0.18;
        p.z *= 0.82;
      }, 44, 30),
      abdomenMat,
      [0, -b * 0.36, b * 0.11],
      [b * 0.28, b * 0.42, b * 0.25]
    );

    const spinnerets: THREE.Mesh[] = [];
    for (const s of [-1, 1]) {
      const spGeo = new THREE.ConeGeometry(1, 3.6, 10);
      spGeo.translate(0, -1.6, 0);
      const sp = addMesh(
        group,
        spGeo,
        carapaceMat,
        [s * b * 0.055, -b * 0.75, b * 0.08],
        [b * 0.022, b * 0.045, b * 0.022],
        -0.25,
        s * 0.18
      );
      spinnerets.push(sp);
    }

    // Instanced heavy plush leg segments & velvet joints + dense fringe setae
    const legSegCount = 8 * 6 + 2 * 4; // 8 legs * 6 + 2 long tarantula palps * 4
    const tubeGeo = new THREE.CylinderGeometry(0.86, 1.04, 1, 14, 1).translate(0, 0.5, 0);
    const knobGeo = new THREE.SphereGeometry(1, 12, 10);
    const aposematicArray = new Float32Array(legSegCount);
    // Slots: 8 legs * 6 segments = 0..47; palps = 48..55
    for (let li = 0; li < 8; li++) {
      const k = li % 4;
      if (k === 0 || k === 1) {
        // Legs I and II carry vivid lemon-yellow femur/patella/tibia warning bands!
        aposematicArray[li * 6 + 1] = 1.0;
        aposematicArray[li * 6 + 2] = 0.9;
        aposematicArray[li * 6 + 3] = 0.75;
      }
    }
    for (let pSlot = 48; pSlot < legSegCount; pSlot++) {
      aposematicArray[pSlot] = 0.65;
    }

    const segInst = new THREE.InstancedMesh(tubeGeo, limbMat, legSegCount);
    segInst.geometry.setAttribute(
      "aAposematic",
      new THREE.InstancedBufferAttribute(aposematicArray, 1)
    );
    segInst.frustumCulled = false;

    const jointInst = new THREE.InstancedMesh(knobGeo, limbMat, legSegCount);
    jointInst.geometry.setAttribute(
      "aAposematic",
      new THREE.InstancedBufferAttribute(new Float32Array(legSegCount), 1)
    );
    jointInst.frustumCulled = false;

    // Lateral feather-fringe setae characteristic of arboreal Poecilotheria legs!
    const setaGeo = new THREE.ConeGeometry(1, 1, 5).translate(0, 0.5, 0);
    const setaCount = 8 * 14;
    const setaInst = new THREE.InstancedMesh(setaGeo, limbMat, setaCount);
    setaInst.geometry.setAttribute(
      "aAposematic",
      new THREE.InstancedBufferAttribute(new Float32Array(setaCount), 1)
    );
    setaInst.frustumCulled = false;

    geometries.push(tubeGeo, knobGeo, setaGeo);

    return {
      group,
      rearGroup,
      abdomen,
      fangs,
      spinnerets,
      segInst,
      jointInst,
      setaInst,
      materials: [carapaceMat, abdomenMat, limbMat, fangMat],
      geometries
    };
  }, [body]);

  useDispose(...parts.materials, ...parts.geometries);

  const state = useMemo(
    () => ({
      // Starts half-emerged inside the hollow mouth so her sapphire forelegs glint immediately!
      pos: new THREE.Vector3(0, 0.04, 0.08),
      targetPos: new THREE.Vector3(0, 0.02, 0.14),
      yaw: -Math.PI * 0.5,
      targetYaw: -Math.PI * 0.5,
      threat: 0,
      threatHold: 0,
      seenCoax: 0,
      seenThreat: 0,
      seenRetreat: 0,
      started: false,
      time: 0,
      legs: Array.from({ length: 8 }, (_, i): TarantulaLeg => {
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
          swingFor: 0.16
        };
      })
    }),
    []
  );

  const scratch = useMemo(
    () => ({
      heading: new THREE.Vector3(0, -1, 0),
      right: new THREE.Vector3(1, 0, 0),
      up: new THREE.Vector3(0, 0, 1),
      basis: new THREE.Matrix4(),
      hip: new THREE.Vector3(),
      want: new THREE.Vector3(),
      d: new THREE.Vector3(),
      a: new THREE.Vector3(),
      b: new THREE.Vector3(),
      q: new THREE.Quaternion(),
      m: new THREE.Matrix4(),
      s: new THREE.Vector3(),
      yAxis: new THREE.Vector3(0, 1, 0),
      joints: Array.from({ length: 7 }, () => new THREE.Vector3())
    }),
    []
  );

  // Surface projection onto the hollow teak trunk rim so feet grip bark or funnel silk!
  const barkSurfaceZ = (x: number, y: number) => {
    const holeR = Math.hypot(x / 0.44, (y - 0.04) / 0.58);
    if (holeR < 0.95) {
      return -0.14 + Math.pow(holeR, 1.5) * 0.46;
    }
    const cylZ = Math.sqrt(Math.max(0.05, 1.35 * 1.35 - x * x)) - 1.02;
    return cylZ;
  };

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 1 / 30);
    const s = state;
    s.time += delta;

    if (metallicaSignal.coaxAt !== s.seenCoax) {
      s.seenCoax = metallicaSignal.coaxAt;
      const tx = THREE.MathUtils.clamp(metallicaSignal.coaxTarget.x * 0.55, -0.28, 0.28);
      const ty = THREE.MathUtils.clamp(metallicaSignal.coaxTarget.y * 0.55, -0.32, 0.34);
      const tz = Math.min(0.32, s.targetPos.z + 0.09);
      s.targetPos.set(tx, ty, tz);
      s.targetYaw = Math.atan2(
        metallicaSignal.coaxTarget.y - s.pos.y,
        metallicaSignal.coaxTarget.x - s.pos.x
      );
      sound.play("scurry", { gain: 0.4, pitch: 0.85 });
    }

    if (metallicaSignal.threatAt !== s.seenThreat) {
      s.seenThreat = metallicaSignal.threatAt;
      s.threatHold = 3.1;
      s.targetPos.set(0, -0.02, Math.max(0.24, s.targetPos.z));
      s.targetYaw = -Math.PI * 0.5;
      sound.play("stridulate", { gain: 0.85, pitch: 0.96 });
    }

    if (metallicaSignal.retreatAt !== s.seenRetreat) {
      s.seenRetreat = metallicaSignal.retreatAt;
      s.threatHold = 0;
      s.targetPos.set(0, 0.05, -0.04);
      s.targetYaw = -Math.PI * 0.5;
      sound.play("scurry", { gain: 0.35, pitch: 0.9 });
    }

    if (s.threatHold > 0) {
      s.threatHold = Math.max(0, s.threatHold - delta);
      // Secondary warning rasp halfway through display
      if (Math.abs(s.threatHold - 1.65) < delta * 0.6) {
        sound.play("stridulate", { gain: 0.5, pitch: 1.06 });
      }
    }

    const wantThreat = s.threatHold > 0 ? 1 : 0;
    s.threat += (wantThreat - s.threat) * (1 - Math.exp(-delta * (wantThreat > s.threat ? 11 : 4.5)));

    const prevPos = scratch.a.copy(s.pos);
    s.pos.lerp(s.targetPos, 1 - Math.exp(-delta * 3.8));
    const speed = s.pos.distanceTo(prevPos) / Math.max(delta, 1e-4);

    const yawDiff = Math.atan2(Math.sin(s.targetYaw - s.yaw), Math.cos(s.targetYaw - s.yaw));
    s.yaw += yawDiff * (1 - Math.exp(-delta * 5));

    const { heading, right, up, basis, hip, want, d, q, m, joints, yAxis } = scratch;
    heading.set(Math.cos(s.yaw), Math.sin(s.yaw), 0).normalize();
    // Surface normal tilts slightly outward around trunk
    up.set(s.pos.x * 0.25, 0.04, 1).normalize();
    right.crossVectors(heading, up).normalize();
    heading.crossVectors(up, right).normalize();

    const bodyLift = body * (0.25 + s.threat * 0.14);
    basis.makeBasis(right, heading, up);
    basis.setPosition(s.pos.x, s.pos.y, s.pos.z + bodyLift);
    parts.group.matrixAutoUpdate = false;
    parts.group.matrix.copy(basis);
    parts.group.matrixWorldNeedsUpdate = true;

    // Rear-up pitch of prosoma + bared fangs during threat display!
    const sway = Math.sin(s.time * 5.2) * 0.05 * s.threat;
    parts.rearGroup.rotation.set(-s.threat * 0.88, sway, 0);
    parts.rearGroup.position.set(0, -s.threat * body * 0.04, s.threat * body * 0.08);
    parts.abdomen.rotation.x = Math.sin(s.time * 1.4) * 0.03 + s.threat * 0.18;
    parts.fangs.forEach((f, idx) => {
      f.rotation.x = 0.95 - s.threat * 1.18 + Math.sin(s.time * 14 + idx) * 0.06 * s.threat;
    });

    const swinging = [0, 0];
    s.legs.forEach((l) => l.swing >= 0 && swinging[l.set]++);

    let slot = 0;
    const bone = (from: THREE.Vector3, to: THREE.Vector3, r: number, drawJoint: boolean) => {
      d.subVectors(to, from);
      const len = d.length();
      q.setFromUnitVectors(yAxis, d.divideScalar(Math.max(len, 1e-9)));
      parts.segInst.setMatrixAt(slot, m.compose(from, q, scratch.s.set(r, len, r)));
      parts.jointInst.setMatrixAt(
        slot,
        m.compose(from, q, scratch.s.setScalar(drawJoint ? r * 1.24 : 0))
      );
      slot++;
    };

    let setaIdx = 0;
    const addSeta = (base: THREE.Vector3, dir: THREE.Vector3, len: number, w: number) => {
      if (setaIdx >= parts.setaInst.count) return;
      q.setFromUnitVectors(yAxis, dir.normalize());
      parts.setaInst.setMatrixAt(setaIdx++, m.compose(base, q, scratch.s.set(w, len, w)));
    };

    s.legs.forEach((leg) => {
      const length = legBase * LEG_LENGTH[leg.k];
      const angle = LEG_AIM[leg.k] + Math.sin(s.time * 0.65 + leg.k * 1.3) * 0.025;
      // Hip attached to rearGroup when k < 2 so anterior legs rise high with the reared prosoma!
      const hipLocal = scratch.b.set(
        Math.sin(LEG_AIM[leg.k] * 0.82) * body * 0.21 * leg.side,
        body * (0.26 - leg.k * 0.065),
        body * 0.06
      );
      if (leg.k < 2) {
        parts.rearGroup.updateMatrix();
        hipLocal.applyMatrix4(parts.rearGroup.matrix);
      }
      hip.copy(hipLocal).applyMatrix4(basis);

      const reach = length * LEG_SPAN[leg.k];
      want
        .copy(s.pos)
        .addScaledVector(heading, Math.cos(angle) * reach)
        .addScaledVector(right, Math.sin(angle) * reach * leg.side);
      want.z = barkSurfaceZ(want.x, want.y);

      // In threat display, Legs I & II lift high off the bark and spread wide to flash yellow femora!
      if (s.threat > 0.02 && leg.k < 2) {
        const wave = Math.sin(s.time * (leg.k === 0 ? 6.5 : 5.1) + leg.side * 1.2) * 0.045 * s.threat;
        const spread = leg.k === 0 ? 0.34 : 0.44;
        const liftUp = leg.k === 0 ? 0.52 : 0.36;
        const forward = leg.k === 0 ? 0.28 : 0.14;
        scratch.b
          .copy(s.pos)
          .addScaledVector(heading, forward + wave)
          .addScaledVector(right, spread * leg.side)
          .addScaledVector(up, liftUp + Math.abs(wave));
        want.lerp(scratch.b, s.threat);
      }

      if (!s.started) {
        leg.foot.copy(want);
      }

      if (s.threat > 0.15 && leg.k < 2) {
        leg.swing = -1;
        leg.foot.lerp(want, 1 - Math.exp(-delta * 14));
      } else if (leg.swing >= 0) {
        leg.swing += delta / leg.swingFor;
        const t = Math.min(1, leg.swing);
        leg.foot
          .lerpVectors(leg.from, leg.to, t * t * (3 - 2 * t))
          .addScaledVector(up, Math.sin(t * Math.PI) * length * 0.14);
        if (t >= 1) {
          leg.swing = -1;
          // Subtle pluck on nearby funnel silk when a heavy tarantula tarsus steps down
          const nearest = web.pick(leg.foot.x, leg.foot.y, leg.foot.z + 0.2, 0, 0, -1, 0.08);
          if (nearest) web.impulse(nearest.node, 0, 0, -0.004);
        }
      } else {
        const dist = leg.foot.distanceTo(want);
        const strained = leg.foot.distanceTo(hip) > length * 0.92;
        if ((dist > length * 0.22 || strained) && (strained || swinging[1 - leg.set] === 0)) {
          leg.from.copy(leg.foot);
          leg.to.copy(want).addScaledVector(heading, Math.min(0.08, speed * 0.08));
          leg.to.z = barkSurfaceZ(leg.to.x, leg.to.y);
          leg.swing = 0;
          leg.swingFor = speed > 0.08 ? 0.12 : 0.18;
          swinging[leg.set]++;
        }
      }

      const across = solveLegIK(
        {
          hip,
          foot: leg.foot,
          up,
          length,
          segments: TARANTULA_SEGMENTS,
          slant: leg.k < 2 && s.threat > 0.2 ? 0.55 : 0.98,
          kneeScale: 0.88
        },
        joints
      );

      // Thick plush arboreal scopula & feather-leg taper!
      const baseR = body * 0.082;
      const taper = [1.12, 1.06, 0.98, 0.95, 0.84, 0.72];
      for (let n = 0; n < 6; n++) {
        bone(joints[n], joints[n + 1], baseR * taper[n], n > 0);
      }

      // Feather-fringe lateral setae along femur, tibia, metatarsus
      for (const n of [1, 3, 4]) {
        d.subVectors(joints[n + 1], joints[n]).normalize();
        for (let f = 0; f < 4; f++) {
          const u = (f + 0.8) / 4.6;
          scratch.b.lerpVectors(joints[n], joints[n + 1], u);
          const sideSign = f % 2 === 0 ? 1 : -1;
          scratch.a
            .copy(d)
            .multiplyScalar(0.35)
            .addScaledVector(up, 0.25)
            .addScaledVector(across, sideSign * 0.85);
          addSeta(scratch.b, scratch.a, baseR * taper[n] * 2.1, baseR * 0.24);
        }
      }
      // Scopula pad tuft at tarsus tip
      d.subVectors(joints[6], joints[5]).normalize();
      addSeta(joints[6], scratch.a.copy(d).addScaledVector(up, -0.35), baseR * 0.95, baseR * 0.42);
      addSeta(joints[6], scratch.a.copy(d).addScaledVector(across, 0.4), baseR * 0.85, baseR * 0.35);
    });

    // Long leg-like Theraphosid pedipalps (4 segments each) — raised high during threat display!
    for (const side of [-1, 1]) {
      const feel = (1 - s.threat) * Math.max(0, Math.sin(s.time * 5.2 + side * 1.4));
      const threatWave = s.threat * Math.sin(s.time * 8.5 - side) * 0.04;
      const pMat = parts.rearGroup.matrix;
      const toWorld = (lx: number, ly: number, lz: number, out: THREE.Vector3) =>
        out.set(lx, ly, lz).applyMatrix4(pMat).applyMatrix4(basis);

      toWorld(side * body * 0.11, body * 0.38, body * 0.06, joints[0]);
      toWorld(
        side * body * (0.2 + s.threat * 0.14),
        body * (0.58 - s.threat * 0.08),
        body * (0.18 + s.threat * 0.28 - feel * 0.03),
        joints[1]
      );
      toWorld(
        side * body * (0.22 + s.threat * 0.2),
        body * (0.76 - s.threat * 0.1),
        body * (0.08 + s.threat * 0.48 - feel * 0.08 + threatWave),
        joints[2]
      );
      toWorld(
        side * body * (0.19 + s.threat * 0.22),
        body * (0.9 - s.threat * 0.14),
        body * (-0.02 + s.threat * 0.62 - feel * 0.1 + threatWave),
        joints[3]
      );
      toWorld(
        side * body * (0.17 + s.threat * 0.22),
        body * (0.98 - s.threat * 0.18),
        body * (-0.08 + s.threat * 0.7),
        joints[4]
      );

      const pr = body * 0.064;
      bone(joints[0], joints[1], pr, false);
      bone(joints[1], joints[2], pr * 0.94, true);
      bone(joints[2], joints[3], pr * 0.88, true);
      bone(joints[3], joints[4], pr * 0.82, true);
    }

    s.started = true;
    parts.segInst.instanceMatrix.needsUpdate = true;
    parts.jointInst.instanceMatrix.needsUpdate = true;
    parts.setaInst.instanceMatrix.needsUpdate = true;
  });

  return (
    <>
      <primitive object={parts.group} />
      <primitive object={parts.segInst} />
      <primitive object={parts.jointInst} />
      <primitive object={parts.setaInst} />
    </>
  );
}
