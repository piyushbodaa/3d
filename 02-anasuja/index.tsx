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
import { AnasujaSpider, anasujaSignal } from "./spider";

type Spectrum = "dawn" | "uv" | "golden" | "squall";

const SPECTRUMS: Record<
  Spectrum,
  SkyPreset & {
    label: string;
    swatch: string[];
    silk: string;
    glint: number;
    leaf: string;
    air: "motes" | "pollen" | "rain";
    wind: number;
    gusts: number;
    exposure: number;
    bloom: number;
  }
> = {
  dawn: {
    label: "Deccan Dawn",
    swatch: ["#ffd11a", "#789844"],
    zenith: "#3a5468",
    horizon: "#d8954f",
    light: "#ffda9e",
    lightPower: 3.1,
    toLight: [0.34, 0.24, -1],
    blots: ["#2b481c", "#5d7a2b", "#9e7938", "#16260f"],
    bokeh: ["#ffe4ab", "#fff2d0", "#d9f0a0"],
    uvMode: 0,
    silk: "#f4f0e8",
    glint: 1.0,
    leaf: "#688c38",
    air: "motes",
    wind: 0.24,
    gusts: 0.3,
    exposure: 1.04,
    bloom: 0.42
  },
  uv: {
    label: "UV Pollinator View",
    swatch: ["#7ee8ff", "#21134a"],
    zenith: "#0c0824",
    horizon: "#2b1d62",
    light: "#a6dcff",
    lightPower: 2.5,
    toLight: [0.22, 0.35, -1],
    blots: ["#150d33", "#23194f", "#1d2d5c", "#09061a"],
    bokeh: ["#8ef2ff", "#c4a8ff", "#ffffff"],
    uvMode: 1,
    silk: "#cce8ff",
    glint: 1.35,
    leaf: "#1f2546",
    air: "pollen",
    wind: 0.18,
    gusts: 0.2,
    exposure: 1.08,
    bloom: 0.62
  },
  golden: {
    label: "Peninsular Sun",
    swatch: ["#f4a836", "#3d6e29"],
    zenith: "#244835",
    horizon: "#8eb058",
    light: "#fff0ba",
    lightPower: 2.8,
    toLight: [-0.28, 0.48, -1],
    blots: ["#1d4422", "#3e702c", "#889a38", "#0f2412"],
    bokeh: ["#fff3b2", "#daf28c", "#fff8dc"],
    uvMode: 0,
    silk: "#f7f3e8",
    glint: 0.9,
    leaf: "#4e7b2e",
    air: "pollen",
    wind: 0.2,
    gusts: 0.25,
    exposure: 1.02,
    bloom: 0.38
  },
  squall: {
    label: "Monsoon Squall",
    swatch: ["#41545c", "#a8ccd4"],
    zenith: "#161f26",
    horizon: "#546e6e",
    light: "#dde8ec",
    lightPower: 1.75,
    toLight: [0.12, 0.58, -1],
    blots: ["#1e3228", "#344e3c", "#597062", "#16201b"],
    bokeh: ["#e8f4f4", "#c6dcdc"],
    uvMode: 0,
    silk: "#e8eff2",
    glint: 0.65,
    leaf: "#2e4830",
    air: "rain",
    wind: 0.68,
    gusts: 0.95,
    exposure: 0.98,
    bloom: 0.35
  }
};

const BASE_LOOK = {
  background: "#000000",
  gi: 0.6,
  ao: 0.6,
  aoRadius: 0.2,
  vignette: 0.44,
  grain: 0.02,
  bloomThreshold: 0.8,
  haze: 0
};

function Scene() {
  const spectrum = useSetting<Spectrum>("spectrum");
  const windSetting = useSetting<number>("wind");
  const preset = SPECTRUMS[spectrum];
  const { tier } = useQuality();
  const camera = useThree((state) => state.camera);
  const fine = tier === "low" ? 0.68 : tier === "medium" ? 0.85 : 1;

  const [seed, setSeed] = useState(1);
  useSettingAction("pump", () => {
    anasujaSignal.pumpAt = performance.now();
  });
  useSettingAction("respin", () => {
    setSeed((s) => s + 1);
  });

  const web = useMemo(() => {
    const w = createOrbWeb(
      {
        spokes: 32,
        turns: 28,
        hubLift: 0.06,
        lopsided: 1.16,
        broken: 0.02,
        stabilimentum: true
      },
      seed * 19 + 7,
      fine
    );
    w.settle(110);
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

  useBed("wind", spectrum === "squall" ? 0.34 : 0.09);
  useBed("rain", spectrum === "squall" ? 0.38 : 0);
  useBed("crickets", spectrum === "golden" ? 0.14 : 0.04);
  useBed("shimmer", spectrum === "uv" ? 0.16 : 0);

  const pan = () => Math.random() * 1.6 - 0.8;
  useEvery(
    2,
    5,
    () =>
      sound.play("chirp", {
        gain: 0.14 + Math.random() * 0.1,
        pan: pan(),
        pitch: 0.9 + Math.random() * 0.35
      }),
    spectrum === "dawn"
  );
  useEvery(
    6,
    14,
    () =>
      sound.play("koel", {
        gain: 0.18,
        pan: pan(),
        pitch: 1.0 + Math.random() * 0.1
      }),
    spectrum === "golden"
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
      anasujaSignal.alarmNode = node;
      anasujaSignal.alarmAt = performance.now();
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
        gain: 0.35 + Math.min(0.5, p.drawn * 1.5),
        pitch: 0.82 + Math.min(1.2, p.drawn * 1.5),
        size: 0.78,
        pan: web.position[node * 3] * 0.4
      });
      anasujaSignal.alarmNode = node;
      anasujaSignal.alarmAt = performance.now();
    }
  });

  const silkAppearance = useMemo(
    () => ({
      silk: preset.silk,
      width: 0.0016,
      glint: preset.glint,
      stabilimentumColor: "#ffffff",
      uvColor: "#8ef4ff"
    }),
    [preset.silk, preset.glint]
  );

  const scratch = useMemo(() => new THREE.Vector3(), []);
  const storm = useRef({ next: 5, flash: 0, thunder: -1 });

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 1 / 20);
    const t = web.time;
    const gust = Math.max(0, Math.sin(t * 0.37) * Math.sin(t * 0.13 + 1)) * preset.gusts * 3;
    web.wind = windSetting * preset.wind * (1.6 + gust) * 4;
    web.step(delta, tier === "low" ? 6 : 10);

    for (const snap of web.snapped) {
      sound.play("snap", {
        gain: snap.kind === SilkKind.Spiral ? 0.4 : 0.7,
        pitch: snap.kind === SilkKind.Spiral ? 1.3 : 0.9,
        pan: snap.x * 0.4
      });
    }
    web.snapped.length = 0;

    if (spectrum === "squall") {
      for (let k = 0; k < 18 * delta; k++) {
        const idx = Math.floor(Math.random() * web.count);
        if (!web.pinned[idx]) web.previous[idx * 3 + 2] += 0.004 + Math.random() * 0.005;
      }
      const s = storm.current;
      s.next -= delta;
      if (s.next <= 0) {
        s.next = 8 + Math.random() * 11;
        s.flash = 1;
        s.thunder = 0.7 + Math.random() * 1.4;
      }
      s.flash = Math.max(0, s.flash - delta * 3.5);
      sky.flash.value = s.flash * (s.flash > 0.7 || (s.flash > 0.35 && s.flash < 0.5) ? 1 : 0.35);
      if (s.thunder > 0) {
        s.thunder -= delta;
        if (s.thunder <= 0) sound.play("thud", { gain: 0.9, pitch: 0.26, size: 1 });
      }
    } else {
      sky.flash.value = 0;
    }

    const hub = web.hub * 3;
    orbitPoint.current?.lerp(
      scratch.set(web.position[hub], web.position[hub + 1], web.position[hub + 2]),
      1 - Math.exp(-delta * 4)
    );
    focusDistance.value = Math.max(
      0.4,
      camera.position.distanceTo(orbitPoint.current ?? new THREE.Vector3())
    );
    focusBlur.value = 1.4;
  });

  const sun = useMemo(
    () => new THREE.Vector3(...preset.toLight).normalize().multiplyScalar(10),
    [preset.toLight]
  );

  return (
    <>
      <SkyBackdrop />
      <CanopyBokeh bokeh={preset.bokeh} toLight={preset.toLight} tier={tier} seed={23} />
      <OrbFrameBranches
        leafHex={preset.leaf}
        wet={spectrum === "squall"}
        fine={tier === "low" ? 0.5 : tier === "medium" ? 0.75 : 1}
      />
      <SilkThreads web={web} appearance={silkAppearance} />
      <WebDew
        web={web}
        dewDensity={spectrum === "squall" ? 36 : 24}
        dropSize={[0.006, 0.016]}
        raining={spectrum === "squall"}
        tier={tier}
        seed={seed}
      />
      <AnasujaSpider web={web} />
      <ForestAir kind={preset.air} tier={tier} />

      <directionalLight
        position={sun.toArray()}
        intensity={preset.lightPower * 1.35}
        color={preset.light}
      />
      <directionalLight position={[1.5, 2, 6]} intensity={1.3} color={preset.horizon} />
      <hemisphereLight color={preset.zenith} groundColor={preset.blots[1]} intensity={1.4} />
    </>
  );
}

const anasuja: DayDefinition = {
  camera: {
    position: [0.16, 0.05, 3.05],
    target: [0, 0, 0],
    fov: 38,
    phone: { position: [0, 0, 4.8], target: [0, 0, 0] }
  },
  hover: true,
  extents: { centre: [0, 0, 0], radius: 7 },
  look: { ...BASE_LOOK, exposure: 1.04, bloom: 0.42 },
  passes: { haze: false, depthOfField: { range: 3 } },
  settings: {
    spectrum: {
      type: "choice",
      label: "Spectrum & Weather",
      value: "dawn",
      options: (Object.keys(SPECTRUMS) as Spectrum[]).map((value) => ({
        value,
        label: SPECTRUMS[value].label,
        swatch: SPECTRUMS[value].swatch
      }))
    },
    wind: {
      type: "range",
      label: "Breeze",
      min: 0,
      max: 2,
      step: 0.01,
      value: 0.55
    },
    pump: { type: "action", label: "Startle (Web Pump)" },
    respin: { type: "action", label: "Spin a new web" }
  },
  phonePills: ["spectrum", "pump", "respin"],
  hint: "Pluck any thread to summon her, switch to UV Pollinator View, or tap the hub for her 9 Hz web-pump blur.",
  notes:
    "Four zig-zag aciniform silk ribbons sign an X across the orb hub, paired with her yellow-and-black pentagonal abdomen.",
  overview: [
    {
      title: "The Cruciform Signature",
      points: [
        "Named the Signature Spider across India, Argiope anasuja stitches four thick zig-zag bands of aciniform silk (stabilimenta) along the diagonals of her orb web while leaving a central window open at the hub. Resting head-down, she presses legs I+II and III+IV together in pairs so her eight legs extend straight along the four white ribbons.",
        "Field studies across peninsular India show a dual role for these ribbons: in near-ultraviolet light they blaze like floral nectar guides to lure foraging bees and flies, while in daylight they warn birds away from tearing through the web. When threatened at close range, she pumps the hub perpendicular to the web plane at ~9–10 Hz until her outline blurs."
      ]
    },
    {
      title: "Simulation & UV Shader",
      points: [
        "Each zig-zag arm of the stabilimentum is woven directly between adjacent PBD spokes, carrying tension, swaying in the Deccan breeze, and snapping if over-pulled. Dew beads act as refractive ball lenses that weigh down the spiral and shake loose during web-pumping.",
        "Switching into UV Pollinator View smoothly transitions the sky uniforms so background chlorophyll goes dark indigo while the aciniform silk ribbons, silvery carapace hairs, and dorsal abdominal bands fluoresce in pollinator-visible cyan-violet."
      ]
    }
  ],
  Scene
};

export default anasuja;
