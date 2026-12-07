---
name: creatorz-voxel-modeling
description: Core workflow for building Roblox-style voxel 3D assets with the Creatorz MCP tools (no Blender needed): coordinate system, phases, tool selection, scale, parts/rigs and the self-review loop. Read this FIRST for any Creatorz generation or edit.
---

# Creatorz voxel modeling: core workflow

You build voxel assets **live** inside the Creatorz app through MCP tools. Every tool call is visible to the user immediately in the 3D playground, and every mutating call is one undo step. The bar is what a professional Roblox artist would ship: a strong silhouette, clean proportions, a deliberate palette, readable details, a correct rig and animations with weight.

## 1. The coordinate system (never get this wrong)

| Concept | Rule |
|---|---|
| Up | **+Y**. The asset stands on **y = 0** (lowest voxel at y = 0). |
| Front | The asset faces **-Z** (Roblox `LookVector`). The "front" view looks at the asset from -Z. |
| Right / left | The asset's **right side is +X**, its left side is -X. In a front view, the asset's right side appears on the **left** of the image (you face it). |
| Voxel cell | Voxel `(x, y, z)` fills the cube `[x, x+1] × [y, y+1] × [z, z+1]`; its center is `(x+.5, y+.5, z+.5)`. |
| Centering | Center the asset on x = 0 and z = 0. Even width W → x from `-W/2` to `W/2-1` (mirror plane 0). Odd width → x from `-(W-1)/2` to `(W-1)/2` (mirror plane 0.5). |
| Pivots & planes | Continuous coordinates. A shoulder between voxels x=3 and x=4 is at x = 4.0. |
| Rotations | Euler **degrees**, XYZ order, around the part pivot. `+X` swings a hanging limb forward (toward -Z). `+Z` raises the right (+X) arm outward, `-Z` raises the left arm. `+Y` turns the head to its own left. |

## 2. Phases (always in this order)

Call `log_progress` at the start of each phase with a friendly message and a cumulative percentage.

0. **Discovery (0-2%)**: `get_scene`, then (new assets, or ambiguous edits) call `ask_user` ONCE with 1-10 targeted questions: see **creatorz-discovery**. Wait for the answers; they override your assumptions. Skip only when the run says questions are disabled.
1. **Plan (2-5%)**: read the relevant skills, decide from the brief + answers: target size in voxels, proportions, part list (rig), palette (3-5 ramps of 3-5 shades), materials. Write the plan in `log_progress(phase: "plan")`. Call `set_project_info` with a short evocative name.
2. **Blockout (5-35%)**: big primary volumes only, using `box`, `sphere`, `cylinder`, `tube`, `wedge`, `pyramid` in **flat base colors**. If the asset will be animated, build each volume **directly in its own part** (`part: "Torso"`, `part: "Head"`…). Then `render_views` (front, right, iso, top) and fix proportions before going further.
3. **Secondary shapes (35-55%)**: carve with `mode: "remove"`, add bevels/rounding (remove corner voxels), add secondary masses (ears, horns, pauldrons, roof overhangs…). Use `mirror` / `duplicate_part(mirror: "x")` for symmetry instead of building both sides.
4. **Details (55-70%)**: faces and decals with `paint_surface`, small precise features with `blueprint` or `place_voxels`, repeated details with `clone_region(repeat)`. Keep 1-voxel details where they read; avoid noise.
5. **Color & material (70-80%)**: apply ramps: base → `gradient` for large forms, `noise_texture` (amount 0.04-0.12) for organic surfaces, `auto_shade` (strength 0.12-0.25) once at the end, accents with `neon` (eyes, runes, lights), `metal`/`foil` for metal, `glass` for windows/potions.
6. **Rig (80-88%)**: make sure every moving piece is its own part with a correct parent and pivot (`update_part(pivot: "top")` for hanging arms/legs, `"bottom"` for heads, `"left"` / `"right"` for hinges…). Verify with `get_scene`.
7. **Animate (88-95%)**: read **creatorz-animation**. `animation_preset` to get timing-correct bases, then refine with `set_keyframes` (anticipation, overshoot, follow-through, secondary motion). Check key poses with `render_views(animation, time)`. Leave a good default playing with `preview_animation`.
8. **Review (95-100%)**: read **creatorz-quality-review**, render front/back/right/iso, fix issues, `remove_floating`, optionally `hollow` very large solid parts, then `log_progress(phase: "done", progress: 100)` and write the summary.

## 3. Choosing the right tool

| Need | Tool | Notes |
|---|---|---|
| Rectangular masses, walls, platforms | `box` | `hollow` + `wall` + `open` for containers/rooms |
| Round masses, heads, bellies, rocks, canopies | `sphere` | `radius: [rx, ry, rz]` for ellipsoids, `half: "+y"` for domes |
| Limbs, trunks, pillars, wheels, barrels, cones, horns | `cylinder` | `radiusTop` for taper/cone, `axis: "x"` for wheels |
| Curved organic shapes: tails, tentacles, horns, vines, hair, handles | `tube` | control points + tapering `radius: [3, 2, 1, 0.5]` |
| Rings, halos, tires | `torus` | |
| Roofs, ramps, beaks, blade tips | `wedge`, `pyramid` | two wedges back-to-back = gable roof |
| Exact small shapes, emblems, armor patterns, windows | `blueprint` | ASCII layers + legend, see **creatorz-blueprints** |
| Flat items: swords, leaves, signs, flames | `pixel_art` | extrude a sprite `depth` voxels |
| Faces, logos, stripes, scales, cracks on existing surfaces | `paint_surface` | paint / emboss / engrave from one side |
| A handful of voxels | `place_voxels` | ≤ 4000 entries; avoid for big shapes |
| Carving holes, eye sockets, mouths, windows | any shape with `mode: "remove"` | |
| Recoloring existing voxels | shape with `mode: "paint"`, `recolor`, `gradient` | `paint` never adds voxels |
| Symmetry | `mirror` (inside a part), `duplicate_part(mirror: "x")` (left/right parts) | names Left↔Right are swapped automatically |
| Repetition | `clone_region` with `offset` + `repeat` | fence posts, rivets, teeth, windows |
| Moving / rotating a chunk | `transform_voxels` | 90° steps |
| Rescaling a blockout | `scale_voxels(factor: 2)` | then add detail at the new resolution |
| Organic texture | `noise_texture` | subtle! |
| Volume lighting | `auto_shade` | once, near the end |

Brush parameters shared by all shape tools: `part`, `color` (hex preferred), `material`, `mode` (`add` default, `fill`, `paint`, `remove`).

## 4. Scale guide (voxels)

| Asset | Typical size (largest dimension) |
|---|---|
| Pickup / icon item (coin, gem, potion, food) | 8-16 |
| Hand weapon (sword, axe, staff) | 16-32 long |
| Roblox-style character / NPC | 28-36 tall (see **creatorz-characters**) |
| Chibi pet | 14-24 |
| Creature / mount | 24-48 |
| Vehicle | 32-64 long |
| Small building / prop set | 40-80 |
| Boss / large building | 64-128 |

Export uses 0.25 studs per voxel by default → a 32-voxel character is 8 studs tall. Keep the voxel count reasonable: < 30k voxels for characters, < 80k for buildings (`hollow` big solid volumes).

## 5. Parts & rigs

- A **part** is a named group of voxels with a **pivot** and an optional **parent**. Parts are what animate. Static assets can live in a single part `Main`, but anything with moving pieces must be split.
- Voxels are always placed in **world coordinates**. The part only decides which group they belong to. Building the left arm with `part: "LeftArm"` is enough to create that part (auto-created as a root part): then set its parent with `update_part(parent: "Torso")`, or create it beforehand with `create_part(name, parent, pivot)`.
- Name parts in PascalCase with clear sides: `Torso`, `Head`, `LeftArm`, `RightArm`, `LeftLeg`, `RightLeg`, `Tail`, `Tail2`, `LeftWing`, `Jaw`, `Lid`, `WheelFL`, `Sword`. Presets detect these names.
- Pivots: set them **after** the part has voxels using keywords (`update_part(part: "RightArm", pivot: "top")`) or exact coordinates. The pivot is the joint: shoulder, hip, neck, wrist, hinge, axle.
- A weapon held in a hand is a child of that arm (`Sword` → parent `RightArm`) so it follows attacks.
- Avoid deep chains unless needed (tails, tentacles): 1 level for limbs is the Roblox norm.

## 6. Efficient call patterns

- Prefer **few, big, meaningful calls**: one call can place thousands of voxels.
- Build one side then mirror; build one window then clone.
- Use `mode: "fill"` to add a shell layer without overwriting details.
- When editing an existing asset: `get_scene` → `render_views` → targeted edits. Never rebuild what the user did not ask to change.
- If a call produced a bad result, `undo` (steps: 1) instead of manually reverting.
- `get_slice` gives exact ASCII layers when you need precision (e.g. where exactly is the face plane?).
- `focus_camera(part)` while working on a region makes the live build easier to follow for the user.

## 7. Definition of done

- Silhouette reads clearly from front and side at thumbnail size.
- Symmetric where it should be; intentional asymmetry elsewhere.
- No floating voxels (`remove_floating`), no z-fighting overlaps of parts (each voxel belongs to exactly one part).
- Palette: 3-5 hue families, each with 3-5 shades; no muddy mid-greys unless intentional.
- Rig parts named, parented and pivoted; animations loop seamlessly and use easing.
- Final message: what was built, parts and animations, 2-3 variation ideas.

See `reference/tool-cheatsheet.md` for copy-ready examples of every tool.

## Work in batches
Group the calls of each phase in one `batch` (blockout, a region's details, a color pass): fewer round trips, one undo step per phase. Take a `checkpoint` after the blockout and before experiments, and run `validate_asset` before the final summary (see creatorz-workflow).
