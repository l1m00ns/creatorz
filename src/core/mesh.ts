import type { AssetMode, MeshShape, ShapeKind, ShapeMaterial, Vec3 } from "./types";
import { uid } from "./project";

/** Mesh shapes (Low Poly / Normal modes): defaults, validation and bounds, without any renderer. */

export const SHAPE_KINDS: ShapeKind[] = ["box", "sphere", "cylinder", "cone", "capsule", "torus", "wedge", "pyramid", "plane", "extrude", "lathe", "mesh"];

export const MODE_LABEL: Record<AssetMode, string> = { pixel: "Pixel", lowpoly: "Low Poly", normal: "Normal" };

export const MAX_SHAPES_PER_PART = 600;
export const MAX_MESH_VERTICES = 6000;

/** Default segment counts: few faces in Low Poly, smooth in Normal. */
export function segmentsFor(kind: ShapeKind, mode: AssetMode, s?: number) {
  if (s) return Math.max(3, Math.min(128, Math.round(s)));
  const low = mode !== "normal";
  switch (kind) {
    case "cylinder":
    case "cone":
      return low ? 8 : 48;
    case "capsule":
      return low ? 8 : 32;
    case "torus":
      return low ? 6 : 24;
    case "lathe":
      return low ? 8 : 56;
    case "sphere":
      return low ? 10 : 48;
    default:
      return low ? 8 : 36;
  }
}

const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);
const vec = (v: unknown, d: Vec3): Vec3 => (Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === "number" && Number.isFinite(n)) ? ([v[0], v[1], v[2]] as Vec3) : ([...d] as Vec3));

/** Clamp and complete shape fields coming from tools or files. */
export function normalizeShape(raw: Partial<MeshShape> & { kind: ShapeKind }, mode: AssetMode): MeshShape {
  const kind = raw.kind;
  if (!SHAPE_KINDS.includes(kind)) throw new Error(`Unknown shape kind "${kind}" (use ${SHAPE_KINDS.join(", ")})`);
  const mat: ShapeMaterial = {
    color: num(raw.mat?.color, 0xb0b0b8) & 0xffffff,
    roughness: raw.mat?.roughness === undefined ? undefined : Math.max(0, Math.min(1, raw.mat.roughness)),
    metalness: raw.mat?.metalness === undefined ? undefined : Math.max(0, Math.min(1, raw.mat.metalness)),
    emissive: raw.mat?.emissive === undefined ? undefined : raw.mat.emissive & 0xffffff,
    emissiveIntensity: raw.mat?.emissiveIntensity === undefined ? undefined : Math.max(0, Math.min(20, raw.mat.emissiveIntensity)),
    opacity: raw.mat?.opacity === undefined ? undefined : Math.max(0.05, Math.min(1, raw.mat.opacity)),
    flat: raw.mat?.flat,
    map: typeof raw.mat?.map === "string" ? raw.mat.map : undefined,
    normalMap: typeof raw.mat?.normalMap === "string" ? raw.mat.normalMap : undefined,
    uvScale: Array.isArray(raw.mat?.uvScale) && raw.mat.uvScale.length === 2 && raw.mat.uvScale.every((n) => typeof n === "number" && Number.isFinite(n))
      ? [Math.max(0.01, Math.min(64, raw.mat.uvScale[0])), Math.max(0.01, Math.min(64, raw.mat.uvScale[1]))]
      : undefined,
  };
  const s: MeshShape = {
    id: raw.id ?? uid("s_"),
    kind,
    position: vec(raw.position, [0, 0, 0]),
    rotation: vec(raw.rotation, [0, 0, 0]),
    scale: vec(raw.scale, [1, 1, 1]),
    mat,
  };
  if (raw.name) s.name = String(raw.name).slice(0, 60);
  const pos = (v: unknown, d: number, max = 2000) => Math.max(0.001, Math.min(max, Math.abs(num(v, d))));
  switch (kind) {
    case "box":
    case "wedge":
    case "pyramid":
    case "plane":
      s.size = vec(raw.size, [2, 2, 2]).map((n) => Math.max(0.001, Math.min(2000, Math.abs(n)))) as Vec3;
      if (kind === "box" && raw.bevel) s.bevel = Math.min(pos(raw.bevel, 0.2), Math.min(...s.size) / 2);
      break;
    case "sphere":
      s.radius = pos(raw.radius, 1);
      break;
    case "cylinder":
      s.radiusTop = pos(raw.radiusTop ?? raw.radius, 1);
      s.radiusBottom = pos(raw.radiusBottom ?? raw.radius, 1);
      s.height = pos(raw.height, 2);
      break;
    case "cone":
      s.radius = pos(raw.radius ?? raw.radiusBottom, 1);
      s.height = pos(raw.height, 2);
      break;
    case "capsule":
      s.radius = pos(raw.radius, 0.5);
      s.length = Math.max(0, Math.min(2000, num(raw.length, 1)));
      break;
    case "torus":
      s.radius = pos(raw.radius, 1.5);
      s.tube = pos(raw.tube, 0.4);
      break;
    case "extrude": {
      s.points = cleanPoints(raw.points, 3, "extrude needs at least 3 outline points [x, y]");
      if (raw.holes?.length) s.holes = raw.holes.map((h) => cleanPoints(h, 3, "each hole needs 3+ points")).slice(0, 16);
      s.depth = pos(raw.depth, 1);
      if (raw.bevel) s.bevel = pos(raw.bevel, 0.1, 50);
      break;
    }
    case "lathe":
      s.points = cleanPoints(raw.points, 2, "lathe needs at least 2 profile points [radius, y]").map(([r, y]) => [Math.max(0, r), y] as [number, number]);
      break;
    case "mesh": {
      const v = raw.vertices ?? [];
      if (!Array.isArray(v) || v.length < 9 || v.length % 3 || v.some((n) => typeof n !== "number" || !Number.isFinite(n))) throw new Error("mesh needs vertices as a flat [x, y, z, ...] list (3+ vertices)");
      if (v.length / 3 > MAX_MESH_VERTICES) throw new Error(`mesh is limited to ${MAX_MESH_VERTICES} vertices`);
      const n = v.length / 3;
      const faces = (raw.faces ?? []).filter((f) => Array.isArray(f) && f.length >= 3);
      if (!faces.length) throw new Error("mesh needs faces: lists of 3+ vertex indices, counter-clockwise seen from outside");
      for (const f of faces) for (const i of f) if (!Number.isInteger(i) || i < 0 || i >= n) throw new Error(`face index ${i} is out of range (0-${n - 1})`);
      s.vertices = [...v];
      s.faces = faces.map((f) => [...f]);
      break;
    }
  }
  if (raw.segments) s.segments = Math.max(3, Math.min(128, Math.round(raw.segments)));
  if (raw.detail !== undefined) s.detail = Math.max(0, Math.min(64, Math.round(raw.detail)));
  if (raw.arc !== undefined && raw.arc < 360) s.arc = Math.max(1, raw.arc);
  if (raw.jitter) s.jitter = Math.max(0, Math.min(5, raw.jitter));
  if (raw.seed !== undefined) s.seed = Math.round(raw.seed);
  void mode;
  return s;
}

function cleanPoints(v: unknown, min: number, err: string): [number, number][] {
  if (!Array.isArray(v)) throw new Error(err);
  const pts = v.filter((p) => Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1])).map((p) => [p[0], p[1]] as [number, number]);
  if (pts.length < min) throw new Error(err);
  return pts.slice(0, 400);
}

/** Half extents of the shape before its transform, and the local center offset. */
function localBox(s: MeshShape): { c: Vec3; h: Vec3 } {
  switch (s.kind) {
    case "box":
    case "wedge":
    case "pyramid":
      return { c: [0, 0, 0], h: [s.size![0] / 2, s.size![1] / 2, s.size![2] / 2] };
    case "plane":
      return { c: [0, 0, 0], h: [s.size![0] / 2, s.size![1] / 2, 0.01] };
    case "sphere":
      return { c: [0, 0, 0], h: [s.radius!, s.radius!, s.radius!] };
    case "cylinder": {
      const r = Math.max(s.radiusTop!, s.radiusBottom!);
      return { c: [0, 0, 0], h: [r, s.height! / 2, r] };
    }
    case "cone":
      return { c: [0, 0, 0], h: [s.radius!, s.height! / 2, s.radius!] };
    case "capsule":
      return { c: [0, 0, 0], h: [s.radius!, s.length! / 2 + s.radius!, s.radius!] };
    case "torus":
      return { c: [0, 0, 0], h: [s.radius! + s.tube!, s.radius! + s.tube!, s.tube!] };
    case "extrude": {
      const xs = s.points!.map((p) => p[0]);
      const ys = s.points!.map((p) => p[1]);
      const b = s.bevel ?? 0;
      return { c: [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2, 0], h: [(Math.max(...xs) - Math.min(...xs)) / 2 + b, (Math.max(...ys) - Math.min(...ys)) / 2 + b, s.depth! / 2 + b] };
    }
    case "lathe": {
      const r = Math.max(...s.points!.map((p) => p[0]));
      const ys = s.points!.map((p) => p[1]);
      return { c: [0, (Math.min(...ys) + Math.max(...ys)) / 2, 0], h: [r, (Math.max(...ys) - Math.min(...ys)) / 2, r] };
    }
    case "mesh": {
      const v = s.vertices!;
      const lo: Vec3 = [Infinity, Infinity, Infinity];
      const hi: Vec3 = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < v.length; i += 3)
        for (let k = 0; k < 3; k++) {
          lo[k] = Math.min(lo[k], v[i + k]);
          hi[k] = Math.max(hi[k], v[i + k]);
        }
      return { c: [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2], h: [(hi[0] - lo[0]) / 2, (hi[1] - lo[1]) / 2, (hi[2] - lo[2]) / 2] };
    }
  }
}

/** Rotation matrix (row-major) for XYZ Euler degrees, matching three.js "XYZ". */
export function rotationMatrix(r: Vec3): number[] {
  const [x, y, z] = r.map((d) => (d * Math.PI) / 180);
  const a = Math.cos(x), b = Math.sin(x), c = Math.cos(y), d = Math.sin(y), e = Math.cos(z), f = Math.sin(z);
  const ae = a * e, af = a * f, be = b * e, bf = b * f;
  return [c * e, -c * f, d, af + be * d, ae - bf * d, -b * c, bf - ae * d, be + af * d, a * c];
}

/** World-space axis-aligned bounds of a shape (exact for its oriented local box). */
export function shapeAABB(s: MeshShape): { min: Vec3; max: Vec3 } {
  const { c, h } = localBox(s);
  const m = rotationMatrix(s.rotation);
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const sx of [-1, 1])
    for (const sy of [-1, 1])
      for (const sz of [-1, 1]) {
        const lx = (c[0] + sx * h[0]) * s.scale[0];
        const ly = (c[1] + sy * h[1]) * s.scale[1];
        const lz = (c[2] + sz * h[2]) * s.scale[2];
        for (let i = 0; i < 3; i++) {
          const w = s.position[i] + m[i * 3] * lx + m[i * 3 + 1] * ly + m[i * 3 + 2] * lz;
          min[i] = Math.min(min[i], w);
          max[i] = Math.max(max[i], w);
        }
      }
  return { min, max };
}

/** Kinds that are symmetric in X in their own frame (mirroring only needs position and rotation). */
const X_SYMMETRIC = new Set<ShapeKind>(["box", "sphere", "cylinder", "cone", "capsule", "torus", "pyramid", "plane", "lathe"]);
const Y_SYMMETRIC = new Set<ShapeKind>(["box", "sphere", "capsule", "torus", "plane"]);

/** Mirror a shape across the plane perpendicular to an axis (0 = x, 1 = y, 2 = z) at `plane`. */
export function mirrorShape(s: MeshShape, axis: number, plane: number): MeshShape {
  const out: MeshShape = structuredClone(s);
  out.id = uid("s_");
  out.position = [...s.position] as Vec3;
  out.position[axis] = 2 * plane - s.position[axis];
  // M·R·S = (M·R·M)·(M·S): the rotation keeps its angle about the mirror axis and flips the two
  // others; the geometry is reflected in its own frame, which changes nothing for symmetric shapes
  out.rotation = s.rotation.map((r, i) => (i === axis ? r : -r)) as Vec3;
  const symmetric = axis === 1 ? Y_SYMMETRIC.has(s.kind) || (s.kind === "cylinder" && s.radiusTop === s.radiusBottom) : X_SYMMETRIC.has(s.kind) && !(s.kind === "lathe" && s.arc);
  if (!symmetric) {
    out.scale = [...s.scale] as Vec3;
    out.scale[axis] = -s.scale[axis];
  }
  if (out.name) out.name = out.name.replace(/Left|Right|left|right/g, (w) => ({ Left: "Right", Right: "Left", left: "right", right: "left" })[w]!);
  return out;
}

export const mirrorShapeX = (s: MeshShape, plane: number) => mirrorShape(s, 0, plane);

/** Approximate triangle count (for budgets and stats). */
export function shapeTriangles(s: MeshShape, mode: AssetMode): number {
  const seg = segmentsFor(s.kind, mode, s.segments);
  switch (s.kind) {
    case "box":
      return s.bevel ? (mode === "normal" ? 300 : 108) : 12;
    case "wedge":
      return 8;
    case "pyramid":
      return 6;
    case "plane":
      return 2;
    case "sphere":
      return mode === "normal" ? seg * (s.detail ?? 28) * 2 : 20 * 4 ** Math.min(3, s.detail ?? 1);
    case "cylinder":
    case "cone":
      return seg * 4;
    case "capsule":
      return seg * (mode === "normal" ? 20 : 8);
    case "torus":
      return seg * (mode === "normal" ? 64 : 12) * 2;
    case "lathe":
      return seg * (s.points!.length - 1) * 2;
    case "extrude":
      return s.points!.length * 6 + (s.bevel ? s.points!.length * 8 : 0);
    case "mesh":
      return s.faces!.reduce((n, f) => n + f.length - 2, 0);
  }
}
