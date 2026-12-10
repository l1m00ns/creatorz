import type { MeshShape } from "../core/types";
import { shapeAABB } from "../core/mesh";

/**
 * Z-fighting happens when two surfaces end up coplanar: the depth buffer cannot
 * decide which fragment wins and the surface flickers between them.
 *
 * Two shapes fight when a face of one lies in the same plane as a face of the
 * other (within tolerance) AND the faces overlap on that plane. The classic
 * causes in this app:
 *  - a flat decal/plane placed exactly on a box face (offset 0 instead of ~0.02),
 *  - two boxes sharing an exact face at the same height (stacked slabs, inlay),
 *  - a `plane` shape flush with a floor or a wall,
 *  - mirrored twins whose thickness makes both inner faces land on one plane.
 *
 * Box-shaped primitives (box/plane/wedge/pyramid) are tested exactly from their
 * AABBs. Curved kinds (sphere/cylinder/cone/capsule/torus/lathe) are tested by
 * their AABB faces too — that is an approximation, so findings on them are
 * reported, but the auto-fix only moves the *later* shape by a tiny epsilon
 * along the shared axis and never overlaps geometry that was already touching
 * on purpose (epsilon = 0.02 world units, far below any visible gap).
 */

export interface ZFItem {
  sh: MeshShape;
  box: { min: [number, number, number]; max: [number, number, number] };
  part: { id: string; name: string };
}

export interface ZFight {
  a: ZFItem;
  b: ZFItem;
  /** axis 0=x 1=y 2=z the faces are perpendicular to */
  axis: 0 | 1 | 2;
  /** plane coordinate of the shared face */
  plane: number;
  /** which side of b to move: +1 toward +axis, -1 toward -axis */
  moveDir: 1 | -1;
  overlap: number; // approximate shared face area (world units²)
}

const EPS = 0.02; // minimum separation the auto-fix enforces
const PLANE_TOL = 0.015; // faces closer than this count as coplanar
const MIN_OVERLAP = 0.02; // ignore slivers below this shared area

function overlapOnPlane(a: ZFItem, b: ZFItem, axis: number): number {
  const u = (axis + 1) % 3;
  const v = (axis + 2) % 3;
  const du = Math.min(a.box.max[u], b.box.max[u]) - Math.max(a.box.min[u], b.box.min[u]);
  const dv = Math.min(a.box.max[v], b.box.max[v]) - Math.max(a.box.min[v], b.box.min[v]);
  return du > 0 && dv > 0 ? du * dv : 0;
}

/** Find every coplanar face pair between shapes (O(n²) over AABBs, fine for app-sized models). */
export function findZFights(items: ZFItem[]): ZFight[] {
  const out: ZFight[] = [];
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i];
      const b = items[j];
      if (a.sh.id === b.sh.id) continue;
      // cheap reject: boxes must at least touch on every axis
      if ([0, 1, 2].some((k) => a.box.min[k] > b.box.max[k] + PLANE_TOL || b.box.min[k] > a.box.max[k] + PLANE_TOL)) continue;
      for (const axis of [0, 1, 2] as const) {
        // faces that coincide: a.max == b.max, a.min == b.min, a.max == b.min, a.min == b.max
        const candidates: [number, number, 1 | -1][] = [
          [a.box.max[axis], b.box.max[axis], 1],
          [a.box.min[axis], b.box.min[axis], -1],
          [a.box.max[axis], b.box.min[axis], 1],
          [a.box.min[axis], b.box.max[axis], -1],
        ];
        for (const [pa, pb, dir] of candidates) {
          if (Math.abs(pa - pb) > PLANE_TOL) continue;
          const area = overlapOnPlane(a, b, axis);
          if (area < MIN_OVERLAP) continue;
          out.push({ a, b, axis, plane: (pa + pb) / 2, moveDir: dir, overlap: area });
          break; // one finding per axis per pair is enough
        }
      }
    }
  }
  out.sort((x, y) => y.overlap - x.overlap);
  return out;
}

const AXIS_NAME = ["x", "y", "z"] as const;

export function describeZFight(f: ZFight, idx: number): string {
  const na = f.a.sh.name ?? f.a.sh.kind;
  const nb = f.b.sh.name ?? f.b.sh.kind;
  return `#${idx + 1} "${na}" ↔ "${nb}" — coplanar ${AXIS_NAME[f.axis]} faces at ${f.plane.toFixed(3)} (shared area ≈ ${f.overlap.toFixed(2)})`;
}

/**
 * Auto-fix: nudge the *second* shape of each pair by EPS along the shared axis
 * (away from the shared plane). Mutates the shapes in place (callers own the doc).
 * Returns the displacement applied per shape id and the pairs it resolved.
 * Pairs whose outer dimension is thinner than EPS are skipped — moving them
 * would visibly detach the part; those must be fixed by hand (merge/delete).
 */
export function fixZFights(fights: ZFight[]): { moved: Map<string, [number, number, number]>; skipped: ZFight[] } {
  const moved = new Map<string, [number, number, number]>();
  const skipped: ZFight[] = [];
  for (const f of fights) {
    const thick = f.b.box.max[f.axis] - f.b.box.min[f.axis];
    if (thick <= EPS * 1.5) {
      skipped.push(f);
      continue;
    }
    const delta: [number, number, number] = [0, 0, 0];
    delta[f.axis] = f.moveDir * EPS;
    const cur = moved.get(f.b.sh.id) ?? [0, 0, 0];
    cur[0] += delta[0];
    cur[1] += delta[1];
    cur[2] += delta[2];
    moved.set(f.b.sh.id, cur);
    f.b.sh.position[0] += delta[0];
    f.b.sh.position[1] += delta[1];
    f.b.sh.position[2] += delta[2];
    // refresh the item AABB so later pairs see the new position
    f.b.box = shapeAABB(f.b.sh);
  }
  return { moved, skipped };
}

export function zFightIssues(items: ZFItem[]): { sev: "HIGH" | "MEDIUM" | "LOW"; text: string; fix: string }[] {
  const fights = findZFights(items);
  if (!fights.length) return [];
  const worst = fights[0];
  return [
    {
      sev: fights.length > 6 || worst.overlap > 4 ? "HIGH" : "MEDIUM",
      text: `${fights.length} coplanar face pair(s) will z-fight (flicker): ${fights.slice(0, 6).map((f, i) => describeZFight(f, i)).join("; ")}${fights.length > 6 ? "…" : ""}`,
      fix: "fix_zfighting to nudge the later shape of each pair by 0.02 (or offset decals/planes off the surface you stuck them to)",
    },
  ];
}
