# Creatorz 3.0.1 — Studio 3.0

Designz becomes a real design studio, the agent can act on the Roblox account through Open Cloud,
the MCP server exposes the skills and prompts, animations import into any rig, Freebuff is a
first-class agent, and every project can hold several models.

## New

- **Designz studio.** A 1280×720 artboard with layers, multi-selection, align and distribute,
  undo/redo, rulers, zoom, pan, snapping and preview. 1,600+ searchable Lucide icons, 84 fonts,
  30 interface blocks, 26 gradients, shadows, glows, strokes and blur. Export to Luau (UIGradient,
  UICorner, UIStroke, frames for shadow and glow), SVG (real gradients, filters and icon paths) and
  JSON.
- **Roblox account actions.** `account_status`, `account_cloud`, `account_publish_place`,
  `account_upload_asset`, `account_datastore` and `account_asset_info` run on the user's account
  through Open Cloud with their own key: publish a place, upload assets, read and write data stores,
  change experiences and places. The key's scopes are the limit; `account_cloud` takes `dry_run` to
  show an exact request first.
- **Several models per project.** A project can hold several separate models linked by collection:
  create a new model from the playground switcher or the library, each with its own parts, rig,
  clips, effects and sounds.
- **MCP 2.** Skills exposed as resources (`creatorz://skill/<id>`), five workflow prompts
  (`build-game`, `design-ui`, `audit-place`, `asset-to-studio`, `account-task`), a `CREATORZ_TOOLS`
  filter for focused sessions, and instructions that describe assets, Studio, the account and Designz.
- **Freebuff first-class.** Pinned at the top of Providers and first in the model picker: sign in
  with a freebuff.com account, no API key, and use its free models like Claude, Codex or OpenCode.
- **Fast analysis.** The magnifier in the agent header asks a read-only model what the asset is and
  what to fix next, with at most eight read tools.
- **Animation import that just works.** `studio_import_animation` finds the rig itself when `target`
  is omitted (Studio selection, then the first rig in Workspace with an Animator). The skill covers
  bone mapping, missing bones, verification and publishing.
- **Skills 3.0.** New `creatorz-designz` skill, a Designz-to-CreatorzUI mapping and states checklist
  in `creatorz-roblox-ui`, a UI quality gate reference, a code quality bar in
  `creatorz-lua-development`, animation import troubleshooting, and an interface review checklist in
  `creatorz-quality-review`.

## Improved

- Designz interface: library rail (Layers, Blocks, Icons, Effects, Fonts), live inspector, ruler
  canvas with grid and preview, keyboard shortcuts (Ctrl Z/Y/D/A, arrows, Delete).
- Roblox Studio plugin: animation import auto-detects the rig; live place and selection info;
  undo/redo/copy log; reconnection survives an expired token. Repackaged in the app.
- Model picker and Providers: Freebuff sits above the local agents with its account and model count,
  Providers pins it first, and the catalog keeps its free models.

## Removed

- **Approval dialogs.** Creatorz no longer stops tool calls on an approval dialog. Account actions
  run directly with the Open Cloud key; the scopes chosen on Creator Hub are the permission
  boundary, and `dry_run` remains for inspecting a destructive request.

---

App, Tauri bundle, plugin and installer all report 3.0.1.
