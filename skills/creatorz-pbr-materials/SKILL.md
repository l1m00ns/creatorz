---
name: creatorz-pbr-materials
description: Material presets for mesh shapes (Low Poly and Normal modes): exact color, roughness, metalness, emissive and opacity values for metals, wood, stone, fabric, plastic, skin, glass, water, ice, gems, lava, neon and magic, how to combine them, and palette rules. Use whenever you color or texture a mesh asset.
---

# Materials for mesh shapes

Each shape has ONE material: `color`, `roughness` (0 mirror → 1 chalk), `metalness` (0 or 1, in between only for worn/painted metal), `emissive` + `emissive_intensity` (glow, picked up by bloom above ~1), `opacity` (< 1 transparent), `flat` (faceted, default in Low Poly).

## 1. Presets
| Material | color | roughness | metalness | extra |
|---|---|---|---|---|
| Steel / iron | `#c9d1d9` | 0.32 | 1 | darker `#8d969e` for shadows/rivets |
| Dark iron | `#4b5058` | 0.5 | 1 | |
| Gold | `#e8b84a` | 0.28 | 1 | warm accents, coins, trims |
| Copper / bronze | `#c27c4e` / `#a87b38` | 0.35 | 1 | |
| Chrome | `#e6e9ec` | 0.08 | 1 | car rims, sci-fi |
| Painted metal | any | 0.45 | 0.3 | cars, robots |
| Wood (light / dark) | `#b07a45` / `#6b4026` | 0.85 | 0 | planks alternate two shades |
| Bark | `#7a5230` | 0.95 | 0 | with jitter |
| Stone | `#9aa0a6` | 0.9 | 0 | vary `#8a9097`, `#a4aab0` |
| Marble | `#ecebe6` | 0.25 | 0 | |
| Fabric / cloth | any saturated-down | 0.95 | 0 | capes, tabards |
| Leather | `#6b4026` | 0.7 | 0 | grips, belts, boots |
| Plastic (toy) | bright | 0.4 | 0 | vinyl figures, props |
| Rubber / tire | `#1e1e22` | 0.95 | 0 | |
| Skin | `#f2c49b` `#d9a066` `#a86b45` `#6b4026` | 0.6 | 0 | cheeks slightly redder |
| Hair | any | 0.75 | 0 | |
| Glass | `#cfe8ff` | 0.05 | 0 | opacity 0.35-0.5 |
| Water | `#3fa7d6` | 0.12 | 0 | opacity 0.7 |
| Ice | `#bfe9ff` | 0.15 | 0 | opacity 0.8, faint cyan emissive 0.2 |
| Gem (ruby/emerald/sapphire/amethyst) | `#e0245e` / `#17c37b` / `#2d7ff9` / `#9b5de5` | 0.1 | 0 | emissive same hue 0.4-0.8, opacity 0.9 |
| Lava | `#ff6b35` | 0.6 | 0 | emissive `#ff6b35` intensity 3; crust `#2d3436` |
| Neon / light | any | 0.3 | 0 | emissive same color intensity 2-4 |
| Magic orb | `#7f5af0` | 0.2 | 0 | emissive 2, opacity 0.85 |
| Snow | `#f5f7fa` | 0.9 | 0 | blue-grey `#dfe6ee` in shadow areas |

In **Low Poly**, keep roughness ≥ 0.6 on most things (facets read better) and use metalness 0.5-0.8 instead of 1 so metal does not go black on faces turned away from the light.

## 2. Combining materials
- Contrast pairs: matte + glossy (leather grip + steel blade), warm + cool (gold trim on blue cloth), dark + light (iron bands on light wood).
- One focal "special" material per asset (gem, glow, chrome): do not make everything shiny.
- Emissive only for real light sources or magic; 1-3 glowing elements is plenty.
- Transparent shapes: keep them few, avoid stacking several transparent layers.

## 3. Palette rules
- 4-8 main colors + 1-2 accents for the whole asset; reuse the same hex values across parts.
- Every big region has a lighter variant for top/edges and a darker one for undersides (Low Poly color blocking).
- Desaturate large areas, saturate small focal details.
- Check value contrast in `render_views`: neighbouring regions must not merge.

## 4. Complete procedural textures
A shape can carry a real colour map and normal map. Generate both with `create_texture`, apply with `apply_texture`.

- Presets: `wood`, `metal`, `stone`, `brick`, `marble`, `fabric`, `leather`, `skin`, `scales`, `rust`, `camo`, `concrete`, `grass`, `sand`, `snow`, `lava`, `water`, `neon`, `circuit`, `clouds`, `gradient`, `noise`, `custom`.
- `colors` is the palette (dark → light). `scale` changes the feature size, `seed` gives another take, `contrast` punches the pattern, `relief` controls the normal map.
- `layers` paint over the preset: `[{pattern:"spots",color:"#4f6b3a",opacity:0.5,scale:1.4}, {pattern:"cracks",color:"#2b2119",opacity:0.4,scale:0.8}]`. Up to 6. Use `custom` for a texture made only from layers.
- Apply to a region, not the whole asset: `apply_texture(texture:"Mossy stone", ids:["Wall"], uv_scale:[3,2])`. Reset with `clear: true`.
- By default applying resets the shape colour to white so the map is true; pass `keep_color: true` to tint it.
- Texture repeats are per shape. Too-small features shimmer: lower `uv_scale` or raise `scale`.
- GLB keeps the maps; `rbxmx` Parts and the Roblox plugin tree do not. Ship textured assets through the 3D Importer.

## 5. Updating materials
- One region: `update_shapes(ids: [...], set: {color, roughness, metalness})`.
- Whole part: `update_shapes(ids: ["*"], part: "Armor", set: {color: "#c9d1d9", metalness: 1, roughness: 0.32})`.
- Glow: `set: {emissive: "#ff6b35", emissive_intensity: 3}`; remove glow with `emissive: ""`.
