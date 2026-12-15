// Loads the packed SO-101 model (see scripts/build-so101.mjs) and builds a
// three.js scene graph that mirrors the URDF tree: for every joint an
// `origin` node holding the fixed joint transform, and under it a `pivot`
// node that rotates about the joint axis.

import {
  BufferAttribute,
  BufferGeometry,
  Group,
  type Material,
  Mesh,
  Object3D,
  Vector3,
} from "three";
import rawManifest from "@/public/models/so101/so101.json";
import { type ArmManifest, originMatrix } from "./kinematics";
import { prefetchArmBinary } from "./prefetch";

export { MODEL_URL, prefetchArmBinary } from "./prefetch";
const MANIFEST = rawManifest as unknown as ArmManifest;

export type LoadedArm = {
  manifest: ArmManifest;
  geometries: Map<string, { material: string; geometry: BufferGeometry }[]>;
};

function decodeDeltaSplitPositions(
  bytes: Uint8Array,
  offset: number,
  count: number,
  min: [number, number, number],
  scale: [number, number, number]
): Float32Array {
  const out = new Float32Array(count);
  const nv = count / 3;
  const hiBase = offset;
  const loBase = offset + count;

  for (let axis = 0; axis < 3; axis++) {
    const m = min[axis];
    const s = scale[axis];
    const axisOff = axis * nv;
    let acc = 0;
    for (let v = 0; v < nv; v++) {
      const d = (bytes[hiBase + axisOff + v] << 8) | bytes[loBase + axisOff + v];
      acc = (acc + d) & 0xffff;
      out[v * 3 + axis] = m + acc * s;
    }
  }
  return out;
}

function decodeDeltaSplitIndices(
  bytes: Uint8Array,
  offset: number,
  count: number
): Uint16Array {
  const out = new Uint16Array(count);
  const hiBase = offset;
  const loBase = offset + count;
  let acc = 0;
  for (let i = 0; i < count; i++) {
    const d = (bytes[hiBase + i] << 8) | bytes[loBase + i];
    acc = (acc + d) & 0xffff;
    out[i] = acc;
  }
  return out;
}

export async function loadArm(): Promise<LoadedArm> {
  const bin = await prefetchArmBinary();
  const bytes = new Uint8Array(bin);
  const isDeltaSplit = MANIFEST.encoding === "u16-aabb-delta-split";

  const geometries: LoadedArm["geometries"] = new Map();
  for (const link of MANIFEST.links) {
    geometries.set(
      link.name,
      link.parts.map((part) => {
        const geometry = new BufferGeometry();
        if (isDeltaSplit && part.positions.min && part.positions.scale) {
          const pos = decodeDeltaSplitPositions(
            bytes,
            part.positions.offset,
            part.positions.count,
            part.positions.min,
            part.positions.scale
          );
          const idx = decodeDeltaSplitIndices(
            bytes,
            part.indices.offset,
            part.indices.count
          );
          geometry.setAttribute("position", new BufferAttribute(pos, 3));
          geometry.setIndex(new BufferAttribute(idx, 1));
        } else {
          geometry.setAttribute(
            "position",
            new BufferAttribute(
              new Float32Array(bin, part.positions.offset, part.positions.count),
              3
            )
          );
          geometry.setIndex(
            new BufferAttribute(
              new Uint16Array(bin, part.indices.offset, part.indices.count),
              1
            )
          );
        }
        geometry.computeBoundingSphere();
        return { material: part.material, geometry };
      })
    );
  }
  return { manifest: MANIFEST, geometries };
}

export type ArmObject = {
  /** base_link frame (URDF, Z-up) */
  base: Group;
  pivots: Map<string, { node: Object3D; axis: Vector3 }>;
};

export function buildArmObject(
  arm: LoadedArm,
  materials: Record<string, Material>
): ArmObject {
  const linkNodes = new Map<string, Group>();
  for (const link of arm.manifest.links) {
    const g = new Group();
    g.name = link.name;
    for (const part of arm.geometries.get(link.name) ?? []) {
      const mesh = new Mesh(part.geometry, materials[part.material]);
      mesh.castShadow = true;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      g.add(mesh);
    }
    linkNodes.set(link.name, g);
  }

  const pivots: ArmObject["pivots"] = new Map();
  for (const joint of arm.manifest.joints) {
    const parent = linkNodes.get(joint.parent);
    const child = linkNodes.get(joint.child);
    if (!parent || !child) continue;
    const origin = new Object3D();
    originMatrix(joint.xyz, joint.rpy).decompose(origin.position, origin.quaternion, origin.scale);
    origin.matrixAutoUpdate = false;
    origin.updateMatrix();
    const pivot = new Object3D();
    origin.add(pivot);
    pivot.add(child);
    parent.add(origin);
    if (joint.type === "revolute") {
      pivots.set(joint.name, { node: pivot, axis: new Vector3(...joint.axis).normalize() });
    }
  }

  const base = linkNodes.get("base_link");
  if (!base) throw new Error("base_link missing");
  return { base, pivots };
}
