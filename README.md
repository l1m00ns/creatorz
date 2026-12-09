# Creatorz

A desktop app for making game assets with an AI agent. No account required: your agent works inside the app with its own tools, and you see each change as it happens. An optional Discord sign-in keeps settings, quotas and studio links across machines.

## Download

Windows installers are attached to the [latest release](https://github.com/l1m00ns/creatorz/releases/latest): `Creatorz_x.y.z_x64-setup.exe` (recommended) or the `.msi`. They are unsigned, so SmartScreen warns once - **More info > Run anyway**.

`installer/` is a separate setup app with the Creatorz look: it downloads the `.msi` from a GitHub release, verifies the checksum when one is set, installs silently with the folder and shortcut options you pick, and shows real progress. Set `RELEASE_URL` and `MSI_FILE` in `installer/src-tauri/src/config.rs`, then `npm run installer`.

| Studio | What it does |
|---|---|
| **Models** | Builds props, characters and buildings as voxels (Pixel), faceted meshes (Low Poly) or smooth PBR meshes (Normal, beta) with studio lighting, soft shadows, automatic chamfers and procedural colour + normal textures. |
| **Animatorz** | Imports GLB, glTF, FBX, OBJ, STL or PLY. Fits a skeleton if there is none, binds the mesh with smooth weights, and animates it. |
| **Soundz** | Designs sound effects from physical models: struck objects by material and shape, friction, debris, liquids, voices, strings. Exports WAV. |
| **Visualz** | Builds effects from GPU particles, animated 3D shells, ribbons, ground marks and lights, on their own or on an animation. Tuned presets (slash, impact, explosion, heal, portal, fire, rain, aura, muzzle, shockwave) are starting points to refine. Exports spritesheets and Roblox emitters. |
| **Roblox** | Shows the connected Roblox Studio live, with its explorer, output and every change the agent makes in it. |
| **Designz** | A 1280×720 UI canvas with layers, drag and resize, four presets, and export to a complete Roblox ScreenGui script, SVG and JSON. |

One project holds the model, its clips, its sounds and its effects. Sounds and effects can be placed on a clip's timeline.

Attach reference images in the composer (button, paste or drag and drop): the agent opens them and clones the layout, spacing, type scale and colours instead of approximating, then checks its result against them. Animations made in Creatorz are imported into Studio exactly as authored with `studio_import_animation` — same poses, times, easing and markers — and wired to the rig's Animator; they are never re-keyed by hand.

Mesh assets can carry complete procedural textures: `create_texture` writes a colour map and a matching normal map from a preset or custom pattern layers, and `apply_texture` places it on shapes with UV repeats. The maps travel in GLB/GLTF and in the Open Cloud GLB path to Roblox; `.rbxmx` Parts and the plugin tree cannot carry them. Export has two tabs: **Model** for every current format, and **Video** for an automatic presentation — pick 16:9 720p/1080p, square or vertical, the frame rate and the time per clip, and Creatorz records the title card, every animation with its effects and the end card.

## Running it

Needs Node 20+ and Rust.

```bash
npm install
```

```bash
npm run app
```

`npm run app:build` makes an installer. `npm run typecheck` checks the types, `npm run test:rust` runs the Rust tests.

## Account, quotas and eco mode

Signing in with Discord is optional and uses only the `identify` and `email` scopes through the authorization code flow with PKCE and a loopback listener owned by the app. The redirect is `http://127.0.0.1:53134/callback`; register that exact URL and enable **Public Client** on the Discord application. No password or Client Secret is stored, and the token stays on the machine. Creatorz ships its own Client ID; replace it in Settings → Account to use another application.

Settings → Usage tracks tokens in and out per provider turn, estimates spend with the catalog price, and lets you set a daily or monthly budget. The composer shows the estimated cost of the next run before you send it. **Eco mode** trims the skill list, asks for one batched call per phase and one render per phase. The sparkle button enhances a brief locally, without spending tokens.

Web research is off by default. The globe button in the composer lets agents find real reference images (Openverse, Wikimedia Commons) with author and licence, and look at them before modelling.

## Mentions, themes and GitHub

Type `@` in the composer to call a studio directly: `@visualz`, `@soundz`, `@animatorz`, `@modelz`, `@roblox`, `@designz`, `@web`. The agent receives the matching skill and tool route in the same prompt, so it acts on the mention without being told again.

Three signature themes ship with 4K backdrops and their own display faces: **Vice City '26** (Anton), **Strawberry Kitty** (Baloo 2) and **Webhead** (Bangers). Picking one applies its accent and corner radius; Auto-tune restores the intended look after manual edits. Wallpapers and display type can be turned off.

Settings → GitHub connects through the OAuth device flow (paste your OAuth App Client ID, no secret), pushes the active asset, a Markdown summary and the Designz artboard to a repository and branch you choose, and checks the latest release for updates. The updater shows a quiet banner with the release link and checks at most every six hours.

Ctrl+Shift+I or F12 opens the in-app DevTools: steps, network, agents, state and frame rate, with a JSON export for bug reports.

## AI agents

Claude Code and Codex are detected on the machine and need no key. Cloud providers work with an API key, and some have free tiers. Several agents can build one brief in parallel, each in its own tab.

**Bridges** (sidebar → Bridges) connect the agents already on the machine in one click: Claude Code, Codex, OpenCode, Freebuff, Devin, GitHub Copilot, VS Code, Claude Desktop, Cursor, Cline, Zed and Windsurf. Each client gets the entry its own documentation specifies, the previous config file is backed up, and nothing else in the file is touched.

Agents reach the app through an MCP server (`creatorz --mcp`) and through skills in [`skills/`](skills). The Roblox pack covers Luau, instances, remotes, DataStore, physics, pathfinding, terrain, tweening, audio, cameras, chat, monetization, security, optimization, testing, avatars and animation, each with the official documentation links and production patterns. Each kind of output also has a tool that shows it back to the agent: `render_views` for geometry and poses, `render_sound` for a waveform, a spectrogram and measurements, `render_effect` for frames across an effect's life.

## Animatorz

Choose Animatorz in the sidebar, then drop a file or pick something from the library.

- `auto_rig` fits a humanoid (R15 bone names), quadruped, chain or custom skeleton.
- `set_joints` moves joints and rebinds. Weights come from heat diffusion on the mesh.
- With the Rotate or Move tool selected, dragging a bone keys it at the playhead.

Heat diffusion treats disconnected pieces separately, so armor plates or a hat can follow a different bone than expected, and shoulders collapse a little at extreme angles.

## Roblox Studio

1. In Creatorz, open **Roblox Studio** in the sidebar and press **Install**. This copies the plugin to the Roblox Plugins folder, and its icon to the content folder of each installed Studio version. Restart Studio.
2. In Studio, open the Plugins tab, then Creatorz, and enter the code shown in the app. Studio asks once to allow requests to this computer.
3. Open **Roblox** in the sidebar. The Studio window shows there live, beside the place's explorer, its output and the list of what the agent does. Ask the agent for anything in the place: it reads and edits instances and scripts, runs Luau in Studio, sends assets, effects and sounds from the project, and runs play tests.

| Sent | Arrives as |
|---|---|
| Voxel asset | Model with box Parts, Motor6D rig, clips under `AnimSaves` |
| Mesh asset | The same rig with one MeshPart per material on each bone, built from EditableMesh and uploaded with your Studio account. A mesh with custom textures takes the GLB/Open Cloud path so the maps survive. |
| Imported model, no key | Rigid pieces per bone, textures baked to vertex colors |
| Imported model, Open Cloud key | Uploaded as a GLB: skin weights and textures kept |
| Effect | Part with ParticleEmitters and a `Play` module. Particle sprites are baked from the effect; shells, ribbons, marks, slashes, beams and lightning become flipbook particles; lights stay lights. |
| Sound | Uploaded with your Open Cloud key, then inserted as a Sound |

Sounds and effects on a clip arrive as keyframe markers. Clips still have to be published from the Animation Editor to play in a game.

The plugin is installed locally. It is not on the Creator Store: publishing it there needs a Roblox account and is a manual step, from the file `src-tauri/resources/Creatorz.rbxmx`, with the icon `public/brand/creatorz-roblox-plugin-512.png`.

Every change the agent makes in Studio is one undo step there.

The link is a server on 127.0.0.1, ports 34877 to 34880. It refuses requests that carry a browser `Origin` header, and everything except pairing needs the token issued against the single-use code.

## Project layout

```
src/core        Data model, voxels, meshes, skinning, skeleton fitting, exporters
src/engine      Agent tools, audio synthesis, particle runtime, rendering, import
src/agent       Agent runner and instructions
src/pages       Home, studios, library, providers, skills, settings
src/playground  Viewport, timeline, panels
src-tauri       Rust: MCP bridge, Studio link, agents, storage
plugin/src      Luau source of the Roblox Studio plugin
skills          Skills given to the agents
public/brand    Logo files
media           The presentation film, made with HyperFrames
```

`npm run plugin` rebuilds the plugin from `plugin/src`. `npm run logo` redraws the logo and the app icons from `scripts/build-logo.mjs`.
