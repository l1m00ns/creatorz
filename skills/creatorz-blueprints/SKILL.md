---
name: creatorz-blueprints
description: Precision voxel building with ASCII layers: blueprint, pixel_art and paint_surface tools, plane mappings, legends, and a library of ready patterns (faces, eyes, mouths, emblems, windows, doors, armor trims, scales). Use whenever exact voxel placement matters.
---

# Precision building with ASCII blueprints

Shape tools are great for volumes; **blueprints** are how you place details with pixel-correct intent. LLMs are excellent at writing grids: use that strength.

## 1. The three precision tools

| Tool | Use for | Orientation |
|---|---|---|
| `blueprint` | Multi-layer 3D shapes: helmets, small props, hair, armor plates, furniture, emblems with depth | `layers` stacked along an axis |
| `pixel_art` | A single 2D sprite extruded `depth` voxels: swords, leaves, signs, flames, cut-out shapes | one sprite + depth |
| `paint_surface` | Decals ON an existing surface: faces, eyes, logos, stripes, scales, belts, windows painted on walls | projected from one side |

Legend entries: `"r": "#e5383b"` or `"r": {"color": "#e5383b", "material": "neon"}`. `.` and space = skip, `~` = remove the voxel at that cell.

## 2. Plane mappings (memorize)

### `blueprint` / `pixel_art`
- **`xz`** (blueprint default): horizontal slices. `layers[0]` is at `y = origin.y`, next layer +1 Y. In a layer: **row r → z = origin.z + r** (row 0 is the FRONT-most row, the -Z side), **column c → x = origin.x + c**.
- **`xy`** (pixel_art default): front elevations. Row 0 is the **TOP** (`y = origin.y + rows - 1`), column c → `x = origin.x + c`, layers/depth go toward **+Z** (backward) from `origin.z`.
- **`zy`**: side elevations. Row 0 is the top, column c → `z = origin.z + c`, layers/depth go toward **+X**.

⚠️ Because the front faces -Z, an `xy` drawing seen from the front is **mirrored horizontally** (column 0 = lowest x = the asset's LEFT, which appears on the RIGHT of the screen). For symmetric art it does not matter; for text or asymmetric art use `pixel_art(flipH: true)` or `paint_surface`.

### `paint_surface`
Rows are read **exactly as a viewer looking at that side sees them** (row 0 = top, column 0 = viewer's left). Parameters:
- `side`: front (-Z) / back / left (-X) / right (+X) / top / bottom.
- `topV`: voxel coordinate of row 0 on the vertical axis (Y for front/back/left/right, Z for top/bottom).
- `centerU`: continuous horizontal center of the pattern (X for front/back/top/bottom, Z for left/right). Default = the part's center. For a head spanning x = -4…3 use `centerU: 0`.
- `mode`: `paint` (recolor the first voxel hit), `emboss` (add one voxel in front of the surface: noses, buttons, rivets), `engrave` (remove surface voxels: eye sockets, cracks, vents). `depth` paints/engraves deeper.

Even-width patterns center on integer `centerU`, odd-width patterns on `.5`.

## 3. Workflow

1. `get_scene` / `get_slice` to know the exact surface coordinates (e.g. head front plane z = -5, eyes row y = 26).
2. Write the grid on paper first (in your reasoning), count columns, check symmetry.
3. One call per logical decal (eyes+mouth together is fine).
4. `render_views(["front"])` to verify; `undo` if misplaced.

## 4. Pattern library

### Faces (front side of a head, centerU 0)
Classic Roblox smile (8 wide head):
```
rows: ["........",
       "..b..b..",
       "..b..b..",
       "........",
       ".b....b.",
       "..bbbb.."]
legend: {"b": "#1b1b1f"}
```
Cute big eyes with highlight (10 wide):
```
rows: [".wwb..bww.",
       ".wbb..bbw.",
       ".bbb..bbb.",
       "..........",
       "....mm...."]
legend: {"w": "#ffffff", "b": "#1b1b1f", "m": "#d1495b"}
```
(The white voxel at the outer top of each eye is the specular highlight: always place highlights on the SAME side for both eyes, e.g. upper-left, it reads as a light source.)

Angry eyes with brows:
```
rows: ["bb....bb",
       ".bb..bb.",
       ".rr..rr.",
       "........",
       "..bbbb.."]
legend: {"b": "#1b1b1f", "r": {"color": "#ff3b30", "material": "neon"}}
```
Blush: emboss nothing, just paint `"p": "#ff8fab"` two cells below the outer eye corners.
Mouth open (engrave then paint inside): first `engrave` a 4×2 area, then `paint` the back with `#590d22`.

### Glowing monster eyes (neon, 2×2 each)
```
rows: ["nn....nn",
       "nn....nn"]
legend: {"n": {"color": "#22d3ee", "material": "neon"}}
```

### Emblem (shield/chest, 7×7, use paint_surface on the front)
```
[" ..g.. ",
 " .ggg. ",
 " ggrgg ",
 "ggrrrgg",
 " ggrgg ",
 " .ggg. ",
 " ..g.. "]
legend {"g": "#f4c430", "r": "#c1121f"}
```

### Window (paint on a wall, 5×6)
```
["fffff",
 "fgfgf",
 "fgfgf",
 "fffff",
 "fgfgf",
 "fffff"]
legend {"f": {"color": "#5a3a1c", "material": "wood"}, "g": {"color": "#9bd3ff", "material": "glass"}}
```
For real openings, `engrave` with depth = wall thickness, then place glass voxels with `mode: "fill"`.

### Door (paint + emboss handle)
```
["..wwww..",
 ".wddddw.",
 ".wddddw.",
 ".wddddw.",
 ".wddhdw.",
 ".wddddw.",
 ".wddddw."]
legend {"w": "#4a2c17", "d": "#8b5a2b", "h": "#f4c430"}
```

### Armor trim / belt (stripe around a part)
Paint the same 1-row pattern on front, back, left and right sides, e.g. `["gggggggg"]` with `#c9a227`, then emboss a buckle `["bb"]` on the front.

### Scales / dragon skin (top side or flanks)
```
["s.s.s.s.",
 ".S.S.S.S",
 "s.s.s.s.",
 ".S.S.S.S"]
legend {"s": "#3f8f3a", "S": "#2d6a4f"}
```

### Brick wall pattern (paint on a box face)
```
["bbbm bbbm",
 "mbbbbmbbb",
 "bbbmbbbbm"]
```
Use two brick shades + mortar `m` (lighter grey). Repeat with several calls or clone.

## 5. Multi-layer blueprint example: small treasure chest (xz plane, origin [-4, 0, -3], 8 wide × 6 deep)
```json
blueprint {"part": "Chest", "origin": [-4, 0, -3], "plane": "xz",
  "legend": {"w": {"color": "#8b5a2b", "material": "wood"}, "m": {"color": "#c9a227", "material": "metal"}, "d": "#4a2c17"},
  "layers": [
    ["mwwwwwwm", "wwwwwwww", "wwwwwwww", "wwwwwwww", "wwwwwwww", "mwwwwwwm"],
    ["mwwwwwwm", "w......w", "w......w", "w......w", "w......w", "mwwwwwwm"],
    ["mwwmmwwm", "w......w", "w......w", "w......w", "w......w", "mwwwwwwm"],
    ["mwwwwwwm", "wddddddw", "wddddddw", "wddddddw", "wddddddw", "mwwwwwwm"]]}
```
Then build the lid as its own part (`Lid`) with pivot on its back edge (`update_part(pivot: "top_back")`) and animate with `animation_preset(preset: "open", target: "Lid", axis: "x", angle: -100)`.

## 6. Tips
- Keep rows the same length; pad with `.`.
- For big repetitive grids (> 40 rows) split into several calls by region.
- Prefer `paint_surface` for anything ON a curved surface (spheres, cylinders): it finds the first voxel along the ray for you.
- After painting a face, check the side view: features that wrap around corners need a second `paint_surface` on the side.
