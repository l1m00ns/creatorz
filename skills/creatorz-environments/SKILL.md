---
name: creatorz-environments
description: Build voxel environments and architecture: houses, castles, shops, towers, ruins, trees, rocks, floating islands, terrain chunks, modular kits and dioramas: with construction methods (hollow walls, roofs, openings), nature recipes, scale rules for Roblox maps and performance tips. Use for buildings, scenery and level props.
---

# Voxel environments & architecture

## 1. Scale (at 0.25 studs/voxel, a Roblox character ≈ 20-24 voxels tall)
| Element | Voxels |
|---|---|
| Door | 8-10 wide × 16-20 tall |
| Floor height | 24-28 |
| Wall thickness | 2 (1 for small props, 3-4 for castles) |
| Window | 6-8 × 8-10 |
| Stair step | 2 high × 3 deep |
| Small house footprint | 40 × 32 |
| Tree (medium) | 24-40 tall |

If the asset is a miniature/diorama (not walkable), scale down by 2-4×.

## 2. Building method (house)
1. **Foundation**: `box` stone ramp, 2-3 high, 1 voxel larger than the walls.
2. **Walls**: `box hollow: true, wall: 2, open: ["top", "bottom"]` per floor, or 4 boxes for complex shapes. Paint timber framing (vertical/horizontal beams) with `box mode:"paint"` thin boxes, or build beams protruding 1 voxel with `mode:"fill"`.
3. **Openings**: `box mode:"remove"` through the wall thickness for doors/windows; then frame them (paint the border voxels wood), add sills (`box` 1 voxel protruding), glass panes `box material:"glass"` in the middle of the wall thickness.
4. **Roof**: gable = two `wedge`s meeting at the ridge (`toward: "+z"` and `toward: "-z"` or along x), overhang 2 voxels beyond the walls; hip roof = `pyramid` with `depth`; flat roof with a parapet = `box hollow open:["top"]` on top. Tiles: alternate two roof shades row by row (`gradient` with `steps` or paint stripes) + darker ridge cap.
5. **Details**: chimney (`box` + darker top + optional neon ember), lantern (neon + metal), flower boxes (`box` + `noise_texture colors` flowers), steps, fence (`clone_region repeat`), vines (`tube` thin, green ramp, `fill` mode against walls), signs.
6. **Interior**: only if visible (open door or cutaway). Otherwise `hollow` saves voxels.
7. **Animated parts**: `Door` part with hinge pivot (`update_part(pivot: "left")` or exact edge) → `animation_preset(preset: "open", target: "Door", axis: "y", angle: 100)`. Windmills: `Blades` part `propeller` axis z. Flags: `sway`.

## 3. Castle / tower
- Towers: `cylinder hollow thickness 2` with `sides` look via stone noise, crenellations by removing every other block of the top ring (`clone_region` of a small `box mode:"remove"` with `repeat`, or a `blueprint` ring layer), conical roof `cylinder radiusTop 0` in roof ramp, banner `pixel_art`.
- Walls with walkway: two thick boxes + crenellated parapet; gate arch: `box remove` + `cylinder axis z mode:"remove"` for the round top; portcullis grid `blueprint`.
- Stone variation: `noise_texture colors` with 3-4 stone shades `scale: 1`, plus a few mossy voxels on top faces (`noise_texture` with `onlyColor`).

## 4. Nature recipes
### Tree (stylized)
1. Trunk: `cylinder radius 2.5 → radiusTop 1.5`, wood/bark ramp, root flares with short `tube`s at the base.
2. Branches: `tube` from the trunk upward/outward (radius 1 → 0.5).
3. Canopy: 3-6 overlapping `sphere`s (radius 4-7) in 2-3 greens; top spheres lighter, bottom darker (`gradient axis y` over the canopy part), `noise_texture colors` with 4 leaf shades for texture. Remove a few edge voxels for a less blobby silhouette.
4. Part `Canopy` (pivot at the trunk top) for `sway` animation; fruits/flowers painted on the surface.
- **Pine**: stacked `pyramid`s (or cones) decreasing in size, dark green + snow caps (`paint_surface side:"top"` white).
- **Palm**: curved trunk `tube` with segment stripes, leaves as `pixel_art` fronds rotated around (use `transform_voxels rotate` + `clone_region rotate`).

### Rocks & cliffs
`sphere` ellipsoids intersecting, then carve flat facets with `box mode:"remove"`, stone ramp + `auto_shade cavity`, moss on top faces. Cliffs: stacked boxes with offsets, darker toward the base.

### Floating island (great showcase asset)
`sphere half:"-y"` radius [12, 8, 12] in stone/dirt with a grass top layer (`box mode:"paint"` y = 0 row in grass ramp + `noise_texture colors`), hanging roots (`tube` downward), small tree + rocks + mushrooms on top, a waterfall (`box material:"ice"` column + `gradient` water ramp) falling off the edge. Animation: `float` on the root.

### Terrain chunk / tile
Square base (16×16 or 32×32), layered strata (grass → dirt → stone gradient on y), keep edges straight so tiles connect, add props sparsely. For modular kits, keep every tile on the same grid size and pivot at its corner (`update_part pivot: "bottom_left_front"`).

### Water, lava, ice
Water: `ice` material or `glass`, water ramp, top surface lighter with a few white voxels (foam). Lava: neon top layer (lava ramp) + dark crust islands (non-neon) for contrast. Crystals: `pyramid`/`wedge` clusters in a gem ramp with `neon` on 1-2 of them.

## 5. Dioramas & scenes
- One focal point (a house, a tree, a monster), supporting props in a triangle composition, a base platform (rounded `sphere half` or beveled box) with a cross-section showing dirt/stone layers.
- Height variation (stairs, hills), color temperature contrast (warm lights vs cool shadows), small life details (lantern glow, chimney, flowers, mailbox).

## 6. Performance
- `hollow` large solid volumes (walls thicker than 2, cliffs, terrain) before exporting.
- Roblox Part exports: the greedy merge keeps counts low when colors are uniform; heavy noise on huge surfaces multiplies parts → use noise sparingly on big walls (or export as GLB for MeshParts).
- Split big scenes into logical parts (`Building`, `Roof`, `Props`, `Terrain`) so the user can hide/export pieces.
