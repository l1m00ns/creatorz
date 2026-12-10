import type { VoxelGrid } from "./grid";
import type { AgentContext } from "./context";

export type Vec3 = [number, number, number];

export type MaterialId =
  | "plastic"
  | "smooth"
  | "metal"
  | "glass"
  | "neon"
  | "wood"
  | "stone"
  | "fabric"
  | "ice"
  | "foil";

export interface MaterialDef {
  id: MaterialId;
  label: string;
  /** Roblox Enum.Material name */
  roblox: string;
  /** Roblox Enum.Material token value used in .rbxmx files */
  robloxToken: number;
  roughness: number;
  metalness: number;
  opacity: number;
  emissive: boolean;
  description: string;
}

export const MATERIALS: MaterialDef[] = [
  { id: "plastic", label: "Plastic", roblox: "Plastic", robloxToken: 256, roughness: 0.72, metalness: 0, opacity: 1, emissive: false, description: "Default matte toy-like surface" },
  { id: "smooth", label: "Smooth", roblox: "SmoothPlastic", robloxToken: 272, roughness: 0.35, metalness: 0, opacity: 1, emissive: false, description: "Glossy, clean surface" },
  { id: "metal", label: "Metal", roblox: "Metal", robloxToken: 1088, roughness: 0.32, metalness: 0.85, opacity: 1, emissive: false, description: "Reflective metal (blades, armor, coins)" },
  { id: "glass", label: "Glass", roblox: "Glass", robloxToken: 1568, roughness: 0.08, metalness: 0, opacity: 0.45, emissive: false, description: "Transparent glass (windows, potions)" },
  { id: "neon", label: "Neon", roblox: "Neon", robloxToken: 288, roughness: 1, metalness: 0, opacity: 1, emissive: true, description: "Self-illuminated glowing voxels (eyes, magic, lights)" },
  { id: "wood", label: "Wood", roblox: "Wood", robloxToken: 512, roughness: 0.85, metalness: 0, opacity: 1, emissive: false, description: "Wood grain look in Roblox" },
  { id: "stone", label: "Stone", roblox: "Slate", robloxToken: 800, roughness: 0.92, metalness: 0, opacity: 1, emissive: false, description: "Rough stone / rock" },
  { id: "fabric", label: "Fabric", roblox: "Fabric", robloxToken: 1312, roughness: 0.95, metalness: 0, opacity: 1, emissive: false, description: "Cloth, leather, fur" },
  { id: "ice", label: "Ice", roblox: "Ice", robloxToken: 1536, roughness: 0.15, metalness: 0, opacity: 0.75, emissive: false, description: "Slightly translucent ice / crystal" },
  { id: "foil", label: "Foil", roblox: "Foil", robloxToken: 1072, roughness: 0.2, metalness: 0.95, opacity: 1, emissive: false, description: "Shiny foil (gold, chrome)" },
];

export const MATERIAL_IDS = MATERIALS.map((m) => m.id);
export const MATERIAL_INDEX: Record<MaterialId, number> = Object.fromEntries(
  MATERIALS.map((m, i) => [m.id, i]),
) as Record<MaterialId, number>;

export const isTransparentMat = (idx: number) => idx === MATERIAL_INDEX.glass || idx === MATERIAL_INDEX.ice;

export interface Part {
  id: string;
  name: string;
  parentId: string | null;
  /** Rotation / scale origin in continuous voxel space (voxel x occupies [x, x+1]). */
  pivot: Vec3;
  /** End of the bone, used for skin weights and the skeleton display */
  tail?: Vec3;
  visible: boolean;
  locked: boolean;
  grid: VoxelGrid;
  /** Mesh shapes (Low Poly / Normal modes), in world coordinates like voxels. */
  shapes?: MeshShape[];
  /** Incremented whenever voxels or shapes of this part change (used for re-meshing). */
  rev: number;
}

/** How assets are built: voxels (Pixel), faceted meshes (Low Poly) or smooth PBR meshes (Normal). */
export type AssetMode = "pixel" | "lowpoly" | "normal";

export type ShapeKind = "box" | "sphere" | "cylinder" | "cone" | "capsule" | "torus" | "wedge" | "pyramid" | "plane" | "extrude" | "lathe" | "mesh";

export interface ShapeMaterial {
  color: number;
  roughness?: number;
  metalness?: number;
  emissive?: number;
  emissiveIntensity?: number;
  /** 0-1, below 1 makes the shape transparent (glass, water, ghosts) */
  opacity?: number;
  /** Faceted shading (default: on in Low Poly, off in Normal) */
  flat?: boolean;
  /** Base-colour texture as a PNG data URL (created by create_texture). */
  map?: string;
  /** Tangent-space normal map as a PNG data URL, generated with the colour map. */
  normalMap?: string;
  /** Texture repeats across the shape's UVs. */
  uvScale?: [number, number];
}

/** A parametric mesh primitive. Units: 1 = one grid square (same as a voxel). */
export interface MeshShape {
  id: string;
  name?: string;
  kind: ShapeKind;
  position: Vec3;
  /** Euler degrees, XYZ order */
  rotation: Vec3;
  scale: Vec3;
  /** box / wedge / pyramid / plane: width, height, depth */
  size?: Vec3;
  radius?: number;
  radiusTop?: number;
  radiusBottom?: number;
  height?: number;
  /** capsule body length (without the caps) */
  length?: number;
  /** torus tube radius */
  tube?: number;
  /** radial segments (cylinder, cone, capsule, lathe, torus); sphere segments in Normal mode */
  segments?: number;
  /** sphere subdivision in Low Poly (0-3), rings for Normal spheres */
  detail?: number;
  /** partial sweep in degrees (cylinder, cone, torus, lathe) */
  arc?: number;
  /** rounded edges (box) or bevel size (extrude) */
  bevel?: number;
  /** extrude: 2D outline in the XY plane; lathe: profile as [radius, y] */
  points?: [number, number][];
  holes?: [number, number][][];
  /** extrude thickness along Z */
  depth?: number;
  /** custom mesh: flat [x, y, z, ...] and faces as vertex index lists (triangles or polygons) */
  vertices?: number[];
  faces?: number[][];
  /** random vertex displacement for organic low-poly (rocks, foliage) */
  jitter?: number;
  seed?: number;
  mat: ShapeMaterial;
}

export type Easing =
  | "linear"
  | "constant"
  | "sineIn"
  | "sineOut"
  | "sineInOut"
  | "quadIn"
  | "quadOut"
  | "quadInOut"
  | "cubicIn"
  | "cubicOut"
  | "cubicInOut"
  | "backIn"
  | "backOut"
  | "backInOut"
  | "elasticOut"
  | "bounceOut";

export const EASINGS: Easing[] = [
  "linear",
  "constant",
  "sineIn",
  "sineOut",
  "sineInOut",
  "quadIn",
  "quadOut",
  "quadInOut",
  "cubicIn",
  "cubicOut",
  "cubicInOut",
  "backIn",
  "backOut",
  "backInOut",
  "elasticOut",
  "bounceOut",
];

export interface Keyframe {
  time: number;
  /** Offset from rest position, in voxels. */
  position: Vec3;
  /** Euler rotation in degrees (XYZ order) around the part pivot. */
  rotation: Vec3;
  scale: Vec3;
  /** Easing used for the segment that STARTS at this keyframe. */
  easing: Easing;
}

export type AnimPriority = "idle" | "movement" | "action" | "core";

export interface AnimationClip {
  id: string;
  name: string;
  duration: number;
  loop: boolean;
  priority: AnimPriority;
  /** partId -> sorted keyframes */
  tracks: Record<string, Keyframe[]>;
  /** Sounds and effects triggered during the clip */
  events?: ClipEvent[];
}

/** A sound or effect fired at a given time of an animation clip. */
export interface ClipEvent {
  id: string;
  time: number;
  kind: "sound" | "effect";
  /** Sound or effect id */
  ref: string;
  /** Effects: part the effect follows (default root). Sounds: part used as emitter on export. */
  partId?: string;
  offset?: Vec3;
  volume?: number;
  pitch?: number;
  scale?: number;
}

// ------------------------------------------------------------------ imported models
export interface ModelMaterial {
  id: string;
  name: string;
  color: number;
  roughness: number;
  metalness: number;
  emissive?: number;
  emissiveIntensity?: number;
  opacity: number;
  doubleSided?: boolean;
  flat?: boolean;
  /** Base color texture as a data URL */
  map?: string;
  normalMap?: string;
}

/** Four influences per vertex; `joints` lists part ids (a part with a pivot is a bone). */
export interface MeshSkin {
  id: string;
  joints: string[];
  indices: Uint16Array;
  weights: Float32Array;
}

/** Geometry in world units, in bind pose. */
export interface ModelMesh {
  id: string;
  name: string;
  /** Rigid owner when the mesh has no skin */
  partId: string | null;
  positions: Float32Array;
  normals: Float32Array;
  uvs?: Float32Array;
  colors?: Float32Array;
  indices: Uint32Array;
  /** Index ranges per material */
  groups: { start: number; count: number; material: number }[];
  skin?: MeshSkin;
}

export interface ImportedModel {
  /** Original file name */
  source: string;
  materials: ModelMaterial[];
  meshes: ModelMesh[];
  /** Bumped when geometry or skin change */
  rev: number;
}

// ------------------------------------------------------------------ sounds (Soundz)
/** A constant, or [time 0-1 over the layer, value] points */
export type Curve = number | [number, number][];

export interface FilterSpec {
  type: "lowpass" | "highpass" | "bandpass" | "notch" | "peak" | "lowshelf" | "highshelf";
  cutoff: Curve;
  q?: Curve;
  /** peak and shelf: boost or cut in dB */
  gain?: number;
}

export type ModalMaterial = "steel" | "iron" | "aluminum" | "brass" | "gold" | "glass" | "ceramic" | "ice" | "stone" | "concrete" | "wood" | "softwood" | "bone" | "plastic" | "leather" | "rubber" | "dirt" | "flesh";
export type ModalShape = "lump" | "bar" | "plate" | "box" | "tube" | "string" | "membrane" | "bell";

/** One resonance of a struck object. Decay is the time to fall 60 dB. */
export interface ModalMode {
  freq: number;
  decay: number;
  gain: number;
}

export interface SoundLayer {
  name?: string;
  /**
   * osc, fm: tones. noise: air, hiss, rumble. click: a contact transient.
   * modal: a struck object ringing in its modes. friction: creaks and scrapes driving those modes.
   * grains: swarms of tiny events (gravel, debris, crackle, rain). bubbles: water.
   * voice: a throat through a vocal tract. string: a plucked string or cable.
   */
  type: "osc" | "noise" | "fm" | "click" | "modal" | "friction" | "grains" | "bubbles" | "voice" | "string";
  wave?: "sine" | "square" | "sawtooth" | "saw" | "triangle" | "pulse";
  pulseWidth?: number;
  noise?: "white" | "pink" | "brown" | "blue";
  /** Hz. Modal, friction: the lowest mode. Voice: the fundamental */
  freq?: Curve;
  /** Unison voices spread by `spread` cents */
  voices?: number;
  /** osc: detune in cents. Others: stereo spread 0-1 */
  spread?: number;
  /** FM modulator ratio and index (in Hz of deviation) */
  fmRatio?: number;
  fmIndex?: Curve;
  /** Seconds from the start of the sound */
  start?: number;
  /** Seconds (default: rest of the sound) */
  length?: number;
  /** Level, curve over the layer, on top of the envelope */
  gain?: Curve;
  attack?: number;
  /** Below 1 opens fast then settles, above 1 swells */
  attackShape?: number;
  /** Seconds to fall 60 dB toward the sustain level */
  decay?: number;
  sustain?: number;
  release?: number;
  filter?: FilterSpec;
  filters?: FilterSpec[];
  /** 0-1 waveshaping */
  drive?: number;
  driveMode?: "tanh" | "clip" | "fold";
  crush?: { bits: number; rate: number };
  /** Ring modulation, for metal and machine colors */
  ring?: { freq: Curve; mix: number };
  /** A short delay with feedback: pipes, flanging, metal resonance */
  comb?: { time: Curve; feedback?: number; mix: number };
  /** Amplitude modulation: rate Hz, depth 0-1, irregular 0-1 for something less mechanical */
  tremolo?: { rate: number; depth: number; irregular?: number };
  /** Pitch modulation: rate Hz, depth in cents */
  vibrato?: { rate: number; depth: number };
  pan?: Curve;
  /** noise: decorrelate left and right, 0-1 */
  width?: number;
  /** Milliseconds between the ears */
  widen?: number;
  /** Plays the layer backward: swells and reversed tails */
  reverse?: boolean;

  // modal and friction
  material?: ModalMaterial;
  shape?: ModalShape;
  /** Exact modes: replaces what size, shape and material would give */
  modes?: ModalMode[];
  modeCount?: number;
  /** Proportions of a plate or box */
  aspect?: number;
  /** Random detune of modes, as a fraction. Voice: pitch jitter per period */
  jitter?: number;
  /** Multiply the loss factor or the base damping of the material */
  lossScale?: number;
  dampScale?: number;
  /** Multiply every decay time */
  ringTime?: number;
  /** How fast modes weaken as they rise: low is bright and hard, high is dull */
  brightness?: number;
  /** Milliseconds of contact: short is a hard hit, long is a soft one */
  contact?: number;
  /** Hits as [seconds from layer start, force] */
  strikes?: [number, number][];

  // grains, bubbles and friction
  /** Events per second */
  rate?: Curve;
  freqRange?: [number, number];
  grainDecay?: [number, number];
  grainGain?: [number, number];
  /** 0 pings, 1 noise bursts */
  grainNoise?: number;
  /** Bubble radius in millimeters */
  bubbleRadius?: [number, number];
  rise?: number;
  pressure?: Curve;
  irregular?: number;
  scrape?: number;

  // voice
  /** Vocal tract size: 1 adult, 0.4 a giant, 1.6 a small creature */
  tract?: number;
  vowels?: [number, string][];
  /** Period doubling, 0-1: growl and strain */
  rough?: Curve;
  breath?: Curve;
  shimmer?: number;

  // string
  pluck?: number;
}

export interface SoundDef {
  id: string;
  name: string;
  /** Seconds */
  duration: number;
  layers: SoundLayer[];
  /** A room: early reflections and a tail that dies faster in the highs. `size` is its width in meters */
  reverb?: { mix: number; decay: number; predelay?: number; damping?: number; size?: number; early?: number; dry?: number };
  delay?: { time: number; feedback: number; mix: number; tone?: number };
  /** Master tone shaping, Hz (0 = off) */
  lowcut?: number;
  highcut?: number;
  eq?: FilterSpec[];
  compress?: { threshold: number; ratio: number; attack?: number; release?: number };
  /** Meters from the listener: air absorbs the highs */
  distance?: number;
  /** A source moving past the listener: Doppler, level and panning from real geometry */
  pass?: { speed: number; closest?: number; at?: number; direction?: number };
  /** 0 mono, 1 unchanged, above 1 wider */
  width?: number;
  /** Peak in dBFS after normalizing (default -1) */
  peak?: number;
  seed?: number;
  /** Real samples imported from an audio pack (base64), played verbatim by renderSound. `path` is the pack file it came from. */
  packAudio?: { path: string; base64: string; mime?: string };
}

// ------------------------------------------------------------------ effects (Visualz)
export type Sprite = "soft" | "spark" | "ember" | "smoke" | "fire" | "dust" | "wisp" | "star" | "ring" | "flare" | "square" | "shard" | "rock" | "droplet" | "bubble" | "lightning" | "plasma";

export interface ParticleLayer {
  type: "particles";
  name?: string;
  sprite?: Sprite;
  /** Particles per second while emitting */
  rate?: number;
  /** Particles released at once at `start` */
  burst?: number;
  /** Seconds from the start of the effect */
  start?: number;
  /** Emission length, seconds (default: whole effect) */
  emit?: number;
  /** Particle lifetime [min, max], seconds */
  life?: [number, number];
  shape?: "point" | "sphere" | "ring" | "disc" | "box" | "cone";
  /** Size of the emitter shape in units */
  radius?: number;
  speed?: [number, number];
  /** Main direction (normalized on use); default up */
  direction?: Vec3;
  /** Cone half-angle in degrees (180 = all directions) */
  spread?: number;
  gravity?: number;
  drag?: number;
  /** Curl-noise strength in units/s */
  turbulence?: number;
  /** Size over life, in units */
  size?: Curve;
  /** Random size per particle, 0-1 */
  sizeVar?: number;
  /** Color over life: [t, "#hex"] */
  color?: [number, string][];
  /** density maps the ramp to how thick the sprite is at each pixel: hot core, cool edges */
  colorBy?: "life" | "density";
  /** Opacity over life */
  opacity?: Curve;
  /** Degrees per second [min, max] */
  spin?: [number, number];
  blend?: "add" | "alpha";
  /** Stretch the sprite along its velocity (sparks, rain) */
  stretch?: number;
  /** HDR multiplier for additive glow */
  intensity?: number;
  /** Eats the sprite away with noise as it ages, 0-1 */
  dissolve?: number;
  /** Lights a volume from above, 0-1: smoke, dust and rocks gain form */
  lit?: number;
  /** Bounces at y = 0: 0 stops dead, 0.5 is a rock */
  bounce?: number;
  /** Horizontal speed kept by a bounce */
  friction?: number;
  /** Fades within this height above the ground, to hide the cut */
  groundFade?: number;
  /** Spawns from another layer's particles: smoke behind debris, sparks where embers die */
  follow?: { layer: number; mode: "trail" | "death" };
}

export type VfxPattern = "solid" | "noise" | "streaks" | "flame" | "energy" | "cells" | "rings" | "swirl";

/** How a mesh surface looks: a noise pattern that scrolls, eroded over time. */
export interface VfxSurface {
  pattern?: VfxPattern;
  /** Repeats [around, along] */
  tile?: [number, number];
  /** Scroll speed [around, along], per second */
  scroll?: [number, number];
  /** Erosion over life, 0 whole, 1 gone */
  dissolve?: Curve;
  /** Width of the hot rim left by the erosion */
  edge?: number;
  /** Glow where a shell turns away from the camera; negative glows at the center */
  fresnel?: number;
  /** Fades the open ends of the mesh or ribbon */
  softEnds?: number;
  blend?: "add" | "alpha";
  /** Vertex push along the normal from the noise, in units */
  wobble?: number;
}

/** A keyed transform: same data as an Animatorz keyframe, time in seconds from the layer's start. */
export interface VfxKey {
  time: number;
  position?: Vec3;
  rotation?: Vec3;
  scale?: Vec3;
  easing?: Easing;
}

export interface MeshFxLayer extends VfxSurface {
  type: "shockwave" | "slash" | "beam" | "lightning" | "flash" | "light";
  name?: string;
  start?: number;
  length?: number;
  color?: [number, string][];
  intensity?: number;
  /** shockwave and flash: radius over life; slash: arc radius */
  radius?: Curve;
  /** slash: arc angle and thickness; shockwave: ring thickness (0-1) */
  arc?: number;
  thickness?: number;
  /** Orientation in degrees */
  rotation?: Vec3;
  /** beam and lightning: end point, relative to the effect origin */
  to?: Vec3;
  /** lightning: jaggedness and branches */
  jitter?: number;
  branches?: number;
  opacity?: Curve;
}

/** A 3D shape that is part of the effect, animated with keys: tornadoes, domes, spikes, swirls, summoned props. */
export interface ShellLayer extends VfxSurface {
  type: "mesh";
  name?: string;
  start?: number;
  length?: number;
  /** lathe follows `profile`; custom is built from `shapes` */
  shape: "ring" | "tube" | "cone" | "dome" | "sphere" | "tornado" | "disc" | "spike" | "crown" | "lathe" | "custom";
  radius?: number;
  height?: number;
  /** Turns of twist from bottom to top */
  twist?: number;
  segments?: number;
  /** Radius 0-1 over height 0-1 */
  profile?: Curve;
  /** Solid shapes, same fields as add_shapes */
  shapes?: Partial<MeshShape>[];
  keys?: VfxKey[];
  /** Constant rotation in degrees per second */
  spin?: Vec3;
  color?: [number, string][];
  opacity?: Curve;
  intensity?: number;
}

/** A ribbon drawn along a path, with a head that runs ahead and a tail that fades. */
export interface TrailLayer extends VfxSurface {
  type: "trail";
  name?: string;
  start?: number;
  length?: number;
  /** Control points, smoothed */
  path?: Vec3[];
  helix?: { radius: number; turns: number; height: number };
  arc?: { radius: number; angle: number; rotation?: Vec3 };
  /** Copies turned around the Y axis */
  count?: number;
  /** Width along the ribbon, head at 0 */
  width?: Curve;
  /** Share of the path the ribbon covers at once, 0-1 */
  tail?: number;
  /** How the head moves over the layer's life */
  easing?: Easing;
  facing?: "camera" | "flat";
  color?: [number, string][];
  opacity?: Curve;
  intensity?: number;
}

/** A mark on the ground: scorch, cracks, a rune circle. */
export interface DecalLayer extends VfxSurface {
  type: "decal";
  name?: string;
  start?: number;
  length?: number;
  mark: "scorch" | "crack" | "splat" | "rune" | "ring";
  radius?: number;
  color?: [number, string][];
  opacity?: Curve;
  intensity?: number;
  rotation?: number;
}

export type EffectLayer = ParticleLayer | MeshFxLayer | ShellLayer | TrailLayer | DecalLayer;

export interface EffectDef {
  id: string;
  name: string;
  duration: number;
  loop?: boolean;
  layers: EffectLayer[];
  seed?: number;
}

export type Studio = "model" | "animatorz" | "soundz" | "visualz" | "roblox";

export interface ProjectMeta {
  id: string;
  name: string;
  description: string;
  tags: string[];
  createdAt: number;
  updatedAt: number;
  /** Extra models of one project share this id: the first model's project id. */
  collectionId?: string;
  /** The project name shared by every model of the collection. */
  collectionName?: string;
}

export interface ProjectSettings {
  /** Roblox studs per voxel when exporting as Parts. */
  studsPerVoxel: number;
  /** Build mode of the asset (default pixel). */
  mode?: AssetMode;
  /** Workspace the asset was last open in */
  studio?: Studio;
}

export interface Project {
  agentContext?: AgentContext;
  meta: ProjectMeta;
  parts: Part[];
  animations: AnimationClip[];
  /** Saved swatches (24-bit colors). */
  palette: number[];
  settings: ProjectSettings;
  /** Imported mesh (Animatorz) */
  model?: ImportedModel;
  sounds?: SoundDef[];
  effects?: EffectDef[];
  /** Procedural textures authored in this project (referenced by shape materials). */
  textures?: CustomTexture[];
}

/** A complete procedural texture: colour map and matching normal map, stored as data URLs. */
export interface CustomTexture {
  id: string;
  name: string;
  preset: string;
  width: number;
  height: number;
  map: string;
  normalMap?: string;
  createdAt: number;
}

/** JSON on disk */
export interface ProjectFile {
  agentContext?: AgentContext;
  format: "creatorz";
  version: 1;
  meta: ProjectMeta;
  palette: number[];
  settings: ProjectSettings;
  parts: {
    id: string;
    name: string;
    parentId: string | null;
    pivot: Vec3;
    tail?: Vec3;
    visible: boolean;
    locked: boolean;
    /** flat [x, y, z, value, ...] where value = materialIndex * 2^24 + rgb */
    voxels: number[];
    shapes?: MeshShape[];
  }[];
  animations: AnimationClip[];
  /** Typed arrays stored as base64 */
  model?: ModelFile;
  sounds?: SoundDef[];
  effects?: EffectDef[];
  textures?: CustomTexture[];
}

export interface ModelFile {
  source: string;
  materials: ModelMaterial[];
  meshes: {
    id: string;
    name: string;
    partId: string | null;
    positions: string;
    normals: string;
    uvs?: string;
    colors?: string;
    indices: string;
    groups: ModelMesh["groups"];
    skin?: { id: string; joints: string[]; indices: string; weights: string };
  }[];
}

export interface ProjectSummary {
  id: string;
  name: string;
  description: string;
  collectionId?: string;
  collectionName?: string;
  updatedAt: number;
  createdAt: number;
  voxels: number;
  parts: number;
  animations: number;
  mode?: AssetMode;
  shapes?: number;
  studio?: Studio;
  /** Triangles of the imported model, sound and effect counts */
  triangles?: number;
  sounds?: number;
  effects?: number;
  thumbnail?: string;
}
