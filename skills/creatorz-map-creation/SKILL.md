---
name: creatorz-map-creation
description: "Build complete, playable Roblox maps in Studio from scratch or by extending an existing place: terrain shaping, city and interior layout, roads, props placement, spawns, lighting, atmosphere and audio, then playtest verification. Use whenever the user asks for a map, a place, a level, a city, a city centre, a hub, an obby stage, a tycoon base or any walkable world — in place of scattering boxes by feel."
---

# Map creation (Roblox Studio)

A map is a **world the player walks through**, not a pile of geometry. Building
it well means working in the same order a level designer does: lock the visual
identity, shape the terrain, lay out districts and paths, dress them with a
kit of reusable pieces, light and score the whole place, then prove it is
playable by walking it in a test.

Companion skills: **creatorz-level-layout** (the plan, before any geometry),
**creatorz-map-coherence** (the identity rules that keep every asset, material
and prop belonging to the same world), **creatorz-roblox-terrain** (the
Terrain API), **creatorz-environments** (voxel buildings), **creatorz-art-direction**
(palette), **creatorz-naming** (folders and asset names), **creatorz-roblox-optimization**
(budgets), **creatorz-roblox-testing** (playtest discipline).

## The pipeline

1. **Read the brief and the place.** `studio_info`, then `studio_tree`:
   what exists already, how it is organised, which folders, materials and
   styles the place already uses. Follow the place's conventions; never
   bulldoze a world you have not read.
2. **Lock the identity.** Write the one-page map brief (see
   creatorz-level-layout): theme, era, palette (3–5 materials + 1 accent),
   silhouette language, scale anchor (1 stud = 1 part; a player is ~5 studs,
   a door ~7, an eye-level camera ~5–6). Every later choice derives from it.
3. **Shape the terrain first** (creatorz-roblox-terrain): base plate or
   islands, hills, water level, beaches, cliffs. Terrain is the canvas —
   buildings on a moving canvas never sit right.
4. **Lay out districts and paths** (creatorz-level-layout): streets,
   plazas, interiors, spawn, checkpoints, routes. Draw the plan in the
   brief before placing a single wall: zones, routes, landmarks.
5. **Build a kit, then repeat it.** Houses, lamps, fences, stalls, trees:
   design 2–4 variants of each family **as Creatorz assets** (voxel /
   low-poly / normal modules), judge each with `render_views`, send it in
   with `send_to_studio`, then clone and vary placement (scale, tint,
   rotation, mirror) with `studio_clone`/`studio_set`. A map made of unique
   one-offs always looks thrown together; a map made of a kit with
   variation looks designed. **Hard rule:** dressing is never forged from
   raw Parts/Models in Studio — `studio_create` and `studio_run_luau`
   refuse geometry classes, and the plugin refuses again. Only Terrain,
   folders, tags, spawns and minimal structural slabs/roads the place
   itself needs are placed directly.
6. **Dress to the horizon.** Props, signage, windows with light behind
   them, litter, parked vehicles, distant silhouettes. The eye reads the
   far plane first; an empty horizon makes the whole map feel unfinished.
7. **Light and atmosphere last** (creatorz-map-coherence § lighting):
   sun/time, fog, ambient, colour grading, point lights only where the
   eye is meant to land. Audio zones (creatorz-roblox-audio) belong to the
   same pass: ambience per district, soundmarks (a fountain, a market).
8. **Verify by walking it.** `studio_playtest` with `server_code` /
   `client_code` that actually traverse the routes: spawn → landmark →
   objective → back. `studio_screenshot` from the spawn view and from each
   landmark. Fix dead ends, invisible walls, floating props, unreachable
   goals, and re-test.

## Ground rules

- **One map folder structure, always.** `Workspace/Map/` (or the place's
  existing root) with district subfolders, `Props/`, `Terrain/`, `Spawns/`,
  `Lighting` notes as attributes. See creatorz-naming.
- **Anchored by default.** Static map geometry is `Anchored = true`. Moving
  parts are deliberate, named, and scripted.
- **Collision is design.** Every wall, railing and ledge either has a
  collision intent or does not. Invisible walls only where the eye would
  otherwise expect to walk (drop-offs, building backs) — and always paired
  with a visual cue (fence, hedge, kerb, rock).
- **No coplanar faces.** Adjacent roads, pavements and bases never share a
  plane: offset by 0.02–0.05 studs. Same rule as creatorz-zfight-audit.
- **Repetition with variation.** Never place the same prop twice at the
  same scale/rotation/tint in a row; never place a unique prop where a kit
  piece belongs.
- **Performance is part of the build, not cleanup.** Part count, triangle
  count, materials and lights are tracked while building
  (creatorz-roblox-optimization): use Creatorz-sent MeshPart models for
  repeated kits (never hand-forged Part piles),
  `CanCollide`/`CanQuery`/`CanTouch` off where nothing interacts, and keep
  far scenery low-detail.
- **Test on the weakest device in spirit:** if the map is heavy, stream it
  (StreamingEnabled with sensible radii) or split it into cells loaded on
  demand — decide while building, not after complaints.

## Delivering a map the agent built

Close every map job with: the plan (districts/routes/landmarks) and how it
was checked (playtest route walked, screenshots from spawn and landmarks),
plus the identity sheet (palette, materials, fog/light settings) so the
next session continues the same world instead of reinventing it.
