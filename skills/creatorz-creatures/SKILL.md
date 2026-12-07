---
name: creatorz-creatures
description: Build voxel creatures, pets, monsters and mounts: quadrupeds, dragons, birds, fish, slimes, insects, golems, bosses: with anatomy templates, appeal rules for cute pets, rig layouts (body/head/legs/tail chains/wings/jaw) and matching animation presets. Use for any non-humanoid living thing.
---

# Voxel creatures & pets

## 1. Appeal first
- **Silhouette**: one dominant shape (round body, long neck, huge head) + one secondary (wings, tail) + small details (ears, horns, spikes). Avoid equal-sized masses.
- **Cute** = big head (≥ 50% of body volume), large eyes low on the face, small mouth, short limbs, round forms, pastel colors, glossy eye highlights.
- **Threatening** = small head vs large body, high narrow eyes, spikes, angular wedges, dark desaturated palette with neon eyes.
- Always give creatures a clear **face direction** (-Z) and asymmetric poses only through animation.

## 2. Anatomy templates (front = -Z, centered on x = 0, standing on y = 0)

### Quadruped (dog, cat, wolf, horse-like): ~28 long
| Part | Shape | Pivot | Parent |
|---|---|---|---|
| Body | `sphere center [0, 9, 2] radius [5, 4, 8]` or box [-5,6,-6]→[4,12,9] | [0, 9, 2] | root |
| Head | `sphere center [0, 14, -9] radius [4.5, 4, 4]` + snout `box` [-2,11,-14]→[1,13,-12] | [0, 12, -6] (neck base) | Body |
| FrontLeftLeg | `cylinder base [-3, 0, -4] axis y height 7 radius 1.5` | top → [-3, 7, -4] | Body |
| FrontRightLeg | mirror | | Body |
| BackLeftLeg | `cylinder base [-3, 0, 7] …` | top | Body |
| BackRightLeg | mirror | | Body |
| Tail, Tail2 | `tube` from [0, 11, 10] curving up/back | base of each segment | Body → Tail → Tail2 |
| Ears | `pyramid`/`wedge` on the head | (part of Head) | |

Use `duplicate_part(part: "FrontRightLeg", mirror: "x")` for the left legs. Animate with `animation_preset(preset: "quadruped_walk")` + `tail_wag`.

### Dragon / winged beast
- Body as an ellipsoid, long neck as a `tube` part `Neck` (pivot at the shoulders), head with horns (`cylinder radiusTop: 0` angled via `tube`), jaw as part `Jaw` (pivot at the jaw hinge) for roars.
- Wings: build the right wing as a thin membrane with `pixel_art(plane: "zy")` extruded 1 voxel on x, plus bone ridges with `tube`; part `RightWing` pivot at the shoulder (inner edge), then `duplicate_part(mirror: "x")`. Wing color: membrane 1-2 steps lighter/more saturated than the body, translucent feel with lighter edges.
- Tail chain of 3-4 parts (`Tail`, `Tail2`, `Tail3`) each child of the previous with pivot at its base → presets add follow-through delay automatically.
- Spikes along the back: one `pyramid` then `clone_region(repeat)` along +Z.
- Animations: `wing_flap` (loop), `float` for hover, `tail_wag` on the chain, an `attack` (bite: Jaw rotation x -25 → 10 with backOut, head lunge position z -2).

### Bird
- Round body, small head on top-front, wedge beak (orange), wings as flat `pixel_art` panels hugging the sides (parts `LeftWing`/`RightWing` pivot at shoulder), tail fan `pixel_art` at the back, thin legs (`line`).
- Idle: head bobs/tilts (look_around with low intensity), wings tucked; Fly: wing_flap 0.35 s.

### Fish / sea creature
- Body ellipsoid elongated on z, tail fin `pixel_art plane:"zy"` as part `Tail` (pivot at the body end), dorsal fin, side fins as small parts.
- Swim: tail rotation y ±25 (sine), body counter-rotation y ±6, slight forward/back bob.

### Slime / blob
- One `sphere(half: "+y")` or ellipsoid with flattened bottom, `ice` or `smooth` material, 2-3 shades vertical gradient, big eyes, optional inner core (smaller neon sphere inside glass/ice).
- Animate with `bounce` (squash & stretch). Keep volume constant: when y scale goes 0.8, x/z go 1.15.

### Insect / spider
- Segmented body (head, thorax, abdomen spheres), 6 or 8 thin legs (`tube` with a knee bend) as parts parented to the thorax, pivots at the body. Animate legs in alternating tripods (phase 0 / 0.5).

### Golem / boss
- Huge chunky blocks, small head sunk between shoulders, massive arms reaching the ground (gorilla proportions), cracks with neon (`paint_surface mode:"engrave"` then neon fill), moss via `noise_texture colors` with `onlyColor` on the top faces.
- Animations: heavy walk (walk preset intensity 0.7, duration 1.4 s), idle breathing slow (3 s), ground slam (both arms raise -150 x then slam to +40 with backOut, body drops 1 voxel at impact, camera-worthy anticipation of 0.4 s).

## 3. Pets (Roblox simulator style)
- Size 14-22 voxels, round, 2-3 main colors, huge eyes, tiny feet, optional accessories (bow, crown, wings).
- Must float or bounce in idle: `float` preset (pets follow the player).
- Rarity variants: recolor whole ramps (`recolor` with tolerance), add neon trims for legendary, `foil` gold for mythic.

## 4. Coloring creatures
- Belly / underside lighter and desaturated (counter-shading), back darker and more saturated.
- Pattern layers: stripes/spots via `paint_surface` on top/sides, or `noise_texture colors` with `scale 2-3` for fur patches.
- Eyes: neon for monsters, white+black+highlight for cute, colored iris (2 voxels) for realistic.

## 5. Rig checklist
- Root = Body. Head, legs, wings, tail are children with pivots at the joints.
- Chains (tail, neck, tentacles) as parent→child sequences.
- No voxel belongs to two parts; tail segments touch but don't overlap.
- Test poses: `render_views(animation: "Walk", time: 0.25)` and `time: 0.75`.
