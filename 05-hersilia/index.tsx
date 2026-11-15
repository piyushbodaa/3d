"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three/webgpu";
import {
  Fn,
  cameraPosition,
  color,
  dot,
  max,
  mix,
  mx_fractal_noise_float,
  mx_noise_float,
  normalLocal,
  normalMap,
  normalize,
  positionLocal,
  positionWorld,
  pow,
  smoothstep,
  texture,
  uv,
  vec2
} from "three/tsl";
import { leafGeometry, loadBarkScans, mulberry32 } from "../shared/arachnid/math";
import {
  CanopyBokeh,
  ForestAir,
  SkyBackdrop,
  aimSky,
  sky,
  useSkyEase,
  type SkyPreset
} from "../shared/arachnid/sky";
import { orbitPoint, useGrabbable } from "../shared/engine/controls";
import { useDispose } from "../shared/engine/dispose";
import { focusBlur, focusDistance } from "../shared/engine/Post";
import { useQuality } from "../shared/engine/quality";
import { useSetting, useSettingAction } from "../shared/engine/settings";
import { sound, useBed, useEvery } from "../shared/engine/sound";
import { useLook } from "../shared/engine/Stage";
import type { DayDefinition } from "../shared/engine/types";
import {
  HersiliaSpider,
  TRUNK_CENTER_Z,
  TRUNK_RADIUS,
  hersiliaSignal,
  trunkNormal,
  trunkPoint,
  type BarkAnt
} from "./spider";

/* eslint-disable @typescript-eslint/no-explicit-any -- TSL's node types do not model every operator. */

type BarkLight = "raking" | "canopy" | "dusk";

const LIGHTS: Record<
  BarkLight,
  SkyPreset & {
    label: string;
    swatch: string[];
    keyPos: [number, number, number];
    keyColor: string;
    keyPower: number;
    exposure: number;
    bloom: number;
  }
> = {
  raking: {
    label: "Raking Morning Sun",
    swatch: ["#a9c48c", "#d89c52"],
    zenith: "#2d4c3e",
    horizon: "#c49454",
    light: "#ffe0a6",
    lightPower: 2.7,
    toLight: [0.65, 0.35, -0.68],
    blots: ["#26421d", "#556e28", "#8e6e36", "#14220f"],
    bokeh: ["#ffe5ac", "#d8ee9a", "#fff2cf"],
    keyPos: [4.2, 1.8, 1.2], // Grazing side-light throws bark fissures into dramatic relief!
    keyColor: "#ffe2ad",
    keyPower: 3.6,
    exposure: 1.05,
    bloom: 0.35
  },
  canopy: {
    label: "Dappled Banyan Shade",
    swatch: ["#8da878", "#2d4d32"],
    zenith: "#183326",
    horizon: "#5c8452",
    light: "#e6f6d4",
    lightPower: 2.2,
    toLight: [-0.25, 0.62, -0.75],
    blots: ["#13321d", "#2c5c2e", "#5a8238", "#0b1c10"],
    bokeh: ["#e6f8c4", "#b8ec98", "#f4fae2"],
    keyPos: [-2.4, 3.4, 2.8],
    keyColor: "#e8f8dc",
    keyPower: 2.8,
    exposure: 1.06,
    bloom: 0.36
  },
  dusk: {
    label: "Warm Peninsular Dusk",
    swatch: ["#df8848", "#3d2c28"],
    zenith: "#241d2e",
    horizon: "#c86c3c",
    light: "#ffb978",
    lightPower: 2.5,
    toLight: [-0.55, 0.25, -0.8],
    blots: ["#241d18", "#4d3522", "#844e2a", "#120e0c"],
    bokeh: ["#ffca90", "#ffe2b8", "#f49e68"],
    keyPos: [-3.8, 1.2, 1.6],
    keyColor: "#ffc488",
    keyPower: 3.3,
    exposure: 1.05,
    bloom: 0.42
  }
};

const BASE_LOOK = {
  background: "#080907",
  gi: 0.65,
  ao: 0.75,
  aoRadius: 0.18,
  vignette: 0.42,
  grain: 0.022,
  bloomThreshold: 0.84,
  haze: 0
};

function LichenBarkTrunk({ fine }: { fine: number }) {
  const scans = useMemo(() => loadBarkScans(fine), [fine]);
  useDispose(scans.colour, scans.normal, scans.height, scans.rough);

  const { trunkGeo, tripGeo, leafGeo, leafMats } = useMemo(() => {
    const random = mulberry32(83);
    const rSegs = Math.round(92 * fine);
    const hSegs = Math.round(96 * fine);
    const geo = new THREE.CylinderGeometry(TRUNK_RADIUS, TRUNK_RADIUS * 1.04, 7.4, rSegs, hSegs, true);
    geo.translate(0, 0, TRUNK_CENTER_Z);
    // Scale UVs so Poly Haven bark fissures match real teak/banyan scale
    const uvAttr = geo.getAttribute("uv");
    for (let i = 0; i < uvAttr.count; i++) {
      uvAttr.setXY(i, uvAttr.getX(i) * 12, uvAttr.getY(i) * 16);
    }

    // Fine radial silk sensor tripwires flush against the bark around (theta=0, y=0.04)!
    const tripPositions: number[] = [];
    const spokeCount = 22;
    for (let s = 0; s < spokeCount; s++) {
      const ang = (s / spokeCount) * Math.PI * 2 + (random() - 0.5) * 0.12;
      const len = 0.56 + random() * 0.22;
      const segSteps = 8;
      for (let k = 0; k < segSteps; k++) {
        const r0 = 0.08 + ((len - 0.08) * k) / segSteps;
        const r1 = 0.08 + ((len - 0.08) * (k + 1)) / segSteps;
        const p0 = trunkPoint((Math.cos(ang) * r0) / TRUNK_RADIUS, 0.04 + Math.sin(ang) * r0, 0.004);
        const p1 = trunkPoint((Math.cos(ang) * r1) / TRUNK_RADIUS, 0.04 + Math.sin(ang) * r1, 0.004);
        tripPositions.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z);
      }
    }
    const tGeo = new THREE.BufferGeometry();
    tGeo.setAttribute("position", new THREE.Float32BufferAttribute(tripPositions, 3));

    const lGeo = leafGeometry(0.14, 0.24);
    const lMats: THREE.Matrix4[] = [];
    for (let i = 0; i < 14; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const theta = side * (0.85 + random() * 0.35);
      const ly = -1.8 + random() * 3.6;
      const at = trunkPoint(theta, ly, 0.08);
      const q = new THREE.Quaternion().setFromEuler(
        new THREE.Euler((random() - 0.5) * 0.6, side > 0 ? -0.4 : Math.PI + 0.4, (random() - 0.5) * 0.5)
      );
      const sc = 0.26 + random() * 0.2;
      lMats.push(new THREE.Matrix4().compose(at, q, new THREE.Vector3(sc, sc, sc)));
    }

    return { trunkGeo: geo, tripGeo: tGeo, leafGeo: lGeo, leafMats: lMats };
  }, [fine]);

  const { trunkMesh, tripLines, leafMesh, materials } = useMemo(() => {
    const barkMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.88 });
    const scan = uv() as any;
    const h = texture(scans.height, scan).r as any;
    barkMat.positionNode = positionLocal.add(normalLocal.mul(h.sub(0.65).mul(0.024))) as any;
    barkMat.normalNode = normalMap(texture(scans.normal, scan), vec2(2.2, 2.2)) as any;

    let wood: any = texture(scans.colour, scan).rgb.mul(1.04);
    // Rich sage-green & pale-silver crustose lichen rosettes matching Hersilia savignyi's camouflage!
    const patch = smoothstep(
      0.08,
      0.32,
      mx_fractal_noise_float(positionLocal.mul(4.2), 3, 2, 0.55)
    ) as any;
    const rosette = smoothstep(-0.05, 0.28, mx_noise_float(positionLocal.mul(36))) as any;
    const deepCrack = smoothstep(0.45, 0.15, h) as any;
    wood = mix(
      wood,
      mix(color("#798768"), color("#bbc4aa"), rosette),
      patch.mul(deepCrack.oneMinus()).mul(0.72)
    );
    barkMat.colorNode = wood;
    barkMat.roughnessNode = texture(scans.rough, scan).r as any;

    const tripMat = new THREE.LineBasicNodeMaterial({
      color: "#eef4ff",
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending
    });

    const leafMat = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.5 });
    leafMat.alphaTest = 0.5;
    const lx = uv().x as any;
    const ly = uv().y.sub(0.5).mul(2) as any;
    const half = pow(lx.mul(Math.PI).sin().max(0), 0.72).mul(0.92) as any;
    leafMat.opacityNode = smoothstep(0.02, -0.02, ly.abs().sub(half)) as any;
    const leafCol = mix(color("#426928"), color("#6f9138"), lx) as any;
    leafMat.colorNode = leafCol;
    leafMat.emissiveNode = Fn(() => {
      const V = normalize(cameraPosition.sub(positionWorld)) as any;
      const through = pow(max(dot(V, sky.toLight.negate()), 0), 3) as any;
      return leafCol.mul(sky.light).mul(sky.power).mul(through.mul(0.35).add(0.02));
    })() as any;

    const tMesh = new THREE.Mesh(trunkGeo, barkMat);
    const tLines = new THREE.LineSegments(tripGeo, tripMat);
    const lMesh = new THREE.InstancedMesh(leafGeo, leafMat, leafMats.length);
    leafMats.forEach((m, i) => lMesh.setMatrixAt(i, m));
    lMesh.computeBoundingSphere();

    return {
      trunkMesh: tMesh,
      tripLines: tLines,
      leafMesh: lMesh,
      materials: [barkMat, tripMat, leafMat]
    };
  }, [trunkGeo, tripGeo, leafGeo, leafMats, scans]);

  useDispose(trunkGeo, tripGeo, leafGeo, ...materials);

  return (
    <>
      <primitive object={trunkMesh} />
      <primitive object={tripLines} />
      <primitive object={leafMesh} />
    </>
  );
}

// Patrolling black Camponotus bark-ants that can be grabbed and placed onto Hersilia's tripwires!
function BarkAntColony() {
  const maxAnts = 8;

  const { antInst, wrapInst, materials, geometries } = useMemo(() => {
    // 3-tagma ant silhouette merged into one instanced mesh
    const gHead = new THREE.SphereGeometry(0.011, 10, 8);
    gHead.translate(0, 0.024, 0);
    const gThorax = new THREE.SphereGeometry(0.009, 10, 8);
    gThorax.scale(0.8, 1.5, 0.8);
    const gGaster = new THREE.SphereGeometry(0.014, 12, 10);
    gGaster.scale(0.9, 1.25, 0.85);
    gGaster.translate(0, -0.026, 0);

    // Build combined buffer
    const parts = [gHead, gThorax, gGaster];
    const posArr: number[] = [];
    const normArr: number[] = [];
    for (const pg of parts) {
      const nonIdx = pg.toNonIndexed();
      const pa = nonIdx.getAttribute("position");
      const na = nonIdx.getAttribute("normal");
      for (let i = 0; i < pa.count; i++) {
        posArr.push(pa.getX(i), pa.getY(i), pa.getZ(i));
        normArr.push(na.getX(i), na.getY(i), na.getZ(i));
      }
      nonIdx.dispose();
      pg.dispose();
    }
    const antGeo = new THREE.BufferGeometry();
    antGeo.setAttribute("position", new THREE.Float32BufferAttribute(posArr, 3));
    antGeo.setAttribute("normal", new THREE.Float32BufferAttribute(normArr, 3));

    const antMat = new THREE.MeshStandardNodeMaterial({
      color: "#171210",
      roughness: 0.25,
      metalness: 0.2
    });

    // Shimmering white silk cocoon shroud bound flat over wrapped ants!
    const wrapGeo = new THREE.SphereGeometry(0.028, 14, 10);
    wrapGeo.scale(0.95, 1.45, 0.45);
    const wrapMat = new THREE.MeshStandardNodeMaterial({
      color: "#f4f7ff",
      roughness: 0.35,
      transparent: true,
      opacity: 0.86,
      emissive: "#cfdfff",
      emissiveIntensity: 0.18
    });

    const aMesh = new THREE.InstancedMesh(antGeo, antMat, maxAnts);
    aMesh.frustumCulled = false;
    const wMesh = new THREE.InstancedMesh(wrapGeo, wrapMat, maxAnts);
    wMesh.frustumCulled = false;

    return {
      antInst: aMesh,
      wrapInst: wMesh,
      materials: [antMat, wrapMat],
      geometries: [antGeo, wrapGeo]
    };
  }, []);

  useDispose(...materials, ...geometries);

  // Initialize patrolling ants along the outer bark edges, plus periodic inward scouts!
  useEffect(() => {
    hersiliaSignal.ants = Array.from({ length: 5 }, (_, i): BarkAnt => {
      const side = i % 2 === 0 ? 1 : -1;
      return {
        id: i + 1,
        theta: side * (0.48 + (i % 3) * 0.12),
        y: -0.75 + i * 0.36,
        vx: (Math.random() - 0.5) * 0.08,
        vy: (i % 2 === 0 ? 1 : -1) * 0.18,
        wrapped: 0,
        held: false
      };
    });
  }, []);

  const heldAnt = useRef<BarkAnt | null>(null);
  const hitSphere = useMemo(() => new THREE.Sphere(new THREE.Vector3(), 0.11), []);

  useGrabbable({
    pick(ray) {
      let best: { ant: BarkAnt; dist: number; pt: THREE.Vector3 } | null = null;
      const pt = new THREE.Vector3();
      for (const ant of hersiliaSignal.ants) {
        if (ant.wrapped >= 1) continue;
        trunkPoint(ant.theta, ant.y, 0.014, hitSphere.center);
        if (ray.intersectSphere(hitSphere, pt)) {
          const dist = ray.origin.distanceTo(pt);
          if (!best || dist < best.dist) best = { ant, dist, pt: pt.clone() };
        }
      }
      heldAnt.current = best?.ant ?? null;
      return best ? { distance: best.dist, point: best.pt } : null;
    },
    grab() {
      if (!heldAnt.current) return;
      heldAnt.current.held = true;
      heldAnt.current.wrapped = 0;
      sound.play("click", { gain: 0.25, pitch: 1.4 });
    },
    drag(point) {
      const ant = heldAnt.current;
      if (!ant) return;
      // Project dragged world point onto cylindrical trunk surface!
      const dx = point.x;
      const dz = point.z - TRUNK_CENTER_Z;
      ant.theta = THREE.MathUtils.clamp(Math.atan2(dx, Math.max(0.2, dz)), -0.75, 0.75);
      ant.y = THREE.MathUtils.clamp(point.y, -1.25, 1.25);
    },
    release() {
      if (heldAnt.current) {
        heldAnt.current.held = false;
        sound.play("scurry", { gain: 0.22, pitch: 1.5 });
      }
      heldAnt.current = null;
    }
  });

  const sc = useMemo(
    () => ({
      pos: new THREE.Vector3(),
      up: new THREE.Vector3(),
      tx: new THREE.Vector3(),
      ty: new THREE.Vector3(0, 1, 0),
      fwd: new THREE.Vector3(),
      right: new THREE.Vector3(),
      basis: new THREE.Matrix4(),
      m: new THREE.Matrix4(),
      q: new THREE.Quaternion(),
      s: new THREE.Vector3(),
      seenSpawn: 0,
      seenClear: 0
    }),
    []
  );

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 1 / 30);

    if (hersiliaSignal.spawnAt !== sc.seenSpawn) {
      sc.seenSpawn = hersiliaSignal.spawnAt;
      // Direct an ant straight across Hersilia's radial tripwires!
      const free = hersiliaSignal.ants.find((a) => a.wrapped === 0 && !a.held);
      const fromSide = Math.random() < 0.5 ? -1 : 1;
      if (free) {
        free.theta = fromSide * 0.34;
        free.y = 0.04 + (Math.random() - 0.5) * 0.28;
        free.vx = -fromSide * 0.26;
        free.vy = (Math.random() - 0.5) * 0.08;
      } else if (hersiliaSignal.ants.length < maxAnts) {
        hersiliaSignal.ants.push({
          id: Date.now(),
          theta: fromSide * 0.36,
          y: 0.04 + (Math.random() - 0.5) * 0.26,
          vx: -fromSide * 0.26,
          vy: (Math.random() - 0.5) * 0.08,
          wrapped: 0,
          held: false
        });
      }
      sound.play("scurry", { gain: 0.25, pitch: 1.45 });
    }

    if (hersiliaSignal.clearWrapsAt !== sc.seenClear) {
      sc.seenClear = hersiliaSignal.clearWrapsAt;
      hersiliaSignal.ants.forEach((a, i) => {
        a.wrapped = 0;
        a.theta = (i % 2 === 0 ? 1 : -1) * (0.48 + (i % 3) * 0.09);
        a.vx = (Math.random() - 0.5) * 0.08;
        a.vy = (i % 2 === 0 ? 1 : -1) * 0.18;
      });
    }

    for (let i = 0; i < maxAnts; i++) {
      const ant = hersiliaSignal.ants[i];
      if (!ant) {
        sc.s.setScalar(0);
        antInst.setMatrixAt(i, sc.m.compose(sc.pos.set(0, -10, 0), sc.q, sc.s));
        wrapInst.setMatrixAt(i, sc.m.compose(sc.pos.set(0, -10, 0), sc.q, sc.s));
        continue;
      }

      if (ant.wrapped === 0 && !ant.held) {
        ant.vx += (Math.random() - 0.5) * 0.45 * dt;
        ant.vy += (Math.random() - 0.5) * 0.45 * dt;
        const sp = Math.hypot(ant.vx, ant.vy);
        if (sp > 0.28) {
          ant.vx = (ant.vx / sp) * 0.28;
          ant.vy = (ant.vy / sp) * 0.28;
        }
        ant.theta += (ant.vx * dt) / TRUNK_RADIUS;
        ant.y += ant.vy * dt;
        if (ant.y > 1.35 || ant.y < -1.35) ant.vy *= -1;
        if (ant.theta > 0.72 || ant.theta < -0.72) ant.vx *= -1;
      }

      trunkPoint(ant.theta, ant.y, 0.012, sc.pos);
      trunkNormal(ant.theta, sc.up);
      sc.tx.set(Math.cos(ant.theta), 0, -Math.sin(ant.theta)).normalize();
      const ang = Math.hypot(ant.vx, ant.vy) > 1e-3 ? Math.atan2(ant.vy, ant.vx) : Math.PI / 2;
      sc.fwd.copy(sc.tx).multiplyScalar(Math.cos(ang)).addScaledVector(sc.ty, Math.sin(ang)).normalize();
      sc.right.crossVectors(sc.fwd, sc.up).normalize();
      sc.basis.makeBasis(sc.right, sc.fwd, sc.up);
      sc.q.setFromRotationMatrix(sc.basis);

      antInst.setMatrixAt(i, sc.m.compose(sc.pos, sc.q, sc.s.setScalar(1)));
      wrapInst.setMatrixAt(
        i,
        sc.m.compose(sc.pos, sc.q, sc.s.setScalar(ant.wrapped > 0.05 ? ant.wrapped : 0))
      );
    }

    antInst.instanceMatrix.needsUpdate = true;
    wrapInst.instanceMatrix.needsUpdate = true;
  });

  return (
    <>
      <primitive object={antInst} />
      <primitive object={wrapInst} />
    </>
  );
}

function Scene() {
  const spotter = useSetting<boolean>("spotter");
  const lightKey = useSetting<BarkLight>("light");
  const preset = LIGHTS[lightKey];
  const { tier } = useQuality();
  const camera = useThree((state) => state.camera);
  const fine = tier === "low" ? 0.65 : tier === "medium" ? 0.85 : 1;

  useSettingAction("feed", () => {
    hersiliaSignal.spawnAt = performance.now();
  });
  useSettingAction("clear", () => {
    hersiliaSignal.clearWrapsAt = performance.now();
  });

  useLook(
    useMemo(
      () => ({ ...BASE_LOOK, exposure: preset.exposure, bloom: preset.bloom }),
      [preset.exposure, preset.bloom]
    )
  );

  const first = useRef(true);
  useEffect(() => {
    aimSky(preset, first.current);
    first.current = false;
  }, [preset]);
  useSkyEase();

  useBed("wind", 0.09);
  useBed("crickets", lightKey === "dusk" ? 0.16 : 0.04);
  useBed("tanpura", 0.04);
  useEvery(
    5,
    12,
    () =>
      sound.play("koel", {
        gain: 0.18,
        pan: Math.random() * 1.4 - 0.7,
        pitch: 0.96 + Math.random() * 0.12
      }),
    lightKey !== "dusk"
  );

  useFrame(() => {
    focusDistance.value = Math.max(
      0.4,
      camera.position.distanceTo(orbitPoint.current ?? new THREE.Vector3(0, 0.04, 0.27))
    );
    focusBlur.value = 1.25;
  });

  return (
    <>
      <SkyBackdrop />
      <CanopyBokeh bokeh={preset.bokeh} toLight={preset.toLight} tier={tier} seed={57} />
      <LichenBarkTrunk fine={fine} />
      <BarkAntColony />
      <HersiliaSpider spotter={spotter} />
      <ForestAir kind="motes" tier={tier} boxMin={[-2.5, -2.5, -0.8]} boxSize={[5, 5, 3.6]} />

      <directionalLight
        position={preset.keyPos}
        intensity={preset.keyPower}
        color={preset.keyColor}
      />
      <directionalLight position={[0.4, 1.5, 4.2]} intensity={1.15} color={preset.horizon} />
      <hemisphereLight color={preset.zenith} groundColor="#241c14" intensity={1.25} />
    </>
  );
}

const hersilia: DayDefinition = {
  camera: {
    position: [0.06, 0.04, 2.22],
    target: [0, 0.02, 0.27],
    fov: 36,
    phone: { position: [0.04, 0.02, 3.18], target: [0, 0.02, 0.27] }
  },
  hover: true,
  extents: { centre: [0, 0, 0], radius: 5.5 },
  look: { ...BASE_LOOK, exposure: 1.05, bloom: 0.35 },
  passes: { haze: false, depthOfField: { range: 2.5 } },
  settings: {
    spotter: {
      type: "toggle",
      label: "Camouflage",
      value: false,
      sides: ["Crypsis", "Spotter Rim"]
    },
    light: {
      type: "choice",
      label: "Trunk Light",
      value: "raking",
      options: (Object.keys(LIGHTS) as BarkLight[]).map((value) => ({
        value,
        label: LIGHTS[value].label,
        swatch: LIGHTS[value].swatch
      }))
    },
    feed: { type: "action", label: "Send Bark Ant" },
    clear: { type: "action", label: "Clear Silk Shrouds" }
  },
  phonePills: ["feed", "spotter", "light"],
  hint: "Grab any patrolling bark-ant and drop it onto her silk tripwires—or tap Send Bark Ant—to trigger her 360° silk whirl.",
  notes:
    "Pressed wafer-flat against lichen-crusted banyan and teak bark across India, carrying twin spinneret tails nearly as long as her body.",
  overview: [
    {
      title: "The Two-Tailed Ambush",
      points: [
        "Widespread on banyan, mango, and teak trunks across India, Hersilia savignyi builds no aerial orb web. Instead she presses her dorsoventrally flattened, lichen-mottled body and long annulated legs I, II, and IV flush against the bark so she casts virtually no shadow, surrounded by fine radial silk sensor threads.",
        "When an ant or bark beetle crosses a tripwire, she sprints out, points her hyper-elongated posterior lateral spinnerets ('tails') toward the insect, and whirls 360° in blinding circles around it—casting curtains of silk from her raised spinnerets until the prey is mummified straight against the trunk."
      ]
    },
    {
      title: "Cylindrical IK & Interactive Prey",
      points: [
        "All eight 6-segment legs (with authentic Hersiliid proportions: ultra-long legs I, II, IV and short leg III) plus her twin 3-segment spinneret tails are solved in cylindrical tangent coordinates on a Poly Haven displaced bark trunk.",
        "Patrolling Camponotus bark-ants can be picked up with the pointer and dropped directly onto the radial tripwires, triggering her sprint, 3.5-orbit spinneret silk stream, and persistent silk shroud."
      ]
    }
  ],
  Scene
};

export default hersilia;
