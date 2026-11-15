"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three/webgpu";
import {
  Fn,
  cameraPosition,
  color,
  dot,
  float,
  fract,
  max,
  mix,
  mx_fractal_noise_float,
  mx_noise_float,
  normalize,
  positionWorld,
  pow,
  smoothstep,
  uv,
  vec3
} from "three/tsl";
import { OrbFrameBranches } from "../shared/arachnid/branches";
import { SilkKind, createOrbWeb, type SilkWeb } from "../shared/arachnid/orbweb";
import { SilkThreads, WebDew } from "../shared/arachnid/orbweb-view";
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
import { useSetting, useSettingAction, useSettingsStore } from "../shared/engine/settings";
import { sound, useBed, useEvery } from "../shared/engine/sound";
import { useLook } from "../shared/engine/Stage";
import type { DayDefinition } from "../shared/engine/types";
import { GryffindoriSpider, gryffindoriSignal } from "./spider";

/* eslint-disable @typescript-eslint/no-explicit-any -- TSL's node types do not model every operator. */

const DAY_PERCH = new THREE.Vector3(-0.56, 0.24, 0.08);

const DAY_SKY: SkyPreset = {
  zenith: "#2c4d36",
  horizon: "#b89652",
  light: "#ffe3a8",
  lightPower: 2.8,
  toLight: [0.35, 0.45, -0.85],
  blots: ["#24421d", "#567028", "#946f34", "#152310"],
  bokeh: ["#ffe6ac", "#d8ec98", "#fff3cf"],
  uvMode: 0
};

const NIGHT_SKY: SkyPreset = {
  zenith: "#050b18",
  horizon: "#1a2f52",
  light: "#d2e2ff",
  lightPower: 2.2,
  toLight: [0.24, 0.42, -1],
  blots: ["#0c1828", "#152d46", "#213c58", "#08101c"],
  bokeh: ["#cbf868", "#e8ff9c", "#9ed0ff"],
  uvMode: 0
};

const BASE_LOOK = {
  background: "#05070a",
  gi: 0.65,
  ao: 0.65,
  aoRadius: 0.2,
  vignette: 0.44,
  grain: 0.022,
  bloomThreshold: 0.8,
  haze: 0
};

type SpringLeaf = {
  basePos: THREE.Vector3;
  baseRot: THREE.Euler;
  scale: number;
  offset: THREE.Vector3;
  vel: THREE.Vector3;
  host: boolean;
  mesh: THREE.Mesh;
};

// Cluster of curled, twisted brown dead leaves where Eriovixia gryffindori hides by day!
// Every leaf in the cluster can be grabbed and bent aside on a spring hinge to spot her!
function CurledDryLeafCluster({ active }: { active: boolean }) {
  const { group, leaves, material, geometry } = useMemo(() => {
    // Sculpted curled wizard-cone-like dry leaf geometry
    const geo = new THREE.PlaneGeometry(1, 1, 24, 12);
    const p = geo.getAttribute("position");
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) + 0.5; // 0 at petiole -> 1 at leaf tip
      const y = p.getY(i) * 0.78;
      // Strong transverse curl + hooked dry tip mimicking Eriovixia's exact silhouette!
      const curlZ = y * y * 1.15 - x * x * 0.28 + Math.sin(x * 7) * 0.03;
      const hookX = x + Math.max(0, x - 0.6) ** 2 * 0.25;
      const hookY = y + Math.max(0, x - 0.55) ** 2 * 0.28;
      p.setXYZ(i, hookX, hookY, curlZ);
    }
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardNodeMaterial({
      side: THREE.DoubleSide,
      roughness: 0.68
    });
    mat.alphaTest = 0.5;
    const lx = uv().x as any;
    const ly = uv().y.sub(0.5).mul(2) as any;
    const half = pow(lx.mul(Math.PI).sin().max(0), 0.74)
      .mul(float(1).sub(lx.mul(0.2)))
      .mul(0.94) as any;
    mat.opacityNode = smoothstep(0.02, -0.02, ly.abs().sub(half)) as any;

    const midrib = smoothstep(0.04, 0.005, ly.abs()) as any;
    const veins = smoothstep(
      0.07,
      0.01,
      fract(lx.mul(7).sub(ly.abs().mul(2.4))).sub(0.5).abs()
    ) as any;
    const spots = smoothstep(0.42, 0.58, mx_noise_float(vec3(lx.mul(18), ly.mul(18), positionWorld.y.mul(8)))) as any;
    let col: any = mix(color("#be9358"), color("#8b6132"), mx_fractal_noise_float(vec3(lx.mul(9), ly.mul(9), 2), 3, 2, 0.5).mul(0.5).add(0.5));
    col = mix(col, color("#d8b67c"), veins.mul(0.38));
    col = mix(col, color("#3e2612"), midrib.mul(0.75).max(spots.mul(0.55)));
    mat.colorNode = col;
    mat.emissiveNode = Fn(() => {
      const V = normalize(cameraPosition.sub(positionWorld)) as any;
      const through = pow(max(dot(V, sky.toLight.negate()), 0), 3) as any;
      return col.mul(sky.light).mul(sky.power).mul(through.mul(0.3).add(0.02));
    })() as any;

    const specs: { pos: [number, number, number]; rot: [number, number, number]; scale: number; host?: boolean }[] = [
      // Host leaf directly behind/under her day perch
      { pos: [-0.72, 0.36, 0.03], rot: [0.18, 0.25, -0.78], scale: 0.42, host: true },
      // Partially overlapping foreground dry leaf that conceals half her silhouette until parted!
      { pos: [-0.68, 0.38, 0.16], rot: [-0.28, -0.32, -0.62], scale: 0.34 },
      { pos: [-0.75, 0.32, 0.12], rot: [0.32, -0.18, -1.08], scale: 0.36 },
      { pos: [-0.64, 0.42, -0.02], rot: [-0.15, 0.42, -0.38], scale: 0.38 },
      { pos: [-0.78, 0.26, 0.04], rot: [0.4, 0.12, -1.35], scale: 0.33 },
      { pos: [-0.58, 0.45, 0.09], rot: [-0.35, -0.12, -0.22], scale: 0.3 }
    ];

    const grp = new THREE.Group();
    const list: SpringLeaf[] = specs.map((sp) => {
      const mesh = new THREE.Mesh(geo, mat);
      const basePos = new THREE.Vector3(...sp.pos);
      const baseRot = new THREE.Euler(...sp.rot);
      mesh.position.copy(basePos);
      mesh.rotation.copy(baseRot);
      mesh.scale.setScalar(sp.scale);
      grp.add(mesh);
      return {
        basePos,
        baseRot,
        scale: sp.scale,
        offset: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        host: Boolean(sp.host),
        mesh
      };
    });

    return { group: grp, leaves: list, material: mat, geometry: geo };
  }, []);

  useDispose(geometry, material);

  const heldIdx = useRef(-1);
  const grabStart = useRef(new THREE.Vector3());
  const raycaster = useMemo(() => new THREE.Raycaster(), []);

  useGrabbable({
    pick(ray) {
      if (!active) return null;
      raycaster.ray.copy(ray);
      const hits = raycaster.intersectObjects(
        leaves.map((l) => l.mesh),
        false
      );
      if (hits.length === 0) return null;
      const best = hits[0];
      heldIdx.current = leaves.findIndex((l) => l.mesh === best.object);
      return { distance: best.distance, point: best.point.clone() };
    },
    grab(point) {
      grabStart.current.copy(point);
      sound.play("rustle", { gain: 0.42, pitch: 1.05, pan: point.x * 0.4 });
      gryffindoriSignal.rustleTwitchAt = performance.now();
    },
    drag(point) {
      const idx = heldIdx.current;
      if (idx < 0) return;
      const leaf = leaves[idx];
      leaf.offset
        .subVectors(point, grabStart.current)
        .clampLength(0, 0.32);
    },
    release() {
      const idx = heldIdx.current;
      heldIdx.current = -1;
      if (idx < 0) return;
      sound.play("peel", { variant: "leaf", gain: 0.32, pitch: 1.1 });
      gryffindoriSignal.rustleTwitchAt = performance.now();
    }
  });

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 1 / 30);
    leaves.forEach((leaf, i) => {
      if (i !== heldIdx.current) {
        // Spring-damper return of dry leaf stalk!
        leaf.vel.addScaledVector(leaf.offset, -38 * dt);
        leaf.vel.multiplyScalar(Math.exp(-dt * 7.5));
        leaf.offset.addScaledVector(leaf.vel, dt);
      }
      leaf.mesh.position.copy(leaf.basePos).add(leaf.offset);
      leaf.mesh.rotation.set(
        leaf.baseRot.x + leaf.offset.y * 1.4,
        leaf.baseRot.y - leaf.offset.x * 1.4,
        leaf.baseRot.z + leaf.offset.x * 0.8
      );
      if (leaf.host) {
        gryffindoriSignal.perchOffset.copy(leaf.offset).multiplyScalar(0.85);
      }
    });
  });

  return <primitive object={group} />;
}

function lerpHex(a: string, b: string, t: number) {
  return `#${new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString()}`;
}

function Scene() {
  const dusk = useSetting<number>("dusk");
  const windSetting = useSetting<number>("wind");
  const store = useSettingsStore();
  const { tier } = useQuality();
  const camera = useThree((state) => state.camera);
  const fine = tier === "low" ? 0.68 : tier === "medium" ? 0.85 : 1;

  const [seed, setSeed] = useState(1);
  useSettingAction("cycle", () => {
    store.set("dusk", dusk < 0.5 ? 1 : 0);
  });
  useSettingAction("respin", () => {
    setSeed((s) => s + 1);
  });

  const web: SilkWeb = useMemo(() => {
    const w = createOrbWeb(
      {
        spokes: 28,
        turns: 26,
        hubLift: 0.08,
        lopsided: 1.18,
        broken: 0.02
      },
      seed * 23 + 9,
      fine
    );
    w.settle(100);
    return w;
  }, [seed, fine]);

  // Progressive nocturnal web reveal as dusk advances past 0.35 -> 0.95!
  const webReveal = THREE.MathUtils.smoothstep(dusk, 0.3, 0.96);

  const blendedPreset = useMemo<SkyPreset>(() => {
    const t = dusk;
    return {
      zenith: lerpHex(DAY_SKY.zenith, NIGHT_SKY.zenith, t),
      horizon: lerpHex(DAY_SKY.horizon, NIGHT_SKY.horizon, t),
      light: lerpHex(DAY_SKY.light, NIGHT_SKY.light, t),
      lightPower: DAY_SKY.lightPower + (NIGHT_SKY.lightPower - DAY_SKY.lightPower) * t,
      toLight: [
        DAY_SKY.toLight[0] + (NIGHT_SKY.toLight[0] - DAY_SKY.toLight[0]) * t,
        DAY_SKY.toLight[1] + (NIGHT_SKY.toLight[1] - DAY_SKY.toLight[1]) * t,
        -0.92
      ],
      blots: [
        lerpHex(DAY_SKY.blots[0], NIGHT_SKY.blots[0], t),
        lerpHex(DAY_SKY.blots[1], NIGHT_SKY.blots[1], t),
        lerpHex(DAY_SKY.blots[2], NIGHT_SKY.blots[2], t),
        lerpHex(DAY_SKY.blots[3], NIGHT_SKY.blots[3], t)
      ],
      bokeh: t > 0.5 ? NIGHT_SKY.bokeh : DAY_SKY.bokeh,
      uvMode: 0
    };
  }, [dusk]);

  useLook(
    useMemo(
      () => ({
        ...BASE_LOOK,
        exposure: 1.04 + dusk * 0.08,
        bloom: 0.38 + dusk * 0.32
      }),
      [dusk]
    )
  );

  const first = useRef(true);
  useEffect(() => {
    aimSky(blendedPreset, first.current);
    first.current = false;
  }, [blendedPreset]);
  useSkyEase(4.0);

  // Kans sacred grove bioacoustics: birds & rustling leaves by day; crickets & Raorchestes bush-frogs by night!
  useBed("wind", 0.08);
  useBed("crickets", dusk * 0.22);
  useBed("tanpura", 0.04);
  const pan = () => Math.random() * 1.5 - 0.75;
  useEvery(
    3,
    7,
    () =>
      sound.play("chirp", {
        gain: 0.14 * (1 - dusk),
        pan: pan(),
        pitch: 0.9 + Math.random() * 0.3
      }),
    dusk < 0.55
  );
  useEvery(
    2.5,
    6.5,
    () =>
      sound.play("frog", {
        gain: 0.22 * dusk,
        pan: pan(),
        pitch: 0.92 + Math.random() * 0.22
      }),
    dusk >= 0.45
  );
  useEvery(
    11,
    24,
    () =>
      sound.play("hoot", {
        gain: 0.28 * dusk,
        pan: pan(),
        pitch: 0.95
      }),
    dusk >= 0.65
  );

  // Web grabbing active when the nocturnal web is spun!
  const reach = useMemo(
    () =>
      typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches
        ? 0.017
        : 0.008,
    []
  );
  const picked = useRef(-1);
  const pull = useRef({
    node: -1,
    start: new THREE.Vector3(),
    drawn: 0,
    sangAt: 0
  });

  useGrabbable({
    pick(ray) {
      if (webReveal < 0.25) return null;
      const hit = web.pick(
        ray.origin.x,
        ray.origin.y,
        ray.origin.z,
        ray.direction.x,
        ray.direction.y,
        ray.direction.z,
        reach,
        webReveal
      );
      picked.current = hit ? hit.node : -1;
      return hit
        ? {
            distance: hit.distance,
            point: ray.at(hit.distance, new THREE.Vector3())
          }
        : null;
    },
    grab(point) {
      const node = picked.current;
      if (node < 0) return;
      web.grabbed = node;
      web.target.set([point.x, point.y, point.z]);
      pull.current = {
        node,
        start: point.clone(),
        drawn: 0,
        sangAt: performance.now()
      };
      gryffindoriSignal.alarmNode = node;
      gryffindoriSignal.alarmAt = performance.now();
    },
    drag(point) {
      web.target.set([point.x, point.y, point.z]);
      const p = pull.current;
      p.drawn = point.distanceTo(p.start);
      const now = performance.now();
      if (p.drawn > 0.04 && now - p.sangAt > 150) {
        p.sangAt = now;
        sound.play("pluck", {
          gain: 0.08 + Math.min(0.2, p.drawn * 0.4),
          pitch: 1 + p.drawn * 2.1,
          size: 0.12,
          pan: point.x * 0.4
        });
      }
    },
    release() {
      const p = pull.current;
      const node = web.grabbed;
      web.grabbed = -1;
      if (node < 0) return;
      web.previous[node * 3 + 2] += 0.012;
      sound.play("pluck", {
        gain: 0.34 + Math.min(0.48, p.drawn * 1.5),
        pitch: 0.85 + Math.min(1.15, p.drawn * 1.5),
        size: 0.75,
        pan: web.position[node * 3] * 0.4
      });
      gryffindoriSignal.alarmNode = node;
      gryffindoriSignal.alarmAt = performance.now();
    }
  });

  const silkAppearance = useMemo(
    () => ({
      silk: dusk > 0.5 ? "#cfe2ff" : "#f2ece2",
      width: 0.0016,
      glint: 1.2
    }),
    [dusk]
  );

  const focusVec = useMemo(() => new THREE.Vector3(), []);
  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 1 / 20);
    web.wind = windSetting * (0.2 + 0.15 * Math.sin(web.time * 0.55));
    web.step(delta, tier === "low" ? 6 : 9);
    for (const snap of web.snapped) {
      sound.play("snap", {
        gain: snap.kind === SilkKind.Spiral ? 0.4 : 0.65,
        pitch: 1.1,
        pan: snap.x * 0.4
      });
    }
    web.snapped.length = 0;

    // Smoothly shift orbit focus from the curled dry-leaf cluster by day to the moonlit orb hub by night!
    const hub = web.hub * 3;
    focusVec
      .set(web.position[hub], web.position[hub + 1], web.position[hub + 2])
      .lerp(DAY_PERCH, 1 - THREE.MathUtils.smoothstep(dusk, 0.25, 0.75));
    orbitPoint.current?.lerp(focusVec, 1 - Math.exp(-delta * 3.5));

    focusDistance.value = Math.max(
      0.4,
      camera.position.distanceTo(orbitPoint.current ?? DAY_PERCH)
    );
    focusBlur.value = 1.35;
  });

  const sun = useMemo(
    () => new THREE.Vector3(...blendedPreset.toLight).normalize().multiplyScalar(10),
    [blendedPreset.toLight]
  );

  return (
    <>
      <SkyBackdrop />
      <CanopyBokeh
        bokeh={blendedPreset.bokeh}
        toLight={blendedPreset.toLight}
        tier={tier}
        seed={44}
      />
      <OrbFrameBranches
        leafHex={dusk > 0.5 ? "#243b30" : "#5e7d32"}
        fine={tier === "low" ? 0.5 : tier === "medium" ? 0.75 : 1}
        seed={53}
      />
      <CurledDryLeafCluster active={dusk < 0.65} />
      <SilkThreads web={web} appearance={silkAppearance} reveal={webReveal} />
      <WebDew
        web={web}
        dewDensity={22}
        dropSize={[0.006, 0.015]}
        tier={tier}
        seed={seed}
        reveal={webReveal}
      />
      <GryffindoriSpider web={web} nightAmount={dusk} dayPerch={DAY_PERCH} />
      <ForestAir kind={dusk > 0.45 ? "fireflies" : "motes"} tier={tier} />

      <directionalLight
        position={sun.toArray()}
        intensity={blendedPreset.lightPower * 1.35}
        color={blendedPreset.light}
      />
      <directionalLight position={[1.5, 2, 6]} intensity={1.25} color={blendedPreset.horizon} />
      <hemisphereLight color={blendedPreset.zenith} groundColor={blendedPreset.blots[1]} intensity={1.35} />
    </>
  );
}

const gryffindori: DayDefinition = {
  camera: {
    position: [-0.32, 0.18, 2.55],
    target: [-0.45, 0.2, 0.05],
    fov: 37,
    phone: { position: [-0.25, 0.16, 3.85], target: [-0.3, 0.15, 0] }
  },
  hover: true,
  extents: { centre: [0, 0, 0], radius: 6.5 },
  look: { ...BASE_LOOK, exposure: 1.04, bloom: 0.38 },
  passes: { haze: false, depthOfField: { range: 2.8 } },
  settings: {
    dusk: {
      type: "range",
      label: "Day Mimicry → Firefly Night",
      min: 0,
      max: 1,
      step: 0.01,
      value: 0
    },
    cycle: {
      type: "action",
      label: "Switch Day / Night"
    },
    wind: {
      type: "range",
      label: "Grove Breeze",
      min: 0,
      max: 1.6,
      step: 0.01,
      value: 0.45
    },
    respin: {
      type: "action",
      label: "Spin fresh night web"
    }
  },
  phonePills: ["cycle", "respin"],
  hint: "Part the curled dry leaves by day to uncover the Sorting-Hat spider—then switch to Night to watch her unfurl and spin.",
  notes:
    "Discovered in 2016 in the Kans sacred groves of Shivamogga, Karnataka, and named after the Sorting Hat of Godric Gryffindor.",
  overview: [
    {
      title: "Sacred Grove Masquerade",
      points: [
        "Described in 2016 by Javed Ahmed, Rajashree Khalap, and Sumukha Javagal from the Kans sacred forest groves of Karnataka's Central Western Ghats, Eriovixia gryffindori evolved extraordinary masquerade camouflage to evade diurnal bird and wasp predators.",
        "Throughout the day she tucks all eight spiny legs beneath her sub-triangular, leaf-veined, laterally hooked conical abdomen and rests inside clusters of dead brown foliage. Only after dusk does she emerge to construct a vertical orb web among fireflies and Raorchestes bush-frogs."
      ]
    },
    {
      title: "Interactive Foliage & Progressive Web",
      points: [
        "Six curled dry leaves around her daytime perch are mounted on spring-damped hinges: grab and bend them aside to hear papery leaf rustles and reveal her hooked wizard-hat abdomen tucked within.",
        "Dragging the Day → Firefly Night slider smoothly transitions the TSL forest dome into moonlight, unfurls her 6-segment IK legs from their tucked posture, shifts her to the hub, and progressively reveals her PBD orb web from frame to sticky spiral."
      ]
    }
  ],
  Scene
};

export default gryffindori;
