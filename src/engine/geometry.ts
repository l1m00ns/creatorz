import { attachModel } from "./modelMesh";
import { partShapeMeshes } from "./shapes";
import * as THREE from "three";
import type { Part, Project, Vec3 } from "../core/types";
import { MATERIALS } from "../core/types";
import { meshGrid, type MeshGroup } from "../core/mesher";
import { topoParts } from "../core/project";
import { DEG, type Pose } from "../core/anim";

export function groupToGeometry(g: MeshGroup): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(g.positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(g.normals, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(g.colors, 3));
  const vc = g.positions.length / 3;
  geo.setIndex(vc > 65535 ? new THREE.Uint32BufferAttribute(g.indices, 1) : new THREE.Uint16BufferAttribute(g.indices, 1));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

const matCache = new Map<string, THREE.Material>();

export function voxelMaterial(matIdx: number, variant: "view" | "render" = "view"): THREE.Material {
  const key = `${variant}:${matIdx}`;
  const cached = matCache.get(key);
  if (cached) return cached;
  const def = MATERIALS[matIdx] ?? MATERIALS[0];
  let m: THREE.Material;
  if (def.emissive) {
    const b = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    b.color.setScalar(variant === "view" ? 2.4 : 1.25);
    m = b;
  } else {
    const s = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: def.roughness,
      metalness: def.metalness,
      transparent: def.opacity < 1,
      opacity: def.opacity,
      depthWrite: def.opacity >= 1,
    });
    if (def.metalness > 0.5) s.envMapIntensity = 1.2;
    m = s;
  }
  matCache.set(key, m);
  return m;
}

export function partMeshes(part: Part, ao = true): THREE.Mesh[] {
  const data = meshGrid(part.grid, { ao });
  return data.groups.map((g) => {
    const mesh = new THREE.Mesh(groupToGeometry(g), voxelMaterial(g.material, "render"));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.partId = part.id;
    return mesh;
  });
}

/** Applies a pose to a part node (node is positioned at the pivot relative to its parent pivot). */
export function applyPose(node: THREE.Object3D, part: Part, parentPivot: Vec3, pose?: Pose) {
  const p = pose?.position ?? [0, 0, 0];
  const r = pose?.rotation ?? [0, 0, 0];
  const s = pose?.scale ?? [1, 1, 1];
  node.position.set(part.pivot[0] - parentPivot[0] + p[0], part.pivot[1] - parentPivot[1] + p[1], part.pivot[2] - parentPivot[2] + p[2]);
  node.rotation.set(r[0] * DEG, r[1] * DEG, r[2] * DEG, "XYZ");
  node.scale.set(s[0], s[1], s[2]);
}

/** Builds a full posed THREE scene graph of the project (used by offscreen renders / thumbnails). */
export function buildProjectGroup(project: Project, poses: Map<string, Pose>, opts: { onlyParts?: Set<string>; ao?: boolean } = {}) {
  const root = new THREE.Group();
  const nodes = new Map<string, THREE.Object3D>();
  const geos: THREE.BufferGeometry[] = [];
  const hidden = new Set<string>();
  for (const part of topoParts(project)) {
    if (!part.visible || (part.parentId && hidden.has(part.parentId))) {
      hidden.add(part.id);
      continue;
    }
    const parent = part.parentId ? project.parts.find((p) => p.id === part.parentId) : undefined;
    const node = new THREE.Group();
    node.name = part.name;
    applyPose(node, part, parent ? parent.pivot : [0, 0, 0], poses.get(part.id));
    const inner = new THREE.Group();
    inner.userData.inner = true;
    inner.position.set(-part.pivot[0], -part.pivot[1], -part.pivot[2]);
    node.add(inner);
    if (!opts.onlyParts || opts.onlyParts.has(part.id)) {
      for (const m of partMeshes(part, opts.ao !== false)) {
        inner.add(m);
        geos.push(m.geometry);
      }
      for (const m of partShapeMeshes(part, project.settings.mode ?? "pixel")) {
        inner.add(m);
        geos.push(m.geometry);
      }
    }
    (parent && nodes.get(parent.id) ? nodes.get(parent.id)! : root).add(node);
    nodes.set(part.id, node);
  }
  const detachModel = opts.onlyParts ? null : attachModel(project, nodes, root);
  return {
    root,
    nodes,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      detachModel?.();
    },
  };
}
