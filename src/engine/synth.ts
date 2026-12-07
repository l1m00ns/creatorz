import type { Curve, FilterSpec, ModalMaterial, ModalMode, SoundLayer } from "../core/types";

/**
 * Soundz synthesis, sample by sample. Each layer type models how a kind of sound is really produced:
 * struck objects ring in modes that decay by material, gravel is many small impacts, water is bubbles
 * that chirp as they rise, a throat is a pulse train through formants.
 */

export const SR = 44100;

export type Stereo = { l: Float32Array; r: Float32Array };

export function rng(seed: number) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A control signal, one value per sample. `log` interpolates in octaves, right for pitch and cutoff. */
export function signal(c: Curve | undefined, n: number, fallback: number, log = false): Float32Array {
  const out = new Float32Array(n);
  if (c === undefined || typeof c === "number") return out.fill(typeof c === "number" ? c : fallback);
  const pts = c.filter((p) => Array.isArray(p) && p.length >= 2).sort((a, b) => a[0] - b[0]);
  if (!pts.length) return out.fill(fallback);
  let k = 0;
  for (let i = 0; i < n; i++) {
    const t = n > 1 ? i / (n - 1) : 0;
    while (k < pts.length - 1 && t > pts[k + 1][0]) k++;
    if (t <= pts[0][0]) out[i] = pts[0][1];
    else if (k >= pts.length - 1) out[i] = pts[pts.length - 1][1];
    else {
      const a = pts[k], b = pts[k + 1];
      const f = (t - a[0]) / Math.max(1e-6, b[0] - a[0]);
      out[i] = log && a[1] > 0 && b[1] > 0 ? a[1] * Math.pow(b[1] / a[1], f) : a[1] + (b[1] - a[1]) * f;
    }
  }
  return out;
}

// ------------------------------------------------------------------ noise
function noiseInto(out: Float32Array, kind: string, r: () => number) {
  const n = out.length;
  if (kind === "pink") {
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < n; i++) {
      const w = r() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856;
      b4 = 0.55 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.016898;
      out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
  } else if (kind === "brown") {
    let last = 0;
    for (let i = 0; i < n; i++) {
      last = (last + 0.02 * (r() * 2 - 1)) / 1.02;
      out[i] = last * 3.5;
    }
  } else if (kind === "blue") {
    let last = 0;
    for (let i = 0; i < n; i++) {
      const w = r() * 2 - 1;
      out[i] = (w - last) * 0.5;
      last = w;
    }
  } else for (let i = 0; i < n; i++) out[i] = r() * 2 - 1;
}

// ------------------------------------------------------------------ filters
/** Topology-preserving state variable filter: stays stable while the cutoff sweeps fast. */
export function svf(x: Float32Array, type: string, cutoff: Float32Array, q: Float32Array) {
  let ic1 = 0, ic2 = 0;
  let g = 0, k = 1, a1 = 0, a2 = 0, a3 = 0;
  const out = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) {
    if ((i & 7) === 0) {
      g = Math.tan((Math.PI * Math.min(cutoff[i], SR * 0.48)) / SR);
      k = 1 / Math.max(0.05, q[i]);
      a1 = 1 / (1 + g * (g + k));
      a2 = g * a1;
      a3 = g * a2;
    }
    const v3 = x[i] - ic2;
    const v1 = a1 * ic1 + a2 * v3;
    const v2 = ic2 + a2 * ic1 + a3 * v3;
    ic1 = 2 * v1 - ic1;
    ic2 = 2 * v2 - ic2;
    switch (type) {
      case "lowpass": out[i] = v2; break;
      case "highpass": out[i] = x[i] - k * v1 - v2; break;
      case "bandpass": out[i] = v1 * k; break;
      default: out[i] = x[i] - k * v1;
    }
    // denormals slow every later sample to a crawl
    if (Math.abs(ic1) < 1e-20) ic1 = 0;
    if (Math.abs(ic2) < 1e-20) ic2 = 0;
  }
  return out;
}

/** RBJ peak and shelf: tone shaping, updated every 32 samples. */
function eqBiquad(x: Float32Array, type: string, cutoff: Float32Array, q: Float32Array, gainDb: number) {
  const out = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  let b0 = 1, b1 = 0, b2 = 0, a1 = 0, a2 = 0;
  const A = Math.pow(10, gainDb / 40);
  for (let i = 0; i < x.length; i++) {
    if ((i & 31) === 0) {
      const w = (2 * Math.PI * Math.min(cutoff[i], SR * 0.48)) / SR;
      const cos = Math.cos(w), sin = Math.sin(w);
      const alpha = sin / (2 * Math.max(0.05, q[i]));
      let a0 = 1;
      if (type === "peak") {
        a0 = 1 + alpha / A;
        b0 = (1 + alpha * A) / a0;
        b1 = (-2 * cos) / a0;
        b2 = (1 - alpha * A) / a0;
        a1 = (-2 * cos) / a0;
        a2 = (1 - alpha / A) / a0;
      } else {
        const sq = 2 * Math.sqrt(A) * alpha;
        if (type === "lowshelf") {
          a0 = A + 1 + (A - 1) * cos + sq;
          b0 = (A * (A + 1 - (A - 1) * cos + sq)) / a0;
          b1 = (2 * A * (A - 1 - (A + 1) * cos)) / a0;
          b2 = (A * (A + 1 - (A - 1) * cos - sq)) / a0;
          a1 = (-2 * (A - 1 + (A + 1) * cos)) / a0;
          a2 = (A + 1 + (A - 1) * cos - sq) / a0;
        } else {
          a0 = A + 1 - (A - 1) * cos + sq;
          b0 = (A * (A + 1 + (A - 1) * cos + sq)) / a0;
          b1 = (-2 * A * (A - 1 + (A + 1) * cos)) / a0;
          b2 = (A * (A + 1 + (A - 1) * cos - sq)) / a0;
          a1 = (2 * (A - 1 - (A + 1) * cos)) / a0;
          a2 = (A + 1 - (A - 1) * cos - sq) / a0;
        }
      }
    }
    const y = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x[i];
    y2 = y1;
    y1 = Math.abs(y) < 1e-20 ? 0 : y;
    out[i] = y1;
  }
  return out;
}

export function applyFilter(x: Float32Array, f: FilterSpec) {
  const cutoff = signal(f.cutoff, x.length, 1000, true);
  const q = signal(f.q, x.length, 0.8);
  if (f.type === "peak" || f.type === "lowshelf" || f.type === "highshelf") return eqBiquad(x, f.type, cutoff, q, f.gain ?? 0);
  return svf(x, f.type, cutoff, q);
}

// ------------------------------------------------------------------ envelope
/** Exponential decay reads as natural: most real energy falls by a constant factor over time. */
export function envelope(n: number, l: SoundLayer) {
  const out = new Float32Array(n);
  const attack = Math.max(0, Math.round((l.attack ?? 0.001) * SR));
  const release = Math.min(n, Math.round((l.release ?? 0.008) * SR));
  const decay = (l.decay ?? 0) * SR;
  const sustain = l.sustain ?? 1;
  const shape = Math.max(0.05, l.attackShape ?? 1);
  for (let i = 0; i < n; i++) {
    let v: number;
    if (i < attack) v = Math.pow(i / attack, shape);
    else if (decay > 0) {
      const t = (i - attack) / decay;
      // reaches -60 dB of the part above sustain when t = 1
      v = sustain + (1 - sustain) * Math.exp(-6.91 * t);
    } else v = sustain;
    if (i > n - release) v *= (n - i) / release;
    out[i] = v;
  }
  return out;
}

// ------------------------------------------------------------------ modal synthesis
/** Loss factor sets how fast high modes die, base damping how fast everything dies. */
export const MATERIALS: Record<ModalMaterial, { loss: number; damp: number; contact: number; bright: number }> = {
  steel: { loss: 0.00035, damp: 1.6, contact: 0.25, bright: 0.45 },
  iron: { loss: 0.0009, damp: 3.5, contact: 0.3, bright: 0.6 },
  aluminum: { loss: 0.0006, damp: 2.5, contact: 0.25, bright: 0.5 },
  brass: { loss: 0.0005, damp: 1.8, contact: 0.3, bright: 0.55 },
  gold: { loss: 0.0014, damp: 6, contact: 0.4, bright: 0.7 },
  glass: { loss: 0.0011, damp: 5, contact: 0.12, bright: 0.3 },
  ceramic: { loss: 0.0026, damp: 11, contact: 0.15, bright: 0.45 },
  ice: { loss: 0.0035, damp: 14, contact: 0.2, bright: 0.5 },
  stone: { loss: 0.0075, damp: 30, contact: 0.35, bright: 0.85 },
  concrete: { loss: 0.012, damp: 42, contact: 0.5, bright: 1 },
  wood: { loss: 0.012, damp: 26, contact: 0.7, bright: 0.95 },
  softwood: { loss: 0.02, damp: 38, contact: 1.1, bright: 1.15 },
  bone: { loss: 0.015, damp: 34, contact: 0.5, bright: 0.9 },
  plastic: { loss: 0.024, damp: 34, contact: 0.8, bright: 1.15 },
  leather: { loss: 0.07, damp: 70, contact: 3, bright: 1.6 },
  rubber: { loss: 0.09, damp: 70, contact: 3.5, bright: 1.7 },
  dirt: { loss: 0.16, damp: 110, contact: 5, bright: 1.9 },
  flesh: { loss: 0.2, damp: 95, contact: 6, bright: 2 },
};

const MEMBRANE = [1, 1.594, 2.136, 2.296, 2.653, 2.918, 3.156, 3.501, 3.6, 3.652, 4.06, 4.154, 4.232, 4.601, 4.903, 4.973];
const BELL = [0.5, 1, 1.183, 1.506, 2, 2.514, 2.662, 3.011, 4.166, 5.433, 6.796, 8.215];

/** Mode frequency ratios of a shape, from its physics. */
function shapeRatios(shape: string, count: number, r: () => number, aspect: number): number[] {
  const out: number[] = [];
  switch (shape) {
    case "bar":
      for (let n = 0; n < count; n++) out.push(Math.pow((2 * n + 3.011) / 3.011, 2));
      break;
    case "tube":
      for (let n = 1; n <= count; n++) out.push(n * (1 + 0.00035 * n * n));
      break;
    case "string":
      for (let n = 1; n <= count; n++) out.push(n * Math.sqrt(1 + 0.0004 * n * n));
      break;
    case "membrane":
      for (let n = 0; n < Math.min(count, MEMBRANE.length); n++) out.push(MEMBRANE[n]);
      break;
    case "bell":
      for (let n = 0; n < Math.min(count, BELL.length); n++) out.push(BELL[n]);
      break;
    case "plate": {
      const all: number[] = [];
      for (let m = 1; m <= 9; m++) for (let k = 1; k <= 9; k++) all.push((m * m + (k * aspect) ** 2) / (1 + aspect * aspect));
      all.sort((a, b) => a - b);
      out.push(...all.slice(0, count));
      break;
    }
    case "box": {
      // a hollow object: crates, chests, barrels
      const all: number[] = [];
      for (let a = 0; a <= 5; a++)
        for (let b = 0; b <= 5; b++)
          for (let c = 0; c <= 5; c++) {
            if (a + b + c === 0) continue;
            all.push(Math.sqrt(a * a + (b * aspect) ** 2 + (c / aspect) ** 2));
          }
      all.sort((a, b) => a - b);
      const low = all[0];
      out.push(...all.slice(0, count).map((v) => v / low));
      break;
    }
    default: {
      // an irregular solid: rocks, lumps, debris. Modes crowd together as they rise
      let f = 1;
      for (let n = 0; n < count; n++) {
        out.push(f);
        f *= 1.09 + r() * 0.34;
      }
    }
  }
  return out;
}

/** Explicit modes, or modes derived from size, shape and material. */
export function resolveModes(l: SoundLayer, seed: number): ModalMode[] {
  if (l.modes?.length) return l.modes;
  const mat = MATERIALS[l.material ?? "steel"] ?? MATERIALS.steel;
  const r = rng(seed);
  const base = typeof l.freq === "number" ? l.freq : Array.isArray(l.freq) ? l.freq[0]?.[1] ?? 440 : 440;
  const ratios = shapeRatios(l.shape ?? "lump", Math.min(96, l.modeCount ?? 24), r, l.aspect ?? 1.37);
  const loss = mat.loss * (l.lossScale ?? 1);
  const damp = mat.damp * (l.dampScale ?? 1);
  const slope = l.brightness ?? mat.bright;
  const modes: ModalMode[] = [];
  for (const ratio of ratios) {
    const freq = base * ratio * (1 + (r() - 0.5) * 2 * (l.jitter ?? 0.012));
    if (freq > SR * 0.46) continue;
    // Rayleigh-like: base damping for all, plus a part that grows with frequency
    const rate = damp + Math.PI * freq * loss;
    const decay = (6.91 / rate) * (l.ringTime ?? 1);
    const gain = Math.pow(ratio, -slope) * (0.35 + r() * 0.65);
    modes.push({ freq, decay, gain });
  }
  return modes;
}

/** A contact force: the softer the hit, the longer the contact and the fewer high modes it excites. */
function strike(x: Float32Array, at: number, force: number, contactMs: number) {
  const len = Math.max(2, Math.round((contactMs / 1000) * SR));
  const start = Math.round(at * SR);
  for (let i = 0; i < len && start + i < x.length; i++) x[start + i] += force * Math.sin((Math.PI * i) / len);
}

/** A bank of resonators driven by the excitation. Modes spread a little in the stereo field. */
function resonate(x: Float32Array, modes: ModalMode[], spread: number, r: () => number, l: Float32Array, rr: Float32Array) {
  const n = x.length;
  for (const m of modes) {
    const w = (2 * Math.PI * m.freq) / SR;
    const R = Math.exp(-6.91 / (Math.max(0.002, m.decay) * SR));
    const a1 = 2 * R * Math.cos(w);
    const a2 = -R * R;
    const gain = m.gain * Math.sin(w) * 0.7;
    const pan = (r() - 0.5) * spread;
    const gl = gain * Math.sqrt(0.5 - pan * 0.5);
    const gr = gain * Math.sqrt(0.5 + pan * 0.5);
    let y1 = 0, y2 = 0;
    let quiet = 0;
    for (let i = 0; i < n; i++) {
      const y = a1 * y1 + a2 * y2 + x[i];
      y2 = y1;
      y1 = y;
      l[i] += y * gl;
      rr[i] += y * gr;
      // a mode that has died costs nothing, unless another hit is still to come
      if (Math.abs(y) < 1e-7 && x[i] === 0) {
        if (++quiet > 2048 && x.subarray(i + 1).every((v) => v === 0)) break;
      } else quiet = 0;
    }
  }
}

function modalLayer(l: SoundLayer, n: number, seed: number): Stereo {
  const r = rng(seed);
  const mat = MATERIALS[l.material ?? "steel"] ?? MATERIALS.steel;
  const contact = l.contact ?? mat.contact;
  const x = new Float32Array(n);
  const strikes = l.strikes?.length ? l.strikes : [[0, 1] as [number, number]];
  for (const [t, force] of strikes) strike(x, t, force, contact);
  const out = { l: new Float32Array(n), r: new Float32Array(n) };
  resonate(x, resolveModes(l, seed), l.spread ?? 0.35, r, out.l, out.r);
  return out;
}

// ------------------------------------------------------------------ many small events
function poissonTimes(rate: Float32Array, n: number, r: () => number, cap: number) {
  const times: number[] = [];
  for (let i = 0; i < n && times.length < cap; i++) if (r() < rate[i] / SR) times.push(i);
  return times;
}

/** Gravel, debris, crackle, rain, sparks: a swarm of tiny resonant events. */
function grainsLayer(l: SoundLayer, n: number, seed: number): Stereo {
  const r = rng(seed);
  const out = { l: new Float32Array(n), r: new Float32Array(n) };
  const rate = signal(l.rate, n, 80);
  const times = poissonTimes(rate, n, r, 60000);
  const [fA, fB] = l.freqRange ?? [800, 6000];
  const [dA, dB] = l.grainDecay ?? [0.002, 0.02];
  const [gA, gB] = l.grainGain ?? [0.2, 1];
  const spread = l.spread ?? 0.8;
  const lf = Math.log(fA), hf = Math.log(fB);
  for (const t of times) {
    // small grains are the common ones: bias toward high pitch and low level
    const size = Math.pow(r(), 1.8);
    const f = Math.exp(hf + (lf - hf) * size);
    const decay = dA + (dB - dA) * size;
    const g = (gA + (gB - gA) * size) * (0.6 + r() * 0.4);
    const pan = (r() - 0.5) * spread;
    const gl = g * Math.sqrt(0.5 - pan * 0.5);
    const gr = g * Math.sqrt(0.5 + pan * 0.5);
    const w = (2 * Math.PI * f) / SR;
    const len = Math.min(n - t, Math.round(decay * 7 * SR));
    const k = 6.91 / (decay * 7 * SR);
    const phase = r() * Math.PI * 2;
    const noise = l.grainNoise ?? 0;
    // a noisy grain is still a small object: its noise rings in a band around the grain's pitch
    const band = new Float32Array(len);
    if (noise > 0) {
      const R = Math.exp((-Math.PI * f) / 2.5 / SR);
      const a1 = 2 * R * Math.cos(w), a2 = -R * R;
      let y1 = 0, y2 = 0, sq = 0;
      for (let i = 0; i < len; i++) {
        const y = (r() * 2 - 1) + a1 * y1 + a2 * y2;
        y2 = y1;
        y1 = y;
        band[i] = y;
        sq += y * y;
      }
      const norm = sq > 0 ? 0.707 / Math.sqrt(sq / len) : 0;
      for (let i = 0; i < len; i++) band[i] *= norm;
    }
    for (let i = 0; i < len; i++) {
      const env = Math.exp(-k * i);
      const v = env * (Math.sin(w * i + phase) * (1 - noise) + band[i] * noise);
      out.l[t + i] += v * gl;
      out.r[t + i] += v * gr;
    }
  }
  return out;
}

/** Water: bubbles ring at the Minnaert frequency and chirp upward as they near the surface. */
function bubblesLayer(l: SoundLayer, n: number, seed: number): Stereo {
  const r = rng(seed);
  const out = { l: new Float32Array(n), r: new Float32Array(n) };
  const rate = signal(l.rate, n, 40);
  const [rA, rB] = l.bubbleRadius ?? [0.4, 5];
  const rise = l.rise ?? 0.04;
  const spread = l.spread ?? 0.9;
  for (const t of poissonTimes(rate, n, r, 20000)) {
    const mm = Math.exp(Math.log(rA) + (Math.log(rB) - Math.log(rA)) * Math.pow(r(), 2));
    const m = mm / 1000;
    const f0 = 3.26 / m;
    if (f0 > SR * 0.45) continue;
    const damp = 0.13 / m + 0.0072 * Math.pow(m, -1.5);
    const sigma = rise * damp * (0.5 + r());
    const amp = Math.pow(mm, 1.5) * 0.14 * (0.5 + r() * 0.5);
    const len = Math.min(n - t, Math.round((6 / damp) * SR));
    const pan = (r() - 0.5) * spread;
    const gl = amp * Math.sqrt(0.5 - pan * 0.5);
    const gr = amp * Math.sqrt(0.5 + pan * 0.5);
    let phase = 0;
    for (let i = 0; i < len; i++) {
      const s = i / SR;
      phase += (2 * Math.PI * f0 * (1 + sigma * s)) / SR;
      const v = Math.exp(-damp * s) * Math.sin(phase) * Math.min(1, i / 16);
      out.l[t + i] += v * gl;
      out.r[t + i] += v * gr;
    }
  }
  return out;
}

// ------------------------------------------------------------------ a throat
const VOWELS: Record<string, number[]> = {
  a: [730, 1090, 2440, 3400, 4500],
  e: [530, 1840, 2480, 3500, 4500],
  i: [270, 2290, 3010, 3600, 4500],
  o: [570, 840, 2410, 3400, 4500],
  u: [300, 870, 2240, 3300, 4500],
  ae: [660, 1720, 2410, 3400, 4500],
  uh: [640, 1190, 2390, 3400, 4500],
  er: [490, 1350, 1690, 3300, 4500],
};
const FORMANT_GAIN = [1, 0.7, 0.3, 0.16, 0.08];
const FORMANT_WIDTH = [80, 110, 170, 250, 320];

/** Grunts, roars, screams, growls: a jittery glottal pulse through a vocal tract. */
function voiceLayer(l: SoundLayer, n: number, seed: number): Stereo {
  const r = rng(seed);
  const f0 = signal(l.freq, n, 110, true);
  const rough = signal(l.rough, n, 0);
  const breath = signal(l.breath, n, 0.05);
  const jitter = l.jitter ?? 0.015;
  const source = new Float32Array(n);
  let phase = 0;
  let periodScale = 1, ampScale = 1;
  let odd = false;
  const shimmer = l.shimmer ?? 0.08;
  for (let i = 0; i < n; i++) {
    phase += (f0[i] * periodScale) / SR;
    if (phase >= 1) {
      phase -= 1;
      periodScale = 1 + (r() - 0.5) * 2 * jitter;
      ampScale = 1 + (r() - 0.5) * 2 * shimmer;
      odd = !odd;
    }
    // Rosenberg pulse: open, close, then a closed phase
    const tp = 0.42, tn = 0.18;
    let g = 0;
    if (phase < tp) g = 0.5 * (1 - Math.cos((Math.PI * phase) / tp));
    else if (phase < tp + tn) g = Math.cos((Math.PI * (phase - tp)) / (2 * tn));
    const sub = odd ? 1 - rough[i] : 1 + rough[i] * 0.3;
    source[i] = (g - 0.3) * ampScale * sub + (r() * 2 - 1) * breath[i] * (0.3 + g);
  }
  // the radiated sound is the derivative of the flow: it brightens the pulse
  for (let i = n - 1; i > 0; i--) source[i] = source[i] - 0.97 * source[i - 1];

  const seq: [number, string][] = l.vowels?.length ? l.vowels : [[0, "a"]];
  const tract = l.tract ?? 1;
  const mix = new Float32Array(n);
  for (let f = 0; f < 5; f++) {
    const hz = new Float32Array(n);
    const q = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const t = i / Math.max(1, n - 1);
      let k = 0;
      while (k < seq.length - 1 && t > seq[k + 1][0]) k++;
      const a = VOWELS[seq[k][1]] ?? VOWELS.a;
      const b = VOWELS[seq[Math.min(k + 1, seq.length - 1)][1]] ?? a;
      const span = k < seq.length - 1 ? seq[k + 1][0] - seq[k][0] : 1;
      const u = k < seq.length - 1 ? Math.min(1, Math.max(0, (t - seq[k][0]) / Math.max(1e-4, span))) : 0;
      hz[i] = (a[f] + (b[f] - a[f]) * u) * tract;
      q[i] = hz[i] / (FORMANT_WIDTH[f] * Math.max(0.5, tract));
    }
    const band = svf(source, "bandpass", hz, q);
    for (let i = 0; i < n; i++) mix[i] += (band[i] * FORMANT_GAIN[f]) / Math.max(0.3, 1 / q[i]);
  }
  return { l: mix, r: mix };
}

// ------------------------------------------------------------------ a string
/** Karplus-Strong: a noise burst circulating in a tuned, slightly lossy delay line. */
function stringLayer(l: SoundLayer, n: number, seed: number): Stereo {
  const r = rng(seed);
  const out = new Float32Array(n);
  const f = signal(l.freq, n, 220, true);
  const size = Math.ceil(SR / 20) + 4;
  const line = new Float32Array(size);
  const period0 = SR / f[0];
  const bright = l.brightness ?? 0.5;
  const pluck = Math.max(0.02, Math.min(0.98, l.pluck ?? 0.2));
  let prev = 0;
  for (let i = 0; i < Math.min(size, Math.ceil(period0)); i++) {
    const v = r() * 2 - 1;
    prev = prev * (1 - bright) + v * bright;
    line[i] = prev;
  }
  // picking point: a comb on the excitation
  const pickAt = Math.round(period0 * pluck);
  for (let i = Math.ceil(period0) - 1; i >= pickAt; i--) line[i] -= line[i - pickAt];
  const decay = l.decay ?? 1.5;
  const loss = Math.pow(10, -3 / (decay * f[0]));
  let w = 0;
  let last = 0;
  for (let i = 0; i < n; i++) {
    const period = SR / f[i];
    const rp = w - period;
    const idx = rp < 0 ? rp + size : rp;
    const a = Math.floor(idx);
    const fr = idx - a;
    const v = line[a % size] * (1 - fr) + line[(a + 1) % size] * fr;
    out[i] = v;
    const filtered = (v * (1 - (1 - bright) * 0.5) + last * (1 - bright) * 0.5) * loss;
    last = v;
    line[w] = filtered;
    w = (w + 1) % size;
  }
  return { l: out, r: out };
}

// ------------------------------------------------------------------ friction
/** Creaks, scrapes, grinding: stick-slip pulses at an irregular rate, driving the object's modes. */
function frictionLayer(l: SoundLayer, n: number, seed: number): Stereo {
  const r = rng(seed);
  const rate = signal(l.rate, n, 60, true);
  const pressure = signal(l.pressure, n, 1);
  const x = new Float32Array(n);
  const irregular = l.irregular ?? 0.25;
  let next = 0;
  for (let i = 0; i < n; i++) {
    if (i >= next) {
      x[i] += pressure[i] * (0.6 + r() * 0.4);
      next = i + (SR / Math.max(1, rate[i])) * (1 + (r() - 0.5) * 2 * irregular);
    }
  }
  const scrape = l.scrape ?? 0;
  if (scrape > 0) for (let i = 0; i < n; i++) x[i] += (r() * 2 - 1) * pressure[i] * scrape * 0.05;
  const out = { l: new Float32Array(n), r: new Float32Array(n) };
  resonate(x, resolveModes(l, seed), l.spread ?? 0.2, r, out.l, out.r);
  return out;
}

// ------------------------------------------------------------------ oscillators
const blep = (t: number, dt: number) => {
  if (t < dt) {
    const x = t / dt;
    return x + x - x * x - 1;
  }
  if (t > 1 - dt) {
    const x = (t - 1) / dt;
    return x * x + x + x + 1;
  }
  return 0;
};

function oscInto(out: Float32Array, wave: string, f: Float32Array, cents: number, phase0: number, pw: number, vib: Float32Array | null, fm: Float32Array | null) {
  let p = phase0;
  const k = Math.pow(2, cents / 1200);
  for (let i = 0; i < out.length; i++) {
    let hz = f[i] * k;
    if (vib) hz *= Math.pow(2, vib[i] / 1200);
    if (fm) hz += fm[i];
    const dt = Math.abs(hz) / SR;
    p += hz / SR;
    p -= Math.floor(p);
    let v: number;
    switch (wave) {
      case "saw":
      case "sawtooth":
        v = 2 * p - 1 - blep(p, dt);
        break;
      case "square":
        v = (p < 0.5 ? 1 : -1) + blep(p, dt) - blep((p + 0.5) % 1, dt);
        break;
      case "pulse":
        v = (p < pw ? 1 : -1) + blep(p, dt) - blep((p + 1 - pw) % 1, dt);
        break;
      case "triangle":
        v = 4 * Math.abs(p - 0.5) - 1;
        break;
      default:
        v = Math.sin(2 * Math.PI * p);
    }
    out[i] += v;
  }
}

function oscLayer(l: SoundLayer, n: number, seed: number): Stereo {
  const r = rng(seed);
  const f = signal(l.freq, n, 440, true);
  let vib: Float32Array | null = null;
  if (l.vibrato?.depth) {
    vib = new Float32Array(n);
    const rate = (2 * Math.PI * l.vibrato.rate) / SR;
    for (let i = 0; i < n; i++) vib[i] = Math.sin(rate * i) * l.vibrato.depth;
  }
  let fm: Float32Array | null = null;
  if (l.type === "fm") {
    const ratio = l.fmRatio ?? 2;
    const index = signal(l.fmIndex, n, 200);
    fm = new Float32Array(n);
    let p = 0;
    for (let i = 0; i < n; i++) {
      p += (f[i] * ratio) / SR;
      fm[i] = Math.sin(2 * Math.PI * p) * index[i];
    }
  }
  const voices = Math.max(1, Math.min(8, l.voices ?? 1));
  const spread = l.spread ?? 12;
  const left = new Float32Array(n);
  const right = voices > 1 ? new Float32Array(n) : left;
  const one = new Float32Array(n);
  const wave = l.type === "fm" ? l.wave ?? "sine" : l.wave ?? "sine";
  for (let v = 0; v < voices; v++) {
    one.fill(0);
    const cents = voices > 1 ? ((v / (voices - 1)) * 2 - 1) * spread : 0;
    oscInto(one, wave, f, cents, voices > 1 ? r() : 0, l.pulseWidth ?? 0.3, vib, fm);
    const pan = voices > 1 ? (v / (voices - 1)) * 2 - 1 : 0;
    const gl = Math.sqrt(0.5 - pan * 0.45) / Math.sqrt(voices) * (voices > 1 ? 1.4 : 1);
    const gr = Math.sqrt(0.5 + pan * 0.45) / Math.sqrt(voices) * (voices > 1 ? 1.4 : 1);
    for (let i = 0; i < n; i++) {
      if (voices > 1) {
        left[i] += one[i] * gl;
        right[i] += one[i] * gr;
      } else left[i] = one[i];
    }
  }
  return { l: left, r: right };
}

function noiseLayer(l: SoundLayer, n: number, seed: number): Stereo {
  const r = rng(seed);
  const a = new Float32Array(n);
  noiseInto(a, l.noise ?? "white", r);
  if (!l.width) return { l: a, r: a };
  // decorrelated copies give a wide sound without a phasey stereo trick
  const b = new Float32Array(n);
  noiseInto(b, l.noise ?? "white", rng(seed + 7919));
  const w = Math.min(1, l.width);
  const left = new Float32Array(n), right = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    left[i] = a[i] * (1 - w * 0.5) + b[i] * w * 0.5;
    right[i] = b[i] * (1 - w * 0.5) + a[i] * w * 0.5;
  }
  return { l: left, r: right };
}

function clickLayer(l: SoundLayer, n: number, seed: number): Stereo {
  const r = rng(seed);
  const a = new Float32Array(n);
  const contact = Math.max(4, Math.round(((l.contact ?? 0.4) / 1000) * SR));
  noiseInto(a, l.noise ?? "white", r);
  // a pressure spike plus a burst of noise that dies in a few milliseconds
  const k = 6.91 / Math.max(8, n * 0.8);
  for (let i = 0; i < n; i++) {
    const spike = i < contact ? Math.sin((Math.PI * i) / contact) * 1.4 : 0;
    a[i] = a[i] * Math.exp(-k * i) + spike;
  }
  return { l: a, r: a };
}

// ------------------------------------------------------------------ layer effects
function shaper(x: Float32Array, drive: number, mode: string) {
  const k = 1 + drive * 24;
  const norm = mode === "tanh" ? Math.tanh(k) : 1;
  for (let i = 0; i < x.length; i++) {
    const v = x[i] * k;
    if (mode === "fold") {
      let f = v;
      for (let n = 0; n < 6 && Math.abs(f) > 1; n++) f = f > 0 ? 2 - f : -2 - f;
      x[i] = f;
    } else if (mode === "clip") x[i] = Math.max(-1, Math.min(1, v));
    else x[i] = Math.tanh(v) / norm;
  }
}

function crusher(x: Float32Array, bits: number, rate: number) {
  const step = Math.pow(2, Math.max(1, bits) - 1);
  const hold = Math.max(1, Math.round(SR / Math.max(100, rate)));
  let held = 0;
  for (let i = 0; i < x.length; i++) {
    if (i % hold === 0) held = Math.round(x[i] * step) / step;
    x[i] = held;
  }
}

function comb(x: Float32Array, ms: Float32Array, feedback: number, mix: number) {
  const size = SR;
  const line = new Float32Array(size);
  let w = 0;
  for (let i = 0; i < x.length; i++) {
    const d = Math.min(size - 2, (ms[i] / 1000) * SR);
    const rp = w - d;
    const idx = rp < 0 ? rp + size : rp;
    const a = Math.floor(idx);
    const fr = idx - a;
    const y = line[a % size] * (1 - fr) + line[(a + 1) % size] * fr;
    line[w] = x[i] + y * feedback;
    x[i] = x[i] * (1 - mix) + y * mix;
    w = (w + 1) % size;
  }
}

/** Renders one layer, placed at its start time, in a buffer the length of the sound. */
export function renderLayer(layer: SoundLayer, duration: number, totalSamples: number, seed: number): Stereo | null {
  const start = Math.max(0, Math.round((layer.start ?? 0) * SR));
  if (start >= totalSamples) return null;
  const n = Math.min(totalSamples - start, Math.max(8, Math.round((layer.length ?? duration - (layer.start ?? 0)) * SR)));
  let dry: Stereo;
  switch (layer.type) {
    case "modal": dry = modalLayer(layer, n, seed); break;
    case "grains": dry = grainsLayer(layer, n, seed); break;
    case "bubbles": dry = bubblesLayer(layer, n, seed); break;
    case "voice": dry = voiceLayer(layer, n, seed); break;
    case "string": dry = stringLayer(layer, n, seed); break;
    case "friction": dry = frictionLayer(layer, n, seed); break;
    case "noise": dry = noiseLayer(layer, n, seed); break;
    case "click": dry = clickLayer(layer, n, seed); break;
    default: dry = oscLayer(layer, n, seed);
  }

  const filters: FilterSpec[] = [...(layer.filters ?? []), ...(layer.filter ? [layer.filter] : [])];
  const channels: Float32Array[] = dry.l === dry.r ? [dry.l] : [dry.l, dry.r];
  for (let c = 0; c < channels.length; c++) {
    let x = channels[c];
    for (const f of filters) x = applyFilter(x, f);
    if (layer.ring?.mix) {
      const freq = signal(layer.ring.freq, n, 60, true);
      let p = 0;
      for (let i = 0; i < n; i++) {
        p += freq[i] / SR;
        x[i] = x[i] * (1 - layer.ring.mix) + x[i] * Math.sin(2 * Math.PI * p) * layer.ring.mix;
      }
    }
    if (layer.comb?.mix) comb(x, signal(layer.comb.time, n, 6), Math.min(0.95, layer.comb.feedback ?? 0.5), layer.comb.mix);
    if (layer.drive) shaper(x, layer.drive, layer.driveMode ?? "tanh");
    if (layer.crush) crusher(x, layer.crush.bits, layer.crush.rate);
    channels[c] = x;
  }
  const a = channels[0];
  const b = channels[1] ?? a;

  // sounds decaying by themselves keep their own decay: the envelope only shapes the rest
  const free = layer.type === "modal" || layer.type === "friction" || layer.type === "string" || layer.type === "grains" || layer.type === "bubbles";
  const env = free && layer.decay === undefined && layer.sustain === undefined && layer.attack === undefined ? null : envelope(n, layer.type === "string" ? { ...layer, decay: undefined, sustain: 1 } : layer);
  const gain = signal(layer.gain, n, 0.7);
  const pan = layer.pan !== undefined ? signal(layer.pan, n, 0) : null;
  const tremRate = layer.tremolo?.depth ? (2 * Math.PI * layer.tremolo.rate) / SR : 0;
  const tremDepth = layer.tremolo?.depth ?? 0;
  const tremJitter = layer.tremolo?.irregular ?? 0;
  const r = rng(seed + 31);
  let tremPhase = 0;
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);
  const tail = Math.min(n, Math.round(0.004 * SR));
  for (let i = 0; i < n; i++) {
    let g = gain[i] * (env ? env[i] : 1);
    if (i > n - tail) g *= (n - i) / tail;
    if (tremRate) {
      tremPhase += tremRate * (tremJitter ? 1 + (r() - 0.5) * 4 * tremJitter : 1);
      g *= 1 - tremDepth * 0.5 + (tremDepth * 0.5 * Math.sin(tremPhase));
    }
    const p = pan ? pan[i] : 0;
    const j = layer.reverse ? n - 1 - i : i;
    left[start + i] = a[j] * g * Math.sqrt(0.5 - p * 0.5) * Math.SQRT2;
    right[start + i] = b[j] * g * Math.sqrt(0.5 + p * 0.5) * Math.SQRT2;
  }
  if (layer.widen) {
    // a tiny delay between the ears, the cue the brain reads as width
    const d = Math.round((layer.widen / 1000) * SR);
    right.copyWithin(d, 0, totalSamples - d);
    right.fill(0, 0, d);
  }
  return { l: left, r: right };
}
