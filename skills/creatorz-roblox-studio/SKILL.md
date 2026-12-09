---
name: creatorz-roblox-studio
description: Work inside a connected Roblox Studio through the Creatorz plugin - every studio_* tool, how to explore a place before changing it, paths, values, undo, running Luau in the editor, play tests with server and client probes, screenshots, and what send_to_studio delivers for assets, effects and sounds with their limits. Read first in every Roblox run and whenever something goes into Studio.
---

# Roblox Studio

The Creatorz plugin gives you a plugin's permissions in the user's open place: read and change any instance, write scripts, run Luau in the editor, start play tests and read the Output. Every change you make is recorded as one undo step in Studio, so the user can take it back with Ctrl+Z.

If a tool says Studio is not connected: tell the user to open Roblox in the Creatorz sidebar, install the plugin if needed, and enter the code in Studio's Plugins tab. Then stop.

## The user is watching
Creatorz shows the Studio window live next to the chat, the place's explorer following every change, and each call you make as it happens. Work so it can be followed: select what you are about to change (`studio_select`), frame it (`studio_camera`), make the change, then frame the result. Before a play test, say what it will show.

## Order of work
1. `studio_info`: place name, edit or test mode, selection, camera.
2. **Understand the place.** `studio_explore` (services, then deeper where it matters), `studio_search` by name, class, tag or attribute, `studio_grep` for code, `studio_read_script` for what you will touch, `studio_inspect` for properties. Find the existing framework: where remotes live, how modules are required, naming, folders, whether the game uses a framework (Knit, a custom loader) or plain scripts. Follow it.
3. **Plan** the change in terms of instances and scripts, server and client.
4. **Build**: `studio_create` for instance trees (folders, remotes, GUIs, parts), `studio_write_script` for code, `studio_set` for property changes, `send_to_studio` for what Creatorz made.
5. **Test**: `studio_playtest` with probes, then `studio_output`. Fix and test again until clean.
6. **Look** when it is visual: `studio_screenshot` (optionally `focus` on an instance).
7. **Report** what changed, where, and anything the user must do (publish animations, allow HTTP, set API permissions).

## Paths
Dot paths from the DataModel: `Workspace.Map.Door`, `ReplicatedStorage.Remotes.Hit`, `ServerScriptService.Combat`. A name with a dot goes in brackets: `Workspace["v1.2"]`. The second sibling with the same name is `Name#2`. Services can be written by their name (`Workspace`, `ServerStorage`, `StarterPlayer.StarterPlayerScripts`).

## Values
Tools accept plain JSON and convert it to the property's type:
| Type | Write |
|---|---|
| Vector3, Vector2 | `[x, y, z]`, `[x, y]` |
| CFrame | `[x, y, z]` for a position, or 12 numbers |
| Color3 | `"#ff8800"` or `[255, 136, 0]` |
| BrickColor | `"Bright red"` |
| Enum | `"Neon"` (the item name) |
| UDim2 | `[xScale, xOffset, yScale, yOffset]` |
| NumberRange | `[min, max]` |
| NumberSequence, ColorSequence | `[[t, value], ...]`, `[[t, "#hex"], ...]` |
| Instance reference | its path |
Reads come back typed: `{t: "Vector3", v: [x, y, z]}`, `{t: "Enum", name: "Neon"}`, `{t: "Ref", path}`.

## The tools
| Tool | Use |
|---|---|
| `studio_info` | State, selection, camera. First call. |
| `studio_explore` | Tree under a path; `depth`, `class` filter, `max` nodes |
| `studio_search` | By `name` (part, any case), `class` (with inheritance), `tag`, `attribute` |
| `studio_grep` | Text or Lua pattern in every script, with line numbers |
| `studio_inspect` | Every readable property of an instance, attributes, tags, children by class |
| `studio_set` | Change properties, attributes, tags, name, parent of many instances in one call |
| `studio_create` | Instance trees: `{class, name, parent, properties, attributes, tags, source, children}` |
| `studio_clone`, `studio_delete` | As named; one undo brings things back |
| `studio_read_script` | Source as the editor shows it, whole or a line range |
| `studio_write_script` | Create or change a Script, LocalScript or ModuleScript: `source` for the whole file or `edits` (`find`/`replace`) for exact replacements. Missing scripts are created at the path. Open editor tabs update. |
| `studio_run_luau` | Run Luau in the editor with plugin permissions; returns prints, the returned value and errors with a traceback. One undo step. |
| `studio_playtest` | Start a play (`mode: "play"`, with a character) or run (`"run"`, server only) test for `duration` seconds with `server_code` and `client_code` probes |
| `studio_output` | The Output window: edit, server and client messages, filter by level, source, text |
| `studio_screenshot` | Picture of the Studio window, optionally after framing an instance |
| `studio_camera`, `studio_select` | Show the user something |
| `studio_insert_asset` | Insert a Toolbox or owned asset by id |
| `studio_import_animation` | Exact import of Creatorz clips into a rig: same poses, times, easing, markers; wires the Animator |
| `studio_register_animation` | Temporary id for a KeyframeSequence, for tests in this Studio only |
| `studio_publish_animation` | Opens Roblox's upload window for a KeyframeSequence; the user confirms |
| `studio_undo`, `studio_redo` | Studio's history |
| `send_to_studio` | Asset, effect or sound of this Creatorz project, with `parent` and `position` |

## studio_run_luau
Runs in the editor DataModel, not in a game: there are no players and `RunService:IsRunning()` is false. It is for setup and measurement:
```lua
-- count parts per model under the map, return a table
local out = {}
for _, m in workspace.Map:GetChildren() do
	out[m.Name] = #m:GetDescendants()
end
return out
```
`plugin` is available. Prints and the returned value come back to you. Keep runs short; the default wait is 30 s.

## studio_playtest
The test runs in Studio's own play mode and ends after `duration`. Your probes run inside it:
- `server_code` runs on the server once the test starts. Spawn things, call module functions, fire events, wait, measure, `print` results and `return` a value.
- `client_code` runs on the client in play mode (the player's character exists): press nothing, but you can call client modules, read the GUI, fire remotes as a client would.
```lua
-- server_code: check the damage system end to end
local Players = game:GetService("Players")
local player = Players:GetPlayers()[1] or Players.PlayerAdded:Wait()
local character = player.Character or player.CharacterAdded:Wait()
local dummy = workspace:WaitForChild("Dummy")
local before = dummy.Humanoid.Health
require(game.ServerScriptService.Combat).hit(player, dummy, "Sword")
task.wait(0.2)
print("damage dealt", before - dummy.Humanoid.Health)
return dummy.Humanoid.Health
```
Then `studio_output(source: "server")` and `studio_output(source: "client", level: "warning")`. A test is only clean when there are no errors from your scripts.

## What send_to_studio delivers
| `what` | In Studio |
|---|---|
| `asset`, voxels | A Model: box Parts welded to bones, Motor6D joints, an AnimationController with an Animator, clips as KeyframeSequences in `AnimSaves` |
| `asset`, shapes | The same rig with MeshParts built from EditableMesh, one per material per bone |
| `asset`, imported model, no key | Rigid MeshPart pieces, one per bone; textures baked to vertex colours |
| `asset`, imported model, with an Open Cloud key | Uploaded as a GLB and inserted with skin weights and textures |
| `effect` | An anchored invisible Part with Attachments, ParticleEmitters with textures baked from the effect, PointLights, and a `Play` ModuleScript |
| `sound` | A Sound in `ReplicatedStorage.Creatorz` (or `parent`). Needs an Open Cloud key: Roblox only accepts audio uploaded to an account. |

Without `parent`, assets and effects land in Workspace where the camera looks (or at `position`) and get selected.

### Limits
- An EditableMesh holds 60,000 vertices and 20,000 triangles; bigger parts are split into several MeshParts.
- Voxel assets become one Part per merged box. Above a few thousand parts, hollow the asset or make it smaller.
- Textures and meshes are uploaded with the user's account (Studio may ask them to allow it). Roblox moderates uploads and can refuse one: report the message, do not retry in a loop.
- `studsPerVoxel` of the project sets the scale, 0.25 by default: a 32-unit character is 8 studs. An R15 avatar is about 5.5 studs tall.

### Animations
Clips arrive baked at 30 fps as KeyframeSequences and `send_to_studio` wires them automatically. To put a Creatorz clip on another rig, call `studio_import_animation` with the rig path: it rebuilds the exact KeyframeSequence (poses, times, easing, markers, loop, priority), replaces a clip of the same name and attaches the Animation to the Animator. Never re-key the motion yourself, never rebuild it with TweenService, and never approximate it: the authored clip is the only correct source. On an R15 or custom rig, pass `mapping` (`{ CreatorzPart: Motor6DName }`) so the poses reach the right bones; different bone lengths retarget the motion, so say so instead of promising an identical copy.

In this Studio, the import gives temporary ids that work in play tests. For a published game each animation must be uploaded to the user's account: `studio_publish_animation` opens the window, the user confirms, then gives you the id. Say clearly which ids are temporary and which clips still need publishing.

## Reference images

When the brief carries images, they are the specification. Open every one before touching the place, extract the layout, spacing, type sizes, colours and icon choices, then build with CreatorzUI. After building, take a `studio_screenshot` and compare it with the reference; fix the gaps (alignment, padding, contrast, hierarchy) and check again.

Sounds and effects attached to a clip arrive as KeyframeMarkers named after them: `track:GetMarkerReachedSignal("Sword hit")`.

### Effects
`require(effect.Play)()` fires a one-shot effect: bursts, timed emission, light flashes, each layer at its own delay. Looping effects start enabled. Clone the effect Part from storage for each use, place it, play it, and clean it up with `Debris`.

## Never
- Delete, rename or rewrite what the user did not ask you to touch.
- Leave test objects or debug prints in the place.
- Put secrets or API keys in scripts.
