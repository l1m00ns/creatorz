---
name: creatorz-vfx-library
description: How real game effects are built, layer by layer - melee slashes and hits, fire and explosions, smoke and dust, water, ice, lightning, poison, holy and dark magic, auras and shields, tornados, portals, projectiles, pickups, level-ups, weather and footstep dust - with Visualz layers, timings, colours and numbers to start from. Use with creatorz-visualz.
---

# How game effects are built

Nothing here is a preset. Each entry is the anatomy of an effect as VFX artists build it, with numbers to start from. Change every number to fit the brief, the asset's size and the art style, then judge with `render_effect`.

Times are seconds from the start of the effect. "Read / main / dissipation" are the three beats from creatorz-visualz.

## Colour ramps that work
Ramps go from the hottest or youngest (t 0) to the coolest or oldest (t 1). Real hot things go white, yellow, orange, red, dark.
| Element | Ramp |
|---|---|
| Fire | #fff4d6, #ffc35a, #f2701f, #a3260c, #2b0d06 (`colorBy: density`) |
| Blue magic | #ffffff, #b8e2ff, #4b9dff, #2340c9, #0b0f3a |
| Poison | #f4ffd0, #b6f04a, #4f9a1c, #1b3a10 |
| Holy | #ffffff, #fff1b8, #ffd25e, #c98a1d |
| Dark | #e7d2ff, #9147ff, #3d1478, #0b0414 (often `alpha` dark core + `add` purple rim) |
| Ice | #ffffff, #d8f6ff, #7fd6ff, #2c7fc4 |
| Smoke | #8c8c8c to #2f2f33, opacity curve 0, 0.5, 0 (`alpha`, `lit` 0.6) |
| Dust | #c9b48f to #6e5c43 (`alpha`, `lit` 0.5) |
| Blood | #9c1010 to #3d0505 (`alpha`) |

## Melee
**Sword slash (3D).** Duration 0.45.
- Main: `mesh` shell `shape: "ring"` or `"lathe"`, `pattern: "streaks"`, `scroll: [2.5, 0]`, keys rotating 0 to 160 degrees over 0.15 s with `cubicOut`, `dissolve` `[[0, 0], [0.5, 0.2], [1, 1]]`, `edge` 0.08, blue or white ramp, `intensity` 2.
- Read: `flash` radius 1 at the tip, 0.06 s.
- Sparks: `particles` `spark`, `burst` 20, speed [8, 16], `drag` 2.5, `gravity` 12, `stretch` 1.5, life [0.15, 0.35].
- Place it on the clip with `attach_effect` at the fastest frame of the swing on the weapon part.

**Hit spark (impact on armor).** Duration 0.35.
- Read: `flash` radius [[0, 0.5], [1, 2]], 0.08 s, white to orange.
- `particles` `spark` burst 30, sphere radius 0.2, speed [10, 22], `drag` 3, `gravity` 15, `stretch` 2, `bounce` 0.3.
- `particles` `ember` burst 10, slower, life up to 0.6.
- A small `smoke` puff, `alpha`, size [[0, 0.5], [1, 2]], life [0.4, 0.8].

**Ground slam.** Duration 1.6.
- Read: `flash` 0.1 s + `light` intensity 3, length 0.25.
- Main: `shockwave` radius [[0, 1], [1, 10]] over 0.4 s, thickness 0.2, `edge` 0.5.
- Debris: `particles` `rock` burst 25, cone up, speed [6, 14], `gravity` 25, `bounce` 0.35, `friction` 0.6, `lit` 0.7, `spin` [-400, 400], `alpha`.
- Dust: `particles` `dust` burst 30, ring radius 2, speed [3, 7] outward, `drag` 2, `gravity` -0.5, size grows 1 to 5, life [0.8, 1.6], `lit` 0.5, `follow` on debris with mode `death` for small puffs where rocks land.
- Mark: `decal` `crack` radius 5, stays 2 s, fades.

## Fire
**Campfire, torch (loop).** `loop: true`, duration 2.
- Flame: `particles` `fire`, rate 80, `disc` radius 0.35, direction up, spread 10, speed [1, 2.5], `gravity` -6, `drag` 0.6, `turbulence` 1.2, size [[0, 1.0], [0.3, 1.3], [1, 0.25]] (tapers to licks at the top), `sizeVar` 0.3, life [0.4, 0.75], `stretch` 0.8, density ramp, `intensity` 1.3. Many overlapping, slow flames make one continuous fire; few fast ones read as separate blobs.
- Embers: `particles` `ember`, rate 6, speed [1, 3], `gravity` -4, `drag` 1, `turbulence` 2.5, life [0.8, 1.6], size 0.14, `intensity` 2.
- Smoke: `particles` `smoke`, rate 7, `disc` radius 0.3, speed [0.5, 1], `gravity` -2.5, `drag` 1, size 1 to 3.5, life [1.6, 2.4], `alpha`, `lit` 0.6, `dissolve` 0.6, opacity peak 0.3. Scale the campfire up by size and radius, not by intensity.
- `light` with `intensity` 1.5 for the glow on what is around.

**Fireball explosion.** Duration 2.6.
- Read: `flash` radius 3, 0.08 s, white to pale orange, `intensity` 2. `light` 4, 0.4 s.
- Burst: `particles` `fire` burst 28, sphere radius 0.6, speed [1, 10] (a wide range fills the ball; a narrow one makes a hollow shell), `drag` 3.5, `gravity` -6, `turbulence` 2, size [[0, 1.6], [0.25, 3.2], [1, 2.2]], `sizeVar` 0.4, life [0.35, 0.8], density ramp, `intensity` 1.4.
- Plume: a second `fire` layer at 0.05, burst 16, sphere radius 1.2, speed [0.5, 3], `drag` 1.5, `gravity` -9, `turbulence` 2.5, life [0.6, 1.1], `intensity` 1.2: the fire that rolls upward.
- Smoke: `particles` `smoke` at 0.12, burst 26, sphere radius 1.5, speed [0.5, 4], `drag` 1.5, `gravity` -4 (rises at about 2.7 units per second), `turbulence` 1.5, size 2.5 to 7, life [1.4, 2.4], dark grey, `alpha`, `lit` 0.75, `dissolve` 0.5, opacity [[0, 0], [0.12, 0.75], [0.6, 0.45], [1, 0]].
- Embers: `ember` burst 30, speed [6, 16], `drag` 1.6, `gravity` 5, `turbulence` 2, life [0.6, 1.5], size 0.22, `intensity` 2.
- On the ground: a faint fast `shockwave` (0.25 s) and a `decal` `scorch` radius 4 for 3 s.
Fire layers above `intensity` 1.6, or more than about 40 big fire sprites at once, burn to a white disc: lower one or the other.

## Smoke and dust
- **Footstep dust**: `particles` `dust` burst 8-12, disc radius 0.4 at the sole, speed [0.8, 2] outward and slightly up, `drag` 3, size 0.4 to 1.5, life [0.4, 0.8], `alpha`, `lit` 0.5, `groundFade` 0.3. Attach to the foot part at the contact frame.
- **Landing dust**: same but a ring, burst 30, bigger.
- **Steam**: `wisp` rising fast, white, opacity low, `dissolve` 0.7.
- **Poison gas**: `smoke` green ramp, `turbulence` 2, slow `gravity` 0.3 (heavy gas sinks), `add` thin glow layer over an `alpha` body.

## Water
- **Splash**: `particles` `droplet` burst 40, cone up spread 35, speed [5, 10], `gravity` 20, `stretch` 1.5, `alpha` blue-white + `shockwave` thin ring on the water + `mesh` `crown` radius 1.5 height 1.5 keyed scale up then `dissolve`.
- **Rain (loop)**: `droplet` rate 400 from a `box` above, speed down 25, `stretch` 3, small, `alpha` low opacity; `follow` death `ring` sprite splashes on the ground.

## Electricity and energy
- **Lightning strike**: `lightning` from high above to the ground, `branches` 3, `jitter` 0.6, 0.15 s twice (two layers 0.05 s apart); `flash` and `light` 5; `decal` `scorch`; sparks bouncing.
- **Charge-up**: `particles` `soft` from a `sphere` radius 3 moving inward (negative speed), rate rising; a `mesh` `sphere` with `energy` pattern growing via keys; ends with a burst.
- **Laser**: `beam` thickness 0.3 with a white core layer and a wider coloured layer at lower intensity; `flash` at the origin; sparks at the end point.

## Ice
- **Ice burst**: `mesh` `custom` or several `spike` shells keyed up from the ground in 0.12 s with `bounceOut`, `cells` pattern, ice ramp, `fresnel` 2; `particles` `shard` burst with `gravity`, `bounce`; cold `wisp` mist low on the ground; `decal` `ring` frost.

## Magic
- **Heal**: rising `particles` `star` and `soft` around the target (`ring` radius 1.5, `gravity` -3), green or gold ramp; a `trail` `helix` (radius 1.5, turns 2, height 5, count 2) rising; `light` soft.
- **Shield (loop)**: `mesh` `dome` or `sphere`, `cells` pattern, `fresnel` 2.5, slow `scroll`, low opacity 0.4; a `ring` shell at the base; on break, a second effect with `dissolve` to 1 and `shard` particles.
- **Portal (loop)**: `mesh` `disc` with `swirl` pattern spinning (`spin` [0, 0, 90]) and a `ring` rim with `energy` pattern; `particles` `soft` sucked inward; `light`.
- **Dark curse**: `alpha` black `smoke` core with `dissolve`, purple `add` wisps around it, a `rune` decal under the target.
- **Tornado (loop)**: `mesh` `tornado` radius 4 height 12 twist 2, `streaks` pattern, `scroll` [1.2, 0.6], `softEnds` 0.25, `fresnel` 1.5, `alpha` grey or `add` coloured; `dust` at the base in a ring; debris particles orbiting with `turbulence`.

## Projectiles
- **Magic bolt**: a `soft` core with high intensity, a `trail` behind it, and `particles` with `follow` mode `trail` on the core for sparkles. For a moving projectile in Roblox, keep it to particle layers.
- **Arrow trail**: thin `trail` along a `path`, `tail` 0.3, white with low opacity.

## Pickups and rewards
- **Coin pickup**: `flash` small and gold, `star` burst 12 spiralling up (`turbulence` 2, `gravity` -4), a `ring` sprite expanding, 0.6 s.
- **Level up**: a `mesh` `tube` of light rising around the character (keys scale Y 0 to 1, `streaks` scroll up), `star` burst, `shockwave` gold on the ground, `light` 3; 1.5 s.
- **Rarity glow (loop)**: `mesh` `tube` short and wide, `rings` pattern scrolling up, `softEnds` 0.4, colour by rarity; a few `soft` motes rising.

## Weather and ambience
- **Snow (loop)**: `soft` sprites from a large `box`, speed down slow, `turbulence` 0.8, size variation, `alpha` white.
- **Fireflies (loop)**: few `soft` particles, long life, `turbulence` 1, opacity curve that pulses.
- **Falling leaves**: `square` sprite small with `spin`, `turbulence` 1.5, slow gravity, `alpha` autumn ramp.

## Timing on animations
- Weapon trails start one frame before the fastest part of the swing and end at its follow-through.
- Impact effects land exactly on the contact frame; the flash is at the contact, the dust two frames later.
- Footstep dust on every foot contact, smaller on the light steps.
- A cast effect: charge during the anticipation pose, release on the key pose, residue during the recovery.
Use `render_effect(animation: clip)` to check, and give the impact its sound at the same time.
