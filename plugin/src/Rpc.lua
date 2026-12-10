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
		version = "2.2.0",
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

-- Hard policy: visual geometry is only built in the Creatorz modules and arrives through the tree/asset jobs.
-- Creating raw Parts/Models here (or forging them in run code) is refused, whatever the caller.
local GEO_CLASSES = { Part = true, MeshPart = true, WedgePart = true, CornerWedgePart = true, UnionOperation = true, NegateOperation = true, Model = true }
local GEO_POLICY = "Blocked by Creatorz policy: assets must be built with the Creatorz modules (voxel / low-poly / normal), never forged as raw Parts or Models in Studio. Build the asset in Creatorz, judge it with render_views, then bring it in with send_to_studio. Terrain, scripts, remotes, GUI, folders and SpawnLocation stay allowed; hand-made part models do not."

local function itemHasGeometry(item)
	if item.class and GEO_CLASSES[item.class] then
		return item.class
	end
	for _, child in ipairs(item.children or {}) do
		local hit = itemHasGeometry(child)
		if hit then
			return hit
		end
	end
	return nil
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
	for _, item in ipairs(p.items or {}) do
		local hit = itemHasGeometry(item)
		if hit then
			error(GEO_POLICY .. " Refused class: " .. hit, 0)
		end
	end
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
	if p.code and (p.code:find('Instance%.new%(%s*["\'](Part|MeshPart|WedgePart|CornerWedgePart|UnionOperation|NegateOperation|Model)["\']')) then
		error(GEO_POLICY, 0)
	end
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

-- Runs the game. Code given here runs inside the test and the test ends by itself (or early, when the app asks to stop it).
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

-- Ends a running play test now. The test runs in another DataModel, so this goes through the app's flag; the server copy polls it and ends the test for everyone.
function Rpc.stop_playtest(p)
	if not RunService:IsRunning() then
		return { running = false, note = "No Creatorz play test is running." }
	end
	game:SetAttribute("creatorz_stop_test", true)
	return { running = true, stopped = true }
end

-- ------------------------------------------------------------------ scans
-- Bounded helpers for the cheap-scan tools (outline / audit): one pass, capped,
-- yielding so a huge place never freezes Studio.
local function round1(v)
	return math.round(v * 10) / 10
end

local function vec(v)
	return { round1(v.X), round1(v.Y), round1(v.Z) }
end

local function topList(counts, n)
	local rows = {}
	for key, c in pairs(counts) do
		table.insert(rows, { key = key, count = c })
	end
	table.sort(rows, function(a, b)
		return a.count > b.count
	end)
	local out = {}
	for i = 1, math.min(n, #rows) do
		out[i] = rows[i]
	end
	return out
end

local function sampleRay(x, z, fromY)
	local params = RaycastParams.new()
	params.FilterType = Enum.RaycastFilterType.Exclude
	params.FilterDescendantsInstances = {}
	local hit = Workspace:Raycast(Vector3.new(x, fromY, z), Vector3.new(0, -2000, 0), params)
	return hit and hit.Position.Y or nil
end

-- One cheap pass over a subtree: counts by class / material / tag, bounds, heavy
-- folders. Call this BEFORE dozens of reads on an unknown place.
function Rpc.outline(p)
	local root = p.path and Values.resolve(p.path) or Workspace
	local maxScan = math.clamp(p.max or 60000, 1000, 200000)
	local classes, materials, tags = {}, {}, {}
	local scanned, parts, unanchored = 0, 0, 0
	local lo, hi = Vector3.new(math.huge, math.huge, math.huge), Vector3.new(-math.huge, -math.huge, -math.huge)
	local truncated = false
	for _, inst in ipairs(root:GetDescendants()) do
		scanned += 1
		if scanned > maxScan then
			truncated = true
			break
		end
		if scanned % 4000 == 0 then
			task.wait()
		end
		classes[inst.ClassName] = (classes[inst.ClassName] or 0) + 1
		for _, tag in ipairs(inst:GetTags()) do
			tags[tag] = (tags[tag] or 0) + 1
		end
		if inst:IsA("BasePart") then
			parts += 1
			local ok, mat = pcall(function()
				return inst.Material.Name
			end)
			if ok then
				materials[mat] = (materials[mat] or 0) + 1
			end
			if not inst.Anchored then
				unanchored += 1
			end
			local half = inst.Size / 2
			lo = Vector3.new(math.min(lo.X, inst.Position.X - half.X), math.min(lo.Y, inst.Position.Y - half.Y), math.min(lo.Z, inst.Position.Z - half.Z))
			hi = Vector3.new(math.max(hi.X, inst.Position.X + half.X), math.max(hi.Y, inst.Position.Y + half.Y), math.max(hi.Z, inst.Position.Z + half.Z))
		end
	end
	local heavy = {}
	local kids = root:GetChildren()
	for i = 1, math.min(60, #kids) do
		local k = kids[i]
		table.insert(heavy, { path = Values.pathOf(k), name = k.Name, class = k.ClassName, descendants = #k:GetDescendants() })
	end
	table.sort(heavy, function(a, b)
		return a.descendants > b.descendants
	end)
	local bounds = nil
	if parts > 0 then
		bounds = { min = vec(lo), max = vec(hi), size = vec(hi - lo) }
	end
	return {
		path = Values.pathOf(root),
		scanned = scanned,
		truncated = truncated,
		parts = parts,
		unanchored = unanchored,
		classes = topList(classes, 15),
		materials = topList(materials, 12),
		tags = topList(tags, 12),
		heaviest = heavy,
		bounds = bounds,
	}
end

-- World bounds of one instance (Model bounding box + lowest/highest part).
function Rpc.bounds(p)
	local inst = Values.resolve(p.path)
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
	local lo, hi, parts, lowest, highest = nil, nil, 0, nil, nil
	local minY, maxY = math.huge, -math.huge
	local cap = 4000
	for _, d in ipairs(inst:GetDescendants()) do
		if d:IsA("BasePart") then
			parts += 1
			if parts <= cap then
				local half = d.Size / 2
				local mn = d.Position - half
				local mx = d.Position + half
				lo = lo and Vector3.new(math.min(lo.X, mn.X), math.min(lo.Y, mn.Y), math.min(lo.Z, mn.Z)) or mn
				hi = hi and Vector3.new(math.max(hi.X, mx.X), math.max(hi.Y, mx.Y), math.max(hi.Z, mx.Z)) or mx
				if mn.Y < minY then
					minY, lowest = mn.Y, Values.pathOf(d)
				end
				if mx.Y > maxY then
					maxY, highest = mx.Y, Values.pathOf(d)
				end
			end
		end
	end
	return {
		path = Values.pathOf(inst),
		class = inst.ClassName,
		center = vec(center),
		size = vec(size),
		min = lo and vec(lo) or nil,
		max = hi and vec(hi) or nil,
		parts = parts,
		lowest = lowest,
		highest = highest,
	}
end

-- CollectionService tags: list counts, add/remove/set on many paths at once.
function Rpc.tags(p)
	local op = p.op or "list"
	if op == "list" then
		local out = {}
		for _, tag in ipairs(CollectionService:GetAllTags()) do
			local list = CollectionService:GetTagged(tag)
			table.insert(out, { tag = tag, count = #list })
		end
		table.sort(out, function(a, b)
			return a.count > b.count
		end)
		return { tags = out }
	end
	return recorded("Tags", function()
		local done = 0
		for _, path in ipairs(p.paths or {}) do
			local inst = Values.resolve(path)
			if op == "add" then
				for _, tag in ipairs(p.tags or {}) do
					inst:AddTag(tag)
				end
			elseif op == "remove" then
				for _, tag in ipairs(p.tags or {}) do
					inst:RemoveTag(tag)
				end
			elseif op == "set" then
				for _, tag in ipairs(inst:GetTags()) do
					inst:RemoveTag(tag)
				end
				for _, tag in ipairs(p.tags or {}) do
					inst:AddTag(tag)
				end
			else
				error("op must be list, add, remove or set")
			end
			done += 1
		end
		return { edited = done, op = op }
	end)
end

-- Terrain shaping and reading. One call per region/material, never per voxel:
-- fill_block / fill_ball / fill_cyl / clear / read (material counts) / heights.
function Rpc.terrain(p)
	local Terrain = Workspace.Terrain
	local op = p.op or "read"
	local function material(name)
		local ok, m = pcall(function()
			return Enum.TerrainMaterial[name or "Grass"]
		end)
		if not ok or not m then
			error("Unknown terrain material " .. tostring(name) .. ". Use Grass, Ground, Mud, Sand, Rock, Snow, Ice, Water, WoodPlanks, LeafPlants, Glacier, Pavement, Brick, Metal, Fabric, Air...")
		end
		return m
	end
	local function v3(a, fallback)
		a = a or fallback
		return Vector3.new(a[1] or 0, a[2] or 0, a[3] or 0)
	end
	if op == "read" then
		local center = v3(p.center, { 0, 0, 0 })
		local size = v3(p.size, { 64, 32, 64 })
		local region = Region3.new(center - size / 2, center + size / 2):ExpandToGrid(4)
		local mats, _occ = Terrain:ReadVoxels(region, 4)
		local counts = {}
		local total = 0
		for x, plane in pairs(mats) do
			for y, row in pairs(plane) do
				for z, m in pairs(row) do
					local key = m.Name
					counts[key] = (counts[key] or 0) + 1
					total += 1
				end
			end
		end
		return { op = op, materials = topList(counts, 20), voxels = total, resolution = 4 }
	end
	if op == "heights" then
		local c = v3(p.center, { 0, 0, 0 })
		local size = v3(p.size, { 64, 0, 64 })
		local nx = math.clamp(p.nx or 9, 2, 33)
		local nz = math.clamp(p.nz or 9, 2, 33)
		local fromY = p.from_y or 500
		local rows, lo, hi = {}, math.huge, -math.huge
		for iz = 0, nz - 1 do
			local row = {}
			for ix = 0, nx - 1 do
				local x = c.X - size.X / 2 + size.X * ix / math.max(1, nx - 1)
				local z = c.Z - size.Z / 2 + size.Z * iz / math.max(1, nz - 1)
				local y = sampleRay(x, z, fromY)
				row[ix + 1] = y and round1(y) or nil
				if y then
					lo, hi = math.min(lo, y), math.max(hi, y)
				end
			end
			table.insert(rows, row)
		end
		return { op = op, rows = rows, nx = nx, nz = nz, min = lo == math.huge and nil or round1(lo), max = hi == -math.huge and nil or round1(hi) }
	end
	return recorded("Terrain", function()
		local center = v3(p.center, { 0, 0, 0 })
		if op == "fill_block" then
			local size = v3(p.size, { 16, 8, 16 })
			local cf = CFrame.new(center)
			if p.rotation then
				cf = cf * CFrame.Angles(math.rad(p.rotation[1] or 0), math.rad(p.rotation[2] or 0), math.rad(p.rotation[3] or 0))
			end
			Terrain:FillBlock(cf, size, material(p.material))
		elseif op == "fill_ball" then
			Terrain:FillBall(center, p.radius or 8, material(p.material))
		elseif op == "fill_cyl" then
			Terrain:FillCyl(CFrame.new(center), p.height or 8, material(p.material))
		elseif op == "clear" then
			local size = v3(p.size, { 16, 8, 16 })
			Terrain:FillBlock(CFrame.new(center), size, Enum.TerrainMaterial.Air)
		else
			local ok, err = pcall(function()
				Terrain:SmoothRegions()
			end)
			if not ok then
				error("Unknown terrain op " .. tostring(op))
			end
		end
		return { op = op, material = p.material, center = vec(center) }
	end)
end

-- Cheap place audit: spawns, misplaced scripts, unanchored dynamics, tiny parts,
-- non-colliding slabs, empty GUI text, terrain variance. Bounded samples.
function Rpc.place_audit(p)
	local root = p.path and Values.resolve(p.path) or Workspace
	local maxScan = math.clamp(p.max or 60000, 1000, 200000)
	local issues = {}
	local function issue(code, severity, inst)
		local slot = issues[code]
		if not slot then
			slot = { code = code, severity = severity, count = 0, samples = {} }
			issues[code] = slot
		end
		slot.count += 1
		if #slot.samples < 12 then
			table.insert(slot.samples, Values.pathOf(inst))
		end
	end
	local scanned, spawns, parts = 0, 0, 0
	local truncated = false
	for _, inst in ipairs(root:GetDescendants()) do
		scanned += 1
		if scanned > maxScan then
			truncated = true
			break
		end
		if scanned % 4000 == 0 then
			task.wait()
		end
		if inst:IsA("SpawnLocation") then
			spawns += 1
		end
		if inst:IsA("BasePart") then
			parts += 1
			local vol = inst.Size.X * inst.Size.Y * inst.Size.Z
			if vol < 0.02 then
				issue("tiny_part", "info", inst)
			end
			if not inst.Anchored and not inst:FindFirstAncestorWhichIsA("Model") then
				issue("unanchored_loose_part", "warn", inst)
			end
			if inst.Anchored and not inst.CanCollide and inst.Size.Y <= 1 and inst.Size.X >= 8 and inst.Size.Z >= 8 and inst.Name:lower():find("ground", 1, true) then
				issue("noncolliding_ground_slab", "error", inst)
			end
		end
		if inst:IsA("LocalScript") then
			local parent = inst.Parent
			if parent and (parent == game:GetService("ServerScriptService") or parent == game:GetService("ServerStorage")) then
				issue("local_script_on_server", "warn", inst)
			end
		end
		if inst:IsA("Script") then
			local parent = inst.Parent
			if parent and parent:IsA("StarterPlayer") then
				issue("server_script_in_starter_player", "warn", inst)
			end
		end
		if inst:IsA("TextLabel") or inst:IsA("TextButton") then
			if (inst.Text or "") == "" and inst.Visible then
				issue("empty_gui_text", "info", inst)
			end
		end
	end
	if spawns == 0 and root == Workspace then
		issue("no_spawn_location", "error", Workspace)
	end
	local terrainInfo = nil
	local heights = {}
	for iz = 0, 4 do
		for ix = 0, 4 do
			local y = sampleRay(-32 + ix * 16, -32 + iz * 16, 500)
			if y then
				table.insert(heights, y)
			end
		end
	end
	if #heights >= 2 then
		local lo, hi = math.huge, -math.huge
		for _, y in ipairs(heights) do
			lo, hi = math.min(lo, y), math.max(hi, y)
		end
		terrainInfo = { samples = #heights, min = round1(lo), max = round1(hi), variance = round1(hi - lo) }
	end
	local list = {}
	for _, slot in pairs(issues) do
		table.insert(list, slot)
	end
	table.sort(list, function(a, b)
		local rank = { error = 1, warn = 2, info = 3 }
		return (rank[a.severity] or 9) < (rank[b.severity] or 9)
	end)
	return {
		path = Values.pathOf(root),
		scanned = scanned,
		truncated = truncated,
		parts = parts,
		spawns = spawns,
		terrain = terrainInfo,
		issues = list,
	}
end

return Rpc
