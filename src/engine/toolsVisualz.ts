import type { Schema, ToolDef } from "./tools";
import type { EffectDef, EffectLayer, Vec3 } from "../core/types";
import { EASINGS } from "../core/types";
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
];
