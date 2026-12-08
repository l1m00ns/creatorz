---
name: creatorz-roblox-optimization
description: Keep Roblox places fast: streaming, instance budgets, render fidelity, physics stepping, pooling and measuring with the MicroProfiler.
---

# Performance

Docs: https://create.roblox.com/docs/performance-optimization · https://create.roblox.com/docs/studio/microprofiler

## Measure first

Open the MicroProfiler (F9 → MicroProfiler) and the Performance Stats (Ctrl+F9). A change is only an
optimization if the frame time, memory or instance count actually moves. Test on a mid-range device,
not only on the development PC.

## Rendering

- `Workspace.StreamingEnabled = true` for large maps; tune `StreamingTargetRadius` and
  `StreamingMinRadius`.
- Set `MeshPart.RenderFidelity` to `Enum.RenderFidelity.Automatic` or `Performance` on distant props;
  `Precise` is for hero assets only.
- Textures: one 1024² texture is usually better than four 512² ones (fewer draw calls), but avoid
  4K on small props.
- Transparent, neon and decal-heavy surfaces cost more. Batch by material; do not stack many
  transparent layers.
- `Model:LevelOfDetail` (if available in your client) or manual distance swapping for foliage.

## Instances and scripts

- Every `Instance` has a cost; a map with 20k individual parts will stutter on mobile. Use unions,
  mesh parts, or `Terrain` for static ground.
- One central loop beats 200 `while true do task.wait() end` loops. Use a single scheduler table.
- Disconnect connections when the object is destroyed; leaked connections keep scripts alive.
- `Debris:AddItem(instance, t)` for temporary effects, or a pooled object returned to a folder.
- Avoid `FindFirstChild` in `RenderStepped`; cache references.

## Physics

- Anchor static geometry. Unanchored parts wake assemblies and cost solver time.
- `Workspace.PhysicsSteppingMethod = Enum.PhysicsSteppingMethod.Adaptive` is the default; do not
  force fixed stepping without measuring.
- Reduce contact count: `CanCollide = false` and `CanTouch = false` on decorations.
- Use collision groups instead of collision checks in Lua.

## UI

`UIListLayout` with `AutomaticSize` on hundreds of rows is expensive. Virtualize long lists (reuse a
pool of rows), avoid `UIGradient` on every cell, and do not animate layout properties per frame.

## Checklist

- [ ] Frame time measured before and after.
- [ ] Streaming on for large maps.
- [ ] Instance count and draw calls under control.
- [ ] Static geometry anchored; decorations non-colliding.
- [ ] Temporary effects pooled or debrided.
- [ ] No per-frame allocations in hot loops (`Vector3` tables, string concatenation).
