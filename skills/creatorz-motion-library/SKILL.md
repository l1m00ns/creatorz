---
name: creatorz-motion-library
description: Numeric pose tables for set_pose on R15 humanoids and quadrupeds - idle, walk, run, sprint, jump, land, punch, sword slash, overhead slam, cast, hit reaction, death, wave, dance - with timings, T-pose conversion, and gait phases for four-legged and chain creatures. Use as a starting point, then adapt to the character.
---

# Motion library

Values are degrees and fractions of the character's height H. Multiply position values by H from `analyze_model`. These are starting points for a character of normal weight: scale amplitude and duration to the character.

**Sign reminder.** +X swings a hanging limb forward, and bends a knee the wrong way. A knee bends with negative x on the lower leg. An elbow bends with positive x on the lower arm. +Z raises the right arm outward, -Z raises the left. +Y turns the head to its left. Torso x < 0 leans forward.

## Rest pose conversion
The tables assume arms hanging at the sides. Rotations apply Z first, then Y, then X, so:

| Rest pose | Add to every arm key | Elbow |
|---|---|---|
| Arms at sides | nothing | LowerArm x > 0 |
| T-pose | RightUpperArm z -78, LeftUpperArm z +78 | RightLowerArm y > 0, LeftLowerArm y < 0 |
| A-pose (45 degrees) | RightUpperArm z -38, LeftUpperArm z +38 | RightLowerArm y > 0, LeftLowerArm y < 0, about 70% of the value |

Upper arm x keeps its meaning in all three. So for a T-pose rig, a table entry `RightUpperArm x: 20, RightLowerArm x: 15` becomes `RightUpperArm [20, 0, -78], RightLowerArm [0, 15, 0]`.

## Idle (2.4 s, loop)
Keys at 0, 1.2, 2.4. The middle key is the inhale.
| Part | 0 and 2.4 | 1.2 |
|---|---|---|
| LowerTorso | pos y 0 | pos y +0.004 H |
| UpperTorso | x -1 | x +1, scale y 1.01 |
| Head | x 1 | x -1 |
| RightUpperArm | x 2, z -3 | x -1, z -4 |
| LeftUpperArm | x -1, z 3 | x 2, z 4 |
| Both LowerArm | x 8 | x 11 |

Then `shift_keys` on Head by 0.15 s and arms by 0.1 s. Add a weight shift for long idles: LowerTorso pos x ±0.006 H over 4.8 s.

## Walk (1.0 s, loop)
Animate the right side and LowerTorso, then `mirror_keys(from: "right", phase: 0.5)`. Keys at 0 (right heel contact), 0.12 (down), 0.25 (passing), 0.38 (up), 0.5 (left heel contact), and 1.0 = 0.
| Part | 0 | 0.12 | 0.25 | 0.38 | 0.5 |
|---|---|---|---|---|---|
| LowerTorso pos y | -0.012 H | -0.022 H | 0 | +0.012 H | -0.012 H |
| LowerTorso y | 6 | 4 | 0 | -4 | -6 |
| UpperTorso y | -9 | -6 | 0 | 6 | 9 |
| UpperTorso x | -3 | -4 | -3 | -2 | -3 |
| Head y | 3 | 2 | 0 | -2 | -3 |
| RightUpperLeg x | 28 | 18 | -2 | -16 | -24 |
| RightLowerLeg x | -6 | -18 | -40 | -18 | -20 |
| RightFoot x | -7 | 2 | 12 | 8 | 14 |
| RightUpperArm x | -22 | -12 | 2 | 14 | 22 |
| RightLowerArm x | 10 | 12 | 18 | 22 | 25 |

The stance foot must not slide: if it does, the stride is too long for the leg length, so lower the leg angles rather than speeding up.

Character: heavy = 1.3 s, torso lean -6, up-and-down doubled. Tired = arms half amplitude, head x -8. Sneaking = 1.4 s, knees bent 15 more at all times, LowerTorso pos y -0.04 H. Proud = torso x +3, arms wider.

## Run (0.6 s, loop)
Same method, `mirror_keys(phase: 0.5)`. Keys at 0 (contact), 0.075 (down), 0.15 (push), 0.225 (flight), 0.3 (other contact).
| Part | 0 | 0.075 | 0.15 | 0.225 | 0.3 |
|---|---|---|---|---|---|
| LowerTorso pos y | -0.01 H | -0.035 H | 0 | +0.03 H | -0.01 H |
| UpperTorso x | -14 | -16 | -13 | -11 | -14 |
| UpperTorso y | -14 | -8 | 0 | 8 | 14 |
| RightUpperLeg x | 42 | 24 | -18 | -46 | -30 |
| RightLowerLeg x | -14 | -30 | -24 | -60 | -95 |
| RightFoot x | -12 | 0 | 26 | 34 | 20 |
| RightUpperArm x | -38 | -20 | 8 | 30 | 40 |
| RightLowerArm x | 70 | 72 | 78 | 82 | 80 |

Sprint: 0.45 s, leg and arm values ×1.25, torso x -22.

## Jump (1.1 s, once)
| Time | Pose | LowerTorso pos y | UpperLeg x | LowerLeg x | Foot x | UpperArm x | UpperTorso x | Easing |
|---|---|---|---|---|---|---|---|---|
| 0 | Stand | 0 | 0 | 0 | 0 | 0 | 0 | quadOut |
| 0.18 | Crouch | -0.14 H | 55 | -90 | 35 | -40 | -22 | cubicIn |
| 0.28 | Takeoff | +0.04 H | -8 | -6 | 28 | 60 | -2 | cubicOut |
| 0.55 | Apex | +0.26 H | 28 | -52 | 8 | 35 | -4 | sineInOut |
| 0.78 | Falling | +0.08 H | 18 | -28 | 18 | 80 | 2 | cubicIn |
| 0.84 | Land | -0.12 H | 62 | -100 | 36 | -20 | -24 | cubicOut |
| 1.1 | Recover | 0 | 0 | 0 | 0 | 0 | 0 | sineInOut |

Add squash on land for cartoon characters: LowerTorso scale [1.08, 0.9, 1.08] at 0.84.

## Punch (0.55 s, once)
Right hand. Keys: 0 guard, 0.14 wind-up, 0.22 strike, 0.3 hold, 0.55 guard.
| Part | Guard | Wind-up | Strike | Hold |
|---|---|---|---|---|
| UpperTorso y | 0 | 25 | -40 | -36 |
| LowerTorso y | 0 | 10 | -14 | -12 |
| LowerTorso pos z | 0 | +0.015 H | -0.05 H | -0.05 H |
| RightUpperArm x | 30 | 10 | 85 | 80 |
| RightLowerArm x | 110 | 130 | 6 | 12 |
| LeftUpperArm x | 25 | 35 | -5 | 0 |
| LeftLowerArm x | 100 | 95 | 110 | 105 |

The strike key eases `cubicIn` from the wind-up, then `cubicOut`. Keep wind-up to strike under 0.1 s.

## Sword slash (0.8 s, once)
Weapon in the right hand. Keys: 0 ready, 0.26 wind-up, 0.36 contact, 0.48 follow-through, 0.8 ready.
| Part | Wind-up | Contact | Follow-through |
|---|---|---|---|
| UpperTorso y | 40 | -30 | -55 |
| LowerTorso y | 15 | -12 | -22 |
| LowerTorso pos y | -0.02 H | -0.05 H | -0.04 H |
| RightUpperArm | x 150, z 15 | x 70, z 5 | x 20, z -15 |
| RightLowerArm x | 60 | 12 | 25 |
| RightHand x | -30 | 5 | 30 |
| LeftUpperArm x | -20 | 15 | 30 |
| Head y | -18 | 10 | 24 |

Anticipation about 1/3 of the clip, strike 0.1 s, long settle. This is what gives weight. Place the slash effect and whoosh at the wind-up end, the impact at contact (see creatorz-av-sync).

## Overhead slam (1.4 s, once)
0 stand; 0.55 arms high, body rising (UpperArm x 170, UpperTorso x 10, LowerTorso pos y +0.03 H, ease `sineOut`); 0.72 impact (UpperArm x 60, UpperTorso x -35, LowerTorso pos y -0.12 H, knees bent -70, ease `cubicIn`); 0.82 hold; 1.4 stand. A long hold and a slow recovery read as heavy.

## Cast (1.2 s, once)
0 stand; 0.45 gather (both UpperArm x 50, LowerArm x 90, hands close, UpperTorso x 6, LowerTorso pos y -0.02 H); 0.6 release (RightUpperArm x 100, RightLowerArm x 8, UpperTorso x -10, LowerTorso pos z -0.03 H, ease `backOut`); 0.8 hold; 1.2 stand.

## Hit reaction (0.5 s, once)
From the front: 0 stand; 0.05 snap (UpperTorso x 22, Head x 18, arms x -25, LowerTorso pos z +0.05 H, ease `cubicOut`); 0.2 absorb (UpperTorso x 8, knees -25); 0.5 stand (`sineInOut`). It must start abruptly, no anticipation.

## Death (1.6 s, once)
0 stand; 0.12 hit (UpperTorso x 25, Head x 20); 0.6 knees give (LowerTorso pos y -0.25 H, UpperLeg x 70, LowerLeg x -120, UpperTorso x -30, Head x -30); 1.1 topple (LowerTorso x -85, pos y -0.42 H, ease `quadIn`); 1.25 bounce (pos y -0.4 H, `bounceOut`); 1.6 settle. Arms lag by 0.1 s and go limp (`sineOut`).

## Wave (1.6 s, loop)
RightUpperArm [0, 0, 150] (hanging rest) with RightLowerArm oscillating z ±25 at 0, 0.25, 0.5...; Head y 8, UpperTorso z -4 to lean away from the raised arm.

## Dance (1.6 s, loop, 2 beats)
LowerTorso pos y bounces at double time (0 / -0.03 H / 0 / -0.03 H), LowerTorso z ±6, UpperTorso z ∓9 (opposed), arms alternate x 90/30 with `mirror_keys(phase: 0.5)`, Head x ±6 on the beat. Keep every hit on a beat.

## Quadruped gaits
Animate one front leg and one hind leg, then shift the others by phase. Bone names: Front/Back Left/Right UpperLeg, LowerLeg, Foot.
| Gait | Cycle | FL | BR | FR | BL |
|---|---|---|---|---|---|
| Walk | 1.0 s | 0 | 0.25 | 0.5 | 0.75 |
| Trot | 0.6 s | 0 | 0 | 0.5 | 0.5 |
| Gallop | 0.45 s | 0 | 0.6 | 0.1 | 0.5 |

Leg swing x ±28 for walk, ±38 for trot; the knee flexes while the leg swings forward. Spine (Spine, Chest) rocks z ±3, Hips pos y dips on each contact. Head and tail counter the spine and lag by 0.08 s per bone.

## Chains (tails, snakes, tentacles)
Same sine on each bone, delayed along the chain: `angle = A × sin(2π(t/T - i × 0.12))`, with A growing from 6 at the root to 18 at the tip. Key 4 to 8 values per bone. T is 1.2 to 3 s.

## Wings
Flap 0.5 s: UpperWing z +45 to -35 (downstroke is faster, 40% of the cycle), the outer bone lags 0.05 s and bends more on the upstroke, Body pos y moves opposite the wing.

## Rules of thumb
- Weight lives in the hips: animate them first and they do half the job.
- Big actions spend about 1/3 of their time in anticipation, 1/10 in the strike, and the rest settling.
- Mirror a clip and it looks mechanical until you break the symmetry by a few degrees.
- If it looks floaty: shorter strike, longer hold, more drop in the hips.
