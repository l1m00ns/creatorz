---
name: creatorz-rigging
description: Rigging voxel assets in Creatorz for animation and Roblox export: splitting a model into parts, hierarchies, pivot placement per joint type, naming conventions the presets and Motor6D export rely on, held items, chains (tails, capes, tentacles), mechanical joints (wheels, doors, turrets), and rig verification. Use before animating anything.
---

# Rigging voxel assets

In Creatorz a **part** is a rigid group of voxels with a **pivot** (its joint) and a **parent**. Exported to Roblox, each part becomes a bone Part connected to its parent by a Motor6D named after the part. A clean rig = predictable animation everywhere.

## 1. Golden rules
1. **One moving piece = one part.** Static decoration stays in its parent part.
2. **Every voxel belongs to exactly one part**: never overlap two parts on the same cell.
3. **Pivot = the joint**, in continuous coordinates (voxel x spans [x, x+1]).
4. **Shallow hierarchies**: limbs are direct children of the torso/body. Chains only for tails, necks, capes, tentacles, antennas.
5. **Names are PascalCase, unique, with sides spelled out**: `LeftArm`, `RightWing`, `Tail2`, `WheelFL`.

## 2. Build-in-parts vs split-later
- **Preferred**: build each volume directly in its part (`box {part: "Head", …}`): parts are auto-created.
- **Split later**: blockout in `Main`, then `reassign_voxels {from: "Main", to: "Head", region: {...}}` per piece. Useful for organic sculpting.
- Set parents: `update_part {part: "Head", parent: "Torso"}`. Roots have no parent.

## 3. Pivot placement cheat-sheet
| Joint | Pivot | Keyword helper |
|---|---|---|
| Hip (leg) | top-center of the leg | `update_part {pivot: "top"}` |
| Shoulder (arm) | 1 voxel below the arm top, centered | `"top"` then lower y by 1 |
| Neck (head) | bottom-center of the head | `"bottom"` |
| Torso / body root | between the hips (center of mass, low) | exact coords |
| Wing | inner edge where it meets the back | `"left"` for the right wing, `"right"` for the left wing (inner side) |
| Tail segment | where the segment attaches (front end) | `"front"` (tails point backward, +Z) |
| Jaw | hinge at the back of the mouth | exact coords |
| Door | hinge edge | `"left"` / `"right"` |
| Lid / chest top | back edge | `"top_back"` |
| Wheel | exact axle center (continuous) | `"center"` |
| Propeller / rotor | hub center | `"center"` |
| Turret (yaw) | center of the base ring | `"bottom"` |
| Barrel (pitch) | trunnion where it meets the turret | exact coords |
| Held weapon | grip center inside the hand | exact coords |

Always verify with `get_scene`: pivots are listed per part.

## 4. Standard rigs
**Biped** (`Torso` root at the hips): `Head`, `LeftArm`, `RightArm`, `LeftLeg`, `RightLeg` (+ `Sword`/`Shield`/`Staff` as child of the hand's arm, `Cape`/`Hair` as children of Torso/Head).

**Quadruped** (`Body` root): `Head` (+ `Jaw`), `FrontLeftLeg`, `FrontRightLeg`, `BackLeftLeg`, `BackRightLeg`, `Tail` → `Tail2` → `Tail3`.

**Winged / flyer**: `Body`, `Head`, `LeftWing`, `RightWing`, `Tail…`, optional legs.

**Vehicle**: `Body` root; `WheelFL/FR/BL/BR` (or `Wheel_FL`…), `Door`, `Turret` → `Barrel`, `Propeller`.

**Props**: `Base` (static) + moving piece (`Lid`, `Door`, `Blades`, `Gem`).

These names are what `animation_preset` auto-detects. Use `parts: {"leftArm": "ArmL"}` only if you deviate.

## 5. Symmetry
Build the right side (+X) completely (voxels, pivot, children), then `duplicate_part {part: "RightArm", mirror: "x"}` → `LeftArm` with mirrored pivot and swapped names in children. The mirror plane defaults to the center of the rest of the asset.

## 6. Chains (follow-through)
- Each segment 3-6 voxels long, slightly overlapping visually but not in cells.
- Parent each segment to the previous one; pivot at the attachment end.
- Taper radius along the chain (`tube` radius `[r, r*0.8]` per segment).
- Animate with `tail_wag` (auto phase delay) or hand keys with +0.08-0.12 s delay per segment.

## 7. Verification checklist
- `get_scene`: tree is correct, every pivot sits on a joint, no empty helper parts.
- `render_views {animation: "Idle", time: 0.5}` and an extreme pose (`Walk` at 0.25): no limb passes through the body, nothing detaches.
- Root part pivot near the ground center for vehicles/props, at the hips for characters.
- Roblox: names unique and without special characters (export uses them as Motor6D names).

## Automatic fitting
For a model that already exists, in one piece or imported, `auto_rig` fits a skeleton and binds it, `set_joints` corrects it. See creatorz-auto-rig. `render_views(skeleton: true)` shows bones and names over the model: check it every time a rig changes.
