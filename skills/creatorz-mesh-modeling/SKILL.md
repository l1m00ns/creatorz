---
name: creatorz-mesh-modeling
description: The Normal mode (beta) workflow: smooth-shaded 3D assembled from parametric shapes with bevels, high segment counts, lathes and extrusions, PBR materials, hard-surface techniques (panel lines, chamfers, layered plates), how to keep organic shapes stylized, and the limits of the beta. Read first for every Normal asset.
---

# Normal (smooth 3D) modeling: beta

Normal mode makes smooth, physically shaded assets. You still **assemble parametric shapes**: you cannot sculpt or subdivide freely: so aim for a clean **stylized / hard-surface** result (a good mobile game or a product render), not photorealism.

## 1. Settings that make it look "real 3D"
- Segments: 32-48 for visible round shapes, 24 for small ones, 64 for hero pieces (wheels, goblets, helmets). Spheres: default 40 × 28.
- **Bevel every visible box** (`bevel` 0.05-0.2): perfectly sharp edges look fake under smooth lighting.
- Extrudes with `bevel` 0.03-0.1 for blades, plates, logos.
- Materials from creatorz-pbr-materials: metals have `metalness: 1`; most things `metalness: 0` with roughness doing the work.
- Lights: `emissive` + `emissive_intensity` 1.5-4 for lamps, screens, magic, lava (bloom picks it up).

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
- No sculpting, booleans or UV textures: detail comes from geometry and materials.
- Very organic subjects (realistic animals, humans) will look stylized.
- If a request clearly needs sculpted realism, mention briefly that Low Poly or a stylized take may give a cleaner result, then do your best.

## 6. Checklist
- Visible edges bevelled, segments high enough that round things look round in `render_views`.
- Materials physically plausible (no metalness 0.5 except worn/painted metal), roughness varied.
- Nothing floating, nothing gapped, centered, grounded (`validate_asset`).
- Triangles reasonable (< 120k): lower segments on small, far or hidden parts.
