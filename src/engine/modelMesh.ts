import * as THREE from "three";
import type { ImportedModel, MeshSkin, ModelMaterial, ModelMesh, Project } from "../core/types";

/** three.js objects for an imported model: rigid meshes under their part, skinned ones on the skeleton. */

const textures = new Map<string, THREE.Texture>();

function loadTexture(url: string, srgb: boolean) {
  let t = textures.get(url);
  if (!t) {
    t = new THREE.TextureLoader().load(url);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 4;
    t.flipY = false;
    textures.set(url, t);
  }
  return t;
}

function makeMaterial(m: ModelMaterial, vertexColors: boolean) {
  return new THREE.MeshStandardMaterial({
    name: m.name,
    color: m.color,
    roughness: m.roughness,
    metalness: m.metalness,
    emissive: m.emissive ?? 0,
    emissiveIntensity: m.emissiveIntensity ?? 1,
    transparent: m.opacity < 1,
    opacity: m.opacity,
    side: m.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
    flatShading: !!m.flat,
    vertexColors,
    map: m.map ? loadTexture(m.map, true) : null,
    normalMap: m.normalMap ? loadTexture(m.normalMap, false) : null,
  });
}

function makeGeometry(mesh: ModelMesh) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(mesh.positions, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(mesh.normals, 3));
  if (mesh.uvs) g.setAttribute("uv", new THREE.BufferAttribute(mesh.uvs, 2));
  if (mesh.colors) g.setAttribute("color", new THREE.BufferAttribute(mesh.colors, 3));
  g.setIndex(new THREE.BufferAttribute(mesh.indices, 1));
  mesh.groups.forEach((gr, i) => g.addGroup(gr.start, gr.count, i));
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

function makeSkeleton(project: Project, skin: MeshSkin, nodes: Map<string, THREE.Object3D>) {
  const bones: THREE.Object3D[] = [];
  const inverses: THREE.Matrix4[] = [];
  for (const id of skin.joints) {
    const part = project.parts.find((p) => p.id === id);
    const node = nodes.get(id);
    // a deleted bone falls back to a static joint so the mesh stays in place
    bones.push(node ?? new THREE.Object3D());
    inverses.push(part && node ? new THREE.Matrix4().makeTranslation(-part.pivot[0], -part.pivot[1], -part.pivot[2]) : new THREE.Matrix4());
  }
  return new THREE.Skeleton(bones as THREE.Bone[], inverses);
}

export interface ModelObjects {
  skinned: THREE.SkinnedMesh[];
  rigid: { partId: string | null; mesh: THREE.Mesh }[];
  dispose: () => void;
}

export function buildModelObjects(project: Project, model: ImportedModel, nodes: Map<string, THREE.Object3D>): ModelObjects {
  const skinned: THREE.SkinnedMesh[] = [];
  const rigid: ModelObjects["rigid"] = [];
  const disposables: { dispose(): void }[] = [];
  const cache = new Map<string, THREE.MeshStandardMaterial>();
  const materialFor = (m: ModelMaterial, colors: boolean) => {
    const key = `${m.id}:${colors}`;
    let mat = cache.get(key);
    if (!mat) {
      mat = makeMaterial(m, colors);
      cache.set(key, mat);
      disposables.push(mat);
    }
    return mat;
  };
  for (const mesh of model.meshes) {
    const geo = makeGeometry(mesh);
    disposables.push(geo);
    const mats = mesh.groups.map((g) => materialFor(model.materials[g.material] ?? model.materials[0], !!mesh.colors));
    if (mesh.skin) {
      geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(mesh.skin.indices, 4));
      geo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(mesh.skin.weights, 4));
      const sk = new THREE.SkinnedMesh(geo, mats);
      const skeleton = makeSkeleton(project, mesh.skin, nodes);
      disposables.push(skeleton);
      sk.bind(skeleton, new THREE.Matrix4());
      sk.frustumCulled = false;
      sk.castShadow = true;
      sk.receiveShadow = true;
      // bind-pose bounds: enough for framing, and avoids a full skinned recompute
      sk.boundingBox = geo.boundingBox!.clone();
      sk.boundingSphere = geo.boundingSphere!.clone();
      sk.name = mesh.name;
      sk.userData = { modelMesh: mesh.id };
      skinned.push(sk);
    } else {
      const m = new THREE.Mesh(geo, mats);
      m.castShadow = true;
      m.receiveShadow = true;
      m.name = mesh.name;
      m.userData = { partId: mesh.partId, modelMesh: mesh.id };
      rigid.push({ partId: mesh.partId, mesh: m });
    }
  }
  return { skinned, rigid, dispose: () => disposables.forEach((d) => d.dispose()) };
}

/**
 * Places the model's objects in a part hierarchy. Rigid meshes hold world coordinates, so they go
 * in the part's inner group (the one offset by -pivot).
 */
export function attachModel(project: Project, nodes: Map<string, THREE.Object3D>, root: THREE.Object3D) {
  const model = project.model;
  if (!model) return null;
  const built = buildModelObjects(project, model, nodes);
  for (const s of built.skinned) root.add(s);
  for (const r of built.rigid) {
    const node = r.partId ? nodes.get(r.partId) : undefined;
    const inner = node?.children.find((c) => c.userData.inner) ?? node?.children[0];
    (inner ?? root).add(r.mesh);
  }
  return () => {
    for (const s of built.skinned) s.removeFromParent();
    for (const r of built.rigid) r.mesh.removeFromParent();
    built.dispose();
  };
}
