import { Euler, Matrix4 } from "three";
import type { AnimationClip, Easing, Part, Project, Vec3 } from "../types";
import { MATERIALS } from "../types";
import { greedyBoxes, type VoxBox } from "../boxes";
import { voxColor, voxMat } from "../grid";
import { toHex } from "../color";
import { bakeClip, evalTrack, DEG, IDENTITY_POSE, type Pose } from "../anim";
import { exportOffset, exportParts, fmt, safeFileName, type ExportFile, type ExportOptions } from "./common";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

class Refs {
  n = 0;
  next() {
    return "RBX" + (++this.n).toString(16).toUpperCase().padStart(8, "0");
  }
}

function rotMatrix(rotDeg: Vec3): number[] {
  const m = new Matrix4().makeRotationFromEuler(new Euler(rotDeg[0] * DEG, rotDeg[1] * DEG, rotDeg[2] * DEG, "XYZ"));
  const e = m.elements; // column-major
  return [e[0], e[4], e[8], e[1], e[5], e[9], e[2], e[6], e[10]];
}

const ID_ROT = [1, 0, 0, 0, 1, 0, 0, 0, 1];

function cframe(name: string, p: Vec3, r: number[] = ID_ROT) {
  return (
    `<CoordinateFrame name="${name}"><X>${fmt(p[0])}</X><Y>${fmt(p[1])}</Y><Z>${fmt(p[2])}</Z>` +
    `<R00>${fmt(r[0], 6)}</R00><R01>${fmt(r[1], 6)}</R01><R02>${fmt(r[2], 6)}</R02>` +
    `<R10>${fmt(r[3], 6)}</R10><R11>${fmt(r[4], 6)}</R11><R12>${fmt(r[5], 6)}</R12>` +
    `<R20>${fmt(r[6], 6)}</R20><R21>${fmt(r[7], 6)}</R21><R22>${fmt(r[8], 6)}</R22></CoordinateFrame>`
  );
}

const vec3 = (name: string, v: Vec3) => `<Vector3 name="${name}"><X>${fmt(v[0])}</X><Y>${fmt(v[1])}</Y><Z>${fmt(v[2])}</Z></Vector3>`;

interface PartProps {
  name: string;
  pos: Vec3;
  size: Vec3;
  color: number;
  mat: number;
  anchored: boolean;
  canCollide: boolean;
  transparency?: number;
  massless?: boolean;
}

function partXml(ref: string, p: PartProps, children = "") {
  const m = MATERIALS[p.mat] ?? MATERIALS[0];
  const transparency = p.transparency ?? (m.opacity < 1 ? +(1 - m.opacity).toFixed(2) : 0);
  return (
    `<Item class="Part" referent="${ref}"><Properties>` +
    `<bool name="Anchored">${p.anchored}</bool>` +
    `<token name="BottomSurface">0</token><token name="TopSurface">0</token>` +
    `<bool name="CanCollide">${p.canCollide}</bool><bool name="CanTouch">${p.canCollide}</bool>` +
    `<bool name="CastShadow">${transparency < 1}</bool>` +
    cframe("CFrame", p.pos) +
    `<Color3uint8 name="Color3uint8">${(0xff000000 + (p.color & 0xffffff)) >>> 0}</Color3uint8>` +
    `<bool name="Locked">false</bool>` +
    `<bool name="Massless">${!!p.massless}</bool>` +
    `<token name="Material">${m.robloxToken}</token>` +
    `<string name="Name">${esc(p.name)}</string>` +
    `<float name="Transparency">${transparency}</float>` +
    vec3("size", p.size) +
    `</Properties>${children}</Item>`
  );
}

function jointXml(cls: "Motor6D" | "Weld", ref: string, name: string, part0: string, part1: string, c0: Vec3) {
  return (
    `<Item class="${cls}" referent="${ref}"><Properties>` +
    cframe("C0", c0) +
    cframe("C1", [0, 0, 0]) +
    `<string name="Name">${esc(name)}</string>` +
    `<Ref name="Part0">${part0}</Ref><Ref name="Part1">${part1}</Ref>` +
    `</Properties></Item>`
  );
}

const ROOT_OPEN =
  `<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4">` +
  `<External>null</External><External>nil</External>`;
const ROOT_CLOSE = `</roblox>`;

function boxCenter(b: VoxBox): Vec3 {
  return [b.x + b.sx / 2, b.y + b.sy / 2, b.z + b.sz / 2];
}

function place(p: Vec3, off: Vec3, s: number): Vec3 {
  return [(p[0] + off[0]) * s, (p[1] + off[1]) * s, (p[2] + off[2]) * s];
}

/** Static model: one Model per part (hierarchy preserved), voxels merged into anchored box Parts. */
export function buildRbxmxStatic(project: Project, opts: ExportOptions): ExportFile[] {
  const refs = new Refs();
  const parts = exportParts(project, opts);
  const off = exportOffset(project, opts);
  const s = opts.scale;
  const byParent = new Map<string | null, Part[]>();
  const ids = new Set(parts.map((p) => p.id));
  for (const p of parts) {
    const k = p.parentId && ids.has(p.parentId) ? p.parentId : null;
    byParent.set(k, [...(byParent.get(k) ?? []), p]);
  }
  let count = 0;
  const modelOf = (part: Part): string => {
    const boxes = greedyBoxes(part.grid);
    count += boxes.length;
    const inner = boxes
      .map((b) =>
        partXml(refs.next(), {
          name: part.name,
          pos: place(boxCenter(b), off, s),
          size: [b.sx * s, b.sy * s, b.sz * s],
          color: voxColor(b.value),
          mat: voxMat(b.value),
          anchored: true,
          canCollide: opts.collisions,
        }),
      )
      .join("");
    const kids = (byParent.get(part.id) ?? []).map(modelOf).join("");
    return `<Item class="Model" referent="${refs.next()}"><Properties><string name="Name">${esc(part.name)}</string></Properties>${inner}${kids}</Item>`;
  };
  const body = (byParent.get(null) ?? []).map(modelOf).join("");
  const xml = `${ROOT_OPEN}<Item class="Model" referent="${refs.next()}"><Properties><string name="Name">${esc(project.meta.name)}</string></Properties>${body}</Item>${ROOT_CLOSE}`;
  if (count > 10000) console.warn(`Creatorz: ${count} Roblox parts generated`);
  return [{ name: `${safeFileName(project.meta.name)}.rbxmx`, data: xml, mime: "application/xml" }];
}

const PRIORITY_TOKEN: Record<string, number> = { idle: 0, movement: 1, action: 2, core: 1000 };

function easingToRoblox(e: Easing): { style: number; dir: number } {
  // PoseEasingStyle: Linear 0, Constant 1, Elastic 2, Cubic 3, Bounce 4, CubicV2 5 ; Direction: In 0, Out 1, InOut 2
  if (e === "linear") return { style: 0, dir: 0 };
  if (e === "constant") return { style: 1, dir: 0 };
  if (e === "elasticOut") return { style: 2, dir: 1 };
  if (e === "bounceOut") return { style: 4, dir: 1 };
  const dir = e.endsWith("InOut") ? 2 : e.endsWith("Out") ? 1 : 0;
  return { style: 5, dir };
}

interface PoseFrame {
  time: number;
  poses: Map<string, { pose: Pose; easing: Easing }>;
}

function clipFrames(project: Project, clip: AnimationClip, parts: Part[], opts: ExportOptions): PoseFrame[] {
  const frames: PoseFrame[] = [];
  if (opts.bakeAnimations) {
    const baked = bakeClip(project, clip, Math.min(opts.fps, 30));
    baked.times.forEach((t, i) => {
      const m = new Map<string, { pose: Pose; easing: Easing }>();
      for (const tr of baked.tracks) m.set(tr.partId, { pose: tr.poses[i], easing: "linear" });
      frames.push({ time: t, poses: m });
    });
    return frames;
  }
  const times = new Set<number>();
  for (const keys of Object.values(clip.tracks)) for (const k of keys) times.add(+k.time.toFixed(4));
  for (const t of [...times].sort((a, b) => a - b)) {
    const m = new Map<string, { pose: Pose; easing: Easing }>();
    for (const part of parts) {
      const keys = clip.tracks[part.id];
      if (!keys?.length) continue;
      let gov = keys[0];
      for (const k of keys) if (k.time <= t + 1e-4) gov = k;
      m.set(part.id, { pose: evalTrack(keys, t), easing: gov.easing });
    }
    frames.push({ time: t, poses: m });
  }
  return frames;
}

function kfsXml(refs: Refs, project: Project, clip: AnimationClip, parts: Part[], opts: ExportOptions) {
  const s = opts.scale;
  const ids = new Set(parts.map((p) => p.id));
  const kids = (pid: string | null) => parts.filter((p) => (pid === null ? !p.parentId || !ids.has(p.parentId) : p.parentId === pid));
  const frames = clipFrames(project, clip, parts, opts);
  const poseXml = (part: Part, frame: PoseFrame): string => {
    const entry = frame.poses.get(part.id);
    const pose = entry?.pose ?? IDENTITY_POSE;
    const { style, dir } = easingToRoblox(entry?.easing ?? "linear");
    const p: Vec3 = [pose.position[0] * s, pose.position[1] * s, pose.position[2] * s];
    return (
      `<Item class="Pose" referent="${refs.next()}"><Properties>` +
      cframe("CFrame", p, rotMatrix(pose.rotation)) +
      `<token name="EasingDirection">${dir}</token><token name="EasingStyle">${style}</token>` +
      `<string name="Name">${esc(part.name)}</string><float name="Weight">1</float>` +
      `</Properties>${kids(part.id).map((c) => poseXml(c, frame)).join("")}</Item>`
    );
  };
  const kfs = frames
    .map(
      (f) =>
        `<Item class="Keyframe" referent="${refs.next()}"><Properties><string name="Name">Keyframe</string><float name="Time">${fmt(f.time, 4)}</float></Properties>` +
        `<Item class="Pose" referent="${refs.next()}"><Properties>${cframe("CFrame", [0, 0, 0])}<token name="EasingDirection">0</token><token name="EasingStyle">0</token><string name="Name">RootPart</string><float name="Weight">0</float></Properties>` +
        kids(null).map((c) => poseXml(c, f)).join("") +
        `</Item></Item>`,
    )
    .join("");
  return (
    `<Item class="KeyframeSequence" referent="${refs.next()}"><Properties>` +
    `<bool name="Loop">${clip.loop}</bool><string name="Name">${esc(clip.name)}</string>` +
    `<token name="Priority">${PRIORITY_TOKEN[clip.priority] ?? 2}</token>` +
    `</Properties>${kfs}</Item>`
  );
}

/**
 * Animatable rig: invisible RootPart (anchored) + one invisible "bone" Part per Creatorz part linked with Motor6D
 * (named after the part, C0 = pivot offset). Voxel boxes are welded to their bone. Animations are stored as
 * KeyframeSequences inside an AnimSaves ObjectValue (Animation Editor compatible) and also as separate files.
 */
export function buildRbxmxRig(project: Project, opts: ExportOptions): ExportFile[] {
  const refs = new Refs();
  const parts = exportParts(project, opts);
  const off = exportOffset(project, opts);
  const s = opts.scale;
  const ids = new Set(parts.map((p) => p.id));
  const boneRef = new Map<string, string>();
  const rootRef = refs.next();
  parts.forEach((p) => boneRef.set(p.id, refs.next()));
  const boneSize: Vec3 = [Math.max(0.05, s), Math.max(0.05, s), Math.max(0.05, s)];

  const children = (pid: string | null) => parts.filter((p) => (pid === null ? !p.parentId || !ids.has(p.parentId) : p.parentId === pid));
  const motorsFor = (parentRef: string, parentPivot: Vec3, list: Part[]) =>
    list
      .map((c) =>
        jointXml("Motor6D", refs.next(), c.name, parentRef, boneRef.get(c.id)!, [
          (c.pivot[0] - parentPivot[0]) * s,
          (c.pivot[1] - parentPivot[1]) * s,
          (c.pivot[2] - parentPivot[2]) * s,
        ]),
      )
      .join("");

  const boneXml = (part: Part): string => {
    const ref = boneRef.get(part.id)!;
    const boxes = greedyBoxes(part.grid)
      .map((b) => {
        const bref = refs.next();
        const c = boxCenter(b);
        const weld = jointXml("Weld", refs.next(), "VoxelWeld", ref, bref, [(c[0] - part.pivot[0]) * s, (c[1] - part.pivot[1]) * s, (c[2] - part.pivot[2]) * s]);
        return partXml(
          bref,
          {
            name: `${part.name}_Voxels`,
            pos: place(c, off, s),
            size: [b.sx * s, b.sy * s, b.sz * s],
            color: voxColor(b.value),
            mat: voxMat(b.value),
            anchored: false,
            canCollide: opts.collisions,
            massless: true,
          },
          weld,
        );
      })
      .join("");
    const kids = children(part.id);
    return partXml(
      ref,
      { name: part.name, pos: place(part.pivot, off, s), size: boneSize, color: 0xffffff, mat: 0, anchored: false, canCollide: false, transparency: 1, massless: true },
      motorsFor(ref, part.pivot, kids) + boxes + kids.map(boneXml).join(""),
    );
  };

  const tops = children(null);
  const rootPart = partXml(
    rootRef,
    { name: "RootPart", pos: place([0, 0, 0], off, s), size: [s * 2, s * 2, s * 2], color: 0xffffff, mat: 0, anchored: true, canCollide: false, transparency: 1 },
    motorsFor(rootRef, [0, 0, 0], tops),
  );
  const clips = opts.includeAnimations ? project.animations.filter((c) => Object.keys(c.tracks).length) : [];
  const animSaves = clips.length
    ? `<Item class="ObjectValue" referent="${refs.next()}"><Properties><string name="Name">AnimSaves</string></Properties>${clips
        .map((c) => kfsXml(refs, project, c, parts, opts))
        .join("")}</Item>`
    : "";
  const controller = `<Item class="AnimationController" referent="${refs.next()}"><Properties><string name="Name">AnimationController</string></Properties><Item class="Animator" referent="${refs.next()}"><Properties><string name="Name">Animator</string></Properties></Item></Item>`;
  const xml =
    `${ROOT_OPEN}<Item class="Model" referent="${refs.next()}"><Properties><string name="Name">${esc(project.meta.name)}</string><Ref name="PrimaryPart">${rootRef}</Ref></Properties>` +
    rootPart +
    tops.map(boneXml).join("") +
    controller +
    animSaves +
    `</Item>${ROOT_CLOSE}`;
  const base = safeFileName(project.meta.name);
  const files: ExportFile[] = [{ name: `${base}_rig.rbxmx`, data: xml, mime: "application/xml" }];
  for (const c of clips) {
    const r2 = new Refs();
    files.push({ name: `${base}_${safeFileName(c.name)}.rbxmx`, data: `${ROOT_OPEN}${kfsXml(r2, project, c, parts, opts)}${ROOT_CLOSE}`, mime: "application/xml" });
  }
  return files;
}

/** Lua builder script: paste in Studio's Command Bar to rebuild the asset (rig + animations if any). */
export function buildLua(project: Project, opts: ExportOptions): ExportFile[] {
  const parts = exportParts(project, opts);
  const off = exportOffset(project, opts);
  const s = opts.scale;
  const clips = opts.includeAnimations ? project.animations.filter((c) => Object.keys(c.tracks).length) : [];
  const rig = clips.length > 0;
  const ids = new Set(parts.map((p) => p.id));
  const nameOf = new Map(parts.map((p) => [p.id, p.name] as const));
  const q = (str: string) => JSON.stringify(str);
  const L: string[] = [];
  L.push(`-- Creatorz • ${project.meta.name.replace(/\n/g, " ")}`);
  L.push(`-- Generated ${new Date().toISOString()} — ${parts.length} parts, ${s} studs per voxel.`);
  L.push(`-- Paste into the Roblox Studio Command Bar and press Enter (or run it from a Script).`);
  L.push(`local ORIGIN = CFrame.new(0, 0, 0) -- move the asset by changing this`);
  L.push(`local COLLIDE = ${opts.collisions}`);
  L.push(`local MAT = {${MATERIALS.map((m) => `Enum.Material.${m.roblox}`).join(", ")}}`);
  L.push(`local TRANSP = {${MATERIALS.map((m) => fmt(m.opacity < 1 ? 1 - m.opacity : 0, 2)).join(", ")}}`);
  L.push(`local PARTS = {`);
  for (const p of parts) {
    const boxes = greedyBoxes(p.grid)
      .map((b) => {
        const c = place(boxCenter(b), off, s);
        return `{${fmt(c[0])},${fmt(c[1])},${fmt(c[2])},${fmt(b.sx * s)},${fmt(b.sy * s)},${fmt(b.sz * s)},"${toHex(voxColor(b.value))}",${voxMat(b.value) + 1}}`;
      })
      .join(",");
    const pv = place(p.pivot, off, s);
    const parent = p.parentId && ids.has(p.parentId) ? q(nameOf.get(p.parentId)!) : "nil";
    L.push(`  {name=${q(p.name)}, parent=${parent}, pivot={${fmt(pv[0])},${fmt(pv[1])},${fmt(pv[2])}}, boxes={${boxes}}},`);
  }
  L.push(`}`);
  L.push(`
local model = Instance.new("Model")
model.Name = ${q(project.meta.name)}
local RIG = ${rig}
local bones = {}
local root
if RIG then
  root = Instance.new("Part")
  root.Name = "RootPart"; root.Size = Vector3.new(${fmt(s * 2)}, ${fmt(s * 2)}, ${fmt(s * 2)}); root.Transparency = 1
  root.Anchored = true; root.CanCollide = false
  root.CFrame = ORIGIN * CFrame.new(${fmt(off[0] * s)}, ${fmt(off[1] * s)}, ${fmt(off[2] * s)})
  root.Parent = model
  model.PrimaryPart = root
end
for _, def in ipairs(PARTS) do
  local container
  if RIG then
    local bone = Instance.new("Part")
    bone.Name = def.name; bone.Size = Vector3.new(${fmt(Math.max(0.05, s))}, ${fmt(Math.max(0.05, s))}, ${fmt(Math.max(0.05, s))})
    bone.Transparency = 1; bone.CanCollide = false; bone.Massless = true; bone.Anchored = false
    bone.CFrame = ORIGIN * CFrame.new(def.pivot[1], def.pivot[2], def.pivot[3])
    bone.Parent = model
    bones[def.name] = bone
    container = bone
  else
    container = Instance.new("Model")
    container.Name = def.name
    container.Parent = model
  end
  for _, b in ipairs(def.boxes) do
    local p = Instance.new("Part")
    p.Name = def.name .. (RIG and "_Voxels" or "")
    p.Size = Vector3.new(b[4], b[5], b[6])
    p.CFrame = ORIGIN * CFrame.new(b[1], b[2], b[3])
    p.Color = Color3.fromHex(b[7])
    p.Material = MAT[b[8]]
    p.Transparency = TRANSP[b[8]]
    p.TopSurface = Enum.SurfaceType.Smooth
    p.BottomSurface = Enum.SurfaceType.Smooth
    p.CanCollide = COLLIDE
    p.Anchored = not RIG
    p.Parent = container
    if RIG then
      p.Massless = true
      local w = Instance.new("WeldConstraint")
      w.Part0 = container; w.Part1 = p; w.Parent = p
    end
  end
end
if RIG then
  for _, def in ipairs(PARTS) do
    local bone = bones[def.name]
    local parentPart = def.parent and bones[def.parent] or root
    local m = Instance.new("Motor6D")
    m.Name = def.name
    m.Part0 = parentPart
    m.Part1 = bone
    m.C0 = parentPart.CFrame:ToObjectSpace(bone.CFrame)
    m.C1 = CFrame.new()
    m.Parent = parentPart
  end
  local ctrl = Instance.new("AnimationController")
  ctrl.Parent = model
  Instance.new("Animator").Parent = ctrl
end`);
  if (rig) {
    L.push(`local ANIMS = {`);
    for (const clip of clips) {
      const frames = clipFrames(project, clip, parts, { ...opts, bakeAnimations: true });
      const fr = frames
        .map((f) => {
          const poses = [...f.poses.entries()]
            .filter(([pid]) => nameOf.has(pid))
            .map(([pid, e]) => `[${q(nameOf.get(pid)!)}]={${fmt(e.pose.position[0] * s)},${fmt(e.pose.position[1] * s)},${fmt(e.pose.position[2] * s)},${fmt(e.pose.rotation[0] * DEG, 5)},${fmt(e.pose.rotation[1] * DEG, 5)},${fmt(e.pose.rotation[2] * DEG, 5)}}`)
            .join(",");
          return `{${fmt(f.time, 4)},{${poses}}}`;
        })
        .join(",");
      L.push(`  {name=${q(clip.name)}, loop=${clip.loop}, priority=Enum.AnimationPriority.${clip.priority === "idle" ? "Idle" : clip.priority === "movement" ? "Movement" : clip.priority === "core" ? "Core" : "Action"}, frames={${fr}}},`);
    }
    L.push(`}`);
    L.push(`
local saves = Instance.new("ObjectValue")
saves.Name = "AnimSaves"
saves.Parent = model
for _, a in ipairs(ANIMS) do
  local kfs = Instance.new("KeyframeSequence")
  kfs.Name = a.name; kfs.Loop = a.loop; kfs.Priority = a.priority
  for _, f in ipairs(a.frames) do
    local kf = Instance.new("Keyframe")
    kf.Time = f[1]
    local rootPose = Instance.new("Pose")
    rootPose.Name = "RootPart"; rootPose.Weight = 0
    rootPose.Parent = kf
    local poses = {}
    for _, def in ipairs(PARTS) do
      local v = f[2][def.name]
      local pose = Instance.new("Pose")
      pose.Name = def.name
      if v then pose.CFrame = CFrame.new(v[1], v[2], v[3]) * CFrame.Angles(v[4], v[5], v[6]) end
      pose.Parent = def.parent and poses[def.parent] or rootPose
      poses[def.name] = pose
    end
    kf.Parent = kfs
  end
  kfs.Parent = saves
end
-- Preview in Studio (Play/Run mode):
--   local kfs = workspace[${q(project.meta.name)}].AnimSaves:FindFirstChild(${q(clips[0]?.name ?? "Idle")})
--   local id = game:GetService("KeyframeSequenceProvider"):RegisterKeyframeSequence(kfs)
--   local a = Instance.new("Animation"); a.AnimationId = id
--   workspace[${q(project.meta.name)}].AnimationController.Animator:LoadAnimation(a):Play()`);
  }
  L.push(`model.Parent = workspace
print("Creatorz: built " .. model.Name)`);
  return [{ name: `${safeFileName(project.meta.name)}_builder.lua`, data: L.join("\n") + "\n", mime: "text/plain" }];
}
