---
name: creatorz-lowpoly-characters
description: Building characters and creatures from mesh shapes (Low Poly and Normal modes): proportion templates (chibi, stylized hero, brute, quadruped, bird), body part recipes with exact shapes and coordinates, faces, hair, hands, clothing layers, and the part/pivot layout that animates well. Use for any humanoid, animal or monster mesh asset.
---

# Characters and creatures (mesh modes)

All coordinates below are for a character **H units tall** standing on y = 0, centered on x = 0, facing -Z. Scale everything by H/16 for other sizes. Build the right side (+X) and mirror.

## 1. Proportion templates (H = 16)
| Template | Head | Torso | Legs | Notes |
|---|---|---|---|---|
| Chibi / cute | radius 3.4, center y 11.8 | 4.5 tall, center y 6.6 | 2.8 | head ≈ 45% of height, tiny limbs, big eyes |
| Stylized hero | radius 1.6, center y 14.2 | 5.4 tall, center y 9.8 | 6.8 | broad shoulders (width 5), narrow waist |
| Brute / golem | radius 1.5, set low y 13 | huge 7 tall, width 8 | 4 short | arms reach the knees, fists big |
| Quadruped (dog, cat, fox) | radius 2, at front, y 9 | horizontal capsule length 7 at y 6 | 4 legs 4.5 tall | tail up at the back (+z) |
| Bird | body egg (sphere scale [1, 1.1, 1.3]) |: | thin legs 2.5 | beak = cone or wedge pointing -z |

## 2. Body recipes (stylized hero, H = 16)
- **Torso** (part `Torso`, pivot [0, 7, 0]): `cylinder` radius_top 2.4, radius_bottom 1.8, height 5.4, center [0, 9.8, 0], segments 8, `scale [1.15, 1, 0.8]`.
- **Hips**: `cylinder` radius 1.9, height 1.6, center [0, 7, 0], scale [1.1, 1, 0.8].
- **Head** (part `Head`, parent Torso, pivot [0, 12.6, 0] = neck): `sphere` radius 1.6 at [0, 14.2, 0] (detail 1), neck = cylinder r 0.5 h 1 at [0, 12.9, 0].
- **Right arm** (part `RightArm`, pivot [2.6, 12, 0] = shoulder): upper arm `cylinder` r_top 0.6 r_bottom 0.5 h 2.6 at [2.9, 10.6, 0], forearm r 0.5→0.42 h 2.4 at [3.05, 8.2, 0], hand `box` [0.9, 1, 0.6] bevel 0.15 at [3.1, 6.6, 0] (or sphere r 0.55). Shoulder cap: sphere r 0.75 at [2.6, 12, 0].
- **Right leg** (part `RightLeg`, pivot [1, 7, 0] = hip): thigh r 0.8→0.65 h 3.4 at [1, 5.2, 0], shin r 0.62→0.5 h 3 at [1, 2.3, 0], foot `box` [1.1, 0.7, 1.9] bevel 0.15 at [1, 0.35, -0.35].
- Then `duplicate_part(part: "RightArm", mirror: "x")` and `duplicate_part(part: "RightLeg", mirror: "x")`.

## 3. Faces
- **Eyes**: two small spheres (r 0.22-0.35, dark `#1e1e28`, roughness 0.2) slightly embedded in the head front (z = head_z - radius·0.92), at y ≈ head center + 0.1·r, x = ±0.45·r. Highlight: tiny white sphere (r 0.07) offset up-right, `emissive "#ffffff"` intensity 0.6.
- **Cute eyes**: bigger (r 0.45 on a chibi head), vertical oval (`scale [0.8, 1.15, 0.6]`), set lower on the face.
- **Nose**: small cone (r 0.2, h 0.4) rotated x -90 pointing -z, or skip for cute styles.
- **Mouth**: thin `torus` arc (`arc 140`, tube 0.05) rotated so the smile curves up, or a dark extruded crescent.
- **Brows**: thin bevelled boxes [0.6, 0.12, 0.15] tilted ±10° on z.
- **Ears**: flattened spheres (scale [0.4, 1, 0.8]) on the sides, or cones for elves / animals.

## 4. Hair, hats, clothing
- Hair: a cap = sphere radius 1.05×head, scaled [1, 0.75, 1.05], moved up/back so the face shows; bangs = 3-5 small cones or wedges fanned on the forehead; ponytail = tapered cylinder + sphere.
- Clothing is a **slightly bigger shell** of the body shape (+0.08-0.15 radius) in another color: shirt = torso copy, belt = thin cylinder/torus at the waist, boots = taller foot boxes + cylinder cuff.
- Armor: bevelled boxes and extruded plates over the torso, shoulder pads = half spheres (`sphere` + `scale [1, 0.6, 1]`) or wedges.
- Capes: an `extrude` outline (trapezoid) depth 0.15, rotated to hang from the shoulders; own part `Cape` (pivot at the neck) to animate.

## 5. Creatures
- **Quadruped**: body capsule horizontal (rotation [90, 0, 0]), head sphere at the front (-z), snout cone or squashed sphere, 4 legs as tapered cylinders, tail = 2-4 cones/cylinders in a chain of parts (Tail1 → Tail2) for wagging.
- **Dragon / wings**: wing = `extrude` with a bat-wing outline (5-7 points), depth 0.15, part `RightWing` with pivot at the shoulder blade; mirror for the left.
- **Slime / blob**: sphere scale [1, 0.75, 1] with jitter 0.05 (Low Poly), glossy roughness 0.3, eyes on top.
- **Golem**: jittered icosphere rocks (detail 0-1, jitter 0.2) as body parts, emissive runes as thin boxes.
- **Insects**: segmented body (3 squashed spheres), 6 thin tapered cylinders legs, antennae = thin cylinders + small spheres.

## 6. Parts and pivots (animation-ready)
Hierarchy: `Torso` (root, pivot at the hips) → `Head`, `LeftArm`, `RightArm`, `LeftLeg`, `RightLeg`, extras (`Tail`, `Cape`, `LeftWing`…). Pivots exactly at the joints listed above. Weapons as their own part parented to the hand's arm, pivot in the grip.

## 7. Quality checks
- Front render: shoulders wider than hips (heroes), eyes level, symmetric.
- Side render: slight forward lean of the head, feet pointing -z, nothing sticking through the body unintentionally.
- Joints covered (sphere caps at shoulders/knees in Normal mode), no gaps when limbs rotate ±45°.
