import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { PLYLoader } from "three/examples/jsm/loaders/PLYLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import type { AnimationClip, Keyframe, ModelMaterial, ModelMesh, Part, Project, Vec3 } from "../core/types";
import { createPart, createProject, sanitizeName, uid, uniqueName } from "../core/project";

/**
 * Turns a 3D file into a Creatorz project: geometry is baked in bind pose (world units, Y up,
 * facing -Z, standing on y = 0), bones and animated nodes become parts, clips become tracks.
 */

export const IMPORT_EXTENSIONS = ["glb", "gltf", "fbx", "obj", "stl", "ply"];
export const IMPORT_ACCEPT = IMPORT_EXTENSIONS.map((e) => `.${e}`).join(",");

/** Height of an imported model in grid units. */
const TARGET_SIZE = 32;
const MAX_TEXTURE = 1024;
const SAMPLE_FPS = 30;
const MAX_RIGID_PARTS = 64;

interface Loaded {
  root: THREE.Object3D;
  animations: THREE.AnimationClip[];
  /** glTF and FBX characters conventionally face +Z */
  facesPlusZ: boolean;
}

let draco: DRACOLoader | null = null;

async function loadFile(name: string, buffer: ArrayBuffer): Promise<Loaded> {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  switch (ext) {
    case "glb":
    case "gltf": {
      const loader = new GLTFLoader();
      draco ??= new DRACOLoader().setDecoderPath("/draco/");
      loader.setDRACOLoader(draco);
      loader.setMeshoptDecoder(MeshoptDecoder);
      const gltf = await loader.parseAsync(buffer, "");
      return { root: gltf.scene, animations: gltf.animations, facesPlusZ: true };
    }
    case "fbx": {
      const root = new FBXLoader().parse(buffer, "");
      return { root, animations: root.animations ?? [], facesPlusZ: true };
    }
    case "obj":
      return { root: new OBJLoader().parse(new TextDecoder().decode(buffer)), animations: [], facesPlusZ: false };
    case "stl": {
      const geo = new STLLoader().parse(buffer);
      return { root: new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xb8bcc4 })), animations: [], facesPlusZ: false };
    }
    case "ply": {
      const geo = new PLYLoader().parse(buffer);
      if (!geo.index && !geo.getAttribute("normal")) geo.computeVertexNormals();
      const hasColor = !!geo.getAttribute("color");
      return { root: new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: hasColor ? 0xffffff : 0xb8bcc4, vertexColors: hasColor })), animations: [], facesPlusZ: false };
    }
    default:
      throw new Error(`Unsupported file type ".${ext}". Use ${IMPORT_EXTENSIONS.map((e) => `.${e}`).join(", ")}.`);
  }
}

function textureToDataUrl(tex: THREE.Texture | null | undefined): string | undefined {
  const img = tex?.image as (CanvasImageSource & { width: number; height: number }) | undefined;
  if (!img || !img.width) return undefined;
  try {
    const k = Math.min(1, MAX_TEXTURE / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.width * k));
    c.height = Math.max(1, Math.round(img.height * k));
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/png");
  } catch {
    return undefined;
  }
}

function convertMaterial(m: THREE.Material, id: string): ModelMaterial {
  const s = m as THREE.MeshStandardMaterial & { shininess?: number };
  const emissive = s.emissive?.getHex();
  return {
    id,
    name: m.name || "Material",
    color: s.map ? 0xffffff : s.color?.getHex() ?? 0xcccccc,
    roughness: s.roughness ?? (s.shininess !== undefined ? 1 - Math.min(1, s.shininess / 100) : 0.7),
    metalness: s.metalness ?? 0,
    emissive: emissive ? emissive : undefined,
    emissiveIntensity: emissive ? s.emissiveIntensity ?? 1 : undefined,
    opacity: m.transparent ? m.opacity : 1,
    doubleSided: m.side === THREE.DoubleSide,
    flat: s.flatShading || undefined,
    map: textureToDataUrl(s.map),
    normalMap: textureToDataUrl(s.normalMap),
  };
}

/** Removes keys that a straight line between their neighbours already reproduces. */
function simplifyTrack(keys: Keyframe[], eps = 0.15) {
  if (keys.length <= 2) return keys;
  const dist = (k: Keyframe, a: Keyframe, b: Keyframe) => {
    const u = (k.time - a.time) / (b.time - a.time);
    let d = 0;
    for (let i = 0; i < 3; i++) {
      d = Math.max(d, Math.abs(k.rotation[i] - (a.rotation[i] + (b.rotation[i] - a.rotation[i]) * u)));
      d = Math.max(d, Math.abs(k.position[i] - (a.position[i] + (b.position[i] - a.position[i]) * u)) * 8);
      d = Math.max(d, Math.abs(k.scale[i] - (a.scale[i] + (b.scale[i] - a.scale[i]) * u)) * 60);
    }
    return d;
  };
  const keep = new Set([0, keys.length - 1]);
  const stack: [number, number][] = [[0, keys.length - 1]];
  while (stack.length) {
    const [lo, hi] = stack.pop()!;
    let worst = -1;
    let at = -1;
    for (let i = lo + 1; i < hi; i++) {
      const d = dist(keys[i], keys[lo], keys[hi]);
      if (d > worst) {
        worst = d;
        at = i;
      }
    }
    if (worst > eps) {
      keep.add(at);
      stack.push([lo, at], [at, hi]);
    }
  }
  return keys.filter((_, i) => keep.has(i));
}

export async function importModelFile(fileName: string, buffer: ArrayBuffer): Promise<Project> {
  const { root, animations, facesPlusZ } = await loadFile(fileName, buffer);
  root.updateMatrixWorld(true);

  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.geometry?.getAttribute("position")) meshes.push(m);
  });
  if (!meshes.length) throw new Error("This file contains no mesh.");

  /** Matrix that brings a vertex of this mesh to the model's bind pose. */
  const bindOf = (m: THREE.Mesh) => ((m as THREE.SkinnedMesh).isSkinnedMesh ? (m as THREE.SkinnedMesh).bindMatrix : m.matrixWorld);

  // ---- normalization: scale to size, stand on the ground, centered, facing -Z
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  for (const m of meshes) {
    const pos = m.geometry.getAttribute("position");
    const bind = bindOf(m);
    const step = Math.max(1, Math.floor(pos.count / 20000));
    for (let i = 0; i < pos.count; i += step) box.expandByPoint(v.fromBufferAttribute(pos, i).applyMatrix4(bind));
  }
  const size = box.getSize(new THREE.Vector3());
  const scale = TARGET_SIZE / (Math.max(size.x, size.y, size.z) || 1);
  const center = box.getCenter(new THREE.Vector3());
  const N = new THREE.Matrix4()
    .makeRotationY(facesPlusZ ? Math.PI : 0)
    .multiply(new THREE.Matrix4().makeScale(scale, scale, scale))
    .multiply(new THREE.Matrix4().makeTranslation(-center.x, -box.min.y, -center.z));
  const Ninv = N.clone().invert();

  const project = createProject(fileName.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim() || "Imported model", "normal");
  project.settings.studio = "animatorz";
  project.parts = [];

  // ---- nodes that become parts: every bone, and rigid meshes
  const skinned = meshes.filter((m) => (m as THREE.SkinnedMesh).isSkinnedMesh) as THREE.SkinnedMesh[];
  const rigid = meshes.filter((m) => !(m as THREE.SkinnedMesh).isSkinnedMesh);
  const boneInverse = new Map<THREE.Object3D, THREE.Matrix4>();
  for (const m of skinned)
    m.skeleton.bones.forEach((b, i) => {
      if (!boneInverse.has(b)) boneInverse.set(b, m.skeleton.boneInverses[i]);
    });
  // many rigid meshes without animation are one object: keep them in a single part
  const rigidAsParts = rigid.length <= MAX_RIGID_PARTS || animations.length > 0;
  const nodes: THREE.Object3D[] = [...boneInverse.keys()];
  const restWorld = new Map<THREE.Object3D, THREE.Matrix4>();
  if (rigidAsParts) for (const m of rigid) nodes.push(m);
  for (const n of nodes) restWorld.set(n, n.matrixWorld.clone());
  const nodeSet = new Set(nodes);

  const partOf = new Map<THREE.Object3D, Part>();
  const cleanName = (n: string, fallback: string) => sanitizeName(n.replace(/^mixamorig\d*:?/i, "").replace(/\.\d+$/, "")) || fallback;
  const pivotOf = (n: THREE.Object3D): Vec3 => {
    const inv = boneInverse.get(n);
    const world = inv ? inv.clone().invert() : restWorld.get(n)!;
    const p = new THREE.Vector3().setFromMatrixPosition(world).applyMatrix4(N);
    return [+p.x.toFixed(4), +p.y.toFixed(4), +p.z.toFixed(4)];
  };
  for (const n of nodes) {
    const part = createPart(uniqueName(project, cleanName(n.name, n === root ? "Root" : "Bone")), null, pivotOf(n));
    project.parts.push(part);
    partOf.set(n, part);
  }
  for (const n of nodes) {
    let a = n.parent;
    while (a && !nodeSet.has(a)) a = a.parent;
    if (a) partOf.get(n)!.parentId = partOf.get(a)!.id;
  }

  // ---- materials
  const materials: ModelMaterial[] = [];
  const matIndex = new Map<THREE.Material, number>();
  const materialIndex = (m: THREE.Material) => {
    let i = matIndex.get(m);
    if (i === undefined) {
      i = materials.length;
      materials.push(convertMaterial(m, uid("m_")));
      matIndex.set(m, i);
    }
    return i;
  };

  // ---- geometry
  const normalM = new THREE.Matrix3();
  const out: ModelMesh[] = [];
  const toModelMesh = (m: THREE.Mesh): ModelMesh => {
    const g = m.geometry;
    const pos = g.getAttribute("position");
    const nor = g.getAttribute("normal");
    const uv = g.getAttribute("uv");
    const col = g.getAttribute("color");
    const world = new THREE.Matrix4().multiplyMatrices(N, bindOf(m));
    normalM.getNormalMatrix(world);
    const positions = new Float32Array(pos.count * 3);
    const normals = new Float32Array(pos.count * 3);
    const uvs = uv ? new Float32Array(pos.count * 2) : undefined;
    const colors = col ? new Float32Array(pos.count * 3) : undefined;
    const n3 = new THREE.Vector3();
    const firstMat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
    const flipV = firstMat.map?.flipY === true;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(world);
      positions.set([v.x, v.y, v.z], i * 3);
      if (nor) {
        n3.fromBufferAttribute(nor, i).applyMatrix3(normalM).normalize();
        normals.set([n3.x, n3.y, n3.z], i * 3);
      }
      // textures are stored unflipped: loaders that flip (FBX, OBJ) need their V inverted
      if (uvs) uvs.set([uv.getX(i), flipV ? 1 - uv.getY(i) : uv.getY(i)], i * 2);
      if (colors) colors.set([col.getX(i), col.getY(i), col.getZ(i)], i * 3);
    }
    let indices: Uint32Array;
    if (g.index) indices = Uint32Array.from(g.index.array as ArrayLike<number>);
    else {
      indices = new Uint32Array(pos.count);
      for (let i = 0; i < pos.count; i++) indices[i] = i;
    }
    // a transform with a negative determinant flips the winding
    if (world.determinant() < 0)
      for (let i = 0; i + 2 < indices.length; i += 3) {
        const t = indices[i + 1];
        indices[i + 1] = indices[i + 2];
        indices[i + 2] = t;
      }
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    const groups = g.groups.length
      ? g.groups.map((gr) => ({ start: gr.start, count: gr.count === Infinity ? indices.length - gr.start : gr.count, material: materialIndex(mats[gr.materialIndex ?? 0] ?? mats[0]) }))
      : [{ start: 0, count: indices.length, material: materialIndex(mats[0]) }];
    const mesh: ModelMesh = { id: uid("g_"), name: m.name || "Mesh", partId: null, positions, normals, uvs, colors, indices, groups };
    if (!nor) computeNormals(mesh);
    return mesh;
  };

  for (const m of skinned) {
    const mesh = toModelMesh(m);
    const si = m.geometry.getAttribute("skinIndex");
    const sw = m.geometry.getAttribute("skinWeight");
    const count = si.count;
    const indices = new Uint16Array(count * 4);
    const weights = new Float32Array(count * 4);
    const joints = m.skeleton.bones.map((b) => partOf.get(b)!.id);
    for (let i = 0; i < count; i++) {
      indices.set([si.getX(i), si.getY(i), si.getZ(i), si.getW(i)], i * 4);
      weights.set([sw.getX(i), sw.getY(i), sw.getZ(i), sw.getW(i)], i * 4);
    }
    mesh.skin = { id: uid("sk_"), joints, indices, weights };
    out.push(mesh);
  }
  if (rigidAsParts)
    for (const m of rigid) {
      const mesh = toModelMesh(m);
      mesh.partId = partOf.get(m)!.id;
      out.push(mesh);
    }
  else {
    const part = createPart("Model", null, [0, 0, 0]);
    project.parts.unshift(part);
    for (const m of rigid) {
      const mesh = toModelMesh(m);
      mesh.partId = part.id;
      out.push(mesh);
    }
  }
  if (!project.parts.length) project.parts.push(createPart("Model"));

  project.model = { source: fileName, materials, meshes: out, rev: 0 };
  project.animations = convertClips(project, root, animations, nodes, partOf, boneInverse, restWorld, N, Ninv);
  return project;
}

function computeNormals(mesh: ModelMesh) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(mesh.positions, 3));
  g.setIndex(new THREE.BufferAttribute(mesh.indices, 1));
  g.computeVertexNormals();
  mesh.normals = g.getAttribute("normal").array as Float32Array;
}

/**
 * Bakes source clips onto parts. Bones may have any rest rotation in the file, while a part is
 * only a pivot at rest, so each sample is expressed as the world-space change since bind pose.
 */
function convertClips(
  project: Project,
  root: THREE.Object3D,
  clips: THREE.AnimationClip[],
  nodes: THREE.Object3D[],
  partOf: Map<THREE.Object3D, Part>,
  boneInverse: Map<THREE.Object3D, THREE.Matrix4>,
  restWorld: Map<THREE.Object3D, THREE.Matrix4>,
  N: THREE.Matrix4,
  Ninv: THREE.Matrix4,
): AnimationClip[] {
  if (!clips.length || !nodes.length) return [];
  const out: AnimationClip[] = [];
  const mixer = new THREE.AnimationMixer(root);
  const names = new Set<string>();
  const byPart = new Map(project.parts.map((p) => [p.id, p] as const));
  const toWorldDelta = new Map<THREE.Object3D, THREE.Matrix4>();
  for (const n of nodes) toWorldDelta.set(n, boneInverse.get(n) ?? restWorld.get(n)!.clone().invert());

  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scl = new THREE.Vector3();
  const euler = new THREE.Euler();
  for (const clip of clips) {
    if (clip.duration <= 0) continue;
    const action = mixer.clipAction(clip);
    action.play();
    const samples = Math.max(2, Math.ceil(clip.duration * SAMPLE_FPS) + 1);
    const tracks = new Map<string, Keyframe[]>();
    const world = new Map<THREE.Object3D, THREE.Matrix4>();
    for (let s = 0; s < samples; s++) {
      const t = Math.min(clip.duration, s / SAMPLE_FPS);
      mixer.setTime(t);
      root.updateMatrixWorld(true);
      for (const n of nodes) {
        // part world matrix = (N · boneWorld · inverse bind · N⁻¹) · T(pivot)
        const part = partOf.get(n)!;
        const m = new THREE.Matrix4().multiplyMatrices(N, n.matrixWorld).multiply(toWorldDelta.get(n)!).multiply(Ninv);
        m.multiply(new THREE.Matrix4().makeTranslation(part.pivot[0], part.pivot[1], part.pivot[2]));
        world.set(n, m);
      }
      for (const n of nodes) {
        const part = partOf.get(n)!;
        const parent = part.parentId ? byPart.get(part.parentId) : undefined;
        const parentNode = parent ? nodes.find((x) => partOf.get(x) === parent) : undefined;
        const local = parentNode ? new THREE.Matrix4().copy(world.get(parentNode)!).invert().multiply(world.get(n)!) : world.get(n)!.clone();
        local.decompose(pos, quat, scl);
        euler.setFromQuaternion(quat, "XYZ");
        const base: Vec3 = parent ? [part.pivot[0] - parent.pivot[0], part.pivot[1] - parent.pivot[1], part.pivot[2] - parent.pivot[2]] : part.pivot;
        const keys = tracks.get(part.id) ?? [];
        const prev = keys[keys.length - 1];
        const rot: Vec3 = [euler.x, euler.y, euler.z].map((r, i) => {
          let d = (r * 180) / Math.PI;
          // keep curves continuous across the ±180° wrap
          if (prev) while (d - prev.rotation[i] > 180) d -= 360;
          if (prev) while (d - prev.rotation[i] < -180) d += 360;
          return +d.toFixed(3);
        }) as Vec3;
        keys.push({
          time: +t.toFixed(4),
          position: [+(pos.x - base[0]).toFixed(4), +(pos.y - base[1]).toFixed(4), +(pos.z - base[2]).toFixed(4)],
          rotation: rot,
          scale: [+scl.x.toFixed(4), +scl.y.toFixed(4), +scl.z.toFixed(4)],
          easing: "linear",
        });
        tracks.set(part.id, keys);
      }
    }
    action.stop();
    mixer.uncacheAction(clip);
    const result: Record<string, Keyframe[]> = {};
    for (const [id, keys] of tracks) {
      const simple = simplifyTrack(keys);
      const still = simple.length === 2 && simple.every((k) => k.rotation.every((r) => Math.abs(r) < 0.05) && k.position.every((p) => Math.abs(p) < 0.005) && k.scale.every((c) => Math.abs(c - 1) < 0.002));
      if (!still) result[id] = simple;
    }
    let name = sanitizeName(clip.name.replace(/^.*\|/, "")) || "Animation";
    if (/mixamo/i.test(name)) name = "Animation";
    let unique = name;
    for (let i = 2; names.has(unique); i++) unique = `${name} ${i}`;
    names.add(unique);
    out.push({ id: uid("a_"), name: unique, duration: clip.duration, loop: true, priority: "action", tracks: result });
  }
  return out;
}
