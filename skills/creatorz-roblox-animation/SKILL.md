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

## Importing Creatorz clips, exactly

When the user made an animation in Creatorz (Animatorz) and wants it in the game, the animation is
**imported**, never re-created. Re-keying poses, tweening a rig or approximating the motion produces a
different, worse clip and is a failed answer.

1. **The clip exists in the project.** Read it first (`list_animations` / `get_animation`) or ask the
   user to open the project that holds it. An empty clip has no keyframes and cannot be imported.
2. **Import into a rig, not the void.** `studio_import_animation { target: "Workspace.Dragon" }`.
   `target` is the rig Model (or any descendant); the plugin finds the `Animator` under it.
3. **Bones must match.** A rig sent with `send_to_studio` already has Motor6Ds named after the
   Creatorz parts. For an R15 or a custom rig, pass
   `mapping: { "RightArm": "RightUpperArm", "LeftArm": "LeftUpperArm" }`. The result lists
   `missingBones`: those poses move nothing until the names match. Different bone lengths retarget the
   motion — the timing and poses are kept, the reach is not.
4. **Check it plays.** `studio_run_luau` with
   `return game.Workspace.Dragon:FindFirstChildWhichIsA("Animator")` then, in a play test, load and
   play the returned id. `studio_import_animation` returns `clips[].animationId` (temporary, valid in
   this Studio) and the `animator` path.
5. **Wire it in code.** Keep the Animation in a folder (`ReplicatedStorage.Animations`) or the
   AnimSaves folder the import created; load with `Animator:LoadAnimation`, cache the track, set
   `Priority` and fade. Never `Humanoid:LoadAnimation`.
6. **Publish for a published game.** Temporary ids work in this Studio only.
   `studio_publish_animation` opens Roblox's upload window and the user confirms; the real
   `rbxassetid://` then goes into the Animation. Publish every clip the game needs.

### Troubleshooting
- "has no Animator": add an `AnimationController` with an `Animator` under the rig, or send the rig
  from Creatorz once.
- "no Motor6D named …": fix the mapping, not the clip.
- Clip plays but the model does not move: the rig is anchored (`HumanoidRootPart.Anchored`), or the
  Motor6D `Part0`/`Part1` do not chain to the root.
- Clip plays on the wrong character: `Animator` belongs to the Humanoid; load from
  `character:FindFirstChildOfClass("Humanoid"):FindFirstChildOfClass("Animator")`.
- Several clips blend badly: set priorities (`Idle` 0, `Walk` 1, `Action` 2) and fade 0.1-0.2 s.

### Verification (do all three)
- `studio_output`: no errors when the clip loads.
- `studio_playtest` with `client_code` that plays the clip and prints `track.Length` and
  `track.IsPlaying`.
- `studio_screenshot` during the test at a pose extreme; compare with the Creatorz render.
