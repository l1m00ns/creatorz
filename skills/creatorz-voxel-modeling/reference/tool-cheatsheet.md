# Creatorz tool cheat-sheet (copy-ready examples)

All coordinates are integers for voxels and continuous for centers/pivots/planes. Colors as `"#RRGGBB"`.

## Inspect
```json
get_scene {}
render_views {"views": ["front", "right", "iso", "top"], "size": 384}
render_views {"views": ["iso", "back"], "animation": "Walk", "time": 0.25}
get_slice {"axis": "y", "index": 24}
get_slice {"axis": "z", "index": -4, "part": "Head"}
get_voxels {"part": "Head", "region": {"min": [-4, 22, -5], "max": [3, 29, -3]}}
```

## Project
```json
set_project_info {"name": "Ember Knight", "description": "A knight in charred armor with a molten sword.", "tags": ["character", "fantasy"]}
log_progress {"phase": "blockout", "message": "Blocking out torso, legs and the big helmet", "progress": 12}
focus_camera {"part": "Head", "view": "front"}
undo {"steps": 1}
```

## Parts
```json
create_part {"name": "Torso", "pivot": [0, 12, 0]}
create_part {"name": "Head", "parent": "Torso", "pivot": [0, 22, 0]}
update_part {"part": "RightArm", "parent": "Torso", "pivot": "top"}
update_part {"part": "Door", "pivot": "left_front"}
duplicate_part {"part": "RightArm", "mirror": "x"}
duplicate_part {"part": "Wheel_FR", "name": "Wheel_BR", "offset": [0, 0, 18]}
reassign_voxels {"from": "Main", "to": "Head", "region": {"min": [-8, 22, -8], "max": [8, 40, 8]}}
merge_parts {"source": "Detail", "target": "Body"}
delete_part {"part": "Temp"}
```

## Build
```json
box {"part": "Torso", "min": [-4, 12, -2], "max": [3, 21, 1], "color": "#3a6ea5"}
box {"part": "Crate", "min": [-5, 0, -5], "max": [4, 9, 4], "hollow": true, "open": ["top"], "color": "#9c6b3d", "material": "wood"}
sphere {"part": "Body", "center": [0, 8, 0], "radius": [9, 7, 8], "color": "#7bd389"}
sphere {"part": "Head", "center": [0.5, 26, 0.5], "radius": 5, "half": "+y", "color": "#f1c27d"}
cylinder {"part": "Trunk", "base": [0, 0, 0], "axis": "y", "height": 14, "radius": 2.5, "radiusTop": 1.5, "color": "#7a4a24", "material": "wood"}
cylinder {"part": "Wheel_FL", "base": [-9, 3, -10], "axis": "x", "height": -3, "radius": 3.5, "color": "#1b1b1f"}
cylinder {"part": "Horn", "base": [3, 30, 0], "axis": "y", "height": 6, "radius": 1.5, "radiusTop": 0, "color": "#f0e6d2"}
line {"from": [0, 0, 0], "to": [0, 20, 0], "radius": 0.6, "color": "#6b4423"}
tube {"part": "Tail", "points": [[0, 8, 6], [0, 7, 10], [2, 9, 14], [1, 13, 16]], "radius": [2.5, 2, 1.2, 0.5], "color": "#5fa83b"}
torus {"center": [0, 32, 0], "axis": "y", "majorRadius": 5, "minorRadius": 0.6, "color": "#ffd60a", "material": "neon"}
wedge {"min": [-8, 20, -8], "max": [7, 26, -1], "up": "+y", "toward": "+z", "color": "#c1440e"}
pyramid {"base": [0, 0, 0], "size": 9, "height": 12, "color": "#2d6a4f"}
place_voxels {"part": "Head", "voxels": [[-2, 26, -5, "#ffffff"], [1, 26, -5, "#ffffff"]], "color": "#ffffff"}
box {"part": "Head", "min": [-1, 23, -5], "max": [0, 23, -5], "mode": "remove"}
```

## Blueprint & pixel art
```json
blueprint {"part": "Emblem", "origin": [-3, 14, -3], "plane": "xy",
  "layers": [["..yy..", ".yrry.", "yrrrry", ".yrry.", "..yy.."]],
  "legend": {"y": "#ffd60a", "r": {"color": "#e5383b", "material": "neon"}}}

pixel_art {"part": "Sword", "origin": [-2, 0, 0], "plane": "xy", "depth": 1,
  "rows": ["..s..", "..s..", "..s..", "..s..", "ggggg", "..h..", "..h..", "..p.."],
  "legend": {"s": {"color": "#d9dde3", "material": "metal"}, "g": "#f4c430", "h": "#5a3a1c", "p": "#e0115f"}}
```

## Paint
```json
paint_surface {"part": "Head", "side": "front", "topV": 27, "centerU": 0,
  "rows": ["ww..ww", "wb..bw", "......", "..mm.."],
  "legend": {"w": "#ffffff", "b": "#1b1b1f", "m": "#a4161a"}}
paint_surface {"part": "Head", "side": "front", "topV": 26, "centerU": 0, "mode": "emboss", "rows": [".nn."], "legend": {"n": "#e0a87a"}}
recolor {"part": "*", "from": "#3a6ea5", "to": "#2b59c3", "tolerance": 4}
gradient {"part": "Body", "axis": "y", "from": "#2d6a4f", "to": "#95d5b2"}
gradient {"part": "Flame", "axis": "y", "from": "#ff5400", "to": "#ffd60a", "dither": true, "steps": 4}
noise_texture {"part": "Rock", "amount": 0.12, "scale": 2}
noise_texture {"part": "Grass", "colors": ["#5fa83b", "#6dbb45", "#4e9531", "#7ac74f"], "onlyColor": "#5fa83b"}
auto_shade {"part": "*", "style": "all", "strength": 0.18}
```

## Modify
```json
mirror {"part": "Head", "axis": "x", "direction": "positive_to_negative"}
mirror {"part": "*", "axis": "x", "plane": 0}
transform_voxels {"part": "Sword", "rotate": {"axis": "z", "turns": 1}}
transform_voxels {"part": "Head", "translate": [0, 1, 0]}
scale_voxels {"part": "*", "factor": 2}
clone_region {"from": "Wall", "region": {"min": [-10, 4, -6], "max": [-8, 7, -6]}, "offset": [5, 0, 0], "repeat": 3}
hollow {"part": "Building", "thickness": 1}
remove_floating {"part": "*", "minSize": 3}
clear_part {"part": "Temp"}
```

## Animate
```json
create_animation {"name": "Idle", "duration": 2.4, "loop": true, "priority": "idle"}
animation_preset {"animation": "Walk", "preset": "walk", "intensity": 1}
animation_preset {"animation": "Spin", "preset": "spin", "target": "Gem", "axis": "y"}
set_keyframes {"animation": "Attack", "part": "RightArm", "keyframes": [
  {"time": 0, "rotation": [0, 0, 0], "easing": "quadOut"},
  {"time": 0.25, "rotation": [-120, 0, 15], "easing": "cubicIn"},
  {"time": 0.36, "rotation": [70, 0, -5], "easing": "backOut"},
  {"time": 0.5, "rotation": [50, 0, 0], "easing": "sineInOut"},
  {"time": 0.9, "rotation": [0, 0, 0]}]}
get_animation {"animation": "Walk"}
preview_animation {"animation": "Idle", "action": "play"}
remove_keyframes {"animation": "Walk", "part": "Head"}
```

## Export (only when asked)
```json
export_asset {"format": "rbxmx_rig"}
export_asset {"format": "glb", "scale": 0.1}
```
