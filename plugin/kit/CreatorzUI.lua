-- CreatorzUI: interface components for Roblox games, installed into the place by the Creatorz plugin.
-- Every component returns its root instance plus a small object to drive it. Icons come from Lucide
-- (lucide-roblox, MIT; Lucide icons, ISC) through UI.Icon and the `icon` field of components.
--
--   local UI = require(game:GetService("ReplicatedStorage"):WaitForChild("CreatorzUI"))
--   UI.setTheme("midnight")
--   local screen = UI.Screen("Shop")
--   local win = UI.Window({ parent = screen, title = "Shop", icon = "shopping-bag" })
--   win:Open()

local Players = game:GetService("Players")
local TweenService = game:GetService("TweenService")
local Workspace = game:GetService("Workspace")

local Lucide = require(script:WaitForChild("Lucide"))

local UI = {}
UI.Version = "1.0.0"
UI.Lucide = Lucide

-- ------------------------------------------------------------------ themes
local function rgb(hex)
	return Color3.fromHex(hex)
end

local THEMES = {
	midnight = {
		ground = rgb("#0B0C12"),
		surface = rgb("#14161F"),
		raised = rgb("#1C1F2C"),
		stroke = rgb("#FFFFFF"),
		strokeTransparency = 0.9,
		text = rgb("#F5F6FB"),
		dim = rgb("#9AA0B4"),
		faint = rgb("#5D6378"),
		accent = rgb("#7C5CFF"),
		accent2 = rgb("#3FB8FF"),
		onAccent = rgb("#FFFFFF"),
		success = rgb("#33D69F"),
		warning = rgb("#FFB648"),
		danger = rgb("#FF5470"),
		gold = rgb("#FFC93D"),
		overlay = rgb("#05060A"),
		radius = 14,
		font = "BuilderSans",
	},
	daylight = {
		ground = rgb("#EEF0F6"),
		surface = rgb("#FFFFFF"),
		raised = rgb("#F2F4F9"),
		stroke = rgb("#0E1222"),
		strokeTransparency = 0.9,
		text = rgb("#141726"),
		dim = rgb("#5E6478"),
		faint = rgb("#9AA0B4"),
		accent = rgb("#2F6BFF"),
		accent2 = rgb("#00B7FF"),
		onAccent = rgb("#FFFFFF"),
		success = rgb("#14B87A"),
		warning = rgb("#F29A1A"),
		danger = rgb("#EF3E5C"),
		gold = rgb("#F5A800"),
		overlay = rgb("#0E1222"),
		radius = 14,
		font = "BuilderSans",
	},
	candy = {
		ground = rgb("#1B1033"),
		surface = rgb("#26174A"),
		raised = rgb("#32205F"),
		stroke = rgb("#FFFFFF"),
		strokeTransparency = 0.86,
		text = rgb("#FFF6FF"),
		dim = rgb("#C9B6EA"),
		faint = rgb("#8A76B3"),
		accent = rgb("#FF4FA3"),
		accent2 = rgb("#FFB13B"),
		onAccent = rgb("#FFFFFF"),
		success = rgb("#3EE7B0"),
		warning = rgb("#FFD23F"),
		danger = rgb("#FF5A6E"),
		gold = rgb("#FFD23F"),
		overlay = rgb("#0D0620"),
		radius = 18,
		font = "FredokaOne",
	},
}

local theme = table.clone(THEMES.midnight)
UI.theme = theme

-- Picks a preset by name, or merges a table of overrides into the current theme.
function UI.setTheme(nameOrTable, overrides)
	local base = type(nameOrTable) == "string" and THEMES[nameOrTable] or nil
	if base then
		for k, v in pairs(base) do
			theme[k] = v
		end
	elseif type(nameOrTable) == "table" then
		overrides = nameOrTable
	end
	if overrides then
		for k, v in pairs(overrides) do
			theme[k] = typeof(v) == "string" and string.sub(v, 1, 1) == "#" and rgb(v) or v
		end
	end
	return theme
end

UI.themes = THEMES

-- ------------------------------------------------------------------ helpers
local function make(class, props, children)
	local inst = Instance.new(class)
	local parent = nil
	for k, v in pairs(props or {}) do
		if k == "Parent" then
			parent = v
		else
			inst[k] = v
		end
	end
	for _, child in ipairs(children or {}) do
		child.Parent = inst
	end
	if parent then
		inst.Parent = parent
	end
	return inst
end
UI.make = make

local WEIGHTS = {
	regular = Enum.FontWeight.Regular,
	medium = Enum.FontWeight.Medium,
	semibold = Enum.FontWeight.SemiBold,
	bold = Enum.FontWeight.Bold,
	heavy = Enum.FontWeight.ExtraBold,
}

local function font(weight)
	local ok, face = pcall(Font.fromName, theme.font, WEIGHTS[weight] or Enum.FontWeight.Medium)
	if ok then
		return face
	end
	return Font.fromName("GothamSSm", WEIGHTS[weight] or Enum.FontWeight.Medium)
end
UI.font = font

function UI.tween(inst, props, duration, style, direction)
	local tw = TweenService:Create(inst, TweenInfo.new(duration or 0.18, style or Enum.EasingStyle.Quint, direction or Enum.EasingDirection.Out), props)
	tw:Play()
	return tw
end
local tween = UI.tween

local function corner(radius)
	return make("UICorner", { CornerRadius = UDim.new(0, radius or theme.radius) })
end

local function stroke(color, transparency, thickness)
	return make("UIStroke", {
		Color = color or theme.stroke,
		Transparency = transparency or theme.strokeTransparency,
		Thickness = thickness or 1,
		ApplyStrokeMode = Enum.ApplyStrokeMode.Border,
	})
end

local function padding(all, x)
	return make("UIPadding", {
		PaddingTop = UDim.new(0, all),
		PaddingBottom = UDim.new(0, all),
		PaddingLeft = UDim.new(0, x or all),
		PaddingRight = UDim.new(0, x or all),
	})
end

local function gradient(a, b, rotation)
	return make("UIGradient", { Color = ColorSequence.new(a, b), Rotation = rotation or 90 })
end

local function lighten(c, amount)
	return c:Lerp(Color3.new(1, 1, 1), amount)
end

local function stack(direction, gap, align)
	return make("UIListLayout", {
		FillDirection = direction == "row" and Enum.FillDirection.Horizontal or Enum.FillDirection.Vertical,
		Padding = UDim.new(0, gap or 8),
		SortOrder = Enum.SortOrder.LayoutOrder,
		VerticalAlignment = direction == "row" and Enum.VerticalAlignment.Center or Enum.VerticalAlignment.Top,
		HorizontalAlignment = align or Enum.HorizontalAlignment.Left,
	})
end

local function formatNumber(n)
	local s = tostring(math.floor(n + 0.5))
	local out = s:reverse():gsub("(%d%d%d)", "%1,"):reverse()
	return (out:gsub("^,", ""))
end
UI.formatNumber = formatNumber

-- ------------------------------------------------------------------ text and icons
local TEXT = {
	display = { 44, "heavy" },
	title = { 30, "bold" },
	heading = { 21, "bold" },
	body = { 16, "medium" },
	label = { 14, "semibold" },
	caption = { 12, "medium" },
	number = { 20, "heavy" },
}

function UI.Text(o)
	local spec = TEXT[o.style or "body"] or TEXT.body
	return make("TextLabel", {
		Name = o.name or "Text",
		BackgroundTransparency = 1,
		AutomaticSize = o.width and Enum.AutomaticSize.Y or Enum.AutomaticSize.XY,
		Size = o.width and UDim2.new(o.width, 0, 0, 0) or UDim2.new(),
		FontFace = font(o.weight or spec[2]),
		TextSize = o.size or spec[1],
		TextColor3 = o.color or (o.dim and theme.dim or theme.text),
		Text = o.text or "",
		TextWrapped = o.width ~= nil,
		RichText = true,
		TextXAlignment = o.align or Enum.TextXAlignment.Left,
		LayoutOrder = o.order or 0,
		Parent = o.parent,
	})
end

-- An icon from Lucide, tinted. `size` in pixels; 48 and under uses the sharp small sheet.
function UI.Icon(o)
	local size = o.size or 20
	local ok, asset = pcall(Lucide.GetAsset, o.name or o.icon, size <= 48 and 48 or 256)
	local img = make("ImageLabel", {
		Name = (o.name or o.icon or "icon"),
		BackgroundTransparency = 1,
		Size = UDim2.fromOffset(size, size),
		ImageColor3 = o.color or theme.text,
		ImageTransparency = o.transparency or 0,
		ScaleType = Enum.ScaleType.Fit,
		LayoutOrder = o.order or 0,
		Parent = o.parent,
	})
	if ok and asset then
		img.Image = asset.Url
		img.ImageRectSize = asset.ImageRectSize
		img.ImageRectOffset = asset.ImageRectOffset
	else
		warn("[CreatorzUI] Unknown icon: " .. tostring(o.name or o.icon))
	end
	return img
end

function UI.iconNames()
	return Lucide.IconNames
end

-- ------------------------------------------------------------------ screen
-- A ScreenGui that keeps a 1280x720 design readable from phones to 4K.
function UI.Screen(name, o)
	o = o or {}
	local parent = o.parent
	if not parent then
		local player = Players.LocalPlayer
		parent = player and player:WaitForChild("PlayerGui") or nil
	end
	local gui = make("ScreenGui", {
		Name = name or "CreatorzUI",
		ResetOnSpawn = false,
		IgnoreGuiInset = o.ignoreInset ~= false,
		ZIndexBehavior = Enum.ZIndexBehavior.Sibling,
		DisplayOrder = o.order or 10,
		Parent = parent,
	})
	local scale = make("UIScale", { Name = "Scale", Parent = gui })
	local function fit()
		local camera = Workspace.CurrentCamera
		if not camera then
			return
		end
		local vp = camera.ViewportSize
		scale.Scale = math.clamp(math.min(vp.X / 1280, vp.Y / 720), o.minScale or 0.62, o.maxScale or 1.5)
	end
	fit()
	if Workspace.CurrentCamera then
		Workspace.CurrentCamera:GetPropertyChangedSignal("ViewportSize"):Connect(fit)
	end
	return gui
end

-- ------------------------------------------------------------------ layout
function UI.Stack(o)
	local frame = make("Frame", {
		Name = o.name or "Stack",
		BackgroundTransparency = 1,
		AutomaticSize = o.size and Enum.AutomaticSize.None or Enum.AutomaticSize.XY,
		Size = o.size or UDim2.new(),
		LayoutOrder = o.order or 0,
		Parent = o.parent,
	}, { stack(o.direction, o.gap, o.align) })
	if o.padding then
		padding(o.padding).Parent = frame
	end
	return frame
end

function UI.Grid(o)
	return make("Frame", {
		Name = o.name or "Grid",
		BackgroundTransparency = 1,
		AutomaticSize = Enum.AutomaticSize.Y,
		Size = o.size or UDim2.fromScale(1, 0),
		LayoutOrder = o.order or 0,
		Parent = o.parent,
	}, {
		make("UIGridLayout", {
			CellSize = o.cell or UDim2.fromOffset(176, 214),
			CellPadding = UDim2.fromOffset(o.gap or 12, o.gap or 12),
			SortOrder = Enum.SortOrder.LayoutOrder,
			HorizontalAlignment = o.align or Enum.HorizontalAlignment.Left,
		}),
	})
end

function UI.Scroll(o)
	local scroll = make("ScrollingFrame", {
		Name = o.name or "Scroll",
		BackgroundTransparency = 1,
		BorderSizePixel = 0,
		Size = o.size or UDim2.fromScale(1, 1),
		CanvasSize = UDim2.new(),
		AutomaticCanvasSize = Enum.AutomaticSize.Y,
		ScrollBarThickness = 4,
		ScrollBarImageColor3 = theme.faint,
		ScrollBarImageTransparency = 0.3,
		ScrollingDirection = Enum.ScrollingDirection.Y,
		LayoutOrder = o.order or 0,
		Parent = o.parent,
	})
	padding(o.padding or 2, (o.padding or 2) + 6).Parent = scroll
	return scroll
end

-- ------------------------------------------------------------------ buttons
local VARIANTS = {
	primary = function()
		return theme.accent, theme.accent2, theme.onAccent
	end,
	secondary = function()
		return theme.raised, theme.raised, theme.text
	end,
	ghost = function()
		return theme.surface, theme.surface, theme.dim
	end,
	success = function()
		return theme.success, lighten(theme.success, 0.25), theme.onAccent
	end,
	danger = function()
		return theme.danger, lighten(theme.danger, 0.2), theme.onAccent
	end,
	gold = function()
		return theme.gold, lighten(theme.gold, 0.35), rgb("#2A1B00")
	end,
}

local SIZES = { sm = { 34, 13, 14, 12 }, md = { 44, 15, 18, 16 }, lg = { 54, 18, 22, 20 } }

-- Hover lifts, press sinks, release springs back. Works on any GuiButton with a UIScale child.
function UI.press(button, scale, onHover)
	scale = scale or button:FindFirstChildOfClass("UIScale") or make("UIScale", { Parent = button })
	local hovering = false
	button.MouseEnter:Connect(function()
		hovering = true
		tween(scale, { Scale = 1.04 }, 0.16)
		if onHover then
			onHover(true)
		end
	end)
	button.MouseLeave:Connect(function()
		hovering = false
		tween(scale, { Scale = 1 }, 0.2)
		if onHover then
			onHover(false)
		end
	end)
	button.MouseButton1Down:Connect(function()
		tween(scale, { Scale = 0.95 }, 0.08)
	end)
	button.MouseButton1Up:Connect(function()
		tween(scale, { Scale = hovering and 1.04 or 1 }, 0.35, Enum.EasingStyle.Back)
	end)
	return scale
end

function UI.Button(o)
	local top, bottom, ink = (VARIANTS[o.variant or "primary"] or VARIANTS.primary)()
	local dims = SIZES[o.size or "md"]
	local button = make("TextButton", {
		Name = o.name or (o.text and o.text:gsub("%s", "") or "Button"),
		AutoButtonColor = false,
		BackgroundColor3 = Color3.new(1, 1, 1),
		Text = "",
		AutomaticSize = o.width and Enum.AutomaticSize.None or Enum.AutomaticSize.X,
		Size = o.width and UDim2.new(o.width, 0, 0, dims[1]) or UDim2.fromOffset(0, dims[1]),
		LayoutOrder = o.order or 0,
		Parent = o.parent,
	}, {
		corner(math.min(theme.radius, dims[1] / 2)),
		gradient(top, bottom, 90),
		padding(0, dims[2] + 4),
	})
	if o.variant == "secondary" or o.variant == "ghost" then
		stroke().Parent = button
	else
		-- a light rim along the top edge gives primary buttons their volume
		make("UIStroke", { Color = lighten(top, 0.4), Transparency = 0.55, Thickness = 1, ApplyStrokeMode = Enum.ApplyStrokeMode.Border, Parent = button })
	end
	local row = make("Frame", {
		Name = "Content",
		BackgroundTransparency = 1,
		Size = UDim2.fromScale(o.width and 1 or 0, 1),
		AutomaticSize = o.width and Enum.AutomaticSize.None or Enum.AutomaticSize.X,
		Parent = button,
	}, { stack("row", 8, Enum.HorizontalAlignment.Center) })
	if o.icon then
		UI.Icon({ name = o.icon, size = dims[3], color = ink, parent = row, order = 1 })
	end
	local label
	if o.text then
		label = UI.Text({ text = o.text, size = dims[4], weight = "bold", color = ink, parent = row, order = 2 })
	end
	local scale = UI.press(button)
	if o.onClick then
		button.Activated:Connect(o.onClick)
	end
	local api = { Button = button, Label = label, Scale = scale }
	function api:SetText(text)
		if label then
			label.Text = text
		end
	end
	function api:SetEnabled(enabled)
		button.Active = enabled
		button.AutoButtonColor = false
		button.BackgroundTransparency = enabled and 0 or 0.55
	end
	return button, api
end

function UI.IconButton(o)
	local size = o.size or 40
	local button = make("TextButton", {
		Name = o.name or (o.icon or "IconButton"),
		AutoButtonColor = false,
		Text = "",
		BackgroundColor3 = o.variant == "primary" and theme.accent or theme.raised,
		BackgroundTransparency = o.variant == "plain" and 1 or 0,
		Size = UDim2.fromOffset(size, size),
		LayoutOrder = o.order or 0,
		Parent = o.parent,
	}, { corner(math.floor(size * 0.32)) })
	if o.variant ~= "plain" then
		stroke().Parent = button
	end
	local icon = UI.Icon({ name = o.icon, size = math.floor(size * 0.48), color = o.color or (o.variant == "primary" and theme.onAccent or theme.text), parent = button })
	icon.AnchorPoint = Vector2.new(0.5, 0.5)
	icon.Position = UDim2.fromScale(0.5, 0.5)
	UI.press(button)
	if o.onClick then
		button.Activated:Connect(o.onClick)
	end
	return button
end

-- ------------------------------------------------------------------ small pieces
function UI.Badge(o)
	local color = o.color or theme.accent
	local badge = make("Frame", {
		Name = "Badge",
		BackgroundColor3 = color,
		BackgroundTransparency = o.soft and 0.8 or 0,
		AutomaticSize = Enum.AutomaticSize.XY,
		Size = UDim2.new(),
		LayoutOrder = o.order or 0,
		Parent = o.parent,
	}, { corner(999), padding(4, 9), stack("row", 5) })
	if o.icon then
		UI.Icon({ name = o.icon, size = 13, color = o.soft and color or theme.onAccent, parent = badge, order = 1 })
	end
	UI.Text({ text = o.text or "", size = 12, weight = "heavy", color = o.soft and color or theme.onAccent, parent = badge, order = 2 })
	return badge
end

-- An amount with its currency icon. :Set(n) counts up to the new value.
function UI.Currency(o)
	local frame = make("Frame", {
		Name = o.name or "Currency",
		BackgroundColor3 = theme.surface,
		BackgroundTransparency = o.bare and 1 or 0,
		AutomaticSize = Enum.AutomaticSize.XY,
		Size = UDim2.new(),
		LayoutOrder = o.order or 0,
		Parent = o.parent,
	}, { corner(999), padding(o.bare and 0 or 7, o.bare and 0 or 12), stack("row", 7) })
	if not o.bare then
		stroke().Parent = frame
	end
	UI.Icon({ name = o.icon or "coins", size = o.iconSize or 20, color = o.color or theme.gold, parent = frame, order = 1 })
	local label = UI.Text({ text = formatNumber(o.amount or 0), style = "number", size = o.textSize, parent = frame, order = 2 })
	local value = make("NumberValue", { Value = o.amount or 0, Parent = frame })
	value.Changed:Connect(function(v)
		label.Text = formatNumber(v)
	end)
	local api = { Frame = frame }
	function api:Set(n)
		tween(value, { Value = n }, 0.6, Enum.EasingStyle.Quart)
		local s = label:FindFirstChildOfClass("UIScale") or make("UIScale", { Parent = label })
		s.Scale = 1.18
		tween(s, { Scale = 1 }, 0.4, Enum.EasingStyle.Back)
	end
	return frame, api
end

function UI.Progress(o)
	local height = o.height or 12
	local bar = make("Frame", {
		Name = o.name or "Progress",
		BackgroundColor3 = theme.raised,
		Size = o.size or UDim2.new(1, 0, 0, height),
		LayoutOrder = o.order or 0,
		Parent = o.parent,
	}, { corner(999), stroke() })
	local fill = make("Frame", {
		Name = "Fill",
		BackgroundColor3 = Color3.new(1, 1, 1),
		Size = UDim2.fromScale(math.clamp(o.value or 0, 0, 1), 1),
		Parent = bar,
	}, { corner(999), gradient(o.color or theme.accent, o.color2 or theme.accent2, 0) })
	local api = { Frame = bar, Fill = fill }
	function api:Set(v)
		tween(fill, { Size = UDim2.fromScale(math.clamp(v, 0, 1), 1) }, 0.45, Enum.EasingStyle.Quart)
	end
	return bar, api
end

function UI.Toggle(o)
	local on = o.value == true
	local track = make("TextButton", {
		Name = o.name or "Toggle",
		AutoButtonColor = false,
		Text = "",
		BackgroundColor3 = on and theme.accent or theme.raised,
		Size = UDim2.fromOffset(48, 28),
		LayoutOrder = o.order or 0,
		Parent = o.parent,
	}, { corner(999), stroke() })
	local knob = make("Frame", {
		Name = "Knob",
		BackgroundColor3 = Color3.new(1, 1, 1),
		Size = UDim2.fromOffset(22, 22),
		AnchorPoint = Vector2.new(0, 0.5),
		Position = UDim2.new(0, on and 23 or 3, 0.5, 0),
		Parent = track,
	}, { corner(999) })
	local api = { Button = track }
	function api:Set(v, silent)
		on = v
		tween(knob, { Position = UDim2.new(0, on and 23 or 3, 0.5, 0) }, 0.22, Enum.EasingStyle.Back)
		tween(track, { BackgroundColor3 = on and theme.accent or theme.raised }, 0.18)
		if o.onChange and not silent then
			o.onChange(on)
		end
	end
	track.Activated:Connect(function()
		api:Set(not on)
	end)
	return track, api
end

-- ------------------------------------------------------------------ cards
-- A shop or inventory item: picture or icon, name, line, price, badge.
function UI.Card(o)
	local card = make("TextButton", {
		Name = o.name or (o.title or "Card"),
		AutoButtonColor = false,
		Text = "",
		BackgroundColor3 = theme.surface,
		Size = o.size or UDim2.fromScale(1, 1),
		LayoutOrder = o.order or 0,
		Parent = o.parent,
	}, { corner(theme.radius), padding(10) })
	local rim = stroke()
	rim.Parent = card
	local art = make("Frame", {
		Name = "Art",
		BackgroundColor3 = theme.raised,
		Size = UDim2.new(1, 0, 0.58, 0),
		Parent = card,
	}, { corner(theme.radius - 4), gradient(lighten(o.tint or theme.raised, 0.08), o.tint and o.tint:Lerp(theme.raised, 0.6) or theme.raised, 90) })
	if o.image then
		make("ImageLabel", { Name = "Image", BackgroundTransparency = 1, Image = o.image, Size = UDim2.fromScale(0.78, 0.78), AnchorPoint = Vector2.new(0.5, 0.5), Position = UDim2.fromScale(0.5, 0.5), ScaleType = Enum.ScaleType.Fit, Parent = art })
	elseif o.icon then
		local icon = UI.Icon({ name = o.icon, size = 56, color = o.iconColor or theme.text, parent = art })
		icon.AnchorPoint = Vector2.new(0.5, 0.5)
		icon.Position = UDim2.fromScale(0.5, 0.5)
	end
	if o.badge then
		local badge = UI.Badge({ text = o.badge, color = o.badgeColor or theme.accent, parent = art })
		badge.Position = UDim2.fromOffset(8, 8)
	end
	local info = make("Frame", {
		Name = "Info",
		BackgroundTransparency = 1,
		Position = UDim2.new(0, 2, 0.58, 10),
		Size = UDim2.new(1, -4, 0.42, -10),
		Parent = card,
	}, { stack("column", 3) })
	UI.Text({ text = o.title or "", style = "label", size = 15, parent = info, order = 1 })
	if o.subtitle then
		UI.Text({ text = o.subtitle, style = "caption", dim = true, parent = info, order = 2 })
	end
	if o.price then
		local price = UI.Currency({ amount = o.price, icon = o.currency or "coins", color = o.currencyColor, bare = true, iconSize = 16, textSize = 16, parent = info, order = 3 })
		price.Name = "Price"
	end
	UI.press(card, nil, function(on)
		tween(rim, { Color = on and theme.accent or theme.stroke, Transparency = on and 0.2 or theme.strokeTransparency }, 0.16)
	end)
	if o.onClick then
		card.Activated:Connect(o.onClick)
	end
	return card
end

-- ------------------------------------------------------------------ tabs
function UI.Tabs(o)
	local bar = make("Frame", {
		Name = o.name or "Tabs",
		BackgroundColor3 = theme.raised,
		AutomaticSize = Enum.AutomaticSize.XY,
		Size = UDim2.new(),
		LayoutOrder = o.order or 0,
		Parent = o.parent,
	}, { corner(999), padding(4), stack("row", 4), stroke() })
	local buttons = {}
	local api = { Frame = bar, Selected = nil }
	function api:Select(id, silent)
		api.Selected = id
		for key, b in pairs(buttons) do
			local active = key == id
			tween(b, { BackgroundTransparency = active and 0 or 1 }, 0.18)
			for _, d in ipairs(b:GetDescendants()) do
				if d:IsA("TextLabel") then
					tween(d, { TextColor3 = active and theme.onAccent or theme.dim }, 0.18)
				elseif d:IsA("ImageLabel") then
					tween(d, { ImageColor3 = active and theme.onAccent or theme.dim }, 0.18)
				end
			end
		end
		if o.onChange and not silent then
			o.onChange(id)
		end
	end
	for i, tab in ipairs(o.tabs or {}) do
		local b = make("TextButton", {
			Name = tab.id,
			AutoButtonColor = false,
			Text = "",
			BackgroundColor3 = theme.accent,
			BackgroundTransparency = 1,
			AutomaticSize = Enum.AutomaticSize.X,
			Size = UDim2.fromOffset(0, 34),
			LayoutOrder = i,
			Parent = bar,
		}, { corner(999), padding(0, 14), stack("row", 6) })
		if tab.icon then
			UI.Icon({ name = tab.icon, size = 16, color = theme.dim, parent = b, order = 1 })
		end
		UI.Text({ text = tab.text or tab.id, size = 14, weight = "bold", color = theme.dim, parent = b, order = 2 })
		buttons[tab.id] = b
		b.Activated:Connect(function()
			api:Select(tab.id)
		end)
	end
	if o.tabs and o.tabs[1] then
		api:Select(o.selected or o.tabs[1].id, true)
	end
	return bar, api
end

-- ------------------------------------------------------------------ window
-- A panel with a header (icon, title, close) and a body. :Open() and :Close() animate it.
function UI.Window(o)
	local size = o.size or UDim2.fromOffset(760, 500)
	local holder = make("Frame", {
		Name = o.name or (o.title and o.title:gsub("%s", "") or "Window"),
		BackgroundTransparency = 1,
		AnchorPoint = Vector2.new(0.5, 0.5),
		Position = o.position or UDim2.fromScale(0.5, 0.5),
		Size = size,
		Visible = o.visible == true,
		Parent = o.parent,
	})
	-- a soft shadow: a dark layer under the panel, blurred by a wide transparent stroke
	make("Frame", {
		Name = "Shadow",
		BackgroundColor3 = Color3.new(0, 0, 0),
		BackgroundTransparency = 0.55,
		Position = UDim2.fromOffset(0, 10),
		Size = UDim2.fromScale(1, 1),
		ZIndex = 0,
		Parent = holder,
	}, { corner(theme.radius + 6), make("UIStroke", { Color = Color3.new(0, 0, 0), Transparency = 0.8, Thickness = 12 }) })
	local panel = make("Frame", {
		Name = "Panel",
		BackgroundColor3 = theme.surface,
		Size = UDim2.fromScale(1, 1),
		ZIndex = 1,
		Parent = holder,
	}, { corner(theme.radius + 6), stroke(), gradient(lighten(theme.surface, 0.035), theme.surface, 90) })
	local scale = make("UIScale", { Parent = holder })
	local header = make("Frame", {
		Name = "Header",
		BackgroundTransparency = 1,
		Size = UDim2.new(1, 0, 0, 64),
		Parent = panel,
	}, { padding(0, 20) })
	local titleRow = make("Frame", {
		Name = "Title",
		BackgroundTransparency = 1,
		Size = UDim2.new(1, -60, 1, 0),
		Parent = header,
	}, { stack("row", 10) })
	if o.icon then
		local chip = make("Frame", {
			Name = "IconChip",
			BackgroundColor3 = Color3.new(1, 1, 1),
			Size = UDim2.fromOffset(36, 36),
			LayoutOrder = 1,
			Parent = titleRow,
		}, { corner(11), gradient(theme.accent, theme.accent2, 135) })
		local icon = UI.Icon({ name = o.icon, size = 20, color = theme.onAccent, parent = chip })
		icon.AnchorPoint = Vector2.new(0.5, 0.5)
		icon.Position = UDim2.fromScale(0.5, 0.5)
	end
	UI.Text({ text = o.title or "", style = "heading", size = 22, parent = titleRow, order = 2 })
	if o.subtitle then
		UI.Text({ text = o.subtitle, style = "caption", dim = true, size = 14, parent = titleRow, order = 3 })
	end
	local api = { Frame = holder, Panel = panel, Header = header, Body = nil, Opened = false }
	if o.closable ~= false then
		local close = UI.IconButton({
			icon = "x",
			size = 36,
			parent = header,
			onClick = function()
				api:Close()
			end,
		})
		close.AnchorPoint = Vector2.new(1, 0.5)
		close.Position = UDim2.new(1, 0, 0.5, 0)
	end
	make("Frame", { Name = "Rule", BackgroundColor3 = theme.stroke, BackgroundTransparency = 0.93, BorderSizePixel = 0, Position = UDim2.fromOffset(0, 64), Size = UDim2.new(1, 0, 0, 1), Parent = panel })
	api.Body = make("Frame", {
		Name = "Body",
		BackgroundTransparency = 1,
		Position = UDim2.fromOffset(0, 65),
		Size = UDim2.new(1, 0, 1, -65),
		Parent = panel,
	}, { padding(18, 20) })
	function api:Open()
		holder.Visible = true
		api.Opened = true
		scale.Scale = 0.92
		panel.BackgroundTransparency = 0.2
		tween(scale, { Scale = 1 }, 0.42, Enum.EasingStyle.Back)
		tween(panel, { BackgroundTransparency = 0 }, 0.2)
	end
	function api:Close()
		api.Opened = false
		tween(scale, { Scale = 0.94 }, 0.16, Enum.EasingStyle.Quint, Enum.EasingDirection.In).Completed:Connect(function()
			if not api.Opened then
				holder.Visible = false
				if o.onClose then
					o.onClose()
				end
			end
		end)
	end
	function api:Toggle()
		if api.Opened then
			api:Close()
		else
			api:Open()
		end
	end
	return holder, api
end

-- ------------------------------------------------------------------ toasts and modals
local toastHosts = setmetatable({}, { __mode = "k" })

-- A short message at the top right of a screen: kind = info, success, warning or error.
function UI.Toast(screen, o)
	local host = toastHosts[screen]
	if not host or not host.Parent then
		host = make("Frame", {
			Name = "Toasts",
			BackgroundTransparency = 1,
			AnchorPoint = Vector2.new(1, 0),
			Position = UDim2.new(1, -20, 0, 70),
			Size = UDim2.fromOffset(340, 0),
			AutomaticSize = Enum.AutomaticSize.Y,
			ZIndex = 50,
			Parent = screen,
		}, { stack("column", 8, Enum.HorizontalAlignment.Right) })
		toastHosts[screen] = host
	end
	local colors = { info = theme.accent2, success = theme.success, warning = theme.warning, error = theme.danger }
	local icons = { info = "info", success = "check-circle", warning = "alert-triangle", error = "x-circle" }
	local kind = o.kind or "info"
	local slot = make("Frame", { Name = "Toast", BackgroundTransparency = 1, Size = UDim2.fromOffset(340, 56), ZIndex = 50, Parent = host })
	local card = make("Frame", {
		BackgroundColor3 = theme.surface,
		Position = UDim2.fromOffset(380, 0),
		Size = UDim2.fromScale(1, 1),
		ZIndex = 50,
		Parent = slot,
	}, { corner(14), stroke(colors[kind], 0.55), padding(0, 14), stack("row", 10) })
	UI.Icon({ name = o.icon or icons[kind], size = 20, color = colors[kind], parent = card, order = 1 })
	UI.Text({ text = o.text or "", size = 15, weight = "semibold", parent = card, order = 2 })
	tween(card, { Position = UDim2.fromOffset(0, 0) }, 0.45, Enum.EasingStyle.Back)
	task.delay(o.duration or 3, function()
		tween(card, { Position = UDim2.fromOffset(380, 0) }, 0.25, Enum.EasingStyle.Quint, Enum.EasingDirection.In).Completed:Connect(function()
			slot:Destroy()
		end)
	end)
	return slot
end

-- A centred question with two buttons over a dimmed screen.
function UI.Modal(screen, o)
	local dim = make("TextButton", {
		Name = "Modal",
		AutoButtonColor = false,
		Text = "",
		BackgroundColor3 = theme.overlay,
		BackgroundTransparency = 1,
		Size = UDim2.fromScale(1, 1),
		ZIndex = 40,
		Parent = screen,
	})
	local _, win = UI.Window({ parent = dim, title = o.title, icon = o.icon, size = o.size or UDim2.fromOffset(440, 250), closable = false })
	win.Frame.ZIndex = 41
	UI.Text({ text = o.text or "", width = 1, dim = true, parent = win.Body })
	local row = make("Frame", { BackgroundTransparency = 1, AnchorPoint = Vector2.new(1, 1), Position = UDim2.fromScale(1, 1), Size = UDim2.new(1, 0, 0, 44), Parent = win.Body }, { stack("row", 10, Enum.HorizontalAlignment.Right) })
	local function close()
		tween(dim, { BackgroundTransparency = 1 }, 0.18)
		win:Close()
		task.delay(0.2, function()
			dim:Destroy()
		end)
	end
	UI.Button({ text = o.cancel or "Cancel", variant = "secondary", parent = row, order = 1, onClick = function()
		close()
		if o.onCancel then
			o.onCancel()
		end
	end })
	UI.Button({ text = o.confirm or "Confirm", icon = o.confirmIcon, variant = o.variant or "primary", parent = row, order = 2, onClick = function()
		close()
		if o.onConfirm then
			o.onConfirm()
		end
	end })
	tween(dim, { BackgroundTransparency = 0.45 }, 0.2)
	win:Open()
	return dim
end

return UI
