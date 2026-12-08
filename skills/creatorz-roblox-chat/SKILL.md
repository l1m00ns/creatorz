---
name: creatorz-roblox-chat
description: Extend Roblox chat with TextChatService: commands, channels, system messages, filtering and moderation-safe hooks.
---

# TextChatService

Docs: https://create.roblox.com/docs/chat · https://create.roblox.com/docs/reference/engine/classes/TextChatService

## The modern path

`TextChatService` replaces the legacy `Player:Chat` path. A command is a `TextChatCommand` with a
primary alias, optional secondary aliases, and a `Triggered` connection.

```lua
local TextChatService = game:GetService("TextChatService")
local Players = game:GetService("Players")

local command = Instance.new("TextChatCommand")
command.Name = "Heal"
command.PrimaryAlias = "/heal"
command.SecondaryAlias = "/h"
command.Parent = TextChatService

command.Triggered:Connect(function(source, unfiltered)
	local player = Players:GetPlayerByUserId(source.UserId)
	if not player then return end
	local character = player.Character
	local humanoid = character and character:FindFirstChildOfClass("Humanoid")
	if humanoid and humanoid.Health > 0 then
		humanoid.Health = humanoid.MaxHealth
	end
end)
```

`unfiltered` is the raw text; never display it to other players. Use `TextChannel:SendAsync` or the
chat UI for anything other players see, and let Roblox filter it.

## Channels

- `TextChatService:FindFirstChild("RBXGeneral")` is the default channel.
- Create a `TextChannel` under `TextChatService` for team/trade/system chat; set
  `TextChannel.ShouldDeliver` callbacks or use `TextChatService.OnIncomingMessage` to control
  visibility.
- A `TextChannel` must be a descendant of `TextChatService` and have a unique name.
- For system notices, use `TextChannel:DisplaySystemMessage("<font color='#8ab4f8'>Round starting</font>")`.
  Rich text is allowed in system messages but not in player messages.

## Filtering and moderation

Roblox filters player-to-player text. Do not build custom chat that bypasses the filter, and do not
send raw player text through `RemoteEvent` to another client. For commands, validate the target and
the parameters on the server. Log moderation-relevant actions with `TextChatService:DisplayBubble`
or the standard report flow; do not implement your own ban without evidence.

## Legacy compatibility

`Player.Chatted` still fires for legacy chat but not for TextChatService messages. If an older place
uses `Chatted`, migrate to `TextChatCommand`; otherwise commands will appear broken.

## Checklist

- [ ] Commands are `TextChatCommand` instances under `TextChatService`.
- [ ] Server validates the player and every argument.
- [ ] Player-visible text goes through `SendAsync`/system messages and is filtered.
- [ ] Channels have unique names and sensible `ShouldDeliver`.
- [ ] Legacy `Chatted` handlers migrated.
