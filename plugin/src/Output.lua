-- Sends what appears in Studio's Output window to the app, from every DataModel.
local LogService = game:GetService("LogService")
local RunService = game:GetService("RunService")

local Output = {}

local LEVELS = {
	[Enum.MessageType.MessageOutput] = "output",
	[Enum.MessageType.MessageInfo] = "info",
	[Enum.MessageType.MessageWarning] = "warning",
	[Enum.MessageType.MessageError] = "error",
}

local function sourceName()
	if not RunService:IsRunning() then
		return "edit"
	end
	return RunService:IsServer() and "server" or "client"
end

-- `send` receives a list of entries. Returns a function that stops the capture.
function Output.start(send)
	local pending = {}
	local source = sourceName()
	local conn = LogService.MessageOut:Connect(function(message, messageType)
		-- Studio's own chatter about this plugin would echo forever
		if #pending < 500 and not message:find("[Creatorz link]", 1, true) then
			table.insert(pending, { t = os.time(), level = LEVELS[messageType] or "output", text = message:sub(1, 4000), source = source })
		end
	end)
	local running = true
	task.spawn(function()
		while running do
			task.wait(0.5)
			if #pending > 0 then
				local batch = pending
				pending = {}
				pcall(send, batch)
			end
		end
	end)
	return function()
		running = false
		conn:Disconnect()
	end
end

return Output
