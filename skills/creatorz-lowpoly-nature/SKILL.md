---
name: creatorz-lowpoly-nature
description: Nature and environment pieces from mesh shapes (Low Poly and Normal modes): trees (round, pine, palm, dead), bushes, rocks and cliffs with jitter, grass and flowers, terrain islands and tiles, water, clouds, crystals, mushrooms, and color palettes per biome and season. Use for any natural or environment mesh asset.
---

# Nature and environments (mesh modes)

Jittered primitives are the secret: `jitter` moves every vertex randomly (deterministic by `seed`), turning spheres and cylinders into rocks, bushes and gnarled trunks. Use `jitter` ≈ 0.1-0.3 × the shape size and a different `seed` per copy.

## 1. Trees
- **Round deciduous** (height 12): trunk = `cylinder` r_bottom 0.8 r_top 0.5 h 6 at [0, 3, 0], 7 segments, jitter 0.08, bark `#7a5230`; 2 branches = thin tapered cylinders rotated ±35° on z. Canopy = 3-5 `sphere` detail 1 r 2.2-3.2 clustered around [0, 8, 0], jitter 0.35, greens `#4f8a3a`, `#6ab04c`, `#86c35a` (lighter on top). Part `Canopy` (pivot at the trunk top) for wind sway.
- **Pine**: trunk cylinder r 0.45 h 3; 3-4 stacked `cone`s 6-7 segments, radius 3 → 1.6, each overlapping the one below by 40%, slight jitter 0.1, `#2f6b45` / `#3e8a57`; snow version = white cones scaled 0.9 on top of each tier.
- **Palm**: curved trunk = 4-5 short cylinders each rotated a little more (5-8°), ringed; leaves = 6-8 extruded long leaf outlines radial-arrayed (spin 45-60) and drooping (rotation x 30-45).
- **Dead / spooky**: dark jittered trunk, branches as thin cones forking at angles, no leaves, purple-grey palette.

## 2. Bushes, grass, flowers
- Bush: 3-6 jittered icospheres (detail 1, r 0.8-1.4, jitter 0.3) merged in a clump, 2 greens; berries = tiny red spheres.
- Grass tuft: 5-9 thin `cone`s (r 0.12, h 0.8-1.4, 3 segments) fanned with rotation z ±20°, or one `extrude` jagged outline.
- Flower: stem thin cylinder, petals = 5-6 small flattened spheres or extruded petals radial-arrayed (`spin 60`) around the center, center = small sphere `#f9ca24`.
- Mushroom: stem cylinder r 0.35, cap = lathe or squashed sphere (scale [1, 0.55, 1]) red `#d63031` with white dots (tiny flattened spheres).

## 3. Rocks, cliffs, crystals
- Rock: `sphere` detail 0 or 1, jitter 0.25 × r, non-uniform scale ([1.3, 0.8, 1]), greys `#8a9097` / `#6b7178` / `#a4aab0`. Cluster: one big + 2 small rocks leaning on it; keep the lowest point of the cluster at y = 0.
- Cliff / mountain: stacked jittered boxes (bevel 0) and icospheres, layered strata colors, grass cap (thin green jittered box on top).
- Crystals: elongated `pyramid`s or 6-sided `cone`s (segments 6) with scale [0.6, 2, 0.6], tilted ±15°, emissive tint (`#7f5af0`, `#2ec4b6`) intensity 1-2, opacity 0.85; base rock under them.

## 4. Terrain, islands, tiles
- Floating island: top = `cylinder` r 6 h 1.2 jitter 0.15 grass `#6ab04c`; earth = `cone` pointing down (rotation [180, 0, 0]) r 5.6 h 6 jitter 0.4 `#7a5230` + rock chunks; small waterfall = thin blue plane strip with opacity 0.7.
- Hex tile: `cylinder` segments 6 (radius 3, height 0.8): correct for strategy-game tiles; top layer in grass/sand/snow, side in dirt.
- Path / road: flattened jittered boxes (stepping stones) or a thin extruded ribbon.

## 5. Water, clouds, sky
- Water: `plane` rotated [-90, 0, 0] or thin box, `#3fa7d6`, opacity 0.75, roughness 0.15 (Normal): add a lighter foam ring (thin torus) around objects.
- Cloud: 4-6 white icospheres (detail 1, jitter 0.15) clustered and flattened (scale y 0.7), very slightly blue-grey undersides.
- Sun / moon: sphere with emissive (`#ffd166`, intensity 2) + optional flat torus halo.

## 6. Biome palettes
| Biome | Main | Accents |
|---|---|---|
| Summer forest | `#4f8a3a` `#6ab04c` `#7a5230` | `#f9ca24` flowers, `#d63031` berries |
| Autumn | `#d35400` `#e67e22` `#f1c40f` `#7a5230` | `#8e44ad` |
| Winter | `#ecf0f1` `#bdc3c7` `#2f6b45` | `#74b9ff` ice |
| Desert | `#e1b382` `#c89666` `#a0522d` | `#27ae60` cactus |
| Swamp | `#556b2f` `#6b8e23` `#4b3b2a` | `#9acd32` glow, `#7f5af0` |
| Volcanic | `#2d3436` `#636e72` | `#ff6b35` lava (emissive 3) |
| Fantasy / magic | `#6c5ce7` `#a29bfe` `#00cec9` | `#fd79a8` |

## 7. Composition
- Group pieces on a base (island, tile, rock slab) for a finished diorama look.
- Odd numbers (3, 5) and size variety (big / medium / small); rotate copies differently (`duplicate_shapes` + `update_shapes rotate`, different `seed`).
- Wind sway: canopy / grass / flags as parts with pivots at their attachment, gentle sine animations (±3-6°, 2-4 s loops).
