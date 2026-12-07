import type { Schema, ToolDef } from "./tools";
import type { AnimationClip, ClipEvent, SoundDef, SoundLayer } from "../core/types";
import { uid } from "../core/project";
import { analyzeSound, drawSound, renderSound, type SoundStats } from "./audio";
import { MATERIALS } from "./synth";
import { arr, bool, en, int, needPart, num, obj, str } from "./toolkit";
import type { ProjectDoc } from "../store/doc";

const CURVE = (description: string): Schema => ({
  description: `${description} A number, or a list of [t, value] pairs where t runs from 0 to 1 over the layer.`,
  anyOf: [{ type: "number" }, { type: "array", items: { type: "array", items: { type: "number" }, minItems: 2, maxItems: 2 } }],
});
const PAIR = (description: string): Schema => ({ type: "array", items: { type: "number" }, minItems: 2, maxItems: 2, description });

const FILTER = obj(
  {
    type: en(["lowpass", "highpass", "bandpass", "notch", "peak", "lowshelf", "highshelf"], "Filter type"),
    cutoff: CURVE("Hz."),
    q: CURVE("Resonance, 0.5-30."),
    gain: num("peak and shelf: boost or cut, dB"),
  },
  ["type", "cutoff"],
);

const LAYER: Schema = {
  type: "object",
  description: "One component of the sound. See creatorz-soundz for what each type models and how to use it.",
  properties: {
    name: str("Short name"),
    type: en(["modal", "friction", "grains", "bubbles", "voice", "string", "noise", "click", "osc", "fm"], "modal: a struck object ringing. friction: creaks and scrapes. grains: gravel, debris, crackle, rain. bubbles: water. voice: throats and creatures. string: plucks and cables. noise: air, hiss, rumble. click: contact transient. osc, fm: tones and synthetic sounds."),
    start: num("Seconds from the start of the sound"),
    length: num("Seconds (default: the rest of the sound)"),
    gain: CURVE("Level."),
    attack: num("Seconds"),
    attackShape: num("Below 1 opens fast, above 1 swells"),
    decay: num("Seconds to fall 60 dB toward sustain"),
    sustain: num("0-1"),
    release: num("Seconds"),
    pan: CURVE("-1 left to 1 right."),
    width: num("noise: decorrelate left and right, 0-1"),
    widen: num("Milliseconds between the ears"),
    reverse: bool("Play the layer backward"),
    filter: FILTER,
    filters: arr(FILTER, "Filters in series"),
    drive: num("Saturation 0-1"),
    driveMode: en(["tanh", "clip", "fold"], "tanh warm, clip hard, fold metallic"),
    crush: obj({ bits: num("1-16"), rate: num("Hz") }, ["bits", "rate"]),
    ring: obj({ freq: CURVE("Hz."), mix: num("0-1") }, ["freq", "mix"], "Ring modulation"),
    comb: obj({ time: CURVE("Milliseconds."), feedback: num("0-0.95"), mix: num("0-1") }, ["time", "mix"], "Short resonant delay: pipes, flanging"),
    tremolo: obj({ rate: num("Hz"), depth: num("0-1"), irregular: num("0-1") }, ["rate", "depth"]),
    vibrato: obj({ rate: num("Hz"), depth: num("Cents") }, ["rate", "depth"]),
    wave: en(["sine", "triangle", "sawtooth", "square", "pulse"], "osc, fm"),
    pulseWidth: num("pulse wave, 0-1"),
    noise: en(["white", "pink", "brown", "blue"], "noise, click: white hiss, pink air, brown rumble, blue fizz"),
    freq: CURVE("Hz. modal and friction: lowest mode. voice: fundamental."),
    voices: int("osc: unison voices, 1-8", { minimum: 1, maximum: 8 }),
    spread: num("osc: detune in cents. Others: stereo spread 0-1"),
    fmRatio: num("Modulator / carrier frequency"),
    fmIndex: CURVE("FM deviation in Hz."),
    material: en(Object.keys(MATERIALS), "modal, friction: sets decay, contact and brightness"),
    shape: en(["lump", "bar", "plate", "box", "tube", "string", "membrane", "bell"], "modal, friction: sets the ratios of the modes"),
    modes: arr(obj({ freq: num("Hz"), decay: num("Seconds to -60 dB"), gain: num("Level") }, ["freq", "decay", "gain"]), "Exact modes, replaces material and shape"),
    modeCount: int("How many modes, up to 96", { minimum: 1, maximum: 96 }),
    aspect: num("Proportions of a plate or box"),
    jitter: num("modal: random detune of modes, as a fraction. voice: pitch jitter per period"),
    lossScale: num("Multiply the material's high-frequency damping"),
    dampScale: num("Multiply the material's overall damping"),
    ringTime: num("Multiply every decay"),
    brightness: num("How fast modes weaken as they rise: 0.3 bright and hard, 1.5 dull"),
    contact: num("Milliseconds of contact: 0.1 hard hit, 8 soft hit"),
    strikes: arr(PAIR("[seconds, force]"), "Hits of a modal layer. Several close hits are a rattle or a bounce."),
    rate: CURVE("Events per second, for grains, bubbles and friction."),
    freqRange: PAIR("grains: pitch range in Hz"),
    grainDecay: PAIR("grains: decay range in seconds"),
    grainGain: PAIR("grains: level range"),
    grainNoise: num("grains: 0 pings, 1 noise bursts"),
    bubbleRadius: PAIR("bubbles: radius range in mm, sets pitch (3.26 m/s divided by radius)"),
    rise: num("bubbles: upward chirp, 0-0.2"),
    pressure: CURVE("friction: how hard the surfaces press."),
    irregular: num("friction: rhythm irregularity, 0-1"),
    scrape: num("friction: sliding noise, 0-1"),
    tract: num("voice: vocal tract size. 1 adult, 0.4 a giant, 1.6 a small creature"),
    vowels: arr({ type: "array", minItems: 2, maxItems: 2, items: { anyOf: [{ type: "number" }, { type: "string" }] } }, "voice: [t, vowel] with a, e, i, o, u, ae, uh, er"),
    rough: CURVE("voice: period doubling, 0-1, for growl and strain."),
    breath: CURVE("voice: breath noise."),
    shimmer: num("voice: level jitter per period"),
    pluck: num("string: picking point, 0-1"),
  },
  required: ["type"],
  additionalProperties: false,
};

const REVERB = obj({ mix: num("Wet level 0-1"), decay: num("Seconds to -60 dB, up to 10"), size: num("Room width in meters"), predelay: num("Seconds"), damping: num("0 bright stone, 1 dark and soft"), early: num("Level of first reflections"), dry: num("Level of the dry sound") }, ["mix", "decay"]);
const DELAY = obj({ time: num("Seconds"), feedback: num("0-0.9"), mix: num("0-1"), tone: num("Low-pass on repeats, Hz") }, ["time", "feedback", "mix"]);
const MASTER: Record<string, Schema> = {
  reverb: { anyOf: [REVERB, { type: "null" }], description: "A room, or null" },
  delay: { anyOf: [DELAY, { type: "null" }], description: "Echo, or null" },
  lowcut: num("Hz, 0 = off"),
  highcut: num("Hz, 0 = off"),
  eq: arr(FILTER, "Master EQ"),
  compress: { anyOf: [obj({ threshold: num("dB"), ratio: num("Ratio"), attack: num("Seconds"), release: num("Seconds") }, ["threshold", "ratio"]), { type: "null" }], description: "Compression, or null" },
  distance: num("Meters from the listener: air takes the highs"),
  pass: { anyOf: [obj({ speed: num("Meters per second"), closest: num("Closest distance in meters"), at: num("When it passes, in seconds"), direction: num("1 left to right, -1 right to left") }, ["speed"]), { type: "null" }], description: "A source moving past the listener: Doppler, level, panning. Or null." },
  width: num("0 mono, 1 unchanged, above 1 wider"),
  peak: num("dBFS"),
  seed: int("Random seed: another take of the same design"),
};

const fmtT = (n: number) => +n.toFixed(3);

export function findSound(doc: ProjectDoc, ref: unknown): SoundDef {
  const key = String(ref).toLowerCase();
  const s = doc.project.sounds?.find((x) => x.id === ref || x.name.toLowerCase() === key);
  if (!s) throw new Error(`Sound "${ref}" not found. Existing: ${doc.project.sounds?.map((x) => x.name).join(", ") || "none"}`);
  return s;
}

function uniqueSoundName(doc: ProjectDoc, base: string) {
  const names = new Set((doc.project.sounds ?? []).map((s) => s.name.toLowerCase()));
  if (!names.has(base.toLowerCase())) return base;
  for (let i = 2; i < 500; i++) if (!names.has(`${base} ${i}`.toLowerCase())) return `${base} ${i}`;
  return `${base} ${uid()}`;
}

/** A sound spans at least its last layer. */
function fitDuration(def: SoundDef) {
  const end = def.layers.reduce((n, l) => Math.max(n, (l.start ?? 0) + (l.length ?? 0)), 0);
  if (end > def.duration) def.duration = fmtT(end);
}

function normalizeLayers(layers: SoundLayer[]) {
  if (!Array.isArray(layers) || !layers.length) throw new Error("A sound needs at least one layer.");
  if (layers.length > 32) throw new Error("32 layers at most.");
  return layers;
}

function readout(s: SoundStats) {
  const bandText = Object.entries(s.bands).map(([k, v]) => `${k} ${v}%`).join(", ");
  const decayText = Object.entries(s.bandDecay).filter(([k]) => s.bands[k] > 1).map(([k, v]) => `${k} ${v}s`).join(", ");
  const lines = [
    `Length ${s.length}s. Peak ${s.peakDb} dB, RMS ${s.rmsDb} dB, about ${s.lufs} LUFS, crest ${s.crestDb} dB.`,
    `Starts at ${s.onset}s, reaches full level in ${s.attackMs} ms, loudest at ${s.loudestAt}s. Falls 20 dB in ${s.t20}s and 60 dB in ${s.t60}s.`,
    `Energy: ${bandText}.`,
    `Time each band stays within 30 dB of its peak: ${decayText}.`,
    `Partials at the start (Hz, dB): ${s.partials.map(([f, d]) => `${f} ${d}`).join(", ") || "none, it is noise"}. Inharmonicity ${s.inharmonicity} (0 harmonic, above 0.2 metallic or noisy).`,
    `Over time (s: level dB, brightness Hz, noisiness 0-1, pitch): ${s.moments.map((m) => `${m.at}: ${m.levelDb}, ${m.centroid}, ${m.noisiness}${m.pitch ? `, ${m.pitch} Hz` : ""}`).join(" | ")}.`,
    `Stereo correlation ${s.stereoCorrelation} (1 mono, 0 wide, below 0 out of phase).`,
  ];
  if (s.clippedSamples) lines.push(`Warning: ${s.clippedSamples} clipped samples.`);
  if (Math.abs(s.dcOffset) > 0.002) lines.push(`Warning: DC offset ${s.dcOffset}.`);
  return lines.join("\n");
}

/** Renders the waveform, level and spectrogram to a PNG the agent can read. */
export async function soundPicture(def: SoundDef, width = 1100, height = 620) {
  const buffer = await renderSound(def);
  const canvas = document.createElement("canvas");
  drawSound(canvas, buffer, { width, height, labels: true });
  const dataUrl = canvas.toDataURL("image/png");
  return { buffer, data: dataUrl.slice(dataUrl.indexOf(",") + 1) };
}

export function addEvent(doc: ProjectDoc, clip: AnimationClip, ev: Omit<ClipEvent, "id">) {
  doc.markStruct();
  const e: ClipEvent = { id: uid("ev_"), ...ev };
  (clip.events ??= []).push(e);
  clip.events.sort((a, b) => a.time - b.time);
  return e;
}

export const SOUNDZ_TOOLS: ToolDef[] = [
  {
    name: "list_sounds",
    title: "List sounds",
    category: "audio",
    mutates: false,
    description: "The sounds of this project with their layers.",
    schema: obj({ full: bool("Include the complete JSON of every sound") }),
    run: (a, { doc }) => {
      const sounds = doc.project.sounds ?? [];
      if (!sounds.length) return "No sounds yet.";
      return sounds.map((s) => (a.full ? JSON.stringify(s) : `${s.name} (${s.duration}s, ${s.layers.length} layers): ${s.layers.map((l) => l.name ?? l.type).join(", ")}`)).join("\n");
    },
  },
  {
    name: "create_sound",
    title: "Create sound",
    category: "audio",
    mutates: true,
    description:
      "Design a sound from physical layers. Think about what really happens: what hits what, what material, how big, in what place. A hit has a contact transient, an object that rings (modal), and debris and a room. Read creatorz-soundz first. Then listen with render_sound.",
    schema: obj({ name: str("Name"), duration: num("Seconds", { minimum: 0.01, maximum: 30 }), layers: arr(LAYER, "Layers mixed together", { minItems: 1, maxItems: 32 }), ...MASTER }, ["name", "duration", "layers"]),
    run: async (a, { doc }) => {
      doc.markStruct();
      const def: SoundDef = { id: uid("snd_"), name: uniqueSoundName(doc, a.name), duration: a.duration, layers: normalizeLayers(a.layers), seed: a.seed ?? 1 };
      for (const k of Object.keys(MASTER)) if (a[k] !== undefined && a[k] !== null) (def as unknown as Record<string, unknown>)[k] = a[k];
      fitDuration(def);
      (doc.project.sounds ??= []).push(def);
      doc.fx.soundId = def.id;
      await renderSound(def);
      return `Created "${def.name}" (${def.duration}s, ${def.layers.length} layers). Listen with render_sound.`;
    },
    summarize: (a) => a.name,
  },
  {
    name: "update_sound",
    title: "Update sound",
    category: "audio",
    mutates: true,
    description: "Change a sound. `layer` patches one layer by index or name; `layers` replaces them all; add_layers and remove_layers edit the list. Master settings you pass replace the old ones; null removes reverb, delay, compress or pass.",
    schema: obj(
      {
        sound: str("Name or id"),
        name: str("New name"),
        duration: num("Seconds"),
        layer: { description: "Layer index or name to patch", anyOf: [{ type: "integer" }, { type: "string" }] },
        set: { type: "object", description: "Fields to change on that layer" },
        layers: arr(LAYER, "Replace every layer"),
        add_layers: arr(LAYER, "Layers to add"),
        remove_layers: arr({ anyOf: [{ type: "integer" }, { type: "string" }] }, "Indexes or names to remove"),
        ...MASTER,
      },
      ["sound"],
    ),
    run: (a, { doc }) => {
      doc.markStruct();
      const def = findSound(doc, a.sound);
      const layerIndex = (ref: number | string) => {
        const i = typeof ref === "number" ? ref : def.layers.findIndex((l) => l.name?.toLowerCase() === String(ref).toLowerCase());
        if (i < 0 || i >= def.layers.length) throw new Error(`Layer "${ref}" not found. Layers: ${def.layers.map((l, n) => `${n}: ${l.name ?? l.type}`).join(", ")}`);
        return i;
      };
      if (a.name) def.name = a.name;
      if (a.duration !== undefined) def.duration = a.duration;
      if (a.layers) def.layers = normalizeLayers(a.layers);
      if (a.layer !== undefined) {
        if (!a.set) throw new Error("`layer` needs `set`.");
        const i = layerIndex(a.layer);
        def.layers[i] = { ...def.layers[i], ...a.set };
      }
      if (a.remove_layers) {
        const drop = new Set((a.remove_layers as (number | string)[]).map(layerIndex));
        def.layers = def.layers.filter((_, i) => !drop.has(i));
      }
      if (a.add_layers) def.layers.push(...a.add_layers);
      normalizeLayers(def.layers);
      const rec = def as unknown as Record<string, unknown>;
      for (const k of Object.keys(MASTER)) if (a[k] !== undefined) rec[k] = a[k] ?? undefined;
      fitDuration(def);
      doc.fx.soundId = def.id;
      return `Updated "${def.name}" (${def.duration}s, ${def.layers.length} layers).`;
    },
    summarize: (a) => a.sound,
  },
  {
    name: "delete_sound",
    title: "Delete sound",
    category: "audio",
    mutates: true,
    description: "Delete a sound and the animation events that play it.",
    schema: obj({ sound: str("Name or id") }, ["sound"]),
    run: (a, { doc }) => {
      doc.markStruct();
      const def = findSound(doc, a.sound);
      doc.project.sounds = doc.project.sounds!.filter((s) => s !== def);
      for (const c of doc.project.animations) if (c.events) c.events = c.events.filter((e) => e.ref !== def.id);
      if (doc.fx.soundId === def.id) doc.fx.soundId = doc.project.sounds[0]?.id ?? null;
      return `Deleted "${def.name}".`;
    },
    summarize: (a) => a.sound,
  },
  {
    name: "render_sound",
    title: "Listen",
    category: "audio",
    mutates: false,
    description:
      "How you hear. Renders the sound and returns a picture (waveform; level in dB with lines at -20, -40, -60; log spectrogram from 30 Hz to 18 kHz, brighter is louder) and precise measurements: attack in ms, decay per band, energy per band, the partials, inharmonicity, brightness and noisiness over time, pitch, stereo. Compare them with what the real thing would do. Call it after every significant change.",
    schema: obj({ sound: str("Name or id (default: the selected sound)") }),
    run: async (a, { doc }) => {
      const def = a.sound ? findSound(doc, a.sound) : doc.project.sounds?.find((s) => s.id === doc.fx.soundId) ?? doc.project.sounds?.[0];
      if (!def) throw new Error("No sound to render. Create one first.");
      const { buffer, data } = await soundPicture(def);
      doc.fx.soundId = def.id;
      doc.touch(false);
      return { text: `"${def.name}"\n${readout(analyzeSound(buffer))}`, images: [{ data, mimeType: "image/png" }] };
    },
    summarize: (a) => a.sound ?? "",
  },
  {
    name: "attach_sound",
    title: "Sound on animation",
    category: "audio",
    mutates: true,
    description: "Trigger a sound at a time of an animation clip: footsteps on contact poses, a whoosh on the swing, the impact on the frame the hit lands. It plays with the animation in the viewport, and reaches Roblox Studio as a keyframe marker named after the sound.",
    schema: obj(
      {
        animation: str("Clip name or id"),
        sound: str("Sound name or id"),
        time: num("Seconds"),
        part: str("Part that emits it"),
        volume: num("0-1 (default 1)"),
        pitch: num("Playback rate (default 1). Small changes keep repeated sounds from feeling copied."),
      },
      ["animation", "sound", "time"],
    ),
    run: (a, { doc }) => {
      const clip = doc.clip(a.animation);
      if (!clip) throw new Error(`Animation "${a.animation}" not found.`);
      const def = findSound(doc, a.sound);
      addEvent(doc, clip, { time: fmtT(a.time), kind: "sound", ref: def.id, partId: a.part ? needPart(doc, a.part).id : undefined, volume: a.volume, pitch: a.pitch });
      return `"${def.name}" plays at ${a.time}s of "${clip.name}".`;
    },
    summarize: (a) => `${a.sound} @ ${a.time}s`,
  },
  {
    name: "remove_event",
    title: "Remove event",
    category: "animate",
    mutates: true,
    description: "Remove sound and effect events from a clip: all of them, or those near a time, or those of one sound or effect.",
    schema: obj({ animation: str("Clip name or id"), time: num("Only events within 0.02 s of this time"), ref: str("Only events of this sound or effect (name or id)") }, ["animation"]),
    run: (a, { doc }) => {
      doc.markStruct();
      const clip = doc.clip(a.animation);
      if (!clip) throw new Error(`Animation "${a.animation}" not found.`);
      const before = clip.events?.length ?? 0;
      const ref = a.ref ? String(a.ref).toLowerCase() : null;
      const named = (id: string) => [...(doc.project.sounds ?? []), ...(doc.project.effects ?? [])].find((x) => x.id === id)?.name.toLowerCase();
      clip.events = (clip.events ?? []).filter((e) => !((a.time === undefined || Math.abs(e.time - a.time) < 0.02) && (!ref || e.ref === a.ref || named(e.ref) === ref)));
      return `Removed ${before - clip.events.length} event(s).`;
    },
  },
];
