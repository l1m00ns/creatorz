---
name: creatorz-lowpoly-modeling
description: The Low Poly mode workflow and art rules: faceted shading, triangle budgets, segment counts per shape, silhouette-first blockout, primitive vocabulary (tapered cylinders, icospheres, cones, extrudes, lathes), palette and color blocking, overlaps, readability at game distance and rigging-friendly part splits. Read first for every Low Poly asset.
---

# Low Poly modeling

Goal: an asset that looks **hand-made by a good low-poly artist**: clean facets, strong silhouette, few triangles, flat colors with smart value contrast. Not voxels, not a smooth sculpt.

## 1. The look
- **Facets are the style**: flat shading is on by default. Every face catches light differently: that is your "texture". Use it: tilt planes, taper cylinders, rotate shapes slightly.
- **Low segment counts**: cylinders/cones 5-10 (6 for thin limbs, 8 for bodies, 10 for big round things), capsules 6-8, icosphere `detail` 0 (chunky gems/rocks) or 1 (heads, fruit), torus `segments` 6. Never above 12 in Low Poly.
- **Big shapes first, details last**, and details only where the eye goes (face, weapon, emblem).
- **Budget**: prop 300-2,000 triangles, character 1,500-6,000, creature/vehicle 2,000-8,000, environment piece up to 10,000. `validate_asset` warns above 8,000.

## 2. Workflow
1. Plan in one line: primary mass, secondary masses, 3 signature details, palette (4-8 colors + 1-2 accents).
2. **Blockout** (one `batch`): the 3-8 biggest shapes that define the silhouette, already in their parts with pivots at the joints.
3. `render_views(["front", "right", "iso"])` → fix proportions (head size, limb length, stance) before any detail.
4. **Secondary forms**: tapers, bevels on big boxes (Low Poly bevel = 1 segment chamfer), shoulder pads, belts, hair chunks, roof overhangs.
5. **Details**: eyes, nose, buttons, rivets, cracks, gems: small shapes slightly embedded in the surface.
6. **Color pass**: color blocking per shape; a darker shade for undersides/inner parts, a lighter one for top/edge pieces; one accent color at the focal point; emissive only for real light sources.
7. Rig + animate (creatorz-rigging, creatorz-animation), `validate_asset`, final renders.

## 3. Shape vocabulary
| Want | Use |
|---|---|
| Organic limb, tapered | `cylinder` with `radius_top` ≠ `radius_bottom`, 6 segments, or `capsule` 6 segments |
| Head / round body | `sphere` detail 1, often `scale [1, 0.95, 1.05]`; or an 8-segment `cylinder` with bevelled box hair |
| Chunky rock, bush, cloud | `sphere` detail 0-1 + `jitter` 0.15-0.3 × radius, random `seed`, non-uniform scale |
| Pointy (horns, spikes, beak, roof) | `cone` 4-6 segments, `pyramid`, or `wedge` |
| Flat cut-out (blade, leaf, wing, ear, shield) | `extrude` with 5-12 outline points, depth 0.2-0.6 |
| Turned object (vase, potion, cup, column) | `lathe` with 6-8 segments and 5-10 profile points |
| Mechanical (box with chamfers) | `box` with `bevel` 0.1-0.3 |
| Hair / fur | 3-7 cones or wedges fanned around the head, or a jittered icosphere cap |
| Fingers | skip them for small characters (mitten hands = bevelled box or capsule); 3 capsules for bigger hands |

## 4. Proportions and silhouette
- Readable from far away: exaggerate the main feature (big head for cute characters, huge fists for brutes, long blade for legendary swords).
- Vary the rhythm: big / medium / small. Avoid same-size shapes side by side.
- Squint test in `render_views`: the front and side silhouettes alone must tell what the asset is.
- Stance: feet slightly apart, weight centered over y = 0, front facing -Z.

## 5. Color for low poly
- 4-8 main colors, each region ONE flat color; contrast neighbours in value (light vs dark), not just hue.
- Skin: `#f2c49b` (light), `#d9a066`, `#a86b45`, `#6b4026`; cheeks a slightly redder shade.
- Nature: grass `#6ab04c` / `#4f8a3a` / `#a3cb38`, bark `#7a5230` / `#5c3b22`, stone `#9aa0a6` / `#6b7178`.
- Metal in Low Poly: flat grey `#b8c0c8` with `metalness 0.6`, `roughness 0.45` reads well; gold `#e8b84a` metalness 0.8.
- Keep `roughness` 0.7-0.9 for most surfaces (default 0.82) so facets read.

## 6. Parts for rigging
Split into parts exactly where things move: Torso (root), Head, LeftArm/RightArm, LeftLeg/RightLeg, Tail, Wings, Wheel_*, Lid, Door. Pivots at the joint (shoulder top, hip, neck base, hinge, axle center). Build the right side, then `duplicate_part(mirror: "x")`.

## 7. Checklist before finishing
- No gaps between connected shapes, nothing floating (`validate_asset`).
- Lowest point on y = 0, centered on x = 0 / z = 0.
- Segment counts low, triangles within budget.
- Palette tight, value contrast between neighbours, focal accent present.
- Renders front / right / iso / back look clean; animations checked at key times.
