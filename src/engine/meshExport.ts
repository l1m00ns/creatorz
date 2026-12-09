import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { OBJExporter } from "three/examples/jsm/exporters/OBJExporter.js";
import { STLExporter } from "three/examples/jsm/exporters/STLExporter.js";
import { PLYExporter } from "three/examples/jsm/exporters/PLYExporter.js";
import type { Project } from "../core/types";
import { bakeClip, eulerToQuat } from "../core/anim";
import { DEFAULT_EXPORT_OPTIONS, FORMATS, safeFileName, type ExportFile, type ExportFormat, type ExportOptions } from "../core/export";
import { buildProjectGroup } from "./geometry";
import { preloadShapeTextures } from "./shapes";

/**
 * Export of Low Poly / Normal assets (and any project with mesh shapes) through the three.js
 * exporters: glTF/GLB with the part hierarchy and baked animations, OBJ + MTL, STL and PLY.
 */

export const MESH_FORMATS = new Set<ExportFormat>(["glb", "gltf", "obj", "stl", "ply", "png", "webm", "creatorz"]);

const hex = (c: THREE.Color) => c.getHexString();

function prepareScene(project: Project, opts: ExportOptions) {
  const built = buildProjectGroup(project, new Map(), { ao: false });
  const names = new Map<string, string>();
  for (const part of project.parts) {
    const node = built.nodes.get(part.id);
    if (!node) continue;
    // track bindings need clean, unique node names
    let name = THREE.PropertyBinding.sanitizeNodeName(part.name) || "Part";
    while ([...names.values()].includes(name)) name += "_";
    node.name = name;
    names.set(part.id, name);
  }
  const root = new THREE.Group();
  root.name = safeFileName(project.meta.name) || "Asset";
  const holder = new THREE.Group();
  holder.add(built.root);
  root.add(holder);
  built.root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(built.root);
  if (!box.isEmpty() && opts.center !== "none") {
    const c = box.getCenter(new THREE.Vector3());
    holder.position.set(-c.x, opts.center === "bottom" ? -box.min.y : -c.y, -c.z);
  }
  if (opts.forward === "+z") root.rotation.y = Math.PI;
  root.scale.setScalar(opts.scale);
  root.updateMatrixWorld(true);
  return { root, built, names };
}

function animationClips(project: Project, built: ReturnType<typeof buildProjectGroup>, names: Map<string, string>, fps: number) {
  const clips: THREE.AnimationClip[] = [];
  for (const clip of project.animations) {
    const baked = bakeClip(project, clip, fps);
    const tracks: THREE.KeyframeTrack[] = [];
    for (const t of baked.tracks) {
      const part = project.parts.find((p) => p.id === t.partId);
      const node = built.nodes.get(t.partId);
      const name = names.get(t.partId);
      if (!part || !node || !name) continue;
      const parent = part.parentId ? project.parts.find((p) => p.id === part.parentId) : undefined;
      const base = parent ? parent.pivot : [0, 0, 0];
      const pos: number[] = [];
      const rot: number[] = [];
      const scl: number[] = [];
      for (const pose of t.poses) {
        pos.push(part.pivot[0] - base[0] + pose.position[0], part.pivot[1] - base[1] + pose.position[1], part.pivot[2] - base[2] + pose.position[2]);
        rot.push(...eulerToQuat(pose.rotation));
        scl.push(...pose.scale);
      }
      tracks.push(new THREE.VectorKeyframeTrack(`${name}.position`, t.times, pos));
      tracks.push(new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, t.times, rot));
      tracks.push(new THREE.VectorKeyframeTrack(`${name}.scale`, t.times, scl));
    }
    if (tracks.length) clips.push(new THREE.AnimationClip(clip.name, clip.duration, tracks));
  }
  return clips;
}

/** Bake material colors into a vertex color attribute (PLY and vertex-colored OBJ readers). */
function withVertexColors(root: THREE.Object3D) {
  const clone = root.clone(true);
  clone.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const g = m.geometry.clone();
    if (!g.getAttribute("color")) {
      const c = ((Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial).color ?? new THREE.Color(0xffffff);
      const n = g.getAttribute("position").count;
      const arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
      g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
    }
    m.geometry = g;
  });
  return clone;
}

export async function exportMeshProject(project: Project, format: ExportFormat, options: Partial<ExportOptions> = {}): Promise<ExportFile[]> {
  const info = FORMATS.find((f) => f.id === format);
  if (!info) throw new Error(`Unknown export format "${format}"`);
  if (!MESH_FORMATS.has(format))
    throw new Error(`${info.label} only works for Pixel (voxel) assets. Export Low Poly / Normal assets as GLB (Roblox 3D Importer, Blender, Unity, Godot), OBJ, STL or PLY.`);
  const opts: ExportOptions = { ...DEFAULT_EXPORT_OPTIONS, scale: info.defaultScale, ...options };
  const stem = safeFileName(project.meta.name);
  // GLTFExporter reads texture.image: make sure every procedural map is decoded before building.
  if (format === "glb" || format === "gltf") await preloadShapeTextures(project);
  const { root, built, names } = prepareScene(project, opts);
  try {
    switch (format) {
      case "glb":
      case "gltf": {
        const animations = opts.includeAnimations ? animationClips(project, built, names, opts.fps) : [];
        const result = await new GLTFExporter().parseAsync(root, { binary: format === "glb", animations, onlyVisible: opts.onlyVisible });
        return format === "glb"
          ? [{ name: `${stem}.glb`, data: new Uint8Array(result as ArrayBuffer), mime: "model/gltf-binary" }]
          : [{ name: `${stem}.gltf`, data: JSON.stringify(result), mime: "model/gltf+json" }];
      }
      case "obj": {
        // one named material per color so the MTL carries every color
        const mats = new Map<string, THREE.MeshStandardMaterial>();
        root.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          const src = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
          const key = `m_${hex(src.color)}_${Math.round((src.metalness ?? 0) * 10)}_${src.emissive ? hex(src.emissive) : "0"}`;
          if (!mats.has(key)) {
            const c = src.clone();
            c.name = key;
            mats.set(key, c);
          }
          m.material = mats.get(key)!;
        });
        const obj = `mtllib ${stem}.mtl\n` + new OBJExporter().parse(root);
        const mtl = [...mats.values()]
          .map((m) => {
            const e = m.emissive && m.emissiveIntensity ? m.emissive.clone().multiplyScalar(Math.min(1, m.emissiveIntensity)) : new THREE.Color(0, 0, 0);
            return `newmtl ${m.name}\nKd ${m.color.r.toFixed(4)} ${m.color.g.toFixed(4)} ${m.color.b.toFixed(4)}\nKa 0 0 0\nKs ${(m.metalness * 0.5).toFixed(3)} ${(m.metalness * 0.5).toFixed(3)} ${(m.metalness * 0.5).toFixed(3)}\nKe ${e.r.toFixed(4)} ${e.g.toFixed(4)} ${e.b.toFixed(4)}\nd ${m.opacity.toFixed(3)}\nillum 2\n`;
          })
          .join("\n");
        return [
          { name: `${stem}.obj`, data: obj, mime: "text/plain" },
          { name: `${stem}.mtl`, data: mtl, mime: "text/plain" },
        ];
      }
      case "stl": {
        const view = new STLExporter().parse(root, { binary: true }) as DataView;
        return [{ name: `${stem}.stl`, data: new Uint8Array(view.buffer, view.byteOffset, view.byteLength), mime: "model/stl" }];
      }
      case "ply": {
        const colored = withVertexColors(root);
        const data = await new Promise<ArrayBuffer>((resolve) => new PLYExporter().parse(colored, (r) => resolve(r as ArrayBuffer), { binary: true }));
        return [{ name: `${stem}.ply`, data: new Uint8Array(data), mime: "application/octet-stream" }];
      }
      default:
        throw new Error(`${info.label} is not a mesh export`);
    }
  } finally {
    built.dispose();
  }
}
