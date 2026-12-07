import * as THREE from "three";
import type { AnimationClip, EffectDef, Project } from "../core/types";
import { clipTime, posesAt } from "../core/anim";
import { buildProjectGroup } from "./geometry";
import { BACKGROUNDS, bloomChain, EffectInstance, effectBounds, effectEnd, offlineRenderer } from "./vfx";

export interface ClipSheetOptions {
  /** Seconds of the clip; by default the window where its effects play */
  from?: number;
  to?: number;
  frames?: number;
  size?: number;
  view?: "side" | "front" | "top";
  background?: string;
}

export interface ClipFrame {
  at: number;
  /** Effects visible in this frame, with how far into them it is */
  playing: { name: string; at: number }[];
}

/** The asset playing a clip with the effects attached to it, as the viewport shows them. */
export function renderClipSheet(project: Project, clip: AnimationClip, opts: ClipSheetOptions = {}) {
  const events = (clip.events ?? [])
    .filter((e) => e.kind === "effect")
    .map((e) => ({ e, def: project.effects?.find((x) => x.id === e.ref) }))
    .filter((x): x is { e: (typeof x)["e"]; def: EffectDef } => !!x.def);
  const lasts = (def: EffectDef) => (def.loop ? def.duration : effectEnd(def));
  const from = Math.max(0, opts.from ?? (events.length ? Math.min(...events.map((x) => x.e.time)) - 0.08 : 0));
  const to = Math.max(from + 0.05, opts.to ?? (events.length ? Math.max(...events.map((x) => x.e.time + lasts(x.def))) : clip.duration));
  const frames = Math.max(1, Math.min(16, opts.frames ?? 8));
  const tile = opts.size ?? 280;
  const cols = Math.min(4, frames);
  const rows = Math.ceil(frames / cols);

  const r = offlineRenderer();
  r.setPixelRatio(1);
  r.setSize(tile, tile, false);
  const bg = BACKGROUNDS[opts.background ?? "mid"] ?? opts.background ?? BACKGROUNDS.mid;
  r.setClearColor(new THREE.Color(bg), 1);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(bg);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8890a0, 0.9));
  const key = new THREE.DirectionalLight(0xffffff, 1.1);
  key.position.set(4, 8, -6);
  scene.add(key);

  // frame the asset across the window together with every effect where it fires
  const box = new THREE.Box3();
  const pos = new THREE.Vector3();
  const place = (e: (typeof events)[number]["e"], built: ReturnType<typeof buildProjectGroup>) => {
    const node = e.partId ? built.nodes.get(e.partId) : undefined;
    pos.set(...(e.offset ?? [0, 0, 0]));
    if (node) {
      node.updateWorldMatrix(true, false);
      pos.applyMatrix4(node.matrixWorld);
    }
    return pos;
  };
  const pose = (t: number) => {
    const built = buildProjectGroup(project, posesAt(clip, clipTime(clip, t)));
    built.root.updateMatrixWorld(true);
    return built;
  };
  for (let i = 0; i <= 4; i++) {
    const built = pose(from + ((to - from) * i) / 4);
    box.expandByObject(built.root);
    built.dispose();
  }
  for (const x of events) {
    const built = pose(x.e.time);
    const at = place(x.e, built);
    const b = effectBounds(x.def);
    const s = x.e.scale ?? 1;
    const c = b.center.clone().multiplyScalar(s).add(at);
    box.expandByPoint(c.clone().addScalar(b.radius * s * 0.8));
    box.expandByPoint(c.clone().addScalar(-b.radius * s * 0.8));
    built.dispose();
  }
  if (box.isEmpty()) box.set(new THREE.Vector3(-2, 0, -2), new THREE.Vector3(2, 4, 2));
  const center = box.getCenter(new THREE.Vector3());
  const radius = Math.max(1.5, box.getSize(new THREE.Vector3()).length() / 2);
  const cam = new THREE.PerspectiveCamera(38, 1, 0.1, 4000);
  const dist = (radius * 1.02) / Math.sin((38 * Math.PI) / 360);
  if (opts.view === "top") cam.position.set(center.x, center.y + dist, center.z - 0.01);
  else if (opts.view === "front") cam.position.set(center.x, center.y + dist * 0.12, center.z - dist);
  else cam.position.set(center.x + dist * 0.42, center.y + dist * 0.36, center.z - dist * 0.83);
  cam.lookAt(center);
  cam.updateMatrixWorld(true);

  const live = events.map((x) => {
    const inst = new EffectInstance(x.def, x.e.scale ?? 1);
    scene.add(inst.object);
    return { ...x, inst };
  });
  const composer = bloomChain(r, scene, cam, tile);
  const out = document.createElement("canvas");
  out.width = cols * tile;
  out.height = rows * tile;
  const ctx = out.getContext("2d")!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, out.width, out.height);
  const shots: ClipFrame[] = [];
  for (let i = 0; i < frames; i++) {
    const t = frames === 1 ? from : from + ((to - from) * i) / (frames - 1);
    const built = pose(t);
    scene.add(built.root);
    const playing: ClipFrame["playing"] = [];
    for (const x of live) {
      const local = t - x.e.time;
      const on = local >= 0 && (x.def.loop || local <= lasts(x.def));
      x.inst.object.visible = on;
      if (!on) continue;
      x.inst.object.position.copy(place(x.e, built));
      x.inst.update(local, cam);
      playing.push({ name: x.def.name, at: +local.toFixed(2) });
    }
    scene.updateMatrixWorld(true);
    composer.render();
    scene.remove(built.root);
    built.dispose();
    const px = (i % cols) * tile, py = Math.floor(i / cols) * tile;
    ctx.drawImage(r.domElement, px, py);
    ctx.font = "12px ui-monospace, monospace";
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.fillText(`${t.toFixed(2)}s`, px + 8, py + 18);
    ctx.fillStyle = "rgba(255,255,255,0.1)";
    ctx.fillRect(px + tile - 1, py, 1, tile);
    ctx.fillRect(px, py + tile - 1, tile, 1);
    shots.push({ at: +t.toFixed(3), playing });
  }
  for (const x of live) x.inst.dispose();
  composer.dispose();
  const dataUrl = out.toDataURL("image/png");
  return { base64: dataUrl.slice(dataUrl.indexOf(",") + 1), from, to, frames: shots, effects: events.length };
}
