import { Euler, Quaternion } from "three";
import type { AnimationClip, Easing, Keyframe, Project, Vec3 } from "./types";
import { EASINGS } from "./types";

export interface Pose {
  position: Vec3;
  rotation: Vec3; // degrees
  scale: Vec3;
}

export const IDENTITY_POSE: Pose = { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] };

const PI = Math.PI;
export function ease(e: Easing, t: number): number {
  t = Math.max(0, Math.min(1, t));
  switch (e) {
    case "constant":
      return t >= 1 ? 1 : 0;
    case "sineIn":
      return 1 - Math.cos((t * PI) / 2);
    case "sineOut":
      return Math.sin((t * PI) / 2);
    case "sineInOut":
      return -(Math.cos(PI * t) - 1) / 2;
    case "quadIn":
      return t * t;
    case "quadOut":
      return 1 - (1 - t) * (1 - t);
    case "quadInOut":
      return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    case "cubicIn":
      return t * t * t;
    case "cubicOut":
      return 1 - Math.pow(1 - t, 3);
    case "cubicInOut":
      return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    case "backIn": {
      const c1 = 1.70158,
        c3 = c1 + 1;
      return c3 * t * t * t - c1 * t * t;
    }
    case "backOut": {
      const c1 = 1.70158,
        c3 = c1 + 1;
      return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    }
    case "backInOut": {
      const c2 = 1.70158 * 1.525;
      return t < 0.5
        ? (Math.pow(2 * t, 2) * ((c2 + 1) * 2 * t - c2)) / 2
        : (Math.pow(2 * t - 2, 2) * ((c2 + 1) * (t * 2 - 2) + c2) + 2) / 2;
    }
    case "elasticOut": {
      const c4 = (2 * PI) / 3;
      return t === 0 ? 0 : t === 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1;
    }
    case "bounceOut": {
      const n1 = 7.5625,
        d1 = 2.75;
      if (t < 1 / d1) return n1 * t * t;
      if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
      if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
      return n1 * (t -= 2.625 / d1) * t + 0.984375;
    }
    case "linear":
    default:
      return t;
  }
}

export function normalizeEasing(e: unknown): Easing {
  if (typeof e !== "string") return "sineInOut";
  const s = e.replace(/[\s_-]/g, "").toLowerCase();
  const found = EASINGS.find((x) => x.toLowerCase() === s);
  if (found) return found;
  const alias: Record<string, Easing> = {
    easein: "cubicIn",
    easeout: "cubicOut",
    easeinout: "cubicInOut",
    ease: "sineInOut",
    smooth: "sineInOut",
    step: "constant",
    hold: "constant",
    bounce: "bounceOut",
    elastic: "elasticOut",
    overshoot: "backOut",
    back: "backOut",
  };
  return alias[s] ?? "sineInOut";
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

export function evalTrack(keys: Keyframe[] | undefined, t: number): Pose {
  if (!keys || keys.length === 0) return IDENTITY_POSE;
  if (keys.length === 1 || t <= keys[0].time) return keys[0];
  const last = keys[keys.length - 1];
  if (t >= last.time) return last;
  let i = 0;
  while (i < keys.length - 2 && keys[i + 1].time <= t) i++;
  const a = keys[i],
    b = keys[i + 1];
  const span = b.time - a.time;
  const u = span <= 1e-6 ? 1 : (t - a.time) / span;
  const e = ease(a.easing, u);
  return { position: lerp3(a.position, b.position, e), rotation: lerp3(a.rotation, b.rotation, e), scale: lerp3(a.scale, b.scale, e) };
}

export function clipTime(clip: AnimationClip, t: number) {
  if (clip.duration <= 0) return 0;
  if (clip.loop) return ((t % clip.duration) + clip.duration) % clip.duration;
  return Math.max(0, Math.min(clip.duration, t));
}

export function posesAt(clip: AnimationClip | null | undefined, t: number): Map<string, Pose> {
  const out = new Map<string, Pose>();
  if (!clip) return out;
  for (const [pid, keys] of Object.entries(clip.tracks)) out.set(pid, evalTrack(keys, t));
  return out;
}

export function sortKeys(keys: Keyframe[]) {
  keys.sort((a, b) => a.time - b.time);
  // dedupe identical times (keep last)
  for (let i = keys.length - 2; i >= 0; i--) if (Math.abs(keys[i].time - keys[i + 1].time) < 1e-4) keys.splice(i, 1);
  return keys;
}

export function makeKey(time: number, p: Partial<Pose> = {}, easing: Easing = "sineInOut"): Keyframe {
  return {
    time: Math.max(0, +time.toFixed(4)),
    position: (p.position ?? [0, 0, 0]).map((n) => +n.toFixed(4)) as Vec3,
    rotation: (p.rotation ?? [0, 0, 0]).map((n) => +n.toFixed(3)) as Vec3,
    scale: (p.scale ?? [1, 1, 1]).map((n) => +n.toFixed(4)) as Vec3,
    easing,
  };
}

export const DEG = Math.PI / 180;

export function eulerToQuat(rotDeg: Vec3): [number, number, number, number] {
  const q = new Quaternion().setFromEuler(new Euler(rotDeg[0] * DEG, rotDeg[1] * DEG, rotDeg[2] * DEG, "XYZ"));
  return [q.x, q.y, q.z, q.w];
}

export interface BakedTrack {
  partId: string;
  times: number[];
  poses: Pose[];
}

/** Sample every track of a clip at a fixed rate (exact easing, ready for linear interpolation). */
export function bakeClip(project: Project, clip: AnimationClip, fps = 30): { times: number[]; tracks: BakedTrack[] } {
  const n = Math.max(1, Math.round(clip.duration * fps));
  const times: number[] = [];
  for (let i = 0; i <= n; i++) times.push(+Math.min(clip.duration, i / fps).toFixed(5));
  if (times[times.length - 1] < clip.duration) times.push(clip.duration);
  const tracks: BakedTrack[] = [];
  for (const part of project.parts) {
    const keys = clip.tracks[part.id];
    if (!keys || keys.length === 0) continue;
    tracks.push({ partId: part.id, times, poses: times.map((t) => evalTrack(keys, t)) });
  }
  return { times, tracks };
}

/** Make the clip loop seamlessly by copying the first key of each track to t = duration. */
export function closeLoop(clip: AnimationClip) {
  for (const keys of Object.values(clip.tracks)) {
    if (!keys.length) continue;
    const first = keys[0];
    const last = keys[keys.length - 1];
    if (Math.abs(last.time - clip.duration) < 1e-4) {
      last.position = [...first.position] as Vec3;
      last.rotation = [...first.rotation] as Vec3;
      last.scale = [...first.scale] as Vec3;
    } else if (last.time < clip.duration) {
      keys.push({ ...structuredClone(first), time: clip.duration });
    }
  }
}
