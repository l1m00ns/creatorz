import type { Vec3 } from "./types";

export const COORD_LIMIT = 1000;
const OFF = 1024;
const SPAN = 2048;
const COLOR_SPAN = 16777216; // 2^24

export const packKey = (x: number, y: number, z: number) => ((x + OFF) * SPAN + (y + OFF)) * SPAN + (z + OFF);

export function unpackKey(k: number): Vec3 {
  const z = (k % SPAN) - OFF;
  const t = Math.floor(k / SPAN);
  const y = (t % SPAN) - OFF;
  const x = Math.floor(t / SPAN) - OFF;
  return [x, y, z];
}

export const packVoxel = (color: number, matIdx: number) => matIdx * COLOR_SPAN + (color & 0xffffff);
export const voxColor = (v: number) => v % COLOR_SPAN;
export const voxMat = (v: number) => Math.floor(v / COLOR_SPAN);

export const inLimit = (x: number, y: number, z: number) =>
  Math.abs(x) <= COORD_LIMIT && Math.abs(y) <= COORD_LIMIT && Math.abs(z) <= COORD_LIMIT;

export interface Bounds {
  min: Vec3;
  max: Vec3; // inclusive voxel coords
}

export class VoxelGrid {
  map = new Map<number, number>();

  get size() {
    return this.map.size;
  }
  get(x: number, y: number, z: number) {
    return this.map.get(packKey(x, y, z));
  }
  has(x: number, y: number, z: number) {
    return this.map.has(packKey(x, y, z));
  }
  set(x: number, y: number, z: number, v: number) {
    this.map.set(packKey(x, y, z), v);
  }
  delete(x: number, y: number, z: number) {
    return this.map.delete(packKey(x, y, z));
  }
  clear() {
    this.map.clear();
  }
  forEach(fn: (x: number, y: number, z: number, v: number, key: number) => void) {
    for (const [k, v] of this.map) {
      const [x, y, z] = unpackKey(k);
      fn(x, y, z, v, k);
    }
  }
  bounds(): Bounds | null {
    if (this.map.size === 0) return null;
    let x0 = Infinity,
      y0 = Infinity,
      z0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity,
      z1 = -Infinity;
    for (const k of this.map.keys()) {
      const [x, y, z] = unpackKey(k);
      if (x < x0) x0 = x;
      if (y < y0) y0 = y;
      if (z < z0) z0 = z;
      if (x > x1) x1 = x;
      if (y > y1) y1 = y;
      if (z > z1) z1 = z;
    }
    return { min: [x0, y0, z0], max: [x1, y1, z1] };
  }
  clone() {
    const g = new VoxelGrid();
    g.map = new Map(this.map);
    return g;
  }
  toFlat(): number[] {
    const out: number[] = [];
    for (const [k, v] of this.map) {
      const [x, y, z] = unpackKey(k);
      out.push(x, y, z, v);
    }
    return out;
  }
  static fromFlat(flat: number[]) {
    const g = new VoxelGrid();
    for (let i = 0; i + 3 < flat.length; i += 4) g.set(flat[i], flat[i + 1], flat[i + 2], flat[i + 3]);
    return g;
  }
}

export function mergeBounds(a: Bounds | null, b: Bounds | null): Bounds | null {
  if (!a) return b;
  if (!b) return a;
  return {
    min: [Math.min(a.min[0], b.min[0]), Math.min(a.min[1], b.min[1]), Math.min(a.min[2], b.min[2])],
    max: [Math.max(a.max[0], b.max[0]), Math.max(a.max[1], b.max[1]), Math.max(a.max[2], b.max[2])],
  };
}

export const NEIGHBORS6: Vec3[] = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];
