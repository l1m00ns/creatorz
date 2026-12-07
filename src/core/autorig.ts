import type { Vec3 } from "./types";

/**
 * Skeleton fitting from a point sampling of the surface. The model stands on y = 0, centered on x = 0,
 * facing -Z. Each template returns joints; the agent checks them on renders and corrects what is off.
 */

export interface RigJoint {
  name: string;
  parent: string | null;
  position: Vec3;
  /** End of the bone for weighting; default: first child, or a stub along the parent direction */
  tail?: Vec3;
}

export interface Blob {
  center: [number, number];
  min: [number, number];
  max: [number, number];
  count: number;
}

export type Axis = "x" | "y" | "z";
const AXIS: Record<Axis, number> = { x: 0, y: 1, z: 2 };

export function boundsOf(points: Float32Array) {
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < points.length; i += 3)
    for (let k = 0; k < 3; k++) {
      if (points[i + k] < min[k]) min[k] = points[i + k];
      if (points[i + k] > max[k]) max[k] = points[i + k];
    }
  return { min, max };
}

/** Connected blobs of the cross-section at `at` along an axis (the two other axes, in order). */
export function sectionBlobs(points: Float32Array, axis: Axis, at: number, thickness: number, cell: number): Blob[] {
  const a = AXIS[axis];
  const u = a === 0 ? 1 : 0;
  const v = a === 2 ? 1 : 2;
  const cells = new Map<string, { u: number; v: number; n: number }>();
  for (let i = 0; i < points.length; i += 3) {
    if (Math.abs(points[i + a] - at) > thickness) continue;
    const cu = Math.floor(points[i + u] / cell);
    const cv = Math.floor(points[i + v] / cell);
    const key = `${cu},${cv}`;
    const c = cells.get(key);
    if (c) c.n++;
    else cells.set(key, { u: cu, v: cv, n: 1 });
  }
  const seen = new Set<string>();
  const blobs: Blob[] = [];
  for (const [key, c0] of cells) {
    if (seen.has(key)) continue;
    const stack = [c0];
    seen.add(key);
    let n = 0, su = 0, sv = 0;
    let minU = Infinity, minV = Infinity, maxU = -Infinity, maxV = -Infinity;
    while (stack.length) {
      const c = stack.pop()!;
      n += c.n;
      su += (c.u + 0.5) * cell * c.n;
      sv += (c.v + 0.5) * cell * c.n;
      minU = Math.min(minU, c.u * cell);
      minV = Math.min(minV, c.v * cell);
      maxU = Math.max(maxU, (c.u + 1) * cell);
      maxV = Math.max(maxV, (c.v + 1) * cell);
      for (let du = -1; du <= 1; du++)
        for (let dv = -1; dv <= 1; dv++) {
          const k = `${c.u + du},${c.v + dv}`;
          const nc = cells.get(k);
          if (nc && !seen.has(k)) {
            seen.add(k);
            stack.push(nc);
          }
        }
    }
    blobs.push({ center: [su / n, sv / n], min: [minU, minV], max: [maxU, maxV], count: n });
  }
  return blobs.sort((p, q) => p.center[0] - q.center[0]);
}

/** Center of the slab of points around `origin`, perpendicular to `dir` and within `radius`. */
function limbCenter(points: Float32Array, origin: Vec3, dir: Vec3, thickness: number, radius: number): Vec3 {
  const len = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  const d = [dir[0] / len, dir[1] / len, dir[2] / len];
  let n = 0, sx = 0, sy = 0, sz = 0;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < points.length; i += 3) {
    const px = points[i] - origin[0], py = points[i + 1] - origin[1], pz = points[i + 2] - origin[2];
    const along = px * d[0] + py * d[1] + pz * d[2];
    if (Math.abs(along) > thickness) continue;
    if (px * px + py * py + pz * pz > radius * radius) continue;
    n++;
    sx += points[i];
    sy += points[i + 1];
    sz += points[i + 2];
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], points[i + k]);
      hi[k] = Math.max(hi[k], points[i + k]);
    }
  }
  if (!n) return origin;
  // the middle of the extent is the bone axis even when one side has more surface detail
  return [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
}

const mix = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const flipX = (p: Vec3): Vec3 => [-p[0], p[1], p[2]];

export function fitHumanoid(points: Float32Array): RigJoint[] {
  const { max } = boundsOf(points);
  const H = max[1] || 1;
  const cell = H * 0.025;
  const thick = H * 0.012;
  const slice = (y: number) => sectionBlobs(points, "y", y, thick, cell);
  const crossesCenter = (b: Blob) => b.min[0] < 0 && b.max[0] > 0;

  // crotch: first height where something bridges x = 0
  let crotch = H * 0.45;
  for (let y = H * 0.04; y < H * 0.7; y += H * 0.012) {
    if (slice(y).some(crossesCenter)) {
      crotch = y;
      break;
    }
  }
  if (crotch < H * 0.15) crotch = H * 0.45; // robe, skirt or a base: no gap between the legs
  const hipY = Math.min(crotch + H * 0.015, H * 0.6);

  // neck: narrowest central section in the top part of the body
  let neckY = H * 0.84;
  let narrow = Infinity;
  for (let y = H * 0.68; y < H * 0.95; y += H * 0.01) {
    const c = slice(y).find(crossesCenter);
    if (!c) continue;
    const w = c.max[0] - c.min[0];
    if (w < narrow) {
      narrow = w;
      neckY = y;
    }
  }
  const spineMidY = hipY + (neckY - hipY) * 0.45;
  const chestY = hipY + (neckY - hipY) * 0.62;
  const chest = slice(chestY).find(crossesCenter);
  const torsoHalf = chest ? Math.min(chest.max[0], -chest.min[0]) : H * 0.12;
  const torsoZ = chest ? chest.center[1] : 0;

  // shoulder sits just under the neck, at the edge of the chest
  const shoulderY = neckY - H * 0.045;
  const shoulder: Vec3 = [Math.min(torsoHalf * 0.92, H * 0.2), shoulderY, torsoZ];

  // hand: the extreme point of the arm, whichever way the arm goes
  let xmax = 0;
  for (let i = 0; i < points.length; i += 3) if (points[i + 1] > hipY - H * 0.3 && points[i] > xmax) xmax = points[i];
  let lowY = Infinity, highY = -Infinity, sy = 0, sz = 0, sx = 0, n = 0;
  for (let i = 0; i < points.length; i += 3) {
    if (points[i] < xmax * 0.9 || points[i + 1] < hipY - H * 0.3) continue;
    n++;
    sx += points[i];
    sy += points[i + 1];
    sz += points[i + 2];
    lowY = Math.min(lowY, points[i + 1]);
    highY = Math.max(highY, points[i + 1]);
  }
  let hand: Vec3 = n ? [sx / n, sy / n, sz / n] : [shoulder[0] + H * 0.3, shoulder[1], torsoZ];
  const hanging = highY - lowY > H * 0.2;
  if (hanging) hand = [hand[0], lowY + H * 0.03, hand[2]]; // arm hanging down: the hand is at the bottom
  const armDir = sub(hand, shoulder);
  const armLen = Math.hypot(armDir[0], armDir[1], armDir[2]) || 1;
  const armR = armLen * 0.35;
  let elbow = limbCenter(points, mix(shoulder, hand, 0.47), armDir, H * 0.012, armR);
  let wrist = limbCenter(points, mix(shoulder, hand, 0.85), armDir, H * 0.012, armR * 0.8);
  if (hanging) {
    // a hanging arm is the outermost piece at each height: cutting across it is far more exact
    const outer = (y: number) => {
      const pieces = slice(y).filter((b) => b.center[0] > 0 && !crossesCenter(b));
      return pieces[pieces.length - 1];
    };
    const span = shoulderY - lowY;
    const at = (f: number): Vec3 | null => {
      const y = lowY + span * f;
      const b = outer(y);
      return b && b.center[0] > torsoHalf * 0.75 ? [b.center[0], y, b.center[1]] : null;
    };
    wrist = at(0.2) ?? wrist;
    elbow = at(0.55) ?? elbow;
    // near the shoulder the arm often merges with the torso: take the highest height where it is apart
    const top = at(0.85) ?? at(0.7);
    if (top) {
      shoulder[0] = Math.max(shoulder[0], top[0]);
      shoulder[2] = top[2];
    }
    hand = [wrist[0], hand[1], wrist[2]];
  }

  // legs
  const legSide = (y: number): Vec3 | null => {
    const blobs = slice(y).filter((b) => b.center[0] > 0 && !crossesCenter(b));
    if (!blobs.length) return null;
    // the leg is the blob nearest to the center: arms hanging at that height are further out
    const b = blobs[0];
    return [b.center[0], y, b.center[1]];
  };
  const hipX = (legSide(crotch * 0.85)?.[0] ?? H * 0.07);
  const hip: Vec3 = [Math.min(hipX, H * 0.14), crotch * 0.98, torsoZ];
  const kneeY = crotch * 0.52;
  const knee = legSide(kneeY) ?? [hip[0], kneeY, torsoZ];
  const ankleY = Math.max(H * 0.05, crotch * 0.11);
  const ankle = legSide(ankleY) ?? [hip[0], ankleY, torsoZ];
  // the toe: front of the foot blob
  let toeZ = ankle[2] - H * 0.07;
  for (const b of slice(H * 0.015)) if (b.center[0] > 0 && b.min[1] < toeZ) toeZ = b.min[1];
  const toe: Vec3 = [ankle[0], Math.max(0.01, H * 0.015), toeZ];

  const top: Vec3 = [0, H, torsoZ];
  const joints: RigJoint[] = [
    { name: "LowerTorso", parent: null, position: [0, hipY, torsoZ], tail: [0, spineMidY, torsoZ] },
    { name: "UpperTorso", parent: "LowerTorso", position: [0, spineMidY, torsoZ], tail: [0, neckY, torsoZ] },
    { name: "Head", parent: "UpperTorso", position: [0, neckY, torsoZ], tail: top },
  ];
  const side = (label: "Right" | "Left", f: (p: Vec3) => Vec3) => {
    joints.push(
      { name: `${label}UpperArm`, parent: "UpperTorso", position: f(shoulder), tail: f(elbow) },
      { name: `${label}LowerArm`, parent: `${label}UpperArm`, position: f(elbow), tail: f(wrist) },
      { name: `${label}Hand`, parent: `${label}LowerArm`, position: f(wrist), tail: f(hand) },
      { name: `${label}UpperLeg`, parent: "LowerTorso", position: f(hip), tail: f(knee) },
      { name: `${label}LowerLeg`, parent: `${label}UpperLeg`, position: f(knee), tail: f(ankle) },
      { name: `${label}Foot`, parent: `${label}LowerLeg`, position: f(ankle), tail: f(toe) },
    );
  };
  side("Right", (p) => p);
  side("Left", flipX);
  return roundJoints(joints);
}

export function fitQuadruped(points: Float32Array): RigJoint[] {
  const { min, max } = boundsOf(points);
  const H = max[1] || 1;
  const L = max[2] - min[2] || 1;
  const cell = Math.max(H, L) * 0.025;
  const thick = H * 0.015;
  const feet = sectionBlobs(points, "y", H * 0.08, thick, cell).filter((b) => b.count > 3);
  const pick = (sx: number, sz: number): Blob | undefined => feet.filter((b) => Math.sign(b.center[0]) === sx && Math.sign(b.center[1] - (min[2] + max[2]) / 2) === sz).sort((a, b) => b.count - a.count)[0];
  const fr = pick(1, -1);
  const br = pick(1, 1);
  const spineY = H * 0.62;
  const shoulderZ = fr ? fr.center[1] : min[2] + L * 0.25;
  const hipZ = br ? br.center[1] : max[2] - L * 0.25;
  const legX = fr ? fr.center[0] : (max[0] - min[0]) * 0.3;
  const center = (z: number, y: number): Vec3 => {
    const blobs = sectionBlobs(points, "z", z, thick * 2, cell);
    const c = blobs.find((b) => b.min[0] < 0 && b.max[0] > 0);
    return c ? [0, Math.max(c.center[1], y * 0.8), z] : [0, y, z];
  };
  const hips = center(hipZ, spineY);
  const chest = center(shoulderZ, spineY);
  const neck: Vec3 = [0, chest[1] + H * 0.08, min[2] + L * 0.12 + (shoulderZ - min[2]) * 0.35];
  const headTip: Vec3 = [0, Math.max(chest[1] + H * 0.1, neck[1]), min[2]];
  const tailBase: Vec3 = [0, hips[1], Math.min(hipZ + L * 0.1, max[2])];
  const tailEnd: Vec3 = [0, hips[1], max[2]];
  const leg = (label: string, parent: string, x: number, z: number, topY: number): RigJoint[] => [
    { name: `${label}UpperLeg`, parent, position: [x, topY, z], tail: [x, topY * 0.52, z] },
    { name: `${label}LowerLeg`, parent: `${label}UpperLeg`, position: [x, topY * 0.52, z], tail: [x, H * 0.08, z] },
    { name: `${label}Foot`, parent: `${label}LowerLeg`, position: [x, H * 0.08, z], tail: [x, 0, z - H * 0.08] },
  ];
  const legTop = Math.min(hips[1], chest[1]) * 0.85;
  const joints: RigJoint[] = [
    { name: "Hips", parent: null, position: hips, tail: mix(hips, chest, 0.5) },
    { name: "Spine", parent: "Hips", position: mix(hips, chest, 0.5), tail: chest },
    { name: "Chest", parent: "Spine", position: chest, tail: neck },
    { name: "Neck", parent: "Chest", position: neck, tail: mix(neck, headTip, 0.4) },
    { name: "Head", parent: "Neck", position: mix(neck, headTip, 0.4), tail: headTip },
    { name: "Tail1", parent: "Hips", position: tailBase, tail: mix(tailBase, tailEnd, 0.4) },
    { name: "Tail2", parent: "Tail1", position: mix(tailBase, tailEnd, 0.4), tail: mix(tailBase, tailEnd, 0.75) },
    { name: "Tail3", parent: "Tail2", position: mix(tailBase, tailEnd, 0.75), tail: tailEnd },
    ...leg("FrontRight", "Chest", legX, shoulderZ, legTop),
    ...leg("FrontLeft", "Chest", -legX, shoulderZ, legTop),
    ...leg("BackRight", "Hips", legX, hipZ, legTop),
    ...leg("BackLeft", "Hips", -legX, hipZ, legTop),
  ];
  return roundJoints(joints);
}

/** A chain along the longest axis: snakes, tentacles, tails, ropes, fish, worms. */
export function fitChain(points: Float32Array, segments = 6, name = "Segment"): RigJoint[] {
  const { min, max } = boundsOf(points);
  const size = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
  const a = size[0] >= size[1] && size[0] >= size[2] ? 0 : size[1] >= size[2] ? 1 : 2;
  const axis: Axis = (["x", "y", "z"] as Axis[])[a];
  const cell = Math.max(...size) * 0.03;
  const joints: RigJoint[] = [];
  const pointAt = (t: number): Vec3 => {
    const at = min[a] + size[a] * t;
    const blobs = sectionBlobs(points, axis, at, size[a] * 0.02, cell).sort((p, q) => q.count - p.count);
    const p: Vec3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
    p[a] = at;
    if (blobs[0]) {
      const u = a === 0 ? 1 : 0;
      const v = a === 2 ? 1 : 2;
      p[u] = blobs[0].center[0];
      p[v] = blobs[0].center[1];
    }
    return p;
  };
  for (let i = 0; i < segments; i++)
    joints.push({
      name: `${name}${i + 1}`,
      parent: i ? `${name}${i}` : null,
      position: pointAt((i + 0.02) / segments),
      tail: pointAt(Math.min(0.999, (i + 1.02) / segments)),
    });
  return roundJoints(joints);
}

function roundJoints(joints: RigJoint[]) {
  const r = (p: Vec3): Vec3 => [+p[0].toFixed(3), +p[1].toFixed(3), +p[2].toFixed(3)];
  return joints.map((j) => ({ ...j, position: r(j.position), tail: j.tail ? r(j.tail) : undefined }));
}
