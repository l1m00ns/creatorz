---
name: creatorz-roblox-ui
description: Design and build game interfaces in Roblox with CreatorzUI - the rules that separate a polished UI from a default one (hierarchy, spacing, colour, type, motion, mobile), how to clone a reference image exactly (tokens, geometry, component mapping, screenshot comparison), the full component API (Screen, Window, Button, Card, Tabs, Currency, Progress, Toggle, Badge, Toast, Modal, Grid, Icon), 1,462 Lucide icons by name, and complete shop, HUD, daily reward, inventory and settings examples. Includes the merged **Folk Stud UI** kit (folk-stud-ui): a white studded-sheet style with thick black outlines, burning colours and chunky buttons, a ready-made left-rail HUD with shop, quests, rebirth, backpack, index and settings windows (`scripts/FolkStudUI.lua` + `FolkStudClient.lua`), and the bundled **FOLK Icon Pack** (~294 icons, `icon-pack/FOLK Icon Pack.zip`) — find, copy and upload matching icons with `scripts/icons.py`. Read before building any interface in a Roblox place, and whenever someone asks for a stud UI, a simulator shop, crate/egg shop or a cartoon Roblox menu.
---

# Roblox interfaces with CreatorzUI

`studio_ui_kit` installs **CreatorzUI** in `ReplicatedStorage`: themed components with their hover, press, open and count-up motion built in, and the Lucide icon set (lucide-roblox, MIT; icons ISC). Build every interface with it from LocalScripts. Never ship default grey Roblox frames, Arial-like text or emoji as icons.

**Two icon families, two purposes.** (a) **CreatorzUI + Lucide** is the default for modern, flat game UI — `UI.Icon`, 1,462 icons by name. (b) The bundled **FOLK Icon Pack** (`icon-pack/FOLK Icon Pack.zip`, ~294 glossy/bold PNGs, mostly menu and control glyphs) is for the **Folk Stud UI** style and cartoon/sticker menus: search it with `py scripts/icons.py find <words>`, copy only the icons the screen uses with `py scripts/icons.py get`, then upload them per `references/studio-workflow.md`. Never mix emoji into either family.

**Style routing.** Modern flat UI → CreatorzUI. Cartoon "steal a" / simulator look (white studded sheet, thick black outlines, burning colours, chunky animated buttons, left-rail HUD with shop, quests, rebirth, backpack, index, settings) → the merged **Folk Stud UI** kit below. Both skills live in this one file; nothing was deleted, see "MERGED SKILL" at the end.

## The bar
Before reporting an interface done, walk **reference/ui-quality-gate.md**: safe areas, type, colour, states, motion, content and the review procedure. It is the difference between a UI that ships and one that only looks finished.

A game UI that players call clean has, every time:
1. **One focal point per screen.** The buy button, the reward, the timer. Everything else is quieter: smaller, dimmer, further back.
2. **A spacing scale.** 4, 8, 12, 16, 20, 24, 32. Inside a card 10-14, between cards 12, window padding 18-20, between sections 24.
3. **Two type sizes per screen, three at most.** Title 22-30 bold, body 14-16 medium, numbers heavy. Never more than two weights side by side.
4. **Colour with a job.** Ground and surfaces neutral; the accent only on what you press or must notice; gold for currency; green for success, red for danger. Never more than one saturated colour per area.
5. **Depth from light, not borders.** Surfaces one step lighter than the ground, a 1 px stroke at 90% transparency, a soft shadow under windows. No thick black outlines.
6. **Motion that answers.** Hover lifts 4%, press sinks to 95% and springs back, windows open from 92% with a Back ease in 0.4 s, numbers count up, toasts slide in. Nothing loops forever on screen.
7. **Icons from one family.** Lucide, one stroke weight, sized 16 (inline), 20 (buttons), 24-32 (headers), 48-64 (cards). Tint them; never mix with emoji or other packs.
8. **Mobile first.** Touch targets at least 44 px tall, nothing important in the top 60 px (Roblox top bar) or under thumbs at the bottom corners, `UI.Screen` scales the 1280x720 design to every device.

## Setup
```lua
-- StarterPlayerScripts/ShopController (LocalScript)
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local UI = require(ReplicatedStorage:WaitForChild("CreatorzUI"))

UI.setTheme("midnight") -- or "daylight", "candy", then overrides:
UI.setTheme({ accent = "#FF7A3D", accent2 = "#FFB547" })

local screen = UI.Screen("Shop") -- ScreenGui in PlayerGui, scaled for the device
```
Themes: `midnight` (dark, violet to blue accent), `daylight` (light, blue), `candy` (purple, pink to orange, rounder, Fredoka). Match the game: a horror game wants midnight with a red accent, a simulator candy, a tycoon daylight or midnight with gold.

## Components
Every constructor takes one table. Common fields: `parent`, `order` (LayoutOrder), `name`.

| Call | Returns | Fields |
|---|---|---|
| `UI.Screen(name, {order, minScale, maxScale})` | ScreenGui | in PlayerGui, IgnoreGuiInset, UIScale for the device |
| `UI.Window{title, subtitle, icon, size, position, closable, onClose}` | holder, api | `api.Body` to fill, `api:Open()`, `api:Close()`, `api:Toggle()` |
| `UI.Button{text, icon, variant, size, width, onClick}` | button, api | variants `primary` (gradient), `secondary`, `ghost`, `success`, `danger`, `gold`; sizes `sm` 34, `md` 44, `lg` 54 px; `api:SetText`, `api:SetEnabled` |
| `UI.IconButton{icon, size, variant, color, onClick}` | button | variants default, `primary`, `plain` |
| `UI.Card{title, subtitle, icon, image, tint, badge, badgeColor, price, currency, onClick, size}` | button | hover rings it in the accent |
| `UI.Tabs{tabs = {{id, text, icon}}, selected, onChange}` | frame, api | `api:Select(id)` |
| `UI.Currency{amount, icon, color, bare}` | frame, api | `api:Set(n)` counts up with a pop |
| `UI.Progress{value, color, color2, height, size}` | frame, api | `api:Set(0..1)` |
| `UI.Toggle{value, onChange}` | button, api | `api:Set(bool)` |
| `UI.Badge{text, icon, color, soft}` | frame | soft = tinted background, coloured text |
| `UI.Toast(screen, {text, kind, icon, duration})` | frame | kinds `info`, `success`, `warning`, `error`; stacks top right |
| `UI.Modal(screen, {title, text, icon, confirm, cancel, variant, onConfirm, onCancel})` | frame | dims the screen |
| `UI.Grid{cell, gap, size}` | frame | UIGridLayout, cell default 176x214 |
| `UI.Stack{direction = "row"/"column", gap, align, padding, size}` | frame | UIListLayout |
| `UI.Scroll{size, padding}` | ScrollingFrame | auto canvas, thin bar |
| `UI.Text{text, style, size, weight, color, dim, width, align}` | TextLabel | styles `display`, `title`, `heading`, `body`, `label`, `caption`, `number`; RichText on |
| `UI.Icon{name, size, color}` | ImageLabel | any Lucide name |
| `UI.tween(inst, props, duration, style, direction)` | Tween | Quint Out by default |
| `UI.press(guiButton)` | UIScale | hover and press motion for your own buttons |
| `UI.theme`, `UI.font(weight)`, `UI.formatNumber(n)`, `UI.iconNames()` | | |

## Icons
Lucide names, lowercase with dashes. Checked to exist in the installed version:
- Currency and shop: coins gem diamond wallet piggy-bank banknote circle-dollar-sign shopping-bag shopping-cart store tag ticket percent gift receipt badge-percent hand-coins
- Rewards and progress: trophy award crown star sparkles sparkle badge-check party-popper rocket flame zap target calendar-check hourglass timer clock trending-up
- Combat and items: sword swords shield shield-check crosshair skull axe pickaxe hammer wand bomb flask-conical heart heart-pulse backpack package box key lock unlock
- Players and social: user users user-plus user-check smile message-circle send share-2 thumbs-up handshake
- Navigation and system: home menu settings settings-2 x check plus minus chevron-right chevron-left chevron-up chevron-down arrow-right arrow-left search filter refresh-cw log-out info alert-triangle bell volume-2 volume-x music eye eye-off
- World: compass mountain trees tree-pine leaf sun moon cloud snowflake wind waves fish car bike plane castle tent anchor flag map-pin globe
- Game: gamepad-2 joystick dice-5 puzzle layers grid-3x3 list

Others: `UI.iconNames()` lists all 1,462. `medal`, `map`, `droplet`, `wand-2` and `bow-arrow` do not exist in this version.

## Shop
```lua
local UI = require(game:GetService("ReplicatedStorage"):WaitForChild("CreatorzUI"))
local Remotes = game:GetService("ReplicatedStorage"):WaitForChild("Remotes")
local screen = UI.Screen("Shop")

local holder, win = UI.Window({ parent = screen, title = "Shop", subtitle = "Daily stock", icon = "shopping-bag", size = UDim2.fromOffset(820, 540) })
local _, coins = UI.Currency({ parent = win.Header, amount = 1250 })
coins.Frame.AnchorPoint = Vector2.new(1, 0.5)
coins.Frame.Position = UDim2.new(1, -52, 0.5, 0)

local _, tabs = UI.Tabs({ parent = win.Body, tabs = {
	{ id = "weapons", text = "Weapons", icon = "swords" },
	{ id = "pets", text = "Pets", icon = "heart" },
	{ id = "boosts", text = "Boosts", icon = "zap" },
} })

local scroll = UI.Scroll({ parent = win.Body, size = UDim2.new(1, 0, 1, -50) })
scroll.Position = UDim2.fromOffset(0, 50)
local grid = UI.Grid({ parent = scroll, cell = UDim2.fromOffset(172, 212) })

local ITEMS = {
	{ id = "galaxy_karambit", title = "Galaxy Karambit", subtitle = "Legendary", icon = "sword", tint = Color3.fromHex("#5B3FD6"), price = 2400, badge = "NEW" },
	{ id = "shield", title = "Ember Shield", subtitle = "Rare", icon = "shield", tint = Color3.fromHex("#E2502A"), price = 900 },
}
for i, item in ipairs(ITEMS) do
	UI.Card({ parent = grid, order = i, title = item.title, subtitle = item.subtitle, icon = item.icon, tint = item.tint, price = item.price, badge = item.badge,
		onClick = function()
			UI.Modal(screen, { title = "Buy " .. item.title .. "?", icon = "shopping-cart", text = "It costs " .. UI.formatNumber(item.price) .. " coins.", confirm = "Buy", confirmIcon = "check",
				onConfirm = function()
					Remotes.BuyItem:FireServer(item.id) -- the server checks the price and the balance
				end })
		end })
end

Remotes.Purchased.OnClientEvent:Connect(function(ok, balance, name)
	coins:Set(balance)
	UI.Toast(screen, ok and { text = name .. " is yours", kind = "success" } or { text = "Not enough coins", kind = "error" })
end)
```
The server owns prices and balances (see creatorz-roblox-scripting): the client asks, the server checks, then answers with the new balance.

## HUD
```lua
local screen = UI.Screen("HUD", { order = 5 })
local top = UI.Stack({ parent = screen, direction = "row", gap = 10 })
top.Position = UDim2.fromOffset(20, 64) -- below the Roblox top bar
local _, coins = UI.Currency({ parent = top, amount = 0 })
local _, gems = UI.Currency({ parent = top, amount = 0, icon = "gem", color = Color3.fromHex("#3FB8FF") })

local level = UI.Stack({ parent = screen, direction = "column", gap = 6 })
level.AnchorPoint = Vector2.new(0.5, 1)
level.Position = UDim2.new(0.5, 0, 1, -24)
UI.Text({ parent = level, text = "Level <b>12</b>", style = "label", order = 1 })
local _, xp = UI.Progress({ parent = level, value = 0.4, size = UDim2.fromOffset(360, 12), order = 2 })

local menu = UI.Stack({ parent = screen, direction = "column", gap = 10 })
menu.AnchorPoint = Vector2.new(0, 0.5)
menu.Position = UDim2.new(0, 20, 0.5, 0)
-- `shop` is the api UI.Window returned for the shop
UI.IconButton({ parent = menu, icon = "shopping-bag", size = 52, variant = "primary", order = 1, onClick = function() shop:Toggle() end })
UI.IconButton({ parent = menu, icon = "backpack", size = 52, order = 2 })
UI.IconButton({ parent = menu, icon = "settings", size = 52, order = 3 })
```

## Daily reward
```lua
local _, win = UI.Window({ parent = screen, title = "Daily reward", icon = "gift", size = UDim2.fromOffset(560, 330) })
local row = UI.Stack({ parent = win.Body, direction = "row", gap = 10 })
for day = 1, 5 do
	UI.Card({ parent = row, order = day, size = UDim2.fromOffset(92, 132), title = "Day " .. day, icon = day == 5 and "crown" or "coins", price = day * 100, badge = day == 3 and "TODAY" or nil })
end
local claim = UI.Button({ parent = win.Body, text = "Claim", icon = "sparkles", variant = "gold", size = "lg", width = 1 })
claim.AnchorPoint = Vector2.new(0, 1)
claim.Position = UDim2.fromScale(0, 1)
win:Open()
```

## Settings
```lua
local _, win = UI.Window({ parent = screen, title = "Settings", icon = "settings", size = UDim2.fromOffset(480, 360) })
local list = UI.Stack({ parent = win.Body, gap = 14, size = UDim2.fromScale(1, 1) })
local function row(label, icon, value, onChange, order)
	local r = UI.Stack({ parent = list, direction = "row", gap = 12, order = order })
	UI.Icon({ parent = r, name = icon, size = 20, color = UI.theme.dim, order = 1 })
	UI.Text({ parent = r, text = label, order = 2 })
	UI.Toggle({ parent = r, value = value, onChange = onChange, order = 3 })
end
row("Music", "music", true, function(on) end, 1)
row("Sound effects", "volume-2", true, function(on) end, 2)
row("Low graphics", "zap", false, function(on) end, 3)
```

## Layout notes
- Position with AnchorPoint plus Scale and Offset together: `AnchorPoint = (1, 0)`, `Position = UDim2.new(1, -20, 0, 64)` pins to the top right with a margin, on every screen.
- Let content size itself (`AutomaticSize`) and lay it out with Stack or Grid; set sizes only on windows, cards and bars.
- One window open at a time; opening another closes the first. Esc or the X closes. Keep the HUD visible behind windows.
- Text that changes (prices, names) never overflows: give it `width` so it wraps, or keep it short.
- Test at 1280x720 and in the device emulator (phone landscape) with `studio_playtest` and `studio_screenshot`. Fix overlaps, cut text and touch targets under 44 px before reporting.

## Cloning a reference image

When the user attaches a screenshot, a mockup or a game UI, it is the specification. A clone is
measured, not eyeballed:

1. **Read the image before writing code.** List the screen size and aspect, the safe margins, the
   number of columns, the header/body/footer split, and the component inventory (buttons, cards,
   tabs, badges, bars).
2. **Extract tokens.** Background, surface, surface-2, stroke, text, dim and one accent as hex;
   the type scale (title, heading, body, label, caption) with weights; the radius steps (8, 12, 16,
   999); the spacing rhythm (4/8/12/16/24/32); the shadow depth.
3. **Reproduce the geometry.** Convert pixel positions to a 1280x720 canvas with Scale + Offset:
   `UDim2.new(x / 1280, 0, y / 720, 0)`, sizes in offsets. Keep the same alignment anchors, the
   same gaps and the same visual order. A component may be rebuilt with CreatorzUI, but its box,
   padding and type must match the image.
4. **Map every component** to the closest CreatorzUI constructor; customise through fields
   (`variant`, `size`, `tint`, `badge`, `width`) instead of nesting new frames. Icons come from
   Lucide and must match the reference's meaning and stroke weight.
5. **Compare.** `studio_playtest` + `studio_screenshot` at 1280x720, then in the device emulator.
   Put the screenshot next to the reference: fix alignment, padding, contrast, font size, hierarchy
   and any cut text. Repeat until the two read as the same design.
6. **Say what changed** when the reference cannot be reproduced exactly (unavailable font, 3D art,
   image asset): name the substitution and keep the layout intact.

Rules that make a clone read as one design:
- One accent colour, used only on the primary action, the selected tab and the thing the player must
  notice. Everything else is neutral.
- Two type sizes per screen, three at most. Numbers are heavy and tabular; labels are dim.
- Same radius on every card, button and panel of the same level; same 1 px stroke at 90% transparency.
- Content aligns to a grid: 20 px outer margin, 12 px gutters, 16-20 px card padding. No element
  floats half a step off.
- Images and gradients sit inside the surface, never bleeding past its radius.

## Never
- Default grey frames, `SourceSans`, `Arial`, pure #FFFFFF panels on pure #000000.
- Emoji or images found on the internet as icons.
- Animations that loop on idle UI (pulsing, spinning, bouncing).
- Logic in the UI that decides money, items or rewards. The UI asks; the server decides.

## Designz handoff

When the screen was designed in Designz, the artboard is the spec: 1280×720 offsets, exact colours,
gradients, radii, type sizes and icon names. `designz_export` produces a LocalScript that rebuilds it
with plain frames; use it as a starting point, then replace the surfaces with CreatorzUI components so
hover, press, focus and scaling come for free.

Mapping:

| Designz | CreatorzUI / Roblox |
| --- | --- |
| panel / card | `UI.Card` inside a `UI.Window`, or a Frame with UICorner + UIStroke |
| gradient fill (fill2 + angle) | `UIGradient` with the same two stops, Rotation = angle − 90 |
| shadow | `ImageLabel` shadow or a dark Frame behind; Roblox has no blur |
| glow | a translucent accent Frame 2-4 px larger, or `UIStroke` + gradient |
| icon node | `UI.Icon(name)` (same Lucide names as Designz) |
| text | Roblox Font closest to `fontFamily` (Designz shows it) |
| radius | UICorner, same px at 1× then scaled |
| artboard | `UI.Screen` (UIScale) |

Do not copy the export's pixel offsets into a `ScreenGui` without scaling: wrap it in CreatorzUI's
`UI.Screen`, which maps 1280×720 to every device including phones and consoles.

## States and motion checklist

Every interactive component needs: default, hover (lift 2-4%, surface +6% lightness), pressed (95%
scale, 80 ms), disabled (40% opacity, no hover), and focus for gamepad. Numbers count up; windows open
from 92% with a Back ease in 0.35-0.45 s; toasts slide in and auto-dismiss after 3 s. Nothing loops on
idle UI. The UI asks the server; the server decides money, items and rewards.


---

# MERGED SKILL — Folk Stud UI (folk-stud-ui)

> Merged from `creatorz-ui-development/RobloxUISkill.skill` (skill id `folk-stud-ui`). All of its files live alongside this skill under `references/`, `scripts/` and `references/images/`. Nothing from either skill was deleted.

---
name: folk-stud-ui
description: >-
  Build and tune Roblox menus in the Folk Stud UI style, a white studded sheet with no title bar, thick black outlines, burning vivid colours, spinning light rays and chunky animated buttons, with a ready left rail HUD, shop, quests, backpack, index, settings and rebirth windows that work right after install. Use this whenever someone asks for a stud UI, a "steal a" style menu, a simulator shop, crate or egg shop, quest tab, daily or weekly quests, backpack or inventory, pet or item index, settings menu, rebirth window, HUD buttons on the left rail, or any cartoon Roblox menu in this look. Also use it when they want icons from the FOLK Icon Pack zip, or when they have added their own images to one of these menus and say things like "fix and adjust them", "tune the colours" or "make the background blurry", even if they never name the style.
---

# Folk Stud UI

A white studded sheet with thick black stickers on it. The title, icon and X break out of the frame, and all colour comes from the objects. The menu is meant to be handed to people who will drop in their own art, so expect that and treat their edits as the source of truth.

## Quick start

When someone asks for this with no other direction, build it all straight away from the sample content, and let them react to it. They get a left rail with Shop, Quests, Rebirth, Backpack, Index and Settings squares, and each window starts closed and pops open from the rail. Follow `references/studio-workflow.md` to install:

1. `ReplicatedStorage.FolkStudUI` from `scripts/FolkStudUI.lua`
2. `StarterPlayerScripts.FolkStudClient` from `scripts/FolkStudClient.lua`
3. Build in Edit mode, into `StarterGui`, from `scripts/sample_config.lua`. Set `Enabled = false` on `FolkShop`, `FolkQuests`, `FolkRebirth`, `FolkBackpack`, `FolkIndex` and `FolkSettings`

Then check for the icon pack with `py scripts/icons.py where`. If it is there, offer to replace the placeholder icons with matching ones from it, following `references/icon-pack.md`. If it is not, carry on: the menus work without it.

## Files

- `scripts/FolkStudUI.lua`: the kit. `M.hud`, `M.shop`, `M.quests`, `M.setQuest`, `M.backpack`, `M.equipItem`, `M.index`, `M.setFound`, `M.selectItem`, `M.settings`, `M.settingsLive`, `M.setSetting`, `M.rebirth`, `M.live`, `M.hudLive`, `M.show`, `M.pop`, `M.setBar`, and the colour tokens.
- `scripts/FolkStudClient.lua`: runs the rail and the windows.
- `scripts/sample_config.lua`: placeholder content to copy and edit. Leave a section out and its side tab goes too.
- `scripts/icons.py`: finds icons in the separate icon pack zip without unzipping it, and copies the chosen ones out. See `references/icon-pack.md`.
- `references/asset-ids.md`: the known IDs: studs, rays, shop, rebirth and gift icons, pointer. Check it before asking for an ID.
- `scripts/prepare_background.py`: bakes the blur for a banner background.
- `references/images/`: the reference screenshots this style comes from: rebirth, index, HUD, exclusive shop and the rainbow shop. Look at them before building a new screen, and copy their construction, not their art or names.
- `references/studio-workflow.md`: installing through the Studio tools, uploading images and testing. Read it before the first build, because those tools have traps.
- `references/style-spec.md`: every measurement, plus layouts for an index, featured offers and a HUD. Read it for any screen the templates do not cover.

## Build order

1. Find the place with `list_roblox_studios`, and confirm it is the one the user means.
2. Install the kit and build into `StarterGui`, so the user can see and edit the window without pressing Play.
3. Add a LocalScript that calls `M.live` on the copy in `PlayerGui`. Leave the buy and gift handlers for the game's own purchase code, and grant on the server.
4. Test in Play, then report what was and was not tested.
5. For another screen, reuse the kit's helpers and tokens, not new ones, so it stays one style.

## The rules, and why

These all came from a real build being corrected by eye.

| Rule | Why |
|---|---|
| Use the most burning tone of every colour | Pale, pastel or greyed versions look stale. Do not lighten by mixing in white. Dark shades are for lips and outlines only, never button faces or bar tracks: a bar track is white with a black outline. This beats a colour sampled from a reference |
| All text gets a `UIStroke` of 3.7 with `LineJoinMode` Bevel | Round closes up the holes in O and 0. Miter throws spikes off corners, worst on small text |
| Stud texture `3014551673`: sheet tile 50 x 46 at `ImageTransparency` 0.8, buttons and cards tile 48 x 48 at about 0.55-0.75 | It holds 2 x 2 studs, so the tile is twice the stud step. At full strength it looks noisy |
| No studs on the X | It should read as plain and instant |
| No studs on a picture background | They fight the picture |
| No title bar. Centre the title's letters on the top border line, with the icon hanging over the corner | This is the style's signature. Centre the letters by eye in a capture, because the text box and the letters differ |
| Centre anchor every button, scale with a `UIScale` | A top left anchor makes a button grow toward its lower right |
| Keep the screen fit and the open pop on two separate `UIScale`s | The camera size is near zero at Play start. A pop that tweens back to a saved fit value leaves the window invisible, and this only shows in a real Play start |
| Anchor so the window, not its canvas, is centred | Overflow margins otherwise push the window off centre |
| Labels hug their text with `AutomaticSize.X` | A wide label is awkward to select in Studio |
| Black outlines on vivid cards | A rarity coloured outline disappears against a bright face |
| Pressable things get a lip and studs. Things you only read stay flat | The lip tells the player what can be pressed |
| Name a text stroke `UIStroke`, not a made up word | People look for it by name in the Explorer |
| Screens start closed and open from a rail of gradient squares: icon inside, word underneath it and still inside | The HUD stays clear, and the rail teaches where things are |
| Keep the menu alive | Light rays spin behind heroes and top rewards, heroes float, tags wiggle, the best deal's outline glints, and cards pop in one after another. A still shop looks unfinished. `M.live` skips idle motion when the player has reduced motion on |
| Black outline and drop shadow on hero art, hard shadows under cards, a drop only under text of 30 px and up | They lift the art off vivid backgrounds and sell the sticker look |
| Every state of a button stays burning. A finished button is the flat lime gradient with white text, no studs and no lip | A dark teal DONE! was rejected on sight as ugly. Losing the studs and lip is what says it can no longer be pressed, so the colour does not have to go dull |
| A row that holds its own buttons gets `NoHover` | Only the button inside should grow, or the row and its button both move under the mouse |
| Keep anything fixed to a heading clear of the X | The X overhangs the top right corner, so a pill flush with the right edge gets its corner covered at the top of the scroll |
| Flat icons get a black outline and shadow: use `sticker`, not a bare image. The exception is a 3D preview of the model | A bare icon looks empty on a vivid card, and thin art like a sword almost disappears |
| A selected tile gets a thick gold outline | White disappears against the white sheet |
| Matching labels get the same size, height and shadow | A drop on one and not its neighbour reads as a heavier stroke, even when both strokes are 3.7. Set one size that fits the longest word |

Copy the construction of a reference, never its art or names. Offer to draw new icons, or use the user's own.

## Adding a screen

`M.quests` is the pattern to copy for any scrolling screen:

1. Inside `FolkStudUI`, call the local `shell(parent, cfg, name, kind, title, icon)`, which makes the window, X, title and scroll, then lay out rows into its content.
2. Give each section a heading, set the content and canvas size from the final `y`, and call `sideTabs` so tabs jump and follow the scroll.
3. Add a square to `hud.buttons` with `opens = "<ScreenName>"`, and pass the screen to `M.hudLive` and `M.live` in the client.
4. Rebuild only the new screen and `FolkHud`. Rebuilding the others throws away edits the user made to them. Set `Enabled = false` on the new screen.

## The quest window

A quest is `{ id, title, desc, have, need, reward, rewardIcon, color, icon, hero, state }`, and sections are `{ name, timer, icon, color, quests }`. Leave `timer` out and the pill goes too. The timer text is plain sample text, so the game has to update it.

| State | Button | Row |
|---|---|---|
| `go`, the default while `have < need` | Blue GO, studded | Plain. Rays only on a `hero` row |
| `ready`, the default once `have >= need` | Lime CLAIM, studded | Rays behind the icon, and the outline glints gold |
| `done`, only ever set by you | Flat lime DONE! | Outline back to black, a small pop |

`M.setQuest(gui, id, have, need, state)` updates a row and tweens its bar. Pass nil for `have` and `need` to keep the counts, as a claim does. In the template, Go closes the window and Claim marks the row done with no reward. Before shipping, make Claim ask the server, which checks progress and pays, and show its answer, because a client that pays can be exploited. Make Go point the player at the quest.

A row is only a visual state, so a rebuild resets it to the config. Calling `setQuest` in Edit mode writes that state into `StarterGui`, so rebuild afterwards.

## The item screens

Backpack and Index share a scrolling tile list on the left, 4 tiles across, and a card on the right that shows the selected item. Sections become side tabs.

- **Tiles:** `{ id, name, rarity, art, desc, stats = { { "DAMAGE", "120" }, { "SPEED", "1.2" } } }`, with at most two stats. Rarity is Common, Rare, Epic, Legendary, Mythic or Divine, and sets the colours.
- **Backpack:** an item also takes `equipped` and `use`. `use` is the button's word: EQUIP by default, or something like OPEN or USE. Only EQUIP items mark themselves worn. `slots` adds a count on the top border. Keep what a player owns on the server, and fill the screen from it.
- **Index:** each section is a world, with `color`, `icon` or `background`, `reward` and `rewardArt`. An item with `found = true` shows in full, and the rest are black silhouettes called ???. `M.setFound(gui, id, true)` reveals one and updates the bar. `claim` sets the bottom button's words.
- Item art uses the same values as everywhere else, so a long sword can be `{ id = ..., rot = 40, scale = 1.35 }`.

## The settings window

A row is `{ id, title, desc, value, color, icon }` plus `kind`: nothing for a toggle, `"slider"` with `min` and `max`, or `"button"` with `label`. Run it with `M.settingsLive(gui, { change = fn(id, value), press = fn(id) })`, not `M.live`, because the sliders need it. Scrolling pauses during a slider drag. The template saves nothing: apply each change, save it through the server, and load saved values with `M.setSetting`. Sliders have code for touch, but only the mouse has been tested.

## When the user adds their own art

This is the most common request after the first build: they swap images in Studio, then say something like "added new images, fix and adjust them and the rest".

Start by reading the live GUI. List every `ImageLabel` whose image is not a kit default, with its position, size, rotation and `ScaleType`, and take a capture. Then patch in place, because rebuilding would throw away their edits. Apply the same fix to the module too, so a rebuild keeps it.

Look for these patterns:

| What you find | Fix |
|---|---|
| A picture placed in a `Studs` layer, so it is faint and tinted | Give it its own opaque `Background` layer with `ScaleType` Crop and matching corners |
| A sticker whose `Art` was swapped but its `Ink` copies were not, so the old shape shows as the outline | Set every `Ink` image to the new art |
| Long thin art, like a sword, looks tiny in a square slot | Rotate about 40 degrees and enlarge, so it fills the diagonal. Slightly larger for rarer items reads well |
| `ScaleType` Crop on an item, cutting off wings or flames | Use Fit, at one consistent size across its row |
| An icon touching a button | Shrink or move the icon, not the button |
| New art in only some slots | Offer to carry it into contents strips, bundles and side tabs, so placeholders do not remain |
| Muddy colours from see-through cards over a picture | Make the cards opaque. Gold over blue turns olive |

**Backgrounds that compete with the content.** Do not fade the image, since transparency makes it stale. Bake a blur with `prepare_background.py` and upload the result. A blur of 5 at 1024 px wide kept the scene readable; 9 was too much. The tool's default raises saturation so it stays vivid. If they supplied a screenshot, crop its buttons and dark corners with `--crop`.

**Getting the source file.** Image ids return no usable thumbnail from the Roblox API, though decal ids do. Failing that, use the file the user pasted in the chat. Say so if the only copy is a low resolution screenshot.

**Decal ids.** A decal id does not load in an `Image` property. Find the image id with `game:GetObjects("rbxassetid://<decal>")[1].Texture`.

Report which images you changed and which placeholders remain, then let them steer. They will react to what they see, often in one line ("no stud on background, slightly less blurry"), so make that exact change and keep the rest.

**New animated parts** are driven by attributes, so they survive being edited in Studio: `Spin`, `Float`, `Wiggle`, `Beat`, `Glint`, `Turn`, `Slide`, and `Reveal` for the cascade. Use the kit's `sticker` for hero art and `rays` behind it.

## What to check before calling it done

Compare a capture against the rules, zoomed in on text. Check that each scroll section looks right, not just the top. In Play, confirm the window appears from a fresh start, tabs jump and follow scrolling including at the very bottom, hover and press keep the button's centre fixed, X closes it, and every rail square still opens its window. On quests, click Claim and Go, and look at each state, not just the default. Say plainly what was not tested, such as phone sizes.

Purchases, quest and index rewards, the items a player owns, and saved settings are not connected in the template. Use `MarketplaceService` for purchases, and keep quest progress and payouts on the server: the client only asks to claim, then shows the answer with `M.setQuest`.
