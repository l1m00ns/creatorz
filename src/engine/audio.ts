import type { SoundDef } from "../core/types";
import { SR, applyFilter, renderLayer, rng, svf, type Stereo } from "./synth";

/** Soundz: renders a definition to audio, plays it, and measures it for an agent that cannot hear. */

const SPEED_OF_SOUND = 343;

// ------------------------------------------------------------------ space
/**
 * An impulse response from a shoebox room: discrete early reflections, then a diffuse tail whose
 * lows, mids and highs each die at their own rate, as they do in a real room.
 */
function roomImpulse(def: NonNullable<SoundDef["reverb"]>, seed: number): { l: Float32Array; r: Float32Array } {
  const decay = Math.min(10, Math.max(0.05, def.decay));
  const size = Math.max(1, def.size ?? Math.cbrt(decay * 400));
  const damping = Math.max(0, Math.min(1, def.damping ?? 0.5));
  const predelay = Math.round((def.predelay ?? 0) * SR);
  const n = predelay + Math.round((decay * 1.1 + 0.05) * SR);
  const out = { l: new Float32Array(n), r: new Float32Array(n) };
  const r = rng(seed);

  // early reflections: first bounces off walls, floor and ceiling
  const early = def.early ?? 0.6;
  const w = size, h = size * 0.62, d = size * 1.38;
  const src = [w * 0.42, h * 0.5, d * 0.35];
  const lst = [w * 0.58, h * 0.46, d * 0.6];
  for (let ax = -2; ax <= 2; ax++)
    for (let ay = -1; ay <= 1; ay++)
      for (let az = -2; az <= 2; az++) {
        if (ax === 0 && ay === 0 && az === 0) continue;
        const ix = ax * w + (ax % 2 ? w - src[0] : src[0]);
        const iy = ay * h + (ay % 2 ? h - src[1] : src[1]);
        const iz = az * d + (az % 2 ? d - src[2] : src[2]);
        const dist = Math.hypot(ix - lst[0], iy - lst[1], iz - lst[2]);
        const at = predelay + Math.round((dist / SPEED_OF_SOUND) * SR);
        if (at >= n) continue;
        const bounces = Math.abs(ax) + Math.abs(ay) + Math.abs(az);
        const g = (early * Math.pow(1 - damping * 0.35, bounces)) / Math.max(1, dist);
        const side = (ix - lst[0]) / Math.max(1, dist);
        out.l[at] += g * Math.sqrt(0.5 - side * 0.45);
        out.r[at] += g * Math.sqrt(0.5 + side * 0.45);
      }

  // diffuse tail
  const tailStart = predelay + Math.round((size / SPEED_OF_SOUND) * SR * 2);
  const rtLow = decay * (1 + damping * 0.25);
  const rtMid = decay;
  const rtHigh = decay * (1 - damping * 0.82);
  const klow = 6.91 / (rtLow * SR), kmid = 6.91 / (rtMid * SR), khigh = 6.91 / (Math.max(0.03, rtHigh) * SR);
  for (const ch of [out.l, out.r]) {
    let lp = 0, lp2 = 0;
    const al = 1 - Math.exp((-2 * Math.PI * 300) / SR);
    const ah = 1 - Math.exp((-2 * Math.PI * 3000) / SR);
    const gain = 0.32 * Math.sqrt(1 / Math.max(0.1, decay));
    for (let i = tailStart; i < n; i++) {
      const v = r() * 2 - 1;
      lp += al * (v - lp);
      lp2 += ah * (v - lp2);
      const low = lp, mid = lp2 - lp, high = v - lp2;
      const t = i - tailStart;
      const build = Math.min(1, t / (0.018 * SR));
      ch[i] += (low * 1.6 * Math.exp(-klow * t) + mid * Math.exp(-kmid * t) + high * 0.55 * Math.exp(-khigh * t)) * gain * build;
    }
  }
  return out;
}

async function convolve(dry: Stereo, ir: { l: Float32Array; r: Float32Array }): Promise<Stereo> {
  const length = dry.l.length + ir.l.length;
  const ctx = new OfflineAudioContext(2, length, SR);
  const src = ctx.createBufferSource();
  const inBuf = ctx.createBuffer(2, dry.l.length, SR);
  inBuf.copyToChannel(dry.l as Float32Array<ArrayBuffer>, 0);
  inBuf.copyToChannel(dry.r as Float32Array<ArrayBuffer>, 1);
  src.buffer = inBuf;
  const conv = ctx.createConvolver();
  conv.normalize = false;
  const irBuf = ctx.createBuffer(2, ir.l.length, SR);
  irBuf.copyToChannel(ir.l as Float32Array<ArrayBuffer>, 0);
  irBuf.copyToChannel(ir.r as Float32Array<ArrayBuffer>, 1);
  conv.buffer = irBuf;
  src.connect(conv).connect(ctx.destination);
  src.start();
  const out = await ctx.startRendering();
  return { l: out.getChannelData(0), r: out.getChannelData(1) };
}

// ------------------------------------------------------------------ master
function delayLine(x: Stereo, time: number, feedback: number, mix: number, tone = 3500) {
  const d = Math.max(1, Math.round(time * SR));
  const fb = Math.min(0.92, feedback);
  const n = x.l.length;
  const a = 1 - Math.exp((-2 * Math.PI * tone) / SR);
  for (const ch of [x.l, x.r]) {
    const line = new Float32Array(d);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const y = line[i % d];
      lp += a * (y - lp);
      line[i % d] = ch[i] + lp * fb;
      ch[i] += lp * mix;
    }
  }
}

/** Soft compression, slow enough to leave the transient alone. */
function compressor(x: Stereo, thresholdDb: number, ratio: number, attack: number, release: number) {
  const th = Math.pow(10, thresholdDb / 20);
  const atk = Math.exp(-1 / (attack * SR));
  const rel = Math.exp(-1 / (release * SR));
  let env = 0;
  for (let i = 0; i < x.l.length; i++) {
    const a = Math.max(Math.abs(x.l[i]), Math.abs(x.r[i]));
    env = a > env ? atk * env + (1 - atk) * a : rel * env + (1 - rel) * a;
    if (env > th) {
      const g = Math.pow(env / th, 1 / ratio - 1);
      x.l[i] *= g;
      x.r[i] *= g;
    }
  }
}

/** Removes any offset: a DC offset costs headroom and clicks at the end. */
function dcBlock(x: Float32Array) {
  let px = 0, py = 0;
  for (let i = 0; i < x.length; i++) {
    const y = x[i] - px + 0.9985 * py;
    px = x[i];
    py = y;
    x[i] = y;
  }
}

/**
 * A source passing the listener: delay from the distance gives the Doppler shift, level falls with
 * distance, air takes the highs, and the sound crosses the stereo field.
 */
function applyPass(x: Stereo, p: NonNullable<SoundDef["pass"]>) {
  const n = x.l.length;
  const speed = p.speed;
  const closest = Math.max(0.2, p.closest ?? 3);
  const at = p.at ?? (n / SR) * 0.5;
  const outL = new Float32Array(n), outR = new Float32Array(n);
  let lpL = 0, lpR = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const along = speed * (t - at);
    const dist = Math.hypot(along, closest);
    const delay = (dist / SPEED_OF_SOUND) * SR;
    const read = i - delay + (closest / SPEED_OF_SOUND) * SR;
    if (read < 0 || read >= n - 1) continue;
    const a = Math.floor(read);
    const f = read - a;
    const level = closest / dist;
    const pan = (along / dist) * (p.direction ?? 1);
    const vl = x.l[a] * (1 - f) + x.l[a + 1] * f;
    const vr = x.r[a] * (1 - f) + x.r[a + 1] * f;
    const cutoff = 20000 / (1 + dist / 18);
    const c = 1 - Math.exp((-2 * Math.PI * cutoff) / SR);
    lpL += c * (vl - lpL);
    lpR += c * (vr - lpR);
    outL[i] = lpL * level * Math.sqrt(0.5 - pan * 0.5) * Math.SQRT2;
    outR[i] = lpR * level * Math.sqrt(0.5 + pan * 0.5) * Math.SQRT2;
  }
  x.l = outL;
  x.r = outR;
}

function tailLength(def: SoundDef) {
  let t = 0.02;
  if (def.reverb?.mix) t += Math.min(10, def.reverb.decay) * 1.05 + (def.reverb.predelay ?? 0);
  if (def.delay?.mix) t += Math.min(4, (def.delay.time * Math.log(0.01)) / Math.log(Math.max(0.05, def.delay.feedback)));
  return t;
}

const cache = new Map<string, AudioBuffer>();

/** Renders a sound: layers, master tone, space, then the level is set exactly. */
export async function renderSound(def: SoundDef): Promise<AudioBuffer> {
  // A sound imported from an audio pack carries its real samples: play them verbatim.
  if (def.packAudio?.base64) {
    const b64 = def.packAudio.base64;
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const srcCtx = new OfflineAudioContext(Math.min(2, Math.max(1, 2)), 1, 44100);
    let decoded: AudioBuffer;
    try {
      decoded = await srcCtx.decodeAudioData(bytes.buffer.slice(0) as ArrayBuffer);
    } catch {
      decoded = await audioContext().decodeAudioData(bytes.buffer.slice(0) as ArrayBuffer);
    }
    const ctx = new OfflineAudioContext(2, Math.max(1, Math.round(decoded.duration * SR)), SR);
    const src = ctx.createBufferSource();
    src.buffer = decoded;
    const g = ctx.createGain();
    g.gain.value = 1;
    src.connect(g).connect(ctx.destination);
    src.start();
    return ctx.startRendering();
  }
  const key = JSON.stringify({ ...def, id: 0, name: 0 });
  const hit = cache.get(key);
  if (hit) return hit;
  const body = Math.max(0.02, def.duration);
  const total = Math.ceil(body * SR);
  const mix: Stereo = { l: new Float32Array(total), r: new Float32Array(total) };
  const seed = def.seed ?? 1;
  for (let i = 0; i < def.layers.length; i++) {
    const out = renderLayer(def.layers[i], body, total, seed * 1009 + i * 131);
    if (out) {
      for (let k = 0; k < total; k++) {
        mix.l[k] += out.l[k];
        mix.r[k] += out.r[k];
      }
    }
    // large sounds should not freeze the interface
    await new Promise((r) => setTimeout(r));
  }

  // master tone
  const tone: { type: "highpass" | "lowpass"; cutoff: number; q: number }[] = [];
  if (def.lowcut) tone.push({ type: "highpass", cutoff: def.lowcut, q: 0.707 });
  if (def.highcut) tone.push({ type: "lowpass", cutoff: def.highcut, q: 0.707 });
  for (const f of [...tone, ...(def.eq ?? [])]) {
    mix.l = applyFilter(mix.l, f);
    mix.r = applyFilter(mix.r, f);
  }
  if (def.compress) compressor(mix, def.compress.threshold, def.compress.ratio, def.compress.attack ?? 0.012, def.compress.release ?? 0.12);

  // space: the dry sound continues for as long as the tail needs
  const tail = Math.ceil(tailLength(def) * SR);
  const full: Stereo = { l: new Float32Array(total + tail), r: new Float32Array(total + tail) };
  full.l.set(mix.l);
  full.r.set(mix.r);
  if (def.delay?.mix) delayLine(full, Math.min(2, def.delay.time), def.delay.feedback, def.delay.mix, def.delay.tone);
  if (def.reverb?.mix) {
    const wet = await convolve(full, roomImpulse(def.reverb, seed + 991));
    const k = def.reverb.mix;
    const dryK = def.reverb.dry ?? 1 - k * 0.35;
    for (let i = 0; i < full.l.length; i++) {
      full.l[i] = full.l[i] * dryK + wet.l[i] * k;
      full.r[i] = full.r[i] * dryK + wet.r[i] * k;
    }
  }
  if (def.pass) applyPass(full, def.pass);
  if (def.distance) {
    // air absorbs highs over distance
    const n = full.l.length;
    const cutoff = new Float32Array(n).fill(20000 / (1 + def.distance / 25));
    const q = new Float32Array(n).fill(0.707);
    full.l = svf(full.l, "lowpass", cutoff, q);
    full.r = svf(full.r, "lowpass", cutoff, q);
  }
  dcBlock(full.l);
  dcBlock(full.r);
  if (def.width !== undefined) {
    for (let i = 0; i < full.l.length; i++) {
      const m = (full.l[i] + full.r[i]) * 0.5;
      const s = (full.l[i] - full.r[i]) * 0.5 * def.width;
      full.l[i] = m + s;
      full.r[i] = m - s;
    }
  }
  const out = finish(full, def.peak ?? -1);
  cache.set(key, out);
  if (cache.size > 64) cache.delete(cache.keys().next().value as string);
  return out;
}

/** Normalize, trim the silent tail, fade the very end. */
function finish(x: Stereo, peakDb: number) {
  const n = x.l.length;
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(x.l[i]), Math.abs(x.r[i]));
  const floor = peak * 0.0004;
  let last = 0;
  for (let i = n - 1; i >= 0; i--) {
    if (Math.abs(x.l[i]) > floor || Math.abs(x.r[i]) > floor) {
      last = i;
      break;
    }
  }
  const len = Math.max(64, Math.min(n, last + 1 + Math.floor(SR * 0.02)));
  const gain = peak > 0 ? Math.pow(10, peakDb / 20) / peak : 1;
  const out = new AudioBuffer({ numberOfChannels: 2, length: len, sampleRate: SR });
  const fade = Math.min(len, Math.floor(SR * 0.012));
  for (let ch = 0; ch < 2; ch++) {
    const src = ch ? x.r : x.l;
    const dst = out.getChannelData(ch);
    for (let i = 0; i < len; i++) dst[i] = src[i] * gain * (i > len - fade ? (len - i) / fade : 1);
  }
  return out;
}

// ------------------------------------------------------------------ playback
let live: AudioContext | null = null;
const playing = new Set<AudioBufferSourceNode>();

export function audioContext() {
  live ??= new AudioContext({ latencyHint: "interactive" });
  if (live.state === "suspended") void live.resume();
  return live;
}

export async function playSound(def: SoundDef, opts: { volume?: number; pitch?: number; onEnded?: () => void } = {}) {
  const buffer = await renderSound(def);
  const ctx = audioContext();
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.playbackRate.value = opts.pitch ?? 1;
  const g = ctx.createGain();
  g.gain.value = opts.volume ?? 1;
  src.connect(g).connect(ctx.destination);
  src.onended = () => {
    playing.delete(src);
    opts.onEnded?.();
  };
  playing.add(src);
  src.start();
  return src;
}

export function stopAllSounds() {
  for (const s of playing) {
    try {
      s.stop();
    } catch {
      /* already stopped */
    }
  }
  playing.clear();
}

// ------------------------------------------------------------------ analysis
function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ur = re[i + k], ui = im[i + k];
        const vr = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci;
        const vi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k] = ur + vr;
        im[i + k] = ui + vi;
        re[i + k + len / 2] = ur - vr;
        im[i + k + len / 2] = ui - vi;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
}

const FFT_SIZE = 4096;

function mono(buffer: AudioBuffer) {
  const l = buffer.getChannelData(0);
  const r = buffer.getChannelData(1);
  const m = new Float32Array(buffer.length);
  for (let i = 0; i < m.length; i++) m[i] = (l[i] + r[i]) / 2;
  return m;
}

function spectrumAt(m: Float32Array, center: number, size = FFT_SIZE) {
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  const start = center - size / 2;
  for (let i = 0; i < size; i++) {
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1));
    re[i] = (m[start + i] ?? 0) * w;
  }
  fft(re, im);
  const mag = new Float32Array(size / 2);
  for (let i = 0; i < mag.length; i++) mag[i] = Math.hypot(re[i], im[i]);
  return mag;
}

const db = (a: number) => 20 * Math.log10(Math.max(a, 1e-7));
const fix = (n: number, d = 1) => +n.toFixed(d);

const BANDS: [string, number, number][] = [
  ["sub", 20, 60],
  ["bass", 60, 250],
  ["lowmid", 250, 800],
  ["mid", 800, 2500],
  ["high", 2500, 6000],
  ["presence", 6000, 12000],
  ["air", 12000, 22050],
];

export interface SoundMoment {
  at: number;
  levelDb: number;
  centroid: number;
  /** 0 pure tone, 1 white noise */
  noisiness: number;
  /** Fundamental in Hz, when the moment is clearly pitched */
  pitch: number | null;
}

export interface SoundStats {
  length: number;
  peakDb: number;
  rmsDb: number;
  /** Approximate integrated loudness */
  lufs: number;
  crestDb: number;
  /** Silence before the sound starts */
  onset: number;
  /** Time from onset to the 90% point of the energy rise */
  attackMs: number;
  loudestAt: number;
  /** Seconds to fall 20 and 60 dB below the loudest moment */
  t20: number;
  t60: number;
  /** How long each band stays within 30 dB of its own peak, seconds */
  bandDecay: Record<string, number>;
  /** Energy share per band, % */
  bands: Record<string, number>;
  /** Strongest partials early in the sound: Hz and level relative to the strongest */
  partials: [number, number][];
  /** Deviation of partials from a harmonic series. 0 is harmonic (voice, string), high is metallic or noisy */
  inharmonicity: number;
  moments: SoundMoment[];
  /** Left/right correlation: 1 is mono, 0 is wide, below 0 is out of phase */
  stereoCorrelation: number;
  dcOffset: number;
  clippedSamples: number;
}

function estimatePitch(m: Float32Array, center: number): number | null {
  const size = 4096;
  const start = Math.max(0, center - size / 2);
  const w = m.subarray(start, start + size);
  if (w.length < size / 2) return null;
  let energy = 0;
  for (let i = 0; i < w.length; i++) energy += w[i] * w[i];
  if (energy < 1e-6) return null;
  let best = 0, at = 0;
  const lo = Math.floor(SR / 1800), hi = Math.min(Math.floor(SR / 30), w.length - 2);
  let prev = 0, rising = false;
  for (let lag = lo; lag < hi; lag++) {
    let c = 0, e2 = 0;
    for (let i = 0; i + lag < w.length; i += 2) {
      c += w[i] * w[i + lag];
      e2 += w[i + lag] * w[i + lag];
    }
    const v = c / Math.sqrt(Math.max(1e-9, (energy / 2) * e2));
    if (v > prev) rising = true;
    else if (rising && prev > best) {
      best = prev;
      at = lag - 1;
      rising = false;
    }
    prev = v;
  }
  return best > 0.55 && at ? SR / at : null;
}

export function analyzeSound(buffer: AudioBuffer): SoundStats {
  const m = mono(buffer);
  const n = m.length;
  const l = buffer.getChannelData(0), r = buffer.getChannelData(1);
  // `peak` (mono) finds the loudest moment; `samplePeak` is what a meter shows on either channel
  let peak = 0, samplePeak = 0, at = 0, sum = 0, dc = 0, clip = 0, ll = 0, rr = 0, lr = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.abs(m[i]);
    samplePeak = Math.max(samplePeak, Math.abs(l[i]), Math.abs(r[i]));
    sum += m[i] * m[i];
    dc += m[i];
    if (a > peak) {
      peak = a;
      at = i;
    }
    if (Math.abs(l[i]) > 0.999 || Math.abs(r[i]) > 0.999) clip++;
    ll += l[i] * l[i];
    rr += r[i] * r[i];
    lr += l[i] * r[i];
  }
  const hop = 64;
  const frames = Math.max(1, Math.floor(n / hop));
  const rms = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    let e = 0;
    const stop = Math.min(n, (f + 1) * hop);
    for (let i = f * hop; i < stop; i++) e += m[i] * m[i];
    rms[f] = Math.sqrt(e / hop);
  }
  let top = 0, topAt = 0;
  for (let f = 0; f < frames; f++)
    if (rms[f] > top) {
      top = rms[f];
      topAt = f;
    }
  let onsetF = 0;
  for (let f = 0; f < frames; f++)
    if (rms[f] > top * 0.03) {
      onsetF = f;
      break;
    }
  let attackF = onsetF;
  for (let f = onsetF; f < frames; f++)
    if (rms[f] >= top * 0.9) {
      attackF = f;
      break;
    }
  const fall = (dbDown: number) => {
    const th = top * Math.pow(10, -dbDown / 20);
    for (let f = frames - 1; f > topAt; f--) if (rms[f] > th) return ((f - topAt) * hop) / SR;
    return 0;
  };

  // loudness: the ear cares little for the deep lows, so they are filtered out first
  let kw = 0;
  {
    let ic1 = 0, ic2 = 0;
    const g = Math.tan((Math.PI * 60) / SR), k = 2;
    const a1 = 1 / (1 + g * (g + k)), a2 = g * a1, a3 = g * a2;
    for (let i = 0; i < n; i++) {
      const v3 = m[i] - ic2;
      const v1 = a1 * ic1 + a2 * v3;
      const v2 = ic2 + a2 * ic1 + a3 * v3;
      ic1 = 2 * v1 - ic1;
      ic2 = 2 * v2 - ic2;
      const y = m[i] - k * v1 - v2;
      kw += y * y;
    }
  }
  const lufs = -0.691 + 10 * Math.log10(Math.max(1e-9, kw / n));

  // spectrum over time
  const steps = Math.min(16, Math.max(4, Math.floor(n / (FFT_SIZE / 2))));
  const hz = SR / FFT_SIZE;
  const energy: Record<string, number> = {};
  const curves: Record<string, number[]> = {};
  for (const b of BANDS) {
    energy[b[0]] = 0;
    curves[b[0]] = [];
  }
  const moments: SoundMoment[] = [];
  for (let s = 0; s < steps; s++) {
    const c = Math.floor(((s + 0.5) / steps) * n);
    const mag = spectrumAt(m, c);
    let num = 0, den = 0, logSum = 0, count = 0, arith = 0;
    const local: Record<string, number> = {};
    for (const b of BANDS) local[b[0]] = 0;
    for (let i = 1; i < mag.length; i++) {
      const f = i * hz;
      const e = mag[i] * mag[i];
      num += f * mag[i];
      den += mag[i];
      if (f < 16000) {
        logSum += Math.log(mag[i] + 1e-9);
        arith += mag[i];
        count++;
      }
      const band = BANDS.find((x) => f < x[2]);
      if (band) local[band[0]] += e;
    }
    const flat = Math.exp(logSum / Math.max(1, count)) / Math.max(1e-9, arith / Math.max(1, count));
    for (const b of BANDS) {
      energy[b[0]] += local[b[0]];
      curves[b[0]].push(local[b[0]]);
    }
    let e = 0;
    const w = Math.min(2048, n);
    for (let i = Math.max(0, c - w / 2); i < Math.min(n, c + w / 2); i++) e += m[i] * m[i];
    if (moments.length < 8 || s % 2 === 0) {
      const pitch = flat < 0.35 ? estimatePitch(m, c) : null;
      moments.push({ at: fix(c / SR, 3), levelDb: fix(db(Math.sqrt(e / w))), centroid: Math.round(den ? num / den : 0), noisiness: fix(Math.min(1, flat), 2), pitch: pitch ? Math.round(pitch) : null });
    }
  }
  const totalE = Object.values(energy).reduce((a, b) => a + b, 0) || 1;
  const bands: Record<string, number> = {};
  const bandDecay: Record<string, number> = {};
  const stepSec = n / steps / SR;
  for (const b of BANDS) {
    bands[b[0]] = Math.round((energy[b[0]] / totalE) * 100);
    const c = curves[b[0]];
    const maxV = Math.max(...c);
    const iMax = c.indexOf(maxV);
    let last = iMax;
    for (let i = iMax; i < c.length; i++) if (c[i] > maxV * 0.001) last = i;
    bandDecay[b[0]] = fix((last - iMax + 1) * stepSec, 2);
  }

  // partials, from a window just after the attack
  const mag = spectrumAt(m, Math.min(n - 1, attackF * hop + FFT_SIZE / 2));
  const peaks: [number, number][] = [];
  for (let i = 2; i < mag.length - 2; i++) {
    if (i * hz > 16000) break;
    if (mag[i] > mag[i - 1] && mag[i] > mag[i + 1] && mag[i] > mag[i - 2] && mag[i] > mag[i + 2]) {
      const a = Math.log(mag[i - 1] + 1e-9), b = Math.log(mag[i] + 1e-9), c = Math.log(mag[i + 1] + 1e-9);
      const off = (0.5 * (a - c)) / (a - 2 * b + c);
      peaks.push([(i + off) * hz, mag[i]]);
    }
  }
  peaks.sort((a, b) => b[1] - a[1]);
  const maxMag = peaks[0]?.[1] || 1;
  const strong = peaks.slice(0, 10).filter((p) => p[1] > maxMag * 0.03);
  const partials: [number, number][] = strong.map(([f, a]) => [Math.round(f), fix(db(a / maxMag))]);
  const f1 = strong.length ? Math.min(...strong.map((p) => p[0])) : 0;
  const inharm = strong.length > 2 && f1 > 0 ? strong.reduce((acc, p) => acc + Math.abs(p[0] / f1 - Math.round(p[0] / f1)), 0) / strong.length : 0;

  return {
    length: fix(n / SR, 3),
    peakDb: fix(db(samplePeak)),
    rmsDb: fix(db(Math.sqrt(sum / n))),
    lufs: fix(lufs),
    crestDb: fix(db(peak) - db(Math.sqrt(sum / n))),
    onset: fix((onsetF * hop) / SR, 3),
    attackMs: fix(((attackF - onsetF) * hop * 1000) / SR, 1),
    loudestAt: fix(at / SR, 3),
    t20: fix(fall(20), 3),
    t60: fix(fall(60), 3),
    bandDecay,
    bands,
    partials,
    inharmonicity: fix(inharm, 3),
    moments,
    stereoCorrelation: fix(lr / Math.max(1e-9, Math.sqrt(ll * rr)), 2),
    dcOffset: fix(dc / n, 4),
    clippedSamples: clip,
  };
}

const LOW_F = 30;
const HIGH_F = 18000;

/** Waveform, level in dB, then a log-frequency spectrogram. */
export function drawSound(canvas: HTMLCanvasElement, buffer: AudioBuffer, opts: { width: number; height: number; labels?: boolean; background?: string }) {
  const { width: W, height: H } = opts;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = opts.background ?? "#0d0d10";
  ctx.fillRect(0, 0, W, H);
  const m = mono(buffer);
  const waveH = Math.round(H * 0.24);
  const levelH = opts.labels ? Math.round(H * 0.14) : 0;
  const specTop = waveH + levelH + (levelH ? 2 : 1);
  const specH = H - specTop;
  const per = m.length / W;

  ctx.fillStyle = "#d8dbe2";
  const mid = waveH / 2;
  for (let x = 0; x < W; x++) {
    let lo = 0, hi = 0;
    const a = Math.floor(x * per), b = Math.min(m.length, Math.floor((x + 1) * per));
    for (let i = a; i < b; i++) {
      if (m[i] < lo) lo = m[i];
      if (m[i] > hi) hi = m[i];
    }
    ctx.fillRect(x, mid - hi * mid, 1, Math.max(1, (hi - lo) * mid));
  }
  ctx.fillStyle = "#26262c";
  ctx.fillRect(0, waveH, W, 1);

  if (levelH) {
    // level in dB, which shows the shape of a decay far better than a waveform
    const top = waveH + 1;
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    for (const d of [-20, -40, -60]) ctx.fillRect(0, top + (-d / 72) * levelH, W, 1);
    ctx.strokeStyle = "#ff8a57";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x < W; x++) {
      const a = Math.floor(x * per), b = Math.min(m.length, Math.floor((x + 1) * per));
      let e = 0;
      for (let i = a; i < b; i++) e += m[i] * m[i];
      const d = Math.max(-72, db(Math.sqrt(e / Math.max(1, b - a))));
      const y = top + (-d / 72) * levelH;
      if (x) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ctx.font = "10px ui-monospace, monospace";
    for (const d of [-20, -40, -60]) ctx.fillText(`${d}`, 4, top + (-d / 72) * levelH - 2);
  }

  const img = ctx.createImageData(W, specH);
  const sr = buffer.sampleRate;
  const logRange = Math.log(HIGH_F / LOW_F);
  const size = 2048;
  const bins = Array.from({ length: specH }, (_, y) => {
    const f = LOW_F * Math.exp(((specH - 1 - y) / (specH - 1)) * logRange);
    return Math.min(size / 2 - 1, Math.max(1, Math.round((f * size) / sr)));
  });
  for (let x = 0; x < W; x++) {
    const mag = spectrumAt(m, Math.floor((x / W) * m.length), size);
    for (let y = 0; y < specH; y++) {
      const d = 20 * Math.log10(mag[bins[y]] / (size / 4) + 1e-7);
      const v = Math.max(0, Math.min(1, (d + 92) / 82));
      const i = (y * W + x) * 4;
      // black through deep red and ember to white
      img.data[i] = Math.min(255, v * v * 90 + v * 330);
      img.data[i + 1] = Math.min(255, Math.max(0, (v - 0.3) * 330));
      img.data[i + 2] = Math.min(255, 16 * (1 - v) + Math.max(0, (v - 0.72) * 720));
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, specTop);

  if (opts.labels) {
    ctx.font = "11px ui-monospace, monospace";
    for (const f of [100, 1000, 10000]) {
      const y = specTop + (1 - Math.log(f / LOW_F) / logRange) * specH;
      ctx.fillStyle = "rgba(255,255,255,0.14)";
      ctx.fillRect(0, y, W, 1);
      ctx.fillStyle = "rgba(255,255,255,0.8)";
      ctx.fillText(f >= 1000 ? `${f / 1000}k` : `${f}`, 4, y - 3);
    }
    const dur = m.length / sr;
    const step = dur > 6 ? 1 : dur > 2.5 ? 0.5 : dur > 1 ? 0.25 : dur > 0.4 ? 0.1 : 0.05;
    for (let t = step; t < dur; t += step) {
      const x = (t / dur) * W;
      ctx.fillStyle = "rgba(255,255,255,0.09)";
      ctx.fillRect(x, 0, 1, H);
      ctx.fillStyle = "rgba(255,255,255,0.75)";
      ctx.fillText(`${+t.toFixed(2)}s`, x + 3, 12);
    }
  }
}

/** Compact peaks, for a small preview. */
export function soundPeaks(buffer: AudioBuffer, count: number) {
  const m = mono(buffer);
  const out = new Float32Array(count);
  const per = m.length / count;
  for (let i = 0; i < count; i++) {
    let p = 0;
    const end = Math.min(m.length, Math.floor((i + 1) * per));
    for (let k = Math.floor(i * per); k < end; k++) p = Math.max(p, Math.abs(m[k]));
    out[i] = p;
  }
  return out;
}

export function encodeWav(buffer: AudioBuffer): Uint8Array {
  const ch = buffer.numberOfChannels;
  const n = buffer.length;
  const data = new ArrayBuffer(44 + n * ch * 2);
  const v = new DataView(data);
  const text = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  text(0, "RIFF");
  v.setUint32(4, 36 + n * ch * 2, true);
  text(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, ch, true);
  v.setUint32(24, buffer.sampleRate, true);
  v.setUint32(28, buffer.sampleRate * ch * 2, true);
  v.setUint16(32, ch * 2, true);
  v.setUint16(34, 16, true);
  text(36, "data");
  v.setUint32(40, n * ch * 2, true);
  const chans = Array.from({ length: ch }, (_, c) => buffer.getChannelData(c));
  let o = 44;
  for (let i = 0; i < n; i++)
    for (let c = 0; c < ch; c++) {
      const s = Math.max(-1, Math.min(1, chans[c][i]));
      v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      o += 2;
    }
  return new Uint8Array(data);
}
