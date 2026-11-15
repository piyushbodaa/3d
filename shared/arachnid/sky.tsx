"use client";

import { useFrame } from "@react-three/fiber";
import { useMemo } from "react";
import * as THREE from "three/webgpu";
import {
  Fn,
  attribute,
  cameraPosition,
  color,
  cross,
  dot,
  max,
  mix,
  mod,
  mx_fractal_noise_float,
  normalize,
  positionGeometry,
  positionWorld,
  pow,
  sin,
  smoothstep,
  time,
  uniform,
  vec3,
  vec4
} from "three/tsl";
import { useDispose } from "../engine/dispose";
import type { QualityTier } from "../engine/types";
import { mulberry32 } from "./math";

/* eslint-disable @typescript-eslint/no-explicit-any -- TSL's node types do not model every operator. */

export type AirKind = "motes" | "pollen" | "fireflies" | "rain" | "spores";

export type SkyPreset = {
  zenith: string;
  horizon: string;
  light: string;
  lightPower: number;
  toLight: [number, number, number];
  blots: [string, string, string, string];
  bokeh: string[];
  uvMode?: number;
};

// Shared TSL lighting & background dome uniforms for the active chapter.
export const sky = {
  zenith: uniform(new THREE.Color("#1f3328")),
  horizon: uniform(new THREE.Color("#8a9e68")),
  light: uniform(new THREE.Color("#ffe5b4")),
  power: uniform(2.4),
  toLight: uniform(new THREE.Vector3(0.3, 0.35, -1).normalize()),
  blots: [0, 1, 2, 3].map(() => uniform(new THREE.Color("#1b331d"))),
  flash: uniform(0),
  uvMode: uniform(0)
};

const wanted = {
  zenith: new THREE.Color(),
  horizon: new THREE.Color(),
  light: new THREE.Color(),
  power: 2.4,
  toLight: new THREE.Vector3(0.3, 0.35, -1).normalize(),
  blots: [0, 1, 2, 3].map(() => new THREE.Color()),
  uvMode: 0
};

export function aimSky(preset: SkyPreset, immediate = false) {
  wanted.zenith.set(preset.zenith);
  wanted.horizon.set(preset.horizon);
  wanted.light.set(preset.light);
  wanted.power = preset.lightPower;
  wanted.toLight.set(...preset.toLight).normalize();
  preset.blots.forEach((c, i) => wanted.blots[i].set(c));
  wanted.uvMode = preset.uvMode ?? 0;
  if (immediate) easeSky(1);
}

export function easeSky(k: number) {
  sky.zenith.value.lerp(wanted.zenith, k);
  sky.horizon.value.lerp(wanted.horizon, k);
  sky.light.value.lerp(wanted.light, k);
  sky.power.value += (wanted.power - sky.power.value) * k;
  sky.toLight.value.lerp(wanted.toLight, k).normalize();
  sky.blots.forEach((b, i) => b.value.lerp(wanted.blots[i], k));
  sky.uvMode.value += (wanted.uvMode - sky.uvMode.value) * k;
}

export function useSkyEase(rate = 2.6) {
  useFrame((_, delta) => easeSky(1 - Math.exp(-Math.min(delta, 0.1) * rate)));
}

// Out-of-focus Indian forest canopy dome sampled by the backdrop, dew lenses, and iridescent chitin.
export const environment = Fn(([direction]: [any]) => {
  const d = normalize(direction) as any;
  const up = smoothstep(-0.25, 0.85, d.y) as any;
  let rgb: any = mix(sky.horizon, sky.zenith, up).mul(0.56);
  const toward = max(dot(d, sky.toLight), 0) as any;
  rgb = rgb.add(
    sky.light.mul(
      pow(toward, 14)
        .mul(0.32)
        .add(pow(toward, 85).mul(1.15))
        .add(pow(toward, 1100).mul(7.5))
        .mul(sky.power)
    )
  );
  const n1 = mx_fractal_noise_float(d.mul(2.3), 3, 2, 0.5) as any;
  const n2 = mx_fractal_noise_float(d.mul(3.2).add(vec3(6.4, 2.7, 4.1)), 3, 2, 0.5) as any;
  const low = smoothstep(0.52, -0.42, d.y) as any;
  const cover = smoothstep(-0.12, 0.3, n1.add(low.mul(0.46))) as any;
  const foliage = mix(
    mix(sky.blots[0], sky.blots[1], smoothstep(-0.2, 0.3, n2)),
    mix(sky.blots[2], sky.blots[3], smoothstep(-0.1, 0.4, n2)),
    low
  ) as any;
  const through = pow(toward, 4).mul(sky.power).mul(0.45).add(0.3) as any;
  rgb = mix(rgb, foliage.mul(through), cover.mul(0.92));
  return rgb.add(vec3(1, 1, 1).mul(sky.flash.mul(0.8)));
});

export function SkyBackdrop({ radius = 40 }: { radius?: number }) {
  const { mesh, material } = useMemo(() => {
    const mat = new THREE.MeshBasicNodeMaterial({
      side: THREE.BackSide,
      depthWrite: true
    });
    mat.colorNode = environment(normalize(positionWorld)) as any;
    mat.fog = false;
    const m = new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 24), mat);
    m.frustumCulled = false;
    return { mesh: m, material: mat };
  }, [radius]);
  useDispose(mesh.geometry, material);
  return <primitive object={mesh} />;
}

export function CanopyBokeh({
  bokeh,
  toLight,
  tier,
  seed = 77,
  spreadScale = 1
}: {
  bokeh: string[];
  toLight: [number, number, number];
  tier: QualityTier;
  seed?: number;
  spreadScale?: number;
}) {
  const count = tier === "low" ? 38 : 88;
  const key = bokeh.join("|") + `:${toLight.join(",")}`;
  const { mesh, material } = useMemo(() => {
    const random = mulberry32(seed);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)
    );
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    const at: number[] = [];
    const tint: number[] = [];
    for (let i = 0; i < count; i++) {
      const sp = random();
      at.push(
        ((random() - 0.5) * 20 + toLight[0] * 6 * sp) * spreadScale,
        ((random() - 0.4) * 12 + toLight[1] * 5 * sp) * spreadScale,
        (-6 - random() * 15) * spreadScale,
        (0.16 + random() ** 2 * 0.75) * spreadScale
      );
      tint.push(random() * bokeh.length, random() * 100, 0.4 + random() * 0.6, 0);
    }
    geometry.setAttribute("aAt", new THREE.InstancedBufferAttribute(new Float32Array(at), 4));
    geometry.setAttribute("aTint", new THREE.InstancedBufferAttribute(new Float32Array(tint), 4));
    geometry.instanceCount = count;
    const mat = new THREE.MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    const placed = attribute("aAt", "vec4") as any;
    const t = attribute("aTint", "vec4") as any;
    const centre = placed.xyz as any;
    const toEye = normalize(cameraPosition.sub(centre)) as any;
    const right = normalize(vec3(toEye.z, 0, toEye.x.negate())) as any;
    const upward = normalize(toEye.cross(right).negate()) as any;
    mat.positionNode = centre
      .add(right.mul(positionGeometry.x.mul(placed.w)))
      .add(upward.mul(positionGeometry.y.mul(placed.w))) as any;
    const colours = bokeh.map((c) => color(c));
    const pickTint = (k: any) =>
      colours.reduce(
        (acc: any, c: any, idx: number) =>
          idx === 0 ? c : mix(acc, c, k.greaterThan(idx).select(1, 0)),
        colours[0]
      );
    mat.colorNode = Fn(() => {
      const r = positionGeometry.xy.length() as any;
      const disc = smoothstep(1, 0.93, r) as any;
      const rim = smoothstep(0.7, 0.97, r).mul(disc).mul(0.6) as any;
      const twinkle = sin(time.mul(0.7).add(t.y)).mul(0.25).add(0.75) as any;
      const toward = max(dot(normalize(centre), sky.toLight), 0) as any;
      const bright = t.z
        .mul(twinkle)
        .mul(pow(toward, 2).mul(0.8).add(0.2))
        .mul(sky.power)
        .mul(0.32) as any;
      return vec4(pickTint(t.x).mul(disc.mul(0.55).add(rim)).mul(bright), 1);
    })() as any;
    const m = new THREE.Mesh(geometry, mat);
    m.frustumCulled = false;
    m.renderOrder = -1;
    return { mesh: m, material: mat };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, count, seed, spreadScale]);
  useDispose(mesh.geometry, material);
  return <primitive object={mesh} />;
}

export function ForestAir({
  kind,
  tier,
  boxMin = [-3.2, -3, -3],
  boxSize = [6.4, 6, 5.5],
  density = 1
}: {
  kind: AirKind;
  tier: QualityTier;
  boxMin?: [number, number, number];
  boxSize?: [number, number, number];
  density?: number;
}) {
  const full = { motes: 680, pollen: 520, fireflies: 150, rain: 2200, spores: 440 }[kind];
  const count = Math.max(
    16,
    Math.round(full * density * (tier === "low" ? 0.4 : tier === "medium" ? 0.7 : 1))
  );
  const boxKey = `${boxMin.join(",")}|${boxSize.join(",")}`;
  const { mesh, material } = useMemo(() => {
    const random = mulberry32(19);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)
    );
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    const start: number[] = [];
    const drift: number[] = [];
    for (let i = 0; i < count; i++) {
      start.push(
        boxMin[0] + random() * boxSize[0],
        boxMin[1] + random() * boxSize[1],
        boxMin[2] + random() * boxSize[2],
        random() * 100
      );
      const fall =
        kind === "rain"
          ? -(5.2 + random() * 2.2)
          : kind === "spores"
            ? 0.02 + random() * 0.04
            : (random() - 0.5) * 0.05;
      const sideways = kind === "rain" ? 0.85 : (random() - 0.5) * 0.08;
      drift.push(sideways, fall, (random() - 0.5) * 0.05, 0.5 + random());
    }
    geometry.setAttribute("aStart", new THREE.InstancedBufferAttribute(new Float32Array(start), 4));
    geometry.setAttribute("aDrift", new THREE.InstancedBufferAttribute(new Float32Array(drift), 4));
    geometry.instanceCount = count;

    const mat = new THREE.MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    const s = attribute("aStart", "vec4") as any;
    const v = attribute("aDrift", "vec4") as any;
    const seed = s.w as any;
    const wander = (
      kind === "fireflies"
        ? vec3(
            sin(time.mul(0.31).add(seed)).mul(0.36),
            sin(time.mul(0.23).add(seed.mul(1.7))).mul(0.26),
            sin(time.mul(0.19).add(seed.mul(2.3))).mul(0.32)
          )
        : kind === "rain"
          ? vec3(0, 0, 0)
          : vec3(
              sin(time.mul(0.22).add(seed)).mul(0.15),
              sin(time.mul(0.17).add(seed.mul(1.3))).mul(0.12),
              0
            )
    ) as any;
    const moved = s.xyz.add(v.xyz.mul(time)).add(wander) as any;
    const minV = vec3(...boxMin) as any;
    const spanV = vec3(...boxSize) as any;
    const centre = mod(moved.sub(minV), spanV).add(minV) as any;
    const toEye = normalize(cameraPosition.sub(centre)) as any;
    const radius = {
      motes: 0.005,
      pollen: 0.0075,
      fireflies: 0.015,
      rain: 0.0023,
      spores: 0.0065
    }[kind] as number;
    let place: any;
    if (kind === "rain") {
      const along = normalize(v.xyz) as any;
      const side = normalize(cross(along, toEye)) as any;
      place = centre
        .add(side.mul(positionGeometry.x.mul(radius)))
        .add(along.mul(positionGeometry.y.mul(0.095)));
    } else {
      const right = normalize(cross(vec3(0, 1, 0), toEye)) as any;
      const upward = cross(toEye, right) as any;
      const r = v.w.mul(radius) as any;
      place = centre
        .add(right.mul(positionGeometry.x.mul(r)))
        .add(upward.mul(positionGeometry.y.mul(r)));
    }
    mat.positionNode = place;
    const tint = color(
      kind === "fireflies"
        ? "#dcff68"
        : kind === "pollen"
          ? "#fff2ad"
          : kind === "rain"
            ? "#dde8ec"
            : kind === "spores"
              ? "#cbead2"
              : "#fff0d0"
    ) as any;
    mat.colorNode = Fn(() => {
      const r = positionGeometry.xy.length() as any;
      const soft =
        kind === "rain"
          ? smoothstep(1, 0, positionGeometry.x.abs()).mul(
              smoothstep(1, 0.3, positionGeometry.y.abs())
            )
          : smoothstep(1, 0.1, r);
      const toward = max(dot(toEye.negate(), sky.toLight), 0) as any;
      const lit =
        kind === "fireflies"
          ? sin(time.mul(1.4).add(seed.mul(3)))
              .mul(0.5)
              .add(0.5)
              .pow(3)
              .mul(3.2)
          : kind === "rain"
            ? sky.power.mul(0.13).add(sky.flash.mul(1.5))
            : pow(toward, 4).mul(1.5).add(0.06).mul(sky.power);
      return vec4(tint.mul(soft).mul(lit), 1);
    })() as any;
    const m = new THREE.Mesh(geometry, mat);
    m.frustumCulled = false;
    m.renderOrder = 3;
    return { mesh: m, material: mat };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, count, boxKey]);
  useDispose(mesh.geometry, material);
  return <primitive object={mesh} />;
}
