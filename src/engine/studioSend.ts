import * as THREE from "three";
import type { EffectDef, ModelMaterial, Project, SoundDef } from "../core/types";
import { effectTree, keyframeSequence, projectTree, type GeometryBucket, type LayerBake, type TreeNode } from "../core/export/robloxTree";
import { bakeLayer } from "./vfx";
import { bytesToBase64 } from "../core/png";
import { modeOf, topoParts } from "../core/project";
import { ipc, onStudioResult, type StudioResult } from "../lib/ipc";
import { useApp } from "../store/app";
import { trackActivity, type StudioActivity } from "../store/studioLink";
import { encodeWav, renderSound } from "./audio";
import { CLOUD_MIME, inspectImportFile, type ImportedFileInfo } from "./importFile";
import { importModelFile } from "./importModel";
import { buildExportFiles } from "./exporter";
import { partShapeMeshes } from "./shapes";

const RESULT_TIMEOUT = 300_000;

function classOf(metal: number, emissive: boolean, opacity: number) {
  if (emissive) return "Neon";
  if (opacity < 0.98) return "Glass";
  return metal > 0.5 ? "Metal" : "SmoothPlastic";
}

function bucketFor(map: Map<string, GeometryBucket[]>, partId: string, material: string, opacity: number, doubleSided: boolean) {
  const list = map.get(partId) ?? [];
  map.set(partId, list);
  let b = list.find((x) => x.material === material && x.opacity === opacity && x.doubleSided === doubleSided);
  if (!b) {
    b = { material, opacity, doubleSided, positions: [], normals: [], colors: [], indices: [] };
    list.push(b);
  }
  return b;
}

const color255 = (hex: number): [number, number, number] => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];

function shapeGeometry(project: Project, map: Map<string, GeometryBucket[]>) {
  const mode = modeOf(project);
  const normalMatrix = new THREE.Matrix3();
  const v = new THREE.Vector3();
  for (const part of project.parts) {
    if (!part.visible) continue;
    for (const mesh of partShapeMeshes(part, mode)) {
      mesh.updateMatrix();
      const mat = mesh.material as THREE.MeshStandardMaterial;
      // faceted shapes need one normal per face, which an indexed geometry cannot carry
      const geo = mat.flatShading ? mesh.geometry.toNonIndexed() : mesh.geometry;
      if (mat.flatShading) geo.computeVertexNormals();
      const glow = mat.emissiveIntensity > 0 && mat.emissive.getHex() !== 0;
      const hex = glow ? mat.emissive.getHex() : mat.color.getHex();
      const opacity = mat.opacity;
      const b = bucketFor(map, part.id, classOf(mat.metalness, glow, opacity), opacity, mat.side === THREE.DoubleSide);
      const base = b.positions.length / 3;
      const pos = geo.getAttribute("position");
      const nor = geo.getAttribute("normal");
      normalMatrix.getNormalMatrix(mesh.matrix);
      const rgb = color255(hex);
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrix);
        b.positions.push(v.x, v.y, v.z);
        v.fromBufferAttribute(nor, i).applyMatrix3(normalMatrix).normalize();
        b.normals.push(v.x, v.y, v.z);
        b.colors.push(rgb[0], rgb[1], rgb[2]);
      }
      const flip = mesh.matrix.determinant() < 0;
      const idx = geo.index;
      const tris = idx ? idx.count / 3 : pos.count / 3;
      for (let t = 0; t < tris; t++) {
        const a = idx ? idx.getX(t * 3) : t * 3;
        const c = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
        const d = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
        if (flip) b.indices.push(base + a, base + d, base + c);
        else b.indices.push(base + a, base + c, base + d);
      }
      if (geo !== mesh.geometry) geo.dispose();
      mesh.geometry.dispose();
    }
  }
}

interface Texels {
  data: Uint8ClampedArray;
  w: number;
  h: number;
}

async function loadTexels(url: string): Promise<Texels | null> {
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    return { data: ctx.getImageData(0, 0, canvas.width, canvas.height).data, w: canvas.width, h: canvas.height };
  } catch {
    return null;
  }
}

const wrap = (n: number) => n - Math.floor(n);

/**
 * Imported meshes become rigid pieces, each triangle following the bone that weighs most on it, and
 * textures are baked to vertex colors: an EditableMesh has neither. Open Cloud keeps the real thing.
 */
async function modelGeometry(project: Project, map: Map<string, GeometryBucket[]>) {
  const model = project.model;
  if (!model) return;
  const textures = new Map<ModelMaterial, Texels | null>();
  for (const m of model.materials) if (m.map) textures.set(m, await loadTexels(m.map));
  const fallback = project.parts[0]?.id;
  for (const mesh of model.meshes) {
    const { positions, normals, uvs, colors, skin, indices } = mesh;
    const owner = (a: number, b: number, c: number) => {
      if (!skin) return mesh.partId ?? fallback;
      const score = new Map<number, number>();
      for (const v of [a, b, c])
        for (let k = 0; k < 4; k++) {
          const w = skin.weights[v * 4 + k];
          if (w > 0) score.set(skin.indices[v * 4 + k], (score.get(skin.indices[v * 4 + k]) ?? 0) + w);
        }
      let best = 0;
      let top = -1;
      for (const [j, w] of score) if (w > top) (top = w), (best = j);
      return skin.joints[best] ?? fallback;
    };
    for (const group of mesh.groups) {
      const mat = model.materials[group.material] ?? model.materials[0];
      const tex = mat ? textures.get(mat) ?? null : null;
      const base = color255(mat?.color ?? 0xcccccc);
      const glow = !!mat?.emissive && (mat.emissiveIntensity ?? 0) > 0;
      const opacity = mat?.opacity ?? 1;
      const material = classOf(mat?.metalness ?? 0, glow, opacity);
      const vertexColor = (i: number): [number, number, number] => {
        let r = base[0], g = base[1], b = base[2];
        if (colors) {
          r *= Math.pow(colors[i * 3], 1 / 2.2);
          g *= Math.pow(colors[i * 3 + 1], 1 / 2.2);
          b *= Math.pow(colors[i * 3 + 2], 1 / 2.2);
        }
        if (tex && uvs) {
          const x = Math.min(tex.w - 1, Math.floor(wrap(uvs[i * 2]) * tex.w));
          const y = Math.min(tex.h - 1, Math.floor(wrap(uvs[i * 2 + 1]) * tex.h));
          const p = (y * tex.w + x) * 4;
          r = (r * tex.data[p]) / 255;
          g = (g * tex.data[p + 1]) / 255;
          b = (b * tex.data[p + 2]) / 255;
        }
        return [Math.round(r), Math.round(g), Math.round(b)];
      };
      for (let t = group.start; t < group.start + group.count; t += 3) {
        const tri = [indices[t], indices[t + 1], indices[t + 2]];
        const part = owner(tri[0], tri[1], tri[2]);
        if (!part) continue;
        const b = bucketFor(map, part, material, opacity, !!mat?.doubleSided);
        for (const i of tri) {
          b.indices.push(b.positions.length / 3);
          b.positions.push(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]);
          b.normals.push(normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2]);
          const c = vertexColor(i);
          b.colors.push(c[0], c[1], c[2]);
        }
      }
    }
    // let the interface breathe between big meshes
    await new Promise((r) => setTimeout(r));
  }
}

/** Keep the payload ASCII: the app splits it in byte chunks. */
const asciiJson = (v: unknown) => JSON.stringify(v).replace(/[\u0080-￿]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);

type Described = Omit<StudioActivity, "id" | "at" | "state">;

const firstLine = (v: unknown) => String(v ?? "").split("\n").find((l) => l.trim())?.trim().slice(0, 80);

/** How a job reads in the activity feed. */
function describe(kind: "tree" | "asset" | "rpc", name: string, payload: unknown): Described {
  if (kind !== "rpc") return { kind: "send", label: `Insert ${name}`, detail: kind === "asset" ? "uploaded model" : undefined };
  const p = (payload ?? {}) as Record<string, any>;
  const paths = (list: unknown) => (Array.isArray(list) ? list.slice(0, 3).join(", ") + (list.length > 3 ? ` +${list.length - 3}` : "") : undefined);
  switch (name) {
    case "info":
      return { kind: "read", label: "Read Studio state" };
    case "explore":
      return { kind: "read", label: "Explore", detail: p.path ?? "place", path: p.path };
    case "search":
      return { kind: "read", label: "Search", detail: p.name ?? p.class ?? p.tag ?? p.attribute };
    case "grep":
      return { kind: "read", label: "Search scripts", detail: p.pattern };
    case "inspect":
      return { kind: "read", label: "Inspect", detail: p.path, path: p.path };
    case "script_read":
      return { kind: "read", label: "Read script", detail: p.path, path: p.path };
    case "set": {
      const edits = Array.isArray(p.edits) ? p.edits : [];
      return { kind: "change", label: `Change ${edits.length} instance${edits.length === 1 ? "" : "s"}`, detail: paths(edits.map((e: { path: string }) => e.path)), path: edits[0]?.path };
    }
    case "create": {
      const items = Array.isArray(p.items) ? p.items : [];
      return { kind: "change", label: "Create", detail: items.map((i: { name?: string; class: string }) => i.name ?? i.class).slice(0, 4).join(", "), path: items[0] ? `${items[0].parent ?? "Workspace"}.${items[0].name ?? items[0].class}` : undefined };
    }
    case "delete":
      return { kind: "change", label: "Delete", detail: paths(p.paths) };
    case "clone":
      return { kind: "change", label: "Clone", detail: p.path, path: p.path };
    case "script_write":
      return { kind: "script", label: p.source !== undefined ? "Write script" : "Edit script", detail: `${p.path}${Array.isArray(p.edits) ? `, ${p.edits.length} edit${p.edits.length === 1 ? "" : "s"}` : ""}`, path: p.path };
    case "run":
      return { kind: "run", label: "Run Luau", detail: firstLine(p.code) };
    case "playtest":
      return { kind: "test", label: p.mode === "run" ? "Run test" : "Play test", detail: `${p.duration ?? 10} s${p.server_code ? ", server probe" : ""}${p.client_code ? ", client probe" : ""}` };
    case "select":
      return { kind: "read", label: "Select", detail: paths(p.paths), path: p.paths?.[0] };
    case "camera":
      return { kind: "read", label: "Move camera", detail: p.focus ? `${p.focus}${p.view ? `, ${p.view}` : ""}` : undefined, path: p.focus };
    case "ui_kit":
      return { kind: "change", label: "Install UI kit", detail: p.parent ?? "ReplicatedStorage", path: `${p.parent ?? "ReplicatedStorage"}.CreatorzUI` };
    case "insert_asset":
      return { kind: "send", label: "Insert asset", detail: String(p.id) };
    case "register_animation":
    case "publish_animation":
      return { kind: "change", label: name === "register_animation" ? "Register animation" : "Publish animation", detail: p.path, path: p.path };
    case "wire_animations":
      return { kind: "change", label: "Wire animations", detail: p.path, path: p.path };
    case "outline":
      return { kind: "read", label: "Outline", detail: p.path ?? "Workspace", path: p.path };
    case "bounds":
      return { kind: "read", label: "Bounds", detail: p.path, path: p.path };
    case "terrain":
      return { kind: "change", label: `Terrain ${p.op ?? "read"}`, detail: p.material, path: undefined };
    case "tags":
      return { kind: "change", label: `Tags ${p.op ?? "list"}`, detail: (p.tags ?? []).join(", ") };
    case "place_audit":
      return { kind: "read", label: "Place audit", detail: p.path ?? "Workspace", path: p.path };
    case "open_script":
      return { kind: "read", label: "Open script", detail: p.path, path: p.path };
    case "import_animation":
      return { kind: "change", label: "Import animations", detail: p.target, path: p.target };
    case "undo":
    case "redo":
      return { kind: "change", label: name === "undo" ? "Undo" : "Redo" };
    default:
      return { kind: "read", label: name };
  }
}

function send(kind: "tree" | "asset" | "rpc", name: string, payload: unknown, timeout = RESULT_TIMEOUT, quiet = false): Promise<StudioResult> {
  const close = quiet ? undefined : trackActivity(describe(kind, name, payload));
  const job = sendRaw(kind, name, payload, timeout).then(
    (r) => (close?.(true, r.message), r),
    (e: unknown) => {
      close?.(false, e instanceof Error ? e.message : String(e));
      throw e;
    },
  );
  return kind === "rpc" ? job : job.finally(changed);
}

function sendRaw(kind: "tree" | "asset" | "rpc", name: string, payload: unknown, timeout: number): Promise<StudioResult> {
  return new Promise((resolve, reject) => {
    let id = "";
    let off: (() => void) | undefined;
    const done = (fn: () => void) => {
      clearTimeout(timer);
      off?.();
      fn();
    };
    const timer = setTimeout(() => done(() => reject(new Error("Roblox Studio did not answer in time."))), timeout);
    // the plugin can answer before invoke returns, so results seen early wait for the id
    const early = new Map<string, StudioResult>();
    const settle = (r: StudioResult) => done(() => (r.ok ? resolve(r) : reject(new Error(r.message))));
    void onStudioResult((r) => {
      if (id && r.id === id) settle(r);
      else if (!id) early.set(r.id, r);
    }).then((un) => {
      off = un;
      return ipc.studioSend(kind, name, asciiJson(payload)).then((sent) => {
        id = sent;
        const seen = early.get(sent);
        if (seen) settle(seen);
      });
    }).catch((e) => done(() => reject(e instanceof Error ? e : new Error(String(e)))));
  });
}

function cloudKey() {
  const r = useApp.getState().settings.roblox;
  return r.apiKey && r.creatorId ? r : null;
}

async function upload(assetType: "Model" | "Audio" | "Decal", displayName: string, fileName: string, mime: string, bytes: Uint8Array) {
  const key = cloudKey();
  if (!key) throw new Error("Add an Open Cloud key and a creator id in the Roblox Studio panel first.");
  const r = await ipc.robloxUploadAsset({
    apiKey: key.apiKey,
    assetType,
    displayName: displayName.slice(0, 50),
    description: "Created with Creatorz",
    creatorType: key.creatorType,
    creatorId: key.creatorId,
    fileName,
    mime,
    base64: bytesToBase64(bytes),
  });
  if (!r.assetId) throw new Error("Roblox did not return an asset id.");
  return r.assetId;
}

/** Methods that only read; anything else may have changed the place. */
const READS = new Set(["info", "explore", "search", "grep", "inspect", "script_read", "camera", "select", "open_script", "outline", "bounds", "place_audit"]);
const TERRAIN_READ = new Set(["read", "heights"]);

/** Fired after something may have changed in Studio, so open views can reload. */
export const STUDIO_CHANGED = "creatorz:studio-changed";
const changed = () => window.dispatchEvent(new Event(STUDIO_CHANGED));

/** One call to the plugin. Returns what the method returned. `quiet` keeps it out of the activity feed. */
export async function studioRpc(method: string, params: unknown, timeout = 120_000, quiet = false) {
  try {
    const r = await send("rpc", method, params ?? {}, timeout, quiet);
    return r.data;
  } finally {
    const op = (params as { op?: string } | undefined)?.op;
    const silent = READS.has(method) || (method === "terrain" && TERRAIN_READ.has(op ?? "read")) || (method === "tags" && op === "list");
    if (!silent) changed();
  }
}

export interface Placement {
  parent?: string;
  position?: number[];
}

const landed = (r: StudioResult) => {
  const path = (r.data as { path?: string } | undefined)?.path;
  return path ? `${r.message} At ${path}.` : r.message;
};

/**
 * Sends the whole asset. With an Open Cloud key an imported model goes up as a GLB, keeping skin weights
 * and textures. Otherwise it is rebuilt in Studio from an EditableMesh per bone.
 */
export async function sendAsset(project: Project, place: Placement = {}) {
  const name = project.meta.name;
  const clips = project.animations.filter((c) => Object.values(c.tracks).some((k) => k.length));
  const textured = project.parts.some((p) => p.shapes?.some((s) => s.mat.map));
  // A GLB carries colour + normal maps; the plugin tree (MeshPart + VertexColor) cannot. A textured
  // shape asset therefore takes the same Open Cloud path as an imported model.
  if ((project.model || textured) && cloudKey()) {
    const files = await buildExportFiles(project, "glb", { scale: useApp.getState().settings.export.studsPerVoxel, center: "bottom", includeAnimations: true, forward: "-z" });
    const main = files[0];
    const data = typeof main.data === "string" ? new TextEncoder().encode(main.data) : main.data;
    if (data.length > 20 * 1024 * 1024) throw new Error("This model is over the 20 MB upload limit.");
    const assetId = await upload("Model", name, main.name, "model/gltf-binary", data);
    const result = await send("asset", name, { assetId, ...place });
    const path = (result.data as { path?: string } | undefined)?.path;
    if (path && clips.length) {
      // The GLB keeps skin weights and textures, but its clips are not guaranteed to survive the
      // importer: rebuild the authored KeyframeSequences and wire them to whatever Animator it has.
      try {
        const imported = await importClips(project, path, undefined, true, useApp.getState().settings.export.studsPerVoxel || project.settings.studsPerVoxel || 0.25, undefined);
        const ids = imported.clips.map((c) => `${c.name} ${c.animationId}`).join(", ");
        return `${result.message} Clips imported exactly as authored: ${ids}. These ids work in this Studio; publish each clip for a published game.`;
      } catch (e) {
        return `${result.message} The model is in, but its clips could not be wired: ${e instanceof Error ? e.message : String(e)} Use studio_import_animation on the rig once it has an Animator.`;
      }
    }
    return landed(result);
  }
  const geometry = new Map<string, GeometryBucket[]>();
  shapeGeometry(project, geometry);
  await modelGeometry(project, geometry);
  const studsPerUnit = project.settings.studsPerVoxel || 0.25;
  const result = await send("tree", name, { ...projectTree(project, { studsPerUnit, geometry }), ...place });
  const path = (result.data as { path?: string } | undefined)?.path;
  if (path && clips.length) {
    try {
      const wired = (await studioRpc("wire_animations", { path }, 90_000)) as { clips?: { name: string; animationId: string }[] };
      const ids = (wired.clips ?? []).map((c) => `${c.name} ${c.animationId}`).join(", ");
      return `${result.message} Clips wired exactly as authored to the Animator: ${ids || "none"}. These ids work in this Studio; publish each clip for a published game.${textured ? " Custom textures are not carried by Part geometry: add an Open Cloud key or export the GLB to keep them." : ""}`;
    } catch (e) {
      return `${result.message} The clips are in AnimSaves but could not be registered: ${e instanceof Error ? e.message : String(e)}${textured ? " Custom textures are not carried by Part geometry: add an Open Cloud key or export the GLB to keep them." : ""}`;
    }
  }
  return `${landed(result)}${textured ? " Custom textures are not carried by Part geometry: add an Open Cloud key or export the GLB to keep them." : ""}`;
}

/**
 * Imports the project's clips into a rig, exactly as authored: same poses, times, easing, markers,
 * loop and priority. The plugin rebuilds each KeyframeSequence and wires the Animation.
 */
export async function importClips(
  project: Project,
  target: string | undefined,
  clip?: string,
  replace = true,
  studsPerUnit = project.settings.studsPerVoxel || 0.25,
  mapping?: Record<string, string>,
) {
  const parts = topoParts(project).filter((p) => p.visible);
  const wanted = clip?.trim().toLowerCase();
  const clips = project.animations.filter(
    (c) => (!wanted || c.name.toLowerCase() === wanted) && Object.values(c.tracks).some((k) => k.length),
  );
  if (!clips.length) throw new Error(wanted ? `No animation clip named "${clip}" in this project.` : "This project has no animation clips with keyframes.");
  const nodes = clips.map((c) => keyframeSequence(project, c, parts, studsPerUnit));
  return studioRpc("import_animation", { target, clips: nodes, replace, mapping }, 180_000) as Promise<{
    clips: { name: string; animationId: string; path: string; keyframes: number }[];
    animator: string;
    missingBones?: string[];
    note?: string;
  }>;
}

/** A short key for a texture, so the plugin uploads the same pixels only once. */
function textureKey(def: EffectDef, index: number, grid: number) {
  const text = JSON.stringify([def.layers[index], def.seed, grid]);
  let a = 0x811c9dc5, b = 0x1b873593;
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 16777619);
    b = Math.imul(b ^ text.charCodeAt(i), 0x5bd1e995);
  }
  return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`;
}

export async function sendEffect(project: Project, def: EffectDef, place: Placement = {}) {
  const bakes = new Map<number, LayerBake>();
  def.layers.forEach((layer, i) => {
    if (layer.type === "light") return;
    const animated = layer.type !== "particles" || layer.sprite === "fire" || layer.sprite === "smoke" || layer.sprite === "dust" || layer.sprite === "plasma" || layer.sprite === "wisp";
    const grid = animated ? (layer.type === "particles" ? 4 : 8) : 1;
    const tile = grid === 8 ? 128 : grid === 4 ? 160 : 192;
    const flat = layer.type === "shockwave" || layer.type === "decal";
    const b = bakeLayer(def, i, { grid: grid as 1 | 4 | 8, tile, view: flat ? "top" : "front" });
    bakes.set(i, { key: textureKey(def, i, grid), grid, width: b.width, height: b.height, rgba: bytesToBase64(b.rgba), radius: b.radius, seconds: b.seconds, flat });
  });
  const tree = effectTree(def, project.settings.studsPerVoxel || 0.25, bakes);
  return landed(await send("tree", def.name, { ...tree, ...place }));
}

export async function sendSound(def: SoundDef, place: Placement = {}) {
  const wav = encodeWav(await renderSound(def));
  const assetId = await upload("Audio", def.name, `${def.name.replace(/[^\w-]+/g, "_")}.wav`, "audio/wav", wav);
  const tree: TreeNode = { ClassName: "Sound", Name: def.name, Properties: { SoundId: `rbxassetid://${assetId}`, Volume: 1 } };
  return landed(await send("tree", def.name, { ...tree, ...(place.parent ? { parent: place.parent } : { into: "ReplicatedStorage" }) }));
}

const IMPORT_MAX_BYTES = 20 * 1024 * 1024;

/**
 * Imports a model file into the connected Studio as-is: the file is inspected (its contents
 * summarised for the agent), uploaded to Open Cloud with the MIME Roblox expects for its
 * format, then inserted with LoadAsset so meshes, scripts and references survive exactly.
 * Without an Open Cloud key, a .rbxmx is rebuilt from its parsed tree instead.
 */
/** Clean Studio instance name derived from a file name: spaces and punctuation become underscores, never leading digits. */
export function cleanImportName(fileName: string): string {
  const base = fileName.split(/[\\/]/).pop()?.replace(/\.[^.]+$/, "") ?? "Imported";
  const cleaned = base.replace(/[^A-Za-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "").replace(/^([0-9])/, "M_$1");
  return cleaned || "Imported";
}

export async function importFileToStudio(fileName: string, bytes: Uint8Array, place: Placement = {}): Promise<{ info: ImportedFileInfo; message: string }> {
  const info = await inspectImportFile(fileName, bytes);
  const name = cleanImportName(fileName);
  const mime = CLOUD_MIME[info.format];
  if (mime) {
    if (bytes.length > IMPORT_MAX_BYTES) throw new Error(`${fileName} is over the 20 MB upload limit.`);
    if (cloudKey()) {
      const assetId = await upload("Model", name, fileName.split(/[\\/]/).pop() ?? fileName, mime, bytes);
      const result = await send("asset", name, { assetId, ...place });
      return { info, message: `${landed(result)} Uploaded as asset ${assetId}.` };
    }
    if (!info.tree) throw new Error(`Importing a .${info.format} file needs an Open Cloud key (Roblox panel: API key + creator id). Only .rbxmx can be rebuilt without one.`);
  } else if (info.format === "unknown") {
    throw new Error(info.notes[0] ?? "Unsupported file format.");
  }
  // Tree fallback (.rbxmx without a key, or .obj/.stl/.ply rebuilt as a Creatorz project)
  if (info.format === "obj" || info.format === "stl" || info.format === "ply") {
    const project = await importModelFile(fileName, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
    return { info, message: `${await sendAsset(project, place)} (rebuilt as a Creatorz project and sent as an EditableMesh tree)` };
  }
  if (!info.tree) throw new Error(`Could not import ${fileName}: no tree and no Open Cloud key.`);
  const result = await send("tree", name, { ...info.tree, ...place });
  return { info, message: `${landed(result)} (rebuilt from the parsed .rbxmx tree; add an Open Cloud key to upload the file itself)` };
}
