<div align="center">

# Creatorz

![Creatorz](public/brand/creatorz-banner-1600x900.png)

**An AI studio for game assets — models, animation, sound, effects, exact images and UI, driven by an agent you watch work live.**

[![Latest release](https://img.shields.io/github/v/release/l1m00ns/creatorz?style=flat-square&color=orange)](https://github.com/l1m00ns/creatorz/releases/latest)
![Version](https://img.shields.io/badge/version-3.0.3-orange?style=flat-square)
![Windows](https://img.shields.io/badge/Windows-10%2F11-blue?style=flat-square&logo=windows)
![Tauri 2](https://img.shields.io/badge/Tauri-2-FFC131?style=flat-square&logo=tauri)
![React 19](https://img.shields.io/badge/React-19-61dafb?style=flat-square&logo=react)
![License](https://img.shields.io/badge/license-Proprietary-lightgrey?style=flat-square)

[Download](#download) · [Studios](#the-studios) · [Agent & MCP](#the-agent--mcp) · [Roblox](#roblox-studio) · [Proof](#proof-it-works) · [Build it yourself](#running-it)

</div>

Creatorz is a desktop app where an AI agent builds game assets with its own tools — voxel and mesh models, rigs and animation, physically modelled sound effects, visual effects, exact images rendered from code, and interface designs — while you watch every change happen in the window. It connects to Roblox Studio through a plugin, talks to external agents over MCP, and ships as a single Windows installer.

## Download

Grab the latest build from [GitHub Releases](https://github.com/l1m00ns/creatorz/releases/latest):

- **`Creatorz_3.0.3_x64_en-US.msi`** — recommended
- **`Creatorz_3.0.3_x64-setup.exe`** — NSIS alternative

Both are unsigned, so SmartScreen warns once — **More info → Run anyway**.

**Auto-update:** the app checks `l1m00ns/creatorz` for a newer release (at most once every six hours, and on start if enabled). The banner shows the release notes, downloads the MSI (or setup) with live progress, and runs it. Settings → GitHub → Updates controls the repository and the check.

<img src="docs/media/flow.svg" alt="Workflow: brief, agent tools, studios, render check, export" width="100%">

## The studios

| Studio | What it does |
|---|---|
| **Modelz** | Props, characters and buildings as voxels (Pixel), faceted meshes (Low Poly) or smooth PBR meshes (Normal) — studio lighting, soft shadows, chamfers, procedural colour + normal textures. |
| **Animatorz** | Imports GLB/glTF/FBX/OBJ/STL/PLY, fits a humanoid (R15), quadruped, chain or custom skeleton, binds with heat-diffusion weights, animates. |
| **Soundz** | Sound effects from physical models: struck objects by material and shape, friction, debris, liquids, voices, strings, grains. Renders waveform + spectrogram + measurements for the agent, exports WAV. |
| **Visualz** | GPU particles, animated 3D shells, ribbons, ground marks and lights — presets (slash, impact, explosion, heal, portal, fire, rain, aura, muzzle, shockwave) to refine. Exports spritesheets and Roblox emitters. |
| **Picturz** | Exact images from a declarative scene spec, drawn natively on canvas (no SVG): gradients, measured wrapping text, shapes, seeded grain, vignette. Full visual Studio beside the code tab — drag/resize, layers, properties, templates, undo. 11 presets (Roblox/YouTube thumbnails, OG, icon, GUI, story, avatar…). ForgeGUI generations (thumbnail, GUI, avatar, icon, clothing, 3D model, music, SFX, animation) poll-and-save with their real format. |
| **Designz** | A 1280×720 UI canvas with layers, drag/resize, 1,600+ Lucide icons, 84 fonts, 30 interface blocks, gradients/shadows/glows — exports a complete Roblox ScreenGui LocalScript. |
| **My Stuff** | Notes, imported packs (SFX, asset zips), projects and Picturz renders in one searchable home. `@mystuff` digs through it. |
| **Roblox** | The connected Studio live: explorer, output and every change the agent makes there. |

<table>
<tr>
<td width="50%"><img src="docs/media/shot-model.png" alt="Modelz studio"></td>
<td width="50%"><img src="docs/media/shot-visualz.png" alt="Visualz studio"></td>
</tr>
<tr>
<td width="50%"><img src="docs/media/shot-soundz.png" alt="Soundz studio"></td>
<td width="50%"><img src="docs/media/shot-roblox.png" alt="Roblox Studio live"></td>
</tr>
</table>

One project holds the model, its clips, its sounds and its effects; sounds and effects can sit on a clip's timeline. Attach reference images in the composer (button, paste, drag): the agent opens them and clones layout, spacing, type scale and colours, then checks its result against them.

## The agent & MCP

No account required — Claude Code and Codex on your machine are detected with no key; cloud providers work with an API key (some have free tiers); several agents can build one brief in parallel, each in its own tab.

- **140+ tools**, every change visible live, each arriving in Studio as one undo step.
- **Self-checking tools:** `render_views` (geometry/poses), `render_sound` (waveform, spectrogram, measurements), `render_effect` (frames across an effect's life) — the agent looks at its own work before calling it done.
- **MCP server** (`creatorz --mcp`): external agents (Claude Code, Codex, OpenCode, Freebuff, Cursor, Cline, Windsurf…) drive the whole app; skills are MCP resources, prompts cover common jobs (build a game, design UI, exact image, borrow an asset…).
- **Bridges** (sidebar → Bridges) configure the agents already installed in one click, backing up the previous config file.
- **Borrow between your models:** `borrow_list` inventories another Library model; `borrow_from_project` copies a part (voxels, shapes, children, pivots), a voxel region, an animation (tracks remapped) or a sound into the current build. The source is never modified.
- **Skills:** bundled agent skills mirror the app ([`skills/`](skills)); custom `.zip`/folder skill packs import from Skills → Library and install into every agent workspace automatically; the opt-in **Lih Folt Vault V2** (~1.40 GB) adds 22 more.
- **Mentions:** `@modelz`, `@soundz`, `@visualz`, `@picturz`, `@mystuff`, `@animatorz`, `@roblox`, `@designz`, `@web` route the brief with the right skill and tools in the same prompt.

**Rewind:** every agent message carries a rewind button — conversation history rolls back to that point without reverting a single voxel or Studio change.

## Roblox Studio

1. Creatorz → **Roblox Studio** → **Install**: copies the plugin to your Roblox Plugins folder. Restart Studio.
2. In Studio, Plugins tab → Creatorz, enter the code shown in the app. Studio asks once to allow requests to this computer.
3. Creatorz → **Roblox**: the Studio window live, beside the explorer, output and a feed of the agent's changes. Ask for anything in the place: instances, scripts, Luau (`studio_run_luau`), assets, effects, sounds, play tests (`studio_playtest`), screenshots.

| Sent | Arrives as |
|---|---|
| Voxel asset | Model with box Parts, Motor6D rig, clips under `AnimSaves` |
| Mesh asset | Rig with one MeshPart per material per bone (EditableMesh); textured meshes take the GLB/Open Cloud path |
| Imported model, no key | Rigid pieces per bone, textures baked to vertex colors |
| Imported model, Open Cloud key | Uploaded GLB: skin weights and textures kept |
| Effect | Part with ParticleEmitters + `Play` module; sprites baked, shells/ribbons become flipbook particles |
| Sound | Uploaded with your Open Cloud key, inserted as a Sound |

Animations made in Creatorz import into Studio **exactly as authored** (`studio_import_animation` — same poses, times, easing, markers), never re-keyed by hand. The plugin is installed locally; publishing it to the Creator Store is a manual step from `src-tauri/resources/Creatorz.rbxmx`.

The link is a loopback server (ports 34877–34880) that refuses browser requests; everything except pairing needs the token issued against the single-use code.

## Proof it works

Real, checkable claims — every one maps to code in this repo:

- **Exact images are deterministic.** Picturz (`src/engine/picturz.ts`) renders a spec on canvas with a seeded grain (`mulberry32`), so the same spec gives the same pixels every run. Legacy SVG/scene inputs still render for compatibility.
- **Sounds are measured, not guessed.** `render_sound` returns attack time, per-band decay, energy per band and inharmonicity; pack audio plays its real samples verbatim (`SoundDef.packAudio`).
- **Animations survive the trip to Studio.** Creatorz clips become exact `KeyframeSequence`s via `studio_import_animation`; the export refuses to silently re-key.
- **Imports never fail silently.** `studio_import_file` returns the inspected contents (classes, outline, scripts) even on failure; `library_inspect_file` audits any `.rbxm/.rbxmx/.obj/.stl/.ply` read-only first.
- **Updates are verifiable.** The updater (`src/store/updates.ts` + `github_latest_release`/`github_download_asset` in Rust) only accepts the exact `Creatorz_<version>_x64_en-US.msi` (or family MSI/setup) from `l1m00ns/creatorz`, streams it to the app-data updates folder with progress, and refuses to launch anything outside that folder.
- **Type-checked and built.** `npx tsc --noEmit` clean; the release build produces the MSI + NSIS from the same tree that ships here. Run `npm run test:rust` for the Rust tests.

## Running it

Needs Node 20+ and Rust.

```bash
npm install
npm run app          # dev
npm run app:build    # MSI + NSIS setup
npm run typecheck    # tsc --noEmit
npm run test:rust    # Rust tests
```

## Account, quotas, themes

Discord sign-in is optional (OAuth2 + PKCE loopback, `identify`/`email` only, no secret stored). Settings → Usage tracks tokens per provider turn with a daily/monthly budget; the composer estimates the next run's cost before you send it, and **Eco mode** trims skills and batches calls. Web research is off by default (globe button; Openverse/Wikimedia with author + licence).

Five themes (Obsidian, Midnight, Aurora, Nord, Sand) with accent colours, density, radius and font size. Ctrl+Shift+I / F12 opens in-app DevTools (steps, network, agents, state, frame rate) with JSON export for bug reports.

## Project layout

```
src/core        Data model, voxels, meshes, skinning, skeleton fitting, exporters
src/engine      Agent tools, audio synthesis, particle runtime, rendering, import
src/agent       Agent runner and instructions
src/pages       Home, studios, library, Picturz, My Stuff, providers, skills, settings
src/playground  Viewport, timeline, panels
src-tauri       Rust: MCP bridge, Studio link, agents, storage, library, GitHub updater
plugin/src      Luau source of the Roblox Studio plugin
skills          Skills given to the agents
docs/media      README screenshots and diagrams
media           The presentation film, made with HyperFrames
```

`npm run plugin` rebuilds the plugin from `plugin/src`. `npm run logo` redraws the logo and app icons.

---

<sub>Creatorz 3.0.3 · [Changelog](PATCHNOTES_3.0.3.md) · [3.0.2](PATCHNOTES_3.0.2.md) · [3.0.1](PATCHNOTES_3.0.1.md) · Windows only, unsigned installer.</sub>
