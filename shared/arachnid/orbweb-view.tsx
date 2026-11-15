"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three/webgpu";
import {
  Fn,
  attribute,
  cameraPosition,
  color,
  cos,
  dot,
  length,
  max,
  mix,
  normalWorld,
  normalize,
  positionGeometry,
  positionWorld,
  pow,
  reflect,
  smoothstep,
  uniform,
  varying,
  vec3,
  vec4
} from "three/tsl";
import { useDispose } from "../engine/dispose";
import { sound } from "../engine/sound";
import type { QualityTier } from "../engine/types";
import { mulberry32 } from "./math";
import { SilkKind, type SilkWeb } from "./orbweb";
import { environment, sky } from "./sky";

/* eslint-disable @typescript-eslint/no-explicit-any -- TSL's node types do not model every operator. */

export type SilkAppearance = {
  silk: string;
  width: number;
  glint: number;
  stabilimentumColor?: string;
  uvColor?: string;
};

export function SilkThreads({
  web,
  appearance,
  active = true,
  reveal = 1
}: {
  web: SilkWeb;
  appearance: SilkAppearance;
  active?: boolean;
  reveal?: number;
}) {
  const size = useThree((state) => state.size);
  const camera = useThree((state) => state.camera) as THREE.PerspectiveCamera;
  const appearanceKey = `${appearance.silk}|${appearance.width}|${appearance.glint}|${appearance.stabilimentumColor ?? ""}|${appearance.uvColor ?? ""}`;

  const { mesh, material, from, to, pixel, eye, facing, revealUniform } = useMemo(() => {
    const count = web.segments.length;
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3)
    );
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    const fromAttr = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
    const toAttr = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
    fromAttr.setUsage(THREE.DynamicDrawUsage);
    toAttr.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute("aFrom", fromAttr);
    geometry.setAttribute("aTo", toAttr);

    // aFrom.w = relative thread thickness; aTo.w = packed (order + kindFlag)
    web.segments.forEach((s, i) => {
      const fArr = fromAttr.array as Float32Array;
      const tArr = toAttr.array as Float32Array;
      fArr[i * 4 + 3] =
        s.kind === SilkKind.Stabilimentum
          ? 5.2
          : s.kind === SilkKind.Frame
            ? 1.65
            : s.kind === SilkKind.Spoke
              ? 1.18
              : s.kind === SilkKind.Hub
                ? 1.05
                : 0.82;
      // Encode stabilimentum flag as +2.0 so fragment shader can shade dense aciniform white/UV silk!
      tArr[i * 4 + 3] = s.order + (s.kind === SilkKind.Stabilimentum ? 2.0 : 0.0);
    });
    geometry.instanceCount = count;

    const pixelU = uniform(0.001);
    const eyeU = uniform(new THREE.Vector3());
    const facingU = uniform(new THREE.Vector3(0, 0, -1));
    const widthU = uniform(appearance.width);
    const revealU = uniform(1);
    const silkCol = color(appearance.silk);
    const stabCol = color(appearance.stabilimentumColor ?? "#ffffff");
    const uvCol = color(appearance.uvColor ?? "#8ad8ff");
    const glintU = uniform(appearance.glint);

    const mat = new THREE.MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });

    // Separate node trees for positionNode and varyings (TSL varying reuse rule).
    const strip = () => {
      const start = attribute("aFrom", "vec4") as any;
      const end = attribute("aTo", "vec4") as any;
      const a = start.xyz as any;
      const b = end.xyz as any;
      const along = normalize(b.sub(a).add(vec3(1e-7, 0, 0))) as any;
      const centre = a.add(b.sub(a).mul(positionGeometry.x)) as any;
      const wanted = widthU.mul(start.w) as any;
      const drawn = max(wanted, length(eyeU.sub(centre)).mul(pixelU).mul(1.1)) as any;
      const f = facingU as any;
      const side = normalize(
        vec3(
          along.y.mul(f.z).sub(along.z.mul(f.y)),
          along.z.mul(f.x).sub(along.x.mul(f.z)),
          along.x.mul(f.y).sub(along.y.mul(f.x))
        )
      ) as any;
      return { along, centre, side, wanted, drawn, meta: end.w };
    };

    const placed = strip();
    mat.positionNode = placed.centre.add(
      placed.side.mul(positionGeometry.y.mul(placed.drawn).mul(0.5))
    ) as any;

    const passed = strip();
    const tangent = varying(passed.along) as any;
    const coverage = varying(passed.wanted.div(passed.drawn)) as any;
    const edge = varying(positionGeometry.y.mul(1)) as any;
    const metaV = varying(passed.meta) as any;

    mat.colorNode = Fn(() => {
      const isStab = smoothstep(1.5, 1.8, metaV) as any;
      const orderVal = metaV.sub(isStab.mul(2.0)) as any;
      const visibleFade = smoothstep(orderVal.sub(0.03), orderVal.add(0.04), revealU)
        .oneMinus()
        .oneMinus() as any;
      // Wait: smoothstep(a, b, x) = 0 when x < a (reveal < order), 1 when x > b (reveal > order)!
      const spun = smoothstep(orderVal.sub(0.02), orderVal.add(0.03), revealU) as any;

      const T = normalize(tangent) as any;
      const V = normalize(eyeU.sub(positionWorld)) as any;
      const L = sky.toLight as any;
      const sunward = normalize(L.sub(V.mul(dot(L, V)))) as any;
      const th = dot(T, sunward) as any;
      const square = th.mul(th).oneMinus().max(0) as any;
      const into = max(dot(V.negate(), L), 0) as any;
      const near = pow(into, 3).mul(0.8).add(0.14) as any;
      const sharp = pow(square, 560).mul(near) as any;
      const rainbow = vec3(
        cos(th.mul(60)),
        cos(th.mul(60).sub(2.094)),
        cos(th.mul(60).sub(4.189))
      )
        .mul(0.5)
        .add(0.5) as any;
      const soft = pow(square, 8).mul(0.13).add(0.055).mul(near.add(0.32)) as any;
      const front = pow(dot(T, normalize(L.add(V))).abs().oneMinus(), 6).mul(0.09) as any;

      const baseSilk = mix(silkCol, stabCol, isStab) as any;
      const uvGlow = mix(baseSilk, uvCol, sky.uvMode.mul(isStab.mul(0.85).add(0.15))) as any;
      const stabBoost = isStab.mul(0.38).add(sky.uvMode.mul(isStab).mul(0.85)) as any;

      const lit = uvGlow
        .mul(soft.add(front).add(stabBoost))
        .add(rainbow.mul(sharp).mul(glintU).mul(1.55))
        .add(uvGlow.mul(sharp).mul(0.5)) as any;
      const round = edge.abs().oneMinus().max(0).sqrt() as any;

      return vec4(
        lit
          .mul(sky.light)
          .mul(sky.power)
          .mul(0.92)
          .mul(coverage)
          .mul(round)
          .add(vec3(1, 1, 1).mul(sky.flash.mul(coverage).mul(0.6)))
          .mul(spun)
          .mul(visibleFade.mul(0).add(1)),
        1
      );
    })() as any;

    const m = new THREE.Mesh(geometry, mat);
    m.frustumCulled = false;
    m.renderOrder = 2;
    return {
      mesh: m,
      material: mat,
      from: fromAttr,
      to: toAttr,
      pixel: pixelU,
      eye: eyeU,
      facing: facingU,
      revealUniform: revealU
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [web, appearanceKey]);

  useDispose(mesh.geometry, material);

  useFrame(() => {
    if (!active) return;
    revealUniform.value = reveal;
    eye.value.copy(camera.position);
    camera.getWorldDirection(facing.value);
    pixel.value =
      (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / Math.max(1, size.height);
    const p = web.position;
    const f = from.array as Float32Array;
    const t = to.array as Float32Array;
    web.segments.forEach((s, i) => {
      const k = i * 4;
      const end = s.alive ? s.b : s.a;
      f[k] = p[s.a * 3];
      f[k + 1] = p[s.a * 3 + 1];
      f[k + 2] = p[s.a * 3 + 2];
      t[k] = p[end * 3];
      t[k + 1] = p[end * 3 + 1];
      t[k + 2] = p[end * 3 + 2];
    });
    from.needsUpdate = true;
    to.needsUpdate = true;
  });

  return <primitive object={mesh} />;
}

export function WebDew({
  web,
  dewDensity,
  dropSize,
  raining = false,
  tier,
  seed,
  active = true,
  reveal = 1
}: {
  web: SilkWeb;
  dewDensity: number;
  dropSize: [number, number];
  raining?: boolean;
  tier: QualityTier;
  seed: number;
  active?: boolean;
  reveal?: number;
}) {
  const cap = tier === "high" ? 2200 : tier === "medium" ? 1400 : 600;
  const sizeKey = `${dropSize[0]}:${dropSize[1]}:${dewDensity}`;

  const drops = useMemo(() => {
    if (web.spiral.length === 0 || dewDensity <= 0) return [];
    const random = mulberry32(seed * 7 + 3);
    const list: {
      seg: number;
      t: number;
      r: number;
      grow: number;
      falling: boolean;
      x: number;
      y: number;
      z: number;
      vx: number;
      vy: number;
      vz: number;
      wait: number;
    }[] = [];
    const p = web.position;
    const total = web.spiral.reduce((sum, s) => {
      const seg = web.segments[s];
      return sum + Math.hypot(p[seg.b * 3] - p[seg.a * 3], p[seg.b * 3 + 1] - p[seg.a * 3 + 1]);
    }, 0);
    const want = Math.min(cap, Math.round(total * dewDensity));
    const [small, big] = dropSize;
    for (let n = 0; n < want; n++) {
      const k = Math.floor(random() * web.spiral.length);
      const r = small + (big - small) * random() ** 3;
      list.push({
        seg: web.spiral[k],
        t: 0.1 + random() * 0.8,
        r,
        grow: 1,
        falling: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        wait: 0
      });
    }
    web.load.fill(0);
    for (const d of list) {
      const seg = web.segments[d.seg];
      web.load[seg.a] += d.r ** 3 * (1 - d.t);
      web.load[seg.b] += d.r ** 3 * d.t;
    }
    web.weigh();
    web.settle(90);
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [web, sizeKey, cap, seed]);

  const { mesh, material } = useMemo(() => {
    const geometry = new THREE.IcosahedronGeometry(1, tier === "low" ? 2 : 3);
    const mat = new THREE.MeshBasicNodeMaterial();
    mat.colorNode = Fn(() => {
      const N = normalize(normalWorld) as any;
      const I = normalize(positionWorld.sub(cameraPosition)) as any;
      const L = sky.toLight as any;
      const bent = normalize(I.sub(N.mul(1.2))) as any;
      const seen = environment(bent) as any;
      const mirrored = environment(reflect(I, N)) as any;
      const facing = max(dot(I.negate(), N), 0) as any;
      const fresnel = pow(facing.oneMinus(), 4) as any;
      let rgb: any = mix(seen.mul(1.15), mirrored, fresnel.mul(0.7).add(0.04));
      rgb = rgb.mul(smoothstep(0.08, 0.5, facing).mul(0.85).add(0.15));
      const focus = pow(max(dot(bent, L), 0), 160).mul(9) as any;
      const glance = pow(max(dot(reflect(I, N), L), 0), 500).mul(14) as any;
      rgb = rgb.add(sky.light.mul(sky.power).mul(focus.add(glance)));
      return vec4(rgb.add(vec3(1, 1, 1).mul(sky.flash.mul(0.5))), 1);
    })() as any;
    const m = new THREE.InstancedMesh(geometry, mat, Math.max(1, drops.length));
    m.frustumCulled = false;
    m.count = drops.length;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    return { mesh: m, material: mat };
  }, [tier, drops]);

  useDispose(mesh.geometry, material);

  const scratch = useMemo(
    () => ({
      matrix: new THREE.Matrix4(),
      at: new THREE.Vector3(),
      scale: new THREE.Vector3(),
      quiet: new THREE.Quaternion(),
      weighed: 0
    }),
    []
  );
  const lastDrip = useRef(0);

  useFrame((_, rawDelta) => {
    if (!active || drops.length === 0) return;
    const delta = Math.min(rawDelta, 1 / 20);
    const p = web.position;
    const q = web.previous;
    const { matrix, at, scale, quiet } = scratch;
    const now = performance.now();
    scratch.weighed -= delta;
    const reweigh = scratch.weighed <= 0;
    if (reweigh) {
      scratch.weighed = 0.35;
      web.load.fill(0);
    }
    for (let i = 0; i < drops.length; i++) {
      const d = drops[i];
      const seg = web.segments[d.seg];
      if (seg.order > reveal) {
        scale.setScalar(0);
        mesh.setMatrixAt(i, matrix.compose(at.set(0, -10, 0), quiet, scale));
        continue;
      }
      if (d.falling) {
        d.vy -= 3.2 * delta;
        d.x += d.vx * delta;
        d.y += d.vy * delta;
        d.z += d.vz * delta;
        if (d.y < -4) {
          d.wait -= delta;
          if (d.wait <= 0 && web.spiral.length > 0) {
            d.seg = web.spiral[Math.floor(Math.random() * web.spiral.length)];
            d.t = 0.1 + Math.random() * 0.8;
            d.grow = 0;
            d.falling = false;
          }
        }
      }
      const curSeg = web.segments[d.seg];
      if (!d.falling) {
        d.grow = Math.min(1, d.grow + delta / 6);
        const a = curSeg.a * 3;
        const b = curSeg.b * 3;
        const shake = Math.max(web.shaken[curSeg.a], web.shaken[curSeg.b]);
        const heavy = d.r / dropSize[1];
        const shaken = shake > 0.65 + (1 - heavy) * 1.2 && Math.random() < delta * 8;
        const dripped = Math.random() < delta * 0.006 * heavy ** 6 * (raining ? 5.5 : 1);
        if (!curSeg.alive || (web.time > 1.5 && (shaken || dripped))) {
          d.falling = true;
          d.wait = 2 + Math.random() * 7;
          const dt = 1 / 60;
          d.vx = ((p[a] - q[a]) / dt) * 0.25;
          d.vy = ((p[a + 1] - q[a + 1]) / dt) * 0.25;
          d.vz = ((p[a + 2] - q[a + 2]) / dt) * 0.25;
          if (now - lastDrip.current > 75 && d.r > 0.006) {
            lastDrip.current = now;
            sound.play("drip", {
              gain: 0.08 + d.r * 12,
              pitch: 1.6 - d.r * 40,
              pan: d.x * 0.4
            });
          }
        }
        const r = d.r * d.grow;
        d.x = p[a] + (p[b] - p[a]) * d.t;
        d.y = p[a + 1] + (p[b + 1] - p[a + 1]) * d.t - r * 0.55;
        d.z = p[a + 2] + (p[b + 2] - p[a + 2]) * d.t;
        if (reweigh) {
          const v = r * r * r;
          web.load[curSeg.a] += v * (1 - d.t);
          web.load[curSeg.b] += v * d.t;
        }
      }
      const r = (d.falling && d.y < -4 ? 0 : d.r * d.grow) * Math.min(1, reveal * 1.3);
      at.set(d.x, d.y, d.z);
      const stretch = d.falling ? Math.min(1.5, 1.07 + Math.abs(d.vy) * 0.08) : 1.07;
      scale.set(r / Math.sqrt(stretch / 1.07), r * stretch, r / Math.sqrt(stretch / 1.07));
      mesh.setMatrixAt(i, matrix.compose(at, quiet, scale));
    }
    if (reweigh) web.weigh();
    mesh.instanceMatrix.needsUpdate = true;
  });

  return drops.length > 0 ? <primitive object={mesh} /> : null;
}
