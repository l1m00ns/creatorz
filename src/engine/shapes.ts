import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { AssetMode, MeshShape, Part } from "../core/types";
import { segmentsFor } from "../core/mesh";

/** three.js geometry and materials for mesh shapes (Low Poly / Normal modes). */

const DEG = Math.PI / 180;

function wedgeGeometry(w: number, h: number, d: number) {
  // ramp: full height at the back (-z... +z), sloping down to the front
  const x = w / 2, y = h / 2, z = d / 2;
  const v = [
    [-x, -y, -z], [x, -y, -z], [x, -y, z], [-x, -y, z], // bottom
    [-x, y, z], [x, y, z], // top back edge
  ];
  const faces = [
    [0, 1, 2, 3].reverse(), // bottom (facing down)
    [3, 2, 5, 4], // back wall
    [0, 4, 5, 1], // slope
    [0, 3, 4], // left
    [1, 5, 2], // right
  ];
  return polyGeometry(v.flat(), faces);
}

/** Geometry from a vertex list and polygon faces (fan triangulation). */
function polyGeometry(vertices: number[], faces: number[][]) {
  const idx: number[] = [];
  for (const f of faces) for (let i = 1; i < f.length - 1; i++) idx.push(f[0], f[i], f[i + 1]);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  g.setIndex(idx);
  return g;
}

function shapeFromPoints(points: [number, number][], holes?: [number, number][][]) {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const h of holes ?? []) shape.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
  return shape;
}

/** Deterministic pseudo-random in [-1, 1] from a position (same vertex → same offset). */
function hash3(x: number, y: number, z: number, seed: number) {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + seed * 19.19) * 43758.5453;
  return (s - Math.floor(s)) * 2 - 1;
}

function applyJitter(g: THREE.BufferGeometry, amount: number, seed: number) {
  g.deleteAttribute("normal");
  g.deleteAttribute("uv");
  const merged = mergeVertices(g, 1e-4);
  const p = merged.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    p.setXYZ(i, x + hash3(x, y, z, seed) * amount, y + hash3(y, z, x, seed + 1) * amount, z + hash3(z, x, y, seed + 2) * amount);
  }
  return merged;
}

export function shapeGeometry(s: MeshShape, mode: AssetMode): THREE.BufferGeometry {
  const seg = segmentsFor(s.kind, mode, s.segments);
  const arc = (s.arc ?? 360) * DEG;
  const low = mode !== "normal";
  let g: THREE.BufferGeometry;
  switch (s.kind) {
    case "box": {
      // In Normal mode every visible box gets a small default chamfer: perfectly sharp edges are the
      // main reason primitives read as cheap under smooth lighting. An explicit bevel still wins.
      const auto = mode === "normal" ? Math.min(0.12, Math.min(...s.size!) * 0.08) : 0;
      const bevel = s.bevel ?? auto;
      g = bevel > 0.0001 ? new RoundedBoxGeometry(s.size![0], s.size![1], s.size![2], low ? 1 : 3, bevel) : new THREE.BoxGeometry(...s.size!);
      break;
    }
    case "sphere":
      g = low ? new THREE.IcosahedronGeometry(s.radius!, Math.min(3, s.detail ?? 1)) : new THREE.SphereGeometry(s.radius!, seg, Math.max(6, s.detail ?? Math.round(seg * 0.7)));
      break;
    case "cylinder":
      g = new THREE.CylinderGeometry(s.radiusTop!, s.radiusBottom!, s.height!, seg, 1, false, 0, arc);
      break;
    case "cone":
      g = new THREE.ConeGeometry(s.radius!, s.height!, seg, 1, false, 0, arc);
      break;
    case "capsule":
      g = new THREE.CapsuleGeometry(s.radius!, s.length!, low ? 2 : 8, seg);
      break;
    case "torus":
      g = new THREE.TorusGeometry(s.radius!, s.tube!, low ? Math.max(3, Math.round(seg / 1.5)) : Math.max(8, seg), low ? Math.max(6, seg + 4) : Math.max(24, seg * 3), arc);
      break;
    case "wedge":
      g = wedgeGeometry(...s.size!);
      break;
    case "pyramid":
      g = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4).scale(s.size![0], s.size![1], s.size![2]);
      break;
    case "plane":
      g = new THREE.PlaneGeometry(s.size![0], s.size![1]);
      break;
    case "extrude": {
      const bevel = s.bevel ?? 0;
      g = new THREE.ExtrudeGeometry(shapeFromPoints(s.points!, s.holes), {
        depth: s.depth!,
        bevelEnabled: bevel > 0,
        bevelSize: bevel,
        bevelThickness: bevel,
        bevelSegments: low ? 1 : 4,
        curveSegments: low ? 4 : 18,
      }).translate(0, 0, -s.depth! / 2);
      break;
    }
    case "lathe":
      g = new THREE.LatheGeometry(s.points!.map(([r, y]) => new THREE.Vector2(r, y)), seg, 0, arc);
      break;
    case "mesh":
      g = polyGeometry(s.vertices!, s.faces!);
      break;
  }
  if (s.jitter) g = applyJitter(g, s.jitter, s.seed ?? 1);
  // Custom meshes are authored as hard-surface pieces: smooth them only when asked explicitly.
  const flat = s.mat.flat ?? (low || s.kind === "mesh");
  if (flat) g = g.index ? g.toNonIndexed() : g;
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

const materials = new Map<string, THREE.MeshStandardMaterial>();
const textures = new Map<string, { texture: THREE.Texture; ready: Promise<THREE.Texture> }>();
const textureReadyListeners = new Set<() => void>();

/** Viewport hook: demand rendering must redraw once an asynchronously loaded map is decoded. */
export function onShapeTextureReady(fn: () => void) {
  textureReadyListeners.add(fn);
  return () => {
    textureReadyListeners.delete(fn);
  };
}

/** One texture object per image + repeat, created immediately and resolved once the PNG is decoded. */
function textureFor(url: string, srgb: boolean, repeat: [number, number]): THREE.Texture {
  const key = `${srgb ? "srgb" : "linear"}|${repeat[0]}x${repeat[1]}|${url}`;
  const hit = textures.get(key);
  if (hit) return hit.texture;
  let resolveReady!: (t: THREE.Texture) => void;
  const ready = new Promise<THREE.Texture>((resolve) => (resolveReady = resolve));
  let texture!: THREE.Texture;
  const configure = (t: THREE.Texture) => {
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
    t.anisotropy = 8;
    t.needsUpdate = true;
  };
  texture = new THREE.TextureLoader().load(
    url,
    (t) => {
      configure(t);
      resolveReady(t);
      for (const fn of textureReadyListeners) fn();
    },
    undefined,
    () => resolveReady(texture),
  );
  configure(texture);
  textures.set(key, { texture, ready });
  return texture;
}

/** Decode every texture used by the project before an export that must embed the images. */
export async function preloadShapeTextures(project: { parts: { shapes?: MeshShape[] }[] }): Promise<void> {
  const waiting: Promise<THREE.Texture>[] = [];
  for (const part of project.parts)
    for (const shape of part.shapes ?? []) {
      const uv = shape.mat.uvScale ?? [1, 1];
      if (shape.mat.map) {
        const key = `srgb|${uv[0]}x${uv[1]}|${shape.mat.map}`;
        textureFor(shape.mat.map, true, uv);
        waiting.push(textures.get(key)!.ready);
      }
      if (shape.mat.normalMap) {
        const key = `linear|${uv[0]}x${uv[1]}|${shape.mat.normalMap}`;
        textureFor(shape.mat.normalMap, false, uv);
        waiting.push(textures.get(key)!.ready);
      }
    }
  await Promise.all(waiting);
}

export function shapeMaterial(s: MeshShape, mode: AssetMode): THREE.MeshStandardMaterial {
  const m = s.mat;
  const low = mode !== "normal";
  const mirrored = s.scale[0] * s.scale[1] * s.scale[2] < 0;
  const uv = m.uvScale ?? [1, 1];
  const key = [m.color, m.roughness, m.metalness, m.emissive, m.emissiveIntensity, m.opacity, m.flat ?? low, low, mirrored || s.kind === "plane" || s.kind === "lathe" || !!s.arc, m.map ?? "", m.normalMap ?? "", uv[0], uv[1]].join("|");
  let mat = materials.get(key);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({
      color: m.color,
      roughness: m.roughness ?? (low ? 0.82 : 0.45),
      metalness: m.metalness ?? 0,
      emissive: m.emissive ?? 0x000000,
      emissiveIntensity: m.emissive !== undefined ? m.emissiveIntensity ?? 1.4 : 0,
      transparent: (m.opacity ?? 1) < 1,
      opacity: m.opacity ?? 1,
      depthWrite: (m.opacity ?? 1) >= 1,
      flatShading: m.flat ?? low,
      side: mirrored || s.kind === "plane" || s.kind === "lathe" || s.arc ? THREE.DoubleSide : THREE.FrontSide,
      envMapIntensity: low ? 0.9 : 1.15,
      normalScale: m.normalMap ? new THREE.Vector2(1, 1) : undefined,
    });
    if (m.map) mat.map = textureFor(m.map, true, uv);
    if (m.normalMap) mat.normalMap = textureFor(m.normalMap, false, uv);
    materials.set(key, mat);
  }
  return mat;
}

export function disposeShapeMaterials() {
  for (const mat of materials.values()) mat.dispose();
  for (const entry of textures.values()) entry.texture.dispose();
  materials.clear();
  textures.clear();
}

/** A positioned mesh for one shape (geometry owned by the caller). */
export function shapeMesh(s: MeshShape, mode: AssetMode, partId: string): THREE.Mesh {
  const mesh = new THREE.Mesh(shapeGeometry(s, mode), shapeMaterial(s, mode));
  mesh.position.set(...s.position);
  mesh.rotation.set(s.rotation[0] * DEG, s.rotation[1] * DEG, s.rotation[2] * DEG, "XYZ");
  mesh.scale.set(...s.scale);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = s.name ?? s.kind;
  mesh.userData = { partId, shapeId: s.id };
  return mesh;
}

export function partShapeMeshes(part: Part, mode: AssetMode): THREE.Mesh[] {
  return (part.shapes ?? []).map((s) => shapeMesh(s, mode, part.id));
}
