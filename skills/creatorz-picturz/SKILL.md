---
name: creatorz-picturz
description: Picturz — generate exact images from a scene spec (JSON drawn natively on canvas: gradients, measured wrapping text, shapes, grain, vignette) rendered deterministically to PNG, plus ForgeGUI generations (thumbnail, gui, avatar, icon, clothing, model_3d, music, sfx, animation) poll-and-save. Use whenever the user says @picturz or asks for an exact image, a diagram, a game thumbnail, an icon or a ForgeGUI generation.
---

# Picturz — exact images from code, and ForgeGUI

An image that must be **exact** cannot be a model guess: it is code, rendered. Picturz takes
a declarative scene spec (JSON) and draws it natively on a canvas — pixel for pixel
reproducible, every run. AI generation (ForgeGUI) is for artwork whose exactness does not
matter; Picturz is for everything that must be right: thumbnails with readable titles, GUI
mockups, icons, diagrams, charts, sprites, signage, UI screenshots.

## The spec Picturz renders

`picturz_generate` accepts a **`spec`** object. Coordinates are pixels, or fractions (0–1) of
the canvas, so one spec renders at any preset size:

```json
{
  "background": { "type": "gradient", "from": "#274b8f", "to": "#e8a13c", "angle": 135 },
  "eyebrow": "SEASON 2", "title": "THE BIG UPDATE", "subtitle": "New map, new bosses",
  "vignette": 0.18, "grain": 0.04, "grainSeed": 7,
  "shapes": [
    { "kind": "circle", "x": 0.78, "y": 0.28, "radius": 0.16, "fill": "#ffd166" },
    { "kind": "rect", "x": 0.06, "y": 0.72, "w": 0.3, "h": 0.14, "radius": 16, "fill": "#ffffff", "opacity": 0.9 },
    { "kind": "star", "x": 0.5, "y": 0.2, "points": 5, "radius": 40, "fill": "#ffd166" }
  ]
}
```

Shape kinds: `rect` (x, y, w, h, radius, rotation), `circle` (x, y, radius), `triangle`
(x, y, w, h), `polygon` (points: [[x,y], …]), `star` (x, y, points, radius/innerRatio),
`line` (x1, y1, x2, y2, width, lineCap), `text` (text, x, y, size, color, font, weight,
letterSpacing, align, maxWidth), `image` (dataUrl or src, x, y, w, h, fit, radius, opacity).
Common: `fill`/`color`, `stroke` + `strokeWidth`, `opacity`, `rotation` (deg, about center),
`shadow: {color, blur, offsetX, offsetY}`, `blur` (px). Background: `solid`, `gradient`
(from/to/angle), or `image` (src/dataUrl + fit cover/contain). Text blocks (eyebrow/title/
subtitle) wrap and auto-fit: `titleFont`, `titleColor`, `titleSize`, `maxTitleWidth`,
`titleAlign` are available when you need them.

Rules that keep the output exact:

- Measure, don't eyeball — title/subtitle text is wrapped and measured, so line breaks and
  lengths are exact. Give a long title a `maxWidth` and it wraps cleanly.
- Same spec + same preset = same pixels, every run. Change the spec, change the image.
- `grain` is seeded (`grainSeed`): set it and the grain is identical across renders.
- No external URLs are fetched for drawing: embed images as `dataUrl`, or draw them.

Legacy compat: `svg` (a full SVG document) and `scene` (title/subtitle/sky/ground/shapes)
still render through the old paths — prefer `spec` for all new work.

`picturz_generate` returns the PNG (base64) and, when `save` is true, stores it in My Stuff →
Picturz with provenance metadata (prompt, preset, size). **Always look at the result**
(the tool returns an image you can see; if it does not, open the saved record) and iterate:
fix the code, re-render. One wrong pixel is a code bug, not a style choice.

## Sizes (presets)

| preset | size | use |
|---|---|---|
| `roblox-thumb` | 768×432 | Roblox game thumbnail |
| `youtube-thumb` | 1280×720 | video thumbnail |
| `og` | 1200×630 | social / Open Graph card |
| `icon` | 512×512 | game / tool icon |
| `gui-16x9` | 1280×720 | GUI mockup |
| `story-9x16` | 1080×1920 | portrait story / short |
| `post-4x5` | 1080×1350 | portrait post |
| `avatar` | 720×720 | avatar |
| `model-card` | 1024×1024 | model_3d preview card |
| `banner` | 1920×1080 | banner / key art |
| `square-1k` | 1024×1024 | square card / cover |
| custom | any ≤ 4096×4096 | `width`/`height` |

## ForgeGUI (when a key is connected)

Settings → ForgeGUI holds the user's workspace key; the app proxies every call to
`https://forgegui.dev/api/v1` with `Authorization: Bearer …` (the key never reaches a script).
Read `creatorz-forgegui` for the full contract. In short:

1. `picturz_forgegui` with `type` + `prompt` (+ `parameters`) creates a generation
   (`POST /generations`, automatic `Idempotency-Key`) — it burns the workspace's credits.
2. It polls `GET /generations/{id}` every 3–5 s until `succeeded`, then downloads each output
   (`GET /api/v1/files/{id}`, authenticated) and saves it into My Stuff → Picturz
   (audio/video get their file saved next to the record).
3. Types: `thumbnail` (platform + style), `gui`, `avatar`, `icon`, `clothing`, `model_3d`,
   `music`, `sfx` (category, duration 0.5–22 s, loop), `animation` (R15 RBXMX).
4. No key / 401 / 402 / 403: the tool reports ForgeGUI's structured error verbatim and falls
   back to code-rendered Picturz — never fail a brief because a key is missing.

## Where images go next

A Picturz record in My Stuff can be: attached as a reference image to a generation
(`@picturz` or the composer), dropped into Designz as the layout to clone exactly, used as a
game thumbnail/icon in Studio, or sent to Soundz as an SFX pack file. Always tell the user
where the result was saved and what it is for.
