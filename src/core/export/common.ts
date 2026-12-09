import type { Part, Project, Vec3 } from "../types";
import { projectBounds, topoParts } from "../project";
import { encodePNG } from "../png";
import { rgbOf } from "../color";
import { voxColor } from "../grid";

export type ExportFormat =
  | "glb"
  | "gltf"
  | "obj"
  | "stl"
  | "ply"
  | "vox"
  | "rbxmx"
  | "rbxmx_rig"
  | "lua"
  | "png"
  | "webm"
  | "creatorz";

export interface ExportOptions {
  /** Units per voxel (meters for mesh formats, studs for Roblox formats). */
  scale: number;
  center: "none" | "bottom" | "center";
  forward: "-z" | "+z";
  includeAnimations: boolean;
  fps: number;
  bakeAO: boolean;
  onlyVisible: boolean;
  mergeParts: boolean;
  /** Roblox: sample animations into linear keyframes (exact) instead of native easing styles. */
  bakeAnimations: boolean;
  /** Roblox: CanCollide on generated parts */
  collisions: boolean;
  /** Showcase video: frame size and timing. */
  videoWidth: number;
  videoHeight: number;
  videoClipSeconds: number;
  videoTitle: boolean;
  videoOutro: boolean;
}

export const DEFAULT_EXPORT_OPTIONS: ExportOptions = {
  scale: 0.1,
  center: "bottom",
  forward: "-z",
  includeAnimations: true,
  fps: 30,
  bakeAO: false,
  onlyVisible: true,
  mergeParts: false,
  bakeAnimations: true,
  collisions: false,
  videoWidth: 1280,
  videoHeight: 720,
  videoClipSeconds: 5,
  videoTitle: true,
  videoOutro: true,
};

export interface ExportFile {
  name: string;
  data: Uint8Array | string;
  mime?: string;
}

export function exportParts(project: Project, opts: ExportOptions): Part[] {
  const hidden = new Set<string>();
  if (opts.onlyVisible) {
    // a hidden parent hides its children too
    for (const p of topoParts(project)) if (!p.visible || (p.parentId && hidden.has(p.parentId))) hidden.add(p.id);
  }
  return topoParts(project).filter((p) => !hidden.has(p.id));
}

/** Translation (voxel units) applied to the whole asset before scaling. */
export function exportOffset(project: Project, opts: ExportOptions): Vec3 {
  const b = projectBounds(project, opts.onlyVisible);
  if (!b || opts.center === "none") return [0, 0, 0];
  const cx = (b.min[0] + b.max[0] + 1) / 2;
  const cz = (b.min[2] + b.max[2] + 1) / 2;
  if (opts.center === "bottom") return [-cx, -b.min[1], -cz];
  const cy = (b.min[1] + b.max[1] + 1) / 2;
  return [-cx, -cy, -cz];
}

/** Apply offset + scale + forward flip to a point. */
export function xform(p: Vec3 | number[], off: Vec3, opts: ExportOptions): Vec3 {
  let x = (p[0] + off[0]) * opts.scale;
  const y = (p[1] + off[1]) * opts.scale;
  let z = (p[2] + off[2]) * opts.scale;
  if (opts.forward === "+z") {
    x = -x;
    z = -z;
  }
  return [x, y, z];
}

export function xformNormal(n: number[], opts: ExportOptions): Vec3 {
  return opts.forward === "+z" ? [-n[0], n[1], -n[2]] : [n[0], n[1], n[2]];
}

/** Palette texture atlas: each color is a 4x4 texel block; UVs point to block centers. */
export class PaletteAtlas {
  colors: number[];
  index = new Map<number, number>();
  cell = 4;
  cols: number;
  size: number;
  constructor(colors: Iterable<number>) {
    this.colors = [...new Set(colors)];
    if (!this.colors.length) this.colors.push(0xffffff);
    this.colors.forEach((c, i) => this.index.set(c, i));
    this.cols = Math.ceil(Math.sqrt(this.colors.length));
    let s = 4;
    while (s < this.cols * this.cell) s *= 2;
    this.size = s;
  }
  /** glTF convention (v grows downward). */
  uv(color: number): [number, number] {
    const i = this.index.get(color) ?? 0;
    const col = i % this.cols,
      row = Math.floor(i / this.cols);
    return [(col * this.cell + this.cell / 2) / this.size, (row * this.cell + this.cell / 2) / this.size];
  }
  png(): Uint8Array {
    const S = this.size;
    const rgba = new Uint8Array(S * S * 4);
    // fill with first color to avoid black bleeding on mip/linear sampling
    const [fr, fg, fb] = rgbOf(this.colors[0]);
    for (let i = 0; i < S * S; i++) {
      rgba[i * 4] = fr;
      rgba[i * 4 + 1] = fg;
      rgba[i * 4 + 2] = fb;
      rgba[i * 4 + 3] = 255;
    }
    this.colors.forEach((c, i) => {
      const [r, g, b] = rgbOf(c);
      const col = i % this.cols,
        row = Math.floor(i / this.cols);
      for (let y = 0; y < this.cell; y++)
        for (let x = 0; x < this.cell; x++) {
          const px = col * this.cell + x,
            py = row * this.cell + y;
          const o = (py * S + px) * 4;
          rgba[o] = r;
          rgba[o + 1] = g;
          rgba[o + 2] = b;
          rgba[o + 3] = 255;
        }
    });
    return encodePNG(S, S, rgba);
  }
}

export function collectColors(parts: Part[]): number[] {
  const set = new Set<number>();
  for (const p of parts) for (const v of p.grid.map.values()) set.add(voxColor(v));
  return [...set];
}

export const safeFileName = (s: string) => (s || "asset").replace(/[^\w\-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 60) || "asset";

export const fmt = (n: number, d = 4) => {
  const s = (+n.toFixed(d)).toString();
  return s === "-0" ? "0" : s;
};
