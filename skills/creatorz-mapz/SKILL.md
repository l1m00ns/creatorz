---
name: creatorz-mapz
description: Build complete Roblox maps with Mapz 3D: terrain, fluid, forests, rocks, ruins, spawns, boundary, weather, a walkable simulator and a tested Studio build.
---

# Mapz: complete 3D maps

A map is terrain **and** a play space. A pretty hill with no spawns, no boundaries and no loop is not
a map. Mapz generates both from one seed; the 3D simulator and the exported Luau read the same data.

## 1. Read the brief as a game designer

Before generating anything, decide and state:

- **Mode**: arena (flat, enclosed, symmetrical), open world (hills, water, landmarks), obby/course
  (linear with checkpoints), or hub (small, readable, many entrances).
- **Loop**: where the player spawns, where they fight or move, what they collect, how they leave.
- **Scale**: `size` is blocks per side; one block is 4 studs. 128 blocks = 512 studs, 256 = 1024,
  512 = 2048 (the Roblox maximum). A Blade Ball arena is ~96 blocks; a lobby 64–96; an open map
  192–384.
- **Readability**: one silhouette landmark visible from spawn, one accent colour, a clear edge.

If the brief is vague, choose these yourself and say what you chose. Do not ask more than once.

## 2. Build with mapz_build (or generate source)

`mapz_build` takes the options below and builds the whole map in the connected Studio in one undo
step, returning only a compact summary. Use it for normal work, especially 192+ maps.
`mapz_generate` returns the Luau source instead; use it only when the code must be inspected or
edited, because 512×512 source is over 1 MB. Both take a preset (`arena`, `island`, `canyon`,
`peaks`, `ash`, `bayou`) plus:

- `seed`, `size` (64–512), `biome` (grassland, desert, snow, volcanic, swamp)
- `hills`, `roughness`, `terraces`
- `water`, `waterType` (auto/water/lava/none)
- `props`, `trees`, `rocks`, `ruins`
- `island`, `river`, `arena`, `spawns` (0–8), `boundary`
- `timeOfDay`, `weather` (clear/fog/rain/snow/ash), `solid`

Both tools build the same thing: they clear Terrain, build the heightfield, fill water or lava, add a
`MapzProps` folder (trees, pines, palms, cacti, rocks, dead trees, crystals, ruins), place
`SpawnLocation`s, add invisible boundary walls, and set Lighting, Atmosphere and fog. `mapz_build`
runs that script immediately; `mapz_generate` returns it.

Rules:
1. Keep the same seed while iterating. Change one parameter at a time.
2. Run with `studio_run_luau` (undoable), then look with `studio_screenshot` and fly the camera.
3. Terrain is destructive: `Terrain:Clear()` wipes the existing terrain. Check `studio_tree` first;
   never run it on a place you were not asked to replace.
4. The script also destroys previous objects tagged `Mapz`, so regenerating is safe.
5. Large maps (384–512) create a lot of parts. Lower `props`/`trees` or split the map into regions if
   Studio slows down.

## 3. Build the gameplay layer

After the terrain exists, add with `studio_create` / `studio_run_luau`:

- **Spawns**: the generator places them; verify each is on solid ground, spread out, facing the action.
- **Boundaries**: invisible collision walls are generated; add a kill plane below arenas.
- **Landmarks**: one tall, readable structure (tower, arch, statue) placed off-centre.
- **Cover and lanes**: rocks, walls and height changes that create choices, not a flat field.
- **Lighting**: the generator sets ClockTime, Atmosphere and fog; add ColorCorrection/Bloom only if
  the map needs it and stays readable at night.
- **Sounds**: ambience and impact sounds parented where they belong.

Never leave a spawn inside geometry. Test with `studio_playtest` (`mode = "play"`) and check the
character lands, can move and cannot leave the map.

## 4. The simulator is the first test

In Mapz, press **Simulate** and walk the map before building it. Look for:

- spawns in water, inside a rock or on a cliff edge;
- a river that cuts the playable area in two with no crossing;
- a boundary that leaves a gap, or props that block the only lane;
- a night/weather setting that makes the map unreadable.

Fix the options, regenerate, and only then build in Studio. The simulator is a design check, not a
replacement for a real play test.

## 5. Quality bar

- [ ] The map has a name, a landmark and a clear edge.
- [ ] Spawns are on solid ground, spread out, facing the action.
- [ ] Water/lava has a visible edge and does not leak under the terrain.
- [ ] No floating props; every tree and rock sits on the surface.
- [ ] The gameplay area is reachable and enclosed.
- [ ] Lighting and weather are set; the map reads in a screenshot.
- [ ] A play test ran clean; `studio_output` has no errors.
- [ ] Terrain and props fit the requested scale.

## 6. Reporting

Say what was generated (seed, size, biome, fluid, weather), what gameplay layer was added, what was
tested, and the exact `mapz_build` arguments to regenerate it. If something is still a blockout,
say so.
