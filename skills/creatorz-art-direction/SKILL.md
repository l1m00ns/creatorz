---
name: creatorz-art-direction
description: Color, material and style direction for voxel assets: hue-shifted color ramps, palette building, value/contrast rules, shading techniques (top light, rim, cavity, AO), texture noise, material choice for Roblox, and style recipes (Roblox classic, chibi, detailed, minimal, dark fantasy, realistic). Use before coloring any asset.
---

# Voxel art direction

Great voxel art is 30% shape and 70% **color decisions**. Voxels are big pixels: every color change is a visible edge, so each one must be intentional.

## 1. Palette construction

1. Pick **3-5 hue families** for the whole asset: one dominant (60%), one secondary (30%), one accent (10%) + neutrals (skin, metal, wood, dark outline color).
2. For each family build a **ramp of 3-5 shades** (light → dark) with **hue shifting**:
   - Lights: shift hue toward **yellow/orange** (warm sunlight), slightly *less* saturated as they approach white.
   - Shadows: shift hue toward **blue/purple** (cool sky light), slightly *more* saturated, never pure grey-black.
   - Step lightness evenly (≈ 10-14% L per step). Avoid two shades closer than ~8% L: they read as noise.
3. Darkest color of the whole asset ≈ 10-18% lightness tinted (e.g. `#1b1b2a`), never pure `#000000`.
4. Keep total unique colors **under ~32** for a character, ~48 for a building. More colors ≠ more detail.

See `palettes.md` for 40+ tested ramps (skin, hair, metals, woods, foliage, stone, fabrics, magic, food…).

## 2. Value & contrast rules
- The **face / focal point** gets the highest contrast (darkest dark next to lightest light).
- Large surfaces stay mid-value; save extremes for small accents.
- Squint test: in `render_views`, the silhouette and main masses must read with just 3 values.
- Separate adjacent parts with value, not only hue (a red shirt next to an orange arm needs a value gap).
- Saturation: saturated colors are loud; use them on ≤ 20% of the surface. Large areas → moderately saturated.

## 3. Shading techniques (in order)

1. **Flat base colors** per material region (blockout colors).
2. **Form shading** with `gradient` on big organic volumes (bottom darker → top lighter, axis y), or two-tone by painting the lower third one ramp step darker (`box mode:"paint"`).
3. **Directional light**: `auto_shade(style: "top_light", strength: 0.15-0.25)` brightens top faces and darkens undersides.
4. **Rim / edge highlight**: `auto_shade(style: "edges")` or paint the top edge row of armor/blades one step lighter by hand.
5. **Cavity / AO**: `auto_shade(style: "cavity")` darkens creases; the viewport already adds per-vertex AO, so keep it subtle (≤ 0.2).
6. **Texture**: `noise_texture(amount: 0.04-0.12)` on organic or rough materials (grass, stone, bark, fur, skin very lightly). Use `colors: [...]` with 3-4 ramp members for hand-picked dithering (grass, sand, gravel, leaves). Use `scale: 2-3` for blotchy patterns (camo, moss, rust).
7. **Accents last**: neon eyes, gems, runes, lights. Neon is self-lit and blooms: never use it on large areas.

Never apply `auto_shade` twice on the same part, and do it after `noise_texture`.

## 4. Materials (Roblox mapping)

| Creatorz | Roblox | When |
|---|---|---|
| `plastic` | Plastic | default for most things, cartoon look |
| `smooth` | SmoothPlastic | glossy toys, candy, polished surfaces, eyes |
| `metal` | Metal | armor, blades, tools, pipes, robots |
| `foil` | Foil | gold, chrome, trophies, coins |
| `wood` | Wood | planks, handles, furniture, trunks |
| `stone` | Slate | rocks, castles, statues |
| `fabric` | Fabric | clothes, capes, sacks, fur, leather |
| `glass` | Glass (≈55% transparent) | windows, bottles, visors, crystals |
| `ice` | Ice (slightly transparent) | ice, crystal, slime, jelly |
| `neon` | Neon (glows) | eyes, magic, lights, screens, lava cracks, runes |

Materials change the look in Roblox exports (texture & reflectance), so assign them deliberately; color still does most of the work.

## 5. Style recipes

### Roblox classic (default)
- Chunky proportions, bold blocks, minimal curvature (bevel corners by removing 1 voxel).
- Saturated primaries + clean neutrals. Light shading (top_light 0.12) and almost no noise.
- Faces: simple black eyes/mouth decals, no nose.

### Chibi / cute
- Head ≥ body height, round shapes (spheres with radius .5 offsets), tiny limbs.
- Pastel bases (`#ffd6e0`, `#c8f7dc`, `#cde7ff`) + one vivid accent. Big glossy eyes (white highlight), blush.
- Soft shading (gradient), no harsh outlines.

### Detailed voxel art
- 4-5 shade ramps, hue shifting, noise on organics, edge highlights, cavity darkening.
- Many 1-voxel accents: rivets, seams, stitching, gems, wear marks.
- Still keep the silhouette simple; detail is surface work.

### Minimal / iconic
- 4-6 flat colors total, zero noise, every voxel deliberate, strong silhouette.

### Dark fantasy
- Desaturated darks (`#2b2d42`, `#3d3a4b`), worn metals, bone colors, glowing neon accents (cyan, toxic green, ember orange). High contrast focal glow.

### Realistic
- Natural proportions, material variety, muted palette, subtle noise everywhere (0.05), physically plausible colors (no pure saturated hues).

## 6. Common mistakes to avoid
- Pillow shading (darkening every outer edge uniformly). Light has a direction.
- Muddy browns/greys from mixing everything: keep ramps clean.
- Noise on flat man-made surfaces (keeps them looking dirty): use it only where material is rough.
- Too many hues in one part. One part ≈ one main ramp + one accent.
- Pure black outlines on every edge: voxels already have edges; outline only to separate overlapping forms.
- Neon everywhere (bloom washes the asset out).
