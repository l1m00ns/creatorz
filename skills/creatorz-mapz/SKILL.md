---
name: creatorz-mapz
description: Build complete Roblox maps with Mapz: terrain heightfields, biomes, water, rivers, props, lighting, gameplay layout and a tested Studio build.
---

# Mapz: complete maps

A map is terrain **and** a play space. A pretty hill with no spawns, no boundaries and no loop is not
a map. This skill is the order in which to build one.

## 1. Read the brief as a game designer

Before generating anything, decide and state:

- **Mode**: arena (flat, enclosed, symmetrical), open world (hills, water, landmarks), obby/course
  (linear with checkpoints), or hub (small, readable, many entrances).
- **Loop**: where the player spawns, where they fight or move, what they collect, how they leave.
- **Scale**: a Blade Ball arena is ~120–160 studs across; a lobby is 80–120; an open map starts at
  400+. Mapz blocks are 4 studs, so 80 blocks = 320 studs.
- **Readability**: one silhouette landmark visible from spawn, one accent colour, a clear edge.

If the brief is vague, choose these yourself and say what you chose. Do not ask more than once.

## 2. Generate with mapz_generate

`mapz_generate` takes a preset (arena, island, canyon, peaks, ash) plus seed, size, biome, hills,
water, props, island and river. It returns a **complete Luau script** that clears Terrain, fills the
heightfield with biome materials, adds water or lava, scatters rocks and trees, and sets lighting and
atmosphere.

Rules:
1. Keep the same seed while iterating. Change one parameter at a time so you can see what did what.
2. Run it with `studio_run_luau` (undoable), then look with `studio_screenshot` and fly the camera.
3. Terrain is destructive: `Terrain:Clear()` wipes the existing terrain. Never run it on a place you
   were not asked to replace; check `studio_tree` first.
4. Large maps (128 blocks) produce a lot of geometry. If Studio slows down, lower the size or split
   the map into regions and fill them one at a time.

## 3. Build the gameplay layer

After the terrain exists, add with `studio_create` / `studio_run_luau`:

- **Spawns**: 4–8 `SpawnLocation` parts on a flat pad, evenly spaced, facing the centre.
- **Boundaries**: invisible walls at the playable edge, or a kill plane below the arena.
- **Landmarks**: one tall, readable structure (tower, arch, statue) placed off-centre.
- **Cover and lanes**: rocks, walls and height changes that create choices, not a flat field.
- **Lighting**: `Lighting.ClockTime`, `Atmosphere`, `ColorCorrection` and `Bloom` set the mood; keep
  the map readable at night.
- **Sounds**: ambience and impact sounds parented where they belong.

Never leave a spawn inside geometry. Test with `studio_playtest` (`mode = "play"`) and check the
character lands, can move and cannot leave the map.

## 4. Quality bar

- [ ] The map has a name, a landmark and a clear edge.
- [ ] Spawns are on solid ground, spread out, facing the action.
- [ ] Water/lava has a visible edge and does not leak under the terrain.
- [ ] No floating props; every tree and rock sits on the surface.
- [ ] The gameplay area is reachable and enclosed.
- [ ] Lighting is set; the map reads in a screenshot.
- [ ] A play test ran clean; `studio_output` has no errors.
- [ ] Terrain and props fit the requested scale.

## 5. Reporting

Say what was generated (seed, size, biome), what gameplay layer was added, what was tested, and the
exact command to regenerate the terrain. If something is still a blockout, say so.
