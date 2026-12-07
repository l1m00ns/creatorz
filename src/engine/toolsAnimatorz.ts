import * as THREE from "three";
import type { ToolDef } from "./tools";
import type { AnimationClip, Keyframe, Vec3 } from "../core/types";
import { evalTrack, makeKey, sortKeys } from "../core/anim";
import { boundsOf, fitChain, fitHumanoid, fitQuadruped, sectionBlobs, type Axis, type RigJoint } from "../core/autorig";
import { modelTriangles, modelVertices } from "../core/modelData";
import { uid } from "../core/project";
import { applySkeleton, bindSkin, surfaceSamples } from "./rig";
import { arr, bool, en, int, needPart, num, obj, str, vec, vec3 } from "./toolkit";
import type { ProjectDoc } from "../store/doc";

const EASINGS = ["linear", "constant", "sineIn", "sineOut", "sineInOut", "quadIn", "quadOut", "quadInOut", "cubicIn", "cubicOut", "cubicInOut", "backIn", "backOut", "backInOut", "elasticOut", "bounceOut"];

const fmt = (n: number) => +n.toFixed(2);

function clipFor(doc: ProjectDoc, name: string, create: boolean): AnimationClip {
  const c = doc.clip(name);
  if (c) return c;
  if (!create) throw new Error(`Animation "${name}" not found. Existing: ${doc.project.animations.map((a) => a.name).join(", ") || "none"}`);
  doc.markStruct();
  const clip: AnimationClip = { id: uid("a_"), name: String(name).slice(0, 48), duration: 1, loop: true, priority: "action", tracks: {} };
  doc.project.animations.push(clip);
  return clip;
}

function sectionTable(points: Float32Array, levels = 14) {
  const { max } = boundsOf(points);
  const H = max[1] || 1;
  const rows: string[] = [];
  for (let i = levels; i >= 0; i--) {
    const y = (H * (i + 0.2)) / (levels + 0.4);
    const blobs = sectionBlobs(points, "y", y, H * 0.012, H * 0.025);
    rows.push(`  y=${fmt(y)}: ${blobs.length ? blobs.map((b) => `x[${fmt(b.min[0])}..${fmt(b.max[0])}] z[${fmt(b.min[1])}..${fmt(b.max[1])}]`).join("  ") : "nothing"}`);
  }
  return rows.join("\n");
}

function guessTemplate(points: Float32Array) {
  const { min, max } = boundsOf(points);
  const size = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
  const low = sectionBlobs(points, "y", size[1] * 0.08, size[1] * 0.015, Math.max(...size) * 0.025).filter((b) => b.count > 3).length;
  if (low >= 4 && size[2] > size[1] * 0.6) return "quadruped";
  if (size[1] > Math.max(size[0], size[2]) * 0.8 && low <= 3) return "humanoid";
  if (Math.max(...size) > 3 * Math.min(size[0], size[1], size[2])) return "chain";
  return "custom";
}

export const ANIMATORZ_TOOLS: ToolDef[] = [
  {
    name: "analyze_model",
    title: "Analyze model",
    category: "inspect",
    mutates: false,
    description:
      "Measure the asset before rigging: geometry counts, size, whether a skeleton exists, its bones and clips, a table of horizontal cross-sections (what exists at each height, useful to locate limbs and joints) and a suggested rig template. Call it first in Animatorz.",
    schema: obj({}),
    run: (_a, { doc }) => {
      const p = doc.project;
      const pts = surfaceSamples(p, 30000);
      if (!pts.length) return "The asset is empty.";
      const { min, max } = boundsOf(pts);
      const bones = p.parts.filter((x) => p.parts.some((c) => c.parentId === x.id) || x.parentId);
      const skinned = p.model?.meshes.some((m) => m.skin);
      const L: string[] = [];
      if (p.model) L.push(`Imported from ${p.model.source}: ${modelVertices(p.model)} vertices, ${modelTriangles(p.model)} triangles, ${p.model.meshes.length} mesh(es), ${p.model.materials.length} material(s).`);
      L.push(`Size: ${fmt(max[0] - min[0])} × ${fmt(max[1] - min[1])} × ${fmt(max[2] - min[2])} units, x[${fmt(min[0])}..${fmt(max[0])}] y[${fmt(min[1])}..${fmt(max[1])}] z[${fmt(min[2])}..${fmt(max[2])}]. The front must face -Z: check it with render_views and fix it with transform_model if not.`);
      L.push(bones.length ? `Skeleton: ${p.parts.length} parts${skinned ? " with skin weights" : " (rigid)"}: ${p.parts.map((x) => x.name).join(", ")}.` : "Skeleton: none. Create one with auto_rig.");
      L.push(`Animations: ${p.animations.map((a) => `${a.name} (${fmt(a.duration)}s)`).join(", ") || "none"}.`);
      L.push(`Suggested rig template: ${guessTemplate(pts)}.`);
      L.push("Cross-sections from top to bottom (each pair of ranges is one connected piece):");
      L.push(sectionTable(pts));
      return L.join("\n");
    },
  },
  {
    name: "get_section",
    title: "Cross-section",
    category: "inspect",
    mutates: false,
    description: "Connected pieces of the asset cut by a plane, with centers and extents. Use it to place a joint exactly in the middle of a limb, for example axis 'y' at knee height, or axis 'x' through an arm in T-pose.",
    schema: obj({ axis: en(["x", "y", "z"], "Axis the plane is perpendicular to"), at: num("Plane position in units"), thickness: num("Half thickness (default 0.3)") }, ["axis", "at"]),
    run: (a, { doc }) => {
      const pts = surfaceSamples(doc.project, 60000);
      const { min, max } = boundsOf(pts);
      const cell = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]) * 0.02;
      const blobs = sectionBlobs(pts, a.axis as Axis, a.at, a.thickness ?? 0.3, cell);
      const names = a.axis === "x" ? ["y", "z"] : a.axis === "y" ? ["x", "z"] : ["x", "y"];
      if (!blobs.length) return `Nothing at ${a.axis}=${a.at}.`;
      return `${blobs.length} piece(s) at ${a.axis}=${a.at}:\n${blobs.map((b) => `  center ${names[0]}=${fmt(b.center[0])} ${names[1]}=${fmt(b.center[1])}; ${names[0]}[${fmt(b.min[0])}..${fmt(b.max[0])}] ${names[1]}[${fmt(b.min[1])}..${fmt(b.max[1])}]`).join("\n")}`;
    },
    summarize: (a) => `${a.axis}=${a.at}`,
  },
  {
    name: "auto_rig",
    title: "Auto-rig",
    category: "parts",
    mutates: true,
    description:
      "Create a skeleton fitted to the asset and bind it. Templates: humanoid (R15 names: LowerTorso, UpperTorso, Head, Left/RightUpperArm, LowerArm, Hand, UpperLeg, LowerLeg, Foot), quadruped (Hips, Spine, Chest, Neck, Head, Tail1-3, Front/Back Left/Right UpperLeg, LowerLeg, Foot), chain (snakes, tentacles, fish, ropes, along the longest axis), custom (you give every joint). Imported meshes get smooth skin weights by heat diffusion; voxels and shapes are split rigidly per bone. Always check the result with render_views(skeleton: true), then correct joints with set_joints.",
    schema: obj(
      {
        template: en(["humanoid", "quadruped", "chain", "custom"], "Skeleton template"),
        segments: int("chain: number of bones (default 6)", { minimum: 2, maximum: 32 }),
        name: str("chain: bone name prefix (default Segment)"),
        joints: arr(obj({ name: str("Bone name"), parent: str("Parent bone name (omit for the root)"), position: vec3("Joint position"), tail: vec3("End of the bone (optional)") }, ["name", "position"]), "custom: the whole skeleton. Other templates: these joints replace or extend the fitted ones."),
      },
      ["template"],
    ),
    run: async (a, { doc }) => {
      const pts = surfaceSamples(doc.project);
      if (!pts.length) throw new Error("The asset is empty.");
      let joints: RigJoint[] =
        a.template === "humanoid" ? fitHumanoid(pts) : a.template === "quadruped" ? fitQuadruped(pts) : a.template === "chain" ? fitChain(pts, a.segments ?? 6, a.name ?? "Segment") : [];
      for (const j of (a.joints ?? []) as { name: string; parent?: string; position: number[]; tail?: number[] }[]) {
        const fix: RigJoint = { name: j.name, parent: j.parent ?? null, position: vec(j.position, j.name), tail: j.tail ? vec(j.tail, j.name) : undefined };
        const at = joints.findIndex((x) => x.name.toLowerCase() === j.name.toLowerCase());
        if (at >= 0) joints[at] = { ...joints[at], position: fix.position, tail: fix.tail ?? joints[at].tail, parent: j.parent ?? joints[at].parent };
        else joints = [...joints, fix];
      }
      if (!joints.length) throw new Error("custom needs a joints list.");
      const names = new Set(joints.map((j) => j.name));
      for (const j of joints) if (j.parent && !names.has(j.parent)) throw new Error(`Joint "${j.name}" has an unknown parent "${j.parent}".`);
      const r = await applySkeleton(doc, joints);
      return `Skeleton with ${r.parts.length} bones. ${r.skinned ? `${r.skinned} mesh(es) skinned. ` : ""}${r.moved ? `${r.moved} voxels/shapes assigned to bones. ` : ""}${r.removed.length ? `Removed empty parts: ${r.removed.join(", ")}. ` : ""}\nJoints:\n${joints.map((j) => `  ${j.name}${j.parent ? ` (child of ${j.parent})` : " (root)"} at [${j.position.map(fmt).join(", ")}]`).join("\n")}\nNow check it: render_views(views: ["front", "right"], skeleton: true).`;
    },
    summarize: (a) => a.template,
  },
  {
    name: "set_joints",
    title: "Move joints",
    category: "parts",
    mutates: true,
    description: "Move skeleton joints to exact positions without moving the geometry, then recompute the skin weights of imported meshes. Children keep their own absolute positions.",
    schema: obj(
      {
        joints: { type: "object", description: 'Bone name → position, e.g. {"RightLowerArm": [9.2, 21.4, 0.1]}', additionalProperties: vec3("Position") },
        tails: { type: "object", description: "Bone name → end of the bone (optional)", additionalProperties: vec3("Position") },
        rebind: bool("Recompute skin weights (default true)"),
      },
      ["joints"],
    ),
    run: async (a, { doc }) => {
      doc.markStruct();
      const moved: string[] = [];
      for (const [name, pos] of Object.entries(a.joints as Record<string, number[]>)) {
        const part = needPart(doc, name);
        part.pivot = vec(pos, name);
        part.rev++;
        moved.push(`${part.name} [${part.pivot.map(fmt).join(", ")}]`);
      }
      for (const [name, pos] of Object.entries((a.tails ?? {}) as Record<string, number[]>)) needPart(doc, name).tail = vec(pos, name);
      const skinned = doc.project.model?.meshes.some((m) => m.skin);
      if (skinned && a.rebind !== false) {
        const ids = doc.project.model!.meshes.find((m) => m.skin)!.skin!.joints;
        await bindSkin(doc, ids);
      }
      return `Moved ${moved.join(", ")}.${skinned && a.rebind !== false ? " Skin weights recomputed." : ""}`;
    },
    summarize: (a) => Object.keys(a.joints ?? {}).join(", "),
  },
  {
    name: "bind_skin",
    title: "Bind skin",
    category: "parts",
    mutates: true,
    description: "Recompute the skin weights of imported meshes from the current skeleton (heat diffusion). auto_rig and set_joints already do it; use it after creating or deleting bones by hand.",
    schema: obj({}),
    run: async (_a, { doc }) => {
      if (!doc.project.model) throw new Error("Only imported meshes have skin weights. Voxels and shapes are rigid per part.");
      const n = await bindSkin(doc);
      return `${n} mesh(es) bound to ${doc.project.parts.length} bones.`;
    },
  },
  {
    name: "transform_model",
    title: "Transform model",
    category: "modify",
    mutates: false,
    description: "Rotate, scale or re-center an imported model, its joints included. Use it right after import when the model does not face -Z or does not stand upright. Do it before animating: existing rotation keys are not converted. Not undoable: apply the inverse to revert.",
    schema: obj({ rotate: vec3("Degrees around x, y, z"), scale: num("Uniform scale"), recenter: bool("Center on x/z and put the lowest point on y = 0 (default true)") }),
    run: (a, { doc }) => {
      const model = doc.project.model;
      if (!model) throw new Error("This asset has no imported model.");
      const euler = a.rotate ? new THREE.Euler(...(vec(a.rotate, "rotate").map((d) => (d * Math.PI) / 180) as [number, number, number]), "XYZ") : new THREE.Euler();
      const k = a.scale ?? 1;
      const M = new THREE.Matrix4().compose(new THREE.Vector3(), new THREE.Quaternion().setFromEuler(euler), new THREE.Vector3(k, k, k));
      const apply = (m: THREE.Matrix4) => {
        const nm = new THREE.Matrix3().getNormalMatrix(m);
        const v = new THREE.Vector3();
        for (const mesh of model.meshes) {
          for (let i = 0; i < mesh.positions.length; i += 3) {
            v.fromArray(mesh.positions, i).applyMatrix4(m).toArray(mesh.positions, i);
            v.fromArray(mesh.normals, i).applyMatrix3(nm).normalize().toArray(mesh.normals, i);
          }
        }
        for (const part of doc.project.parts) {
          part.pivot = v.fromArray(part.pivot).applyMatrix4(m).toArray() as Vec3;
          if (part.tail) part.tail = v.fromArray(part.tail).applyMatrix4(m).toArray() as Vec3;
          part.rev++;
        }
      };
      apply(M);
      if (a.recenter !== false) {
        const box = new THREE.Box3();
        const v = new THREE.Vector3();
        for (const mesh of model.meshes) for (let i = 0; i < mesh.positions.length; i += 3) box.expandByPoint(v.fromArray(mesh.positions, i));
        const c = box.getCenter(new THREE.Vector3());
        apply(new THREE.Matrix4().makeTranslation(-c.x, -box.min.y, -c.z));
      }
      for (const mesh of model.meshes) mesh.positions = mesh.positions.slice(), (mesh.normals = mesh.normals.slice());
      model.rev++;
      doc.dirty = true;
      doc.touch();
      return "Model transformed. Look at it again with render_views.";
    },
  },
  {
    name: "set_pose",
    title: "Set pose",
    category: "animate",
    mutates: true,
    description:
      "Key a whole-body pose at one time of a clip, across many parts in one call. This is the main tool for hand-made animation: block the key poses first (contact, down, passing, up...), then refine. Channels you omit keep their current value. Rotation in degrees around the pivot; +X swings a hanging limb forward (toward -Z), +Z raises the right (+X) arm outward, -Z raises the left arm, +Y turns the head to its left. Position is an offset in units.",
    schema: obj(
      {
        animation: str("Clip name (created if missing)"),
        time: num("Seconds"),
        pose: {
          type: "object",
          description: 'Part name → channels, e.g. {"RightUpperArm": {"rotation": [40, 0, 0]}, "LowerTorso": {"position": [0, -0.4, 0]}}',
          additionalProperties: obj({ rotation: vec3("Euler degrees XYZ"), position: vec3("Offset in units"), scale: vec3("Scale") }),
        },
        easing: en(EASINGS, "Easing of the segment after this pose (default sineInOut)"),
        duration: num("Set the clip duration too"),
        loop: bool("Set whether the clip loops"),
      },
      ["animation", "time", "pose"],
    ),
    run: (a, { doc }) => {
      doc.markStruct();
      const clip = clipFor(doc, a.animation, true);
      if (a.duration !== undefined) clip.duration = Math.max(0.05, a.duration);
      if (a.loop !== undefined) clip.loop = a.loop;
      if (a.time > clip.duration) clip.duration = a.time;
      const names: string[] = [];
      for (const [name, ch] of Object.entries(a.pose as Record<string, { rotation?: number[]; position?: number[]; scale?: number[] }>)) {
        const part = needPart(doc, name);
        const keys = clip.tracks[part.id] ?? [];
        const cur = evalTrack(keys, a.time);
        const key = makeKey(+a.time.toFixed(3), { rotation: ch.rotation ? vec(ch.rotation, name) : cur.rotation, position: ch.position ? vec(ch.position, name) : cur.position, scale: ch.scale ? vec(ch.scale, name) : cur.scale }, a.easing ?? "sineInOut");
        const i = keys.findIndex((k) => Math.abs(k.time - key.time) < 1e-3);
        if (i >= 0) keys[i] = key;
        else keys.push(key);
        sortKeys(keys);
        clip.tracks[part.id] = keys;
        names.push(part.name);
      }
      return `Pose keyed at ${a.time}s in "${clip.name}" on ${names.length} part(s).`;
    },
    summarize: (a) => `${a.animation} @ ${a.time}s`,
  },
  {
    name: "mirror_keys",
    title: "Mirror keys",
    category: "animate",
    mutates: true,
    description:
      "Copy the keys of Right parts to the matching Left parts (or the reverse), with mirrored rotation and position. With phase 0.5 the other side plays half a cycle later: animate one arm and leg of a walk or run, then mirror them with phase 0.5 to get the opposite side.",
    schema: obj({ animation: str("Clip name"), from: en(["right", "left"], "Side to copy from (default right)"), phase: num("Shift as a fraction of the clip, 0-1 (default 0)"), parts: arr(str("Part"), "Only these source parts") }, ["animation"]),
    run: (a, { doc }) => {
      doc.markStruct();
      const clip = clipFor(doc, a.animation, false);
      const from = a.from === "left" ? "Left" : "Right";
      const to = from === "Left" ? "Right" : "Left";
      const shift = (a.phase ?? 0) * clip.duration;
      let done = 0;
      for (const part of doc.project.parts) {
        if (!part.name.includes(from) || (a.parts && !a.parts.includes(part.name))) continue;
        const keys = clip.tracks[part.id];
        if (!keys?.length) continue;
        const twin = doc.project.parts.find((p) => p.name === part.name.replace(from, to));
        if (!twin) continue;
        const out: Keyframe[] = keys.map((k) => {
          let t = k.time + shift;
          if (clip.loop && clip.duration > 0) t = ((t % clip.duration) + clip.duration) % clip.duration;
          return { ...k, time: +t.toFixed(3), rotation: [k.rotation[0], -k.rotation[1], -k.rotation[2]], position: [-k.position[0], k.position[1], k.position[2]], scale: [...k.scale] as Vec3 };
        });
        sortKeys(out);
        // keep the loop closed after the shift
        if (clip.loop && shift && out.length) {
          const first = out[0];
          if (first.time > 0.001) out.unshift({ ...evalAsKey(out, 0, first.easing) });
          const last = out[out.length - 1];
          if (last.time < clip.duration - 0.001) out.push({ ...out[0], time: clip.duration });
        }
        clip.tracks[twin.id] = out;
        done++;
      }
      return `Mirrored ${done} track(s) from ${from} to ${to}${shift ? ` with a ${fmt(shift)}s shift` : ""}.`;
    },
    summarize: (a) => `${a.animation}${a.phase ? ` phase ${a.phase}` : ""}`,
  },
  {
    name: "shift_keys",
    title: "Shift keys",
    category: "animate",
    mutates: true,
    description: "Shift tracks in time, wrapping around in loops. Delaying a child a few frames after its parent gives overlap and follow-through (Tail2 after Tail1, Head after UpperTorso, forearm after upper arm).",
    schema: obj({ animation: str("Clip name"), parts: arr(str("Part"), "Parts to shift"), seconds: num("Positive = later") }, ["animation", "parts", "seconds"]),
    run: (a, { doc }) => {
      doc.markStruct();
      const clip = clipFor(doc, a.animation, false);
      for (const name of a.parts as string[]) {
        const part = needPart(doc, name);
        const keys = clip.tracks[part.id];
        if (!keys?.length) continue;
        const moved = keys.map((k) => {
          let t = k.time + a.seconds;
          if (clip.loop) t = ((t % clip.duration) + clip.duration) % clip.duration;
          else t = Math.max(0, Math.min(clip.duration, t));
          return { ...k, time: +t.toFixed(3) };
        });
        sortKeys(moved);
        if (clip.loop && moved.length) {
          if (moved[0].time > 0.001) moved.unshift(evalAsKey(keys, ((0 - a.seconds) % clip.duration + clip.duration) % clip.duration, moved[0].easing));
          if (moved[moved.length - 1].time < clip.duration - 0.001) moved.push({ ...moved[0], time: clip.duration });
        }
        clip.tracks[part.id] = moved;
      }
      return `Shifted ${a.parts.length} track(s) by ${a.seconds}s.`;
    },
    summarize: (a) => `${a.animation}: ${a.seconds}s`,
  },
  {
    name: "retime_animation",
    title: "Retime",
    category: "animate",
    mutates: true,
    description: "Change the length of a clip and scale all its keys and events to fit. Faster reads heavier and snappier; slower reads calmer.",
    schema: obj({ animation: str("Clip name"), duration: num("New duration in seconds", { minimum: 0.05 }) }, ["animation", "duration"]),
    run: (a, { doc }) => {
      doc.markStruct();
      const clip = clipFor(doc, a.animation, false);
      const k = a.duration / clip.duration;
      for (const keys of Object.values(clip.tracks)) for (const key of keys) key.time = +(key.time * k).toFixed(3);
      for (const e of clip.events ?? []) e.time = +(e.time * k).toFixed(3);
      clip.duration = a.duration;
      return `"${clip.name}" now lasts ${a.duration}s.`;
    },
  },
];

type RigIssue = { sev: "HIGH" | "MEDIUM" | "LOW"; text: string; fix: string };

/** Quality check of an imported model: skeleton, weights, clips. */
export function validateRig(doc: ProjectDoc, issues: RigIssue[], report: (head: string, issues: RigIssue[]) => string) {
  const p = doc.project;
  const model = p.model!;
  const moving = p.parts.filter((x) => x.parentId || p.parts.some((c) => c.parentId === x.id));
  if (!moving.length) issues.push({ sev: "HIGH", text: "the model has no skeleton", fix: "analyze_model, then auto_rig" });
  const skinned = model.meshes.filter((m) => m.skin);
  const rigid = model.meshes.filter((m) => !m.skin && !m.partId);
  if (moving.length && !skinned.length && model.meshes.every((m) => !m.partId)) issues.push({ sev: "HIGH", text: "the mesh is not bound to the skeleton", fix: "bind_skin" });
  if (rigid.length && skinned.length) issues.push({ sev: "MEDIUM", text: `${rigid.length} mesh(es) follow no bone`, fix: "bind_skin" });
  if (moving.length && !p.animations.length) issues.push({ sev: "MEDIUM", text: "no animation yet", fix: "set_pose" });
  for (const clip of p.animations) {
    const tracks = Object.entries(clip.tracks).filter(([, k]) => k.length > 1);
    if (clip.loop)
      for (const [id, keys] of tracks) {
        const a = keys[0], b = keys[keys.length - 1];
        const gap = Math.max(...[0, 1, 2].map((i) => Math.abs(a.rotation[i] - b.rotation[i])));
        if (b.time >= clip.duration - 0.02 && gap > 3) issues.push({ sev: "MEDIUM", text: `"${clip.name}" pops at the loop on ${p.parts.find((x) => x.id === id)?.name}: first and last keys differ by ${gap.toFixed(0)}°`, fix: "copy the first pose to the last time" });
      }
    for (const [id, keys] of tracks) {
      if (keys.some((k) => k.rotation.some((r) => Math.abs(r) > 200))) issues.push({ sev: "LOW", text: `"${clip.name}" rotates ${p.parts.find((x) => x.id === id)?.name} past 200°`, fix: "check for a limb spinning the wrong way" });
    }
  }
  return report(`Imported model · ${modelTriangles(model)} triangles · ${moving.length} bones · ${p.animations.length} clip(s)`, issues);
}

function evalAsKey(keys: Keyframe[], time: number, easing: Keyframe["easing"]): Keyframe {
  const p = evalTrack(keys, time);
  return { time: 0, position: p.position, rotation: p.rotation, scale: p.scale, easing };
}
