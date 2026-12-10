# Artboard recipes (1280×720)

Exact starting points for the screens that come up most. Adjust the theme, keep the geometry.

## HUD

| Layer | x, y, w, h | Notes |
| --- | --- | --- |
| Currency bar | 40, 24, 360, 46 | fill #101016, r 999, hairline #2a2a36 |
| Coins icon | 56, 35, 24, 24 | Lucide `Coins`, stroke #ffd166 |
| Coins value | 88, 37, 120, 22 | 15 bold, #ffffff |
| Health track | 40, 648, 340, 20 | #1a1a22, r 999 |
| Health fill | 42, 650, 238, 16 | #ef4444 gradient to #f87171, r 999 |
| Health label | 40, 620, 300, 22 | 11 bold tracked, #fda4af |
| Hotbar | 40, 560, 430, 76 | 5 slots 74×74, gap 14, active slot accent stroke 2 |
| Minimap | 1050, 96, 190, 190 | circle, #0a1220, terrain patches |
| Quest card | 860, 320, 380, 190 | 14 r, accent bar 4 px left |
| Prompt | 440, 690, 400, 24 | 11 tracked, centred, #9aa0b4 |

Keep the top-left for currency, bottom-left for health and hotbar, right for the map and quest, centre
bottom for prompts. The centre of the screen stays clean.

## Main menu

- Card 460×460 at 410, 130; fill #0d0d14; r 24; hairline; shadow `0 24 48 #000000aa`.
- Title 410, 160, 460, 58: 44 bold, tracked 2, #ffffff.
- Subtitle 410, 222, 460, 24: 13 medium, tracked 2, accent.
- Primary button 470, 300, 340, 62: accent → warm gradient, r 12, shadow of the accent at 40% alpha.
- Secondary buttons 470, 374 and 470, 440, 340×54: #1c1c26, hairline, r 12.
- Version 410, 560, 460, 18: 11, #4b5563, centred.

## Shop window

- Window 1000×560 at 140, 80, r 20.
- Heading 40, 30, 500, 44: 30 bold.
- Tabs 40, 92: 12 bold tracked, active in gold, inactive #6b7280.
- Three cards at x 40 / 346 / 652, y 140, 274×380, r 16, #15151d.
- Art 238×180 inset 18, r 12; name 18 bold at +18; price 13 gold; buy 238×48 r 10 at the bottom.
- One card is featured: accent hairline, a small "FEATURED" label 10 bold tracked, slightly brighter
  art. The other two stay quiet.

## Quest card

- Panel 380×190, r 14, #0f0f15, accent bar 4 px on the left.
- Kicker 22, 18: "ACTIVE QUEST" 11 bold tracked, accent.
- Title 22, 40, 330, 28: 20 bold.
- Objective 22, 76, 330, 36: 13, 1.4 line height, #aab0c4.
- Track 22, 136, 336, 8; fill 62% accent; label 11 #6b7280.

## Inventory

- Panel 460×420, r 18.
- Heading 24, 20, 300, 28: 18 bold tracked 2.
- Capacity right-aligned 11 bold #6b7280.
- 4×3 slots 92×92, gap 12, starting at 24, 64; r 10; empty slots darker; the selected slot has a
  2 px gold stroke.
- Item icons 28×28 centred in each occupied slot; quantity 10 bold in the slot's bottom-right.

## Dialogue

- Panel 720×190 at 280, 500, r 16, #0b0b12, hairline #3b3b4a, big shadow.
- Portrait 140×140 at +22, +24, r 12, accent hairline.
- Speaker 14 bold tracked at +182, +26, speaker colour (not the UI accent).
- Line 16 at +182, +58, 510 wide, 1.5 line height, #e5e7eb.
- Hint 10 bold at the bottom right: "[E] NEXT   [ESC] CLOSE", #4b5563.

## Toast

- 380×76, r 12, #101016, hairline, strong shadow.
- Status circle 40×40 at +14, +18, tinted 12% with a matching 1 px stroke.
- Title 14 bold at +68, +18; body 12 at +68, +42, #9aa0b4.
- One action maximum, 11 bold accent, right-aligned.

## Rules that hold across all recipes

- 8 px grid for every coordinate and size.
- Shadows only on windows, cards that float, and the one focal button.
- Text never touches the edge of its surface: at least 14 px of padding.
- The accent is a minority colour: under 10% of the painted area.
- At 100% the hierarchy must read in one second; if it does not, remove something.
