import type { Project } from "../types";
import { serializeProject } from "../project";
import { buildGLTF } from "./gltf";
import { buildOBJ, buildPLY, buildSTL, buildVOX } from "./mesh";
import { buildLua, buildRbxmxRig, buildRbxmxStatic } from "./roblox";
import { DEFAULT_EXPORT_OPTIONS, safeFileName, type ExportFile, type ExportFormat, type ExportOptions } from "./common";

export * from "./common";

export interface FormatInfo {
  id: ExportFormat;
  label: string;
  ext: string;
  description: string;
  roblox?: boolean;
  animations?: boolean;
  defaultScale: number;
  group: "Roblox" | "3D mesh" | "Voxel" | "Other" | "Video";
}

export const FORMATS: FormatInfo[] = [
  { id: "rbxmx_rig", label: "Roblox rig + animations", ext: "rbxmx", group: "Roblox", roblox: true, animations: true, defaultScale: 0.25, description: "Animatable Model (Motor6D bones, AnimationController) with KeyframeSequences in AnimSaves — open in the Animation Editor." },
  { id: "rbxmx", label: "Roblox model (Parts)", ext: "rbxmx", group: "Roblox", roblox: true, defaultScale: 0.25, description: "Static Model of anchored Parts (greedy-merged boxes). Drag & drop into Studio." },
  { id: "lua", label: "Roblox Lua builder", ext: "lua", group: "Roblox", roblox: true, animations: true, defaultScale: 0.25, description: "Script that rebuilds the asset (and rig/animations) from the Studio Command Bar." },
  { id: "glb", label: "glTF Binary (.glb)", ext: "glb", group: "3D mesh", animations: true, defaultScale: 0.1, description: "Best for Roblox 3D Importer, Blender, Unity, Godot, web. Palette texture + node hierarchy + animations." },
  { id: "gltf", label: "glTF (.gltf)", ext: "gltf", group: "3D mesh", animations: true, defaultScale: 0.1, description: "Text glTF with embedded buffers." },
  { id: "obj", label: "Wavefront OBJ", ext: "obj", group: "3D mesh", defaultScale: 0.1, description: "OBJ + MTL + palette PNG (also vertex colors). Universal, static." },
  { id: "stl", label: "STL (3D print)", ext: "stl", group: "3D mesh", defaultScale: 1, description: "Binary STL, watertight voxel surface — ready for slicers." },
  { id: "ply", label: "PLY (vertex colors)", ext: "ply", group: "3D mesh", defaultScale: 0.1, description: "Binary PLY with per-vertex colors." },
  { id: "vox", label: "MagicaVoxel (.vox)", ext: "vox", group: "Voxel", defaultScale: 1, description: "Edit further in MagicaVoxel / Goxel (max 256³, 255 colors)." },
  { id: "png", label: "PNG render", ext: "png", group: "Other", defaultScale: 1, description: "High-resolution transparent render of the current view angle (iso)." },
  { id: "webm", label: "Showcase video (.webm)", ext: "webm", group: "Video", animations: true, defaultScale: 1, description: "Automatic presentation: title card, every animation with its effects, end card. Pick a format, fps and time per clip; Creatorz records everything." },
  { id: "creatorz", label: "Creatorz project (.crz)", ext: "crz", group: "Other", animations: true, defaultScale: 1, description: "Full project (parts, pivots, animations, sounds and effects) in one .crz file to reopen or share." },
];

export function exportProject(
  project: Project,
  format: ExportFormat,
  options: Partial<ExportOptions> = {},
): ExportFile[] {
  const info = FORMATS.find((f) => f.id === format);
  if (!info) throw new Error(`Unknown export format "${format}"`);
  const opts: ExportOptions = { ...DEFAULT_EXPORT_OPTIONS, scale: info.defaultScale, ...options };
  if (info.roblox) opts.forward = "-z";
  switch (format) {
    case "glb":
      return buildGLTF(project, opts, true);
    case "gltf":
      return buildGLTF(project, opts, false);
    case "obj":
      return buildOBJ(project, opts);
    case "stl":
      return buildSTL(project, opts);
    case "ply":
      return buildPLY(project, opts);
    case "vox":
      return buildVOX(project, opts);
    case "rbxmx":
      return buildRbxmxStatic(project, opts);
    case "rbxmx_rig":
      return buildRbxmxRig(project, opts);
    case "lua":
      return buildLua(project, opts);
    case "creatorz":
      return [{ name: `${safeFileName(project.meta.name)}.crz`, data: JSON.stringify(serializeProject(project)), mime: "application/json" }];
    case "png":
      throw new Error("PNG export is handled by the renderer");
    case "webm":
      throw new Error("Video export is handled by the showcase recorder");
  }
}
