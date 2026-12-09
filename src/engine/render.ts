import * as THREE from "three";
import type { Project } from "../core/types";
import { clipTime, posesAt } from "../core/anim";
import { buildProjectGroup } from "./geometry";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

export type ViewName = "front" | "back" | "left" | "right" | "top" | "bottom" | "iso" | "iso_back" | "iso_left";

export const VIEW_DIRS: Record<ViewName, { dir: [number, number, number]; up: [number, number, number]; label: string }> = {
  front: { dir: [0, 0, -1], up: [0, 1, 0], label: "FRONT (from -Z)" },
  back: { dir: [0, 0, 1], up: [0, 1, 0], label: "BACK (from +Z)" },
  right: { dir: [1, 0, 0], up: [0, 1, 0], label: "RIGHT SIDE (from +X)" },
  left: { dir: [-1, 0, 0], up: [0, 1, 0], label: "LEFT SIDE (from -X)" },
  top: { dir: [0, 1, 0], up: [0, 0, 1], label: "TOP (front at bottom)" },
  bottom: { dir: [0, -1, 0], up: [0, 0, -1], label: "BOTTOM" },
  iso: { dir: [0.85, 0.75, -1], up: [0, 1, 0], label: "ISO front-right" },
  iso_left: { dir: [-0.85, 0.75, -1], up: [0, 1, 0], label: "ISO front-left" },
  iso_back: { dir: [-0.85, 0.75, 1], up: [0, 1, 0], label: "ISO back-left" },
};

let renderer: THREE.WebGLRenderer | null = null;

function getRenderer() {
  if (!renderer) {
    const canvas = document.createElement("canvas");
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  }
  return renderer;
}

export interface RenderOptions {
  views?: ViewName[];
  size?: number;
  partIds?: string[];
  clipId?: string | null;
  time?: number;
  transparent?: boolean;
  labels?: boolean;
  grid?: boolean;
  background?: string;
  /** Draw the bones and joint names on top */
  skeleton?: boolean;
}

export async function renderViews(project: Project, opts: RenderOptions = {}): Promise<{ dataUrl: string; base64: string; width: number; height: number }> {
  const views = (opts.views?.length ? opts.views : (["front", "right", "iso", "top"] as ViewName[])).filter((v) => VIEW_DIRS[v]);
  const tile = Math.max(128, Math.min(1024, Math.round(opts.size ?? 384)));
  const r = getRenderer();
  r.setPixelRatio(1);
  r.setSize(tile, tile, false);

  const clip = opts.clipId ? project.animations.find((a) => a.id === opts.clipId || a.name === opts.clipId) : null;
  const poses = posesAt(clip, clip ? clipTime(clip, opts.time ?? 0) : 0);
  const built = buildProjectGroup(project, poses, { onlyParts: opts.partIds?.length ? new Set(opts.partIds) : undefined });

  const mesh = project.parts.some((p) => p.shapes?.length);
  r.toneMapping = mesh ? THREE.ACESFilmicToneMapping : THREE.NeutralToneMapping;
  r.toneMappingExposure = mesh ? 1.05 : 1;

  const scene = new THREE.Scene();
  scene.add(built.root);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8890a0, mesh ? 0.85 : 1.25));
  const key = new THREE.DirectionalLight(0xffffff, mesh ? 2.1 : 1.55);
  key.castShadow = mesh;
  scene.add(key);
  scene.add(key.target);
  const fill = new THREE.DirectionalLight(0xdfe8ff, mesh ? 0.7 : 0.45);
  scene.add(fill);
  scene.add(fill.target);
  const rim = new THREE.DirectionalLight(0xb9c8ff, mesh ? 0.6 : 0);
  scene.add(rim);
  scene.add(rim.target);
  let env: THREE.Texture | null = null;
  if (mesh) {
    const pmrem = new THREE.PMREMGenerator(r);
    env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    scene.environmentIntensity = 1.0;
    pmrem.dispose();
  }

  built.root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(built.root);
  if (box.isEmpty()) box.set(new THREE.Vector3(-1, 0, -1), new THREE.Vector3(1, 2, 1));
  const center = box.getCenter(new THREE.Vector3());
  const sizeV = box.getSize(new THREE.Vector3());
  const radius = Math.max(1.5, sizeV.length() / 2);

  if (mesh) {
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -radius * 3;
    key.shadow.camera.right = radius * 3;
    key.shadow.camera.top = radius * 3;
    key.shadow.camera.bottom = -radius * 3;
    key.shadow.camera.near = 0.1;
    key.shadow.camera.far = radius * 12;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
  }
  const shadowPlane = mesh && !opts.transparent
    ? new THREE.Mesh(new THREE.PlaneGeometry(radius * 30, radius * 30), new THREE.ShadowMaterial({ opacity: 0.34 }))
    : null;
  if (shadowPlane) {
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.set(center.x, box.min.y - 0.003, center.z);
    shadowPlane.receiveShadow = true;
    scene.add(shadowPlane);
  }

  let grid: THREE.GridHelper | null = null;
  if (opts.grid !== false) {
    const span = Math.ceil(Math.max(sizeV.x, sizeV.z) + 6);
    const even = span + (span % 2);
    grid = new THREE.GridHelper(even, even, 0x7a7f8f, 0x5b5f6c);
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.35;
    grid.position.set(Math.round(center.x), Math.min(0, box.min.y) - 0.001, Math.round(center.z));
    scene.add(grid);
  }

  const cols = views.length <= 2 ? views.length : views.length <= 4 ? 2 : 3;
  const rows = Math.ceil(views.length / cols);
  const out = document.createElement("canvas");
  out.width = cols * tile;
  out.height = rows * tile;
  const ctx = out.getContext("2d")!;
  if (!opts.transparent) {
    ctx.fillStyle = opts.background ?? "#2a2c33";
    ctx.fillRect(0, 0, out.width, out.height);
  }

  views.forEach((v, i) => {
    const d = VIEW_DIRS[v];
    const dir = new THREE.Vector3(...d.dir).normalize();
    const half = radius * 1.08;
    const cam = new THREE.OrthographicCamera(-half, half, half, -half, 0.1, radius * 20);
    cam.up.set(...d.up);
    cam.position.copy(center).addScaledVector(dir, radius * 6);
    cam.lookAt(center);
    cam.updateProjectionMatrix();
    // key light from camera-ish direction (slightly above/right) so every view is readable
    key.position.copy(center).add(new THREE.Vector3(dir.x * 0.6 + 0.4, 1.2, dir.z * 0.6 - 0.3).multiplyScalar(radius * 4));
    key.target.position.copy(center);
    fill.position.copy(center).add(new THREE.Vector3(-dir.x, -0.3, -dir.z).multiplyScalar(radius * 4));
    fill.target.position.copy(center);
    rim.position.copy(center).add(new THREE.Vector3(-dir.x * 1.2 - 0.5, 0.8, -dir.z * 1.2 + 0.6).multiplyScalar(radius * 4));
    rim.target.position.copy(center);
    if (grid) grid.visible = v !== "bottom";
    r.setClearColor(0x000000, 0);
    r.render(scene, cam);
    const x = (i % cols) * tile,
      y = Math.floor(i / cols) * tile;
    ctx.drawImage(r.domElement, x, y, tile, tile);
    if (opts.skeleton) drawSkeleton(ctx, project, built.nodes, cam, x, y, tile);
    if (opts.labels !== false) {
      ctx.font = "600 13px Inter, system-ui, sans-serif";
      const label = d.label;
      const w = ctx.measureText(label).width + 14;
      ctx.fillStyle = "rgba(10,10,14,0.72)";
      ctx.fillRect(x + 8, y + 8, w, 22);
      ctx.fillStyle = "#ffffff";
      ctx.fillText(label, x + 15, y + 23);
      ctx.strokeStyle = "rgba(255,255,255,0.08)";
      ctx.strokeRect(x + 0.5, y + 0.5, tile - 1, tile - 1);
    }
  });

  built.dispose();
  env?.dispose();
  if (shadowPlane) {
    shadowPlane.geometry.dispose();
    (shadowPlane.material as THREE.Material).dispose();
  }
  const dataUrl = out.toDataURL("image/png");
  return { dataUrl, base64: dataUrl.slice(dataUrl.indexOf(",") + 1), width: out.width, height: out.height };
}

function drawSkeleton(ctx: CanvasRenderingContext2D, project: Project, nodes: Map<string, THREE.Object3D>, cam: THREE.Camera, x: number, y: number, tile: number) {
  const screen = (o: THREE.Object3D) => {
    const p = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld).project(cam);
    return [x + ((p.x + 1) / 2) * tile, y + ((1 - p.y) / 2) * tile] as const;
  };
  ctx.save();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "#35e0a1";
  for (const part of project.parts) {
    const n = nodes.get(part.id);
    const pn = part.parentId ? nodes.get(part.parentId) : undefined;
    if (!n || !pn) continue;
    const [ax, ay] = screen(n);
    const [bx, by] = screen(pn);
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
  }
  ctx.font = "10px Inter, system-ui, sans-serif";
  for (const part of project.parts) {
    const n = nodes.get(part.id);
    if (!n) continue;
    const [px, py] = screen(n);
    ctx.fillStyle = "#35e0a1";
    ctx.beginPath();
    ctx.arc(px, py, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(0,0,0,0.75)";
    ctx.strokeText(part.name, px + 5, py - 4);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(part.name, px + 5, py - 4);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "#35e0a1";
  }
  ctx.restore();
}

export async function renderThumbnail(project: Project, size = 384): Promise<string> {
  const res = await renderViews(project, { views: ["iso"], size, labels: false, transparent: true, grid: false });
  return res.dataUrl;
}
