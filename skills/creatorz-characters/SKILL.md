---
name: creatorz-characters
description: Build humanoid voxel characters (Roblox R6-style blocky heroes, NPCs, chibi avatars, robots, knights, wizards) with exact proportions, coordinates, face design, clothing/armor layering, hair, accessories, and an animation-ready rig (Torso/Head/Arms/Legs + held items) with correct pivots. Use for any humanoid or bipedal character.
---

# Voxel characters

## 1. Proportion templates (front faces -Z, centered on x = 0, feet at y = 0)

### A. Roblox classic (≈30 voxels tall, R6-like)
| Part | Box min | Box max | Pivot (joint) | Parent |
|---|---|---|---|---|
| Torso | [-4, 12, -2] | [3, 21, 1] | [0, 12, 0] (hips) |: (root) |
| Head | [-4, 22, -4] | [3, 29, 3] | [0, 22, 0] (neck) | Torso |
| RightArm | [4, 12, -2] | [7, 21, 1] | [6, 21, 0] (shoulder) | Torso |
| LeftArm | [-8, 12, -2] | [-5, 21, 1] | [-6, 21, 0] | Torso |
| RightLeg | [0, 0, -2] | [3, 11, 1] | [2, 12, 0] (hip) | Torso |
| LeftLeg | [-4, 0, -2] | [-1, 11, 1] | [-2, 12, 0] | Torso |

Head is 8×8×8 (deeper than the torso, like Roblox). Front face plane of the head = z = -4 (the first voxel row hit from the front). Eyes ≈ y 25-26, mouth ≈ y 23-24.

### B. Chibi (≈24 tall, head-heavy)
| Part | min | max | pivot |
|---|---|---|---|
| Torso | [-3, 6, -2] | [2, 12, 1] | [0, 6, 0] |
| Head (sphere-ish) | center [0, 17.5, 0], radius [6, 5.5, 5.5] | | [0, 13, 0] |
| RightArm | [3, 7, -1] | [4, 12, 0] | `"top"` → [4, 13, 0] |
| LeftArm | [-5, 7, -1] | [-4, 12, 0] | `"top"` → [-4, 13, 0] |
| RightLeg | [0, 0, -2] | [2, 5, 1] | [1, 6, 0] |
| LeftLeg | [-3, 0, -2] | [-1, 5, 1] | [-2, 6, 0] |

### C. Heroic / realistic (≈36-40 tall, 7.5 heads)
Head 6×7×6, torso 8 wide tapering to 6 at the waist (use two boxes), arms 3 wide reaching mid-thigh, legs 3-4 wide 17-18 tall, feet 1-2 voxels longer toward -Z.

Adjust per character: a muscular orc gets wider shoulders (torso 10-12 wide) and thicker arms; a wizard gets a long robe (legs hidden inside a cone/frustum robe part that is a child of Torso: then animate the robe with subtle sway instead of leg swings).

## 2. Build order

1. `log_progress(phase: "blockout")`, then create the rig parts with `create_part` (Torso first as root, then children with pivots from the table): or build each box directly with `part:` set and fix parents/pivots after.
2. Block each part with `box` in flat base colors (skin, shirt, pants, shoes).
3. `render_views` front + right. Fix proportions now.
4. **Shape refinement**: bevel the head corners (remove the 4 vertical edge columns or the 8 corner voxels), add a slight neck, shape shoulders (remove the top outer corner voxel of each arm), add shoes 1 voxel longer at the front (`box` from z = -3).
5. **Clothing layers**: paint regions with `box mode:"paint"`: shirt over torso + upper arms, pants over legs, belt row at the waist (`paint_surface` on all 4 sides or a thin `box`), shoes bottom 2-3 rows. Add volume (collars, pauldrons, cape, hood) with `fill` mode so you don't overwrite.
6. **Face** with `paint_surface(side: "front", part: "Head", centerU: 0, topV: 26)`: see the pattern library in **creatorz-blueprints**. Eyes 2 voxels apart minimum; mouth centered; optional `emboss` nose for realistic styles only.
7. **Hair**: a hair cap with `box`/`sphere mode:"fill"` around the top and back of the head (1-2 voxels thick), bangs via `paint_surface` / `blueprint`, spikes with `pyramid`/`tube`, ponytail as a separate `Hair` part child of Head (it can sway). Keep the face area clear.
8. **Accessories**: hats (separate part child of Head if they should be removable), backpacks (child of Torso), weapons (child of RightArm, pivot at the grip).
9. **Mirror**: build RightArm + RightLeg completely, then `duplicate_part(part: "RightArm", mirror: "x")` → `LeftArm` with mirrored pivot. For details on the torso/head use `mirror(part: "Torso", axis: "x", plane: 0)`.
10. Colors: ramps from **creatorz-art-direction**; `auto_shade(part: "*", strength: 0.15)`; light `noise_texture` (0.04) on cloth only for detailed styles.
11. Rig check with `get_scene`: every limb parented to Torso, pivots at joints.
12. Animations: at least **Idle**; for player characters also **Walk** (+ **Run**, **Jump**, an **Action** fitting the character: Attack for warriors, Cast for wizards, Wave for NPCs). See **creatorz-animation**.

## 3. Held items & grip
- The hand is the bottom 2-3 voxels of the arm. The item's grip passes through the hand center: for the right arm template, grip center ≈ x 6, y 13, z -0.5.
- A sword held forward: blade along -Z (pointing forward) or +Y (raised). Build it in place around the hand, as part `Sword` with `parent: "RightArm"` and pivot at the grip.
- Shields: part `Shield` child of LeftArm, plate facing -X/−Z on the outer side of the arm.

## 4. Character archetype notes
- **Knight**: helmet = head volume + 1 voxel shell (`box fill`), visor slit engraved with `paint_surface(mode:"engrave")`, plume `tube` on top; pauldrons = half spheres on shoulders (part of the arms so they move); tabard painted on torso front/back with emblem.
- **Wizard**: tall cone hat (`cylinder radiusTop: 0` + brim `cylinder height 1 radius 6`), long robe (frustum cylinder from waist to ground, child of Torso; legs hidden or removed), staff with neon gem in the right hand, beard as `blueprint` on the lower face.
- **Robot**: metal + gunmetal ramps, visor with neon eye strip, antenna (`line` + small neon sphere), panel seams engraved, joints as dark cylinders at shoulders/hips.
- **Ninja**: black outfit ramp, mask leaving an eye band of skin, red scarf (`tube`) trailing as a child part (animate with lag).
- **Zombie**: zombie skin ramp, torn clothes (remove random edge voxels with `place_voxels mode:"remove"`), arms forward pose in idle (rotation x ≈ 80).
- **Astronaut**: white outfit ramp, glass visor (`material: "glass"`) over a dark face, backpack, orange accents.

## 5. Faces cheat-sheet (8-wide head, front plane, centerU 0)
- Eye row topV 26, 2-high eyes at columns 2 and 5: `["..b..b..", "..b..b.."]`.
- Mouth at topV 23: smile `[".b....b.", "..bbbb.."]`.
- Highlights: put white voxels on the same upper-outer side of both eyes.
- Expressions: brows (1 row above the eyes) angled inward = angry, outward = sad; a single raised brow = smug.

## 6. Quality checklist for characters
- Head reads clearly from the front at small size; eyes not touching the head edge.
- Arms hang beside the torso with no gap and no overlap (exactly adjacent x ranges).
- Legs touch the ground at y = 0; feet do not intersect each other.
- Each limb is its own part, parented to Torso; pivots at shoulders/hips/neck.
- The rest pose is a neutral A/T-less "I" pose (arms down): animations do the rest.
