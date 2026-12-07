---
name: creatorz-av-sync
description: Place sounds and effects on animation clips with attach_sound and attach_effect - which frame each event belongs on, sync tables for walks, attacks, jumps and spells, sound and effect leading rules, and how to keep repeated events from sounding identical. Use whenever an animation gets sound or effects.
---

# Sound and effects on animation

An action reads when its picture, sound and effect land together. Attach events with `attach_sound` and `attach_effect`. They play with the clip in the viewport, and effects show up while scrubbing. Check the times against the keys with `get_animation`, and look at the result with `render_effect(animation: clip)`: the posed asset with every attached effect, frame by frame, with the list of what plays in each frame.

## Which frame
| Event | Goes on | Not on |
|---|---|---|
| Footstep | The contact key, when the heel touches | Passing |
| Sword whoosh | Start of the strike, end of the wind-up | Contact |
| Sword impact | The contact key exactly | Later |
| Slash effect | Start of the strike | After it |
| Jump | Takeoff key | Crouch |
| Land | Land key, dust and thud together | Later |
| Charge | Start of the anticipation, ending at release | |
| Cast release | The release key, sound first | |
| Body fall | Each contact on the ground | |

## Lead time
A whoosh starts about 0.03 to 0.05 s before the fastest part of the motion, so it peaks with it. A sound with a slow attack, such as a swell, has to start earlier, by the length of the attack. Check its loudest moment in `render_sound` (`loudest at`) and subtract it from the frame it should peak on:

`event time = frame time - loudest at`

Impacts have instant attacks: exact frame.

## Sync tables
With the motion library's timing:

**Walk (1.0 s).** `Footstep 1` at 0, `Footstep 2` at 0.5. Dust at `scale: 0.3` on RightFoot at 0, LeftFoot at 0.5, only on soft ground.

**Run (0.6 s).** Footsteps at 0 and 0.3, lighter (`volume: 0.7`), `pitch: 1.05`.

**Jump (1.1 s).** `Jump` at 0.28. Dust on the root at 0.28. `Land` at 0.84, with dust at `scale: 0.7`.

**Sword slash (0.8 s).** `Sword swing` at 0.24. `Slash` effect on RightHand at 0.26. `Sword hit` at 0.36. Sparks at 0.36 at the blade's tip (use `offset`).

**Punch (0.55 s).** Whoosh at 0.13. Hit at 0.22, with hit spark on RightHand.

**Overhead slam (1.4 s).** Low swell at 0.3. `Impact heavy` at 0.72. `Ground slam` on the root at 0.72.

**Cast (1.2 s).** Charge sound at 0.05. Gather particles on RightHand from 0.1. Release sound and `Magic cast` at 0.6.

**Death (1.6 s).** Grunt or hit at 0.12. Body fall at 1.1, smaller at 1.25.

## Attachment
- `part`: the effect follows this part. A trail goes on the hand, dust on the foot, an aura on the root.
- `offset`: units from the part's pivot, to reach the tip of a blade.
- `scale`: size. Effects scale in all their measurements.
- Sounds: `volume` and `pitch`.

## Variation
The ear catches identical repeats at once. For cycles:
- Use 2 to 4 sound takes rather than one.
- Vary `pitch` by 0.03 to 0.06 between events, and `volume` by 0.1.
- Keep the left and right steps slightly different.

## Mix
Only one thing is loud at once. If the slash, the impact and a shout all hit one frame, lower the less important ones with `volume`. Sounds that repeat, like footsteps, sit at about half the volume of the action.

## Timing changes
`retime_animation` scales events along with keys. `shift_keys` does not move events.

## On Roblox
Events become keyframe markers named after the sound or effect. A game script plays them from `AnimationTrack:GetMarkerReachedSignal(name)`. See creatorz-roblox-studio.
