---
name: creatorz-roblox-datastore
description: Save player data safely with DataStoreService: UpdateAsync, retries, session locks, BindToClose and GDPR removal.
---

# DataStore that does not lose data

Docs: https://create.roblox.com/docs/cloud-services/data-stores · https://create.roblox.com/docs/reference/engine/classes/DataStoreService

## Use UpdateAsync for mutable state

`SetAsync` overwrites whatever another server wrote. `UpdateAsync` reads the current value, lets you
transform it, and writes atomically (per key), retrying on conflict.

```lua
local DataStoreService = game:GetService("DataStoreService")
local Players = game:GetService("Players")
local store = DataStoreService:GetDataStore("PlayerData_v1")

local function key(player) return "player_" .. player.UserId end

local function load(player)
	local ok, data = pcall(function()
		return store:GetAsync(key(player))
	end)
	if not ok then
		warn("DataStore load failed", data)
		return nil
	end
	return data or { coins = 0, level = 1 }
end

local function addCoins(player, amount)
	local ok, result = pcall(function()
		return store:UpdateAsync(key(player), function(old)
			old = old or { coins = 0, level = 1 }
			old.coins = math.max(0, (old.coins or 0) + amount)
			return old
		end)
	end)
	if not ok then warn("DataStore update failed", result) end
	return ok and result or nil
end
```

## Session locking

Two servers can have the same player only during a teleport or a stale session. If your game moves
players between places, write a lock (`{ serverId, heartbeat }`) in `UpdateAsync`, reject a second
server while the heartbeat is fresh, and release it in `PlayerRemoving` and `BindToClose`. For simple
single-place games, `UpdateAsync` is enough; do not invent a lock you do not need.

## Retries and budget

- Wrap every call in `pcall`; a failed request must not break the join.
- Retry 3–5 times with exponential backoff (`task.wait(2 ^ attempt)`), then keep the player in game
  with a warning rather than kicking them.
- Respect the request budget; do not save every coin change. Save on leave, on a 60–120 s autosave,
  and on `BindToClose`.
- `GetRequestBudgetForRequestType` reports remaining budget; use it for diagnostics.

## BindToClose

```lua
game:BindToClose(function()
	local pending = 0
	for _, player in Players:GetPlayers() do
		pending += 1
		task.spawn(function()
			-- save this player
			pending -= 1
		end)
	end
	local deadline = os.clock() + 25
	while pending > 0 and os.clock() < deadline do task.wait(0.2) end
end)
```

Roblox gives roughly 30 seconds on shutdown. Start all saves first, then wait; do not await them
sequentially.

## GDPR and deletion

`DataStore:RemoveAsync(key)` deletes one key. For user-requested erasure, remove every key that
contains the user id across your stores. Keep an index of stores and key prefixes so this is
possible. Never store email, IP or other personal data in a DataStore key.

## Checklist

- [ ] Loads and saves use `pcall` with bounded retries.
- [ ] Mutable currency/inventory uses `UpdateAsync`, not `SetAsync`.
- [ ] Saves run on leave, autosave and `BindToClose`.
- [ ] Keys are scoped by `UserId`, not username (names change).
- [ ] No personal data; deletion path exists per store.
