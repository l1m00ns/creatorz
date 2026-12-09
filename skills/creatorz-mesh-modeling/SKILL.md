---
name: creatorz-mesh-modeling
description: The Normal mode (beta) workflow: smooth-shaded 3D assembled from parametric shapes with bevels, high segment counts, lathes and extrusions, PBR materials, hard-surface techniques (panel lines, chamfers, layered plates), how to keep organic shapes stylized, and the limits of the beta. Read first for every Normal asset.
---

# Normal (smooth 3D) modeling: beta

Normal mode makes smooth, physically shaded assets. You still **assemble parametric shapes**: you cannot sculpt or subdivide freely: so aim for a clean **stylized / hard-surface** result (a good mobile game or a product render), not photorealism.

The renderer now gives every mesh a studio environment, soft shadows, ACES tone mapping and automatic chamfers on boxes. Use that: silhouette, bevels and surface breakup matter more than piling on primitives.

## 1. Settings that make it look "real 3D"
- Segments: 32-48 for visible round shapes, 24 for small ones, 64 for hero pieces (wheels, goblets, helmets). The default is already 48/56 in Normal; only raise it for a close-up hero piece.
- **Bevel every visible box** (`bevel` 0.05-0.2): perfectly sharp edges look fake under smooth lighting.
- Extrudes with `bevel` 0.03-0.1 for blades, plates, logos.
- Materials from creatorz-pbr-materials: metals have `metalness: 1`; most things `metalness: 0` with roughness doing the work.
- Surface pass: `create_texture` + `apply_texture` on the large readable zones, then tint with `color` if needed (`keep_color`).
- Lights: `emissive` + `emissive_intensity` 1.5-4 for lamps, screens, magic, lava (bloom picks it up).

## 1b. Real surface detail with textures
A smooth shape with one flat colour reads as a toy. For wood, metal, stone, brick, fabric, leather, skin, scales, rust, concrete, grass, sand, snow, lava, water, neon, circuits or clouds, create a **complete procedural texture** (colour + matching normal map) with `create_texture`, then `apply_texture` it:
- Use `scale` for feature size and `uv_scale` for repeats. A 2-unit panel wants 1-2 repeats; a 20-unit wall wants 4-8.
- `relief` 0.5-0.9 for stone, rust, fabric and bark; 0.2-0.4 for painted metal and plastic.
- `layers` with `spots`, `scratches`, `cracks`, `stripes` or `grain` turn a preset into something specific (mossy stone, scratched paint, weathered hull).
- Textures are UV-mapped on primitives. On a custom `mesh` without UVs, keep the texture abstract or use vertex colours instead.
- Texture maps survive **GLB** export and the Roblox 3D Importer; `rbxmx` Parts and the plugin tree cannot carry them. For a textured Roblox asset, send it as GLB or use the 3D Importer.

## 2. Workflow
1. Blockout with the main volumes (one `batch`), parts and pivots in place → `render_views`.
2. Refine forms: replace blockout boxes by lathes / extrusions / bevelled boxes where the silhouette needs curves.
3. Hard-surface layering: plates slightly offset from the base (0.05-0.1), panel gaps with thin dark boxes, bolts as small cylinders, trims as thin torus rings.
4. Materials pass: assign PBR presets per material zone; contrast rough vs glossy, metal vs paint.
5. Small glints: chrome edges, glass (opacity 0.35-0.5, roughness 0.05), emissive details.
6. Rig + animate, `validate_asset`, final renders from several angles.

## 3. Techniques
- **Lathe for anything turned**: bottles, cups, lamp posts, rocket bodies, chess pieces, helmets (lathe half profile with `arc` 360), domes.
- **Extrude for silhouettes**: blades, axe heads, wings, fins, shields, logos, ornaments; add `holes` for windows, handles, cut-outs.
- **Tapered cylinders** for limbs and organic forms; overlap joints with a sphere to hide seams.
- **Torus** for rims, rings, tubes bent in an arc (`arc` < 360), donuts, ropes (several small tori).
- **Custom mesh** only for small specific pieces (cut gems).
- Scale non-uniformly to get ovals, eggs, flattened domes.

## 4. Organic and characters (stylized)
- Toy / vinyl figure style works best: smooth sphere head (scale y 1.05), capsule limbs, mitten hands, simple facial features (eyes as glossy dark spheres with a tiny white emissive highlight sphere, eyebrows as thin bevelled boxes, mouth as a thin torus arc).
- Hair as a few large overlapping smooth shapes (scaled spheres, extrusions), not strands.
- Avoid realistic faces, fur and cloth folds: say so in your summary if the user asked for them, and deliver the stylized version.

## 5. Beta limits: be honest
- No sculpting or booleans: detail comes from geometry, materials and procedural textures. Custom meshes have no authored UVs, so textures on them are approximate.
- Very organic subjects (realistic animals, humans) will look stylized.
- If a request clearly needs sculpted realism, mention briefly that Low Poly or a stylized take may give a cleaner result, then do your best.

## 6. Checklist
- Visible edges bevelled (boxes are auto-chamfered in Normal), segments high enough that round things look round in `render_views`.
- At least the large surfaces carry a texture or a deliberate two-tone material break; no giant single flat colour.
- Materials physically plausible (no metalness 0.5 except worn/painted metal), roughness varied.
- Nothing floating, nothing gapped, centered, grounded (`validate_asset`).
- Triangles reasonable (< 120k): lower segments on small, far or hidden parts.
