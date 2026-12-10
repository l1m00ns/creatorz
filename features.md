# Creatorz 3.0.3 — Features & Concept

## The concept

Creatorz is a desktop AI studio for game assets. You describe what you need —
a character, a weapon, an explosion, a sound, a thumbnail, a UI — and an
agent builds it with real tools while you watch every change happen live.

Models, animation, sound and effects stay in one project. The agent checks
its own work with renders and measurements before calling anything done, and
the result installs into Roblox Studio in one click: rigged models,
exact animations, effects, and sounds under your own account.

No account is required to start. Claude Code and Codex installed on your
machine are detected automatically; cloud providers work with an API key.

## The studios

| Studio | What it does |
|---|---|
| **Modelz** | Characters, props and buildings in three modes — voxel (Pixel), faceted meshes (Low Poly) and smooth PBR meshes (Normal). Studio lighting, soft shadows, chamfers, procedural colour + normal textures, auto-rig, multi-animation clips. |
| **Animatorz** | Import GLB, glTF, FBX, OBJ, STL or PLY. Auto-fits humanoid (R15), quadruped, chain or custom skeletons, binds them, then animates with keyframes. |
| **Soundz** | Sound effects modelled physically: struck objects by material and shape, friction, debris, liquids, voices, strings, grains. Waveform, spectrogram and measurements included; exports WAV. |
| **Visualz** | GPU particles, animated 3D shells, ribbons, ground marks and lights. Presets (slash, impact, explosion, heal, portal, fire, rain, aura, muzzle, shockwave). Exports spritesheets and Roblox emitters. |
| **Picturz** | Exact images rendered natively on canvas from a code spec — gradients, wrapping text, seeded grain, vignette. Full visual Studio with drag/resize, layers, templates and undo. 11 presets for thumbnails, avatars, GUI, OG cards… |
| **Designz** | A 1280×720 UI canvas: layers, 1,600+ icons, 84 fonts, 30 interface blocks, gradients, shadows and glows. Exports a complete Roblox ScreenGui LocalScript. |
| **My Stuff** | Your notes, packs, projects and renders in one searchable home. `@mystuff` digs through it. |

## The agent

- **140+ tools** the agent uses directly — every change is visible live.
- **Self-checking:** the agent renders its model, listens to its sound
  (waveform + spectrogram + measurements) and watches its effect before
  calling it done.
- **Mentions route the brief:** `@modelz`, `@soundz`, `@visualz`, `@picturz`,
  `@mystuff`, `@animatorz`, `@roblox`, `@designz`, `@web` pick the right
  skill and tools in the same prompt.
- **Reference images:** attach a screenshot and the agent clones its layout,
  spacing, type and colours.
- **Rewind:** roll the conversation back to any message — without reverting
  a single voxel.
- **Borrow:** copy parts, animations and sounds from your other models into
  the current build. The source is never modified.
- **Z-fighting audit:** `fix_zfighting` detects coplanar faces and fixes
  them automatically (dry-run by default).
- **Detail pass by default:** every asset gets secondary forms, trims,
  seams and material breakup before it is called finished.
- **Cost control:** token ledger with daily/monthly budgets, cost estimate
  before each run, and an Eco mode that batches calls.
- **Parallel agents:** several agents can work one brief at once, each in
  its own tab.

## MCP — Creatorz to your agents

- Run `creatorz --mcp` and any external agent (Claude Code, Codex, OpenCode,
  Cursor, Cline, Windsurf…) drives the whole app over MCP.
- Skills are exposed as MCP resources; prompts cover building a game,
  designing UI, exact images and borrowing assets.
- **Bridges** configure the agents already installed on your machine in one
  click (with backup of the previous config).
- **Skills:** bundled skills mirror the app. Import your own `.zip` packs
  from Skills → Library — they install into every agent workspace
  automatically. The opt-in Lih Folt Vault adds 22 more.

## Roblox Studio

- Install the plugin in one click, pair it with a code, and Studio goes live
  inside Creatorz: explorer, output and a feed of every agent change.
- Voxel assets arrive as rigged Models; mesh assets as MeshParts per
  material per bone; imported models keep skin weights and textures
  (via your Open Cloud key) or bake to vertex colors.
- Animations import **exactly as authored** — same poses, times, easing and
  markers, never re-keyed by hand.
- Effects become ParticleEmitters with a `Play` module; sounds upload with
  your Open Cloud key and land as Sounds.
- The agent can read and edit the whole place: instances, scripts, Luau,
  play tests, screenshots — every write one undo step in Studio.
- Not connected? `library_inspect_file` audits any `.rbxm` / `.rbxmx` /
  mesh file read-only first, and failed imports always explain themselves.

Soundz renders, Picturz images and Designz screens can generate through
ForgeGUI with your own Bearer key.

## Everyday polish

- **Auto-update** from `l1m00ns/creatorz`: checks the latest GitHub release,
  downloads the MSI (or setup) with live progress, installs it.
- **5 themes** (Obsidian, Midnight, Aurora, Nord, Sand), accents, density,
  radius and font size — applied instantly.
- **13 full UI languages** (plus 87 in the picker): complete dictionaries,
  audited by `npm run i18n:audit`.
- **Discord sign-in** (optional, OAuth2 + PKCE, `identify`/`email` only).
- **In-app DevTools** (Ctrl+Shift+I): steps, network, agents, frame rate,
  JSON export for bug reports.
- **Exports everywhere:** `rbxmx`, `glb`, `gltf`, `obj`, `stl`, `ply`, `vox`,
  `lua`, WAV, spritesheets, PNG, video (720p/1080p), `.crz` projects.

## Proof it works

- Picturz renders are deterministic: same spec, same pixels, every run.
- Sounds are measured, not guessed: attack time, per-band decay and energy.
- Animations survive the trip to Studio exactly.
- Type-checked (`tsc --noEmit`), Rust tests green, and the release build
  produces the MSI + NSIS from the same tree you can read here.

---

<sub>Creatorz 3.0.3 · [README](README.md) · [Changelog](PATCHNOTES_3.0.3.md) · Windows 10/11 · Tauri 2 + React 19</sub>
