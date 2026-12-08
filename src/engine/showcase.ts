import * as THREE from "three";
import type { AnimationClip, EffectDef, Project } from "../core/types";
import { clipTime, posesAt } from "../core/anim";
import { projectBounds } from "../core/project";
import { buildProjectGroup } from "./geometry";
import { BACKGROUNDS, bloomChain, EffectInstance, offlineRenderer } from "./vfx";

export interface ShowcaseOptions {
  fps?: number;
  /** Longest time spent on one animation, in seconds. Every clip is still shown. */
  clipSeconds?: number;
  onProgress?: (fraction: number, label: string) => void;
}

const W = 1280;
const H = 720;

/** Canvas draw helpers shared by the title cards and the live frames. */
function text(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, size: number, color: string, weight = 600, align: CanvasTextAlign = "left") {
  ctx.font = `${weight} ${size}px Inter, ui-sans-serif, system-ui, sans-serif`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.fillText(value, x, y);
}

function background(ctx: CanvasRenderingContext2D) {
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, "#0b0b10");
  g.addColorStop(0.55, "#131019");
  g.addColorStop(1, "#09090d");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W * 0.78, H * 0.32, 0, W * 0.78, H * 0.32, W * 0.55);
  glow.addColorStop(0, "rgba(139,92,246,0.18)");
  glow.addColorStop(1, "rgba(139,92,246,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
}

function card(ctx: CanvasRenderingContext2D, project: Project) {
  background(ctx);
  text(ctx, "CREATORZ", W / 2, 300, 22, "#a78bfa", 700, "center");
  text(ctx, project.meta.name, W / 2, 382, 58, "#ffffff", 700, "center");
  text(ctx, `${project.parts.length} parts · ${project.animations.length} animation${project.animations.length === 1 ? "" : "s"}`, W / 2, 428, 18, "#a1a1aa", 400, "center");
  text(ctx, "A showcase made automatically", W / 2, H - 56, 14, "#52525b", 400, "center");
}

function outro(ctx: CanvasRenderingContext2D) {
  background(ctx);
  text(ctx, "Made with", W / 2, 330, 22, "#71717a", 400, "center");
  text(ctx, "Creatorz", W / 2, 400, 68, "#ffffff", 700, "center");
  text(ctx, `${W} × ${H} · WebM`, W / 2, H - 56, 14, "#52525b", 400, "center");
}

function pickMime(): string {
  const candidates = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
  return candidates.find((m) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)) ?? "";
}

/**
 * Records a shareable WebM tour of the project: a title card, every animation clip with its
 * effects, and an end card. Frames are rendered offline and captured in real time from a canvas,
 * so the result plays anywhere WebM does (Chrome, Discord, X, GitHub).
 */
export async function renderShowcase(project: Project, opts: ShowcaseOptions = {}): Promise<Uint8Array> {
  if (typeof MediaRecorder === "undefined") throw new Error("Video recording is not supported in this webview.");
  const mimeType = pickMime();
  if (!mimeType) throw new Error("This webview cannot record WebM video. Use the MSI build on Windows 10/11.");
  const fps = Math.max(12, Math.min(60, opts.fps ?? 30));
  const clipSeconds = Math.max(1.2, Math.min(12, opts.clipSeconds ?? 5));
  const clips = project.animations;

  const r = offlineRenderer();
  r.setPixelRatio(1);
  r.setSize(W, H, false);
  r.setClearColor(new THREE.Color(BACKGROUNDS.mid), 1);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BACKGROUNDS.mid);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8890a0, 1.15));
  const key = new THREE.DirectionalLight(0xffffff, 1.5);
  key.position.set(4, 9, -6);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x8b5cf6, 0.5);
  rim.position.set(-5, 4, 5);
  scene.add(rim);

  const bounds = projectBounds(project);
  const min = bounds?.min ?? [-2, 0, -2];
  const max = bounds?.max ?? [2, 4, 2];
  const center = new THREE.Vector3((min[0] + max[0]) / 2, (min[1] + max[1]) / 2 + 0.4, (min[2] + max[2]) / 2);
  const radius = Math.max(2, Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2);
  const cam = new THREE.PerspectiveCamera(38, W / H, 0.1, 5000);
  const dist = (radius * 1.15) / Math.sin((38 * Math.PI) / 360);
  cam.position.set(center.x + dist * 0.38, center.y + dist * 0.3, center.z - dist * 0.88);
  cam.lookAt(center);
  cam.updateMatrixWorld(true);

  const composer = bloomChain(r, scene, cam, W, H);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const stream = canvas.captureStream(fps);
  const rec = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 9_000_000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => {
    if (e.data.size) chunks.push(e.data);
  };
  const recorded = new Promise<Blob>((resolve, reject) => {
    rec.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
    rec.onerror = () => reject(new Error("The video recorder stopped unexpectedly."));
  });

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
    // lower third
    const g = ctx.createLinearGradient(0, H - 150, 0, H);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, "rgba(0,0,0,0.68)");
    ctx.fillStyle = g;
    ctx.fillRect(0, H - 150, W, 150);
    text(ctx, label, 54, H - 58, 27, "#ffffff", 600);
    if (index) text(ctx, index, 54, H - 32, 13, "#a1a1aa", 500);
    ctx.fillStyle = "rgba(255,255,255,0.16)";
    ctx.fillRect(54, H - 20, W - 108, 3);
    ctx.fillStyle = "#a78bfa";
    ctx.fillRect(54, H - 20, (W - 108) * Math.max(0, Math.min(1, progress)), 3);
  };

  const secondsOf = (clip: AnimationClip) => Math.min(clipSeconds, Math.max(1.2, clip.duration || 1.2));
  const total = 1.8 + clips.reduce((n, c) => n + secondsOf(c), 0) + 1.6;
  let elapsed = 0;
  const tick = (label: string) => opts.onProgress?.(Math.min(1, elapsed / total), label);

  rec.start(250);
  try {
    tick("Title");
    for (let i = 0; i < 1.8 * fps; i++) {
      card(ctx, project);
      await pause();
      elapsed += 1 / fps;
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
    tick("Finishing");
    for (let i = 0; i < 1.6 * fps; i++) {
      outro(ctx);
      await pause();
      elapsed += 1 / fps;
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  } finally {
    if (rec.state !== "inactive") rec.stop();
    composer.dispose();
  }
  const blob = await recorded;
  if (!blob.size) throw new Error("The recording came out empty. Try a shorter project.");
  return new Uint8Array(await blob.arrayBuffer());
}
