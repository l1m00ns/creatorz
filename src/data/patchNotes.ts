export type ChangeTag = "new" | "improved" | "fixed" | "perf" | "security" | "breaking";

export interface Change {
  title: string;
  detail: string;
  tag: ChangeTag;
}

export interface ReleaseSection {
  title: string;
  items: Change[];
}

export interface Release {
  version: string;
  date: string;
  name: string;
  summary: string;
  sections: ReleaseSection[];
}

export const CURRENT_VERSION = "3.0.3";
export const CURRENT_VERSION_KEY = "creatorz.seenVersion";

export const RELEASES: Release[] = [
  {
    version: "3.0.3",
    date: "2026-12-10",
    name: "Clean installer, real auto-update",
    summary: "The custom setup app is gone for good: releases are the standard Tauri MSI/NSIS, and the built-in updater now points at l1m00ns/creatorz, downloads the newest release asset and runs it — with progress, fallbacks and a release-notes view.",
    sections: [
      {
        title: "Install & updates",
        items: [
          { tag: "breaking", title: "Custom installer removed", detail: "The standalone installer/ app is deleted completely — folder, build scripts and gitignore leftovers. Releases are just the Tauri MSI and NSIS setup attached to a GitHub release." },
          { tag: "breaking", title: "Freebuff removed", detail: "Freebuff support is gone entirely: backend login/session, the first-class agent and picker entries, the MCP bridge and the catalog provider are all deleted. Existing installs on Freebuff fall back to the default agent and lose the stored connection on load." },
          { tag: "fixed", title: "Play tests can be stopped, and the bridge no longer cuts mid-run", detail: "A play test used to run out its full duration no matter what — the server waited the whole clock even after the probe answered, and client code still waiting on an event held the test forever. duration is now a maximum: a finished server probe ends the test at once, and the agent can end any test early with the new studio_stop_playtest tool (the UI has a Stop button next to the running test too; plugin 2.2.0). The infamous 'bridge cuts in the middle of the run' is fixed at its roots: the bridge now waits longer than every timeout in the webview instead of answering 504 after 120 s while the job was still happily running (and the MCP server no longer retries a timed-out call, which re-executed changes), and the Studio link tolerates a frozen editor during long tests instead of declaring a healthy plugin dead after 90 s of silence." },
          { tag: "improved", title: "Assets are built in Creatorz, never forged in Studio", detail: "A hard policy with three locks: the agent briefs and completion gates now forbid building geometry as raw Parts/Models in Studio — every asset is built in the Creatorz modules (voxel / low-poly / normal), judged with render_views, and arrives with send_to_studio. The tools refuse it too: studio_create rejects Part/MeshPart/WedgePart/CornerWedgePart/UnionOperation/NegateOperation/Model anywhere in the tree, and studio_run_luau refuses Instance.new of those classes before anything reaches Studio. The plugin enforces the same refusal as a last resort (plugin 2.1.1). Terrain, scripts, remotes, GUI, folders, SpawnLocation, and moving/cloning/tagging Creatorz-sent assets stay allowed, so maps are dressed from a kit of real Creatorz assets instead of forged boxes." },
          { tag: "new", title: "Plugin: terrain, outline, audit & bounds", detail: "The Creatorz plugin gains first-class place scans and terrain work (plugin 2.1.0): studio_outline (counts by class/material/tag, bounds, heaviest folders), studio_place_audit (spawns, misplaced scripts, unanchored parts, tiny parts, non-colliding ground slabs, empty GUI text, terrain variance), studio_bounds, studio_terrain (read counts, height grid, fill_block/ball/cyl, clear, smooth), studio_tags (list and bulk add/remove/set), plus studio_open_script and studio_wire_animations exposed to the agent. Every scan is one bounded pass; every write is still one Studio undo step." },
          { tag: "new", title: "Agent routing, gates & run memory", detail: "The brief router now reads the user's words and forces the matching skills to be read before acting (maps, rigging, UI, sounds, effects, scripts, performance...). Mandatory verification gates are injected into every run (playtest/output/screenshot for Roblox, validate for assets, render for sounds and effects) — a check that was not run may not be claimed. Cheap scans come first and runs carry a visible tool-call budget warning at 120 calls. Each finished run is journaled in the saved context: status, tool calls, duration, error and skills read, so the next session knows exactly how the last one ended." },
          { tag: "new", title: "Map creation & coherence skills", detail: "Three new bundled skills teach the agent to build whole Roblox maps properly: creatorz-level-layout (the one-page plan — zones, ranked routes, landmarks, sightlines, budget — written before any geometry), creatorz-map-creation (terrain first, then blockout, a small kit of repeated prop variants, dressing to the horizon, lighting and audio, and a playtest walk-test), and creatorz-map-coherence (the identity sheet — palette, materials, scale anchors, light/fog, signage, audio — plus a drift audit that gates every finished map). The MCP server gains a build-map prompt and a Maps & coherence instructions section, the agent briefs now start map jobs with the plan and identity sheet, and a new @map mention routes map requests straight to the right workflow." },
          { tag: "new", title: "Auto-update from l1m00ns/creatorz", detail: "The release repository defaults to l1m00ns/creatorz (existing installs on the old placeholder migrate automatically). The updater detects the latest published release, picks the MSI asset for this exact version (falling back to any Creatorz MSI, then the NSIS setup), downloads it with live progress, and launches it. A missing release asset, a 404 or a network failure degrade to a clean message instead of a broken banner." },
          { tag: "improved", title: "Release notes in the update banner", detail: "The banner now shows the new version, then renders the release body as Markdown so you can read what changed before installing." },
          { tag: "fixed", title: "Update banner reliability", detail: "Asset matching is case-insensitive on the exact Creatorz_<version>_x64_en-US.msi name first, then the family patterns; the six-hour check throttle and dismiss-by-tag behaviour are unchanged." },
        ],
      },
      {
        title: "Carried over from 3.0.2",
        items: [
          { tag: "new", title: "Picturz Studio", detail: "A full visual editor beside the code tab: drag/resize on canvas, named layers with hide/reorder, properties panel, templates, undo/redo — same deterministic canvas spec." },
          { tag: "new", title: "Borrow between your models", detail: "borrow_list + borrow_from_project copy parts, regions, animations or sounds from other Library models you own; the source is never modified." },
        ],
      },
    ],
  },
  {
    version: "3.0.2",
    date: "2026-12-10",
    name: "My Stuff, Picturz & Library",
    summary: "Picturz renders exact images from a scene spec (canvas, no SVG), My Stuff is one searchable home for notes, packs and renders, custom skill packs import automatically, and the MCP toolset grows to cover everything.",
    sections: [
      {
        title: "New",
        items: [
          { tag: "new", title: "Picturz Studio — a real visual editor", detail: "Picturz grows a full studio beside the code tab: drag shapes on the canvas, resize from the corner handle, reorder/named/hide layers, align to the canvas, edit colours, rotation, opacity, shadows and text in the properties panel, snap to grid, undo/redo (Ctrl+Z), templates and presets, then render & save or download the PNG. Coordinates stay 0–1 fractions, so designs rescale to any size." },
          { tag: "new", title: "Borrow from your other models", detail: "The agent can now take elements from models you already own: borrow_list inventories another Library model, borrow_from_project copies a whole part (voxels, shapes, children, pivots), a voxel region, an animation (tracks remapped — borrow the part first) or a sound into the current build. The source model is never touched. A new borrow-asset MCP prompt and the creatorz-borrow skill teach the workflow." },
          { tag: "new", title: "Picturz — exact images, properly", detail: "A real canvas engine now renders a declarative scene spec (gradients, measured wrapping text, shapes, seeded grain, vignette) to PNG. Coordinates are pixels or 0–1 fractions, so one spec renders at any preset: roblox-thumb, youtube-thumb, og, icon, gui-16x9, story-9x16, post-4x5, avatar, model-card, banner. Same spec, same pixels, every time. SVG and legacy scenes still work as compat." },
          { tag: "new", title: "My Stuff tab", detail: "Notes, imported packs (SFX and asset zips), projects and Picturz renders in one place, searchable. @mystuff digs through it: the agent pulls real items, reads them and answers from what actually exists." },
          { tag: "new", title: "Custom skill packs", detail: "Import a .zip or a folder of skills (Skills → Library → Custom skills, or the skills_import_pack tool). They install automatically, merge into every agent workspace (.claude/skills + .agents/skills) on the next run, and are readable by the agent and as MCP resources." },
          { tag: "new", title: "Lih Folt Vault V2 in Library", detail: "The Library tab downloads the ~1.40 GB vault with live progress, speed, ETA and resumable pause, extracts it and installs its 22 skills into every agent workspace. skills_list_custom and vault_status expose it to MCP clients." },
          { tag: "new", title: "Four complete game systems as skills", detail: "creatorz-roblox-anticheat: server-authoritative movement/remote validation with a weighted strike system that's engineered against false positives (no auto-kick on one signal, tuning by log-only mode first). creatorz-custom-chat: TextChatService channels (general/team/trade/system), commands with server permissions, filtering compliance and moderation hooks. creatorz-nametags: BillboardGui nameplates with rank icons, level, health bars, team colours and distance culling. creatorz-github-tools: download and use GitHub release tools safely through the integrated downloader — plus the new github_tool_download agent tool that picks the right Windows asset for you." },
          { tag: "improved", title: "Your Discord Client ID is really yours", detail: "The sign-in Client ID field no longer comes pre-filled with the Creatorz app: it's empty by default and takes YOUR Discord application's ID (Settings → Account, or the setup panel on the sign-in screen). Leave it empty and Creatorz falls back to the official app so sign-in still works." },
          { tag: "new", title: "MCP: everything, everywhere", detail: "New tools: skills_import_pack, skills_list_custom, skills_read, vault_status, notes_manage, packs_manage, picturz_list, app_navigate, app_status, library_inspect_file — plus custom and vault skills as resources and two new prompts (exact-image, skill-pack). Long operations get proper timeouts on the bridge." },
          { tag: "new", title: "Naming & organization skill", detail: "A bundled agent skill (creatorz-naming) teaches clean Studio/file naming, versioning and where everything lives, so files, instances and renders land tidy by default." },
          { tag: "new", title: "Conversation rewind", detail: "Every agent message carries a rewind button: conversation history rolls back to that point without reverting a single voxel or Studio change." },
          { tag: "new", title: "ForgeGUI over the proxy", detail: "Generations save with their real format (png, jpg, mp3, glb…), audio and model outputs stop being forced to .png, and the Picturz gallery shows the true type of every file." },
        ],
      },
      {
        title: "Improved",
        items: [
          { tag: "improved", title: "Boot screen, polished", detail: "The staged boot gains life: the wordmark assembles letter by letter with an accent rule under it, the mark is orbited by a counter-rotating ring and floating voxels, the step list is numbered and highlighted while active, and the frame corners plus a version/percent footer finish the composition. Real progress, same steps." },
          { tag: "improved", title: "Pack audio you can hear", detail: "A sound built from a pack file now stores its real samples and plays verbatim in Soundz, instead of a silent placeholder layer." },
          { tag: "improved", title: "Model import, seriously", detail: "studio_import_file now always returns the file's contents first — even when the import itself fails — under a clean derived name (cleanImportName). The .rbxmx tree fallback carries Rect and NumberRange properties, wraps multi-root files in a Folder, dedupes its notes, and reads library_inspect_file on any file before you import it." },
          { tag: "improved", title: "Picturz page", detail: "The Studio writes a spec as JSON with a live preview (debounced, sequential), auto-preview toggle, and a gallery with real format badges and downloads. No more SVG textarea." },
          { tag: "improved", title: "MCP instructions", detail: "The server now describes My Stuff, Picturz, skill packs and the vault for every connected client, so external agents find the right tool first try." },
        ],
      },
    ],
  },
  {
    version: "3.0.1",
    date: "2026-12-09",
    name: "Studio 3.0",
    summary: "Designz becomes a real design studio, the agent can act on the Roblox account through Open Cloud, the MCP server exposes the skills and prompts, animations import into any rig, and every project can hold several models. The approval dialog is gone.",
    sections: [
      {
        title: "New",
        items: [
          { tag: "new", title: "Designz studio", detail: "1280×720 artboard with layers, multi-selection, align and distribute, undo/redo, rulers, zoom, pan, snapping and preview. 1,600+ searchable Lucide icons, 84 fonts, 30 interface blocks, 26 gradients, shadows, glows, strokes and blur. Export to Luau (UIGradient, UICorner, UIStroke, frames for shadow and glow), SVG (real gradients, filters and icon paths) and JSON." },
          { tag: "new", title: "Roblox account actions", detail: "account_status, account_cloud, account_publish_place, account_upload_asset, account_datastore and account_asset_info run on the user's account through Open Cloud with their own key: publish a place, upload assets, read and write data stores, change experiences and places. The key's scopes are the limit; account_cloud takes dry_run to show an exact request first." },
          { tag: "new", title: "Several models per project", detail: "A project can hold several separate models, linked by collection: create a new model from the playground switcher or the library, each with its own parts, rig, clips, effects and sounds, and open any of them in one click." },
          { tag: "new", title: "MCP 2", detail: "The MCP server exposes every skill as a resource (creatorz://skill/<id>), five workflow prompts (build-game, design-ui, audit-place, asset-to-studio, account-task), a CREATORZ_TOOLS filter for focused sessions, and instructions that describe assets, Studio, the account and Designz." },
          { tag: "new", title: "Fast analysis", detail: "The magnifier in the agent header asks a read-only model what the current asset is and what to fix next, with at most eight read tools, so it costs little and never changes the asset." },
          { tag: "new", title: "Animation import that just works", detail: "studio_import_animation now finds the rig itself when target is omitted (the Studio selection, then the first rig in Workspace with an Animator). The skill documents bone mapping, missing bones, verification and publishing. Clips are imported exactly as authored, never re-keyed." },
          { tag: "new", title: "Skills 3.0", detail: "New creatorz-designz skill (design system, blocks, effects, handoff, cloning), a Designz-to-CreatorzUI mapping and states checklist in creatorz-roblox-ui, a code quality bar in creatorz-lua-development, an animation import troubleshooting section, and an interface review checklist in creatorz-quality-review." },
        ],
      },
      {
        title: "Improved",
        items: [
          { tag: "improved", title: "Designz interface", detail: "A library rail (Layers, Blocks, Icons, Effects, Fonts), a live inspector with layer, type, border, effects and order, a ruler canvas with grid and preview, and keyboard shortcuts (Ctrl Z/Y/D/A, arrows, Delete)." },
          { tag: "improved", title: "Roblox Studio plugin", detail: "Animation import auto-detects the rig, the widget keeps live place and selection info, undo/redo/copy log stay one click away, and reconnection survives an expired token. The plugin is repackaged in the app." },
          { tag: "improved", title: "Model picker and Providers", detail: "The picker and Providers page were reorganized around the connected agents and catalog providers." },
        ],
      },
      {
        title: "Removed",
        items: [
          { tag: "breaking", title: "Approval dialogs", detail: "Creatorz no longer stops tool calls on an approval dialog. Account actions run directly with the Open Cloud key; the scopes chosen on Creator Hub are the permission boundary, and dry_run remains for inspecting a destructive request." },
        ],
      },
    ],
  },
  {
    version: "2.0.2",
    date: "2026-12-09",
    name: "Surface & presentation",
    summary: "A rebuilt Normal mode, complete procedural textures, Visualz presets, a two-tab Model/Video export, exact animation import, reference images and an offline-capable setup.",
    sections: [
      {
        title: "New features",
        items: [
          { tag: "new", title: "Normal mode rebuilt", detail: "Studio environment lighting, soft shadows, ACES tone mapping, automatic chamfers on boxes, smoother defaults and crisp custom meshes: the render the agent judges is finally the render you see." },
          { tag: "new", title: "Complete procedural textures", detail: "create_texture writes a colour map and a matching normal map from a preset (wood, metal, stone, fabric, leather, scales, rust, circuit, lava, custom layers…), apply_texture places it with UV repeats. Maps travel in GLB and the Open Cloud path to Roblox." },
          { tag: "new", title: "Visualz presets", detail: "Ten tuned starting points — slash, impact, explosion, heal, portal, fire, rain, aura, muzzle, shockwave — that the agent scales, recolours and refines instead of shipping a generic effect." },
          { tag: "new", title: "Export: Model and Video", detail: "The export dialog now has two tabs. Video picks 16:9 720p/1080p, square or vertical, the fps and seconds per animation, then records the title, every clip with its effects and the end card automatically." },
          { tag: "new", title: "Exact animation import", detail: "studio_import_animation rebuilds a Creatorz clip with its exact poses, times, easing and markers, then wires it to the rig's Animator. The agent no longer recreates animations by hand." },
          { tag: "new", title: "Reference images", detail: "Attach screenshots or mockups in the composer: the agent opens them and clones layout, spacing, type and colours instead of approximating." },
          { tag: "new", title: "Detail precision", detail: "Draft, Standard, High (default) and Ultra. Every asset gets a real detail pass, and higher precision adds passes, close-up renders and stricter validation." },
          { tag: "new", title: "Google Antigravity bridge", detail: "Writes ~/.gemini/config/mcp_config.json (mcpServers) as documented; App, IDE and CLI start from the same file." },
          { tag: "new", title: "Offline setup", detail: "The custom installer uses a copy of the MSI shipped next to it when present, and only downloads from GitHub when it is missing. Checksum, install folder, shortcuts and progress stay." },
        ],
      },
      {
        title: "Fixes & polish",
        items: [
          { tag: "improved", title: "Detailed by default", detail: "The agent's instructions now require secondary forms, trims, seams, material breakup and functional details before it can call an asset finished." },
          { tag: "improved", title: "Skills for the new surface pass", detail: "Normal modeling, PBR materials, texturing, Visualz and mesh export now document chamfers, studio lighting, procedural maps, VFX failure modes, presets and the Model/Video export split." },
          { tag: "fixed", title: "Video recorder startup", detail: "The recorder now waits for MediaRecorder to start before painting frames, so a short or high-resolution presentation cannot come out as an empty WebM. The time estimate also follows the title/end card switches." },
          { tag: "fixed", title: "Texture UV repeats", detail: "Texture repeats are clamped to 0.01–64 on both create_texture and apply_texture, preventing invalid UV scales from reaching the renderer." },
          { tag: "fixed", title: "Version everywhere", detail: "App, Tauri bundle, plugin and installer all report 2.0.2; the updater compares against the same number." },
        ],
      },
      {
        title: "Known limits",
        items: [
          { tag: "improved", title: "One model per project", detail: "Multiple models in a single project are not in 2.0.2. Parts can hold several geometries, but the importer still attaches one model per project; the asset-slot design is documented as the next step." },
        ],
      },
    ],
  },
  {
    version: "1.4.0",
    date: "2026-12-08",
    name: "Signature",
    summary:
      "Three signature themes with real 4K backdrops and typefaces, a boot screen worth watching, @studio mentions the agent acts on, a Luau workbench (Codz), a design canvas (Designz), GitHub export and updates, and a standalone installer.",
    sections: [
      {
        title: "Signature themes",
        items: [
          { tag: "new", title: "Vice City '26", detail: "Sunset magenta and chrome, Anton display type, a 4K neon skyline behind translucent panels. GTA VI energy, Creatorz surfaces." },
          { tag: "new", title: "Strawberry Kitty", detail: "Plush pastels, Baloo 2 rounded type and a soft 4K room. Hello Kitty energy without a single borrowed asset." },
          { tag: "new", title: "Webhead", detail: "Comic red and blue, halftone, Bangers display type and a 4K cityscape. Spider-Man energy." },
          { tag: "new", title: "Auto-tune", detail: "Picking a signature theme applies its accent, radius and typeface together; one button restores the intended look after manual edits." },
          { tag: "improved", title: "Wallpaper and typography toggles", detail: "Keep the 4K backdrop, or turn it off for pure surfaces. Display faces never touch body copy, so the UI stays legible." },
        ],
      },
      {
        title: "Boot & identity",
        items: [
          { tag: "improved", title: "New boot screen", detail: "A real staged boot: animated mark, version, the boot step in progress, a checklist that completes as settings, bridge, library and tabs load, and the theme backdrop." },
          { tag: "improved", title: "Provider logos", detail: "Squircle tiles with an inner highlight, a crisp outer ring and a light plate for raster marks. Monochrome logos are masked in theme white; custom endpoints get a graphite tile." },
          { tag: "new", title: "Three accents", detail: "Vice, Sakura and Comic join the palette for people who want the accent without the whole theme." },
        ],
      },
      {
        title: "@studios in the brief",
        items: [
          { tag: "new", title: "Type @visualz, @soundz, @codz…", detail: "An autocomplete in the composer inserts @visualz, @soundz, @animatorz, @modelz, @roblox, @codz, @designz or @web. Enter or Tab accepts, arrows move." },
          { tag: "new", title: "The agent routes itself", detail: "Mentions are not decoration: the task prompt tells the agent which skill to read and which tools to use, in this run, without further instructions." },
        ],
      },
      {
        title: "Codz · Luau",
        items: [
          { tag: "new", title: "A Luau workbench", detail: "Six production templates (DataStore with session lock, validated remotes, round state machine, server-owned Tool, UI shop, typed OOP), static checks, a line-numbered editor and Studio output." },
          { tag: "new", title: "Run in Studio", detail: "Runs the current script through the plugin, as one undo step, and prints what Studio returned or raised." },
          { tag: "new", title: "creatorz-lua-development", detail: "A master skill: server authority, typed Luau, remote validation, profiles, state machines, performance, a security checklist and a testing loop." },
          { tag: "new", title: "Hand to the agent", detail: "One button sends @codz plus the current script to the Roblox agent and opens the studio." },
        ],
      },
      {
        title: "Designz · UI",
        items: [
          { tag: "new", title: "A design canvas", detail: "1280×720 artboard, five layer types, drag and resize, snapping with Shift, layer order, visibility, opacity, radius, stroke, colours and typography." },
          { tag: "new", title: "Four presets", detail: "Game HUD, main menu, item shop and quest tracker, each an editable set of layers rather than a screenshot." },
          { tag: "new", title: "Export", detail: "A complete Roblox LocalScript that builds the ScreenGui (UICorner, UIStroke, fonts, positions), plus SVG and JSON." },
          { tag: "new", title: "Agent tools", detail: "designz_list, designz_add, designz_update and designz_export let the agent build and revise the canvas, then move it into Studio." },
        ],
      },
      {
        title: "GitHub & updates",
        items: [
          { tag: "new", title: "GitHub device flow", detail: "Paste your OAuth App Client ID, approve a code on GitHub, and the token stays on this machine. No client secret, no password." },
          { tag: "new", title: "Push the active asset", detail: "Writes the .crz project, a Markdown summary and the Designz JSON to creatorz/ in the chosen repo and branch, updating existing files." },
          { tag: "new", title: "GitHub releases updater", detail: "Reads the latest release of the repository you configure, compares it with this build and shows a quiet banner with the download link. At most one check every six hours." },
          { tag: "breaking", title: "Standalone installer removed", detail: "Removed in 3.0.3. Releases ship the standard Tauri MSI and NSIS setup only; the updater installs straight from GitHub Releases." },
        ],
      },
      {
        title: "Roblox Studio",
        items: [
          { tag: "new", title: "studio_tree", detail: "One call returns the whole hierarchy — every part, folder, model, script and GUI with paths and classes — and the Roblox brief now starts there." },
          { tag: "improved", title: "Undo and safety", detail: "Each Studio write remains one undo step; the agent is told to read before writing and to test with studio_playtest." },
        ],
      },
      {
        title: "Known limits",
        items: [
          { tag: "improved", title: "Bridge quotas", detail: "There is no universal quota endpoint across agents; the Usage tab tracks Creatorz's own runs and budgets rather than inventing per-client numbers." },
          { tag: "improved", title: "Installer URL", detail: "Removed in 3.0.3 with the custom setup. Publish a GitHub release with the .msi (or the -setup.exe) attached and the updater finds it automatically." },
        ],
      },
    ],
  },
  {
    version: "1.3.0",
    date: "2026-12-08",
    name: "Mission Control",
    summary:
      "Accounts, a bridge for every agent on your machine, token budgets you can see, a settings page that finally fits the app, and a devtools window that shows what the agent is doing while it does it.",
    sections: [
      {
        title: "Account",
        items: [
          { tag: "new", title: "Discord sign-in", detail: "A real OAuth2 flow against a loopback listener owned by the app. Only identify and email are requested; no password ever reaches Creatorz." },
          { tag: "new", title: "Session that survives restarts", detail: "The profile, avatar, name and email are restored at launch, so the app opens signed in." },
          { tag: "new", title: "Account chip in the sidebar", detail: "Avatar, display name, email, today's tokens and runs, with sign-out in one place." },
          { tag: "new", title: "Guest mode", detail: "Continue without an account and keep every studio feature. Sign in later from Settings → Account without losing work." },
          { tag: "security", title: "Token revoked on sign-out", detail: "Signing out calls Discord's revoke endpoint and clears the local session. If the network fails, the local session is cleared anyway." },
        ],
      },
      {
        title: "Bridges & MCP",
        items: [
          { tag: "new", title: "Eleven bridges in one page", detail: "Claude Code, Codex, OpenCode, Devin, GitHub Copilot, VS Code, Claude Desktop, Cursor, Cline, Zed and Windsurf." },
          { tag: "new", title: "Per-client config shapes", detail: "Each bridge writes the schema its client documents: mcpServers, VS Code's servers, Zed's context_servers, OpenCode's mcp.servers local transport." },
          { tag: "new", title: "JSONC-safe merge with backups", detail: "Comments survive in OpenCode and Zed settings, other entries are untouched, and the previous file is copied to *.creatorz.bak before any write." },
          { tag: "new", title: "Install detection", detail: "The page shows whether the client's config file exists, whether creatorz is already configured, and whether its executable is on PATH." },
          { tag: "new", title: "Copy-ready snippets", detail: "Every card offers the complete file to paste by hand, plus a generic stdio snippet for any other MCP client." },
          { tag: "improved", title: "MCP toolset grows", detail: "web_search, search_images and quota_status are now exposed to every connected client, alongside the existing build tools." },
        ],
      },
      {
        title: "Agent & models",
        items: [
          { tag: "new", title: "Fallback model", detail: "Pick a second agent or model. If the first is unavailable, or fails before producing anything, the same brief is retried with the fallback exactly once, and the chat says so." },
          { tag: "improved", title: "Usage accounting per turn", detail: "Every provider turn reports its tokens; the quota ledger converts them to an estimated cost with the catalog price of that model." },
          { tag: "new", title: "Selections become instructions", detail: "Select text anywhere, write a comment, and the next prompt carries the quote and your note as a precise change request." },
          { tag: "improved", title: "Step logging", detail: "Runs, tool calls, HTTP requests, bridge traffic and Studio jobs are recorded in one ring buffer with durations, visible in DevTools." },
        ],
      },
      {
        title: "Token economy",
        items: [
          { tag: "new", title: "Eco mode", detail: "Trims the skill list to the essentials, asks for one batched call per phase, a single render per phase and no re-reading what was just changed." },
          { tag: "new", title: "Quota ledger", detail: "Daily and monthly totals, tokens in and out, estimated spend, and a per-run history. Stored locally, never sent anywhere." },
          { tag: "new", title: "Prompt cost estimate", detail: "Before sending, the composer shows what the run is likely to consume against the budget you configured, with a warning when it crosses half of it." },
          { tag: "new", title: "Prompt enhancement", detail: "A deterministic, offline enhancer that keeps your words and fills only the dimensions you left open: palette, materials, proportions, details, rig and target platform." },
          { tag: "new", title: "Procedural texture patterns", detail: "noise_texture now takes brick, wood, marble, camo, rust, scales, stripes, checker and gradient, with scale and contrast tuned for game distance." },
          { tag: "new", title: "Two new skills", detail: "creatorz-texturing and creatorz-token-economy ship with every agent, so texture passes and cheap runs follow a documented method instead of improvisation." },
        ],
      },
      {
        title: "Web research",
        items: [
          { tag: "new", title: "Reference images for agents", detail: "Openverse (CC-licensed) with Wikimedia Commons as fallback, including author, licence and source page for attribution." },
          { tag: "new", title: "Agents can look at them", detail: "The top images are downloaded and passed to vision models, so the agent matches real proportions instead of remembering them." },
          { tag: "new", title: "Off by default", detail: "A globe button next to the questionnaire toggle enables it per run; Settings → Generation sets the default and the source." },
          { tag: "security", title: "No silent copying", detail: "The rules shipped with the research skill forbid reproducing protected designs and require crediting the author when a reference shaped the asset." },
        ],
      },
      {
        title: "Interface",
        items: [
          { tag: "new", title: "Five themes", detail: "Obsidian, Midnight Blue, Aurora, Nord and Warm Stone, each with its own full surface scale rather than an accent swap." },
          { tag: "new", title: "Appearance that fits you", detail: "Density, base font size and corner radius are settings now, not constants." },
          { tag: "improved", title: "Settings rebuilt", detail: "Tabbed and searchable: Account, Models, Usage, Appearance, Generation, Bridges, Roblox, Developer, Data." },
          { tag: "new", title: "Custom right-click menu", detail: "Tabs, assets in the library and the app background have real actions: duplicate, reveal, open in Studio, close others, copy id." },
          { tag: "new", title: "In-app DevTools", detail: "Ctrl+Shift+I or F12 opens Steps, Network, Agents, State and Perf, with export to JSON for a bug report." },
          { tag: "improved", title: "Composer", detail: "Globe and sparkle buttons for web research and prompt enhancement, pending note chips, and the estimated cost of the next run." },
          { tag: "fixed", title: "Sidebar footer alignment", detail: "Account, model picker and navigation now share one baseline in both expanded and collapsed states." },
        ],
      },
      {
        title: "Performance & reliability",
        items: [
          { tag: "perf", title: "HTTP steps timed", detail: "Every proxied request records status, size and duration, which makes a slow provider obvious instead of guessed." },
          { tag: "fixed", title: "Fallback runs no longer double-log", detail: "The failed attempt is closed before the retry starts, so the chat shows one run per attempt and the tab never sticks on running." },
          { tag: "fixed", title: "Annotations consumed once", detail: "A note is attached to exactly one run, including when that run falls back to another model." },
        ],
      },
    ],
  },
  {
    version: "1.2.0",
    date: "2026-09-18",
    name: "Studios",
    summary: "Animatorz, Soundz and Visualz share one project with models: rigs, clips, sounds and effects in the same timeline.",
    sections: [
      {
        title: "Studios",
        items: [
          { tag: "new", title: "Animatorz", detail: "Import GLB, glTF, FBX, OBJ, STL or PLY, fit a skeleton with heat-diffusion weights, and animate it." },
          { tag: "new", title: "Soundz", detail: "Physical synthesis layers: modal, friction, grains, bubbles, voice and string, rendered to WAV." },
          { tag: "new", title: "Visualz", detail: "GPU particles, shells, ribbons, decals and lights, exported as spritesheets and Roblox emitters." },
        ],
      },
      {
        title: "Roblox",
        items: [
          { tag: "new", title: "Live Studio link", detail: "Explorer, output and every agent change streamed into the app over a loopback bridge with a pairing code." },
          { tag: "improved", title: "One undo step per change", detail: "Studio history stays usable after the agent edits the place." },
        ],
      },
    ],
  },
];

export const TAG_META: Record<ChangeTag, { label: string; tone: "accent" | "ok" | "warn" | "err" | "info" | "violet" }> = {
  new: { label: "New", tone: "accent" },
  improved: { label: "Improved", tone: "info" },
  fixed: { label: "Fixed", tone: "ok" },
  perf: { label: "Faster", tone: "violet" },
  security: { label: "Security", tone: "warn" },
  breaking: { label: "Breaking", tone: "err" },
};
