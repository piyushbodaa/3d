"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three/webgpu";
import { OrbFrameBranches } from "../shared/arachnid/branches";
import { SilkKind, createOrbWeb } from "../shared/arachnid/orbweb";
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
import { focusBlur, focusDistance } from "../shared/engine/Post";
import { useQuality } from "../shared/engine/quality";
import { useSetting, useSettingAction } from "../shared/engine/settings";
import { sound, useBed, useEvery } from "../shared/engine/sound";
import { useLook } from "../shared/engine/Stage";
import type { DayDefinition } from "../shared/engine/types";
import { PilipesPair, pilipesSignal } from "./spider";

type MonsoonWeather = "sunbreak" | "downpour" | "dusk";

const WEATHERS: Record<
  MonsoonWeather,
  SkyPreset & {
    label: string;
    swatch: string[];
    silk: string;
    glint: number;
    leaf: string;
    air: "pollen" | "rain" | "fireflies";
    wind: number;
    gusts: number;
    exposure: number;
    bloom: number;
  }
> = {
  sunbreak: {
    label: "Monsoon Sunbreak",
    swatch: ["#f4c430", "#1f5e38"],
    zenith: "#113624",
    horizon: "#5e9c4c",
    light: "#fff0b6",
    lightPower: 2.75,
    toLight: [-0.3, 0.55, -1],
    blots: ["#0e381f", "#24662d", "#6a9a32", "#06180c"],
    bokeh: ["#faf3ae", "#caf27a", "#fff8d8"],
    silk: "#f6c634",
    glint: 0.88,
    leaf: "#2d6c2c",
    air: "pollen",
    wind: 0.18,
    gusts: 0.25,
    exposure: 1.02,
    bloom: 0.42
  },
  downpour: {
    label: "Southwest Monsoon",
    swatch: ["#e8b82e", "#364c52"],
    zenith: "#141f24",
    horizon: "#4c6866",
    light: "#dde8ec",
    lightPower: 1.85,
    toLight: [0.12, 0.62, -1],
    blots: ["#192e24", "#2c4938", "#50685a", "#121c17"],
    bokeh: ["#e8f4f4", "#f8e298"],
    silk: "#f0c23c",
    glint: 0.7,
    leaf: "#24422a",
    air: "rain",
    wind: 0.65,
    gusts: 0.95,
    exposure: 0.98,
    bloom: 0.38
  },
  dusk: {
    label: "Malabar Canopy Dusk",
    swatch: ["#f0a228", "#1a2842"],
    zenith: "#0d162c",
    horizon: "#b56838",
    light: "#ffd08e",
    lightPower: 2.4,
    toLight: [0.38, 0.28, -1],
    blots: ["#142422", "#263b2c", "#5e4826", "#091014"],
    bokeh: ["#ffd996", "#d4f86a", "#ffeec4"],
    silk: "#f7be2e",
    glint: 1.05,
    leaf: "#243b28",
    air: "fireflies",
    wind: 0.15,
    gusts: 0.2,
    exposure: 1.06,
    bloom: 0.5
  }
};

const BASE_LOOK = {
  background: "#040705",
  gi: 0.6,
  ao: 0.6,
  aoRadius: 0.2,
  vignette: 0.45,
  grain: 0.02,
  bloomThreshold: 0.8,
  haze: 0
};

function Scene() {
  const weather = useSetting<MonsoonWeather>("weather");
  const windSetting = useSetting<number>("wind");
  const preset = WEATHERS[weather];
  const { tier } = useQuality();
  const camera = useThree((state) => state.camera);
  const fine = tier === "low" ? 0.68 : tier === "medium" ? 0.85 : 1;

  const [seed, setSeed] = useState(1);
  useSettingAction("court", () => {
    pilipesSignal.courtshipAt = performance.now();
  });
  useSettingAction("respin", () => {
    setSeed((s) => s + 1);
  });

  // Colossal asymmetric Nephilid wheel (scale 1.12, high hub +0.34, dense 44 spokes & 46 turns!)
  const web = useMemo(() => {
    const w = createOrbWeb(
      {
        spokes: 44,
        turns: 46,
        hubLift: 0.34,
        lopsided: 1.65,
        broken: weather === "downpour" ? 0.05 : 0.02,
        scale: 1.12
      },
      seed * 29 + 11,
      fine
    );
    w.settle(120);
    return w;
  }, [seed, fine, weather]);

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

  useBed("wind", weather === "downpour" ? 0.36 : 0.08);
  useBed("rain", weather === "downpour" ? 0.44 : 0);
  useBed("crickets", weather === "dusk" ? 0.18 : 0.1);
  useBed("tanpura", 0.06);

  const pan = () => Math.random() * 1.6 - 0.8;
  useEvery(
    1,
    3.5,
    () =>
      sound.play("drip", {
        gain: 0.08 + Math.random() * 0.06,
        pan: pan(),
        pitch: 0.75 + Math.random() * 0.7
      }),
    weather !== "dusk"
  );
  useEvery(
    4,
    10,
    () =>
      sound.play("frog", {
        gain: 0.2,
        pan: pan(),
        pitch: 0.9 + Math.random() * 0.2
      }),
    weather !== "sunbreak"
  );
  useEvery(
    5,
    12,
    () =>
      sound.play("koel", {
        gain: 0.18,
        pan: pan(),
        pitch: 0.92 + Math.random() * 0.12
      }),
    weather === "sunbreak"
  );

  // Spontaneous dwarf-male courtship plucks now and then so the scene feels alive!
  useEvery(
    14,
    26,
    () => {
      pilipesSignal.courtshipAt = performance.now();
    },
    true
  );

  const reach = useMemo(
    () =>
      typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches
        ? 0.016
        : 0.0075,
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
      pilipesSignal.alarmNode = node;
      pilipesSignal.alarmAt = performance.now();
    },
    drag(point) {
      web.target.set([point.x, point.y, point.z]);
      const p = pull.current;
      p.drawn = point.distanceTo(p.start);
      const now = performance.now();
      if (p.drawn > 0.04 && now - p.sangAt > 150) {
        p.sangAt = now;
        // High-tensile Nephila dragline silk sings with a rich low harp fundamental!
        sound.play("pluck", {
          gain: 0.1 + Math.min(0.22, p.drawn * 0.4),
          pitch: 0.68 + p.drawn * 1.6,
          size: 0.35,
          pan: point.x * 0.4
        });
      }
    },
    release() {
      const p = pull.current;
      const node = web.grabbed;
      web.grabbed = -1;
      if (node < 0) return;
      web.previous[node * 3 + 2] += 0.014;
      sound.play("pluck", {
        gain: 0.4 + Math.min(0.5, p.drawn * 1.4),
        pitch: 0.62 + Math.min(0.95, p.drawn * 1.3),
        size: 0.95,
        pan: web.position[node * 3] * 0.4
      });
      pilipesSignal.alarmNode = node;
      pilipesSignal.alarmAt = performance.now();
    }
  });

  const silkAppearance = useMemo(
    () => ({
      silk: preset.silk,
      width: 0.00195, // Thick high-tensile golden Nephilid silk!
      glint: preset.glint
    }),
    [preset.silk, preset.glint]
  );

  const scratch = useMemo(() => new THREE.Vector3(), []);
  const storm = useRef({ next: 4.5, flash: 0, thunder: -1 });

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 1 / 20);
    const t = web.time;
    const gust = Math.max(0, Math.sin(t * 0.35) * Math.sin(t * 0.14 + 1)) * preset.gusts * 3;
    web.wind = windSetting * preset.wind * (1.6 + gust) * 4;
    web.step(delta, tier === "low" ? 6 : 10);

    for (const snap of web.snapped) {
      sound.play("snap", {
        gain: snap.kind === SilkKind.Spiral ? 0.45 : 0.75,
        pitch: snap.kind === SilkKind.Spiral ? 1.1 : 0.78,
        pan: snap.x * 0.4
      });
    }
    web.snapped.length = 0;

    if (weather === "downpour") {
      for (let k = 0; k < 22 * delta; k++) {
        const idx = Math.floor(Math.random() * web.count);
        if (!web.pinned[idx]) web.previous[idx * 3 + 2] += 0.004 + Math.random() * 0.006;
      }
      const s = storm.current;
      s.next -= delta;
      if (s.next <= 0) {
        s.next = 7 + Math.random() * 11;
        s.flash = 1;
        s.thunder = 0.6 + Math.random() * 1.4;
      }
      s.flash = Math.max(0, s.flash - delta * 3.5);
      sky.flash.value = s.flash * (s.flash > 0.7 || (s.flash > 0.35 && s.flash < 0.5) ? 1 : 0.35);
      if (s.thunder > 0) {
        s.thunder -= delta;
        if (s.thunder <= 0) sound.play("thud", { gain: 1, pitch: 0.24, size: 1 });
      }
    } else {
      sky.flash.value = 0;
    }

    const hub = web.hub * 3;
    orbitPoint.current?.lerp(
      scratch.set(web.position[hub], web.position[hub + 1] - 0.12, web.position[hub + 2]),
      1 - Math.exp(-delta * 4)
    );
    focusDistance.value = Math.max(
      0.4,
      camera.position.distanceTo(orbitPoint.current ?? new THREE.Vector3())
    );
    focusBlur.value = 1.35;
  });

  const sun = useMemo(
    () => new THREE.Vector3(...preset.toLight).normalize().multiplyScalar(10),
    [preset.toLight]
  );

  return (
    <>
      <SkyBackdrop />
      <CanopyBokeh bokeh={preset.bokeh} toLight={preset.toLight} tier={tier} seed={68} />
      <OrbFrameBranches
        scale={1.12}
        leafHex={preset.leaf}
        wet={weather === "downpour"}
        fine={tier === "low" ? 0.5 : tier === "medium" ? 0.75 : 1}
        seed={73}
      />
      <SilkThreads web={web} appearance={silkAppearance} />
      <WebDew
        web={web}
        dewDensity={weather === "downpour" ? 34 : 16}
        dropSize={[0.007, 0.022]}
        raining={weather === "downpour"}
        tier={tier}
        seed={seed}
      />
      <PilipesPair web={web} />
      <ForestAir kind={preset.air} tier={tier} />

      <directionalLight
        position={sun.toArray()}
        intensity={preset.lightPower * 1.4}
        color={preset.light}
      />
      <directionalLight position={[1.5, 2, 6]} intensity={1.3} color={preset.horizon} />
      <hemisphereLight color={preset.zenith} groundColor={preset.blots[1]} intensity={1.4} />
    </>
  );
}

const pilipes: DayDefinition = {
  camera: {
    position: [0.22, 0.14, 3.45],
    target: [0, 0.08, 0],
    fov: 38,
    phone: { position: [0, 0.08, 5.2], target: [0, 0.08, 0] }
  },
  hover: true,
  extents: { centre: [0, 0, 0], radius: 7.5 },
  look: { ...BASE_LOOK, exposure: 1.02, bloom: 0.42 },
  passes: { haze: false, depthOfField: { range: 3.2 } },
  settings: {
    weather: {
      type: "choice",
      label: "Monsoon Canopy",
      value: "sunbreak",
      options: (Object.keys(WEATHERS) as MonsoonWeather[]).map((value) => ({
        value,
        label: WEATHERS[value].label,
        swatch: WEATHERS[value].swatch
      }))
    },
    wind: {
      type: "range",
      label: "Monsoon Gusts",
      min: 0,
      max: 2,
      step: 0.01,
      value: 0.55
    },
    court: { type: "action", label: "Male Courtship Pluck" },
    respin: { type: "action", label: "Spin a new golden wheel" }
  },
  phonePills: ["weather", "court", "respin"],
  hint: "Pluck the golden spokes to hear their deep resonance, or trigger the tiny crimson male's cautious courtship signal.",
  notes:
    "Spanning a metre across Malabar rainforest trails in 24-karat golden silk, showcasing one of nature's starkest size gaps between female and male.",
  overview: [
    {
      title: "Golden Silk & Extreme Dimorphism",
      points: [
        "Across the Western Ghats, Malabar coast, and Northeast India, Nephila pilipes spins perennial metre-wide orb webs with an asymmetric high hub and wider lower capture spiral. Xanthurenic acid and carotenoids pigment the silk rich 24-karat gold—blending into sunlit canopy gaps for flying insects while acting as an antimicrobial shield during months of monsoon rain.",
        "Sexual size dimorphism reaches an extreme here: the silver-carapaced, yellow-striped female grows up to 45–50 mm in body length (nearly 200 mm legspan), whereas the reddish-amber dwarf male perched near the upper hub is barely 4–6 mm long and weighs less than 1/500th as much—small enough to cohabit on her web without triggering a predatory strike."
      ]
    },
    {
      title: "High-Hub Physics & Courtship",
      points: [
        "44 spokes and 46 spiral turns of thicker golden silk settle under heavy monsoon raindrops in Position-Based Dynamics, ringing at a deeper harp fundamental when plucked than smaller garden webs.",
        "Pressing Male Courtship Pluck guides the tiny crimson-amber male cautiously down an upper spoke toward the giant female while tapping soft 3-beat harmonic pulses into the silk."
      ]
    }
  ],
  Scene
};

export default pilipes;
