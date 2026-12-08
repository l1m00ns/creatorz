---
name: creatorz-roblox-tweening
description: Animate properties with TweenService correctly: TweenInfo, easing, reversals, UI tweens, cancellation and server/client placement.
---

# TweenService

Docs: https://create.roblox.com/docs/reference/engine/classes/TweenService · https://create.roblox.com/docs/ui/animation

## The shape

```lua
local TweenService = game:GetService("TweenService")

local info = TweenInfo.new(
	0.35,                          -- duration
	Enum.EasingStyle.Quad,         -- style
	Enum.EasingDirection.Out,      -- direction
	0,                             -- repeat count (0 = once, -1 = forever)
	false,                         -- reverses
	0                              -- delay
)

local tween = TweenService:Create(part, info, {
	CFrame = part.CFrame * CFrame.new(0, 6, 0),
	Transparency = 0.4,
})
tween:Play()
tween.Completed:Wait()
```

Only numeric, `bool`, `Vector2`, `Vector3`, `CFrame`, `Color3`, `UDim`, `UDim2`, `NumberRange`,
`NumberSequence`, `ColorSequence`, `Rect` and `EnumItem` properties can be tweened. `CFrame` tweens
interpolate position and rotation together; if you need a curve, tween a `NumberValue` and update
the CFrame in `RenderStepped` instead.

## UI

Tween `Position`, `Size`, `BackgroundTransparency`, `TextTransparency`, `ImageTransparency` and
`Rotation` on GuiObjects. Use `UDim2.fromScale` for responsive movement and `AnchorPoint` to grow
from the correct edge.

```lua
local panel = script.Parent
panel.AnchorPoint = Vector2.new(0.5, 0.5)
panel.Position = UDim2.fromScale(0.5, 1.2)
TweenService:Create(panel, TweenInfo.new(0.3, Enum.EasingStyle.Back, Enum.EasingDirection.Out), {
	Position = UDim2.fromScale(0.5, 0.5),
}):Play()
```

## Cancellation and reuse

- Always keep the tween in a variable if you may cancel it: `tween:Cancel()`.
- Starting a new tween on the same property overrides the old one; cancel first if the old one must
  not finish.
- `tween.Completed` fires with `PlaybackState.Completed` or `PlaybackState.Cancelled`; check it.
- Tweens continue if the instance is destroyed? They stop, but the connection can leak. Disconnect
  handlers when the object is removed.

## Server or client?

Tween cosmetic, local things on the client (`RenderStepped`/`TweenService` is replicated from the
server too, but a server tween on an anchored part is authoritative). For doors and moving platforms
that affect physics, tween on the server with an anchored part, or use a constraint; do not let each
client see a different door position.

## Checklist

- [ ] Goal properties exist and are tweenable types.
- [ ] Tween stored when cancellation is possible.
- [ ] Easing matches the motion (Back for pop, Quad for UI, Sine for idle).
- [ ] UI uses scale/AnchorPoint, not fixed offsets only.
- [ ] No per-frame tween creation; create once and replay.
