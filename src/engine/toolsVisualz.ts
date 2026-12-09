import type { Schema, ToolDef } from "./tools";
import type { Curve, EffectDef, EffectLayer, Vec3 } from "../core/types";
import { EASINGS } from "../core/types";
import { parseColor, toHex } from "../core/color";
import { uid } from "../core/project";
import { effectEnd, effectParticleTotal, renderEffectSheet, SPRITES, type EffectFrameStats } from "./vfx";
import { arr, bool, en, int, needPart, num, obj, str, vec3 } from "./toolkit";
import { addEvent } from "./toolsSoundz";
import { renderClipSheet } from "./clipSheet";
import type { ProjectDoc } from "../store/doc";

const CURVE = (description: string): Schema => ({
  description: `${description} A number, or a list of [t, value] pairs where t runs from 0 to 1 over the life.`,
  anyOf: [{ type: "number" }, { type: "array", items: { type: "array", items: { type: "number" }, minItems: 2, maxItems: 2 } }],
});
const RANGE = (description: string): Schema => ({ type: "array", items: { type: "number" }, minItems: 2, maxItems: 2, description });
const COLOR_RAMP: Schema = {
  type: "array",
  description: 'Color over life, as [t, "#hex"] pairs. With colorBy density, t 0 is the hottest, thickest part.',
  items: { type: "array", minItems: 2, maxItems: 2, items: { anyOf: [{ type: "number" }, { type: "string" }] } },
};

const LAYER: Schema = {
  type: "object",
  description: "One component of the effect. See creatorz-visualz for what each type is for and every field.",
  properties: {
    type: en(["particles", "mesh", "trail", "decal", "shockwave", "slash", "beam", "lightning", "flash", "light"], "particles: sprites. mesh: an animated 3D shell. trail: a ribbon along a path. decal: a mark on the ground. shockwave, slash, beam, lightning, flash, light: one-shot elements."),
    name: str("Short name"),
    start: num("Seconds from the start of the effect"),
    length: num("Seconds a non-particle layer lasts"),
    color: COLOR_RAMP,
    opacity: CURVE("Opacity over life."),
    intensity: num("Brightness above 1 blooms"),
    blend: en(["add", "alpha"], "add for light, fire and magic; alpha for smoke, dust and solids"),

    sprite: en(SPRITES, "soft glow, spark and ember hot points, smoke and fire and dust billowing volumes, wisp, star, ring, flare, square, shard and rock solid debris, droplet, bubble, lightning, plasma"),
    rate: num("Particles per second while emitting"),
    burst: num("Particles released at once at `start`"),
    emit: num("Emission length in seconds"),
    life: RANGE("Lifetime [min, max] in seconds"),
    shape: { description: "particles: emitter shape (point, sphere, ring, disc, box, cone). mesh: the shell (ring, tube, cone, dome, sphere, tornado, disc, spike, crown, lathe, custom)", type: "string" },
    radius: CURVE("particles: emitter size. mesh: radius. shockwave and flash: radius over life. slash: arc radius. decal: size."),
    speed: RANGE("Launch speed [min, max] in units per second"),
    direction: vec3("Main direction. Omit on sphere, ring and disc to blow outward."),
    spread: num("Cone half-angle in degrees, 180 = all directions"),
    gravity: num("Units per second squared, positive falls, negative rises"),
    drag: num("Air drag: 1-4 makes bursts stop short, which reads as weight"),
    turbulence: num("Curl motion in units per second"),
    size: CURVE("Sprite size over life, in units."),
    sizeVar: num("Random size per particle, 0-1"),
    colorBy: en(["life", "density"], "density maps the ramp to how thick each pixel is: hot core, cool edges. Default for fire."),
    spin: RANGE("Degrees per second [min, max]"),
    stretch: num("Stretch along the velocity: 1 for sparks, 2-3 for rain and speed lines"),
    dissolve: { description: "particles: 0-1, eats sprites with noise as they age. Surfaces: a curve of erosion over life.", anyOf: [{ type: "number" }, { type: "array", items: { type: "array", items: { type: "number" } } }] },
    lit: num("Lights a volume from above, 0-1: smoke and dust gain form"),
    bounce: num("Bounces on the ground at y = 0: 0 stops dead, 0.5 is a rock"),
    friction: num("Horizontal speed kept by a bounce"),
    groundFade: num("Fades within this height above the ground"),
    follow: obj({ layer: int("Index of the particle layer to follow"), mode: en(["trail", "death"], "trail: spawn along its path. death: where it dies.") }, ["layer", "mode"], "Spawn from another layer's particles: smoke behind debris, sparks where embers die"),

    pattern: en(["solid", "noise", "streaks", "flame", "energy", "cells", "rings", "swirl"], "Surface pattern. Scrolls with `scroll`."),
    tile: RANGE("Pattern repeats [around, along]"),
    scroll: RANGE("Pattern speed [around, along] per second"),
    edge: num("Width of the hot rim of the erosion, 0.02-0.2. shockwave: how much noise breaks the ring, 0-1."),
    fresnel: num("Glow where a shell turns away from the camera: 1-4. Negative glows at the center."),
    softEnds: num("Fades the open ends of a mesh or ribbon, 0-0.5"),
    wobble: num("mesh: pushes vertices with noise, in units"),

    height: num("mesh: height"),
    twist: num("mesh: turns of twist from bottom to top"),
    segments: int("mesh: detail around"),
    profile: CURVE("mesh lathe: radius 0-1 over height 0-1."),
    shapes: arr({ type: "object" }, "mesh custom: solid shapes, same fields as add_shapes"),
    keys: arr(
      obj({ time: num("Seconds from the layer's start"), position: vec3("Offset"), rotation: vec3("Euler degrees"), scale: vec3("Scale"), easing: en(EASINGS, "Easing of the segment after this key") }, ["time"]),
      "mesh: keyframes, as in Animatorz",
    ),
    spin_rate: vec3("mesh: constant rotation in degrees per second"),

    path: arr(vec3("Point"), "trail: control points, smoothed"),
    helix: obj({ radius: num("Radius"), turns: num("Turns"), height: num("Height") }, ["radius", "turns", "height"], "trail: a rising spiral"),
    arc_path: obj({ radius: num("Radius"), angle: num("Degrees"), rotation: vec3("Orientation") }, ["radius", "angle"], "trail: part of a circle"),
    count: int("trail: copies around Y"),
    width: CURVE("trail: width along the ribbon, 0 at the head."),
    tail: num("trail: share of the path covered at once, 0-1"),
    easing: en(EASINGS, "trail: how the head moves"),
    facing: en(["camera", "flat"], "trail: faces the camera or lies flat"),

    mark: en(["scorch", "crack", "splat", "rune", "ring"], "decal: the kind of mark"),

    arc: num("slash: angle in degrees"),
    thickness: num("shockwave: ring width 0-1. slash: trail width 0-1. beam and lightning: width in units."),
    rotation: { description: "Orientation in degrees: [x, y, z]; decal: a number", anyOf: [{ type: "number" }, { type: "array", items: { type: "number" } }] },
    to: vec3("beam and lightning: end point relative to the effect"),
    jitter: num("lightning: jaggedness 0-1"),
    branches: int("lightning: side branches"),
  },
  required: ["type"],
  additionalProperties: false,
};

/** Two fields share a name with another meaning in the schema; the runtime keeps the short one. */
function cleanLayer(raw: Record<string, unknown>): EffectLayer {
  const l = { ...raw };
  if (l.spin_rate) {
    l.spin = l.spin_rate;
    delete l.spin_rate;
  }
  if (l.arc_path) {
    l.arc = l.arc_path;
    delete l.arc_path;
  }
  return l as unknown as EffectLayer;
}

export function findEffect(doc: ProjectDoc, ref: unknown): EffectDef {
  const key = String(ref).toLowerCase();
  const e = doc.project.effects?.find((x) => x.id === ref || x.name.toLowerCase() === key);
  if (!e) throw new Error(`Effect "${ref}" not found. Existing: ${doc.project.effects?.map((x) => x.name).join(", ") || "none"}`);
  return e;
}

function uniqueEffectName(doc: ProjectDoc, base: string) {
  const names = new Set((doc.project.effects ?? []).map((s) => s.name.toLowerCase()));
  if (!names.has(base.toLowerCase())) return base;
  for (let i = 2; i < 500; i++) if (!names.has(`${base} ${i}`.toLowerCase())) return `${base} ${i}`;
  return `${base} ${uid()}`;
}

function checkLayers(layers: EffectLayer[]) {
  if (!Array.isArray(layers) || !layers.length) throw new Error("An effect needs at least one layer.");
  if (layers.length > 24) throw new Error("24 layers at most.");
  return layers;
}

const describe = (e: EffectDef) => `${e.name} (${e.duration}s${e.loop ? ", loop" : ""}, ${e.layers.length} layers, ${effectParticleTotal(e)} particles): ${e.layers.map((l) => l.name ?? l.type).join(", ")}`;

const frameLine = (s: EffectFrameStats) => `${s.at}s: covers ${s.coverage}%, ${s.white}% of it flat white, brightest ${s.peak}/255${s.box ? `, extent x ${s.box[0]}-${s.box[2]}% y ${s.box[1]}-${s.box[3]}%` : ", nothing visible"}`;

function scaleLayer(l: EffectLayer, s: number): EffectLayer {
  if (s === 1) return l;
  const out = structuredClone(l) as unknown as Record<string, unknown>;
  const curve = (v: unknown) => (typeof v === "number" ? v * s : Array.isArray(v) ? (v as [number, number][]).map(([t, n]) => [t, n * s]) : v);
  for (const key of ["radius", "size", "width"]) if (out[key] !== undefined) out[key] = curve(out[key]);
  if (Array.isArray(out.speed) && out.speed.length === 2) out.speed = [(out.speed[0] as number) * s, (out.speed[1] as number) * s];
  if (typeof out.height === "number") out.height *= s;
  if (typeof out.thickness === "number") out.thickness *= s;
  if (Array.isArray(out.to)) out.to = (out.to as number[]).map((v) => v * s);
  if (Array.isArray(out.path)) out.path = (out.path as number[][]).map((p) => p.map((v) => v * s));
  return out as unknown as EffectLayer;
}

type PresetRecipe = { duration: number; loop?: boolean; layers: (accent: string) => EffectLayer[] };

/** Curated starting points: each is already timed for the three beats, then the AI refines it. */
const VFX_PRESETS: Record<string, PresetRecipe> = {
  slash: {
    duration: 0.55,
    layers: (c) => [
      { type: "slash", name: "Cut", length: 0.18, radius: [[0, 2.3], [1, 3.2]], arc: 165, thickness: 0.42, color: [[0, "#ffffff"], [0.2, c], [1, "#6b3ecc"]], opacity: [[0, 1], [0.72, 0.75], [1, 0]], intensity: 2.6, blend: "add" },
      { type: "particles", name: "Sparks", sprite: "spark", burst: 55, emit: 0.03, life: [0.12, 0.45], speed: [10, 24], spread: 72, gravity: 7, drag: 2.2, size: [[0, 0.13], [1, 0.015]], stretch: 2.2, color: [[0, "#fff6d8"], [0.35, c], [1, "#2b1a44"]], intensity: 2.1 },
      { type: "particles", name: "Air", sprite: "smoke", burst: 10, start: 0.03, life: [0.45, 0.9], size: [[0, 0.35], [1, 1.4]], opacity: [[0, 0.32], [1, 0]], color: [[0, "#6b5f7a"], [1, "#1a1420"]], blend: "alpha", turbulence: 1.4, gravity: -0.8, lit: 0.4 },
    ],
  },
  impact: {
    duration: 0.9,
    layers: (c) => [
      { type: "flash", name: "Hit read", length: 0.1, radius: [[0, 0.4], [0.5, 1.2], [1, 0]], color: [[0, "#ffffff"], [0.4, c], [1, "#2a163f"]], intensity: 3.2, blend: "add" },
      { type: "shockwave", name: "Ring", length: 0.42, radius: [[0, 0.5], [1, 3.6]], thickness: 0.28, edge: 0.35, color: [[0, "#ffffff"], [0.45, c], [1, "#3b2364"]], opacity: [[0, 1], [1, 0]], intensity: 1.8, blend: "add" },
      { type: "particles", name: "Debris", sprite: "shard", burst: 26, life: [0.35, 0.9], speed: [8, 18], spread: 55, gravity: 22, drag: 0.25, bounce: 0.32, friction: 0.55, size: [[0, 0.16], [1, 0.08]], spin: [-360, 360], color: [[0, "#d9c6a5"], [1, "#5a4630"]] },
      { type: "particles", name: "Dust", sprite: "dust", burst: 14, start: 0.03, life: [0.5, 1.1], speed: [1.5, 4], spread: 80, gravity: 0.8, drag: 2.4, size: [[0, 0.45], [1, 1.9]], opacity: [[0, 0.4], [1, 0]], color: [[0, "#b8aa96"], [1, "#4a4239"]], blend: "alpha", lit: 0.55, turbulence: 1.1 },
    ],
  },
  explosion: {
    duration: 1.8,
    layers: (c) => [
      { type: "flash", name: "Core", length: 0.16, radius: [[0, 0.8], [0.35, 2.4], [1, 0]], color: [[0, "#ffffff"], [0.35, "#ffd166"], [1, c]], intensity: 3.5, blend: "add" },
      { type: "shockwave", name: "Blast ring", length: 0.5, radius: [[0, 1], [1, 6.5]], thickness: 0.32, edge: 0.5, color: [[0, "#fff3c4"], [0.4, c], [1, "#321a30"]], opacity: [[0, 1], [1, 0]], intensity: 1.9 },
      { type: "particles", name: "Fireball", sprite: "fire", burst: 70, life: [0.45, 1.05], speed: [5, 13], spread: 110, gravity: -5, drag: 1.6, turbulence: 2.1, size: [[0, 0.9], [0.35, 2.2], [1, 0.5]], colorBy: "density", color: [[0, "#fff4d6"], [0.25, "#ffb347"], [0.6, c], [1, "#2b0d0a"]], intensity: 2 },
      { type: "particles", name: "Smoke", sprite: "smoke", burst: 28, start: 0.18, life: [1.2, 2.4], speed: [1, 3.5], spread: 180, gravity: -1.4, drag: 1.2, turbulence: 1.8, size: [[0, 1.1], [1, 4.5]], opacity: [[0, 0.45], [1, 0]], color: [[0, "#51434c"], [1, "#161218"]], blend: "alpha", lit: 0.6 },
      { type: "particles", name: "Embers", sprite: "ember", burst: 42, start: 0.08, life: [0.8, 1.8], speed: [4, 12], spread: 120, gravity: 3.5, drag: 0.9, size: [[0, 0.1], [1, 0.02]], color: [[0, "#fff1b8"], [0.4, "#ff8c42"], [1, "#4a1608"]], intensity: 2.4, stretch: 1.6 },
      { type: "decal", name: "Scorch", start: 0.02, length: 2.2, mark: "scorch", radius: 3.4, opacity: [[0, 0.75], [1, 0]], color: [[0, "#171216"], [1, "#0b090b"]], blend: "alpha" },
    ],
  },
  heal: {
    duration: 2.2,
    layers: (c) => [
      { type: "mesh", name: "Dome", shape: "dome", radius: 2.6, height: 2.4, pattern: "cells", tile: [3, 2], scroll: [0.05, 0.25], fresnel: 2.4, softEnds: 0.25, color: [[0, c], [0.5, "#d9fff4"], [1, c]], opacity: [[0, 0], [0.2, 0.32], [0.75, 0.2], [1, 0]], intensity: 1.6, keys: [{ time: 0, scale: [0.25, 0.25, 0.25] }, { time: 0.35, scale: [1, 1, 1], easing: "backOut" }] },
      { type: "particles", name: "Motes", sprite: "star", rate: 38, emit: 1.6, life: [0.8, 1.7], shape: "disc", radius: 2.2, speed: [0.3, 1.2], direction: [0, 1, 0], spread: 25, gravity: -1.8, drag: 0.4, size: [[0, 0.08], [0.4, 0.2], [1, 0]], color: [[0, "#ffffff"], [0.4, c], [1, "#3a2a66"]], intensity: 2.2, turbulence: 0.5 },
      { type: "light", name: "Glow", length: 1.6, color: [[0, c], [1, c]], intensity: 1.8 },
    ],
  },
  portal: {
    duration: 2.4,
    loop: true,
    layers: (c) => [
      { type: "mesh", name: "Rift", shape: "ring", radius: 2.1, height: 0.15, pattern: "swirl", tile: [4, 1], scroll: [0.9, 0.2], fresnel: 3, color: [[0, "#ffffff"], [0.25, c], [1, "#2b1254"]], intensity: 2.2 },
      { type: "mesh", name: "Inner", shape: "disc", radius: 1.85, pattern: "energy", tile: [3, 1], scroll: [-0.5, 0.35], fresnel: -1.2, color: [[0, "#0b0614"], [0.6, c], [1, "#130827"]], opacity: 0.85, intensity: 1.4 },
      { type: "particles", name: "Pull", sprite: "spark", rate: 28, emit: 2.2, life: [0.5, 1.2], shape: "ring", radius: 2.6, speed: [0.4, 1.6], direction: [0, 0, 0], spread: 180, gravity: 0, drag: 0.5, size: [[0, 0.04], [1, 0.14]], color: [[0, c], [1, "#241040"]], intensity: 1.8 },
    ],
  },
  fire: {
    duration: 2,
    loop: true,
    layers: (c) => [
      { type: "particles", name: "Flame", sprite: "fire", rate: 75, emit: 2, life: [0.5, 1.1], shape: "disc", radius: 0.65, speed: [0.4, 1.4], direction: [0, 1, 0], spread: 22, gravity: -5, drag: 1.2, turbulence: 2.4, size: [[0, 0.55], [0.3, 0.9], [1, 0.12]], colorBy: "density", color: [[0, "#fff4d6"], [0.28, "#ffc247"], [0.62, c], [1, "#2a0a08"]], intensity: 1.7 },
      { type: "particles", name: "Embers", sprite: "ember", rate: 14, emit: 2, life: [0.8, 2], shape: "disc", radius: 0.5, speed: [0.8, 2.6], direction: [0, 1, 0], spread: 28, gravity: -0.6, turbulence: 1.8, size: [[0, 0.06], [1, 0]], color: [[0, "#fff1b8"], [1, c]], intensity: 2.4 },
      { type: "particles", name: "Smoke", sprite: "smoke", rate: 10, emit: 2, life: [1.4, 2.6], start: 0.3, speed: [0.4, 1], direction: [0, 1, 0], spread: 30, gravity: -1.4, drag: 0.8, turbulence: 1.2, size: [[0, 0.7], [1, 2.8]], opacity: [[0, 0], [0.2, 0.28], [1, 0]], color: [[0, "#4a4048"], [1, "#151218"]], blend: "alpha", lit: 0.4 },
    ],
  },
  rain: {
    duration: 2,
    loop: true,
    layers: (c) => [
      { type: "particles", name: "Rain", sprite: "droplet", rate: 380, emit: 2, life: [0.45, 0.75], shape: "box", radius: 7, speed: [16, 24], direction: [0, -1, 0], spread: 4, gravity: 18, drag: 0, stretch: 3.4, size: [[0, 0.08], [1, 0.05]], color: [[0, c], [1, "#b9d9ff"]], intensity: 0.9, opacity: 0.7 },
      { type: "particles", name: "Splash", sprite: "ring", rate: 20, emit: 2, life: [0.12, 0.3], shape: "box", radius: 6, speed: [0.5, 1.5], direction: [0, 0.3, 0], spread: 70, gravity: 6, size: [[0, 0.12], [1, 0.02]], color: [[0, "#dff0ff"], [1, c]], opacity: [[0, 0.7], [1, 0]], intensity: 1 },
    ],
  },
  aura: {
    duration: 2.4,
    loop: true,
    layers: (c) => [
      { type: "mesh", name: "Aura", shape: "sphere", radius: 1.6, pattern: "noise", tile: [2, 2], scroll: [0.1, 0.2], fresnel: 2.8, color: [[0, c], [1, "#2a104d"]], opacity: 0.2, intensity: 1.5 },
      { type: "particles", name: "Rising", sprite: "soft", rate: 24, emit: 2.4, life: [0.9, 1.8], shape: "disc", radius: 1.1, speed: [0.1, 0.6], direction: [0, 1, 0], spread: 30, gravity: -1.4, drag: 0.6, turbulence: 1.2, size: [[0, 0.05], [0.4, 0.18], [1, 0]], color: [[0, "#ffffff"], [0.4, c], [1, "#2a104d"]], intensity: 2.2 },
    ],
  },
  muzzle: {
    duration: 0.35,
    layers: (c) => [
      { type: "flash", name: "Muzzle flash", length: 0.06, radius: [[0, 0.25], [1, 0.9]], color: [[0, "#ffffff"], [0.3, "#ffe08a"], [1, c]], intensity: 3.6, blend: "add" },
      { type: "particles", name: "Sparks", sprite: "spark", burst: 18, life: [0.06, 0.22], speed: [14, 30], direction: [0, 0.15, -1], spread: 35, gravity: 4, drag: 2.8, size: [[0, 0.1], [1, 0.01]], stretch: 2.6, color: [[0, "#fff8d6"], [1, c]], intensity: 2.4 },
      { type: "particles", name: "Puff", sprite: "smoke", burst: 6, start: 0.01, life: [0.18, 0.45], speed: [1, 3], direction: [0, 0.3, -1], spread: 35, gravity: -1.2, drag: 2, size: [[0, 0.12], [1, 0.55]], opacity: [[0, 0.4], [1, 0]], color: [[0, "#b9b4c2"], [1, "#3b3544"]], blend: "alpha", lit: 0.4 },
    ],
  },
  shockwave: {
    duration: 1.1,
    layers: (c) => [
      { type: "shockwave", name: "Wave", length: 0.8, radius: [[0, 0.8], [1, 8]], thickness: 0.22, edge: 0.55, color: [[0, "#ffffff"], [0.3, c], [1, "#2b1a44"]], opacity: [[0, 0.9], [0.7, 0.6], [1, 0]], intensity: 2 },
      { type: "particles", name: "Dust ring", sprite: "dust", burst: 45, life: [0.6, 1.3], shape: "ring", radius: 1.1, speed: [3, 8], direction: [0, 0.15, 0], spread: 35, gravity: 1.5, drag: 2.2, size: [[0, 0.5], [1, 2.2]], opacity: [[0, 0.42], [1, 0]], color: [[0, "#c9bba3"], [1, "#4b4237"]], blend: "alpha", lit: 0.5, turbulence: 0.8 },
    ],
  },
};

export const VFX_PRESET_NAMES = Object.keys(VFX_PRESETS);

export const VISUALZ_TOOLS: ToolDef[] = [
  {
    name: "list_effects",
    title: "List effects",
    category: "vfx",
    mutates: false,
    description: "The effects of this project with their layers.",
    schema: obj({ full: bool("Include the complete JSON of every effect") }),
    run: (a, { doc }) => {
      const effects = doc.project.effects ?? [];
      if (!effects.length) return "No effects yet.";
      return effects.map((e) => (a.full ? JSON.stringify(e) : describe(e))).join("\n");
    },
  },
  {
    name: "create_effect",
    title: "Create effect",
    category: "vfx",
    mutates: true,
    description:
      "Design an effect from layers. A strong effect reads in three beats: a short bright read, the main shape, a slower dissipation. Contrast fast with slow, big with small, bright with dark. Read creatorz-visualz first. Then look with render_effect.",
    schema: obj({ name: str("Name"), duration: num("Seconds", { minimum: 0.05, maximum: 30 }), loop: bool("Loops (auras, flames, weather)"), layers: arr(LAYER, "Layers", { minItems: 1, maxItems: 24 }), seed: int("Seed") }, ["name", "duration", "layers"]),
    run: (a, { doc }) => {
      doc.markStruct();
      const def: EffectDef = { id: uid("fx_"), name: uniqueEffectName(doc, a.name), duration: a.duration, loop: a.loop, layers: checkLayers(a.layers.map(cleanLayer)), seed: a.seed ?? 1 };
      (doc.project.effects ??= []).push(def);
      doc.fx.effectId = def.id;
      doc.fx.time = 0;
      doc.fx.playing = true;
      return `Created ${describe(def)}. Look at it with render_effect.`;
    },
    summarize: (a) => a.name,
  },
  {
    name: "update_effect",
    title: "Update effect",
    category: "vfx",
    mutates: true,
    description: "Change an effect. `layer` patches one layer by index or name; `layers` replaces them all; add_layers and remove_layers edit the list.",
    schema: obj(
      {
        effect: str("Name or id"),
        name: str("New name"),
        duration: num("Seconds"),
        loop: bool("Loops"),
        layer: { description: "Layer index or name to patch", anyOf: [{ type: "integer" }, { type: "string" }] },
        set: { type: "object", description: "Fields to change on that layer" },
        layers: arr(LAYER, "Replace every layer"),
        add_layers: arr(LAYER, "Layers to add"),
        remove_layers: arr({ anyOf: [{ type: "integer" }, { type: "string" }] }, "Indexes or names to remove"),
        seed: int("Seed"),
      },
      ["effect"],
    ),
    run: (a, { doc }) => {
      doc.markStruct();
      const def = findEffect(doc, a.effect);
      const layerIndex = (ref: number | string) => {
        const i = typeof ref === "number" ? ref : def.layers.findIndex((l) => l.name?.toLowerCase() === String(ref).toLowerCase());
        if (i < 0 || i >= def.layers.length) throw new Error(`Layer "${ref}" not found. Layers: ${def.layers.map((l, n) => `${n}: ${l.name ?? l.type}`).join(", ")}`);
        return i;
      };
      if (a.name) def.name = a.name;
      if (a.duration !== undefined) def.duration = a.duration;
      if (a.loop !== undefined) def.loop = a.loop;
      if (a.seed !== undefined) def.seed = a.seed;
      if (a.layers) def.layers = checkLayers(a.layers.map(cleanLayer));
      if (a.layer !== undefined) {
        if (!a.set) throw new Error("`layer` needs `set`.");
        const i = layerIndex(a.layer);
        def.layers[i] = cleanLayer({ ...def.layers[i], ...a.set });
      }
      if (a.remove_layers) {
        const drop = new Set((a.remove_layers as (number | string)[]).map(layerIndex));
        def.layers = def.layers.filter((_, i) => !drop.has(i));
      }
      if (a.add_layers) def.layers.push(...a.add_layers.map(cleanLayer));
      checkLayers(def.layers);
      doc.fx.effectId = def.id;
      return `Updated ${describe(def)}.`;
    },
    summarize: (a) => a.effect,
  },
  {
    name: "delete_effect",
    title: "Delete effect",
    category: "vfx",
    mutates: true,
    description: "Delete an effect and the animation events that use it.",
    schema: obj({ effect: str("Name or id") }, ["effect"]),
    run: (a, { doc }) => {
      doc.markStruct();
      const def = findEffect(doc, a.effect);
      doc.project.effects = doc.project.effects!.filter((e) => e !== def);
      for (const c of doc.project.animations) if (c.events) c.events = c.events.filter((e) => e.ref !== def.id);
      if (doc.fx.effectId === def.id) doc.fx.effectId = doc.project.effects[0]?.id ?? null;
      return `Deleted "${def.name}".`;
    },
    summarize: (a) => a.effect,
  },
  {
    name: "render_effect",
    title: "Look at effect",
    category: "vfx",
    mutates: false,
    description:
      "How you see an effect: frames across its life, with bloom as in the viewport, and measurements per frame: how much it covers, how much is burned to flat white, how far it reaches. Read it like an animator: is the first frame a strong read, does the shape evolve instead of scaling and fading, does it finish cleanly? Check it on a bright background too, since additive light disappears on one. With `animation`, it shows the asset playing that clip with every effect attached to it instead, to judge timing, placement and scale against the motion.",
    schema: obj({
      effect: str("Name or id (default: the selected effect)"),
      frames: int("1-16 frames (default 8)", { minimum: 1, maximum: 16 }),
      view: en(["side", "front", "top"], "Camera (default side). Use top for rings and shockwaves."),
      background: en(["dark", "mid", "sky", "grass", "night"], "What is behind it (default dark)"),
      size: int("Frame size in pixels (default 280)", { minimum: 128, maximum: 512 }),
      animation: str("Clip name or id: show the posed asset with the effects attached to that clip"),
      from: num("With animation: first second shown (default just before the first effect)"),
      to: num("With animation: last second shown (default when the last effect ends)"),
    }),
    run: (a, { doc }) => {
      if (a.animation) {
        const clip = doc.clip(a.animation);
        if (!clip) throw new Error(`Animation "${a.animation}" not found.`);
        const r = renderClipSheet(doc.project, clip, { frames: a.frames ?? 8, view: a.view, background: a.background, size: a.size, from: a.from, to: a.to });
        const lines = r.frames.map((f) => `${f.at}s: ${f.playing.length ? f.playing.map((p) => `${p.name} at ${p.at}s`).join(", ") : "no effect"}`);
        return { text: `"${clip.name}" from ${r.from.toFixed(2)}s to ${r.to.toFixed(2)}s, ${r.effects} attached effect(s).${r.effects ? "" : " Attach one with attach_effect first."}\n${lines.join("\n")}`, images: [{ data: r.base64, mimeType: "image/png" }] };
      }
      const def = a.effect ? findEffect(doc, a.effect) : doc.project.effects?.find((e) => e.id === doc.fx.effectId) ?? doc.project.effects?.[0];
      if (!def) throw new Error("No effect to render. Create one first.");
      const r = renderEffectSheet(def, { frames: a.frames ?? 8, view: a.view, background: a.background, size: a.size });
      doc.fx.effectId = def.id;
      doc.touch(false);
      return { text: `"${def.name}": ${def.layers.length} layers, ${effectParticleTotal(def)} particles, lasts ${effectEnd(def).toFixed(2)}s${def.loop ? " and loops" : ""}.\n${r.stats.map(frameLine).join("\n")}`, images: [{ data: r.base64, mimeType: "image/png" }] };
    },
    summarize: (a) => (a.animation ? `on ${a.animation}` : a.effect ?? ""),
  },
  {
    name: "attach_effect",
    title: "Effect on animation",
    category: "vfx",
    mutates: true,
    description: "Trigger an effect at a time of an animation clip, following a part: a slash on the sword during the swing, dust on the foot at contact, a shockwave on the slam. It plays with the animation in the viewport, and reaches Roblox Studio as a keyframe marker named after the effect.",
    schema: obj(
      {
        animation: str("Clip name or id"),
        effect: str("Effect name or id"),
        time: num("Seconds"),
        part: str("Part the effect follows (default: the root)"),
        offset: vec3("Offset from the part pivot, in units"),
        scale: num("Size multiplier (default 1)"),
      },
      ["animation", "effect", "time"],
    ),
    run: (a, { doc }) => {
      const clip = doc.clip(a.animation);
      if (!clip) throw new Error(`Animation "${a.animation}" not found.`);
      const def = findEffect(doc, a.effect);
      const part = a.part ? needPart(doc, a.part) : undefined;
      addEvent(doc, clip, { time: +a.time.toFixed(3), kind: "effect", ref: def.id, partId: part?.id, offset: a.offset as Vec3 | undefined, scale: a.scale });
      return `"${def.name}" plays at ${a.time}s of "${clip.name}"${part ? ` on ${part.name}` : ""}.`;
    },
    summarize: (a) => `${a.effect} @ ${a.time}s`,
  },
  {
    name: "effect_preset",
    title: "Effect preset",
    category: "vfx",
    mutates: true,
    description:
      "Create a professionally timed effect from a curated preset (slash, impact, explosion, heal, portal, fire, rain, aura, muzzle, shockwave), then refine it. Every preset already has the three beats, a bright read, a main shape and a slow dissipation; change the accent colour, scale it to the asset and look at it with render_effect. Prefer this over assembling a generic effect from scratch when the request matches a preset.",
    schema: obj(
      {
        preset: en(VFX_PRESET_NAMES, "Starting recipe"),
        name: str("Effect name (default: the preset name)"),
        color: str('Accent colour (default "#8b5cf6")'),
        scale: num("Size multiplier, 0.3-4 (default 1)"),
        seed: int("Seed"),
        duration: num("Override the preset duration in seconds"),
        loop: bool("Override the preset loop"),
      },
      ["preset"],
    ),
    run: (a, { doc }) => {
      const recipe = VFX_PRESETS[a.preset];
      if (!recipe) throw new Error(`Unknown preset "${a.preset}". Use ${VFX_PRESET_NAMES.join(", ")}.`);
      const color = a.color ? toHex(parseColor(a.color)) : "#8b5cf6";
      const scale = Math.max(0.3, Math.min(4, a.scale ?? 1));
      doc.markStruct();
      const def: EffectDef = {
        id: uid("fx_"),
        name: uniqueEffectName(doc, a.name || a.preset.replace(/_/g, " ").replace(/\b\w/g, (m: string) => m.toUpperCase())),
        duration: Math.max(0.1, a.duration ?? recipe.duration),
        loop: a.loop ?? recipe.loop,
        seed: a.seed ?? 1,
        layers: recipe.layers(color).map((l) => scaleLayer(l, scale)),
      };
      (doc.project.effects ??= []).push(def);
      doc.fx.effectId = def.id;
      doc.fx.time = 0;
      doc.fx.playing = true;
      return `Created ${describe(def)} from the ${a.preset} preset. Look at it with render_effect, then refine with update_effect (colour, timing, size) or attach_effect to a clip.`;
    },
    summarize: (a) => a.preset,
  },
];
