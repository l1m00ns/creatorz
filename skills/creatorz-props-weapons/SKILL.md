---
name: creatorz-props-weapons
description: Build voxel weapons, tools and props for Roblox games: swords, axes, hammers, staffs, bows, guns, shields, potions, chests, coins, gems, food, furniture, signs and collectibles: with sizes, grip/pivot conventions, material/color recipes and pickup animations. Use for items, gear, loot and decor objects.
---

# Voxel props, weapons & items

## 1. Orientation & pivots
- **Hand weapons are built vertically** (blade up +Y, grip at the bottom) centered on x = 0, z = 0, grip bottom at y = 0, flat side facing -Z. This is the natural "stand" orientation for icons, pedestals and exports. Roblox tools are re-oriented with the Tool grip in-game.
- Put moving pieces in parts: `Blade`/`Head` vs `Handle` only if they animate separately; otherwise one part named after the item (`Sword`).
- Pivot for held items = grip center (for spin/float animations use the visual center via `update_part(pivot: "center")`).

## 2. Size guide (voxels)
| Item | Length | Thickness |
|---|---|---|
| Dagger | 10-14 | blade 1-2 |
| Sword | 22-32 | blade 2-3 wide, 1 thick (2 for chunky style) |
| Greatsword | 34-44 | blade 4-6 wide |
| Axe | 20-28 handle, head 7-10 | head 2 thick |
| Hammer | 20-26, head 6×6×10 | |
| Staff / wand | 28-36 / 12-16 | shaft 1-2 |
| Bow | 24-30 tall | limbs 1-2 |
| Pistol / rifle | 10-14 / 26-34 | |
| Shield | 14-20 tall | 2-3 thick |
| Potion | 8-12 | |
| Coin / gem | 6-10 | |
| Chest | 12-18 wide | |

## 3. Weapon recipes

### Sword (1 voxel thick blade, vertical)
1. Blade: `pixel_art(plane: "xy", origin: [-1, 9, 0], depth: 1)` with a tapered tip:
   ```
   ".m.",  ← tip
   "mmm",
   "mlm",   (l = edge highlight, light steel)
   "mlm", … repeat …
   "mdm"    (d = fuller/dark groove)
   ```
   or a `box` [-1,9,0]→[1,30,0] plus remove tip corners.
2. Edge highlight: paint one column lighter (`box mode:"paint"`) on the left edge, darker on the right edge (light from the upper left).
3. Cross-guard: `box` [-4,7,-1]→[4,8,1] in gold/iron, with end caps (spheres radius 1) or curved with `tube`.
4. Grip: `box` [-1,1,-1]→[0,6,0] leather + wrap stripes (paint every other row darker).
5. Pommel: small sphere/gem at y 0 (`neon` or `foil`).
6. Magic variants: neon core line in the blade center (`line` mode paint with `material: "neon"`), runes (`paint_surface` engraved pattern filled with neon), particles implied by floating voxels? → No: no floating voxels; use glow edges instead.

### Axe
Handle `cylinder radius 1` (wood ramp), head = `blueprint` on xy plane extruded 2 (crescent blade shape) placed at the top, back spike `pyramid` pointing +X, metal ramp with bright edge row.

### Hammer
Handle 2×2 wood, head `box` 6×6×10 (along z) metal, bands of darker metal at each end, rivets embossed.

### Staff
Shaft `line`/`cylinder radius 1` (bark ramp), twisted top with `tube` (3 curls around a gem), gem = `sphere radius 2 material neon` + inner lighter voxel; optional floating ring → attach to shaft (must touch) or make it a `torus` around the gem.

### Bow
Limbs as `tube` arc (points [0,0,0] → [0,12,-4] → [0,24,0]), string `line radius 0` white, grip wrap in the middle.

### Guns (blocky toy style)
Body `box`, barrel `cylinder axis z`, magazine `box` angled via `wedge`, sight `box`, colored panels (team color), hazard stripes `paint_surface`. Keep bevels (remove corner voxels) for a toy look.

### Shield
Kite shape via `blueprint` (xy) extruded 2, rim 1 voxel lighter metal (`paint_surface` border pattern), emblem centered (**creatorz-blueprints**), boss in the center (`sphere half`).

## 4. Consumables & loot
- **Potion**: glass bottle (`sphere` body + `cylinder` neck, `material: "glass"`), liquid inside 1 voxel smaller (`sphere mode:"fill"` before the glass shell, or build liquid first then glass with fill), cork (`box` wood), label (`paint_surface`). Liquid colors: health `#e5383b`, mana `#3a86ff`, poison `#6ee02b` (neon for magical glow).
- **Coin**: `cylinder axis z height 1 radius 4` foil gold + embossed star/number with `paint_surface emboss`; animate `item_float`.
- **Gem**: double pyramid (`pyramid` up + `pyramid up:"-y"`) in a gem ramp; facets via alternating shades on each face; `pulse` + `spin`.
- **Chest**: base `box` + lid as separate part `Lid` (pivot `top_back`), metal bands, lock `paint_surface emboss`. Animation `open` (axis x, angle -110). Gold pile inside (`sphere half +y` foil).
- **Key, scroll, book, map, bag of gold, egg (pets!)**: egg: ellipsoid radius [5,6.5,5], patterned spots with `paint_surface` on several sides, `pulse`/`shake` hatch anim.

## 5. Food (simulator favorites)
Exaggerate: cupcakes, burgers (stacked flattened cylinders: bun, lettuce wavy edge, cheese wedge corners hanging, patty dark, bun with sesame embossed), pizza slice (wedge + toppings painted), donuts (`torus` + frosting `torus mode:"paint"` top half + sprinkles placed sparse with 4-5 colors), ice cream cone (cone `cylinder radiusTop 0` inverted + scoops spheres).

## 6. Furniture & decor
- Chair/table/bed/shelf: boxes with consistent wood ramp; legs 2×2; bevel top edges.
- Lamps: `neon` bulb inside `glass` shade.
- Signs: board `box` + text via `pixel_art(flipH: true)` 1 voxel embossed (5×7 font is readable at 1 voxel per pixel), post `cylinder`.
- Crates/barrels: `box hollow` + plank lines painted darker; barrels as `cylinder` with metal hoops (`cylinder mode:"paint"` 1-high bands).

## 7. Item presentation
- For collectibles set `animation_preset(preset: "item_float")` on the root and keep the pivot centered.
- Icons/thumbnails read best with a 3/4 view: verify with `render_views(["iso", "front"])`.
- Keep total colors low (8-16) for items; one glowing accent maximum.
