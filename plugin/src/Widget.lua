-- The small Creatorz window: enter the code from the app, see what the AI does.
local Widget = {}
Widget.__index = Widget

local ICON = "rbxasset://textures/Creatorz/icon.png"
local MAX_LINES = 7

local function themed(guiObject, prop, color)
	local studio = settings().Studio
	local function apply()
		guiObject[prop] = studio.Theme:GetColor(color)
	end
	apply()
	studio.ThemeChanged:Connect(apply)
end

local function smallButton(parent, text)
	local b = Instance.new("TextButton")
	b.AutoButtonColor = true
	b.Size = UDim2.fromOffset(0, 24)
	b.AutomaticSize = Enum.AutomaticSize.X
	b.Font = Enum.Font.SourceSansSemibold
	b.Text = text
	b.TextSize = 12
	b.BorderSizePixel = 0
	themed(b, "BackgroundColor3", Enum.StudioStyleGuideColor.DialogButton)
	themed(b, "TextColor3", Enum.StudioStyleGuideColor.DialogButtonText)
	b.Parent = parent
	local p = Instance.new("UIPadding")
	p.PaddingLeft, p.PaddingRight = UDim.new(0, 8), UDim.new(0, 8)
	p.Parent = b
	local c = Instance.new("UICorner")
	c.CornerRadius = UDim.new(0, 4)
	c.Parent = b
	return b
end

local function label(parent, text, size, font)
	local l = Instance.new("TextLabel")
	l.BackgroundTransparency = 1
	l.Text = text
	l.TextSize = size
	l.Font = font or Enum.Font.SourceSans
	l.TextXAlignment = Enum.TextXAlignment.Left
	l.TextYAlignment = Enum.TextYAlignment.Top
	l.TextWrapped = true
	l.AutomaticSize = Enum.AutomaticSize.Y
	l.Size = UDim2.new(1, 0, 0, 0)
	themed(l, "TextColor3", Enum.StudioStyleGuideColor.MainText)
	l.Parent = parent
	return l
end

function Widget.new(gui)
	local self = setmetatable({ lines = {} }, Widget)
	local root = Instance.new("Frame")
	root.Size = UDim2.fromScale(1, 1)
	root.BorderSizePixel = 0
	themed(root, "BackgroundColor3", Enum.StudioStyleGuideColor.MainBackground)
	root.Parent = gui

	local pad = Instance.new("UIPadding")
	pad.PaddingTop, pad.PaddingBottom, pad.PaddingLeft, pad.PaddingRight = UDim.new(0, 12), UDim.new(0, 12), UDim.new(0, 12), UDim.new(0, 12)
	pad.Parent = root
	local list = Instance.new("UIListLayout")
	list.Padding = UDim.new(0, 8)
	list.SortOrder = Enum.SortOrder.LayoutOrder
	list.Parent = root

	local header = Instance.new("Frame")
	header.BackgroundTransparency = 1
	header.Size = UDim2.new(1, 0, 0, 28)
	header.LayoutOrder = 1
	header.Parent = root
	local logo = Instance.new("ImageLabel")
	logo.BackgroundTransparency = 1
	logo.Image = ICON
	logo.Size = UDim2.fromOffset(24, 24)
	logo.Position = UDim2.fromOffset(0, 2)
	logo.Parent = header
	local title = label(header, "Creatorz", 18, Enum.Font.SourceSansSemibold)
	title.Position = UDim2.fromOffset(32, 3)
	title.Size = UDim2.new(1, -32, 0, 22)
	title.AutomaticSize = Enum.AutomaticSize.None

	self.info = label(root, "", 12)
	self.info.LayoutOrder = 2
	themed(self.info, "TextColor3", Enum.StudioStyleGuideColor.DimmedText)

	self.status = label(root, "", 14)
	self.status.LayoutOrder = 3

	local row = Instance.new("Frame")
	row.BackgroundTransparency = 1
	row.Size = UDim2.new(1, 0, 0, 30)
	row.LayoutOrder = 4
	row.Parent = root
	self.row = row

	local box = Instance.new("TextBox")
	box.Size = UDim2.new(1, -92, 1, 0)
	box.PlaceholderText = "Code"
	box.Text = ""
	box.ClearTextOnFocus = false
	box.Font = Enum.Font.RobotoMono
	box.TextSize = 16
	box.BorderSizePixel = 0
	themed(box, "BackgroundColor3", Enum.StudioStyleGuideColor.InputFieldBackground)
	themed(box, "TextColor3", Enum.StudioStyleGuideColor.MainText)
	themed(box, "PlaceholderColor3", Enum.StudioStyleGuideColor.DimmedText)
	box.Parent = row
	self.box = box
	local corner = Instance.new("UICorner")
	corner.CornerRadius = UDim.new(0, 4)
	corner.Parent = box

	local action = Instance.new("TextButton")
	action.AutoButtonColor = true
	action.Size = UDim2.new(0, 84, 1, 0)
	action.Position = UDim2.new(1, -84, 0, 0)
	action.Text = "Connect"
	action.Font = Enum.Font.SourceSansSemibold
	action.TextSize = 14
	action.BorderSizePixel = 0
	themed(action, "BackgroundColor3", Enum.StudioStyleGuideColor.DialogMainButton)
	themed(action, "TextColor3", Enum.StudioStyleGuideColor.DialogMainButtonText)
	action.Parent = row
	self.action = action
	local corner2 = corner:Clone()
	corner2.Parent = action

	self.hint = label(root, "In Creatorz, open Roblox in the sidebar to get a code.", 13)
	self.hint.LayoutOrder = 5
	themed(self.hint, "TextColor3", Enum.StudioStyleGuideColor.DimmedText)

	local actions = Instance.new("Frame")
	actions.BackgroundTransparency = 1
	actions.Size = UDim2.new(1, 0, 0, 24)
	actions.LayoutOrder = 6
	actions.Parent = root
	local layout = Instance.new("UIListLayout")
	layout.FillDirection = Enum.FillDirection.Horizontal
	layout.Padding = UDim.new(0, 4)
	layout.SortOrder = Enum.SortOrder.LayoutOrder
	layout.Parent = actions
	self.undo = smallButton(actions, "Undo")
	self.redo = smallButton(actions, "Redo")
	self.copy = smallButton(actions, "Copy log")

	self.log = label(root, "", 13)
	self.log.LayoutOrder = 7
	themed(self.log, "TextColor3", Enum.StudioStyleGuideColor.DimmedText)
	return self
end

function Widget:setConnected(connected, statusText)
	self.status.Text = statusText
	self.box.Visible = not connected
	self.hint.Visible = not connected
	self.action.Text = connected and "Disconnect" or "Connect"
	self.action.Size = connected and UDim2.new(1, 0, 1, 0) or UDim2.new(0, 84, 1, 0)
	self.action.Position = connected and UDim2.new(0, 0, 0, 0) or UDim2.new(1, -84, 0, 0)
end

function Widget:setStatus(text)
	self.status.Text = text
end

-- Place name, size and current selection, refreshed by the session loop.
function Widget:setInfo(text)
	self.info.Text = text
end

function Widget:logText()
	return table.concat(self.lines, "\n")
end

-- The most recent actions, newest first.
function Widget:addLog(text)
	table.insert(self.lines, 1, text)
	if #self.lines > MAX_LINES then
		table.remove(self.lines)
	end
	self.log.Text = table.concat(self.lines, "\n")
end

return Widget
