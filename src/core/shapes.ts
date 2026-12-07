import type { Vec3 } from "./types";

export type Emit = (x: number, y: number, z: number) => void;
export type Axis = "x" | "y" | "z";
export const AXIS_INDEX: Record<Axis, number> = { x: 0, y: 1, z: 2 };

const MAX_CELLS = 6_000_000;

function guardVolume(a: number, b: number, c: number) {
  if (a * b * c > MAX_CELLS) throw new Error(`Shape too large (${a}x${b}x${c}). Keep shapes under ~6M cells.`);
}

export function box(min: Vec3, max: Vec3, emit: Emit, opts: { hollow?: boolean; wall?: number; open?: string[] } = {}) {
  const x0 = Math.round(Math.min(min[0], max[0])),
    x1 = Math.round(Math.max(min[0], max[0]));
  const y0 = Math.round(Math.min(min[1], max[1])),
    y1 = Math.round(Math.max(min[1], max[1]));
  const z0 = Math.round(Math.min(min[2], max[2])),
    z1 = Math.round(Math.max(min[2], max[2]));
  guardVolume(x1 - x0 + 1, y1 - y0 + 1, z1 - z0 + 1);
  const t = Math.max(1, Math.round(opts.wall ?? 1));
  const open = new Set((opts.open ?? []).map((s) => s.toLowerCase()));
  for (let x = x0; x <= x1; x++)
    for (let y = y0; y <= y1; y++)
      for (let z = z0; z <= z1; z++) {
        if (opts.hollow) {
          const shell =
            (!open.has("-x") && !open.has("left") && x < x0 + t) ||
            (!open.has("+x") && !open.has("right") && x > x1 - t) ||
            (!open.has("-y") && !open.has("bottom") && y < y0 + t) ||
            (!open.has("+y") && !open.has("top") && y > y1 - t) ||
            (!open.has("-z") && !open.has("front") && z < z0 + t) ||
            (!open.has("+z") && !open.has("back") && z > z1 - t);
          if (!shell) continue;
        }
        emit(x, y, z);
      }
}

export function ellipsoid(
  center: Vec3,
  radius: Vec3,
  emit: Emit,
  opts: { hollow?: boolean; thickness?: number; half?: string } = {},
) {
  const [cx, cy, cz] = center;
  const [rx, ry, rz] = radius.map((r) => Math.max(0, r)) as Vec3;
  const ex = rx + 0.5,
    ey = ry + 0.5,
    ez = rz + 0.5;
  const t = Math.max(1, opts.thickness ?? 1);
  const ix = Math.max(0.01, rx - t + 0.5),
    iy = Math.max(0.01, ry - t + 0.5),
    iz = Math.max(0.01, rz - t + 0.5);
  const x0 = Math.floor(cx - ex),
    x1 = Math.ceil(cx + ex);
  const y0 = Math.floor(cy - ey),
    y1 = Math.ceil(cy + ey);
  const z0 = Math.floor(cz - ez),
    z1 = Math.ceil(cz + ez);
  guardVolume(x1 - x0 + 1, y1 - y0 + 1, z1 - z0 + 1);
  const half = opts.half?.toLowerCase();
  for (let x = x0; x <= x1; x++)
    for (let y = y0; y <= y1; y++)
      for (let z = z0; z <= z1; z++) {
        const dx = x - cx,
          dy = y - cy,
          dz = z - cz;
        const d = (dx / ex) ** 2 + (dy / ey) ** 2 + (dz / ez) ** 2;
        if (d > 1) continue;
        if (opts.hollow && rx - t >= 0 && ry - t >= 0 && rz - t >= 0) {
          const di = (dx / ix) ** 2 + (dy / iy) ** 2 + (dz / iz) ** 2;
          if (di <= 1) continue;
        }
        if (half) {
          if (half === "+y" && dy < 0) continue;
          if (half === "-y" && dy > 0) continue;
          if (half === "+x" && dx < 0) continue;
          if (half === "-x" && dx > 0) continue;
          if (half === "+z" && dz < 0) continue;
          if (half === "-z" && dz > 0) continue;
        }
        emit(x, y, z);
      }
}

/** Cylinder / cone / frustum along an axis starting at `base` (center of the first layer). */
export function cylinder(
  base: Vec3,
  axis: Axis,
  height: number,
  radiusBottom: number,
  radiusTop: number,
  emit: Emit,
  opts: { hollow?: boolean; thickness?: number; direction?: 1 | -1; capped?: boolean } = {},
) {
  const a = AXIS_INDEX[axis];
  const u = (a + 1) % 3,
    v = (a + 2) % 3;
  const h = Math.max(1, Math.round(Math.abs(height)));
  const dir = opts.direction ?? (height < 0 ? -1 : 1);
  const t = Math.max(1, opts.thickness ?? 1);
  const rMax = Math.max(radiusBottom, radiusTop) + 1;
  guardVolume(h, 2 * rMax + 1, 2 * rMax + 1);
  for (let i = 0; i < h; i++) {
    const f = h === 1 ? 0 : i / (h - 1);
    const r = radiusBottom + (radiusTop - radiusBottom) * f;
    const er = r + 0.5;
    const ir = r - t + 0.5;
    const cap = opts.capped && (i === 0 || i === h - 1);
    for (let du = Math.floor(-er) - 1; du <= Math.ceil(er) + 1; du++)
      for (let dv = Math.floor(-er) - 1; dv <= Math.ceil(er) + 1; dv++) {
        const cu = Math.round(base[u] + du),
          cv = Math.round(base[v] + dv);
        const ou = cu - base[u],
          ov = cv - base[v];
        const d2 = ou * ou + ov * ov;
        if (d2 > er * er) continue;
        if (opts.hollow && !cap && ir > 0 && d2 <= ir * ir) continue;
        const p = [0, 0, 0];
        p[a] = Math.round(base[a]) + i * dir;
        p[u] = cu;
        p[v] = cv;
        emit(p[0], p[1], p[2]);
      }
  }
}

export function torus(center: Vec3, axis: Axis, major: number, minor: number, emit: Emit) {
  const a = AXIS_INDEX[axis];
  const u = (a + 1) % 3,
    v = (a + 2) % 3;
  const R = major + minor + 1;
  const lo = [0, 0, 0],
    hi = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    const ext = k === a ? minor + 1 : R;
    lo[k] = Math.floor(center[k] - ext);
    hi[k] = Math.ceil(center[k] + ext);
  }
  guardVolume(hi[0] - lo[0] + 1, hi[1] - lo[1] + 1, hi[2] - lo[2] + 1);
  const er = minor + 0.5;
  for (let x = lo[0]; x <= hi[0]; x++)
    for (let y = lo[1]; y <= hi[1]; y++)
      for (let z = lo[2]; z <= hi[2]; z++) {
        const p = [x - center[0], y - center[1], z - center[2]];
        const q = Math.sqrt(p[u] * p[u] + p[v] * p[v]) - major;
        if (q * q + p[a] * p[a] <= er * er) emit(x, y, z);
      }
}

/** Thick 3D line from a to b. */
export function line(a: Vec3, b: Vec3, radius: number, emit: Emit) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const steps = Math.max(1, Math.ceil(len * 3));
  const seen = new Set<string>();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const p: Vec3 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    stampSphere(p, radius, emit, seen);
  }
}

function stampSphere(p: Vec3, r: number, emit: Emit, seen: Set<string>) {
  if (r <= 0.01) {
    const x = Math.round(p[0]),
      y = Math.round(p[1]),
      z = Math.round(p[2]);
    const k = `${x},${y},${z}`;
    if (!seen.has(k)) {
      seen.add(k);
      emit(x, y, z);
    }
    return;
  }
  const er = r + 0.5;
  for (let x = Math.floor(p[0] - er); x <= Math.ceil(p[0] + er); x++)
    for (let y = Math.floor(p[1] - er); y <= Math.ceil(p[1] + er); y++)
      for (let z = Math.floor(p[2] - er); z <= Math.ceil(p[2] + er); z++) {
        const d2 = (x - p[0]) ** 2 + (y - p[1]) ** 2 + (z - p[2]) ** 2;
        if (d2 > er * er) continue;
        const k = `${x},${y},${z}`;
        if (seen.has(k)) continue;
        seen.add(k);
        emit(x, y, z);
      }
}

function catmull(p0: number, p1: number, p2: number, p3: number, t: number) {
  const t2 = t * t,
    t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

/** Smooth tube through control points (Catmull-Rom) with radius interpolated from radii[] along the path. */
export function tube(points: Vec3[], radii: number[], emit: Emit, opts: { smooth?: boolean; closed?: boolean } = {}) {
  if (points.length < 2) throw new Error("tube needs at least 2 points");
  const pts = opts.closed ? [...points, points[0]] : points;
  const n = pts.length;
  const rAt = (f: number) => {
    if (radii.length === 1) return radii[0];
    const x = f * (radii.length - 1);
    const i = Math.min(radii.length - 2, Math.floor(x));
    return radii[i] + (radii[i + 1] - radii[i]) * (x - i);
  };
  // sample
  const samples: Vec3[] = [];
  for (let s = 0; s < n - 1; s++) {
    const p0 = pts[Math.max(0, s - 1)],
      p1 = pts[s],
      p2 = pts[s + 1],
      p3 = pts[Math.min(n - 1, s + 2)];
    const segLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1], p2[2] - p1[2]);
    const steps = Math.max(2, Math.ceil(segLen * 3));
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      if (opts.smooth === false) samples.push([p1[0] + (p2[0] - p1[0]) * t, p1[1] + (p2[1] - p1[1]) * t, p1[2] + (p2[2] - p1[2]) * t]);
      else samples.push([catmull(p0[0], p1[0], p2[0], p3[0], t), catmull(p0[1], p1[1], p2[1], p3[1], t), catmull(p0[2], p1[2], p2[2], p3[2], t)]);
    }
  }
  samples.push(pts[n - 1]);
  const seen = new Set<string>();
  samples.forEach((p, i) => stampSphere(p, rAt(samples.length === 1 ? 0 : i / (samples.length - 1)), emit, seen));
}

/** Triangular prism: top surface slopes up toward `toward` direction. */
export function wedge(min: Vec3, max: Vec3, up: string, toward: string, emit: Emit) {
  const lo = [0, 1, 2].map((i) => Math.round(Math.min(min[i], max[i])));
  const hi = [0, 1, 2].map((i) => Math.round(Math.max(min[i], max[i])));
  guardVolume(hi[0] - lo[0] + 1, hi[1] - lo[1] + 1, hi[2] - lo[2] + 1);
  const ua = AXIS_INDEX[up.replace(/[+-]/, "") as Axis] ?? 1;
  const usign = up.startsWith("-") ? -1 : 1;
  const ta = AXIS_INDEX[toward.replace(/[+-]/, "") as Axis] ?? 2;
  const tsign = toward.startsWith("-") ? -1 : 1;
  if (ua === ta) throw new Error("wedge: 'up' and 'toward' must be different axes");
  const H = hi[ua] - lo[ua] + 1;
  const D = hi[ta] - lo[ta] + 1;
  for (let x = lo[0]; x <= hi[0]; x++)
    for (let y = lo[1]; y <= hi[1]; y++)
      for (let z = lo[2]; z <= hi[2]; z++) {
        const p = [x, y, z];
        const hu = usign > 0 ? p[ua] - lo[ua] : hi[ua] - p[ua];
        const ht = tsign > 0 ? p[ta] - lo[ta] : hi[ta] - p[ta];
        const tUp = (hu + 0.5) / H;
        const tRun = (ht + 1) / D;
        if (tUp <= tRun + 1e-9) emit(x, y, z);
      }
}

/** Square (or stepped) pyramid. `size` = base width, grows along `up`. */
export function pyramid(baseCenter: Vec3, size: number, height: number, up: string, emit: Emit, opts: { hollow?: boolean; depth?: number } = {}) {
  const ua = AXIS_INDEX[up.replace(/[+-]/, "") as Axis] ?? 1;
  const usign = up.startsWith("-") ? -1 : 1;
  const u = (ua + 1) % 3,
    v = (ua + 2) % 3;
  const h = Math.max(1, Math.round(height));
  const depth = opts.depth ?? size;
  guardVolume(h, size + 2, depth + 2);
  for (let i = 0; i < h; i++) {
    const f = 1 - i / h;
    const hw = (size / 2) * f;
    const hd = (depth / 2) * f;
    for (let a = Math.floor(-hw); a <= Math.ceil(hw); a++)
      for (let b = Math.floor(-hd); b <= Math.ceil(hd); b++) {
        const cu = baseCenter[u] + a,
          cv = baseCenter[v] + b;
        const ou = Math.abs(cu - baseCenter[u] + 0.5 - 0.5),
          ov = Math.abs(cv - baseCenter[v]);
        if (ou > hw || ov > hd) continue;
        if (opts.hollow && ou < hw - 1 && ov < hd - 1 && i > 0) continue;
        const p = [0, 0, 0];
        p[ua] = Math.round(baseCenter[ua]) + i * usign;
        p[u] = Math.round(cu);
        p[v] = Math.round(cv);
        emit(p[0], p[1], p[2]);
      }
  }
}

export type Plane = "xz" | "xy" | "zy";

/**
 * Maps blueprint (layer, row, col) to a voxel position.
 *  - xz: layers stack up +Y (layer 0 = bottom). row r -> z = origin.z + r (row 0 = front-most, -Z), col c -> x = origin.x + c.
 *  - xy: front elevation. layers stack toward +Z (back). row 0 = TOP, col c -> x = origin.x + c.
 *  - zy: side elevation. layers stack toward +X. row 0 = TOP, col c -> z = origin.z + c.
 */
export function blueprintPos(plane: Plane, origin: Vec3, layer: number, row: number, col: number, rows: number): Vec3 {
  switch (plane) {
    case "xy":
      return [origin[0] + col, origin[1] + (rows - 1 - row), origin[2] + layer];
    case "zy":
      return [origin[0] + layer, origin[1] + (rows - 1 - row), origin[2] + col];
    case "xz":
    default:
      return [origin[0] + col, origin[1] + layer, origin[2] + row];
  }
}

export function parseVec3(v: unknown, name = "vector"): Vec3 {
  if (Array.isArray(v) && v.length >= 3 && v.slice(0, 3).every((n) => typeof n === "number" && Number.isFinite(n)))
    return [v[0], v[1], v[2]];
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    if (typeof o.x === "number" && typeof o.y === "number" && typeof o.z === "number") return [o.x, o.y, o.z];
  }
  if (typeof v === "number") return [v, v, v];
  throw new Error(`${name} must be [x, y, z]`);
}

export const roundVec = (v: Vec3): Vec3 => [Math.round(v[0]), Math.round(v[1]), Math.round(v[2])];

/** Cheap deterministic hash noise in [0,1). */
export function hash3(x: number, y: number, z: number, seed = 0) {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647 + seed * 144665) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

/** Smooth value noise in [0,1). */
export function valueNoise(x: number, y: number, z: number, scale: number, seed = 0) {
  const s = Math.max(0.0001, scale);
  const fx = x / s,
    fy = y / s,
    fz = z / s;
  const ix = Math.floor(fx),
    iy = Math.floor(fy),
    iz = Math.floor(fz);
  const tx = fx - ix,
    ty = fy - iy,
    tz = fz - iz;
  const sm = (t: number) => t * t * (3 - 2 * t);
  const ux = sm(tx),
    uy = sm(ty),
    uz = sm(tz);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  const c = (dx: number, dy: number, dz: number) => hash3(ix + dx, iy + dy, iz + dz, seed);
  return l(
    l(l(c(0, 0, 0), c(1, 0, 0), ux), l(c(0, 1, 0), c(1, 1, 0), ux), uy),
    l(l(c(0, 0, 1), c(1, 0, 1), ux), l(c(0, 1, 1), c(1, 1, 1), ux), uy),
    uz,
  );
}
