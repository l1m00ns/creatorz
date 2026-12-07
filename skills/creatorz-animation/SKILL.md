---
name: creatorz-animation
description: Principles of animation for rigs in Creatorz - the 12 principles applied to rigid parts and skinned meshes, timing/spacing tables, easing choice, rotation conventions, rigging requirements, and detailed recipes (idle, walk, run, jump, attack, cast, wave, hit, death, fly, swim, tail/cape follow-through, doors, vehicles, pickups) using animation_preset + set_keyframes + render_views checks. Use before creating or editing any animation.
---

# Animation

Animations are judged on **timing, weight and polish**. Presets give a correct base; your job is to refine them into something that feels hand-animated.

## 1. Tools & data model
- A **clip** (`create_animation`) has a name, duration (s), loop flag and Roblox priority (`idle`, `movement`, `action`, `core`).
- A **track** = keyframes for one part: `{time, position: [dx,dy,dz] (voxels, offset from rest), rotation: [rx,ry,rz] (degrees, XYZ, around the pivot), scale, easing}`.
- The easing of a key applies to the segment **starting** at that key (Roblox semantics).
- Children inherit their parent's motion: animate the torso and the head/arms follow; then add the head's own offset.
- `animation_preset` writes tracks for detected roles (overwriting those tracks only). `set_keyframes(mode: "replace")` rewrites one track; `mode: "merge"` inserts/replaces keys at given times and keeps others; omitted channels keep the current value at that time.
- `closeLoop: true` copies the first key to t = duration (seamless loops).
- Verify poses with `render_views(animation: "Walk", time: t, views: ["front", "right"])` at the key poses. Show the result with `preview_animation`.

## 2. Rotation conventions (front = -Z)
| Motion | Value |
|---|---|
| Swing a hanging arm/leg forward | rotation **x > 0** |
| Swing it backward | x < 0 |
| Raise the RIGHT arm sideways (T-pose direction) | rotation **z > 0** (+90 = horizontal) |
| Raise the LEFT arm sideways | z < 0 |
| Raise an arm straight forward (zombie) | x ≈ +90 |
| Raise an arm overhead | x ≈ +170 (swinging up through the front) or z ≈ ±170 (sideways) |
| Head look to its own left / right | y > 0 / y < 0 |
| Head nod DOWN / look UP (pivot at the neck) | x < 0 / x > 0 (a positive x rotation tips the top of the head backward, so the face looks up) |
| Lean torso forward | x < 0 (torso pivot at the hips) |
| Tilt / side bend | z |
| Wheel rolling forward (toward -Z) around X | negative angles |

Rule of thumb for any part: rotating around +X moves points below the pivot toward -Z and points above the pivot toward +Z.

## 3. Rig requirements
- Pivots at real joints: shoulders near the top-center of the arm, hips at the top of the legs, neck at the bottom of the head, tail segments at their base, doors on the hinge line.
- Root (usually `Torso`/`Body`) has its pivot at the hips/center of mass; move the **root** for bobbing/jumps so the whole body follows.
- If a part rotates through another part (arm through torso), move its pivot or reduce the angle.

## 4. Principles (rigid voxel parts edition)
1. **Timing**: fast = light/snappy, slow = heavy. A 30-voxel hero walk ≈ 0.9-1.1 s per cycle, a golem 1.4-1.8 s, a mouse 0.5 s.
2. **Ease in / ease out**: use `sineInOut` for cyclic motion, `cubicOut` for fast actions settling, `cubicIn` for accelerating into an impact, `backOut` for overshoot, `elasticOut` for springy cartoon, `bounceOut` for drops, `constant` for holds/snaps, `linear` only for spins and sampled curves.
3. **Anticipation**: before any big action, a small opposite move: crouch before a jump (root y -0.8, scale y 0.85), wind-up back before a swing (arm x -110), lean back before a dash.
4. **Squash & stretch**: scale on the root for cartoon/organic characters; preserve volume (y 0.8 ⇒ x/z ≈ 1.12). Not on hard metal props (or very subtle).
5. **Follow-through & overlapping action**: appendages stop later than the body: tails, capes, ears, hair, antennas, weapons. Delay each chain segment by 0.05-0.12 s and increase amplitude toward the tip.
6. **Arcs**: combine rotation with a slight position offset so motion travels on arcs (a head nod also moves forward a bit).
7. **Secondary action**: breathing in an idle, a blink (scale y of eyes part 1 → 0.1 → 1 in 0.12 s), tail flicks, weapon sway.
8. **Exaggeration**: voxel art is stylized: push key poses 20-30% further than realistic.
9. **Solid poses**: check each key pose silhouette in `render_views` (front + right).
10. **Holds**: after a strong pose, hold 0.1-0.2 s (two keys with nearly the same value, eased) so it reads.
11. **Offsets**: never move all parts on the same frame: start the head 1-2 frames (0.03-0.07 s) after the torso.
12. **Appeal**: clarity over complexity. One clear idea per animation.

## 5. Recipes

### Idle (2.4-3 s loop, priority idle)
Start with `animation_preset(preset: "idle")`, then refine:
- Root/torso breathing scale y 1 → 1.03 → 1 (sineInOut), position y +0.15.
- Head lags 0.1 s behind the torso, small tilt z ±2 over the cycle, occasional look (merge keys y 8 at 1.2 s, back at 1.8 s).
- Arms sway z ±3 opposite phase; held weapon follows.
- For creatures: tail slow wag (tail_wag intensity 0.5, same duration), ear flicks.
- Pets/floating: `float` preset instead.

### Walk (0.9-1.1 s loop, movement)
Use the `walk` preset, then check the four poses:
| t (fraction) | Legs | Arms | Body |
|---|---|---|---|
| 0.00 contact | L leg forward +28°, R back -28° | R arm forward +22°, L back | lowest, twist toward forward leg |
| 0.25 passing | legs vertical | arms vertical | **highest** (+0.5) |
| 0.50 contact | mirror of 0.00 | mirror | lowest |
| 0.75 passing | vertical | vertical | highest |
- Add a slight torso counter-twist (y ±5) and head stabilization (head y opposite ±3).
- Heavy characters: lower bob, longer duration, add a 0.05 s settle (`backOut`) at contact.
- Cartoon bounce: increase bob to 1.0 and add squash 0.95 at contact.

### Run (0.55-0.7 s loop, movement)
`run` preset: legs ±50°, arms ±45° with elbows implied (z ±6 outward), torso lean forward x -8°, bob 1.0. Add head lean -4° and hair/cape trailing (+10° x on cape).

### Jump (≈1.2 s, action, once)
`jump` preset: anticipation crouch (0-0.18), launch stretch (0.3), apex hang (0.55, arms up ±70° z), fall, landing squash (0.78, backOut), recover (1.0). Keep feet planted at contact frames.

### Melee attack (0.6-0.9 s, action, once)
`attack` preset then refine:
- 0.00 → 0.30 anticipation: arm x -110, z +15, torso y -22 (twist back), easing `quadOut` then `cubicIn` into the strike.
- 0.30 → 0.42 strike: arm x +65 (fast! ≤ 0.12 s), torso y +25, root position z -0.8 (lunge), easing `backOut` into the hit pose.
- 0.42 → 0.56 hold/settle (overshoot back to +45).
- 0.56 → 1.00 recovery to rest (`sineInOut`).
- Add a 1-frame `constant` key on impact if you want a snappy hit-stop.

### Spell cast (1.2 s, action)
Both arms raise forward x +70 with slight spread (z ±15) over 0.4 s (cubicOut), hold 0.3 s with a small tremble (±2°), thrust forward (x +90, root z -0.5, 0.1 s backOut), recover. Staff gem part: `pulse`-like scale 1 → 1.3 → 1 timed with the thrust.

### Wave (1.8 s loop or once)
`wave` preset: right arm z +155 (raise), wave by alternating y ±15 / z 130-160 three times, head tilt toward the waving side.

### Hit reaction (0.4 s, action)
Root rotation x -12 (knocked back) + position z +0.6 at 0.08 s (`quadOut`), head lags (x -8 at 0.12 s), recover with `elasticOut`. Or `shake` preset intensity 0.6.

### Death (1.4 s, action, once, no loop)
`death` preset: stagger (x -8, 0.15 s), fall backward x +88 with `bounceOut` landing, arms flop. End with a hold.

### Fly / hover (creatures)
`wing_flap` (0.4-0.6 s) + body bob opposite to the downstroke + slight pitch forward x -5; tail follow-through with delay.

### Swim (fish)
Tail y ±25 sine, body y ∓6 (counter), fins z ±15 offset phase 0.25, root position y ±0.3 slow.

### Tail / cape / hair follow-through
Chain parts `Tail`, `Tail2`, `Tail3`: same sine, phase delay +0.08-0.12 per segment, amplitude ×1.25 per segment toward the tip. `tail_wag` does this automatically for parts named Tail*.

### Doors, lids, chests
`open` preset (hinge pivot!) with `backOut` overshoot; add a reverse `Close` clip with `bounceOut` for a satisfying slam.

### Vehicles & machines
Wheels: `propeller` preset per wheel around x with `angle: -360` (forward); rotors: `propeller` axis y 0.2-0.3 s; suspension bob; turret scan (rotation y ±40 sineInOut 3 s) + recoil (barrel z +1 in 0.05 s, back in 0.25 s backOut).

### Pickups & UI items
`item_float` (bob + spin), `pulse` for hearts/gems, combine with a subtle `sway` for flags/plants.

## 6. Looping rules
- First and last keys identical (`closeLoop: true` or presets do it).
- Sine-based motions: sample 12-16 keys with `linear` easing for correct smoothness (presets do this).
- Avoid a key exactly at the loop seam with a `constant` easing (causes a hitch).

## 7. Roblox notes
- Exported as KeyframeSequences (AnimSaves) with Motor6D rig; priority maps to `Enum.AnimationPriority`.
- Scale keys are NOT supported by Roblox Motor6D animations: squash & stretch only shows in Creatorz/GLB. For Roblox-critical animations prefer position/rotation.
- Default export bakes all easing into linear keys at 30 fps (exact).

## 8. Workflow summary
1. Confirm the rig (`get_scene`): parts, parents, pivots.
2. `create_animation` with the right duration/priority, or directly `animation_preset`.
3. Refine with `set_keyframes` (merge mode to add anticipation/overshoot keys).
4. `render_views(animation, time)` at 3-4 key times; fix intersections and weak poses.
5. `preview_animation` to leave it playing for the user.
6. Typical set for a character: Idle, Walk, Run, Jump, one Action. For a pet: Idle(float), Walk/Hop, Happy (bounce + spin). For a prop: one looping showcase animation.

See `recipes.md` for complete copy-ready keyframe sets.

## Beyond rigid parts
These principles apply to imported skinned meshes too. `set_pose` keys a whole-body pose in one call, `mirror_keys` copies a side, `shift_keys` adds overlap and `retime_animation` changes rhythm: see creatorz-animatorz. Number tables for each motion are in creatorz-motion-library. Sounds and effects on clips are in creatorz-av-sync.
