import type { ToolDef } from "./tools";
import type { CustomTexture, MeshShape, Part } from "../core/types";
import { uid } from "../core/project";
import { arr, bool, en, int, num, obj, str } from "./toolkit";
import { generateTexture, TEXTURE_PATTERNS, TEXTURE_PRESETS, type TextureLayerInput } from "./textures";
import type { ProjectDoc } from "../store/doc";

const MAX_TEXTURES = 16;

function uniqueName(doc: ProjectDoc, base: string) {
  const names = new Set((doc.project.textures ?? []).map((t) => t.name.toLowerCase()));
  if (!names.has(base.toLowerCase())) return base;
  for (let i = 2; i < 200; i++) if (!names.has(`${base} ${i}`.toLowerCase())) return `${base} ${i}`;
  return `${base} ${uid()}`;
}

function findTexture(doc: ProjectDoc, ref: string): CustomTexture {
  const key = String(ref).toLowerCase();
  const tex = (doc.project.textures ?? []).find((t) => t.id === ref || t.name.toLowerCase() === key);
  if (!tex) throw new Error(`Texture "${ref}" not found. Existing: ${(doc.project.textures ?? []).map((t) => t.name).join(", ") || "none"}. Create one with create_texture.`);
  return tex;
}

function resolvePart(doc: ProjectDoc, ref: string): Part | undefined {
  const key = String(ref).toLowerCase();
  return doc.project.parts.find((p) => p.id === ref || p.name.toLowerCase() === key);
}

/** Shapes matching ids/names, optionally restricted to a part. "*" means every shape. */
function selectShapes(doc: ProjectDoc, ids: string[], partRef?: string): { part: Part; shape: MeshShape }[] {
  const parts = partRef ? [resolvePart(doc, partRef)] : doc.project.parts;
  if (partRef && !parts[0]) throw new Error(`No part named "${partRef}".`);
  const out: { part: Part; shape: MeshShape }[] = [];
  for (const id of ids.length ? ids : ["*"]) {
    let hit = false;
    for (const part of parts as Part[])
      for (const shape of part.shapes ?? [])
        if (id === "*" || shape.id === id || (shape.name && shape.name.toLowerCase() === id.toLowerCase())) {
          hit = true;
          if (!out.some((o) => o.shape === shape)) out.push({ part, shape });
        }
    if (!hit) throw new Error(`No shape "${id}"${partRef ? ` in part "${partRef}"` : ""}. Use list_shapes to see ids.`);
  }
  return out;
}

function apply(
  doc: ProjectDoc,
  tex: CustomTexture,
  ids: string[],
  opts: { part?: string; uv?: [number, number]; keepColor?: boolean } = {},
): number {
  const hits = selectShapes(doc, ids, opts.part);
  doc.markStruct();
  for (const { part, shape } of hits) {
    if (part.locked) throw new Error(`Part "${part.name}" is locked.`);
    shape.mat.map = tex.map;
    if (tex.normalMap) shape.mat.normalMap = tex.normalMap;
    shape.mat.uvScale = opts.uv ? [Math.max(0.01, Math.min(64, opts.uv[0])), Math.max(0.01, Math.min(64, opts.uv[1]))] : [1, 1];
    if (!opts.keepColor) shape.mat.color = 0xffffff;
    part.rev++;
  }
  return hits.length;
}

const LAYER_SCHEMA = obj(
  {
    pattern: en([...TEXTURE_PATTERNS], "noise, spots, stripes, checker, cells, scratches, cracks, waves, grain or gradient"),
    color: str("Layer colour, hex"),
    opacity: num("0-1 (default 0.4)", { minimum: 0, maximum: 1 }),
    scale: num("Feature size: 0.25 small, 4 very large (default 1)", { minimum: 0.15, maximum: 12 }),
    angle: num("Degrees, for stripes"),
    seed: int("Layer seed"),
  },
  ["pattern", "color"],
  "One pattern painted over the preset base.",
);

/** Textures live in the mesh family: they only make sense with shapes. */
export const TEXTURE_TOOLS: ToolDef[] = [
  {
    name: "create_texture",
    title: "Create texture",
    category: "mesh",
    mutates: true,
    description:
      "Create a complete procedural texture (colour map + matching normal map) from a preset and custom pattern layers, then optionally apply it to shapes. This is how you give a Normal or Low Poly asset real surface detail: wood grain, brushed metal, stone, brick, marble, fabric, leather, skin, scales, rust, camo, concrete, grass, sand, snow, lava, water, neon, circuits, clouds, gradients or a fully custom stack. The map repeats through each shape's UVs; tune `scale`, `seed`, `contrast` and `relief`, and use `layers` for something that no preset gives. Prefer a few large material zones over many tiny textures. Custom textures survive GLB/FBX-style mesh export; Roblox Parts (rbxmx tree) cannot carry them, so textured assets should go to Studio as GLB.",
    schema: obj(
      {
        name: str("Texture name, e.g. 'Weathered hull'"),
        preset: en([...TEXTURE_PRESETS], "Base recipe. 'custom' starts from colors[0] and only paints the layers."),
        colors: arr(str("Hex colour"), "Base palette, 1-4 colours (dark to light). Defaults depend on the preset.", { minItems: 1, maxItems: 4 }),
        size: int("Pixels, 128-512 (default 256)", { minimum: 128, maximum: 512 }),
        seed: int("Random seed: another take of the same recipe"),
        scale: num("Feature size, 0.2-8 (default 1)", { minimum: 0.2, maximum: 8 }),
        contrast: num("0.4-2 (default 1); above 1 punches the details", { minimum: 0.4, maximum: 2 }),
        relief: num("Normal-map strength, 0-1.5 (default 0.35); 0.6-0.9 for stone, rust and fabric", { minimum: 0, maximum: 1.5 }),
        layers: arr(LAYER_SCHEMA, "Custom patterns painted over the preset, up to 6", { maxItems: 6 }),
        apply_to: arr(str("Shape id or name, or '*'"), "Apply immediately to these shapes", { maxItems: 80 }),
        part: str("Restrict apply_to to this part"),
        uv_scale: arr(num("Repeats", { minimum: 0.01, maximum: 64 }), "Texture repeats [u, v] (default [1, 1])", { minItems: 2, maxItems: 2 }),
        keep_color: bool("Keep the shape colour as a tint instead of resetting it to white"),
      },
      ["name", "preset"],
    ),
    run: (a, { doc }) => {
      if ((doc.project.textures?.length ?? 0) >= MAX_TEXTURES) throw new Error(`${MAX_TEXTURES} textures per project at most. Reuse an existing one or clear a shape's texture first.`);
      const name = uniqueName(doc, String(a.name).trim() || "Texture");
      const result = generateTexture({
        preset: a.preset,
        colors: (a.colors ?? []) as string[],
        size: a.size ?? 256,
        seed: a.seed ?? 1,
        scale: a.scale ?? 1,
        contrast: a.contrast ?? 1,
        relief: a.relief ?? 0.35,
        layers: (a.layers ?? []) as TextureLayerInput[],
      });
      const tex: CustomTexture = {
        id: uid("tex_"),
        name,
        preset: a.preset,
        width: result.width,
        height: result.height,
        map: result.map,
        normalMap: result.normalMap,
        createdAt: Date.now(),
      };
      doc.markStruct();
      (doc.project.textures ??= []).push(tex);
      let applied = 0;
      if (a.apply_to?.length) applied = apply(doc, tex, a.apply_to as string[], { part: a.part, uv: a.uv_scale as [number, number] | undefined, keepColor: !!a.keep_color });
      const kb = Math.round((tex.map.length + (tex.normalMap?.length ?? 0)) / 1024);
      return `Created texture "${name}" (${tex.width}×${tex.height}, ${kb} KB, colour + normal map)${applied ? `, applied to ${applied} shape(s)` : ""}. ${applied ? "Use update_shapes to tune uv_scale or tint the colour." : `Apply it with apply_texture(texture: "${name}", ids: [...]) or pass apply_to next time.`}`;
    },
    summarize: (a) => a.name,
  },
  {
    name: "apply_texture",
    title: "Apply texture",
    category: "mesh",
    mutates: true,
    description:
      "Apply an existing project texture to shapes by id or name, or clear the texture from them. By default it sets the shape colour to white so the texture is not tinted; set keep_color to tint it. uv_scale controls repeats (2-8 for tiled surfaces, 0.5-1 for a single panel).",
    schema: obj(
      {
        texture: str("Texture name or id (optional with clear)"),
        ids: arr(str("Shape id or name, or '*'"), "Shapes to change (default '*')", { minItems: 1, maxItems: 80 }),
        part: str("Restrict to this part (required with '*')"),
        uv_scale: arr(num("Repeats", { minimum: 0.01, maximum: 64 }), "Texture repeats [u, v] (default [1, 1])", { minItems: 2, maxItems: 2 }),
        keep_color: bool("Keep the current shape colour as a tint"),
        clear: bool("Remove the texture and normal map instead of applying one"),
      },
      [],
    ),
    run: (a, { doc }) => {
      if (a.clear) {
        const hits = selectShapes(doc, (a.ids ?? ["*"]) as string[], a.part);
        doc.markStruct();
        for (const { part, shape } of hits) {
          if (part.locked) throw new Error(`Part "${part.name}" is locked.`);
          delete shape.mat.map;
          delete shape.mat.normalMap;
          delete shape.mat.uvScale;
          if (!a.keep_color) shape.mat.color = 0xffffff;
          part.rev++;
        }
        return `Cleared the texture from ${hits.length} shape(s).`;
      }
      if (!a.texture) throw new Error("Pass `texture` to apply one, or `clear: true` to remove it.");
      const tex = findTexture(doc, a.texture);
      const n = apply(doc, tex, (a.ids ?? ["*"]) as string[], { part: a.part, uv: a.uv_scale as [number, number] | undefined, keepColor: !!a.keep_color });
      return `Applied "${tex.name}" to ${n} shape(s). Look at the result with render_views; tune uv_scale if the pattern is too big or too small.`;
    },
    summarize: (a) => a.texture,
  },
  {
    name: "list_textures",
    title: "List textures",
    category: "mesh",
    mutates: false,
    description: "The procedural textures of this project, their size, and how many shapes use each one.",
    schema: obj({}),
    run: (_a, { doc }) => {
      const textures = doc.project.textures ?? [];
      if (!textures.length) return "No textures yet. Create one with create_texture.";
      const used = new Map<string, number>();
      for (const part of doc.project.parts)
        for (const shape of part.shapes ?? []) if (shape.mat.map) used.set(shape.mat.map, (used.get(shape.mat.map) ?? 0) + 1);
      return textures
        .map((t) => `${t.id} "${t.name}" ${t.width}×${t.height} preset=${t.preset}${t.normalMap ? " + normal" : ""} · ${used.get(t.map) ?? 0} shape(s)`)
        .join("\n");
    },
  },
];
