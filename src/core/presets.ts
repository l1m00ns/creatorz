import type { AnimationClip, AnimPriority, Easing, Keyframe, Part, Project, Vec3 } from "./types";
import { makeKey, type Pose } from "./anim";
import { findPart } from "./project";

export type Role =
  | "root"
  | "torso"
  | "head"
  | "leftArm"
  | "rightArm"
  | "leftLeg"
  | "rightLeg"
  | "frontLeftLeg"
  | "frontRightLeg"
  | "backLeftLeg"
  | "backRightLeg"
  | "leftWing"
  | "rightWing"
  | "tail"
  | "weapon"
  | "target";

export interface PresetInfo {
  id: string;
  label: string;
  description: string;
  roles: Role[];
  duration: number;
  loop: boolean;
  priority: AnimPriority;
}

export const PRESETS: PresetInfo[] = [
  { id: "idle", label: "Idle / breathe", description: "Subtle breathing: torso stretch, head bob, arms sway. Seamless loop.", roles: ["torso", "head", "leftArm", "rightArm"], duration: 2.4, loop: true, priority: "idle" },
  { id: "float", label: "Hover / float", description: "Floating bob with gentle tilt — pets, ghosts, drones, magic items.", roles: ["root"], duration: 2.0, loop: true, priority: "idle" },
  { id: "spin", label: "Spin", description: "Continuous 360° rotation of the target (default root) around an axis.", roles: ["target"], duration: 2.0, loop: true, priority: "idle" },
  { id: "walk", label: "Walk cycle (biped)", description: "Contact/passing walk: opposite arm-leg swing, double bob, torso twist, head counter-rotation.", roles: ["leftLeg", "rightLeg", "leftArm", "rightArm", "torso", "head", "root"], duration: 1.0, loop: true, priority: "movement" },
  { id: "run", label: "Run cycle (biped)", description: "Fast run with forward lean, big swings and strong bob.", roles: ["leftLeg", "rightLeg", "leftArm", "rightArm", "torso", "head", "root"], duration: 0.6, loop: true, priority: "movement" },
  { id: "jump", label: "Jump", description: "Anticipation squash, launch stretch, apex, landing squash, recovery.", roles: ["root", "leftArm", "rightArm", "leftLeg", "rightLeg"], duration: 1.2, loop: false, priority: "action" },
  { id: "wave", label: "Wave", description: "Raise right arm and wave, head tilt.", roles: ["rightArm", "head"], duration: 1.8, loop: true, priority: "action" },
  { id: "attack", label: "Attack swing", description: "Wind-up, fast overhead swing with overshoot and settle; torso twist follows.", roles: ["rightArm", "torso", "weapon"], duration: 0.8, loop: false, priority: "action" },
  { id: "wing_flap", label: "Wing flap", description: "Mirrored wing flaps with counter body bob.", roles: ["leftWing", "rightWing", "root"], duration: 0.5, loop: true, priority: "movement" },
  { id: "tail_wag", label: "Tail wag", description: "Sine wag with follow-through delay along tail segments (Tail, Tail2, Tail3…).", roles: ["tail"], duration: 0.8, loop: true, priority: "idle" },
  { id: "quadruped_walk", label: "Quadruped walk", description: "Diagonal-pair leg cycle, body bob, head nod, tail sway.", roles: ["frontLeftLeg", "frontRightLeg", "backLeftLeg", "backRightLeg", "root", "head", "tail"], duration: 1.0, loop: true, priority: "movement" },
  { id: "bounce", label: "Bounce (squash & stretch)", description: "Slime/jelly hop with squash on contact and stretch in the air.", roles: ["root"], duration: 1.0, loop: true, priority: "movement" },
  { id: "sway", label: "Sway", description: "Wind sway for trees, plants, flags, antennas.", roles: ["target"], duration: 3.0, loop: true, priority: "idle" },
  { id: "pulse", label: "Pulse", description: "Breathing scale pulse for gems, hearts, power-ups.", roles: ["target"], duration: 1.2, loop: true, priority: "idle" },
  { id: "shake", label: "Shake / hit", description: "Damped shake reaction.", roles: ["target"], duration: 0.5, loop: false, priority: "action" },
  { id: "open", label: "Open (door / lid / chest)", description: "Hinge rotation with overshoot around the target pivot. Params: axis, angle.", roles: ["target"], duration: 1.0, loop: false, priority: "action" },
  { id: "look_around", label: "Look around", description: "Head yaw left, hold, right, hold, back.", roles: ["head"], duration: 3.0, loop: true, priority: "idle" },
  { id: "propeller", label: "Propeller / wheel", description: "Fast continuous spin of the target around an axis.", roles: ["target"], duration: 0.4, loop: true, priority: "movement" },
  { id: "item_float", label: "Pickup float", description: "Collectible bob + spin (coins, gems, weapons on pedestal).", roles: ["root"], duration: 2.0, loop: true, priority: "idle" },
  { id: "death", label: "Fall over", description: "Fall backward with bounce, limbs flop.", roles: ["root", "leftArm", "rightArm"], duration: 1.4, loop: false, priority: "action" },
];

const norm = (s: string) => s.toLowerCase().replace(/[\s_\-.]/g, "");

const ROLE_PATTERNS: Record<Exclude<Role, "root" | "target" | "tail">, RegExp[]> = {
  torso: [/^torso$/, /^body$/, /uppertorso/, /torso/, /chest/, /^body/, /hull/, /trunk/],
  head: [/^head$/, /head/, /skull/],
  leftArm: [/^(left|l)(upper)?arm/, /armleft|arml$/, /lefthand/, /leftclaw/],
  rightArm: [/^(right|r)(upper)?arm/, /armright|armr$/, /righthand/, /rightclaw/],
  leftLeg: [/^(left|l)(upper)?leg/, /legleft|legl$/, /leftfoot/],
  rightLeg: [/^(right|r)(upper)?leg/, /legright|legr$/, /rightfoot/],
  frontLeftLeg: [/front(left|l)leg/, /(left|l)front(leg)?/, /^fl(leg)?$/, /legfl/],
  frontRightLeg: [/front(right|r)leg/, /(right|r)front(leg)?/, /^fr(leg)?$/, /legfr/],
  backLeftLeg: [/(back|rear|hind)(left|l)leg/, /(left|l)(back|rear|hind)(leg)?/, /^bl(leg)?$/, /legbl/],
  backRightLeg: [/(back|rear|hind)(right|r)leg/, /(right|r)(back|rear|hind)(leg)?/, /^br(leg)?$/, /legbr/],
  leftWing: [/(left|l)wing/, /wing(left|l)$/],
  rightWing: [/(right|r)wing/, /wing(right|r)$/],
  weapon: [/sword|weapon|blade|axe|staff|wand|hammer|gun|bow|spear|tool|katana|dagger|mace/],
};

export function detectRoles(project: Project): Partial<Record<Role, Part>> {
  const out: Partial<Record<Role, Part>> = {};
  for (const [role, pats] of Object.entries(ROLE_PATTERNS) as [Role, RegExp[]][]) {
    for (const re of pats) {
      const p = project.parts.find((pt) => re.test(norm(pt.name)));
      if (p) {
        out[role] = p;
        break;
      }
    }
  }
  // Roblox R15 and Animatorz rigs: arms and legs start at the upper segment
  const named = (n: string) => project.parts.find((p) => norm(p.name) === n);
  out.torso = named("uppertorso") ?? out.torso;
  out.frontLeftLeg = named("frontleftupperleg") ?? out.frontLeftLeg;
  out.frontRightLeg = named("frontrightupperleg") ?? out.frontRightLeg;
  out.backLeftLeg = named("backleftupperleg") ?? out.backLeftLeg;
  out.backRightLeg = named("backrightupperleg") ?? out.backRightLeg;
  const tops = project.parts.filter((p) => !p.parentId);
  out.root =
    tops.find((p) => /root|body|torso|base|hull|main/.test(norm(p.name))) ??
    [...tops].sort((a, b) => b.grid.size - a.grid.size)[0] ??
    project.parts[0];
  return out;
}

function tailChain(project: Project, explicit?: Part): Part[] {
  const tails = project.parts.filter((p) => /tail/.test(norm(p.name)));
  if (explicit && !tails.includes(explicit)) tails.unshift(explicit);
  return tails.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

export interface PresetOptions {
  duration?: number;
  intensity?: number;
  parts?: Record<string, string>;
  target?: string;
  axis?: "x" | "y" | "z";
  angle?: number;
}

type KeySpec = [number, Partial<Pose>, Easing?];

export function applyPreset(project: Project, clip: AnimationClip, presetId: string, opts: PresetOptions = {}) {
  const info = PRESETS.find((p) => p.id === presetId);
  if (!info) throw new Error(`Unknown preset "${presetId}". Available: ${PRESETS.map((p) => p.id).join(", ")}`);
  const I = Math.max(0.1, Math.min(3, opts.intensity ?? 1));
  const D = opts.duration ?? (clip.duration > 0.05 && clip.tracks && Object.keys(clip.tracks).length ? clip.duration : info.duration);
  clip.duration = D;
  clip.loop = info.loop;
  if (!clip.priority) clip.priority = info.priority;

  const roles = detectRoles(project);
  for (const [role, ref] of Object.entries(opts.parts ?? {})) {
    const p = findPart(project, ref);
    if (!p) throw new Error(`Part "${ref}" (for role ${role}) not found`);
    roles[role as Role] = p;
  }
  const target = opts.target ? findPart(project, opts.target) : roles.root;
  if (opts.target && !target) throw new Error(`Target part "${opts.target}" not found`);
  roles.target = target;

  const applied: string[] = [];
  const missing: string[] = [];
  const put = (role: Role, specs: KeySpec[] | Keyframe[]) => {
    const part = roles[role];
    if (!part) {
      missing.push(role);
      return;
    }
    const keys: Keyframe[] = (specs as (KeySpec | Keyframe)[]).map((s) =>
      Array.isArray(s) ? makeKey(s[0] * D, s[1], s[2] ?? "sineInOut") : s,
    );
    clip.tracks[part.id] = keys;
    applied.push(part.name);
  };
  const putPart = (part: Part, keys: Keyframe[]) => {
    clip.tracks[part.id] = keys;
    applied.push(part.name);
  };
  /** Sample a continuous function into linear keys (smooth multi-channel curves). */
  const sampled = (fn: (f: number) => Partial<Pose>, samples = 16): Keyframe[] => {
    const keys: Keyframe[] = [];
    for (let i = 0; i <= samples; i++) keys.push(makeKey((i / samples) * D, fn(i / samples), "linear"));
    return keys;
  };
  const sin = (f: number, phase = 0) => Math.sin(2 * Math.PI * (f - phase));
  const axisVec = (a: "x" | "y" | "z" | undefined, deg: number): Vec3 =>
    a === "x" ? [deg, 0, 0] : a === "z" ? [0, 0, deg] : [0, deg, 0];
  const torsoOrRoot: Role = roles.torso ? "torso" : "root";

  switch (presetId) {
    case "idle": {
      put(torsoOrRoot, [
        [0, { scale: [1, 1, 1] }],
        [0.5, { scale: [1 + 0.012 * I, 1 + 0.03 * I, 1 + 0.012 * I], position: [0, 0.15 * I, 0] }],
        [1, { scale: [1, 1, 1] }],
      ]);
      put("head", [
        [0, { rotation: [0, 0, 0] }],
        [0.55, { position: [0, 0.2 * I, 0], rotation: [-2.5 * I, 0, 0] }],
        [1, { rotation: [0, 0, 0] }],
      ]);
      put("leftArm", [
        [0, { rotation: [0, 0, 0] }],
        [0.5, { rotation: [1.5 * I, 0, -3 * I] }],
        [1, { rotation: [0, 0, 0] }],
      ]);
      put("rightArm", [
        [0, { rotation: [0, 0, 0] }],
        [0.5, { rotation: [1.5 * I, 0, 3 * I] }],
        [1, { rotation: [0, 0, 0] }],
      ]);
      break;
    }
    case "float": {
      put("root", sampled((f) => ({ position: [0, (0.6 + 0.6 * sin(f, 0.25)) * I, 0], rotation: [1.5 * I * sin(f, 0.1), 0, 3 * I * sin(f)] }), 16));
      break;
    }
    case "spin": {
      const a = opts.axis ?? "y";
      put("target", [
        [0, { rotation: axisVec(a, 0) }, "linear"],
        [1, { rotation: axisVec(a, opts.angle ?? 360) }, "linear"],
      ]);
      break;
    }
    case "walk":
    case "run": {
      const run = presetId === "run";
      const A = (run ? 50 : 28) * I; // leg swing
      const B = (run ? 45 : 22) * I; // arm swing
      const bob = (run ? 1.0 : 0.55) * I;
      const lean = run ? -8 * I : -1.5 * I;
      put("leftLeg", sampled((f) => ({ rotation: [A * Math.cos(2 * Math.PI * f), 0, 0] }), 12));
      put("rightLeg", sampled((f) => ({ rotation: [-A * Math.cos(2 * Math.PI * f), 0, 0] }), 12));
      put("leftArm", sampled((f) => ({ rotation: [-B * Math.cos(2 * Math.PI * f), 0, run ? -6 : -2] }), 12));
      put("rightArm", sampled((f) => ({ rotation: [B * Math.cos(2 * Math.PI * f), 0, run ? 6 : 2] }), 12));
      // body bobs up when legs pass under the hips (twice per cycle)
      const bodyRole: Role = roles.torso ? "torso" : "root";
      put(bodyRole, sampled((f) => ({ position: [0, bob * Math.abs(Math.sin(2 * Math.PI * f)), 0], rotation: [lean, 5 * I * Math.cos(2 * Math.PI * f), 0] }), 16));
      put("head", sampled((f) => ({ rotation: [-lean * 0.6, -3 * I * Math.cos(2 * Math.PI * f), 0] }), 12));
      break;
    }
    case "jump": {
      put("root", [
        [0, { position: [0, 0, 0], scale: [1, 1, 1] }, "quadOut"],
        [0.18, { position: [0, -0.8 * I, 0], scale: [1.12, 0.84, 1.12] }, "quadIn"],
        [0.3, { position: [0, 0.6 * I, 0], scale: [0.9, 1.16, 0.9] }, "quadOut"],
        [0.55, { position: [0, 6 * I, 0], scale: [1, 1, 1] }, "quadIn"],
        [0.78, { position: [0, 0, 0], scale: [1.16, 0.8, 1.16] }, "backOut"],
        [1, { position: [0, 0, 0], scale: [1, 1, 1] }],
      ]);
      put("leftArm", [
        [0, {}],
        [0.18, { rotation: [-30, 0, -10] }, "quadOut"],
        [0.55, { rotation: [10, 0, -70 * I] }, "sineInOut"],
        [0.8, { rotation: [0, 0, -20] }],
        [1, {}],
      ]);
      put("rightArm", [
        [0, {}],
        [0.18, { rotation: [-30, 0, 10] }, "quadOut"],
        [0.55, { rotation: [10, 0, 70 * I] }, "sineInOut"],
        [0.8, { rotation: [0, 0, 20] }],
        [1, {}],
      ]);
      put("leftLeg", [[0, {}], [0.18, { rotation: [10, 0, 0] }], [0.55, { rotation: [25 * I, 0, -4] }], [0.78, { rotation: [8, 0, 0] }], [1, {}]]);
      put("rightLeg", [[0, {}], [0.18, { rotation: [10, 0, 0] }], [0.55, { rotation: [-10 * I, 0, 4] }], [0.78, { rotation: [8, 0, 0] }], [1, {}]]);
      break;
    }
    case "wave": {
      put("rightArm", [
        [0, { rotation: [0, 0, 0] }, "backOut"],
        [0.2, { rotation: [0, 0, 155] }, "sineInOut"],
        [0.33, { rotation: [0, -15, 130] }, "sineInOut"],
        [0.46, { rotation: [0, 15, 160] }, "sineInOut"],
        [0.59, { rotation: [0, -15, 130] }, "sineInOut"],
        [0.72, { rotation: [0, 15, 160] }, "cubicInOut"],
        [1, { rotation: [0, 0, 0] }],
      ]);
      put("head", [[0, {}], [0.25, { rotation: [0, -8, 6 * I] }], [0.75, { rotation: [0, -8, 6 * I] }], [1, {}]]);
      break;
    }
    case "attack": {
      const armRole: Role = roles.rightArm ? "rightArm" : roles.weapon ? "weapon" : "target";
      put(armRole, [
        [0, { rotation: [0, 0, 0] }, "quadOut"],
        [0.3, { rotation: [-110 * I, 0, 15] }, "cubicIn"],
        [0.42, { rotation: [65 * I, 0, -5] }, "backOut"],
        [0.56, { rotation: [45 * I, 0, 0] }, "sineInOut"],
        [1, { rotation: [0, 0, 0] }],
      ]);
      if (roles.torso)
        put("torso", [
          [0, {}, "quadOut"],
          [0.3, { rotation: [-4, -22 * I, 0] }, "cubicIn"],
          [0.44, { rotation: [6, 25 * I, 0] }, "backOut"],
          [1, {}],
        ]);
      break;
    }
    case "wing_flap": {
      put("rightWing", sampled((f) => ({ rotation: [0, 0, 30 * I * Math.cos(2 * Math.PI * f)] }), 12));
      put("leftWing", sampled((f) => ({ rotation: [0, 0, -30 * I * Math.cos(2 * Math.PI * f)] }), 12));
      put("root", sampled((f) => ({ position: [0, -0.5 * I * Math.cos(2 * Math.PI * f), 0] }), 12));
      break;
    }
    case "tail_wag": {
      const chain = tailChain(project, roles.target !== roles.root ? roles.target : undefined);
      if (!chain.length) missing.push("tail");
      chain.forEach((part, k) =>
        putPart(part, sampled((f) => ({ rotation: [3 * I * sin(f, 0.25 + k * 0.08), 25 * I * (1 + k * 0.25) * sin(f, k * 0.12), 0] }), 16)),
      );
      break;
    }
    case "quadruped_walk": {
      const A = 25 * I;
      put("frontLeftLeg", sampled((f) => ({ rotation: [A * Math.cos(2 * Math.PI * f), 0, 0] }), 12));
      put("backRightLeg", sampled((f) => ({ rotation: [A * Math.cos(2 * Math.PI * f), 0, 0] }), 12));
      put("frontRightLeg", sampled((f) => ({ rotation: [-A * Math.cos(2 * Math.PI * f), 0, 0] }), 12));
      put("backLeftLeg", sampled((f) => ({ rotation: [-A * Math.cos(2 * Math.PI * f), 0, 0] }), 12));
      put("root", sampled((f) => ({ position: [0, 0.35 * I * Math.abs(Math.sin(2 * Math.PI * f)), 0], rotation: [0, 0, 1.5 * I * Math.sin(2 * Math.PI * f)] }), 16));
      put("head", sampled((f) => ({ rotation: [3 * I * Math.sin(4 * Math.PI * f), 0, 0] }), 12));
      const chain = tailChain(project);
      chain.forEach((part, k) => putPart(part, sampled((f) => ({ rotation: [0, 12 * I * sin(f, k * 0.1), 0] }), 12)));
      break;
    }
    case "bounce": {
      put("root", [
        [0, { position: [0, 0, 0], scale: [1.18, 0.78, 1.18] }, "quadOut"],
        [0.12, { position: [0, 0.6 * I, 0], scale: [0.86, 1.18, 0.86] }, "quadOut"],
        [0.5, { position: [0, 4.5 * I, 0], scale: [1, 1, 1] }, "quadIn"],
        [0.88, { position: [0, 0.4, 0], scale: [0.9, 1.12, 0.9] }, "quadOut"],
        [1, { position: [0, 0, 0], scale: [1.18, 0.78, 1.18] }],
      ]);
      break;
    }
    case "sway": {
      put("target", sampled((f) => ({ rotation: [1.5 * I * sin(f, 0.2), 0, 3.5 * I * sin(f)] }), 16));
      break;
    }
    case "pulse": {
      const s = 1 + 0.08 * I;
      put("target", [
        [0, { scale: [1, 1, 1] }],
        [0.5, { scale: [s, s, s] }],
        [1, { scale: [1, 1, 1] }],
      ]);
      break;
    }
    case "shake": {
      put("target", sampled((f) => ({ rotation: [0, 4 * I * Math.sin(f * 40) * (1 - f), 9 * I * Math.sin(f * 30) * (1 - f)], position: [0.4 * I * Math.sin(f * 50) * (1 - f), 0, 0] }), 20));
      break;
    }
    case "open": {
      const ang = opts.angle ?? 100;
      put("target", [
        [0, { rotation: axisVec(opts.axis ?? "y", 0) }, "backOut"],
        [0.75, { rotation: axisVec(opts.axis ?? "y", ang) }, "constant"],
        [1, { rotation: axisVec(opts.axis ?? "y", ang) }],
      ]);
      break;
    }
    case "look_around": {
      put("head", [
        [0, { rotation: [0, 0, 0] }, "cubicInOut"],
        [0.2, { rotation: [-3, 40 * I, 0] }, "sineInOut"],
        [0.38, { rotation: [-3, 40 * I, 2] }, "cubicInOut"],
        [0.62, { rotation: [-3, -40 * I, -2] }, "sineInOut"],
        [0.8, { rotation: [-3, -40 * I, 0] }, "cubicInOut"],
        [1, { rotation: [0, 0, 0] }],
      ]);
      break;
    }
    case "propeller": {
      put("target", [
        [0, { rotation: axisVec(opts.axis ?? "y", 0) }, "linear"],
        [1, { rotation: axisVec(opts.axis ?? "y", opts.angle ?? 360) }, "linear"],
      ]);
      break;
    }
    case "item_float": {
      put("root", sampled((f) => ({ position: [0, (0.8 + 0.8 * sin(f, 0.25)) * I, 0], rotation: [0, 360 * f, 0] }), 24));
      break;
    }
    case "death": {
      put("root", [
        [0, { rotation: [0, 0, 0] }, "quadOut"],
        [0.15, { rotation: [-8, 0, 0], position: [0, 0.3, 0] }, "bounceOut"],
        [0.8, { rotation: [88, 0, 0], position: [0, 0, 0] }, "constant"],
        [1, { rotation: [88, 0, 0] }],
      ]);
      put("leftArm", [[0, {}], [0.4, { rotation: [-40, 0, -35] }, "bounceOut"], [0.85, { rotation: [-20, 0, -60] }], [1, { rotation: [-20, 0, -60] }]]);
      put("rightArm", [[0, {}], [0.4, { rotation: [-40, 0, 35] }, "bounceOut"], [0.85, { rotation: [-20, 0, 60] }], [1, { rotation: [-20, 0, 60] }]]);
      break;
    }
  }
  return { applied: [...new Set(applied)], missing: [...new Set(missing)], duration: D, loop: clip.loop };
}
