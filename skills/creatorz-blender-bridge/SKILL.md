---
name: creatorz-blender-bridge
description: Optional workflow to combine Creatorz with the Blender MCP server (ahujasid/blender-mcp): when to use Blender at all, exporting the voxel asset to GLB, importing it in Blender through execute_blender_code, beauty renders, smoothing/remeshing variants and safety rules. Only use when the Blender MCP tools (mcp__blender__*) are available AND the user asks for Blender work.
---

# Creatorz × Blender MCP (optional)

Creatorz builds, rigs and animates voxels on its own: **Blender is never required**. Use the Blender MCP only for things Creatorz does not do: cinematic beauty renders, smoothed/remeshed versions, sculpting or PBR texturing experiments, or exporting to formats Creatorz lacks (FBX).

## 1. Preconditions
- The Blender MCP server is listed in your tools (`get_scene_info`, `get_object_info`, `execute_blender_code`, `get_viewport_screenshot`, …).
- Blender is running with the blender-mcp add-on connected (default socket localhost:9876). If calls fail, tell the user to open Blender and click "Connect to MCP server" in the add-on panel.
- The Creatorz asset is finished or at a stable checkpoint. **Creatorz stays the source of truth**: never try to "fix" the voxel asset inside Blender.

## 2. Transfer the asset
1. `export_asset(format: "glb", scale: 0.1)` → note the returned absolute path.
2. Import in Blender (save the .blend first if it matters: `execute_blender_code` can modify or delete the scene):
```python
import bpy
path = r"C:\Users\me\Documents\Creatorz\Dragon\Dragon.glb"  # use the exact exported path
bpy.ops.import_scene.gltf(filepath=path)
imported = [o for o in bpy.context.selected_objects]
print([o.name for o in imported])
```
3. Keep material sampling crisp: the palette texture must use *Closest* interpolation:
```python
for mat in bpy.data.materials:
    if not mat.use_nodes: continue
    for n in mat.node_tree.nodes:
        if n.type == 'TEX_IMAGE':
            n.interpolation = 'Closest'
```

## 3. Beauty render recipe
```python
import bpy, math
scene = bpy.context.scene
scene.render.engine = 'CYCLES'          # or 'BLENDER_EEVEE_NEXT'
scene.cycles.samples = 128
scene.render.resolution_x = scene.render.resolution_y = 1080
scene.render.film_transparent = True
# key light
bpy.ops.object.light_add(type='AREA', location=(4, -4, 6))
key = bpy.context.object; key.data.energy = 800; key.data.size = 4
# camera 3/4 view (Blender is Z-up; glTF import converts Y-up → Z-up and -Z front → +Y? check orientation in the screenshot)
bpy.ops.object.camera_add(location=(5, -6, 4), rotation=(math.radians(65), 0, math.radians(40)))
scene.camera = bpy.context.object
scene.render.filepath = r"C:\Users\me\Documents\Creatorz\Dragon\render.png"
bpy.ops.render.render(write_still=True)
```
Use `get_viewport_screenshot` to check framing before rendering.

## 4. Smooth / stylized variants (non-destructive)
- Bevel look: add a Bevel modifier (width 0.01-0.02, segments 2) to keep voxels but soften edges.
- Smooth "clay" variant: Remesh (voxel size 0.05) + Smooth/Corrective Smooth → good for 3D printing previews, not for Roblox voxel style.
- Never apply these back to Creatorz; export from Blender (FBX/GLB) if the user wants the variant.

## 5. Rules
- One logical step per `execute_blender_code` call; print results to verify.
- Ask before deleting objects or overwriting files.
- Report the output file paths to the user.
