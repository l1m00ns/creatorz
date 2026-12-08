/**
 * Mapz: deterministic terrain generation.
 *
 * It builds a heightfield (value-noise fBm, optional island falloff and river carve) and emits a
 * complete Luau builder for Roblox Terrain: filled blocks, water, material bands, rocks, trees and
 * spawn pads. No external service, same seed always gives the same map.
 */

export type MapzBiome = "grassland" | "desert" | "snow" | "volcanic" | "swamp";

export interface MapzOptions {
  seed: number;
  /** Blocks per side (each block is 4 studs) */
  size: number;
  biome: MapzBiome;
  /** 0..1 */
  hills: number;
  /** 0..1, fraction of the map under water */
  water: number;
  /** 0..1 */
  props: number;
  island: boolean;
  river: boolean;
}

export interface MapzHeightmap {
  size: number;
  heights: Float32Array;
  min: number;
  max: number;
}

export const MAPZ_PRESETS: { id: string; label: string; hint: string; opts: Partial<MapzOptions> }[] = [
  { id: "arena", label: "Blade Ball arena", hint: "A flat circular arena with walls, spawn pads and a void around it.", opts: { biome: "grassland", size: 64, hills: 0.05, water: 0, island: true, river: false, props: 0.1 } },
  { id: "island", label: "Tropical island", hint: "A rounded island, a lagoon, palms and rocks.", opts: { biome: "grassland", size: 96, hills: 0.45, water: 0.38, island: true, river: false, props: 0.55 } },
  { id: "canyon", label: "Desert canyon", hint: "Layered mesas cut by a river, sandstone and dry brush.", opts: { biome: "desert", size: 96, hills: 0.7, water: 0.16, island: false, river: true, props: 0.35 } },
  { id: "peaks", label: "Snow peaks", hint: "High ridges, frozen lakes, pines and exposed rock.", opts: { biome: "snow", size: 96, hills: 0.85, water: 0.2, island: false, river: false, props: 0.5 } },
  { id: "ash", label: "Volcanic wastes", hint: "Basalt ridges, lava pools and dead trees.", opts: { biome: "volcanic", size: 96, hills: 0.65, water: 0.12, island: false, river: true, props: 0.3 } },
];

const BIOME_COLORS: Record<MapzBiome, { low: [string, string]; high: [string, string]; rock: string; water: string }> = {
  grassland: { low: ["#4f7a3a", "#5f8f45"], high: ["#7b8f6a", "#8d9a7c"], rock: "#6b6b63", water: "#2f6f9f" },
  desert: { low: ["#c4a061", "#d0ae6c"], high: ["#b08952", "#a67d48"], rock: "#8a6a45", water: "#3f7f8f" },
  snow: { low: ["#dfe8f0", "#eef4f9"], high: ["#b9c6d4", "#a3b2c2"], rock: "#7c8794", water: "#7fb6d9" },
  volcanic: { low: ["#3a3238", "#4a3d42"], high: ["#2b252b", "#211d22"], rock: "#1d1a1f", water: "#c2410c" },
  swamp: { low: ["#40564a", "#4c6353"], high: ["#35473d", "#2c3c33"], rock: "#5a5448", water: "#3d5a4a" },
};

function hash(seed: number, x: number, y: number) {
  let h = seed ^ (x * 374761393) ^ (y * 668265263);
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

const smooth = (t: number) => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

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

function fbm(seed: number, x: number, y: number, octaves = 5) {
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
  const n = o.size;
  const heights = new Float32Array(n * n);
  let min = Infinity;
  let max = -Infinity;
  const cx = (n - 1) / 2;
  for (let z = 0; z < n; z++) {
    for (let x = 0; x < n; x++) {
      const u = x / n;
      const v = z / n;
      let h = fbm(o.seed, u * 3.1, v * 3.1, 5);
      h = Math.pow(h, 1.35);
      let edge = 1;
      if (o.island) {
        const d = Math.hypot(x - cx, z - cx) / (n * 0.5);
        edge = Math.max(0, 1 - Math.pow(Math.max(0, d - 0.35) / 0.65, 1.8));
      }
      h *= 0.25 + o.hills * 1.7 * edge;
      if (o.river) {
        const river = Math.abs(fbm(o.seed + 91, u * 2.2, v * 2.2, 3) - 0.5);
        h -= Math.max(0, 0.09 - river) * 2.2;
      }
      if (x === 0 || z === 0 || x === n - 1 || z === n - 1) h *= o.island ? 0.1 : 0.8;
      heights[z * n + x] = h;
      min = Math.min(min, h);
      max = Math.max(max, h);
    }
  }
  return { size: n, heights, min, max };
}

export function sample(h: MapzHeightmap, x: number, z: number) {
  return h.heights[Math.max(0, Math.min(h.size - 1, z)) * h.size + Math.max(0, Math.min(h.size - 1, x))];
}

export function mapzColor(o: MapzOptions, h: MapzHeightmap, v: number) {
  const b = BIOME_COLORS[o.biome];
  const t = (v - h.min) / Math.max(0.0001, h.max - h.min);
  return t > 0.68 ? b.high[t > 0.85 ? 1 : 0] : t > 0.35 ? b.low[t > 0.55 ? 1 : 0] : b.low[0];
}

const BIOME_MATERIAL: Record<MapzBiome, { low: string; high: string; rock: string }> = {
  grassland: { low: "Grass", high: "LeafyGrass", rock: "Slate" },
  desert: { low: "Sand", high: "Sandstone", rock: "Rock" },
  snow: { low: "Snow", high: "Glacier", rock: "Slate" },
  volcanic: { low: "Basalt", high: "CrackedLava", rock: "Basalt" },
  swamp: { low: "Mud", high: "Grass", rock: "Slate" },
};

const round = (n: number) => Math.round(n * 100) / 100;
const arr = (a: number[]) => a.map(round).join(",");

/** A complete Studio Command Bar / LocalScript builder. */
export function mapzLua(o: MapzOptions, h: MapzHeightmap): string {
  const n = h.size;
  const block = 4;
  const waterLevel = h.min + (h.max - h.min) * o.water;
  const mat = BIOME_MATERIAL[o.biome];
  const rows: string[] = [];
  for (let z = 0; z < n; z++) {
    const row: number[] = [];
    for (let x = 0; x < n; x++) row.push(Math.round(sample(h, x, z) * 100) / 100);
    rows.push(`{${arr(row)}}`);
  }
  const isArena = o.island && o.hills < 0.1;
  return `-- Creatorz · Mapz
-- ${o.biome} · ${n}×${n} blocks · seed ${o.seed}${isArena ? " · arena" : ""}
-- Run in the Studio Command Bar, or paste into a Script and run it once.
local Terrain = workspace.Terrain
local Lighting = game:GetService("Lighting")

Terrain:Clear()

local SIZE = ${n}
local BLOCK = ${block}
local seed = ${o.seed}
local WATER = ${round(waterLevel)}
local heights = {
${rows.join(",\n")}
}

local function heightAt(x, z)
  if x < 0 or z < 0 or x >= SIZE or z >= SIZE then return WATER - 1 end
  return heights[z + 1][x + 1]
end

local center = (SIZE * BLOCK) / 2

${isArena ? `-- Arena: one clean disc, a raised rim, spawn pads and a kill plane.
local radius = center - BLOCK * 2
for x = 0, SIZE - 1 do
  for z = 0, SIZE - 1 do
    local wx, wz = x * BLOCK + BLOCK / 2, z * BLOCK + BLOCK / 2
    local d = math.sqrt((wx - center) ^ 2 + (wz - center) ^ 2)
    if d <= radius then
      local y = 4
      Terrain:FillBlock(CFrame.new(wx, y / 2, wz), Vector3.new(BLOCK, y, BLOCK), Enum.Material.Grass)
      if d > radius - BLOCK * 1.5 then
        Terrain:FillBlock(CFrame.new(wx, 6, wz), Vector3.new(BLOCK, 6, BLOCK), Enum.Material.Slate)
      end
    end
  end
end
for i = 0, 3 do
  local angle = (i / 4) * math.pi * 2
  local pad = Instance.new("Part")
  pad.Name = "SpawnPad_" .. i
  pad.Size = Vector3.new(BLOCK * 3, 0.4, BLOCK * 3)
  pad.Position = Vector3.new(center + math.cos(angle) * (radius * 0.65), 0.4, center + math.sin(angle) * (radius * 0.65))
  pad.Anchored = true
  pad.Material = Enum.Material.Neon
  pad.Color = Color3.fromRGB(80, 200, 255)
  pad.Parent = workspace
end` : `for x = 0, SIZE - 1 do
  for z = 0, SIZE - 1 do
    local y = heightAt(x, z)
    local wx, wz = x * BLOCK + BLOCK / 2, z * BLOCK + BLOCK / 2
    if y < WATER then
      Terrain:FillBlock(CFrame.new(wx, WATER, wz), Vector3.new(BLOCK, WATER - y + 0.4, BLOCK), Enum.Material.${o.biome === "volcanic" ? "CrackedLava" : "Water"})
      Terrain:FillBlock(CFrame.new(wx, y - 2, wz), Vector3.new(BLOCK, 4, BLOCK), Enum.Material.${o.biome === "grassland" || o.biome === "swamp" ? "Mud" : mat.low})
    else
      local material = Enum.Material.${mat.low}
      if y > WATER + (${round(h.max - waterLevel)} * 0.55) then material = Enum.Material.${mat.high} end
      Terrain:FillBlock(CFrame.new(wx, y - 2, wz), Vector3.new(BLOCK, 4, BLOCK), material)
    end
  end
end`}

${o.props > 0.02 ? `-- Props: rocks and trees, seeded so the layout is repeatable.
local function rnd(i)
  local h = (seed * 374761393 + i * 668265263) % 2147483647
  h = (h * 1274126177) % 2147483647
  return h / 2147483647
end

local trees = math.floor(SIZE * SIZE * ${round(o.props)} * 0.06)
for i = 1, trees do
  local x = math.floor(rnd(i * 3) * SIZE)
  local z = math.floor(rnd(i * 3 + 1) * SIZE)
  local y = heightAt(x, z)
  if y > WATER + 0.6 and y < WATER + ${round(h.max - waterLevel)} * 0.7 then
    local base = CFrame.new(x * BLOCK + BLOCK / 2, y, z * BLOCK + BLOCK / 2)
    local trunk = Instance.new("Part")
    trunk.Size = Vector3.new(1.6, 7, 1.6)
    trunk.Position = base.Position + Vector3.new(0, 3.5, 0)
    trunk.Anchored = true
    trunk.Material = Enum.Material.Wood
    trunk.Color = Color3.fromRGB(96, 68, 44)
    trunk.Parent = workspace

    for layer = 0, 2 do
      local leaves = Instance.new("Part")
      leaves.Shape = Enum.PartType.Ball
      leaves.Size = Vector3.new(8 - layer * 2, 6 - layer, 8 - layer * 2)
      leaves.Position = trunk.Position + Vector3.new(0, 4 + layer * 2, 0)
      leaves.Anchored = true
      leaves.Material = Enum.Material.LeafyGrass
      leaves.Color = Color3.fromRGB(58, 122, 64)
      leaves.Parent = workspace
    end
  end
end

local rocks = math.floor(${round(o.props)} * SIZE * 0.8)
for i = 1, rocks do
  local x = math.floor(rnd(i * 7 + 11) * SIZE)
  local z = math.floor(rnd(i * 7 + 12) * SIZE)
  local y = heightAt(x, z)
  if y > WATER then
    local s = 2 + rnd(i * 9) * 5
    Terrain:FillBall(Vector3.new(x * BLOCK + BLOCK / 2, y + s * 0.3, z * BLOCK + BLOCK / 2), s, Enum.Material.${mat.rock})
  end
end` : ""}

-- Sky and light for the biome.
Lighting.ClockTime = ${o.biome === "snow" ? 11 : o.biome === "volcanic" ? 19 : 14.5}
Lighting.Brightness = ${o.biome === "volcanic" ? 1.4 : 2.2}
Lighting.EnvironmentDiffuseScale = 0.4
Lighting.EnvironmentSpecularScale = 0.6
local atmosphere = Lighting:FindFirstChildOfClass("Atmosphere") or Instance.new("Atmosphere")
atmosphere.Density = ${o.biome === "snow" ? 0.38 : o.biome === "volcanic" ? 0.55 : 0.3}
atmosphere.Haze = ${o.biome === "volcanic" ? 2.5 : 1.1}
atmosphere.Color = Color3.fromRGB(${o.biome === "volcanic" ? "70, 50, 50" : o.biome === "snow" ? "220, 235, 245" : "190, 210, 225"})
atmosphere.Parent = Lighting

print(("Mapz: %d×%d map generated (seed %d)"):format(SIZE, SIZE, seed))
`;
}
