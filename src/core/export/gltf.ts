import type { Part, Project, Vec3 } from "../types";
import { MATERIALS } from "../types";
import { meshGrid, type MeshGroup } from "../mesher";
import { bakeClip, eulerToQuat } from "../anim";
import { bytesToBase64, concatBytes, textBytes } from "../png";
import { PaletteAtlas, collectColors, exportOffset, exportParts, safeFileName, type ExportFile, type ExportOptions } from "./common";

const FLOAT = 5126;
const UINT = 5125;
const ARRAY_BUFFER = 34962;
const ELEMENT_ARRAY_BUFFER = 34963;

class BinWriter {
  chunks: Uint8Array[] = [];
  length = 0;
  views: Record<string, unknown>[] = [];
  push(bytes: Uint8Array, target?: number) {
    const pad = (4 - (this.length % 4)) % 4;
    if (pad) {
      this.chunks.push(new Uint8Array(pad));
      this.length += pad;
    }
    const view: Record<string, unknown> = { buffer: 0, byteOffset: this.length, byteLength: bytes.length };
    if (target) view.target = target;
    this.chunks.push(bytes);
    this.length += bytes.length;
    this.views.push(view);
    return this.views.length - 1;
  }
  bytes() {
    const pad = (4 - (this.length % 4)) % 4;
    return concatBytes(pad ? [...this.chunks, new Uint8Array(pad)] : this.chunks);
  }
}

interface Ctx {
  json: any;
  bin: BinWriter;
}

function accessor(ctx: Ctx, data: Float32Array | Uint32Array, type: "SCALAR" | "VEC2" | "VEC3" | "VEC4", target?: number, minmax = false) {
  const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[type];
  const view = ctx.bin.push(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), target);
  const acc: Record<string, unknown> = {
    bufferView: view,
    componentType: data instanceof Float32Array ? FLOAT : UINT,
    count: data.length / comps,
    type,
  };
  if (minmax) {
    const min = new Array(comps).fill(Infinity),
      max = new Array(comps).fill(-Infinity);
    for (let i = 0; i < data.length; i++) {
      const c = i % comps;
      if (data[i] < min[c]) min[c] = data[i];
      if (data[i] > max[c]) max[c] = data[i];
    }
    acc.min = min.map((v) => Math.fround(v));
    acc.max = max.map((v) => Math.fround(v));
  }
  ctx.json.accessors.push(acc);
  return ctx.json.accessors.length - 1;
}

export function buildGLTF(project: Project, opts: ExportOptions, binary: boolean): ExportFile[] {
  const parts = exportParts(project, opts);
  const off = exportOffset(project, opts);
  const s = opts.scale;
  const atlas = new PaletteAtlas(collectColors(parts));
  const bin = new BinWriter();
  const json: any = {
    asset: { version: "2.0", generator: "Creatorz voxel studio" },
    scene: 0,
    scenes: [{ name: project.meta.name, nodes: [0] }],
    nodes: [],
    meshes: [],
    accessors: [],
    bufferViews: [],
    buffers: [],
    materials: [],
    textures: [{ sampler: 0, source: 0 }],
    images: [],
    samplers: [{ magFilter: 9728, minFilter: 9728, wrapS: 33071, wrapT: 33071 }],
  };
  const ctx: Ctx = { json, bin };
  const imgView = bin.push(atlas.png());
  json.images.push({ name: "palette", bufferView: imgView, mimeType: "image/png" });

  const matMap = new Map<number, number>();
  const material = (mi: number) => {
    let idx = matMap.get(mi);
    if (idx !== undefined) return idx;
    const m = MATERIALS[mi] ?? MATERIALS[0];
    const mat: any = {
      name: m.label,
      pbrMetallicRoughness: {
        baseColorTexture: { index: 0 },
        baseColorFactor: [1, 1, 1, m.opacity],
        metallicFactor: m.metalness,
        roughnessFactor: m.roughness,
      },
      alphaMode: m.opacity < 1 ? "BLEND" : "OPAQUE",
    };
    if (m.emissive) {
      mat.emissiveTexture = { index: 0 };
      mat.emissiveFactor = [1, 1, 1];
    }
    json.materials.push(mat);
    idx = json.materials.length - 1;
    matMap.set(mi, idx);
    return idx;
  };

  const primitivesFor = (groups: MeshGroup[]) =>
    groups.map((g) => {
      const vcount = g.positions.length / 3;
      const pos = new Float32Array(g.positions.length);
      for (let i = 0; i < g.positions.length; i++) pos[i] = g.positions[i] * s;
      const nrm = new Float32Array(g.normals);
      const uv = new Float32Array(vcount * 2);
      for (let i = 0; i < vcount; i++) {
        const [u, v] = atlas.uv(g.rawColors[i]);
        uv[i * 2] = u;
        uv[i * 2 + 1] = v;
      }
      const attributes: Record<string, number> = {
        POSITION: accessor(ctx, pos, "VEC3", ARRAY_BUFFER, true),
        NORMAL: accessor(ctx, nrm, "VEC3", ARRAY_BUFFER),
        TEXCOORD_0: accessor(ctx, uv, "VEC2", ARRAY_BUFFER),
      };
      if (opts.bakeAO) {
        const col = new Float32Array(vcount * 3);
        const curve = [0.42, 0.62, 0.82, 1];
        for (let i = 0; i < vcount; i++) col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = curve[g.ao[i]];
        attributes.COLOR_0 = accessor(ctx, col, "VEC3", ARRAY_BUFFER);
      }
      return {
        attributes,
        indices: accessor(ctx, new Uint32Array(g.indices), "SCALAR", ELEMENT_ARRAY_BUFFER),
        material: material(g.material),
        mode: 4,
      };
    });

  // root node: centering + optional forward flip
  const root: any = { name: project.meta.name || "Creatorz", children: [] };
  const t: Vec3 = [off[0] * s, off[1] * s, off[2] * s];
  if (opts.forward === "+z") {
    root.rotation = [0, 1, 0, 0];
    root.translation = [-t[0], t[1], -t[2]];
  } else root.translation = t;
  json.nodes.push(root);

  const nodeOf = new Map<string, number>();
  const partById = new Map(parts.map((p) => [p.id, p] as const));

  if (opts.mergeParts) {
    const all: MeshGroup[] = [];
    for (const p of parts) all.push(...meshGrid(p.grid, { ao: opts.bakeAO }).groups);
    const merged = mergeGroups(all);
    if (merged.length) {
      json.meshes.push({ name: "Merged", primitives: primitivesFor(merged) });
      json.nodes.push({ name: "Merged", mesh: json.meshes.length - 1 });
      root.children.push(json.nodes.length - 1);
    }
  } else {
    for (const part of parts) {
      const parent = part.parentId ? partById.get(part.parentId) : undefined;
      const pp: Vec3 = parent ? parent.pivot : [0, 0, 0];
      const node: any = {
        name: part.name,
        translation: [(part.pivot[0] - pp[0]) * s, (part.pivot[1] - pp[1]) * s, (part.pivot[2] - pp[2]) * s],
      };
      const mesh = meshGrid(part.grid, { ao: opts.bakeAO, offset: [-part.pivot[0], -part.pivot[1], -part.pivot[2]] });
      if (mesh.groups.length) {
        json.meshes.push({ name: part.name, primitives: primitivesFor(mesh.groups) });
        node.mesh = json.meshes.length - 1;
      }
      json.nodes.push(node);
      const idx = json.nodes.length - 1;
      nodeOf.set(part.id, idx);
      const parentIdx = parent ? nodeOf.get(parent.id) : 0;
      const pnode = json.nodes[parentIdx ?? 0];
      (pnode.children ??= []).push(idx);
    }

    if (opts.includeAnimations && project.animations.length) {
      json.animations = [];
      for (const clip of project.animations) {
        const baked = bakeClip(project, clip, opts.fps);
        if (!baked.tracks.length) continue;
        const input = accessor(ctx, new Float32Array(baked.times), "SCALAR", undefined, true);
        const samplers: any[] = [];
        const channels: any[] = [];
        for (const tr of baked.tracks) {
          const node = nodeOf.get(tr.partId);
          const part = partById.get(tr.partId);
          if (node === undefined || !part) continue;
          const parent = part.parentId ? partById.get(part.parentId) : undefined;
          const pp: Vec3 = parent ? parent.pivot : [0, 0, 0];
          const n = tr.poses.length;
          const T = new Float32Array(n * 3),
            R = new Float32Array(n * 4),
            S = new Float32Array(n * 3);
          let prev: number[] | null = null;
          tr.poses.forEach((p, i) => {
            T[i * 3] = (part.pivot[0] - pp[0] + p.position[0]) * s;
            T[i * 3 + 1] = (part.pivot[1] - pp[1] + p.position[1]) * s;
            T[i * 3 + 2] = (part.pivot[2] - pp[2] + p.position[2]) * s;
            let q = eulerToQuat(p.rotation);
            if (prev && prev[0] * q[0] + prev[1] * q[1] + prev[2] * q[2] + prev[3] * q[3] < 0) q = [-q[0], -q[1], -q[2], -q[3]];
            prev = q;
            R.set(q, i * 4);
            S.set(p.scale, i * 3);
          });
          const add = (data: Float32Array, type: "VEC3" | "VEC4", path: string) => {
            samplers.push({ input, output: accessor(ctx, data, type), interpolation: "LINEAR" });
            channels.push({ sampler: samplers.length - 1, target: { node, path } });
          };
          add(T, "VEC3", "translation");
          add(R, "VEC4", "rotation");
          add(S, "VEC3", "scale");
        }
        if (channels.length) json.animations.push({ name: clip.name, samplers, channels });
      }
      if (!json.animations.length) delete json.animations;
    }
  }

  json.bufferViews = bin.views;
  const binBytes = bin.bytes();
  const base = safeFileName(project.meta.name);
  if (!binary) {
    json.buffers.push({ byteLength: binBytes.length, uri: "data:application/octet-stream;base64," + bytesToBase64(binBytes) });
    return [{ name: `${base}.gltf`, data: JSON.stringify(json, null, 1), mime: "model/gltf+json" }];
  }
  json.buffers.push({ byteLength: binBytes.length });
  let jsonBytes: Uint8Array = textBytes(JSON.stringify(json));
  const jpad = (4 - (jsonBytes.length % 4)) % 4;
  if (jpad) jsonBytes = concatBytes([jsonBytes, textBytes(" ".repeat(jpad))]);
  const total = 12 + 8 + jsonBytes.length + 8 + binBytes.length;
  const header = new Uint8Array(20);
  const dv = new DataView(header.buffer);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(12, jsonBytes.length, true);
  dv.setUint32(16, 0x4e4f534a, true);
  const binHeader = new Uint8Array(8);
  const dv2 = new DataView(binHeader.buffer);
  dv2.setUint32(0, binBytes.length, true);
  dv2.setUint32(4, 0x004e4942, true);
  return [{ name: `${base}.glb`, data: concatBytes([header, jsonBytes, binHeader, binBytes]), mime: "model/gltf-binary" }];
}

function mergeGroups(groups: MeshGroup[]): MeshGroup[] {
  const byMat = new Map<number, MeshGroup>();
  for (const g of groups) {
    let m = byMat.get(g.material);
    if (!m) {
      m = { material: g.material, positions: [], normals: [], colors: [], rawColors: [], ao: [], indices: [] };
      byMat.set(g.material, m);
    }
    const base = m.positions.length / 3;
    for (const v of g.positions) m.positions.push(v);
    for (const v of g.normals) m.normals.push(v);
    for (const v of g.colors) m.colors.push(v);
    for (const v of g.rawColors) m.rawColors.push(v);
    for (const v of g.ao) m.ao.push(v);
    for (const i of g.indices) m.indices.push(i + base);
  }
  return [...byMat.values()];
}

export type { Part };
