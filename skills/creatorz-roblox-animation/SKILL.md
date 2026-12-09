---
name: creatorz-roblox-animation
description: Play and blend Roblox animations: Animator, AnimationTrack, priorities, weights, markers and server/client replication.
---

# Animation playback

Docs: https://create.roblox.com/docs/animation · https://create.roblox.com/docs/reference/engine/classes/Animator

## Loading

Animations are assets (`rbxassetid://...`) played through an `Animator` under a `Humanoid` or
`AnimationController`.

```lua
local function play(humanoid, animationId, fade)
	local animator = humanoid:FindFirstChildOfClass("Animator")
		or humanoid:WaitForChild("Animator")
	local animation = Instance.new("Animation")
	animation.AnimationId = animationId
	local track = animator:LoadAnimation(animation)
	track:Play(fade or 0.15)
	return track
end
```

Create the `Animator` once per character; `Humanoid:LoadAnimation` is legacy and does not blend the
same way.

## Priorities and blending

`AnimationTrack.Priority` uses `Enum.AnimationPriority` (Idle, Movement, Action, Action2, Action3,
Action4, Core). Higher priority overrides lower; equal priorities blend by weight.

- Locomotion: `Movement`
- Attack/tool: `Action`
- Hit reaction: `Action2`
- Emote: `Action3`

`track:AdjustWeight(weight, fadeTime)` blends additive layers. `track:AdjustSpeed(speed)` changes
playback rate (and therefore duration). `track.TimePosition` seeks.

## Signals

- `track:GetMarkerReachedSignal("Hit"):Connect(fn)` for animation events exported from Blender.
- `track.KeyframeReached` for keyframe names.
- `track.Stopped:Connect(fn)` to clean up state.
- `track:DidLoop()` is not a signal; use `track.Stopped` or a marker on the loop point.

## Server or client?

Play cosmetic animations on the client (the local player's character) for responsiveness. Play
gameplay-relevant animations on the server so other clients see them and the server can time damage.
Do not play the same track on both sides; it doubles the replication.

For NPCs, use an `AnimationController` and play animations on the server. For a custom rig without a
Humanoid, add an `Animator` to the `AnimationController` and ensure the rig has the joint names the
animation expects.

## Cleanup

Stop tracks when the character dies or the tool is unequipped. A track holds a reference to the
Animator; leaked tracks keep the character alive and can stack weights.

## Creatorz clips

A Creatorz project keeps the authored keyframes. When the user asks to use one in Roblox, import it
with `studio_import_animation` (or `send_to_studio`, which wires the clips of the sent asset): it
rebuilds the KeyframeSequence with the same poses, times, easing, markers, loop and priority, then
attaches an `Animation` to the Animator. Never re-key the clip by hand and never replace it with
TweenService — that is a visibly worse copy.

The returned ids are temporary: they play in this Studio only. For a published game, publish each
clip (`studio_publish_animation`, the user confirms) and use the real `rbxassetid://`.

## Checklist

- [ ] `Animator` exists; no legacy `Humanoid:LoadAnimation`.
- [ ] Priority chosen deliberately; weights faded, not snapped.
- [ ] Server plays gameplay animations, client plays cosmetics.
- [ ] Markers used for hit/step events.
- [ ] Tracks stopped on death/unequip.
