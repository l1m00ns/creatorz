---
name: creatorz-zfight-audit
description: "Audit a mesh model for coplanar faces that z-fight (flicker), and auto-fix them by nudging the second shape of each pair off the shared plane. Use before finishing any Low Poly / Normal build, after decals, planes, inlays, stacked slabs, or mirrored twins."
---

# Z-fighting audit & auto-fix

Two surfaces in **exactly the same plane** fight for every pixel: the depth
buffer flips between them and the surface shimmers/flickers, worst at glancing
angles and in экспорт renders.

## How to run the audit

1. `fix_zfighting` with `apply=false` — dry run. It lists every coplanar pair
   (shape names, axis, plane coordinate, shared area).
2. For each HIGH pair, decide: is the overlap a decal/plane stuck flush to a
   surface? A slab stacked exactly on another? Mirrored twins meeting at one
   plane? The right fix is usually in the tool, not by hand.
3. `fix_zfighting` with `apply=true` — nudges the **second** shape of each pair
   by `0.02` world units off the shared plane (invisible, breaks the tie).
   Shapes thinner than ~0.03 on that axis are skipped and reported: merge or
   delete those yourself, or thicken them first.
4. Re-run `fix_zfighting` (dry) to confirm clean, then `validate_asset`, then
   `render_views` from a glancing angle.

`validate_asset` already reports z-fighting pairs as issues — fix them before
your final summary, like every HIGH issue.

## Prevention rules (build clean the first time)

- **Decals/planes on a surface**: offset `0.02–0.05` OUT of the surface, never
  exactly flush. A `plane` at the same coordinate as a box face always fights.
- **Stacked slabs / inlays**: leave a `0.02` gap or sink the inlay `0.02` INTO
  the base — never land two faces on one plane.
- **Mirrored twins**: if both halves have thickness, their inner faces meet at
  the mirror plane — that is fine (faces touch but point opposite ways and do
  not overlap visibly). Trouble starts when a third shape's face also lands there.
- **Ground-hugging shapes**: keep the lowest face at `y=0` exactly only for the
  asset's own base; a trim/plate at `y=0` under it fights the floor plane.
- **Same-size duplicates**: two identical boxes at the same position (copy
  mistakes) are the worst offenders — the audit lists them first (largest shared
  area). Delete the accidental copy.

## Voxel models

voxel grids cannot z-fight — neighbouring cells share faces exactly by design
and the mesher welds them. Pixel mode is exempt (the tool says so).

## Export note

Nudged parts export as separate Parts in Roblox, so the fix survives the trip
to Studio the same way it looks here.
