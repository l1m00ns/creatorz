---
name: creatorz-level-layout
description: "Design the plan of a Roblox map before building it: zones, routes, landmarks, spawn and objective placement, circulation, sightlines and pacing. Use at the start of any map, city, hub, stage, obby or tycoon brief — the layout decisions that decide whether a place is walkable, readable and fun, made on paper before any geometry exists."
---

# Level layout — the plan before the geometry

Layout is the invisible architecture of a place: where the player spawns,
what they see first, which way they naturally walk, where they get lost,
where each district earns its place. Fix it on paper (in your notes, then
as district folders in Studio) and the building phase becomes execution
instead of improvisation.

Companion skills: **creatorz-map-creation** (the build pipeline),
**creatorz-map-coherence** (identity), **creatorz-game-blueprint** (the
game loop the layout must serve), **creatorz-roblox-pathfinding** (NPC
routes follow the same plan), **creatorz-roblox-terrain** (ground shaping),
**creatorz-environments** (building kits).

## The one-page plan (write it before placing geometry)

1. **Purpose line:** what the player does here (hub, stage, raid, hangout,
   tycoon plot) and the loop the layout must support.
2. **Zones:** named areas with a job and a mood (spawn plaza, market,
   residential, workshop, boss arena). 3–7 zones beat 15.
3. **Routes:** the paths between zones, ranked: main route (traffic,
   commerce), secondary (discovery), secret/shortcut (reward). Every zone
   reachable from spawn in under ~30 seconds of walking, unless the brief
   says otherwise.
4. **Landmarks:** 1 primary (visible from spawn: tower, fountain, mountain
   portal…) and 1 per zone. Landmarks are wayfinding: the player navigates
   by them, so they are tall, lit and unique in silhouette.
5. **Focal points & sightlines:** what the eye lands on from spawn, from
   each district entrance, from the far end of each street. A street that
   ends in a wall is a failed sightline; end it in a landmark or a vista.
6. **Budget:** target part/triangle ceiling and streaming radii
   (creatorz-roblox-optimization) decided now, not discovered later.

## Layout rules that survive contact with players

- **Spawn faces the landmark.** The first frame teaches the map: spawn
  looking at the primary landmark, the main route and the first point of
  interest. Never spawn facing a wall or a loading void.
- **Routes are readable at walking speed.** Wider = more important.
  A main street is a corridor the eye follows; corners turn toward the
  next landmark. If a player must take a wrong turn to reach the shop,
  the plan is wrong, not the player.
- **Dead ends are decisions.** A dead end is fine as a reward (chest,
  viewpoint, secret) and a failure as an accident. Mark intentional ones.
- **Verticality with exits.** Height changes (stairs, ramps, lifts) always
  have a way back down that is not a fall off a ledge the player climbed
  on purpose.
- **Objectives sit on routes, not off them.** Collectibles, NPCs, machines
  and quest givers belong where traffic already flows, or on clearly
  signposted detours. Hidden = undiscoverable in a Roblox place.
- **Density follows traffic.** Dress main routes richly; secondary routes
  leaner; secret routes sparse. Uniform density everywhere reads as noise
  and costs the same perf everywhere.

## Variants

- **Interior / building-heavy:** plan room connections as a graph (door →
  room → door), keep ceilings at the storey anchor, and place windows
  where sightlines out are wanted. See creatorz-environments for kits.
- **Obby / linear stages:** one route, checkpoints every 4–8 jumps,
  difficulty curve in jump length/gap, rest platforms, and a vista back
  toward the start so progress is visible.
- **Tycoon / plot-based:** the plot is a grid with a road spine; build
  paths, pricing/signage zones and expansion areas into the plan before
  any machine is placed.
- **Open world / island:** districts on a ring or a spine, water/terrain
  as the natural boundary, fast-travel points (if any) on landmarks;
  terrain first, roads carved into it second (creatorz-roblox-terrain).

## Blockout → dress → verify

1. **Blockout:** grey boxes for zones, terrain shaped, routes marked with
   simple road meshes or coloured strips. Walk it in a playtest. Fix the
   plan here — it is still cheap.
2. **Dress:** kit pieces per creatorz-map-creation; identity rules per
   creatorz-map-coherence.
3. **Verify:** traverse every ranked route (spawn → each landmark →
   objective → back) in `studio_playtest`, screenshot spawn and each zone
   entrance, and compare against the one-page plan. Any route that needs
   explaining in chat is a layout bug: fix the layout, not the explanation.
