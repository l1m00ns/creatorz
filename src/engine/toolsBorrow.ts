import type { Part, Project, Vec3 } from "../core/types";
import { VoxelGrid, unpackKey } from "../core/grid";
import { deserializeProject, descendantsOf, modeOf, uid, uniqueName } from "../core/project";
import { normalizeShape, MAX_SHAPES_PER_PART } from "../core/mesh";
import type { ProjectDoc } from "../store/doc";
import { ipc } from "../lib/ipc";
import type { Schema, ToolDef } from "./tools";

const num = (description: string, extra: Schema = {}): Schema => ({ type: "number", description, ...extra });
const str = (description: string): Schema => ({ type: "string", description });
const bool = (description: string): Schema => ({ type: "boolean", description });
const en = (values: readonly string[], description: string): Schema => ({ type: "string", enum: [...values], description });
const arr = (items: Schema, description: string, extra: Schema = {}): Schema => ({ type: "array", items, description, ...extra });
const vec3 = (description: string): Schema => ({ type: "array", items: { type: "number" }, minItems: 3, maxItems: 3, description });
const obj = (properties: Record<string, Schema>, required: string[] = [], description?: string): Schema => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
  ...(description ? { description } : {}),
});

const MAX_BORROW_VOXELS = 200_000;

async function loadOtherProject(projectId: string, current: ProjectDoc): Promise<{ project: Project; name: string }> {
  const { data } = await ipc.loadProject(projectId).catch(() => ({ data: "" as string }));
  if (!data) throw new Error(`Could not load project ${projectId} (missing, locked, or not saved yet).`);
  const project = deserializeProject(JSON.parse(data));
  void current;
  return { project, name: project.meta.name };
}

function findSourcePart(project: Project, ref: string): Part {
  const low = ref.toLowerCase();
  const byName = project.parts.find((p) => p.name.toLowerCase() === low);
  if (byName) return byName;
  const byId = project.parts.find((p) => p.id === ref);
  if (byId) return byId;
  throw new Error(`Part "${ref}" not found in the source model. Parts: ${project.parts.map((p) => p.name).join(", ") || "(none)"}`);
}

function translateVec(v: Vec3, off: Vec3): Vec3 {
  return [v[0] + off[0], v[1] + off[1], v[2] + off[2]];
}

/** Deep-copy a part (and descendants) from another project into doc, remapping ids. */
function copyPartTree(doc: ProjectDoc, srcProject: Project, srcPart: Part, off: Vec3, includeChildren: boolean, nameOverride?: string): { created: string[]; idMap: Map<string, string>; voxels: number } {
  const list = includeChildren ? [srcPart, ...descendantsOf(srcProject, srcPart.id)] : [srcPart];
  const idMap = new Map<string, string>();
  const mode = modeOf(doc.project);
  const created: string[] = [];
  let voxels = 0;
  for (const s of list) {
    const baseName = s === srcPart && nameOverride ? nameOverride : s.name;
    const name = uniqueName(doc.project, baseName);
    const parentId = s === srcPart ? null : (idMap.get(s.parentId ?? "") ?? null);
    const np = doc.addPart(name, parentId, translateVec(s.pivot, off));
    idMap.set(s.id, np.id);
    np.visible = s.visible;
    np.locked = false;
    if (s.tail) np.tail = translateVec(s.tail, off);
    if (s.grid.size > MAX_BORROW_VOXELS) {
      voxels += MAX_BORROW_VOXELS;
    } else {
      voxels += s.grid.size;
    }
    s.grid.forEach((x, y, z, v) => {
      if (voxels > MAX_BORROW_VOXELS + s.grid.size) return;
      doc.setVoxel(np, x + off[0], y + off[1], z + off[2], v);
    });
    if (s.shapes?.length) {
      const room = Math.max(0, MAX_SHAPES_PER_PART - (np.shapes?.length ?? 0));
      np.shapes = s.shapes.slice(0, room).map((sh) => {
        const c = structuredClone(sh);
        c.id = uid("s_");
        c.position = translateVec(c.position, off);
        return normalizeShape(c, mode);
      });
    }
    created.push(name);
  }
  return { created, idMap, voxels };
}

export const BORROW_TOOLS: ToolDef[] = [
  {
    name: "borrow_from_project",
    title: "Borrow from another model",
    category: "parts",
    mutates: true,
    description:
      "Copy elements from ANOTHER model you own (Library) into the current model: whole parts (with descendants, voxels, shapes and pivots remapped), a voxel region (min/max bounds) into a part, animations (tracks remapped to the borrowed parts, or to same-named parts here), or sounds. Source stays untouched — this is a copy, not a move. Use to reuse a sword/arm/wing you already built elsewhere instead of rebuilding it. `project` is a Library project id or exact name; prefer ids from app_status / mystuff_list.",
    schema: obj(
      {
        project: str("Source project id or exact Library name"),
        kind: en(["part", "region", "animation", "sound", "list"], "What to borrow (default part; 'list' just describes the source)"),
        part: str("Source part name/id (kind 'part' or 'region')"),
        region: obj({ min: vec3("Min corner (inclusive)"), max: vec3("Max corner (inclusive)") }, ["min", "max"], "Voxel region in the source part (kind 'region')"),
        animation: str("Source animation clip name (kind 'animation')"),
        sound: str("Source sound name/id (kind 'sound')"),
        to_part: str("Destination part for kind 'region' (created if missing; default: same name as source part)"),
        name: str("Name for the copied part/clip/sound (default: source name, made unique)"),
        offset: vec3("Translation for voxels/shapes/pivots (default [0,0,0]; animations ignore it)"),
        include_children: bool("Also copy child parts (default true, kind 'part')"),
      },
      ["project"],
    ),
    run: async (a, { doc }) => {
      const { project: src, name: srcName } = await loadOtherProject(String(a.project ?? ""), doc);
      const kind = String(a.kind ?? "part");
      const off = (a.offset ? (a.offset as number[]).map((n) => Math.round(Number(n) || 0)) : [0, 0, 0]) as Vec3;

      if (kind === "list") {
        const parts = src.parts.map((p) => `- ${p.name} (${p.grid.size} voxels${p.shapes?.length ? `, ${p.shapes.length} shapes` : ""}${p.parentId ? `, child of ${src.parts.find((x) => x.id === p.parentId)?.name ?? "?"}` : ""})`).join("\n");
        const anims = src.animations.map((c) => `- ${c.name} (${c.duration}s, ${Object.keys(c.tracks).length} tracks)`).join("\n");
        const sounds = (src.sounds ?? []).map((s) => `- ${s.name}`).join("\n");
        return `Model "${srcName}" — ${src.parts.length} parts, ${src.animations.length} animations, ${(src.sounds ?? []).length} sounds.\nParts:\n${parts || "(none)"}\nAnimations:\n${anims || "(none)"}\nSounds:\n${sounds || "(none)"}`;
      }

      if (kind === "animation") {
        const clipName = String(a.animation ?? "");
        const clip = src.animations.find((c) => c.name.toLowerCase() === clipName.toLowerCase()) ?? src.animations.find((c) => c.id === clipName);
        if (!clip) throw new Error(`Animation "${clipName}" not found in "${srcName}". Clips: ${src.animations.map((c) => c.name).join(", ") || "(none)"}`);
        // Borrow parts first so tracks have somewhere to land: caller may also borrow the part in a second call.
        const newClip = structuredClone(clip);
        newClip.id = uid("anim_");
        if (a.name) newClip.name = String(a.name);
        // Remap tracks by source part name -> a same-named part in doc (borrowed or existing).
        const dropped: string[] = [];
        for (const [pid, track] of Object.entries(newClip.tracks)) {
          const sp = src.parts.find((p) => p.id === pid);
          const local = sp ? doc.part(sp.name) : undefined;
          if (local) newClip.tracks[local.id] = track;
          else { delete newClip.tracks[pid]; if (sp) dropped.push(sp.name); }
        }
        if (!Object.keys(newClip.tracks).length && dropped.length) {
          throw new Error(`No track could be mapped: parts ${dropped.join(", ")} don't exist here yet. Borrow the part first (kind 'part'), then borrow the animation.`);
        }
        doc.project.animations.push(newClip);
        doc.touch();
        return `Borrowed animation "${clip.name}" from "${srcName}" as "${newClip.name}" (${Object.keys(newClip.tracks).length} tracks mapped${dropped.length ? `; dropped: ${dropped.join(", ")}` : ""}).`;
      }

      if (kind === "sound") {
        const sndName = String(a.sound ?? "");
        const snd = (src.sounds ?? []).find((s) => s.name.toLowerCase() === sndName.toLowerCase() || s.id === sndName);
        if (!snd) throw new Error(`Sound "${sndName}" not found in "${srcName}". Sounds: ${(src.sounds ?? []).map((s) => s.name).join(", ") || "(none)"}`);
        const copy = structuredClone(snd);
        copy.id = uid("snd_");
        if (a.name) copy.name = String(a.name);
        doc.project.sounds = [...(doc.project.sounds ?? []), copy];
        doc.touch();
        return `Borrowed sound "${snd.name}" from "${srcName}" into this model (now ${(doc.project.sounds ?? []).length} sounds).`;
      }

      const srcPart = findSourcePart(src, String(a.part ?? ""));
      if (kind === "region") {
        const reg = a.region as { min: number[]; max: number[] } | undefined;
        if (!reg) throw new Error("kind 'region' needs region {min, max}.");
        const [min, max] = [reg.min.map(Math.round), reg.max.map(Math.round)] as [Vec3, Vec3];
        const lo: Vec3 = [Math.min(min[0], max[0]), Math.min(min[1], max[1]), Math.min(min[2], max[2])];
        const hi: Vec3 = [Math.max(min[0], max[0]), Math.max(min[1], max[1]), Math.max(min[2], max[2])];
        const dest = doc.part(String(a.to_part ?? srcPart.name)) ?? doc.addPart(uniqueName(doc.project, String(a.to_part ?? srcPart.name)));
        let n = 0;
        srcPart.grid.forEach((x, y, z, v) => {
          if (x < lo[0] || y < lo[1] || z < lo[2] || x > hi[0] || y > hi[1] || z > hi[2]) return;
          if (n >= MAX_BORROW_VOXELS) return;
          if (doc.setVoxel(dest, x + off[0], y + off[1], z + off[2], v)) n++;
        });
        return `Borrowed ${n} voxels from "${srcPart.name}" (${srcName}) region ${lo}..${hi} into part "${dest.name}"${off.some((v) => v) ? ` offset ${off}` : ""}.`;
      }

      // kind 'part'
      const { created, voxels } = copyPartTree(doc, src, srcPart, off, a.include_children !== false, a.name ? String(a.name) : undefined);
      return `Borrowed "${srcPart.name}" (+${created.length - 1} children) from "${srcName}" → ${created.join(", ")} (${voxels} voxels${off.some((v) => v) ? `, offset ${off}` : ""}). Source model untouched.`;
    },
    summarize: (a) => `${String(a.kind ?? "part")} ← ${String(a.project ?? "")}`,
  },
  {
    name: "borrow_list",
    title: "List borrowable elements",
    category: "parts",
    mutates: false,
    description:
      "Describe a Library model you own so borrow_from_project can target it precisely: every part (name, voxels, shapes, parent), animation clip (name, duration, tracks) and sound. Read-only. Use before borrowing ('what does my other dragon have?').",
    schema: obj({ project: str("Project id or exact Library name") }, ["project"]),
    run: async (a, { doc }) => {
      const { project: src, name } = await loadOtherProject(String(a.project ?? ""), doc);
      const parts = src.parts.map((p) => `${p.name} (${p.grid.size} vox${p.shapes?.length ? `, ${p.shapes.length} shapes` : ""}${p.parentId ? `, child of ${src.parts.find((x) => x.id === p.parentId)?.name ?? "?"}` : ""})`).join("; ");
      const anims = src.animations.map((c) => `${c.name} ${c.duration}s/${Object.keys(c.tracks).length} tracks`).join("; ");
      const sounds = (src.sounds ?? []).map((s) => s.name).join(", ");
      return `"${name}": parts [${parts || "none"}] · animations [${anims || "none"}] · sounds [${sounds || "none"}]`;
    },
  },
];

// Re-exported for the region path's grid typing (VoxelGrid import kept for future merges).
export { VoxelGrid, unpackKey };
