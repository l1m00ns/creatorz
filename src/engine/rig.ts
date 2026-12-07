import * as THREE from "three";
import type { MeshSkin, Part, Project, Vec3 } from "../core/types";
import { computeSkin, type BoneSegment } from "../core/skinning";
import type { RigJoint } from "../core/autorig";
import { modeOf, uid, uniqueName, sanitizeName } from "../core/project";
import { packKey, unpackKey } from "../core/grid";
import { shapeAABB } from "../core/mesh";
import { shapeGeometry } from "./shapes";
import type { ProjectDoc } from "../store/doc";

/** Rigging operations that apply to any content: imported meshes, shapes and voxels. */

/** Evenly spread points over everything the asset shows, for skeleton fitting and sections. */
export function surfaceSamples(project: Project, target = 60000): Float32Array {
  const tris: number[][] = [];
  const addMesh = (pos: ArrayLike<number>, index: ArrayLike<number>) => {
    for (let t = 0; t + 2 < index.length; t += 3) tris.push([index[t], index[t + 1], index[t + 2]]);
    return { pos, count: index.length / 3 };
  };
  const sources: { pos: ArrayLike<number>; start: number; count: number }[] = [];
  for (const m of project.model?.meshes ?? []) {
    const start = tris.length;
    const { count } = addMesh(m.positions, m.indices);
    sources.push({ pos: m.positions, start, count });
  }
  const mode = modeOf(project);
  const matrix = new THREE.Matrix4();
  for (const part of project.parts)
    for (const s of part.shapes ?? []) {
      const g = shapeGeometry(s, mode);
      matrix.compose(new THREE.Vector3(...s.position), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(s.rotation.map((d) => (d * Math.PI) / 180) as [number, number, number]), "XYZ")), new THREE.Vector3(...s.scale));
      g.applyMatrix4(matrix);
      const pos = g.getAttribute("position").array;
      const index = g.index ? g.index.array : Array.from({ length: pos.length / 3 }, (_, i) => i);
      const start = tris.length;
      const { count } = addMesh(pos, index);
      sources.push({ pos, start, count });
      g.dispose();
    }
  const voxels: number[] = [];
  for (const part of project.parts) part.grid.forEach((x, y, z) => voxels.push(x + 0.5, y + 0.5, z + 0.5));

  // triangles sampled by area, with a fixed seed so the same model always fits the same way
  const areas = new Float64Array(tris.length);
  let total = 0;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  let src = 0;
  for (let t = 0; t < tris.length; t++) {
    while (src + 1 < sources.length && t >= sources[src].start + sources[src].count) src++;
    const p = sources[src].pos;
    const [i, j, k] = tris[t];
    a.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
    b.set(p[j * 3], p[j * 3 + 1], p[j * 3 + 2]);
    c.set(p[k * 3], p[k * 3 + 1], p[k * 3 + 2]);
    total += b.sub(a).cross(c.sub(a)).length() / 2;
    areas[t] = total;
  }
  const meshSamples = tris.length ? target : 0;
  const out = new Float32Array(meshSamples * 3 + voxels.length);
  out.set(voxels, meshSamples * 3);
  let seed = 1234567;
  const rnd = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let z = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    z = (z + Math.imul(z ^ (z >>> 7), 61 | z)) ^ z;
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
  };
  for (let s = 0; s < meshSamples; s++) {
    const pick = rnd() * total;
    let lo = 0, hi = tris.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (areas[mid] < pick) lo = mid + 1;
      else hi = mid;
    }
    let si = 0;
    while (si + 1 < sources.length && lo >= sources[si].start + sources[si].count) si++;
    const p = sources[si].pos;
    const [i, j, k] = tris[lo];
    let u = rnd(), v = rnd();
    if (u + v > 1) {
      u = 1 - u;
      v = 1 - v;
    }
    const w = 1 - u - v;
    out[s * 3] = p[i * 3] * w + p[j * 3] * u + p[k * 3] * v;
    out[s * 3 + 1] = p[i * 3 + 1] * w + p[j * 3 + 1] * u + p[k * 3 + 1] * v;
    out[s * 3 + 2] = p[i * 3 + 2] * w + p[j * 3 + 2] * u + p[k * 3 + 2] * v;
  }
  return out;
}

/** Bone segments for weighting, from the part tree. */
export function boneSegments(project: Project, ids?: string[]): BoneSegment[] {
  const parts = ids ? ids.map((id) => project.parts.find((p) => p.id === id)!).filter(Boolean) : project.parts;
  return parts.map((p) => {
    if (p.tail) return { id: p.id, head: p.pivot, tail: p.tail };
    const child = project.parts.find((c) => c.parentId === p.id);
    if (child) return { id: p.id, head: p.pivot, tail: child.pivot };
    const parent = project.parts.find((c) => c.id === p.parentId);
    const dir: Vec3 = parent ? [p.pivot[0] - parent.pivot[0], p.pivot[1] - parent.pivot[1], p.pivot[2] - parent.pivot[2]] : [0, 1, 0];
    return { id: p.id, head: p.pivot, tail: [p.pivot[0] + dir[0] * 0.35, p.pivot[1] + dir[1] * 0.35, p.pivot[2] + dir[2] * 0.35] };
  });
}

/** Recompute skin weights of the imported meshes from the current joints. */
export async function bindSkin(doc: ProjectDoc, ids?: string[]) {
  const model = doc.project.model;
  if (!model) return 0;
  const bones = boneSegments(doc.project, ids);
  if (!bones.length) throw new Error("There are no bones to bind to. Create a skeleton with auto_rig first.");
  for (const mesh of model.meshes) {
    const r = await computeSkin(mesh.positions, mesh.indices, bones, (done, total) => {
      doc.gen.message = `Skinning ${mesh.name}: ${done}/${total} bones`;
    });
    const skin: MeshSkin = { id: uid("sk_"), joints: bones.map((b) => b.id), indices: r.indices, weights: r.weights };
    doc.setSkin(mesh, skin);
    mesh.partId = null;
  }
  return model.meshes.length;
}

function nearestBone(p: Vec3, bones: BoneSegment[]) {
  let best = Infinity;
  let at = bones[0];
  for (const b of bones) {
    const d: Vec3 = [b.tail[0] - b.head[0], b.tail[1] - b.head[1], b.tail[2] - b.head[2]];
    const len2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
    const t = len2 > 1e-9 ? Math.max(0, Math.min(1, ((p[0] - b.head[0]) * d[0] + (p[1] - b.head[1]) * d[1] + (p[2] - b.head[2]) * d[2]) / len2)) : 0;
    const q = Math.hypot(p[0] - (b.head[0] + d[0] * t), p[1] - (b.head[1] + d[1] * t), p[2] - (b.head[2] + d[2] * t));
    if (q < best) {
      best = q;
      at = b;
    }
  }
  return at;
}

/**
 * Creates the skeleton as parts. Imported meshes are skinned; voxels and shapes, which stay rigid,
 * move to the part of their nearest bone. Parts left empty and unanimated are removed.
 */
export async function applySkeleton(doc: ProjectDoc, joints: RigJoint[]) {
  const project = doc.project;
  doc.markStruct();
  const created = new Map<string, Part>();
  for (const j of joints) {
    const name = sanitizeName(j.name);
    const existing = project.parts.find((p) => p.name.toLowerCase() === name.toLowerCase());
    const part = existing ?? doc.addPart(uniqueName(project, name), null, j.position);
    // a part reused by case-insensitive match takes the exact bone name: presets rely on it
    part.name = name;
    part.pivot = [...j.position];
    part.tail = j.tail ? [...j.tail] : undefined;
    part.rev++;
    created.set(j.name, part);
  }
  for (const j of joints) {
    const part = created.get(j.name)!;
    part.parentId = j.parent ? created.get(j.parent)?.id ?? null : null;
  }
  const ids = [...created.values()].map((p) => p.id);
  const bones = boneSegments(project, ids);
  const isBone = new Set(ids);

  // rigid content goes to the nearest bone
  let moved = 0;
  for (const part of [...project.parts]) {
    if (isBone.has(part.id)) continue;
    for (const [k, v] of [...part.grid.map]) {
      const [x, y, z] = unpackKey(k);
      const target = created.get(joints.find((j) => created.get(j.name)!.id === nearestBone([x + 0.5, y + 0.5, z + 0.5], bones).id)!.name)!;
      doc.setVoxel(part, x, y, z, undefined);
      doc.setVoxel(target, x, y, z, v);
      moved++;
    }
    for (const s of part.shapes ?? []) {
      const a = shapeAABB(s);
      const c: Vec3 = [(a.min[0] + a.max[0]) / 2, (a.min[1] + a.max[1]) / 2, (a.min[2] + a.max[2]) / 2];
      const id = nearestBone(c, bones).id;
      const target = project.parts.find((p) => p.id === id)!;
      target.shapes = [...(target.shapes ?? []), s];
      target.rev++;
      moved++;
    }
    if (part.shapes?.length) {
      part.shapes = [];
      part.rev++;
    }
  }
  const skinned = await bindSkin(doc, ids);
  // parts that held the old content and carry no animation disappear
  const animated = new Set(project.animations.flatMap((c) => Object.keys(c.tracks)));
  const removed: string[] = [];
  for (const part of [...project.parts]) {
    if (isBone.has(part.id) || part.grid.size || part.shapes?.length || animated.has(part.id)) continue;
    removed.push(part.name);
    doc.removePart(part, true);
  }
  if (doc.activePartId === null || !project.parts.some((p) => p.id === doc.activePartId)) doc.activePartId = ids[0] ?? null;
  return { parts: [...created.values()], moved, skinned, removed };
}

/** World position of each part in the current pose: for the skeleton overlay. */
export function jointLines(project: Project, nodes: Map<string, THREE.Object3D>) {
  const lines: { from: THREE.Vector3; to: THREE.Vector3; id: string; name: string }[] = [];
  for (const part of project.parts) {
    const node = nodes.get(part.id);
    if (!node) continue;
    const from = new THREE.Vector3().setFromMatrixPosition(node.matrixWorld);
    const parent = part.parentId ? nodes.get(part.parentId) : undefined;
    const to = parent ? new THREE.Vector3().setFromMatrixPosition(parent.matrixWorld) : from.clone();
    lines.push({ from, to, id: part.id, name: part.name });
  }
  return lines;
}
