import type { ToolDef } from "./tools";
import { generateHeightmap, mapzLua, MAPZ_PRESETS, type MapzBiome, type MapzOptions } from "./mapz";
import { bool, en, num, obj } from "./toolkit";

const DEFAULT: MapzOptions = {
  seed: 4821,
  size: 80,
  biome: "grassland",
  hills: 0.45,
  water: 0.28,
  props: 0.5,
  island: true,
  river: false,
};

export const MAPZ_TOOLS: ToolDef[] = [
  {
    name: "mapz_generate",
    title: "Generate a map",
    category: "build",
    mutates: false,
    description:
      "Generate a complete Roblox terrain map as a Luau script (heightfield, water, biome materials, rocks, trees, lighting). Run the returned code with studio_run_luau, then polish gameplay. Presets: arena, island, canyon, peaks, ash. The same seed always builds the same map.",
    schema: obj({
      preset: en(MAPZ_PRESETS.map((p) => p.id), "Preset (sets the defaults)"),
      seed: num("Integer seed"),
      size: num("Blocks per side, 48-128 (block = 4 studs)"),
      biome: en(["grassland", "desert", "snow", "volcanic", "swamp"], "Biome"),
      hills: num("0..1 relief"),
      water: num("0..1 water coverage"),
      props: num("0..1 rock and tree density"),
      island: bool("Island falloff"),
      river: bool("Carve a river"),
    }),
    run: (a) => {
      const preset = MAPZ_PRESETS.find((p) => p.id === a.preset)?.opts ?? {};
      const o: MapzOptions = { ...DEFAULT, ...preset };
      for (const k of ["seed", "size", "hills", "water", "props"] as const) if (typeof a[k] === "number") o[k] = a[k];
      if (a.biome && ["grassland", "desert", "snow", "volcanic", "swamp"].includes(a.biome)) o.biome = a.biome as MapzBiome;
      if (typeof a.island === "boolean") o.island = a.island;
      if (typeof a.river === "boolean") o.river = a.river;
      o.size = Math.max(48, Math.min(128, Math.round(o.size)));
      return mapzLua(o, generateHeightmap(o));
    },
    summarize: (a) => `${a.preset ?? a.biome ?? "grassland"} ${a.size ?? DEFAULT.size}`,
  },
];
