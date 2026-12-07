import { VoxelGrid, packKey, unpackKey } from "./grid";

export interface VoxBox {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  value: number;
}

/** Greedy 3D box merging: same value voxels become as few boxes as possible (Roblox Parts). */
export function greedyBoxes(grid: VoxelGrid): VoxBox[] {
  const remaining = new Map(grid.map);
  const keys = [...remaining.keys()].sort((a, b) => a - b); // packed key order = x, then y, then z
  const out: VoxBox[] = [];
  const same = (x: number, y: number, z: number, v: number) => remaining.get(packKey(x, y, z)) === v;
  for (const k of keys) {
    const v = remaining.get(k);
    if (v === undefined) continue;
    const [x, y, z] = unpackKey(k);
    // grow along z (fastest varying in key order)
    let sz = 1;
    while (same(x, y, z + sz, v)) sz++;
    // grow along y
    let sy = 1;
    growY: while (true) {
      for (let dz = 0; dz < sz; dz++) if (!same(x, y + sy, z + dz, v)) break growY;
      sy++;
    }
    // grow along x
    let sx = 1;
    growX: while (true) {
      for (let dy = 0; dy < sy; dy++) for (let dz = 0; dz < sz; dz++) if (!same(x + sx, y + dy, z + dz, v)) break growX;
      sx++;
    }
    for (let dx = 0; dx < sx; dx++)
      for (let dy = 0; dy < sy; dy++) for (let dz = 0; dz < sz; dz++) remaining.delete(packKey(x + dx, y + dy, z + dz));
    out.push({ x, y, z, sx, sy, sz, value: v });
  }
  return out;
}
