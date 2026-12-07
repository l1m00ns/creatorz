-- Tells the app what changes in the place and what the user selects, so its explorer follows Studio live.
local Selection = game:GetService("Selection")

local Values = require(script.Parent.Values)

local Watch = {}

local SERVICES = { "Workspace", "Lighting", "MaterialService", "ReplicatedFirst", "ReplicatedStorage", "ServerScriptService", "ServerStorage", "StarterGui", "StarterPack", "StarterPlayer", "Teams", "SoundService", "TextChatService" }
local FLUSH_EVERY = 0.35
-- past this many containers in one flush, the app reloads everything it shows
local MAX_PATHS = 120

-- `send` receives a list of events. Returns a function that stops watching.
function Watch.start(send)
	local dirty = {}
	local count = 0
	local everything = false
	local selectionDirty = true
	local connections = {}

	local function mark(container)
		if everything or not container or dirty[container] then
			return
		end
		count += 1
		if count > MAX_PATHS then
			everything = true
			return
		end
		dirty[container] = true
	end

	for _, name in ipairs(SERVICES) do
		local ok, service = pcall(function()
			return game:GetService(name)
		end)
		if ok and service then
			table.insert(connections, service.DescendantAdded:Connect(function(inst)
				mark(inst.Parent)
			end))
			table.insert(connections, service.DescendantRemoving:Connect(function(inst)
				mark(inst.Parent)
			end))
		end
	end
	table.insert(connections, Selection.SelectionChanged:Connect(function()
		selectionDirty = true
	end))

	local running = true
	task.spawn(function()
		while running do
			task.wait(FLUSH_EVERY)
			local events = {}
			if everything or count > 0 then
				local paths = {}
				if not everything then
					for container in pairs(dirty) do
						-- its parent shows its child count, so it reloads too
						if container.Parent or container == game then
							paths[Values.pathOf(container)] = true
							if container.Parent and container.Parent ~= game then
								paths[Values.pathOf(container.Parent)] = true
							end
						end
					end
				end
				local list = {}
				for path in pairs(paths) do
					table.insert(list, path)
				end
				table.insert(events, { kind = "tree", all = everything, paths = list })
				dirty, count, everything = {}, 0, false
			end
			if selectionDirty then
				selectionDirty = false
				local items = {}
				for i, inst in ipairs(Selection:Get()) do
					if i > 20 then
						break
					end
					items[i] = { path = Values.pathOf(inst), name = inst.Name, class = inst.ClassName }
				end
				table.insert(events, { kind = "selection", items = items })
			end
			if #events > 0 then
				pcall(send, events)
			end
		end
	end)

	return function()
		running = false
		for _, c in ipairs(connections) do
			c:Disconnect()
		end
	end
end

return Watch
