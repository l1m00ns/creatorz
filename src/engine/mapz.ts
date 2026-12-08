/**
 * Mapz: deterministic full-map generation.
 *
 * The same seed always gives the same heightfield, props, spawns and Luau build. The 3D simulator
 * and the exported Roblox script read the same data, so what you see is what Studio builds.
 */

export type MapzBiome = "grassland" | "desert" | "snow" | "volcanic" | "swamp";
export type MapzWater = "auto" | "water" | "lava" | "none";
export type MapzWeather = "clear" | "fog" | "rain" | "snow" | "ash";
export type MapzPropKind = "tree" | "pine" | "palm" | "cactus" | "rock" | "deadTree" | "crystal" | "ruin" | "spawn";

export interface MapzOptions {
  seed: number;
  /** Blocks per side. One block = 4 studs. */
  size: number;
  biome: MapzBiome;
  /** 0..1 relief height. */
  hills: number;
  /** 0..1 high-frequency detail. */
  roughness: number;
  /** 0..1 terrace/mesa blending. */
  terraces: number;
  /** 0..1 fraction of the map below the water line. */
  water: number;
  waterType: MapzWater;
  /** 0..1 master density for trees, rocks and ruins. */
  props: number;
  /** 0..1 tree multiplier. */
  trees: number;
  /** 0..1 rock multiplier. */
  rocks: number;
  /** 0..1 ruin multiplier. */
  ruins: number;
  island: boolean;
  river: boolean;
  arena: boolean;
  /** 0..8 spawn locations. */
  spawns: number;
  boundary: boolean;
  timeOfDay: number;
  weather: MapzWeather;
  /** Fill each column from the ground instead of only the surface layer. */
  solid: boolean;
}

export interface MapzHeightmap {
  size: number;
  heights: Float32Array;
  min: number;
  max: number;
}

export interface MapzProp {
  kind: MapzPropKind;
  /** Block coordinates; the simulator converts to world studs. */
  bx: number;
  bz: number;
  /** Height in the same units as the heightmap. */
  y: number;
  scale: number;
  rot: number;
}

export interface MapzStats {
  blocks: number;
  vertices: number;
  triangles: number;
  props: number;
  trees: number;
  rocks: number;
  codeBytes: number;
  estimatedParts: number;
}

export const MAPZ_HEIGHT_SCALE = 20;
export const MAPZ_BLOCK = 4;

export const MAPZ_DEFAULTS: MapzOptions = {
  seed: 4821,
  size: 192,
  biome: "grassland",
  hills: 0.55,
  roughness: 0.5,
  terraces: 0,
  water: 0.3,
  waterType: "auto",
  props: 0.55,
  trees: 0.8,
  rocks: 0.6,
  ruins: 0.15,
  island: true,
  river: false,
  arena: false,
  spawns: 4,
  boundary: true,
  timeOfDay: 14.5,
  weather: "clear",
  solid: true,
};

export function mapzOptions(patch: Partial<MapzOptions> = {}): MapzOptions {
  return { ...MAPZ_DEFAULTS, ...patch };
}

export const MAPZ_PRESETS: { id: string; label: string; hint: string; opts: Partial<MapzOptions> }[] = [
  {
    id: "arena",
    label: "Blade Ball arena",
    hint: "A flat disc, a raised rim, a void and spawn pads. No trees, no noise.",
    opts: { biome: "grassland", size: 96, hills: 0.04, roughness: 0.1, terraces: 0, water: 0, waterType: "none", props: 0.04, trees: 0, rocks: 0, ruins: 0, island: false, river: false, arena: true, spawns: 4, boundary: true, timeOfDay: 15, weather: "clear" },
  },
  {
    id: "island",
    label: "Tropical island",
    hint: "A rounded island, a lagoon, palms, rocks and a river mouth.",
    opts: { biome: "grassland", size: 192, hills: 0.5, roughness: 0.45, terraces: 0, water: 0.36, waterType: "auto", props: 0.6, trees: 0.95, rocks: 0.55, ruins: 0.08, island: true, river: true, arena: false, spawns: 4, boundary: true, timeOfDay: 15.5, weather: "clear" },
  },
  {
    id: "canyon",
    label: "Desert canyon",
    hint: "Layered mesas, a carved river, sandstone, cacti and ruins.",
    opts: { biome: "desert", size: 224, hills: 0.78, roughness: 0.55, terraces: 0.65, water: 0.12, waterType: "auto", props: 0.4, trees: 0.35, rocks: 0.8, ruins: 0.35, island: false, river: true, arena: false, spawns: 4, boundary: true, timeOfDay: 17, weather: "clear" },
  },
  {
    id: "peaks",
    label: "Snow peaks",
    hint: "High ridges, frozen lakes, pines, exposed rock and snowfall.",
    opts: { biome: "snow", size: 224, hills: 0.9, roughness: 0.72, terraces: 0.08, water: 0.18, waterType: "auto", props: 0.5, trees: 0.6, rocks: 0.7, ruins: 0.04, island: false, river: false, arena: false, spawns: 4, boundary: true, timeOfDay: 11, weather: "snow" },
  },
  {
    id: "ash",
    label: "Volcanic wastes",
    hint: "Basalt ridges, lava pools, dead trees, crystals and ash fog.",
    opts: { biome: "volcanic", size: 224, hills: 0.72, roughness: 0.65, terraces: 0.18, water: 0.14, waterType: "lava", props: 0.4, trees: 0.2, rocks: 0.75, ruins: 0.22, island: false, river: true, arena: false, spawns: 4, boundary: true, timeOfDay: 19, weather: "ash" },
  },
  {
    id: "bayou",
    label: "Swamp bayou",
    hint: "Low islands, broad water, dead trunks, fog and a slow river.",
    opts: { biome: "swamp", size: 192, hills: 0.25, roughness: 0.6, terraces: 0, water: 0.45, waterType: "auto", props: 0.65, trees: 0.9, rocks: 0.35, ruins: 0.2, island: true, river: true, arena: false, spawns: 4, boundary: true, timeOfDay: 7, weather: "fog" },
  },
];

const BIOME_COLORS: Record<MapzBiome, { low: string; mid: string; high: string; rock: string; water: string; foliage: string }> = {
  grassland: { low: "#4f7a3a", mid: "#5f8f45", high: "#7d8d69", rock: "#6b6b63", water: "#2f6f9f", foliage: "#3d7c45" },
  desert: { low: "#c4a061", mid: "#d0ae6c", high: "#a67d48", rock: "#8a6a45", water: "#3f7f8f", foliage: "#6d8a4a" },
  snow: { low: "#dfe8f0", mid: "#eef4f9", high: "#a3b2c2", rock: "#7c8794", water: "#7fb6d9", foliage: "#4c6b54" },
  volcanic: { low: "#3a3238", mid: "#4a3d42", high: "#211d22", rock: "#1d1a1f", water: "#c2410c", foliage: "#593b2f" },
  swamp: { low: "#40564a", mid: "#4c6353", high: "#2c3c33", rock: "#5a5448", water: "#3d5a4a", foliage: "#4f6b46" },
};

const BIOME_MATERIAL: Record<MapzBiome, { low: string; high: string; rock: string }> = {
  grassland: { low: "Grass", high: "LeafyGrass", rock: "Slate" },
  desert: { low: "Sand", high: "Sandstone", rock: "Rock" },
  snow: { low: "Snow", high: "Glacier", rock: "Slate" },
  volcanic: { low: "Basalt", high: "CrackedLava", rock: "Basalt" },
  swamp: { low: "Mud", high: "Grass", rock: "Slate" },
};

function hash(seed: number, x: number, y: number) {
  let h = seed ^ (x * 374761393) ^ (y * 668265263);
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

const smooth = (t: number) => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const round = (n: number, p = 3) => Math.round(n * 10 ** p) / 10 ** p;

function valueNoise(seed: number, x: number, y: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = smooth(x - xi);
  const yf = smooth(y - yi);
  const a = hash(seed, xi, yi);
  const b = hash(seed, xi + 1, yi);
  const c = hash(seed, xi, yi + 1);
  const d = hash(seed, xi + 1, yi + 1);
  return lerp(lerp(a, b, xf), lerp(c, d, xf), yf);
}

function fbm(seed: number, x: number, y: number, octaves: number) {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let freq = 1;
  for (let o = 0; o < octaves; o++) {
    sum += valueNoise(seed + o * 101, x * freq, y * freq) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

export function generateHeightmap(o: MapzOptions): MapzHeightmap {
  const n = clamp(Math.round(o.size), 32, 512);
  const heights = new Float32Array(n * n);
  let min = Infinity;
  let max = -Infinity;
  const cx = (n - 1) / 2;
  const octaves = 3 + Math.round(clamp(o.roughness, 0, 1) * 4);
  const arenaRadius = n * 0.42;

  for (let z = 0; z < n; z++) {
    for (let x = 0; x < n; x++) {
      let h: number;
      if (o.arena) {
        const d = Math.hypot(x - cx, z - cx);
        h = d <= arenaRadius ? 0.08 : -0.85;
      } else {
        const u = x / n;
        const v = z / n;
        let base = fbm(o.seed, u * 3.4, v * 3.4, octaves);
        base = Math.pow(base, 1.05 + o.roughness * 0.55);
        h = base * (0.25 + o.hills * 1.35);

        if (o.island) {
          const d = Math.hypot(x - cx, z - cx) / (n * 0.5);
          const edge = Math.max(0, 1 - Math.pow(Math.max(0, d - 0.38) / 0.62, 1.7));
          h = h * edge - (1 - edge) * 0.18;
        }
        if (o.river) {
          const river = Math.abs(fbm(o.seed + 91, u * 2.2, v * 2.2, 3) - 0.5);
          h -= Math.max(0, 0.09 - river) * 2.4;
        }
        if (o.terraces > 0.01) {
          const steps = 2 + Math.round((1 - o.terraces) * 10);
          const quantized = Math.floor(h * steps) / steps;
          h = lerp(h, quantized, clamp(o.terraces, 0, 1));
        }
        if (x === 0 || z === 0 || x === n - 1 || z === n - 1) h *= o.island ? 0.1 : 0.8;
      }
      h = clamp(h, -1, 2.2);
      heights[z * n + x] = h;
      min = Math.min(min, h);
      max = Math.max(max, h);
    }
  }
  return { size: n, heights, min, max };
}

export function sample(h: MapzHeightmap, x: number, z: number) {
  const ix = clamp(Math.round(x), 0, h.size - 1);
  const iz = clamp(Math.round(z), 0, h.size - 1);
  return h.heights[iz * h.size + ix];
}

export function mapzWaterLevel(o: MapzOptions, h: MapzHeightmap) {
  if (o.arena || o.water <= 0.001 || o.waterType === "none") return h.min - 1;
  return h.min + (h.max - h.min) * clamp(o.water, 0, 1);
}

export function mapzFluid(o: MapzOptions): "water" | "lava" | null {
  if (o.arena || o.water <= 0.001 || o.waterType === "none") return null;
  if (o.waterType === "lava") return "lava";
  if (o.waterType === "water") return "water";
  return o.biome === "volcanic" ? "lava" : "water";
}

export function mapzColor(o: MapzOptions, h: MapzHeightmap, v: number): string {
  const b = BIOME_COLORS[o.biome];
  const water = mapzWaterLevel(o, h);
  if (v < water) return b.water;
  const t = (v - h.min) / Math.max(0.0001, h.max - h.min);
  if (o.biome === "snow") return t > 0.72 ? b.high : t > 0.3 ? b.mid : b.low;
  if (o.biome === "volcanic") return t > 0.7 ? b.high : t > 0.3 ? b.mid : b.low;
  return t > 0.72 ? b.high : t > 0.4 ? b.mid : b.low;
}

export function mapzFoliageColor(o: MapzOptions) {
  return BIOME_COLORS[o.biome].foliage;
}

export function mapzRockColor(o: MapzOptions) {
  return BIOME_COLORS[o.biome].rock;
}

export function mapzWaterColor(o: MapzOptions) {
  return BIOME_COLORS[o.biome].water;
}

function propRng(seed: number, i: number, salt = 0) {
  return hash(seed + salt * 7919, i * 3 + 1, i * 7 + 13);
}

/** Deterministic props, spawns and ruin clusters, placed only on land. */
export function generateProps(o: MapzOptions, h: MapzHeightmap): MapzProp[] {
  const n = h.size;
  const water = mapzWaterLevel(o, h);
  const relief = Math.max(0.001, h.max - water);
  const out: MapzProp[] = [];
  const used = new Set<string>();
  const key = (x: number, z: number) => `${x},${z}`;
  const land = (x: number, z: number) => sample(h, x, z) > water + 0.008;
  const slope = (x: number, z: number) => {
    const v = sample(h, x, z);
    return Math.abs(sample(h, x + 1, z) - v) + Math.abs(sample(h, x, z + 1) - v);
  };

  const spawnCount = clamp(Math.round(o.spawns), 0, 8);
  if (spawnCount > 0) {
    const radius = o.arena ? n * 0.28 : n * 0.22;
    for (let i = 0; i < spawnCount; i++) {
      const angle = (i / spawnCount) * Math.PI * 2 - Math.PI / 2;
      let bx = Math.round(n / 2 + Math.cos(angle) * radius);
      let bz = Math.round(n / 2 + Math.sin(angle) * radius);
      if (!o.arena) {
        let tries = 0;
        while (!land(bx, bz) && tries++ < 20) {
          bx = Math.round(n / 2 + Math.cos(angle) * radius * (tries / 20));
          bz = Math.round(n / 2 + Math.sin(angle) * radius * (tries / 20));
        }
      }
      out.push({ kind: "spawn", bx, bz, y: o.arena ? 0.4 : sample(h, bx, bz), scale: 1, rot: (angle * 180) / Math.PI });
    }
  }

  if (o.arena) return out;

  const area = n * n;
  const treeCount = Math.min(1200, Math.round(area * 0.03 * o.props * clamp(o.trees, 0, 1)));
  const rockCount = Math.min(900, Math.round(area * 0.018 * o.props * clamp(o.rocks, 0, 1)));
  const ruinCount = Math.min(80, Math.round(area * 0.003 * o.props * clamp(o.ruins, 0, 1)));

  const pickTree = (bx: number, bz: number): MapzPropKind => {
    const v = sample(h, bx, bz);
    const nearWater = v < water + relief * 0.08;
    if (o.biome === "snow") return "pine";
    if (o.biome === "desert") return nearWater ? "palm" : "cactus";
    if (o.biome === "volcanic") return propRng(o.seed, bx * 31 + bz, 4) < 0.14 ? "crystal" : "deadTree";
    if (nearWater && (o.biome === "grassland" || o.biome === "swamp")) return "palm";
    return "tree";
  };

  for (let i = 0; i < treeCount; i++) {
    const bx = Math.floor(propRng(o.seed, i, 1) * n);
    const bz = Math.floor(propRng(o.seed, i, 2) * n);
    if (!land(bx, bz) || slope(bx, bz) > 0.22 || used.has(key(bx, bz))) continue;
    used.add(key(bx, bz));
    out.push({
      kind: pickTree(bx, bz),
      bx,
      bz,
      y: sample(h, bx, bz),
      scale: 0.72 + propRng(o.seed, i, 3) * 0.7,
      rot: Math.floor(propRng(o.seed, i, 4) * 360),
    });
  }

  for (let i = 0; i < rockCount; i++) {
    const bx = Math.floor(propRng(o.seed, i, 6) * n);
    const bz = Math.floor(propRng(o.seed, i, 7) * n);
    if (!land(bx, bz) || used.has(key(bx, bz))) continue;
    used.add(key(bx, bz));
    out.push({
      kind: "rock",
      bx,
      bz,
      y: sample(h, bx, bz),
      scale: 0.5 + propRng(o.seed, i, 8) * 1.6,
      rot: Math.floor(propRng(o.seed, i, 9) * 360),
    });
  }

  for (let i = 0; i < ruinCount; i++) {
    const bx = Math.floor(propRng(o.seed, i, 11) * n);
    const bz = Math.floor(propRng(o.seed, i, 12) * n);
    if (!land(bx, bz) || slope(bx, bz) > 0.3) continue;
    const columns = 1 + Math.floor(propRng(o.seed, i, 13) * 3);
    for (let c = 0; c < columns; c++) {
      const ox = Math.round((propRng(o.seed, i * 5 + c, 14) - 0.5) * 12);
      const oz = Math.round((propRng(o.seed, i * 5 + c, 15) - 0.5) * 12);
      const x = clamp(bx + ox, 1, n - 2);
      const z = clamp(bz + oz, 1, n - 2);
      if (!land(x, z) || used.has(key(x, z))) continue;
      used.add(key(x, z));
      out.push({
        kind: "ruin",
        bx: x,
        bz: z,
        y: sample(h, x, z),
        scale: 0.7 + propRng(o.seed, i * 7 + c, 16) * 0.8,
        rot: Math.floor(propRng(o.seed, i * 7 + c, 17) * 360),
      });
    }
  }

  return out;
}

export function mapzStats(o: MapzOptions, h: MapzHeightmap, props: MapzProp[], code: string): MapzStats {
  const kinds = props.reduce((m, p) => ((m[p.kind] = (m[p.kind] ?? 0) + 1), m), {} as Record<MapzPropKind, number>);
  const estimatedParts =
    (kinds.spawn ?? 0) +
    (kinds.tree ?? 0) * 5 +
    (kinds.pine ?? 0) * 6 +
    (kinds.palm ?? 0) * 7 +
    (kinds.cactus ?? 0) * 3 +
    (kinds.deadTree ?? 0) * 3 +
    (kinds.crystal ?? 0) * 2 +
    (kinds.rock ?? 0) +
    (kinds.ruin ?? 0) * 2 +
    (o.boundary ? 4 : 0);
  return {
    blocks: h.size * h.size,
    vertices: h.size * h.size,
    triangles: (h.size - 1) * (h.size - 1) * 2,
    props: props.length,
    trees: (kinds.tree ?? 0) + (kinds.pine ?? 0) + (kinds.palm ?? 0) + (kinds.cactus ?? 0) + (kinds.deadTree ?? 0),
    rocks: (kinds.rock ?? 0) + (kinds.crystal ?? 0),
    codeBytes: new TextEncoder().encode(code).length,
    estimatedParts,
  };
}

const arr = (a: number[]) => a.map((n) => round(n)).join(",");
const luaNum = (n: number) => (Number.isInteger(n) ? String(n) : String(round(n)));

/** Complete Studio builder: terrain, fluid, props, spawns, boundary, lighting and atmosphere. */
export function mapzLua(o: MapzOptions, h: MapzHeightmap, givenProps?: MapzProp[]): string {
  const n = h.size;
  const block = MAPZ_BLOCK;
  const hs = MAPZ_HEIGHT_SCALE;
  const water = mapzWaterLevel(o, h);
  const fluid = mapzFluid(o);
  const props = givenProps ?? generateProps(o, h);
  const mat = BIOME_MATERIAL[o.biome];
  const rows: string[] = [];
  for (let z = 0; z < n; z++) {
    const row: number[] = [];
    for (let x = 0; x < n; x++) row.push(sample(h, x, z));
    rows.push(`{${arr(row)}}`);
  }
  const byKind = new Map<MapzPropKind, MapzProp[]>();
  for (const p of props) byKind.set(p.kind, [...(byKind.get(p.kind) ?? []), p]);
  const propTable = (kind: MapzPropKind) =>
    `{${(byKind.get(kind) ?? []).map((p) => `{${luaNum(p.bx)},${luaNum(p.bz)},${round(p.y)},${round(p.scale, 2)},${Math.round(p.rot)}}`).join(",")}}`;

  const fluidBlock = fluid
    ? `Terrain:FillBlock(CFrame.new(wx, (WATER + y) / 2, wz), Vector3.new(BLOCK, math.max(0.4, WATER - y), BLOCK), Enum.Material.${fluid === "lava" ? "CrackedLava" : "Water"})`
    : "-- no fluid at this water level";

  const weatherLua: Record<MapzWeather, { fog: number; density: number; brightness: number }> = {
    clear: { fog: 2.4, density: 0.22, brightness: 2.2 },
    fog: { fog: 0.85, density: 0.52, brightness: 1.8 },
    rain: { fog: 1.25, density: 0.44, brightness: 1.5 },
    snow: { fog: 1.4, density: 0.36, brightness: 2.1 },
    ash: { fog: 1.05, density: 0.5, brightness: 1.2 },
  };
  const wx = weatherLua[o.weather];
  const arenaCode = `-- Arena: flat disc, raised rim, spawn pads and a void.
local radius = SIZE * BLOCK * 0.42
local center = (SIZE * BLOCK) / 2
for x = 0, SIZE - 1 do
  for z = 0, SIZE - 1 do
    local wx, wz = x * BLOCK + BLOCK / 2, z * BLOCK + BLOCK / 2
    local d = math.sqrt((wx - center) ^ 2 + (wz - center) ^ 2)
    if d <= radius then
      Terrain:FillBlock(CFrame.new(wx, 4, wz), Vector3.new(BLOCK, 8, BLOCK), Enum.Material.Grass)
      if d > radius - BLOCK * 2 then
        Terrain:FillBlock(CFrame.new(wx, 7, wz), Vector3.new(BLOCK, 10, BLOCK), Enum.Material.Slate)
      end
    end
  end
end`;
  const terrainCode = o.arena
    ? arenaCode
    : `for x = 0, SIZE - 1 do
  for z = 0, SIZE - 1 do
    local y = heightAt(x, z) * HS
    local wx, wz = x * BLOCK + BLOCK / 2, z * BLOCK + BLOCK / 2
    if y < WATER then
      Terrain:FillBlock(CFrame.new(wx, math.max(2, y / 2), wz), Vector3.new(BLOCK, math.max(4, y), BLOCK), Enum.Material.${o.biome === "grassland" || o.biome === "swamp" ? "Mud" : mat.low})
      ${fluidBlock}
    else
      local material = Enum.Material.${mat.low}
      if y > WATER + (${luaNum((h.max - water) * hs)} * 0.55) then material = Enum.Material.${mat.high} end
      local height = ${o.solid ? "math.max(4, y)" : "4"}
      Terrain:FillBlock(CFrame.new(wx, y - height / 2, wz), Vector3.new(BLOCK, height, BLOCK), material)
    end
  end
end`;

  return `-- Creatorz · Mapz 3D
-- ${o.biome} · ${n}×${n} blocks (${n * block} studs) · seed ${o.seed}
-- Run in the Studio Command Bar, or paste into a Script and run it once.
local Terrain = workspace.Terrain
local Lighting = game:GetService("Lighting")

Terrain:Clear()
for _, old in workspace:GetChildren() do
  if old:GetAttribute("Mapz") then old:Destroy() end
end

local SIZE = ${n}
local BLOCK = ${block}
local HS = ${hs}
local WATER = ${round(water * hs)}
local seed = ${o.seed}
local heights = {
${rows.join(",\n")}
}

local function heightAt(x, z)
  if x < 0 or z < 0 or x >= SIZE or z >= SIZE then return WATER / HS - 1 end
  return heights[z + 1][x + 1]
end

local center = (SIZE * BLOCK) / 2
${terrainCode}

-- Props
local Props = Instance.new("Folder")
Props.Name = "MapzProps"
Props:SetAttribute("Mapz", true)
Props.Parent = workspace

local function newPart(size, cf, color, material, shape, collide)
  local p = Instance.new("Part")
  p.Size = size
  p.CFrame = cf
  p.Color = color
  p.Material = material
  p.Shape = shape or Enum.PartType.Block
  p.Anchored = true
  p.CanCollide = collide ~= false
  p.TopSurface = Enum.SurfaceType.Smooth
  p.BottomSurface = Enum.SurfaceType.Smooth
  p.Parent = Props
  return p
end

local function pos(bx, bz, y)
  return CFrame.new(bx * BLOCK + BLOCK / 2, y * HS, bz * BLOCK + BLOCK / 2)
end

local function tree(bx, bz, y, s, r)
  local root = pos(bx, bz, y) * CFrame.Angles(0, math.rad(r), 0)
  newPart(Vector3.new(1.2 * s, 7 * s, 1.2 * s), root * CFrame.new(0, 3.5 * s, 0), Color3.fromRGB(96, 68, 44), Enum.Material.Wood)
  for i = 0, 2 do
    newPart(Vector3.new((7 - i * 1.5) * s, (5 - i) * s, (7 - i * 1.5) * s), root * CFrame.new(0, (7 + i * 2.2) * s, 0), Color3.fromRGB(58, 122, 64), Enum.Material.LeafyGrass, Enum.PartType.Ball, false)
  end
end

local function pine(bx, bz, y, s, r)
  local root = pos(bx, bz, y) * CFrame.Angles(0, math.rad(r), 0)
  newPart(Vector3.new(1 * s, 8 * s, 1 * s), root * CFrame.new(0, 4 * s, 0), Color3.fromRGB(80, 58, 40), Enum.Material.Wood)
  for i = 0, 2 do
    newPart(Vector3.new((6 - i * 1.4) * s, (4 - i * 0.7) * s, (6 - i * 1.4) * s), root * CFrame.new(0, (7 + i * 2.4) * s, 0), Color3.fromRGB(42, 88, 58), Enum.Material.LeafyGrass, Enum.PartType.Ball, false)
  end
end

local function palm(bx, bz, y, s, r)
  local root = pos(bx, bz, y) * CFrame.Angles(0, math.rad(r), 0)
  newPart(Vector3.new(1 * s, 9 * s, 1 * s), root * CFrame.new(0, 4.5 * s, 0), Color3.fromRGB(112, 82, 54), Enum.Material.Wood)
  for i = 0, 4 do
    local a = (i / 5) * math.pi * 2
    local leaf = root * CFrame.new(math.cos(a) * 3 * s, 9 * s, math.sin(a) * 3 * s) * CFrame.Angles(0, -a, math.rad(22))
    newPart(Vector3.new(7 * s, 0.35 * s, 1.6 * s), leaf, Color3.fromRGB(64, 132, 70), Enum.Material.LeafyGrass, Enum.PartType.Block, false)
  end
end

local function cactus(bx, bz, y, s, r)
  local root = pos(bx, bz, y) * CFrame.Angles(0, math.rad(r), 0)
  newPart(Vector3.new(2 * s, 5 * s, 2 * s), root * CFrame.new(0, 2.5 * s, 0), Color3.fromRGB(74, 118, 62), Enum.Material.Grass)
  newPart(Vector3.new(1 * s, 2.4 * s, 1 * s), root * CFrame.new(1.4 * s, 3.2 * s, 0), Color3.fromRGB(74, 118, 62), Enum.Material.Grass)
end

local function rock(bx, bz, y, s, r)
  newPart(Vector3.new(3.4 * s, 2.2 * s, 3 * s), pos(bx, bz, y) * CFrame.Angles(0, math.rad(r), 0) * CFrame.new(0, 0.9 * s, 0), Color3.fromRGB(112, 108, 100), Enum.Material.Slate, Enum.PartType.Ball)
end

local function deadTree(bx, bz, y, s, r)
  local root = pos(bx, bz, y) * CFrame.Angles(0, math.rad(r), 0)
  newPart(Vector3.new(1 * s, 7 * s, 1 * s), root * CFrame.new(0, 3.5 * s, 0), Color3.fromRGB(64, 50, 42), Enum.Material.Wood)
  newPart(Vector3.new(3 * s, 0.5 * s, 0.5 * s), root * CFrame.new(1.2 * s, 5 * s, 0) * CFrame.Angles(0, 0, math.rad(-28)), Color3.fromRGB(64, 50, 42), Enum.Material.Wood, Enum.PartType.Block, false)
  newPart(Vector3.new(2.4 * s, 0.4 * s, 0.4 * s), root * CFrame.new(-1 * s, 6 * s, 0) * CFrame.Angles(0, 0, math.rad(30)), Color3.fromRGB(64, 50, 42), Enum.Material.Wood, Enum.PartType.Block, false)
end

local function crystal(bx, bz, y, s, r)
  newPart(Vector3.new(1.8 * s, 4 * s, 1.8 * s), pos(bx, bz, y) * CFrame.Angles(0, math.rad(r), 0) * CFrame.new(0, 1.6 * s, 0), Color3.fromRGB(90, 220, 255), Enum.Material.Neon, Enum.PartType.Ball)
end

local function ruin(bx, bz, y, s, r)
  local root = pos(bx, bz, y) * CFrame.Angles(0, math.rad(r), 0)
  newPart(Vector3.new(3 * s, 8 * s, 3 * s), root * CFrame.new(0, 4 * s, 0), Color3.fromRGB(116, 112, 106), Enum.Material.Slate)
  newPart(Vector3.new(4 * s, 0.7 * s, 4 * s), root * CFrame.new(0, 8.3 * s, 0), Color3.fromRGB(96, 92, 86), Enum.Material.Slate)
end

for _, t in ipairs(${propTable("tree")}) do tree(t[1], t[2], t[3], t[4], t[5]) end
for _, t in ipairs(${propTable("pine")}) do pine(t[1], t[2], t[3], t[4], t[5]) end
for _, t in ipairs(${propTable("palm")}) do palm(t[1], t[2], t[3], t[4], t[5]) end
for _, t in ipairs(${propTable("cactus")}) do cactus(t[1], t[2], t[3], t[4], t[5]) end
for _, t in ipairs(${propTable("rock")}) do rock(t[1], t[2], t[3], t[4], t[5]) end
for _, t in ipairs(${propTable("deadTree")}) do deadTree(t[1], t[2], t[3], t[4], t[5]) end
for _, t in ipairs(${propTable("crystal")}) do crystal(t[1], t[2], t[3], t[4], t[5]) end
for _, t in ipairs(${propTable("ruin")}) do ruin(t[1], t[2], t[3], t[4], t[5]) end

-- Spawns
local Spawns = Instance.new("Folder")
Spawns.Name = "MapzSpawns"
Spawns:SetAttribute("Mapz", true)
Spawns.Parent = workspace
for i, t in ipairs(${propTable("spawn")}) do
  local pad = Instance.new("SpawnLocation")
  pad.Name = "Spawn_" .. i
  pad.Size = Vector3.new(12, 1, 12)
  pad.CFrame = CFrame.new(t[1] * BLOCK + BLOCK / 2, t[3] * HS + 0.5, t[2] * BLOCK + BLOCK / 2)
  pad.Anchored = true
  pad.CanCollide = true
  pad.Neutral = true
  pad.Enabled = true
  pad.Material = Enum.Material.Neon
  pad.Color = Color3.fromRGB(80, 200, 255)
  pad.Parent = Spawns
end

${o.boundary ? `-- Invisible boundary, tall enough for any jump or vehicle.
local walls = Instance.new("Folder")
walls.Name = "MapzBoundary"
walls:SetAttribute("Mapz", true)
walls.Parent = workspace
local wallSize = SIZE * BLOCK
for _, w in ipairs({
  {CFrame.new(wallSize / 2, 100, -2), Vector3.new(wallSize + 8, 200, 4)},
  {CFrame.new(wallSize / 2, 100, wallSize + 2), Vector3.new(wallSize + 8, 200, 4)},
  {CFrame.new(-2, 100, wallSize / 2), Vector3.new(4, 200, wallSize + 8)},
  {CFrame.new(wallSize + 2, 100, wallSize / 2), Vector3.new(4, 200, wallSize + 8)},
}) do
  local wall = Instance.new("Part")
  wall.Size = w[2]
  wall.CFrame = w[1]
  wall.Anchored = true
  wall.CanCollide = true
  wall.Transparency = 1
  wall.Parent = walls
end` : "-- Boundary walls disabled."}

-- Lighting, atmosphere and weather mood.
Lighting.ClockTime = ${luaNum(o.timeOfDay)}
Lighting.Brightness = ${wx.brightness}
Lighting.GlobalShadows = true
Lighting.FogStart = 0
Lighting.FogEnd = SIZE * BLOCK * ${wx.fog}
Lighting.FogColor = Color3.fromRGB(126, 138, 152)
Lighting.OutdoorAmbient = Color3.fromRGB(82, 86, 96)
local atmo = Instance.new("Atmosphere")
atmo.Density = ${wx.density}
atmo.Haze = 1.2
atmo.Glare = 0.1
atmo.Color = Color3.fromRGB(180, 190, 205)
atmo.Decay = Color3.fromRGB(96, 102, 112)
atmo.Parent = Lighting

${fluid === "water" ? `Terrain.WaterColor = Color3.fromRGB(47, 111, 159)
Terrain.WaterTransparency = 0.18
Terrain.WaterWaveSize = 0.35
Terrain.WaterWaveSpeed = 8` : ""}
print(("Mapz built: %d×%d blocks, seed %d"):format(SIZE, SIZE, seed))`;
}
