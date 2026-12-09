import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { AnimationClip, EffectDef, Project } from "../core/types";
import { clipTime, posesAt } from "../core/anim";
import { projectBounds } from "../core/project";
import { buildProjectGroup } from "./geometry";
import { bloomChain, EffectInstance, offlineRenderer } from "./vfx";

export interface ShowcaseOptions {
  /** Output frame. Defaults to 1280×720; any even size from 480 to 1920 is accepted. */
  width?: number;
  height?: number;
  fps?: number;
  /** Longest time spent on one animation, in seconds. Every clip is still shown. */
  clipSeconds?: number;
  titleCard?: boolean;
  outro?: boolean;
  onProgress?: (fraction: number, label: string) => void;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const even = (v: unknown, d: number) => {
  const n = typeof v === "number" && Number.isFinite(v) ? v : d;
  return Math.round(clamp(n, 480, 1920) / 2) * 2;
};

/** Canvas draw helpers shared by the title cards and the live frames. */
function text(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, size: number, color: string, weight = 600, align: CanvasTextAlign = "left") {
  ctx.font = `${weight} ${size}px Inter, ui-sans-serif, system-ui, sans-serif`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.fillText(value, x, y);
}

function fitText(ctx: CanvasRenderingContext2D, value: string, max: number, size: number, weight = 700): number {
  let s = size;
  do {
    ctx.font = `${weight} ${s}px Inter, ui-sans-serif, system-ui, sans-serif`;
    if (ctx.measureText(value).width <= max) return s;
    s -= 2;
  } while (s > 16);
  return s;
}

function background(ctx: CanvasRenderingContext2D, W: number, H: number) {
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, "#0b0b10");
  g.addColorStop(0.55, "#131019");
  g.addColorStop(1, "#09090d");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W * 0.78, H * 0.32, 0, W * 0.78, H * 0.32, Math.max(W, H) * 0.55);
  glow.addColorStop(0, "rgba(139,92,246,0.20)");
  glow.addColorStop(1, "rgba(139,92,246,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  // soft studio floor line
  const floor = ctx.createLinearGradient(0, H * 0.62, 0, H);
  floor.addColorStop(0, "rgba(255,255,255,0)");
  floor.addColorStop(1, "rgba(255,255,255,0.035)");
  ctx.fillStyle = floor;
  ctx.fillRect(0, H * 0.62, W, H * 0.38);
}

function card(ctx: CanvasRenderingContext2D, project: Project, W: number, H: number) {
  background(ctx, W, H);
  const u = Math.min(W, H) / 720;
  text(ctx, "CREATORZ", W / 2, H * 0.42, Math.round(20 * u), "#a78bfa", 700, "center");
  const size = fitText(ctx, project.meta.name, W * 0.84, Math.round(58 * u));
  text(ctx, project.meta.name, W / 2, H * 0.55, size, "#ffffff", 700, "center");
  text(ctx, `${project.parts.length} parts · ${project.animations.length} animation${project.animations.length === 1 ? "" : "s"}`, W / 2, H * 0.62, Math.round(17 * u), "#a1a1aa", 400, "center");
  text(ctx, "A showcase made automatically", W / 2, H - Math.round(44 * u), Math.round(13 * u), "#52525b", 400, "center");
}

function outro(ctx: CanvasRenderingContext2D, W: number, H: number) {
  background(ctx, W, H);
  const u = Math.min(W, H) / 720;
  text(ctx, "Made with", W / 2, H * 0.45, Math.round(21 * u), "#71717a", 400, "center");
  text(ctx, "Creatorz", W / 2, H * 0.54, Math.round(62 * u), "#ffffff", 700, "center");
  text(ctx, `${W} × ${H} · WebM`, W / 2, H - Math.round(44 * u), Math.round(13 * u), "#52525b", 400, "center");
}

function pickMime(): string {
  const candidates = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
  return candidates.find((m) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)) ?? "";
}

/**
 * Records a shareable WebM presentation: a title card, every animation clip with its effects and an
 * end card. Frames are rendered offline and captured in real time from a canvas. The aspect ratio is
 * chosen by the caller, so the same showcase works as a 16:9 trailer, a square post or a vertical
 * short without manual editing.
 */
export async function renderShowcase(project: Project, opts: ShowcaseOptions = {}): Promise<Uint8Array> {
  if (typeof MediaRecorder === "undefined") throw new Error("Video recording is not supported in this webview.");
  const mimeType = pickMime();
  if (!mimeType) throw new Error("This webview cannot record WebM video. Use the MSI build on Windows 10/11.");
  const W = even(opts.width, 1280);
  const H = even(opts.height, 720);
  const fps = Math.max(12, Math.min(60, Math.round(opts.fps ?? 30)));
  const clipSeconds = Math.max(1.2, Math.min(12, opts.clipSeconds ?? 5));
  const showTitle = opts.titleCard !== false;
  const showOutro = opts.outro !== false;
  const clips = project.animations;

  const r = offlineRenderer();
  r.setPixelRatio(1);
  r.setSize(W, H, false);
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFSoftShadowMap;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.05;
  r.setClearColor(new THREE.Color("#121218"), 1);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#121218");
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8890a0, 0.75));
  const key = new THREE.DirectionalLight(0xfff4e8, 2.2);
  key.position.set(5, 10, -7);
  key.castShadow = true;
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x8b5cf6, 0.85);
  rim.position.set(-6, 5, 6);
  scene.add(rim);
  const fill = new THREE.DirectionalLight(0xcfe0ff, 0.35);
  fill.position.set(4, 3, 7);
  scene.add(fill);
  const pmrem = new THREE.PMREMGenerator(r);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = env;
  scene.environmentIntensity = 0.9;
  pmrem.dispose();

  const bounds = projectBounds(project);
  const min = bounds?.min ?? [-2, 0, -2];
  const max = bounds?.max ?? [2, 4, 2];
  const center = new THREE.Vector3((min[0] + max[0]) / 2, (min[1] + max[1]) / 2 + 0.4, (min[2] + max[2]) / 2);
  const radius = Math.max(2, Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2);
  const cam = new THREE.PerspectiveCamera(38, W / H, 0.1, 5000);
  const vFov = (cam.fov * Math.PI) / 180;
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * (W / H));
  const dist = (radius * 1.15) / Math.sin(Math.min(vFov, hFov) / 2);
  cam.position.set(center.x + dist * 0.38, center.y + dist * 0.3, center.z - dist * 0.88);
  cam.lookAt(center);
  cam.updateMatrixWorld(true);

  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -radius * 4;
  key.shadow.camera.right = radius * 4;
  key.shadow.camera.top = radius * 4;
  key.shadow.camera.bottom = -radius * 4;
  key.shadow.camera.near = 0.1;
  key.shadow.camera.far = radius * 16;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(radius * 40, radius * 40), new THREE.ShadowMaterial({ opacity: 0.34 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(center.x, min[1] - 0.004, center.z);
  ground.receiveShadow = true;
  scene.add(ground);

  const composer = bloomChain(r, scene, cam, W, H);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const bitrate = Math.round(clamp(W * H * fps * 0.14, 4_000_000, 24_000_000));
  const stream = canvas.captureStream(fps);
  const rec = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: bitrate });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => {
    if (e.data.size) chunks.push(e.data);
  };
  const recorded = new Promise<Blob>((resolve, reject) => {
    rec.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
    rec.onerror = () => reject(new Error("The video recorder stopped unexpectedly."));
  });
  // Do not paint into the capture stream before the recorder is actually running: some WebViews
  // otherwise start with an empty track and produce a zero-byte WebM.
  let markStarted: (() => void) | undefined;
  const started = new Promise<void>((resolve) => {
    markStarted = resolve;
  });
  rec.onstart = () => markStarted?.();

  const pause = () => new Promise((resolve) => setTimeout(resolve, 1000 / fps));
  const drawScene = (clip: AnimationClip | null, local: number, label: string, progress: number, index: string) => {
    const built = buildProjectGroup(project, posesAt(clip, clip ? clipTime(clip, local) : 0));
    scene.add(built.root);
    if (clip) {
      const events = (clip.events ?? [])
        .filter((e) => e.kind === "effect")
        .map((e) => ({ e, def: project.effects?.find((x) => x.id === e.ref) }))
        .filter((x): x is { e: (typeof x)["e"]; def: EffectDef } => !!x.def);
      const live = events.map((x) => {
        const inst = new EffectInstance(x.def, x.e.scale ?? 1);
        const node = x.e.partId ? built.nodes.get(x.e.partId) : undefined;
        const pos = new THREE.Vector3(...(x.e.offset ?? [0, 0, 0]));
        if (node) {
          node.updateWorldMatrix(true, false);
          pos.applyMatrix4(node.matrixWorld);
        }
        inst.object.position.copy(pos);
        const age = local - x.e.time;
        inst.object.visible = age >= 0;
        if (inst.object.visible) inst.update(age, cam);
        scene.add(inst.object);
        return inst;
      });
      scene.updateMatrixWorld(true);
      composer.render();
      for (const inst of live) {
        scene.remove(inst.object);
        inst.dispose();
      }
    } else {
      scene.updateMatrixWorld(true);
      composer.render();
    }
    scene.remove(built.root);
    built.dispose();
    ctx.drawImage(r.domElement, 0, 0, W, H);

    // cinematic vignette, so the asset sits in the frame instead of floating on a flat field
    const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.25, W / 2, H / 2, Math.max(W, H) * 0.72);
    v.addColorStop(0, "rgba(0,0,0,0)");
    v.addColorStop(1, "rgba(0,0,0,0.35)");
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, W, H);

    // lower third
    const u = Math.min(W, H) / 720;
    const x = W * 0.042;
    const barW = W - x * 2;
    const bottom = H - Math.round(24 * u);
    const g = ctx.createLinearGradient(0, H - 150 * u, 0, H);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, "rgba(0,0,0,0.72)");
    ctx.fillStyle = g;
    ctx.fillRect(0, H - 150 * u, W, 150 * u);
    const labelSize = Math.max(16, Math.round(27 * u));
    text(ctx, label, x, bottom - Math.round(30 * u), labelSize, "#ffffff", 600);
    if (index) text(ctx, index, x, bottom - Math.round(8 * u), Math.max(10, Math.round(12 * u)), "#a1a1aa", 500);
    ctx.fillStyle = "rgba(255,255,255,0.16)";
    ctx.fillRect(x, bottom, barW, Math.max(2, Math.round(3 * u)));
    ctx.fillStyle = "#a78bfa";
    ctx.fillRect(x, bottom, barW * Math.max(0, Math.min(1, progress)), Math.max(2, Math.round(3 * u)));
  };

  const secondsOf = (clip: AnimationClip) => Math.min(clipSeconds, Math.max(1.2, clip.duration || 1.2));
  const total = (showTitle ? 1.8 : 0) + clips.reduce((n, c) => n + secondsOf(c), 0) + (clips.length ? 0 : 6) + (showOutro ? 1.6 : 0);
  let elapsed = 0;
  const tick = (label: string) => opts.onProgress?.(Math.min(1, elapsed / total), label);

  try {
    rec.start(250);
    await Promise.race([started, new Promise<void>((resolve) => setTimeout(resolve, 500))]);
    if (showTitle) {
      tick("Title");
      for (let i = 0; i < 1.8 * fps; i++) {
        card(ctx, project, W, H);
        await pause();
        elapsed += 1 / fps;
      }
    }
    for (let ci = 0; ci < clips.length; ci++) {
      const clip = clips[ci];
      const secs = secondsOf(clip);
      for (let f = 0; f <= secs * fps; f++) {
        const local = f / fps;
        drawScene(clip, local, clip.name, local / secs, `Animation ${ci + 1} of ${clips.length} · ${clip.duration.toFixed(1)}s`);
        tick(clip.name);
        await pause();
        elapsed += 1 / fps;
      }
    }
    if (!clips.length) {
      for (let f = 0; f <= 6 * fps; f++) {
        drawScene(null, 0, "Static preview", f / (6 * fps), `${project.parts.length} parts`);
        tick("Static preview");
        await pause();
        elapsed += 1 / fps;
      }
    }
    if (showOutro) {
      tick("Finishing");
      for (let i = 0; i < 1.6 * fps; i++) {
        outro(ctx, W, H);
        await pause();
        elapsed += 1 / fps;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  } finally {
    if (rec.state !== "inactive") rec.stop();
    composer.dispose();
    ground.geometry.dispose();
    (ground.material as THREE.Material).dispose();
    env.dispose();
  }
  const blob = await recorded;
  if (!blob.size) throw new Error("The recording came out empty. Try a shorter project.");
  return new Uint8Array(await blob.arrayBuffer());
}
