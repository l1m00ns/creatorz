---
name: creatorz-mesh-export
description: Exporting Low Poly and Normal mesh assets: which format to pick (GLB for Roblox 3D Importer, Blender, Unity, Godot; OBJ+MTL; STL for printing; PLY), scale, forward axis, how the part hierarchy and animations are written, and how to bring the result into Roblox Studio. Use when the user asks to export a mesh asset.
---

# Exporting mesh assets

Only call `export_asset` when the user asks for an export.

## 1. Formats
| Goal | Format | Notes |
|---|---|---|
| Roblox (MeshParts, rig, animations) | `glb` | Studio → Avatar / 3D Importer → pick the .glb. Each part becomes a MeshPart under a Model; animations are imported as AnimationClips when the rig is detected. |
| Blender, Unity, Godot, Unreal, web | `glb` (or `gltf` for a text file) | Keeps the part hierarchy, pivots, PBR materials and every animation clip (baked at 30 fps). |
| Universal static mesh | `obj` | OBJ + MTL with one material per color (diffuse, specular from metalness, emissive, opacity). No animations. |
| 3D printing | `stl` | Binary, colors dropped; check that shapes overlap so the print is one piece. |
| Point-cloud / vertex color tools | `ply` | Binary with per-vertex colors baked from the materials. |
| Preview image | `png` | Transparent render. |
| Automatic presentation | `webm` | Export → **Video** tab: 16:9 720p/1080p, square 1080 or vertical 1080×1920, 24/30/60 fps, seconds per clip, optional title and end cards. Everything is recorded automatically, effects included. |
| Reopen in Creatorz | `creatorz` | Full project. |

Voxel-only formats (Roblox Parts `.rbxmx`, Lua builder, MagicaVoxel `.vox`) are not available for mesh assets.

## 2. Scale and orientation
- Default scale for glTF/OBJ: 0.1 m per unit (a 16-unit character ≈ 1.6 m). For Roblox, scale 0.25-0.3 gives a character of about 4-5 studs per 16 units; pass `scale` explicitly when the user gives a target size.
- The asset faces -Z (Roblox convention). For engines expecting +Z forward pass `forward: "+z"`.
- `center: "bottom"` (default) puts the feet at the origin.

## 3. Before exporting
- `validate_asset` with no HIGH issue.
- Parts named clearly (they become node/MeshPart names), pivots on joints (they become bone/node origins).
- Animation names meaningful (Idle, Walk, Attack): they become clip names.
- Triangles within budget for the target (Roblox MeshPart limit: 20,000 triangles per mesh; split heavy parts).
- Procedural textures: `create_texture` + `apply_texture` produce colour and normal maps. GLB/GLTF embeds them; OBJ exports material colour only, and Roblox Parts cannot carry them. For a textured Roblox asset use the GLB / 3D Importer path.

## Video presentation
Export → **Video** records a complete trailer: title card, every animation with its effects, end card. Pick the format (16:9 1080p or 720p, square, vertical), fps and seconds per clip. The recorder plays in real time, so keep Creatorz in front. No editing app is needed. Sounds are not recorded in the video.

## Direct to Roblox Studio
`send_to_studio` rebuilds Low Poly and Normal assets in Studio with one MeshPart per material on each bone. See creatorz-roblox-studio.

For custom textures, send the GLB with an Open Cloud key instead: the plugin tree cannot carry image maps, while the 3D Importer keeps them.
