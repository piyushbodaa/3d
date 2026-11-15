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
  normalLocal,
  normalMap,
  normalWorld,
  normalize,
  positionLocal,
  positionWorld,
  pow,
  smoothstep,
  texture,
  uv,
  vec2
} from "three/tsl";
import { leafGeometry, loadMossScans, mulberry32 } from "../shared/arachnid/math";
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
import { ChrysillaRig, boulderHeight, chrysillaSignal } from "./spider";

/* eslint-disable @typescript-eslint/no-explicit-any -- TSL's node types do not model every operator. */

type LightPreset = "sunbreak" | "shola" | "golden";

const LIGHTS: Record<
  LightPreset,
  SkyPreset & {
    label: string;
    swatch: string[];
    exposure: number;
    bloom: number;
    air: "motes" | "spores" | "pollen";
  }
> = {
  sunbreak: {
    label: "Wayanad Sunbreak",
    swatch: ["#2ce6ff", "#ff4719"],
    zenith: "#163b2a",
    horizon: "#6a9e52",
    light: "#fff0c4",
    lightPower: 2.8,
    toLight: [0.28, 0.58, -0.78],
    blots: ["#133820", "#2f6b2e", "#6d9636", "#0b2012"],
    bokeh: ["#fff3ba", "#b8f48e", "#9cf4ff"],
    exposure: 1.06,
    bloom: 0.42,
    air: "motes"
  },
  shola: {
    label: "Shola Stream Shade",
    swatch: ["#1464ff", "#25583a"],
    zenith: "#102829",
    horizon: "#3e6b5c",
    light: "#d4f2f8",
    lightPower: 2.2,
    toLight: [-0.2, 0.65, -0.75],
    blots: ["#0d2922", "#1f4d3b", "#396e52", "#071713"],
    bokeh: ["#c4f8f0", "#9ee6ff", "#dcf7c8"],
    exposure: 1.08,
    bloom: 0.46,
    air: "spores"
  },
  golden: {
    label: "Western Ghats Gold",
    swatch: ["#ff9824", "#466e26"],
    zenith: "#2c3d28",
    horizon: "#c8863e",
    light: "#ffd28e",
    lightPower: 3.0,
    toLight: [0.45, 0.35, -0.82],
    blots: ["#263a18", "#586e24", "#98742c", "#141f0d"],
    bokeh: ["#ffdfa0", "#ffeec8", "#d4ec90"],
    exposure: 1.04,
    bloom: 0.44,
    air: "pollen"
  }
};

const BASE_LOOK = {
  background: "#060b08",
  gi: 0.7,
  ao: 0.7,
  aoRadius: 0.18,
  vignette: 0.42,
  grain: 0.02,
  bloomThreshold: 0.82,
  haze: 0
};

function WayanadMossBoulder({ fine }: { fine: number }) {
  const scans = useMemo(() => loadMossScans(fine), [fine]);
  useDispose(scans.mossColour, scans.mossHeight, scans.stoneColour, scans.stoneNormal);

  const { rockGeo, leafGeo, leafMats, sporophyteGeo, sporophyteMats } = useMemo(() => {
    const random = mulberry32(63);
    const segs = Math.round(96 * fine);
    const geo = new THREE.PlaneGeometry(3.2, 2.7, segs, segs);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.getAttribute("position");
    const mossMask = new Float32Array(pos.count);

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      // Taper outer skirt down smoothly
      const edge = Math.max(0, Math.hypot(x / 1.5, z / 1.25) - 0.85);
      const y = boulderHeight(x, z) - edge * edge * 0.9;
      pos.setY(i, y);
      const cushion =
        0.55 + 0.45 * Math.sin(x * 3.4 + 0.4) * Math.cos(z * 3.8 - 0.2) - edge * 0.6;
      mossMask[i] = THREE.MathUtils.clamp(cushion, 0, 1);
    }
    geo.setAttribute("aMoss", new THREE.BufferAttribute(mossMask, 1));
    geo.computeVertexNormals();

    // Lush rainforest leaves around boulder perimeter
    const lGeo = leafGeometry(0.12, 0.22);
    const lMats: THREE.Matrix4[] = [];
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + random() * 0.25;
      const rad = 1.02 + random() * 0.45;
      const lx = Math.cos(a) * rad * 1.12;
      const lz = Math.sin(a) * rad * 0.92;
      const ly = boulderHeight(lx, lz) - 0.02;
      const q = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(-0.2 + (random() - 0.5) * 0.35, -a + Math.PI, (random() - 0.5) * 0.3)
      );
      const sc = 0.28 + random() * 0.22;
      lMats.push(new THREE.Matrix4().compose(new THREE.Vector3(lx, ly, lz), q, new THREE.Vector3(sc, sc, sc)));
    }

    // Tiny emerald moss sporophyte stalks catching the rim light across the boulder!
    const spGeo = new THREE.CylinderGeometry(0.0012, 0.0022, 0.045, 5).translate(0, 0.022, 0);
    const spMats: THREE.Matrix4[] = [];
    const spCount = Math.round(240 * fine);
    for (let i = 0; i < spCount; i++) {
      const sx = (random() - 0.5) * 2.1;
      const sz = (random() - 0.5) * 1.7;
      if (Math.hypot(sx / 1.15, sz / 0.95) > 1) continue;
      const sy = boulderHeight(sx, sz);
      const q = new THREE.Quaternion().setFromEuler(
        new THREE.Euler((random() - 0.5) * 0.35, random() * Math.PI * 2, (random() - 0.5) * 0.35)
      );
      const sc = 0.65 + random() * 0.8;
      spMats.push(new THREE.Matrix4().compose(new THREE.Vector3(sx, sy, sz), q, new THREE.Vector3(sc, sc, sc)));
    }

    return {
      rockGeo: geo,
      leafGeo: lGeo,
      leafMats: lMats,
      sporophyteGeo: spGeo,
      sporophyteMats: spMats
    };
  }, [fine]);

  const { rockMesh, leafMesh, sporophyteMesh, materials } = useMemo(() => {
    const rockMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.82 });
    const tiledUv = uv().mul(4.5) as any;
    const mossH = texture(scans.mossHeight, tiledUv).r as any;
    rockMat.positionNode = positionLocal.add(normalLocal.mul(mossH.sub(0.45).mul(0.022))) as any;
    rockMat.normalNode = normalMap(texture(scans.stoneNormal, tiledUv), vec2(1.6, 1.6)) as any;

    const stoneRgb = texture(scans.stoneColour, tiledUv).rgb.mul(0.85) as any;
    const mossRgb = texture(scans.mossColour, tiledUv).rgb.mul(color("#92d66c")) as any;
    const upFace = smoothstep(0.45, 0.88, normalWorld.y) as any;
    const blended = mix(stoneRgb, mossRgb, upFace.mul(0.88)) as any;
    rockMat.colorNode = blended;
    rockMat.emissiveNode = Fn(() => {
      const V = normalize(cameraPosition.sub(positionWorld)) as any;
      const rim = pow(dot(normalize(normalWorld), V).abs().oneMinus(), 3) as any;
      return color("#84d94e").mul(rim).mul(upFace).mul(sky.power).mul(0.08);
    })() as any;

    const leafMat = new THREE.MeshStandardNodeMaterial({
      side: THREE.DoubleSide,
      roughness: 0.36
    });
    leafMat.alphaTest = 0.5;
    const lx = uv().x as any;
    const ly = uv().y.sub(0.5).mul(2) as any;
    const half = pow(lx.mul(Math.PI).sin().max(0), 0.72).mul(0.92) as any;
    leafMat.opacityNode = smoothstep(0.02, -0.02, ly.abs().sub(half)) as any;
    const leafCol = mix(color("#286628"), color("#5aa032"), lx) as any;
    leafMat.colorNode = leafCol;
    leafMat.emissiveNode = Fn(() => {
      const V = normalize(cameraPosition.sub(positionWorld)) as any;
      const through = pow(max(dot(V, sky.toLight.negate()), 0), 3) as any;
      return leafCol.mul(sky.light).mul(sky.power).mul(through.mul(0.42).add(0.03));
    })() as any;

    const spMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.45 });
    spMat.colorNode = mix(color("#4d8c2a"), color("#d8f06a"), smoothstep(0, 0.045, positionLocal.y)) as any;
    spMat.emissiveNode = color("#a6e246").mul(0.14) as any;

    const rMesh = new THREE.Mesh(rockGeo, rockMat);
    const lMesh = new THREE.InstancedMesh(leafGeo, leafMat, leafMats.length);
    leafMats.forEach((m, i) => lMesh.setMatrixAt(i, m));
    lMesh.computeBoundingSphere();

    const sMesh = new THREE.InstancedMesh(sporophyteGeo, spMat, Math.max(1, sporophyteMats.length));
    sporophyteMats.forEach((m, i) => sMesh.setMatrixAt(i, m));
    sMesh.count = sporophyteMats.length;
    sMesh.computeBoundingSphere();

    return {
      rockMesh: rMesh,
      leafMesh: lMesh,
      sporophyteMesh: sMesh,
      materials: [rockMat, leafMat, spMat]
    };
  }, [rockGeo, leafGeo, leafMats, sporophyteGeo, sporophyteMats, scans]);

  useDispose(rockGeo, leafGeo, sporophyteGeo, ...materials);

  return (
    <>
      <primitive object={rockMesh} />
      <primitive object={leafMesh} />
      <primitive object={sporophyteMesh} />
    </>
  );
}

// Interactive 3D Hovering Forest Midge Lure: drag anywhere above the moss to steer Chrysilla's turret eyes & pounce!
function HoveringMidge({ visible }: { visible: boolean }) {
  const { group, leftWing, rightWing, materials, geometries } = useMemo(() => {
    const grp = new THREE.Group();
    const bodyMat = new THREE.MeshStandardNodeMaterial({
      color: "#2c2218",
      roughness: 0.35,
      emissive: "#ff9e38",
      emissiveIntensity: 0.35
    });
    const wingMat = new THREE.MeshStandardNodeMaterial({
      color: "#dff6ff",
      transparent: true,
      opacity: 0.55,
      roughness: 0.1,
      side: THREE.DoubleSide,
      emissive: "#8ee6ff",
      emissiveIntensity: 0.35
    });
    const haloMat = new THREE.MeshBasicNodeMaterial({
      color: "#ffe494",
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });

    const bGeo = new THREE.SphereGeometry(0.016, 12, 10);
    bGeo.scale(0.8, 0.8, 1.9);
    const wGeo = new THREE.PlaneGeometry(0.036, 0.016);
    wGeo.translate(0.018, 0, 0);
    const hGeo = new THREE.SphereGeometry(0.065, 14, 12);

    grp.add(new THREE.Mesh(bGeo, bodyMat));
    grp.add(new THREE.Mesh(hGeo, haloMat));
    const lw = new THREE.Mesh(wGeo, wingMat);
    lw.position.set(0.004, 0.008, 0);
    const rw = new THREE.Mesh(wGeo, wingMat);
    rw.position.set(-0.004, 0.008, 0);
    rw.rotation.y = Math.PI;
    grp.add(lw, rw);

    return {
      group: grp,
      leftWing: lw,
      rightWing: rw,
      materials: [bodyMat, wingMat, haloMat],
      geometries: [bGeo, wGeo, hGeo]
    };
  }, []);

  useDispose(...materials, ...geometries);

  const hitSphere = useMemo(() => new THREE.Sphere(new THREE.Vector3(), 0.16), []);
  const buzzTimer = useRef(0);

  useGrabbable({
    pick(ray) {
      if (!visible) return null;
      hitSphere.center.copy(chrysillaSignal.lurePos);
      const pt = new THREE.Vector3();
      if (!ray.intersectSphere(hitSphere, pt)) return null;
      return { distance: ray.origin.distanceTo(pt), point: pt };
    },
    grab(point) {
      chrysillaSignal.lureHeld = true;
      chrysillaSignal.lurePos.copy(point);
      sound.play("buzz", { gain: 0.45, pitch: 1.05 });
    },
    drag(point) {
      const clampedX = THREE.MathUtils.clamp(point.x, -0.95, 0.95);
      const clampedZ = THREE.MathUtils.clamp(point.z, -0.8, 0.8);
      const minY = boulderHeight(clampedX, clampedZ) + 0.07;
      chrysillaSignal.lurePos.set(clampedX, THREE.MathUtils.clamp(point.y, minY, 0.72), clampedZ);
      const now = performance.now();
      if (now - buzzTimer.current > 190) {
        buzzTimer.current = now;
        sound.play("buzz", { gain: 0.28, pitch: 0.98 + Math.random() * 0.14, pan: clampedX * 0.4 });
      }
    },
    release() {
      chrysillaSignal.lureHeld = false;
    }
  });

  useFrame(({ clock }) => {
    group.visible = visible;
    if (!visible) return;
    const t = clock.getElapsedTime();
    if (!chrysillaSignal.lureHeld) {
      // Natural hovering figure-eight drift over the moss cushions!
      const tx = Math.sin(t * 0.62) * 0.48 + Math.cos(t * 1.15) * 0.12;
      const tz = Math.cos(t * 0.51) * 0.36;
      const ty = boulderHeight(tx, tz) + 0.17 + Math.sin(t * 2.1) * 0.05;
      chrysillaSignal.lurePos.lerp(new THREE.Vector3(tx, ty, tz), 0.035);
    }
    group.position.copy(chrysillaSignal.lurePos);
    group.rotation.y = Math.sin(t * 1.7) * 0.6;
    const flap = Math.sin(t * 58) * 0.65;
    leftWing.rotation.z = flap;
    rightWing.rotation.z = -flap;
  });

  return <primitive object={group} />;
}

function Scene() {
  const courtship = useSetting<boolean>("courtship");
  const lightMode = useSetting<LightPreset>("light");
  const preset = LIGHTS[lightMode];
  const { tier } = useQuality();
  const camera = useThree((state) => state.camera);
  const fine = tier === "low" ? 0.65 : tier === "medium" ? 0.85 : 1;

  useSettingAction("pounce", () => {
    // Drop the midge low in front of him so he launches immediately!
    chrysillaSignal.lurePos.set(
      (Math.random() - 0.5) * 0.55,
      boulderHeight(0, 0) + 0.12,
      (Math.random() - 0.5) * 0.45
    );
    chrysillaSignal.jumpNowAt = performance.now();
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

  // Wayanad sanctuary soundscape: shola stream, canopy breeze, bush-frog droplets, and rainforest birds
  useBed("river", 0.12);
  useBed("wind", 0.07);
  useBed("tanpura", courtship ? 0.09 : 0.04);
  useEvery(
    3,
    7,
    () =>
      sound.play("chirp", {
        gain: 0.13,
        pan: Math.random() * 1.4 - 0.7,
        pitch: 1.05 + Math.random() * 0.35
      }),
    true
  );
  useEvery(
    6,
    14,
    () =>
      sound.play("frog", {
        gain: 0.16,
        pan: Math.random() * 1.4 - 0.7,
        pitch: 0.95 + Math.random() * 0.2
      }),
    lightMode === "shola"
  );

  useFrame(() => {
    focusDistance.value = Math.max(
      0.4,
      camera.position.distanceTo(orbitPoint.current ?? new THREE.Vector3(0, 0.15, 0))
    );
    focusBlur.value = 1.3;
  });

  const sun = useMemo(
    () => new THREE.Vector3(...preset.toLight).normalize().multiplyScalar(8),
    [preset.toLight]
  );

  return (
    <>
      <SkyBackdrop />
      <CanopyBokeh bokeh={preset.bokeh} toLight={preset.toLight} tier={tier} seed={39} />
      <WayanadMossBoulder fine={fine} />
      <ChrysillaRig courtship={courtship} />
      <HoveringMidge visible={!courtship} />
      <ForestAir kind={preset.air} tier={tier} boxMin={[-2.4, -0.5, -2.2]} boxSize={[4.8, 3.6, 4.4]} />

      <directionalLight
        position={sun.toArray()}
        intensity={preset.lightPower * 1.35}
        color={preset.light}
      />
      <directionalLight position={[-2, 3, 4]} intensity={1.4} color={preset.horizon} />
      <hemisphereLight color={preset.zenith} groundColor="#203819" intensity={1.35} />
    </>
  );
}

const chrysilla: DayDefinition = {
  camera: {
    position: [0.08, 0.78, 1.82],
    target: [0, 0.22, 0],
    fov: 35,
    phone: { position: [0.05, 1.05, 2.55], target: [0, 0.2, 0] }
  },
  hover: true,
  extents: { centre: [0, 0.2, 0], radius: 4.8, floor: -0.2 },
  look: { ...BASE_LOOK, exposure: 1.06, bloom: 0.42 },
  passes: { haze: false, depthOfField: { range: 2.2 } },
  settings: {
    courtship: {
      type: "toggle",
      label: "Behaviour",
      value: false,
      sides: ["Hunt Midge", "Courtship"]
    },
    light: {
      type: "choice",
      label: "Canopy Light",
      value: "sunbreak",
      options: (Object.keys(LIGHTS) as LightPreset[]).map((value) => ({
        value,
        label: LIGHTS[value].label,
        swatch: LIGHTS[value].swatch
      }))
    },
    pounce: {
      type: "action",
      label: "Trigger Leap",
      when: { setting: "courtship", is: false }
    }
  },
  phonePills: ["courtship", "pounce", "light"],
  hint: "Grab and drag the glowing midge in 3D space to steer his binocular eyes and silk-tethered pounce—or switch to Courtship.",
  notes:
    "Feared extinct for 150 years after 1879 until rediscovered alive in Wayanad Wildlife Sanctuary, Kerala, in 2018.",
  overview: [
    {
      title: "Rediscovered Jewel of Wayanad",
      points: [
        "Described in 1879 by O. Pickard-Cambridge and unseen for nearly a century and a half, Chrysilla volupe was rediscovered in 2018 by Indian researchers at Puthiyidom in Kerala's Wayanad Wildlife Sanctuary, simultaneously solving the mystery of its bronzed female with metallic turquoise 'eyebrow' scales.",
        "Like all jumping spiders (Salticidae), his pair of giant Anterior Median Eyes act as telephoto lenses with movable retinas, giving acute colour and depth perception, while lateral eyes provide 360° motion detection. Before leaping via sudden hydraulic hemolymph extension in legs III and IV, he anchors a silk dragline to the moss."
      ]
    },
    {
      title: "Interactive Turret Tracking & Semaphore",
      points: [
        "The male's vermilion-and-turquoise prosoma is rigged as an independent 2-axis turret that locks onto the grabbable 3D hovering midge, stalking into range before crouching and launching along a parabolic arc with a live silk dragline.",
        "Switching to Courtship introduces the female on the opposite moss cushion while the male performs authentic Salticid semaphore: raising his metallic indigo forelegs I at 45°, vibrating iridescent turquoise pedipalps, tilting his copper-violet abdomen sideways, and zig-zagging across the boulder."
      ]
    }
  ],
  Scene
};

export default chrysilla;
