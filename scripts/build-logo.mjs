// Draws the Creatorz logo and writes every PNG the app, the plugin and the installers need.
// The mark is a solid C seen in isometric view, holding a small white cube in its opening: the asset it makes.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";
import opentype from "opentype.js";
import wawoff2 from "wawoff2";

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "public", "brand");
mkdirSync(out, { recursive: true });

// ------------------------------------------------------------------ geometry
// x runs up-right, z up-left, y up. One unit of the C is a third of its width.
const cos30 = Math.cos(Math.PI / 6);
const iso = (x, y, z) => [(x - z) * cos30, -(x + z) * 0.5 - y];

const W = 3; // width and height of the C
const DEPTH = 1.5;
const BAR = 0.8; // thickness of the top and bottom bars
const SPINE = 0.85; // width of the left side
const CUBE = [1.75, BAR, 0, 0.78]; // x, y, z, size: resting on the lower bar, at the front of the opening

const quad = (a, b, c, d) => [a, b, c, d];
const [cx, cy, cz, cs] = CUBE;
// painter's order: what is farther first
const FACES = [
  ["jaw", quad(iso(SPINE, BAR, 0), iso(W, BAR, 0), iso(W, BAR, DEPTH), iso(SPINE, BAR, DEPTH))],
  ["cubeLeft", quad(iso(cx, cy, cz), iso(cx, cy + cs, cz), iso(cx, cy + cs, cz + cs), iso(cx, cy, cz + cs))],
  ["cubeRight", quad(iso(cx, cy, cz), iso(cx + cs, cy, cz), iso(cx + cs, cy + cs, cz), iso(cx, cy + cs, cz))],
  ["cubeTop", quad(iso(cx, cy + cs, cz), iso(cx + cs, cy + cs, cz), iso(cx + cs, cy + cs, cz + cs), iso(cx, cy + cs, cz + cs))],
  ["left", quad(iso(0, 0, 0), iso(0, W, 0), iso(0, W, DEPTH), iso(0, 0, DEPTH))],
  ["right", [iso(0, 0, 0), iso(W, 0, 0), iso(W, BAR, 0), iso(SPINE, BAR, 0), iso(SPINE, W - BAR, 0), iso(W, W - BAR, 0), iso(W, W, 0), iso(0, W, 0)]],
  ["top", quad(iso(0, W, 0), iso(W, W, 0), iso(W, W, DEPTH), iso(0, W, DEPTH))],
];

// fit the drawing in the 1024 square with an even margin
const pts = FACES.flatMap(([, f]) => f);
const minX = Math.min(...pts.map((p) => p[0])), maxX = Math.max(...pts.map((p) => p[0]));
const minY = Math.min(...pts.map((p) => p[1])), maxY = Math.max(...pts.map((p) => p[1]));
const unit = 896 / Math.max(maxX - minX, maxY - minY);
const ox = 512 - ((minX + maxX) / 2) * unit, oy = 512 - ((minY + maxY) / 2) * unit;
const path = (f) => "M" + f.map(([x, y]) => `${(ox + x * unit).toFixed(2)} ${(oy + y * unit).toFixed(2)}`).join("L") + "Z";
const faces = Object.fromEntries(FACES.map(([k, f]) => [k, path(f)]));

const SHAPES = (t) => FACES.map(([k]) => `<path d="${faces[k]}" fill="${t[k]}"/>`).join("");

// the opening's floor sits in the shadow of the top bar; the cube is a warm white
const EMBER = { top: "#FF8A57", left: "#E2502A", right: "#B8391A", jaw: "#E9693C", cubeTop: "#FFFFFF", cubeLeft: "#F3EDEA", cubeRight: "#D2C7C2" };
// one-colour versions keep the cube apart from the C by value
const WHITE = { top: "#FFFFFF", left: "#B4B4BB", right: "#74747C", jaw: "#9C9CA4", cubeTop: "#5E5E66", cubeLeft: "#4A4A52", cubeRight: "#3A3A40" };
const BLACK = { top: "#3A3A40", left: "#111114", right: "#000000", jaw: "#222226", cubeTop: "#C9C9CF", cubeLeft: "#A4A4AC", cubeRight: "#85858D" };

const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
const mark = (tones) => svg(1024, 1024, SHAPES(tones));

function png(body, width, file) {
  const r = new Resvg(body, { fitTo: { mode: "width", value: width }, background: "rgba(0,0,0,0)" });
  writeFileSync(file, r.render().asPng());
}

/** Full-bleed square: the mark at 66% over a rounded background. */
const tile = (bg, tones, radius = 224) => svg(1024, 1024, `<rect width="1024" height="1024" rx="${radius}" fill="${bg}"/><g transform="translate(512 512) scale(0.66) translate(-512 -512)">${SHAPES(tones)}</g>`);

// ------------------------------------------------------------------ wordmark
const woff2 = require.resolve("@fontsource/geist/files/geist-latin-600-normal.woff2");
const ttf = await wawoff2.decompress(readFileSync(woff2));
const font = opentype.parse(ttf.buffer.slice(ttf.byteOffset, ttf.byteOffset + ttf.byteLength));

function wordPath(size, x, y) {
  // tight tracking, applied by hand so it stays in the outlines
  let cursor = x;
  const tracking = -0.022 * size;
  let d = "";
  const glyphs = font.stringToGlyphs("Creatorz");
  glyphs.forEach((g, i) => {
    d += g.getPath(cursor, y, size).toPathData(2);
    const next = glyphs[i + 1];
    const kern = next ? font.getKerningValue(g, next) : 0;
    cursor += ((g.advanceWidth + kern) / font.unitsPerEm) * size + tracking;
  });
  return { d, end: cursor };
}

function lockup(tones, text) {
  const H = 1024;
  const scale = 0.72;
  const size = 560;
  const word = wordPath(size, 1024 * scale + 90, H / 2 + size * 0.355);
  const W = Math.ceil(word.end + 60);
  return {
    w: W,
    h: H,
    body: svg(W, H, `<g transform="translate(0 ${(H - 1024 * scale) / 2}) scale(${scale})">${SHAPES(tones)}</g><path d="${word.d}" fill="${text}"/>`),
  };
}

function wordOnly(text) {
  const size = 560;
  const word = wordPath(size, 20, size * 0.98);
  return svg(Math.ceil(word.end + 20), Math.ceil(size * 1.3), `<path d="${word.d}" fill="${text}"/>`);
}

// ------------------------------------------------------------------ files
for (const s of [16, 24, 32, 48, 64, 128, 256, 512, 1024]) png(mark(EMBER), s, join(out, `creatorz-icon-${s}.png`));
png(tile("#111114", EMBER), 1024, join(out, "creatorz-app-icon-1024.png"));
png(tile("#111114", EMBER), 512, join(out, "creatorz-app-icon-512.png"));
png(tile("#FFFFFF", EMBER), 1024, join(out, "creatorz-icon-on-light.png"));
png(tile("#111114", WHITE), 1024, join(out, "creatorz-icon-on-dark-mono.png"));
png(mark(WHITE), 1024, join(out, "creatorz-mono-white.png"));
png(mark(BLACK), 1024, join(out, "creatorz-mono-black.png"));

const onDark = lockup(EMBER, "#FAFAFA");
const onLight = lockup(EMBER, "#0B0B0D");
png(onDark.body, 2400, join(out, "creatorz-logo-for-dark-backgrounds.png"));
png(onLight.body, 2400, join(out, "creatorz-logo-for-light-backgrounds.png"));
png(wordOnly("#FAFAFA"), 1600, join(out, "creatorz-wordmark-white.png"));
png(wordOnly("#0B0B0D"), 1600, join(out, "creatorz-wordmark-black.png"));

// social and Creator Store thumbnails need an opaque background
const banner = svg(1600, 900, `<rect width="1600" height="900" fill="#0B0B0D"/><g transform="translate(${(1600 - onDark.w * 0.5) / 2} ${(900 - onDark.h * 0.5) / 2}) scale(0.5)">${onDark.body.replace(/<\/?svg[^>]*>/g, "")}</g>`);
png(banner, 1600, join(out, "creatorz-banner-1600x900.png"));
png(tile("#111114", EMBER, 0), 512, join(out, "creatorz-roblox-plugin-512.png"));

writeFileSync(join(out, "creatorz-mark.svg"), mark(EMBER));
writeFileSync(join(root, "public", "logo.svg"), mark(EMBER));
writeFileSync(join(out, "creatorz-logo.svg"), onDark.body);

// the plugin's toolbar icon
const resources = join(root, "src-tauri", "resources");
mkdirSync(resources, { recursive: true });
png(mark(EMBER), 64, join(resources, "creatorz-plugin-icon.png"));

// the favicon and the mark used inside the app
png(mark(EMBER), 64, join(root, "public", "favicon.png"));
console.log("logo: written to public/brand");
console.log(FACES.map(([k]) => `${k}: ${faces[k]}`).join("\n"));
