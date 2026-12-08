---
name: creatorz-roblox-security
description: Threat-model Roblox games: server authority, remote validation, secret handling, backdoor detection and least privilege.
---

# Security

Docs: https://create.roblox.com/docs/scripting/security · https://create.roblox.com/docs/production/publishing/security

## Trust boundary

The client controls its input, its camera and its local scripts. It does **not** control the server.
Anything the client sends is untrusted: positions, damage, prices, cooldowns, inventory, ownership.

- Keep authoritative logic in `ServerScriptService` or `ServerStorage`.
- Never put API keys, webhooks or admin secrets in `ReplicatedStorage`, `StarterPlayer` or any
  client-visible container.
- `HttpService` calls belong on the server. A client that can call your webhook can spam it.

## Common exploit paths

1. **Unvalidated remotes**: a client fires `BuyItem` with `itemId = "admin_sword"` or a negative
   quantity. Validate against a server catalogue and clamp.
2. **Client-owned physics**: an unanchored part owned by the exploiter can be teleported. Use
   `SetNetworkOwner(nil)` for competitive objects.
3. **Trusting `Humanoid.Health` or `WalkSpeed` on the client**: set them on the server and re-check
   before rewards.
4. **Backdoors**: unknown `require(assetId)`, obfuscated modules, `loadstring`, `HttpGet` of remote
   code. Search for `require(%d+)`, `loadstring`, `InsertService`, `HttpService` and review every
   hit. Never require an asset you did not publish.
5. **Free models**: inspect scripts, `Script`/`LocalScript` under parts, and hidden `RemoteEvent`s.
   A free model can contain a backdoor that grants server access.

## Validation helpers

```lua
local function isValidPlayer(player)
	return player and player.Parent == game:GetService("Players") and player:IsDescendantOf(game)
end

local function isOwnedByPlayer(instance, player)
	local character = player.Character
	return character ~= nil and instance:IsDescendantOf(character)
end
```

Use `typeof` for Roblox types, `:IsA` for class checks, and `:IsDescendantOf` for ownership. An
`Instance` can be destroyed between the check and the use; re-check after any yield.

## Rate limits and logging

Rate-limit every remote per player. Log suspicious patterns (hundreds of calls, impossible values)
to an internal store, not to the client. Do not ban automatically on a single signal; collect
evidence and allow appeals.

## Checklist

- [ ] Every remote validates type, range and ownership.
- [ ] No secret in a client-visible container.
- [ ] No `loadstring`, no unreviewed `require`.
- [ ] Competitive physics has explicit network ownership.
- [ ] Rate limits and server-side state, not client flags.
