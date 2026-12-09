/**
 * Procedural textures for mesh shapes: colour map + tangent-space normal map.
 *
 * Everything is generated on a canvas from a preset and optional pattern layers, so the AI can
 * author a complete texture with no image upload and the result survives save/export as PNG data
 * URLs. No renderer is needed here, which keeps the tool synchronous and deterministic.
 */

export const TEXTURE_PRESETS = [
  "wood",
  "metal",
  "stone",
  "brick",
  "marble",
  "fabric",
  "leather",
  "skin",
  "scales",
  "rust",
  "camo",
  "concrete",
  "grass",
  "sand",
  "snow",
  "lava",
  "water",
  "neon",
  "circuit",
  "clouds",
  "gradient",
  "noise",
  "custom",
] as const;

export type TexturePreset = (typeof TEXTURE_PRESETS)[number];

export const TEXTURE_PATTERNS = ["noise", "spots", "stripes", "checker", "cells", "scratches", "cracks", "waves", "grain", "gradient"] as const;
export type TexturePattern = (typeof TEXTURE_PATTERNS)[number];

export interface TextureLayerInput {
  pattern: TexturePattern;
  color: string;
  opacity?: number;
  /** Feature size: 0.25 small, 4 very large. */
  scale?: number;
  /** Degrees. */
  angle?: number;
  seed?: number;
}

export interface TextureOptions {
  preset: TexturePreset;
  colors: string[];
  size?: number;
  seed?: number;
  scale?: number;
  contrast?: number;
  /** Normal-map strength: 0 flat, 0.4 subtle, 1 strong. */
  relief?: number;
  layers?: TextureLayerInput[];
}

export interface GeneratedTexture {
  map: string;
  normalMap: string;
  width: number;
  height: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);

function rng(seed: number) {
  let t = seed >>> 0 || 1;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function rgb(hex: string): [number, number, number] {
  const s = String(hex).trim().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/i.test(s)) return [parseInt(s[0] + s[0], 16), parseInt(s[1] + s[1], 16), parseInt(s[2] + s[2], 16)];
  if (/^[0-9a-f]{6}$/i.test(s)) return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
  return [160, 160, 168];
}
const rgba = (hex: string, a: number) => {
  const [r, g, b] = rgb(hex);
  return `rgba(${r},${g},${b},${clamp(a, 0, 1)})`;
};
const lighten = (hex: string, amount: number) => {
  const [r, g, b] = rgb(hex);
  const f = (v: number) => Math.round(clamp(v + 255 * amount, 0, 255));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
};
const darken = (hex: string, amount: number) => lighten(hex, -amount);
const pick = <T,>(r: () => number, list: T[]): T => list[Math.floor(r() * list.length) % list.length];

const PRESET_COLORS: Record<TexturePreset, string[]> = {
  wood: ["#9a6335", "#6f4222", "#c08b52"],
  metal: ["#9ba4ae", "#d6dde4", "#5f6871"],
  stone: ["#8c9298", "#b4bac0", "#5d6268"],
  brick: ["#a95543", "#d8c6ad", "#7d3a2d"],
  marble: ["#e9e7e1", "#b9b6ae", "#ffffff"],
  fabric: ["#4b5fa8", "#33437d", "#7386c8"],
  leather: ["#6b4228", "#8a5836", "#3f2617"],
  skin: ["#d7a173", "#b97e52", "#edbe93"],
  scales: ["#3e7f70", "#2c5c51", "#67a892"],
  rust: ["#8c4a2b", "#b46634", "#4a2b1d"],
  camo: ["#5a663d", "#39462b", "#8a8257", "#2a3122"],
  concrete: ["#9c9c9a", "#b8b8b4", "#70706e"],
  grass: ["#4f7a35", "#345523", "#79a64b"],
  sand: ["#d6bd8a", "#b89b68", "#f0dbb0"],
  snow: ["#eef3f8", "#cfdce8", "#ffffff"],
  lava: ["#ff6b2c", "#ffd166", "#2a1712"],
  water: ["#2d7f9e", "#4fb2c8", "#174f66"],
  neon: ["#7f5af0", "#2cb9ff", "#101018"],
  circuit: ["#1b3b32", "#45e0a8", "#0b1512"],
  clouds: ["#9fc6e8", "#e8f3fc", "#5d86ad"],
  gradient: ["#7f5af0", "#2cb9ff", "#ff7ab6"],
  noise: ["#8c8c94", "#c4c4cc", "#55555c"],
  custom: ["#b0b0b8", "#e0e0e6", "#707078"],
};

function fill(ctx: CanvasRenderingContext2D, w: number, h: number, color: string | CanvasGradient) {
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, w, h);
}

let activeRandom: () => number = Math.random;

function softBlob(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, color: string, alpha = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((activeRandom() - 0.5) * 0.8);
  ctx.fillStyle = rgba(color, alpha);
  ctx.beginPath();
  ctx.ellipse(0, 0, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function grain(ctx: CanvasRenderingContext2D, w: number, h: number, r: () => number, amount: number, colors: string[]) {
  const count = Math.round((w * h) / 900 * clamp(amount, 0, 4));
  for (let i = 0; i < count; i++) {
    const x = r() * w;
    const y = r() * h;
    const s = 0.5 + r() * 2.2;
    ctx.fillStyle = rgba(pick(r, colors), 0.08 + r() * 0.28);
    ctx.fillRect(x, y, s, s);
  }
}

function waves(ctx: CanvasRenderingContext2D, w: number, h: number, r: () => number, color: string, scale: number, alpha: number) {
  const step = Math.max(8, (Math.min(w, h) / 10) * scale);
  for (let y = -step; y < h + step; y += step) {
    ctx.beginPath();
    for (let x = 0; x <= w; x += 4) {
      const yy = y + Math.sin(x / (step * 0.9) + y * 0.03) * step * 0.22;
      if (x === 0) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.strokeStyle = rgba(color, alpha);
    ctx.lineWidth = Math.max(1, step * 0.08);
    ctx.stroke();
  }
}

function stripes(ctx: CanvasRenderingContext2D, w: number, h: number, color: string, scale: number, alpha: number, angle: number) {
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate((angle * Math.PI) / 180);
  const step = Math.max(4, (Math.min(w, h) / 12) * scale);
  ctx.fillStyle = rgba(color, alpha);
  for (let x = -w * 1.5; x < w * 1.5; x += step * 2) ctx.fillRect(x, -h * 1.5, step, h * 3);
  ctx.restore();
}

function checker(ctx: CanvasRenderingContext2D, w: number, h: number, color: string, scale: number, alpha: number) {
  const step = Math.max(6, (Math.min(w, h) / 10) * scale);
  ctx.fillStyle = rgba(color, alpha);
  for (let y = 0; y < h; y += step)
    for (let x = 0; x < w; x += step) if ((Math.floor(x / step) + Math.floor(y / step)) % 2 === 0) ctx.fillRect(x, y, step, step);
}

function cells(ctx: CanvasRenderingContext2D, w: number, h: number, r: () => number, color: string, scale: number, alpha: number) {
  const cols = Math.max(3, Math.round(12 / Math.max(0.25, scale)));
  const cw = w / cols;
  const ch = cw * 0.8;
  for (let y = -ch; y < h + ch; y += ch) {
    for (let x = -cw; x < w + cw; x += cw) {
      const px = x + (Math.floor(y / ch) % 2) * cw * 0.5 + (r() - 0.5) * cw * 0.2;
      const py = y + (r() - 0.5) * ch * 0.2;
      ctx.strokeStyle = rgba(color, alpha);
      ctx.lineWidth = Math.max(1, cw * 0.05);
      ctx.beginPath();
      ctx.ellipse(px, py, cw * 0.48, ch * 0.46, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

function scratches(ctx: CanvasRenderingContext2D, w: number, h: number, r: () => number, color: string, scale: number, alpha: number) {
  const count = Math.round(40 + 100 / Math.max(0.25, scale));
  ctx.strokeStyle = rgba(color, alpha);
  for (let i = 0; i < count; i++) {
    const x = r() * w;
    const y = r() * h;
    const len = (5 + r() * 40) * scale;
    const a = r() * Math.PI * 2;
    ctx.lineWidth = 0.5 + r() * 1.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    ctx.stroke();
  }
}

function cracks(ctx: CanvasRenderingContext2D, w: number, h: number, r: () => number, color: string, scale: number, alpha: number) {
  const count = Math.round(3 + 7 / Math.max(0.25, scale));
  ctx.strokeStyle = rgba(color, alpha);
  for (let i = 0; i < count; i++) {
    let x = r() * w;
    let y = r() * h;
    ctx.lineWidth = 1 + r() * 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 0; s < 8; s++) {
      x += (r() - 0.5) * 30 * scale;
      y += (r() - 0.5) * 30 * scale;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

function spots(ctx: CanvasRenderingContext2D, w: number, h: number, r: () => number, color: string, scale: number, alpha: number) {
  const count = Math.round(8 + 26 / Math.max(0.25, scale));
  for (let i = 0; i < count; i++) softBlob(ctx, r() * w, r() * h, (w / 30) * scale * (0.5 + r() * 2), (h / 30) * scale * (0.5 + r() * 2), color, alpha * (0.3 + r() * 0.7));
}

function paintPreset(ctx: CanvasRenderingContext2D, w: number, h: number, preset: TexturePreset, colors: string[], scale: number, r: () => number) {
  const c0 = colors[0] ?? PRESET_COLORS[preset][0];
  const c1 = colors[1] ?? PRESET_COLORS[preset][1];
  const c2 = colors[2] ?? PRESET_COLORS[preset][2];
  const rad = Math.max(w, h);
  switch (preset) {
    case "wood": {
      fill(ctx, w, h, c0);
      const boards = Math.max(3, Math.round(7 / Math.max(0.35, scale)));
      const bh = h / boards;
      for (let i = 0; i < boards; i++) {
        const y = i * bh;
        const tone = i % 2 ? c1 : c0;
        ctx.fillStyle = rgba(tone, 0.45);
        ctx.fillRect(0, y, w, bh);
        ctx.strokeStyle = rgba(darken(tone, 0.16), 0.7);
        ctx.lineWidth = Math.max(1, bh * 0.035);
        ctx.beginPath();
        ctx.moveTo(0, y + bh);
        ctx.lineTo(w, y + bh);
        ctx.stroke();
        for (let g = 0; g < 7; g++) {
          ctx.beginPath();
          for (let x = 0; x <= w; x += 5) {
            const yy = y + bh * (0.18 + 0.64 * ((g + 0.5) / 7)) + Math.sin(x * 0.02 + g * 2.1 + i) * bh * 0.025;
            if (x === 0) ctx.moveTo(x, yy);
            else ctx.lineTo(x, yy);
          }
          ctx.strokeStyle = rgba(c1, 0.16 + r() * 0.12);
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }
      grain(ctx, w, h, r, 0.7, [c1, c2, darken(c0, 0.2)]);
      break;
    }
    case "metal": {
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, c1);
      g.addColorStop(0.45, c0);
      g.addColorStop(1, c1);
      fill(ctx, w, h, g);
      for (let i = 0; i < 420; i++) {
        const y = r() * h;
        ctx.strokeStyle = rgba(r() > 0.5 ? c1 : darken(c0, 0.12), 0.08 + r() * 0.16);
        ctx.lineWidth = 0.5 + r();
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y + (r() - 0.5) * 4);
        ctx.stroke();
      }
      scratches(ctx, w, h, r, c1, scale * 0.8, 0.22);
      spots(ctx, w, h, r, darken(c0, 0.1), scale * 1.5, 0.08);
      break;
    }
    case "stone": {
      fill(ctx, w, h, c0);
      spots(ctx, w, h, r, c1, scale * 2.2, 0.28);
      spots(ctx, w, h, r, c2, scale * 1.3, 0.2);
      grain(ctx, w, h, r, 1.8, [c1, c2, darken(c0, 0.2)]);
      cracks(ctx, w, h, r, darken(c0, 0.25), scale, 0.4);
      break;
    }
    case "brick": {
      fill(ctx, w, h, c2);
      const rows = Math.max(3, Math.round(7 / Math.max(0.35, scale)));
      const rh = h / rows;
      const bw = w / Math.max(3, Math.round(4 / Math.max(0.35, scale)));
      const mortar = 2 + rh * 0.08;
      for (let row = 0; row < rows; row++) {
        const off = row % 2 ? -bw / 2 : 0;
        for (let x = off - bw; x < w + bw; x += bw) {
          const shade = 0.08 + r() * 0.18;
          ctx.fillStyle = rgba(lighten(c0, shade), 0.95);
          ctx.fillRect(x + mortar, row * rh + mortar, bw - mortar * 2, rh - mortar * 2);
          ctx.fillStyle = rgba(darken(c0, 0.12), 0.2);
          ctx.fillRect(x + mortar, row * rh + rh - mortar * 2, bw - mortar * 2, mortar);
        }
      }
      grain(ctx, w, h, r, 1.1, [c0, c1, c2]);
      break;
    }
    case "marble": {
      fill(ctx, w, h, c0);
      for (let i = 0; i < 9; i++) {
        ctx.beginPath();
        let x = -20;
        let y = r() * h;
        ctx.moveTo(x, y);
        for (let s = 0; s < 8; s++) {
          x += w / 7;
          y += (r() - 0.5) * h * 0.22;
          ctx.lineTo(x, y);
        }
        ctx.strokeStyle = rgba(i % 2 ? c1 : c2, 0.1 + r() * 0.2);
        ctx.lineWidth = 0.6 + r() * 2.2;
        ctx.stroke();
      }
      spots(ctx, w, h, r, c1, scale * 2, 0.06);
      break;
    }
    case "fabric": {
      fill(ctx, w, h, c0);
      const step = Math.max(3, 7 * scale);
      for (let x = 0; x < w; x += step * 2) {
        ctx.fillStyle = rgba(c1, 0.28);
        ctx.fillRect(x, 0, step, h);
        ctx.fillStyle = rgba(c2, 0.12);
        ctx.fillRect(x + step, 0, step, h);
      }
      for (let y = 0; y < h; y += step) {
        ctx.fillStyle = rgba(c2, 0.16);
        ctx.fillRect(0, y, w, Math.max(1, step * 0.25));
      }
      grain(ctx, w, h, r, 0.7, [c1, c2]);
      break;
    }
    case "leather": {
      fill(ctx, w, h, c0);
      cells(ctx, w, h, r, darken(c0, 0.22), scale * 1.6, 0.34);
      spots(ctx, w, h, r, c1, scale * 0.9, 0.16);
      grain(ctx, w, h, r, 1.1, [c1, c2, darken(c0, 0.2)]);
      break;
    }
    case "skin": {
      fill(ctx, w, h, c0);
      spots(ctx, w, h, r, c1, scale * 2.6, 0.14);
      spots(ctx, w, h, r, c2, scale * 1.4, 0.1);
      grain(ctx, w, h, r, 1.5, [c1, c2]);
      break;
    }
    case "scales": {
      fill(ctx, w, h, c1);
      const size = Math.max(8, (Math.min(w, h) / 10) * scale);
      for (let row = -1; row < h / size + 2; row++) {
        for (let col = -1; col < w / size + 2; col++) {
          const x = col * size + (row % 2 ? size / 2 : 0);
          const y = row * size * 0.72;
          ctx.beginPath();
          ctx.ellipse(x, y, size * 0.55, size * 0.45, 0, 0, Math.PI);
          ctx.fillStyle = rgba(lighten(c0, 0.04 + r() * 0.1), 0.9);
          ctx.fill();
          ctx.strokeStyle = rgba(c2, 0.45);
          ctx.lineWidth = Math.max(1, size * 0.05);
          ctx.stroke();
        }
      }
      grain(ctx, w, h, r, 0.6, [c0, c2]);
      break;
    }
    case "rust": {
      fill(ctx, w, h, c2);
      spots(ctx, w, h, r, c0, scale * 2.2, 0.55);
      spots(ctx, w, h, r, c1, scale * 1.2, 0.4);
      for (let i = 0; i < 24; i++) {
        const x = r() * w;
        const y = r() * h;
        ctx.fillStyle = rgba(c1, 0.15 + r() * 0.2);
        ctx.fillRect(x, y, 1 + r() * 3, 8 + r() * 50 * scale);
      }
      grain(ctx, w, h, r, 1.8, [c0, c1, c2]);
      break;
    }
    case "camo": {
      fill(ctx, w, h, c0);
      for (let i = 0; i < 18; i++) softBlob(ctx, r() * w, r() * h, (w / 12) * scale * (0.6 + r()), (h / 14) * scale * (0.5 + r()), pick(r, [c1, c2, colors[3] ?? c1]), 0.7 + r() * 0.3);
      grain(ctx, w, h, r, 1.2, [c0, c1, c2]);
      break;
    }
    case "concrete": {
      fill(ctx, w, h, c0);
      spots(ctx, w, h, r, c1, scale * 2.8, 0.18);
      spots(ctx, w, h, r, c2, scale * 1.8, 0.12);
      grain(ctx, w, h, r, 2.4, [c1, c2]);
      scratches(ctx, w, h, r, c2, scale * 0.7, 0.12);
      break;
    }
    case "grass": {
      fill(ctx, w, h, c1);
      for (let i = 0; i < 900; i++) {
        const x = r() * w;
        const y = r() * h;
        ctx.strokeStyle = rgba(pick(r, [c0, c2, c1]), 0.15 + r() * 0.4);
        ctx.lineWidth = 0.6 + r() * 1.2;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (r() - 0.5) * 4, y - 3 - r() * 14 * scale);
        ctx.stroke();
      }
      break;
    }
    case "sand": {
      fill(ctx, w, h, c0);
      grain(ctx, w, h, r, 3, [c1, c2]);
      waves(ctx, w, h, r, c1, scale * 1.6, 0.12);
      break;
    }
    case "snow": {
      fill(ctx, w, h, c0);
      spots(ctx, w, h, r, c1, scale * 2.4, 0.2);
      for (let i = 0; i < 350; i++) {
        ctx.fillStyle = rgba(c2, 0.2 + r() * 0.65);
        ctx.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2);
      }
      break;
    }
    case "lava": {
      fill(ctx, w, h, c2);
      cracks(ctx, w, h, r, c0, scale * 1.3, 0.9);
      cracks(ctx, w, h, r, c1, scale * 0.8, 0.7);
      spots(ctx, w, h, r, c0, scale * 1.2, 0.2);
      grain(ctx, w, h, r, 1.2, [c2, darken(c2, 0.15)]);
      break;
    }
    case "water": {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, c1);
      g.addColorStop(1, c2);
      fill(ctx, w, h, g);
      waves(ctx, w, h, r, c0, scale * 1.2, 0.3);
      waves(ctx, w, h, r, c1, scale * 2.2, 0.18);
      break;
    }
    case "neon": {
      fill(ctx, w, h, c2);
      for (let i = 0; i < 20; i++) {
        const color = pick(r, [c0, c1]);
        const vertical = r() > 0.5;
        ctx.strokeStyle = rgba(color, 0.55 + r() * 0.4);
        ctx.lineWidth = 1 + r() * 2;
        ctx.beginPath();
        if (vertical) {
          const x = Math.round(r() * w) + 0.5;
          ctx.moveTo(x, 0);
          ctx.lineTo(x, h);
        } else {
          const y = Math.round(r() * h) + 0.5;
          ctx.moveTo(0, y);
          ctx.lineTo(w, y);
        }
        ctx.stroke();
      }
      break;
    }
    case "circuit": {
      fill(ctx, w, h, c2);
      ctx.strokeStyle = rgba(c1, 0.7);
      ctx.lineWidth = Math.max(1, w / 180);
      for (let i = 0; i < 24; i++) {
        let x = Math.round(r() * w);
        let y = Math.round(r() * h);
        ctx.beginPath();
        ctx.moveTo(x, y);
        for (let s = 0; s < 3; s++) {
          if (r() > 0.5) x += (r() > 0.5 ? 1 : -1) * (20 + r() * 80);
          else y += (r() > 0.5 ? 1 : -1) * (20 + r() * 80);
          ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.fillStyle = rgba(c0, 0.8);
        ctx.beginPath();
        ctx.arc(x, y, Math.max(1.5, w / 90), 0, Math.PI * 2);
        ctx.fill();
      }
      grain(ctx, w, h, r, 0.8, [c1]);
      break;
    }
    case "clouds": {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, c0);
      g.addColorStop(1, c1);
      fill(ctx, w, h, g);
      ctx.save();
      ctx.filter = `blur(${Math.max(2, w / 60)}px)`;
      for (let i = 0; i < 28; i++) softBlob(ctx, r() * w, r() * h, (w / 9) * scale * (0.6 + r()), (h / 16) * scale * (0.6 + r()), c2, 0.25 + r() * 0.5);
      ctx.restore();
      spots(ctx, w, h, r, c2, scale * 1.4, 0.12);
      break;
    }
    case "gradient": {
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, c0);
      g.addColorStop(0.5, c1);
      g.addColorStop(1, c2);
      fill(ctx, w, h, g);
      grain(ctx, w, h, r, 0.5, [c1]);
      break;
    }
    case "noise": {
      fill(ctx, w, h, c0);
      for (let i = 0; i < 220; i++) softBlob(ctx, r() * w, r() * h, (w / 45) * scale * (0.5 + r() * 1.5), (h / 45) * scale * (0.5 + r() * 1.5), pick(r, [c1, c2, c0]), 0.15 + r() * 0.3);
      grain(ctx, w, h, r, 3, [c1, c2]);
      break;
    }
    case "custom":
      fill(ctx, w, h, c0);
      break;
  }
  void rad;
}

function paintLayer(ctx: CanvasRenderingContext2D, w: number, h: number, layer: TextureLayerInput) {
  const r = rng(layer.seed ?? 7);
  activeRandom = r;
  const scale = clamp(num(layer.scale, 1), 0.15, 12);
  const opacity = clamp(num(layer.opacity, 0.4), 0, 1);
  const angle = num(layer.angle, 0);
  switch (layer.pattern) {
    case "noise":
      for (let i = 0; i < 160; i++) softBlob(ctx, r() * w, r() * h, (w / 50) * scale * (0.5 + r() * 2), (h / 50) * scale * (0.5 + r() * 2), layer.color, opacity * (r() * 0.5));
      grain(ctx, w, h, r, 2 * scale, [layer.color]);
      break;
    case "spots":
      spots(ctx, w, h, r, layer.color, scale, opacity);
      break;
    case "stripes":
      stripes(ctx, w, h, layer.color, scale, opacity, angle);
      break;
    case "checker":
      checker(ctx, w, h, layer.color, scale, opacity);
      break;
    case "cells":
      cells(ctx, w, h, r, layer.color, scale, opacity);
      break;
    case "scratches":
      scratches(ctx, w, h, r, layer.color, scale, opacity);
      break;
    case "cracks":
      cracks(ctx, w, h, r, layer.color, scale, opacity);
      break;
    case "waves":
      waves(ctx, w, h, r, layer.color, scale, opacity);
      break;
    case "grain":
      grain(ctx, w, h, r, scale * 2, [layer.color]);
      break;
    case "gradient": {
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, rgba(layer.color, 0));
      g.addColorStop(1, rgba(layer.color, opacity));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      break;
    }
  }
}

function applyContrast(ctx: CanvasRenderingContext2D, w: number, h: number, contrast: number, seed: number) {
  const amount = clamp(contrast, 0.2, 2.5);
  if (Math.abs(amount - 1) < 0.01) return;
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const r = rng(seed + 91);
  for (let i = 0; i < d.length; i += 4) {
    const n = (r() - 0.5) * 3;
    d[i] = clamp((d[i] - 128) * amount + 128 + n, 0, 255);
    d[i + 1] = clamp((d[i + 1] - 128) * amount + 128 + n, 0, 255);
    d[i + 2] = clamp((d[i + 2] - 128) * amount + 128 + n, 0, 255);
  }
  ctx.putImageData(img, 0, 0);
}

function normalMapFrom(canvas: HTMLCanvasElement, strength: number): string {
  const w = canvas.width;
  const h = canvas.height;
  const src = canvas.getContext("2d")!.getImageData(0, 0, w, h).data;
  const out = document.createElement("canvas");
  out.width = w;
  out.height = h;
  const octx = out.getContext("2d")!;
  const img = octx.createImageData(w, h);
  const at = (x: number, y: number) => {
    const xx = (x + w) % w;
    const yy = (y + h) % h;
    const i = (yy * w + xx) * 4;
    return (src[i] * 0.299 + src[i + 1] * 0.587 + src[i + 2] * 0.114) / 255;
  };
  const s = clamp(strength, 0, 3) * 2.8;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * s;
      const dy = (at(x, y + 1) - at(x, y - 1)) * s;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * w + x) * 4;
      img.data[i] = ((-dx / len) * 0.5 + 0.5) * 255;
      img.data[i + 1] = ((dy / len) * 0.5 + 0.5) * 255;
      img.data[i + 2] = (1 / len) * 0.5 * 255 + 127.5;
      img.data[i + 3] = 255;
    }
  }
  octx.putImageData(img, 0, 0);
  return out.toDataURL("image/png");
}

export function generateTexture(opts: TextureOptions): GeneratedTexture {
  const size = clamp(Math.round(num(opts.size, 256)), 128, 512);
  const colors = opts.colors?.length ? opts.colors : PRESET_COLORS[opts.preset] ?? PRESET_COLORS.custom;
  const seed = Math.round(num(opts.seed, 1));
  const scale = clamp(num(opts.scale, 1), 0.2, 8);
  const r = rng(seed);
  activeRandom = r;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  paintPreset(ctx, size, size, opts.preset, colors, scale, r);
  for (const layer of (opts.layers ?? []).slice(0, 6)) paintLayer(ctx, size, size, layer);
  activeRandom = rng(seed + 7);
  applyContrast(ctx, size, size, num(opts.contrast, 1), seed);
  grain(ctx, size, size, rng(seed + 7), 0.55, colors);
  const map = canvas.toDataURL("image/png");
  const normalMap = normalMapFrom(canvas, num(opts.relief, 0.35));
  return { map, normalMap, width: size, height: size };
}
