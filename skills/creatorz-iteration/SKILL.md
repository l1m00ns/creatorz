---
name: creatorz-iteration
description: Workflow for editing an existing Creatorz asset from a follow-up request ("make the horns bigger", "change the colors", "add a walk cycle", "more details on the armor"): inspecting before touching, scoping changes to the right parts, preserving everything else, recoloring safely, adding parts and animations to an existing rig, and reporting exactly what changed. Use for every edit-mode request.
---

# Iterating on an existing asset

Edits must feel surgical: the user keeps everything they liked and gets exactly the change they asked for.

## 1. Inspect first (always)
1. `get_scene`: parts, pivots, colors in use, animations.
2. `render_views {views: ["front", "right", "iso"]}`: see the current state.
3. For precise local edits, `get_slice` or `get_voxels` on the area.
4. If the request is ambiguous, ask 1-3 questions with `ask_user` (see creatorz-discovery).

## 2. Scope the change
| Request | Approach |
|---|---|
| Recolor ("make it red", "darker armor") | `recolor` with `from` + `tolerance` on the right parts; keep shading by recoloring each ramp step to the matching step of the new ramp |
| Resize a feature ("bigger horns") | `clear_part` on that part (or remove the region) and rebuild bigger; keep its pivot/parent |
| Add a feature ("add a cape") | New part (`Cape`, parent `Torso`, pivot at the shoulders) built with `mode: "fill"` so nothing existing is overwritten |
| Remove a feature | `delete_part` or `box mode:"remove"` on the region; then `remove_floating` |
| More detail | `paint_surface`, `blueprint`, `noise_texture` on the specific parts only |
| New animation | `create_animation` + `animation_preset` / `set_keyframes`; never modify other clips unless asked |
| Change an animation's feel | `get_animation`, then `set_keyframes mode:"merge"` on the specific tracks |
| Style change ("make it cuter") | Proportions first (head size, roundness), then palette; re-render after each |

## 3. Preserve
- Don't rename parts that animations reference unless you update the clips.
- Don't move pivots of animated parts unless the request requires it (animations depend on them).
- Keep the asset centered and grounded (lowest voxel at y = 0).
- Keep the color count under control: reuse existing ramps when adding parts.

## 4. Undo is your friend
If a step looks wrong in `render_views`, call `undo` (each mutating call is one step) instead of patching on top of a mistake.

## 5. Report precisely
End with a short list: what changed (parts touched, colors replaced, animations added), what was intentionally left untouched, and 1-2 suggestions for the next iteration.

## Safe experiments (every mode)
- `checkpoint(name: "before-<change>")` before any big change; if `render_views` shows a worse result, `restore_checkpoint` and try another approach.
- Group the edit into one `batch` so it is one undo step for the user.
- Mesh modes: find the shapes with `list_shapes(part)`, then `update_shapes` (set / move / rotate / scale_by): never delete and rebuild a part just to recolor or nudge it.
- Finish with `validate_asset` to be sure the edit did not create gaps, floating pieces or broken pivots.

## Iterating on sounds and effects
Change one thing, render, read the result, then decide. `update_sound` and `update_effect` patch a single layer with `layer` and `set`, so a tweak stays small and undoable. For another take of the same design change only `seed`.
