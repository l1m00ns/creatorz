---
name: creatorz-roblox-audio
description: Play 3D and UI audio in Roblox: Sound, SoundGroup, RollOffMode, effects, preloading and voice limits.
---

# Audio in Roblox

Docs: https://create.roblox.com/docs/audio · https://create.roblox.com/docs/reference/engine/classes/Sound

## Placement decides spatialization

A `Sound` parented to a `BasePart` or `Attachment` is positional; parented to `SoundService`,
`PlayerGui` or a non-3D container it is ambient/UI. Set `RollOffMode` and `RollOffMaxDistance` on
positional sounds.

```lua
local SoundService = game:GetService("SoundService")
local part = workspace:WaitForChild("Campfire")

local sound = Instance.new("Sound")
sound.SoundId = "rbxassetid://1234567890"
sound.Volume = 0.6
sound.RollOffMode = Enum.RollOffMode.InverseTapered
sound.RollOffMaxDistance = 80
sound.Looped = true
sound.Parent = part
sound:Play()
```

Use `SoundService:PlayLocalSound(sound)` to play a sound only for the local player (UI, menu,
personal feedback). The sound must be parented to `SoundService` for this call.

## Groups and mixing

Create `SoundGroup` objects under `SoundService`, set `Volume`, and assign `sound.SoundGroup`. Groups
let you mute music, SFX and voice independently and apply `SoundEffect` instances (ReverbSoundEffect,
EqualizerSoundEffect, DistortionSoundEffect, PitchShiftSoundEffect, ChorusSoundEffect, FlangeSoundEffect,
TremoloSoundEffect, CompressorSoundEffect) to a whole bus.

```lua
local music = Instance.new("SoundGroup")
music.Name = "Music"
music.Volume = 0.35
music.Parent = SoundService

local reverb = Instance.new("ReverbSoundEffect")
reverb.DecayTime = 1.8
reverb.Density = 0.7
reverb.Parent = music
```

## Preloading

`ContentProvider:PreloadAsync({sound})` warms the asset before gameplay. Do it during the loading
screen, not on the first hit. Preloading tens of sounds is fine; preloading hundreds delays join.

## Playback control

- `:Play()`, `:Pause()`, `:Resume()`, `:Stop()`.
- `TimePosition` seeks; `PlaybackSpeed` changes pitch and speed together.
- `Sound.Ended` / `Sound.Played` signals; connect once, not per shot.
- For rapid SFX, pool a handful of sounds and restart them instead of creating one per hit.

## Permissions and moderation

Only use audio you own or that is published as public. `rbxassetid` sounds can be private; a sound
that works in Studio may be silent for other players. Test in a published place with a second
account.

## Checklist

- [ ] Positional sounds are parented to a part/attachment.
- [ ] UI sounds use `PlayLocalSound` or `PlayerGui`.
- [ ] Music and SFX use separate SoundGroups.
- [ ] Critical sounds preloaded.
- [ ] No per-frame `Instance.new("Sound")`; pooled and cleaned.
