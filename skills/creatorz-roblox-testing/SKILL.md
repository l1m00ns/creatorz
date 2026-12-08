---
name: creatorz-roblox-testing
description: Test Roblox changes properly: play solo, server/client paths, assertions, edge cases and a release checklist.
---

# Testing Roblox changes

Docs: https://create.roblox.com/docs/studio/testing-modes · https://create.roblox.com/docs/reference/engine/classes/TestService

## Test the real topology

Studio's **Play** runs a local server and a local client; **Run** runs only the server. A bug that
only appears on the client (input, camera, UI, replication) needs Play, not Run. For multi-player
behavior use **Start Server + Players** (2 players) and test the second client, not only the host.

## What to test

- Fresh join: character spawns on solid ground, UI appears, no error in Output.
- Respawn and death: state resets, temporary instances are cleaned, no duplicate connections.
- Remote abuse: fire a remote with wrong types/values from the command bar; the server must reject.
- Data: leave and rejoin; the saved value is correct; a failed DataStore does not kick.
- Edge cases: zero players, one player, maximum players, a player leaving mid-round.
- Mobile: touch controls, smaller viewport, UI safe area.

## Assertions

For pure modules, write a small test runner in `ServerScriptService` or run it from the command bar:

```lua
local function expect(condition, message)
	if not condition then
		error("FAIL: " .. message, 2)
	end
end

expect(Inventory.new(player, 2):add("sword", "Iron Sword", 1) == true, "first item fits")
expect(Inventory.new(player, 2):add("a", "A", 1) and true, "second item fits")
```

Use `--!strict` on tested modules; type errors catch many bugs before runtime. `TestService:Message`
prints a test summary in Studio. For larger suites, a community runner such as TestEZ is common; keep
the tests runnable from the command bar without plugins.

## Reading failures

- The Output window shows the stack trace and the script/line.
- `studio_output` (Creatorz) returns the same logs after a run.
- A red error in a `Script` stops that script; other scripts keep running. Fix the first error before
  chasing later ones.
- `warn` is not an error; do not ship a feature with warnings that indicate failed loads.

## Release checklist

- [ ] Play solo and 2-player server tested.
- [ ] Output clean (no red errors, no repeated warnings).
- [ ] Data survives a rejoin.
- [ ] Remote rejects malformed input.
- [ ] Mobile viewport checked.
- [ ] The feature works after a fresh server start, not only after a hot reload.
