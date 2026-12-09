---
name: creatorz-roblox-ui
description: Design and build game interfaces in Roblox with CreatorzUI - the rules that separate a polished UI from a default one (hierarchy, spacing, colour, type, motion, mobile), how to clone a reference image exactly (tokens, geometry, component mapping, screenshot comparison), the full component API (Screen, Window, Button, Card, Tabs, Currency, Progress, Toggle, Badge, Toast, Modal, Grid, Icon), 1,462 Lucide icons by name, and complete shop, HUD, daily reward, inventory and settings examples. Read before building any interface in a Roblox place.
---

# Roblox interfaces with CreatorzUI

`studio_ui_kit` installs **CreatorzUI** in `ReplicatedStorage`: themed components with their hover, press, open and count-up motion built in, and the Lucide icon set (lucide-roblox, MIT; icons ISC). Build every interface with it from LocalScripts. Never ship default grey Roblox frames, Arial-like text or emoji as icons.

## The bar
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
