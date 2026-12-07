---
name: creatorz-sfx-library
description: How real game sounds are built, source by source - weapons, impacts by material, footsteps by surface, breaking and debris, doors and mechanisms, liquids, fire, creatures, movement and whooshes, magic, UI, pickups, engines and ambience - with the physical layers and numbers to start from in Soundz. Use with creatorz-soundz.
---

# How game sounds are built

Nothing here is a preset. Each entry says what physically happens and which Soundz layers model it, with numbers to start from. Adapt every number to the object, size and place in the brief, then judge with `render_sound`.

Notation: `modal(steel, bar, 700 Hz, contact 0.2)` means a `modal` layer with `material: "steel"`, `shape: "bar"`, `freq: 700`, `contact: 0.2`.

## Melee
**Sword hits sword.** Two steel bars ringing at different pitches, a bright contact, a short grind.
- `modal(steel, bar, 650 Hz, contact 0.15)` and `modal(steel, bar, 910 Hz, contact 0.15)` with `start` 0.002 on the second, `ringTime` 0.6 (hands damp the blades).
- `click` 3 ms high-passed at 3 kHz for the contact.
- `friction(steel, bar, 1200 Hz)` with `rate` 900 falling to 300 over 0.15 s, `scrape` 0.6, gain 0.3.
- Reverb by the place.

**Sword hits flesh or armor padding.** No ring: `modal(flesh, lump, 120 Hz, contact 4)` as a thud, a `noise` (pink) burst band-passed at 800-2000 Hz for the cut, 60-120 ms. Optional wet layer: `bubbles` with radius [0.3, 1.5], 80 ms.

**Sword hits shield.** Wooden shield: `modal(wood, plate, 140 Hz, aspect 1.2, contact 0.6)` plus the blade `modal(steel, bar, 700 Hz)` at lower gain. Iron shield: `modal(iron, plate, 180 Hz, contact 0.3)` with a long ring.

**Punch.** `modal(flesh, lump, 90 Hz, contact 5)` + `click` 2 ms low-passed at 3 kHz + a short `noise` slap band-passed at 1-2 kHz, 40 ms. Heavy punch: add `osc` sine 70 to 45 Hz over 0.12 s.

**Swing (whoosh).** Pink `noise` with a `bandpass` whose cutoff rises from 400 to 1800 Hz and falls back, `q` 1.5-3, and a `gain` curve that peaks at the fastest point of the swing. Length = the swing (0.2-0.5 s). A heavy weapon is lower (200 to 900 Hz) and longer. Add a second noise layer an octave up with less gain for the edge.

## Ranged
**Bow.** Release: `string` 120 Hz, `decay` 0.25, `brightness` 0.6, `pluck` 0.1 + a `friction(wood, bar, 300 Hz)` creak before it for the draw. Arrow flight: narrow band-passed noise 2-4 kHz with `pass`.
**Arrow impact in wood.** `modal(wood, plate, 220 Hz, contact 0.4)` + a short `modal(wood, bar, 900 Hz)` for the shaft vibrating, `ringTime` 0.8.
**Gunshot (stylised game).** `click` 1 ms + white `noise` burst 30 ms high-passed at 1 kHz + `osc` sine 160 to 50 Hz over 0.08 s with `drive` 0.4 + a long reverb tail outdoors (size 60, decay 1.5, early 0.3). Mechanism: `modal(steel, box, 1200 Hz, contact 0.2)` 20 ms before.

## Impacts and falls by material
| Material | Layers |
|---|---|
| Metal object dropped | `modal(iron or steel, shape of the object)` with `strikes` for bounces, + `click`; ring 1-4 s |
| Wood | `modal(wood, plate or box)` + a short `noise` band-passed at 600-1200 Hz; dies in 0.2 s |
| Stone, rock | `modal(stone, lump)` + `grains` debris with `freqRange` [800, 5000] |
| Glass | `modal(glass, plate)` very short contact + `grains` shards `freqRange` [3000, 11000], `grainNoise` 0.2, falling rate |
| Ceramic pot | `modal(ceramic, box)` + shards like glass but lower |
| Body fall | `modal(flesh, lump, 70 Hz, contact 6)` + cloth `noise` low-passed at 1.5 kHz + equipment rattling `modal(iron, lump)` small strikes |
| Crate breaking | `modal(wood, box, 110 Hz)` + 2-3 `modal(softwood, bar)` splinters at 400-900 Hz staggered by 10-30 ms + `grains` debris over 0.8 s |

A drop: `strikes` `[[0, 1], [0.12, 0.4], [0.2, 0.15], [0.245, 0.06]]`. Bounce gaps get shorter, forces fall.

## Footsteps by surface
Each step is a heel and a toe 30-80 ms apart (two `strikes`), plus the surface. Make 4 variations.
| Surface | Layers |
|---|---|
| Stone, tile | `modal(stone, plate, 400 Hz, contact 1.2)` heel and toe + a quiet grit `grains` |
| Wood floor | `modal(wood, plate, 160 Hz, contact 1.5)` + a creak `friction(wood)` on some variations |
| Gravel | `grains` `rate` 400 for 0.1 s, `freqRange` [1500, 7000], `grainNoise` 0.7, twice (heel, toe) |
| Grass, leaves | `grains` softer and lower [600, 4000] + pink `noise` crunch band-passed at 2 kHz, 80 ms |
| Snow | `friction(dirt)` `rate` 200, `irregular` 0.8, low-passed at 3 kHz + soft thud |
| Sand, dirt | `modal(dirt, lump, 90 Hz, contact 5)` + `grains` fine and quiet |
| Metal grate | `modal(steel, plate, 300 Hz, contact 0.8)` + rattle `strikes` |
| Water, puddle | `bubbles` `bubbleRadius` [1, 6], `rate` 400 falling over 0.25 s + noise splash |

Heavy creature: lower `freq`, longer `contact` (8-15 ms), sub `osc` 40-60 Hz thump, and debris.

## Doors and mechanisms
- **Wooden door creak**: `friction(wood, plate, 250 Hz)`, `rate` wandering 30-90, `irregular` 0.5, `pressure` swelling with the motion, 1-2 s. Close: `modal(wood, plate, 90 Hz, contact 2)` + latch `modal(iron, bar, 1400 Hz, contact 0.2)`.
- **Iron gate**: `friction(iron, bar, 400 Hz)` with low `irregular` (tonal squeal), slam `modal(iron, plate, 120 Hz)` long ring + chain `grains`.
- **Lever, switch**: two `modal(iron, bar)` clicks 40-80 ms apart.
- **Chest open**: hinge `friction` short + lid `modal(wood, box)` + coins `grains` `freqRange` [3000, 9000] `grainNoise` 0.1.
- **Gears, ratchet**: `modal(steel, lump, 1800 Hz)` with `strikes` at a regular rate, slightly jittered.

## Liquids
- **Splash**: `noise` burst high-passed at 1 kHz, 40 ms + `bubbles` `rate` 500 falling to 0 over 0.5 s, `bubbleRadius` [0.5, 6].
- **Drip**: one bubble: `bubbles` `rate` very short burst, radius [2, 3], `rise` 0.08 + `reverb` cave.
- **Potion drink**: `bubbles` slow `rate` 20, radius [3, 8] + throat `voice` swallow (`freq` 120, `vowels` "u", 0.15 s).
- **River**: `bubbles` `rate` 300 steady + brown `noise` low-passed at 700 Hz, `width` 1.

## Fire and explosions
- **Torch**: brown `noise` low-passed at 600 Hz with irregular `tremolo` + `grains` crackle (see creatorz-soundz).
- **Fireball cast**: pink `noise` whoosh rising 300 to 2500 Hz + crackle + `osc` sine 90 to 50 Hz under it.
- **Explosion**: 1) `click` 2 ms; 2) `osc` sine 120 to 30 Hz over 0.4 s with `drive` 0.5; 3) brown `noise` low-passed at 900 falling to 200 Hz over 2 s; 4) `grains` debris falling over 1.5 s from 0.1 s; 5) outdoors reverb with `early`. Far explosion: `distance` 300 and longer predelay.

## Creatures
- **Small creature chirp**: `voice` `freq` 600-1200 rising, `tract` 1.6, `vowels` i to a, 0.12 s.
- **Wolf growl**: `voice` `freq` 70-90 with slow wobble, `tract` 0.8, `rough` 0.6, `vowels` "uh", 1-2 s, `breath` 0.15.
- **Dragon roar**: two `voice` layers: `freq` 55 to 75 to 45 Hz, `tract` 0.45, `rough` 0.7, and `freq` 110, `tract` 0.6, `rough` 0.4; `vowels` a to o to u; brown `noise` breath; `distance` 15; hall or outdoor reverb.
- **Zombie moan**: `voice` `freq` 90-110 with `jitter` 0.05, `shimmer` 0.2, `vowels` o to u, `breath` 0.2.
- **Slime**: `bubbles` big radius + `friction(flesh)` squelch `rate` 40, `irregular` 0.8.

## Magic and energy
These are not physical: use `fm`, `osc` and `noise`, but borrow physical ideas for weight.
- **Spell charge**: `fm` with `fmIndex` rising, `freq` rising slowly, `vibrato` speeding up, a `reverse` noise swell, 0.8-1.5 s.
- **Ice**: `modal(glass, lump, 2500 Hz)` shards in `strikes` + `grains` high and bright + a cold airy `noise` high-passed.
- **Lightning**: `click` + white `noise` crack 50 ms with `drive` 0.8 `clip` + thunder: brown `noise` low-passed at 400 Hz rolling 2-4 s with irregular `tremolo` and `distance`.
- **Heal**: `fm` bell-like (`fmRatio` 3.5, `fmIndex` falling) arpeggio rising, long reverb.
- **Teleport**: `noise` through `comb` with `time` sweeping + `osc` rising, `reverse` tail.

## UI
Short (30-150 ms), dry or with a tiny room, centered, peaks around -6 dB.
- **Click**: `modal(plastic, plate, 1800 Hz, contact 0.3)` very short + `click`.
- **Hover**: `osc` sine 1200 Hz, 40 ms, soft attack.
- **Confirm**: two `fm` notes a fifth apart, 60 ms each.
- **Error**: two `osc` square notes falling a minor second, low-passed at 2 kHz.
- **Coin pickup**: `modal(gold, lump, 2200 Hz, contact 0.2)` + a second strike 70 ms later a fourth higher.
- **Level up**: rising `fm` arpeggio over 0.6 s with reverb.

## Movement and machines
- **Cloth, armor movement**: pink `noise` low-passed at 2 kHz with a `gain` curve following the motion + small `modal(iron, lump)` rattle `strikes` for armor.
- **Engine**: `osc` saw at the firing rate (30-80 Hz) with `drive` + pink `noise` band-passed, irregular `tremolo` for misfires. Use `pass` for a drive-by.
- **Wings flap**: `noise` band-passed 300-900 Hz in pulses (`tremolo` at the wing rate, `irregular` 0.2) + low thump on each down-stroke.

## Ambience loops
Long (4-10 s), quiet, no attention-grabbing event in the first second, start and end at similar levels so they loop.
- **Wind**: pink `noise` with `bandpass` cutoff wandering 300-1200 Hz, `q` curve, slow `gain` curve, `width` 1.
- **Cave**: drips (single bubbles) at random times with long reverb + brown noise bed.
- **Forest**: wind bed + small `voice` chirps (birds) far away + leaves `grains` gusts.

## Variations
A sound heard more than once needs 2-4 takes: same design, another `seed`, `freq` changed by 3-8%, `contact` and gains changed slightly. Name them "Footstep stone 1", "Footstep stone 2".
