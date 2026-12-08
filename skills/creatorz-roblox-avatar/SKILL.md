---
name: creatorz-roblox-avatar
description: Work with Roblox avatars: R6/R15 rigs, HumanoidDescription, accessories, scaling, clothing and character loading.
---

# Avatars

Docs: https://create.roblox.com/docs/avatar · https://create.roblox.com/docs/reference/engine/classes/HumanoidDescription

## Rig types

- **R15**: 15 body parts, joints are `Motor6D`, supports scaling and layered clothing. Default for
  new games.
- **R6**: 6 parts, simpler animations, legacy. Many older games still use it.
- Check with `humanoid.RigType == Enum.HumanoidRigType.R15`.

Do not assume a part named "Torso" or "Right Arm" exists; R15 uses `UpperTorso`, `LowerTorso`,
`LeftUpperArm`, etc. Query `humanoid:GetBodyPartR15(Enum.BodyPartR15.RightHand)` or use
`Humanoid:FindFirstChild("RightHand")` with a fallback.

## HumanoidDescription

```lua
local Players = game:GetService("Players")
local player = Players.LocalPlayer
local humanoid = player.Character and player.Character:FindFirstChildOfClass("Humanoid")

local description = Instance.new("HumanoidDescription")
description.Hair = 123456789
description.Shirt = 987654321
description.BodyTypeScale = 0.1
description.HeightScale = 1.05
humanoid:ApplyDescription(description)
```

`ApplyDescription` yields and can fail if an asset is moderated or unavailable; wrap it in `pcall`.
`GetAppliedDescription()` returns the current description. For NPCs, use
`humanoid:ApplyDescriptionReset(description)` to avoid inheriting the previous look.

## Accessories and attachments

Accessories are `Accessory` instances with an `AccessoryType` (`Hat`, `Hair`, `Face`, `Neck`, `Waist`,
`Shoulder`, `Front`, `Back`, `Ear`, `Eyebrow`, `Eyelash`). They attach through `Attachment` points
named like `HatAttachment`, `HairAttachment`. `Humanoid:AddAccessory(accessory)` handles the weld and
attachment; do not weld manually unless you are building a custom rig.

## Scaling

R15 `Humanoid` has `BodyDepthScale`, `BodyHeightScale`, `BodyWidthScale`, `HeadScale` and
`BodyTypeScale` (0 = R15, 1 = Rthro). Set them before applying clothing; large changes can require a
reload of the character to update collision.

## Loading characters

- `Player:LoadCharacter()` respawns with the saved avatar.
- `Player:LoadCharacterWithHumanoidDescription(description)` applies a description on spawn.
- `StarterCharacter` in `StarterPlayer` overrides the avatar for every player; use it for a fixed
  rig, not for player customization.
- `Players.CharacterAutoLoads = false` if your game spawns characters manually.

## Checklist

- [ ] Code works for R15 and R6, or explicitly requires one.
- [ ] `ApplyDescription` wrapped in `pcall`.
- [ ] Accessories use `AddAccessory` and the correct attachment.
- [ ] No hard-coded body part names without a fallback.
- [ ] Tested with a fresh avatar and with layered clothing.
