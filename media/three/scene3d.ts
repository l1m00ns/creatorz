// Real-time 3D for the Creatorz film and brand images.
// The knife is built by the app's own geometry code from the real project file, so it is the same
// object the agent made. The mark is the logo's C and cube as solids, shaded with the logo's tones.
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { applyPose, buildProjectGroup } from "../../src/engine/geometry";
import { clipTime, posesAt } from "../../src/core/anim";
import type { ProjectFile } from "../../src/core/types";
import { deserializeProject } from "../../src/core/project";
import knifeProject from "./knife.project.json";

const DEG = Math.PI / 180;

interface Size {
  width: number;
  height: number;
  pixelRatio?: number;
}

function makeRenderer(canvas: HTMLCanvasElement, size: Size, alpha: boolean) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha, preserveDrawingBuffer: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(size.pixelRatio ?? 1);
  renderer.setSize(size.width, size.height, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  return renderer;
}

/** A dark studio: a big soft box above, a warm strip on one side, a cool strip on the other. */
function studioEnvironment(renderer: THREE.WebGLRenderer) {
  const env = new THREE.Scene();
  env.background = new THREE.Color(0x050506);
  const panel = (w: number, h: number, color: number, power: number, pos: [number, number, number], look: [number, number, number] = [0, 0, 0]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(...pos);
    m.lookAt(...look);
    env.add(m);
  };
  panel(14, 6, 0xffffff, 2.2, [0, 9, 2]);
  panel(3, 12, 0xffc6a8, 2.6, [-9, 2, 4]);
  panel(3, 12, 0xa9c8ff, 3.0, [9, 3, -5]);
  panel(16, 1.2, 0xff6a3a, 1.4, [0, -4, -9]);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(env, 0.035).texture;
  pmrem.dispose();
  return tex;
}

// ------------------------------------------------------------------ knife

export interface KnifeState {
  /** seconds into the clip */
  animTime?: number;
  clip?: "Inspection" | "Idle" | null;
  /** camera orbit around the knife, degrees */
  azimuth?: number;
  elevation?: number;
  /** distance as a multiple of the framing distance */
  distance?: number;
  /** look-at offset in knife heights (x right, y up) */
  offsetX?: number;
  offsetY?: number;
  roll?: number;
  fov?: number;
  /** turns the environment and lights, degrees */
  light?: number;
  exposure?: number;
  /** extra spin of the knife itself, degrees */
  spin?: number;
  tilt?: number;
  bloom?: number;
}

export function createKnife(canvas: HTMLCanvasElement, size: Size & { bloom?: boolean; background?: number | null }) {
  const project = deserializeProject(knifeProject as unknown as ProjectFile);
  const alpha = size.background === null;
  const renderer = makeRenderer(canvas, size, alpha);
  renderer.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene();
  if (!alpha) {
    // the output pass tone-maps the background too: pick the colour that comes out as the one asked for
    const want = new THREE.Color(size.background ?? 0x0b0b0d);
    const inv = (y: number) => (y < 0.04 ? Math.sqrt(y / 6.25) : y);
    scene.background = new THREE.Color(inv(want.r), inv(want.g), inv(want.b));
  }
  scene.environment = studioEnvironment(renderer);
  scene.environmentIntensity = 0.75;

  const key = new THREE.DirectionalLight(0xffe0c8, 2.4);
  const rim = new THREE.DirectionalLight(0x9fc2ff, 3.2);
  const ember = new THREE.DirectionalLight(0xff6a3a, 1.6);
  const rig = new THREE.Group();
  key.position.set(-30, 45, 40);
  rim.position.set(35, 25, -45);
  ember.position.set(-40, -10, -30);
  rig.add(key, rim, ember);
  scene.add(rig, new THREE.HemisphereLight(0x9aa4b8, 0x0b0b0d, 0.35));

  const built = buildProjectGroup(project, new Map(), { ao: false });
  const holder = new THREE.Group();
  const spinner = new THREE.Group();
  holder.add(built.root);
  spinner.add(holder);
  scene.add(spinner);
  built.root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(built.root);
  const center = box.getCenter(new THREE.Vector3());
  const dims = box.getSize(new THREE.Vector3());
  holder.position.set(-center.x, -center.y, -center.z);
  const height = dims.y;

  const camera = new THREE.PerspectiveCamera(30, size.width / size.height, 0.5, 2000);
  const frameDistance = (height * 0.62) / Math.tan(15 * DEG);

  let composer: EffectComposer | null = null;
  let bloomPass: UnrealBloomPass | null = null;
  if (size.bloom !== false) {
    const pr = size.pixelRatio ?? 1;
    const target = new THREE.WebGLRenderTarget(size.width * pr, size.height * pr, { type: THREE.HalfFloatType, samples: 4 });
    composer = new EffectComposer(renderer, target);
    composer.addPass(new RenderPass(scene, camera));
    bloomPass = new UnrealBloomPass(new THREE.Vector2(size.width, size.height), 0.55, 0.35, 0.82);
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());
  }

  const parts = new Map(project.parts.map((p) => [p.id, p]));
  function pose(state: KnifeState) {
    const clip = state.clip === null ? null : project.animations.find((a) => a.name === (state.clip ?? "Inspection"));
    const poses = posesAt(clip, clip ? clipTime(clip, state.animTime ?? 0) : 0);
    for (const [id, node] of built.nodes) {
      const part = parts.get(id);
      if (!part) continue;
      const parent = part.parentId ? parts.get(part.parentId) : undefined;
      applyPose(node, part, parent ? parent.pivot : [0, 0, 0], poses.get(id));
    }
  }

  function render(state: KnifeState = {}) {
    pose(state);
    spinner.rotation.set((state.tilt ?? 0) * DEG, (state.spin ?? 0) * DEG, 0);
    const az = (state.azimuth ?? 0) * DEG;
    const el = (state.elevation ?? 8) * DEG;
    const d = frameDistance * (state.distance ?? 1);
    camera.fov = state.fov ?? 30;
    camera.aspect = size.width / size.height;
    camera.updateProjectionMatrix();
    const target = new THREE.Vector3((state.offsetX ?? 0) * height, (state.offsetY ?? 0) * height, 0);
    camera.position.set(target.x + d * Math.sin(az) * Math.cos(el), target.y + d * Math.sin(el), target.z + d * Math.cos(az) * Math.cos(el));
    camera.up.set(Math.sin((state.roll ?? 0) * DEG), Math.cos((state.roll ?? 0) * DEG), 0);
    camera.lookAt(target);
    const light = (state.light ?? 0) * DEG;
    rig.rotation.y = light;
    scene.environmentRotation.set(0, light, 0);
    renderer.toneMappingExposure = state.exposure ?? 1;
    if (composer && bloomPass) {
      bloomPass.strength = state.bloom ?? 0.55;
      composer.render();
    } else renderer.render(scene, camera);
  }

  async function ready() {
    render({});
    await renderer.compileAsync(scene, camera);
    render({});
    const px = new Uint8Array(4);
    const gl = renderer.getContext();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  }

  return { render, ready, renderer, height };
}

// ------------------------------------------------------------------ the mark

// Built like the logo drawing: x runs to the C's opening, y up, z is the depth. The drawing is a
// left-handed view, so the solid is mirrored into three's right-handed space (x and z swap).
const W = 3, DEPTH = 1.5, BAR = 0.8, SPINE = 0.85;
const CUBE = { x: 1.75, y: BAR, z: 0, s: 0.78 };

const TONES = {
  c: { top: "#FF8A57", jaw: "#E9693C", left: "#E2502A", right: "#B8391A", backLeft: "#C7421F", backRight: "#93301A", bottom: "#7A2410" },
  cube: { top: "#FFFFFF", jaw: "#FFFFFF", left: "#F3EDEA", right: "#D2C7C2", backLeft: "#C2B8B3", backRight: "#ADA39E", bottom: "#958C88" },
  white: { top: "#FFFFFF", jaw: "#9C9CA4", left: "#B4B4BB", right: "#74747C", backLeft: "#8E8E96", backRight: "#606068", bottom: "#4A4A52" },
  cubeOnWhite: { top: "#5E5E66", jaw: "#5E5E66", left: "#4A4A52", right: "#3A3A40", backLeft: "#34343A", backRight: "#2C2C31", bottom: "#222226" },
};

const vertex = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vLocal;
  varying vec3 vView;
  varying vec3 vWorld;
  void main() {
    vLocal = position;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    vNormal = normalize(transpose(inverse(mat3(modelMatrix))) * normal);
    vView = normalize(cameraPosition - world.xyz);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const fragment = /* glsl */ `
  uniform vec3 cTop, cJaw, cLeft, cRight, cBackLeft, cBackRight, cBottom;
  uniform float jawBelow;
  uniform vec3 sheenDir;
  uniform float sheen;
  uniform float opacity;
  varying vec3 vNormal;
  varying vec3 vLocal;
  varying vec3 vView;
  varying vec3 vWorld;
  uniform float sweep;
  void main() {
    vec3 n = normalize(vNormal);
    // the drawing's faces: +y top, -z (spine side) left, -x (front) right
    float wt = max(n.y, 0.0), wb = max(-n.y, 0.0);
    float wl = max(-n.z, 0.0), wbl = max(n.z, 0.0);
    float wr = max(-n.x, 0.0), wbr = max(n.x, 0.0);
    wt *= wt; wb *= wb; wl *= wl; wbl *= wbl; wr *= wr; wbr *= wbr;
    vec3 top = vLocal.y < jawBelow ? cJaw : cTop;
    vec3 col = (top * wt + cBottom * wb + cLeft * wl + cBackLeft * wbl + cRight * wr + cBackRight * wbr) / max(1e-4, wt + wb + wl + wbl + wr + wbr);
    vec3 h = normalize(normalize(sheenDir) + vView);
    float spec = pow(max(dot(n, h), 0.0), 60.0) * sheen;
    // a band of light that travels across the mark (sweep from about -3 to 3)
    float along = dot(vWorld, normalize(vec3(0.5, 0.85, -0.3)));
    float band = exp(-pow((along - sweep) / 0.32, 2.0));
    col = mix(col, vec3(1.0), clamp(spec + band * sheen * 0.42, 0.0, 0.85));
    gl_FragColor = vec4(col, opacity);
  }
`;

function toneMaterial(t: typeof TONES.c, jawBelow: number) {
  const c = (hex: string) => new THREE.Color().setStyle(hex, THREE.NoColorSpace);
  return new THREE.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    transparent: true,
    uniforms: {
      cTop: { value: c(t.top) },
      cJaw: { value: c(t.jaw) },
      cLeft: { value: c(t.left) },
      cRight: { value: c(t.right) },
      cBackLeft: { value: c(t.backLeft) },
      cBackRight: { value: c(t.backRight) },
      cBottom: { value: c(t.bottom) },
      jawBelow: { value: jawBelow },
      sheenDir: { value: new THREE.Vector3(-1, 1.4, -0.4) },
      sheen: { value: 0 },
      sweep: { value: -9 },
      opacity: { value: 1 },
    },
  });
}

function cGeometry() {
  const bevel = 0.045;
  const s = new THREE.Shape();
  // the C profile in (x, y), opening towards +x
  s.moveTo(0, 0);
  s.lineTo(W, 0);
  s.lineTo(W, BAR);
  s.lineTo(SPINE, BAR);
  s.lineTo(SPINE, W - BAR);
  s.lineTo(W, W - BAR);
  s.lineTo(W, W);
  s.lineTo(0, W);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: DEPTH - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 4, curveSegments: 1 });
  g.translate(0, 0, bevel);
  g.computeVertexNormals();
  return g;
}

export interface MarkState {
  /** 0 flat face only, 1 full depth */
  depth?: number;
  /** cube offset above its seat, in C heights, and its spin in degrees */
  cubeDrop?: number;
  cubeSpin?: number;
  cubeScale?: number;
  /** turn of the whole mark around its vertical axis, degrees (0 = the logo's view) */
  turn?: number;
  /** extra pitch of the camera, degrees */
  pitch?: number;
  /** 0 orthographic logo view, 1 perspective */
  perspective?: number;
  scale?: number;
  x?: number;
  y?: number;
  sheen?: number;
  sheenAngle?: number;
  /** position of the light band across the mark, about -3 to 3 */
  sweep?: number;
  shake?: number;
  opacity?: number;
  /** 0 frames the mark, 1 centres the camera on the cube (for a push into it) */
  focus?: number;
}

export function createMark(canvas: HTMLCanvasElement, size: Size & { mono?: "white" }) {
  const renderer = makeRenderer(canvas, size, true);
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // tones are written as they are drawn in the logo
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();

  const cMat = toneMaterial(size.mono ? TONES.white : TONES.c, W - BAR);
  const cubeMat = toneMaterial(size.mono ? TONES.cubeOnWhite : TONES.cube, -1);
  const c = new THREE.Mesh(cGeometry(), cMat);
  const cube = new THREE.Mesh(new RoundedBoxGeometry(CUBE.s, CUBE.s, CUBE.s, 4, 0.04), cubeMat);

  // mirror into right-handed space: (x, y, z) -> (z, y, x)
  const mirror = new THREE.Group();
  mirror.matrixAutoUpdate = false;
  mirror.matrix.set(0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1);
  const depthGroup = new THREE.Group();
  depthGroup.add(c);
  const cubeSeat = new THREE.Group();
  cubeSeat.position.set(CUBE.x + CUBE.s / 2, CUBE.y + CUBE.s / 2, CUBE.z + CUBE.s / 2);
  cubeSeat.add(cube);
  mirror.add(depthGroup, cubeSeat);
  const turn = new THREE.Group();
  // centre of the drawing (its bounding box in the logo view) at the origin
  const centre = new THREE.Group();
  centre.position.set(-DEPTH / 2, -W / 2, -W / 2);
  centre.add(mirror);
  turn.add(centre);
  scene.add(turn);

  const aspect = size.width / size.height;
  const ortho = new THREE.OrthographicCamera(-aspect, aspect, 1, -1, 0.1, 200);
  const persp = new THREE.PerspectiveCamera(24, aspect, 0.1, 200);
  const isoDir = new THREE.Vector3(-1, 1, -1).normalize();

  function render(state: MarkState = {}) {
    const depth = Math.max(0.02, state.depth ?? 1);
    depthGroup.scale.set(1, 1, depth);
    depthGroup.position.set(0, 0, (DEPTH / 2) * (1 - depth));
    const drop = (state.cubeDrop ?? 0) * W;
    cube.position.set(0, drop, 0);
    cube.rotation.set(0, (state.cubeSpin ?? 0) * DEG, (state.cubeSpin ?? 0) * 0.35 * DEG);
    cube.scale.setScalar(state.cubeScale ?? 1);
    turn.rotation.set(0, (state.turn ?? 0) * DEG, 0);
    for (const m of [cMat, cubeMat]) {
      m.uniforms.sheen.value = state.sheen ?? 0;
      m.uniforms.sweep.value = state.sweep ?? -9;
      const a = (state.sheenAngle ?? 0) * DEG;
      m.uniforms.sheenDir.value.set(-Math.cos(a), 1.2, -Math.sin(a));
      m.uniforms.opacity.value = state.opacity ?? 1;
    }
    // scale 1: the drawing's height fills the frame (its half height is 2.143 units in the iso view)
    const s = state.scale ?? 1;
    const extent = 2.143 / s;
    const pitch = (state.pitch ?? 0) * DEG;
    const dir = isoDir.clone().applyAxisAngle(new THREE.Vector3(1, 0, 1).normalize(), pitch);
    const shake = state.shake ?? 0;
    const look = new THREE.Vector3(-(state.x ?? 0) * extent, -(state.y ?? 0) * extent, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), 0);
    const p = state.perspective ?? 0;
    // world offset in the camera plane
    const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), dir).normalize();
    const up = new THREE.Vector3().crossVectors(dir, right).normalize();
    const target = right.clone().multiplyScalar(look.x + shake * 0.06).add(up.clone().multiplyScalar(look.y + shake * 0.035));
    const focus = state.focus ?? 0;
    if (focus > 0) {
      scene.updateMatrixWorld(true);
      const cubeAt = cube.getWorldPosition(new THREE.Vector3());
      target.lerp(cubeAt, focus);
    }
    let cam: THREE.Camera;
    if (p <= 0.001) {
      ortho.left = -extent * aspect;
      ortho.right = extent * aspect;
      ortho.top = extent;
      ortho.bottom = -extent;
      ortho.updateProjectionMatrix();
      ortho.position.copy(target).addScaledVector(dir, 40);
      ortho.up.set(0, 1, 0);
      ortho.lookAt(target);
      cam = ortho;
    } else {
      // keep the same framing at the mark while the lens widens
      persp.fov = 4 + 30 * p;
      persp.aspect = aspect;
      persp.updateProjectionMatrix();
      const dist = extent / Math.tan((persp.fov / 2) * DEG);
      persp.position.copy(target).addScaledVector(dir, dist);
      persp.up.set(0, 1, 0);
      persp.lookAt(target);
      cam = persp;
    }
    renderer.render(scene, cam);
  }

  async function ready() {
    render({});
    await renderer.compileAsync(scene, ortho);
    render({});
    const px = new Uint8Array(4);
    const gl = renderer.getContext();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  }

  return { render, ready, renderer };
}

declare global {
  interface Window {
    Creatorz3D: { createKnife: typeof createKnife; createMark: typeof createMark };
  }
}
window.Creatorz3D = { createKnife, createMark };
