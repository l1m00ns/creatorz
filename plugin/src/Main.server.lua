-- Creatorz for Roblox Studio. Connects Studio to the Creatorz app on this computer, whose AI can then
-- read and change the place, write scripts and run tests, with the permissions of a plugin.
local ChangeHistoryService = game:GetService("ChangeHistoryService")
local InsertService = game:GetService("InsertService")
local RunService = game:GetService("RunService")
local Selection = game:GetService("Selection")
local Workspace = game:GetService("Workspace")

local TOKEN_KEY = "CreatorzToken"

-- Play tests run their own copy of the plugin: it only runs test code and forwards logs.
if not RunService:IsEdit() then
	require(script.Playtest).attach(plugin, TOKEN_KEY)
	return
end

local Link = require(script.Link)
local Builder = require(script.Builder)
local Widget = require(script.Widget)
local Rpc = require(script.Rpc)
local Runner = require(script.Runner)
local Output = require(script.Output)
local Watch = require(script.Watch)

local ICON = "rbxasset://textures/Creatorz/icon.png"

Builder.setup(plugin)
Rpc.setup(plugin)
Runner.setup(plugin)

local toolbar = plugin:CreateToolbar("Creatorz")
local button = toolbar:CreateButton("Creatorz", "Connect to the Creatorz app", ICON)
button.ClickableWhenViewportHidden = true

local gui = plugin:CreateDockWidgetPluginGui("CreatorzLink", DockWidgetPluginGuiInfo.new(Enum.InitialDockState.Float, false, false, 320, 300, 260, 170))
gui.Title = "Creatorz"
gui.Name = "CreatorzLink"
button:SetActive(gui.Enabled)
button.Click:Connect(function()
	gui.Enabled = not gui.Enabled
end)
gui:GetPropertyChangedSignal("Enabled"):Connect(function()
	button:SetActive(gui.Enabled)
end)

local ui = Widget.new(gui)
local link = Link.new()
local connected = false
local session = 0
local stopOutput = nil
local stopWatch = nil
local startSession
local setDisconnected

-- Waits for Creatorz to come back, then reuses the saved token.
local function waitForApp(token)
	task.spawn(function()
		while plugin:GetSetting(TOKEN_KEY) == token do
			task.wait(5)
			if connected then
				return
			end
			if link:resume(token) then
				startSession(token)
				return
			elseif link.base then
				-- The app is back but no longer knows this token.
				plugin:SetSetting(TOKEN_KEY, nil)
				setDisconnected("Connection expired. Enter a new code.")
				return
			end
		end
	end)
end

local function placeName()
	return game.Name
end

local function viewportPoint()
	local camera = Workspace.CurrentCamera
	if not camera then
		return Vector3.new(0, 0, 0)
	end
	local origin = camera.CFrame.Position
	local forward = camera.CFrame.LookVector
	local hit = Workspace:Raycast(origin, forward * 500, RaycastParams.new())
	return hit and hit.Position or (origin + forward * 40)
end

-- Places something new: at the requested parent, or where the user is looking.
local function place(instance, data)
	local parent = Workspace
	if data.parent then
		parent = require(script.Values).resolve(data.parent)
	elseif data.into then
		local service = game:GetService(data.into)
		parent = service:FindFirstChild("Creatorz")
		if not parent then
			parent = Instance.new("Folder")
			parent.Name = "Creatorz"
			parent.Parent = service
		end
	end
	instance.Parent = parent
	if parent == Workspace and not data.keepPosition then
		local at = data.position and Vector3.new(data.position[1], data.position[2], data.position[3]) or viewportPoint()
		if instance:IsA("Model") then
			instance:PivotTo(CFrame.new(at) * instance:GetPivot().Rotation)
		elseif instance:IsA("BasePart") then
			instance.CFrame = CFrame.new(at)
		end
	end
	Selection:Set({ instance })
end

local function short(value)
	local text = tostring(value)
	return #text > 200 and (text:sub(1, 200) .. "...") or text
end

local function runJob(job)
	if job.kind == "rpc" then
		local method = Rpc[job.name]
		local ok, result = pcall(function()
			if not method then
				error("Unknown method: " .. tostring(job.name))
			end
			return method(link:fetch(job))
		end)
		ui:addLog((ok and "" or "Failed: ") .. job.name)
		link:report(job.id, ok, ok and "ok" or short(result), ok and result or nil)
		return
	end

	ui:addLog("Receiving " .. job.name)
	local recording = ChangeHistoryService:TryBeginRecording("Creatorz: " .. job.name)
	local ok, message, data = pcall(function()
		local input = link:fetch(job, function(f)
			ui:setStatus(("Receiving %s... %d%%"):format(job.name, math.floor(f * 100)))
		end)
		if job.kind == "tree" then
			ui:setStatus("Building " .. job.name .. "...")
			local root, notes, stats = Builder.build(input)
			place(root, input)
			local parts = { ("%d instances"):format(stats.instances) }
			if stats.meshes > 0 then
				table.insert(parts, ("%d meshes, %d uploaded"):format(stats.meshes, stats.uploaded))
			end
			if stats.textures > 0 then
				table.insert(parts, ("%d textures"):format(stats.textures))
			end
			local text = job.name .. " inserted: " .. table.concat(parts, ", ") .. "."
			if #notes > 0 then
				text ..= " " .. table.concat(notes, " ")
			end
			return text, { path = require(script.Values).pathOf(root) }
		elseif job.kind == "asset" then
			-- an asset the app uploaded with Open Cloud
			local model = InsertService:LoadAsset(tonumber(input.assetId))
			local inner = model:GetChildren()
			if #inner == 1 then
				inner[1].Parent = nil
				model:Destroy()
				model = inner[1]
			end
			model.Name = job.name
			place(model, input)
			return job.name .. " inserted.", { path = require(script.Values).pathOf(model) }
		end
		error("Unknown job: " .. tostring(job.kind))
	end)
	if recording then
		ChangeHistoryService:FinishRecording(recording, ok and Enum.FinishRecordingOperation.Commit or Enum.FinishRecordingOperation.Cancel)
	end
	local text = ok and message or short(message)
	ui:setStatus("Connected to Creatorz.")
	ui:addLog(text)
	if not ok then
		warn("[Creatorz] " .. text)
	end
	link:report(job.id, ok, text, data)
end

setDisconnected = function(reason)
	connected = false
	session += 1
	ui:setInfo("")
	if stopOutput then
		stopOutput()
		stopOutput = nil
	end
	if stopWatch then
		stopWatch()
		stopWatch = nil
	end
	ui:setConnected(false, reason or "Not connected.")
end

local function listen(current)
	local failures = 0
	local lastPlace = nil
	while connected and current == session do
		local name = placeName()
		local job, err = link:poll(name ~= lastPlace and name or nil)
		lastPlace = name
		if current ~= session then
			return
		end
		if err == "gone" then
			plugin:SetSetting(TOKEN_KEY, nil)
			setDisconnected("Disconnected by the app.")
			return
		elseif err then
			failures += 1
			ui:setStatus("Looking for the Creatorz app...")
			if failures > 40 then
				local token = plugin:GetSetting(TOKEN_KEY)
				setDisconnected("The Creatorz app is closed. Waiting for it...")
				if token then
					waitForApp(token)
				end
				return
			end
			task.wait(3)
		else
			if failures > 0 then
				failures = 0
				ui:setStatus("Connected to Creatorz.")
			end
			if job then
				-- a play test keeps its job waiting: the link stays free for the next ones
				task.spawn(runJob, job)
			end
		end
	end
end

startSession = function(token)
	connected = true
	session += 1
	local current = session
	plugin:SetSetting(TOKEN_KEY, token)
	ui:setConnected(true, "Connected to Creatorz.")
	stopOutput = Output.start(function(entries)
		link:log(entries)
	end)
	stopWatch = Watch.start(function(events)
		link:event(events)
	end)
	task.spawn(listen, current)
	task.spawn(function()
		while connected and current == session do
			local selected = Selection:Get()
			local extra = ""
			if #selected == 1 then
				extra = " · " .. selected[1].Name
			elseif #selected > 1 then
				extra = (" · %d selected"):format(#selected)
			end
			ui:setInfo(("%s · %d top-level%s"):format(placeName(), #Workspace:GetChildren(), extra))
			task.wait(3)
		end
	end)
end

ui.undo.Activated:Connect(function()
	local ok = pcall(function()
		Rpc.undo()
	end)
	ui:addLog(ok and "Undo" or "Nothing to undo.")
end)

ui.redo.Activated:Connect(function()
	local ok = pcall(function()
		Rpc.redo()
	end)
	ui:addLog(ok and "Redo" or "Nothing to redo.")
end)

ui.copy.Activated:Connect(function()
	local ok = pcall(function()
		setclipboard(ui:logText())
	end)
	ui:addLog(ok and "Log copied." or "Could not copy the log.")
end)

ui.action.Activated:Connect(function()
	if connected then
		plugin:SetSetting(TOKEN_KEY, nil)
		task.spawn(function()
			link:bye()
		end)
		setDisconnected("Not connected.")
		return
	end
	local code = ui.box.Text:gsub("%s", ""):upper()
	if #code == 0 then
		ui:setStatus("Enter the code shown in Creatorz.")
		return
	end
	ui:setStatus("Connecting...")
	task.spawn(function()
		local ok, err = link:pair(code, placeName())
		if ok then
			ui.box.Text = ""
			startSession(link.token)
		else
			ui:setStatus(err)
		end
	end)
end)

ui:setConnected(false, "Not connected.")

-- A token from the last session keeps working: the app remembers it too.
task.spawn(function()
	local saved = plugin:GetSetting(TOKEN_KEY)
	if saved and link:resume(saved) then
		startSession(saved)
	elseif saved and not link.base then
		-- the app is closed for now: keep trying quietly so opening it reconnects Studio
		while not connected and plugin:GetSetting(TOKEN_KEY) == saved do
			task.wait(5)
			if link:resume(saved) then
				startSession(saved)
				return
			elseif link.base then
				plugin:SetSetting(TOKEN_KEY, nil)
				return
			end
		end
	elseif saved then
		plugin:SetSetting(TOKEN_KEY, nil)
	end
end)

plugin.Unloading:Connect(function()
	session += 1
	connected = false
	if stopOutput then
		stopOutput()
	end
	if stopWatch then
		stopWatch()
	end
end)
