import type { ToolDef } from "./tools";
import { generateHeightmap, generateProps, mapzLua, mapzOptions, mapzStats, MAPZ_PRESETS, type MapzBiome, type MapzOptions, type MapzWater, type MapzWeather } from "./mapz";
import { studioRpc } from "./studioSend";
import { useStudioLink } from "../store/studioLink";
import { bool, en, num, obj } from "./toolkit";

const NUMBER_KEYS = ["seed", "size", "hills", "roughness", "terraces", "water", "props", "trees", "rocks", "ruins", "spawns", "timeOfDay"] as const;
const BIOMES = ["grassland", "desert", "snow", "volcanic", "swamp"];
const WATERS = ["auto", "water", "lava", "none"];
const WEATHERS = ["clear", "fog", "rain", "snow", "ash"];

const OPTIONS = obj({
  preset: en(MAPZ_PRESETS.map((p) => p.id), "Preset (sets the defaults)"),
  seed: num("Integer seed"),
  size: num("Blocks per side, 64-512 (one block = 4 studs)", { minimum: 64, maximum: 512 }),
  biome: en(BIOMES, "Biome"),
  hills: num("0..1 relief height", { minimum: 0, maximum: 1 }),
  roughness: num("0..1 high-frequency detail", { minimum: 0, maximum: 1 }),
  terraces: num("0..1 mesa/terrace blending", { minimum: 0, maximum: 1 }),
  water: num("0..1 water coverage", { minimum: 0, maximum: 1 }),
  waterType: en(WATERS, "Fluid: auto follows the biome (lava in volcanic)"),
  props: num("0..1 master prop density", { minimum: 0, maximum: 1 }),
  trees: num("0..1 tree density", { minimum: 0, maximum: 1 }),
  rocks: num("0..1 rock density", { minimum: 0, maximum: 1 }),
  ruins: num("0..1 ruin density", { minimum: 0, maximum: 1 }),
  island: bool("Island falloff"),
  river: bool("Carve a river"),
  arena: bool("Flat circular arena with a rim and a void"),
  spawns: num("Number of SpawnLocations, 0-8", { minimum: 0, maximum: 8 }),
  boundary: bool("Invisible collision walls at the playable edge"),
  timeOfDay: num("Lighting clock time, 0-24", { minimum: 0, maximum: 24 }),
  weather: en(WEATHERS, "Weather mood for fog and atmosphere"),
  solid: bool("Fill terrain columns from the ground instead of a 4-stud shell"),
});

function optionsFrom(a: Record<string, unknown>): MapzOptions {
  const preset = MAPZ_PRESETS.find((p) => p.id === a.preset)?.opts ?? {};
  const o = mapzOptions({ ...preset });
  for (const k of NUMBER_KEYS) if (typeof a[k] === "number") o[k] = a[k] as number;
  if (typeof a.biome === "string" && BIOMES.includes(a.biome)) o.biome = a.biome as MapzBiome;
  if (typeof a.waterType === "string" && WATERS.includes(a.waterType)) o.waterType = a.waterType as MapzWater;
  if (typeof a.weather === "string" && WEATHERS.includes(a.weather)) o.weather = a.weather as MapzWeather;
  for (const k of ["island", "river", "arena", "boundary", "solid"] as const) if (typeof a[k] === "boolean") o[k] = a[k] as boolean;
  o.size = Math.max(64, Math.min(512, Math.round(o.size / 4) * 4));
  o.spawns = Math.max(0, Math.min(8, Math.round(o.spawns)));
  return o;
}

function summary(o: MapzOptions) {
  return `${o.size}×${o.size} blocks (${o.size * 4} studs), ${o.biome}, seed ${o.seed}, ${o.arena ? "arena" : o.island ? "island" : "open map"}, ${o.waterType} ${o.water}, ${o.weather}`;
}

export const MAPZ_TOOLS: ToolDef[] = [
  {
    name: "mapz_build",
    title: "Build a 3D map in Studio",
    category: "build",
    mutates: true,
    description:
      "Build a complete Roblox map directly in the connected Studio in one undo step: terrain heightfield, biome materials, water or lava, forests, rocks, ruins, spawns, boundary walls, lighting and weather. Presets: arena, island, canyon, peaks, ash, bayou. Up to 512×512 blocks (2048 studs). This is the right call for large maps: it does not return the script, so it costs almost no context. Use mapz_generate only when you need the source.",
    schema: OPTIONS,
    run: async (a) => {
      await useStudioLink.getState().refresh();
      if (!useStudioLink.getState().status.connected) {
        throw new Error("Roblox Studio is not connected. Ask the user to connect it from the Creatorz sidebar, then retry mapz_build.");
      }
      const o = optionsFrom(a);
      const map = generateHeightmap(o);
      const props = generateProps(o, map);
      const code = mapzLua(o, map, props);
      await studioRpc("run", { code, undoable: true, timeout: 300 });
      const stats = mapzStats(o, map, props, code);
      return `Built ${summary(o)}. ${stats.props} props, about ${stats.estimatedParts} parts + terrain, ${Math.round(stats.codeBytes / 1024)} KB of Luau. One undo step.`;
    },
    summarize: (a) => `${a.preset ?? a.biome ?? "grassland"} ${a.size ?? 192}`,
  },
  {
    name: "mapz_generate",
    title: "Generate 3D map source",
    category: "build",
    mutates: false,
    description:
      "Generate a complete 3D Roblox map as a Luau script you can inspect, edit, or run with studio_run_luau. Prefer mapz_build for a normal build: source for 512×512 is over 1 MB and will crowd the conversation. Presets: arena, island, canyon, peaks, ash, bayou. The same seed always builds the same map.",
    schema: OPTIONS,
    run: (a) => {
      const o = optionsFrom(a);
      return mapzLua(o, generateHeightmap(o));
    },
    summarize: (a) => `${a.preset ?? a.biome ?? "grassland"} ${a.size ?? 192}`,
  },
];
