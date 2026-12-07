import type { Vec3 } from "./types";

/**
 * Automatic skin weights by heat diffusion (Baran & Popović, "Pinocchio", the same idea as Blender's
 * automatic weights): each bone heats the surface points it is closest to, and the heat spreads along
 * the mesh. Solved with a Jacobi-preconditioned conjugate gradient on the welded vertex graph.
 */

export interface BoneSegment {
  id: string;
  head: Vec3;
  tail: Vec3;
}

export interface SkinResult {
  indices: Uint16Array;
  weights: Float32Array;
}

const MAX_NODES = 30000;
const MAX_ITER = 64;
const TOLERANCE = 1e-3;

function distToSegment(px: number, py: number, pz: number, b: BoneSegment) {
  const ax = b.head[0], ay = b.head[1], az = b.head[2];
  const dx = b.tail[0] - ax, dy = b.tail[1] - ay, dz = b.tail[2] - az;
  const len2 = dx * dx + dy * dy + dz * dz;
  const t = len2 > 1e-9 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy + (pz - az) * dz) / len2)) : 0;
  const qx = px - (ax + dx * t), qy = py - (ay + dy * t), qz = pz - (az + dz * t);
  return Math.sqrt(qx * qx + qy * qy + qz * qz);
}

/** Merges duplicate vertices (and clusters very dense meshes) into graph nodes. */
function buildGraph(positions: Float32Array, indices: Uint32Array) {
  const count = positions.length / 3;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < count; i++)
    for (let k = 0; k < 3; k++) {
      const v = positions[i * 3 + k];
      if (v < min[k]) min[k] = v;
      if (v > max[k]) max[k] = v;
    }
  const diag = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) || 1;
  let cell = diag * 1e-4;
  // coarsen until the graph is small enough to solve interactively
  let nodeOf = new Int32Array(count);
  let nodes = 0;
  for (let attempt = 0; attempt < 8; attempt++) {
    const cells = new Map<string, number>();
    nodes = 0;
    for (let i = 0; i < count; i++) {
      const key = `${Math.round(positions[i * 3] / cell)},${Math.round(positions[i * 3 + 1] / cell)},${Math.round(positions[i * 3 + 2] / cell)}`;
      let n = cells.get(key);
      if (n === undefined) {
        n = nodes++;
        cells.set(key, n);
      }
      nodeOf[i] = n;
    }
    if (nodes <= MAX_NODES) break;
    cell *= Math.max(1.4, Math.cbrt(nodes / MAX_NODES));
    nodeOf = new Int32Array(count);
  }
  const pos = new Float64Array(nodes * 3);
  const hits = new Uint32Array(nodes);
  for (let i = 0; i < count; i++) {
    const n = nodeOf[i];
    pos[n * 3] += positions[i * 3];
    pos[n * 3 + 1] += positions[i * 3 + 1];
    pos[n * 3 + 2] += positions[i * 3 + 2];
    hits[n]++;
  }
  for (let n = 0; n < nodes; n++) {
    pos[n * 3] /= hits[n];
    pos[n * 3 + 1] /= hits[n];
    pos[n * 3 + 2] /= hits[n];
  }
  // unique undirected edges, as sorted (low, high) pairs
  const edgeSet = new Set<number>();
  const pairKey = (a: number, b: number) => (a < b ? a * nodes + b : b * nodes + a);
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const a = nodeOf[indices[t]], b = nodeOf[indices[t + 1]], c = nodeOf[indices[t + 2]];
    if (a !== b) edgeSet.add(pairKey(a, b));
    if (b !== c) edgeSet.add(pairKey(b, c));
    if (a !== c) edgeSet.add(pairKey(a, c));
  }
  const degree = new Uint32Array(nodes + 1);
  for (const e of edgeSet) {
    degree[Math.floor(e / nodes)]++;
    degree[e % nodes]++;
  }
  const start = new Uint32Array(nodes + 1);
  for (let n = 0; n < nodes; n++) start[n + 1] = start[n] + degree[n];
  const next = start.slice();
  const nbr = new Uint32Array(start[nodes]);
  const wgt = new Float64Array(start[nodes]);
  const diagL = new Float64Array(nodes);
  for (const e of edgeSet) {
    const a = Math.floor(e / nodes), b = e % nodes;
    const len2 = Math.max(1e-10, (pos[a * 3] - pos[b * 3]) ** 2 + (pos[a * 3 + 1] - pos[b * 3 + 1]) ** 2 + (pos[a * 3 + 2] - pos[b * 3 + 2]) ** 2);
    const w = 1 / len2;
    nbr[next[a]] = b;
    wgt[next[a]++] = w;
    nbr[next[b]] = a;
    wgt[next[b]++] = w;
    diagL[a] += w;
    diagL[b] += w;
  }
  return { nodeOf, nodes, pos, start, nbr, wgt, diagL };
}

/** Solves (L + H) x = rhs. */
function solve(g: ReturnType<typeof buildGraph>, heat: Float64Array, rhs: Float64Array, x: Float64Array) {
  const n = g.nodes;
  const r = new Float64Array(n);
  const z = new Float64Array(n);
  const p = new Float64Array(n);
  const ap = new Float64Array(n);
  const M = new Float64Array(n);
  for (let i = 0; i < n; i++) M[i] = 1 / (g.diagL[i] + heat[i] || 1);
  x.fill(0);
  let rz = 0;
  let norm = 0;
  for (let i = 0; i < n; i++) {
    r[i] = rhs[i];
    z[i] = M[i] * r[i];
    p[i] = z[i];
    rz += r[i] * z[i];
    norm += r[i] * r[i];
  }
  const stop = TOLERANCE * TOLERANCE * Math.max(norm, 1e-20);
  for (let it = 0; it < MAX_ITER; it++) {
    let pAp = 0;
    for (let i = 0; i < n; i++) {
      let v = (g.diagL[i] + heat[i]) * p[i];
      for (let k = g.start[i]; k < g.start[i + 1]; k++) v -= g.wgt[k] * p[g.nbr[k]];
      ap[i] = v;
      pAp += p[i] * v;
    }
    if (pAp <= 0) break;
    const alpha = rz / pAp;
    let rr = 0;
    let rzNew = 0;
    for (let i = 0; i < n; i++) {
      x[i] += alpha * p[i];
      r[i] -= alpha * ap[i];
      rr += r[i] * r[i];
      z[i] = M[i] * r[i];
      rzNew += r[i] * z[i];
    }
    if (rr < stop) break;
    const beta = rzNew / rz;
    rz = rzNew;
    for (let i = 0; i < n; i++) p[i] = z[i] + beta * p[i];
  }
}

export async function computeSkin(positions: Float32Array, indices: Uint32Array, bones: BoneSegment[], onProgress?: (done: number, total: number) => void): Promise<SkinResult> {
  const count = positions.length / 3;
  const outIdx = new Uint16Array(count * 4);
  const outWgt = new Float32Array(count * 4);
  if (!bones.length) return { indices: outIdx, weights: outWgt };
  const g = buildGraph(positions, indices);
  const n = g.nodes;
  // nearest bone of each node: the heat sources
  const dist = new Float64Array(n);
  const nearest = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    let best = Infinity;
    let at = 0;
    for (let b = 0; b < bones.length; b++) {
      const d = distToSegment(g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2], bones[b]);
      if (d < best) {
        best = d;
        at = b;
      }
    }
    dist[i] = Math.max(best, 1e-4);
    nearest[i] = at;
  }
  const heat = new Float64Array(n);
  for (let i = 0; i < n; i++) heat[i] = 1 / (dist[i] * dist[i]);
  // for each node, the 4 strongest bones
  const topW = new Float32Array(n * 4);
  const topB = new Int16Array(n * 4).fill(-1);
  const rhs = new Float64Array(n);
  const x = new Float64Array(n);
  for (let b = 0; b < bones.length; b++) {
    let any = false;
    for (let i = 0; i < n; i++) {
      const hot = nearest[i] === b;
      rhs[i] = hot ? heat[i] : 0;
      if (hot) any = true;
    }
    onProgress?.(b, bones.length);
    if (!any) continue;
    solve(g, heat, rhs, x);
    for (let i = 0; i < n; i++) {
      const w = x[i];
      if (w <= 0.005) continue;
      let lowest = 0;
      for (let k = 1; k < 4; k++) if (topW[i * 4 + k] < topW[i * 4 + lowest]) lowest = k;
      if (w > topW[i * 4 + lowest]) {
        topW[i * 4 + lowest] = w;
        topB[i * 4 + lowest] = b;
      }
    }
    // large meshes: keep the interface responsive
    if (n > 4000) await new Promise((r) => setTimeout(r));
  }
  for (let v = 0; v < count; v++) {
    const i = g.nodeOf[v];
    let sum = 0;
    for (let k = 0; k < 4; k++) if (topB[i * 4 + k] >= 0) sum += topW[i * 4 + k];
    if (sum <= 1e-6) {
      outIdx[v * 4] = nearest[i];
      outWgt[v * 4] = 1;
      continue;
    }
    for (let k = 0; k < 4; k++) {
      if (topB[i * 4 + k] < 0) continue;
      outIdx[v * 4 + k] = topB[i * 4 + k];
      outWgt[v * 4 + k] = topW[i * 4 + k] / sum;
    }
  }
  onProgress?.(bones.length, bones.length);
  return { indices: outIdx, weights: outWgt };
}
