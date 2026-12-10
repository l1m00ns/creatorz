-- Everything the agent can do in Studio. Each method takes a JSON table and returns a JSON-able value.
local ChangeHistoryService = game:GetService("ChangeHistoryService")
local CollectionService = game:GetService("CollectionService")
local InsertService = game:GetService("InsertService")
local KeyframeSequenceProvider = game:GetService("KeyframeSequenceProvider")
local ReflectionService = game:GetService("ReflectionService")
local RunService = game:GetService("RunService")
local ScriptEditorService = game:GetService("ScriptEditorService")
local Selection = game:GetService("Selection")
local StudioTestService = game:GetService("StudioTestService")
local Workspace = game:GetService("Workspace")

local Values = require(script.Parent.Values)
local Runner = require(script.Parent.Runner)
local Builder = require(script.Parent.Builder)

local Rpc = {}
local pluginRef = nil

function Rpc.setup(plugin)
	pluginRef = plugin
end

local ROOTS = { "Workspace", "Players", "Lighting", "MaterialService", "ReplicatedFirst", "ReplicatedStorage", "ServerScriptService", "ServerStorage", "StarterGui", "StarterPack", "StarterPlayer", "Teams", "SoundService", "TextChatService" }

local function rootInstances(path)
	if path and path ~= "" and path ~= "game" then
		return { Values.resolve(path) }
	end
	local out = {}
	for _, name in ipairs(ROOTS) do
		local ok, service = pcall(function()
			return game:GetService(name)
		end)
		if ok and service then
			table.insert(out, service)
		end
	end
	return out
end

-- A change the user can take back with one undo in Studio.
local function recorded(label, fn)
	local id = ChangeHistoryService:TryBeginRecording("Creatorz: " .. label)
	local results = table.pack(pcall(fn))
	if id then
		ChangeHistoryService:FinishRecording(id, results[1] and Enum.FinishRecordingOperation.Commit or Enum.FinishRecordingOperation.Cancel)
	end
	if not results[1] then
		error(results[2], 0)
	end
	return table.unpack(results, 2, results.n)
end

local function summarize(inst)
	local node = { path = Values.pathOf(inst), name = inst.Name, class = inst.ClassName }
	local count = #inst:GetChildren()
	if count > 0 then
		node.children = count
	end
	return node
end

function Rpc.info()
	local camera = Workspace.CurrentCamera
	local selected = {}
	for i, inst in ipairs(Selection:Get()) do
		if i > 20 then
			break
		end
		selected[i] = Values.pathOf(inst)
	end
	return {
		place = game.Name,
		placeId = game.PlaceId,
		gameId = game.GameId,
		running = RunService:IsRunning(),
		mode = RunService:IsRunMode() and "run" or (RunService:IsRunning() and "play" or "edit"),
		selection = selected,
		camera = camera and Values.encode(camera.CFrame) or nil,
		version = "2.0.2",
		pluginName = pluginRef and pluginRef.Name or nil,
	}
end

function Rpc.explore(p)
	local max = p.max or 400
	local depth = p.depth or 1
	local count = 0
	local function walk(inst, level)
		local node = summarize(inst)
		count += 1
		if level > 0 and count < max then
			local kids = inst:GetChildren()
			if p.class then
				local kept = {}
				for _, k in ipairs(kids) do
					if k:IsA(p.class) or #k:GetChildren() > 0 then
						table.insert(kept, k)
					end
				end
				kids = kept
			end
			if #kids > 0 then
				node.items = {}
				for _, k in ipairs(kids) do
					if count >= max then
						node.truncated = true
						break
					end
					table.insert(node.items, walk(k, level - 1))
				end
			end
		end
		return node
	end
	local out = {}
	for _, root in ipairs(rootInstances(p.path)) do
		table.insert(out, walk(root, depth))
	end
	return { nodes = out, truncated = count >= max }
end

function Rpc.search(p)
	local max = p.max or 100
	local name = p.name and p.name:lower() or nil
	local found = {}
	local scanned = 0
	for _, root in ipairs(rootInstances(p.root)) do
		for _, inst in ipairs(root:GetDescendants()) do
			scanned += 1
			if scanned % 4000 == 0 then
				task.wait()
			end
			local hit = true
			if name and not inst.Name:lower():find(name, 1, true) then
				hit = false
			end
			if hit and p.class and not inst:IsA(p.class) then
				hit = false
			end
			if hit and p.tag and not CollectionService:HasTag(inst, p.tag) then
				hit = false
			end
			if hit and p.attribute and inst:GetAttribute(p.attribute) == nil then
				hit = false
			end
			if hit then
				table.insert(found, summarize(inst))
				if #found >= max then
					return { items = found, truncated = true, scanned = scanned }
				end
			end
		end
	end
	return { items = found, truncated = false, scanned = scanned }
end

local function sourceOf(script)
	local ok, source = pcall(function()
		return ScriptEditorService:GetEditorSource(script)
	end)
	if ok and source then
		return source
	end
	return script.Source
end

function Rpc.grep(p)
	local max = p.max or 80
	local plain = p.regex ~= true
	local needle = (plain and p.ignore_case ~= false) and p.pattern:lower() or p.pattern
	local matches = {}
	local scripts = 0
	for _, root in ipairs(rootInstances(p.root)) do
		for _, inst in ipairs(root:GetDescendants()) do
			if inst:IsA("LuaSourceContainer") then
				scripts += 1
				local lineNo = 0
				for line in (sourceOf(inst) .. "\n"):gmatch("(.-)\n") do
					lineNo += 1
					local hay = (plain and p.ignore_case ~= false) and line:lower() or line
					if hay:find(needle, 1, plain) then
						table.insert(matches, { path = Values.pathOf(inst), line = lineNo, text = line:sub(1, 200) })
						if #matches >= max then
							return { matches = matches, truncated = true, scripts = scripts }
						end
					end
				end
				if scripts % 40 == 0 then
					task.wait()
				end
			end
		end
	end
	return { matches = matches, truncated = false, scripts = scripts }
end

function Rpc.inspect(p)
	local inst = Values.resolve(p.path)
	local props = {}
	local errors = {}
	if p.properties then
		for _, key in ipairs(p.properties) do
			local ok, value = pcall(function()
				return inst[key]
			end)
			if ok then
				props[key] = Values.encode(value)
			else
				errors[key] = tostring(value)
			end
		end
	else
		local ok, list = pcall(function()
			return ReflectionService:GetPropertiesOfClass(inst.ClassName)
		end)
		if ok and list then
			for _, info in ipairs(list) do
				local deprecated = info.Display and info.Display.DeprecationMessage
				local readable = not info.Permits or info.Permits.Read ~= false
				if readable and not deprecated and info.Name ~= "Source" then
					local got, value = pcall(function()
						return inst[info.Name]
					end)
					if got then
						props[info.Name] = Values.encode(value)
					end
				end
			end
		else
			for _, key in ipairs({ "Name", "ClassName", "Parent" }) do
				props[key] = Values.encode(inst[key])
			end
		end
	end
	local byClass = {}
	for _, c in ipairs(inst:GetChildren()) do
		byClass[c.ClassName] = (byClass[c.ClassName] or 0) + 1
	end
	return {
		path = Values.pathOf(inst),
		class = inst.ClassName,
		properties = props,
		errors = next(errors) and errors or nil,
		attributes = Values.encode(inst:GetAttributes()),
		tags = inst:GetTags(),
		children = byClass,
	}
end

local function applyEdit(inst, edit, problems)
	for key, value in pairs(edit.properties or {}) do
		local ok, err = pcall(function()
			Values.setProperty(inst, key, value)
		end)
		if not ok then
			table.insert(problems, ("%s.%s: %s"):format(Values.pathOf(inst), key, tostring(err)))
		end
	end
	for key, value in pairs(edit.attributes or {}) do
		inst:SetAttribute(key, value)
	end
	for _, tag in ipairs(edit.add_tags or {}) do
		inst:AddTag(tag)
	end
	for _, tag in ipairs(edit.remove_tags or {}) do
		inst:RemoveTag(tag)
	end
	if edit.name then
		inst.Name = edit.name
	end
	if edit.parent then
		inst.Parent = Values.resolve(edit.parent)
	end
end

function Rpc.set(p)
	local problems = {}
	local done = 0
	recorded("Edit", function()
		for _, edit in ipairs(p.edits) do
			applyEdit(Values.resolve(edit.path), edit, problems)
			done += 1
		end
	end)
	return { edited = done, problems = problems }
end

local function make(item, problems)
	local inst = Instance.new(item.class)
	if item.name then
		inst.Name = item.name
	end
	applyEdit(inst, { properties = item.properties, attributes = item.attributes, add_tags = item.tags }, problems)
	if item.source then
		inst.Source = item.source
	end
	for _, child in ipairs(item.children or {}) do
		make(child, problems).Parent = inst
	end
	return inst
end

function Rpc.create(p)
	local problems = {}
	local paths = {}
	recorded("Create", function()
		for _, item in ipairs(p.items) do
			local parent = Values.resolve(item.parent or "Workspace")
			local inst = make(item, problems)
			inst.Parent = parent
			table.insert(paths, Values.pathOf(inst))
		end
	end)
	return { created = paths, problems = problems }
end

function Rpc.delete(p)
	local gone = {}
	recorded("Delete", function()
		for _, path in ipairs(p.paths) do
			local inst = Values.resolve(path)
			table.insert(gone, Values.pathOf(inst))
			inst:Destroy()
		end
	end)
	return { deleted = gone }
end

function Rpc.clone(p)
	local out = {}
	recorded("Clone", function()
		local inst = Values.resolve(p.path)
		for i = 1, p.count or 1 do
			local copy = inst:Clone()
			copy.Parent = p.parent and Values.resolve(p.parent) or inst.Parent
			if p.name then
				copy.Name = p.name
			end
			out[i] = Values.pathOf(copy)
		end
	end)
	return { created = out }
end

function Rpc.script_read(p)
	local inst = Values.resolve(p.path)
	if not inst:IsA("LuaSourceContainer") then
		error(Values.pathOf(inst) .. " is a " .. inst.ClassName .. ", not a script")
	end
	local source = sourceOf(inst)
	local total = select(2, source:gsub("\n", "\n")) + 1
	if p.from or p.to then
		local from, to = p.from or 1, p.to or total
		local lines = {}
		local n = 0
		for line in (source .. "\n"):gmatch("(.-)\n") do
			n += 1
			if n >= from and n <= to then
				table.insert(lines, line)
			end
		end
		source = table.concat(lines, "\n")
	end
	return { path = Values.pathOf(inst), class = inst.ClassName, lines = total, source = source }
end

local function writeSource(inst, newSource)
	local ok, err = pcall(function()
		ScriptEditorService:UpdateSourceAsync(inst, function()
			return newSource
		end)
	end)
	if not ok then
		inst.Source = newSource
		warn("[Creatorz] UpdateSourceAsync: " .. tostring(err))
	end
end

function Rpc.script_write(p)
	return recorded("Script", function()
		local inst = Values.find(p.path)
		local created = false
		if not inst then
			local parentPath, name = p.path:match("^(.*)%.([^%.]+)$")
			if not parentPath then
				error("Give a full path, such as ServerScriptService.Main")
			end
			inst = Instance.new(p.class or "Script")
			inst.Name = name
			if p.run_context then
				inst.RunContext = Enum.RunContext[p.run_context]
			end
			inst.Parent = Values.resolve(parentPath)
			created = true
		end
		if not inst:IsA("LuaSourceContainer") then
			error(Values.pathOf(inst) .. " is a " .. inst.ClassName .. ", not a script")
		end
		local source = p.source
		if p.edits then
			source = sourceOf(inst)
			for _, edit in ipairs(p.edits) do
				local at, stop = source:find(edit.find, 1, true)
				if not at then
					error("Text not found: " .. edit.find:sub(1, 80))
				end
				if edit.all then
					local out, from = {}, 1
					while at do
						table.insert(out, source:sub(from, at - 1))
						table.insert(out, edit.replace)
						from = stop + 1
						at, stop = source:find(edit.find, from, true)
					end
					table.insert(out, source:sub(from))
					source = table.concat(out)
				else
					source = source:sub(1, at - 1) .. edit.replace .. source:sub(stop + 1)
				end
			end
		end
		if source == nil then
			error("Give source or edits")
		end
		writeSource(inst, source)
		return { path = Values.pathOf(inst), class = inst.ClassName, created = created, lines = select(2, source:gsub("\n", "\n")) + 1 }
	end)
end

function Rpc.run(p)
	local function go()
		return Runner.run(p.code, p.timeout or 30)
	end
	if p.undoable == false then
		return go()
	end
	return recorded("Luau", go)
end

function Rpc.select(p)
	if p.paths then
		local list = {}
		for _, path in ipairs(p.paths) do
			table.insert(list, Values.resolve(path))
		end
		Selection:Set(list)
	end
	local out = {}
	for _, inst in ipairs(Selection:Get()) do
		table.insert(out, summarize(inst))
	end
	return { selection = out }
end

function Rpc.camera(p)
	local camera = Workspace.CurrentCamera
	if p.focus then
		local inst = Values.resolve(p.focus)
		local center, size
		if inst:IsA("Model") then
			local cf, s = inst:GetBoundingBox()
			center, size = cf.Position, s
		elseif inst:IsA("BasePart") then
			center, size = inst.Position, inst.Size
		else
			local parent = inst:FindFirstAncestorWhichIsA("BasePart")
			center, size = parent and parent.Position or Vector3.zero, parent and parent.Size or Vector3.one
		end
		local reach = math.max(size.Magnitude, 4) * (p.distance or 1.3)
		local dirs = { front = Vector3.new(0, 0.25, -1), back = Vector3.new(0, 0.25, 1), left = Vector3.new(-1, 0.25, 0), right = Vector3.new(1, 0.25, 0), top = Vector3.new(0, 1, -0.01), iso = Vector3.new(0.8, 0.6, -1) }
		local dir = (dirs[p.view or "iso"] or dirs.iso).Unit
		camera.CFrame = CFrame.lookAt(center + dir * reach, center)
		camera.Focus = CFrame.new(center)
	elseif p.position then
		local pos = Vector3.new(p.position[1], p.position[2], p.position[3])
		local target = p.look_at and Vector3.new(p.look_at[1], p.look_at[2], p.look_at[3]) or (pos + camera.CFrame.LookVector)
		camera.CFrame = CFrame.lookAt(pos, target)
		camera.Focus = CFrame.new(target)
	end
	return { camera = Values.encode(camera.CFrame) }
end

function Rpc.insert_asset(p)
	return recorded("Insert", function()
		local container = InsertService:LoadAsset(p.id)
		local parent = Values.resolve(p.parent or "Workspace")
		local out = {}
		for _, child in ipairs(container:GetChildren()) do
			child.Parent = parent
			table.insert(out, Values.pathOf(child))
		end
		container:Destroy()
		return { inserted = out }
	end)
end

-- A temporary id for play tests in this Studio. It does not work in a published game.
function Rpc.register_animation(p)
	return recorded("Animation", function()
		local kfs = Values.resolve(p.path)
		if not kfs:IsA("KeyframeSequence") then
			error(Values.pathOf(kfs) .. " is not a KeyframeSequence")
		end
		local id = KeyframeSequenceProvider:RegisterKeyframeSequence(kfs)
		local anim = Instance.new("Animation")
		anim.Name = p.name or kfs.Name
		anim.AnimationId = id
		anim.Parent = p.parent and Values.resolve(p.parent) or kfs.Parent
		return { path = Values.pathOf(anim), animationId = id, temporary = true }
	end)
end

-- AnimSaves is an ObjectValue pointing at a folder in modern rigs, and a plain folder in older ones.
local function clipFolder(saves)
	local value = saves:IsA("ObjectValue") and saves.Value or nil
	if value and value:IsA("Folder") then
		return value
	end
	return saves
end

-- Registers the KeyframeSequences already inside a rig's AnimSaves and attaches an Animation to its
-- Animator. These ids work in this Studio; publishing is the separate, user-confirmed step.
function Rpc.wire_animations(p)
	return recorded("Animations", function()
		local model = Values.resolve(p.path)
		local saves = model:FindFirstChild("AnimSaves")
		if not saves then
			return { clips = {}, note = "This model has no AnimSaves: nothing to wire." }
		end
		local animator = model:FindFirstChildWhichIsA("Animator", true)
		if not animator then
			error("No Animator under " .. Values.pathOf(model) .. ". Send the asset from Creatorz again, or add an AnimationController with an Animator.")
		end
		local container = clipFolder(saves)
		local wanted = nil
		if p.names then
			wanted = {}
			for _, name in ipairs(p.names) do
				wanted[name] = true
			end
		end
		local out = {}
		for _, kfs in ipairs(container:GetChildren()) do
			if kfs:IsA("KeyframeSequence") and (not wanted or wanted[kfs.Name]) then
				for _, old in ipairs(animator:GetChildren()) do
					if old:IsA("Animation") and old.Name == kfs.Name then
						old:Destroy()
					end
				end
				local id = KeyframeSequenceProvider:RegisterKeyframeSequence(kfs)
				local anim = Instance.new("Animation")
				anim.Name = kfs.Name
				anim.AnimationId = id
				anim.Parent = animator
				table.insert(out, { name = kfs.Name, animationId = id, path = Values.pathOf(anim), temporary = true })
			end
		end
		return { clips = out, animator = Values.pathOf(animator), saves = Values.pathOf(saves) }
	end)
end

-- Imports clips built by Creatorz into an existing rig, exactly as authored: it rebuilds each
-- KeyframeSequence (poses, times, easing, markers), replaces a clip of the same name, registers it
-- and attaches the Animation to the rig's Animator. Nothing is re-keyed by hand.
function Rpc.import_animation(p)
	return recorded("Import animation", function()
		-- Without an explicit target, use the selected rig, then the first rig in Workspace that has an
		-- Animator. One less thing to get wrong when the user asks for their animation in the game.
		local target = p.target
		if target == nil or target == "" then
			local function wanted(inst)
				local model = inst:IsA("Model") and inst or inst:FindFirstAncestorOfClass("Model")
				if model and model:FindFirstChildWhichIsA("Animator", true) then
					return model
				end
				return nil
			end
			for _, inst in ipairs(game:GetService("Selection"):Get()) do
				local model = wanted(inst)
				if model then
					target = Values.pathOf(model)
					break
				end
			end
			if target == nil then
				for _, inst in ipairs(workspace:GetDescendants()) do
					if inst:IsA("Model") and inst:FindFirstChildWhichIsA("Animator", true) then
						target = Values.pathOf(inst)
						break
					end
				end
			end
			if target == nil then
				error("No rig with an Animator in Workspace. Select the rig, or pass target: \"Workspace.MyRig\".")
			end
		end
		local rig = Values.resolve(target)
		local model = rig:IsA("Model") and rig or rig:FindFirstAncestorOfClass("Model")
		if not model then
			error("Import into a Model rig, such as Workspace.Dragon, not " .. Values.pathOf(rig) .. ".")
		end
		local animator = rig:IsA("Animator") and rig or rig:FindFirstChildWhichIsA("Animator", true)
		if not animator then
			error(Values.pathOf(rig) .. " has no Animator. Send the rig from Creatorz once, or add an AnimationController with an Animator.")
		end
		local saves = model:FindFirstChild("AnimSaves")
		if saves and not (saves:IsA("ObjectValue") or saves:IsA("Folder")) then
			error(Values.pathOf(saves) .. " is a " .. saves.ClassName .. ": AnimSaves must be an ObjectValue or a Folder.")
		end
		if not saves then
			saves = Instance.new("ObjectValue")
			saves.Name = "AnimSaves"
			saves.Parent = model
		end
		local container = clipFolder(saves)
		local motors = {}
		for _, inst in ipairs(model:GetDescendants()) do
			if inst:IsA("Motor6D") then
				motors[inst.Name] = true
			end
		end
		local clips, missing = {}, {}
		for _, spec in ipairs(p.clips or {}) do
			if type(spec) ~= "table" or not spec.ClassName then
				error("Every clip needs an instance tree")
			end
			local name = spec.Name or "Animation"
			local old = container:FindFirstChild(name)
			if old and p.replace ~= false then
				old:Destroy()
			end
			local node = Builder.build(spec)
			if p.mapping then
				for _, pose in ipairs(node:GetDescendants()) do
					if pose:IsA("Pose") and p.mapping[pose.Name] then
						pose.Name = p.mapping[pose.Name]
					end
				end
			end
			node.Parent = container
			for _, pose in ipairs(node:GetDescendants()) do
				if pose:IsA("Pose") and pose.Name ~= "RootPart" and not motors[pose.Name] then
					table.insert(missing, pose.Name)
				end
			end
			for _, other in ipairs(animator:GetChildren()) do
				if other:IsA("Animation") and other.Name == name then
					other:Destroy()
				end
			end
			local id = KeyframeSequenceProvider:RegisterKeyframeSequence(node)
			local anim = Instance.new("Animation")
			anim.Name = name
			anim.AnimationId = id
			anim.Parent = animator
			table.insert(clips, { name = name, animationId = id, path = Values.pathOf(anim), keyframes = #node:GetChildren() })
		end
		if #missing > 0 then
			table.sort(missing)
			for i = #missing, 2, -1 do
				if missing[i] == missing[i - 1] then
					table.remove(missing, i)
				end
			end
		end
		return {
			clips = clips,
			animator = Values.pathOf(animator),
			saves = Values.pathOf(saves),
			missingBones = missing,
			temporary = true,
			note = "Ids work in this Studio only. Publish each clip (studio_publish_animation) to use it in a published game.",
		}
	end)
end

-- Publishing needs the user: Roblox opens its upload window.
function Rpc.publish_animation(p)
	local kfs = Values.resolve(p.path)
	Selection:Set({ kfs })
	pluginRef:SaveSelectedToRoblox()
	return { opened = true, note = "Roblox opened its upload window. The user chooses the name and confirms, then gives you the id." }
end

-- Installs CreatorzUI (interface components with Lucide icons) in the place, or updates it in place.
-- Modules the game added inside the old copy are kept.
function Rpc.ui_kit(p)
	return recorded("UI kit", function()
		local kit = script.Parent:FindFirstChild("Kit")
		local source = kit and kit:FindFirstChild("CreatorzUI")
		if not source then
			error("This copy of the plugin has no UI kit: reinstall the plugin from Creatorz, then restart Studio.")
		end
		local parent = p.parent and Values.resolve(p.parent) or game:GetService("ReplicatedStorage")
		local old = parent:FindFirstChild("CreatorzUI")
		local copy = source:Clone()
		local kept = {}
		if old then
			for _, child in ipairs(old:GetChildren()) do
				if child.Name ~= "Lucide" then
					child.Parent = copy
					table.insert(kept, child.Name)
				end
			end
			old:Destroy()
		end
		copy.Parent = parent
		return {
			path = Values.pathOf(copy),
			updated = old ~= nil,
			kept = kept,
			require = ('require(game:GetService("%s"):WaitForChild("CreatorzUI"))'):format(parent == game:GetService("ReplicatedStorage") and "ReplicatedStorage" or parent.ClassName),
			components = { "Screen", "Window", "Button", "IconButton", "Card", "Tabs", "Currency", "Progress", "Toggle", "Badge", "Toast", "Modal", "Grid", "Stack", "Scroll", "Text", "Icon" },
		}
	end)
end

-- Opens a script in Studio's editor, at a line when given.
function Rpc.open_script(p)
	local inst = Values.resolve(p.path)
	if not inst:IsA("LuaSourceContainer") then
		error(Values.pathOf(inst) .. " is not a script")
	end
	local ok, err = ScriptEditorService:OpenScriptDocumentAsync(inst)
	if not ok then
		error(tostring(err))
	end
	if p.line and pluginRef then
		pcall(function()
			pluginRef:OpenScript(inst, p.line)
		end)
	end
	return { path = Values.pathOf(inst) }
end

function Rpc.undo()
	ChangeHistoryService:Undo()
	return { ok = true }
end

function Rpc.redo()
	ChangeHistoryService:Redo()
	return { ok = true }
end

-- Runs the game. Code given here runs inside the test and the test ends by itself.
function Rpc.playtest(p)
	if RunService:IsRunning() then
		error("A test is already running")
	end
	local args = {
		creatorz = true,
		code = p.server_code,
		clientCode = p.client_code,
		duration = math.clamp(p.duration or 10, 1, 300),
	}
	local started = os.clock()
	local run = p.mode == "run" and StudioTestService.ExecuteRunModeAsync or StudioTestService.ExecutePlayModeAsync
	local result = run(StudioTestService, args)
	return { seconds = math.round((os.clock() - started) * 10) / 10, result = Values.encode(result) }
end

return Rpc
