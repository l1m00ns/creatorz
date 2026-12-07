# Creatorz

A desktop app for making game assets with an AI agent. No account. Your agent works inside the app with its own tools, and you see each change as it happens.

## Download

Windows installers are attached to the [latest release](https://github.com/l1m00ns/creatorz/releases/latest): `Creatorz_x.y.z_x64-setup.exe` (recommended) or the `.msi`. They are unsigned, so SmartScreen warns once - **More info > Run anyway**.

| Studio | What it does |
|---|---|
| **Models** | Builds props, characters and buildings as voxels (Pixel), faceted meshes (Low Poly) or smooth PBR meshes (Normal, beta). |
| **Animatorz** | Imports GLB, glTF, FBX, OBJ, STL or PLY. Fits a skeleton if there is none, binds the mesh with smooth weights, and animates it. |
| **Soundz** | Designs sound effects from physical models: struck objects by material and shape, friction, debris, liquids, voices, strings. Exports WAV. |
| **Visualz** | Builds effects from GPU particles, animated 3D shells, ribbons, ground marks and lights, on their own or on an animation. Exports spritesheets and Roblox emitters. |
| **Roblox** | Shows the connected Roblox Studio live, with its explorer, output and every change the agent makes in it. |

One project holds the model, its clips, its sounds and its effects. Sounds and effects can be placed on a clip's timeline.

## Running it

Needs Node 20+ and Rust.

```bash
npm install
```

```bash
npm run app
```

`npm run app:build` makes an installer. `npm run typecheck` checks the types.

## AI agents

Claude Code and Codex are detected on the machine and need no key. Cloud providers work with an API key, and some have free tiers. Several agents can build one brief in parallel, each in its own tab.

Agents reach the app through an MCP server (`creatorz --mcp`) and through skills in [`skills/`](skills). Each kind of output has a tool that shows it back to the agent: `render_views` for geometry and poses, `render_sound` for a waveform, a spectrogram and measurements, `render_effect` for frames across an effect's life.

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
| Mesh asset | The same rig with one MeshPart per material on each bone, built from EditableMesh and uploaded with your Studio account |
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
