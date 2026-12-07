import type { Project } from "../types";
import { MATERIALS } from "../types";
import { meshGrid } from "../mesher";
import { rgbOf, colorDistance } from "../color";
import { voxColor, packKey, unpackKey } from "../grid";
import { concatBytes, textBytes } from "../png";
import { PaletteAtlas, collectColors, exportOffset, exportParts, fmt, safeFileName, xform, xformNormal, type ExportFile, type ExportOptions } from "./common";

export function buildOBJ(project: Project, opts: ExportOptions): ExportFile[] {
  const parts = exportParts(project, opts);
  const off = exportOffset(project, opts);
  const base = safeFileName(project.meta.name);
  const atlas = new PaletteAtlas(collectColors(parts));
  const lines: string[] = [`# Creatorz voxel export — ${project.meta.name}`, `mtllib ${base}.mtl`];
  atlas.colors.forEach((c) => {
    const [u, v] = atlas.uv(c);
    lines.push(`vt ${fmt(u, 6)} ${fmt(1 - v, 6)}`);
  });
  const normals: string[] = [];
  const nIndex = new Map<string, number>();
  const usedMats = new Set<number>();
  const body: string[] = [];
  let vBase = 1;
  for (const part of parts) {
    const mesh = meshGrid(part.grid, { ao: false });
    if (!mesh.groups.length) continue;
    body.push(`o ${part.name.replace(/\s+/g, "_")}`);
    for (const g of mesh.groups) {
      usedMats.add(g.material);
      body.push(`usemtl ${MATERIALS[g.material]?.id ?? "plastic"}`);
      const vc = g.positions.length / 3;
      for (let i = 0; i < vc; i++) {
        const p = xform([g.positions[i * 3], g.positions[i * 3 + 1], g.positions[i * 3 + 2]], off, opts);
        const [r, gg, b] = rgbOf(g.rawColors[i]);
        body.push(`v ${fmt(p[0])} ${fmt(p[1])} ${fmt(p[2])} ${fmt(r / 255, 3)} ${fmt(gg / 255, 3)} ${fmt(b / 255, 3)}`);
      }
      for (let i = 0; i < g.indices.length; i += 3) {
        const f: string[] = [];
        for (let k = 0; k < 3; k++) {
          const vi = g.indices[i + k];
          const n = xformNormal([g.normals[vi * 3], g.normals[vi * 3 + 1], g.normals[vi * 3 + 2]], opts);
          const nk = `${n[0]} ${n[1]} ${n[2]}`;
          let ni = nIndex.get(nk);
          if (ni === undefined) {
            normals.push(`vn ${nk}`);
            ni = normals.length;
            nIndex.set(nk, ni);
          }
          const ti = (atlas.index.get(g.rawColors[vi]) ?? 0) + 1;
          f.push(`${vBase + vi}/${ti}/${ni}`);
        }
        body.push(`f ${f.join(" ")}`);
      }
      vBase += vc;
    }
  }
  const obj = [...lines, ...normals, ...body].join("\n") + "\n";
  const mtl: string[] = [`# Creatorz materials`];
  for (const mi of usedMats) {
    const m = MATERIALS[mi] ?? MATERIALS[0];
    mtl.push(
      `newmtl ${m.id}`,
      `Ka 1 1 1`,
      `Kd 1 1 1`,
      `Ks ${fmt(m.metalness * 0.8 + 0.05)} ${fmt(m.metalness * 0.8 + 0.05)} ${fmt(m.metalness * 0.8 + 0.05)}`,
      `Ns ${fmt((1 - m.roughness) * 200 + 4)}`,
      `d ${fmt(m.opacity)}`,
      `illum 2`,
      `map_Kd ${base}_palette.png`,
    );
    if (m.emissive) mtl.push(`Ke 1 1 1`, `map_Ke ${base}_palette.png`);
    mtl.push("");
  }
  return [
    { name: `${base}.obj`, data: obj, mime: "text/plain" },
    { name: `${base}.mtl`, data: mtl.join("\n"), mime: "text/plain" },
    { name: `${base}_palette.png`, data: atlas.png(), mime: "image/png" },
  ];
}

function worldTriangles(project: Project, opts: ExportOptions) {
  const parts = exportParts(project, opts);
  const off = exportOffset(project, opts);
  const tris: { n: number[]; v: number[][]; c: number }[] = [];
  const verts: { p: number[]; c: number }[] = [];
  const faces: number[] = [];
  for (const part of parts) {
    const mesh = meshGrid(part.grid, { ao: false });
    for (const g of mesh.groups) {
      const base = verts.length;
      const vc = g.positions.length / 3;
      for (let i = 0; i < vc; i++)
        verts.push({ p: xform([g.positions[i * 3], g.positions[i * 3 + 1], g.positions[i * 3 + 2]], off, opts), c: g.rawColors[i] });
      for (let i = 0; i < g.indices.length; i += 3) {
        const a = g.indices[i],
          b = g.indices[i + 1],
          c = g.indices[i + 2];
        faces.push(base + a, base + b, base + c);
        tris.push({
          n: xformNormal([g.normals[a * 3], g.normals[a * 3 + 1], g.normals[a * 3 + 2]], opts),
          v: [verts[base + a].p, verts[base + b].p, verts[base + c].p],
          c: g.rawColors[a],
        });
      }
    }
  }
  return { tris, verts, faces };
}

export function buildSTL(project: Project, opts: ExportOptions): ExportFile[] {
  const { tris } = worldTriangles(project, opts);
  const buf = new ArrayBuffer(84 + tris.length * 50);
  const dv = new DataView(buf);
  const header = textBytes(`Creatorz STL ${project.meta.name}`.slice(0, 79));
  new Uint8Array(buf).set(header, 0);
  dv.setUint32(80, tris.length, true);
  let o = 84;
  for (const t of tris) {
    for (const n of t.n) {
      dv.setFloat32(o, n, true);
      o += 4;
    }
    for (const v of t.v)
      for (const c of v) {
        dv.setFloat32(o, c, true);
        o += 4;
      }
    dv.setUint16(o, 0, true);
    o += 2;
  }
  return [{ name: `${safeFileName(project.meta.name)}.stl`, data: new Uint8Array(buf), mime: "model/stl" }];
}

export function buildPLY(project: Project, opts: ExportOptions): ExportFile[] {
  const { verts, faces } = worldTriangles(project, opts);
  const header = [
    "ply",
    "format binary_little_endian 1.0",
    `comment Creatorz voxel export ${project.meta.name}`,
    `element vertex ${verts.length}`,
    "property float x",
    "property float y",
    "property float z",
    "property uchar red",
    "property uchar green",
    "property uchar blue",
    `element face ${faces.length / 3}`,
    "property list uchar int vertex_indices",
    "end_header",
    "",
  ].join("\n");
  const body = new ArrayBuffer(verts.length * 15 + (faces.length / 3) * 13);
  const dv = new DataView(body);
  let o = 0;
  for (const v of verts) {
    dv.setFloat32(o, v.p[0], true);
    dv.setFloat32(o + 4, v.p[1], true);
    dv.setFloat32(o + 8, v.p[2], true);
    const [r, g, b] = rgbOf(v.c);
    dv.setUint8(o + 12, r);
    dv.setUint8(o + 13, g);
    dv.setUint8(o + 14, b);
    o += 15;
  }
  for (let i = 0; i < faces.length; i += 3) {
    dv.setUint8(o, 3);
    dv.setInt32(o + 1, faces[i], true);
    dv.setInt32(o + 5, faces[i + 1], true);
    dv.setInt32(o + 9, faces[i + 2], true);
    o += 13;
  }
  return [{ name: `${safeFileName(project.meta.name)}.ply`, data: concatBytes([textBytes(header), new Uint8Array(body)]), mime: "application/octet-stream" }];
}

/** MagicaVoxel .vox (single model, Z-up, max 256³, 255 colors). */
export function buildVOX(project: Project, opts: ExportOptions): ExportFile[] {
  const parts = exportParts(project, opts);
  const merged = new Map<number, number>();
  for (const p of parts) for (const [k, v] of p.grid.map) merged.set(k, voxColor(v));
  if (!merged.size) throw new Error("Nothing to export");
  let x0 = Infinity,
    y0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity,
    z1 = -Infinity;
  for (const k of merged.keys()) {
    const [x, y, z] = unpackKey(k);
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    z0 = Math.min(z0, z);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
    z1 = Math.max(z1, z);
  }
  const sx = x1 - x0 + 1,
    sy = z1 - z0 + 1,
    sz = y1 - y0 + 1;
  if (sx > 256 || sy > 256 || sz > 256) throw new Error(`MagicaVoxel models are limited to 256³ (this asset is ${sx}x${sy}x${sz}).`);
  // palette (most frequent first, max 255)
  const freq = new Map<number, number>();
  for (const c of merged.values()) freq.set(c, (freq.get(c) ?? 0) + 1);
  const palette = [...freq.entries()].sort((a, b) => b[1] - a[1]).map((e) => e[0]).slice(0, 255);
  const palIndex = new Map<number, number>();
  palette.forEach((c, i) => palIndex.set(c, i + 1));
  const nearest = (c: number) => {
    let best = 1,
      bd = Infinity;
    palette.forEach((p, i) => {
      const d = colorDistance(p, c);
      if (d < bd) {
        bd = d;
        best = i + 1;
      }
    });
    palIndex.set(c, best);
    return best;
  };
  const n = merged.size;
  const xyzi = new Uint8Array(4 + n * 4);
  const dvx = new DataView(xyzi.buffer);
  dvx.setInt32(0, n, true);
  let o = 4;
  for (const [k, c] of merged) {
    const [x, y, z] = unpackKey(k);
    xyzi[o] = x - x0;
    xyzi[o + 1] = z1 - z; // our -Z (front) -> +Y, keeps handedness (rotation, not mirror)
    xyzi[o + 2] = y - y0;
    xyzi[o + 3] = palIndex.get(c) ?? nearest(c);
    o += 4;
  }
  const rgba = new Uint8Array(1024);
  for (let i = 0; i < 256; i++) {
    const c = palette[i] ?? 0x000000;
    const [r, g, b] = rgbOf(c);
    rgba[i * 4] = r;
    rgba[i * 4 + 1] = g;
    rgba[i * 4 + 2] = b;
    rgba[i * 4 + 3] = 255;
  }
  const size = new Uint8Array(12);
  const dvs = new DataView(size.buffer);
  dvs.setInt32(0, sx, true);
  dvs.setInt32(4, sy, true);
  dvs.setInt32(8, sz, true);
  const chunk = (id: string, content: Uint8Array, children: Uint8Array = new Uint8Array(0)) => {
    const h = new Uint8Array(12);
    const dv = new DataView(h.buffer);
    for (let i = 0; i < 4; i++) h[i] = id.charCodeAt(i);
    dv.setInt32(4, content.length, true);
    dv.setInt32(8, children.length, true);
    return concatBytes([h, content, children]);
  };
  const children = concatBytes([chunk("SIZE", size), chunk("XYZI", xyzi), chunk("RGBA", rgba)]);
  const main = chunk("MAIN", new Uint8Array(0), children);
  const head = new Uint8Array(8);
  head.set(textBytes("VOX "), 0);
  new DataView(head.buffer).setInt32(4, 150, true);
  void packKey;
  return [{ name: `${safeFileName(project.meta.name)}.vox`, data: concatBytes([head, main]), mime: "application/octet-stream" }];
}
