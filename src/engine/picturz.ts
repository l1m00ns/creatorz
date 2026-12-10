import { ipc, isTauri } from "../lib/ipc";
import { useApp } from "../store/app";
import { bytesToBase64 } from "../core/png";

/**
 * Picturz 3.0.2 — exact images from a declarative scene spec, rendered with the
 * native Canvas2D API (no SVG intermediary). Same spec → same PNG, every time.
 *
 * A spec is plain JSON the agent (or the Picturz studio UI) builds:
 *   { width, height, background, title, subtitle, eyebrow, vignette, grain, shapes[] }
 * Coordinates are pixels, or fractions (0–1) of the canvas when ≤ 1, which makes
 * specs resolution-independent. Shapes: rect, circle, triangle, polygon, star,
 * line, text, image. Text wraps, supports weights/align/letter-spacing/shadow.
 */

export const PICTURZ_PRESETS = {
  "roblox-thumb": { width: 768, height: 432, label: "Roblox thumbnail 768×432" },
  "youtube-thumb": { width: 1280, height: 720, label: "YouTube thumbnail 1280×720" },
  "og": { width: 1200, height: 630, label: "Open Graph 1200×630" },
  icon: { width: 512, height: 512, label: "Icon 512×512" },
  "gui-16x9": { width: 1280, height: 720, label: "GUI mockup 1280×720" },
  avatar: { width: 720, height: 720, label: "Avatar 720×720" },
  "model-card": { width: 1024, height: 1024, label: "Model card 1024×1024" },
  banner: { width: 1920, height: 1080, label: "Banner 1920×1080" },
  "square-1k": { width: 1024, height: 1024, label: "Square 1024×1024" },
  "story-9x16": { width: 1080, height: 1920, label: "Story 1080×1920" },
  "post-4x5": { width: 1080, height: 1350, label: "Post 1080×1350" },
} as const;

export type PicturzPreset = keyof typeof PICTURZ_PRESETS;

export function sanitizePicturzName(name: string): string {
  const clean = name.replace(/[\\/:*"<>|]/g, " ").replace(/\s+/g, " ").trim();
  return (clean || "picturz").slice(0, 80);
}

export type PicturzBackground =
  | { type: "solid"; color: string }
  | { type: "gradient"; from: string; to: string; angle?: number }
  | { type: "image"; src: string; fit?: "cover" | "contain" | "stretch"; darken?: number };

export interface PicturzShapeBase {
  /** Studio layer name (shown in the Picturz Studio layer list; ignored by the renderer). */
  name?: string;
  /** Hidden layers are skipped by the renderer (Studio eye toggle). */
  hidden?: boolean;
  opacity?: number;
  rotation?: number; // degrees, around the shape center
  shadow?: { color?: string; blur?: number; x?: number; y?: number };
}

export type PicturzShape =
  | (PicturzShapeBase & { kind: "rect"; x: number; y: number; w: number; h: number; fill?: string; stroke?: string; strokeWidth?: number; radius?: number })
  | (PicturzShapeBase & { kind: "circle"; x: number; y: number; r?: number; w?: number; h?: number; fill?: string; stroke?: string; strokeWidth?: number })
  | (PicturzShapeBase & { kind: "triangle"; x: number; y: number; w: number; h: number; fill?: string; stroke?: string; strokeWidth?: number })
  | (PicturzShapeBase & { kind: "polygon"; points: [number, number][]; fill?: string; stroke?: string; strokeWidth?: number })
  | (PicturzShapeBase & { kind: "star"; cx: number; cy: number; points?: number; outer: number; inner?: number; fill?: string; stroke?: string; strokeWidth?: number })
  | (PicturzShapeBase & { kind: "line"; x1: number; y1: number; x2: number; y2: number; stroke: string; width?: number; dash?: number[] })
  | (PicturzShapeBase & { kind: "text"; x: number; y: number; text: string; size?: number; font?: string; weight?: number | string; fill?: string; align?: "left" | "center" | "right"; letterSpacing?: number; lineHeight?: number; maxWidth?: number; stroke?: string; strokeWidth?: number })
  | (PicturzShapeBase & { kind: "image"; src: string; x: number; y: number; w: number; h: number; fit?: "cover" | "contain" | "stretch"; radius?: number });

export interface PicturzSpec {
  width?: number;
  height?: number;
  background?: PicturzBackground;
  eyebrow?: string;
  title?: string;
  subtitle?: string;
  titleSize?: number;
  font?: string;
  /** 0–1, darkened edges for a photographic finish */
  vignette?: number;
  /** 0–1 film grain (seeded, deterministic) */
  grain?: number;
  seed?: number;
  shapes?: PicturzShape[];
}

const MAX_DIM = 4096;

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Pixels, or a 0–1 fraction of `base` when the value is ≤ 1. */
const dim = (v: number, base: number) => (v <= 1 && v >= 0 ? v * base : v);

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

async function loadImage(src: string): Promise<HTMLImageElement> {
  const img = new Image();
  if (/^https?:/i.test(src)) img.crossOrigin = "anonymous";
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error("An image shape could not be loaded (check the URL / data URL)."));
    img.src = src;
  });
  return img;
}

function drawImageFit(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number, fit: "cover" | "contain" | "stretch") {
  if (fit === "stretch") { ctx.drawImage(img, x, y, w, h); return; }
  const scale = fit === "cover" ? Math.max(w / img.naturalWidth, h / img.naturalHeight) : Math.min(w / img.naturalWidth, h / img.naturalHeight);
  const dw = img.naturalWidth * scale, dh = img.naturalHeight * scale;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth?: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    if (!maxWidth || maxWidth <= 0) { out.push(para); continue; }
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) { out.push(""); continue; }
    let line = words[0];
    for (let i = 1; i < words.length; i++) {
      const trial = `${line} ${words[i]}`;
      if (ctx.measureText(trial).width > maxWidth && line) { out.push(line); line = words[i]; }
      else line = trial;
    }
    out.push(line);
  }
  return out;
}

function drawTextBlock(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number, y: number,
  opts: { size: number; font: string; weight?: number | string; fill: string; align?: "left" | "center" | "right"; letterSpacing?: number; lineHeight?: number; maxWidth?: number; stroke?: string; strokeWidth?: number },
) {
  const align = opts.align ?? "left";
  ctx.save();
  ctx.font = `${opts.weight ?? 700} ${opts.size}px ${opts.font}`;
  ctx.fillStyle = opts.fill;
  ctx.textAlign = align;
  ctx.textBaseline = "top";
  try { (ctx as unknown as { letterSpacing: string }).letterSpacing = `${opts.letterSpacing ?? 0}px`; } catch { /* older canvas */ }
  const lines = wrapLines(ctx, text, opts.maxWidth);
  const lh = opts.size * (opts.lineHeight ?? 1.18);
  lines.forEach((line, i) => {
    const ly = y + i * lh;
    if (opts.stroke) { ctx.lineWidth = opts.strokeWidth ?? Math.max(2, opts.size * 0.06); ctx.strokeStyle = opts.stroke; ctx.lineJoin = "round"; ctx.strokeText(line, x, ly); }
    ctx.fillText(line, x, ly);
  });
  ctx.restore();
  return lines.length * lh;
}

function applyShadow(ctx: CanvasRenderingContext2D, sh?: PicturzShapeBase["shadow"]) {
  if (!sh) return;
  ctx.shadowColor = sh.color ?? "rgba(0,0,0,0.35)";
  ctx.shadowBlur = sh.blur ?? 12;
  ctx.shadowOffsetX = sh.x ?? 0;
  ctx.shadowOffsetY = sh.y ?? 6;
}

async function drawShape(ctx: CanvasRenderingContext2D, s: PicturzShape, W: number, H: number) {
  ctx.save();
  if (s.opacity !== undefined) ctx.globalAlpha = Math.max(0, Math.min(1, s.opacity));
  applyShadow(ctx, s.shadow);

  const paint = (fill?: string, stroke?: string, sw?: number) => {
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = sw ?? 2; ctx.stroke(); }
  };

  // rotation around a shape-specific center
  const rot = s.rotation ?? 0;
  if (rot) {
    let cx = W / 2, cy = H / 2;
    if (s.kind === "rect" || s.kind === "circle" || s.kind === "triangle" || s.kind === "image") { const wdim = s.kind === "circle" ? (s.r ?? s.w ?? 0.1) : s.w; const hdim = s.kind === "circle" ? (s.r ?? s.h ?? 0.1) : s.h; cx = dim(s.x, W) + dim(wdim, W) / 2; cy = dim(s.y, H) + dim(hdim, H) / 2; }
    else if (s.kind === "star") { cx = dim(s.cx, W); cy = dim(s.cy, H); }
    else if (s.kind === "line") { cx = (dim(s.x1, W) + dim(s.x2, W)) / 2; cy = (dim(s.y1, H) + dim(s.y2, H)) / 2; }
    else if (s.kind === "text") { cx = dim(s.x, W); cy = dim(s.y, H); }
    const rad = (rot * Math.PI) / 180;
    ctx.translate(cx, cy); ctx.rotate(rad); ctx.translate(-cx, -cy);
  }

  switch (s.kind) {
    case "rect": {
      const x = dim(s.x, W), y = dim(s.y, H), w = dim(s.w, W), h = dim(s.h, H);
      if (s.radius) { roundedRect(ctx, x, y, w, h, dim(s.radius, Math.min(W, H))); } else ctx.beginPath(), ctx.rect(x, y, w, h);
      paint(s.fill, s.stroke, s.strokeWidth);
      break;
    }
    case "circle": {
      const cx = dim(s.x, W), cy = dim(s.y, H);
      const r = s.r !== undefined ? Math.max(dim(s.r, Math.min(W, H)), 0) : Math.max(dim(s.w ?? 0.1, W), dim(s.h ?? 0.1, H)) / 2;
      ctx.beginPath(); ctx.ellipse(cx, cy, s.w !== undefined ? dim(s.w, W) / 2 : r, s.h !== undefined ? dim(s.h, H) / 2 : r, 0, 0, Math.PI * 2);
      paint(s.fill, s.stroke, s.strokeWidth);
      break;
    }
    case "triangle": {
      const x = dim(s.x, W), y = dim(s.y, H), w = dim(s.w, W), h = dim(s.h, H);
      ctx.beginPath(); ctx.moveTo(x + w / 2, y); ctx.lineTo(x + w, y + h); ctx.lineTo(x, y + h); ctx.closePath();
      paint(s.fill, s.stroke, s.strokeWidth);
      break;
    }
    case "polygon": {
      if (s.points.length >= 3) {
        ctx.beginPath();
        s.points.forEach(([px, py], i) => { const X = dim(px, W), Y = dim(py, H); i === 0 ? ctx.moveTo(X, Y) : ctx.lineTo(X, Y); });
        ctx.closePath();
        paint(s.fill, s.stroke, s.strokeWidth);
      }
      break;
    }
    case "star": {
      const cx = dim(s.cx, W), cy = dim(s.cy, H), outer = dim(s.outer, Math.min(W, H));
      const points = Math.max(3, Math.round(s.points ?? 5));
      const inner = s.inner !== undefined ? dim(s.inner, Math.min(W, H)) : outer * 0.45;
      ctx.beginPath();
      for (let i = 0; i < points * 2; i++) {
        const r = i % 2 === 0 ? outer : inner;
        const a = (Math.PI * i) / points - Math.PI / 2;
        const X = cx + Math.cos(a) * r, Y = cy + Math.sin(a) * r;
        i === 0 ? ctx.moveTo(X, Y) : ctx.lineTo(X, Y);
      }
      ctx.closePath();
      paint(s.fill, s.stroke, s.strokeWidth);
      break;
    }
    case "line": {
      ctx.beginPath();
      ctx.moveTo(dim(s.x1, W), dim(s.y1, H)); ctx.lineTo(dim(s.x2, W), dim(s.y2, H));
      ctx.strokeStyle = s.stroke; ctx.lineWidth = s.width ?? 3; ctx.lineCap = "round";
      if (s.dash?.length) ctx.setLineDash(s.dash);
      ctx.stroke();
      break;
    }
    case "text": {
      const size = s.size !== undefined && s.size > 2 ? s.size : H * (s.size ?? 0.09);
      drawTextBlock(ctx, s.text, dim(s.x, W), dim(s.y, H), {
        size, font: s.font ?? "Arial, Helvetica, sans-serif", weight: s.weight, fill: s.fill ?? "#ffffff",
        align: s.align, letterSpacing: s.letterSpacing, lineHeight: s.lineHeight,
        maxWidth: s.maxWidth !== undefined ? dim(s.maxWidth, W) : W * 0.9, stroke: s.stroke, strokeWidth: s.strokeWidth,
      });
      break;
    }
    case "image": {
      const x = dim(s.x, W), y = dim(s.y, H), w = dim(s.w, W), h = dim(s.h, H);
      const img = await loadImage(s.src);
      if (s.radius) { roundedRect(ctx, x, y, w, h, dim(s.radius, Math.min(W, H))); ctx.clip(); }
      drawImageFit(ctx, img, x, y, w, h, s.fit ?? "cover");
      break;
    }
  }
  ctx.restore();
}

/** Render a full Picturz spec to PNG bytes. Deterministic for a given spec. */
export async function renderPicturzSpec(spec: PicturzSpec): Promise<{ png: Uint8Array; width: number; height: number }> {
  const width = Math.round(spec.width ?? 1280);
  const height = Math.round(spec.height ?? 720);
  if (!width || !height || width > MAX_DIM || height > MAX_DIM) throw new Error(`Picturz canvas must be between 1×1 and ${MAX_DIM}×${MAX_DIM}.`);
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is unavailable in this webview.");

  // background
  const bg = spec.background ?? { type: "gradient" as const, from: "#274b8f", to: "#e8862a" };
  if (bg.type === "solid") {
    ctx.fillStyle = bg.color; ctx.fillRect(0, 0, width, height);
  } else if (bg.type === "gradient") {
    const angle = (((bg.angle ?? 180) % 360) + 360) % 360;
    const rad = (angle * Math.PI) / 180 - Math.PI / 2;
    const cx = width / 2, cy = height / 2;
    const half = Math.abs(Math.cos(rad)) * (width / 2) + Math.abs(Math.sin(rad)) * (height / 2);
    const g = ctx.createLinearGradient(cx - Math.cos(rad) * half, cy - Math.sin(rad) * half, cx + Math.cos(rad) * half, cy + Math.sin(rad) * half);
    g.addColorStop(0, bg.from); g.addColorStop(1, bg.to);
    ctx.fillStyle = g; ctx.fillRect(0, 0, width, height);
  } else {
    const img = await loadImage(bg.src);
    drawImageFit(ctx, img, 0, 0, width, height, bg.fit ?? "cover");
    if (bg.darken) { ctx.fillStyle = `rgba(0,0,0,${Math.max(0, Math.min(1, bg.darken))})`; ctx.fillRect(0, 0, width, height); }
  }

  // custom shapes, in order (hidden studio layers skipped)
  for (const shape of spec.shapes ?? []) if (!shape.hidden) await drawShape(ctx, shape, width, height);

  // headline block (eyebrow above title above subtitle, centered by default)
  const font = spec.font ?? "Arial, Helvetica, sans-serif";
  const block: { text: string; size: number; weight: number; fill: string; spacing?: number; dy: number }[] = [];
  if (spec.eyebrow) block.push({ text: spec.eyebrow.toUpperCase(), size: height * 0.032, weight: 700, fill: "rgba(255,255,255,0.85)", spacing: height * 0.012, dy: 0 });
  if (spec.title) block.push({ text: spec.title, size: spec.titleSize && spec.titleSize > 2 ? spec.titleSize : height * 0.13, weight: 900, fill: "#ffffff", dy: 0 });
  if (spec.subtitle) block.push({ text: spec.subtitle, size: height * 0.045, weight: 400, fill: "rgba(255,255,255,0.92)", dy: 0 });
  if (block.length) {
    ctx.save();
    ctx.font = `900 ${height * 0.13}px ${font}`;
    const titleLines = spec.title ? wrapLines(ctx, spec.title, width * 0.88).length : 0;
    void titleLines;
    let y = height * 0.5 - block.reduce((acc, b) => acc + b.size * 1.25, 0) / 2;
    for (const b of block) {
      const h = drawTextBlock(ctx, b.text, width / 2, y, { size: b.size, font, weight: b.weight, fill: b.fill, align: "center", letterSpacing: b.spacing, lineHeight: 1.12, maxWidth: width * 0.88, stroke: "rgba(0,0,0,0.28)", strokeWidth: Math.max(2, b.size * 0.05) });
      y += h + b.size * 0.28;
    }
    ctx.restore();
  }

  // vignette
  if (spec.vignette && spec.vignette > 0) {
    const a = Math.max(0, Math.min(1, spec.vignette));
    const g = ctx.createRadialGradient(width / 2, height / 2, Math.min(width, height) * 0.42, width / 2, height / 2, Math.max(width, height) * 0.72);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, `rgba(0,0,0,${a * 0.55})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, width, height);
  }

  // deterministic grain
  if (spec.grain && spec.grain > 0) {
    const amount = Math.max(0, Math.min(1, spec.grain));
    const rng = mulberry32(spec.seed ?? 7);
    const step = 3;
    const imgData = ctx.getImageData(0, 0, width, height);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4 * step) {
      const n = (rng() - 0.5) * 255 * amount * 0.35;
      d[i] += n; d[i + 1] += n; d[i + 2] += n;
    }
    ctx.putImageData(imgData, 0, 0);
  }

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("PNG encoding failed.");
  return { png: new Uint8Array(await blob.arrayBuffer()), width, height };
}

/** Back-compat scene renderer (canvas-native now, same signature). */
export async function renderScenePng(opts: {
  title?: string;
  subtitle?: string;
  width: number;
  height: number;
  sky: [string, string];
  ground: string;
  shapes: { kind: "circle" | "rect" | "triangle"; x: number; y: number; w: number; h: number; fill: string; opacity?: number }[];
}): Promise<Uint8Array> {
  const { width, height } = opts;
  const shapes: PicturzShape[] = opts.shapes.map((s) => ({ ...s } as PicturzShape));
  shapes.push({ kind: "rect", x: 0, y: height * 0.78, w: width, h: height * 0.22, fill: opts.ground });
  const r = await renderPicturzSpec({
    width, height,
    background: { type: "gradient", from: opts.sky[0], to: opts.sky[1] },
    title: opts.title, subtitle: opts.subtitle,
    shapes: [...shapes.filter((s) => s.kind !== "rect" || (s as { y: number }).y < height * 0.78), ...shapes.filter((s) => s.kind === "rect" && (s as { y: number }).y >= height * 0.78)],
  });
  return r.png;
}

/**
 * Legacy SVG rasterizer — kept only so old saved specs / external callers keep
 * working. Picturz 3.0.2 renders natively on canvas (see renderPicturzSpec);
 * prefer specs for new work. SVG is still not clickable from user code by URL.
 */
export async function renderSvgToPng(svg: string, target?: { width: number; height: number }): Promise<{ png: Uint8Array; width: number; height: number }> {
  const wM = /width="([\d.]+)"/.exec(svg)?.[1];
  const hM = /height="([\d.]+)"/.exec(svg)?.[1];
  const vb = /viewBox="([\d.\s-]+)"/.exec(svg)?.[1]?.trim().split(/[\s,]+/).map(Number);
  const srcW = wM ? Number(wM) : vb && vb.length === 4 ? vb[2] : 512;
  const srcH = hM ? Number(hM) : vb && vb.length === 4 ? vb[3] : 512;
  const width = Math.max(1, Math.round(target?.width ?? srcW));
  const height = Math.max(1, Math.round(target?.height ?? srcH));
  if (width > MAX_DIM || height > MAX_DIM) throw new Error(`Picturz images are capped at ${MAX_DIM}×${MAX_DIM}.`);
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const img = await loadImage(url);
    const canvas = document.createElement("canvas");
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas is unavailable in this webview.");
    ctx.drawImage(img, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("PNG encoding failed.");
    return { png: new Uint8Array(await blob.arrayBuffer()), width, height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

// ------------------------------------------------------------------ ForgeGUI

export interface ForgeGenerationOutput {
  fileId: string;
  url?: string;
  kind: string;
  mime?: string;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function forgeKey(): string {
  return useApp.getState().settings.forgegui?.apiKey?.trim() ?? "";
}

export function forgeError(body: unknown, status: number): string {
  const err = (body as { error?: { code?: string; message?: string; retryable?: boolean } } | null)?.error;
  if (err) return `ForgeGUI ${status} ${err.code ?? ""}: ${err.message ?? JSON.stringify(body).slice(0, 300)}${err.retryable ? " (retryable)" : ""}`.trim();
  return `ForgeGUI answered ${status}: ${JSON.stringify(body).slice(0, 400)}`;
}

const MIME_EXT: Record<string, string> = {
  "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif",
  "audio/mpeg": "mp3", "audio/mp3": "mp3", "audio/wav": "wav", "audio/x-wav": "wav", "audio/ogg": "ogg", "audio/flac": "flac",
  "model/gltf-binary": "glb", "application/octet-stream": "bin", "video/mp4": "mp4",
};

/**
 * Create a ForgeGUI generation, poll it, download every output and save it into
 * My Stuff → Picturz with its REAL extension (images, audio, GLB, video alike —
 * picturz_save now carries a format, nothing is mislabeled `.png` anymore).
 */
export async function runForgeGeneration(opts: {
  type: string;
  prompt: string;
  parameters?: Record<string, unknown>;
  referenceImageIds?: string[];
  maxCredits?: number;
  name?: string;
  timeoutMs?: number;
}): Promise<{ generationId: string; status: string; saved: { name: string; path: string; bytes: number }[]; note: string }> {
  if (!isTauri) throw new Error("ForgeGUI needs the desktop app.");
  const apiKey = forgeKey();
  if (!apiKey) throw new Error("No ForgeGUI API key. The user adds one in Settings → ForgeGUI (forgegui.dev → Dashboard → API Keys). Picturz code rendering still works without it.");
  const idempotencyKey = `cz-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  const body: Record<string, unknown> = { type: opts.type, prompt: opts.prompt };
  if (opts.parameters && Object.keys(opts.parameters).length) body.parameters = opts.parameters;
  if (opts.referenceImageIds?.length) body.reference_image_ids = opts.referenceImageIds;
  if (opts.maxCredits !== undefined) body.max_credits = opts.maxCredits;
  const created = await ipc.forgeguiRequest({ apiKey, method: "POST", path: "/api/v1/generations", body, idempotencyKey });
  if (!created.ok) throw new Error(forgeError(created.body, created.status));
  const genId = String((created.body as { id?: unknown } | null)?.id ?? "");
  if (!genId) throw new Error(`ForgeGUI did not return a generation id: ${JSON.stringify(created.body).slice(0, 300)}`);

  const deadline = Date.now() + (opts.timeoutMs ?? 600_000);
  let status = "queued";
  let lastBody: unknown = created.body;
  while (Date.now() < deadline) {
    await sleep(4000);
    const poll = await ipc.forgeguiRequest({ apiKey, method: "GET", path: `/api/v1/generations/${encodeURIComponent(genId)}` });
    if (!poll.ok) throw new Error(forgeError(poll.body, poll.status));
    lastBody = poll.body;
    status = String((poll.body as { status?: unknown } | null)?.status ?? status);
    if (["succeeded", "partially_succeeded", "failed"].includes(status)) break;
  }
  if (!["succeeded", "partially_succeeded"].includes(status)) {
    throw new Error(`ForgeGUI generation ${genId} ended with status "${status}": ${JSON.stringify(lastBody).slice(0, 400)}`);
  }

  const outputs = ((lastBody as { outputs?: unknown[] } | null)?.outputs ?? []) as Record<string, unknown>[];
  const saved: { name: string; path: string; bytes: number }[] = [];
  for (let i = 0; i < outputs.length; i++) {
    const file = (outputs[i].file ?? outputs[i]) as Record<string, unknown>;
    const rawId = String(file.id ?? file.file_id ?? file.download_url ?? "");
    if (!rawId) continue;
    const fileId = rawId.replace(/^\/api\/v1\/files\//, "").replace(/^files\//, "");
    if (!fileId) continue;
    const dl = await ipc.forgeguiDownload({ apiKey, fileId });
    const mime = (dl.mime ?? "").split(";")[0].trim().toLowerCase();
    const ext = MIME_EXT[mime] ?? (dl.path ?? "").split(".").pop() ?? "bin";
    const base = sanitizePicturzName(opts.name ?? opts.prompt.slice(0, 60));
    const name = outputs.length > 1 ? `${base} ${i + 1}` : base;
    if (dl.base64) {
      const rec = await ipc.picturzSave({
        name,
        base64: dl.base64,
        format: ext === "bin" ? undefined : ext,
        meta: { source: "forgegui", type: opts.type, prompt: opts.prompt, generationId: genId, mime, format: ext, parameters: opts.parameters ?? {} },
      });
      saved.push({ name: rec.name, path: rec.path, bytes: rec.bytes });
    } else if (dl.path) {
      saved.push({ name: `${name}.${ext}`, path: dl.path, bytes: dl.bytes });
    }
  }
  return { generationId: genId, status, saved, note: saved.length ? `Saved ${saved.length} output(s) to My Stuff → Picturz with their real format (image, audio, model…).` : "Generation succeeded but returned no downloadable outputs." };
}

export { bytesToBase64 };
