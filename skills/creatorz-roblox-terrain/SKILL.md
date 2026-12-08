---
name: creatorz-roblox-terrain
description: Build and edit Roblox Terrain with FillBlock, FillBall, WriteVoxels, materials, water and performance-safe chunking.
---

# Terrain API

Docs: https://create.roblox.com/docs/environment/terrain · https://create.roblox.com/docs/reference/engine/classes/Terrain

## Coordinates and scale

Terrain is a voxel grid with **4-stud voxels**. A `FillBlock` size is rounded to voxels, so
`Vector3.new(4, 4, 4)` is exactly one voxel. The terrain has no negative Y limit, but keep builds
inside the playable region.

```lua
local Terrain = workspace.Terrain
Terrain:Clear()

-- One solid column, from y=0 to y=20.
Terrain:FillBlock(CFrame.new(0, 10, 0), Vector3.new(4, 20, 4), Enum.Material.Grass)

-- A sphere of rock.
Terrain:FillBall(Vector3.new(20, 8, 0), 8, Enum.Material.Rock)

-- Water: fill the volume, then set the water properties.
Terrain:FillBlock(CFrame.new(0, 2, 30), Vector3.new(64, 8, 64), Enum.Material.Water)
Terrain.WaterColor = Color3.fromRGB(40, 110, 160)
Terrain.WaterTransparency = 0.2
```

## Materials

`Enum.Material` values include Grass, LeafyGrass, Sand, Sandstone, Rock, Slate, Basalt, CrackedLava,
Snow, Glacier, Mud, Water and Air. Use `Air` with `FillBlock` to carve.

`Terrain:ReplaceMaterial(region, resolution, oldMaterial, newMaterial)` swaps a material in a region
without rebuilding geometry; useful for seasonal variants.

## WriteVoxels and ReadVoxels

For procedural maps, `WriteVoxels(region, resolution, occupancy, materials)` writes a block of
voxels in one call. `region` is a CFrame plus size; `occupancy` is a flat array of 0..1 values and
`materials` a flat array of `Enum.Material`. The array length is `resolution.X * resolution.Y *
resolution.Z`, ordered X, then Y, then Z (verify with a tiny test in Studio before a large build).

Keep regions small (a few voxels per axis) and write in chunks; one huge call can hitch. `ReadVoxels`
returns the same arrays, which is how you scan or modify existing terrain.

## Water and lava

- Water is a material; `Terrain.WaterWaveSize`, `WaterWaveSpeed`, `WaterWaveHeight` and
  `WaterColor` control the surface.
- Lava is `Enum.Material.CrackedLava`; it glows and damages through `Humanoid` contact only if your
  game applies damage. Terrain itself does not damage.
- Do not fill water inside solid rock; carve the basin first, then fill water above the floor.

## Performance

- `Terrain:Clear()` is destructive and not undoable in a live game; confirm before calling.
- Each `FillBlock` is a separate operation. Batch static terrain at build time (a Script that runs
  once), not every frame.
- Large maps need StreamingEnabled and a sensible `StreamingTargetRadius`.
- Terrain collision is always on; do not rely on `CanCollide = false` for terrain.

## Checklist

- [ ] Dimensions are multiples of 4 studs.
- [ ] Water sits in a carved basin and has a visible shore.
- [ ] No terrain under the spawn that traps the character.
- [ ] Large builds chunked; `Clear` only when replacing the place.
- [ ] Tested with a character walking, jumping and swimming.
