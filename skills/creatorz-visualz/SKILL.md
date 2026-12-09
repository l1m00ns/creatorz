---
name: creatorz-visualz
description: Design game VFX in Visualz - the three beats of an effect, GPU particles with procedural fire, smoke and debris sprites, animated 3D shells with scrolling patterns and dissolve, ribbons, ground decals, one-shot elements and lights, every field, judging render_effect frames and numbers, placing effects on an Animatorz clip, and what survives the trip to Roblox. Read this first in every Visualz run.
---

# Visualz

Presets are starting points, never the final answer. `effect_preset` gives you a professionally timed slash, impact, explosion, heal, portal, fire, rain, aura, muzzle or shockwave; then you change the accent, scale it to the asset, add or remove a beat and judge it frame by frame with `render_effect`. You can also design each effect from layers when nothing fits. An effect is `{name, duration, loop, layers, seed}`; each layer is one component with its own `start`.

## Presets
Use `effect_preset(preset, color, scale)` as a blockout when the request matches one. Do not ship it unchanged: customise the colour, check the size against the asset, and add the detail the moment needs. Presets are tuned for a 3-6 unit character; `scale` 1.5-2.5 for a boss, 0.4-0.7 for a small prop.

## The three beats
Every good effect, from a sword hit to a meteor, has:
1. **Read** (0-0.08 s): a small, very bright, very fast element that tells the eye where and when. A `flash`, a burst of `spark` particles, a `light`.
2. **Main shape** (0.05-0.5 s): what the effect is. Fire, a shockwave, a slash, a tornado. It must change shape over time, not just scale and fade.
3. **Dissipation** (0.3-3 s): slow smoke, embers, dust, a scorch mark that stays. This is what makes it feel physical.

Contrast is what reads: fast against slow, big against small, a hot white core against coloured edges, sharp sprites against soft volumes. An effect where everything moves at the same speed and has the same size looks cheap.

## Choosing layers
| Job | Layer |
|---|---|
| Sparks, embers, magic dust, debris, rain, snow | `particles` with a point sprite (`spark`, `ember`, `star`, `shard`, `rock`, `droplet`) |
| Fire, smoke, dust clouds, steam, poison gas | `particles` with a volume sprite (`fire`, `smoke`, `dust`, `wisp`, `plasma`) |
| Tornado, aura, dome shield, energy pillar, 3D slash, portal, crown of spikes | `mesh` shell with a scrolling `pattern` |
| Spiral, swipe, comet tail, magic ribbon around a character | `trail` |
| Scorch, crack, splat, rune circle that stays on the ground | `decal` |
| Ground ring expanding from an impact | `shockwave` |
| Flat arc of a sword | `slash` (or a `mesh` shell for a 3D one) |
| Laser, ray | `beam` |
| Electric arc | `lightning` |
| The instant bright read | `flash` |
| Light thrown on the surroundings | `light` |

## Particles
Particles are simulated on the GPU, so hundreds or thousands are fine. Keep the total under about 4000 per effect for games.

### Emission
- `burst`: count released at `start`. `rate` per second while emitting for `emit` seconds.
- `life` `[min, max]` seconds. Spread it: [0.4, 1.2] looks natural, [1, 1] looks mechanical.
- `shape`: `point`, `sphere`, `ring`, `disc`, `box`, `cone`, with `radius`. Without `direction`, sphere, ring and disc blow outward.
- `speed` `[min, max]`, `direction`, `spread` (cone half-angle, 180 all around).

### Motion
- `gravity` (positive falls, negative rises: smoke -1 to -3, fire -4 to -8, debris 15-30).
- `drag` 1-4 makes a burst stop short, which reads as weight and air. Almost every explosion needs drag. Drag is air resistance: it slows gravity too, so a particle settles at a terminal speed of `gravity / drag`. Smoke with gravity -4 and drag 1.5 rises steadily at about 2.7 units per second; debris with no drag falls like a stone.
- `turbulence` curls the motion: 1-3 for smoke and magic, 0 for debris.
- `bounce` (0-1) on the ground at y = 0, with `friction`: rocks and sparks that hit the floor. `groundFade` hides the cut where volumes meet the ground.
- `follow: {layer, mode}` spawns from another particle layer: `trail` leaves smoke behind flying debris or embers; `death` puts sparks or a puff where each parent particle dies.

### Look
- `sprite`: soft, spark, ember, smoke, fire, dust, wisp, star, ring, flare, square, shard, rock, droplet, bubble, lightning, plasma. Volume sprites (fire, smoke, dust, wisp, plasma) are procedural and billow with domain-warped noise; each particle is different.
- `size` (curve, units) and `sizeVar` (0-1). Smoke grows (`[[0, 1], [1, 4]]`), sparks shrink, fire swells then shrinks.
- `color` ramp `[[t, "#hex"], ...]` and `opacity` curve. With `colorBy: "density"` the ramp maps to thickness instead of age: t 0 is the dense core, t 1 the thin edges. Fire uses density by default: `[[0, "#fff4d6"], [0.25, "#ffb347"], [0.6, "#e2541c"], [1, "#4a1608"]]`.
- `blend`: `add` for light (fire, magic, sparks, energy), `alpha` for matter (smoke, dust, rocks, blood, water). Fire sprites are additive but thick fire also hides what is behind it, so overlapping flames settle on the colour ramp; above `intensity` 1.6 or with very many overlapping big flames they still burn to white.
- `intensity` above 1 blooms. Cores 2-4, bodies 1-1.5, smoke 1.
- `stretch` along the velocity: 1-2 for sparks, 3 for rain and speed lines.
- `spin` `[min, max]` degrees per second, for debris and smoke.
- `dissolve` 0-1 eats the sprite with noise as it ages: smoke that frays instead of fading.
- `lit` 0-1 lights volumes from above: smoke and dust gain form and stop looking flat.

## Mesh shells
A 3D shape with a surface shader: an animated `pattern` that scrolls, erodes with `dissolve` and glows at its silhouette with `fresnel`.
- `shape`: `ring`, `disc`, `tube`, `cone`, `spike`, `dome`, `sphere`, `tornado` (narrow at the bottom, twisted), `crown` (flared tube), `lathe` (your own `profile` curve of radius over height), `custom` (`shapes` with the same fields as `add_shapes`).
- `radius`, `height`, `twist` (turns from bottom to top), `segments`.
- `pattern`: `solid`, `noise`, `streaks` (wind, speed), `flame`, `energy`, `cells` (shields, scales), `rings`, `swirl`. `tile` `[around, along]` repeats, `scroll` `[around, along]` per second: a tornado scrolls around fast and up slowly, a portal swirls.
- `dissolve`: a curve of erosion over the layer, 0 whole, 1 gone, with `edge` (0.02-0.2) the width of the hot rim. A shield that burns away: `[[0, 0], [0.7, 0], [1, 1]]`.
- `fresnel` 1-4 glows where the surface turns away (shields, auras); negative glows at the center.
- `softEnds` 0-0.5 fades the open ends; `wobble` pushes vertices with noise.
- `keys`: keyframes like Animatorz (`time` in seconds from the layer start, `position`, `rotation`, `scale`, `easing`). Use them to grow a dome, rise a pillar, swing a 3D slash, spin a portal open. `spin` adds a constant rotation in degrees per second.
- `color` ramp over the layer, `opacity` curve (default fades out), `intensity`, `blend`.

## Trails
A ribbon whose head runs along a path and whose tail fades.
- Path: `path` (control points, smoothed), `helix` `{radius, turns, height}`, or `arc` `{radius, angle, rotation}`.
- `count` copies turned around Y (3 spirals around a character), `tail` the share of the path visible at once (0.2 short comet, 0.8 long ribbon), `width` curve along the ribbon (0 is the head), `easing` of the head, `facing` camera or flat.
- Surface fields as for shells: `pattern`, `scroll`, `dissolve`, `softEnds`.

## Decals
`mark`: scorch, crack, splat, rune, ring, with `radius`, `rotation` (degrees), `color`, `opacity` curve. They lie on the ground and stay after the effect: an explosion leaves a scorch for 2-4 s, a rune circle fades in under a spell. Use `alpha` blend for scorches and splats, `add` for glowing runes.

## One-shot elements
- `shockwave`: a ring on the ground; `radius` curve, `thickness` 0-1, `edge` breaks it with noise.
- `slash`: a flat arc; `radius`, `arc` (degrees), `thickness`, `rotation`.
- `beam`: from the origin to `to`, `thickness` in units.
- `lightning`: to `to`, with `jitter` and `branches`.
- `flash`: a soft burst of light; `radius` curve. Keep it short (0.05-0.15 s).
- `light`: lights the scene around; `intensity`, `color`, `length`.

## Units and scale
1 unit = 1 grid square of the asset. A 32-unit character is about 8 studs tall in Roblox (0.25 studs per unit). Size effects against what they belong to: a sword slash about the length of the sword arm, a footstep dust puff about the size of the foot, an explosion several times the character.

## Common failures (fix these first)
- **Everything at once**: a flash, fire, smoke and debris all start at 0. Delay the smoke, stretch the embers.
- **Uniform blob**: all particles same size and speed. Spread `life`, `size` and `speed`; make the core bright and small.
- **White square**: additive intensity too high. Lower it, darken the outer ramp, add an alpha layer behind.
- **No weight**: no drag, no gravity, no bounce. Debris falls fast and stops; smoke rises and curls.
- **Flat read on a bright map**: additive light disappears on sky/grass. Add dark alpha smoke behind the core.
- **Static picture**: only scale/fade. Add a second motion: turbulence, a shell twist, a decal that stays.

## Judging render_effect
`render_effect` renders frames across the life of the effect with bloom, and gives per frame: coverage (% of the frame), how much of it is burned to flat white, the brightest pixel, and the extent.
- **First frame**: something bright and compact must be visible at once. Coverage near 0 at the first frame means a late read.
- **Flat white**: above about a third of the covered area burned to white, the colours are lost. Lower `intensity`, use a darker end of the ramp, or fewer overlapping additive particles.
- **Shape over time**: the extent should change shape, not just grow. If every frame is the same picture scaled, add a second motion (drag, turbulence, a dissolve, a shell that twists).
- **Ending**: the last frames should be sparse, soft, slow. If the effect cuts from busy to nothing, add a dissipation layer.
- **Backgrounds**: check `background: "sky"` or `"grass"` too. Additive light vanishes on bright skies: add an `alpha` smoke or dark core layer behind it so the effect still reads.
- `view: "top"` for rings, shockwaves and decals; `view: "front"` for beams and slashes facing the camera.

## Effects on animations (Animatorz)
Effects that belong to a motion are placed on its clip:
1. Find the frame: the contact of a foot, the fastest point of a swing, the impact of a slam. Look at the pose with `render_views(animation, time)`. If the clip does not exist yet, make it with `set_pose` (see creatorz-animatorz).
2. `attach_effect(animation, effect, time, part, offset, scale)`: the effect follows the part's pivot plus `offset`. A sword trail on the sword part with the offset at the blade's middle, dust on the foot part at the sole.
3. `render_effect(animation: clip)` shows the posed asset with every attached effect across the window where they play. Check timing (does the slash appear on the swing, not after it), placement and scale.
4. Give it its sound on the same frame with `attach_sound` (see creatorz-soundz).

## To Roblox
`send_to_studio(what: "effect")` turns the effect into a Part with Attachments and a `Play` module: `require(effect.Play)()` fires it.
- Particle layers become ParticleEmitters. Their sprite is baked from the same shader, animated volumes as a 4x4 flipbook; textures are uploaded with the user's account. Size, colour, transparency, speed, drag, spread and rotation are converted; `follow`, `bounce` and density colouring are approximated.
- Shells, trails, decals, slashes, beams, lightning, shockwaves and flashes are baked as 8x8 flipbooks played once by a single particle, so the look survives, but they become camera-facing (flat ones lie on the ground).
- Lights become PointLights that the Play module flashes.
Keep this in mind when the target is Roblox: prefer particle layers for parts that must move in 3D around the player.
