---
name: creatorz-roblox-pathfinding
description: Make NPCs navigate with PathfindingService: computed paths, blocked handling, repathing, jump links and move-to loops.
---

# NPC navigation

Docs: https://create.roblox.com/docs/characters/pathfinding · https://create.roblox.com/docs/reference/engine/classes/PathfindingService

## The loop

1. Create a path with `PathfindingService:CreatePath(agentParams)`.
2. `path:ComputeAsync(startPosition, targetPosition)`.
3. If `path.Status == Enum.PathStatus.Success`, walk `path:GetWaypoints()`.
4. `humanoid:MoveTo(waypoint.Position)` and wait for `MoveToFinished` or a timeout.
5. If the path is blocked or the target moved, recompute.

```lua
local PathfindingService = game:GetService("PathfindingService")
local RunService = game:GetService("RunService")

local function walkTo(npc, target)
	local humanoid = npc:FindFirstChildOfClass("Humanoid")
	local root = npc:FindFirstChild("HumanoidRootPart")
	if not humanoid or not root then return end

	local path = PathfindingService:CreatePath({
		AgentRadius = 2,
		AgentHeight = 5,
		AgentCanJump = true,
		AgentJumpHeight = 7,
		AgentMaxSlope = 45,
	})

	local ok, err = pcall(function()
		path:ComputeAsync(root.Position, target)
	end)
	if not ok or path.Status ~= Enum.PathStatus.Success then return end

	for _, waypoint in path:GetWaypoints() do
		if waypoint.Action == Enum.PathWaypointAction.Jump then
			humanoid.Jump = true
		end
		humanoid:MoveTo(waypoint.Position)
		local reached = humanoid.MoveToFinished:Wait()
		if not reached then break end
	end
end
```

## Rules

- Compute from the humanoid root, not from the NPC pivot.
- Waypoints can be close together; do not add your own large spacing.
- Set `AgentCanJump` and `AgentJumpHeight` from the NPC's real jump power. A path with a jump the NPC
  cannot make will fail at runtime.
- Listen to `path.Blocked` and recompute; a door, a player or a moving platform invalidates a path.
- Add a timeout to `MoveToFinished:Wait()` (use `task.delay` or a heartbeat loop); a stuck NPC can
  yield forever.
- Humans are not pathfinding nodes. For combat, stop and face the target within range, and only
  path when line of sight is lost.

## Line of sight

```lua
local params = RaycastParams.new()
params.FilterDescendantsInstances = { npc }
params.FilterType = Enum.RaycastFilterType.Exclude
local hit = workspace:Raycast(root.Position, target - root.Position, params)
local visible = hit == nil
```

## Performance

Compute one path per NPC every 0.5–1 s at most, never every frame. Cap the number of actively
pathfinding NPCs; the rest can idle. Reuse a `Path` object when the agent parameters do not change.

## Checklist

- [ ] Path status checked before walking.
- [ ] Jump waypoints supported by the NPC's real jump.
- [ ] Repath on block and when the target moves.
- [ ] Movement has a timeout and a cancel path (target lost, NPC died).
- [ ] No per-frame path computation.
