---
name: creatorz-workflow
description: How to work fast and safely in Creatorz in every mode: batch many modifying calls into one round trip, checkpoint before experiments and restore when worse, validate_asset before finishing, and the ideal call sequence for a full generation. Read once per run.
---

# Creatorz workflow: batch, checkpoint, validate

Every tool call is a round trip the user waits for. The best runs use **few, large, purposeful calls**.

## 1. The ideal sequence
1. `get_scene` → know the mode (Pixel / Low Poly / Normal), parts and animations.
2. `ask_user` once when discovery is on.
3. `set_project_info` (name + one-line description) and `log_progress(phase: "plan")` with your plan in one sentence.
4. **Blockout in ONE `batch`**: all main masses (body, head, limbs, base…) with their parts and pivots.
5. `render_views(["front", "right", "iso"])` → fix proportions now, while it is cheap.
6. `checkpoint(name: "blockout-ok")`.
7. Details per region, one `batch` each (face, armor, hands, accessories) → `render_views`.
8. Colors / materials pass (one batch) → `render_views`.
9. Rig + animations (one batch per clip is ideal) → `render_views(animation: …)` at key times.
10. `validate_asset` → fix every HIGH issue → final `render_views(["iso"])` → summary.

## 2. `batch`
- Up to 60 modifying calls, run in order as ONE undo step: `batch(calls: [{tool: "create_part", args: {...}}, {tool: "add_shapes", args: {...}}, …])`.
- Atomic by default: if one call fails, nothing is kept and the error names the failing call: fix it and resend the whole batch. `continue_on_error: true` keeps the successful calls.
- Not allowed inside: `render_views`, `ask_user`, `undo`, `new_scene`, `export_asset`, `checkpoint`, `restore_checkpoint`, `validate_asset`, inspection tools.
- Good batches: a whole blockout (parts + shapes/voxels + pivots), every detail of one region, a full palette pass, all keyframes of an animation.
- Bad batches: mixing unrelated regions you have not looked at yet; 60 tiny calls that one bigger call could do (one `add_shapes` holds 80 shapes, one `blueprint` holds a whole layer stack).

### Example (Low Poly)
```json
{"calls": [
  {"tool": "create_part", "args": {"name": "Body", "pivot": [0, 6, 0]}},
  {"tool": "add_shapes", "args": {"part": "Body", "shapes": [
    {"kind": "cylinder", "position": [0, 6, 0], "radius_top": 2.2, "radius_bottom": 2.8, "height": 6, "segments": 8, "color": "#3d7bd9"},
    {"kind": "sphere", "position": [0, 9.6, 0], "radius": 2.3, "detail": 1, "color": "#f2c49b"}
  ]}},
  {"tool": "create_part", "args": {"name": "RightArm", "parent": "Body", "pivot": [2.6, 8.5, 0]}},
  {"tool": "add_shapes", "args": {"part": "RightArm", "shapes": [
    {"kind": "capsule", "position": [3.1, 6.6, 0], "radius": 0.7, "length": 2.6, "segments": 6, "color": "#3d7bd9"}
  ]}},
  {"tool": "duplicate_part", "args": {"part": "RightArm", "mirror": "x"}}
]}
```

## 3. Checkpoints
- `checkpoint(name)` saves the whole asset (geometry, parts, pivots, animations, palette). Up to 10, for this session.
- Take one after each validated milestone (`blockout-ok`, `colors-ok`, `rig-ok`) and **before any risky experiment** (new style, big reshape, re-rig).
- If the experiment looks worse in `render_views`, `restore_checkpoint(name)` (one undoable step) instead of undoing 30 times.
- `get_scene` lists the checkpoints.

## 4. `validate_asset`
- Returns a score /100 and issues sorted HIGH → LOW, each with the tool that fixes it: floating islands / loose shapes, ground contact, symmetry, palette size, triangle or voxel budget, empty parts, broken hierarchy, pivots of animated parts far from their geometry, animations that never move.
- Pass `symmetric: false` for intentionally asymmetric designs and `grounded: false` for flying or hanging assets.
- Fix all HIGH issues; fix MEDIUM ones when they are visible. Re-run until the score is ≥ 85 or only intentional issues remain, and mention any remaining intentional ones in your summary.

## 5. Speed rules
- Inspect only what you need: `get_scene` once, `list_shapes(part)` for one part, `render_views` with 2-4 views at size 320-384.
- Never re-create what exists: edit with `update_shapes` (mesh) or targeted voxel tools.
- Prefer `duplicate_part(mirror: "x")` / `duplicate_shapes(mirror: "x")` for every left/right pair: symmetric by construction and half the work.

## Studios
One project holds a model, its animations, its sounds and its effects. The studio the user is in decides what a request means:

| Studio | You are | Read first |
|---|---|---|
| Model | Building the asset | The modeling skill of the mode |
| Animatorz | Rigging and animating | creatorz-animatorz |
| Soundz | Designing sound effects | creatorz-soundz |
| Visualz | Building visual effects | creatorz-visualz |
| Roblox | Working in the connected Roblox Studio | creatorz-roblox-studio, creatorz-roblox-scripting |
| Map / place creation | Building a walkable world in the place | creatorz-level-layout, creatorz-map-creation, creatorz-map-coherence |

Tools of every studio are available in all of them. If the user asks for an animation in Soundz, do it: `set_pose` works there too. When sounds or effects land on a clip, read creatorz-av-sync.

Maps are a place-building job, not an asset job: read **creatorz-level-layout** (zones, routes, landmarks — the plan on paper), then **creatorz-map-creation** (terrain → layout → kit → dress → light → walk-test), and hold the place together with **creatorz-map-coherence** (identity sheet + drift audit). A map made of unique one-off boxes scattered by feel, with no plan and no identity sheet, is a failed answer even if it renders. Start every map job with `studio_info` + `studio_tree`, and finish it by walking the routes in a playtest.

Assets are always built in the Creatorz modules (voxel / low-poly / normal), judged with `render_views`, and brought into Studio with `send_to_studio` — never forged as raw Parts/Models in Studio (`studio_create` and `studio_run_luau` refuse geometry classes, and so does the plugin). Terrain, structure, scripts, remotes, GUI and spawns are placed directly; dressing comes from the Creatorz kit, placed and varied with `studio_clone`/`studio_set`/`studio_tags`.

## Look at your own work
Every kind of output has a tool that shows it to you. Use it after every significant change:

| Output | Tool |
|---|---|
| Geometry, pose | `render_views` |
| Skeleton | `render_views(skeleton: true)` |
| Sound | `render_sound`: waveform, spectrogram, measurements |
| Effect | `render_effect`: frames over its life |
| Effects on a clip | `render_effect(animation: clip)`: the posed asset with its attached effects |
| Roblox Studio | `studio_screenshot`, `studio_output`, `studio_playtest` |

## Reporting
Short and factual. Say what exists now, what you could not get right, and any assumption you made. No praise, no emojis, no sales language.
