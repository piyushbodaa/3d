"use client";

import { useEffect, useMemo } from "react";
import * as THREE from "three/webgpu";
import {
  Fn,
  attribute,
  cameraPosition,
  color,
  dot,
  float,
  fract,
  max,
  mix,
  mx_fractal_noise_float,
  mx_noise_float,
  normalLocal,
  normalMap,
  normalWorld,
  normalize,
  positionLocal,
  positionWorld,
  pow,
  smoothstep,
  texture,
  uniform,
  uv,
  vec2,
  vec3
} from "three/tsl";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { useDispose } from "../engine/dispose";
import { barkTube, budGeometry, leafGeometry, loadBarkScans, mulberry32 } from "./math";
import { anchorVec, DEFAULT_ORB_ANCHORS, type AnchorSpec } from "./orbweb";
import { sky } from "./sky";

/* eslint-disable @typescript-eslint/no-explicit-any -- TSL's node types do not model every operator. */

const v3 = (p: [number, number, number], scale = 1) =>
  new THREE.Vector3(p[0] * scale, p[1] * scale, p[2] * scale);

export function OrbFrameBranches({
  anchors = DEFAULT_ORB_ANCHORS,
  scale = 1,
  leafHex = "#5d8534",
  wet = false,
  fine = 1,
  seed = 31
}: {
  anchors?: AnchorSpec[];
  scale?: number;
  leafHex?: string;
  wet?: boolean;
  fine?: number;
  seed?: number;
}) {
  const anchorKey = anchors.map((a) => a.join(":")).join("|") + `@${scale}:${seed}`;

  const shapes = useMemo(() => {
    const random = mulberry32(seed);
    const aPt = (idx: number) => anchorVec(anchors[idx % anchors.length]);

    const limbs = [
      {
        points: [
          v3([-3.4, -10.5, -2.8], scale),
          v3([-3.1, -5.8, -2.4], scale),
          v3([-2.9, -2.8, -2.2], scale),
          v3([-2.8, 0, -2.3], scale),
          v3([-3.0, 3.0, -2.5], scale),
          v3([-3.4, 6.4, -3.0], scale)
        ],
        from: 0.56 * scale,
        to: 0.28 * scale,
        twigs: 4,
        leaves: 0
      },
      {
        points: [
          v3([-2.85, -2.55, -2.2], scale),
          v3([-1.5, -2.9, -1.55], scale),
          v3([0.5, -3.0, -0.95], scale),
          v3([2.6, -2.6, -0.5], scale),
          v3([4.6, -1.95, -0.6], scale),
          v3([6.6, -1.25, -1.25], scale)
        ],
        from: 0.28 * scale,
        to: 0.065 * scale,
        twigs: 5,
        leaves: 4
      },
      {
        points: [
          v3([-2.85, 1.2, -2.3], scale),
          v3([-1.6, 2.35, -1.65], scale),
          v3([0.5, 2.95, -1.15], scale),
          v3([2.8, 3.15, -0.95], scale),
          v3([5.0, 3.65, -1.35], scale),
          v3([7.0, 4.4, -2.0], scale)
        ],
        from: 0.26 * scale,
        to: 0.06 * scale,
        twigs: 5,
        leaves: 4
      },
      {
        points: [
          v3([-1.6, -2.85, -1.55], scale),
          v3([-2.0, -1.75, -0.58], scale),
          v3(aPt(4), scale),
          v3(aPt(5), scale),
          v3(aPt(0), scale),
          v3([0.7, 1.85, -0.2], scale),
          v3([1.4, 2.92, -1.05], scale)
        ],
        from: 0.135 * scale,
        to: 0.085 * scale,
        twigs: 6,
        leaves: 4
      },
      {
        points: [
          v3([3.5, 3.25, -1.05], scale),
          v3([2.35, 1.5, -0.35], scale),
          v3(aPt(1), scale),
          v3([0.85, 1.12, 0.06], scale)
        ],
        from: 0.075 * scale,
        to: 0.012 * scale,
        twigs: 4,
        leaves: 3
      },
      {
        points: [
          v3([1.95, -2.75, -0.62], scale),
          v3([1.48, -1.75, -0.2], scale),
          v3(aPt(2), scale),
          v3([1.22, -0.25, 0.03], scale)
        ],
        from: 0.048 * scale,
        to: 0.009 * scale,
        twigs: 2,
        leaves: 2
      },
      {
        points: [
          v3([-0.4, -2.95, -1.15], scale),
          v3([-0.5, -1.95, -0.3], scale),
          v3(aPt(3), scale),
          v3([0.12, -0.92, 0.05], scale)
        ],
        from: 0.032 * scale,
        to: 0.006 * scale,
        twigs: 1,
        leaves: 1
      }
    ];

    const bark: THREE.BufferGeometry[] = [];
    const leafGeo = leafGeometry();
    const budGeo = budGeometry();
    const geometries: THREE.BufferGeometry[] = [leafGeo, budGeo];
    const leaves: { at: THREE.Vector3; along: THREE.Vector3; size: number }[] = [];
    const tips: { at: THREE.Vector3; along: THREE.Vector3; r: number }[] = [];

    const depth = fine < 0.75 ? 1 : 2;
    const clearR = 1.72 * scale;
    const twig = (
      start: THREE.Vector3,
      heading: THREE.Vector3,
      r: number,
      length: number,
      level: number,
      tSeed: number
    ) => {
      const dir = heading.clone();
      if (Math.hypot(start.x, start.y) < clearR) dir.z -= 0.7;
      dir.normalize();
      const pts = [start.clone()];
      for (let p = 1; p <= 5; p++) {
        dir
          .add(new THREE.Vector3(random() - 0.5, random() * 0.35, random() - 0.5).multiplyScalar(0.3))
          .normalize();
        if (Math.hypot(pts[p - 1].x, pts[p - 1].y) < clearR && dir.z > -0.3) dir.z -= 0.25;
        pts.push(pts[p - 1].clone().addScaledVector(dir.normalize(), length / 5));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const end = Math.max(0.0018 * scale, r * 0.22);
      const forks =
        level < depth
          ? Array.from({ length: 1 + Math.floor(random() * 2) }, () => 0.25 + random() * 0.6).sort()
          : [];
      const g = barkTube(curve, r, end, tSeed, [0.02, ...forks], fine * (level ? 0.55 : 0.75));
      geometries.push(g);
      bark.push(g);
      tips.push({ at: curve.getPointAt(1), along: curve.getTangentAt(1), r: end });
      forks.forEach((t, n) => {
        const along = curve.getTangentAt(t);
        const side = new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5)
          .cross(along)
          .normalize();
        const turn = 0.5 + random() * 0.5;
        const nextHeading = along
          .clone()
          .multiplyScalar(Math.cos(turn))
          .addScaledVector(side, Math.sin(turn))
          .add(new THREE.Vector3(0, 0.15, 0));
        twig(
          curve.getPointAt(t),
          nextHeading,
          (r + (end - r) * t) * 0.62,
          length * (0.45 + random() * 0.25),
          level + 1,
          tSeed * 3 + n + 1
        );
      });
      if (level === depth || random() < 0.42) {
        leaves.push({
          at: curve.getPointAt(0.7 + random() * 0.25),
          along: curve.getTangentAt(0.85),
          size: (0.16 + random() * 0.17) * scale
        });
      }
    };

    limbs.forEach((limb, li) => {
      const curve = new THREE.CatmullRomCurve3(limb.points, false, "centripetal");
      const forks = Array.from({ length: limb.twigs }, () => 0.12 + random() * 0.8).sort();
      const knots = Array.from({ length: 2 }, () => 0.1 + random() * 0.8);
      const g = barkTube(curve, limb.from, limb.to, 100 + li, [...forks, ...knots], fine);
      geometries.push(g);
      bark.push(g);
      tips.push({ at: curve.getPointAt(1), along: curve.getTangentAt(1), r: limb.to });
      forks.forEach((t, k) => {
        const at = curve.getPointAt(t);
        const r = (limb.from + (limb.to - limb.from) * t ** 0.75) * 0.5;
        const away = new THREE.Vector3(at.x, at.y, 0)
          .normalize()
          .multiplyScalar(0.6)
          .add(new THREE.Vector3(0, 0.35, -0.6))
          .addScaledVector(curve.getTangentAt(t), random() - 0.3);
        twig(
          at,
          away,
          r,
          (0.3 + random() * 0.45) * Math.max(scale, r / 0.03),
          0,
          200 + li * 37 + k * 5
        );
      });
      for (let k = 0; k < limb.leaves; k++) {
        const t = 0.1 + random() * 0.85;
        const at = curve.getPointAt(t);
        if (at.length() < clearR && at.z > -0.3 * scale) continue;
        leaves.push({
          at,
          along: curve.getTangentAt(t),
          size: (0.24 + random() * 0.22) * scale
        });
      }
    });

    const place = (at: THREE.Vector3, turn: THREE.Quaternion, sz: number) =>
      new THREE.Matrix4().compose(at, turn, new THREE.Vector3(sz, sz, sz));
    const buds = tips.map((tip) =>
      place(
        tip.at,
        new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), tip.along),
        Math.max(0.004 * scale, tip.r * 1.3)
      )
    );
    const leafAt = leaves.map((l) => {
      const turn = new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(1, 0, 0),
        l.along
          .clone()
          .add(new THREE.Vector3(random() - 0.5, random() - 0.2, -0.8))
          .normalize()
      );
      turn.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), (random() - 0.5) * 2.4));
      return place(l.at, turn, l.size);
    });

    const merged = mergeGeometries(bark);
    return { merged, leafGeo, budGeo, buds, leafAt, geometries };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anchorKey, fine]);

  const scans = useMemo(() => loadBarkScans(fine), [fine]);
  useDispose(scans.colour, scans.normal, scans.height, scans.rough);

  const wetUniform = useMemo(() => uniform(0), []);
  const leafColUniform = useMemo(() => uniform(new THREE.Color()), []);
  useEffect(() => {
    wetUniform.value = wet ? 1 : 0;
    leafColUniform.value.set(leafHex);
  }, [wet, leafHex, wetUniform, leafColUniform]);

  const { group, materials } = useMemo(() => {
    const barkMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.9 });
    const scan = uv() as any;
    const height = texture(scans.height, scan).r as any;
    barkMat.positionNode = positionLocal.add(
      normalLocal.mul(height.sub(0.75).mul(attribute("aRadius", "float")).mul(0.35))
    ) as any;
    barkMat.normalNode = normalMap(texture(scans.normal, scan), vec2(2, 2)) as any;
    const deep = smoothstep(0.55, 0.15, height) as any;
    const N = normalWorld as any;
    const facingUp = smoothstep(-0.3, 0.7, N.y.add(N.z.mul(0.35))) as any;
    let wood: any = texture(scans.colour, scan).rgb.mul(1.1);
    const patch = smoothstep(
      0.2,
      0.36,
      mx_fractal_noise_float(positionLocal.mul(14), 3, 2, 0.55).add(facingUp.mul(0.25)).sub(0.15)
    ) as any;
    const lobes = smoothstep(0.0, 0.25, mx_noise_float(positionLocal.mul(90))) as any;
    wood = mix(
      wood,
      mix(color("#7d8a6c"), color("#a9b494"), lobes).mul(height.mul(0.5).add(0.6)),
      patch.mul(deep.oneMinus()).mul(0.75)
    );
    wood = wood.mul(mix(float(1), float(0.55), wetUniform));
    barkMat.colorNode = wood;
    const rough = texture(scans.rough, scan).r as any;
    barkMat.roughnessNode = rough.mul(mix(float(1), float(0.45), wetUniform)) as any;
    barkMat.emissiveNode = Fn(() => {
      const V = normalize(cameraPosition.sub(positionWorld)) as any;
      const rim = pow(dot(normalize(normalWorld), V).abs().oneMinus(), 4) as any;
      return sky.light.mul(
        rim.mul(pow(max(dot(V.negate(), sky.toLight), 0), 2)).mul(sky.power).mul(0.06)
      );
    })() as any;

    const leafMat = new THREE.MeshStandardNodeMaterial({
      side: THREE.DoubleSide,
      roughness: 0.5
    });
    leafMat.alphaTest = 0.5;
    const lx = uv().x as any;
    const ly = uv().y.sub(0.5).mul(2) as any;
    const teeth = fract(lx.mul(26)).sub(0.5).abs().mul(0.08) as any;
    const half = pow(lx.mul(Math.PI).sin().max(0), 0.75)
      .mul(float(1).sub(lx.mul(0.25)))
      .mul(0.95)
      .sub(teeth) as any;
    const inside = smoothstep(0.02, -0.02, ly.abs().sub(half)) as any;
    const bites = smoothstep(
      0.62,
      0.6,
      mx_noise_float(vec3(lx.mul(7), ly.mul(4), positionWorld.x.mul(3).add(positionWorld.y.mul(5))))
    ) as any;
    leafMat.opacityNode = inside.mul(bites) as any;
    const midrib = smoothstep(0.035, 0.0, ly.abs()) as any;
    const veins = smoothstep(
      0.06,
      0.0,
      fract(lx.mul(8).sub(ly.abs().mul(2.2)))
        .sub(0.5)
        .abs()
    ).mul(smoothstep(0.05, 0.2, ly.abs())) as any;
    const edgeBrown = smoothstep(0.75, 1, ly.abs().div(half.max(0.01))).mul(
      mx_noise_float(vec3(lx.mul(5), ly.mul(5), 3)).mul(0.5).add(0.5)
    ) as any;
    let leaf: any = mix(leafColUniform as any, (leafColUniform as any).mul(vec3(1.25, 1.2, 0.8)), lx);
    leaf = leaf.mul(
      mx_fractal_noise_float(vec3(lx.mul(12), ly.mul(12), 1), 3, 2, 0.5).mul(0.18).add(1)
    );
    leaf = mix(leaf, leaf.mul(1.45).add(0.04), midrib.max(veins.mul(0.6)));
    leaf = mix(leaf, color("#8a6a30"), edgeBrown.mul(0.7));
    leafMat.colorNode = leaf;
    leafMat.emissiveNode = Fn(() => {
      const V = normalize(cameraPosition.sub(positionWorld)) as any;
      const through = pow(max(dot(V, sky.toLight.negate()), 0), 3) as any;
      return leaf
        .mul(sky.light)
        .mul(sky.power)
        .mul(through.mul(0.4).add(0.03))
        .mul(float(1).sub(midrib.max(veins).mul(0.5)));
    })() as any;

    const budMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.55 });
    budMat.colorNode = mix(color("#5a3a22"), color("#8a6a3a"), smoothstep(0, 3, positionLocal.y)) as any;

    const grp = new THREE.Group();
    grp.add(new THREE.Mesh(shapes.merged, barkMat));
    const addInstanced = (geo: THREE.BufferGeometry, mat: THREE.Material, mats: THREE.Matrix4[]) => {
      const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, mats.length));
      mats.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.count = mats.length;
      mesh.computeBoundingSphere();
      grp.add(mesh);
    };
    addInstanced(shapes.budGeo, budMat, shapes.buds);
    addInstanced(shapes.leafGeo, leafMat, shapes.leafAt);

    return { group: grp, materials: [barkMat, leafMat, budMat] };
  }, [shapes, scans, wetUniform, leafColUniform]);

  useDispose(shapes.merged, ...shapes.geometries, ...materials);

  return <primitive object={group} />;
}
