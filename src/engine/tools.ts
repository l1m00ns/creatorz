import type { AnimationClip, AnimPriority, Keyframe, Part, Project, Vec3 } from "../core/types";
import { MATERIALS, MATERIAL_IDS, MATERIAL_INDEX } from "../core/types";
import { inLimit, packKey, packVoxel, unpackKey, voxColor, voxMat, NEIGHBORS6, type Bounds } from "../core/grid";
import { colorDistance, mix, parseColor, shade, toHex } from "../core/color";
import {
  AXIS_INDEX,
  blueprintPos,
  box as boxShape,
  cylinder as cylShape,
  ellipsoid as ellShape,
  hash3,
  line as lineShape,
  parseVec3,
  pyramid as pyrShape,
  torus as torusShape,
  tube as tubeShape,
  valueNoise,
  wedge as wedgeShape,
  type Axis,
  type Emit,
  type Plane,
} from "../core/shapes";
import { descendantsOf, modeOf, partBounds, projectBounds, sanitizeName, shapeCount, topoParts, uid, uniqueName, voxelCount, wouldCreateCycle } from "../core/project";
import { MAX_SHAPES_PER_PART, MODE_LABEL, SHAPE_KINDS, mirrorShape, normalizeShape, shapeAABB, shapeTriangles } from "../core/mesh";
import { describeZFight, findZFights, fixZFights, zFightIssues, type ZFItem } from "./zfight";
import type { AssetMode, MeshShape, ShapeKind } from "../core/types";
import { closeLoop, evalTrack, makeKey, normalizeEasing, sortKeys } from "../core/anim";
import { PRESETS, applyPreset } from "../core/presets";
import { FORMATS, type ExportFormat } from "../core/export";
import { renderViews, VIEW_DIRS, type ViewName } from "./render";
import { buildExportFiles, joinPath, writeExport } from "./exporter";
import type { ProjectDoc } from "../store/doc";
import { ipc } from "../lib/ipc";
import { contextPrompt } from "../core/context";
import { modelTriangles, modelVertices } from "../core/modelData";
import { toolAnnotations } from "./annotations";
import { validateArguments } from "./schema";
import { ANIMATORZ_TOOLS, validateRig } from "./toolsAnimatorz";
import { SOUNDZ_TOOLS } from "./toolsSoundz";
import { VISUALZ_TOOLS } from "./toolsVisualz";
import { STUDIO_TOOLS } from "./toolsStudio";
import { DESIGNZ_TOOLS } from "./toolsDesignz";
import { ACCOUNT_TOOLS } from "./toolsAccount";
import { MYSTUFF_TOOLS } from "./toolsMyStuff";
import { BORROW_TOOLS } from "./toolsBorrow";
import { TEXTURE_TOOLS } from "./toolsTextures";

// ------------------------------------------------------------------------------------------------ types
export interface ToolImage {
  data: string;
  mimeType: string;
}
export interface ToolOutput {
  text: string;
  images?: ToolImage[];
  isError?: boolean;
}
export interface ToolContext {
  doc: ProjectDoc;
  source: "mcp" | "api" | "user";
}
export type Schema = Record<string, unknown>;
export type ToolCategory = "inspect" | "build" | "mesh" | "paint" | "modify" | "parts" | "animate" | "audio" | "vfx" | "studio" | "design" | "project" | "export" | "research" | "system" | "library";

export interface ToolDef {
  name: string;
  title: string;
  category: ToolCategory;
  description: string;
  mutates: boolean;
  schema: Schema;
  run: (args: any, ctx: ToolContext) => Promise<ToolOutput | string> | ToolOutput | string;
  summarize?: (args: any) => string;
}

// ------------------------------------------------------------------------------------------------ schema helpers
const num = (description: string, extra: Schema = {}): Schema => ({ type: "number", description, ...extra });
const int = (description: string, extra: Schema = {}): Schema => ({ type: "integer", description, ...extra });
const str = (description: string, extra: Schema = {}): Schema => ({ type: "string", description, ...extra });
const bool = (description: string): Schema => ({ type: "boolean", description });
const en = (values: readonly string[], description: string): Schema => ({ type: "string", enum: [...values], description });
const vec3 = (description: string): Schema => ({ type: "array", items: { type: "number" }, minItems: 3, maxItems: 3, description });
const arr = (items: Schema, description: string, extra: Schema = {}): Schema => ({ type: "array", items, description, ...extra });
const obj = (properties: Record<string, Schema>, required: string[] = [], description?: string): Schema => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
  ...(description ? { description } : {}),
});

const MODES = ["add", "fill", "paint", "remove"] as const;
type Mode = (typeof MODES)[number];

const PATTERNS = ["noise", "brick", "wood", "marble", "camo", "rust", "scales", "stripes", "checker", "gradient"] as const;
type Pattern = (typeof PATTERNS)[number];

/**
 * Structured procedural patterns for voxel texturing. Returns 0..1; the tool maps it to a shade
 * or to a palette index, so one function serves both `amount` and `colors` modes.
 */
function patternValue(p: Pattern, x: number, y: number, z: number, scale: number, seed: number, normY: number): number {
  const n = () => (scale > 1 ? valueNoise(x, y, z, scale, seed) : hash3(x, y, z, seed));
  switch (p) {
    case "brick": {
      const row = Math.floor(y / Math.max(1, scale));
      const course = Math.max(2, scale * 2);
      const shifted = x + (row % 2 ? Math.floor(course / 2) : 0);
      const mortar = y % Math.max(1, scale) === 0 || shifted % course === 0;
      return mortar ? 0.06 + n() * 0.06 : 0.82 + n() * 0.18;
    }
    case "wood": {
      const grain = valueNoise(Math.floor(x / Math.max(1, scale * 2)), y, z, 1, seed);
      const ring = (Math.sin((y + grain * 3) * 0.9) + 1) / 2;
      return ring * 0.7 + grain * 0.3;
    }
    case "marble": {
      const t = valueNoise(x, y, z, Math.max(1, scale * 2), seed);
      const vein = Math.abs(Math.sin((x + y * 1.7 + z * 0.6 + t * 6) * 0.55));
      return vein < 0.14 ? 0.22 + t * 0.1 : 0.72 + t * 0.28;
    }
    case "camo": {
      const v = valueNoise(x, y, z, Math.max(1, scale), seed);
      return v < 0.34 ? 0.16 : v < 0.67 ? 0.5 : 0.86;
    }
    case "rust": {
      const v = valueNoise(x, y, z, Math.max(1, scale), seed);
      const bias = normY * 0.35;
      return v - bias < 0.42 ? 0.2 + v * 0.2 : 0.72 + v * 0.28;
    }
    case "scales": {
      const row = Math.floor(y / Math.max(1, scale));
      const offset = row % 2 ? Math.floor(Math.max(1, scale) / 2) : 0;
      return (x + offset) % Math.max(2, scale * 2) === 0 ? 0.2 : 0.62 + n() * 0.38;
    }
    case "stripes":
      return Math.floor(x / Math.max(1, scale)) % 2 === 0 ? 0.24 : 0.86;
    case "checker": {
      const s = Math.max(1, scale);
      return (Math.floor(x / s) + Math.floor(y / s) + Math.floor(z / s)) % 2 === 0 ? 0.3 : 0.9;
    }
    case "gradient":
      return Math.max(0, Math.min(1, normY)) * 0.8 + n() * 0.2;
    default:
      return n();
  }
}

const P_PART = str("Target part name (or id). Auto-created (as a root part) if it does not exist. Defaults to the active part.");
const P_COLOR = str('Color as hex "#RRGGBB" (preferred) or a name (red, skin, wood, gold, steel, grass, ...). Required unless mode=remove.');
const P_MAT = en(MATERIAL_IDS, "Material (default plastic). neon = glowing/emissive, glass & ice = transparent, metal & foil = reflective, wood/stone/fabric = Roblox textures.");
const P_MODE = en(MODES, "add = set voxels (overwrites), fill = only empty cells, paint = recolor existing voxels only, remove = carve/delete. Default add.");
const BRUSH = { part: P_PART, color: P_COLOR, material: P_MAT, mode: P_MODE };
const REGION = obj({ min: vec3("Min corner (inclusive voxel coords)"), max: vec3("Max corner (inclusive voxel coords)") }, ["min", "max"], "Axis-aligned region, inclusive.");
const AXIS = en(["x", "y", "z"], "Axis");
const LEGEND = {
  type: "object",
  description: 'Map of single character -> color ("#RRGGBB" / name) or {"color": "#RRGGBB", "material": "metal"}. "." and " " are empty, "~" removes voxels.',
  additionalProperties: { anyOf: [{ type: "string" }, obj({ color: str("Color"), material: P_MAT }, ["color"])] },
};

// ------------------------------------------------------------------------------------------------ helpers
const MAX_PART_VOXELS = 750_000;

interface Brush {
  mode: Mode;
  color: number;
  mat: number;
  matGiven: boolean;
  value: number;
}

function normMode(m: unknown): Mode {
  const s = String(m ?? "add").toLowerCase();
  if (["remove", "erase", "delete", "subtract", "carve", "cut"].includes(s)) return "remove";
  if (["paint", "recolor", "color", "replace"].includes(s)) return "paint";
  if (["fill", "fill_empty", "union_empty"].includes(s)) return "fill";
  return "add";
}

export function matIndex(m: unknown): number {
  if (m === undefined || m === null || m === "") return 0;
  if (typeof m === "number") return Math.max(0, Math.min(MATERIALS.length - 1, Math.round(m)));
  const s = String(m).toLowerCase().replace(/[^a-z]/g, "");
  const alias: Record<string, string> = { smoothplastic: "smooth", emissive: "neon", glow: "neon", light: "neon", slate: "stone", rock: "stone", cloth: "fabric", leather: "fabric", crystal: "ice", gold: "foil", chrome: "foil", iron: "metal", steel: "metal", diamondplate: "metal", woodplanks: "wood", concrete: "stone", granite: "stone", marble: "smooth" };
  const id = (MATERIAL_IDS as string[]).includes(s) ? s : alias[s];
  if (!id) throw new Error(`Unknown material "${m}". Use one of: ${MATERIAL_IDS.join(", ")}`);
  return MATERIAL_INDEX[id as keyof typeof MATERIAL_INDEX];
}

function brushOf(a: any, colorRequired = true): Brush {
  const mode = normMode(a.mode);
  const matGiven = a.material !== undefined && a.material !== null && a.material !== "";
  const mat = matIndex(a.material);
  const color = mode === "remove" ? 0 : parseColor(a.color, colorRequired ? undefined : 0x9aa0a6);
  return { mode, color, mat, matGiven, value: packVoxel(color, mat) };
}

interface Stats {
  added: number;
  changed: number;
  removed: number;
  clipped: number;
}
const newStats = (): Stats => ({ added: 0, changed: 0, removed: 0, clipped: 0 });

function applyCell(doc: ProjectDoc, part: Part, x: number, y: number, z: number, b: Brush, st: Stats, value = b.value) {
  if (!inLimit(x, y, z)) {
    st.clipped++;
    return;
  }
  const cur = part.grid.get(x, y, z);
  switch (b.mode) {
    case "add":
      if (cur === undefined && part.grid.size >= MAX_PART_VOXELS) throw new Error(`Part "${part.name}" reached the ${MAX_PART_VOXELS} voxel limit`);
      if (doc.setVoxel(part, x, y, z, value)) cur === undefined ? st.added++ : st.changed++;
      break;
    case "fill":
      if (cur === undefined) {
        if (part.grid.size >= MAX_PART_VOXELS) throw new Error(`Part "${part.name}" reached the voxel limit`);
        if (doc.setVoxel(part, x, y, z, value)) st.added++;
      }
      break;
    case "paint":
      if (cur !== undefined) {
        const v = b.matGiven ? value : packVoxel(voxColor(value), voxMat(cur));
        if (doc.setVoxel(part, x, y, z, v)) st.changed++;
      }
      break;
    case "remove":
      if (cur !== undefined && doc.setVoxel(part, x, y, z, undefined)) st.removed++;
      break;
  }
}

function resolvePart(doc: ProjectDoc, ref: unknown, create = true): Part {
  if (ref === undefined || ref === null || ref === "") {
    const p = doc.activePart;
    if (p) return p;
    const np = doc.addPart("Main");
    doc.activePartId = np.id;
    return np;
  }
  const p = doc.part(String(ref));
  if (p) return p;
  if (!create) throw new Error(`Part "${ref}" not found. Existing parts: ${doc.project.parts.map((x) => x.name).join(", ") || "(none)"}`);
  const np = doc.addPart(uniqueName(doc.project, sanitizeName(String(ref))));
  doc.activePartId = np.id;
  return np;
}

function fmtBounds(b: Bounds | null) {
  if (!b) return "empty";
  const s = [b.max[0] - b.min[0] + 1, b.max[1] - b.min[1] + 1, b.max[2] - b.min[2] + 1];
  return `x[${b.min[0]}..${b.max[0]}] y[${b.min[1]}..${b.max[1]}] z[${b.min[2]}..${b.max[2]}] (${s[0]}×${s[1]}×${s[2]})`;
}

function report(name: string, part: Part, st: Stats, extra = "") {
  const bits: string[] = [];
  if (st.added) bits.push(`+${st.added} added`);
  if (st.changed) bits.push(`${st.changed} changed`);
  if (st.removed) bits.push(`-${st.removed} removed`);
  if (!bits.length) bits.push("no voxel changed");
  if (st.clipped) bits.push(`${st.clipped} outside limits skipped`);
  return `${name}: ${bits.join(", ")} in part "${part.name}" → ${part.grid.size} voxels, ${fmtBounds(part.grid.bounds())}.${extra ? " " + extra : ""}`;
}

function shapeTool(doc: ProjectDoc, name: string, a: any, gen: (emit: Emit) => void, colorFn?: (x: number, y: number, z: number) => number) {
  const b = brushOf(a, normMode(a.mode) !== "remove");
  const part = resolvePart(doc, a.part);
  const st = newStats();
  gen((x, y, z) => applyCell(doc, part, x, y, z, b, st, colorFn ? packVoxel(colorFn(x, y, z), b.mat) : b.value));
  return report(name, part, st);
}

function regionOf(a: any): { min: Vec3; max: Vec3 } | null {
  if (!a) return null;
  const min = parseVec3(a.min, "region.min"),
    max = parseVec3(a.max, "region.max");
  return { min: [Math.min(min[0], max[0]), Math.min(min[1], max[1]), Math.min(min[2], max[2])], max: [Math.max(min[0], max[0]), Math.max(min[1], max[1]), Math.max(min[2], max[2])] };
}
const inRegion = (r: { min: Vec3; max: Vec3 } | null, x: number, y: number, z: number) =>
  !r || (x >= r.min[0] && x <= r.max[0] && y >= r.min[1] && y <= r.max[1] && z >= r.min[2] && z <= r.max[2]);

function partsArg(doc: ProjectDoc, ref: unknown): Part[] {
  if (ref === "*" || ref === "all") return doc.project.parts;
  if (Array.isArray(ref)) return ref.map((r) => resolvePart(doc, r, false));
  return [resolvePart(doc, ref, false)];
}

function legendMap(legend: any): Map<string, { color: number; mat: number } | "remove"> {
  const m = new Map<string, { color: number; mat: number } | "remove">();
  if (!legend || typeof legend !== "object") throw new Error("legend is required (object char -> color)");
  for (const [ch, val] of Object.entries(legend)) {
    if (ch.length !== 1) throw new Error(`Legend keys must be single characters (got "${ch}")`);
    if (typeof val === "string") m.set(ch, { color: parseColor(val), mat: 0 });
    else if (val && typeof val === "object") m.set(ch, { color: parseColor((val as any).color), mat: matIndex((val as any).material) });
  }
  m.set("~", "remove");
  return m;
}

function pivotKeyword(part: Part, kw: string): Vec3 {
  const b = part.grid.bounds();
  if (!b) return [...part.pivot] as Vec3;
  const cx = (b.min[0] + b.max[0] + 1) / 2,
    cy = (b.min[1] + b.max[1] + 1) / 2,
    cz = (b.min[2] + b.max[2] + 1) / 2;
  const p: Vec3 = [cx, cy, cz];
  for (const tok of kw.toLowerCase().split(/[\s_\-]+/)) {
    if (tok === "top") p[1] = b.max[1] + 1;
    else if (tok === "bottom") p[1] = b.min[1];
    else if (tok === "front") p[2] = b.min[2];
    else if (tok === "back") p[2] = b.max[2] + 1;
    else if (tok === "left") p[0] = b.min[0];
    else if (tok === "right") p[0] = b.max[0] + 1;
    else if (tok === "center" || tok === "middle") continue;
    else throw new Error(`Unknown pivot keyword "${tok}" (use top/bottom/front/back/left/right/center, combinable like "top_right")`);
  }
  return p;
}

function parsePivot(part: Part, v: unknown): Vec3 {
  if (typeof v === "string") return pivotKeyword(part, v);
  return parseVec3(v, "pivot");
}

function autoPlane(part: Part | null, doc: ProjectDoc, axis: number): number {
  const b = part ? part.grid.bounds() : projectBounds(doc.project);
  if (!b) return 0;
  return (b.min[axis] + b.max[axis] + 1) / 2;
}

/** Mirror plane = center of the rest of the asset (e.g. the torso when mirroring an arm); 0 if nothing else exists. */
function planeExcluding(doc: ProjectDoc, exclude: Set<string>, axis: number): number {
  let lo = Infinity,
    hi = -Infinity;
  for (const p of doc.project.parts) {
    if (exclude.has(p.id)) continue;
    const b = p.grid.bounds();
    if (!b) continue;
    lo = Math.min(lo, b.min[axis]);
    hi = Math.max(hi, b.max[axis]);
  }
  return lo === Infinity ? 0 : (lo + hi + 1) / 2;
}

function swapSideName(name: string) {
  const map: [RegExp, string][] = [
    [/Left/g, "\u0001"],
    [/Right/g, "Left"],
    [/\u0001/g, "Right"],
    [/left/g, "\u0002"],
    [/right/g, "left"],
    [/\u0002/g, "right"],
    [/LEFT/g, "\u0003"],
    [/RIGHT/g, "LEFT"],
    [/\u0003/g, "RIGHT"],
  ];
  let out = name;
  for (const [re, rep] of map) out = out.replace(re, rep);
  if (out === name) {
    if (/(^|_)L($|_|\d)/.test(name)) out = name.replace(/(^|_)L($|_|\d)/, "$1R$2");
    else if (/(^|_)R($|_|\d)/.test(name)) out = name.replace(/(^|_)R($|_|\d)/, "$1L$2");
  }
  return out;
}

const clipTracksCount = (c: AnimationClip) => Object.values(c.tracks).filter((k) => k.length).length;

// ------------------------------------------------------------------------------------------------ tools
export const TOOLS: ToolDef[] = [];
const def = (t: ToolDef) => TOOLS.push(t);

// ============================== INSPECT
def({
  name: "get_scene",
  title: "Inspect scene",
  category: "inspect",
  mutates: false,
  description:
    "Overview of the current asset: part tree (names, pivots, voxel counts, bounds), colors in use, animations, active part. Call this first when editing an existing asset and whenever you are unsure of the current state.",
  schema: obj({}),
  run: (_a, { doc }) => {
    const p = doc.project;
    const L: string[] = [];
    const mode = modeOf(p);
    if (p.model) L.push(`Project "${p.meta.name}", an imported model with ${p.parts.length} part(s). Bounds ${fmtBounds(projectBounds(p))}.`);
    else if (mode === "pixel") L.push(`Project "${p.meta.name}" — Pixel mode (voxels) — ${voxelCount(p)} voxels in ${p.parts.length} part(s). Bounds ${fmtBounds(projectBounds(p))}.`);
    else {
      const tris = p.parts.reduce((n, pt) => n + (pt.shapes ?? []).reduce((m, sh) => m + shapeTriangles(sh, mode), 0), 0);
      L.push(`Project "${p.meta.name}" — ${MODE_LABEL[mode]} mode (mesh shapes) — ${shapeCount(p)} shapes (~${tris} triangles) in ${p.parts.length} part(s). Bounds ${fmtBounds(projectBounds(p))}. Use list_shapes for shape ids.`);
    }
    if (p.model) L.push(`Imported model from ${p.model.source}: ${modelVertices(p.model)} vertices, ${modelTriangles(p.model)} triangles, ${p.model.meshes.length} mesh(es), ${p.model.meshes.some((m) => m.skin) ? "skinned" : "not skinned"}. Use analyze_model before rigging.`);
    if (p.sounds?.length) L.push(`Sounds: ${p.sounds.map((s) => s.name).join(", ")}.`);
    if (p.effects?.length) L.push(`Effects: ${p.effects.map((e) => e.name).join(", ")}.`);
    if (p.meta.description) L.push(`Description: ${p.meta.description}`);
    L.push(
      mode === "pixel"
        ? "Coordinates: Y up, asset FRONT faces -Z, the asset's RIGHT side is +X. Voxel (x,y,z) fills the cube [x,x+1]×[y,y+1]×[z,z+1]. Pivots are continuous points."
        : "Coordinates: Y up, asset FRONT faces -Z, the asset's RIGHT side is +X. Shapes are placed by their center in continuous units (1 = one grid square); bounds below are the grid cells they cover. Pivots use the same space.",
    );
    L.push("Parts (tree):");
    const walk = (parent: string | null, depth: number) => {
      for (const pt of p.parts.filter((x) => x.parentId === parent)) {
        L.push(
          `${"  ".repeat(depth)}- ${pt.name}  pivot=[${pt.pivot.map((n) => +n.toFixed(2)).join(", ")}] ${mode === "pixel" ? `voxels=${pt.grid.size}` : `shapes=${pt.shapes?.length ?? 0}`} ${fmtBounds(partBounds(pt))}${pt.visible ? "" : " (hidden)"}${pt.id === doc.activePartId ? "  ← active" : ""}`,
        );
        walk(pt.id, depth + 1);
      }
    };
    walk(null, 1);
    const orphan = p.parts.filter((x) => x.parentId && !p.parts.some((o) => o.id === x.parentId));
    for (const o of orphan) L.push(`  - ${o.name} (orphan)`);
    const freq = new Map<string, number>();
    for (const pt of p.parts) for (const v of pt.grid.map.values()) {
      const k = `${toHex(voxColor(v))} ${MATERIALS[voxMat(v)]?.id}`;
      freq.set(k, (freq.get(k) ?? 0) + 1);
    }
    for (const pt of p.parts)
      for (const sh of pt.shapes ?? []) {
        const k = `${toHex(sh.mat.color)}${sh.mat.metalness ? " metal" : ""}${sh.mat.emissive !== undefined ? " glow" : ""}`;
        freq.set(k, (freq.get(k) ?? 0) + 1);
      }
    const top = [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 32);
    L.push(`Colors in use (${freq.size}): ${top.map(([k, n]) => `${k}×${n}`).join(", ") || "none"}`);
    if (p.animations.length) {
      L.push("Animations:");
      for (const c of p.animations)
        L.push(
          `  - ${c.name} (${c.duration}s, ${c.loop ? "loop" : "once"}, ${c.priority}) tracks: ${Object.entries(c.tracks)
            .filter(([, k]) => k.length)
            .map(([pid, k]) => `${p.parts.find((x) => x.id === pid)?.name ?? pid}(${k.length})`)
            .join(", ") || "none"}`,
        );
    } else L.push("Animations: none");
    if (doc.checkpoints.length) L.push(`Checkpoints: ${doc.checkpoints.map((c) => `${c.name} (${c.voxels} vox)`).join(", ")}`);
    return L.join("\n");
  },
});

def({
  name: "render_views",
  title: "Render views",
  category: "inspect",
  mutates: false,
  description:
    "Render orthographic snapshots of the asset and return them as an image so you can SEE your work. Use after each major step (blockout, details, colors, rig) and fix what looks wrong: silhouette, proportions, symmetry, floating voxels, colors. Ground grid squares = 1 voxel. Optionally render a pose of an animation at a given time.",
  schema: obj({
    views: arr(en(Object.keys(VIEW_DIRS), "View"), "Views to render (default front, right, iso, top). Up to 6.", { maxItems: 6 }),
    size: int("Tile size in pixels (128-768, default 384).", { minimum: 128, maximum: 768 }),
    parts: arr(str("Part"), "Only render these parts (default all visible parts)."),
    animation: str("Animation name to pose the asset with (optional)."),
    time: num("Time in seconds within the animation (default 0)."),
    skeleton: bool("Draw the bones and joint names over the asset, to check a rig."),
  }),
  run: async (a, { doc }) => {
    const views = (Array.isArray(a.views) && a.views.length ? a.views : ["front", "right", "iso", "top"]).slice(0, 6) as ViewName[];
    const partIds = Array.isArray(a.parts) ? a.parts.map((r: string) => resolvePart(doc, r, false).id) : undefined;
    const clip = a.animation ? doc.clip(a.animation) : undefined;
    if (a.animation && !clip) throw new Error(`Animation "${a.animation}" not found`);
    const r = await renderViews(doc.project, { views, size: a.size ?? 384, partIds, clipId: clip?.id, time: a.time ?? 0, skeleton: !!a.skeleton });
    return {
      text: `Rendered ${views.join(", ")} (orthographic, ${r.width}×${r.height}). ${clip ? `Pose: ${clip.name} @ ${a.time ?? 0}s. ` : ""}Front = -Z. Asset bounds ${fmtBounds(projectBounds(doc.project))}.`,
      images: [{ data: r.base64, mimeType: "image/png" }],
    };
  },
  summarize: (a) => (Array.isArray(a.views) ? a.views.join(", ") : "front, right, iso, top"),
});

def({
  name: "get_slice",
  title: "Read slice",
  category: "inspect",
  mutates: false,
  description:
    "Print one 2D slice of the voxels as ASCII (with a color legend) for precise inspection. axis=y gives a top-down layer (rows = z from front(-Z) to back, columns = x from low to high); axis=z gives a front elevation layer (rows = y top→bottom, columns = x); axis=x gives a side layer (rows = y top→bottom, columns = z).",
  schema: obj(
    {
      axis: AXIS,
      index: int("Coordinate of the slice along the axis."),
      part: str("Only this part (default: all visible parts merged)."),
    },
    ["axis", "index"],
  ),
  run: (a, { doc }) => {
    const ax = AXIS_INDEX[a.axis as Axis];
    if (ax === undefined) throw new Error("axis must be x, y or z");
    const parts = a.part ? [resolvePart(doc, a.part, false)] : doc.project.parts.filter((p) => p.visible);
    const cells = new Map<string, number>();
    let b: Bounds | null = null;
    for (const p of parts) {
      const pb = p.grid.bounds();
      if (pb) b = b ? { min: b.min.map((v, i) => Math.min(v, pb.min[i])) as Vec3, max: b.max.map((v, i) => Math.max(v, pb.max[i])) as Vec3 } : pb;
      p.grid.forEach((x, y, z, v) => {
        const c = [x, y, z];
        if (c[ax] === a.index) cells.set(`${x},${y},${z}`, v);
      });
    }
    if (!b) return "Scene is empty.";
    const [ua, va] = ax === 1 ? [0, 2] : ax === 2 ? [0, 1] : [2, 1];
    const rowsAsc = ax === 1; // z grows downward in top view (front first)
    const legend = new Map<number, string>();
    const chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789@#$%&*+=?";
    const lines: string[] = [];
    const vVals: number[] = [];
    for (let v = b.min[va]; v <= b.max[va]; v++) vVals.push(v);
    if (!rowsAsc) vVals.reverse();
    const uMin = b.min[ua],
      uMax = b.max[ua];
    lines.push(`Slice ${a.axis}=${a.index}. Columns: ${"xyz"[ua]} from ${uMin} to ${uMax}. Rows: ${"xyz"[va]} ${rowsAsc ? "ascending (front first)" : "descending (top first)"}.`);
    for (const v of vVals) {
      let row = "";
      for (let u = uMin; u <= uMax; u++) {
        const c = [0, 0, 0];
        c[ax] = a.index;
        c[ua] = u;
        c[va] = v;
        const val = cells.get(`${c[0]},${c[1]},${c[2]}`);
        if (val === undefined) row += ".";
        else {
          let ch = legend.get(val);
          if (!ch) {
            ch = chars[legend.size % chars.length];
            legend.set(val, ch);
          }
          row += ch;
        }
      }
      lines.push(`${String(v).padStart(5)} | ${row}`);
    }
    lines.push("Legend: " + [...legend.entries()].map(([v, ch]) => `${ch}=${toHex(voxColor(v))}${voxMat(v) ? "/" + MATERIALS[voxMat(v)].id : ""}`).join("  "));
    return lines.join("\n");
  },
});

def({
  name: "get_voxels",
  title: "List voxels",
  category: "inspect",
  mutates: false,
  description: "List voxels of a part (optionally inside a region), grouped by color. Use for precise edits on small areas.",
  schema: obj({ part: str("Part name"), region: REGION, limit: int("Max voxels listed (default 1500)") }, ["part"]),
  run: (a, { doc }) => {
    const part = resolvePart(doc, a.part, false);
    const r = regionOf(a.region);
    const limit = Math.min(5000, a.limit ?? 1500);
    const groups = new Map<number, string[]>();
    let n = 0,
      total = 0;
    part.grid.forEach((x, y, z, v) => {
      if (!inRegion(r, x, y, z)) return;
      total++;
      if (n >= limit) return;
      n++;
      if (!groups.has(v)) groups.set(v, []);
      groups.get(v)!.push(`[${x},${y},${z}]`);
    });
    const out = [`${total} voxels${total > n ? ` (showing ${n})` : ""} in "${part.name}"${r ? " within region" : ""}:`];
    for (const [v, list] of groups) out.push(`${toHex(voxColor(v))} ${MATERIALS[voxMat(v)].id}: ${list.join(" ")}`);
    return out.join("\n");
  },
});

// ============================== PROJECT
def({
  name: "get_context",
  title: "Saved project context",
  category: "inspect",
  mutates: false,
  description: "Read this project's saved notes, recent requests and last generation status. Use after reconnecting or switching models. Context is historical; get_scene provides the current geometry. No session identifiers or credentials are returned.",
  schema: obj({}),
  run: (_a, { doc }) => contextPrompt(doc.context) || "No saved context yet. Inspect get_scene and follow the current request.",
});

def({
  name: "ask_user",
  title: "Questions",
  category: "project",
  mutates: false,
  description:
    "Ask the user 1 to 10 clarifying questions BEFORE building, to understand exactly what they want (purpose, style, size, colors, details, animations…). Creatorz shows an interactive questionnaire and this call waits (up to 1 hour) until the user answers. Returns the answers as JSON keyed by question id, or tells you the user skipped (then use your best judgment and state your assumptions). Call it at most once per run. See the creatorz-discovery skill.",
  schema: obj(
    {
      intro: str("One friendly sentence shown above the questions, in the user's language", { maxLength: 300 }),
      questions: arr(
        obj(
          {
            id: str("Stable short id, e.g. 'colors'", { maxLength: 40 }),
            question: str("The question, short and concrete", { maxLength: 200 }),
            type: en(["single", "multi", "text", "scale", "boolean"], "single = one choice, multi = several, text = free text, scale = 1..N slider, boolean = yes/no"),
            options: arr(str("Option", { maxLength: 80 }), "2-8 choices for single/multi, most likely first", { maxItems: 8 }),
            allowOther: bool("Let the user type a custom answer (single/multi)"),
            placeholder: str("Placeholder for text answers", { maxLength: 120 }),
            min: int("Scale minimum (default 1)"),
            max: int("Scale maximum (default 5)", { maximum: 10 }),
            minLabel: str("Label of the scale minimum", { maxLength: 40 }),
            maxLabel: str("Label of the scale maximum", { maxLength: 40 }),
          },
          ["question", "type"],
        ),
        "1 to 10 questions",
        { minItems: 1, maxItems: 10 },
      ),
    },
    ["questions"],
  ),
  run: async (a, { doc }) => {
    const raw = a.questions as Record<string, unknown>[];
    const questions = raw.map((q, i) => ({
      id: String(q.id || `q${i + 1}`).slice(0, 40),
      question: String(q.question),
      type: q.type as "single" | "multi" | "text" | "scale" | "boolean",
      options: Array.isArray(q.options) ? q.options.map(String) : undefined,
      allowOther: !!q.allowOther,
      placeholder: typeof q.placeholder === "string" ? q.placeholder : undefined,
      min: typeof q.min === "number" ? q.min : undefined,
      max: typeof q.max === "number" ? q.max : undefined,
      minLabel: typeof q.minLabel === "string" ? q.minLabel : undefined,
      maxLabel: typeof q.maxLabel === "string" ? q.maxLabel : undefined,
    }));
    const res = await doc.askUser(typeof a.intro === "string" ? a.intro : undefined, questions);
    if (res.skipped) return "The user skipped the questions (\"let the AI decide\"). Use your best judgment, state your main assumptions in your next log_progress message, then build.";
    const answered = questions.map((q) => ({ id: q.id, question: q.question, answer: res.answers[q.id] ?? "(no answer)" }));
    return `User answers (follow them precisely; they override earlier assumptions):\n${JSON.stringify(answered, null, 1)}`;
  },
  summarize: (a) => `${Array.isArray(a.questions) ? a.questions.length : 0} question(s)`,
});

def({
  name: "set_project_info",
  title: "Project info",
  category: "project",
  mutates: true,
  description: "Set the asset name, description and tags (used for the library and export file names).",
  schema: obj({ name: str("Asset name (short, e.g. 'Fire Dragon')"), description: str("One or two sentences"), tags: arr(str("tag"), "Tags") }),
  run: (a, { doc }) => {
    doc.markStruct();
    const m = doc.project.meta;
    if (a.name) m.name = String(a.name).slice(0, 80);
    if (a.description !== undefined) m.description = String(a.description).slice(0, 600);
    if (Array.isArray(a.tags)) m.tags = a.tags.map(String).slice(0, 12);
    return `Project info updated: "${m.name}"`;
  },
  summarize: (a) => a.name ?? "",
});

def({
  name: "log_progress",
  title: "Progress",
  category: "project",
  mutates: false,
  description:
    "Report what you are doing to the user (shown live in the Creatorz activity feed with a progress bar). Call it at each phase change: plan, blockout, detail, color, rig, animate, review, export.",
  schema: obj(
    {
      message: str("Short human-readable status, e.g. 'Sculpting the dragon head and horns'"),
      phase: en(["discovery", "plan", "blockout", "detail", "color", "rig", "animate", "review", "export", "done"], "Current phase"),
      progress: num("Overall progress 0-100", { minimum: 0, maximum: 100 }),
    },
    ["message"],
  ),
  run: (a, { doc }) => {
    doc.gen.phase = a.phase ?? doc.gen.phase;
    if (typeof a.progress === "number") doc.gen.progress = Math.max(0, Math.min(100, a.progress));
    doc.gen.message = String(a.message);
    doc.log({ kind: "phase", phase: a.phase ?? "", text: String(a.message), progress: a.progress });
    return "ok";
  },
});

def({
  name: "new_scene",
  title: "Clear scene",
  category: "project",
  mutates: true,
  description: "Delete ALL parts, voxels and animations and start from an empty 'Main' part. Requires confirm=true. Only use when the user asks for a brand new asset in an existing tab.",
  schema: obj({ confirm: bool("Must be true"), name: str("Optional new asset name") }, ["confirm"]),
  run: (a, { doc }) => {
    if (a.confirm !== true) throw new Error("Pass confirm=true to clear the scene");
    doc.markStruct();
    for (const p of [...doc.project.parts]) doc.removePart(p, false);
    doc.project.animations = [];
    const main = doc.addPart("Main");
    doc.activePartId = main.id;
    if (a.name) doc.project.meta.name = String(a.name);
    return "Scene cleared. Active part: Main.";
  },
});

def({
  name: "focus_camera",
  title: "Focus camera",
  category: "project",
  mutates: false,
  description: "Move the user's viewport camera to show what you are working on (a part, a point, or a named view). Purely cosmetic, use it to make the live build easy to follow.",
  schema: obj({ part: str("Part to frame"), target: vec3("World point to look at"), view: en(["front", "back", "left", "right", "top", "iso"], "Camera angle") }),
  run: (a, { doc }) => {
    const part = a.part ? resolvePart(doc, a.part, false) : undefined;
    doc.requestCamera({ partId: part?.id, target: a.target ? parseVec3(a.target) : undefined, view: a.view, frame: !a.target });
    return "Camera moved.";
  },
});

def({
  name: "undo",
  title: "Undo",
  category: "project",
  mutates: false,
  description: "Undo your last N modifying tool calls (each mutating call is one history step). Use it when a step went wrong instead of manually reverting.",
  schema: obj({ steps: int("Number of steps (default 1, max 50)", { minimum: 1, maximum: 50 }) }),
  run: (a, { doc }) => {
    const n = doc.undo(Math.max(1, Math.min(50, a.steps ?? 1)));
    return `Undid ${n} step(s). Scene now has ${voxelCount(doc.project)} voxels.`;
  },
});

// ============================== WORKFLOW (checkpoints, batches, validation)
def({
  name: "checkpoint",
  title: "Checkpoint",
  category: "project",
  mutates: false,
  description:
    "Save a named snapshot of the whole asset (parts, voxels, pivots, animations, palette). Take one before a risky or experimental change (new style, big reshape, rig rework); if the result is worse, call restore_checkpoint. Up to 10 per asset, kept for the session; reusing a name overwrites it.",
  schema: obj({ name: str("Short name, e.g. 'blockout-ok' or 'before-wings'", { maxLength: 60 }) }, ["name"]),
  run: (a, { doc }) => {
    const cp = doc.saveCheckpoint(String(a.name).trim() || "checkpoint");
    return `Checkpoint "${cp.name}" saved (${cp.voxels} voxels). Checkpoints: ${doc.checkpoints.map((c) => c.name).join(", ")}.`;
  },
  summarize: (a) => a.name ?? "",
});

def({
  name: "restore_checkpoint",
  title: "Restore checkpoint",
  category: "project",
  mutates: true,
  description: "Bring the asset back exactly to a checkpoint saved with checkpoint (one undoable step). Use it when an experiment made the asset worse, instead of undoing many steps.",
  schema: obj({ name: str("Checkpoint name") }, ["name"]),
  run: (a, { doc }) => {
    const cp = doc.restoreCheckpoint(String(a.name));
    return `Restored checkpoint "${cp.name}": ${voxelCount(doc.project)} voxels in ${doc.project.parts.length} part(s).`;
  },
  summarize: (a) => a.name ?? "",
});

/** Tools that make no sense inside a batch (they wait, read, export or manage history). */
const BATCH_DENY = new Set(["batch", "ask_user", "undo", "new_scene", "render_views", "export_asset", "checkpoint", "restore_checkpoint", "validate_asset", "preview_animation", "analyze_model", "get_section", "transform_model", "render_sound", "render_effect", "list_sounds", "list_effects", "send_to_studio", "studio_import_animation", "studio_import_file", "studio_run_luau","studio_playtest", "studio_screenshot", "account_cloud", "account_publish_place", "account_upload_asset", "account_datastore", "picturz_forgegui", "picturz_generate", "skills_import_pack", "vault_status", "packs_manage", "notes_manage", "library_inspect_file", "borrow_from_project", "borrow_list"]);

def({
  name: "batch",
  title: "Batch",
  category: "build",
  mutates: true,
  description:
    "Run up to 60 modifying Creatorz tool calls in order as ONE call and ONE undo step. Use it to build a whole blockout, a set of details, a palette pass or an animation in a single round trip (much faster than one call per shape). Each item is {tool, args} with exactly the arguments that tool takes. By default it is atomic: if any call fails, everything the batch did is rolled back and the error names the failing call; set continue_on_error to keep the successful calls. Inspection, ask_user, undo, new_scene, render_views, export and checkpoints are not allowed inside; call render_views after the batch to check the result.",
  schema: obj(
    {
      calls: arr(
        obj({ tool: str("Tool name, e.g. 'box'"), args: { type: "object", description: "Arguments of that tool", additionalProperties: true } }, ["tool"]),
        "Calls to run in order",
        { minItems: 1, maxItems: 60 },
      ),
      continue_on_error: bool("Keep going after a failed call instead of rolling the whole batch back (default false)"),
    },
    ["calls"],
  ),
  run: async (a, ctx) => {
    const calls = a.calls as { tool: string; args?: Record<string, unknown> }[];
    const lines: string[] = [];
    let failed = 0;
    for (const [i, c] of calls.entries()) {
      const tool = TOOL_MAP.get(c.tool);
      try {
        if (!tool) throw new Error(`unknown tool "${c.tool}"`);
        if (BATCH_DENY.has(c.tool)) throw new Error(`"${c.tool}" cannot run inside a batch`);
        if (!toolAllowed(c.tool, modeOf(ctx.doc.project))) throw new Error(modeMismatch(c.tool, modeOf(ctx.doc.project)));
        const args = c.args ?? {};
        validateArguments(tool.schema, args);
        const r = await tool.run(args, ctx);
        const out = typeof r === "string" ? { text: r } : r;
        if (out.isError) throw new Error(out.text);
        lines.push(`${i + 1}. ${c.tool}: ${out.text.split("\n")[0].slice(0, 160)}`);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        if (!a.continue_on_error)
          return { text: `Batch stopped at call ${i + 1}/${calls.length} (${c.tool}): ${msg}\nNothing from this batch was kept. Fix that call and send the batch again.`, isError: true };
        failed++;
        lines.push(`${i + 1}. ${c.tool}: ERROR ${msg.slice(0, 200)}`);
      }
    }
    return `Batch of ${calls.length} call(s)${failed ? `, ${failed} failed` : ""} → ${voxelCount(ctx.doc.project)} voxels in ${ctx.doc.project.parts.length} part(s).\n${lines.join("\n")}`;
  },
  summarize: (a) => {
    const counts = new Map<string, number>();
    for (const c of (a.calls ?? []) as { tool: string }[]) counts.set(c.tool, (counts.get(c.tool) ?? 0) + 1);
    return [...counts].map(([t, n]) => (n > 1 ? `${t} ×${n}` : t)).join(", ");
  },
});

def({
  name: "validate_asset",
  title: "Validate asset",
  category: "inspect",
  mutates: false,
  description:
    "Automatic quality check: floating voxel islands, ground contact, left/right symmetry (shape and colors), palette size, empty parts, broken hierarchy, pivots of animated parts, broken or static animations, voxel budget. Returns a score out of 100 and a prioritized list of issues, each with the tool that fixes it. Run it before your final summary and fix every HIGH issue (see creatorz-quality-review).",
  schema: obj({
    symmetric: bool("Whether the asset should be left/right symmetric (default true; false for asymmetric designs)"),
    budget: int("Maximum expected voxel count (default 60000)", { minimum: 100 }),
    grounded: bool("Whether the asset should stand on y = 0 (default true; false for flying or hanging assets)"),
  }),
  run: (a, { doc }) => validateAsset(doc, { symmetric: a.symmetric !== false, budget: a.budget ?? 60000, grounded: a.grounded !== false }),
});

def({
  name: "fix_zfighting",
  title: "Fix z-fighting",
  category: "inspect",
  mutates: true,
  description:
    "Detect coplanar faces that will flicker (z-fight) and auto-fix them: the second shape of each pair is nudged 0.02 world units off the shared plane. With apply=false (default) it only reports; with apply=true it moves shapes and reports what it could not fix (very thin shapes, merge or delete those by hand). Mesh modes only; voxel models cannot z-fight. See creatorz-zfight-audit.",
  schema: obj({
    apply: bool("Actually move the shapes (default false — dry run report only)"),
    part: str("Optional part name/id to restrict the scan to (default: whole asset)"),
  }),
  run: (a, { doc }) => fixZfightingTool(doc, { apply: a.apply === true, part: a.part }),
});

function fixZfightingTool(doc: ProjectDoc, o: { apply: boolean; part?: string }): string {
  const p = doc.project;
  if (modeOf(p) === "pixel") return "Voxel models cannot z-fight — adjacent voxels share faces exactly by design. Nothing to fix.";
  let items: ZFItem[] = p.parts
    .filter((pt) => pt.visible && (!o.part || pt.id === o.part || pt.name.toLowerCase() === o.part.toLowerCase()))
    .flatMap((pt) => (pt.shapes ?? []).map((sh) => ({ sh, box: shapeAABB(sh), part: pt })));
  if (!items.length) return "No visible shapes to scan.";
  const fights = findZFights(items);
  if (!fights.length) return `Clean — no coplanar face pairs across ${items.length} shapes. No z-fighting.`;
  const lines = fights.map((f, i) => describeZFight(f, i));
  if (!o.apply) return `Found ${fights.length} z-fighting pair(s) (dry run — nothing moved):\n${lines.join("\n")}\nRe-run with apply=true to nudge the second shape of each pair by 0.02.`;
  const { moved, skipped } = fixZFights(fights);
  const movedNames = [...moved.entries()].map(([id, d]) => {
    const name = items.find((it) => it.sh.id === id)?.sh.name ?? id;
    return `"${name}" by [${d.map((v) => v.toFixed(2)).join(", ")}]`;
  });
  const skippedLines = skipped.map((f) => `  could not fix: ${describeZFight(f, 0)} — shape thinner than 0.03 on that axis; merge it or delete it by hand`);
  void items;
  return `Fixed ${moved.size} shape(s) (${fights.length - skipped.length} pair(s) resolved): ${movedNames.join("; ")}${skippedLines.length ? `\n${skippedLines.join("\n")}` : ""}\nRe-run fix_zfighting to confirm the surface is clean.`;
}

type Issue = { sev: "HIGH" | "MEDIUM" | "LOW"; text: string; fix: string };

/** Hierarchy and animation checks shared by every mode. */
function structureIssues(p: Project, issues: Issue[]) {
  for (const pt of p.parts) {
    if (!pt.grid.size && !pt.shapes?.length && p.parts.length > 1 && !p.model) issues.push({ sev: "LOW", text: `part "${pt.name}" is empty`, fix: "delete_part or fill it" });
    if (pt.parentId && !p.parts.some((x) => x.id === pt.parentId)) issues.push({ sev: "HIGH", text: `part "${pt.name}" has a missing parent`, fix: "update_part parent" });
  }

  const animated = new Set<string>();
  for (const clip of p.animations) {
    if (!(clip.duration > 0)) issues.push({ sev: "HIGH", text: `animation "${clip.name}" has no duration`, fix: "create_animation again with a duration" });
    const tracks = Object.entries(clip.tracks).filter(([, k]) => k.length);
    if (!tracks.length) issues.push({ sev: "MEDIUM", text: `animation "${clip.name}" has no keyframes`, fix: "animation_preset or set_keyframes" });
    else if (tracks.every(([, k]) => k.length < 2)) issues.push({ sev: "MEDIUM", text: `animation "${clip.name}" never moves (one key per track)`, fix: "add keys at other times with set_keyframes" });
    for (const [pid] of tracks) {
      const part = p.parts.find((x) => x.id === pid);
      if (!part) issues.push({ sev: "HIGH", text: `animation "${clip.name}" animates a deleted part`, fix: "remove_keyframes for that track or recreate the part" });
      else animated.add(part.id);
    }
  }
  for (const id of animated) {
    const part = p.parts.find((x) => x.id === id)!;
    const pb = partBounds(part);
    if (!pb) continue;
    const d = [0, 1, 2].map((i) => Math.max(pb.min[i] - part.pivot[i], 0, part.pivot[i] - (pb.max[i] + 1)));
    const dist = Math.hypot(d[0], d[1], d[2]);
    if (dist > 2) issues.push({ sev: "HIGH", text: `pivot of animated part "${part.name}" is ${dist.toFixed(1)} voxels away from its voxels — it will swing around the wrong point`, fix: `update_part pivot (keyword like "top" for a shoulder/hip) — see creatorz-rigging` });
  }

}

function scoreReport(head: string, issues: Issue[]) {
  const weight = { HIGH: 15, MEDIUM: 7, LOW: 3 };
  const score = Math.max(0, 100 - issues.reduce((n, i) => n + weight[i.sev], 0));
  const order = { HIGH: 0, MEDIUM: 1, LOW: 2 };
  issues.sort((x, y) => order[x.sev] - order[y.sev]);
  if (!issues.length) return `Score ${score}/100 · ${head}\nNo issue found. Still look at render_views for proportions and appeal.`;
  return `Score ${score}/100 · ${head}\n${issues.map((i) => `[${i.sev}] ${i.text}\n    → ${i.fix}`).join("\n")}`;
}

/** Low Poly / Normal: the same checks computed on shape bounding boxes. */
function validateMesh(doc: ProjectDoc, o: { symmetric: boolean; budget: number; grounded: boolean }): string {
  const p = doc.project;
  const mode = modeOf(p);
  const issues: Issue[] = [];
  const items = p.parts.filter((pt) => pt.visible).flatMap((pt) => (pt.shapes ?? []).map((sh) => ({ sh, box: shapeAABB(sh), part: pt })));
  if (!items.length) return "Score 0/100 — the asset has no shapes yet. Build it with add_shapes.";
  // islands: shapes whose boxes touch (with a small tolerance) belong together
  const parent = items.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const tol = 0.08;
  for (let i = 0; i < items.length; i++)
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i].box, b = items[j].box;
      if ([0, 1, 2].every((k) => a.min[k] <= b.max[k] + tol && b.min[k] <= a.max[k] + tol)) parent[find(i)] = find(j);
    }
  const groups = new Map<number, number[]>();
  items.forEach((_, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), i]));
  const sorted = [...groups.values()].sort((x, y) => y.length - x.length);
  const loose = sorted.slice(1);
  if (loose.length)
    issues.push({
      sev: loose.some((g) => g.length > 1) || loose.length > 2 ? "HIGH" : "MEDIUM",
      text: `${loose.length} group(s) of shapes float apart from the main body: ${loose.slice(0, 6).map((g) => g.map((i) => items[i].sh.name ?? items[i].sh.id).slice(0, 3).join("+")).join("; ")}`,
      fix: "move them until they overlap the body (update_shapes move) or add a connecting shape — ignore only if intentional (orbs, particles)",
    });
  const min = [0, 1, 2].map((k) => Math.min(...items.map((it) => it.box.min[k])));
  const max = [0, 1, 2].map((k) => Math.max(...items.map((it) => it.box.max[k])));
  if (o.grounded && Math.abs(min[1]) > 0.05)
    issues.push({ sev: "MEDIUM", text: `the lowest point is at y=${min[1].toFixed(2)} (should touch the ground at y=0)`, fix: `update_shapes ids ['*'] per part with move [0, ${(-min[1]).toFixed(2)}, 0] (and move the pivots the same way)` });
  if (o.symmetric) {
    const plane = (min[0] + max[0]) / 2;
    const size = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
    let ok = 0;
    for (const it of items) {
      const c = [0, 1, 2].map((k) => (it.box.min[k] + it.box.max[k]) / 2);
      const mx = 2 * plane - c[0];
      if (items.some((jt) => jt.sh.kind === it.sh.kind && Math.hypot((jt.box.min[0] + jt.box.max[0]) / 2 - mx, (jt.box.min[1] + jt.box.max[1]) / 2 - c[1], (jt.box.min[2] + jt.box.max[2]) / 2 - c[2]) < Math.max(0.15, size * 0.02))) ok++;
    }
    const r = ok / items.length;
    if (r < 0.9) issues.push({ sev: r < 0.7 ? "HIGH" : "MEDIUM", text: `left/right symmetry is ${Math.round(r * 100)}% (shapes without a mirrored twin)`, fix: "duplicate_shapes with mirror 'x' (or duplicate_part mirror 'x' for limbs), or pass symmetric:false if intended" });
  }
  const colors = new Set(items.map((it) => it.sh.mat.color));
  if (colors.size > (mode === "lowpoly" ? 18 : 30)) issues.push({ sev: "MEDIUM", text: `${colors.size} distinct colors — too many for a clean ${MODE_LABEL[mode]} look`, fix: "reuse a palette of 4-8 main colors + 1-2 accents (creatorz-lowpoly-modeling / creatorz-pbr-materials)" });
  if (colors.size <= 1 && items.length > 3) issues.push({ sev: "MEDIUM", text: "everything has the same color", fix: "color-block the parts (update_shapes set color)" });
  const tris = items.reduce((n, it) => n + shapeTriangles(it.sh, mode), 0);
  const triBudget = mode === "lowpoly" ? 8000 : 120000;
  if (tris > triBudget) issues.push({ sev: "MEDIUM", text: `~${tris} triangles is heavy for ${MODE_LABEL[mode]} (target under ${triBudget})`, fix: mode === "lowpoly" ? "lower segments (6-8) and sphere detail (0-1)" : "lower segments on small parts" });
  if (mode === "lowpoly" && items.filter((it) => it.sh.kind === "box").length / items.length > 0.85 && items.length > 8)
    issues.push({ sev: "LOW", text: "almost only boxes — it may read as voxel/blocky rather than low poly", fix: "use tapered cylinders, cones, icospheres, extrudes and lathes for silhouettes (creatorz-lowpoly-modeling)" });
  for (const f of zFightIssues(items as ZFItem[])) issues.push(f);
  structureIssues(p, issues);
  return scoreReport(`${MODE_LABEL[mode]} · ${items.length} shapes · ~${tris} triangles · ${p.parts.length} part(s) · ${colors.size} colors · size ${(max[0] - min[0]).toFixed(1)}×${(max[1] - min[1]).toFixed(1)}×${(max[2] - min[2]).toFixed(1)}`, issues);
}

function validateAsset(doc: ProjectDoc, o: { symmetric: boolean; budget: number; grounded: boolean }): string {
  const p = doc.project;
  if (p.model) {
    const issues: Issue[] = [];
    structureIssues(p, issues);
    return validateRig(doc, issues, scoreReport);
  }
  if (modeOf(p) !== "pixel") return validateMesh(doc, o);
  const issues: Issue[] = [];
  const cells = new Map<number, number>();
  for (const pt of p.parts) if (pt.visible) for (const [k, v] of pt.grid.map) cells.set(k, v);
  const total = cells.size;
  if (!total) return "Score 0/100 — the asset is empty. Build something first.";

  // connected islands (6-neighbourhood) across every visible part
  const seen = new Set<number>();
  const islands: { size: number; min: Vec3; max: Vec3 }[] = [];
  for (const start of cells.keys()) {
    if (seen.has(start)) continue;
    const stack = [start];
    seen.add(start);
    let size = 0;
    const min: Vec3 = [Infinity, Infinity, Infinity];
    const max: Vec3 = [-Infinity, -Infinity, -Infinity];
    while (stack.length) {
      const k = stack.pop()!;
      size++;
      const c = unpackKey(k);
      for (let i = 0; i < 3; i++) {
        min[i] = Math.min(min[i], c[i]);
        max[i] = Math.max(max[i], c[i]);
      }
      for (const [dx, dy, dz] of NEIGHBORS6) {
        const nk = packKey(c[0] + dx, c[1] + dy, c[2] + dz);
        if (cells.has(nk) && !seen.has(nk)) {
          seen.add(nk);
          stack.push(nk);
        }
      }
    }
    islands.push({ size, min, max });
  }
  islands.sort((x, y) => y.size - x.size);
  const floating = islands.slice(1);
  if (floating.length) {
    const loose = floating.reduce((n, i) => n + i.size, 0);
    issues.push({
      sev: loose > total * 0.02 || floating.some((i) => i.size > 8) ? "HIGH" : "MEDIUM",
      text: `${floating.length} floating island(s) not touching the main body (${loose} voxels): ${floating.slice(0, 6).map((i) => `${i.size} vox at [${i.min.join(",")}]→[${i.max.join(",")}]`).join("; ")}${floating.length > 6 ? "…" : ""}`,
      fix: "connect them (line/box) or delete stray bits with remove_floating — ignore only if intentional (sparks, orbs)",
    });
  }

  const b = projectBounds(p)!;
  if (o.grounded && b.min[1] !== 0)
    issues.push({ sev: "MEDIUM", text: `the lowest voxel is at y=${b.min[1]} (should touch the ground at y=0)`, fix: `transform_voxels to move everything by y=${-b.min[1]}` });

  if (o.symmetric) {
    const plane2 = b.min[0] + b.max[0] + 1; // 2 × mirror plane
    let shape = 0;
    let color = 0;
    for (const [k, v] of cells) {
      const [x, y, z] = unpackKey(k);
      const m = cells.get(packKey(plane2 - x - 1, y, z));
      if (m !== undefined) {
        shape++;
        if (voxColor(m) === voxColor(v)) color++;
      }
    }
    const sr = shape / total;
    const cr = shape ? color / shape : 1;
    if (sr < 0.92) issues.push({ sev: sr < 0.75 ? "HIGH" : "MEDIUM", text: `left/right shape symmetry is ${Math.round(sr * 100)}%`, fix: "mirror the finished side (mirror tool) or pass symmetric:false if asymmetry is intended" });
    else if (cr < 0.9) issues.push({ sev: "LOW", text: `colors are only ${Math.round(cr * 100)}% symmetric`, fix: "mirror with colors or repaint the other side" });
  }

  const colors = new Set<number>();
  for (const v of cells.values()) colors.add(voxColor(v));
  if (colors.size > 48) issues.push({ sev: "MEDIUM", text: `${colors.size} distinct colors — the palette looks noisy`, fix: "recolor near-duplicates into 3-5 shades per material (creatorz-art-direction)" });
  if (colors.size <= 2 && total > 150) issues.push({ sev: "MEDIUM", text: `only ${colors.size} color(s) — the asset looks flat`, fix: "auto_shade, gradient or paint_surface details" });

  structureIssues(p, issues);

  if (total > o.budget) issues.push({ sev: "MEDIUM", text: `${total} voxels is above the ${o.budget} budget`, fix: "hollow the inside, simplify, or lower detail" });

  return scoreReport(`${total} voxels · ${p.parts.length} part(s) · ${colors.size} colors · ${islands.length} island(s) · size ${b.max[0] - b.min[0] + 1}×${b.max[1] - b.min[1] + 1}×${b.max[2] - b.min[2] + 1}`, issues);
}

// ============================== MESH (Low Poly / Normal modes)
const SHAPE_PROPS: Record<string, Schema> = {
  kind: en(SHAPE_KINDS, "box | sphere | cylinder | cone | capsule | torus | wedge (ramp, high at +z) | pyramid | plane | extrude (2D outline pushed along Z) | lathe (profile revolved around Y) | mesh (custom vertices + faces)"),
  name: str("Optional label, e.g. 'LeftEye' (shape ids are returned anyway)", { maxLength: 60 }),
  position: vec3("Center in world units (1 = one grid square; Y up, the asset's front faces -Z)"),
  rotation: vec3("Euler rotation in degrees [x, y, z] (XYZ order)"),
  scale: vec3("Scale multipliers (default [1, 1, 1]); non-uniform scale squashes primitives (ovals, flattened domes)"),
  size: vec3("box / wedge / pyramid / plane: [width, height, depth]"),
  radius: num("sphere, cone and capsule radius; torus ring radius; cylinder radius when top = bottom"),
  radius_top: num("cylinder top radius (smaller than bottom = tapered)"),
  radius_bottom: num("cylinder bottom radius"),
  height: num("cylinder / cone height (centered on position)"),
  length: num("capsule body length without the round caps"),
  tube: num("torus tube radius"),
  segments: int("Radial segments. Low Poly: 5-10 (default 8, fewer = more faceted). Normal: 24-64.", { minimum: 3, maximum: 128 }),
  detail: int("sphere: Low Poly icosphere subdivision 0-3 (default 1); Normal: number of rings", { minimum: 0, maximum: 64 }),
  arc: num("Partial sweep in degrees for cylinder, cone, torus and lathe (e.g. 180 = half)"),
  bevel: num("Rounded edge radius (box) or bevel size (extrude) — use small values (0.05-0.3)"),
  points: arr(arr(num("coordinate"), "[x, y]", { minItems: 2, maxItems: 2 }), "extrude: closed outline [[x,y], ...] in the shape's XY plane, counter-clockwise. lathe: profile [[radius, y], ...] from bottom to top (radius 0 closes the ends)", { maxItems: 400 }),
  holes: arr(arr(arr(num("coordinate"), "[x, y]", { minItems: 2, maxItems: 2 }), "Hole outline"), "extrude: holes inside the outline (clockwise)", { maxItems: 16 }),
  depth: num("extrude thickness along Z (centered)"),
  vertices: arr(num("coordinate"), "mesh: flat list [x0, y0, z0, x1, y1, z1, ...] in the shape's local space", { maxItems: 18000 }),
  faces: arr(arr(int("vertex index"), "Polygon (3+ indices, counter-clockwise seen from outside)", { minItems: 3 }), "mesh: faces", { maxItems: 12000 }),
  jitter: num("Random vertex displacement for organic low-poly (rocks, bushes, terrain): ~0.05-0.15 × the shape size"),
  seed: int("Jitter seed (change it to vary copies)"),
  color: str('Color as hex "#RRGGBB" or a name (skin, wood, gold, steel, grass, ...)'),
  roughness: num("0 = mirror-glossy, 1 = matte (Low Poly default 0.82, Normal 0.5)", { minimum: 0, maximum: 1 }),
  metalness: num("0 = dielectric, 1 = metal (swords, armor, coins)", { minimum: 0, maximum: 1 }),
  emissive: str("Glow color (lava, neon, magic, screens)"),
  emissive_intensity: num("Glow strength (default 1.4, bloom kicks in above ~1)", { minimum: 0, maximum: 20 }),
  opacity: num("1 = opaque, lower = transparent (glass, water, ghosts)", { minimum: 0.05, maximum: 1 }),
  flat: bool("Faceted shading (default true in Low Poly, false in Normal)"),
};

/** Tool arguments (snake_case, color strings) → shape fields. */
function shapeFromArgs(a: Record<string, any>, base?: MeshShape): Partial<MeshShape> & { kind: ShapeKind } {
  const out: Record<string, unknown> = base ? (structuredClone(base) as unknown as Record<string, unknown>) : {};
  const copy: [string, string][] = [
    ["kind", "kind"], ["name", "name"], ["size", "size"], ["radius", "radius"], ["radius_top", "radiusTop"], ["radius_bottom", "radiusBottom"],
    ["height", "height"], ["length", "length"], ["tube", "tube"], ["segments", "segments"], ["detail", "detail"], ["arc", "arc"], ["bevel", "bevel"],
    ["points", "points"], ["holes", "holes"], ["depth", "depth"], ["vertices", "vertices"], ["faces", "faces"], ["jitter", "jitter"], ["seed", "seed"],
  ];
  for (const [from, to] of copy) if (a[from] !== undefined) out[to] = a[from];
  if (a.position !== undefined) out.position = parseVec3(a.position, "position");
  if (a.rotation !== undefined) out.rotation = parseVec3(a.rotation, "rotation");
  if (a.scale !== undefined) out.scale = parseVec3(a.scale, "scale");
  const mat = { ...(base?.mat ?? { color: 0xb0b0b8 }) };
  if (a.color !== undefined) mat.color = parseColor(a.color);
  if (a.roughness !== undefined) mat.roughness = a.roughness;
  if (a.metalness !== undefined) mat.metalness = a.metalness;
  if (a.emissive !== undefined) mat.emissive = a.emissive ? parseColor(a.emissive) : undefined;
  if (a.emissive_intensity !== undefined) mat.emissiveIntensity = a.emissive_intensity;
  if (a.opacity !== undefined) mat.opacity = a.opacity;
  if (a.flat !== undefined) mat.flat = a.flat;
  out.mat = mat;
  if (!out.kind) throw new Error("kind is required");
  return out as Partial<MeshShape> & { kind: ShapeKind };
}

const fmtN = (n: number) => +n.toFixed(2);
function describeShape(s: MeshShape) {
  const dims =
    s.size ? `size=[${s.size.map(fmtN).join(",")}]` :
    s.kind === "cylinder" ? `r=${fmtN(s.radiusBottom!)}→${fmtN(s.radiusTop!)} h=${fmtN(s.height!)}` :
    s.kind === "cone" ? `r=${fmtN(s.radius!)} h=${fmtN(s.height!)}` :
    s.kind === "capsule" ? `r=${fmtN(s.radius!)} len=${fmtN(s.length!)}` :
    s.kind === "torus" ? `r=${fmtN(s.radius!)} tube=${fmtN(s.tube!)}` :
    s.kind === "sphere" ? `r=${fmtN(s.radius!)}` :
    s.kind === "mesh" ? `${s.vertices!.length / 3} verts ${s.faces!.length} faces` :
    `${s.points!.length} pts${s.depth ? ` depth=${fmtN(s.depth)}` : ""}`;
  const m = s.mat;
  const mat = [toHex(m.color), m.metalness ? `metal ${m.metalness}` : "", m.roughness !== undefined ? `rough ${m.roughness}` : "", m.emissive !== undefined ? `glow ${toHex(m.emissive)}` : "", m.opacity !== undefined && m.opacity < 1 ? `opacity ${m.opacity}` : ""].filter(Boolean).join(" ");
  const rot = s.rotation.some((r) => r) ? ` rot=[${s.rotation.map(fmtN).join(",")}]` : "";
  const sc = s.scale.some((v) => v !== 1) ? ` scale=[${s.scale.map(fmtN).join(",")}]` : "";
  return `${s.id}${s.name ? ` "${s.name}"` : ""} ${s.kind} at [${s.position.map(fmtN).join(",")}] ${dims}${rot}${sc} ${mat}`;
}

/** Find shapes by id or name (or "*" for every shape of the part / project). */
function findShapes(doc: ProjectDoc, ids: string[], partRef?: unknown): { part: Part; shape: MeshShape }[] {
  const parts = partRef ? [resolvePart(doc, partRef, false)] : doc.project.parts;
  const out: { part: Part; shape: MeshShape }[] = [];
  for (const id of ids) {
    let hit = false;
    for (const part of parts)
      for (const shape of part.shapes ?? [])
        if (id === "*" || shape.id === id || (shape.name && shape.name.toLowerCase() === id.toLowerCase())) {
          if (!out.some((o) => o.shape === shape)) out.push({ part, shape });
          hit = true;
        }
    if (!hit) throw new Error(`No shape "${id}"${partRef ? ` in part "${partRef}"` : ""}. Use list_shapes to see ids.`);
  }
  return out;
}

def({
  name: "add_shapes",
  title: "Add shapes",
  category: "mesh",
  mutates: true,
  description:
    "Low Poly / Normal modes: add 1-80 mesh shapes to a part in one call (primitives, extrusions, lathes, custom meshes) with their material. Positions are world coordinates (same space as pivots). Build the whole blockout of a part in one call; returns the new shape ids. Read creatorz-mesh-toolkit for exact recipes.",
  schema: obj({ part: P_PART, shapes: arr(obj(SHAPE_PROPS, ["kind"]), "Shapes to add", { minItems: 1, maxItems: 80 }) }, ["shapes"]),
  run: (a, { doc }) => {
    const mode = modeOf(doc.project);
    const part = resolvePart(doc, a.part);
    if (part.locked) throw new Error(`Part "${part.name}" is locked`);
    const list = (a.shapes as Record<string, any>[]).map((raw, i) => {
      try {
        return normalizeShape(shapeFromArgs(raw), mode);
      } catch (e) {
        throw new Error(`shape ${i + 1} (${raw.kind}): ${e instanceof Error ? e.message : e}`);
      }
    });
    if ((part.shapes?.length ?? 0) + list.length > MAX_SHAPES_PER_PART) throw new Error(`A part holds at most ${MAX_SHAPES_PER_PART} shapes — split the asset into more parts`);
    doc.markStruct();
    part.shapes = [...(part.shapes ?? []), ...list];
    part.rev++;
    const tris = list.reduce((n, sh) => n + shapeTriangles(sh, mode), 0);
    return `Added ${list.length} shape(s) to "${part.name}" (~${tris} triangles; part now has ${part.shapes.length} shapes):\n${list.map((sh) => "  " + describeShape(sh)).join("\n")}`;
  },
  summarize: (a) => {
    const counts = new Map<string, number>();
    for (const sh of (a.shapes ?? []) as { kind: string }[]) counts.set(sh.kind, (counts.get(sh.kind) ?? 0) + 1);
    return `${a.part ? a.part + ": " : ""}${[...counts].map(([k, n]) => (n > 1 ? `${k} ×${n}` : k)).join(", ")}`;
  },
});

def({
  name: "update_shapes",
  title: "Update shapes",
  category: "mesh",
  mutates: true,
  description:
    "Low Poly / Normal modes: change shapes by id or name ('*' = every shape of `part`): set any property (dimensions, transform, color, roughness, metalness, glow, opacity, segments…), and/or move, rotate or scale them relative to their current state.",
  schema: obj(
    {
      ids: arr(str("Shape id or name, or '*'"), "Shapes to change", { minItems: 1 }),
      part: str("Restrict to this part (required with '*')"),
      set: obj(Object.fromEntries(Object.entries(SHAPE_PROPS).filter(([k]) => k !== "kind")), [], "Properties to overwrite"),
      move: vec3("Add this offset to the positions"),
      rotate: vec3("Add these degrees to the rotations"),
      scale_by: vec3("Multiply the scales"),
    },
    ["ids"],
  ),
  run: (a, { doc }) => {
    const mode = modeOf(doc.project);
    const hits = findShapes(doc, a.ids, a.part);
    doc.markStruct();
    for (const { part, shape } of hits) {
      if (part.locked) throw new Error(`Part "${part.name}" is locked`);
      const next = normalizeShape(shapeFromArgs({ ...(a.set ?? {}), kind: shape.kind }, shape), mode);
      if (a.move) next.position = next.position.map((v, i) => v + a.move[i]) as Vec3;
      if (a.rotate) next.rotation = next.rotation.map((v, i) => v + a.rotate[i]) as Vec3;
      if (a.scale_by) next.scale = next.scale.map((v, i) => v * a.scale_by[i]) as Vec3;
      Object.assign(shape, next, { id: shape.id });
      part.rev++;
    }
    return `Updated ${hits.length} shape(s):\n${hits.slice(0, 30).map((h) => "  " + describeShape(h.shape)).join("\n")}${hits.length > 30 ? "\n  …" : ""}`;
  },
  summarize: (a) => (a.ids ?? []).join(", "),
});

def({
  name: "duplicate_shapes",
  title: "Duplicate shapes",
  category: "mesh",
  mutates: true,
  description:
    "Low Poly / Normal modes: copy shapes — mirrored to the other side (mirror='x' about the asset center: eyes, ears, arms), as a linear array (count + offset: fence posts, buttons, teeth) or a radial array (count + spin around a center: petals, spokes, spikes, crown points). Copies can go to another part.",
  schema: obj(
    {
      ids: arr(str("Shape id or name, or '*'"), "Shapes to copy", { minItems: 1 }),
      part: str("Restrict to this part (required with '*')"),
      to_part: str("Put the copies in this part (created if missing). Default: same part."),
      mirror: AXIS,
      plane: num("Mirror plane coordinate (default: center of the whole asset on that axis, usually x = 0)"),
      count: int("Number of copies (default 1)", { minimum: 1, maximum: 64 }),
      offset: vec3("Translation added per copy (linear array)"),
      spin: num("Degrees added per copy around `center` (radial array)"),
      spin_axis: AXIS,
      center: vec3("Center of the radial array (default [0, 0, 0])"),
    },
    ["ids"],
  ),
  run: (a, { doc }) => {
    const hits = findShapes(doc, a.ids, a.part);
    const dest = a.to_part ? resolvePart(doc, a.to_part, true) : null;
    const count = a.mirror ? 1 : Math.max(1, a.count ?? 1);
    const ax = a.mirror ? AXIS_INDEX[a.mirror as Axis] : -1;
    const b = projectBounds(doc.project);
    const plane = typeof a.plane === "number" ? a.plane : ax >= 0 && b ? (b.min[ax] + b.max[ax] + 1) / 2 : 0;
    const spinAx = a.spin_axis ? AXIS_INDEX[a.spin_axis as Axis] : 1;
    const center: Vec3 = a.center ? parseVec3(a.center) : [0, 0, 0];
    doc.markStruct();
    const made: MeshShape[] = [];
    for (const { part, shape } of hits) {
      const target = dest ?? part;
      for (let i = 1; i <= count; i++) {
        let c: MeshShape = ax >= 0 ? mirrorShape(shape, ax, plane) : { ...structuredClone(shape), id: uid("s_") };
        if (a.offset) c.position = c.position.map((v, k) => v + a.offset[k] * i) as Vec3;
        if (a.spin) {
          const ang = (a.spin * i * Math.PI) / 180;
          const [u, w] = spinAx === 0 ? [1, 2] : spinAx === 1 ? [2, 0] : [0, 1];
          const du = c.position[u] - center[u], dw = c.position[w] - center[w];
          const p = [...c.position] as Vec3;
          p[u] = center[u] + du * Math.cos(ang) - dw * Math.sin(ang);
          p[w] = center[w] + du * Math.sin(ang) + dw * Math.cos(ang);
          c.position = p;
          c.rotation = c.rotation.map((r, k) => (k === spinAx ? r + a.spin * i : r)) as Vec3;
        }
        if (c.name && ax < 0 && count > 1) c.name = `${c.name}${i + 1}`;
        target.shapes = [...(target.shapes ?? []), c];
        made.push(c);
      }
      target.rev++;
      part.rev++;
    }
    return `Created ${made.length} copie(s)${ax >= 0 ? ` mirrored on ${a.mirror} about ${fmtN(plane)}` : ""}:\n${made.slice(0, 24).map((m) => "  " + describeShape(m)).join("\n")}${made.length > 24 ? "\n  …" : ""}`;
  },
  summarize: (a) => `${(a.ids ?? []).join(", ")}${a.mirror ? " ⇋ " + a.mirror : a.count ? " ×" + a.count : ""}`,
});

def({
  name: "delete_shapes",
  title: "Delete shapes",
  category: "mesh",
  mutates: true,
  description: "Low Poly / Normal modes: delete shapes by id or name ('*' with `part` = clear that part's shapes).",
  schema: obj({ ids: arr(str("Shape id or name, or '*'"), "Shapes to delete", { minItems: 1 }), part: str("Restrict to this part") }, ["ids"]),
  run: (a, { doc }) => {
    const hits = findShapes(doc, a.ids, a.part);
    doc.markStruct();
    const gone = new Set(hits.map((h) => h.shape));
    for (const part of new Set(hits.map((h) => h.part))) {
      if (part.locked) throw new Error(`Part "${part.name}" is locked`);
      part.shapes = (part.shapes ?? []).filter((x) => !gone.has(x));
      part.rev++;
    }
    return `Deleted ${hits.length} shape(s).`;
  },
  summarize: (a) => (a.ids ?? []).join(", "),
});

def({
  name: "list_shapes",
  title: "List shapes",
  category: "inspect",
  mutates: false,
  description: "Low Poly / Normal modes: every shape of a part (or of the asset) with id, name, kind, position, dimensions, rotation, scale and material — use the ids with update_shapes / duplicate_shapes / delete_shapes.",
  schema: obj({ part: str("Only this part (default: all parts)") }),
  run: (a, { doc }) => {
    const mode = modeOf(doc.project);
    const parts = a.part ? [resolvePart(doc, a.part, false)] : doc.project.parts;
    const L: string[] = [];
    for (const part of parts) {
      const list = part.shapes ?? [];
      const tris = list.reduce((n, sh) => n + shapeTriangles(sh, mode), 0);
      L.push(`${part.name} — ${list.length} shape(s), ~${tris} triangles, pivot [${part.pivot.map(fmtN).join(",")}]`);
      for (const sh of list.slice(0, 200)) L.push("  " + describeShape(sh));
      if (list.length > 200) L.push(`  … ${list.length - 200} more`);
    }
    return L.join("\n") || "No shapes.";
  },
});

// ============================== PARTS
def({
  name: "create_part",
  title: "Create part",
  category: "parts",
  mutates: true,
  description:
    "Create a named part (a separately animatable group of voxels, like a bone). Parts form a hierarchy: a child follows its parent's animation. Name rig parts clearly (Torso, Head, LeftArm, RightArm, LeftLeg, RightLeg, Tail, LeftWing, Sword...). The pivot is the rotation point (shoulder, hip, neck, hinge...). Voxels are always placed in WORLD coordinates regardless of the part.",
  schema: obj(
    {
      name: str("Unique part name"),
      parent: str("Parent part name (omit for a root part)"),
      pivot: { anyOf: [vec3("Pivot point [x,y,z] (continuous coords)"), str("Keyword computed from the part bounds once it has voxels: top, bottom, center, front, back, left, right, or combos like 'top_left'")] },
      activate: bool("Make it the active part (default true)"),
    },
    ["name"],
  ),
  run: (a, { doc }) => {
    const name = sanitizeName(String(a.name));
    if (doc.part(name)) throw new Error(`A part named "${name}" already exists`);
    let parentId: string | null = null;
    if (a.parent) parentId = resolvePart(doc, a.parent, false).id;
    const p = doc.addPart(name, parentId, Array.isArray(a.pivot) ? parseVec3(a.pivot) : [0, 0, 0]);
    if (a.activate !== false) doc.activePartId = p.id;
    return `Created part "${p.name}"${parentId ? ` (child of ${doc.part(parentId)?.name})` : ""} pivot=[${p.pivot.join(", ")}]. ${typeof a.pivot === "string" ? "Keyword pivots are resolved from bounds: call update_part with the keyword after adding voxels." : ""}`;
  },
  summarize: (a) => a.name,
});

def({
  name: "update_part",
  title: "Update part",
  category: "parts",
  mutates: true,
  description: "Rename, re-parent, move the pivot, show/hide or lock a part. pivot accepts [x,y,z] or a keyword derived from the part's current voxel bounds (e.g. 'top' for a hanging arm's shoulder, 'bottom' for a head's neck, 'left' for a door hinge).",
  schema: obj(
    {
      part: str("Part name"),
      name: str("New name"),
      parent: { anyOf: [str("New parent name"), { type: "null" }], description: "New parent part name, or null to make it a root part" },
      pivot: { anyOf: [vec3("[x,y,z]"), str("Keyword: top/bottom/center/front/back/left/right or combos")] },
      visible: bool("Visibility"),
      locked: bool("Locked parts are skipped by manual editing"),
      activate: bool("Make it the active part"),
    },
    ["part"],
  ),
  run: (a, { doc }) => {
    const part = resolvePart(doc, a.part, false);
    doc.markStruct();
    const changes: string[] = [];
    if (a.name) {
      const n = sanitizeName(String(a.name));
      if (doc.project.parts.some((p) => p !== part && p.name.toLowerCase() === n.toLowerCase())) throw new Error(`Name "${n}" already used`);
      part.name = n;
      changes.push(`name=${n}`);
    }
    if (a.parent !== undefined) {
      const pid = a.parent === null || a.parent === "" ? null : resolvePart(doc, a.parent, false).id;
      if (pid && wouldCreateCycle(doc.project, part.id, pid)) throw new Error("That parent would create a cycle");
      part.parentId = pid;
      changes.push(`parent=${pid ? doc.part(pid)?.name : "none"}`);
    }
    if (a.pivot !== undefined) {
      part.pivot = parsePivot(part, a.pivot);
      changes.push(`pivot=[${part.pivot.join(", ")}]`);
    }
    if (typeof a.visible === "boolean") {
      part.visible = a.visible;
      changes.push(`visible=${a.visible}`);
    }
    if (typeof a.locked === "boolean") part.locked = a.locked;
    if (a.activate) doc.activePartId = part.id;
    part.rev++;
    return `Updated "${part.name}": ${changes.join(", ") || "no change"}`;
  },
  summarize: (a) => a.part,
});

def({
  name: "delete_part",
  title: "Delete part",
  category: "parts",
  mutates: true,
  description: "Delete a part and its voxels. Children are re-attached to its parent unless deleteChildren=true.",
  schema: obj({ part: str("Part name"), deleteChildren: bool("Also delete children (default false)") }, ["part"]),
  run: (a, { doc }) => {
    const part = resolvePart(doc, a.part, false);
    doc.removePart(part, !a.deleteChildren);
    if (!doc.project.parts.length) doc.activePartId = doc.addPart("Main").id;
    return `Deleted "${part.name}".`;
  },
  summarize: (a) => a.part,
});

def({
  name: "duplicate_part",
  title: "Duplicate part",
  category: "parts",
  mutates: true,
  description:
    "Duplicate a part (voxels + pivot), optionally mirrored across a plane and/or offset. Perfect for limbs: build RightArm then duplicate_part(part='RightArm', mirror='x') → creates 'LeftArm' mirrored across the asset's center (Left/Right are swapped in names automatically).",
  schema: obj(
    {
      part: str("Source part"),
      name: str("New part name (default: Left/Right swapped or '<name>2')"),
      mirror: AXIS,
      plane: num("Mirror plane coordinate on that axis (continuous). Default: center of the REST of the asset (e.g. the torso's center when mirroring an arm), or 0 if nothing else exists."),
      offset: vec3("Translation applied after mirroring"),
      includeChildren: bool("Also duplicate the child parts (default true)"),
      parent: str("Parent of the copy (default: same parent as the source)"),
    },
    ["part"],
  ),
  run: (a, { doc }) => {
    const src = resolvePart(doc, a.part, false);
    const ax = a.mirror ? AXIS_INDEX[a.mirror as Axis] : -1;
    const P = ax >= 0 ? (typeof a.plane === "number" ? a.plane : planeExcluding(doc, new Set([src.id, ...descendantsOf(doc.project, src.id).map((d) => d.id)]), ax)) : 0;
    const off = a.offset ? parseVec3(a.offset) : ([0, 0, 0] as Vec3);
    const map = (c: Vec3, isVoxel: boolean): Vec3 => {
      const o: Vec3 = [...c] as Vec3;
      if (ax >= 0) o[ax] = isVoxel ? Math.round(2 * P - c[ax] - 1) : 2 * P - c[ax];
      return [o[0] + off[0], o[1] + off[1], o[2] + off[2]];
    };
    const list = a.includeChildren === false ? [src] : [src, ...descendantsOf(doc.project, src.id)];
    const idMap = new Map<string, string>();
    const created: string[] = [];
    const st = newStats();
    for (const s of list) {
      let name = s === src && a.name ? sanitizeName(String(a.name)) : ax >= 0 ? swapSideName(s.name) : s.name;
      if (name === s.name || doc.part(name)) name = uniqueName(doc.project, name === s.name ? s.name + "2" : name);
      const parentId = s === src ? (a.parent ? resolvePart(doc, a.parent, false).id : s.parentId) : idMap.get(s.parentId!) ?? s.parentId;
      const np = doc.addPart(name, parentId, map(s.pivot, false));
      idMap.set(s.id, np.id);
      s.grid.forEach((x, y, z, v) => {
        const [nx, ny, nz] = map([x, y, z], true);
        if (doc.setVoxel(np, nx, ny, nz, v)) st.added++;
      });
      if (s.shapes?.length) {
        np.shapes = s.shapes.map((sh) => {
          const c = ax >= 0 ? mirrorShape(sh, ax, P) : { ...structuredClone(sh), id: uid("s_") };
          c.position = c.position.map((v, k) => v + off[k]) as Vec3;
          return c;
        });
        st.added += np.shapes.length;
      }
      created.push(name);
    }
    return `Duplicated "${src.name}" → ${created.join(", ")}${ax >= 0 ? ` (mirrored on ${a.mirror} about ${P})` : ""}, ${st.added} voxels.`;
  },
  summarize: (a) => `${a.part}${a.mirror ? " ⇋ " + a.mirror : ""}`,
});

def({
  name: "reassign_voxels",
  title: "Move voxels to part",
  category: "parts",
  mutates: true,
  description:
    "Move voxels from one part to another (created if missing) inside a region and/or matching a color. Use it to split a single blockout into rig parts (e.g. move everything above y=20 into 'Head').",
  schema: obj(
    { from: str("Source part"), to: str("Destination part (auto-created as child-less root if missing)"), region: REGION, color: str("Only voxels of this color (optional)"), tolerance: num("Color tolerance 0-100 (default 0)") },
    ["from", "to"],
  ),
  run: (a, { doc }) => {
    const from = resolvePart(doc, a.from, false);
    const to = resolvePart(doc, a.to, true);
    if (from === to) throw new Error("from and to are the same part");
    const r = regionOf(a.region);
    const col = a.color ? parseColor(a.color) : null;
    const tol = (a.tolerance ?? 0) * 7.65;
    let n = 0;
    for (const [k, v] of [...from.grid.map]) {
      const [x, y, z] = unpackKey(k);
      if (!inRegion(r, x, y, z)) continue;
      if (col !== null && colorDistance(voxColor(v), col) > tol + 0.5) continue;
      doc.setVoxel(from, x, y, z, undefined);
      doc.setVoxel(to, x, y, z, v);
      n++;
    }
    return `Moved ${n} voxels from "${from.name}" to "${to.name}".`;
  },
  summarize: (a) => `${a.from} → ${a.to}`,
});

def({
  name: "merge_parts",
  title: "Merge parts",
  category: "parts",
  mutates: true,
  description: "Merge the voxels of `source` into `target` and delete `source` (its children are re-parented to target).",
  schema: obj({ source: str("Part to merge and delete"), target: str("Part that receives the voxels") }, ["source", "target"]),
  run: (a, { doc }) => {
    const src = resolvePart(doc, a.source, false);
    const dst = resolvePart(doc, a.target, false);
    if (src === dst) throw new Error("source and target are the same");
    doc.markStruct();
    let n = 0;
    src.grid.forEach((x, y, z, v) => {
      if (doc.setVoxel(dst, x, y, z, v)) n++;
    });
    if (src.shapes?.length) {
      dst.shapes = [...(dst.shapes ?? []), ...src.shapes];
      n += src.shapes.length;
      dst.rev++;
    }
    for (const c of doc.project.parts.filter((p) => p.parentId === src.id)) c.parentId = dst.id;
    doc.removePart(src, true);
    return `Merged ${n} voxels into "${dst.name}".`;
  },
});

// ============================== BUILD
def({
  name: "place_voxels",
  title: "Place voxels",
  category: "build",
  mutates: true,
  description:
    "Set (or remove/paint) individual voxels. Each entry is [x, y, z] or [x, y, z, \"#color\"] or [x, y, z, \"#color\", \"material\"]. Up to 4000 entries per call. Prefer shape tools / blueprint for anything larger than a few dozen voxels.",
  schema: obj(
    {
      voxels: arr({ type: "array", items: { anyOf: [{ type: "number" }, { type: "string" }] }, minItems: 3, maxItems: 5 }, "Voxels", { maxItems: 4000 }),
      ...BRUSH,
    },
    ["voxels"],
  ),
  run: (a, { doc }) => {
    if (!Array.isArray(a.voxels)) throw new Error("voxels must be an array");
    const mode = normMode(a.mode);
    const base = brushOf({ ...a, color: a.color ?? (mode === "remove" ? undefined : a.voxels[0]?.[3] ?? "#9aa0a6") }, mode !== "remove");
    const part = resolvePart(doc, a.part);
    const st = newStats();
    for (const e of a.voxels.slice(0, 4000)) {
      if (!Array.isArray(e) || e.length < 3) continue;
      const [x, y, z] = [Math.round(+e[0]), Math.round(+e[1]), Math.round(+e[2])];
      if (![x, y, z].every(Number.isFinite)) continue;
      const color = typeof e[3] === "string" ? parseColor(e[3]) : base.color;
      const mat = e[4] !== undefined ? matIndex(e[4]) : base.mat;
      applyCell(doc, part, x, y, z, { ...base, matGiven: base.matGiven || e[4] !== undefined }, st, packVoxel(color, mat));
    }
    return report("place_voxels", part, st);
  },
  summarize: (a) => `${Array.isArray(a.voxels) ? a.voxels.length : 0} voxels`,
});

def({
  name: "box",
  title: "Box",
  category: "build",
  mutates: true,
  description: "Fill an axis-aligned box between two inclusive corners. hollow=true keeps only the walls (thickness `wall`), `open` removes walls (e.g. ['top'] for a container). Great for blockouts, bodies, buildings, crates.",
  schema: obj(
    {
      min: vec3("First corner (inclusive)"),
      max: vec3("Opposite corner (inclusive)"),
      hollow: bool("Only the shell"),
      wall: int("Wall thickness when hollow (default 1)"),
      open: arr(en(["top", "bottom", "front", "back", "left", "right", "+x", "-x", "+y", "-y", "+z", "-z"], "face"), "Faces left open when hollow"),
      ...BRUSH,
    },
    ["min", "max"],
  ),
  run: (a, { doc }) => shapeTool(doc, "box", a, (emit) => boxShape(parseVec3(a.min, "min"), parseVec3(a.max, "max"), emit, { hollow: a.hollow, wall: a.wall, open: a.open })),
  summarize: (a) => `${JSON.stringify(a.min)}→${JSON.stringify(a.max)}`,
});

def({
  name: "sphere",
  title: "Sphere / ellipsoid",
  category: "build",
  mutates: true,
  description:
    "Sphere or ellipsoid. radius is a number or [rx, ry, rz] (in voxels; radius 3 spans 7 voxels). Center may be fractional (.5) for even diameters. hollow + thickness for shells, half='+y' for domes/hemispheres. Use for heads, bellies, eyes, rocks, bushes, slimes.",
  schema: obj(
    {
      center: vec3("Center (continuous; use x.5 to center between voxels)"),
      radius: { anyOf: [{ type: "number" }, vec3("[rx, ry, rz]")], description: "Radius or per-axis radii" },
      hollow: bool("Shell only"),
      thickness: int("Shell thickness (default 1)"),
      half: en(["+x", "-x", "+y", "-y", "+z", "-z"], "Keep only one half (dome)"),
      ...BRUSH,
    },
    ["center", "radius"],
  ),
  run: (a, { doc }) => shapeTool(doc, "sphere", a, (emit) => ellShape(parseVec3(a.center, "center"), parseVec3(a.radius, "radius"), emit, { hollow: a.hollow, thickness: a.thickness, half: a.half })),
  summarize: (a) => `r=${JSON.stringify(a.radius)} @${JSON.stringify(a.center)}`,
});

def({
  name: "cylinder",
  title: "Cylinder / cone",
  category: "build",
  mutates: true,
  description:
    "Cylinder, cone or frustum along an axis. `base` is the center of the first layer; it extends `height` layers along +axis (negative height goes along -axis). radiusTop defaults to radius (cylinder); radiusTop=0 makes a cone. Use for limbs, trunks, towers, barrels, wheels (axis x), horns (cone), pillars.",
  schema: obj(
    {
      base: vec3("Center of the first layer"),
      axis: AXIS,
      height: int("Number of layers (negative = toward -axis)"),
      radius: num("Bottom radius in voxels"),
      radiusTop: num("Top radius (default = radius; 0 = cone)"),
      hollow: bool("Tube (open ends unless capped)"),
      thickness: int("Wall thickness when hollow"),
      capped: bool("Close both ends when hollow"),
      ...BRUSH,
    },
    ["base", "axis", "height", "radius"],
  ),
  run: (a, { doc }) =>
    shapeTool(doc, "cylinder", a, (emit) =>
      cylShape(parseVec3(a.base, "base"), (a.axis ?? "y") as Axis, a.height, a.radius, a.radiusTop ?? a.radius, emit, { hollow: a.hollow, thickness: a.thickness, capped: a.capped }),
    ),
  summarize: (a) => `${a.axis} h=${a.height} r=${a.radius}${a.radiusTop !== undefined ? "→" + a.radiusTop : ""}`,
});

def({
  name: "line",
  title: "Line",
  category: "build",
  mutates: true,
  description: "Straight 3D line between two points with optional radius (0 = 1 voxel thick). Use for thin rods, staffs, antennas, edges, outlines, spikes.",
  schema: obj({ from: vec3("Start"), to: vec3("End"), radius: num("Radius (default 0)"), ...BRUSH }, ["from", "to"]),
  run: (a, { doc }) => shapeTool(doc, "line", a, (emit) => lineShape(parseVec3(a.from, "from"), parseVec3(a.to, "to"), a.radius ?? 0, emit)),
});

def({
  name: "tube",
  title: "Curved tube",
  category: "build",
  mutates: true,
  description:
    "Smooth curved tube through control points (Catmull-Rom spline) with a radius that can taper along the path (radius as number, or array of radii from start to end, e.g. [3, 1, 0]). Use for tails, tentacles, horns, snakes, vines, branches, curved blades, handles, hair strands.",
  schema: obj(
    {
      points: arr(vec3("Point"), "Control points (2+)", { minItems: 2 }),
      radius: { anyOf: [{ type: "number" }, arr({ type: "number" }, "Radii along the path")], description: "Radius or tapering radii" },
      smooth: bool("Spline smoothing (default true). false = straight segments"),
      closed: bool("Close the loop (rings, halos)"),
      ...BRUSH,
    },
    ["points"],
  ),
  run: (a, { doc }) =>
    shapeTool(doc, "tube", a, (emit) =>
      tubeShape(
        (a.points as unknown[]).map((p) => parseVec3(p, "point")),
        Array.isArray(a.radius) ? a.radius.map(Number) : [Number(a.radius ?? 1)],
        emit,
        { smooth: a.smooth, closed: a.closed },
      ),
    ),
  summarize: (a) => `${Array.isArray(a.points) ? a.points.length : 0} pts`,
});

def({
  name: "torus",
  title: "Torus / ring",
  category: "build",
  mutates: true,
  description: "Torus (ring) around an axis: rings, halos, tires, donuts, life buoys, handles.",
  schema: obj({ center: vec3("Center"), axis: AXIS, majorRadius: num("Ring radius"), minorRadius: num("Tube radius"), ...BRUSH }, ["center", "majorRadius", "minorRadius"]),
  run: (a, { doc }) => shapeTool(doc, "torus", a, (emit) => torusShape(parseVec3(a.center), (a.axis ?? "y") as Axis, a.majorRadius, a.minorRadius, emit)),
});

def({
  name: "wedge",
  title: "Wedge / ramp",
  category: "build",
  mutates: true,
  description: "Triangular prism inside a box whose top surface slopes UP toward the `toward` direction. Use for roofs (two wedges), ramps, noses, beaks, blade tips, fins.",
  schema: obj({ min: vec3("Box corner"), max: vec3("Opposite corner"), up: en(["+x", "-x", "+y", "-y", "+z", "-z"], "Height direction (default +y)"), toward: en(["+x", "-x", "+y", "-y", "+z", "-z"], "Direction where the slope is highest (default +z)"), ...BRUSH }, ["min", "max"]),
  run: (a, { doc }) => shapeTool(doc, "wedge", a, (emit) => wedgeShape(parseVec3(a.min), parseVec3(a.max), a.up ?? "+y", a.toward ?? "+z", emit)),
});

def({
  name: "pyramid",
  title: "Pyramid",
  category: "build",
  mutates: true,
  description: "Square/rectangular pyramid (stepped) growing from a base center. Use for roofs, spikes, crystals, tree tops (stack several), arrow heads.",
  schema: obj({ base: vec3("Center of the base layer"), size: num("Base width"), depth: num("Base depth (default = size)"), height: int("Layers"), up: en(["+x", "-x", "+y", "-y", "+z", "-z"], "Growth direction (default +y)"), hollow: bool("Hollow inside"), ...BRUSH }, ["base", "size", "height"]),
  run: (a, { doc }) => shapeTool(doc, "pyramid", a, (emit) => pyrShape(parseVec3(a.base), a.size, a.height, a.up ?? "+y", emit, { hollow: a.hollow, depth: a.depth })),
});

def({
  name: "blueprint",
  title: "Blueprint (ASCII layers)",
  category: "build",
  mutates: true,
  description:
    "The most precise way to build: describe the shape as stacked 2D ASCII layers with a character→color legend. plane='xz' (default): layers[0] is the bottom slice at y=origin.y and each next layer is +1 Y; in a layer, row r → z = origin.z + r (row 0 = FRONT, -Z side), column c → x = origin.x + c. plane='xy': front elevations, layers stack toward +Z (back), row 0 = TOP (y = origin.y + rows-1), column c → x = origin.x + c. plane='zy': side elevations stacking toward +X, row 0 = TOP, column c → z = origin.z + c. '.' or ' ' = skip, '~' = remove voxel. Ideal for faces, armor patterns, windows, detailed small props, pixel-perfect symmetric shapes.",
  schema: obj(
    {
      origin: vec3("World position of layer 0, row 0, column 0 (see plane mapping)"),
      plane: en(["xz", "xy", "zy"], "Layer plane (default xz = horizontal layers stacked upward)"),
      layers: arr(arr(str("Row of characters"), "Layer (array of rows)"), "Layers (array of arrays of strings)"),
      legend: LEGEND,
      part: P_PART,
      mode: P_MODE,
    },
    ["origin", "layers", "legend"],
  ),
  run: (a, { doc }) => {
    const part = resolvePart(doc, a.part);
    const legend = legendMap(a.legend);
    const origin = parseVec3(a.origin, "origin").map(Math.round) as Vec3;
    const plane = (a.plane ?? "xz") as Plane;
    const mode = normMode(a.mode);
    const st = newStats();
    if (!Array.isArray(a.layers)) throw new Error("layers must be an array of arrays of strings");
    const unknown = new Set<string>();
    a.layers.forEach((layer: unknown, li: number) => {
      const rows = Array.isArray(layer) ? (layer as string[]) : typeof layer === "string" ? (layer as string).split("\n") : [];
      rows.forEach((row, r) => {
        [...String(row)].forEach((ch, c) => {
          if (ch === "." || ch === " ") return;
          const e = legend.get(ch);
          if (!e) {
            unknown.add(ch);
            return;
          }
          const [x, y, z] = blueprintPos(plane, origin, li, r, c, rows.length);
          if (e === "remove") applyCell(doc, part, x, y, z, { mode: "remove", color: 0, mat: 0, matGiven: false, value: 0 }, st);
          else applyCell(doc, part, x, y, z, { mode, color: e.color, mat: e.mat, matGiven: true, value: packVoxel(e.color, e.mat) }, st);
        });
      });
    });
    return report("blueprint", part, st, unknown.size ? `Unknown legend chars ignored: ${[...unknown].join(" ")}` : "");
  },
  summarize: (a) => `${Array.isArray(a.layers) ? a.layers.length : 0} layers (${a.plane ?? "xz"})`,
});

def({
  name: "pixel_art",
  title: "Pixel art extrude",
  category: "build",
  mutates: true,
  description:
    "Draw a 2D sprite (rows of characters + legend) and extrude it `depth` voxels. plane='xy' (default): row 0 is the TOP row at y = origin.y + rows-1, column c → x = origin.x + c, extruded toward +Z from origin.z. plane='zy': column c → z, extruded toward +X. plane='xz': flat on the ground (row r → z), extruded upward. Because the front faces -Z, an xy sprite seen from the front appears mirrored — set flipH=true for text/asymmetric art meant to read from the front. Great for swords, signs, flat items, leaves, flames, logos.",
  schema: obj(
    {
      origin: vec3("Origin (see mapping)"),
      rows: arr(str("Row"), "Sprite rows, top first"),
      legend: LEGEND,
      plane: en(["xy", "zy", "xz"], "Sprite plane (default xy)"),
      depth: int("Extrusion thickness (default 1)", { minimum: 1, maximum: 64 }),
      flipH: bool("Mirror columns horizontally"),
      part: P_PART,
      mode: P_MODE,
    },
    ["origin", "rows", "legend"],
  ),
  run: (a, { doc }) => {
    const part = resolvePart(doc, a.part);
    const legend = legendMap(a.legend);
    const origin = parseVec3(a.origin).map(Math.round) as Vec3;
    const plane = (a.plane ?? "xy") as Plane;
    const rows: string[] = (a.rows ?? []).map(String);
    const width = Math.max(0, ...rows.map((r) => r.length));
    const depth = Math.max(1, Math.min(64, a.depth ?? 1));
    const mode = normMode(a.mode);
    const st = newStats();
    for (let d = 0; d < depth; d++)
      rows.forEach((row, r) =>
        [...row].forEach((ch, c0) => {
          if (ch === "." || ch === " ") return;
          const e = legend.get(ch);
          if (!e) return;
          const c = a.flipH ? width - 1 - c0 : c0;
          const [x, y, z] = blueprintPos(plane, origin, d, r, c, rows.length);
          if (e === "remove") applyCell(doc, part, x, y, z, { mode: "remove", color: 0, mat: 0, matGiven: false, value: 0 }, st);
          else applyCell(doc, part, x, y, z, { mode, color: e.color, mat: e.mat, matGiven: true, value: packVoxel(e.color, e.mat) }, st);
        }),
      );
    return report("pixel_art", part, st);
  },
  summarize: (a) => `${Array.isArray(a.rows) ? a.rows.length : 0} rows × depth ${a.depth ?? 1}`,
});

// ============================== PAINT
const SIDES = ["front", "back", "left", "right", "top", "bottom"] as const;
def({
  name: "paint_surface",
  title: "Paint on surface",
  category: "paint",
  mutates: true,
  description:
    "Project a 2D pattern onto the outer surface of a part as seen from one side — the best way to add faces (eyes, mouth), logos, belts, scales, windows, cracks, stripes. Rows are read exactly as a viewer looking at that side sees them (row 0 = top). Horizontal axis: front/back/top/bottom → X, left/right → Z; vertical axis: y for front/back/left/right, z for top/bottom. `centerU` is the continuous horizontal coordinate of the pattern's center (e.g. 0 for a head centered on x=0, default = part center) and `topV` is the voxel coordinate of row 0 (e.g. the y of the eye row). mode: paint (recolor surface voxels), emboss (add a voxel on top of the surface), engrave (dig into the surface). Note the asset's RIGHT side is +X and appears on the LEFT of a front view.",
  schema: obj(
    {
      part: str("Part to paint (must exist)"),
      side: en(SIDES, "Side viewed from (front = -Z)"),
      rows: arr(str("Row"), "Pattern rows, top first"),
      legend: LEGEND,
      topV: int("Voxel coordinate of the first row on the vertical axis"),
      centerU: num("Horizontal center (continuous). Default: part bounds center"),
      mode: en(["paint", "emboss", "engrave"], "Default paint"),
      depth: int("Layers to paint/engrave inward (default 1)", { minimum: 1, maximum: 8 }),
    },
    ["part", "side", "rows", "legend", "topV"],
  ),
  run: (a, { doc }) => {
    const part = resolvePart(doc, a.part, false);
    const b = part.grid.bounds();
    if (!b) throw new Error(`Part "${part.name}" is empty`);
    const legend = legendMap(a.legend);
    const side = a.side as (typeof SIDES)[number];
    const cfg: Record<string, { u: number; uflip: number; v: number; vdir: number; ray: number; rayDir: number }> = {
      front: { u: 0, uflip: -1, v: 1, vdir: -1, ray: 2, rayDir: 1 },
      back: { u: 0, uflip: 1, v: 1, vdir: -1, ray: 2, rayDir: -1 },
      right: { u: 2, uflip: -1, v: 1, vdir: -1, ray: 0, rayDir: -1 },
      left: { u: 2, uflip: 1, v: 1, vdir: -1, ray: 0, rayDir: 1 },
      top: { u: 0, uflip: -1, v: 2, vdir: -1, ray: 1, rayDir: -1 },
      bottom: { u: 0, uflip: -1, v: 2, vdir: 1, ray: 1, rayDir: 1 },
    };
    const c = cfg[side];
    if (!c) throw new Error("side must be one of " + SIDES.join(", "));
    const rows: string[] = (a.rows ?? []).map(String);
    const cols = Math.max(0, ...rows.map((r) => r.length));
    const centerU = typeof a.centerU === "number" ? a.centerU : (b.min[c.u] + b.max[c.u] + 1) / 2;
    const mode = a.mode ?? "paint";
    const depth = Math.max(1, Math.min(8, a.depth ?? 1));
    const st = newStats();
    let missed = 0;
    rows.forEach((row, r) => {
      [...row].forEach((ch, col) => {
        if (ch === "." || ch === " ") return;
        const e = legend.get(ch);
        if (!e) return;
        const uc = centerU + c.uflip * (col - (cols - 1) / 2);
        const uIdx = Math.round(uc - 0.5);
        const vIdx = a.topV + c.vdir * r;
        const start = c.rayDir > 0 ? b.min[c.ray] : b.max[c.ray];
        const end = c.rayDir > 0 ? b.max[c.ray] : b.min[c.ray];
        let hit: number | null = null;
        for (let t = start; c.rayDir > 0 ? t <= end : t >= end; t += c.rayDir) {
          const p = [0, 0, 0];
          p[c.u] = uIdx;
          p[c.v] = vIdx;
          p[c.ray] = t;
          if (part.grid.has(p[0], p[1], p[2])) {
            hit = t;
            break;
          }
        }
        if (hit === null) {
          missed++;
          return;
        }
        const at = (t: number) => {
          const p = [0, 0, 0];
          p[c.u] = uIdx;
          p[c.v] = vIdx;
          p[c.ray] = t;
          return p as Vec3;
        };
        if (mode === "emboss" && e !== "remove") {
          const p = at(hit - c.rayDir);
          applyCell(doc, part, p[0], p[1], p[2], { mode: "add", color: e.color, mat: e.mat, matGiven: true, value: packVoxel(e.color, e.mat) }, st);
          return;
        }
        for (let d = 0; d < depth; d++) {
          const p = at(hit + d * c.rayDir);
          if (mode === "engrave" || e === "remove") applyCell(doc, part, p[0], p[1], p[2], { mode: "remove", color: 0, mat: 0, matGiven: false, value: 0 }, st);
          else applyCell(doc, part, p[0], p[1], p[2], { mode: "paint", color: e.color, mat: e.mat, matGiven: true, value: packVoxel(e.color, e.mat) }, st);
        }
      });
    });
    return report("paint_surface", part, st, missed ? `${missed} pattern pixels hit no surface (outside the part).` : "");
  },
  summarize: (a) => `${a.part} ${a.side}`,
});

def({
  name: "recolor",
  title: "Recolor",
  category: "paint",
  mutates: true,
  description: "Replace colors: every voxel matching `from` (within tolerance) — or every voxel if `from` is omitted — becomes `to`, optionally within a region and/or changing material. part='*' targets all parts.",
  schema: obj(
    { part: str("Part name or '*' for all"), from: str("Color to replace (optional)"), to: str("New color"), tolerance: num("0-100 (default 6)"), region: REGION, material: P_MAT },
    ["to"],
  ),
  run: (a, { doc }) => {
    const parts = partsArg(doc, a.part ?? "*");
    const from = a.from !== undefined ? parseColor(a.from) : null;
    const to = parseColor(a.to);
    const mat = a.material !== undefined ? matIndex(a.material) : null;
    const tol = (a.tolerance ?? 6) * 7.65;
    const r = regionOf(a.region);
    let n = 0;
    for (const part of parts)
      for (const [k, v] of [...part.grid.map]) {
        const [x, y, z] = unpackKey(k);
        if (!inRegion(r, x, y, z)) continue;
        if (from !== null && colorDistance(voxColor(v), from) > tol + 0.5) continue;
        if (doc.setVoxel(part, x, y, z, packVoxel(to, mat ?? voxMat(v)))) n++;
      }
    return `Recolored ${n} voxels to ${toHex(to)}.`;
  },
  summarize: (a) => `${a.from ?? "*"} → ${a.to}`,
});

def({
  name: "gradient",
  title: "Gradient",
  category: "paint",
  mutates: true,
  description: "Paint existing voxels with a color gradient along an axis (from → to), optionally only voxels of a given color and with ordered dithering for a pixel-art look. Great for sky-to-ground fades, fire, slimes, crystals, sunset hair, fur.",
  schema: obj(
    {
      part: str("Part name or '*'"),
      axis: AXIS,
      from: str("Color at the start"),
      to: str("Color at the end"),
      start: num("Axis coordinate where the gradient starts (default min)"),
      end: num("Axis coordinate where it ends (default max)"),
      onlyColor: str("Only recolor voxels of this color"),
      dither: bool("Ordered dithering (stepped pixel-art look)"),
      steps: int("Quantize into N bands (optional)"),
      region: REGION,
    },
    ["axis", "from", "to"],
  ),
  run: (a, { doc }) => {
    const parts = partsArg(doc, a.part ?? doc.activePart?.name);
    const ax = AXIS_INDEX[a.axis as Axis];
    const c0 = parseColor(a.from),
      c1 = parseColor(a.to);
    const only = a.onlyColor ? parseColor(a.onlyColor) : null;
    const r = regionOf(a.region);
    let lo = Infinity,
      hi = -Infinity;
    for (const p of parts) {
      const b = p.grid.bounds();
      if (b) {
        lo = Math.min(lo, b.min[ax]);
        hi = Math.max(hi, b.max[ax]);
      }
    }
    const s = typeof a.start === "number" ? a.start : lo;
    const e = typeof a.end === "number" ? a.end : hi;
    const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
    let n = 0;
    for (const part of parts)
      for (const [k, v] of [...part.grid.map]) {
        const [x, y, z] = unpackKey(k);
        if (!inRegion(r, x, y, z)) continue;
        if (only !== null && colorDistance(voxColor(v), only) > 8) continue;
        const pos = [x, y, z][ax];
        let t = e === s ? 0 : (pos - s) / (e - s);
        t = Math.max(0, Math.min(1, t));
        if (a.steps && a.steps > 1) t = Math.round(t * (a.steps - 1)) / (a.steps - 1);
        if (a.dither) {
          const others = [x, y, z].filter((_, i) => i !== ax);
          const th = (bayer[(((others[0] % 4) + 4) % 4) * 4 + (((others[1] % 4) + 4) % 4)] + 0.5) / 16;
          const bands = a.steps && a.steps > 1 ? a.steps - 1 : 4;
          const f = t * bands;
          t = (Math.floor(f) + (f - Math.floor(f) > th ? 1 : 0)) / bands;
        }
        if (doc.setVoxel(part, x, y, z, packVoxel(mix(c0, c1, t), voxMat(v)))) n++;
      }
    return `Gradient applied to ${n} voxels.`;
  },
  summarize: (a) => `${a.axis}: ${a.from} → ${a.to}`,
});

def({
  name: "noise_texture",
  title: "Noise texture",
  category: "paint",
  mutates: true,
  description:
    "Texture existing voxels: organic color variation (the classic hand-painted voxel look) or a structured procedural pattern. Either jitter lightness by `amount` (0.04 subtle … 0.25 strong) or pick from `colors` (weighted by order). Patterns: brick, wood, marble, camo, rust, scales, stripes, checker, gradient. `scale` controls the feature size. Use on grass, stone, wood, fur, skin, metal wear, dirt, fabric.",
  schema: obj(
    {
      part: str("Part name or '*'"),
      pattern: en(["noise", "brick", "wood", "marble", "camo", "rust", "scales", "stripes", "checker", "gradient"], "Pattern to apply (default noise). brick = staggered courses with mortar, wood = stretched grain with rings, marble = veins, camo = 3-tone blotches, rust = patchy wear, scales = offset rows, stripes = vertical bands, checker = alternated cells, gradient = vertical light-to-dark ramp."),
      amount: num("Contrast of the pattern 0-0.5 (default 0.1; 0.18-0.28 reads well for brick, scales and checker)"),
      colors: arr(str("Color"), "Optional palette to pick from instead of lightness jitter"),
      scale: num("Feature size in voxels (default 1 = per-voxel; 2-4 for brick courses and wood grain)"),
      seed: int("Random seed"),
      onlyColor: str("Only affect voxels of this color"),
      region: REGION,
    },
  ),
  run: (a, { doc }) => {
    const parts = partsArg(doc, a.part ?? doc.activePart?.name);
    const amount = Math.max(0, Math.min(0.5, a.amount ?? 0.1));
    const pal = Array.isArray(a.colors) && a.colors.length ? a.colors.map((c: unknown) => parseColor(c)) : null;
    const scale = Math.max(1, a.scale ?? 1);
    const seed = a.seed ?? Math.floor(Math.random() * 10000);
    const only = a.onlyColor ? parseColor(a.onlyColor) : null;
    const r = regionOf(a.region);
    const pattern = String(a.pattern ?? "noise") as Pattern;
    let n = 0;
    for (const part of parts) {
      const pb = partBounds(part);
      for (const [k, v] of [...part.grid.map]) {
        const [x, y, z] = unpackKey(k);
        if (!inRegion(r, x, y, z)) continue;
        if (only !== null && colorDistance(voxColor(v), only) > 8) continue;
        const nz = patternValue(pattern, x, y, z, scale, seed, pb ? (y - pb.min[1]) / Math.max(1, pb.max[1] - pb.min[1] + 1) : 0.5);
        let c: number;
        if (pal) c = pal[Math.min(pal.length - 1, Math.floor(nz * pal.length))];
        else c = shade(voxColor(v), (nz - 0.5) * 2 * amount);
        if (doc.setVoxel(part, x, y, z, packVoxel(c, voxMat(v)))) n++;
      }
    }
    return `${pattern === "noise" ? "Noise" : pattern} applied to ${n} voxels (seed ${seed}).`;
  },
  summarize: (a) => (a.pattern && a.pattern !== "noise" ? `${a.pattern}` : a.colors ? `${a.colors.length} colors` : `amount ${a.amount ?? 0.1}`),
});

def({
  name: "auto_shade",
  title: "Auto shade",
  category: "paint",
  mutates: true,
  description:
    "Bake stylized lighting into voxel colors for depth and readability (Roblox-style hand shading): top_light (lighter top faces, darker undersides), edges (highlight convex edges/rims), cavity (darken creases and inner corners), all (combination). Apply once near the end on organic or detailed parts; strength 0.1-0.3.",
  schema: obj({ part: str("Part name or '*'"), style: en(["top_light", "edges", "cavity", "all"], "Shading style (default all)"), strength: num("0.05-0.5 (default 0.18)") }),
  run: (a, { doc }) => {
    const parts = partsArg(doc, a.part ?? "*");
    const style = a.style ?? "all";
    const k = Math.max(0.02, Math.min(0.6, a.strength ?? 0.18));
    let n = 0;
    for (const part of parts) {
      const g = part.grid;
      const updates: [number, number, number, number][] = [];
      g.forEach((x, y, z, v) => {
        const up = !g.has(x, y + 1, z);
        const down = !g.has(x, y - 1, z);
        let exposed = 0;
        for (const [dx, dy, dz] of NEIGHBORS6) if (!g.has(x + dx, y + dy, z + dz)) exposed++;
        if (!exposed) return;
        let amt = 0;
        if (style === "top_light" || style === "all") {
          if (up) amt += k * 0.6;
          if (down && !up) amt -= k * 0.7;
        }
        if (style === "edges" || style === "all") if (exposed >= 3) amt += k * 0.35;
        if (style === "cavity" || style === "all") {
          let occ = 0;
          for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) if ((dx || dy || dz) && g.has(x + dx, y + dy, z + dz)) occ++;
          if (occ >= 19) amt -= k * 0.5 * ((occ - 18) / 8);
        }
        if (Math.abs(amt) < 0.01) return;
        updates.push([x, y, z, packVoxel(shade(voxColor(v), Math.max(-0.6, Math.min(0.6, amt))), voxMat(v))]);
      });
      for (const [x, y, z, v] of updates) if (doc.setVoxel(part, x, y, z, v)) n++;
    }
    return `Shaded ${n} surface voxels (${style}).`;
  },
  summarize: (a) => `${a.style ?? "all"} ${a.strength ?? 0.18}`,
});

// ============================== MODIFY
def({
  name: "mirror",
  title: "Mirror",
  category: "modify",
  mutates: true,
  description:
    "Mirror voxels of a part across a plane for perfect symmetry. direction='positive_to_negative' (default) copies the +side onto the -side (clearing the -side first), 'negative_to_positive' the opposite, 'flip' mirrors the whole part. plane is continuous: default = the part's bounds center; use 0 for an asset centered on x=0 with even width, 0.5 when centered on voxel column 0.",
  schema: obj(
    {
      part: str("Part name or '*' for all parts"),
      axis: AXIS,
      plane: num("Mirror plane coordinate (continuous)"),
      direction: en(["positive_to_negative", "negative_to_positive", "flip"], "Default positive_to_negative"),
      keepTarget: bool("Do not clear the destination side before copying"),
    },
  ),
  run: (a, { doc }) => {
    const ax = AXIS_INDEX[(a.axis ?? "x") as Axis];
    const parts = partsArg(doc, a.part ?? doc.activePart?.name);
    const dir = a.direction ?? "positive_to_negative";
    const out: string[] = [];
    for (const part of parts) {
      const P = typeof a.plane === "number" ? a.plane : parts.length > 1 ? autoPlane(null, doc, ax) : autoPlane(part, doc, ax);
      const entries = [...part.grid.map].map(([k, v]) => [unpackKey(k), v] as const);
      const st = newStats();
      if (dir === "flip") {
        for (const [c] of entries) doc.setVoxel(part, c[0], c[1], c[2], undefined);
        for (const [c, v] of entries) {
          const m = [...c] as Vec3;
          m[ax] = Math.round(2 * P - c[ax] - 1);
          if (doc.setVoxel(part, m[0], m[1], m[2], v)) st.added++;
        }
      } else {
        const srcPositive = dir === "positive_to_negative";
        const isSrc = (c: Vec3) => (srcPositive ? c[ax] + 0.5 > P : c[ax] + 0.5 < P);
        const isDst = (c: Vec3) => (srcPositive ? c[ax] + 0.5 < P : c[ax] + 0.5 > P);
        if (!a.keepTarget) for (const [c] of entries) if (isDst(c as Vec3) && doc.setVoxel(part, c[0], c[1], c[2], undefined)) st.removed++;
        for (const [c, v] of entries) {
          if (!isSrc(c as Vec3)) continue;
          const m = [...c] as Vec3;
          m[ax] = Math.round(2 * P - c[ax] - 1);
          if (doc.setVoxel(part, m[0], m[1], m[2], v)) st.added++;
        }
      }
      out.push(`${part.name}: plane ${a.axis ?? "x"}=${P}, +${st.added}/-${st.removed}`);
    }
    return `Mirrored (${dir}). ${out.join("; ")}`;
  },
  summarize: (a) => `${a.part ?? "active"} ${a.axis ?? "x"}`,
});

def({
  name: "transform_voxels",
  title: "Move / rotate voxels",
  category: "modify",
  mutates: true,
  description: "Translate, rotate (90° steps) or flip the voxels of a part (optionally only inside a region). movePivot=true moves the pivot with a translation. Use to reposition parts, rotate a sword, turn a prop, nudge an eye.",
  schema: obj(
    {
      part: str("Part name"),
      region: REGION,
      translate: vec3("[dx, dy, dz] in voxels"),
      rotate: obj({ axis: AXIS, turns: int("Quarter turns (1 = +90° right-hand rule, -1 or 3 = -90°)"), center: vec3("Rotation center (continuous; default selection center)") }, ["axis", "turns"]),
      flip: AXIS,
      movePivot: bool("Translate the pivot too (default true when the whole part moves)"),
    },
    ["part"],
  ),
  run: (a, { doc }) => {
    const part = resolvePart(doc, a.part, false);
    const r = regionOf(a.region);
    const sel = [...part.grid.map].map(([k, v]) => [unpackKey(k), v] as const).filter(([c]) => inRegion(r, c[0], c[1], c[2]));
    if (!sel.length) return "Nothing selected.";
    let lo: Vec3 = [Infinity, Infinity, Infinity],
      hi: Vec3 = [-Infinity, -Infinity, -Infinity];
    for (const [c] of sel) for (let i = 0; i < 3; i++) {
      lo[i] = Math.min(lo[i], c[i]);
      hi[i] = Math.max(hi[i], c[i]);
    }
    const center: Vec3 = a.rotate?.center ? parseVec3(a.rotate.center) : [(lo[0] + hi[0] + 1) / 2, (lo[1] + hi[1] + 1) / 2, (lo[2] + hi[2] + 1) / 2];
    const t: Vec3 = a.translate ? parseVec3(a.translate).map(Math.round) as Vec3 : [0, 0, 0];
    const turns = a.rotate ? (((Math.round(a.rotate.turns) % 4) + 4) % 4) : 0;
    const rax = a.rotate ? AXIS_INDEX[a.rotate.axis as Axis] : -1;
    const fax = a.flip ? AXIS_INDEX[a.flip as Axis] : -1;
    const fc = fax >= 0 ? (lo[fax] + hi[fax] + 1) / 2 : 0;
    const mapC = (c: Vec3): Vec3 => {
      // work with voxel centers
      let p = [c[0] + 0.5, c[1] + 0.5, c[2] + 0.5];
      if (fax >= 0) p[fax] = 2 * fc - p[fax];
      if (turns && rax >= 0) {
        const u = (rax + 1) % 3,
          v = (rax + 2) % 3;
        for (let i = 0; i < turns; i++) {
          const du = p[u] - center[u],
            dv = p[v] - center[v];
          p[u] = center[u] - dv;
          p[v] = center[v] + du;
        }
      }
      return [Math.round(p[0] - 0.5) + t[0], Math.round(p[1] - 0.5) + t[1], Math.round(p[2] - 0.5) + t[2]];
    };
    for (const [c] of sel) doc.setVoxel(part, c[0], c[1], c[2], undefined);
    let n = 0;
    for (const [c, v] of sel) {
      const m = mapC(c as Vec3);
      if (inLimit(m[0], m[1], m[2]) && doc.setVoxel(part, m[0], m[1], m[2], v)) n++;
    }
    const whole = sel.length === part.grid.size || !r;
    if ((a.movePivot ?? whole) && (t[0] || t[1] || t[2])) {
      doc.markStruct();
      part.pivot = [part.pivot[0] + t[0], part.pivot[1] + t[1], part.pivot[2] + t[2]];
    }
    return `Transformed ${n} voxels of "${part.name}" → ${fmtBounds(part.grid.bounds())}.`;
  },
  summarize: (a) => a.part,
});

def({
  name: "scale_voxels",
  title: "Scale part",
  category: "modify",
  mutates: true,
  description: "Rescale a part by an integer factor (2, 3, 4 → each voxel becomes a block) or downsample by 0.5. The bottom-center stays in place. Pivot scales too. Useful to upscale a small blockout before adding detail.",
  schema: obj({ part: str("Part name or '*'"), factor: num("Scale factor: 0.5, 2, 3 or 4") }, ["part", "factor"]),
  run: (a, { doc }) => {
    const parts = partsArg(doc, a.part);
    const f = Number(a.factor);
    if (![0.5, 2, 3, 4].includes(f)) throw new Error("factor must be 0.5, 2, 3 or 4");
    const all = parts.length > 1 ? projectBounds(doc.project) : null;
    doc.markStruct();
    let n = 0;
    for (const part of parts) {
      const b = all ?? part.grid.bounds();
      if (!b) continue;
      const ox = (b.min[0] + b.max[0] + 1) / 2,
        oy = b.min[1],
        oz = (b.min[2] + b.max[2] + 1) / 2;
      const entries = [...part.grid.map].map(([k, v]) => [unpackKey(k), v] as const);
      for (const [c] of entries) doc.setVoxel(part, c[0], c[1], c[2], undefined);
      if (f === 0.5) {
        const seen = new Set<number>();
        for (const [c, v] of entries) {
          const nx = Math.floor((c[0] - ox) / 2 + ox),
            ny = Math.floor((c[1] - oy) / 2 + oy),
            nz = Math.floor((c[2] - oz) / 2 + oz);
          const k = packKey(nx, ny, nz);
          if (seen.has(k)) continue;
          seen.add(k);
          doc.setVoxel(part, nx, ny, nz, v);
          n++;
        }
      } else {
        for (const [c, v] of entries) {
          const bx = Math.round((c[0] - ox) * f + ox),
            by = Math.round((c[1] - oy) * f + oy),
            bz = Math.round((c[2] - oz) * f + oz);
          for (let dx = 0; dx < f; dx++) for (let dy = 0; dy < f; dy++) for (let dz = 0; dz < f; dz++) if (doc.setVoxel(part, bx + dx, by + dy, bz + dz, v)) n++;
        }
      }
      part.pivot = [(part.pivot[0] - ox) * f + ox, (part.pivot[1] - oy) * f + oy, (part.pivot[2] - oz) * f + oz];
    }
    return `Scaled ${parts.map((p) => p.name).join(", ")} by ${f} (${n} voxels written).`;
  },
});

def({
  name: "clone_region",
  title: "Clone region",
  category: "modify",
  mutates: true,
  description: "Copy voxels from a region of a part to an offset position (same or another part), optionally mirrored or rotated. Use for repeating details: windows, rivets, teeth, fence posts, spikes along a back.",
  schema: obj(
    {
      from: str("Source part"),
      region: REGION,
      to: str("Destination part (default same)"),
      offset: vec3("Translation"),
      mirror: AXIS,
      rotate: obj({ axis: AXIS, turns: int("Quarter turns") }, ["axis", "turns"]),
      repeat: int("Repeat the offset N times (default 1)", { minimum: 1, maximum: 64 }),
    },
    ["from", "offset"],
  ),
  run: (a, { doc }) => {
    const src = resolvePart(doc, a.from, false);
    const dst = a.to ? resolvePart(doc, a.to, true) : src;
    const r = regionOf(a.region);
    const sel = [...src.grid.map].map(([k, v]) => [unpackKey(k), v] as const).filter(([c]) => inRegion(r, c[0], c[1], c[2]));
    if (!sel.length) return "Nothing to clone.";
    const off = parseVec3(a.offset).map(Math.round) as Vec3;
    let lo: Vec3 = [Infinity, Infinity, Infinity],
      hi: Vec3 = [-Infinity, -Infinity, -Infinity];
    for (const [c] of sel) for (let i = 0; i < 3; i++) {
      lo[i] = Math.min(lo[i], c[i]);
      hi[i] = Math.max(hi[i], c[i]);
    }
    const ctr = [(lo[0] + hi[0] + 1) / 2, (lo[1] + hi[1] + 1) / 2, (lo[2] + hi[2] + 1) / 2];
    const max = a.mirror ? AXIS_INDEX[a.mirror as Axis] : -1;
    const rax = a.rotate ? AXIS_INDEX[a.rotate.axis as Axis] : -1;
    const turns = a.rotate ? (((Math.round(a.rotate.turns) % 4) + 4) % 4) : 0;
    const st = newStats();
    const reps = Math.max(1, Math.min(64, a.repeat ?? 1));
    for (let rep = 1; rep <= reps; rep++)
      for (const [c, v] of sel) {
        const p = [c[0] + 0.5, c[1] + 0.5, c[2] + 0.5];
        if (max >= 0) p[max] = 2 * ctr[max] - p[max];
        if (rax >= 0) {
          const u = (rax + 1) % 3,
            w = (rax + 2) % 3;
          for (let i = 0; i < turns; i++) {
            const du = p[u] - ctr[u],
              dv = p[w] - ctr[w];
            p[u] = ctr[u] - dv;
            p[w] = ctr[w] + du;
          }
        }
        const x = Math.round(p[0] - 0.5) + off[0] * rep,
          y = Math.round(p[1] - 0.5) + off[1] * rep,
          z = Math.round(p[2] - 0.5) + off[2] * rep;
        applyCell(doc, dst, x, y, z, { mode: "add", color: 0, mat: 0, matGiven: true, value: v }, st, v);
      }
    return report("clone_region", dst, st);
  },
  summarize: (a) => `${a.from} +${JSON.stringify(a.offset)}${a.repeat ? " ×" + a.repeat : ""}`,
});

def({
  name: "hollow",
  title: "Hollow out",
  category: "modify",
  mutates: true,
  description: "Remove hidden interior voxels, keeping a shell of `thickness`. Reduces voxel count and Roblox part count without changing the look (do NOT use on glass/transparent parts or before cutting openings).",
  schema: obj({ part: str("Part name or '*'"), thickness: int("Shell thickness (default 1)", { minimum: 1, maximum: 8 }) }),
  run: (a, { doc }) => {
    const parts = partsArg(doc, a.part ?? doc.activePart?.name);
    const t = Math.max(1, Math.min(8, a.thickness ?? 1));
    let removed = 0;
    for (const part of parts) {
      const g = part.grid;
      const dist = new Map<number, number>();
      let frontier: number[] = [];
      g.forEach((x, y, z, _v, k) => {
        for (const [dx, dy, dz] of NEIGHBORS6)
          if (!g.has(x + dx, y + dy, z + dz)) {
            dist.set(k, 1);
            frontier.push(k);
            break;
          }
      });
      for (let d = 2; d <= t && frontier.length; d++) {
        const next: number[] = [];
        for (const k of frontier) {
          const [x, y, z] = unpackKey(k);
          for (const [dx, dy, dz] of NEIGHBORS6) {
            const nk = packKey(x + dx, y + dy, z + dz);
            if (g.map.has(nk) && !dist.has(nk)) {
              dist.set(nk, d);
              next.push(nk);
            }
          }
        }
        frontier = next;
      }
      for (const k of [...g.map.keys()])
        if (!dist.has(k)) {
          const [x, y, z] = unpackKey(k);
          if (doc.setVoxel(part, x, y, z, undefined)) removed++;
        }
    }
    return `Hollowed: removed ${removed} interior voxels.`;
  },
});

def({
  name: "remove_floating",
  title: "Remove floating bits",
  category: "modify",
  mutates: true,
  description: "Delete small disconnected voxel islands (6-connectivity) smaller than minSize in a part. The largest island is always kept. Clean-up step after carving or noisy generation.",
  schema: obj({ part: str("Part name or '*'"), minSize: int("Islands smaller than this are removed (default 4)") }),
  run: (a, { doc }) => {
    const parts = partsArg(doc, a.part ?? "*");
    const min = Math.max(1, a.minSize ?? 4);
    let removed = 0,
      islands = 0;
    for (const part of parts) {
      const seen = new Set<number>();
      const comps: number[][] = [];
      for (const k of part.grid.map.keys()) {
        if (seen.has(k)) continue;
        const comp: number[] = [];
        const stack = [k];
        seen.add(k);
        while (stack.length) {
          const c = stack.pop()!;
          comp.push(c);
          const [x, y, z] = unpackKey(c);
          for (const [dx, dy, dz] of NEIGHBORS6) {
            const nk = packKey(x + dx, y + dy, z + dz);
            if (part.grid.map.has(nk) && !seen.has(nk)) {
              seen.add(nk);
              stack.push(nk);
            }
          }
        }
        comps.push(comp);
      }
      comps.sort((p, q) => q.length - p.length);
      for (const comp of comps.slice(1))
        if (comp.length < min) {
          islands++;
          for (const k of comp) {
            const [x, y, z] = unpackKey(k);
            if (doc.setVoxel(part, x, y, z, undefined)) removed++;
          }
        }
    }
    return `Removed ${islands} floating island(s), ${removed} voxels.`;
  },
});

def({
  name: "clear_part",
  title: "Clear part",
  category: "modify",
  mutates: true,
  description: "Remove all voxels and shapes of a part (keeps the part, pivot and animations).",
  schema: obj({ part: str("Part name") }, ["part"]),
  run: (a, { doc }) => {
    const part = resolvePart(doc, a.part, false);
    let n = 0;
    for (const k of [...part.grid.map.keys()]) {
      const [x, y, z] = unpackKey(k);
      if (doc.setVoxel(part, x, y, z, undefined)) n++;
    }
    const shapes = part.shapes?.length ?? 0;
    if (shapes) {
      doc.markStruct();
      part.shapes = [];
      part.rev++;
    }
    return `Cleared ${n} voxels${shapes ? ` and ${shapes} shapes` : ""} from "${part.name}".`;
  },
});

// ============================== ANIMATION
const PRIORITIES: AnimPriority[] = ["idle", "movement", "action", "core"];

function getOrCreateClip(doc: ProjectDoc, name: string, create = true): AnimationClip {
  const c = doc.clip(name);
  if (c) return c;
  if (!create) throw new Error(`Animation "${name}" not found. Existing: ${doc.project.animations.map((a) => a.name).join(", ") || "none"}`);
  doc.markStruct();
  const clip: AnimationClip = { id: uid("a_"), name: String(name).slice(0, 48), duration: 1, loop: true, priority: "action", tracks: {} };
  doc.project.animations.push(clip);
  return clip;
}

def({
  name: "create_animation",
  title: "Create animation",
  category: "animate",
  mutates: true,
  description: "Create (or update) an animation clip. Typical: Idle 2-3s loop priority idle, Walk 0.8-1.1s loop movement, Run 0.5-0.7s loop movement, Attack 0.5-1s once action, Jump ~1s once action.",
  schema: obj(
    { name: str("Clip name (e.g. Idle, Walk, Attack)"), duration: num("Seconds"), loop: bool("Loop (default true)"), priority: en(PRIORITIES, "Roblox AnimationPriority (default action)") },
    ["name"],
  ),
  run: (a, { doc }) => {
    doc.markStruct();
    const clip = getOrCreateClip(doc, a.name);
    if (typeof a.duration === "number") clip.duration = Math.max(0.05, Math.min(120, a.duration));
    if (typeof a.loop === "boolean") clip.loop = a.loop;
    if (a.priority && PRIORITIES.includes(a.priority)) clip.priority = a.priority;
    doc.playback.clipId = clip.id;
    return `Animation "${clip.name}": ${clip.duration}s, ${clip.loop ? "loop" : "once"}, ${clip.priority}.`;
  },
  summarize: (a) => a.name,
});

def({
  name: "set_keyframes",
  title: "Set keyframes",
  category: "animate",
  mutates: true,
  description:
    "Write keyframes for one part in a clip. Each keyframe: {time (s), position [dx,dy,dz] offset in voxels from rest, rotation [rx,ry,rz] in DEGREES around the part pivot (XYZ order, values beyond 360 allowed for spins), scale [sx,sy,sz], easing}. Omitted channels keep the track's current value at that time. The easing of a key applies to the segment that STARTS at that key. Rotation conventions (front = -Z): +X rotation swings a hanging limb FORWARD; +Z rotation raises the RIGHT arm (+X side) outward, -Z raises the LEFT arm; +Y turns the head to its LEFT. mode='replace' (default) overwrites the track, 'merge' inserts/replaces keys at the same times. closeLoop=true copies the first key to t=duration for seamless loops.",
  schema: obj(
    {
      animation: str("Clip name (auto-created if missing)"),
      part: str("Part name"),
      keyframes: arr(
        obj(
          {
            time: num("Seconds"),
            position: vec3("Offset from rest in voxels"),
            rotation: vec3("Euler degrees XYZ"),
            scale: vec3("Scale"),
            easing: en(["linear", "constant", "sineIn", "sineOut", "sineInOut", "quadIn", "quadOut", "quadInOut", "cubicIn", "cubicOut", "cubicInOut", "backIn", "backOut", "backInOut", "elasticOut", "bounceOut"], "Easing for the segment after this key (default sineInOut)"),
          },
          ["time"],
        ),
        "Keyframes",
      ),
      mode: en(["replace", "merge"], "Default replace"),
      closeLoop: bool("Append/overwrite a key at t=duration equal to the first key"),
    },
    ["animation", "part", "keyframes"],
  ),
  run: (a, { doc }) => {
    doc.markStruct();
    const clip = getOrCreateClip(doc, a.animation);
    const part = resolvePart(doc, a.part, false);
    const old = clip.tracks[part.id] ?? [];
    const base = a.mode === "merge" ? old.map((k) => ({ ...k })) : [];
    const ref = old.length ? old : [];
    for (const k of a.keyframes ?? []) {
      const t = Math.max(0, Number(k.time));
      if (!Number.isFinite(t)) continue;
      const cur = evalTrack(ref.length ? ref : base, t);
      const key: Keyframe = makeKey(
        t,
        {
          position: k.position ? parseVec3(k.position) : a.mode === "merge" || ref.length ? cur.position : [0, 0, 0],
          rotation: k.rotation ? parseVec3(k.rotation) : a.mode === "merge" || ref.length ? cur.rotation : [0, 0, 0],
          scale: k.scale ? parseVec3(k.scale) : a.mode === "merge" || ref.length ? cur.scale : [1, 1, 1],
        },
        normalizeEasing(k.easing),
      );
      const i = base.findIndex((x) => Math.abs(x.time - t) < 1e-4);
      if (i >= 0) base[i] = key;
      else base.push(key);
    }
    sortKeys(base);
    clip.tracks[part.id] = base;
    const maxT = base.length ? base[base.length - 1].time : 0;
    if (maxT > clip.duration) clip.duration = +maxT.toFixed(4);
    if (a.closeLoop) closeLoop({ ...clip, tracks: { [part.id]: base } });
    doc.playback.clipId = clip.id;
    return `"${clip.name}" / ${part.name}: ${base.length} keyframes (0 → ${base.length ? base[base.length - 1].time : 0}s). Clip duration ${clip.duration}s.`;
  },
  summarize: (a) => `${a.animation} · ${a.part} (${Array.isArray(a.keyframes) ? a.keyframes.length : 0} keys)`,
});

def({
  name: "remove_keyframes",
  title: "Remove keyframes",
  category: "animate",
  mutates: true,
  description: "Remove keyframes from a clip: a whole part track (omit times), specific times, or every track (part omitted).",
  schema: obj({ animation: str("Clip"), part: str("Part (omit = all tracks)"), times: arr({ type: "number" }, "Times to delete (omit = whole track)") }, ["animation"]),
  run: (a, { doc }) => {
    doc.markStruct();
    const clip = getOrCreateClip(doc, a.animation, false);
    const parts = a.part ? [resolvePart(doc, a.part, false)] : doc.project.parts;
    let n = 0;
    for (const p of parts) {
      const keys = clip.tracks[p.id];
      if (!keys) continue;
      if (!Array.isArray(a.times)) {
        n += keys.length;
        delete clip.tracks[p.id];
      } else {
        const before = keys.length;
        clip.tracks[p.id] = keys.filter((k) => !a.times.some((t: number) => Math.abs(k.time - t) < 1e-3));
        n += before - clip.tracks[p.id].length;
      }
    }
    return `Removed ${n} keyframes from "${clip.name}".`;
  },
});

def({
  name: "animation_preset",
  title: "Animation preset",
  category: "animate",
  mutates: true,
  description:
    "Generate a professional, timing-tuned animation from a preset onto the rig, then refine it with set_keyframes. Parts are auto-detected by name (Torso/Body, Head, LeftArm, RightArm, LeftLeg, RightLeg, FrontLeftLeg…, LeftWing/RightWing, Tail/Tail2…, Sword/Weapon); override with `parts` {role: partName}. Presets: " +
    PRESETS.map((p) => `${p.id} (${p.description})`).join("; ") +
    ". Roles: root, torso, head, leftArm, rightArm, leftLeg, rightLeg, frontLeftLeg, frontRightLeg, backLeftLeg, backRightLeg, leftWing, rightWing, tail, weapon.",
  schema: obj(
    {
      animation: str("Clip name (created if missing)"),
      preset: en(PRESETS.map((p) => p.id), "Preset id"),
      duration: num("Override duration (s)"),
      intensity: num("Amplitude multiplier 0.3-2 (default 1)"),
      parts: { type: "object", additionalProperties: { type: "string" }, description: "Role → part name overrides, e.g. {\"leftArm\": \"ArmL\"}" },
      target: str("Target part for spin/sway/pulse/shake/open/propeller (default root)"),
      axis: AXIS,
      angle: num("Degrees: hinge angle for 'open' (default 100); total turn for spin/propeller (default 360, use -360 to reverse, e.g. wheels rolling forward around X)"),
    },
    ["animation", "preset"],
  ),
  run: (a, { doc }) => {
    doc.markStruct();
    const clip = getOrCreateClip(doc, a.animation);
    const fresh = Object.keys(clip.tracks).length === 0;
    const res = applyPreset(doc.project, clip, a.preset, { duration: a.duration, intensity: a.intensity, parts: a.parts, target: a.target, axis: a.axis, angle: a.angle });
    const info = PRESETS.find((p) => p.id === a.preset)!;
    if (fresh) clip.priority = info.priority;
    doc.playback.clipId = clip.id;
    doc.playback.playing = true;
    return `Preset "${a.preset}" → "${clip.name}" (${res.duration}s, ${res.loop ? "loop" : "once"}). Animated: ${res.applied.join(", ") || "nothing"}.${res.missing.length ? ` Missing roles (no matching part): ${res.missing.join(", ")}.` : ""}`;
  },
  summarize: (a) => `${a.preset} → ${a.animation}`,
});

def({
  name: "get_animation",
  title: "Read animation",
  category: "animate",
  mutates: false,
  description: "Return the full keyframe data of a clip (per part) so you can refine timing and values.",
  schema: obj({ animation: str("Clip name") }, ["animation"]),
  run: (a, { doc }) => {
    const clip = getOrCreateClip(doc, a.animation, false);
    const tracks: Record<string, unknown> = {};
    for (const [pid, keys] of Object.entries(clip.tracks)) {
      const name = doc.project.parts.find((p) => p.id === pid)?.name ?? pid;
      tracks[name] = keys.map((k) => ({ t: k.time, pos: k.position, rot: k.rotation, scl: k.scale, ease: k.easing }));
    }
    return JSON.stringify({ name: clip.name, duration: clip.duration, loop: clip.loop, priority: clip.priority, tracks }, null, 1);
  },
});

def({
  name: "preview_animation",
  title: "Preview animation",
  category: "animate",
  mutates: false,
  description: "Play, pause or stop an animation in the user's viewport (to show the result). To check poses yourself, use render_views with animation + time.",
  schema: obj({ animation: str("Clip name (omit to stop)"), action: en(["play", "pause", "stop"], "Default play"), time: num("Seek time (s)") }),
  run: (a, { doc }) => {
    const action = a.action ?? (a.animation ? "play" : "stop");
    if (action === "stop" || !a.animation) {
      doc.playback.playing = false;
      doc.playback.time = 0;
      doc.touch(false);
      return "Stopped.";
    }
    const clip = getOrCreateClip(doc, a.animation, false);
    doc.playback.clipId = clip.id;
    doc.playback.playing = action === "play";
    if (typeof a.time === "number") doc.playback.time = a.time;
    doc.touch(false);
    return `${action === "play" ? "Playing" : "Paused"} "${clip.name}".`;
  },
});

def({
  name: "delete_animation",
  title: "Delete animation",
  category: "animate",
  mutates: true,
  description: "Delete an animation clip.",
  schema: obj({ animation: str("Clip name") }, ["animation"]),
  run: (a, { doc }) => {
    const clip = getOrCreateClip(doc, a.animation, false);
    doc.markStruct();
    doc.project.animations = doc.project.animations.filter((c) => c !== clip);
    if (doc.playback.clipId === clip.id) doc.playback.clipId = doc.project.animations[0]?.id ?? null;
    return `Deleted "${clip.name}".`;
  },
});

// ============================== EXPORT
def({
  name: "export_asset",
  title: "Export",
  category: "export",
  mutates: false,
  description:
    "Export the asset to disk. Formats: " +
    FORMATS.map((f) => `${f.id} (${f.label})`).join(", ") +
    ". Files go to the Creatorz exports folder (or `directory`). scale = units per voxel (default 0.25 studs for Roblox formats, 0.1 m for meshes). Only export when the user asked for it.",
  schema: obj(
    {
      format: en(FORMATS.map((f) => f.id), "Export format"),
      directory: str("Absolute output folder (optional)"),
      scale: num("Units per voxel"),
      includeAnimations: bool("Include animations (default true)"),
      center: en(["bottom", "center", "none"], "Re-center the asset (default bottom: feet at origin)"),
      fps: num("Video: frame rate (24, 30 or 60)"),
      video_width: int("Video: width in pixels (default 1280)"),
      video_height: int("Video: height in pixels (default 720)"),
      video_clip_seconds: num("Video: seconds shown per animation (default 5)"),
      video_title: bool("Video: include the title card (default true)"),
      video_outro: bool("Video: include the end card (default true)"),
    },
    ["format"],
  ),
  run: async (a, { doc }) => {
    const fmt = a.format as ExportFormat;
    const opts: Record<string, unknown> = {};
    if (typeof a.scale === "number") opts.scale = a.scale;
    if (typeof a.includeAnimations === "boolean") opts.includeAnimations = a.includeAnimations;
    if (a.center) opts.center = a.center;
    if (typeof a.fps === "number") opts.fps = a.fps;
    if (typeof a.video_width === "number") opts.videoWidth = a.video_width;
    if (typeof a.video_height === "number") opts.videoHeight = a.video_height;
    if (typeof a.video_clip_seconds === "number") opts.videoClipSeconds = a.video_clip_seconds;
    if (typeof a.video_title === "boolean") opts.videoTitle = a.video_title;
    if (typeof a.video_outro === "boolean") opts.videoOutro = a.video_outro;
    if (FORMATS.find((f) => f.id === fmt)?.roblox && opts.scale === undefined) opts.scale = doc.project.settings.studsPerVoxel;
    const files = await buildExportFiles(doc.project, fmt, opts);
    let dir = a.directory as string | undefined;
    if (!dir) {
      const p = await ipc.appPaths();
      if (p) dir = joinPath(p.exports, doc.project.meta.name.replace(/[^\w\- ]+/g, "_") || "asset");
    }
    const paths = await writeExport(files, { dir });
    doc.log({ kind: "system", level: "info", text: `Exported ${fmt.toUpperCase()} → ${paths[0]}` });
    return `Exported ${files.length} file(s):\n${paths.join("\n")}`;
  },
  summarize: (a) => a.format,
});

// ============================== RESEARCH
// Off by default. The globe button in the composer (or Settings → Generation) enables them for a
// run; when disabled the tools answer with how to turn them on rather than failing silently.
def({
  name: "web_search",
  title: "Web search",
  category: "research",
  mutates: false,
  description:
    "Search the web for a short factual answer or visual references. Use it to learn a real object's shape, materials or construction before modelling it (a fire hydrant, a specific armour style, a bird's anatomy). Disabled by default: the user must turn on Web research in the composer or Settings.",
  schema: obj({ query: str("What to search for, in English for best recall"), lang: en(["en", "fr"], "Wikipedia language for the fallback (default en)") }, ["query"]),
  run: async (a) => {
    const { useApp } = await import("../store/app");
    if (!useApp.getState().settings.webSearch.enabled) return { text: "Web research is off. Ask the user to press the globe button in the composer (or Settings → Generation → Web research).", isError: true };
    try {
      const { searchWeb } = await import("./websearch");
      const cfg = useApp.getState().settings.webSearch;
      const res = await searchWeb(String(a.query ?? ""), (a.lang as string) || "en", { key: cfg.googleKey, cx: cfg.googleCx });
      const related = res.related.length ? `\n\nRelated:\n${res.related.map((r) => `- ${r.text} (${r.url})`).join("\n")}` : "";
      return { text: `${res.title}\n${res.answer}${res.url ? `\nSource: ${res.url}` : ""}${related}\n\nUse this as reference, not as a design to copy.` };
    } catch (e) {
      return { text: `Web search failed: ${e instanceof Error ? e.message : String(e)}`, isError: true };
    }
  },
  summarize: (a) => String(a.query ?? ""),
});

def({
  name: "search_images",
  title: "Find reference images",
  category: "research",
  mutates: false,
  description:
    "Find real photos or illustrations of what the user asked for, look at them, and use them as visual reference. Returns CC-licensed images from Openverse (Wikimedia Commons fallback) with author and license. Cite the source in your final message when an image clearly shaped the result.",
  schema: obj(
    {
      query: str("What the image should show, in English for best recall (e.g. 'medieval wooden door iron hinges')"),
      count: int("How many references, 1-8 (default 4)", { minimum: 1, maximum: 8 }),
      provider: en(["auto", "google", "openverse", "wikimedia"], "Preferred image source"),
      preview: bool("Download the top 2 images so you can actually see them (default true)"),
    },
    ["query"],
  ),
  run: async (a) => {
    const { useApp } = await import("../store/app");
    const cfg = useApp.getState().settings.webSearch;
    if (!cfg.enabled) return { text: "Web research is off. Ask the user to press the globe button in the composer to enable image references.", isError: true };
    try {
      const { searchImages, loadImagePreviews, formatImageHits } = await import("./websearch");
      const hits = await searchImages(String(a.query ?? ""), { limit: Number(a.count ?? cfg.maxImages) || 4, provider: (a.provider as "auto" | "google" | "openverse" | "wikimedia") || cfg.provider, attribution: cfg.attribution, google: { key: cfg.googleKey, cx: cfg.googleCx } });
      if (!hits.length) return { text: `No reference image found for “${a.query}”. Try a simpler query in English.`, isError: true };
      const images = a.preview === false ? [] : await loadImagePreviews(hits, 2);
      return { text: formatImageHits(hits, cfg.attribution), ...(images.length ? { images } : {}) };
    } catch (e) {
      return { text: `Image search failed: ${e instanceof Error ? e.message : String(e)}`, isError: true };
    }
  },
  summarize: (a) => String(a.query ?? ""),
});

def({
  name: "quota_status",
  title: "Usage & quota",
  category: "system",
  mutates: false,
  description:
    "Tokens and estimated spend used today and this month, plus what is left of the user's configured budget. Use it when the user asks how much a run costs or before suggesting an expensive multi-asset plan.",
  schema: obj({}),
  run: async () => {
    const { useQuota } = await import("../store/quota");
    const q = useQuota.getState();
    const today = q.totals(new Date().setHours(0, 0, 0, 0));
    const month = q.totals(new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime());
    const left = q.remaining();
    const fmt = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(2)}M` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));
    const budget = left.source === "none"
      ? "No budget configured (Settings → Usage)."
      : `${left.tokens === null ? "—" : fmt(left.tokens)} tokens left ${left.source === "day" ? "today" : "this month"}${left.cost !== null ? ` · about $${left.cost.toFixed(2)} left` : ""}.`;
    return `Today: ${fmt(today.tokens)} tokens in ${today.runs} run(s)${today.cost ? `, ~$${today.cost.toFixed(3)}` : ""}.\nThis month: ${fmt(month.tokens)} tokens${month.cost ? `, ~$${month.cost.toFixed(2)}` : ""}.\n${budget}\nEstimates are computed from provider usage reports and catalog prices; they are not billing.`;
  },
});

TOOLS.push(...TEXTURE_TOOLS, ...ANIMATORZ_TOOLS, ...SOUNDZ_TOOLS, ...VISUALZ_TOOLS, ...STUDIO_TOOLS, ...DESIGNZ_TOOLS, ...ACCOUNT_TOOLS, ...MYSTUFF_TOOLS, ...BORROW_TOOLS);

export const TOOL_MAP = new Map(TOOLS.map((t) => [t.name, t]));

/** Tools that only make sense for voxel assets, and the mesh-only ones. */
const PIXEL_ONLY = new Set([
  "place_voxels", "box", "sphere", "cylinder", "line", "tube", "torus", "wedge", "pyramid", "blueprint", "pixel_art", "paint_surface", "recolor", "gradient",
  "noise_texture", "auto_shade", "mirror", "transform_voxels", "scale_voxels", "clone_region", "hollow", "remove_floating", "get_slice", "get_voxels", "reassign_voxels",
]);
const MESH_ONLY = new Set(["add_shapes", "update_shapes", "duplicate_shapes", "delete_shapes", "list_shapes", "create_texture", "apply_texture", "list_textures"]);

export function toolAllowed(name: string, mode: AssetMode) {
  return mode === "pixel" ? !MESH_ONLY.has(name) : !PIXEL_ONLY.has(name);
}

export function toolsForMode(mode: AssetMode) {
  return TOOLS.filter((t) => toolAllowed(t.name, mode));
}

export function modeMismatch(name: string, mode: AssetMode) {
  return mode === "pixel"
    ? `"${name}" is a Low Poly / Normal tool, but this asset is in Pixel mode — build with voxel tools (box, sphere, blueprint, …).`
    : `"${name}" is a Pixel (voxel) tool, but this asset is in ${MODE_LABEL[mode]} mode — build with add_shapes, update_shapes, duplicate_shapes (see creatorz-mesh-toolkit).`;
}

export function mcpToolList(mode?: AssetMode) {
  return (mode ? toolsForMode(mode) : TOOLS).map((t) => ({ name: t.name, title: t.title, description: t.description, inputSchema: t.schema, annotations: toolAnnotations(t.name) }));
}

export function toolTitle(name: string) {
  return TOOL_MAP.get(name)?.title ?? name;
}

export { clipTracksCount };
