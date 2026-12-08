---
name: creatorz-roblox-camera
description: Script Roblox cameras: Scriptable camera, smooth follow, first person, shake, screen-to-world rays and RenderStep priority.
---

# Cameras

Docs: https://create.roblox.com/docs/workspace/camera · https://create.roblox.com/docs/reference/engine/classes/Camera

## Default vs scriptable

The default camera follows `Player.Character` and `Humanoid.CameraOffset`. To take control:

```lua
local camera = workspace.CurrentCamera
camera.CameraType = Enum.CameraType.Scriptable
camera.CFrame = CFrame.lookAt(Vector3.new(0, 12, -20), Vector3.new(0, 2, 0))
```

Restore with `Enum.CameraType.Custom` and `camera.CameraSubject = humanoid`. A scriptable camera
does not follow the character; you update it every frame yourself.

## Smooth follow

```lua
local RunService = game:GetService("RunService")
local camera = workspace.CurrentCamera
local target = workspace:WaitForChild("CameraTarget")

RunService:BindToRenderStep("FollowCam", Enum.RenderPriority.Camera.Value, function(dt)
	local desired = target.CFrame * CFrame.new(0, 8, 16)
	camera.CFrame = camera.CFrame:Lerp(desired, 1 - math.exp(-8 * dt))
end)
```

`1 - math.exp(-k * dt)` is frame-rate independent. A plain `Lerp(desired, 0.1)` is faster at high FPS.

## First person and mouse

- `UserInputService.MouseBehavior = Enum.MouseBehavior.LockCenter` locks the cursor.
- `UserInputService.MouseIconEnabled = false` hides it.
- Restore both when the mode ends, or the player cannot use the UI.
- For a viewmodel, parent the arms/tool to the camera and render them on a separate collision group;
  keep them out of the character's physics.

## Screen to world

```lua
local mouse = player:GetMouse()
local ray = camera:ViewportPointToRay(mouse.X, mouse.Y)
local params = RaycastParams.new()
params.FilterDescendantsInstances = { player.Character }
params.FilterType = Enum.RaycastFilterType.Exclude
local hit = workspace:Raycast(ray.Origin, ray.Direction * 500, params)
```

`ViewportPointToRay` uses viewport coordinates; on a scaled GUI use `AbsolutePosition` and
`AbsoluteSize` instead of the raw mouse position.

## Shake

Shake is additive noise around the base CFrame, not a new camera every frame:

```lua
local shake = 0
RunService:BindToRenderStep("Shake", Enum.RenderPriority.Camera.Value + 1, function()
	if shake <= 0 then return end
	shake = math.max(0, shake - 0.04)
	camera.CFrame *= CFrame.new(
		(math.noise(tick(), 0) - 0.5) * shake,
		(math.noise(0, tick()) - 0.5) * shake,
		0
	)
end)
```

## Checklist

- [ ] Camera restored (`Custom`, subject humanoid) when leaving the mode.
- [ ] Mouse behavior/icon restored.
- [ ] Follow uses delta-time exponential smoothing.
- [ ] Screen rays exclude the character and respect the camera's actual viewport.
- [ ] No camera work on the server.
