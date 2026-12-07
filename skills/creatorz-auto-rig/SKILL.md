---
name: creatorz-auto-rig
description: Fit a correct skeleton to any model with auto_rig, get_section and set_joints - choosing the template, reading cross-sections, exact joint placement for humanoids, quadrupeds, tails, wings and props, and custom skeletons for creatures that fit no template.
---

# Auto-rig

`auto_rig` estimates joints from the shape and binds the mesh. It is a first draft: it can misplace elbows on bulky sleeves, or knees under a long coat. You check it and correct it.

## Choosing a template
| Model | Template |
|---|---|
| Two arms, two legs, upright: people, robots, knights, zombies, most monsters | `humanoid` |
| Four legs, horizontal spine: dogs, horses, lizards, dragons on the ground | `quadruped` |
| Long thin thing: snake, tentacle, rope, fish, tail on its own | `chain` with `segments` 6 to 16 |
| Anything else: spiders, birds in flight, trees, vehicles, doors, blobs | `custom` |

`analyze_model` suggests one from the cross-sections. Trust your eyes over the suggestion.

The humanoid template uses the Roblox R15 names: LowerTorso, UpperTorso, Head, LeftUpperArm, LeftLowerArm, LeftHand, RightUpperArm, RightLowerArm, RightHand, LeftUpperLeg, LeftLowerLeg, LeftFoot, RightUpperLeg, RightLowerLeg, RightFoot. Keep them: animation presets and the motion library rely on them.

## Checking
`render_views(views: ["front", "right"], skeleton: true)`. Bones are drawn in green with their names. Go through each joint:

| Joint | Where it belongs |
|---|---|
| Hips (LowerTorso) | Center of the pelvis, about 52% of height on realistic bodies, 35-45% on chibi |
| Spine (UpperTorso) | Bottom of the ribs, 62-65% of height |
| Neck (Head) | Base of the skull, where the head turns |
| Shoulder | Inside the top of the arm, not at the edge of the torso |
| Elbow | Middle of the arm's thickness, halfway down the arm |
| Wrist (Hand) | Where the forearm meets the hand |
| Hip joint (UpperLeg) | Inside the top of the thigh, x about 1/4 of body width from center |
| Knee | Middle of the leg, slightly forward of center (toward -Z) |
| Ankle (Foot) | Above the heel, at about 8% of height |

A joint at the surface of the body rather than in the middle of the limb means ugly deformation. Fix it.

## Correcting with cross-sections
`get_section` gives the exact center of a limb. To place a right knee at y = 9:
```
get_section(axis: "y", at: 9)
→ 2 pieces: center x=-3.1 z=0.2 and center x=3.1 z=0.2
set_joints(joints: {"RightLowerLeg": [3.1, 9, 0.2]})
```
For an arm held in T-pose, cut across it: `get_section(axis: "x", at: 9)` gives the center of the arm at x = 9.

`set_joints` moves joints without moving the geometry and rebinds the skin. Pass several joints at once, since each rebind has a cost.

## Custom skeletons
```
auto_rig(template: "custom", joints: [
  {name: "Body", position: [0, 10, 0]},
  {name: "Head", parent: "Body", position: [0, 14, -6]},
  {name: "LeftWing", parent: "Body", position: [-5, 13, 0], tail: [-24, 16, 0]},
  {name: "LeftWingTip", parent: "LeftWing", position: [-16, 15, 0], tail: [-30, 15, 0]},
  ...
])
```
Rules:
- One root. Its pivot is the center of mass: everything follows when it moves.
- Give `tail` to every leaf bone: it tells the skinning where the bone ends.
- Bones in a chain should overlap the mesh along its middle.
- More joints than the motion needs give worse weights. A wing needs 2 or 3, a finger none unless it is seen up close.
- Mirror names: the tools recognize Left and Right in names, and `mirror_keys` depends on them.

## Common shapes
- **Quadruped legs**: hind leg has hip, knee forward, hock backward, foot. Front leg has shoulder, elbow backward, wrist forward, paw.
- **Tail**: 3 to 6 bones, each joint centered in the tail, shorter toward the tip.
- **Bird**: Body, Neck, Head, two-bone wings, two-bone legs, one tail bone.
- **Spider**: Body and 8 legs of 3 bones each, named Leg1L, Leg1R and so on.
- **Door, chest, lever**: two bones. Root at the fixed part, child at the hinge line.
- **Vehicle**: Body as root, each wheel a child with its joint at the axle.
- **Tree, plant**: chain up the trunk, one bone per big branch.

## Voxels and shapes
`auto_rig` also works on them: each voxel or shape goes rigidly to its nearest bone. A shape crossing a joint will not bend, so split long shapes first if a limb must bend in the middle.

## If the weights look wrong
Bind again with `bind_skin` after moving joints by hand. A mesh made of several disconnected pieces (a hat, a belt, armor) is bound by proximity: an armor plate between two bones may tear. If it matters, say so to the user rather than hiding it.
