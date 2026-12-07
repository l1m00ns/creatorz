import { VoxelGrid, voxColor, voxMat } from "./grid";
import { isTransparentMat } from "./types";
import { linearRgb } from "./color";

/**
 * Greedy voxel mesher (Lysenko style) with per-vertex ambient occlusion.
 * Produces one geometry group per material index. Positions are in voxel units
 * (voxel x occupies [x, x+1]).
 */
export interface MeshGroup {
  material: number;
  positions: number[];
  normals: number[];
  /** linear RGB, AO pre-multiplied when ao=true */
  colors: number[];
  /** raw 24-bit sRGB color per vertex (for palette UV mapping) */
  rawColors: number[];
  /** per-vertex AO level 0..3 (3 = fully lit) */
  ao: number[];
  indices: number[];
}

export interface MeshData {
  groups: MeshGroup[];
  triangles: number;
}

const AO_CURVE = [0.42, 0.62, 0.82, 1.0];

export function meshGrid(grid: VoxelGrid, opts: { ao?: boolean; offset?: [number, number, number] } = {}): MeshData {
  const useAO = opts.ao !== false;
  const b = grid.bounds();
  if (!b) return { groups: [], triangles: 0 };
  // padding of 1 on each side so neighbour lookups never go out of range
  const min = [b.min[0] - 1, b.min[1] - 1, b.min[2] - 1];
  const dims = [b.max[0] - b.min[0] + 3, b.max[1] - b.min[1] + 3, b.max[2] - b.min[2] + 3];
  const sx = dims[0],
    sxy = dims[0] * dims[1];
  const total = sxy * dims[2];
  if (total > 64_000_000) throw new Error("Model too large to mesh (bounding box exceeds 64M cells)");
  const vol = new Int32Array(total); // value + 1, 0 = empty
  grid.forEach((x, y, z, v) => {
    vol[x - min[0] + (y - min[1]) * sx + (z - min[2]) * sxy] = v + 1;
  });
  const at = (x: number, y: number, z: number) => {
    if (x < 0 || y < 0 || z < 0 || x >= dims[0] || y >= dims[1] || z >= dims[2]) return 0;
    return vol[x + y * sx + z * sxy];
  };
  const solid = (x: number, y: number, z: number) => at(x, y, z) !== 0;

  const groups = new Map<number, MeshGroup>();
  const group = (mat: number) => {
    let g = groups.get(mat);
    if (!g) {
      g = { material: mat, positions: [], normals: [], colors: [], rawColors: [], ao: [], indices: [] };
      groups.set(mat, g);
    }
    return g;
  };
  const off = opts.offset ?? [0, 0, 0];
  let triangles = 0;

  const x = [0, 0, 0];
  const q = [0, 0, 0];
  for (let d = 0; d < 3; d++) {
    const u = (d + 1) % 3;
    const v = (d + 2) % 3;
    const W = dims[u],
      H = dims[v];
    const maskVal = new Int32Array(W * H); // signed: + face toward +d, - face toward -d
    const maskAO = new Int32Array(W * H);
    q[0] = q[1] = q[2] = 0;
    q[d] = 1;
    for (x[d] = -1; x[d] < dims[d]; ) {
      let n = 0;
      for (x[v] = 0; x[v] < H; x[v]++) {
        for (x[u] = 0; x[u] < W; x[u]++, n++) {
          const a = x[d] >= 0 ? at(x[0], x[1], x[2]) : 0;
          const bb = x[d] < dims[d] - 1 ? at(x[0] + q[0], x[1] + q[1], x[2] + q[2]) : 0;
          let val = 0;
          let aoKey = 0;
          if (a && faceVisible(a, bb)) {
            val = a;
            if (useAO) aoKey = computeAO(solid, x[0] + q[0], x[1] + q[1], x[2] + q[2], u, v);
          } else if (bb && faceVisible(bb, a)) {
            val = -bb;
            if (useAO) aoKey = computeAO(solid, x[0], x[1], x[2], u, v);
          }
          maskVal[n] = val;
          maskAO[n] = aoKey;
        }
      }
      x[d]++;
      // greedy merge
      n = 0;
      for (let j = 0; j < H; j++) {
        for (let i = 0; i < W; ) {
          const c = maskVal[n];
          if (c !== 0) {
            const ak = maskAO[n];
            let w = 1;
            while (i + w < W && maskVal[n + w] === c && maskAO[n + w] === ak) w++;
            let h = 1;
            outer: for (; j + h < H; h++) {
              for (let k = 0; k < w; k++) {
                const idx = n + k + h * W;
                if (maskVal[idx] !== c || maskAO[idx] !== ak) break outer;
              }
            }
            // emit quad
            const pos = [0, 0, 0];
            pos[d] = x[d];
            pos[u] = i;
            pos[v] = j;
            const du = [0, 0, 0];
            du[u] = w;
            const dv = [0, 0, 0];
            dv[v] = h;
            const value = Math.abs(c) - 1;
            const mat = voxMat(value);
            const col = voxColor(value);
            const lin = linearRgb(col);
            const g = group(mat);
            const base = g.positions.length / 3;
            const corners = [
              [pos[0], pos[1], pos[2]],
              [pos[0] + du[0], pos[1] + du[1], pos[2] + du[2]],
              [pos[0] + du[0] + dv[0], pos[1] + du[1] + dv[1], pos[2] + du[2] + dv[2]],
              [pos[0] + dv[0], pos[1] + dv[1], pos[2] + dv[2]],
            ];
            const aoc = [ak & 3, (ak >> 2) & 3, (ak >> 4) & 3, (ak >> 6) & 3];
            const nrm = [0, 0, 0];
            nrm[d] = c > 0 ? 1 : -1;
            for (let k = 0; k < 4; k++) {
              g.positions.push(corners[k][0] + min[0] + off[0], corners[k][1] + min[1] + off[1], corners[k][2] + min[2] + off[2]);
              g.normals.push(nrm[0], nrm[1], nrm[2]);
              const f = useAO ? AO_CURVE[aoc[k]] : 1;
              g.colors.push(lin[0] * f, lin[1] * f, lin[2] * f);
              g.rawColors.push(col);
              g.ao.push(useAO ? aoc[k] : 3);
            }
            const flip = useAO && aoc[0] + aoc[2] < aoc[1] + aoc[3];
            if (c > 0) {
              if (!flip) g.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
              else g.indices.push(base, base + 1, base + 3, base + 1, base + 2, base + 3);
            } else {
              if (!flip) g.indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
              else g.indices.push(base, base + 3, base + 1, base + 1, base + 3, base + 2);
            }
            triangles += 2;
            // clear mask
            for (let l = 0; l < h; l++) for (let k = 0; k < w; k++) maskVal[n + k + l * W] = 0;
            i += w;
            n += w;
          } else {
            i++;
            n++;
          }
        }
      }
    }
  }
  return { groups: [...groups.values()], triangles };
}

function faceVisible(self: number, other: number) {
  if (!other) return true;
  const sm = voxMat(self - 1);
  const om = voxMat(other - 1);
  if (isTransparentMat(om) && sm !== om) return true;
  return false;
}

/**
 * AO for a face whose outward neighbour cell is (nx,ny,nz), in the plane spanned by axes u,v.
 * Corners ordered (u-,v-), (u+,v-), (u+,v+), (u-,v+); 2 bits each, 3 = no occlusion.
 */
function computeAO(
  solid: (x: number, y: number, z: number) => boolean,
  nx: number,
  ny: number,
  nz: number,
  u: number,
  v: number,
) {
  const p = [nx, ny, nz];
  const s = (du: number, dv: number) => {
    const c = [p[0], p[1], p[2]];
    c[u] += du;
    c[v] += dv;
    return solid(c[0], c[1], c[2]) ? 1 : 0;
  };
  const corner = (su: number, sv: number) => {
    const s1 = s(su, 0);
    const s2 = s(0, sv);
    if (s1 && s2) return 0;
    return 3 - (s1 + s2 + s(su, sv));
  };
  const a0 = corner(-1, -1);
  const a1 = corner(1, -1);
  const a2 = corner(1, 1);
  const a3 = corner(-1, 1);
  return a0 | (a1 << 2) | (a2 << 4) | (a3 << 6);
}
