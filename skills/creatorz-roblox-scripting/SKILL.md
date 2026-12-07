---
name: creatorz-roblox-scripting
description: Write correct, secure, idiomatic Luau for Roblox games through the Creatorz plugin - where code lives, client and server, RemoteEvents with server validation and rate limits, modules, typed Luau, animations with Animator and markers, Creatorz effects and sounds wired to gameplay, tools and hit detection, data with DataStoreService, tweens and GUI, performance, and testing each system with studio_playtest. Read in every Roblox run that writes code.
---

# Roblox scripting

Write code that a senior Roblox engineer would merge: small modules, clear names, the server in charge, no warnings in Output.

## Where code lives
| Container | Runs | Holds |
|---|---|---|
| `ServerScriptService` | Server | Scripts and server modules: game rules, damage, data, spawning |
| `ServerStorage` | Nothing, server-only storage | Templates the server clones (effects, enemies, maps) |
| `ReplicatedStorage` | Shared storage | Shared modules, RemoteEvents, assets both sides need |
| `StarterPlayer.StarterPlayerScripts` | Client, once per player | Client controllers: input, camera, effects, UI logic |
| `StarterPlayer.StarterCharacterScripts` | Client, per character | Scripts that live on the character |
| `StarterGui` | Client | ScreenGuis and their LocalScripts |
| `Workspace` | Both see it | The world. Avoid scripts here unless the object owns its behaviour |

Use `Script` for server, `LocalScript` for client, `ModuleScript` for everything reusable. A Script with `RunContext: "Client"` can live in ReplicatedStorage for client code that must not be copied into each player.

## The server owns the truth
Clients can be modified by exploiters. Everything that matters (health, currency, inventory, cooldowns, hits) is decided on the server.
- A client asks; the server checks and acts.
- Validate every argument a RemoteEvent receives: type, range, ownership, distance, cooldown.
- Never trust a client-sent position, damage amount or target without checking it against server state.
- Rate-limit remotes per player.

```lua
--!strict
-- ServerScriptService/Combat (ModuleScript)
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Remotes = ReplicatedStorage:WaitForChild("Remotes")
local Swing = Remotes:WaitForChild("Swing") :: RemoteEvent

local COOLDOWN = 0.45
local REACH = 7
local DAMAGE = 20

local lastSwing: { [Player]: number } = {}

local Combat = {}

function Combat.hit(player: Player, target: Model, weapon: string)
	local character = player.Character
	local root = character and character:FindFirstChild("HumanoidRootPart") :: BasePart?
	local humanoid = target:FindFirstChildOfClass("Humanoid")
	local targetRoot = target:FindFirstChild("HumanoidRootPart") :: BasePart?
	if not root or not humanoid or not targetRoot or humanoid.Health <= 0 then
		return
	end
	if (root.Position - targetRoot.Position).Magnitude > REACH then
		return
	end
	humanoid:TakeDamage(DAMAGE)
end

Swing.OnServerEvent:Connect(function(player: Player, target: unknown)
	local now = os.clock()
	if now - (lastSwing[player] or 0) < COOLDOWN then
		return
	end
	lastSwing[player] = now
	if typeof(target) ~= "Instance" or not target:IsA("Model") then
		return
	end
	Combat.hit(player, target, "Sword")
end)

Players.PlayerRemoving:Connect(function(player)
	lastSwing[player] = nil
end)

return Combat
```
Something must `require` a server module for it to run: one `Script` in ServerScriptService that requires the systems in order is a clean entry point.

## Style
- `--!strict` at the top and type annotations on public functions.
- `game:GetService("X")` at the top, never `game.X`.
- `WaitForChild` across the client and server boundary and for things that replicate; direct indexing for things the same script created.
- `task.wait`, `task.spawn`, `task.delay`, `task.defer`; never `wait`, `spawn`, `delay`.
- Constants in UPPER_CASE at the top, so designers can tune them.
- Disconnect connections and clean up per-player tables on `PlayerRemoving`.
- No global variables, no `_G`. Share through modules.
- Name instances clearly; group remotes in `ReplicatedStorage.Remotes`.

## Remotes
- `RemoteEvent` for fire-and-forget, `RemoteFunction` only client to server when the client needs an answer (never server to client: a client can hang it).
- `UnreliableRemoteEvent` for frequent cosmetic data (positions for effects).
- Create remotes with `studio_create` in edit mode instead of at runtime, so both sides find them.

## Animations
```lua
local animator = humanoid:FindFirstChildOfClass("Animator") or Instance.new("Animator", humanoid)
local animation = Instance.new("Animation")
animation.AnimationId = "rbxassetid://" .. ANIMATION_ID
local track = animator:LoadAnimation(animation)
track.Priority = Enum.AnimationPriority.Action
track:Play(0.1)
track:GetMarkerReachedSignal("Sword hit"):Connect(function()
	-- the hit frame: play the effect and the sound, ask the server for the hit
end)
```
- Load tracks once and reuse them; do not call `LoadAnimation` every time.
- Player character animations are played on the client (they replicate). NPC animations on the server.
- A rig sent from Creatorz has an `AnimationController` with an `Animator`, and its clips in `AnimSaves`. Until the user publishes them, use `studio_register_animation` for tests and say the ids are temporary.
- Markers from Creatorz clips carry the names of the attached sounds and effects.

## Effects and sounds from Creatorz
Keep templates in storage and clone them per use:
```lua
local Debris = game:GetService("Debris")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Effects = ReplicatedStorage:WaitForChild("Effects")

local function playEffect(name: string, at: CFrame, lifetime: number?)
	local effect = Effects:WaitForChild(name):Clone() :: BasePart
	effect.CFrame = at
	effect.Parent = workspace
	require(effect:WaitForChild("Play"))()
	Debris:AddItem(effect, lifetime or 4)
end

local function playSound(name: string, parent: Instance)
	local sound = ReplicatedStorage.Creatorz:WaitForChild(name):Clone() :: Sound
	sound.Parent = parent
	sound:Play()
	sound.Ended:Once(function()
		sound:Destroy()
	end)
end
```
- Cosmetic effects belong on the clients: the server fires a remote to all clients (`FireAllClients`) with what and where, each client plays it. This keeps the server light and the effect smooth.
- Parent a sound to the part that makes it for 3D falloff (`RollOffMaxDistance`), or to `SoundService` for UI sounds.
- Group sounds with `SoundGroup`s (SFX, Music, UI) so a settings menu can change volumes.

## Tools and hit detection
- A `Tool` in `StarterPack` with a `Handle`. `Activated` on the client plays the swing and fires the remote; the server validates and applies.
- Hit detection: `workspace:GetPartBoundsInBox` or a `Shapecast`/`Raycast` from the weapon on the server at the hit marker time, with `OverlapParams` excluding the attacker. `Touched` is unreliable for fast weapons.

## Data
```lua
local DataStoreService = game:GetService("DataStoreService")
local store = DataStoreService:GetDataStore("PlayerData_v1")
-- load with pcall and retries on PlayerAdded, save on PlayerRemoving and game:BindToClose
```
- Always `pcall` DataStore calls, retry with backoff, and never overwrite good data with a failed load.
- Use `UpdateAsync` when concurrent writes are possible.
- In Studio, DataStores need "Enable Studio Access to API Services" in Game Settings: tell the user if a test fails on that.

## Movement, tweens, physics
- `TweenService` for doors, platforms, UI. Tween anchored parts or use `AlignPosition`/`AlignOrientation` for physics.
- Set `NetworkOwner` on server-controlled physics (`part:SetNetworkOwner(nil)`).
- `CollisionGroup`s for what collides with what.
- `CollectionService` tags for many similar objects (all doors, all coins): one script handles every tagged instance, including ones added later.

## GUI
- Build interfaces with CreatorzUI (`studio_ui_kit`, then **creatorz-roblox-ui**): themed components, Lucide icons, motion and device scaling are done. Do not hand-build grey frames.
- The LocalScript that builds the interface lives in StarterPlayerScripts and reads state the server replicates (attributes on the player, or a remote).
- Buttons ask the server through a remote; the server answers with the new state, and the UI shows it (`Currency:Set`, a toast).

## Performance
- No `while true do` loops without a yield; prefer events. For per-frame work use `RunService.Heartbeat` (server) or `RenderStepped`/`BindToRenderStep` (client, camera only).
- Cache `FindFirstChild` results, avoid `GetDescendants` in loops.
- Stream big worlds with `StreamingEnabled`; do not assume distant parts exist on the client.
- Pool frequently created objects (projectiles, effects).

## Testing each system
After writing a system, test it with `studio_playtest`:
1. A `server_code` probe that exercises it the way the game would (spawn, call, fire, wait) and prints measurable results.
2. A `client_code` probe when the client side matters (GUI exists, remote fires, animation loads).
3. `studio_output` for errors and warnings from both sides.
4. Fix and test again until the output is clean and the numbers are right.
Remove test-only objects afterwards. Leave the place as the user would want to find it.
