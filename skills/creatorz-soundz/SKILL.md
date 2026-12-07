---
name: creatorz-soundz
description: Design realistic sound effects from physics in Soundz - modal synthesis of struck objects by material and shape, friction, grains, bubbles, voice and string models, the space and master chain, every field, and how to read the render_sound picture and numbers. Read this first in every Soundz run, and before making any sound elsewhere.
---

# Soundz

There is no sample library and no preset. Every sound is designed from what physically happens, then checked against its render. You cannot hear, so `render_sound` is your ears: a waveform, a level lane, a spectrogram and measurements.

## Work in this order
1. **Describe the event physically.** What object, what material, how big, how it is excited (struck, dropped, scraped, rolled, broken, blown, voiced), how hard, where (outdoor, small room, hall, cave) and how far from the listener.
2. **Split it into sources.** A sword hitting a shield is: the blade ringing (steel bar), the shield body (wood plate or iron plate), the contact crack, maybe debris. Each source is a layer.
3. **Pick the model for each source** (table below), set its timing with `start` and `length`.
4. **Place it** with `reverb`, `distance`, `pass`, then the master `eq` and `compress`.
5. **Render and compare** with what the real event would measure. Fix, render again. Two or three passes is normal.

## Which layer models what
| Source | Layer | Main fields |
|---|---|---|
| Anything struck that rings or thuds: metal, glass, wood, stone, bone, plastic, a crate, a bell | `modal` | `material`, `shape`, `freq` (lowest mode, sets size), `contact`, `strikes` |
| Rubbing, creaking, scraping, grinding: doors, ropes, a blade drawn, stone sliding | `friction` | `material`, `shape`, `freq`, `rate` (stick-slip events per second), `pressure`, `irregular`, `scrape` |
| Many tiny events: gravel, debris, sand, crackling fire, rain, sparks, glass shards, coins | `grains` | `rate`, `freqRange`, `grainDecay`, `grainGain`, `grainNoise` |
| Liquid: water, splashes, pouring, potions, lava blobs | `bubbles` | `rate`, `bubbleRadius` (mm), `rise` |
| Throats: grunts, growls, roars, screams, breaths with tone | `voice` | `freq` (fundamental), `tract`, `vowels`, `rough`, `breath`, `jitter`, `shimmer` |
| Plucked strings, cables, bowstrings, springs | `string` | `freq`, `decay`, `brightness`, `pluck` |
| Air, wind, whooshes, hiss, rumble, fire roar, steam | `noise` + `filters` | `noise` color, `filters` with moving cutoff, `gain` curve |
| A contact transient on its own | `click` | `length` 1-10 ms, `filters` |
| Tones that are not physical: magic, UI, sci-fi, alarms | `osc`, `fm` | `wave`, `freq` curve, `fmRatio`, `fmIndex`, `voices`, `spread` |

Physical layers give realism for free: the decay of each mode, the inharmonic spectrum and the contact hardness come from the material table. Only use `osc` for a struck object when the brief asks for something stylised.

## Modal: struck objects
A struck object is a set of resonant modes. Each mode rings at its frequency and dies at a rate set by the material: an internal loss that grows with frequency, plus a base damping. So in metal the high modes last almost as long as the low ones, while in wood they die almost at once.

### Materials
| `material` | Character | Typical `freq` of the lowest mode for a hand-sized object |
|---|---|---|
| `steel` | Very long ring, bright, almost no damping | 400-1200 Hz (a blade 600-900, a big plate 120-300) |
| `iron` | Long, a little duller than steel | 250-800 Hz |
| `aluminum` | Long, light, thinner sound | 500-1400 Hz |
| `brass` | Long and warm | 300-900 Hz |
| `gold` | Soft metal, shorter ring | 300-800 Hz |
| `glass` | Clear, high, fast high-mode decay, very hard contact | 900-3000 Hz |
| `ceramic` | Short clear ring, hard | 700-2000 Hz |
| `ice` | Like glass but shorter and softer | 800-2500 Hz |
| `stone` | Dry, short, crunchy | 300-1500 Hz |
| `concrete` | Very dry, dull | 150-600 Hz |
| `wood` | Warm knock, dies in 0.1-0.3 s | 150-600 Hz |
| `softwood` | Duller, softer knock | 120-450 Hz |
| `bone` | Short, hollow click | 400-1500 Hz |
| `plastic` | Short, cheap, hollow | 300-1200 Hz |
| `leather`, `rubber` | Thud, no ring | 80-300 Hz |
| `dirt` | A thump, no pitch | 50-200 Hz |
| `flesh` | A dull slap | 60-250 Hz |

### Size sets `freq`
The lowest mode falls as the object grows. Halve the size and the frequency roughly doubles. Rough guide for the lowest mode:

| Size | Metal | Wood | Stone |
|---|---|---|---|
| Coin, key, pebble | 2-6 kHz | 1.5-3 kHz | 1.5-4 kHz |
| Cup, knife, small branch | 800-2000 Hz | 400-900 Hz | 600-1500 Hz |
| Sword, plank, brick | 300-900 Hz | 150-400 Hz | 300-800 Hz |
| Shield, door, crate, boulder | 90-300 Hz | 70-180 Hz | 80-250 Hz |
| Car body, gate, huge rock | 40-120 Hz | 40-90 Hz | 40-100 Hz |

### Shape sets the mode pattern
| `shape` | What it is | Spectrum |
|---|---|---|
| `lump` | An irregular solid: rocks, debris, a chunk of anything | Dense, irregular modes |
| `bar` | A blade, a rod, a plank, a bone | Free bar ratios 1, 2.76, 5.40, 8.93: very metallic on steel |
| `plate` | A shield, a sheet, a tabletop, a lid | Plate modes, `aspect` = width / length (1-3) |
| `box` | A hollow object: crate, chest, barrel, locker | Cavity modes, `aspect` for proportions |
| `tube` | A pipe, a tube, a hollow rod | Near-harmonic |
| `string` | A wire, a cable under tension | Harmonic, slightly stretched |
| `membrane` | A drum skin, a tarp, a tent | Drum ratios 1, 1.59, 2.14, 2.30 |
| `bell` | A bell, a gong, a bowl | Bell partials with a hum note under the strike note |

### How it is hit
- `contact` (ms) is how long the hit lasts: 0.1-0.3 for metal on metal or glass, 0.5-1 for wood, 2-6 for a fist, a foot or a padded object. A long contact cannot excite the high modes, so the sound gets darker: this is the difference between a hammer and a hand.
- `strikes`: `[[0, 1], [0.045, 0.35], [0.11, 0.12]]` is a drop with two bounces. Bounce gaps shrink and forces fall by a factor of 2-4 each time. A rattle is 5-10 tiny strikes.
- `brightness` overrides how fast modes weaken as they rise: 0.3 is a sharp ting, 1.5 a muffled clunk.
- `ringTime` multiplies every decay: 0.3 for something held or damped by a hand, 2 for a free-hanging object.
- `lossScale`, `dampScale` change the material itself: a cracked bell has `dampScale` 3.
- `modeCount` (default 24) and `jitter` (mode detune, default 0.012). Raise `jitter` to 0.03-0.06 for broken, dented or irregular objects.
- `modes`: exact `{freq, decay, gain}` list when you need a specific spectrum. It replaces material, shape and size.
- `spread` spreads modes in stereo.

## Friction: scrapes and creaks
The friction model fires stick-slip pulses at `rate` per second through the same modes as a struck object. That is how a door creak, a chair on a floor and a sword unsheathing are produced in the real world.
- **Creak** (door, wooden ship, rope): `material: "wood"`, `rate` 20-120 with a curve that wanders, `irregular` 0.3-0.6, `pressure` swelling and fading, `freq` 200-600.
- **Metal screech**: `material: "steel"`, `shape: "plate"`, `rate` 300-1500, `irregular` 0.05-0.15. Low irregularity makes it tonal and painful.
- **Blade drawn**: `material: "steel"`, `shape: "bar"`, `rate` 800-3000 rising, `scrape` 0.5-1 for the grit, length 0.4-0.8 s.
- **Stone grinding**: `material: "stone"`, `rate` 80-300, `irregular` 0.6-0.9, `scrape` 1.
- `pressure` is a curve of force over the layer: shape the motion with it.

## Grains: many small events
- `rate` events per second (a curve), `freqRange` the band they ring in, `grainDecay` `[min, max]` seconds each, `grainGain` `[min, max]`, `grainNoise` 0 pings, 1 noise bursts.
- Gravel step: `rate` 200-600 for 0.12 s, `freqRange` [1500, 7000], `grainDecay` [0.001, 0.006], `grainNoise` 0.7.
- Debris after a break: `rate` falling from 300 to 5 over 1-1.5 s, `freqRange` set by the material, `grainNoise` 0.3.
- Fire crackle: `rate` 6-25 with random spikes, `freqRange` [1500, 9000], `grainDecay` [0.0005, 0.003], `grainNoise` 0.9, under a brown `noise` roar low-passed at 500-900 Hz.
- Rain on stone: `rate` 400-2000 steady, `grainNoise` 0.8.
- Sparks: `rate` 40-200 short burst, `freqRange` [4000, 12000], `grainNoise` 0.2, very short decay.

## Bubbles: liquid
Each bubble rings at f = 3.26 / radius(m), so a 1 mm bubble sings at 3.3 kHz and a 5 mm one at 650 Hz, with a pitch that rises as it nears the surface (`rise`, 0.02-0.1).
- Small splash: `rate` 300 falling to 0 over 0.4 s, `bubbleRadius` [0.5, 4], plus a short high-passed `noise` burst for the impact.
- Big splash: add bigger bubbles [3, 12] and a low `noise` thump, then a longer bubble tail.
- Pouring: steady `rate` 60-150, `bubbleRadius` [1, 6].
- Lava: few big bubbles [6, 15], `rate` 2-6, with a low rumble.

## Voice: creatures
A glottal pulse with natural irregularity through five formants.
- `freq` is the fundamental: an adult 90-220 Hz, a big monster 40-80 Hz, a small creature 300-900 Hz. Give it a curve: a roar rises then falls.
- `tract`: vocal tract size. 1 is an adult, 0.5-0.7 a big beast, 0.35-0.45 a giant, 1.4-1.8 a small creature.
- `vowels`: `[[0, "a"], [0.6, "o"], [1, "u"]]` moves the mouth over the layer. Vowels: a, e, i, o, u, ae, uh, er.
- `rough` (curve, 0-1): growl and strain. 0.3-0.6 for a roar, up to 0.9 for a monster.
- `breath` (curve): air noise in the voice. 0.05 clear, 0.3 a whisper or a hiss.
- `jitter` 0.01-0.05 and `shimmer` 0.05-0.2: higher sounds older, sicker, larger.
- Layer two voices an octave apart with different tracts for a dragon. Add a `noise` breath layer, a `distance` and a big `reverb`.

## String
Plucked string by Karplus-Strong: `freq`, `decay` (seconds to fade), `brightness` 0-1 (0.2 dark, 0.8 bright), `pluck` 0.02-0.98 (where it is plucked: near 0 is thin and twangy). Bowstring release: `freq` 90-160, `decay` 0.2, `brightness` 0.6.

## Fields on every layer
| Field | Use |
|---|---|
| `start`, `length` | Seconds. Stagger layers: the crack at 0, the body at 0.003, debris at 0.02. |
| `gain` | Level, or a curve over the layer. Most layers sit between 0.2 and 1. |
| `attack`, `attackShape`, `decay`, `sustain`, `release` | Envelope on top of the model. Physical layers have their own decay: leave `decay` unset unless you want to cut them. |
| `filters` | Chain of `{type, cutoff, q, gain}`. Types: lowpass, highpass, bandpass, notch, peak, lowshelf, highshelf. `cutoff` and `q` can be curves: a whoosh is a bandpass whose cutoff rises then falls. |
| `drive`, `driveMode` | Saturation 0-1: `tanh` warm, `clip` hard, `fold` harsh and metallic. |
| `crush` | `{bits, rate}` for lo-fi and retro. |
| `ring` | Ring modulation `{freq, mix}`: robots, metal, magic. |
| `comb` | `{time, feedback, mix}`: pipes, tunnels, flanged magic. |
| `tremolo`, `vibrato` | Modulation. `tremolo.irregular` makes it organic: wings, engines that miss. |
| `pan`, `widen`, `width`, `spread` | Stereo. Keep the transient and the low end near the center. |
| `reverse` | A reversed layer: swells into a hit, reversed magic. |
| `seed` (sound level) | Another take of the same design. |

## Space and master
- `reverb`: `{mix, decay, size, predelay, damping, early, dry}`. `size` is the room width in meters and sets the early reflections. A small room: size 4, decay 0.5, mix 0.15. A hall: size 25, decay 2.2, mix 0.3. A cave: size 15, decay 3.5, damping 0.2, mix 0.4. Outdoors: no reverb, or size 60, decay 0.8, mix 0.08, early 0.2.
- `distance` in meters: air absorbs the highs and the level drops. 1-3 m close, 10-30 m across a field, 100+ m far thunder. Distance also needs more reverb.
- `pass`: `{speed, closest, at, direction}` for something flying or driving by: real Doppler, level and panning.
- `delay`: an echo `{time, feedback, mix, tone}`, for canyons.
- `lowcut`, `highcut`, `eq` on the whole sound. `compress` `{threshold, ratio, attack, release}` glues layers and lifts tails.
- `width` and `peak` (dBFS, default -1).

## Reading render_sound
The picture has three lanes: waveform, level in dB over time, and a spectrogram (time left to right, frequency up, energy as brightness). The text gives:
- **Peak, RMS, LUFS, crest.** Peak is normalized to -1 dB by default. Crest above 15 dB is a sharp transient. A single dry hit measures around -28 to -20 LUFS. To make it read louder, give it more body (a low thump layer, longer `ringTime`, more `sustain`), or `compress` with a fast attack (0.0003-0.001 s), threshold -20 to -24 dB, ratio 6-8, which gains about 2-4 LU. A slow attack (5 ms or more) does the opposite: it lets the transient through and sharpens the hit. UI sits around -24 to -18.
- **Attack (ms).** Impacts, footsteps and hits under 5 ms. Whooshes and swells 50-400 ms. A hit with a 20 ms attack reads as soft or wrong.
- **Falls 20 dB and 60 dB.** Wood and dirt fall 60 dB in 0.1-0.4 s. Metal in 1-6 s. A sound that stops dead with no tail sounds cut.
- **Energy per band** (sub under 60 Hz, bass to 250, lowmid to 800, mid to 2.5k, high to 6k, presence to 12k, air above). Something heavy needs bass and sub. A small object has almost none.
- **Time each band stays loud.** Metal keeps its high bands; wood and stone lose them first.
- **Partials and inharmonicity.** Harmonic tones are near 0. Metal, bells and stones are above 0.2. Pure noise has no partials.
- **Over time.** Level, brightness (spectral centroid) and noisiness at several moments. Real sounds change: brightness falls as a hit decays, a whoosh brightens at its peak. A brightness that never moves sounds synthetic.
- **Stereo correlation** near 1 is mono, 0.3-0.7 is a natural width, below 0 is a phase problem.
- Warnings: clipping and DC offset. Fix them.

## Realism checklist
- Every impact has a transient under 5 ms and a body that says what material it is.
- Heavier and bigger means lower `freq`, more bass, a longer tail and a longer `contact`.
- Nothing is perfectly regular: use `jitter`, `irregular`, curves on `rate` and `pressure`, and 2-4 variations with other seeds.
- Put it in a space. A dry sound in a cave level is wrong.
- Leave headroom: peak -1 dB, and do not stack many layers at gain 1.
- Name it for what it is: "Iron gate slam", "Footstep gravel 2".
