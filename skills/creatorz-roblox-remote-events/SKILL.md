---
name: creatorz-roblox-remote-events
description: Design secure RemoteEvents and RemoteFunctions: server authority, validation, rate limits, unreliable effects and clean client/server contracts.
---

# Remotes without exploits

Docs: https://create.roblox.com/docs/scripting/events/remote · https://create.roblox.com/docs/scripting/security

## The rule

The client sends **intent**, the server decides the result. Never let a client send a price, damage,
reward, speed or another player's identifier that the server trusts.

```lua
-- ReplicatedStorage/Remotes/BuyItem (RemoteEvent)
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Players = game:GetService("Players")
local remote = ReplicatedStorage:WaitForChild("Remotes"):WaitForChild("BuyItem")

local CATALOG = { sword = 100, potion = 25, shield = 250 }
local COOLDOWN = 0.25
local lastCall = {}

remote.OnServerEvent:Connect(function(player, itemId, quantity)
	if typeof(itemId) ~= "string" or #itemId > 40 then return end
	if typeof(quantity) ~= "number" or quantity ~= quantity then return end
	quantity = math.clamp(math.floor(quantity), 1, 10)

	local price = CATALOG[itemId]
	if not price then return end

	local now = os.clock()
	if lastCall[player] and now - lastCall[player] < COOLDOWN then return end
	lastCall[player] = now

	-- server-owned balance check here, then charge and grant
end)

Players.PlayerRemoving:Connect(function(player)
	lastCall[player] = nil
end)
```

## Validate every argument

- `typeof(value)` (not `type`) for Roblox types: `Vector3`, `CFrame`, `Instance`, `EnumItem`.
- Reject NaN: `quantity ~= quantity` catches it.
- Clamp numbers, cap string length, check enum membership.
- Never accept an `Instance` from the client and use it as a tool without checking
  `instance:IsDescendantOf(player.Character)` and `:IsA("Tool")`.
- `RemoteFunction:InvokeServer` yields; a client can invoke it rapidly. Use `RemoteEvent` for
  fire-and-forget and keep `RemoteFunction` for rare request/response calls with a server-side
  timeout and rate limit.

## Rate limits and budgets

Per-player token buckets are simple and effective:

```lua
local buckets = {}
local function allow(player, cost)
	local b = buckets[player] or { tokens = 20, at = os.clock() }
	b.tokens = math.min(20, b.tokens + (os.clock() - b.at) * 10)
	b.at = os.clock()
	if b.tokens < cost then return false end
	b.tokens -= cost
	buckets[player] = b
	return true
end
```

Also cap total remotes per second and payload size. A remote that sends a 10 KB table per frame will
saturate replication before it saturates the script.

## Effects and unreliable remotes

For cosmetic effects (hit sparks, footsteps, muzzle flashes), use
`UnreliableRemoteEvent` when available and keep payloads tiny. The server should still own the
damage; the client only plays the effect.

## Client contract

```lua
local remote = ReplicatedStorage:WaitForChild("Remotes"):WaitForChild("BuyItem")
remote.OnClientEvent:Connect(function(kind, itemId)
	if kind == "bought" then
		-- update local UI only; the server already changed the real state
	elseif kind == "denied" then
		-- show a short toast
	end
end)
```

Keep one module that defines remote names and payload shapes, shared by client and server. Never
create remotes from the client.

## Checklist

- [ ] Server recomputes every price, reward, cooldown and hit.
- [ ] Every argument is type-checked, clamped and rate-limited.
- [ ] No remote creates instances or remotes on the client.
- [ ] Cosmetic effects use unreliable remotes and small payloads.
- [ ] Player state tables are cleaned on `PlayerRemoving`.
