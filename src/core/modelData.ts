import type { ImportedModel, ModelFile } from "./types";
import type { Bounds } from "./grid";

/** Imported model storage: typed arrays <-> base64 for project files. */

function toBase64(bytes: Uint8Array): string {
  let out = "";
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) out += String.fromCharCode(...bytes.subarray(i, i + step));
  return btoa(out);
}

function fromBase64(s: string): Uint8Array {
  const bin = atob(s);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

const enc = (a: Float32Array | Uint32Array | Uint16Array) => toBase64(new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
const f32 = (s: string) => new Float32Array(fromBase64(s).buffer);
const u32 = (s: string) => new Uint32Array(fromBase64(s).buffer);
const u16 = (s: string) => new Uint16Array(fromBase64(s).buffer);

export function modelToFile(m: ImportedModel): ModelFile {
  return {
    source: m.source,
    materials: m.materials,
    meshes: m.meshes.map((x) => ({
      id: x.id,
      name: x.name,
      partId: x.partId,
      positions: enc(x.positions),
      normals: enc(x.normals),
      uvs: x.uvs ? enc(x.uvs) : undefined,
      colors: x.colors ? enc(x.colors) : undefined,
      indices: enc(x.indices),
      groups: x.groups,
      skin: x.skin ? { id: x.skin.id, joints: x.skin.joints, indices: enc(x.skin.indices), weights: enc(x.skin.weights) } : undefined,
    })),
  };
}

export function modelFromFile(f: ModelFile): ImportedModel {
  return {
    source: f.source,
    materials: f.materials,
    rev: 0,
    meshes: f.meshes.map((x) => ({
      id: x.id,
      name: x.name,
      partId: x.partId,
      positions: f32(x.positions),
      normals: f32(x.normals),
      uvs: x.uvs ? f32(x.uvs) : undefined,
      colors: x.colors ? f32(x.colors) : undefined,
      indices: u32(x.indices),
      groups: x.groups,
      skin: x.skin ? { id: x.skin.id, joints: x.skin.joints, indices: u16(x.skin.indices), weights: f32(x.skin.weights) } : undefined,
    })),
  };
}

export const modelTriangles = (m: ImportedModel) => m.meshes.reduce((n, x) => n + x.indices.length / 3, 0);
export const modelVertices = (m: ImportedModel) => m.meshes.reduce((n, x) => n + x.positions.length / 3, 0);

const boundsCache = new WeakMap<Float32Array, { min: number[]; max: number[] }>();

function meshBox(positions: Float32Array) {
  let box = boundsCache.get(positions);
  if (box) return box;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3)
    for (let k = 0; k < 3; k++) {
      const v = positions[i + k];
      if (v < min[k]) min[k] = v;
      if (v > max[k]) max[k] = v;
    }
  box = { min, max };
  boundsCache.set(positions, box);
  return box;
}

/**
 * Grid bounds of the model meshes owned by a part. With partId null, the skinned meshes
 * (they belong to the whole skeleton, not to one part).
 */
export function modelPartBounds(m: ImportedModel, partId: string | null): Bounds | null {
  let b: Bounds | null = null;
  for (const mesh of m.meshes) {
    const owned = partId === null ? !!mesh.skin || mesh.partId === null : !mesh.skin && mesh.partId === partId;
    if (!owned || !mesh.positions.length) continue;
    const { min, max } = meshBox(mesh.positions);
    const lo: [number, number, number] = [Math.floor(min[0]), Math.floor(min[1]), Math.floor(min[2])];
    const hi: [number, number, number] = [Math.ceil(max[0]) - 1, Math.ceil(max[1]) - 1, Math.ceil(max[2]) - 1];
    b = b
      ? { min: [Math.min(b.min[0], lo[0]), Math.min(b.min[1], lo[1]), Math.min(b.min[2], lo[2])], max: [Math.max(b.max[0], hi[0]), Math.max(b.max[1], hi[1]), Math.max(b.max[2], hi[2])] }
      : { min: lo, max: hi };
  }
  return b;
}
