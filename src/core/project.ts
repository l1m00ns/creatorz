import { VoxelGrid, mergeBounds, type Bounds } from "./grid";
import type { AnimationClip, AssetMode, CustomTexture, ImportedModel, Part, Project, ProjectFile, ProjectSummary, Studio, Vec3 } from "./types";
import { shapeAABB } from "./mesh";
import { modelFromFile, modelPartBounds, modelToFile, modelTriangles } from "./modelData";
import { DEFAULT_PALETTE } from "./color";
import { normalizeContext } from "./context";

export const uid = (prefix = "") =>
  prefix + Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 9);

export function createPart(name: string, parentId: string | null = null, pivot: Vec3 = [0, 0, 0]): Part {
  return { id: uid("p_"), name, parentId, pivot: [...pivot] as Vec3, visible: true, locked: false, grid: new VoxelGrid(), rev: 0 };
}

export function createProject(name = "Untitled asset", mode: AssetMode = "pixel"): Project {
  const now = Date.now();
  return {
    meta: { id: uid("prj_"), name, description: "", tags: [], createdAt: now, updatedAt: now },
    parts: [createPart("Main")],
    animations: [],
    palette: [...DEFAULT_PALETTE],
    settings: { studsPerVoxel: 0.25, mode },
  };
}

export function serializeProject(p: Project, includeContext = false): ProjectFile {
  return {
    ...(includeContext && p.agentContext ? { agentContext: normalizeContext(p.agentContext) } : {}),
    format: "creatorz",
    version: 1,
    meta: { ...p.meta },
    palette: [...p.palette],
    settings: { ...p.settings },
    parts: p.parts.map((pt) => ({
      id: pt.id,
      name: pt.name,
      parentId: pt.parentId,
      pivot: [...pt.pivot] as Vec3,
      ...(pt.tail ? { tail: [...pt.tail] as Vec3 } : {}),
      visible: pt.visible,
      locked: pt.locked,
      voxels: pt.grid.toFlat(),
      ...(pt.shapes?.length ? { shapes: structuredClone(pt.shapes) } : {}),
    })),
    animations: structuredClone(p.animations),
    ...(p.model ? { model: modelToFile(p.model) } : {}),
    ...(p.sounds?.length ? { sounds: structuredClone(p.sounds) } : {}),
    ...(p.effects?.length ? { effects: structuredClone(p.effects) } : {}),
    ...(p.textures?.length ? { textures: structuredClone(p.textures) } : {}),
  };
}

export function deserializeProject(f: ProjectFile): Project {
  if (!f || f.format !== "creatorz") throw new Error("Not a Creatorz project file");
  return {
    agentContext: normalizeContext(f.agentContext),
    meta: { ...f.meta, description: f.meta.description ?? "", tags: f.meta.tags ?? [] },
    palette: f.palette?.length ? [...f.palette] : [...DEFAULT_PALETTE],
    settings: { studsPerVoxel: f.settings?.studsPerVoxel ?? 0.25, mode: f.settings?.mode ?? "pixel", studio: f.settings?.studio ?? "model" },
    model: f.model ? modelFromFile(f.model) : undefined,
    sounds: f.sounds,
    effects: f.effects,
    textures: f.textures as CustomTexture[] | undefined,
    parts: f.parts.map((pt) => ({
      id: pt.id,
      name: pt.name,
      parentId: pt.parentId ?? null,
      pivot: (pt.pivot ?? [0, 0, 0]) as Vec3,
      tail: pt.tail,
      visible: pt.visible !== false,
      locked: !!pt.locked,
      grid: VoxelGrid.fromFlat(pt.voxels ?? []),
      shapes: Array.isArray(pt.shapes) ? structuredClone(pt.shapes) : undefined,
      rev: 0,
    })),
    animations: (f.animations ?? []).map(normalizeClip),
  };
}

export function normalizeClip(c: AnimationClip): AnimationClip {
  return {
    id: c.id ?? uid("a_"),
    name: c.name ?? "Animation",
    duration: Math.max(0.05, c.duration ?? 1),
    loop: c.loop !== false,
    priority: c.priority ?? "action",
    tracks: c.tracks ?? {},
    ...(c.events?.length ? { events: c.events } : {}),
  };
}

export function projectSummary(p: Project, thumbnail?: string): ProjectSummary {
  return {
    id: p.meta.id,
    name: p.meta.name,
    description: p.meta.description,
    collectionId: p.meta.collectionId,
    collectionName: p.meta.collectionName,
    updatedAt: p.meta.updatedAt,
    createdAt: p.meta.createdAt,
    voxels: p.parts.reduce((n, pt) => n + pt.grid.size, 0),
    parts: p.parts.length,
    animations: p.animations.length,
    mode: modeOf(p),
    shapes: shapeCount(p),
    studio: p.settings.studio ?? "model",
    triangles: p.model ? modelTriangles(p.model) : undefined,
    sounds: p.sounds?.length || undefined,
    effects: p.effects?.length || undefined,
    thumbnail,
  };
}

export function findPart(p: Project, ref: string | undefined | null): Part | undefined {
  if (!ref) return undefined;
  const byId = p.parts.find((pt) => pt.id === ref);
  if (byId) return byId;
  const low = ref.trim().toLowerCase();
  return p.parts.find((pt) => pt.name.toLowerCase() === low);
}

export function childrenOf(p: Project, id: string | null): Part[] {
  return p.parts.filter((pt) => pt.parentId === id);
}

export function descendantsOf(p: Project, id: string): Part[] {
  const out: Part[] = [];
  const walk = (pid: string) => {
    for (const c of childrenOf(p, pid)) {
      out.push(c);
      walk(c.id);
    }
  };
  walk(id);
  return out;
}

/** Parts ordered so every parent appears before its children. */
export function topoParts(p: Project): Part[] {
  const out: Part[] = [];
  const seen = new Set<string>();
  const visit = (pt: Part) => {
    if (seen.has(pt.id)) return;
    seen.add(pt.id);
    out.push(pt);
    for (const c of childrenOf(p, pt.id)) visit(c);
  };
  for (const r of p.parts.filter((pt) => !pt.parentId || !p.parts.some((o) => o.id === pt.parentId))) visit(r);
  for (const pt of p.parts) visit(pt);
  return out;
}

export function projectBounds(p: Project, onlyVisible = false): Bounds | null {
  let b: Bounds | null = null;
  for (const pt of p.parts) {
    if (onlyVisible && !pt.visible) continue;
    b = mergeBounds(b, partBounds(pt, p.model));
  }
  if (p.model) b = mergeBounds(b, modelPartBounds(p.model, null));
  return b;
}

/** Voxel bounds of a part, including its mesh shapes (as the voxel cells they cover). */
export function partBounds(pt: Part, model?: ImportedModel): Bounds | null {
  let b = mergeBounds(pt.grid.bounds(), model ? modelPartBounds(model, pt.id) : null);
  for (const s of pt.shapes ?? []) {
    const a = shapeAABB(s);
    b = mergeBounds(b, { min: [Math.floor(a.min[0]), Math.floor(a.min[1]), Math.floor(a.min[2])], max: [Math.ceil(a.max[0]) - 1, Math.ceil(a.max[1]) - 1, Math.ceil(a.max[2]) - 1] });
  }
  return b;
}

export const modeOf = (p: Project): AssetMode => p.settings.mode ?? "pixel";

export const studioOf = (p: Project): Studio => p.settings.studio ?? "model";

/** Nothing to look at yet: no voxels, shapes or imported model. */
export function assetEmpty(p: Project) {
  return !p.model && voxelCount(p) === 0 && shapeCount(p) === 0;
}

/** Nothing at all worth saving. */
export function projectBlank(p: Project) {
  return assetEmpty(p) && !p.animations.length && !p.sounds?.length && !p.effects?.length;
}

/** Number of shapes in the project. */
export function shapeCount(p: Project) {
  return p.parts.reduce((n, pt) => n + (pt.shapes?.length ?? 0), 0);
}

export function voxelCount(p: Project) {
  return p.parts.reduce((n, pt) => n + pt.grid.size, 0);
}

export function uniqueName(p: Project, base: string): string {
  const names = new Set(p.parts.map((pt) => pt.name.toLowerCase()));
  if (!names.has(base.toLowerCase())) return base;
  for (let i = 2; i < 999; i++) {
    const n = `${base}${i}`;
    if (!names.has(n.toLowerCase())) return n;
  }
  return base + uid();
}

export function sanitizeName(name: string) {
  return (name || "Part").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "_").slice(0, 48) || "Part";
}

export function wouldCreateCycle(p: Project, partId: string, newParent: string | null) {
  let cur = newParent;
  while (cur) {
    if (cur === partId) return true;
    cur = p.parts.find((pt) => pt.id === cur)?.parentId ?? null;
  }
  return false;
}
