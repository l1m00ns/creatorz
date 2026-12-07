# Copy-ready animation recipes (Roblox classic rig)

Rig assumed (see creatorz-characters template A): `Torso` (root, pivot [0,12,0]), `Head` (pivot [0,22,0]), `RightArm` ([6,21,0]), `LeftArm` ([-6,21,0]), `RightLeg` ([2,12,0]), `LeftLeg` ([-2,12,0]), optional `Sword` (child of RightArm), `Cape` (child of Torso, pivot at the shoulders back).

## Idle: "Heroic breathing" (2.6 s, loop, idle)
```json
create_animation {"name": "Idle", "duration": 2.6, "loop": true, "priority": "idle"}
set_keyframes {"animation": "Idle", "part": "Torso", "closeLoop": true, "keyframes": [
  {"time": 0, "position": [0, 0, 0], "scale": [1, 1, 1], "easing": "sineInOut"},
  {"time": 1.3, "position": [0, 0.2, 0], "scale": [1.01, 1.03, 1.01], "easing": "sineInOut"},
  {"time": 2.6, "position": [0, 0, 0], "scale": [1, 1, 1]}]}
set_keyframes {"animation": "Idle", "part": "Head", "closeLoop": true, "keyframes": [
  {"time": 0, "rotation": [0, 0, 0], "easing": "sineInOut"},
  {"time": 0.9, "rotation": [-2, 6, 1.5], "easing": "sineInOut"},
  {"time": 1.5, "rotation": [-2, 6, 1.5], "easing": "sineInOut"},
  {"time": 2.6, "rotation": [0, 0, 0]}]}
set_keyframes {"animation": "Idle", "part": "RightArm", "closeLoop": true, "keyframes": [
  {"time": 0, "rotation": [0, 0, 2], "easing": "sineInOut"},
  {"time": 1.4, "rotation": [2, 0, 5], "easing": "sineInOut"},
  {"time": 2.6, "rotation": [0, 0, 2]}]}
set_keyframes {"animation": "Idle", "part": "LeftArm", "closeLoop": true, "keyframes": [
  {"time": 0, "rotation": [0, 0, -2], "easing": "sineInOut"},
  {"time": 1.4, "rotation": [2, 0, -5], "easing": "sineInOut"},
  {"time": 2.6, "rotation": [0, 0, -2]}]}
```

## Walk: base + polish (1.0 s, loop, movement)
```json
animation_preset {"animation": "Walk", "preset": "walk", "intensity": 1}
set_keyframes {"animation": "Walk", "part": "Head", "mode": "merge", "keyframes": [
  {"time": 0.0, "rotation": [1, -3, 0]}, {"time": 0.5, "rotation": [1, 3, 0]}, {"time": 1.0, "rotation": [1, -3, 0]}]}
```
Cape follow-through (delayed 0.1 s, amplitude bigger):
```json
set_keyframes {"animation": "Walk", "part": "Cape", "closeLoop": true, "keyframes": [
  {"time": 0, "rotation": [8, 0, 2], "easing": "sineInOut"},
  {"time": 0.35, "rotation": [16, 0, -2], "easing": "sineInOut"},
  {"time": 0.6, "rotation": [8, 0, -2], "easing": "sineInOut"},
  {"time": 0.85, "rotation": [16, 0, 2], "easing": "sineInOut"},
  {"time": 1.0, "rotation": [8, 0, 2]}]}
```

## Sword slash (0.8 s, once, action)
```json
create_animation {"name": "Slash", "duration": 0.8, "loop": false, "priority": "action"}
set_keyframes {"animation": "Slash", "part": "RightArm", "keyframes": [
  {"time": 0.00, "rotation": [0, 0, 0], "easing": "quadOut"},
  {"time": 0.24, "rotation": [-125, -10, 20], "easing": "cubicIn"},
  {"time": 0.34, "rotation": [70, 10, -10], "easing": "backOut"},
  {"time": 0.46, "rotation": [52, 5, -4], "easing": "constant"},
  {"time": 0.52, "rotation": [52, 5, -4], "easing": "sineInOut"},
  {"time": 0.80, "rotation": [0, 0, 0]}]}
set_keyframes {"animation": "Slash", "part": "Torso", "keyframes": [
  {"time": 0.00, "rotation": [0, 0, 0], "position": [0, 0, 0], "easing": "quadOut"},
  {"time": 0.24, "rotation": [-3, -25, 0], "position": [0, -0.3, 0.3], "easing": "cubicIn"},
  {"time": 0.34, "rotation": [6, 28, 0], "position": [0, -0.5, -0.8], "easing": "backOut"},
  {"time": 0.52, "rotation": [4, 20, 0], "position": [0, -0.4, -0.6], "easing": "sineInOut"},
  {"time": 0.80, "rotation": [0, 0, 0], "position": [0, 0, 0]}]}
set_keyframes {"animation": "Slash", "part": "LeftArm", "keyframes": [
  {"time": 0.00, "rotation": [0, 0, 0], "easing": "quadOut"},
  {"time": 0.24, "rotation": [30, 0, -20], "easing": "cubicIn"},
  {"time": 0.34, "rotation": [-35, 0, -10], "easing": "backOut"},
  {"time": 0.80, "rotation": [0, 0, 0]}]}
set_keyframes {"animation": "Slash", "part": "Head", "keyframes": [
  {"time": 0.00, "rotation": [0, 0, 0]},
  {"time": 0.27, "rotation": [-4, 15, 0], "easing": "backOut"},
  {"time": 0.40, "rotation": [3, -12, 0], "easing": "sineInOut"},
  {"time": 0.80, "rotation": [0, 0, 0]}]}
```

## Ground slam (golem, 1.4 s, once, action): both arms
```json
set_keyframes {"animation": "Slam", "part": "RightArm", "keyframes": [
  {"time": 0.0, "rotation": [0, 0, 0], "easing": "quadOut"},
  {"time": 0.5, "rotation": [165, 0, 10], "easing": "constant"},
  {"time": 0.62, "rotation": [165, 0, 10], "easing": "cubicIn"},
  {"time": 0.78, "rotation": [55, 0, 0], "easing": "bounceOut"},
  {"time": 1.0, "rotation": [50, 0, 0], "easing": "sineInOut"},
  {"time": 1.4, "rotation": [0, 0, 0]}]}
```
(Mirror for LeftArm with z negated; root `Torso` position y: 0 → +0.6 (0.5) → -1.2 (0.78, bounceOut) → 0 (1.4)).

## Happy pet spin-hop (0.9 s, loop)
The bounce preset puts keys at 0, 0.12, 0.5, 0.88 and 1.0 of the duration (0, 0.108, 0.45, 0.792, 0.9 s here). When merging another channel into an existing track, give a value at EVERY existing key time, otherwise the old keys keep their old rotation and the spin goes backward.
```json
animation_preset {"animation": "Happy", "preset": "bounce", "intensity": 0.8, "duration": 0.9}
set_keyframes {"animation": "Happy", "part": "Body", "mode": "merge", "keyframes": [
  {"time": 0.108, "rotation": [0, 20, 0]},
  {"time": 0.45, "rotation": [0, 180, 0]},
  {"time": 0.792, "rotation": [0, 340, 0]},
  {"time": 0.9, "rotation": [0, 360, 0]}]}
```

## Blink (secondary, 3 s loop): eyes as a separate part `Eyes` child of Head, pivot at eye center
```json
set_keyframes {"animation": "Idle", "part": "Eyes", "mode": "replace", "keyframes": [
  {"time": 0, "scale": [1, 1, 1], "easing": "constant"},
  {"time": 2.2, "scale": [1, 1, 1], "easing": "quadIn"},
  {"time": 2.27, "scale": [1, 0.15, 1], "easing": "quadOut"},
  {"time": 2.36, "scale": [1, 1, 1], "easing": "constant"},
  {"time": 2.6, "scale": [1, 1, 1]}]}
```

## Door open/close
```json
animation_preset {"animation": "Open", "preset": "open", "target": "Door", "axis": "y", "angle": 105}
set_keyframes {"animation": "Close", "part": "Door", "keyframes": [
  {"time": 0, "rotation": [0, 105, 0], "easing": "quadIn"},
  {"time": 0.45, "rotation": [0, 0, 0], "easing": "bounceOut"},
  {"time": 0.7, "rotation": [0, 0, 0]}]}
```

## Turret scan + fire (3 s loop)
```json
set_keyframes {"animation": "Scan", "part": "Turret", "closeLoop": true, "keyframes": [
  {"time": 0, "rotation": [0, -40, 0], "easing": "sineInOut"},
  {"time": 1.5, "rotation": [0, 40, 0], "easing": "sineInOut"},
  {"time": 3, "rotation": [0, -40, 0]}]}
set_keyframes {"animation": "Scan", "part": "Barrel", "keyframes": [
  {"time": 0, "position": [0, 0, 0], "easing": "constant"},
  {"time": 1.5, "position": [0, 0, 0], "easing": "linear"},
  {"time": 1.55, "position": [0, 0, 1.2], "easing": "backOut"},
  {"time": 1.8, "position": [0, 0, 0], "easing": "constant"},
  {"time": 3, "position": [0, 0, 0]}]}
```

## Timing cheat-sheet (seconds)
| Action | Light/small | Normal | Heavy/big |
|---|---|---|---|
| Walk cycle | 0.6 | 1.0 | 1.6 |
| Run cycle | 0.4 | 0.6 | 0.9 |
| Anticipation | 0.08 | 0.2 | 0.45 |
| Strike | 0.06 | 0.1 | 0.18 |
| Recovery | 0.2 | 0.4 | 0.8 |
| Idle breath | 1.8 | 2.6 | 3.5 |
| Wing flap | 0.25 | 0.45 | 0.8 |
