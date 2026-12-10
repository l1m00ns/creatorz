---
name: creatorz-picturz-studio
description: The Picturz Studio visual editor — canvas drag/resize, layer stack, properties panel, presets (768×432 … 1920×1080), templates, undo/redo, and how the on-canvas spec maps to the renderPicturzSpec engine (0–1 fraction coordinates, hidden layers, named layers). Use whenever the user asks to open/tweak the Picturz studio visually, add/move/resize a shape, fix a thumbnail by hand, or translate between "what I see" and spec coordinates.
---

# Picturz Studio — the visual editor

Picturz has two faces that share one spec: the **Studio** (visual, `src/pages/PicturzStudio.tsx`) and the
agent-driven `picturz_generate` (canvas spec, `creatorz-picturz` skill). Everything the user drags becomes
the same JSON the agent renders.

## Coordinates (the one rule that matters)

- Stored values are **0–1 fractions** of the canvas (`x/W`, `y/H`), so a design rescales cleanly to any
  preset (768×432 → 1920×1080) without distortion.
- The engine (`renderPicturzSpec`) also accepts pixels (> 1), but the Studio always writes fractions.
- Per-kind anchors: `rect`/`triangle`/`image` use top-left (`x,y` + `w,h`); `circle` uses **center** (`x,y` + `r`,
  or `w`/`h` ellipse); `star` uses center (`cx,cy` + `outer`, `points`, `inner`); `text` uses (`x,y`) + `size`
  (px or fraction of height) + `align`; `line` uses endpoints; `polygon` uses absolute `points`.
- `shapeBox()` in the Studio computes the on-screen box for every kind — reuse it when reasoning about what the
  user sees vs. what the spec says.

## Layers

- Order = z-order: later shapes render on top. The layer list shows topmost first.
- Every shape may carry `name` (Studio label only) and `hidden` (skipped by the renderer — the eye toggle
  affects exports, not just the preview).
- The Studio stores **fractions**; when you write a spec for `picturz_generate`, fractions keep it
  preset-agnostic.

## Working visually (what to tell the user / how to help)

- Drag a shape to move it (snap 8px, toggleable); drag the corner handle to resize (Shift = proportional);
  arrow keys nudge (Shift = ×10); `Ctrl+Z` / `Ctrl+Y` undo/redo; `Ctrl+D` duplicate; `Del` delete.
- Align buttons (left/h-centre/right, top/v-centre/bottom) position the selected shape against the canvas.
- Templates: Roblox thumbnail, App icon, Channel banner, Open Graph card — starting points, not straitjackets.
- Presets set canvas W×H (up to 4096×4096); headline block (eyebrow/title/subtitle) is centered and wraps.
- Background: solid colour, gradient (from/to/angle), or image URL (cover/contain/stretch + darken).
- Export: **Render & save** (to My Stuff → Picturz, real `.png`) or **Download PNG**.

## When you (the agent) get a spec from the Studio

1. Read `picturz_generate`'s result image first; the Studio preview is deterministic for the same spec.
2. If the user says "le truc en haut à gauche", map it via `shapeBox` fractions, not pixels.
3. Keep `name`/`hidden` fields intact when round-tripping a Studio spec — they are the user's layer
   organisation, even though the renderer ignores `name`.
4. Never rewrite a Studio spec into pixels: fractions are the contract that makes presets free.
