---
name: creatorz-quality-review
description: Self-review protocol for every Creatorz asset (Pixel, Low Poly, Normal): validate_asset report, render-based critique loop, a scored checklist (silhouette, proportions, symmetry, color, detail, cleanliness, rig, animation, performance), common defects and how to fix each one with the tools. Use before finishing any generation or after major edits.
---

# Asset quality review

Never finish without looking at your work. You can SEE it with `render_views`.

## 1. Review loop
1. `log_progress(phase: "review", message: "Reviewing silhouette, colors and rig", progress: 92)`.
2. `render_views(views: ["front", "right", "back", "iso"], size: 384)`.
3. Score each criterion below 1-5. Anything < 4 → fix it now (max 3 fix rounds; prioritize the biggest visual wins).
4. If animated: `render_views(animation: <main clip>, time: <key times>, views: ["front", "right"])` at 2-3 key poses.
5. `validate_asset` (add `symmetric: false` / `grounded: false` when intended). Fix every HIGH issue with the tool it names, then re-run it. Pixel: `remove_floating(part: "*", minSize: 3)` clears stray voxels. Low Poly / Normal: move loose shapes into the body with `update_shapes(move)`.
6. Final `render_views(["iso"])` to confirm, and mention any intentional remaining issue in the summary.

### Mesh modes (Low Poly / Normal) extra checks
- Gaps: connected shapes must overlap; look for light leaking between limbs and torso in the renders.
- Faceting (Low Poly): segment counts low (6-10), facets read as style; nothing accidentally smooth.
- Smoothness (Normal): round things look round, visible edges bevelled, materials plausible (see creatorz-pbr-materials).
- Triangle budget from `validate_asset` respected.

## 2. Checklist
| # | Criterion | 5/5 looks like |
|---|---|---|
| 1 | **Silhouette** | Recognizable from the front and side as a black shape; a clear primary mass + secondary + details. |
| 2 | **Proportions** | Matches the style template (characters: head/body ratio; props: realistic or deliberately exaggerated). |
| 3 | **Symmetry** | Symmetric where natural (mirror plane at the center); asymmetry only intentional (weapon, scar, hair parting). |
| 4 | **Grounding** | Lowest voxel at y = 0, centered on x/z, front facing -Z, stable stance. |
| 5 | **Color** | 3-5 hue families, ramps with hue shifting, clear value separation between adjacent regions, one focal accent. |
| 6 | **Detail density** | Details clustered at the focal point (face, weapon, emblem), calmer large surfaces, no random noise. |
| 7 | **Cleanliness** | No floating voxels, no 1-voxel holes, no stray colors, no stair-stepped lines where a straight edge was intended. |
| 8 | **Materials** | Metal/glass/neon used where they make sense; neon sparingly. |
| 9 | **Rig** | Every moving piece is a part with a correct parent and pivot at the joint; names follow conventions. |
| 10 | **Animation** | Easing, anticipation, overshoot, follow-through; loops seamless; poses read in renders; no limb intersections. |
| 11 | **Performance** | Voxel count appropriate for the size; large solid interiors hollowed. |

## 3. Defects → fixes
| Defect | Fix |
|---|---|
| Blobby / undefined shape | Carve planes with `box mode:"remove"`, add a contrasting secondary shape, increase value contrast between masses. |
| Head too small/large | `transform_voxels` + rebuild, or `scale_voxels` on the head part (factor 2 then trim): or rebuild the head box with the template size. |
| Asymmetric by accident | `mirror(part, axis: "x", plane: 0 or 0.5)` (positive_to_negative). |
| Floating voxels | `remove_floating(part: "*")`. |
| Muddy colors | `recolor` to cleaner ramp members; reduce the number of shades; add one saturated accent. |
| Flat look | `auto_shade(style: "top_light", 0.2)`; `gradient` on big organic masses; edge highlights. |
| Too noisy | `recolor` noisy shades back to base (tolerance 8-12) or `undo` the noise call; re-apply with amount ≤ 0.06. |
| Face unreadable | Bigger eyes (2×2 or 2×3), more contrast, highlights, move features 1 voxel apart. |
| Limb passes through torso in animation | Move the pivot outward (`update_part pivot`) or reduce rotation; add a small z/x offset. |
| Robotic animation | Change linear → sineInOut/cubic, add anticipation key, add overshoot (backOut), offset head/tail timing. |
| Loop hitch | `closeLoop: true` on all tracks; ensure same values at t = 0 and t = duration. |
| Too many Roblox parts | `hollow`, reduce noise on large surfaces, merge similar shades with `recolor`. |

## 4. Final message template
- **What**: one sentence describing the asset and style.
- **Structure**: parts / rig hierarchy summary.
- **Animations**: list with durations.
- **Stats**: approximate voxel count and size.
- **Ideas**: 2-3 variations (recolors, accessories, extra animations) the user can ask for.

## Imported and rigged models
`validate_asset` also checks imported models: skeleton present, skin bound, loops closed, suspicious rotations. Then check by eye at the extreme poses: knees and elbows bending the right way, feet on the ground and not sliding, no limb through the body.

## Sounds
`render_sound` on each one: sharp attack on impacts, energy that moves over time, low end that matches the size, no cut-off tail. See creatorz-soundz.

## Effects
`render_effect` on each one: a strong first frame, a shape that changes, nothing flat white, a clean finish. See creatorz-visualz.

## Interface review (design and build)

A screen is not done until all of these are true:
- [ ] The hierarchy reads in one second: one focal point, everything else quieter.
- [ ] Spacing comes from the scale (4/8/12/16/24/32), padding is consistent inside every card.
- [ ] One accent colour, one currency colour; no colour without a job.
- [ ] Two type sizes (three at most), two weights; the smallest text still reads on a phone.
- [ ] Icons are one Lucide family at one stroke weight; no emoji, no random images.
- [ ] Every interactive component has default, hover, pressed and disabled states.
- [ ] Touch targets are at least 44 px; nothing important sits under the top bar or the thumbs.
- [ ] The 1280×720 design is wrapped in a UIScale/CreatorzUI Screen and checked at phone width.
- [ ] `studio_screenshot` of the built screen compared with the Designz artboard or the reference:
      alignment, padding, contrast and hierarchy fixed in that order.
- [ ] The UI asks the server; money, items and rewards are decided server-side.
