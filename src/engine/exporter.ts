import type { Project } from "../core/types";
import { exportProject, FORMATS, safeFileName, type ExportFile, type ExportFormat, type ExportOptions } from "../core/export";
import { bytesToBase64, textBytes } from "../core/png";
import { renderViews } from "./render";
import { exportMeshProject } from "./meshExport";
import { shapeCount } from "../core/project";
import { browserDownload, ipc, isTauri } from "../lib/ipc";
import { renderShowcase } from "./showcase";

export async function buildExportFiles(
  project: Project,
  format: ExportFormat,
  options: Partial<ExportOptions> = {},
  onVideoProgress?: (fraction: number, label: string) => void,
): Promise<ExportFile[]> {
  if (format === "webm") {
    const bytes = await renderShowcase(project, {
      fps: options.fps ?? 30,
      width: options.videoWidth ?? 1280,
      height: options.videoHeight ?? 720,
      clipSeconds: options.videoClipSeconds ?? 5,
      titleCard: options.videoTitle !== false,
      outro: options.videoOutro !== false,
      onProgress: onVideoProgress,
    });
    return [{ name: `${safeFileName(project.meta.name)}_showcase.webm`, data: bytes, mime: "video/webm" }];
  }
  if (format === "png") {
    const r = await renderViews(project, { views: ["iso"], size: 1024, labels: false, transparent: true, grid: false });
    const bin = atob(r.base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return [{ name: `${safeFileName(project.meta.name)}.png`, data: bytes, mime: "image/png" }];
  }
  // Low Poly / Normal assets (any mesh shape) go through the three.js exporters
  if ((shapeCount(project) > 0 || project.model) && format !== "creatorz") return exportMeshProject(project, format, options);
  return exportProject(project, format, options);
}

function sep(path: string) {
  return path.includes("\\") ? "\\" : "/";
}

export function joinPath(dir: string, name: string) {
  const s = sep(dir);
  return dir.endsWith(s) ? dir + name : dir + s + name;
}

export function splitPath(path: string): { dir: string; file: string } {
  const i = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  return i < 0 ? { dir: "", file: path } : { dir: path.slice(0, i), file: path.slice(i + 1) };
}

/**
 * Writes export files. When `targetPath` is given, the main file takes that name and companion files
 * are renamed with the same stem in the same folder.
 */
export async function writeExport(files: ExportFile[], opts: { dir?: string; targetPath?: string }): Promise<string[]> {
  if (!isTauri) {
    for (const f of files) browserDownload(f.name, f.data, f.mime);
    return files.map((f) => f.name);
  }
  let dir = opts.dir;
  let renamed = files;
  if (opts.targetPath) {
    const { dir: d, file } = splitPath(opts.targetPath);
    dir = d;
    const stem = file.replace(/\.[^.]+$/, "");
    const origStem = files[0].name.replace(/\.[^.]+$/, "");
    renamed = files.map((f, i) => ({
      ...f,
      name: i === 0 ? file : f.name.startsWith(origStem) ? stem + f.name.slice(origStem.length) : f.name,
    }));
    // keep references inside OBJ/MTL consistent with the renamed files
    renamed = renamed.map((f) =>
      typeof f.data === "string" && (f.name.endsWith(".obj") || f.name.endsWith(".mtl")) ? { ...f, data: f.data.split(origStem).join(stem) } : f,
    );
  }
  if (!dir) {
    const paths = await ipc.appPaths();
    dir = paths?.exports ?? ".";
  }
  return ipc.writeFiles(
    dir,
    renamed.map((f) => ({ name: f.name, base64: typeof f.data === "string" ? bytesToBase64(textBytes(f.data)) : bytesToBase64(f.data) })),
  );
}

export function formatInfo(id: ExportFormat) {
  return FORMATS.find((f) => f.id === id)!;
}
