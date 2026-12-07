---
name: creatorz-animatorz
description: The Animatorz workflow from an imported or existing model to finished animation - inspect, fix orientation, rig, check the skeleton, block poses, polish, verify. Read this first in every Animatorz run, then creatorz-auto-rig if there is no skeleton and creatorz-motion-library before keying.
---

# Animatorz workflow

The user gives you a model and a motion. You deliver a correct skeleton and animation with weight and intent. Do the steps in order. Skipping the skeleton check is the most common way to waste a whole run.

## 1. Inspect
`analyze_model` gives size, skeleton, clips and cross-sections. Then `render_views(views: ["front", "right"])`.

Check:
- **Facing**: the front must face -Z. In the `front` view you see the face. If you see the back, `transform_model(rotate: [0, 180, 0])`.
- **Upright**: head up, feet at y = 0. FBX and OBJ files sometimes arrive lying down: `transform_model(rotate: [90, 0, 0])` or `[-90, 0, 0]`.
- **Rest pose**: T-pose, A-pose or arms at the sides. It changes every arm value (see creatorz-motion-library).

`transform_model` is not undoable and does not convert existing rotation keys, so do it before anything else. Never run it on a model that already has useful clips.

## 2. Skeleton
- Model with bones and clips: read the bone names with `get_scene`. Keep them. Add to its existing clips or make new ones.
- No skeleton: `auto_rig`. See creatorz-auto-rig.
- Voxel or shape assets built in Creatorz: parts are already rigid bones. Check pivots with `render_views(skeleton: true)` and fix them with `set_joints` (or `update_part` for one part).

Never start keying before you have looked at `render_views(views: ["front", "right"], skeleton: true)` and every joint sits where the real joint is.

## 3. Block
One `set_pose` per key pose, several poses per `batch`. Key the extreme poses only: contact and passing for a walk; anticipation, strike and recovery for an attack. At this stage:
- Use `constant` easing on the first pass only if you want to judge poses, otherwise `sineInOut`.
- Start with the root and the torso, because they carry the weight. Arms and head come last.
- Set `duration` and `loop` on the first `set_pose`.

## 4. Check poses
`render_views(animation: "Walk", time: 0.25, views: ["front", "right"])` at each extreme. Look for:
- Knees bending backward, elbows bending the wrong way.
- Feet below y = 0, or floating at contact.
- A limb through the body.
- A rotation that went the wrong way round (a value above 180 is usually a mistake).

## 5. Polish
This is what separates an animation from a preset:
- **Mirror**: animate the right side, then `mirror_keys(phase: 0.5)` for a cycle or `phase: 0` for symmetric motion.
- **Overlap**: `shift_keys` delays a child after its parent, 0.03 to 0.08 s per link: Head after UpperTorso, forearm after upper arm, Tail2 after Tail1.
- **Rhythm**: `retime_animation` to the length that feels right. Faster reads lighter and snappier.
- **Asymmetry**: a real idle has a slightly different left and right. Offset one shoulder a few degrees.
- **Easing**: `cubicOut` after a fast strike, `cubicIn` into an impact, `backOut` for a settle that overshoots.

## 6. Finish
`validate_asset`: fix every HIGH and any loop that pops. A looping clip must have its last key equal to its first. Report what exists, by name, with lengths.

## What the skin can and cannot do
Heat-diffusion weights bend well at elbows and knees. Shoulders and hips under extreme angles collapse a little: keep upper arms under about 120 degrees from rest unless the shot needs it, and keep the torso twist spread across LowerTorso and UpperTorso rather than all on one.
