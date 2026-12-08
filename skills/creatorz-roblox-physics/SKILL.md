---
name: creatorz-roblox-physics
description: Move parts with forces, constraints and raycasts: assemblies, network ownership, collision groups and stable vehicles.
---

# Physics that stays stable

Docs: https://create.roblox.com/docs/physics · https://create.roblox.com/docs/reference/engine/classes/BasePart

## Assemblies and mass

Welded or constrained parts form one assembly. `AssemblyMass`, `AssemblyLinearVelocity` and
`AssemblyAngularVelocity` operate on the whole body. An anchored part is infinitely heavy; a
`Massless = true` part contributes no mass and no inertia, which is correct for decorative parts on
a vehicle.

Set `CanCollide = false` and `CanTouch = false` on cosmetic children; fewer contacts means fewer
solver spikes.

## Forces

- `VectorForce`: continuous force in world or attachment-relative space.
- `LinearVelocity`: drives velocity toward a target; good for projectiles and moving platforms.
- `AlignPosition` / `AlignOrientation`: spring-like positioning; tune `MaxForce`, `Responsiveness`,
  `RigidityEnabled` instead of teleporting with `CFrame`.
- `ApplyImpulse`: one-shot impulse; ideal for jumps and explosions.

```lua
local function knockback(part, direction, strength)
	if not part:IsA("BasePart") or part.Anchored then return end
	part:ApplyImpulse(direction.Unit * (part.AssemblyMass * strength))
end
```

`ApplyImpulse` expects a momentum (mass × velocity), not a raw force. Multiply by assembly mass when
you want the same speed regardless of object size.

## Raycasts

```lua
local params = RaycastParams.new()
params.FilterType = Enum.RaycastFilterType.Exclude
params.FilterDescendantsInstances = { character }
params.IgnoreWater = true

local result = workspace:Raycast(origin, direction * 200, params)
if result then
	print(result.Instance, result.Position, result.Normal, result.Material)
end
```

Raycasts are cheap; `workspace:FindPartOnRayWithIgnoreList` is legacy. Cast from the camera for
aiming, from the humanoid root for line of sight, and from above for ground checks.

## Network ownership

The server owns anchored and unanchored parts by default; players own their character. An unanchored
part near a player can be owned by that player, which makes it feel responsive but lets an exploiter
move it. For competitive objects, set `part:SetNetworkOwner(nil)` on the server.

## Collision groups

```lua
local PhysicsService = game:GetService("PhysicsService")
PhysicsService:RegisterCollisionGroup("Players")
PhysicsService:RegisterCollisionGroup("Props")
PhysicsService:CollisionGroupSetCollidable("Players", "Props", true)
part.CollisionGroup = "Props"
```

Use groups instead of walking every part with `CanCollide`.

## Stability checklist

- [ ] Anchored parts for anything that should not move; unanchored only where physics is the point.
- [ ] Constraints have sensible `MaxForce` and limits, not 1e9.
- [ ] No `CFrame` writes every frame for physically simulated props; use forces/constraints.
- [ ] Cosmetic parts are massless, non-colliding and non-touching.
- [ ] Network ownership is explicit for competitive physics.
