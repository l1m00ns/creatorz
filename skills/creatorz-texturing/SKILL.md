---
name: creatorz-texturing
description: Texture voxel surfaces with procedural patterns — brick, wood, marble, camo, rust, scales, stripes, checker and gradient — with the contrast and scale that read at game distance, plus the material rules for mesh assets.
---

# Texturing

> Mesh (Low Poly / Normal) assets are not textured with this tool. Use `create_texture` to generate a complete colour + normal map and `apply_texture` to place it on shapes; see creatorz-pbr-materials. This page covers voxel colour patterns.

`noise_texture` is the texturing pass. It changes the color of existing voxels; it does not add
geometry. Call it after the colors are blocked in and before the final render.

## The parameters

| Field | What it does | Good values |
|---|---|---|
| `pattern` | noise, brick, wood, marble, camo, rust, scales, stripes, checker, gradient | see below |
| `amount` | contrast of the pattern | 0.06-0.12 subtle, 0.18-0.26 readable, 0.3+ graphic |
| `scale` | feature size in voxels | 1 per-voxel grain, 2-4 brick courses and wood, 4+ large blocks |
| `colors` | palette instead of a shade ramp | 3-5 tones, dark to light |
| `onlyColor` | restrict to voxels of one color | protects trim and accents |
| `region` | restrict to a box | keep the texture off the face |

## Patterns and where they belong

- **brick** — staggered courses with recessed mortar. Walls, chimneys, ruins. Use `scale` 2-3 and
  `amount` 0.16-0.22; mortar reads as a darker line, never pure black.
- **wood** — stretched grain with rings. Planks, crates, handles, barrels. `scale` 2-4. Rotate the
  asset instead of the pattern if the grain runs the wrong way.
- **marble** — thin bright veins on a mid body. Floors, statues, luxury props. `amount` 0.1-0.16.
- **camo** — three tones of blotches. Military gear, foliage, creatures. `scale` 2-3.
- **rust** — patchy wear that is stronger low on the asset. Metal that has stood outside.
  Combine with a darker base color; rust is not orange noise on clean steel.
- **scales** — offset rows of plates. Reptiles, fish, armour. `scale` 1-2, `amount` 0.2.
- **stripes** — vertical bands. Fabric, awnings, flags, circus props.
- **checker** — alternating cells. Tiles, floors, tablecloths. `scale` 2+.
- **gradient** — light at the top, dark at the bottom. Cheap depth for cliffs, cloth, skin. Use
  `amount` 0.06-0.1; a strong gradient looks like a lighting bake.

## Rules that make it look hand-made

1. **Texture a material, not the whole asset.** Stone base, wooden trim, metal bands: three passes
   with `onlyColor` or `region`, not one global noise.
2. **Two scales minimum.** Fine grain at `scale` 1 under a broader pattern at `scale` 3 breaks the
   uniformity that makes procedural noise obvious.
3. **Keep accent colors clean.** Leave gold trim, eyes and emblems untextured; they are the read.
4. **Match the light.** Darker patterns on the underside, lighter on top-facing surfaces: use a
   gradient pass before the final shade.
5. **Contrast is a budget.** Strong texture on a small prop reads as noise from 20 studs away.

## Mesh assets

Low Poly and Normal assets do not use `noise_texture`. They use materials:

- **Low Poly**: flat colors per shape, no texture at all. Variation comes from the shape palette
  (4-8 colors) and from splitting a surface into two slightly different tones.
- **Normal**: PBR per shape — metalness 1 with roughness 0.25-0.45 for metal, 0.4-0.6 for painted
  plastic, 0.75-0.9 for wood and stone, emissive for lights and neon. A mix of roughness values
  across neighbouring shapes is what makes a smooth model look manufactured rather than plastic.

## Check it

After texturing, render two views and ask: does the pattern read at 1/4 size? Is any accent color
lost? Is there a single flat area that now looks dirty for no reason? Fix the `amount` before
adding more passes — usually the answer is less contrast, not more.
