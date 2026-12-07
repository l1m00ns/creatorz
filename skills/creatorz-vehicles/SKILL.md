---
name: creatorz-vehicles
description: Build voxel vehicles and machines: cars, trucks, karts, boats, ships, planes, helicopters, rockets, trains, mechs, robots and turrets: with body proportions, wheel/propeller/turret rigs (separate parts with axle pivots), materials (glass, chrome, neon lights) and mechanical animations. Use for anything mechanical that moves.
---

# Voxel vehicles & machines

## 1. Orientation
- Vehicles face **-Z** (front at the lowest z). Length along z, width along x, centered on x = 0, wheels touching y = 0.
- Every rotating element is its own part with its pivot exactly on the rotation axis: wheels (axle center), propellers (hub), rotors, turrets (yaw ring center), cannons (pitch hinge), doors (hinge line), steering wheels.

## 2. Car recipe (stylized, ~36 long × 18 wide × 14 tall)
1. **Chassis** `Body`: lower `box` [-8,3,-17]→[7,7,17] in the body color; bevel all edges (remove corner voxels / use `wedge` for hood and trunk slopes).
2. **Cabin**: `box` [-7,8,-6]→[6,13,8] slightly narrower; windshield slope = `wedge` (`toward: "+z"`) at the front of the cabin; rear slope similar.
3. **Windows**: `box mode:"paint" material:"glass"` on the cabin sides/front/back leaving 1-voxel pillars; tinted glass `#2b3a55`.
4. **Wheel arches**: `cylinder axis:"x" mode:"remove"` at each wheel position (radius wheel + 1) through the body sides.
5. **Wheels**: build `Wheel_FL` once: `cylinder base:[-9, 4, -11] axis:"x" height: 3 radius 4` tire `#1b1b1f`, rim `cylinder radius 2 mode:"paint" material:"metal"` on the outer face (`paint_surface side:"left"` for hub details). Pivot = axle center `[-7.5, 4.5, -10.5]` (continuous; check with `get_scene`). Duplicate: `duplicate_part(part: "Wheel_FL", name: "Wheel_FR", mirror: "x")`, then `duplicate_part(part: "Wheel_FL", name: "Wheel_BL", offset: [0,0,22])`, etc. Parent all wheels to `Body`.
6. **Lights**: headlights `box material:"neon"` warm white `#fff4c2` at the front, tail lights neon red `#ff2a2a`, indicators amber.
7. **Details**: grille (`paint_surface` stripes), bumpers (`box` dark/chrome), mirrors, spoiler (`box` on two posts), exhaust (`cylinder` chrome), license plate (pixel text), racing stripes (`box mode:"paint"` along z on the hood/roof).
8. **Animations**: in a clip `Drive` (loop, movement), spin every wheel with `animation_preset(animation: "Drive", preset: "propeller", target: "Wheel_FL", axis: "x", angle: -360, duration: 0.5)` (repeat for each wheel, same duration so they stay in sync), then add body suspension bob with `set_keyframes` (`Body` position y 0 → 0.3 → 0, sineInOut). `Idle`: subtle engine shake (tiny rotations ±0.5° at 12 Hz with `set_keyframes` linear keys).

Wheel direction: a positive X rotation moves the bottom of a wheel toward -Z, which would roll the vehicle backward. Use **negative** angles (0 → -360) for forward driving toward -Z.

## 3. Other vehicles
- **Kart**: low flat chassis, big rear wheels, exposed seat, steering wheel part (pivot on its column).
- **Truck / bus**: boxy cabin + cargo box; many windows → build one and `clone_region repeat`.
- **Boat**: hull = `sphere` ellipsoid half `-y` elongated on z, carved flat on top, deck planks (`noise` wood ramp stripes), mast `cylinder`, sail `pixel_art plane:"xy"` 1 thick with a slight curve (shift middle rows by 1 voxel), flag `sway`. Rocking animation: root rotation z ±4, x ±2 sine 3 s.
- **Pirate ship**: add cannons (`cylinder axis:"x"` metal) through hull ports, stern castle, figurehead, rigging lines (`line` radius 0 dark rope).
- **Plane**: fuselage `cylinder axis:"z"` tapered at the tail, wings `box` thin with `wedge` tips, tail fin, cockpit glass `sphere half`, propeller part (hub pivot, `propeller` axis z, 0.2 s). Jet: engines with neon exhaust.
- **Helicopter**: body ellipsoid, tail boom `cylinder`, main rotor part (pivot on mast, `propeller` axis y 0.25 s), tail rotor (axis x).
- **Rocket**: stacked `cylinder`s, nose cone (`radiusTop 0`), fins (`wedge` ×4 via clone_region rotate), windows (glass), flame part with neon gradient (`pulse` + `shake`).
- **Train**: locomotive boiler `cylinder axis:"z"`, cabin box, chimney, wheels with connecting rod part (animate position in a circle with sampled set_keyframes).
- **Mech / robot**: humanoid rig (see **creatorz-characters**) with blocky armor plates, piston details, cockpit glass, neon visor, heavy stance (feet wider). Walk preset with intensity 0.6, duration 1.4 for weight.
- **Turret**: base (static), `Turret` part (yaw, pivot at ring center, rotation y), `Barrel` child (pitch, pivot at hinge, rotation x). Animation: scan left-right + recoil (Barrel position z +1 in 0.05 s, back in 0.25 s backOut).

## 4. Materials & colors
- Paint: one saturated body ramp (red, blue, yellow), black/dark grey for tires/trim, chrome (`foil`) for bumpers/rims, glass for windows, neon for lights.
- Military/industrial: olive/khaki ramps, gunmetal, hazard stripes, rust noise (`noise_texture colors` rust tones, `scale 2`, low coverage via `onlyColor`).
- Sci-fi: white clean panels + neon trims + dark glass.

## 5. Checklist
- All wheels touch y = 0 and are perfectly aligned (same y and radius).
- Wheel pivots at exact axle centers (spinning wheels must not wobble: check with `render_views(animation: "Drive", time: 0.1)`).
- Symmetric left/right (mirror the body: `mirror(part: "Body", axis: "x", plane: 0)`).
- Front clearly readable (lights, windshield) from the iso view.
