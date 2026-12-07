/** Color helpers. Colors are stored as 24-bit sRGB integers (0xRRGGBB). */

export const NAMED_COLORS: Record<string, number> = {
  white: 0xf5f5f5,
  black: 0x1b1b1f,
  gray: 0x8a8a93,
  grey: 0x8a8a93,
  lightgray: 0xc4c4cc,
  darkgray: 0x4a4a52,
  red: 0xe5383b,
  darkred: 0x8f1d21,
  crimson: 0xc1121f,
  orange: 0xf77f00,
  amber: 0xffb224,
  yellow: 0xffd60a,
  gold: 0xf4c430,
  lime: 0x9ef01a,
  green: 0x38b000,
  darkgreen: 0x1b5e20,
  forest: 0x2d6a4f,
  mint: 0x95d5b2,
  teal: 0x0f9d8f,
  cyan: 0x22d3ee,
  sky: 0x4cc9f0,
  blue: 0x3a86ff,
  navy: 0x14213d,
  indigo: 0x4361ee,
  purple: 0x7b2cbf,
  violet: 0x9d4edd,
  magenta: 0xd62f9a,
  pink: 0xff8fab,
  brown: 0x7f4f24,
  darkbrown: 0x4a2c17,
  tan: 0xd2b48c,
  beige: 0xe9d8a6,
  skin: 0xf1c27d,
  skinlight: 0xffdbac,
  skindark: 0x8d5524,
  wood: 0x9c6b3d,
  stone: 0x8d8d93,
  grass: 0x5fa83b,
  sand: 0xe6cf8b,
  water: 0x3fa7d6,
  lava: 0xff5400,
  snow: 0xf8fbff,
  iron: 0xa7a9ad,
  steel: 0xb8c2cc,
  silver: 0xd9dde3,
  copper: 0xb87333,
  bronze: 0xcd7f32,
  emerald: 0x2ecc71,
  ruby: 0xe0115f,
  sapphire: 0x0f52ba,
  amethyst: 0x9966cc,
  diamond: 0xb9f2ff,
  roblox_red: 0xc4281c,
  roblox_blue: 0x0d69ac,
  roblox_yellow: 0xf5cd30,
  roblox_green: 0x4b974b,
  noob_yellow: 0xf5cd30,
  noob_blue: 0x0d69ac,
  noob_green: 0xa4bd47,
};

export function parseColor(input: unknown, fallback?: number): number {
  if (typeof input === "number" && Number.isFinite(input)) return Math.max(0, Math.min(0xffffff, Math.round(input)));
  if (typeof input !== "string" || !input.trim()) {
    if (fallback !== undefined) return fallback;
    throw new Error("Missing color");
  }
  let s = input.trim().toLowerCase().replace(/\s+/g, "");
  if (NAMED_COLORS[s] !== undefined) return NAMED_COLORS[s];
  const rgb = s.match(/^rgb\((\d+),(\d+),(\d+)\)$/);
  if (rgb) return (clamp255(+rgb[1]) << 16) | (clamp255(+rgb[2]) << 8) | clamp255(+rgb[3]);
  if (s.startsWith("#")) s = s.slice(1);
  if (s.startsWith("0x")) s = s.slice(2);
  if (/^[0-9a-f]{3}$/.test(s)) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
  if (/^[0-9a-f]{8}$/.test(s)) s = s.slice(0, 6);
  if (/^[0-9a-f]{6}$/.test(s)) return parseInt(s, 16);
  if (fallback !== undefined) return fallback;
  throw new Error(`Invalid color "${input}". Use hex like "#a83232" or a name like "red".`);
}

const clamp255 = (v: number) => Math.max(0, Math.min(255, Math.round(v)));

export const toHex = (c: number) => "#" + (c & 0xffffff).toString(16).padStart(6, "0");

export const rgbOf = (c: number): [number, number, number] => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
export const fromRgb = (r: number, g: number, b: number) => (clamp255(r) << 16) | (clamp255(g) << 8) | clamp255(b);

export function srgbToLinear(v: number) {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function linearRgb(c: number): [number, number, number] {
  const [r, g, b] = rgbOf(c);
  return [srgbToLinear(r), srgbToLinear(g), srgbToLinear(b)];
}

export function rgbToHsl(c: number): [number, number, number] {
  const [r8, g8, b8] = rgbOf(c);
  const r = r8 / 255,
    g = g8 / 255,
    b = b8 / 255;
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0,
    s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
  }
  return [h, s, l];
}

export function hslToRgb(h: number, s: number, l: number): number {
  h = ((h % 1) + 1) % 1;
  s = Math.max(0, Math.min(1, s));
  l = Math.max(0, Math.min(1, l));
  if (s === 0) return fromRgb(l * 255, l * 255, l * 255);
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const f = (t: number) => {
    t = ((t % 1) + 1) % 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return fromRgb(f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255);
}

/** Shift lightness (-1..1) with a subtle hue shift toward warm (light) / cool (dark), like pixel artists do. */
export function shade(c: number, amount: number, hueShift = true): number {
  const [h, s, l] = rgbToHsl(c);
  const nl = l + amount * (amount > 0 ? 1 - l : l);
  let nh = h;
  if (hueShift && s > 0.08) {
    // rotate toward yellow (~0.14) when lighter, toward blue (~0.62) when darker
    const target = amount > 0 ? 0.14 : 0.62;
    let d = target - h;
    if (d > 0.5) d -= 1;
    if (d < -0.5) d += 1;
    nh = h + d * Math.min(0.12, Math.abs(amount) * 0.18);
  }
  const ns = amount < 0 ? Math.min(1, s * (1 + Math.abs(amount) * 0.15)) : s * (1 - amount * 0.1);
  return hslToRgb(nh, ns, nl);
}

export function mix(a: number, b: number, t: number): number {
  const [r1, g1, b1] = rgbOf(a);
  const [r2, g2, b2] = rgbOf(b);
  return fromRgb(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}

export function colorDistance(a: number, b: number) {
  const [r1, g1, b1] = rgbOf(a);
  const [r2, g2, b2] = rgbOf(b);
  const rm = (r1 + r2) / 2;
  const dr = r1 - r2,
    dg = g1 - g2,
    db = b1 - b2;
  return Math.sqrt((2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db);
}

export function luminance(c: number) {
  const [r, g, b] = linearRgb(c);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Default palette shown in the UI (curated ramps). */
export const DEFAULT_PALETTE: number[] = [
  0xf5f5f5, 0xc4c4cc, 0x8a8a93, 0x4a4a52, 0x1b1b1f,
  0xffdbac, 0xf1c27d, 0xc68642, 0x8d5524, 0x4a2c17,
  0xffadad, 0xff6b6b, 0xe5383b, 0xa4161a, 0x660708,
  0xffd6a5, 0xffb224, 0xf77f00, 0xd35400, 0x8a3b12,
  0xfdffb6, 0xffd60a, 0xf4c430, 0xc9a227, 0x8c6d1f,
  0xcaffbf, 0x9ef01a, 0x5fa83b, 0x2d6a4f, 0x1b4332,
  0x9bf6ff, 0x22d3ee, 0x0f9d8f, 0x0a6e6e, 0x073b3a,
  0xa0c4ff, 0x4cc9f0, 0x3a86ff, 0x1d4ed8, 0x14213d,
  0xbdb2ff, 0x9d4edd, 0x7b2cbf, 0x5a189a, 0x240046,
  0xffc6ff, 0xff8fab, 0xd62f9a, 0x9b1d64, 0x590d22,
];
