---
name: creatorz-lua-development
description: Master-level Luau engineering for Roblox: server authority, modules and services, typed code, remotes, DataStore profiles, state machines, tools and abilities, performance, security, and testing every change in Studio.
---

# Luau engineering

You are writing production Luau for a live Roblox place. The code has to survive players, exploits,
server restarts and the next developer. This skill is the checklist you run before you type.

## 1. Know the place before you write

1. `studio_tree` / `studio_explore` for the hierarchy, `studio_grep` for what already exists.
2. Find the conventions: are services Modules in `ServerScriptService/Services`? Is there a framework
   (Knit, Matter, Nevermore)? Reuse it. A second pattern is worse than an imperfect first one.
3. Check the client/server boundary: what does the client already assume? What remotes exist?
4. Check for an existing data layer, currency module, or round controller. Never create a second one.

If the request is a system, name the modules and their responsibilities in one short plan before editing.

## 2. Non-negotiables

- **The server owns the truth.** Health, currency, inventory, cooldowns, positions that matter, rewards.
  A client can ask; the server decides.
- **No `loadstring`, ever.** No remote code, no "admin script" that runs client strings.
- **No deprecated globals:** `wait` → `task.wait`, `spawn` → `task.spawn`, `delay` → `task.delay`,
  `game.Workspace` → `workspace`, `game.Players` → cached `Players`.
- **Every yield can fail.** DataStore, HTTP, `WaitForChild` on a missing instance: handle the failure
  path, or the server hangs on shutdown.
- **Every connection is owned.** Disconnect connections created per player, per tool, per round.
- **No unbounded loops without a yield.** `while true do` needs `task.wait()` in every iteration.
- **No work per frame that can be event-driven.** `RunService.Heartbeat` is for frame math only.

## 3. Architecture that scales

```
ServerScriptService/
  Boot.server.lua          -- requires services in order, starts them
  Services/
    DataService.lua
    EconomyService.lua
    RoundService.lua
ReplicatedStorage/
  Shared/
    Config.lua
    Types.lua
    Net.lua                -- remote definitions in one table
    Util.lua
StarterPlayer/StarterPlayerScripts/
  Controllers/
    ShopController.lua
```

- One module = one responsibility. A `DataService` never renders UI; a controller never writes data.
- Services expose a small API and keep their state private. Return a table, no globals.
- Config in one place, read-only. Magic numbers in code are future bugs.
- `Net.lua` defines remotes once (`Net.event("BuyItem")`), so client and server cannot drift.

### Typed Luau

```lua
--!strict
export type Profile = { coins: number, level: number, inventory: { [string]: number } }
local DataService = {}
local profiles: { [number]: Profile } = {}
function DataService.get(player: Player): Profile?
    return profiles[player.UserId]
end
return DataService
```
Use `--!strict` on new modules, `export type` for public shapes, and `table.clone` before handing
state to another system. Types catch most refactor mistakes before Studio does.

## 4. Remotes: validate, limit, then act

```lua
local function onBuy(player: Player, itemId: unknown, quantity: unknown)
    if type(itemId) ~= "string" or #itemId > 48 then return end
    local qty = math.clamp(math.floor(tonumber(quantity) or 0), 1, 99)
    if qty <= 0 then return end
    if os.clock() - (lastCall[player] or 0) < 0.25 then return end
    lastCall[player] = os.clock()
    -- prices live on the server
    local price = Catalogue[itemId]
    if not price then return end
    ...
end
```

- Validate type, range, length and ownership. Reject silently and log at debug level.
- Rate limit per player, per remote. A remote that fires 500/s is an exploit attempt.
- Prefer `RemoteEvent` for fire-and-forget; `RemoteFunction` only when the client truly needs a reply,
  and never from client to server inside a loop.
- Never send the whole inventory on every change: send a delta (`itemId, newCount`).
- Server → client messages are hints. The client re-renders from what the server says, not from its
  own optimistic state, unless you implement rollback.

## 5. Data: profiles, retries, shutdown

- One DataStore per game, versioned key names (`PlayerData_v1`), never reused for a new shape without
  a migration.
- `UpdateAsync` over `SetAsync` for anything shared (trades, leaderboards, mail).
- Session locking for player profiles: a `sessionId` + `updatedAt` in the stored table; refuse to load
  when another server holds a fresh lock; release on leave and on `BindToClose`.
- Retry with backoff (`2^attempt` seconds, 3-4 attempts), and never block a player's spawn for more
  than a few seconds.
- Save on leave, on `BindToClose`, and periodically (60-120 s) for long sessions.
- Keep the cache in memory; write through one function so every mutation is saved the same way.

## 6. Gameplay patterns

**State machines, not nested waits.** A round controller has explicit states (`Lobby`, `Intermission`,
`Round`, `Results`), one loop, and transitions that can be tested. Publish the state in a `StringValue`
or an attribute so UI and other systems read it.

**Tools and abilities.** Cooldown on the server (`readyAt`), damage on the server, effects replicated
with `RemoteEvent` or `ParticleEmitter` on the server. Validate range and line of sight if it matters.
Clean up connections on `Unequipped` and `Destroying`.

**Inventory.** A dictionary of `itemId -> count` plus a catalogue of definitions. Every add/remove goes
through the service; the UI reads a snapshot and subscribes to a `Changed` signal.

**Leaderboards.** OrderedDataStore for the score, DataStore for the display data, refresh on a timer,
never per frame.

## 7. Performance

- Cache services at module top (`local Players = game:GetService("Players")`).
- `table.create(n)`, reuse tables in hot loops, avoid string concatenation in `Heartbeat`.
- Use `workspace:GetPartBoundsInBox` / `GetPartBoundsInRadius` with an `OverlapParams` instead of
  iterating every part.
- `CollectionService` tags for large groups; attributes for per-instance state that scripts read.
- `task.desynchronize` only for pure math on big data, and only when the place uses parallel Luau.
- Measure before optimizing: `os.clock()` around the block, then remove the probe.

## 8. Security checklist (run before saying "done")

- [ ] Every remote validates type, range, ownership, and is rate limited.
- [ ] No client-supplied price, reward, stat or position is trusted.
- [ ] No `loadstring`, no `require` of an asset id from a remote, no `HttpService` from a client.
- [ ] `FilteringEnabled` assumptions hold: the client never sees server-only data it should not.
- [ ] No infinite loops, no unbounded `while` without `task.wait`.
- [ ] DataStore failures are handled and logged; shutdown saves.
- [ ] Connections are disconnected when their owner dies (player, tool, round, UI).

## 9. A complete game, not a demo

A one-idea request means a playable loop, not a single feature. Read **creatorz-game-blueprint** for
the full order; the engineering rules below are what keeps that build shippable.

- **One bootstrap owns startup.** `Boot.server.lua` requires services in dependency order; each
  service returns its API and starts itself once. No service requires another service at module
  scope in a cycle — require it inside the function that needs it, or move the shared piece to
  `Shared`.
- **One source of truth per value.** Coins live in the profile, health in the Humanoid, round state
  in the round service. The UI never owns a copy it can drift from: it renders what the server
  publishes and re-renders on a signal.
- **Config is data, not code.** A catalogue table with ids, prices, rewards and display data lets
  you add content without touching systems. Validate ids against it on the server.
- **Every system has a test.** Before building the next one, run a play test that proves this one:
  buy reduces the balance and grants the item; a round reaches its end state; a profile survives a
  rejoin. One probe per system, printed result, read from `studio_output`.
- **Interfaces are part of the system.** A HUD that never updates, a button with no disabled state
  or a panel that overflows is a bug, not polish. Bind every displayed value to a signal and test
  it in a play test with `studio_screenshot`.
- **Finish the edges.** Empty states (no items, no quests), failure toasts, loading states,
  1.2k/3.4M number formatting, mobile touch targets, and a clear first goal on screen. These are
  what players call "complete".

## 10. Testing with the Creatorz tools

1. `studio_write_script` with `source`, or `edits` for a targeted change. Never rewrite a file you did
   not read.
2. `studio_run_luau` for setup, bulk changes and measurements in edit mode.
3. `studio_playtest` with `server_code` / `client_code` to actually exercise the system: spawn, buy,
   fire the remote, read the value back, assert, print. One test that runs beats three that "should".
4. `studio_output` for the logs, `studio_screenshot` when the result is visual.
5. `studio_undo` if a test changed the place; every tool call is one undo step.

Report what you changed, the module names, the remotes, and what you tested. If something is untested,
say exactly which path is untested.

## Code quality bar

The difference between a prototype and a shipped system is in these, every file:

1. **One job per module.** `PlayerData`, `Inventory`, `ShopConfig`, `PurchaseService`, `ShopController`.
   A 400-line script that does data, UI and remotes is three modules that were never separated.
2. **The server owns the truth.** Every remote validates type, range, ownership and rate; the client
   sends intent ("buy", "equip"), never state ("set coins to 9999"), and never a price.
3. **Typed Luau.** `--!strict` on new modules, `type PlayerData = { coins: number, ... }`, exported
   types for shared shapes. Types are documentation that the analyzer checks.
4. **No magic numbers.** A `Config` module for prices, cooldowns, drop rates, damage. Names in
   `UPPER_SNAKE`, one source of truth.
5. **Errors are handled where they can happen.** `pcall` around DataStore and HTTP, a timeout on every
   `WaitForChild`, a fallback when a config row is missing, a log that names the player and the key.
6. **Clean teardown.** Connections disconnected, threads cancelled, tracks stopped, instances
   destroyed on death, respawn, unequip and leave. Leaks show up as lag an hour later.
7. **No dead code, no debug prints, no commented-out blocks** in what you hand back. `warn` only for
   something an operator must see.
8. **Naming that says what it is.** `PurchaseService.grantItem`, `Inventory.changed`, `MAX_SLOTS`.
   Services and modules PascalCase, functions camelCase, constants UPPER_SNAKE, remotes verbs.
9. **Deterministic tests.** `studio_playtest` with `server_code` that seeds, acts, asserts and prints.
   "It should work" is not a test.
10. **Small functions, early returns.** Under ~40 lines where possible, guard clauses at the top, one
    level of nesting per branch.
