---
name: creatorz-mesh-toolkit
description: Exact recipes for the Creatorz mesh tools (Low Poly and Normal modes): every shape kind with its parameters, how position/rotation/scale work, extrude outlines, lathe profiles, custom meshes, mirroring, linear and radial arrays, editing by id, and common mistakes. Read before your first add_shapes call.
---

# Mesh toolkit (add_shapes, update_shapes, duplicate_shapes)

Units: **1 unit = 1 grid square**. Y up, the asset faces **-Z**, its right side is **+X**. Every shape is placed by its **center** (`position`), then rotated (`rotation`, Euler degrees XYZ) and scaled (`scale`) around that center. Positions are world coordinates: the same space as part pivots.

## 1. Shape kinds
| kind | parameters | default orientation | typical use |
|---|---|---|---|
| `box` | `size [w,h,d]`, `bevel` (rounded edges) | axis aligned | torsos, planks, buildings, blades (thin), teeth |
| `sphere` | `radius`, `detail` (Low Poly icosphere 0-3, default 1) |: | heads, eyes, fruit, bushes, rocks (with jitter) |
| `cylinder` | `radius` or `radius_top`/`radius_bottom`, `height`, `segments`, `arc` | along Y | limbs (tapered), trunks, barrels, wheels (rotate z 90), columns |
| `cone` | `radius`, `height`, `segments` | tip up (+Y) | horns, spikes, roofs, carrots, tree tops |
| `capsule` | `radius`, `length` (body without caps), `segments` | along Y | fingers, arms, legs, sausages, pills |
| `torus` | `radius` (ring), `tube`, `segments`, `arc` | ring in the XY plane (hole along Z) | rings, tires (rotate y 90), donuts, halos (rotate x 90) |
| `wedge` | `size [w,h,d]` | ramp: tall at +Z (back), slopes down to -Z (front) | roofs, ramps, noses, beaks, blade tips |
| `pyramid` | `size [w,h,d]` | 4 sides, tip up | gems, roof caps, crystal tips |
| `plane` | `size [w,h]` | in XY, facing -Z and +Z (double sided) | flags, cards, leaves, water surfaces (rotate x -90) |
| `extrude` | `points [[x,y]…]` outline, `holes`, `depth`, `bevel` | outline in XY, thickness along Z | blades, shields, wings, leaves, logos, keys, gears |
| `lathe` | `points [[radius,y]…]` profile bottom→top, `segments`, `arc` | revolved around Y | vases, potions, bottles, goblets, columns, mushrooms, bodies of rockets |
| `mesh` | `vertices [x,y,z,…]`, `faces [[i,j,k(,l…)]…]` | local space | anything the others cannot do (custom crystal, stylized nose) |

Materials on every shape: `color`, `roughness` (0 glossy → 1 matte), `metalness` (0/1), `emissive` + `emissive_intensity` (glow), `opacity` (< 1 = transparent), `flat` (faceted shading; default on in Low Poly).

## 2. Placement recipes
- **On top of something**: `y = top_of_it + height/2` minus a small overlap (0.1-0.3).
- **Limbs**: a capsule/cylinder hanging from a shoulder at `[sx, sy, 0]` with length L: position `[sx, sy - L/2, 0]`, pivot of the part = the shoulder point.
- **Horizontal cylinder** (axle, log, wheel): `rotation [0, 0, 90]` → axis along X. Wheel facing sideways: cylinder `rotation [0, 0, 90]`, `height` = tire width.
- **Tilted**: rotate around Z to lean left/right, around X to lean forward/back (+X tips the top toward -Z, the front).
- **Ovals / squashed shapes**: use `scale` (e.g. sphere `scale [1, 0.7, 1.2]`) instead of a new kind.
- **Overlap**: shapes must interpenetrate a little; never leave a visible gap or a shape floating in front of a face.

## 3. Extrude outlines
- Points are 2D `[x, y]` in the shape's own XY plane, centered near 0, counter-clockwise; the shape is extruded by `depth` along Z and centered on its position.
- Sword blade (8 long, 1.2 wide, tip at the top): `[[-0.6,0],[0.6,0],[0.6,6.8],[0,8],[-0.6,6.8]]`, `depth 0.25`, then `position` = blade center, the guard below it.
- Leaf: `[[0,0],[0.6,0.8],[0.7,1.8],[0,3],[-0.7,1.8],[-0.6,0.8]]`.
- Star (5 points, r=1/0.45): alternate outer/inner radii every 36°.
- Gear: alternate radius every 360/(2·teeth) degrees, plus a round `holes` entry for the axle.
- Rotate `[90, 0, 0]` to lay an extrusion flat (outline in XZ), `[0, 90, 0]` to turn it sideways.

## 4. Lathe profiles
- Points `[radius, y]` from the bottom to the top; a radius of 0 closes that end. The profile spins around the shape's Y axis.
- Potion bottle: `[[0,0],[1.1,0],[1.3,0.4],[1.3,1.8],[0.9,2.4],[0.45,2.7],[0.45,3.4],[0.6,3.5],[0,3.5]]`.
- Goblet: `[[0,0],[1,0],[1,0.15],[0.25,0.4],[0.2,1.6],[0.9,2.2],[1.1,3],[1,3],[0,2.4]]`.
- Mushroom cap: `[[0,0],[1.8,0.1],[1.6,0.7],[0.9,1.2],[0,1.35]]` on a cylinder stem.
- Low Poly lathes: 6-8 segments; Normal: 32-64.

## 5. Custom meshes
- `vertices` flat list, `faces` as index lists, **counter-clockwise when seen from outside** (else the face is invisible from outside).
- Keep them small (< 200 vertices) and simple: a cut gem, a stylized nose, a jagged crystal. Prefer jittered primitives for organic rocks.

## 6. Mirrors and arrays
- Left/right pairs: build the +X side, then `duplicate_shapes(ids: [...], mirror: "x")` (same part) or `duplicate_part(part: "RightArm", mirror: "x")` (a whole limb with its pivot). Names with Left/Right are swapped automatically.
- Linear array: `duplicate_shapes(ids: ["post"], count: 6, offset: [2, 0, 0])` → 6 more posts every 2 units.
- Radial array: `duplicate_shapes(ids: ["petal"], count: 7, spin: 45, spin_axis: "y", center: [0, 3, 0])` → 8 petals around Y. Build the first item at angle 0 (e.g. on +X), the copies rotate around `center` and turn with it.

## 7. Editing
- `list_shapes(part)` gives ids like `s_ab12cd`. Name important shapes (`name: "LeftEye"`) to target them by name.
- `update_shapes(ids, set: {...})` overwrites properties; `move`, `rotate`, `scale_by` are relative. `'*'` with `part` targets every shape of a part (e.g. recolor or lift a whole part).
- `delete_shapes(ids)`; `clear_part(part)` removes every shape of a part.

## 8. Common mistakes
- Forgetting that `position` is the CENTER: a 6-tall cylinder standing on the ground is at `y = 3`.
- Cones/cylinders are vertical by default: rotate z 90 for horizontal.
- Too many segments in Low Poly (looks smooth, wastes triangles) or too few in Normal (looks cheap).
- Identical stacked boxes: taper (radius_top ≠ radius_bottom), bevel, scale and rotate slightly for life.
- Parts without pivots at the joint: set the pivot when creating the part (`create_part(pivot)`), not after animating.
