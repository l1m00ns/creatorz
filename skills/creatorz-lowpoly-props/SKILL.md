---
name: creatorz-lowpoly-props
description: Props, weapons, tools, furniture, containers, buildings and vehicles from mesh shapes (Low Poly and Normal modes): scale references, recipes with exact shapes (sword, axe, bow, shield, staff, potion, chest, barrel, crate, lamp, house, car, boat), hinges and wheels as animated parts. Use for any non-living mesh asset.
---

# Props, weapons, buildings, vehicles (mesh modes)

Scale reference: a 16-unit character holds a 9-unit sword, sits on a 4-unit stool, walks through a 12-unit door.

## 1. Weapons
- **Sword** (length 9, upright, part `Sword` pivot at the grip center [0, 2, 0]):
  - Blade: `extrude` points `[[-0.45,0],[0.45,0],[0.45,5.2],[0,6.2],[-0.45,5.2]]`, depth 0.22, center so its base sits on the guard (position [0, 2.9, 0] → blade spans y 2.9…9.1 when points start at 0: set position y = guard_top). Metal: `#c9d1d9`, metalness 1 (Normal) / 0.6 (Low Poly), roughness 0.3.
  - Fuller (Normal): thin dark extrude inside the blade, depth 0.24, smaller outline.
  - Guard: `box` [3, 0.45, 0.6] bevel 0.1 at [0, 2.7, 0], or an extruded curved guard.
  - Grip: `cylinder` r 0.28 h 2 at [0, 1.6, 0], leather `#6b4026` roughness 0.9; wrap = 3-4 thin `torus` rings (tube 0.06).
  - Pommel: `sphere` r 0.42 at [0, 0.45, 0] or a gem (`sphere` detail 0, emissive).
- **Axe**: handle tapered cylinder (r 0.3→0.25, h 8); head = `extrude` crescent outline (6-9 points) depth 0.35 set on one side of the handle top; back spike = cone.
- **Bow**: limbs = two `torus` arcs (`arc` 70, tube 0.15) or bent extrusions; string = very thin cylinder (r 0.03) tall; grip = cylinder with leather color.
- **Shield**: round = `cylinder` r 3 h 0.4 rotated [90, 0, 0] + boss = sphere scale [1,1,0.5]; heater shield = `extrude` points `[[-2.4,3],[2.4,3],[2.4,0.5],[0,-3],[-2.4,0.5]]` depth 0.35 bevel 0.1; rim = slightly bigger dark extrude behind.
- **Staff / wand**: shaft tapered cylinder, orb = sphere with `emissive` (intensity 2-3) and `opacity 0.85`, prongs = 3-4 cones radial-arrayed around the orb (`duplicate_shapes spin`).
- **Gun (toy)**: bevelled boxes (body, grip tilted 15°), barrel cylinder rotated [90,0,0], scope = cylinder + torus rings.

## 2. Containers and items
- **Potion**: `lathe` bottle profile (see creatorz-mesh-toolkit) glass opacity 0.45 roughness 0.1; liquid = smaller lathe or cylinder inside with `emissive`; cork = tapered cylinder `#a87b4f`.
- **Chest** (part `Base` + part `Lid` with pivot on the back hinge line [0, top_y, +depth/2]): base `box` [6, 3.5, 4] bevel 0.15 wood `#8a5a2b`; lid = half cylinder (`cylinder` arc 180 rotated [0,0,90] and [0,90,0] adjust) or bevelled box; metal bands = thin boxes `#c9a227` metalness 0.8; lock = small box + torus.
- **Barrel**: `lathe` profile `[[0,0],[1.6,0],[1.85,1.5],[1.85,2.5],[1.6,4],[0,4]]` (Low Poly 8 segments), hoops = `torus` r 1.8 tube 0.08 rotated [90,0,0] at 3 heights.
- **Crate**: bevelled box + thin plank boxes on each face (frame look); diagonal brace = rotated thin box.
- **Coin / gem**: coin = cylinder r 1 h 0.2 rotated [90,0,0] gold; gem = `sphere` detail 0 scaled [1,1.3,1] or `pyramid` pair, emissive tint.
- **Food**: lathe/sphere bases, squashed spheres for frosting, small cones/cylinders for toppings.

## 3. Furniture and architecture
- **Table**: top `box` [6, 0.4, 4] bevel 0.08, legs tapered cylinders at the corners (inset 0.4).
- **Lamp / lantern**: cylinder pole, extruded or box frame, glass `opacity 0.4`, flame = cone with `emissive "#ffb347"` intensity 3.
- **House**: walls bevelled boxes per side (or one box), roof = two `wedge`s back to back or `box` rotated ±35° on z with overhang, chimney box, door = box inset 0.1 into the wall with a darker frame, windows = thin boxes with emissive warm glass, steps = stacked boxes. Door as its own part (pivot on the hinge side) to animate.
- **Tower**: `cylinder` 8-10 segments (Low Poly), crenellations = radial array of small boxes on the top edge, cone roof.
- **Fence**: post (box) + `duplicate_shapes(count, offset)`; rails = long thin boxes.

## 4. Vehicles
- **Car**: body = bevelled boxes (lower body [6, 1.6, 10], cabin [5, 1.4, 5] set back), windows = slightly inset glass boxes (opacity 0.5, dark blue tint), lights = small boxes/cylinders with emissive (front white/yellow at -z, back red at +z), bumpers = thin bevelled boxes. Wheels: each its own part (`Wheel_FL`, `Wheel_FR`, `Wheel_RL`, `Wheel_RR`, pivot at the axle center), tire = `cylinder` r 1.2 h 0.9 rotated [0,0,90] dark `#1e1e22`, rim = cylinder r 0.7 slightly wider, hub = small cylinder. Spin animation around X.
- **Boat**: hull = `lathe` half (arc 180) or extruded side profile rotated; mast = cylinder; sail = `extrude` triangle depth 0.1 or plane, its own part to sway.
- **Rocket / spaceship**: lathe body (profile with a nose), fins = extruded triangles radial-arrayed (spin 90 / 120), engine glow = cone with emissive pointing down.

## 5. Moving pieces
Doors, lids, wheels, propellers, levers, drawers: separate parts with the pivot on the hinge / axle, parented to the static base, so animation presets (open, spin, sway) work.

## 6. Checks
- Real-world proportions (grip fits a hand, door fits a character) unless deliberately cartoony.
- Metal vs wood vs glass read clearly (material contrast), one focal detail (gem, emblem, glow).
- Nothing floating: guards touch blades, handles enter heads, wheels touch the body.
