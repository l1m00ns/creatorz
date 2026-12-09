---
name: creatorz-roblox-export
description: Export Creatorz voxel assets for Roblox Studio and other engines: choosing between .rbxmx Parts, animatable .rbxmx rigs with KeyframeSequences, the Lua builder script, GLB/OBJ for the 3D Importer (MeshParts), STL/PLY/VOX; scale (studs per voxel), part-count/triangle limits, rig & Animation Editor workflow, and import steps. Use when the user asks to export or prepare an asset for Roblox.
---

# Exporting to Roblox (and beyond)

Only export when the user asks (`export_asset`). Exports land in `Documents/Creatorz/<asset name>/` unless a directory is given.

## 1. Which format?
| Goal | Format | Why |
|---|---|---|
| Animated character/creature/vehicle in Roblox | **`rbxmx_rig`** | Model with invisible RootPart (anchored), one invisible bone Part per Creatorz part linked by **Motor6D** (named like the part), voxel boxes welded to their bone, `AnimationController` + `Animator`, and all clips as **KeyframeSequence** inside `AnimSaves` (+ one `.rbxmx` per clip). Opens directly in the Animation Editor. |
| Static prop/building made of Parts | **`rbxmx`** | Anchored Parts (greedy-merged boxes), one Model per Creatorz part. Exact voxel look with Roblox materials. |
| No file import possible / scripted generation | **`lua`** | Paste in the Studio Command Bar: rebuilds the model (and rig + AnimSaves if animated). |
| Optimized mesh (fewer instances) | **`glb`** | Roblox 3D Importer → MeshParts with the palette texture (each Creatorz part becomes a mesh). Best performance for big assets. |
| Blender / Unity / Godot / web | `glb` / `gltf` | Node hierarchy + animations (baked, linear). |
| 3D printing | `stl` (scale 1 = 1 mm/voxel) | Watertight surface. |
| MagicaVoxel / Goxel | `vox` | Max 256³ and 255 colors. |
| Backup / share | `creatorz` | Full project. |

## 2. Scale
- Roblox formats: **studs per voxel** (default 0.25 → a 32-voxel character ≈ 8 studs, a little taller than a default avatar of ~5.5 studs; use 0.18 for avatar-sized NPCs, 0.5-1 for buildings meant to be walked into).
- Mesh formats: units per voxel (default 0.1 m). Roblox's importer converts meters to studs (≈ 1 stud per 0.28 m).
- `center: "bottom"` (default) puts the feet at the origin and centers x/z.

## 3. Limits & performance
- Part count = number of greedy boxes. Uniform color areas merge into few parts; noise/dithering multiplies them. Keep characters < 1,500 parts, buildings < 5,000 when using Parts. Otherwise use GLB.
- MeshPart limits: ~20,000 triangles per mesh (split big assets into several Creatorz parts → several meshes), max size 2048 studs.
- Remove hidden interior voxels with `hollow` before Part exports (fewer, bigger boxes outside).
- Transparent materials (glass/ice) export with Transparency; neon glows in Roblox.

## 4. Rig details (rbxmx_rig)
- `RootPart` is the animation root (Pose name `RootPart`); top-level Creatorz parts are attached to it with Motor6D C0 = pivot offset.
- Each Motor6D is named after its Part1 (the Creatorz part name) and lives in the parent bone: exactly what the Animation Editor expects. Keep part names unique and without special characters.
- Animations are baked to linear keyframes at 30 fps (exact copy of Creatorz easing). Disable baking in the export dialog to use native Roblox easing styles instead.
- Scale keys are ignored by Roblox (Motor6D can't scale): squash & stretch only shows in Creatorz/GLB.
- Priority: Idle/Movement/Action/Core from the clip settings.

## 5. Studio steps
1. **Insert**: right-click Workspace → *Insert from File…* → pick the `.rbxmx` (or drag & drop the file into the viewport).
2. **Animate (rig)**: Avatar tab → *Animation Editor* → click the model → `…` menu → *Load* → choose a clip from AnimSaves. Publish it (*Save to Roblox*) to get an asset id.
3. **Play in-game**:
   ```lua
   local model = workspace:WaitForChild("My Asset")
   local animator = model.AnimationController.Animator
   local anim = Instance.new("Animation")
   anim.AnimationId = "rbxassetid://<published id>"
   local track = animator:LoadAnimation(anim)
   track.Looped = true
   track:Play()
   ```
   Quick preview without publishing (Studio only): `game:GetService("KeyframeSequenceProvider"):RegisterKeyframeSequence(model.AnimSaves.Idle)` returns a temporary id. With the plugin connected, `send_to_studio` wires the clips automatically, and `studio_import_animation` imports them into any rig exactly as authored — the same keyframes, never a rebuilt approximation.
4. **Lua builder**: View → Command Bar → paste the script → Enter. The model appears in Workspace.
5. **GLB**: Home → *Import 3D* → select the `.glb` → check "Rig general" is off for static props; textures import automatically.

## 6. Pre-export checklist
- Asset name set (`set_project_info`): it names the files and the Model.
- Asset centered, feet at y = 0, front = -Z.
- Parts named clearly; no empty helper parts left (`delete_part`).
- Animations loop cleanly; durations sensible.
- For Parts: no excessive noise on big surfaces.

## Direct to Studio
If the user has connected the plugin, `send_to_studio` inserts the asset directly, with no file to handle; its clips arrive in AnimSaves and are wired to the Animator with temporary ids, and `studio_import_animation` puts those exact clips on any other rig. See creatorz-roblox-studio. Files stay useful for sharing and version control.
