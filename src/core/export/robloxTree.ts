import { Euler, Matrix4, Quaternion, Vector3 } from "three";
import type { AnimationClip, EffectDef, EffectLayer, ParticleLayer, Part, Project, Sprite, Vec3 } from "../types";
import { MATERIALS } from "../types";
import { greedyBoxes } from "../boxes";
import { voxColor, voxMat } from "../grid";
import { bakeClip, DEG, IDENTITY_POSE, type Pose } from "../anim";
import { topoParts } from "../project";

/** Instance tree understood by the Creatorz plugin for Roblox Studio. */
export interface TreeNode {
  ClassName: string;
  Name?: string;
  id?: string;
  Properties?: Record<string, unknown>;
  Children?: TreeNode[];
  mesh?: MeshChunk;
  Attributes?: Record<string, number | string | boolean>;
  Tags?: string[];
  /** Pixels to upload, then set as this instance's Texture */
  texture?: { key: string; w: number; h: number; rgba: string; property?: string };
  Source?: string;
  into?: "Workspace" | "ServerStorage" | "ReplicatedStorage";
}

export interface MeshChunk {
  count: number;
  positions: number[];
  normals: number[];
  colors: number[];
  indices: number[];
  doubleSided?: boolean;
}

/** Limits of an EditableMesh */
const MAX_VERTS = 60000;
const MAX_TRIS = 20000;

const v3 = (v: readonly number[]) => ({ t: "Vector3", v: [+v[0].toFixed(4), +v[1].toFixed(4), +v[2].toFixed(4)] });
const ref = (id: string) => ({ t: "Ref", id });
const enumOf = (e: string, name: string) => ({ t: "Enum", enum: e, name });
const rgb = (n: number) => ({ t: "Color3", v: [(n >> 16) & 255, (n >> 8) & 255, n & 255] });

function cf(p: readonly number[], rotDeg?: Vec3) {
  const m = new Matrix4().makeRotationFromEuler(new Euler((rotDeg?.[0] ?? 0) * DEG, (rotDeg?.[1] ?? 0) * DEG, (rotDeg?.[2] ?? 0) * DEG, "XYZ")).elements;
  const r = [m[0], m[4], m[8], m[1], m[5], m[9], m[2], m[6], m[10]].map((n) => +n.toFixed(6));
  return { t: "CFrame", v: [+p[0].toFixed(4), +p[1].toFixed(4), +p[2].toFixed(4), ...r] };
}

/** Roblox materials the renderer treats differently: a mesh is split where they change. */
function materialClass(metal: number, emissive: boolean, opacity: number) {
  if (emissive) return "Neon";
  if (opacity < 0.98) return "Glass";
  if (metal > 0.5) return "Metal";
  return "SmoothPlastic";
}

export interface GeometryBucket {
  material: string;
  opacity: number;
  doubleSided: boolean;
  positions: number[];
  normals: number[];
  colors: number[];
  indices: number[];
}

/** Splits a triangle soup into chunks an EditableMesh accepts. */
function chunksOf(b: GeometryBucket): MeshChunk[] {
  const out: MeshChunk[] = [];
  const triCount = b.indices.length / 3;
  for (let start = 0; start < triCount; start += MAX_TRIS) {
    const remap = new Map<number, number>();
    const c: MeshChunk = { count: 0, positions: [], normals: [], colors: [], indices: [], doubleSided: b.doubleSided };
    const end = Math.min(triCount, start + MAX_TRIS);
    for (let t = start; t < end && c.count < MAX_VERTS - 3; t++) {
      for (let k = 0; k < 3; k++) {
        const old = b.indices[t * 3 + k];
        let n = remap.get(old);
        if (n === undefined) {
          n = c.count++;
          remap.set(old, n);
          c.positions.push(b.positions[old * 3], b.positions[old * 3 + 1], b.positions[old * 3 + 2]);
          c.normals.push(b.normals[old * 3], b.normals[old * 3 + 1], b.normals[old * 3 + 2]);
          c.colors.push(b.colors[old * 3], b.colors[old * 3 + 1], b.colors[old * 3 + 2]);
        }
        c.indices.push(n);
      }
    }
    out.push(c);
  }
  return out;
}

const round = (a: number[], d: number) => a.map((n) => +n.toFixed(d));

const SAFE_NAME = (s: string) => s.replace(/[^\w\- ]+/g, "_").slice(0, 48) || "Part";

export function keyframeSequence(project: Project, clip: AnimationClip, parts: Part[], s: number): TreeNode {
  const ids = new Set(parts.map((p) => p.id));
  const kids = (pid: string | null) => parts.filter((p) => (pid === null ? !p.parentId || !ids.has(p.parentId) : p.parentId === pid));
  const baked = bakeClip(project, clip, 30);
  const poseNode = (part: Part, poses: Map<string, Pose>): TreeNode => {
    const pose = poses.get(part.id) ?? IDENTITY_POSE;
    return {
      ClassName: "Pose",
      Name: SAFE_NAME(part.name),
      Properties: { CFrame: cf([pose.position[0] * s, pose.position[1] * s, pose.position[2] * s], pose.rotation), Weight: 1, EasingStyle: enumOf("PoseEasingStyle", "Linear"), EasingDirection: enumOf("PoseEasingDirection", "In") },
      Children: kids(part.id).map((c) => poseNode(c, poses)),
    };
  };
  return {
    ClassName: "KeyframeSequence",
    Name: SAFE_NAME(clip.name),
    Properties: { Loop: clip.loop, Priority: enumOf("AnimationPriority", clip.priority === "idle" ? "Idle" : clip.priority === "movement" ? "Movement" : clip.priority === "core" ? "Core" : "Action") },
    Children: baked.times.map((time, i) => {
      const poses = new Map<string, Pose>(baked.tracks.map((tr) => [tr.partId, tr.poses[i]]));
      // sounds and effects land on the nearest baked frame, and fire GetMarkerReachedSignal in a game
      const step = baked.times.length > 1 ? baked.times[1] - baked.times[0] : clip.duration;
      const markers: TreeNode[] = (clip.events ?? [])
        .filter((e) => Math.abs(e.time - time) <= step / 2 + 1e-4)
        .map((e) => ({ ClassName: "KeyframeMarker", Name: SAFE_NAME((e.kind === "sound" ? project.sounds : project.effects)?.find((x) => x.id === e.ref)?.name ?? e.ref), Properties: { Value: e.kind } }));
      return {
        ClassName: "Keyframe",
        Properties: { Time: +time.toFixed(4) },
        Children: [{ ClassName: "Pose", Name: "RootPart", Properties: { CFrame: cf([0, 0, 0]), Weight: 0 }, Children: kids(null).map((c) => poseNode(c, poses)) }, ...markers],
      };
    }),
  };
}

export interface TreeOptions {
  studsPerUnit: number;
  /** Triangle soup per part, from the renderer; absent for voxel assets */
  geometry?: Map<string, GeometryBucket[]>;
}

/**
 * The whole asset as a rig: invisible anchored RootPart, one invisible bone Part per part joined with Motor6D,
 * geometry welded to its bone, clips as KeyframeSequences in AnimSaves for the Animation Editor.
 */
export function projectTree(project: Project, o: TreeOptions): TreeNode {
  const s = o.studsPerUnit;
  const parts = topoParts(project).filter((p) => p.visible);
  const ids = new Set(parts.map((p) => p.id));
  const top = parts.filter((p) => !p.parentId || !ids.has(p.parentId));
  const boneSize = Math.max(0.05, s);
  // the bottom of the asset sits on the origin of the model
  const scaled = (p: Vec3 | number[]) => [p[0] * s, p[1] * s, p[2] * s];

  const motor = (name: string, parentId: string, partId: string, c0: number[]): TreeNode => ({
    ClassName: "Motor6D",
    Name: SAFE_NAME(name),
    Properties: { Part0: ref(parentId), Part1: ref(partId), C0: cf(c0), C1: cf([0, 0, 0]) },
  });

  const boneNode = (part: Part): TreeNode => {
    const children: TreeNode[] = [];
    const id = `bone:${part.id}`;
    for (const c of parts.filter((x) => x.parentId === part.id)) children.push(motor(c.name, id, `bone:${c.id}`, scaled([c.pivot[0] - part.pivot[0], c.pivot[1] - part.pivot[1], c.pivot[2] - part.pivot[2]])));
    greedyBoxes(part.grid).forEach((b, i) => {
      const center: Vec3 = [b.x + b.sx / 2, b.y + b.sy / 2, b.z + b.sz / 2];
      const m = MATERIALS[voxMat(b.value)] ?? MATERIALS[0];
      const boxId = `box:${part.id}:${i}`;
      children.push({
        ClassName: "Part",
        Name: `${SAFE_NAME(part.name)}_Voxels`,
        id: boxId,
        Properties: {
          Anchored: false,
          CanCollide: false,
          Massless: true,
          Size: v3([b.sx * s, b.sy * s, b.sz * s]),
          CFrame: cf(scaled(center)),
          Color: rgb(voxColor(b.value)),
          Material: enumOf("Material", m.roblox),
          Transparency: m.opacity < 1 ? +(1 - m.opacity).toFixed(2) : 0,
          TopSurface: enumOf("SurfaceType", "Smooth"),
          BottomSurface: enumOf("SurfaceType", "Smooth"),
        },
        Children: [{ ClassName: "Weld", Name: "VoxelWeld", Properties: { Part0: ref(id), Part1: ref(boxId), C0: cf(scaled([center[0] - part.pivot[0], center[1] - part.pivot[1], center[2] - part.pivot[2]])), C1: cf([0, 0, 0]) } }],
      });
    });
    (o.geometry?.get(part.id) ?? []).forEach((bucket, bi) => {
      chunksOf(bucket).forEach((chunk, ci) => {
        // vertices are centered on their own box: a MeshPart's origin is the center of its mesh
        const rel = chunk.positions.map((n, k) => (n - part.pivot[k % 3]) * s);
        const lo = [Infinity, Infinity, Infinity];
        const hi = [-Infinity, -Infinity, -Infinity];
        rel.forEach((n, k) => {
          lo[k % 3] = Math.min(lo[k % 3], n);
          hi[k % 3] = Math.max(hi[k % 3], n);
        });
        const mid = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
        const local = { ...chunk, positions: round(rel.map((n, k) => n - mid[k % 3]), 4), normals: round(chunk.normals, 3) };
        const meshId = `mesh:${part.id}:${bi}:${ci}`;
        children.push({
          ClassName: "MeshPart",
          Name: `${SAFE_NAME(part.name)}_Mesh`,
          id: meshId,
          mesh: local,
          Properties: {
            Anchored: false,
            CanCollide: false,
            Massless: true,
            Material: enumOf("Material", bucket.material),
            Transparency: bucket.opacity < 1 ? +(1 - bucket.opacity).toFixed(2) : 0,
            CFrame: cf([part.pivot[0] * s + mid[0], part.pivot[1] * s + mid[1], part.pivot[2] * s + mid[2]]),
          },
          Children: [{ ClassName: "Weld", Name: "MeshWeld", Properties: { Part0: ref(id), Part1: ref(meshId), C0: cf(mid), C1: cf([0, 0, 0]) } }],
        });
      });
    });
    for (const c of parts.filter((x) => x.parentId === part.id)) children.push(boneNode(c));
    return {
      ClassName: "Part",
      Name: SAFE_NAME(part.name),
      id,
      Properties: { Anchored: false, CanCollide: false, Massless: true, Transparency: 1, Size: v3([boneSize, boneSize, boneSize]), CFrame: cf(scaled(part.pivot)) },
      Children: children,
    };
  };

  const root: TreeNode = {
    ClassName: "Part",
    Name: "RootPart",
    id: "root",
    Properties: { Anchored: true, CanCollide: false, Transparency: 1, Size: v3([s * 2, s * 2, s * 2]), CFrame: cf([0, 0, 0]) },
    Children: top.map((p) => motor(p.name, "root", `bone:${p.id}`, scaled(p.pivot))),
  };
  const clips = project.animations.filter((c) => Object.values(c.tracks).some((k) => k.length));
  return {
    ClassName: "Model",
    Name: SAFE_NAME(project.meta.name),
    Properties: { PrimaryPart: ref("root") },
    Children: [
      root,
      ...top.map(boneNode),
      { ClassName: "AnimationController", Name: "AnimationController", Children: [{ ClassName: "Animator", Name: "Animator" }] },
      ...(clips.length ? [{ ClassName: "ObjectValue", Name: "AnimSaves", Children: clips.map((c) => keyframeSequence(project, c, parts, s)) }] : []),
    ],
  };
}

// ------------------------------------------------------------------ effects
export interface LayerBake {
  key: string;
  grid: number;
  width: number;
  height: number;
  /** Base64 RGBA */
  rgba: string;
  /** Half the size the frames show, in units */
  radius: number;
  seconds: number;
  /** Lies flat on the ground instead of facing the camera */
  flat: boolean;
}

const BUILT_IN: Partial<Record<Sprite, string>> = {
  smoke: "rbxasset://textures/particles/smoke_main.dds",
  dust: "rbxasset://textures/particles/smoke_main.dds",
  fire: "rbxasset://textures/particles/fire_main.dds",
};
const FALLBACK_TEXTURE = "rbxasset://textures/particles/sparkles_main.dds";

const FLIPBOOK: Record<number, string> = { 2: "Grid2x2", 4: "Grid4x4", 8: "Grid8x8" };

/** Roblox sequences hold 20 keypoints at most, and must start at 0 and end at 1. */
function sampleCurve(c: ParticleLayer["size"], fallback: number, map: (v: number) => number) {
  const points: [number, number][] = Array.isArray(c) ? c : [[0, typeof c === "number" ? c : fallback], [1, typeof c === "number" ? c : fallback]];
  const clean = points.slice(0, 18);
  if (clean[0][0] > 0) clean.unshift([0, clean[0][1]]);
  if (clean[clean.length - 1][0] < 1) clean.push([1, clean[clean.length - 1][1]]);
  clean[0] = [0, clean[0][1]];
  clean[clean.length - 1] = [1, clean[clean.length - 1][1]];
  return clean.map(([t, v]) => [+t.toFixed(3), +map(v).toFixed(3), 0]);
}

function hexRgb(h: string) {
  const n = parseInt(h.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function colorKeys(ramp: [number, string][] | undefined) {
  const list = (ramp?.length ? ramp : ([[0, "#ffffff"], [1, "#ffffff"]] as [number, string][])).slice(0, 18);
  const colors = list.map(([t, c]) => [+t.toFixed(3), ...hexRgb(c)]);
  if (colors[0][0] > 0) colors.unshift([0, ...colors[0].slice(1)]);
  if (colors[colors.length - 1][0] < 1) colors.push([1, ...colors[colors.length - 1].slice(1)]);
  colors[0][0] = 0;
  colors[colors.length - 1][0] = 1;
  return colors;
}

const textureNode = (b: LayerBake | undefined) => (b ? { key: b.key, w: b.width, h: b.height, rgba: b.rgba } : undefined);

function flipbookProps(b: LayerBake | undefined) {
  if (!b || b.grid < 2) return {};
  return { FlipbookLayout: enumOf("ParticleFlipbookLayout", FLIPBOOK[b.grid]), FlipbookMode: enumOf("ParticleFlipbookMode", "OneShot") };
}

function particleEmitter(l: ParticleLayer, s: number, loop: boolean, duration: number, bake: LayerBake | undefined): TreeNode {
  const add = (l.blend ?? "add") === "add";
  // Roblox particles point along the emitter's up axis
  const dir = l.direction ? new Vector3(...l.direction).normalize() : new Vector3(0, 1, 0);
  const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), dir);
  const e = new Euler().setFromQuaternion(q, "XYZ");
  const radius = (l.radius ?? 0) * s;
  const shape = l.shape ?? "point";
  const shaped =
    shape === "sphere"
      ? { Shape: enumOf("ParticleEmitterShape", "Sphere"), ShapeStyle: enumOf("ParticleEmitterShapeStyle", "Volume"), ShapeInOut: enumOf("ParticleEmitterShapeInOut", "Outward") }
      : shape === "ring"
        ? { Shape: enumOf("ParticleEmitterShape", "Disc"), ShapePartial: 1, ShapeInOut: enumOf("ParticleEmitterShapeInOut", "Outward") }
        : shape === "disc"
          ? { Shape: enumOf("ParticleEmitterShape", "Disc"), ShapePartial: 0, ShapeInOut: enumOf("ParticleEmitterShapeInOut", "Outward") }
          : shape === "box"
            ? { Shape: enumOf("ParticleEmitterShape", "Box") }
            : {};
  const emitter: TreeNode = {
    ClassName: "ParticleEmitter",
    Name: SAFE_NAME(l.name ?? "Particles"),
    texture: textureNode(bake),
    Properties: {
      Texture: BUILT_IN[l.sprite ?? "soft"] ?? FALLBACK_TEXTURE,
      Rate: l.burst && !l.rate ? 0 : Math.min(500, l.rate ?? 0),
      Enabled: loop && !!l.rate,
      Lifetime: { t: "NumberRange", v: l.life ?? [0.6, 1.2] },
      Speed: { t: "NumberRange", v: (l.speed ?? [1, 3]).map((n) => +(n * s).toFixed(3)) },
      SpreadAngle: { t: "Vector2", v: [Math.min(180, l.spread ?? 180), Math.min(180, l.spread ?? 180)] },
      Acceleration: v3([0, -(l.gravity ?? 0) * s, 0]),
      Drag: l.drag ?? 0,
      Rotation: { t: "NumberRange", v: [0, 360] },
      RotSpeed: { t: "NumberRange", v: l.spin ?? [0, 0] },
      Size: { t: "NumberSequence", v: sampleCurve(l.size, 1, (v) => v * s) },
      Transparency: { t: "NumberSequence", v: sampleCurve(l.opacity, 1, (v) => 1 - Math.max(0, Math.min(1, v))) },
      Color: { t: "ColorSequence", v: colorKeys(l.colorBy === "density" || l.sprite === "fire" ? undefined : l.color) },
      LightEmission: add ? 1 : 0,
      LightInfluence: add ? 0 : 1,
      Brightness: Math.max(1, l.intensity ?? 1),
      Orientation: l.stretch ? enumOf("ParticleOrientation", "VelocityParallel") : enumOf("ParticleOrientation", "FacingCamera"),
      EmissionDirection: enumOf("NormalId", "Top"),
      ...(l.stretch ? { Squash: { t: "NumberSequence", v: [[0, l.stretch], [1, l.stretch]] } } : {}),
      ...flipbookProps(bake),
      ...shaped,
    },
  };
  return {
    ClassName: "Attachment",
    Name: SAFE_NAME(l.name ?? "Particles"),
    Attributes: { Burst: Math.round(l.burst ?? 0), Delay: l.start ?? 0, Emit: l.rate ? (l.emit ?? duration - (l.start ?? 0)) : 0, EmitterRadius: radius },
    Properties: { Orientation: v3([(e.x * 180) / Math.PI, (e.y * 180) / Math.PI, (e.z * 180) / Math.PI]) },
    Children: [emitter],
  };
}

/** A one-shot layer as a single particle playing its baked frames once. */
function bakedParticle(l: Exclude<EffectLayer, ParticleLayer>, s: number, duration: number, bake: LayerBake): TreeNode {
  const size = bake.radius * 2 * s;
  const seconds = Math.max(0.05, l.length ?? duration - (l.start ?? 0));
  const emitter: TreeNode = {
    ClassName: "ParticleEmitter",
    Name: SAFE_NAME(l.name ?? l.type),
    texture: textureNode(bake),
    Properties: {
      Texture: FALLBACK_TEXTURE,
      Rate: 0,
      Enabled: false,
      Lifetime: { t: "NumberRange", v: [seconds, seconds] },
      Speed: { t: "NumberRange", v: bake.flat ? [0.001, 0.001] : [0, 0] },
      Size: { t: "NumberSequence", v: [[0, +size.toFixed(3), 0], [1, +size.toFixed(3), 0]] },
      LightEmission: l.blend === "alpha" ? 0 : 1,
      LightInfluence: l.blend === "alpha" ? 1 : 0,
      Rotation: { t: "NumberRange", v: [0, 0] },
      Orientation: bake.flat ? enumOf("ParticleOrientation", "VelocityPerpendicular") : enumOf("ParticleOrientation", "FacingCamera"),
      EmissionDirection: enumOf("NormalId", "Top"),
      ...flipbookProps(bake),
    },
  };
  return {
    ClassName: "Attachment",
    Name: SAFE_NAME(l.name ?? l.type),
    Attributes: { Burst: 1, Delay: l.start ?? 0, Emit: 0 },
    Properties: {},
    Children: [emitter],
  };
}

const PLAY_SOURCE = `-- Plays this effect once: require(effect.Play)()
local root = script.Parent
return function()
	for _, attachment in root:GetChildren() do
		if attachment:IsA("PointLight") then
			local light = attachment
			local peak = light:GetAttribute("Peak") or light.Brightness
			task.delay(light:GetAttribute("Delay") or 0, function()
				light.Enabled = true
				light.Brightness = peak
				game:GetService("TweenService"):Create(light, TweenInfo.new(light:GetAttribute("Length") or 0.3), { Brightness = 0 }):Play()
			end)
		end
		local emitter = attachment:FindFirstChildOfClass("ParticleEmitter")
		if emitter then
			task.delay(attachment:GetAttribute("Delay") or 0, function()
				local burst = attachment:GetAttribute("Burst") or 0
				if burst > 0 then
					emitter:Emit(burst)
				end
				local emit = attachment:GetAttribute("Emit") or 0
				if emit > 0 then
					emitter.Enabled = true
					task.delay(emit, function()
						emitter.Enabled = false
					end)
				end
			end)
		end
	end
end
`;

/**
 * Particle layers become ParticleEmitters with textures baked from our shaders. Every other layer becomes a
 * single particle playing its baked frames, so the effect keeps all its parts. Lights stay lights.
 */
export function effectTree(def: EffectDef, studsPerUnit: number, bakes: Map<number, LayerBake> = new Map()): TreeNode {
  const children: TreeNode[] = [];
  def.layers.forEach((l, i) => {
    if (l.type === "particles") children.push(particleEmitter(l, studsPerUnit, !!def.loop, def.duration, bakes.get(i)));
    else if (l.type === "light") {
      const c = hexRgb(l.color?.[0]?.[1] ?? "#ffffff");
      children.push({ ClassName: "PointLight", Name: SAFE_NAME(l.name ?? "Light"), Attributes: { Delay: l.start ?? 0, Length: l.length ?? 0.3, Peak: l.intensity ?? 2 }, Properties: { Enabled: false, Brightness: l.intensity ?? 2, Range: Math.min(60, 40 * studsPerUnit * 4), Color: { t: "Color3", v: c } } });
    } else {
      const b = bakes.get(i);
      if (b) children.push(bakedParticle(l, studsPerUnit, def.duration, b));
    }
  });
  return {
    ClassName: "Part",
    Name: SAFE_NAME(def.name),
    Properties: { Anchored: true, CanCollide: false, CanTouch: false, Transparency: 1, Size: v3([1, 1, 1]) },
    Children: [...children, { ClassName: "ModuleScript", Name: "Play", Source: PLAY_SOURCE }],
  };
}
