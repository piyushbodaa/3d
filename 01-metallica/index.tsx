"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three/webgpu";
import {
  Fn,
  attribute,
  cameraPosition,
  color,
  dot,
  float,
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
import { leafGeometry, loadBarkScans, makeNoise, mulberry32 } from "../shared/arachnid/math";
import { SilkKind, createFunnelCurtain } from "../shared/arachnid/orbweb";
import { SilkThreads } from "../shared/arachnid/orbweb-view";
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
import { MetallicaSpider, metallicaSignal } from "./spider";

/* eslint-disable @typescript-eslint/no-explicit-any -- TSL's node types do not model every operator. */

type Mood = "sunbeam" | "torch" | "monsoon";

const PRESETS: Record<
  Mood,
  SkyPreset & {
    label: string;
    swatch: string[];
    exposure: number;
    bloom: number;
    air: "motes" | "fireflies" | "spores";
    keyLight: [number, number, number];
    keyColor: string;
    keyIntensity: number;
  }
> = {
  sunbeam: {
    label: "Nandyal Sunbeam",
    swatch: ["#1668e8", "#f4be6a"],
    zenith: "#1c332b",
    horizon: "#8a6d42",
    light: "#ffd89a",
    lightPower: 2.6,
    toLight: [0.35, 0.42, -0.85],
    blots: ["#263b1d", "#4f5f28", "#7e5d32", "#131c10"],
    bokeh: ["#ffe2a2", "#ffd27d", "#b9df8a"],
    exposure: 1.08,
    bloom: 0.36,
    air: "motes",
    keyLight: [2.4, 2.8, 3.8],
    keyColor: "#ffe1ad",
    keyIntensity: 3.4
  },
  torch: {
    label: "Night Survey Torch",
    swatch: ["#0b1328", "#ffe01b"],
    zenith: "#050914",
    horizon: "#121f38",
    light: "#9cc0ff",
    lightPower: 1.5,
    toLight: [-0.25, 0.5, -0.9],
    blots: ["#091322", "#102033", "#182b3f", "#050a12"],
    bokeh: ["#d8ff72", "#8ec2ff", "#ffe799"],
    exposure: 1.12,
    bloom: 0.52,
    air: "fireflies",
    keyLight: [0.7, 0.5, 3.4],
    keyColor: "#fff1d4",
    keyIntensity: 3.8
  },
  monsoon: {
    label: "Eastern Ghats Shade",
    swatch: ["#2794ff", "#38563f"],
    zenith: "#1a2b2e",
    horizon: "#557166",
    light: "#dceef2",
    lightPower: 2.0,
    toLight: [0.15, 0.65, -0.8],
    blots: ["#162e22", "#2c4e38", "#48684d", "#0d1b14"],
    bokeh: ["#dff5f2", "#bce6d8", "#f2f8e6"],
    exposure: 1.05,
    bloom: 0.34,
    air: "spores",
    keyLight: [1.8, 3.2, 4.2],
    keyColor: "#e4f2ff",
    keyIntensity: 2.9
  }
};

const BASE_LOOK = {
  background: "#07090d",
  gi: 0.7,
  ao: 0.75,
  aoRadius: 0.22,
  vignette: 0.44,
  grain: 0.022,
  bloomThreshold: 0.84,
  haze: 0
};

// Sculpted vertical teak trunk with a deep dark knot-hollow opening at z > 0 around (0, 0.04).
function HollowTeakTrunk({ fine }: { fine: number }) {
  const scans = useMemo(() => loadBarkScans(fine), [fine]);
  useDispose(scans.colour, scans.normal, scans.height, scans.rough);

  const { trunkGeo, leafGeo, leafMatrices } = useMemo(() => {
    const noise = makeNoise(108);
    const random = mulberry32(41);
    const radialSegs = Math.round(96 * fine);
    const heightSegs = Math.round(110 * fine);
    const heightSpan = 7.6;
    const baseRadius = 1.36;

    const positions: number[] = [];
    const uvs: number[] = [];
    const cavityDepthAttr: number[] = [];
    const indices: number[] = [];

    for (let iy = 0; iy <= heightSegs; iy++) {
      const v = iy / heightSegs;
      const y = (v - 0.5) * heightSpan;
      for (let ix = 0; ix <= radialSegs; ix++) {
        const u = ix / radialSegs;
        // Angle 0 at +z (facing camera) so the hollow sits cleanly in the middle without seam!
        const theta = (u - 0.5) * Math.PI * 2;
        const sx = Math.sin(theta);
        const cz = Math.cos(theta);

        let r =
          baseRadius *
          (1 + 0.06 * Math.sin(theta * 3 + y * 0.45) + 0.08 * noise(sx * 1.8, y * 0.7, cz * 1.8));
        // Root flare low down
        if (y < -1.4) r += ((-1.4 - y) * 0.12) ** 1.3;

        let x = sx * r;
        let z = cz * r - 1.02; // Front bark surface rests around z ≈ +0.34

        // Carve the oval arboreal hollow on the front face (cz > 0)
        let cav = 0;
        if (cz > 0.2) {
          const hx = x / 0.44;
          const hy = (y - 0.04) / 0.6;
          const d = Math.hypot(hx, hy);
          if (d < 1.38) {
            // Raised gnarled callus lip around d ∈ [0.88, 1.28], plunging cavity inside d < 0.92
            const lip = Math.exp(-(((d - 1.03) / 0.18) ** 2)) * 0.13;
            const pit = d < 1.0 ? Math.pow(1 - d * d, 1.35) * 0.88 : 0;
            z += lip - pit;
            x *= 1 - (d < 1.0 ? (1 - d) * 0.22 : 0);
            cav = Math.min(1, pit / 0.65);
          }
        }

        positions.push(x, y, z);
        uvs.push(u * 11, (y + heightSpan * 0.5) / 0.42);
        cavityDepthAttr.push(cav);
      }
    }

    for (let iy = 0; iy < heightSegs; iy++) {
      for (let ix = 0; ix < radialSegs; ix++) {
        const a = iy * (radialSegs + 1) + ix;
        const b = a + radialSegs + 1;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geo.setAttribute("aCavity", new THREE.Float32BufferAttribute(cavityDepthAttr, 1));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    // Teak foliage framing the upper/side edges of the trunk
    const lGeo = leafGeometry(0.14, 0.24);
    const lMats: THREE.Matrix4[] = [];
    for (let i = 0; i < 16; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const ly = -1.7 + random() * 3.6;
      const lx = side * (1.08 + random() * 0.42);
      const lz = -0.35 + (random() - 0.5) * 0.5;
      const q = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(
          (random() - 0.5) * 0.8,
          side > 0 ? -0.35 - random() * 0.5 : Math.PI + 0.35 + random() * 0.5,
          (random() - 0.5) * 0.5
        )
      );
      const sc = 0.28 + random() * 0.22;
      lMats.push(new THREE.Matrix4().compose(new THREE.Vector3(lx, ly, lz), q, new THREE.Vector3(sc, sc, sc)));
    }

    return { trunkGeo: geo, leafGeo: lGeo, leafMatrices: lMats };
  }, [fine]);

  const { trunkMesh, leafMesh, materials } = useMemo(() => {
    const barkMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.88 });
    const scan = uv() as any;
    const h = texture(scans.height, scan).r as any;
    const cav = attribute("aCavity", "float") as any;
    // Displace outer bark fissures while keeping inner hollow smoothly rotted
    barkMat.positionNode = positionLocal.add(
      normalLocal.mul(h.sub(0.6).mul(0.055).mul(cav.oneMinus()))
    ) as any;
    barkMat.normalNode = normalMap(texture(scans.normal, scan), vec2(2.1, 2.1)) as any;

    let wood: any = texture(scans.colour, scan).rgb.mul(1.06);
    // Grey-sage crustose lichen & warm moss on outer teak ridges
    const patch = smoothstep(
      0.18,
      0.38,
      mx_fractal_noise_float(positionLocal.mul(3.4), 3, 2, 0.55)
    ) as any;
    const fineLichen = smoothstep(0.0, 0.3, mx_noise_float(positionLocal.mul(28))) as any;
    wood = mix(
      wood,
      mix(color("#6e7d5c"), color("#a5b08e"), fineLichen),
      patch.mul(cav.oneMinus()).mul(0.58)
    );
    // Deep charred-umber darkness inside the teak hollow so the sapphire tarantula gleams out of shadow!
    wood = mix(wood, color("#080605"), smoothstep(0.08, 0.72, cav));
    barkMat.colorNode = wood;
    barkMat.roughnessNode = mix(texture(scans.rough, scan).r, float(0.96), cav) as any;

    const leafMat = new THREE.MeshStandardNodeMaterial({
      side: THREE.DoubleSide,
      roughness: 0.52
    });
    leafMat.alphaTest = 0.5;
    const lx = uv().x as any;
    const ly = uv().y.sub(0.5).mul(2) as any;
    const half = pow(lx.mul(Math.PI).sin().max(0), 0.72).mul(0.92) as any;
    leafMat.opacityNode = smoothstep(0.02, -0.02, ly.abs().sub(half)) as any;
    const baseLeaf = mix(color("#4f6f28"), color("#7a8c38"), lx) as any;
    leafMat.colorNode = baseLeaf;
    leafMat.emissiveNode = Fn(() => {
      const V = normalize(cameraPosition.sub(positionWorld)) as any;
      const through = pow(max(dot(V, sky.toLight.negate()), 0), 3) as any;
      return baseLeaf.mul(sky.light).mul(sky.power).mul(through.mul(0.35).add(0.02));
    })() as any;

    const tMesh = new THREE.Mesh(trunkGeo, barkMat);
    const lMesh = new THREE.InstancedMesh(leafGeo, leafMat, leafMatrices.length);
    leafMatrices.forEach((m, i) => lMesh.setMatrixAt(i, m));
    lMesh.computeBoundingSphere();

    return { trunkMesh: tMesh, leafMesh: lMesh, materials: [barkMat, leafMat] };
  }, [trunkGeo, leafGeo, leafMatrices, scans]);

  useDispose(trunkGeo, leafGeo, ...materials);

  return (
    <>
      <primitive object={trunkMesh} />
      <primitive object={leafMesh} />
    </>
  );
}

function Scene() {
  const mood = useSetting<Mood>("mood");
  const windSetting = useSetting<number>("wind");
  const preset = PRESETS[mood];
  const { tier } = useQuality();
  const camera = useThree((state) => state.camera);
  const fine = tier === "low" ? 0.65 : tier === "medium" ? 0.85 : 1;

  const [seed, setSeed] = useState(1);
  useSettingAction("coax", () => {
    metallicaSignal.coaxTarget.set((Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.25, 0.28);
    metallicaSignal.coaxAt = performance.now();
  });
  useSettingAction("threat", () => {
    metallicaSignal.threatAt = performance.now();
  });
  useSettingAction("respin", () => {
    setSeed((s) => s + 1);
    metallicaSignal.retreatAt = performance.now();
  });

  const web = useMemo(() => {
    const w = createFunnelCurtain(seed * 17 + 5, fine);
    w.settle(90);
    return w;
  }, [seed, fine]);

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

  // Eastern Ghats forest bioacoustics: warm breeze, dry-deciduous cicada/cricket drone, and distant Indian Koel calls
  useBed("wind", mood === "monsoon" ? 0.18 : 0.08);
  useBed("crickets", mood === "torch" ? 0.22 : 0.05);
  useBed("tanpura", 0.05);
  useEvery(
    7,
    16,
    () =>
      sound.play("koel", {
        gain: 0.22 + Math.random() * 0.12,
        pan: Math.random() * 1.4 - 0.7,
        pitch: 0.95 + Math.random() * 0.12
      }),
    mood !== "torch"
  );

  const reach = useMemo(
    () =>
      typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches
        ? 0.02
        : 0.009,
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
      const hit = web.pick(
        ray.origin.x,
        ray.origin.y,
        ray.origin.z,
        ray.direction.x,
        ray.direction.y,
        ray.direction.z,
        reach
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
    },
    drag(point) {
      web.target.set([point.x, point.y, point.z]);
      const p = pull.current;
      p.drawn = point.distanceTo(p.start);
      const now = performance.now();
      if (p.drawn > 0.04 && now - p.sangAt > 150) {
        p.sangAt = now;
        sound.play("pluck", {
          gain: 0.09 + Math.min(0.22, p.drawn * 0.4),
          pitch: 0.85 + p.drawn * 1.9,
          size: 0.18,
          pan: point.x * 0.4
        });
      }
    },
    release() {
      const p = pull.current;
      const node = web.grabbed;
      web.grabbed = -1;
      if (node < 0) return;
      web.impulse(node, 0, 0, -0.012);
      sound.play("pluck", {
        gain: 0.3 + Math.min(0.45, p.drawn * 1.4),
        pitch: 0.72 + Math.min(1.1, p.drawn * 1.4),
        size: 0.7,
        pan: web.position[node * 3] * 0.4
      });
      // Gentle brush (< 0.13) mimics small beetle footsteps and coaxes her out;
      // sharp yank (>= 0.13) startles her into her aposematic yellow threat display!
      if (p.drawn >= 0.13) {
        metallicaSignal.threatAt = performance.now();
      } else {
        metallicaSignal.coaxTarget.set(
          web.position[node * 3],
          web.position[node * 3 + 1],
          web.position[node * 3 + 2]
        );
        metallicaSignal.coaxAt = performance.now();
      }
    }
  });

  const silkAppearance = useMemo(
    () => ({
      silk: mood === "torch" ? "#dce8ff" : "#f2efe8",
      width: 0.0014,
      glint: 0.9
    }),
    [mood]
  );

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 1 / 20);
    web.wind = windSetting * (0.25 + 0.15 * Math.sin(web.time * 0.7));
    web.step(delta, tier === "low" ? 6 : 9);
    for (const snap of web.snapped) {
      sound.play("snap", {
        gain: snap.kind === SilkKind.Spiral ? 0.42 : 0.7,
        pitch: 1.05,
        pan: snap.x * 0.4
      });
      metallicaSignal.threatAt = performance.now();
    }
    web.snapped.length = 0;

    focusDistance.value = Math.max(
      0.4,
      camera.position.distanceTo(orbitPoint.current ?? new THREE.Vector3(0, 0, 0.2))
    );
    focusBlur.value = 1.25;
  });

  return (
    <>
      <SkyBackdrop />
      <CanopyBokeh bokeh={preset.bokeh} toLight={preset.toLight} tier={tier} seed={11} />
      <HollowTeakTrunk fine={fine} />
      <SilkThreads web={web} appearance={silkAppearance} />
      <MetallicaSpider web={web} />
      <ForestAir kind={preset.air} tier={tier} boxMin={[-2.6, -2.5, -1.2]} boxSize={[5.2, 5, 4]} />

      <directionalLight
        position={preset.keyLight}
        intensity={preset.keyIntensity}
        color={preset.keyColor}
      />
      {/* Rim & bounce fill so photonic sapphire velvet shines out of the teak hollow */}
      <directionalLight position={[-2.2, 1.4, 2.5]} intensity={1.35} color="#7eb4ff" />
      {mood === "torch" && (
        <spotLight
          position={[0.4, 0.35, 2.8]}
          angle={0.46}
          penumbra={0.65}
          intensity={14}
          distance={8}
          color="#fff0d2"
        />
      )}
      <hemisphereLight color={preset.zenith} groundColor="#241a12" intensity={1.2} />
    </>
  );
}

const metallica: DayDefinition = {
  camera: {
    position: [0.16, 0.08, 2.35],
    target: [0, 0.02, 0.18],
    fov: 36,
    phone: { position: [0.1, 0.05, 3.35], target: [0, 0.02, 0.18] }
  },
  hover: true,
  extents: { centre: [0, 0, 0], radius: 5.5 },
  look: { ...BASE_LOOK, exposure: 1.08, bloom: 0.36 },
  passes: { haze: false, depthOfField: { range: 2.6 } },
  settings: {
    mood: {
      type: "choice",
      label: "Light",
      value: "sunbeam",
      options: (Object.keys(PRESETS) as Mood[]).map((value) => ({
        value,
        label: PRESETS[value].label,
        swatch: PRESETS[value].swatch
      }))
    },
    wind: {
      type: "range",
      label: "Canopy Breeze",
      min: 0,
      max: 1.5,
      step: 0.01,
      value: 0.45
    },
    coax: { type: "action", label: "Coax from hollow" },
    threat: { type: "action", label: "Threat display" },
    respin: { type: "action", label: "Mend funnel silk" }
  },
  phonePills: ["mood", "threat", "coax"],
  hint: "Brush the funnel silk gently to coax her into the light—or yank hard for her blazing yellow threat display.",
  notes:
    "Critically Endangered endemic of a <100 km² teak forest reserve between Nandyal and Giddalur in Andhra Pradesh.",
  overview: [
    {
      title: "Biology & Conservation",
      points: [
        "First discovered in a railway timber yard at Gooty in 1899 by Reginald Innes Pocock and not photographed in the wild again for 102 years, Poecilotheria metallica inhabits high tree hollows of dry-deciduous forests in the Nandyal–Giddalur belt of the Eastern Ghats.",
        "Unlike pigments that fade, her electric cobalt-to-violet colour comes from quasi-ordered photonic nanostructures inside perforated cuticular hairs. Hidden underneath forelegs I and II are shocking lemon-yellow aposematic bands flashed only when cornered, accompanied by wet stridulation from lyra bristles between the chelicerae and pedipalps."
      ]
    },
    {
      title: "Real-Time 3D Craft",
      points: [
        "The TSL velvet shader computes view-dependent structural colour shift across normal-to-eye angle (violet at grazing angles through royal sapphire to cyan) layered with dorsal cream-and-charcoal oak-leaf folium markings and per-instance ventral aposematic yellow bands.",
        "An asymmetric funnel-sheet silk curtain solved by Position-Based Dynamics spans the displaced Poly Haven teak hollow. Gentle pointer plucks draw her out step by step on 6-segment IK legs; sharp tugs or snapped silk rear her prosoma up 50°, spreading legs I–II and palps wide while synthesising Theraphosid stridulation in Web Audio."
      ]
    }
  ],
  Scene
};

export default metallica;
