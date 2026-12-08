---
name: creatorz-roblox-instances
description: Build and manipulate Roblox instances correctly: creation order, properties, attributes, tags, hierarchy, cloning and cleanup.
---

# Roblox instances that behave

Docs: https://create.roblox.com/docs/reference/engine/classes/Instance · https://create.roblox.com/docs/studio/properties

## Creation order matters

`Instance.new` creates an unparented object. Set every property **before** assigning `Parent`:
parenting replicates the object and starts its scripts/physics immediately.

```lua
local part = Instance.new("Part")
part.Name = "Crate"
part.Size = Vector3.new(4, 4, 4)
part.Anchored = true
part.Material = Enum.Material.Wood
part.Color = Color3.fromRGB(120, 84, 52)
part.Position = Vector3.new(0, 2, 0)
part.Parent = workspace -- last
```

Use `:Destroy()` for permanent removal. `:Remove()` is deprecated. `Parent = nil` keeps the object
alive if another reference exists, which is how pooling works, but it is not cleanup.

## Lookups

- `FindFirstChild("Name")` returns `nil` when missing.
- `WaitForChild("Name", 5)` yields up to 5 seconds, then returns `nil`; always handle the timeout on
  the client when a server-created object may not have replicated yet.
- `FindFirstChildOfClass("Humanoid")` is safer than indexing `Character.Humanoid`.
- Cache service lookups at the top of a module: `local Players = game:GetService("Players")`.
- `workspace` is the same object as `game.Workspace`; prefer `workspace`.

## Attributes and tags

Attributes replicate and are typed (string, number, boolean, Vector3, CFrame, Color3, BrickColor,
UDim, UDim2, NumberSequence, ColorSequence, NumberRange, Rect, Ray, EnumItem, or nil).

```lua
part:SetAttribute("OwnerId", player.UserId)
part:SetAttribute("Health", 100)
local health = part:GetAttribute("Health") or 0
part:GetAttributeChangedSignal("Health"):Connect(function()
	print("health is now", part:GetAttribute("Health"))
end)
```

Use `CollectionService` for cross-cutting categories instead of name prefixes:

```lua
local CollectionService = game:GetService("CollectionService")
CollectionService:AddTag(part, "Breakable")
for _, tagged in CollectionService:GetTagged("Breakable") do
	-- setup
end
CollectionService:GetInstanceAddedSignal("Breakable"):Connect(setup)
```

Attributes are ideal for per-instance data (owner, health, rarity); tags are ideal for systems that
query many instances.

## Hierarchy

- `Model:PivotTo(CFrame)` moves a whole model around its pivot. `SetPrimaryPartCFrame` is legacy.
- `Model:GetBoundingBox()` returns a CFrame and size in world space.
- `Instance:Clone()` copies descendants and attributes but **not** scripts currently running,
  connections, or values held in Lua tables.
- Set `Archivable = false` on runtime-only objects so they are not saved with the place.

## Streaming

With `Workspace.StreamingEnabled`, distant parts may not exist on the client yet. Do not assume a
part exists at spawn time; use `WaitForChild` or have the server send the data the client needs.

## Checklist

- [ ] Every created instance is parented exactly once, after its properties are set.
- [ ] Temporary instances are destroyed or returned to a pool; no leak in `workspace`.
- [ ] Client lookups use `WaitForChild` with a timeout.
- [ ] Per-instance data uses attributes, categories use tags.
- [ ] Runtime-only objects are `Archivable = false`.
