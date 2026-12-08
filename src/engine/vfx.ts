import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Curve, DecalLayer, EffectDef, Keyframe, MeshFxLayer, MeshShape, ParticleLayer, ShellLayer, ShapeKind, Sprite, TrailLayer, Vec3, VfxPattern, VfxSurface } from "../core/types";
import { ease, evalTrack, makeKey } from "../core/anim";
import { normalizeShape } from "../core/mesh";
import { shapeMesh } from "./shapes";

/**
 * Visualz runtime. Everything is a pure function of time: particles are computed in the vertex shader
 * from their spawn data, so scrubbing, looping and offline rendering all give the same picture.
 */

export const SPRITES: Sprite[] = ["soft", "spark", "ember", "smoke", "fire", "dust", "wisp", "star", "ring", "flare", "square", "shard", "rock", "droplet", "bubble", "lightning", "plasma"];
const SPRITE_INDEX: Record<Sprite, number> = Object.fromEntries(SPRITES.map((s, i) => [s, i])) as Record<Sprite, number>;

const MAX_PER_LAYER = 8000;
const RAMP_SIZE = 64;

function random(seed: number) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function evalCurve(c: Curve | undefined, t: number, fallback: number): number {
  if (c === undefined) return fallback;
  if (typeof c === "number") return c;
  if (!c.length) return fallback;
  if (t <= c[0][0]) return c[0][1];
  for (let i = 1; i < c.length; i++) {
    if (t <= c[i][0]) {
      const a = c[i - 1], b = c[i];
      return a[1] + (b[1] - a[1]) * ((t - a[0]) / Math.max(1e-6, b[0] - a[0]));
    }
  }
  return c[c.length - 1][1];
}

const tmpA = new THREE.Color();
const tmpB = new THREE.Color();

export function evalColor(ramp: [number, string][] | undefined, t: number, out = new THREE.Color()) {
  if (!ramp?.length) return out.set("#ffffff");
  if (t <= ramp[0][0]) return out.set(ramp[0][1]);
  for (let i = 1; i < ramp.length; i++) {
    if (t <= ramp[i][0]) {
      tmpA.set(ramp[i - 1][1]);
      tmpB.set(ramp[i][1]);
      return out.copy(tmpA).lerp(tmpB, (t - ramp[i - 1][0]) / Math.max(1e-6, ramp[i][0] - ramp[i - 1][0]));
    }
  }
  return out.set(ramp[ramp.length - 1][1]);
}

/** Color (rgb) and opacity (a) over life, sampled by the shaders. Second row: size over life. */
function rampTexture(l: { color?: [number, string][]; opacity?: Curve; size?: Curve }) {
  const data = new Uint16Array(RAMP_SIZE * 2 * 4);
  const half = THREE.DataUtils.toHalfFloat;
  const c = new THREE.Color();
  for (let i = 0; i < RAMP_SIZE; i++) {
    const t = i / (RAMP_SIZE - 1);
    evalColor(l.color, t, c);
    data.set([half(c.r), half(c.g), half(c.b), half(evalCurve(l.opacity, t, 1 - t * t))], i * 4);
    data.set([half(evalCurve(l.size, t, 1)), 0, 0, half(1)], (RAMP_SIZE + i) * 4);
  }
  const tex = new THREE.DataTexture(data, RAMP_SIZE, 2, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

const NOISE = /* glsl */ `
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + vec2(17.0, 9.0); a *= 0.5; }
  return v / 0.9375;
}
// a cloud that folds into itself as it evolves
float billow(vec2 p, float t, float seed) {
  vec2 q = p + seed * 37.0;
  vec2 warp = vec2(fbm(q + vec2(t * 0.6, 0.0)), fbm(q + vec2(5.2, 1.3 - t * 0.6)));
  return fbm(q + warp * 1.35 + vec2(0.0, -t));
}
// distance to the nearest cell border
float cells(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  float d1 = 8.0, d2 = 8.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y));
    vec2 o = vec2(hash(i + g), hash(i + g + 7.3));
    float d = length(g + o - f);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
  }
  return d2 - d1;
}
`;

const PARTICLE_VERT = /* glsl */ `
attribute vec4 aSpawn;   // time, life, seed, spin speed
attribute vec3 aOrigin;
attribute vec3 aVelocity;
attribute float aHit;
uniform float uTime;
uniform float uLoop;
uniform float uGravity;
uniform float uDrag;
uniform float uTurbulence;
uniform float uStretch;
uniform float uScale;
uniform float uSizeVar;
uniform float uBounce;
uniform float uFriction;
uniform float uUpright;
uniform sampler2D uRamp;
varying vec2 vUv;
varying vec4 vColor;
varying float vSeed;
varying float vAge;
varying float vHeight;
varying float vRadius;

vec3 curl(vec3 p, float t) {
  return vec3(
    sin(p.y * 0.9 + t * 1.3) + cos(p.z * 1.1 - t * 0.7),
    sin(p.z * 0.8 + t * 1.1) + cos(p.x * 1.2 + t * 0.9),
    sin(p.x * 1.0 - t * 0.8) + cos(p.y * 0.7 + t * 1.2)
  );
}

// Linear air drag slows the launch and gravity alike, so things settle at a terminal speed:
// smoke rises steadily instead of shooting up, sparks drift down.
vec3 motion(vec3 o, vec3 v, float age) {
  if (uDrag > 0.001) {
    float d = (1.0 - exp(-uDrag * age)) / uDrag;
    return o + v * d + vec3(0.0, -uGravity * (age - d) / uDrag, 0.0);
  }
  return o + v * age + vec3(0.0, -0.5 * uGravity * age * age, 0.0);
}

vec3 place(float age, float seed) {
  vec3 p;
  if (aHit > 0.0 && age > aHit) {
    vec3 h = motion(aOrigin, aVelocity, aHit);
    h.y = 0.0;
    float k = uDrag > 0.001 ? exp(-uDrag * aHit) : 1.0;
    float fallSpeed = uDrag > 0.001 ? uGravity * (1.0 - k) / uDrag : uGravity * aHit;
    vec3 vh = aVelocity * k + vec3(0.0, -fallSpeed, 0.0);
    vec3 v2 = vec3(vh.x * uFriction, -vh.y * uBounce, vh.z * uFriction);
    p = motion(h, v2, age - aHit);
    p.y = max(p.y, 0.0);
  } else p = motion(aOrigin, aVelocity, age);
  if (uTurbulence > 0.0) p += curl(p * 0.5 + seed * 17.0, age + seed * 9.0) * uTurbulence * age * 0.45;
  return p;
}

void main() {
  float life = aSpawn.y;
  float age = uTime - aSpawn.x;
  if (uLoop > 0.0) age = mod(age, uLoop);
  vUv = uv;
  vSeed = aSpawn.z;
  vAge = 0.0;
  vHeight = 1.0;
  vRadius = 1.0;
  if (age < 0.0 || age > life) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vColor = vec4(0.0);
    return;
  }
  float k = age / life;
  vAge = k;
  vColor = texture2D(uRamp, vec2(k, 0.25));
  float size = texture2D(uRamp, vec2(k, 0.75)).r * uScale;
  size *= 1.0 + uSizeVar * (fract(aSpawn.z * 91.7) * 2.0 - 1.0);
  vRadius = size * 0.5;
  vec3 center = place(age, aSpawn.z);
  vHeight = center.y;
  vec4 view = modelViewMatrix * vec4(center, 1.0);
  vec2 q = position.xy;
  // flames burn upward: they only turn when given a spin
  float a = aSpawn.w * age + (uUpright > 0.5 ? 0.0 : aSpawn.z * 6.283);
  if (uStretch > 0.0) {
    // along the velocity on screen
    vec3 ahead = place(age + 0.016, aSpawn.z);
    vec4 v2 = modelViewMatrix * vec4(ahead, 1.0);
    vec2 dir = v2.xy - view.xy;
    float speed = length(dir) / 0.016;
    dir = speed > 0.0001 ? normalize(dir) : vec2(0.0, 1.0);
    vec2 side = vec2(-dir.y, dir.x);
    view.xy += side * q.x * size + dir * q.y * (size + speed * uStretch * 0.05);
  } else {
    float c = cos(a), s = sin(a);
    view.xy += vec2(c * q.x - s * q.y, s * q.x + c * q.y) * size;
  }
  gl_Position = projectionMatrix * view;
}
`;

const PARTICLE_FRAG = /* glsl */ `
uniform int uSprite;
uniform float uIntensity;
uniform float uAdditive;
uniform float uDissolve;
uniform float uLit;
uniform float uByDensity;
uniform float uGroundFade;
uniform float uOcclude;
uniform sampler2D uRamp;
varying vec2 vUv;
varying vec4 vColor;
varying float vSeed;
varying float vAge;
varying float vHeight;
varying float vRadius;
${NOISE}

const vec3 LIGHT = vec3(0.42, 0.78, 0.46);

float litVolume(vec2 p, float t) {
  float e = 0.05;
  float n = billow(p, t, vSeed);
  float nx = billow(p + vec2(e, 0.0), t, vSeed);
  float ny = billow(p + vec2(0.0, e), t, vSeed);
  vec3 N = normalize(vec3((n - nx) / e * 0.75, (n - ny) / e * 0.75, 1.0));
  return clamp(dot(N, LIGHT), 0.0, 1.0);
}

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  float a = 0.0;
  float dens = -1.0;
  float shade = 1.0;
  float t = vAge;
  // 0 soft, 1 spark, 2 ember, 3 smoke, 4 fire, 5 dust, 6 wisp, 7 star, 8 ring, 9 flare, 10 square,
  // 11 shard, 12 rock, 13 droplet, 14 bubble, 15 lightning, 16 plasma
  if (uSprite == 0) { float f = max(0.0, 1.0 - r); a = f * f; }
  else if (uSprite == 1) { float f = max(0.0, 1.0 - r); a = f * f * f * 1.7; }
  else if (uSprite == 2) { float f = max(0.0, 1.0 - r); a = pow(f, 5.0) * 2.4 + f * f * 0.18; }
  else if (uSprite == 3) {
    float n = billow(p * 1.3, t * 1.15 + vSeed * 3.0, vSeed);
    float body = smoothstep(1.0, 0.25, r);
    float d = body * (0.28 + n * 1.15) - t * uDissolve * 0.7;
    a = smoothstep(0.02, 0.6, d);
    if (uLit > 0.0) shade = mix(1.0, 0.42 + litVolume(p * 1.3, t * 1.15 + vSeed * 3.0) * 1.0, uLit);
  } else if (uSprite == 4) {
    // a flame: a teardrop warped by noise that flows upward, so no outline is round and no two are alike
    float flow = t * 2.4 + vSeed * 5.0;
    vec2 q = vec2(p.x, p.y * 0.8 + 0.1);
    vec2 w = vec2(fbm(q * 1.7 + vec2(vSeed * 13.0, -flow)), fbm(q * 1.7 + vec2(4.1 - vSeed * 7.0, 2.3 - flow))) - 0.5;
    q += w * vec2(0.55, 0.75);
    q.x *= 1.0 + max(0.0, q.y) * 0.9;
    float body = 1.0 - smoothstep(0.05, 1.0, length(q));
    float detail = fbm(p * 3.1 + vec2(vSeed * 23.0, -flow * 1.6));
    float d = body * (0.75 + (detail - 0.5) * 0.9) - t * (0.34 + uDissolve * 0.6);
    a = smoothstep(0.0, 0.28, d);
    dens = clamp(d * 1.35, 0.0, 1.0);
  } else if (uSprite == 5) {
    float n = billow(p * 2.1, t * 0.8 + vSeed * 2.0, vSeed);
    float body = smoothstep(1.0, 0.1, r);
    float d = body * (0.2 + n * 1.0) - t * uDissolve * 0.6;
    a = smoothstep(0.0, 0.7, d);
    if (uLit > 0.0) shade = mix(1.0, 0.5 + litVolume(p * 2.1, t * 0.8 + vSeed * 2.0) * 0.85, uLit);
  } else if (uSprite == 6) {
    float n = fbm(vec2(p.x * 1.2 + vSeed * 13.0, p.y * 3.4 - t * 2.0));
    float band = 1.0 - smoothstep(0.0, 0.34, abs(p.x + (n - 0.5) * 1.5));
    a = band * smoothstep(1.0, 0.45, abs(p.y));
  } else if (uSprite == 7) {
    float ang = atan(p.y, p.x);
    float arms = pow(abs(cos(ang * 2.0)), 18.0);
    a = max(0.0, 1.0 - r) * (0.18 + arms * 1.6) + pow(max(0.0, 1.0 - r * 4.0), 2.0);
  } else if (uSprite == 8) { a = smoothstep(0.62, 0.8, r) * smoothstep(1.0, 0.86, r); }
  else if (uSprite == 9) {
    float streak = pow(max(0.0, 1.0 - abs(p.y) * 14.0), 2.0) * max(0.0, 1.0 - abs(p.x));
    a = pow(max(0.0, 1.0 - r), 3.0) * 1.4 + streak;
  } else if (uSprite == 10) { a = step(max(abs(p.x), abs(p.y)), 0.78); }
  else if (uSprite == 11) {
    float d = abs(p.x) * (1.6 + 1.2 * vSeed) + abs(p.y);
    a = smoothstep(1.0, 0.92, d);
    shade = 0.62 + 0.55 * step(0.0, p.x * (vSeed - 0.5) + p.y * 0.4) * (0.5 + 0.5 * vSeed);
  } else if (uSprite == 12) {
    float n = fbm(p * 2.4 + vSeed * 31.0);
    float d = r + (n - 0.5) * 0.7;
    a = smoothstep(0.86, 0.72, d);
    vec3 N = normalize(vec3(p + (n - 0.5) * 0.6, 0.55));
    shade = 0.4 + 0.85 * clamp(dot(N, LIGHT), 0.0, 1.0) + (n - 0.5) * 0.3;
  } else if (uSprite == 13) {
    vec2 q = vec2(p.x * (1.0 + max(0.0, p.y) * 1.1), p.y);
    float d = length(q);
    a = smoothstep(0.95, 0.75, d);
    shade = 0.55 + 0.6 * smoothstep(0.1, 0.9, d) + pow(max(0.0, 1.0 - length(p - vec2(-0.25, -0.3)) * 3.2), 3.0) * 1.8;
  } else if (uSprite == 14) {
    a = smoothstep(0.98, 0.9, r) * (0.16 + smoothstep(0.55, 0.92, r) * 0.84);
    a += pow(max(0.0, 1.0 - length(p - vec2(-0.32, 0.35)) * 3.6), 2.0) * 1.2;
  } else if (uSprite == 15) {
    float bolt = abs(p.x + (fbm(vec2(p.y * 3.0, vSeed * 20.0)) - 0.5) * 1.2);
    a = pow(max(0.0, 1.0 - bolt * 9.0), 2.0) * smoothstep(1.0, 0.7, abs(p.y));
  } else {
    float n = billow(p * 1.5, t * 3.0, vSeed);
    float arc = 1.0 - smoothstep(0.0, 0.1, abs(n - 0.5));
    a = (arc * 1.6 + 0.16) * smoothstep(1.0, 0.3, r);
  }
  if (uDissolve > 0.0 && uSprite != 3 && uSprite != 4 && uSprite != 5) {
    a *= smoothstep(t * uDissolve * 1.2, t * uDissolve * 1.2 + 0.22, fbm(p * 2.2 + vSeed * 9.0) + 0.12);
  }
  if (uGroundFade > 0.0) a *= smoothstep(0.0, uGroundFade, vHeight + vRadius * 0.15);
  a *= vColor.a;
  if (a < 0.003) discard;
  vec3 col = vColor.rgb;
  if (dens >= 0.0 && uByDensity > 0.5) col = texture2D(uRamp, vec2(1.0 - dens, 0.25)).rgb;
  col *= shade * uIntensity;
  // additive, but thick fire also hides what is behind it, so overlaps settle on the ramp instead of white
  if (uAdditive > 0.5) gl_FragColor = vec4(col * a, min(1.0, a) * uOcclude);
  else gl_FragColor = vec4(col, min(1.0, a));
  #include <colorspace_fragment>
}
`;

function randomDir(r: () => number) {
  const u = r() * 2 - 1;
  const a = r() * Math.PI * 2;
  const s = Math.sqrt(1 - u * u);
  return new THREE.Vector3(s * Math.cos(a), u, s * Math.sin(a));
}

function coneDir(dir: THREE.Vector3, spreadDeg: number, r: () => number) {
  const cosMax = Math.cos((Math.min(180, spreadDeg) * Math.PI) / 180);
  const z = cosMax + (1 - cosMax) * r();
  const a = r() * Math.PI * 2;
  const s = Math.sqrt(Math.max(0, 1 - z * z));
  const v = new THREE.Vector3(s * Math.cos(a), s * Math.sin(a), z);
  return v.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir));
}

function emitterPoint(l: ParticleLayer, r: () => number, out: THREE.Vector3) {
  const R = l.radius ?? 0;
  switch (l.shape ?? "point") {
    case "sphere":
      return out.copy(randomDir(r)).multiplyScalar(R * Math.cbrt(r()));
    case "ring": {
      const a = r() * Math.PI * 2;
      return out.set(Math.cos(a) * R, 0, Math.sin(a) * R);
    }
    case "disc": {
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * R;
      return out.set(Math.cos(a) * d, 0, Math.sin(a) * d);
    }
    case "box":
      return out.set((r() - 0.5) * 2 * R, (r() - 0.5) * 2 * R, (r() - 0.5) * 2 * R);
    case "cone": {
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * R * 0.25;
      return out.set(Math.cos(a) * d, 0, Math.sin(a) * d);
    }
    default:
      return out.set(0, 0, 0);
  }
}

/** How many particles a layer spawns over one play of the effect. */
export function particleCount(l: ParticleLayer, duration: number) {
  const emit = l.emit ?? Math.max(0, duration - (l.start ?? 0));
  return Math.min(MAX_PER_LAYER, Math.round((l.rate ?? 0) * emit) + Math.round(l.burst ?? 0));
}

/** The motion the vertex shader computes, for particles that spawn from other particles. */
interface Spawned {
  layer: ParticleLayer;
  scale: number;
  spawn: Float32Array;
  origin: Float32Array;
  velocity: Float32Array;
  hit: Float32Array;
}

/** How far gravity has moved something after `age` seconds, with linear air drag (same as the shader). */
function fall(g: number, drag: number, age: number) {
  if (drag <= 0.001) return 0.5 * g * age * age;
  return (g * (age - (1 - Math.exp(-drag * age)) / drag)) / drag;
}

function positionAt(p: Spawned, i: number, age: number, out: THREE.Vector3) {
  const drag = p.layer.drag ?? 0;
  const g = (p.layer.gravity ?? 0) * p.scale;
  const d = drag > 0.001 ? (1 - Math.exp(-drag * age)) / drag : age;
  const hit = p.hit[i];
  const ox = p.origin[i * 3], oy = p.origin[i * 3 + 1], oz = p.origin[i * 3 + 2];
  const vx = p.velocity[i * 3], vy = p.velocity[i * 3 + 1], vz = p.velocity[i * 3 + 2];
  if (hit > 0 && age > hit) {
    const dh = drag > 0.001 ? (1 - Math.exp(-drag * hit)) / drag : hit;
    const hx = ox + vx * dh, hz = oz + vz * dh;
    const k = drag > 0.001 ? Math.exp(-drag * hit) : 1;
    const f = p.layer.friction ?? 0.55;
    const b = p.layer.bounce ?? 0;
    const a2 = age - hit;
    const d2 = drag > 0.001 ? (1 - Math.exp(-drag * a2)) / drag : a2;
    const vyAfter = -(vy * k - (drag > 0.001 ? (g * (1 - k)) / drag : g * hit)) * b;
    return out.set(hx + vx * k * f * d2, Math.max(0, vyAfter * d2 - fall(g, drag, a2)), hz + vz * k * f * d2);
  }
  return out.set(ox + vx * d, oy + vy * d - fall(g, drag, age), oz + vz * d);
}

function buildParticles(l: ParticleLayer, def: EffectDef, index: number, scale: number, spawned: Map<number, Spawned>) {
  const n = particleCount(l, def.duration);
  if (!n) return null;
  const r = random((def.seed ?? 1) * 7919 + index * 104729);
  const quad = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = quad.index;
  geo.setAttribute("position", quad.getAttribute("position"));
  geo.setAttribute("uv", quad.getAttribute("uv"));
  geo.instanceCount = n;

  const spawn = new Float32Array(n * 4);
  const origin = new Float32Array(n * 3);
  const velocity = new Float32Array(n * 3);
  const hit = new Float32Array(n);
  const start = l.start ?? 0;
  const emit = l.emit ?? Math.max(0, def.duration - start);
  const burst = Math.min(n, Math.round(l.burst ?? 0));
  const [lifeA, lifeB] = l.life ?? [0.6, 1.2];
  const [speedA, speedB] = l.speed ?? [1, 3];
  const [spinA, spinB] = l.spin ?? [0, 0];
  const main = l.direction ? new THREE.Vector3(...l.direction).normalize() : new THREE.Vector3(0, 1, 0);
  // without a direction, shaped emitters blow outward from their center
  const radial = !l.direction && (l.shape === "sphere" || l.shape === "ring" || l.shape === "disc");
  const spread = l.spread ?? (l.direction ? 25 : 180);
  const g = (l.gravity ?? 0) * scale;
  const drag = l.drag ?? 0;
  const parent = l.follow ? spawned.get(l.follow.layer) : undefined;
  const parentCount = parent ? parent.spawn.length / 4 : 0;
  const p = new THREE.Vector3();
  const from = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const inBurst = i < burst;
    let time = inBurst ? start + r() * 0.012 : start + ((i - burst + r()) / Math.max(1, n - burst)) * emit;
    const life = lifeA + (lifeB - lifeA) * r();
    emitterPoint(l, r, p);
    p.multiplyScalar(scale);
    if (parent && parentCount) {
      const pi = Math.floor(r() * parentCount);
      const pLife = parent.spawn[pi * 4 + 1];
      const pAge = l.follow!.mode === "death" ? pLife : r() * pLife;
      time = parent.spawn[pi * 4] + pAge;
      positionAt(parent, pi, pAge, from);
      p.add(from);
    }
    spawn.set([time, life, r(), ((spinA + (spinB - spinA) * r()) * Math.PI) / 180], i * 4);
    origin.set([p.x, p.y, p.z], i * 3);
    const offset = p.clone();
    if (parent) offset.sub(from);
    let dir: THREE.Vector3;
    if (radial && offset.lengthSq() > 1e-6) dir = spread < 180 ? coneDir(offset.clone().normalize(), spread, r) : offset.clone().normalize();
    else dir = coneDir(main, spread, r);
    const speed = (speedA + (speedB - speedA) * r()) * scale;
    velocity.set([dir.x * speed, dir.y * speed, dir.z * speed], i * 3);
    if (l.bounce !== undefined && g > 0) {
      for (let age = 1 / 60; age < life; age += 1 / 60) {
        const d = drag > 0.001 ? (1 - Math.exp(-drag * age)) / drag : age;
        if (p.y + dir.y * speed * d - fall(g, drag, age) < 0) {
          hit[i] = age;
          break;
        }
      }
    }
  }
  spawned.set(index, { layer: l, scale, spawn, origin, velocity, hit });
  geo.setAttribute("aSpawn", new THREE.InstancedBufferAttribute(spawn, 4));
  geo.setAttribute("aOrigin", new THREE.InstancedBufferAttribute(origin, 3));
  geo.setAttribute("aVelocity", new THREE.InstancedBufferAttribute(velocity, 3));
  geo.setAttribute("aHit", new THREE.InstancedBufferAttribute(hit, 1));

  const additive = (l.blend ?? "add") === "add";
  const ramp = rampTexture(l);
  const mat = new THREE.ShaderMaterial({
    vertexShader: PARTICLE_VERT,
    fragmentShader: PARTICLE_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: additive ? THREE.CustomBlending : THREE.NormalBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    toneMapped: false,
    uniforms: {
      uOcclude: { value: l.sprite === "fire" ? 0.6 : 0 },
      uUpright: { value: l.sprite === "fire" ? 1 : 0 },
      uTime: { value: 0 },
      uLoop: { value: def.loop ? def.duration : 0 },
      uGravity: { value: g },
      uDrag: { value: drag },
      uTurbulence: { value: (l.turbulence ?? 0) * scale },
      uStretch: { value: l.stretch ?? 0 },
      uScale: { value: scale },
      uSizeVar: { value: l.sizeVar ?? 0 },
      uBounce: { value: l.bounce ?? 0 },
      uFriction: { value: l.friction ?? 0.55 },
      uRamp: { value: ramp },
      uSprite: { value: SPRITE_INDEX[l.sprite ?? "soft"] ?? 0 },
      uIntensity: { value: l.intensity ?? 1 },
      uAdditive: { value: additive ? 1 : 0 },
      uDissolve: { value: l.dissolve ?? 0 },
      uLit: { value: l.lit ?? 0 },
      uByDensity: { value: l.colorBy === "density" || (l.colorBy === undefined && l.sprite === "fire") ? 1 : 0 },
      uGroundFade: { value: (l.groundFade ?? 0) * scale },
    },
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  // matter first, light on top: fire glows through its own smoke as it does in games
  mesh.renderOrder = additive ? 33 : 30;
  return { mesh, update: (t: number) => void (mat.uniforms.uTime.value = t), dispose: () => (geo.dispose(), quad.dispose(), mat.dispose(), ramp.dispose()) };
}

// ------------------------------------------------------------------ surfaces
const FX_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

const RING_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uAlpha;
uniform float uThick;
uniform float uBreak;
uniform float uProgress;
varying vec2 vUv;
${NOISE}
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  float edge = 1.0 - uThick;
  float f = smoothstep(edge - 0.02, edge + uThick * 0.55, r) * smoothstep(1.0, 0.96, r);
  if (uBreak > 0.0) {
    float ang = atan(p.y, p.x);
    float n = fbm(vec2(ang * 2.2, r * 3.0 + uProgress * 2.0));
    f *= mix(1.0, smoothstep(uProgress * 0.8, uProgress * 0.8 + 0.3, n + 0.1), uBreak);
  }
  gl_FragColor = vec4(uColor * f * uAlpha, 0.0);
  #include <colorspace_fragment>
}
`;

const FLASH_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uAlpha;
varying vec2 vUv;
void main() {
  float r = length(vUv * 2.0 - 1.0);
  float f = pow(max(0.0, 1.0 - r), 2.4);
  gl_FragColor = vec4(uColor * f * uAlpha, 0.0);
  #include <colorspace_fragment>
}
`;

const SLASH_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uAlpha;
uniform float uProgress;
varying vec2 vUv;
${NOISE}
void main() {
  // u runs along the arc, v across the blade trail
  float head = uProgress * 1.35;
  float along = 1.0 - clamp((head - vUv.x) / 0.75, 0.0, 1.0);
  if (vUv.x > head) along = 0.0;
  float streak = fbm(vec2(vUv.x * 5.0 - uProgress * 3.0, vUv.y * 22.0));
  // MSAA samples can land just outside the triangle: keep pow() off negative values
  float v = clamp(vUv.y, 0.0, 1.0);
  float across = smoothstep(0.0, 0.25, v) * pow(v, 1.6) * (0.45 + streak * 1.1);
  float edge = smoothstep(0.86, 1.0, v);
  float f = along * across + along * edge * 1.4;
  gl_FragColor = vec4(uColor * f * uAlpha, 0.0);
  #include <colorspace_fragment>
}
`;

const BEAM_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uAlpha;
uniform float uTime;
varying vec2 vUv;
${NOISE}
void main() {
  float across = clamp(1.0 - abs(vUv.y * 2.0 - 1.0), 0.0, 1.0);
  float core = pow(across, 3.5);
  float flow = 0.7 + 0.5 * fbm(vec2(vUv.x * 18.0 - uTime * 14.0, vUv.y * 3.0));
  gl_FragColor = vec4(uColor * (core * 1.5 + across * 0.25) * flow * uAlpha, 0.0);
  #include <colorspace_fragment>
}
`;

const PATTERN_INDEX: Record<VfxPattern, number> = { solid: 0, noise: 1, streaks: 2, flame: 3, energy: 4, cells: 5, rings: 6, swirl: 7 };

const SURFACE_VERT = /* glsl */ `
uniform float uWobble;
uniform float uTime;
varying vec2 vUv;
varying vec3 vN;
varying vec3 vV;
${NOISE}
void main() {
  vUv = uv;
  vec3 pos = position;
  if (uWobble != 0.0) pos += normal * (fbm(uv * vec2(6.0, 4.0) + vec2(0.0, -uTime * 1.5)) - 0.5) * uWobble;
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}
`;

/** Patterned surface: the look of mesh effects, ribbons and ground marks. */
const SURFACE_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uHot;
uniform float uAlpha;
uniform float uTime;
uniform float uAdditive;
uniform int uPattern;
uniform vec2 uTile;
uniform vec2 uScroll;
uniform float uDissolve;
uniform float uEdge;
uniform float uFresnel;
uniform float uSoftEnds;
uniform int uMark;
varying vec2 vUv;
varying vec3 vN;
varying vec3 vV;
${NOISE}

float patternAt(vec2 uv) {
  vec2 q = uv * uTile + uScroll * uTime;
  if (uPattern == 1) return fbm(q);
  if (uPattern == 2) return fbm(vec2(q.x * 7.0, q.y * 0.7));
  if (uPattern == 3) {
    float n = fbm(vec2(q.x * 2.0, q.y * 1.1) + fbm(q * 1.6) * 0.9);
    return n + (0.45 - uv.y) * 0.7;
  }
  if (uPattern == 4) {
    float n = fbm(q * 1.3 + fbm(q * 0.7 + 3.1) * 1.6);
    return 1.0 - smoothstep(0.0, 0.05, abs(n - 0.5));
  }
  if (uPattern == 5) return smoothstep(0.0, 0.08, cells(q * 1.6));
  if (uPattern == 6) return 0.5 + 0.5 * sin((uv.y * uTile.y + uScroll.y * uTime) * 6.283);
  if (uPattern == 7) {
    float a = uv.x * uTile.x + uv.y * uTile.y * 2.0 + uScroll.x * uTime;
    return 0.5 + 0.5 * sin(a * 6.283 + fbm(q) * 2.5);
  }
  return 1.0;
}

// marks on the ground, drawn in polar space
float markAt(vec2 uv) {
  vec2 p = uv * 2.0 - 1.0;
  float r = length(p);
  float ang = atan(p.y, p.x);
  if (uMark == 1) { // scorch
    float n = fbm(p * 3.0 + 4.0);
    return smoothstep(1.0, 0.2, r + (n - 0.5) * 0.7) * (0.55 + n * 0.6);
  }
  if (uMark == 2) { // crack
    float c = 1.0 - smoothstep(0.0, 0.05, cells(vec2(ang * 1.9, pow(r, 0.55) * 4.0)));
    return c * smoothstep(1.0, 0.45, r);
  }
  if (uMark == 3) { // splat
    float n = fbm(vec2(ang * 3.0, 1.0));
    return smoothstep(0.02, -0.02, r - (0.35 + n * 0.55));
  }
  if (uMark == 4) { // rune circle
    float outer = smoothstep(0.03, 0.0, abs(r - 0.92)) + smoothstep(0.015, 0.0, abs(r - 0.82));
    float seg = floor((ang / 6.283 + 0.5) * 16.0);
    float inBand = step(0.84, r) * step(r, 0.9);
    float glyph = step(0.42, hash(vec2(seg, floor(r * 40.0)))) * inBand;
    float star = smoothstep(0.012, 0.0, abs(cos(ang * 3.0) * r - 0.38)) * step(r, 0.8);
    return min(1.0, outer + glyph + star);
  }
  if (uMark == 5) { // ring
    return smoothstep(0.06, 0.0, abs(r - 0.85));
  }
  return 1.0;
}

void main() {
  float n = patternAt(vUv);
  float a = uPattern == 0 ? 1.0 : n;
  vec3 col = uColor;
  if (uMark > 0) a *= markAt(vUv);
  if (uDissolve > 0.0) {
    float d = fbm(vUv * uTile * 1.3 + 11.0);
    float cut = d - uDissolve;
    float keep = smoothstep(0.0, 0.04, cut);
    if (uEdge > 0.0) {
      float rim = smoothstep(uEdge, 0.0, cut) * keep;
      col = mix(col, uHot, rim);
      a = max(a, 0.0) + rim * 0.8;
    }
    a *= keep;
  }
  if (uFresnel != 0.0) {
    float f = pow(clamp(1.0 - abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0), abs(uFresnel));
    a *= uFresnel > 0.0 ? f : 1.0 - f;
  }
  if (uSoftEnds > 0.0) a *= smoothstep(0.0, uSoftEnds, vUv.y) * smoothstep(1.0, 1.0 - uSoftEnds, vUv.y);
  a *= uAlpha;
  if (a < 0.002) discard;
  if (uAdditive > 0.5) gl_FragColor = vec4(col * a, 0.0);
  else gl_FragColor = vec4(col, min(1.0, a));
  #include <colorspace_fragment>
}
`;

function fxMaterial(frag: string, extra: Record<string, THREE.IUniform> = {}) {
  return new THREE.ShaderMaterial({
    vertexShader: FX_VERT,
    fragmentShader: frag,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    toneMapped: false,
    uniforms: { uColor: { value: new THREE.Color() }, uAlpha: { value: 0 }, ...extra },
  });
}

const MARKS: Record<string, number> = { scorch: 1, crack: 2, splat: 3, rune: 4, ring: 5 };

function surfaceMaterial(l: VfxSurface, opts: { mark?: string; blend?: "add" | "alpha"; pattern?: VfxPattern } = {}) {
  const additive = (l.blend ?? opts.blend ?? "add") === "add";
  return new THREE.ShaderMaterial({
    vertexShader: SURFACE_VERT,
    fragmentShader: SURFACE_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: additive ? THREE.CustomBlending : THREE.NormalBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    toneMapped: false,
    uniforms: {
      uColor: { value: new THREE.Color() },
      uHot: { value: new THREE.Color("#ffffff") },
      uAlpha: { value: 0 },
      uTime: { value: 0 },
      uAdditive: { value: additive ? 1 : 0 },
      uPattern: { value: PATTERN_INDEX[l.pattern ?? opts.pattern ?? "solid"] ?? 0 },
      uTile: { value: new THREE.Vector2(...(l.tile ?? [3, 2])) },
      uScroll: { value: new THREE.Vector2(...(l.scroll ?? [0, 0])) },
      uDissolve: { value: 0 },
      uEdge: { value: l.edge ?? 0 },
      uFresnel: { value: l.fresnel ?? 0 },
      uSoftEnds: { value: l.softEnds ?? 0 },
      uMark: { value: opts.mark ? MARKS[opts.mark] ?? 0 : 0 },
      uWobble: { value: l.wobble ?? 0 },
    },
  });
}

function slashGeometry(radius: number, arcDeg: number, width: number) {
  const seg = 48;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const arc = (arcDeg * Math.PI) / 180;
  for (let i = 0; i <= seg; i++) {
    const u = i / seg;
    const a = -arc / 2 + u * arc;
    const r0 = radius * (1 - width * (0.35 + 0.65 * Math.sin(u * Math.PI)));
    pos.push(Math.sin(a) * r0, 0, -Math.cos(a) * r0, Math.sin(a) * radius, 0, -Math.cos(a) * radius);
    uv.push(u, 0, u, 1);
    if (i < seg) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

function lightningPath(from: THREE.Vector3, to: THREE.Vector3, jitter: number, seed: number, depth = 5) {
  const r = random(seed);
  let pts = [from.clone(), to.clone()];
  const side = new THREE.Vector3();
  const axis = to.clone().sub(from);
  const len = axis.length() || 1;
  let amp = jitter * len * 0.28;
  for (let d = 0; d < depth; d++) {
    const out: THREE.Vector3[] = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const mid = pts[i].clone().lerp(pts[i + 1], 0.42 + r() * 0.16);
      side.set(r() - 0.5, r() - 0.5, r() - 0.5).normalize().multiplyScalar(amp * (r() * 0.8 + 0.2));
      mid.add(side);
      out.push(mid, pts[i + 1]);
    }
    pts = out;
    amp *= 0.55;
  }
  return pts;
}

/** A surface of revolution around Y. u runs around, v runs up. */
function latheGeometry(profile: (v: number) => number, height: number, opts: { segments: number; rings: number; twist?: number; base?: number }) {
  const { segments, rings } = opts;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= rings; j++) {
    const v = j / rings;
    const r = profile(v);
    const y = (opts.base ?? 0) + v * height;
    const turn = (opts.twist ?? 0) * v * Math.PI * 2;
    for (let i = 0; i <= segments; i++) {
      const u = i / segments;
      const a = u * Math.PI * 2 + turn;
      pos.push(Math.cos(a) * r, y, Math.sin(a) * r);
      uv.push(u, v);
    }
  }
  const row = segments + 1;
  for (let j = 0; j < rings; j++)
    for (let i = 0; i < segments; i++) {
      const a = j * row + i;
      idx.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function shellGeometry(l: ShellLayer, scale: number): THREE.BufferGeometry {
  const R = (l.radius ?? 4) * scale;
  const H = (l.height ?? 8) * scale;
  const segments = l.segments ?? 48;
  const rings = Math.max(8, Math.round(segments / 2));
  const twist = l.twist ?? 0;
  switch (l.shape) {
    case "ring":
      return latheGeometry((v) => R * (0.82 + v * 0.18), 0.001, { segments, rings: 1, twist: 0 });
    case "disc":
      return latheGeometry((v) => R * v, 0.001, { segments, rings: 8 });
    case "tube":
      return latheGeometry(() => R, H, { segments, rings, twist });
    case "cone":
      return latheGeometry((v) => R * (1 - v), H, { segments, rings, twist });
    case "spike":
      return latheGeometry((v) => R * Math.pow(1 - v, 1.6), H, { segments: 12, rings: 8, twist });
    case "dome":
      return latheGeometry((v) => R * Math.cos((v * Math.PI) / 2), R, { segments, rings: rings, twist: twist });
    case "sphere":
      return latheGeometry((v) => R * Math.sin(v * Math.PI), R * 2, { segments, rings, base: -R, twist });
    case "tornado":
      return latheGeometry((v) => R * (0.08 + 0.92 * Math.pow(v, 1.5)), H, { segments, rings: rings * 2, twist: twist || 2 });
    case "crown":
      return latheGeometry((v) => R * (1 + v * 0.35), H, { segments, rings, twist });
    case "lathe":
      return latheGeometry((v) => R * evalCurve(l.profile, v, 1), H, { segments, rings: rings * 2, twist });
    default: {
      const geos: THREE.BufferGeometry[] = [];
      for (const raw of l.shapes ?? []) {
        const s = normalizeShape({ kind: "box", ...raw } as Partial<MeshShape> & { kind: ShapeKind }, "normal");
        const m = shapeMesh(s, "normal", "fx");
        m.updateMatrix();
        const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry).clone();
        g.applyMatrix4(m.matrix);
        g.scale(scale, scale, scale);
        for (const key of Object.keys(g.attributes)) if (key !== "position" && key !== "normal") g.deleteAttribute(key);
        const p = g.getAttribute("position");
        const uv = new Float32Array(p.count * 2);
        for (let i = 0; i < p.count; i++) {
          uv[i * 2] = Math.atan2(p.getZ(i), p.getX(i)) / (Math.PI * 2) + 0.5;
          uv[i * 2 + 1] = H > 0 ? p.getY(i) / H : 0.5;
        }
        g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
        geos.push(g);
      }
      const merged = geos.length ? mergeGeometries(geos) : null;
      geos.forEach((g) => g.dispose());
      return merged ?? latheGeometry(() => R, H, { segments, rings });
    }
  }
}

interface LayerRuntime {
  object: THREE.Object3D;
  update(t: number, camera: THREE.Camera | null): void;
  dispose(): void;
}

function buildShell(l: ShellLayer, def: EffectDef, scale: number): LayerRuntime {
  const start = l.start ?? 0;
  const length = Math.max(0.01, l.length ?? def.duration - start);
  const geo = shellGeometry(l, scale);
  const mat = surfaceMaterial(l);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 32;
  const holder = new THREE.Group();
  holder.add(mesh);
  const keys: Keyframe[] = (l.keys ?? []).map((k) => makeKey(k.time, { position: k.position?.map((n) => n * scale) as Vec3 | undefined, rotation: k.rotation, scale: k.scale }, k.easing ?? "sineInOut")).sort((a, b) => a.time - b.time);
  const spin = (l.spin ?? [0, 0, 0]).map((d) => (d * Math.PI) / 180);
  const intensity = l.intensity ?? 1.4;
  const dissolve = l.dissolve;
  return {
    object: holder,
    update: (t) => {
      const local = t - start;
      const k = local / length;
      const looped = def.loop ? ((t % def.duration) + def.duration) % def.duration : t;
      holder.visible = def.loop ? true : k >= 0 && k <= 1;
      if (!holder.visible) return;
      const age = def.loop ? looped - start : local;
      const kk = def.loop ? Math.max(0, Math.min(1, age / length)) : k;
      if (keys.length) {
        const pose = evalTrack(keys, age);
        mesh.position.set(pose.position[0], pose.position[1], pose.position[2]);
        mesh.rotation.set((pose.rotation[0] * Math.PI) / 180, (pose.rotation[1] * Math.PI) / 180 + spin[1] * age, (pose.rotation[2] * Math.PI) / 180);
        mesh.rotation.x += spin[0] * age;
        mesh.rotation.z += spin[2] * age;
        mesh.scale.set(pose.scale[0], pose.scale[1], pose.scale[2]);
      } else mesh.rotation.set(spin[0] * age, spin[1] * age, spin[2] * age);
      evalColor(l.color, kk, mat.uniforms.uColor.value as THREE.Color);
      if (l.color?.length) (mat.uniforms.uHot.value as THREE.Color).set(l.color[0][1]);
      mat.uniforms.uAlpha.value = evalCurve(l.opacity, kk, 1 - kk * kk) * intensity;
      mat.uniforms.uDissolve.value = evalCurve(dissolve, kk, 0);
      mat.uniforms.uTime.value = t;
    },
    dispose: () => (geo.dispose(), mat.dispose()),
  };
}

/** Catmull-Rom through the control points, in the layer's local space. */
function trailPath(l: TrailLayer, scale: number): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  const steps = 96;
  if (l.helix) {
    const { radius, turns, height } = l.helix;
    for (let i = 0; i <= steps; i++) {
      const v = i / steps;
      const a = v * turns * Math.PI * 2;
      out.push(new THREE.Vector3(Math.cos(a) * radius * scale, v * height * scale, Math.sin(a) * radius * scale));
    }
    return out;
  }
  if (l.arc) {
    const a0 = (-l.arc.angle / 2) * (Math.PI / 180);
    const span = l.arc.angle * (Math.PI / 180);
    const e = new THREE.Euler(...((l.arc.rotation ?? [0, 0, 0]).map((d) => (d * Math.PI) / 180) as [number, number, number]));
    for (let i = 0; i <= steps; i++) {
      const a = a0 + (i / steps) * span;
      out.push(new THREE.Vector3(Math.sin(a) * l.arc.radius * scale, 0, -Math.cos(a) * l.arc.radius * scale).applyEuler(e));
    }
    return out;
  }
  const pts = (l.path?.length ? l.path : [[0, 0, 0], [0, 8, 0]]).map((p) => new THREE.Vector3(p[0], p[1], p[2]).multiplyScalar(scale));
  if (pts.length < 3) return pts;
  const curve = new THREE.CatmullRomCurve3(pts);
  return curve.getPoints(steps);
}

function buildTrail(l: TrailLayer, def: EffectDef, index: number, scale: number): LayerRuntime {
  const start = l.start ?? 0;
  const length = Math.max(0.01, l.length ?? def.duration - start);
  const base = trailPath(l, scale);
  const copies = Math.max(1, Math.min(12, l.count ?? 1));
  const r = random((def.seed ?? 1) * 311 + index);
  const paths: THREE.Vector3[][] = [];
  for (let c = 0; c < copies; c++) {
    const a = (c / copies) * Math.PI * 2 + (copies > 1 ? (r() - 0.5) * 0.4 : 0);
    const cos = Math.cos(a), sin = Math.sin(a);
    paths.push(base.map((p) => new THREE.Vector3(p.x * cos - p.z * sin, p.y, p.x * sin + p.z * cos)));
  }
  const mat = surfaceMaterial(l, { pattern: "streaks" });
  const geo = new THREE.BufferGeometry();
  const seg = base.length - 1;
  const vertsPer = seg * 2 + 2;
  const total = vertsPer * copies;
  const pos = new Float32Array(total * 3);
  const uv = new Float32Array(total * 2);
  const nor = new Float32Array(total * 3);
  const idx: number[] = [];
  for (let c = 0; c < copies; c++) {
    const b = c * vertsPer;
    for (let i = 0; i < seg; i++) {
      const a = b + i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  geo.setIndex(idx);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 32;
  const holder = new THREE.Group();
  holder.add(mesh);
  const tail = Math.max(0.02, Math.min(1, l.tail ?? 0.45));
  const intensity = l.intensity ?? 1.6;
  const cam = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const toCam = new THREE.Vector3();
  const side = new THREE.Vector3();
  return {
    object: holder,
    update: (t, camera) => {
      const k = (t - start) / length;
      holder.visible = k >= 0 && k <= 1;
      if (!holder.visible) return;
      const head = ease(l.easing ?? "cubicOut", k) * (1 + tail);
      if (camera) {
        camera.getWorldPosition(cam);
        holder.worldToLocal(cam);
      } else cam.set(0, 0, -100);
      paths.forEach((path, c) => {
        const b = c * vertsPer;
        for (let i = 0; i <= seg; i++) {
          const along = i / seg;
          // how far behind the head this point is, 0 at the head and 1 at the end of the tail
          const behind = (head - along) / tail;
          const present = behind >= 0 && behind <= 1;
          const w = present ? evalCurve(l.width, behind, 1 - behind) * scale * 0.5 : 0;
          const p = path[i];
          dir.copy(path[Math.min(seg, i + 1)]).sub(path[Math.max(0, i - 1)]).normalize();
          if (l.facing === "flat") side.set(-dir.z, 0, dir.x).normalize();
          else {
            toCam.copy(cam).sub(p).normalize();
            side.crossVectors(dir, toCam).normalize();
          }
          pos.set([p.x - side.x * w, p.y - side.y * w, p.z - side.z * w, p.x + side.x * w, p.y + side.y * w, p.z + side.z * w], (b + i * 2) * 3);
          uv.set([along, 0, along, 1], (b + i * 2) * 2);
          nor.set([0, 0, 1, 0, 0, 1], (b + i * 2) * 3);
        }
      });
      geo.attributes.position.needsUpdate = true;
      geo.attributes.uv.needsUpdate = true;
      evalColor(l.color, k, mat.uniforms.uColor.value as THREE.Color);
      if (l.color?.length) (mat.uniforms.uHot.value as THREE.Color).set(l.color[0][1]);
      mat.uniforms.uAlpha.value = evalCurve(l.opacity, k, 1) * intensity;
      mat.uniforms.uDissolve.value = evalCurve(l.dissolve, k, 0);
      mat.uniforms.uTime.value = t;
    },
    dispose: () => (geo.dispose(), mat.dispose()),
  };
}

function buildDecal(l: DecalLayer, def: EffectDef, scale: number): LayerRuntime {
  const start = l.start ?? 0;
  const length = Math.max(0.01, l.length ?? def.duration - start);
  const R = (l.radius ?? 6) * scale;
  const geo = new THREE.PlaneGeometry(R * 2, R * 2);
  const mat = surfaceMaterial(l, { mark: l.mark, blend: l.mark === "scorch" || l.mark === "splat" ? "alpha" : "add" });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.set(-Math.PI / 2, 0, ((l.rotation ?? 0) * Math.PI) / 180);
  mesh.position.y = 0.02;
  mesh.frustumCulled = false;
  mesh.renderOrder = 29;
  const intensity = l.intensity ?? 1;
  return {
    object: mesh,
    update: (t) => {
      const k = (t - start) / length;
      mesh.visible = k >= 0 && k <= 1;
      if (!mesh.visible) return;
      evalColor(l.color, k, mat.uniforms.uColor.value as THREE.Color);
      if (l.color?.length) (mat.uniforms.uHot.value as THREE.Color).set(l.color[0][1]);
      mat.uniforms.uAlpha.value = evalCurve(l.opacity, k, Math.min(1, k * 20) * (1 - k * k)) * intensity;
      mat.uniforms.uDissolve.value = evalCurve(l.dissolve, k, 0);
      mat.uniforms.uTime.value = t;
    },
    dispose: () => (geo.dispose(), mat.dispose()),
  };
}

function buildMeshFx(l: MeshFxLayer, def: EffectDef, index: number, scale: number): LayerRuntime {
  const start = l.start ?? 0;
  const length = Math.max(0.01, l.length ?? def.duration - start);
  const intensity = l.intensity ?? 1.5;
  const color = new THREE.Color();
  const progress = (t: number) => {
    const local = t - start;
    return local < 0 || local > length ? -1 : local / length;
  };
  const rot = (l.rotation ?? [0, 0, 0]).map((d) => (d * Math.PI) / 180) as Vec3;

  if (l.type === "light") {
    const light = new THREE.PointLight(0xffffff, 0, 60 * scale, 2);
    return {
      object: light,
      update: (t) => {
        const k = progress(t);
        light.visible = k >= 0;
        if (k < 0) return;
        evalColor(l.color, k, light.color);
        light.intensity = evalCurve(l.opacity, k, 1 - k) * intensity * 60 * scale * scale;
      },
      dispose: () => light.dispose(),
    };
  }

  if (l.type === "lightning") {
    const group = new THREE.Group();
    const mat = fxMaterial(BEAM_FRAG, { uTime: { value: 0 } });
    const geo = new THREE.BufferGeometry();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 31;
    group.add(mesh);
    const to = new THREE.Vector3(...(l.to ?? [0, 12, 0])).multiplyScalar(scale);
    const from = new THREE.Vector3();
    const width = (l.thickness ?? 0.35) * scale;
    const worldCam = new THREE.Vector3();
    const ribbon = (pts: THREE.Vector3[], w: number, pos: number[], uv: number[], idx: number[], camPos: THREE.Vector3) => {
      const base = pos.length / 3;
      const dir = new THREE.Vector3();
      const toCam = new THREE.Vector3();
      const sideV = new THREE.Vector3();
      pts.forEach((p, i) => {
        dir.copy(pts[Math.min(i + 1, pts.length - 1)]).sub(pts[Math.max(0, i - 1)]).normalize();
        toCam.copy(camPos).sub(p).normalize();
        sideV.crossVectors(dir, toCam).normalize().multiplyScalar(w);
        pos.push(p.x - sideV.x, p.y - sideV.y, p.z - sideV.z, p.x + sideV.x, p.y + sideV.y, p.z + sideV.z);
        const u = i / (pts.length - 1);
        uv.push(u, 0, u, 1);
        if (i < pts.length - 1) idx.push(base + i * 2, base + i * 2 + 1, base + i * 2 + 2, base + i * 2 + 1, base + i * 2 + 3, base + i * 2 + 2);
      });
    };
    let lastShape = -1;
    const lastCam = new THREE.Vector3();
    return {
      object: group,
      update: (t, camera) => {
        const k = progress(t);
        mesh.visible = k >= 0;
        if (k < 0) return;
        evalColor(l.color, k, color);
        (mat.uniforms.uColor.value as THREE.Color).copy(color);
        // lightning flickers rather than fades
        const frame = Math.floor(t * 24);
        const flick = 0.55 + 0.45 * random(frame * 31 + index)();
        mat.uniforms.uAlpha.value = evalCurve(l.opacity, k, 1 - k * k) * intensity * flick;
        mat.uniforms.uTime.value = t;
        if (camera) {
          camera.getWorldPosition(worldCam);
          group.worldToLocal(worldCam);
        } else worldCam.set(0, 0, -100);
        const shape = Math.floor(t * 18);
        if (shape === lastShape && worldCam.distanceToSquared(lastCam) < 0.01) return;
        lastShape = shape;
        lastCam.copy(worldCam);
        const seed = (def.seed ?? 1) * 991 + index * 13 + shape * 101;
        const pos: number[] = [], uv: number[] = [], idx: number[] = [];
        const main = lightningPath(from, to, l.jitter ?? 0.5, seed);
        ribbon(main, width, pos, uv, idx, worldCam);
        const r = random(seed + 5);
        for (let b = 0; b < (l.branches ?? 2); b++) {
          const at = main[Math.floor((0.2 + r() * 0.6) * main.length)];
          const end = at.clone().add(new THREE.Vector3(r() - 0.5, r() * 0.2 - 0.4, r() - 0.5).multiplyScalar(to.length() * 0.45));
          ribbon(lightningPath(at, end, (l.jitter ?? 0.5) * 0.8, seed + b * 7 + 11, 4), width * 0.45, pos, uv, idx, worldCam);
        }
        geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
        geo.setIndex(idx);
      },
      dispose: () => (geo.dispose(), mat.dispose()),
    };
  }

  if (l.type === "beam") {
    const to = new THREE.Vector3(...(l.to ?? [0, 0, -20])).multiplyScalar(scale);
    const len = to.length() || 1;
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.translate(0.5, 0, 0);
    const mat = fxMaterial(BEAM_FRAG, { uTime: { value: 0 } });
    const a = new THREE.Mesh(geo, mat);
    const b = new THREE.Mesh(geo, mat);
    const group = new THREE.Group();
    group.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), to.clone().normalize());
    const width = (l.thickness ?? 0.8) * scale;
    for (const m of [a, b]) {
      m.scale.set(len, width, 1);
      m.frustumCulled = false;
      m.renderOrder = 31;
      group.add(m);
    }
    b.rotation.x = Math.PI / 2;
    return {
      object: group,
      update: (t) => {
        const k = progress(t);
        group.visible = k >= 0;
        if (k < 0) return;
        evalColor(l.color, k, mat.uniforms.uColor.value as THREE.Color);
        mat.uniforms.uAlpha.value = evalCurve(l.opacity, k, Math.min(1, k * 12) * Math.min(1, (1 - k) * 4)) * intensity;
        mat.uniforms.uTime.value = t;
      },
      dispose: () => (geo.dispose(), mat.dispose()),
    };
  }

  if (l.type === "slash") {
    const radius = evalCurve(l.radius, 0, 6) * scale;
    const geo = slashGeometry(radius, l.arc ?? 150, Math.min(0.9, l.thickness ?? 0.45));
    const mat = fxMaterial(SLASH_FRAG, { uProgress: { value: 0 } });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.set(rot[0], rot[1], rot[2]);
    mesh.frustumCulled = false;
    mesh.renderOrder = 31;
    return {
      object: mesh,
      update: (t) => {
        const k = progress(t);
        mesh.visible = k >= 0;
        if (k < 0) return;
        evalColor(l.color, k, mat.uniforms.uColor.value as THREE.Color);
        mat.uniforms.uProgress.value = k;
        mat.uniforms.uAlpha.value = evalCurve(l.opacity, k, k < 0.6 ? 1 : (1 - k) / 0.4) * intensity;
      },
      dispose: () => (geo.dispose(), mat.dispose()),
    };
  }

  // shockwave and flash: a quad scaled over life
  const isFlash = l.type === "flash";
  const geo = new THREE.PlaneGeometry(2, 2);
  const mat = fxMaterial(isFlash ? FLASH_FRAG : RING_FRAG, isFlash ? {} : { uThick: { value: Math.max(0.02, Math.min(0.9, l.thickness ?? 0.22)) }, uBreak: { value: l.edge ?? 0.7 }, uProgress: { value: 0 } });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 31;
  if (!isFlash) mesh.rotation.set(-Math.PI / 2 + rot[0], rot[1], rot[2]);
  return {
    object: mesh,
    update: (t, camera) => {
      const k = progress(t);
      mesh.visible = k >= 0;
      if (k < 0) return;
      evalColor(l.color, k, mat.uniforms.uColor.value as THREE.Color);
      const r = evalCurve(l.radius, k, isFlash ? 4 * (1 + k) : 1 + k * 10) * scale;
      mesh.scale.set(r, r, r);
      mat.uniforms.uAlpha.value = evalCurve(l.opacity, k, isFlash ? (1 - k) * (1 - k) : 1 - k) * intensity;
      if (!isFlash) mat.uniforms.uProgress.value = k;
      if (isFlash && camera) mesh.quaternion.copy(camera.quaternion);
    },
    dispose: () => (geo.dispose(), mat.dispose()),
  };
}

/** One live copy of an effect. Add `object` to a scene, then call `update` with a time in seconds. */
export class EffectInstance {
  readonly object = new THREE.Group();
  private layers: LayerRuntime[] = [];
  readonly def: EffectDef;

  constructor(def: EffectDef, scale = 1) {
    this.def = def;
    const spawned = new Map<number, Spawned>();
    def.layers.forEach((l, i) => {
      if (l.type === "particles") {
        const p = buildParticles(l, def, i, scale, spawned);
        if (p) this.layers.push({ object: p.mesh, update: p.update, dispose: p.dispose });
      } else if (l.type === "mesh") this.layers.push(buildShell(l, def, scale));
      else if (l.type === "trail") this.layers.push(buildTrail(l, def, i, scale));
      else if (l.type === "decal") this.layers.push(buildDecal(l, def, scale));
      else this.layers.push(buildMeshFx(l, def, i, scale));
    });
    for (const l of this.layers) this.object.add(l.object);
  }

  update(time: number, camera: THREE.Camera | null) {
    for (const l of this.layers) l.update(time, camera);
  }

  dispose() {
    for (const l of this.layers) l.dispose();
    this.object.clear();
    this.layers = [];
  }
}

export function effectParticleTotal(def: EffectDef) {
  return def.layers.reduce((n, l) => n + (l.type === "particles" ? particleCount(l, def.duration) : 0), 0);
}

/** A layer lasts until its last particle dies. */
export function effectEnd(def: EffectDef) {
  let end = def.duration;
  for (const l of def.layers) {
    if (l.type === "particles") {
      const parent = l.follow ? def.layers[l.follow.layer] : undefined;
      const parentLife = parent?.type === "particles" ? (parent.start ?? 0) + (parent.life?.[1] ?? 1.2) : 0;
      end = Math.max(end, Math.max(parentLife, (l.start ?? 0) + (l.emit ?? 0)) + (l.life?.[1] ?? 1.2));
    } else end = Math.max(end, (l.start ?? 0) + (l.length ?? 0));
  }
  return end;
}

// ------------------------------------------------------------------ offline pictures
let sheetRenderer: THREE.WebGLRenderer | null = null;

export function offlineRenderer() {
  sheetRenderer ??= new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  sheetRenderer.toneMapping = THREE.NoToneMapping;
  return sheetRenderer;
}

/** Where the effect actually goes: follows a sample of particles with the shader's own motion. */
export function effectBounds(def: EffectDef) {
  const box = new THREE.Box3();
  const p = new THREE.Vector3();
  const add = (x: number, y: number, z: number, pad = 0) => {
    box.expandByPoint(p.set(x + pad, y + pad, z + pad));
    box.expandByPoint(p.set(x - pad, y - pad, z - pad));
  };
  const curveMax = (c: Curve | undefined, fallback: number) => (Array.isArray(c) ? Math.max(...c.map((k) => k[1])) : typeof c === "number" ? c : fallback);
  def.layers.forEach((l, i) => {
    if (l.type === "particles") {
      if (l.follow) return;
      const r = random((def.seed ?? 1) * 31 + i);
      const main = l.direction ? new THREE.Vector3(...l.direction).normalize() : new THREE.Vector3(0, 1, 0);
      const radial = !l.direction && (l.shape === "sphere" || l.shape === "ring" || l.shape === "disc");
      const spread = l.spread ?? (l.direction ? 25 : 180);
      const [speedA, speedB] = l.speed ?? [1, 3];
      const life = l.life?.[1] ?? 1.2;
      const drag = l.drag ?? 0;
      const gravity = l.gravity ?? 0;
      const size = curveMax(l.size, 1) / 2;
      // a few fast sparks may leave the frame: the body of the effect is what has to fill it
      const reach = size < 0.3 ? 0.55 : 1;
      const o = new THREE.Vector3();
      for (let n = 0; n < 48; n++) {
        emitterPoint(l, r, o);
        const dir = radial && o.lengthSq() > 1e-6 ? (spread < 180 ? coneDir(o.clone().normalize(), spread, r) : o.clone().normalize()) : coneDir(main, spread, r);
        const speed = speedA + (speedB - speedA) * r();
        for (let k = 0; k <= 6; k++) {
          const age = (k / 6) * life * (0.4 + r() * 0.6);
          const d = drag > 0.001 ? (1 - Math.exp(-drag * age)) / drag : age;
          const y = o.y + (dir.y * speed * d - fall(gravity, drag, age)) * reach;
          add(o.x + dir.x * speed * d * reach, l.bounce !== undefined ? Math.max(0, y) : y, o.z + dir.z * speed * d * reach, size);
        }
      }
    } else if (l.type === "beam" || l.type === "lightning") {
      add(0, 0, 0, 1);
      const to = l.to ?? (l.type === "beam" ? [0, 0, -20] : [0, 12, 0]);
      add(to[0], to[1], to[2], 1);
    } else if (l.type === "mesh") {
      const R = l.radius ?? 4, H = l.height ?? 8;
      add(0, l.shape === "sphere" ? 0 : H / 2, 0, Math.max(R, H / 2));
    } else if (l.type === "trail") {
      for (const q of trailPath(l, 1)) add(q.x, q.y, q.z, 1);
    } else if (l.type === "decal") {
      add(0, 0, 0, (l.radius ?? 6) * 0.9);
    } else if (l.type !== "light") {
      const R = curveMax(l.radius, l.type === "flash" ? 4 : 6);
      add(0, 0, 0, R * (l.type === "flash" ? 0.7 : 1));
    }
  });
  if (box.isEmpty()) add(0, 0, 0, 3);
  return { center: box.getCenter(new THREE.Vector3()), radius: Math.max(1.5, box.getSize(new THREE.Vector3()).length() / 2) };
}

export function bloomChain(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.Camera, size: number, height = size) {
  const target = new THREE.WebGLRenderTarget(size, height, { type: THREE.HalfFloatType, samples: 2 });
  const composer = new EffectComposer(r, target);
  composer.setPixelRatio(1);
  composer.setSize(size, height);
  composer.addPass(new RenderPass(scene, cam));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(size, height), 0.55, 0.45, 1.0));
  composer.addPass(new OutputPass());
  return composer;
}

export const BACKGROUNDS: Record<string, string> = { dark: "#0c0c10", mid: "#3d4148", sky: "#8fb8dc", grass: "#57773f", night: "#10182c" };

export interface EffectFrameStats {
  at: number;
  /** % of the frame the effect covers */
  coverage: number;
  /** % of the covered area burned to flat white */
  white: number;
  /** Brightest pixel, 0-255 */
  peak: number;
  /** Extent in % of the frame: left, top, right, bottom */
  box: [number, number, number, number] | null;
}

export interface EffectSheetOptions {
  frames?: number;
  size?: number;
  background?: keyof typeof BACKGROUNDS | string;
  view?: "side" | "front" | "top";
}

/** Frames of the effect in a grid, with bloom, the way the agent looks at its own work. */
export function renderEffectSheet(def: EffectDef, opts: EffectSheetOptions = {}) {
  const frames = Math.max(1, Math.min(16, opts.frames ?? 6));
  const tile = opts.size ?? 280;
  const cols = Math.min(4, frames);
  const rows = Math.ceil(frames / cols);
  const r = offlineRenderer();
  r.setPixelRatio(1);
  r.setSize(tile, tile, false);
  const bg = BACKGROUNDS[opts.background ?? "dark"] ?? opts.background ?? BACKGROUNDS.dark;
  r.setClearColor(new THREE.Color(bg), 1);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(bg);
  const inst = new EffectInstance(def);
  scene.add(inst.object);
  const { center, radius } = effectBounds(def);
  const cam = new THREE.PerspectiveCamera(38, 1, 0.1, 2000);
  const dist = (radius * 1.02) / Math.sin((38 * Math.PI) / 360);
  if (opts.view === "top") cam.position.set(center.x, center.y + dist, center.z - 0.01);
  else if (opts.view === "front") cam.position.set(center.x, center.y + dist * 0.12, center.z - dist);
  else cam.position.set(center.x + dist * 0.42, center.y + dist * 0.36, center.z - dist * 0.83);
  cam.lookAt(center);
  cam.updateMatrixWorld(true);
  scene.updateMatrixWorld(true);
  const composer = bloomChain(r, scene, cam, tile);

  const out = document.createElement("canvas");
  out.width = cols * tile;
  out.height = rows * tile;
  const ctx = out.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, out.width, out.height);
  const end = effectEnd(def);
  const base = new THREE.Color(bg);
  const bgRgb = [base.r, base.g, base.b].map((c) => Math.round(new THREE.Color().setRGB(c, c, c).convertLinearToSRGB().r * 255));
  const stats: EffectFrameStats[] = [];
  for (let i = 0; i < frames; i++) {
    const t = ((i + 0.5) / frames) * end;
    inst.update(t, cam);
    composer.render();
    const x = (i % cols) * tile, y = Math.floor(i / cols) * tile;
    ctx.drawImage(r.domElement, x, y);
    const d = ctx.getImageData(x, y, tile, tile).data;
    let on = 0, white = 0, peak = 0;
    let minX = tile, minY = tile, maxX = -1, maxY = -1;
    for (let p = 0, k = 0; p < d.length; p += 4, k++) {
      const m = Math.max(d[p], d[p + 1], d[p + 2]);
      if (m > peak) peak = m;
      if (Math.abs(d[p] - bgRgb[0]) + Math.abs(d[p + 1] - bgRgb[1]) + Math.abs(d[p + 2] - bgRgb[2]) > 24) {
        on++;
        if (d[p] > 248 && d[p + 1] > 248 && d[p + 2] > 248) white++;
        const px = k % tile, py = Math.floor(k / tile);
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;
      }
    }
    const n = tile * tile;
    stats.push({ at: +t.toFixed(3), coverage: +((on / n) * 100).toFixed(1), white: on ? +((white / on) * 100).toFixed(1) : 0, peak, box: maxX >= 0 ? [Math.round((minX / tile) * 100), Math.round((minY / tile) * 100), Math.round((maxX / tile) * 100), Math.round((maxY / tile) * 100)] : null });
    ctx.font = "12px ui-monospace, monospace";
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.fillText(`${t.toFixed(2)}s`, x + 8, y + 18);
    ctx.fillStyle = "rgba(255,255,255,0.1)";
    ctx.fillRect(x + tile - 1, y, 1, tile);
    ctx.fillRect(x, y + tile - 1, tile, 1);
  }
  inst.dispose();
  composer.dispose();
  const dataUrl = out.toDataURL("image/png");
  return { dataUrl, base64: dataUrl.slice(dataUrl.indexOf(",") + 1), width: out.width, height: out.height, end, stats };
}

/** Rendered frames with alpha taken from brightness. */
function flipbookPixels(def: EffectDef, frames: number, tile: number, cols: number, view: "front" | "top") {
  const rows = Math.ceil(frames / cols);
  const r = offlineRenderer();
  r.setPixelRatio(1);
  r.setSize(tile, tile, false);
  r.setClearColor(new THREE.Color("#000000"), 1);
  const scene = new THREE.Scene();
  const inst = new EffectInstance(def);
  scene.add(inst.object);
  const { center, radius } = effectBounds(def);
  const cam = new THREE.PerspectiveCamera(38, 1, 0.1, 2000);
  const dist = radius / Math.sin((38 * Math.PI) / 360);
  if (view === "top") cam.position.set(center.x, center.y + dist, center.z - 0.01);
  else cam.position.set(center.x, center.y, center.z - dist);
  cam.lookAt(center);
  cam.updateMatrixWorld(true);
  scene.updateMatrixWorld(true);
  const out = document.createElement("canvas");
  out.width = cols * tile;
  out.height = rows * tile;
  const ctx = out.getContext("2d", { willReadFrequently: true })!;
  const end = effectEnd(def);
  for (let i = 0; i < frames; i++) {
    inst.update((i / frames) * end, cam);
    r.render(scene, cam);
    ctx.drawImage(r.domElement, (i % cols) * tile, Math.floor(i / cols) * tile);
  }
  inst.dispose();
  const img = ctx.getImageData(0, 0, out.width, out.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const m = Math.max(d[i], d[i + 1], d[i + 2]);
    d[i + 3] = m;
    if (m > 0) {
      d[i] = Math.min(255, (d[i] * 255) / m);
      d[i + 1] = Math.min(255, (d[i + 1] * 255) / m);
      d[i + 2] = Math.min(255, (d[i + 2] * 255) / m);
    }
  }
  ctx.putImageData(img, 0, 0);
  return { canvas: out, data: d, width: out.width, height: out.height, radius, end, center };
}

/** Flipbook with alpha derived from brightness, for engines that take a spritesheet. */
export function renderSpritesheet(def: EffectDef, opts: { frames?: number; size?: number } = {}) {
  const frames = opts.frames ?? 36;
  const cols = Math.ceil(Math.sqrt(frames));
  const f = flipbookPixels(def, frames, opts.size ?? 256, cols, "front");
  return { dataUrl: f.canvas.toDataURL("image/png"), cols, rows: Math.ceil(frames / cols), frames, fps: Math.round(frames / f.end) };
}

/**
 * One layer baked to a square flipbook, for engines without our shaders. Particle layers bake one
 * particle over its life; others bake the whole layer as seen from the given view.
 */
export function bakeLayer(def: EffectDef, index: number, opts: { grid: 1 | 2 | 4 | 8; tile: number; view?: "front" | "top" }) {
  const layer = def.layers[index];
  const count = opts.grid * opts.grid;
  let single: EffectDef;
  if (layer.type === "particles") {
    const life = layer.life?.[1] ?? 1;
    const size = Array.isArray(layer.size) ? Math.max(...layer.size.map((p) => p[1])) : typeof layer.size === "number" ? layer.size : 1;
    single = {
      id: "bake",
      name: "bake",
      duration: life,
      seed: (def.seed ?? 1) * 17 + index,
      layers: [{ ...layer, start: 0, burst: 1, rate: 0, emit: 0, life: [life, life], speed: [0, 0], gravity: 0, drag: 0, turbulence: 0, spin: [0, 0], stretch: 0, shape: "point", direction: [0, 1, 0], spread: 0, size, follow: undefined, sizeVar: 0, bounce: undefined, groundFade: 0, opacity: 1, intensity: 1 }],
    };
    if (layer.colorBy !== "density" && layer.sprite !== "fire") (single.layers[0] as ParticleLayer).color = [[0, "#ffffff"], [1, "#ffffff"]];
  } else {
    const { start: _s, ...rest } = layer;
    void _s;
    single = { id: "bake", name: "bake", duration: (layer as { length?: number }).length ?? def.duration, seed: def.seed, layers: [{ ...rest, start: 0 } as typeof layer] };
  }
  const f = flipbookPixels(single, count, opts.tile, opts.grid, opts.view ?? "front");
  return { rgba: new Uint8Array(f.data.buffer.slice(0)), width: f.width, height: f.height, radius: f.radius, seconds: f.end };
}
