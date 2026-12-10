---
name: creatorz-designz
description: Design game interfaces on the Designz artboard (1280x720) with gradients, shadows, glows, real Lucide icons, 30 interface blocks, a font library and exact layer control, then hand the result to Roblox Studio and rebuild it with CreatorzUI. Read before designing or editing a screen in Designz, and when a user shows a UI to clone.
---

# Designz: designing the screen before building it

Designz is a real design surface inside Creatorz. The user watches the artboard while you work, so
every layer you add is a visible decision. You design at **1280×720** (Roblox's 16:9 reference); the
Studio rebuild scales it to every device with a `UIScale` or CreatorzUI's `UI.Screen`.

Never build a game interface straight in Studio when the brief is visual. Design it here first: the
layout is cheaper to fix, the user can see it, and the handoff carries every layer, colour, gradient,
effect and icon name into the build.

## The loop

1. **Read the artboard.** `designz_list` gives every layer: id, kind, position, size, text, fill,
   gradient, effects, visibility. Read it before changing anything, and after each batch.
2. **Start from a block, not from scratch.** `designz_block` (no id) lists 30 blocks: stat card,
   health bar, boss bar, quest card, hotbar, minimap, main menu, pause menu, settings, dialogue,
   shop item, shop window, currency bar, leaderboard, chat, player card, toast, loading, death screen,
   inventory, battle pass, tab bar, toggle, text field, notification, key hint, damage number, team
   card, crate, stream overlay. Insert one, then reshape it.
3. **Set the system first.** Ground colour, surface colour, one accent, one currency colour, two type
   sizes, one radius scale (8/12/16/24). Set them on the layers you already have instead of inventing
   a new colour per card.
4. **Lay out on the 8 px grid.** Positions and sizes are pixels; Designz snaps to 8. Window padding
   18-24, card padding 14-16, gaps 8-12, section gaps 24-32. Nothing at the exact screen edge.
5. **Style deliberately.** `designz_update` with `fill2` + `angle` for a gradient, `shadow` for depth,
   `glow` for the accent, `stroke` + `strokeWidth` for a hairline, `radius` for the geometry. One
   gradient per screen, at most; the accent is for what can be pressed or must be seen.
6. **Icons are real.** `designz_icons` searches 1,600+ Lucide names; add with
   `designz_add { kind: "icon", icon: "Coins", stroke: "#ffd166" }`. One family, one stroke weight,
   16-24 inline, 32-48 in cards.
7. **Type.** `designz_fonts` searches the library (UI, display, mono, serif, script, pixel). Use one
   UI face for everything and a display face only for the game title. Two sizes per screen, three at
   most; numbers bold, labels small and tracked.
8. **Judge it.** Look at the artboard at 100%: can you read the hierarchy in one second? Is the
   focal point obvious? Are the paddings consistent? Would the smallest text still read on a phone?
   Then look at the exported Luau and the Studio screenshot.
9. **Hand off.** The user presses *Build in Studio*, or you write the same brief yourself:
   `designz_export` gives the complete LocalScript; the JSON of the layers is the spec. Rebuild with
   CreatorzUI (see **creatorz-roblox-ui**), then `studio_playtest` + `studio_screenshot` and compare
   with the artboard.

## Tools

- `designz_list` — read every layer.
- `designz_add` — panel, rect, circle, text, button, icon, line; fill/gradient/radius/shadow/glow/blur.
- `designz_update` — change one layer (`id`) or many (`ids`) at once.
- `designz_block` — list or insert interface blocks.
- `designz_fonts` / `designz_icons` — search the libraries.
- `designz_select` — select layers for a following update or align.
- `designz_align` — align (left, centre, right, top, middle, bottom) and distribute evenly.
- `designz_export` — the artboard as a Roblox LocalScript.

Batch: one `designz_update` with `ids` beats eight calls. Never re-read the artboard after your own
edit unless a call failed.

## Tokens that read as a game UI

- **Ground** `#0b0b12`, **surface** `#15151f`, **surface 2** `#1c1c26`, **line** `#2a2a36` at 1 px.
- **Accent** one saturated colour (`#ef2b3f`, `#8b5cf6`, `#22d3ee`), **gold** `#ffd166` for currency,
  **green** `#34d399` success, **red** `#ef4444` danger.
- Text: `#ffffff` primary, `#aab0c4` secondary, `#6b7280` tertiary. Never pure white body on pure black.
- Radii: 8 (chips), 12 (buttons, inputs), 16 (cards), 24 (windows), 999 (pills, avatars).
- Shadows: `0 12 32 #00000080` for cards, `0 24 48 #000000aa` for windows, a coloured glow for the
  one thing the player must notice. Blur is not available in Roblox: the export approximates it with
  a translucent frame.

## Anatomy that always works
Exact starting coordinates for the common screens are in **reference/artboard-recipes.md** (HUD, main menu, shop, quest, inventory, dialogue, toast). Start from the recipe, then adapt the theme.


**HUD**: currency bar top-left, quest or objective top-right, health + hotbar bottom-left, minimap
top-right corner below the quest, prompts bottom-centre. Keep the top 60 px and the bottom corners
clear of touch targets.

**Shop**: window 1000×560 centred, title 28-30, tabs 12 tracked, three cards 274 wide with art
238×180, name 18 bold, price gold 13, buy 48 tall. One card is visually featured; the rest are quiet.

**Menu**: card 460 wide, title 44, subtitle 13 tracked, primary button 62 tall with the accent
gradient, secondary buttons 54 with a hairline, version 11 at the bottom.

**Dialogue**: portrait 140 square, speaker 14 bold tracked, line 16 with 1.5 line height, hint 10
right-aligned. The speaker colour comes from the character, not the theme.

## Cloning a reference image

The image is the specification. Before touching a layer, write down: ground/surface/accent hexes,
the spacing rhythm, the type sizes and weights, the radius, the icon family, the depth (shadow or
stroke), and the states visible (default, hover, disabled, selected). Then reproduce the geometry,
not an impression of it. Compare with `studio_screenshot` after the Studio rebuild and fix the gaps:
alignment, padding, contrast, hierarchy — in that order.

## Never

- Design at another size than 1280×720.
- Use more than one accent, one gradient direction family or three type sizes on one screen.
- Put a heavy shadow and a bright stroke on the same surface.
- Use emoji or an image as an icon when a Lucide name exists.
- Leave a layer called "Rectangle" or a colour outside the palette in the final screen.
- Hand a design to Studio without checking it at 100% and at phone width.
