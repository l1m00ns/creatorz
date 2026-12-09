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

export const CURRENT_VERSION = "2.0.2";
export const CURRENT_VERSION_KEY = "creatorz.seenVersion";

export const RELEASES: Release[] = [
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
          { tag: "improved", title: "Freebuff API", detail: "Freebuff remains an MCP bridge. Its private API is not integrated and per-client quotas are not invented." },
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
          { tag: "new", title: "Standalone installer", detail: "installer/ is its own Tauri app with the Creatorz look: silent MSI download from a URL you set, checksum check, install folder, desktop and Start menu shortcuts, progress and launch." },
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
          { tag: "improved", title: "Freebuff API", detail: "Freebuff stays a first-class MCP bridge. Its private API is not integrated: it is not a documented public interface, and signing in as another client would break without notice." },
          { tag: "improved", title: "Bridge quotas", detail: "There is no universal quota endpoint across agents; the Usage tab tracks Creatorz's own runs and budgets rather than inventing per-client numbers." },
          { tag: "improved", title: "Installer URL", detail: "The installer ships with a placeholder RELEASE_URL in installer/src-tauri/src/config.rs: set it to your release asset before building the setup." },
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
          { tag: "new", title: "Twelve bridges in one page", detail: "Claude Code, Codex, OpenCode, Freebuff, Devin, GitHub Copilot, VS Code, Claude Desktop, Cursor, Cline, Zed and Windsurf." },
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
